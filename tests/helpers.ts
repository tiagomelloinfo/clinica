import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionPayload } from "@/lib/session";

export function loginAs(userId: string | null, clinicId?: string | null, v = 0) {
  (globalThis as unknown as { __session: SessionPayload | null }).__session = userId ? { userId, clinicId: clinicId ?? null, v } : null;
}

export async function resetDb() {
  if (!/test/.test(process.env.DATABASE_URL ?? "")) throw new Error("resetDb só roda no banco de teste.");
  await db.$executeRawUnsafe('TRUNCATE "Clinic", "User", "AuditLog" CASCADE');
}

let seq = 0;
export async function makeUser(name: string, extra: { isProfessional?: boolean } = {}) {
  seq++;
  return db.user.create({ data: { name, email: `u${seq}-${Date.now()}@teste.dev`, passwordHash: "x", ...extra } });
}

export async function makeClinic(name: string) {
  return db.clinic.create({ data: { name, timezone: "America/Sao_Paulo" } });
}

export async function link(userId: string, clinicId: string, role: Role, status: "ACTIVE" | "PENDING" | "INACTIVE" = "ACTIVE") {
  return db.membership.create({ data: { userId, clinicId, role, status } });
}

/** FormData a partir de um objeto simples */
export function form(fields: Record<string, string | undefined>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) fd.set(k, v);
  return fd;
}

/** Instante UTC de uma data/hora em São Paulo (UTC-3, sem horário de verão) */
export const sp = (isoDate: string, hhmm: string) => new Date(`${isoDate}T${hhmm}:00-03:00`);

/**
 * Cenário padrão: duas clínicas (A e B), a Dra. Bia vinculada às duas,
 * um admin e uma atendente em A, um paciente em cada clínica.
 */
export async function twoClinics() {
  const A = await makeClinic("Clínica A");
  const B = await makeClinic("Clínica B");
  const adminA = await makeUser("Admin A");
  const recepA = await makeUser("Recepção A");
  const bia = await makeUser("Dra. Bia", { isProfessional: true });
  await link(adminA.id, A.id, "ADMIN");
  await link(recepA.id, A.id, "RECEPTIONIST");
  await link(bia.id, A.id, "PROFESSIONAL");
  await link(bia.id, B.id, "PROFESSIONAL");
  const patientA = await db.patient.create({ data: { clinicId: A.id, name: "Paciente A" } });
  const patientB = await db.patient.create({ data: { clinicId: B.id, name: "Paciente B" } });
  return { A, B, adminA, recepA, bia, patientA, patientB };
}
