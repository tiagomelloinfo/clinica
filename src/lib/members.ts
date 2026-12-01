import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/** Filtro de vínculos que atendem pacientes na clínica */
export function providerMembershipWhere(clinicId: string): Prisma.MembershipWhereInput {
  return {
    clinicId,
    status: "ACTIVE",
    OR: [{ role: "PROFESSIONAL" }, { role: "ADMIN", attends: true }],
  };
}

/** Profissionais que atendem na clínica (vínculo ativo) */
export async function listProviders(clinicId: string, onlyUserId?: string) {
  const ms = await db.membership.findMany({
    where: { ...providerMembershipWhere(clinicId), ...(onlyUserId ? { userId: onlyUserId } : {}) },
    include: { user: { select: { id: true, name: true, specialty: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return ms.map((m) => m.user);
}

export async function isProviderIn(clinicId: string, userId: string) {
  return (await db.membership.count({ where: { ...providerMembershipWhere(clinicId), userId } })) > 0;
}
