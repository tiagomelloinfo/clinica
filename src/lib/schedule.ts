import "server-only";
import { db } from "./db";
import { providerMembershipWhere } from "./members";
import {
  addDays,
  dayRange,
  diffDays,
  intersectionLength,
  isoDateOf,
  localToInstant,
  mergeIntervals,
  minuteOfDay,
  subtractIntervals,
  totalLength,
  weekdayOf,
  type Interval,
} from "./time";

/** Status que ocupam horário na agenda */
export const BUSY_STATUSES = ["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "COMPLETED"] as const;

type Avail = { weekday: number; startMinute: number; endMinute: number };

export function availabilityFor(avails: Avail[], weekday: number): Interval[] {
  return mergeIntervals(
    avails.filter((a) => a.weekday === weekday).map((a) => ({ start: a.startMinute, end: a.endMinute })),
  );
}

/** Converte um período em intervalos de minutos por dia local (suporta virar a meia-noite) */
export function splitByDay(startsAt: Date, endsAt: Date, tz: string): Map<string, Interval[]> {
  const out = new Map<string, Interval[]>();
  let day = isoDateOf(startsAt, tz);
  const lastDay = isoDateOf(new Date(endsAt.getTime() - 1), tz);
  while (day <= lastDay) {
    const { start, end } = dayRange(day, tz);
    const s = Math.max(start.getTime(), startsAt.getTime());
    const e = Math.min(end.getTime(), endsAt.getTime());
    if (e > s) {
      const startMin = minuteOfDay(new Date(s), tz);
      const endMin = e === end.getTime() ? 24 * 60 : minuteOfDay(new Date(e), tz);
      const list = out.get(day) ?? [];
      list.push({ start: startMin, end: endMin });
      out.set(day, list);
    }
    day = addDays(day, 1);
  }
  return out;
}

type Block = { professionalId: string | null; startsAt: Date; endsAt: Date };

/** Bloqueios (do profissional ou da clínica inteira) que tocam o período */
export function loadBlocks(clinicId: string, professionalIds: string[], start: Date, end: Date) {
  return db.scheduleBlock.findMany({
    where: {
      clinicId,
      OR: [{ professionalId: null }, { professionalId: { in: professionalIds } }],
      startsAt: { lt: end },
      endsAt: { gt: start },
    },
    orderBy: { startsAt: "asc" },
  });
}

/** Intervalos bloqueados de um profissional em um dia (minutos do dia local) */
export function blockedIntervals(blocks: Block[], professionalId: string, day: string, tz: string): Interval[] {
  return mergeIntervals(
    blocks
      .filter((b) => b.professionalId === null || b.professionalId === professionalId)
      .flatMap((b) => splitByDay(b.startsAt, b.endsAt, tz).get(day) ?? []),
  );
}

/** Retorna o bloqueio que impede um atendimento no período, se houver */
export async function findBlock(params: { clinicId: string; professionalId: string; startsAt: Date; endsAt: Date }) {
  return db.scheduleBlock.findFirst({
    where: {
      clinicId: params.clinicId,
      OR: [{ professionalId: null }, { professionalId: params.professionalId }],
      startsAt: { lt: params.endsAt },
      endsAt: { gt: params.startsAt },
    },
  });
}

/**
 * Horários livres de um profissional em um dia: disponibilidade menos agendamentos,
 * fatiados no tamanho da duração pedida (passo = duração, mínimo 5 min).
 */
export async function getFreeSlots(params: {
  clinicId: string;
  professionalId: string;
  date: string;
  durationMin: number;
  tz: string;
  ignoreAppointmentId?: string;
}) {
  const { clinicId, professionalId, date, durationMin, tz } = params;
  const { start, end } = dayRange(date, tz);
  const [avails, blocks, appts] = await Promise.all([
    db.availability.findMany({ where: { clinicId, professionalId, weekday: weekdayOf(date) } }),
    loadBlocks(clinicId, [professionalId], start, end),
    // compromissos do profissional em QUALQUER clínica ocupam o horário (sem expor dados de outras clínicas)
    db.appointment.findMany({
      select: { startsAt: true, endsAt: true },
      where: {
        professionalId,
        status: { in: [...BUSY_STATUSES] },
        startsAt: { lt: end },
        endsAt: { gt: start },
        ...(params.ignoreAppointmentId ? { id: { not: params.ignoreAppointmentId } } : {}),
      },
    }),
  ]);

  const busy = [
    ...appts.flatMap((a) => splitByDay(a.startsAt, a.endsAt, tz).get(date) ?? []),
    ...blockedIntervals(blocks, professionalId, date, tz),
  ];
  const free = subtractIntervals(availabilityFor(avails, weekdayOf(date)), busy);

  const now = new Date();
  const step = Math.max(5, Math.min(durationMin, 30));
  const slots: number[] = [];
  for (const iv of free) {
    for (let t = iv.start; t + durationMin <= iv.end; t += step) {
      if (localToInstant(date, t, tz) > now) slots.push(t);
    }
  }
  return slots;
}

/**
 * Verifica conflito com outro compromisso do mesmo profissional, em qualquer clínica.
 * Retorna "same" (nesta clínica), "other" (em outra clínica — sem detalhes) ou null.
 */
export async function findConflict(params: {
  clinicId: string;
  professionalId: string;
  startsAt: Date;
  endsAt: Date;
  ignoreAppointmentId?: string;
}): Promise<"same" | "other" | null> {
  const base = {
    professionalId: params.professionalId,
    status: { in: [...BUSY_STATUSES] },
    startsAt: { lt: params.endsAt },
    endsAt: { gt: params.startsAt },
    ...(params.ignoreAppointmentId ? { id: { not: params.ignoreAppointmentId } } : {}),
  };
  if (await db.appointment.count({ where: { ...base, clinicId: params.clinicId } })) return "same";
  if (await db.appointment.count({ where: base })) return "other";
  return null;
}

export function conflictMessage(kind: "same" | "other") {
  return kind === "same"
    ? "O profissional já possui um agendamento nesse horário."
    : "O profissional tem um compromisso em outra clínica nesse horário.";
}

export type HoursRow = {
  professionalId: string;
  name: string;
  specialty: string | null;
  availableMin: number; // disponibilidade no período, já descontados os bloqueios
  blockedMin: number; // disponibilidade declarada que caiu em férias, folgas ou feriados
  elapsedAvailableMin: number; // disponibilidade já transcorrida (até agora)
  attendedMin: number; // consultas com status "Atendido"
  attendedInAvailabilityMin: number;
  idleMin: number; // disponibilidade transcorrida sem atendimento
  scheduledFutureMin: number; // agendado/confirmado ainda por vir
  noShowMin: number;
  appointmentsCompleted: number;
  appointmentsNoShow: number;
  occupancy: number; // attendedInAvailability / elapsedAvailable
};

/**
 * Relatório de horas: compara a disponibilidade declarada com os atendimentos.
 * Ocioso = disponibilidade já transcorrida em que o profissional não estava atendendo.
 */
export async function hoursReport(params: {
  clinicId: string;
  from: string; // YYYY-MM-DD (inclusive)
  to: string; // YYYY-MM-DD (inclusive)
  tz: string;
  professionalId?: string;
}): Promise<HoursRow[]> {
  const { clinicId, from, to, tz } = params;
  const rangeStart = dayRange(from, tz).start;
  const rangeEnd = dayRange(to, tz).end;
  const now = new Date();
  const todayIso = isoDateOf(now, tz);
  const nowMin = minuteOfDay(now, tz);

  const professionals = await db.user.findMany({
    where: {
      memberships: { some: providerMembershipWhere(clinicId) },
      ...(params.professionalId ? { id: params.professionalId } : {}),
    },
    include: {
      availabilities: { where: { clinicId } },
      appointments: {
        where: {
          clinicId,
          startsAt: { lt: rangeEnd },
          endsAt: { gt: rangeStart },
          status: { in: ["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "NO_SHOW"] },
        },
      },
    },
    orderBy: { name: "asc" },
  });

  const days = diffDays(from, to) + 1;
  const blocks = await loadBlocks(clinicId, professionals.map((p) => p.id), rangeStart, rangeEnd);

  return professionals.map((p) => {
    // Intervalos por dia, separados por status
    const completedByDay = new Map<string, Interval[]>();
    let attendedMin = 0;
    let scheduledFutureMin = 0;
    let noShowMin = 0;
    let appointmentsCompleted = 0;
    let appointmentsNoShow = 0;

    for (const a of p.appointments) {
      // Para consultas realizadas, usa o horário real (início/fim) quando registrado
      const realStart = a.status === "COMPLETED" && a.startedAt && a.endedAt ? a.startedAt : a.startsAt;
      const realEnd = a.status === "COMPLETED" && a.startedAt && a.endedAt ? a.endedAt : a.endsAt;
      const s = Math.max(realStart.getTime(), rangeStart.getTime());
      const e = Math.min(realEnd.getTime(), rangeEnd.getTime());
      const minutes = Math.max(0, (e - s) / 60000);
      if (a.status === "COMPLETED") {
        attendedMin += minutes;
        appointmentsCompleted++;
        for (const [day, ivs] of splitByDay(new Date(s), new Date(e), tz)) {
          completedByDay.set(day, [...(completedByDay.get(day) ?? []), ...ivs]);
        }
      } else if (a.status === "NO_SHOW") {
        noShowMin += minutes;
        appointmentsNoShow++;
      } else if (a.endsAt > now) {
        scheduledFutureMin += Math.max(0, (e - Math.max(s, now.getTime())) / 60000);
      }
    }

    let availableMin = 0;
    let elapsedAvailableMin = 0;
    let attendedInAvailabilityMin = 0;
    let blockedMin = 0;

    for (let i = 0; i < days; i++) {
      const day = addDays(from, i);
      const declared = availabilityFor(p.availabilities, weekdayOf(day));
      if (!declared.length) continue;
      // férias, folgas e feriados não contam como disponibilidade (nem como ociosidade)
      const blocked = blockedIntervals(blocks, p.id, day, tz);
      blockedMin += intersectionLength(declared, blocked);
      const avail = subtractIntervals(declared, blocked);
      availableMin += totalLength(avail);

      let elapsed: Interval[];
      if (day < todayIso) elapsed = avail;
      else if (day > todayIso) elapsed = [];
      else elapsed = avail.map((iv) => ({ start: iv.start, end: Math.min(iv.end, nowMin) }));
      elapsed = mergeIntervals(elapsed);

      elapsedAvailableMin += totalLength(elapsed);
      attendedInAvailabilityMin += intersectionLength(elapsed, completedByDay.get(day) ?? []);
    }

    const idleMin = Math.max(0, elapsedAvailableMin - attendedInAvailabilityMin);
    return {
      professionalId: p.id,
      name: p.name,
      specialty: p.specialty,
      availableMin,
      blockedMin,
      elapsedAvailableMin,
      attendedMin: Math.round(attendedMin),
      attendedInAvailabilityMin,
      idleMin,
      scheduledFutureMin: Math.round(scheduledFutureMin),
      noShowMin: Math.round(noShowMin),
      appointmentsCompleted,
      appointmentsNoShow,
      occupancy: elapsedAvailableMin ? attendedInAvailabilityMin / elapsedAvailableMin : 0,
    };
  });
}
