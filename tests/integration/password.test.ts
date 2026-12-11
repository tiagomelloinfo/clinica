import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { assertUser, getAccount } from "@/lib/auth";
import { clinicResetPasswordAction, superResetPasswordAction, superSetActiveAction } from "@/app/actions/admin";
import { changePasswordAction } from "@/app/actions/auth";
import { form, link, loginAs, makeUser, resetDb, twoClinics } from "../helpers";

beforeEach(resetDb);
afterEach(() => {
  delete process.env.SUPERADMIN_EMAILS;
});

const tempFrom = (msg?: string) => /: ([a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4})/.exec(msg ?? "")?.[1];

async function redirected(p: Promise<unknown>) {
  try {
    await p;
    return null;
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
}

describe("administrador da clínica", () => {
  it("redefine a senha de quem atua só na clínica, derruba as sessões e registra", async () => {
    const { A, adminA, recepA } = await twoClinics();
    loginAs(adminA.id, A.id);
    const res = await clinicResetPasswordAction(undefined, form({ userId: recepA.id }));
    const temp = tempFrom(res?.ok);
    expect(temp).toBeTruthy();

    const user = await db.user.findUniqueOrThrow({ where: { id: recepA.id } });
    expect(user.mustChangePassword).toBe(true);
    expect(user.sessionVersion).toBe(1);
    const log = await db.accountLog.findFirstOrThrow({ where: { userId: recepA.id } });
    expect(log.actorName).toBe("Admin A");
    expect(log.actorRole).toBe("Administrador da clínica Clínica A");

    loginAs(recepA.id, A.id, 0); // sessão antiga
    expect(await getAccount()).toBeNull();
  });

  it("não redefine a senha de quem também atua em outra clínica", async () => {
    const { A, adminA, bia } = await twoClinics();
    loginAs(adminA.id, A.id);
    const res = await clinicResetPasswordAction(undefined, form({ userId: bia.id }));
    expect(res?.error).toMatch(/também atua em outra clínica/);
    expect((await db.user.findUniqueOrThrow({ where: { id: bia.id } })).mustChangePassword).toBe(false);
  });

  it("não redefine senha de fora da equipe, a própria, nem sendo atendente", async () => {
    const { A, B, adminA, recepA } = await twoClinics();
    const outsider = await makeUser("De fora");
    await link(outsider.id, B.id, "RECEPTIONIST");
    loginAs(adminA.id, A.id);
    expect((await clinicResetPasswordAction(undefined, form({ userId: outsider.id })))?.error).toMatch(/não faz parte da equipe/);
    expect((await clinicResetPasswordAction(undefined, form({ userId: adminA.id })))?.error).toMatch(/Meu perfil/);
    loginAs(recepA.id, A.id);
    expect((await clinicResetPasswordAction(undefined, form({ userId: adminA.id })))?.error).toMatch(/permissão/);
  });
});

describe("administrador master", () => {
  it("só quem está em SUPERADMIN_EMAILS usa o painel", async () => {
    const { A, adminA, bia } = await twoClinics();
    loginAs(adminA.id, A.id);
    expect((await superResetPasswordAction(undefined, form({ userId: bia.id })))?.error).toMatch(/administrador do app/);

    const master = await makeUser("Master");
    process.env.SUPERADMIN_EMAILS = ` outro@x.dev , ${master.email.toUpperCase()} `;
    loginAs(master.id, null);
    expect((await getAccount())?.isSuperAdmin).toBe(true);
    const res = await superResetPasswordAction(undefined, form({ userId: bia.id })); // Bia atua em duas clínicas
    expect(tempFrom(res?.ok)).toBeTruthy();
    expect((await db.accountLog.findFirstOrThrow({ where: { userId: bia.id } })).actorRole).toBe("Administrador master");
  });

  it("desativa e reativa contas, mas não a própria", async () => {
    const { A, bia } = await twoClinics();
    const master = await makeUser("Master");
    process.env.SUPERADMIN_EMAILS = master.email;
    loginAs(master.id, null);
    expect((await superSetActiveAction(undefined, form({ userId: master.id, active: "0" })))?.error).toMatch(/própria conta/);

    await superSetActiveAction(undefined, form({ userId: bia.id, active: "0" }));
    loginAs(bia.id, A.id, 1);
    expect(await getAccount()).toBeNull();

    loginAs(master.id, null);
    await superSetActiveAction(undefined, form({ userId: bia.id, active: "1" }));
    loginAs(bia.id, A.id, 1);
    expect((await getAccount())?.id).toBe(bia.id);
  });
});

describe("troca obrigatória da senha provisória", () => {
  it("bloqueia o uso até trocar; depois libera e desconecta outros aparelhos", async () => {
    const { A, adminA, recepA } = await twoClinics();
    loginAs(adminA.id, A.id);
    const temp = tempFrom((await clinicResetPasswordAction(undefined, form({ userId: recepA.id })))?.ok)!;

    loginAs(recepA.id, A.id, 1); // login novo com a senha provisória
    await expect(assertUser()).rejects.toThrow(/nova senha/);

    expect((await changePasswordAction(undefined, form({ current: "errada", password: "novaSenha123" })))?.error).toBe("Senha provisória incorreta.");
    expect((await changePasswordAction(undefined, form({ current: temp, password: temp })))?.error).toMatch(/diferente/);
    expect(await redirected(changePasswordAction(undefined, form({ current: temp, password: "novaSenha123" })))).toBe("/");

    const user = await db.user.findUniqueOrThrow({ where: { id: recepA.id } });
    expect(user.mustChangePassword).toBe(false);
    expect(user.sessionVersion).toBe(2);
    expect((await assertUser()).id).toBe(recepA.id); // a sessão atual foi renovada
  });
});
