import "server-only";
import type { AuditEntity, Prisma, PrismaClient } from "@prisma/client";
import type { CurrentUser } from "./auth";

type Tx = Prisma.TransactionClient | PrismaClient;

export type Change = { field: string; label: string; from: string | null; to: string | null };

type Value = string | number | Date | boolean | null | undefined | { toString(): string };

function norm(v: Value): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

/** Compara antes/depois e devolve só os campos alterados */
export function diff<T extends Record<string, Value>>(
  before: Partial<T> | null,
  after: Partial<T>,
  labels: Record<string, string>,
): Change[] {
  const changes: Change[] = [];
  for (const field of Object.keys(labels)) {
    if (!(field in after)) continue;
    const from = norm(before?.[field] as Value);
    const to = norm(after[field] as Value);
    if (from !== to) changes.push({ field, label: labels[field], from, to });
  }
  return changes;
}

export async function audit(
  tx: Tx,
  params: {
    user: CurrentUser;
    entity: AuditEntity;
    entityId: string;
    action: string;
    changes: Change[];
    patientId?: string | null;
    appointmentId?: string | null;
  },
) {
  await tx.auditLog.create({
    data: {
      clinicId: params.user.clinicId,
      entity: params.entity,
      entityId: params.entityId,
      action: params.action,
      changes: params.changes as unknown as Prisma.InputJsonValue,
      patientId: params.patientId ?? null,
      appointmentId: params.appointmentId ?? null,
      userId: params.user.id,
      userName: params.user.name,
      userRole: params.user.role,
    },
  });
}

export const PATIENT_LABELS: Record<string, string> = {
  name: "Nome",
  document: "CPF",
  birthDate: "Data de nascimento",
  phone: "Telefone",
  email: "E-mail",
  notes: "Observações administrativas",
  consentAt: "Consentimento LGPD em",
  consentRevokedAt: "Consentimento revogado em",
};

export const ANAMNESIS_LABELS: Record<string, string> = {
  chiefComplaint: "Queixa principal",
  currentIllness: "História da doença atual",
  medicalHistory: "Antecedentes pessoais",
  surgicalHistory: "Cirurgias e internações",
  familyHistory: "Antecedentes familiares",
  allergies: "Alergias",
  medications: "Medicamentos em uso",
  habits: "Hábitos de vida",
  notes: "Observações",
};

export const RECORD_LABELS: Record<string, string> = {
  analysis: "Análise / avaliação",
  treatment: "Tratamento / conduta",
  prescription: "Receita",
  referral: "Indicação / encaminhamento",
};

export const APPOINTMENT_LABELS: Record<string, string> = {
  status: "Status",
  startsAt: "Início agendado",
  endsAt: "Fim agendado",
  price: "Valor da consulta",
  notes: "Observações",
  confirmedAt: "Confirmado em",
  canceledAt: "Cancelado em",
  cancelReason: "Motivo do cancelamento",
  noShowAt: "Falta registrada em",
  startedAt: "Início da consulta",
  endedAt: "Fim da consulta",
  professionalId: "Profissional",
  patientId: "Cliente",
  serviceId: "Serviço",
};

/** Quem pode ver dados clínicos (anamnese e prontuário) */
export function canReadClinical(role: CurrentUser["role"]) {
  return role === "PROFESSIONAL" || role === "ADMIN";
}
