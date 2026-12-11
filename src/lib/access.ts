import "server-only";
import type { AccessResource } from "@prisma/client";
import { db } from "./db";
import type { CurrentUser } from "./auth";

const DEDUPE_MS = 10 * 60 * 1000;

export const ACCESS_LABEL: Record<AccessResource, string> = {
  ANAMNESIS: "Ficha de anamnese",
  CLINICAL_HISTORY: "Histórico de consultas",
  CONSULTATION_RECORD: "Registro de consulta",
  CLINICAL_DOCUMENT: "Documento clínico (receita, exame, atestado)",
  DATA_EXPORT: "Exportação de dados (LGPD)",
};

/**
 * LGPD: registra a visualização de dado clínico. Repetições do mesmo usuário no mesmo
 * recurso em até 10 minutos não geram nova linha (recarregar a página não polui o log).
 */
export async function logAccess(user: CurrentUser, params: { patientId: string; resource: AccessResource; appointmentId?: string | null }) {
  const recent = await db.accessLog.findFirst({
    where: {
      clinicId: user.clinicId,
      patientId: params.patientId,
      userId: user.id,
      resource: params.resource,
      appointmentId: params.appointmentId ?? null,
      createdAt: { gt: new Date(Date.now() - DEDUPE_MS) },
    },
    select: { id: true },
  });
  if (recent) return;
  await db.accessLog.create({
    data: {
      clinicId: user.clinicId,
      patientId: params.patientId,
      appointmentId: params.appointmentId ?? null,
      resource: params.resource,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
    },
  });
}
