import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { findBlock, findConflict, getFreeSlots, hoursReport } from "@/lib/schedule";
import { resetDb, sp, twoClinics } from "../helpers";

const TZ = "America/Sao_Paulo";

beforeEach(resetDb);
afterAll(() => vi.useRealTimers());

describe("horários livres", () => {
  it("descontam compromissos em outra clínica e bloqueios", async () => {
    const { A, B, bia, patientB } = await twoClinics();
    // segunda-feira 09:00–12:00 na clínica A
    await db.availability.create({ data: { clinicId: A.id, professionalId: bia.id, weekday: 1, startMinute: 540, endMinute: 720 } });
    // 10:00–10:30 ocupada na clínica B
    await db.appointment.create({
      data: { clinicId: B.id, professionalId: bia.id, patientId: patientB.id, startsAt: sp("2027-03-01", "10:00"), endsAt: sp("2027-03-01", "10:30") },
    });
    // 11:00–12:00 bloqueada na clínica A
    await db.scheduleBlock.create({
      data: { clinicId: A.id, professionalId: bia.id, kind: "OTHER", startsAt: sp("2027-03-01", "11:00"), endsAt: sp("2027-03-01", "12:00") },
    });

    const slots = await getFreeSlots({ clinicId: A.id, professionalId: bia.id, date: "2027-03-01", durationMin: 30, tz: TZ });
    expect(slots).toEqual([540, 570, 630]); // 09:00, 09:30, 10:30
  });
});

describe("conflitos e bloqueios", () => {
  it("diferencia conflito na mesma clínica e em outra, sem expor detalhes", async () => {
    const { A, B, bia, patientA, patientB } = await twoClinics();
    await db.appointment.create({
      data: { clinicId: B.id, professionalId: bia.id, patientId: patientB.id, startsAt: sp("2027-03-02", "14:00"), endsAt: sp("2027-03-02", "15:00") },
    });
    await db.appointment.create({
      data: { clinicId: A.id, professionalId: bia.id, patientId: patientA.id, startsAt: sp("2027-03-02", "09:00"), endsAt: sp("2027-03-02", "10:00") },
    });
    const check = (from: string, to: string) =>
      findConflict({ clinicId: A.id, professionalId: bia.id, startsAt: sp("2027-03-02", from), endsAt: sp("2027-03-02", to) });
    expect(await check("14:30", "15:30")).toBe("other");
    expect(await check("09:30", "10:30")).toBe("same");
    expect(await check("10:00", "11:00")).toBeNull(); // encosta, não sobrepõe
  });

  it("agendamentos cancelados não ocupam horário", async () => {
    const { A, bia, patientA } = await twoClinics();
    await db.appointment.create({
      data: { clinicId: A.id, professionalId: bia.id, patientId: patientA.id, status: "CANCELED", startsAt: sp("2027-03-02", "09:00"), endsAt: sp("2027-03-02", "10:00") },
    });
    expect(await findConflict({ clinicId: A.id, professionalId: bia.id, startsAt: sp("2027-03-02", "09:00"), endsAt: sp("2027-03-02", "10:00") })).toBeNull();
  });

  it("feriado da clínica bloqueia todos os profissionais, só nessa clínica", async () => {
    const { A, B, bia } = await twoClinics();
    await db.scheduleBlock.create({ data: { clinicId: A.id, kind: "HOLIDAY", startsAt: sp("2027-12-25", "00:00"), endsAt: sp("2027-12-26", "00:00") } });
    const params = { professionalId: bia.id, startsAt: sp("2027-12-25", "10:00"), endsAt: sp("2027-12-25", "11:00") };
    expect((await findBlock({ ...params, clinicId: A.id }))?.kind).toBe("HOLIDAY");
    expect(await findBlock({ ...params, clinicId: B.id })).toBeNull();
  });
});

describe("relatório de horas", () => {
  it("desconta bloqueios, usa o horário real e ignora outras clínicas", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z")); // a semana de 02 a 06/11 já passou

    const { A, B, bia, patientA, patientB } = await twoClinics();
    // segunda (02/11) e quarta (04/11), 09:00–17:00 na clínica A = 16h declaradas
    for (const weekday of [1, 3]) {
      await db.availability.create({ data: { clinicId: A.id, professionalId: bia.id, weekday, startMinute: 540, endMinute: 1020 } });
    }
    // quarta é feriado na clínica A
    await db.scheduleBlock.create({ data: { clinicId: A.id, kind: "HOLIDAY", startsAt: sp("2026-11-04", "00:00"), endsAt: sp("2026-11-05", "00:00") } });
    // atendimento marcado 09:00–10:00, realizado 09:05–09:50 (45 min)
    await db.appointment.create({
      data: {
        clinicId: A.id, professionalId: bia.id, patientId: patientA.id, status: "COMPLETED",
        startsAt: sp("2026-11-02", "09:00"), endsAt: sp("2026-11-02", "10:00"),
        startedAt: sp("2026-11-02", "09:05"), endedAt: sp("2026-11-02", "09:50"),
      },
    });
    // atendimento na clínica B não entra no relatório da A
    await db.appointment.create({
      data: { clinicId: B.id, professionalId: bia.id, patientId: patientB.id, status: "COMPLETED", startsAt: sp("2026-11-02", "13:00"), endsAt: sp("2026-11-02", "14:00") },
    });

    const [row] = await hoursReport({ clinicId: A.id, from: "2026-11-02", to: "2026-11-06", tz: TZ, professionalId: bia.id });
    vi.useRealTimers();

    expect(row.availableMin).toBe(8 * 60);
    expect(row.blockedMin).toBe(8 * 60);
    expect(row.attendedMin).toBe(45);
    expect(row.idleMin).toBe(8 * 60 - 45);
    expect(row.appointmentsCompleted).toBe(1);
    expect(row.occupancy).toBeCloseTo(45 / 480);
  });
});
