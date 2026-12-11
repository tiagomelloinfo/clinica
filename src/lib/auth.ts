import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { readSession } from "./session";

export type Account = {
  id: string;
  name: string;
  email: string;
  isProfessional: boolean;
  sessionVersion: number;
  mustChangePassword: boolean;
  /** administrador master do app (definido em SUPERADMIN_EMAILS) */
  isSuperAdmin: boolean;
};

/** E-mails dos administradores master, separados por vírgula, na variável SUPERADMIN_EMAILS */
export function isSuperAdminEmail(email: string) {
  return (process.env.SUPERADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

/** Usuário no contexto da clínica ativa (vínculo ativo validado no banco) */
export type CurrentUser = Account & {
  role: Role;
  membershipId: string;
  /** atende pacientes nesta clínica (profissional, ou administrador que também atende) */
  isProvider: boolean;
  clinicId: string;
  clinicName: string;
  timezone: string;
};

/** Conta autenticada, independente de clínica */
export const getAccount = cache(async (): Promise<Account | null> => {
  const session = await readSession();
  if (!session) return null;
  const user = await db.user.findUnique({ where: { id: session.userId } });
  if (!user || !user.active) return null;
  // sessão emitida antes de uma redefinição de senha não vale mais
  if ((session.v ?? 0) !== user.sessionVersion) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isProfessional: user.isProfessional,
    sessionVersion: user.sessionVersion,
    mustChangePassword: user.mustChangePassword,
    isSuperAdmin: isSuperAdminEmail(user.email),
  };
});

/** Conta + clínica ativa. Retorna null se não houver vínculo ativo com a clínica da sessão. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const [session, account] = await Promise.all([readSession(), getAccount()]);
  if (!session?.clinicId || !account) return null;
  const m = await db.membership.findUnique({
    where: { userId_clinicId: { userId: account.id, clinicId: session.clinicId } },
    include: { clinic: { select: { name: true, timezone: true } } },
  });
  if (!m || m.status !== "ACTIVE") return null;
  return {
    ...account,
    role: m.role,
    membershipId: m.id,
    isProvider: m.role === "PROFESSIONAL" || (m.role === "ADMIN" && m.attends),
    clinicId: m.clinicId,
    clinicName: m.clinic.name,
    timezone: m.clinic.timezone,
  };
});

export async function requireAccount(): Promise<Account> {
  const account = await getAccount();
  if (!account) redirect("/login");
  if (account.mustChangePassword) redirect("/trocar-senha");
  return account;
}

/** Exige conta com clínica ativa (e opcionalmente um dos papéis). */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect((await getAccount()) ? "/clinicas" : "/login");
  if (user.mustChangePassword) redirect("/trocar-senha");
  if (roles && !roles.includes(user.role)) redirect("/dashboard?erro=permissao");
  return user;
}

/** Para server actions: lança erro em vez de redirecionar. */
export async function assertUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sessão expirada ou sem vínculo ativo com a clínica. Entre novamente.");
  if (user.mustChangePassword) throw new Error("Defina uma nova senha antes de continuar.");
  if (roles && !roles.includes(user.role)) throw new Error("Você não tem permissão para esta ação.");
  return user;
}

export async function assertAccount(opts: { allowPasswordChange?: boolean } = {}): Promise<Account> {
  const account = await getAccount();
  if (!account) throw new Error("Sessão expirada. Faça login novamente.");
  if (account.mustChangePassword && !opts.allowPasswordChange) throw new Error("Defina uma nova senha antes de continuar.");
  return account;
}

export async function assertSuperAdmin(): Promise<Account> {
  const account = await assertAccount();
  if (!account.isSuperAdmin) throw new Error("Apenas o administrador do app pode fazer isso.");
  return account;
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Administrador",
  PROFESSIONAL: "Profissional de saúde",
  RECEPTIONIST: "Atendente",
};
