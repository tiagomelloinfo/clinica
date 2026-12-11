"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { DocumentType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";
import { audit } from "@/lib/audit";
import {
  DOC_LABEL,
  DOC_TYPES,
  issueBlocker,
  type CertificateContent,
  type DeclarationContent,
  type ExamRequestContent,
  type PrescriptionContent,
} from "@/lib/documents";
import { formatMinutes, isoDateOf, minuteOfDay } from "@/lib/time";

/** Emite um documento a partir de uma consulta e abre a página de impressão */
export async function issueDocumentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let docId: string | null = null;
  const result = await run(async () => {
    const me = await assertUser();
    const type = str(fd, "type") as DocumentType;
    if (!DOC_TYPES.includes(type)) throw new Error("Tipo de documento inválido.");
    const appt = await db.appointment.findFirst({
      where: { id: str(fd, "appointmentId"), clinicId: me.clinicId },
      include: { professional: { select: { name: true, specialty: true, registry: true } } },
    });
    if (!appt) throw new Error("Consulta não encontrada.");
    if (me.role === "PROFESSIONAL" && appt.professionalId !== me.id && type !== "ATTENDANCE_DECLARATION") {
      throw new Error("Esta consulta não é sua.");
    }
    const blocker = issueBlocker(me, type, appt);
    if (blocker) throw new Error(blocker);

    // horário real do atendimento, quando registrado; senão o marcado
    const tz = me.timezone;
    const start = appt.startedAt ?? appt.startsAt;
    const end = appt.endedAt ?? appt.endsAt;
    const when = { date: isoDateOf(start, tz), from: formatMinutes(minuteOfDay(start, tz)), to: formatMinutes(minuteOfDay(end, tz)) };

    let content: PrescriptionContent | ExamRequestContent | CertificateContent | DeclarationContent;
    switch (type) {
      case "PRESCRIPTION":
        content = { items: str(fd, "items", "Prescrição"), notes: optStr(fd, "notes") };
        break;
      case "EXAM_REQUEST":
        content = { exams: str(fd, "exams", "Exames solicitados"), indication: optStr(fd, "indication") };
        break;
      case "MEDICAL_CERTIFICATE": {
        const days = Number(fd.get("days") ?? 0);
        if (!Number.isInteger(days) || days < 0 || days > 365) throw new Error("Dias de afastamento inválidos (0 a 365).");
        const cid = optStr(fd, "cid");
        if (cid && fd.get("cidAuthorized") !== "on") {
          throw new Error("O CID só pode constar no atestado com autorização expressa do paciente. Marque a autorização ou deixe o CID em branco.");
        }
        content = { ...when, days, startDate: days > 0 ? str(fd, "startDate", "Início do afastamento") : null, cid, notes: optStr(fd, "notes") };
        break;
      }
      case "ATTENDANCE_DECLARATION":
        content = { ...when, professionalName: appt.professional.name, purpose: optStr(fd, "purpose"), companion: optStr(fd, "companion") };
        break;
    }

    const issuer = await db.user.findUniqueOrThrow({ where: { id: me.id }, select: { specialty: true, registry: true } });
    const issuerInfo = type === "ATTENDANCE_DECLARATION" ? null : [issuer.specialty, issuer.registry].filter(Boolean).join(" · ") || null;

    await db.$transaction(async (tx) => {
      // numeração sequencial por clínica, atômica
      const { documentSeq } = await tx.clinic.update({ where: { id: me.clinicId }, data: { documentSeq: { increment: 1 } }, select: { documentSeq: true } });
      const doc = await tx.clinicalDocument.create({
        data: {
          clinicId: me.clinicId,
          number: documentSeq,
          type,
          patientId: appt.patientId,
          appointmentId: appt.id,
          issuedById: me.id,
          issuedByName: me.name,
          issuedByInfo: issuerInfo,
          content: content as unknown as Prisma.InputJsonValue,
        },
      });
      await audit(tx, {
        user: me,
        entity: "DOCUMENT",
        entityId: doc.id,
        action: `Emitiu ${DOC_LABEL[type].toLowerCase()} nº ${documentSeq}`,
        changes: [],
        patientId: appt.patientId,
        appointmentId: appt.id,
      });
      docId = doc.id;
    });
    revalidatePath(`/agenda/${appt.id}`);
  });
  if (docId) redirect(`/imprimir/documento/${docId}`);
  return result;
}
