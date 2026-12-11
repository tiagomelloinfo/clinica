"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Appointment, AppointmentStatus, PaymentMethod } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser, type CurrentUser } from "@/lib/auth";
import { run, str, optStr, int, type ActionState } from "@/lib/forms";
import { parseDecimal, PAYMENT_LABEL, STATUS_LABEL } from "@/lib/format";
import { conflictMessage, findBlock, findConflict, getFreeSlots } from "@/lib/schedule";
import { blockMessage } from "@/lib/blocks";
import { isProviderIn } from "@/lib/members";
import { isoDateOf, localToInstant, parseHHMM, parseLocalDateTime } from "@/lib/time";
import { APPOINTMENT_LABELS, audit, diff } from "@/lib/audit";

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
      isProviderIn(me.clinicId, professionalId).then((ok) =>
        ok ? db.user.findUnique({ where: { id: professionalId }, select: { name: true } }) : null,
      ),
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

    const conflict = await findConflict({ clinicId: me.clinicId, professionalId, startsAt, endsAt });
    if (conflict) throw new Error(conflictMessage(conflict));
    const block = await findBlock({ clinicId: me.clinicId, professionalId, startsAt, endsAt });
    if (block) throw new Error(blockMessage(block.kind, block.reason));
    const rawPrice = optStr(fd, "price");
    const data = {
      professionalId,
      patientId: patient.id,
      serviceId: service?.id ?? null,
      startsAt,
      endsAt,
      price: rawPrice ? parseDecimal(rawPrice, "valor") : Number(service?.price ?? 0),
      notes: optStr(fd, "notes"),
    };
    await db.$transaction(async (tx) => {
      const appt = await tx.appointment.create({ data: { ...data, clinicId: me.clinicId, createdById: me.id } });
      await audit(tx, {
        user: me,
        entity: "APPOINTMENT",
        entityId: appt.id,
        action: "Agendou",
        changes: diff(null, { ...data, status: "SCHEDULED" }, APPOINTMENT_LABELS).map((c) => {
          const names: Record<string, string | null> = { professionalId: prof.name, patientId: patient.name, serviceId: service?.name ?? null };
          return c.field in names ? { ...c, to: names[c.field] } : c;
        }),
        patientId: patient.id,
        appointmentId: appt.id,
      });
      newId = appt.id;
    });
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

/** Aplica alteração no agendamento registrando auditoria na mesma transação */
async function updateWithAudit(me: CurrentUser, appt: Appointment, data: Partial<Appointment>, action: string) {
  const changes = diff(appt as never, data as never, APPOINTMENT_LABELS);
  if (!changes.length) return false;
  await db.$transaction(async (tx) => {
    await tx.appointment.update({ where: { id: appt.id }, data });
    await audit(tx, {
      user: me,
      entity: "APPOINTMENT",
      entityId: appt.id,
      action,
      changes,
      patientId: appt.patientId,
      appointmentId: appt.id,
    });
  });
  revalidatePath(`/agenda/${appt.id}`);
  revalidatePath(`/pacientes/${appt.patientId}`);
  revalidatePath("/agenda");
  revalidatePath("/confirmacoes");
  return true;
}

const STATUSES: AppointmentStatus[] = ["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELED", "NO_SHOW"];
const ACTION_LABEL: Record<AppointmentStatus, string> = {
  SCHEDULED: "Voltou para agendado",
  CONFIRMED: "Confirmou comparecimento",
  IN_PROGRESS: "Iniciou a consulta",
  COMPLETED: "Finalizou a consulta",
  CANCELED: "Cancelou",
  NO_SHOW: "Registrou falta",
};

