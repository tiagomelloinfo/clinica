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
};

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
  return { id: user.id, name: user.name, email: user.email, isProfessional: user.isProfessional };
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
  return account;
}

/** Exige conta com clínica ativa (e opcionalmente um dos papéis). */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect((await getAccount()) ? "/clinicas" : "/login");
  if (roles && !roles.includes(user.role)) redirect("/dashboard?erro=permissao");
  return user;
}

/** Para server actions: lança erro em vez de redirecionar. */
export async function assertUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sessão expirada ou sem vínculo ativo com a clínica. Entre novamente.");
  if (roles && !roles.includes(user.role)) throw new Error("Você não tem permissão para esta ação.");
  return user;
}

export async function assertAccount(): Promise<Account> {
  const account = await getAccount();
  if (!account) throw new Error("Sessão expirada. Faça login novamente.");
  return account;
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Administrador",
  PROFESSIONAL: "Profissional de saúde",
  RECEPTIONIST: "Atendente",
};
