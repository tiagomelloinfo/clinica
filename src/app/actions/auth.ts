"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, deleteSession, readSession } from "@/lib/session";
import { assertAccount } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";

async function hashPassword(fd: FormData, field = "password") {
  const password = str(fd, field, "Senha");
  if (password.length < 8) throw new Error("A senha deve ter pelo menos 8 caracteres.");
  return bcrypt.hash(password, 10);
}

/** Cria a conta. Opcionalmente com perfil profissional e/ou uma clínica (da qual vira administrador). */
export async function signupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let target = "/clinicas";
  const result = await run(async () => {
    const name = str(fd, "name", "Seu nome");
    const email = str(fd, "email", "E-mail").toLowerCase();
    if (await db.user.findUnique({ where: { email } })) throw new Error("Este e-mail já está cadastrado.");
    const isProfessional = fd.get("isProfessional") === "on";
    const withClinic = fd.get("withClinic") === "on";
    const clinicName = withClinic ? str(fd, "clinicName", "Nome da clínica") : null;

    const user = await db.user.create({
      data: {
        name,
        email,
        passwordHash: await hashPassword(fd),
        isProfessional,
        specialty: isProfessional ? optStr(fd, "specialty") : null,
        registry: isProfessional ? optStr(fd, "registry") : null,
        phone: optStr(fd, "phone"),
        ...(clinicName
          ? {
              memberships: {
                create: {
                  role: "ADMIN",
                  attends: isProfessional,
                  acceptedAt: new Date(),
                  clinic: { create: { name: clinicName, document: optStr(fd, "document") } },
                },
              },
            }
          : {}),
      },
      include: { memberships: true },
    });
    const clinicId = user.memberships[0]?.clinicId ?? null;
    await createSession({ userId: user.id, clinicId, v: user.sessionVersion });
    target = clinicId ? "/dashboard" : "/perfil?novo=1";
  });
  if (result?.error) return result;
  redirect(target);
}

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let target = "/clinicas";
  const result = await run(async () => {
    const email = str(fd, "email", "E-mail").toLowerCase();
    const password = str(fd, "password", "Senha");
    const user = await db.user.findUnique({
      where: { email },
      include: { memberships: { where: { status: "ACTIVE" }, select: { clinicId: true } } },
    });
    const ok = user && user.active && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw new Error("E-mail ou senha inválidos.");
    // com exatamente um vínculo ativo, entra direto na clínica; senão escolhe em /clinicas
    const only = user.memberships.length === 1 ? user.memberships[0].clinicId : null;
    await createSession({ userId: user.id, clinicId: only, v: user.sessionVersion });
    if (only) target = "/dashboard";
  });
  if (result?.error) return result;
  redirect(target);
}

export async function logoutAction() {
  await deleteSession();
  redirect("/login");
}

/** Troca a clínica ativa da sessão — só para clínicas com vínculo ativo */
export async function selectClinicAction(fd: FormData) {
  const account = await assertAccount();
  const clinicId = String(fd.get("clinicId") ?? "");
  const m = await db.membership.findUnique({ where: { userId_clinicId: { userId: account.id, clinicId } } });
  if (!m || m.status !== "ACTIVE") redirect("/clinicas?erro=vinculo");
  await createSession({ userId: account.id, clinicId, v: account.sessionVersion });
  redirect("/dashboard");
}

/** Sai da clínica ativa (volta para a seleção) */
export async function leaveContextAction() {
  const account = await assertAccount();
  await createSession({ userId: account.id, clinicId: null, v: account.sessionVersion });
  redirect("/clinicas");
}

