import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { issueDocumentAction } from "@/app/actions/documents";
import { buildPatientExport } from "@/lib/patient-export";
import { confirmationList } from "@/lib/confirmations";
import { GET as exportJson } from "@/app/api/pacientes/[id]/exportar/route";
import { numberInWords } from "@/lib/documents";
import { form, loginAs, resetDb, sp, twoClinics } from "../helpers";

beforeEach(resetDb);

/** Executa a action; se redirecionou (sucesso), devolve o destino */
async function issue(fields: Record<string, string>) {
  try {
    const res = await issueDocumentAction(undefined, form(fields));
    return { error: res?.error };
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return { redirect: digest.split(";")[2] };
    throw e;
  }
}

async function scenario() {
  const s = await twoClinics();
  const done = await db.appointment.create({
    data: {
      clinicId: s.A.id, professionalId: s.bia.id, patientId: s.patientA.id, status: "COMPLETED",
      startsAt: sp("2026-11-02", "09:00"), endsAt: sp("2026-11-02", "10:00"),
      startedAt: sp("2026-11-02", "09:05"), endedAt: sp("2026-11-02", "09:40"),
    },
  });
  const future = await db.appointment.create({
    data: { clinicId: s.A.id, professionalId: s.bia.id, patientId: s.patientA.id, startsAt: sp("2027-03-01", "09:00"), endsAt: sp("2027-03-01", "10:00") },
  });
  return { ...s, done, future };
}

