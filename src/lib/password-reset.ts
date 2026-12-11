import "server-only";
import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { isSuperAdminEmail, type CurrentUser } from "./auth";

/** Senha provisória legível (sem 0/O, 1/l/I), ex.: "kq7m-x3vp-a9tz" */
export function generateTemporaryPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const part = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join("");
  return `${part()}-${part()}-${part()}`;
}

/**
 * O administrador de uma clínica só redefine a senha de quem atua APENAS nessa clínica.
 * Se a pessoa tem vínculo ativo ou convite em outra clínica, só o administrador master pode,
 * para que o admin de uma clínica não consiga entrar na conta e ver dados de outra.
 */
export async function clinicAdminResetBlocker(admin: CurrentUser, targetUserId: string): Promise<string | null> {
  if (admin.role !== "ADMIN") return "Apenas administradores redefinem senhas.";
  if (targetUserId === admin.id) return "Para trocar a sua própria senha, use “Meu perfil”.";
  const target = await db.user.findUnique({
    where: { id: targetUserId },
    include: { memberships: { select: { clinicId: true, status: true } } },
  });
  if (!target || !target.memberships.some((m) => m.clinicId === admin.clinicId && m.status !== "PENDING")) {
    return "Esta pessoa não faz parte da equipe desta clínica.";
  }
  if (isSuperAdminEmail(target.email)) return "A senha de um administrador do app não pode ser redefinida por aqui.";
  const elsewhere = target.memberships.some((m) => m.clinicId !== admin.clinicId && m.status !== "INACTIVE");
  if (elsewhere) return "Esta pessoa também atua em outra clínica. Só o administrador do app pode redefinir a senha dela.";
  return null;
}

/**
 * Define uma senha provisória: obriga a troca no próximo login e derruba todas as sessões abertas.
 * Retorna a senha provisória, que é exibida uma única vez para o administrador.
 */
export async function resetPassword(params: {
  targetUserId: string;
  actor: { id: string; name: string };
  actorRole: string;
  clinicId?: string | null;
}) {
  const temporary = generateTemporaryPassword();
  await db.$transaction([
    db.user.update({
      where: { id: params.targetUserId },
      data: { passwordHash: await bcrypt.hash(temporary, 10), mustChangePassword: true, sessionVersion: { increment: 1 } },
    }),
    db.accountLog.create({
      data: {
        userId: params.targetUserId,
        action: "Senha redefinida (provisória)",
        actorId: params.actor.id,
        actorName: params.actor.name,
        actorRole: params.actorRole,
        clinicId: params.clinicId ?? null,
      },
    }),
  ]);
  return temporary;
}
