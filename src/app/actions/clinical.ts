"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, optStr, str, type ActionState } from "@/lib/forms";
import { ANAMNESIS_LABELS, RECORD_LABELS, audit, diff } from "@/lib/audit";

function readFields(fd: FormData, labels: Record<string, string>) {
  return Object.fromEntries(Object.keys(labels).map((k) => [k, optStr(fd, k)])) as Record<string, string | null>;
}

/** Cria/atualiza a ficha de anamnese. Somente profissionais de saúde editam. */
export async function saveAnamnesisAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser();
    if (!me.isProvider) throw new Error("Apenas profissionais de saúde editam a anamnese.");
    const patientId = str(fd, "patientId");
    const patient = await db.patient.findFirst({ where: { id: patientId, clinicId: me.clinicId }, include: { anamnesis: true } });
    if (!patient) throw new Error("Cliente não encontrado.");

    const data = readFields(fd, ANAMNESIS_LABELS);
    const changes = diff(patient.anamnesis, data, ANAMNESIS_LABELS);
    if (!changes.length) return "Nenhuma alteração.";

    await db.$transaction(async (tx) => {
      const saved = await tx.anamnesis.upsert({
        where: { patientId },
        create: { ...data, clinicId: me.clinicId, patientId, createdById: me.id, updatedById: me.id },
        update: { ...data, updatedById: me.id },
      });
      await audit(tx, {
        user: me,
        entity: "ANAMNESIS",
        entityId: saved.id,
        action: patient.anamnesis ? "Alterou a ficha de anamnese" : "Preencheu a ficha de anamnese",
        changes,
        patientId,
      });
    });
    revalidatePath(`/pacientes/${patientId}`);
    return "Ficha de anamnese salva.";
  });
}

/** Prontuário da consulta. Somente o profissional responsável pelo atendimento edita. */
export async function saveRecordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser();
    if (!me.isProvider) throw new Error("Apenas profissionais de saúde registram consultas.");
    const appointmentId = str(fd, "appointmentId");
    const appt = await db.appointment.findFirst({
      where: { id: appointmentId, clinicId: me.clinicId },
      include: { record: true },
    });
    if (!appt) throw new Error("Consulta não encontrada.");
    if (appt.professionalId !== me.id) throw new Error("Apenas o profissional responsável pode registrar esta consulta.");
    if (appt.status === "CANCELED" || appt.status === "NO_SHOW") {
      throw new Error("Não é possível registrar prontuário de consulta cancelada ou com falta.");
    }

    const data = readFields(fd, RECORD_LABELS);
    const changes = diff(appt.record, data, RECORD_LABELS);
    if (!changes.length) return "Nenhuma alteração.";

    await db.$transaction(async (tx) => {
      const saved = await tx.consultationRecord.upsert({
        where: { appointmentId },
        create: { ...data, clinicId: me.clinicId, appointmentId, patientId: appt.patientId, createdById: me.id, updatedById: me.id },
        update: { ...data, updatedById: me.id },
      });
      await audit(tx, {
        user: me,
        entity: "CONSULTATION_RECORD",
        entityId: saved.id,
        action: appt.record ? "Alterou o registro da consulta" : "Registrou a consulta",
        changes,
        patientId: appt.patientId,
        appointmentId,
      });
    });
    revalidatePath(`/agenda/${appointmentId}`);
    revalidatePath(`/pacientes/${appt.patientId}`);
    return "Registro da consulta salvo.";
  });
}