export async function createClinicAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let clinicId: string | null = null;
  const result = await run(async () => {
    const account = await assertAccount();
    const clinic = await db.clinic.create({
      data: {
        name: str(fd, "clinicName", "Nome da clínica"),
        document: optStr(fd, "document"),
        memberships: {
          create: { userId: account.id, role: "ADMIN", attends: account.isProfessional && fd.get("attends") === "on", acceptedAt: new Date() },
        },
      },
    });
    clinicId = clinic.id;
    await createSession({ userId: account.id, clinicId, v: account.sessionVersion });
  });
  if (clinicId) redirect("/dashboard");
  return result;
}

export async function respondInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const account = await assertAccount();
    const m = await db.membership.findFirst({ where: { id: str(fd, "membershipId"), userId: account.id, status: "PENDING" } });
    if (!m) throw new Error("Convite não encontrado.");
    if (fd.get("accept") === "1") {
      await db.membership.update({ where: { id: m.id }, data: { status: "ACTIVE", acceptedAt: new Date() } });
      revalidatePath("/clinicas");
      return "Convite aceito. Você já pode entrar na clínica.";
    }
    await db.membership.delete({ where: { id: m.id } });
    revalidatePath("/clinicas");
    return "Convite recusado.";
  });
}

/** O próprio profissional encerra o vínculo com uma clínica */
export async function leaveClinicAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const account = await assertAccount();
    const m = await db.membership.findFirst({ where: { id: str(fd, "membershipId"), userId: account.id, status: "ACTIVE" } });
    if (!m) throw new Error("Vínculo não encontrado.");
    if (m.role === "ADMIN") {
      const others = await db.membership.count({ where: { clinicId: m.clinicId, role: "ADMIN", status: "ACTIVE", id: { not: m.id } } });
      if (!others) throw new Error("Você é o único administrador desta clínica. Defina outro administrador antes de sair.");
    }
    await db.membership.update({ where: { id: m.id }, data: { status: "INACTIVE" } });
    const session = await readSession();
    if (session?.clinicId === m.clinicId) await createSession({ userId: account.id, clinicId: null, v: account.sessionVersion });
    revalidatePath("/clinicas");
    return "Vínculo encerrado.";
  });
}

export async function updateProfileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const account = await assertAccount();
    const email = str(fd, "email", "E-mail").toLowerCase();
    if (email !== account.email && (await db.user.findUnique({ where: { email } }))) {
      throw new Error("Este e-mail já está em uso.");
    }
    const isProfessional = fd.get("isProfessional") === "on";
    await db.user.update({
      where: { id: account.id },
      data: {
        name: str(fd, "name", "Nome"),
        email,
        phone: optStr(fd, "phone"),
        isProfessional,
        specialty: optStr(fd, "specialty"),
        registry: optStr(fd, "registry"),
        bio: optStr(fd, "bio"),
      },
    });
    revalidatePath("/", "layout");
    return "Perfil atualizado.";
  });
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let forced = false;
  const result = await run(async () => {
    // também usada na troca obrigatória após redefinição por um administrador
    const account = await assertAccount({ allowPasswordChange: true });
    forced = account.mustChangePassword;
    const user = await db.user.findUniqueOrThrow({ where: { id: account.id } });
    if (!(await bcrypt.compare(str(fd, "current", "Senha atual"), user.passwordHash))) {
      throw new Error(forced ? "Senha provisória incorreta." : "Senha atual incorreta.");
    }
    if (await bcrypt.compare(str(fd, "password", "Nova senha"), user.passwordHash)) {
      throw new Error("A nova senha precisa ser diferente da atual.");
    }
    // nova versão de sessão: desconecta os outros aparelhos e mantém este logado
    const updated = await db.user.update({
      where: { id: account.id },
      data: { passwordHash: await hashPassword(fd), mustChangePassword: false, sessionVersion: { increment: 1 } },
    });
    const session = await readSession();
    await createSession({ userId: account.id, clinicId: session?.clinicId ?? null, v: updated.sessionVersion });
    return "Senha alterada. Outros aparelhos conectados foram desconectados.";
  });
  if (forced && !result?.error) redirect("/");
  return result;
}