export async function setStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadAppointment(str(fd, "id"));
    const status = str(fd, "status") as AppointmentStatus;
    if (!STATUSES.includes(status)) throw new Error("Status inválido.");
    if (status === appt.status) return "Nada a alterar.";
    if ((status === "IN_PROGRESS" || status === "COMPLETED") && me.role === "RECEPTIONIST") {
      throw new Error("Apenas o profissional ou o administrador iniciam e finalizam consultas.");
    }

    if (status === "IN_PROGRESS" && isoDateOf(new Date(), me.timezone) < isoDateOf(appt.startsAt, me.timezone)) {
      throw new Error("A consulta só pode ser iniciada a partir do dia agendado.");
    }

    const reactivating = ["CANCELED", "NO_SHOW"].includes(appt.status) && !["CANCELED", "NO_SHOW"].includes(status);
    if (reactivating) {
      const conflict = await findConflict({
        clinicId: appt.clinicId,
        professionalId: appt.professionalId,
        startsAt: appt.startsAt,
        endsAt: appt.endsAt,
        ignoreAppointmentId: appt.id,
      });
      if (conflict) throw new Error(`Não é possível reativar. ${conflictMessage(conflict)}`);
      const block = await findBlock({ clinicId: appt.clinicId, professionalId: appt.professionalId, startsAt: appt.startsAt, endsAt: appt.endsAt });
      if (block) throw new Error(`Não é possível reativar. ${blockMessage(block.kind, block.reason)}`);
    }

    const now = new Date();
    const data: Partial<Appointment> = { status };
    switch (status) {
      case "SCHEDULED":
        Object.assign(data, { confirmedAt: null, canceledAt: null, cancelReason: null, noShowAt: null, startedAt: null, endedAt: null });
        break;
      case "CONFIRMED":
        Object.assign(data, { confirmedAt: appt.confirmedAt ?? now, canceledAt: null, cancelReason: null, noShowAt: null, startedAt: null, endedAt: null });
        break;
      case "IN_PROGRESS":
        Object.assign(data, { startedAt: appt.startedAt ?? now, endedAt: null, canceledAt: null, cancelReason: null, noShowAt: null });
        break;
      case "COMPLETED":
        Object.assign(data, { endedAt: now, canceledAt: null, cancelReason: null, noShowAt: null });
        break;
      case "CANCELED":
        Object.assign(data, { canceledAt: now, cancelReason: optStr(fd, "cancelReason"), startedAt: null, endedAt: null });
        break;
      case "NO_SHOW":
        Object.assign(data, { noShowAt: now, startedAt: null, endedAt: null });
        break;
    }
    await updateWithAudit(me, appt, data, ACTION_LABEL[status]);
    return `Status alterado para “${STATUS_LABEL[status]}”.`;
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
    const conflict = await findConflict({
      clinicId: me.clinicId,
      professionalId: appt.professionalId,
      startsAt,
      endsAt,
      ignoreAppointmentId: appt.id,
    });
    if (conflict) throw new Error(conflictMessage(conflict));
    const block = await findBlock({ clinicId: me.clinicId, professionalId: appt.professionalId, startsAt, endsAt });
    if (block) throw new Error(blockMessage(block.kind, block.reason));
    const changed = await updateWithAudit(me, appt, { startsAt, endsAt, notes: optStr(fd, "notes") }, "Remarcou / editou");
    return changed ? "Agendamento atualizado." : "Nada a alterar.";
  });
}

/** Correção manual dos horários reais (confirmação, início e fim da consulta) */
export async function setTimesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadAppointment(str(fd, "id"));
    const tz = me.timezone;
    const read = (name: string) => {
      const v = optStr(fd, name);
      return v ? parseLocalDateTime(v, tz) : null;
    };
    const data: Partial<Appointment> = { confirmedAt: read("confirmedAt") };
    if (me.role !== "RECEPTIONIST") {
      data.startedAt = read("startedAt");
      data.endedAt = read("endedAt");
      if (data.endedAt && !data.startedAt) throw new Error("Informe o início da consulta antes do fim.");
      if (data.startedAt && data.endedAt && data.endedAt <= data.startedAt) {
        throw new Error("O fim da consulta deve ser depois do início.");
      }
    }
    const changed = await updateWithAudit(me, appt, data, "Corrigiu horários");
    return changed ? "Horários atualizados." : "Nada a alterar.";
  });
}

export async function updatePriceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadAppointment(str(fd, "id"));
    const price = parseDecimal(fd.get("price"), "valor da consulta");
    if (price < 0) throw new Error("Valor inválido.");
    const changed = await updateWithAudit(me, appt, { price: price as never }, "Alterou valor da consulta");
    return changed ? "Valor da consulta atualizado." : "Nada a alterar.";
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
    const paidAt = parseLocalDateTime(str(fd, "paidAt", "Data/hora do pagamento"), me.timezone);
    if (paidAt.getTime() > Date.now() + 5 * 60000) throw new Error("A data do pagamento não pode estar no futuro.");

    const full = await db.appointment.findUniqueOrThrow({
      where: { id: appt.id },
      include: { patient: true, service: true },
    });
    await db.$transaction(async (tx) => {
      const t = await tx.transaction.create({
        data: {
          clinicId: me.clinicId,
          type: "INCOME",
          category: method === "HEALTH_INSURANCE" ? "Convênio" : "Consulta / procedimento",
          description: `${full.service?.name ?? "Atendimento"} — ${full.patient.name}`,
          amount,
          paymentMethod: method,
          occurredAt: paidAt,
          appointmentId: appt.id,
          userId: me.id,
        },
      });
      await audit(tx, {
        user: me,
        entity: "PAYMENT",
        entityId: t.id,
        action: "Registrou pagamento",
        changes: [
          { field: "amount", label: "Valor", from: null, to: amount.toFixed(2) },
          { field: "paymentMethod", label: "Forma de pagamento", from: null, to: PAYMENT_LABEL[method] },
          { field: "paidAt", label: "Pago em", from: null, to: paidAt.toISOString() },
        ],
        patientId: appt.patientId,
        appointmentId: appt.id,
      });
    });
    revalidatePath(`/agenda/${appt.id}`);
    revalidatePath("/financeiro");
    return "Pagamento registrado no caixa.";
  });
}
