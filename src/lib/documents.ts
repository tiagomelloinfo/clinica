import type { Appointment, DocumentType, Role } from "@prisma/client";

export const DOC_LABEL: Record<DocumentType, string> = {
  PRESCRIPTION: "Receita",
  EXAM_REQUEST: "Pedido de exame",
  MEDICAL_CERTIFICATE: "Atestado",
  ATTENDANCE_DECLARATION: "Declaração de comparecimento",
};

export const DOC_TYPES = Object.keys(DOC_LABEL) as DocumentType[];

/** Documentos com informação clínica: só o profissional da consulta emite; atendente não vê */
export function isClinicalDoc(type: DocumentType) {
  return type !== "ATTENDANCE_DECLARATION";
}

export type PrescriptionContent = { items: string; notes: string | null };
export type ExamRequestContent = { exams: string; indication: string | null };
export type CertificateContent = {
  date: string; // dia do atendimento (YYYY-MM-DD)
  from: string; // HH:MM
  to: string;
  days: number; // dias de afastamento (0 = só o período do atendimento)
  startDate: string | null; // início do afastamento
  cid: string | null; // só com autorização do paciente
  notes: string | null;
};
export type DeclarationContent = { date: string; from: string; to: string; professionalName: string; purpose: string | null; companion: string | null };

type Who = { id: string; role: Role; isProvider: boolean };

/** Motivo pelo qual o usuário não pode emitir o documento para a consulta (ou null se pode) */
export function issueBlocker(user: Who, type: DocumentType, appt: Pick<Appointment, "professionalId" | "status">): string | null {
  if (appt.status === "CANCELED" || appt.status === "NO_SHOW") return "Consulta cancelada ou com falta: não é possível emitir documentos.";
  if (type === "ATTENDANCE_DECLARATION") {
    if (appt.status !== "COMPLETED" && appt.status !== "IN_PROGRESS") {
      return "A declaração só pode ser emitida depois que a consulta foi iniciada.";
    }
    return null;
  }
  if (!user.isProvider || appt.professionalId !== user.id) {
    return `Apenas o profissional responsável pela consulta emite ${DOC_LABEL[type].toLowerCase()}.`;
  }
  return null;
}

/** Quem pode ver/reimprimir: declarações, todos da clínica; documentos clínicos, só perfis clínicos */
export function canViewDoc(role: Role, type: DocumentType) {
  return !isClinicalDoc(type) || role === "PROFESSIONAL" || role === "ADMIN";
}

const UNITS = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const TENS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const HUNDREDS = ["", "cento", "duzentos", "trezentos"];

/** Número por extenso (0 a 399), para atestados: 3 → "três", 15 → "quinze", 120 → "cento e vinte" */
export function numberInWords(n: number): string {
  if (n < 20) return UNITS[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` e ${UNITS[n % 10]}` : "");
  if (n === 100) return "cem";
  const rest = n % 100;
  return HUNDREDS[Math.floor(n / 100)] + (rest ? ` e ${numberInWords(rest)}` : "");
}
