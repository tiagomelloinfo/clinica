import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { assertUser, getCurrentUser } from "@/lib/auth";
import { logAccess } from "@/lib/access";
import { savePatientAction, setConsentAction } from "@/app/actions/patients";
import { createAppointmentAction } from "@/app/actions/appointments";
import { saveAnamnesisAction, saveRecordAction } from "@/app/actions/clinical";
import { inviteMemberAction, updateMembershipAction } from "@/app/actions/team";
import { respondInviteAction, selectClinicAction } from "@/app/actions/auth";
import { form, loginAs, makeUser, resetDb, sp, twoClinics } from "../helpers";

beforeEach(resetDb);

/** redirect() do Next lança um erro cujo digest contém o destino */
async function redirectTarget(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
  return null;
}

describe("sessão e vínculo", () => {
  it("exige vínculo ativo com a clínica da sessão", async () => {
    const { A, B, adminA, bia } = await twoClinics();
    loginAs(adminA.id, B.id); // admin da A tentando entrar na B
    expect(await getCurrentUser()).toBeNull();
    await expect(assertUser()).rejects.toThrow(/sem vínculo ativo/);

    loginAs(bia.id, A.id);
    expect((await getCurrentUser())?.clinicId).toBe(A.id);
    await db.membership.update({ where: { userId_clinicId: { userId: bia.id, clinicId: A.id } }, data: { status: "INACTIVE" } });
    expect(await getCurrentUser()).toBeNull(); // desvinculado perde o acesso na hora
  });

  it("não troca para clínica sem vínculo", async () => {
    const { B, adminA } = await twoClinics();
    loginAs(adminA.id, null);
    expect(await redirectTarget(selectClinicAction(form({ clinicId: B.id })))).toBe("/clinicas?erro=vinculo");
  });

  it("convite para conta existente só vale depois de aceito", async () => {
    const { A, adminA } = await twoClinics();
    const paulo = await makeUser("Dr. Paulo", { isProfessional: true });

    loginAs(adminA.id, A.id);
    const res = await inviteMemberAction(undefined, form({ email: paulo.email, role: "PROFESSIONAL" }));
    expect(res?.ok).toMatch(/pendente/);

    loginAs(paulo.id, A.id);
    expect(await getCurrentUser()).toBeNull();
    const m = await db.membership.findFirstOrThrow({ where: { userId: paulo.id, clinicId: A.id } });
    loginAs(paulo.id, null);
    await respondInviteAction(undefined, form({ membershipId: m.id, accept: "1" }));
    loginAs(paulo.id, A.id);
    expect((await getCurrentUser())?.role).toBe("PROFESSIONAL");
  });

  it("não deixa a clínica sem administrador", async () => {
    const { A, adminA } = await twoClinics();
    loginAs(adminA.id, A.id);
    const m = await db.membership.findFirstOrThrow({ where: { userId: adminA.id, clinicId: A.id } });
    const res = await updateMembershipAction(undefined, form({ membershipId: m.id, role: "PROFESSIONAL", active: "on" }));
    expect(res?.error).toMatch(/pelo menos um administrador/);
  });
});

describe("pacientes de uma clínica não são visíveis em outra", () => {
  it("não edita paciente de outra clínica", async () => {
    const { A, bia, patientB } = await twoClinics();
    loginAs(bia.id, A.id); // Bia também atende na B, mas está atuando na A
    const res = await savePatientAction(undefined, form({ id: patientB.id, name: "Alterado" }));
    expect(res?.error).toBe("Cliente não encontrado.");
    expect((await db.patient.findUniqueOrThrow({ where: { id: patientB.id } })).name).toBe("Paciente B");
  });

  it("não agenda paciente de outra clínica", async () => {
    const { A, adminA, bia, patientB } = await twoClinics();
    loginAs(adminA.id, A.id);
    const res = await createAppointmentAction(
      undefined,
      form({ professionalId: bia.id, patientId: patientB.id, date: "2027-03-01", time: "09:00", durationMin: "30" }),
    );
    expect(res?.error).toBe("Cliente inválido.");
  });

  it("não lê nem grava anamnese de paciente de outra clínica", async () => {
    const { A, bia, patientB } = await twoClinics();
    loginAs(bia.id, A.id);
    const res = await saveAnamnesisAction(undefined, form({ patientId: patientB.id, allergies: "x" }));
    expect(res?.error).toBe("Cliente não encontrado.");
    expect(await db.anamnesis.count()).toBe(0);
  });

  it("aviso de conflito em outra clínica não revela o paciente", async () => {
    const { A, B, adminA, bia, patientA, patientB } = await twoClinics();
    await db.appointment.create({
      data: { clinicId: B.id, professionalId: bia.id, patientId: patientB.id, startsAt: sp("2027-03-01", "09:00"), endsAt: sp("2027-03-01", "10:00") },
    });
    loginAs(adminA.id, A.id);
    const res = await createAppointmentAction(
      undefined,
      form({ professionalId: bia.id, patientId: patientA.id, date: "2027-03-01", time: "09:30", durationMin: "30" }),
    );
    expect(res?.error).toBe("O profissional tem um compromisso em outra clínica nesse horário.");
    expect(res?.error).not.toContain("Paciente B");
  });
});

