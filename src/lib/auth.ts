import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { readSession } from "./session";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  clinicId: string;
  clinicName: string;
  timezone: string;
};

/** Lê a sessão e confirma no banco que o usuário existe e está ativo. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.userId },
    include: { clinic: { select: { name: true, timezone: true } } },
  });
  if (!user || !user.active) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    clinicId: user.clinicId,
    clinicName: user.clinic.name,
    timezone: user.clinic.timezone,
  };
});

/** Exige usuário autenticado (e opcionalmente um dos papéis). Redireciona caso contrário. */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect("/dashboard?erro=permissao");
  return user;
}

/** Para server actions: lança erro em vez de redirecionar quando não autorizado. */
export async function assertUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sessão expirada. Faça login novamente.");
  if (roles && !roles.includes(user.role)) throw new Error("Você não tem permissão para esta ação.");
  return user;
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Administrador",
  PROFESSIONAL: "Profissional de saúde",
  RECEPTIONIST: "Atendente",
};
