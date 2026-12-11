import "server-only";
import { db } from "./db";
import type { CurrentUser } from "./auth";
import { ROLE_LABEL } from "./auth";
import { ANAMNESIS_LABELS, PATIENT_LABELS, RECORD_LABELS, type Change } from "./audit";
import { ACCESS_LABEL } from "./access";
import { DOC_LABEL } from "./documents";
import { PAYMENT_LABEL, STATUS_LABEL, toNumber } from "./format";
import { formatDateTimeFull } from "./time";

type Field = { campo: string; valor: string | null };

/**
 * Reúne todos os dados pessoais e de saúde do paciente mantidos pela clínica (LGPD, art. 18 e 19),
 * em linguagem simples. Só dados da clínica ativa.
 */
export async function buildPatientExport(user: CurrentUser, patientId: string) {
  const tz = user.timezone;
  const dt = (d: Date | null | undefined) => (d ? formatDateTimeFull(d, tz) : null);
  const patient = await db.patient.findFirst({
    where: { id: patientId, clinicId: user.clinicId },
    include: {
      clinic: true,
      anamnesis: { include: { createdBy: { select: { name: true } }, updatedBy: { select: { name: true } } } },
      appointments: {
        include: {
          professional: { select: { name: true, specialty: true, registry: true } },
          service: { select: { name: true } },
          createdBy: { select: { name: true } },
          record: true,
          transactions: { where: { type: "INCOME" }, orderBy: { occurredAt: "asc" } },
        },
        orderBy: { startsAt: "desc" },
      },
      documents: { orderBy: { issuedAt: "desc" } },
      accessLogs: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!patient) return null;
  const [consentBy, audit] = await Promise.all([
    patient.consentRecordedById ? db.user.findUnique({ where: { id: patient.consentRecordedById }, select: { name: true } }) : null,
    db.auditLog.findMany({ where: { clinicId: user.clinicId, patientId }, orderBy: { createdAt: "desc" } }),
  ]);
  const fields = (labels: Record<string, string>, src: Record<string, unknown> | null): Field[] =>
    Object.entries(labels).map(([k, campo]) => ({ campo, valor: (src?.[k] as string | null | undefined) ?? null }));

  return {
    sobre: {
      descricao: "Relatório dos dados pessoais e de saúde do titular tratados pela clínica, emitido a pedido do titular (Lei 13.709/2018, arts. 18 e 19).",
      geradoEm: dt(new Date()),
      geradoPor: user.name,
      controlador: {
        nome: patient.clinic.name,
        cnpj: patient.clinic.document,
        endereco: patient.clinic.address,
        telefone: patient.clinic.phone,
        email: patient.clinic.email,
      },
      finalidade: "Prestação de serviços de saúde: agendamento, atendimento, registro clínico, emissão de documentos e cobrança.",
      compartilhamento: "Os dados não são compartilhados com terceiros pelo sistema. Acessos internos estão listados em “acessos”.",
    },
    titular: {
      [PATIENT_LABELS.name]: patient.name,
      [PATIENT_LABELS.document]: patient.document,
      [PATIENT_LABELS.birthDate]: patient.birthDate ? patient.birthDate.toISOString().slice(0, 10).split("-").reverse().join("/") : null,
      [PATIENT_LABELS.phone]: patient.phone,
      [PATIENT_LABELS.email]: patient.email,
      [PATIENT_LABELS.notes]: patient.notes,
      "Cadastrado em": dt(patient.createdAt),
    },
    consentimento: {
      registradoEm: dt(patient.consentAt),
      registradoPor: consentBy?.name ?? null,
      revogadoEm: dt(patient.consentRevokedAt),
    },
    anamnese: patient.anamnesis
      ? {
          campos: fields(ANAMNESIS_LABELS, patient.anamnesis as unknown as Record<string, unknown>),
          preenchidaEm: dt(patient.anamnesis.createdAt),
          preenchidaPor: patient.anamnesis.createdBy?.name ?? null,
          ultimaEdicaoEm: dt(patient.anamnesis.updatedAt),
          ultimaEdicaoPor: patient.anamnesis.updatedBy?.name ?? null,
        }
      : null,
    consultas: patient.appointments.map((a) => ({
      horarioMarcado: dt(a.startsAt),
      profissional: [a.professional.name, a.professional.specialty, a.professional.registry].filter(Boolean).join(" · "),
      servico: a.service?.name ?? null,
      status: STATUS_LABEL[a.status],
      agendadoEm: dt(a.createdAt),
      agendadoPor: a.createdBy?.name ?? null,
      confirmadoEm: dt(a.confirmedAt),
      inicioDaConsulta: dt(a.startedAt),
      fimDaConsulta: dt(a.endedAt),
      canceladoEm: dt(a.canceledAt),
      motivoDoCancelamento: a.cancelReason,
      faltaRegistradaEm: dt(a.noShowAt),
      valor: toNumber(a.price),
      registroClinico: a.record ? fields(RECORD_LABELS, a.record as unknown as Record<string, unknown>) : null,
      pagamentos: a.transactions.map((t) => ({ valor: toNumber(t.amount), forma: PAYMENT_LABEL[t.paymentMethod], pagoEm: dt(t.occurredAt) })),
    })),
    documentos: patient.documents.map((d) => ({
      tipo: DOC_LABEL[d.type],
      numero: d.number,
      emitidoEm: dt(d.issuedAt),
      emitidoPor: [d.issuedByName, d.issuedByInfo].filter(Boolean).join(" · "),
      conteudo: d.content,
    })),
    acessos: patient.accessLogs.map((l) => ({ quando: dt(l.createdAt), quem: l.userName, perfil: ROLE_LABEL[l.userRole], oQue: ACCESS_LABEL[l.resource] })),
    historicoDeAlteracoes: audit.map((e) => ({
      quando: dt(e.createdAt),
      quem: e.userName,
      perfil: ROLE_LABEL[e.userRole],
      acao: e.action,
      campos: ((e.changes ?? []) as unknown as Change[]).map((c) => c.label),
    })),
  };
}

export type PatientExport = NonNullable<Awaited<ReturnType<typeof buildPatientExport>>>;
