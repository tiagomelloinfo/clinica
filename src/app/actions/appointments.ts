"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AppointmentStatus, PaymentMethod } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, int, type ActionState } from "@/lib/forms";
import { parseDecimal, PAYMENT_LABEL } from "@/lib/format";
import { getFreeSlots, hasConflict } from "@/lib/schedule";
import { localToInstant, parseHHMM } from "@/lib/time";

/** Usado pelo formulário de agendamento para listar horários livres */
export async function freeSlotsAction(professionalId: string, date: string, durationMin: number) {
  const me = await assertUser();
  if (me.role === "PROFESSIONAL" && professionalId !== me.id) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(durationMin >= 5 && durationMin <= 600)) return [];
  return getFreeSlots({ clinicId: me.clinicId, professionalId, date, durationMin, tz: me.timezone });
}

export async function createAppointmentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let newId: string | null = null;
  const result = await run(async () => {
    const me = await assertUser();
    const professionalId = str(fd, "professionalId", "Profissional");
    if (me.role === "PROFESSIONAL" && professionalId !== me.id) {
      throw new Error("Profissionais só podem agendar na própria agenda.");
    }
    const [prof, patient] = await Promise.all([
      db.user.findFirst({ where: { id: professionalId, clinicId: me.clinicId, role: "PROFESSIONAL", active: true } }),
      db.patient.findFirst({ where: { id: str(fd, "patientId", "Cliente"), clinicId: me.clinicId } }),
    ]);
    if (!prof) throw new Error("Profissional inválido.");
    if (!patient) throw new Error("Cliente inválido.");

    const serviceId = optStr(fd, "serviceId");
    const service = serviceId
      ? await db.service.findFirst({ where: { id: serviceId, clinicId: me.clinicId } })
      : null;
    if (serviceId && !service) throw new Error("Serviço inválido.");

    const date = str(fd, "date", "Data");
    const startMin = parseHHMM(str(fd, "time", "Horário"));
    const duration = int(fd, "durationMin", "Duração");
    if (duration < 5 || duration > 600) throw new Error("Duração inválida.");
    const startsAt = localToInstant(date, startMin, me.timezone);
    const endsAt = new Date(startsAt.getTime() + duration * 60000);

    if (await hasConflict({ clinicId: me.clinicId, professionalId, startsAt, endsAt })) {
      throw new Error("O profissional já possui um agendamento nesse horário.");
    }
    const rawPrice = optStr(fd, "price");
    const appt = await db.appointment.create({
      data: {
        clinicId: me.clinicId,
        professionalId,
        patientId: patient.id,
        serviceId: service?.id ?? null,
        startsAt,
        endsAt,
        price: rawPrice ? parseDecimal(rawPrice, "valor") : (service?.price ?? 0),
        notes: optStr(fd, "notes"),
        createdById: me.id,
      },
    });
    newId = appt.id;
  });
  if (newId) {
    revalidatePath("/agenda");
    redirect(`/agenda/${newId}`);
  }
  return result;
}

async function loadAppointment(id: string) {
  const me = await assertUser();
  const appt = await db.appointment.findFirst({ where: { id, clinicId: me.clinicId } });
  if (!appt) throw new Error("Agendamento não encontrado.");
  if (me.role === "PROFESSIONAL" && appt.professionalId !== me.id) {
    throw new Error("Este agendamento não é seu.");
  }
  return { me, appt };
}

const STATUSES: AppointmentStatus[] = ["SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELED", "NO_SHOW"];

export async function setStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { appt } = await loadAppointment(str(fd, "id"));
    const status = str(fd, "status") as AppointmentStatus;
    if (!STATUSES.includes(status)) throw new Error("Status inválido.");
    if (["SCHEDULED", "CONFIRMED"].includes(status) && ["CANCELED", "NO_SHOW"].includes(appt.status)) {
      if (
        await hasConflict({
          clinicId: appt.clinicId,
          professionalId: appt.professionalId,
          startsAt: appt.startsAt,
          endsAt: appt.endsAt,
          ignoreAppointmentId: appt.id,
        })
      ) {
        throw new Error("Não é possível reativar: o horário já foi ocupado por outro agendamento.");
      }
    }
    await db.appointment.update({ where: { id: appt.id }, data: { status } });
    revalidatePath(`/agenda/${appt.id}`);
    revalidatePath("/agenda");
    return "Status atualizado.";
  });
}

export async function rescheduleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadAppointment(str(fd, "id"));
    const date = str(fd, "date", "Data");
    const startMin = parseHHMM(str(fd, "time", "Horário"));
    const duration = int(fd, "durationMin", "Duração");
    if (duration < 5 || duration > 600) throw new Error("Duração inválida.");
    const startsAt = localToInstant(date, startMin, me.timezone);
    const endsAt = new Date(startsAt.getTime() + duration * 60000);
    if (
      await hasConflict({
        clinicId: me.clinicId,
        professionalId: appt.professionalId,
        startsAt,
        endsAt,
        ignoreAppointmentId: appt.id,
      })
    ) {
      throw new Error("O profissional já possui um agendamento nesse horário.");
    }
    await db.appointment.update({
      where: { id: appt.id },
      data: { startsAt, endsAt, notes: optStr(fd, "notes") },
    });
    revalidatePath(`/agenda/${appt.id}`);
    revalidatePath("/agenda");
    return "Agendamento atualizado.";
  });
}

export async function registerPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadAppointment(str(fd, "id"));
    if (me.role === "PROFESSIONAL") throw new Error("Apenas atendentes e administradores registram pagamentos.");
    const amount = parseDecimal(fd.get("amount"), "valor");
    if (amount <= 0) throw new Error("O valor deve ser maior que zero.");
    const method = str(fd, "paymentMethod") as PaymentMethod;
    if (!(method in PAYMENT_LABEL)) throw new Error("Forma de pagamento inválida.");
    const full = await db.appointment.findUniqueOrThrow({
      where: { id: appt.id },
      include: { patient: true, service: true },
    });
    await db.transaction.create({
      data: {
        clinicId: me.clinicId,
        type: "INCOME",
        category: method === "HEALTH_INSURANCE" ? "Convênio" : "Consulta / procedimento",
        description: `${full.service?.name ?? "Atendimento"} — ${full.patient.name}`,
        amount,
        paymentMethod: method,
        appointmentId: appt.id,
        userId: me.id,
      },
    });
    revalidatePath(`/agenda/${appt.id}`);
    revalidatePath("/financeiro");
    return "Pagamento registrado no caixa.";
  });
}
