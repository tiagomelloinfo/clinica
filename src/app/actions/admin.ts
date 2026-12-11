"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertSuperAdmin, assertUser, isSuperAdminEmail } from "@/lib/auth";
import { run, str, type ActionState } from "@/lib/forms";
import { clinicAdminResetBlocker, resetPassword } from "@/lib/password-reset";

const shown = (name: string, pwd: string) =>
  `Senha provisória de ${name}: ${pwd} — anote e entregue pessoalmente. Ela não será mostrada de novo; no primeiro login a pessoa terá de criar uma nova senha.`;

/** Administrador da clínica redefine a senha de alguém que atua só nesta clínica */
export async function clinicResetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const userId = str(fd, "userId");
    const blocker = await clinicAdminResetBlocker(me, userId);
    if (blocker) throw new Error(blocker);
    const target = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const pwd = await resetPassword({ targetUserId: userId, actor: me, actorRole: `Administrador da clínica ${me.clinicName}`, clinicId: me.clinicId });
    revalidatePath("/equipe");
    return shown(target.name, pwd);
  });
}

/** Administrador master: redefine a senha de qualquer conta */
export async function superResetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertSuperAdmin();
    const userId = str(fd, "userId");
    if (userId === me.id) throw new Error("Para trocar a sua própria senha, use “Meu perfil”.");
    const target = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
    if (!target) throw new Error("Conta não encontrada.");
    const pwd = await resetPassword({ targetUserId: userId, actor: me, actorRole: "Administrador master" });
    revalidatePath("/admin");
    return shown(target.name, pwd);
  });
}

/** Administrador master: ativa ou desativa uma conta (desativar também desconecta) */
export async function superSetActiveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertSuperAdmin();
    const userId = str(fd, "userId");
    if (userId === me.id) throw new Error("Você não pode desativar a sua própria conta.");
    const target = await db.user.findUnique({ where: { id: userId } });
    if (!target) throw new Error("Conta não encontrada.");
    if (isSuperAdminEmail(target.email)) throw new Error("Contas de administrador do app são gerenciadas pela variável SUPERADMIN_EMAILS.");
    const active = fd.get("active") === "1";
    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { active, ...(active ? {} : { sessionVersion: { increment: 1 } }) } }),
      db.accountLog.create({
        data: { userId, action: active ? "Conta reativada" : "Conta desativada", actorId: me.id, actorName: me.name, actorRole: "Administrador master" },
      }),
    ]);
    revalidatePath("/admin");
    return active ? `Conta de ${target.name} reativada.` : `Conta de ${target.name} desativada e desconectada.`;
  });
}
