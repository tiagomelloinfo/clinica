import "server-only";
import { db } from "./db";
import { dayRange } from "./time";

/** Consultas a confirmar/confirmadas de um dia (exclui canceladas, faltas e já atendidas) */
export function confirmationList(clinicId: string, date: string, tz: string, professionalId?: string) {
  const { start, end } = dayRange(date, tz);
  return db.appointment.findMany({
    where: {
      clinicId,
      startsAt: { gte: start, lt: end },
      status: { in: ["SCHEDULED", "CONFIRMED"] },
      ...(professionalId ? { professionalId } : {}),
    },
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      professional: { select: { name: true } },
      service: { select: { name: true } },
    },
    orderBy: [{ startsAt: "asc" }],
  });
}
