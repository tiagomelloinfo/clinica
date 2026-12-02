"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";
import { PATIENT_LABELS, audit, diff } from "@/lib/audit";

export async function savePatientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let createdId: string | null = null;
  const result = await run(async () => {
    const me = await assertUser();
    const id = optStr(fd, "id");
    const birth = optStr(fd, "birthDate");
    const data = {
      name: str(fd, "name", "Nome"),
      document: optStr(fd, "document"),
      phone: optStr(fd, "phone"),
      email: optStr(fd, "email"),
      notes: optStr(fd, "notes"),
      birthDate: birth ? new Date(`${birth}T00:00:00Z`) : null,
    };
    if (id) {
      const found = await db.patient.findFirst({ where: { id, clinicId: me.clinicId } });
      if (!found) throw new Error("Cliente não encontrado.");
      const changes = diff(found, data, PATIENT_LABELS);
      if (!changes.length) return "Nenhuma alteração.";
      await db.$transaction(async (tx) => {
        await tx.patient.update({ where: { id }, data });
        await audit(tx, { user: me, entity: "PATIENT", entityId: id, action: "Alterou dados cadastrais", changes, patientId: id });
      });
      revalidatePath(`/pacientes/${id}`);
    } else {
      // consentimento pode ser registrado já no cadastro
      const consent = fd.get("consent") === "on";
      await db.$transaction(async (tx) => {
        const p = await tx.patient.create({
          data: { ...data, clinicId: me.clinicId, ...(consent ? { consentAt: new Date(), consentRecordedById: me.id } : {}) },
        });
        createdId = p.id;
        await audit(tx, {
          user: me,
          entity: "PATIENT",
          entityId: p.id,
          action: "Cadastrou cliente",
          changes: diff(null, { ...data, ...(consent ? { consentAt: p.consentAt } : {}) }, PATIENT_LABELS),
          patientId: p.id,
        });
      });
    }
    revalidatePath("/pacientes");
    return "Cliente salvo.";
  });
  if (createdId && !result?.error) redirect(`/pacientes/${createdId}`);
  return result;
}

/** Registra ou revoga o consentimento LGPD do paciente */
export async function setConsentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser();
    const id = str(fd, "id");
    const patient = await db.patient.findFirst({ where: { id, clinicId: me.clinicId } });
    if (!patient) throw new Error("Cliente não encontrado.");
    const grant = fd.get("grant") === "1";
    const now = new Date();
    const data = grant
      ? { consentAt: now, consentRecordedById: me.id, consentRevokedAt: null }
      : { consentRevokedAt: now };
    if (!grant && (!patient.consentAt || patient.consentRevokedAt)) throw new Error("Não há consentimento ativo para revogar.");
    await db.$transaction(async (tx) => {
      await tx.patient.update({ where: { id }, data });
      await audit(tx, {
        user: me,
        entity: "PATIENT",
        entityId: id,
        action: grant ? "Registrou consentimento LGPD" : "Registrou revogação do consentimento LGPD",
        changes: diff(patient, data, PATIENT_LABELS),
        patientId: id,
      });
    });
    revalidatePath(`/pacientes/${id}`);
    return grant ? "Consentimento registrado." : "Revogação registrada.";
  });
}