describe("documentos", () => {
  it("profissional da consulta emite receita com numeração sequencial e auditoria", async () => {
    const { A, bia, done } = await scenario();
    loginAs(bia.id, A.id);
    const r1 = await issue({ appointmentId: done.id, type: "PRESCRIPTION", items: "Dipirona 500 mg" });
    const r2 = await issue({ appointmentId: done.id, type: "EXAM_REQUEST", exams: "Hemograma" });
    expect(r1.redirect).toMatch(/^\/imprimir\/documento\//);
    expect(r2.redirect).toMatch(/^\/imprimir\/documento\//);
    const docs = await db.clinicalDocument.findMany({ orderBy: { number: "asc" } });
    expect(docs.map((d) => [d.type, d.number])).toEqual([["PRESCRIPTION", 1], ["EXAM_REQUEST", 2]]);
    expect(docs[0].issuedByName).toBe("Dra. Bia");
    expect(await db.auditLog.count({ where: { entity: "DOCUMENT" } })).toBe(2);
  });

  it("atendente e administrador não emitem documento clínico; atendente emite declaração", async () => {
    const { A, adminA, recepA, done } = await scenario();
    loginAs(recepA.id, A.id);
    expect((await issue({ appointmentId: done.id, type: "PRESCRIPTION", items: "x" })).error).toMatch(/profissional responsável/);
    loginAs(adminA.id, A.id);
    expect((await issue({ appointmentId: done.id, type: "MEDICAL_CERTIFICATE", text: "x", days: "1", startDate: "2026-11-02" })).error).toMatch(/profissional responsável/);
    loginAs(recepA.id, A.id);
    expect((await issue({ appointmentId: done.id, type: "ATTENDANCE_DECLARATION" })).redirect).toBeTruthy();
    const decl = await db.clinicalDocument.findFirstOrThrow();
    expect(decl.content).toMatchObject({ date: "2026-11-02", from: "09:05", to: "09:40", professionalName: "Dra. Bia" }); // horário real
  });

  it("declaração só depois de iniciada", async () => {
    const { A, bia, future } = await scenario();
    loginAs(bia.id, A.id);
    expect((await issue({ appointmentId: future.id, type: "ATTENDANCE_DECLARATION" })).error).toMatch(/depois que a consulta foi iniciada/);
  });

  it("atestado guarda o texto do médico exatamente como digitado", async () => {
    const { A, bia, done } = await scenario();
    loginAs(bia.id, A.id);
    expect((await issue({ appointmentId: done.id, type: "MEDICAL_CERTIFICATE", text: "  " })).error).toMatch(/Texto do atestado/);
    expect((await issue({ appointmentId: done.id, type: "MEDICAL_CERTIFICATE", text: "x", days: "2" })).error).toMatch(/Início do afastamento/);
    const text = "Atesto que o paciente esteve em consulta.\nRepouso recomendado.";
    expect((await issue({ appointmentId: done.id, type: "MEDICAL_CERTIFICATE", text, days: "2", startDate: "2026-11-02" })).redirect).toBeTruthy();
    const doc = await db.clinicalDocument.findFirstOrThrow({ where: { type: "MEDICAL_CERTIFICATE" } });
    expect(doc.content).toEqual({ text, days: 2, startDate: "2026-11-02" });
  });

  it("não emite documento para consulta de outra clínica", async () => {
    const { B, bia, patientB, A } = await scenario();
    const apptB = await db.appointment.create({
      data: { clinicId: B.id, professionalId: bia.id, patientId: patientB.id, status: "COMPLETED", startsAt: sp("2026-11-03", "09:00"), endsAt: sp("2026-11-03", "10:00") },
    });
    loginAs(bia.id, A.id); // atuando na clínica A
    expect((await issue({ appointmentId: apptB.id, type: "PRESCRIPTION", items: "x" })).error).toBe("Consulta não encontrada.");
  });

  it("escreve números por extenso", () => {
    expect([1, 2, 15, 21, 100, 120, 365].map(numberInWords)).toEqual(["um", "dois", "quinze", "vinte e um", "cem", "cento e vinte", "trezentos e sessenta e cinco"]);
  });
});

describe("confirmações", () => {
  it("lista só agendadas e confirmadas do dia, da clínica", async () => {
    const { A, B, bia, patientA, patientB } = await twoClinics();
    const mk = (clinicId: string, patientId: string, hhmm: string, status: "SCHEDULED" | "CONFIRMED" | "CANCELED") =>
      db.appointment.create({ data: { clinicId, professionalId: bia.id, patientId, status, startsAt: sp("2027-03-01", hhmm), endsAt: sp("2027-03-01", hhmm.replace(/^(\d\d)/, (h) => String(Number(h) + 1).padStart(2, "0"))) } });
    await mk(A.id, patientA.id, "08:00", "SCHEDULED");
    await mk(A.id, patientA.id, "10:00", "CONFIRMED");
    await mk(A.id, patientA.id, "12:00", "CANCELED");
    await mk(B.id, patientB.id, "14:00", "SCHEDULED");
    const list = await confirmationList(A.id, "2027-03-01", "America/Sao_Paulo");
    expect(list.map((a) => a.status)).toEqual(["SCHEDULED", "CONFIRMED"]);
  });
});

describe("exportação LGPD", () => {
  it("reúne os dados do paciente e não exporta paciente de outra clínica", async () => {
    const { A, adminA, patientA, patientB } = await twoClinics();
    await db.anamnesis.create({ data: { clinicId: A.id, patientId: patientA.id, allergies: "Penicilina" } });
    loginAs(adminA.id, A.id);
    const me = (await getCurrentUser())!;
    const data = await buildPatientExport(me, patientA.id);
    expect(data?.titular["Nome"]).toBe("Paciente A");
    expect(data?.anamnese?.campos.find((c) => c.campo === "Alergias")?.valor).toBe("Penicilina");
    expect(await buildPatientExport(me, patientB.id)).toBeNull();
  });

  it("arquivo JSON só para administrador, com registro de acesso", async () => {
    const { A, adminA, recepA, patientA, patientB } = await twoClinics();
    const call = (id: string) => exportJson(new Request("http://x"), { params: Promise.resolve({ id }) });
    loginAs(recepA.id, A.id);
    expect((await call(patientA.id)).status).toBe(403);
    loginAs(null);
    expect((await call(patientA.id)).status).toBe(401);
    loginAs(adminA.id, A.id);
    expect((await call(patientB.id)).status).toBe(404);
    const res = await call(patientA.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="dados-paciente-a.json"');
    expect(await db.accessLog.count({ where: { resource: "DATA_EXPORT", patientId: patientA.id } })).toBe(1);
  });
});