describe("permissões e trilhas", () => {
  it("atendente não edita anamnese; profissional edita e fica auditado", async () => {
    const { A, recepA, bia, patientA } = await twoClinics();
    loginAs(recepA.id, A.id);
    expect((await saveAnamnesisAction(undefined, form({ patientId: patientA.id, allergies: "x" })))?.error).toMatch(/Apenas profissionais/);

    loginAs(bia.id, A.id);
    await saveAnamnesisAction(undefined, form({ patientId: patientA.id, allergies: "Penicilina" }));
    await saveAnamnesisAction(undefined, form({ patientId: patientA.id, allergies: "Penicilina e dipirona" }));
    const logs = await db.auditLog.findMany({ where: { entity: "ANAMNESIS" }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.action)).toEqual(["Preencheu a ficha de anamnese", "Alterou a ficha de anamnese"]);
    expect(logs[1].userName).toBe("Dra. Bia");
    expect(logs[1].changes).toEqual([{ field: "allergies", label: "Alergias", from: "Penicilina", to: "Penicilina e dipirona" }]);
  });

  it("só o profissional da consulta registra o prontuário", async () => {
    const { A, adminA, bia, patientA } = await twoClinics();
    const other = await makeUser("Dr. Outro", { isProfessional: true });
    await db.membership.create({ data: { userId: other.id, clinicId: A.id, role: "PROFESSIONAL" } });
    const appt = await db.appointment.create({
      data: { clinicId: A.id, professionalId: bia.id, patientId: patientA.id, startsAt: sp("2027-03-01", "09:00"), endsAt: sp("2027-03-01", "10:00") },
    });
    loginAs(other.id, A.id);
    expect((await saveRecordAction(undefined, form({ appointmentId: appt.id, analysis: "x" })))?.error).toMatch(/profissional responsável/);
    loginAs(adminA.id, A.id);
    expect((await saveRecordAction(undefined, form({ appointmentId: appt.id, analysis: "x" })))?.error).toMatch(/Apenas profissionais/);
    loginAs(bia.id, A.id);
    expect((await saveRecordAction(undefined, form({ appointmentId: appt.id, analysis: "Estável" })))?.ok).toBeTruthy();
  });

  it("agendamento em horário bloqueado é recusado", async () => {
    const { A, adminA, bia, patientA } = await twoClinics();
    await db.scheduleBlock.create({
      data: { clinicId: A.id, professionalId: bia.id, kind: "VACATION", reason: "Viagem", startsAt: sp("2027-03-01", "00:00"), endsAt: sp("2027-03-06", "00:00") },
    });
    loginAs(adminA.id, A.id);
    const res = await createAppointmentAction(
      undefined,
      form({ professionalId: bia.id, patientId: patientA.id, date: "2027-03-03", time: "10:00", durationMin: "30" }),
    );
    expect(res?.error).toBe("Horário bloqueado: Férias (Viagem).");
  });

  it("consentimento e registro de acesso (sem duplicar em 10 minutos)", async () => {
    const { A, recepA, bia, patientA } = await twoClinics();
    loginAs(recepA.id, A.id);
    await setConsentAction(undefined, form({ id: patientA.id, grant: "1" }));
    expect((await db.patient.findUniqueOrThrow({ where: { id: patientA.id } })).consentAt).not.toBeNull();
    expect(await db.auditLog.count({ where: { entity: "PATIENT", action: "Registrou consentimento LGPD" } })).toBe(1);

    loginAs(bia.id, A.id);
    const me = (await getCurrentUser())!;
    await logAccess(me, { patientId: patientA.id, resource: "ANAMNESIS" });
    await logAccess(me, { patientId: patientA.id, resource: "ANAMNESIS" });
    await logAccess(me, { patientId: patientA.id, resource: "CLINICAL_HISTORY" });
    expect(await db.accessLog.count()).toBe(2);
  });
});
