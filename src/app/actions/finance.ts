"use server";

import { revalidatePath } from "next/cache";
import type { PaymentMethod, TransactionType } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, type ActionState } from "@/lib/forms";
import { PAYMENT_LABEL, parseDecimal } from "@/lib/format";
import { localToInstant, parseHHMM } from "@/lib/time";
import { audit } from "@/lib/audit";

export async function createTransactionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const type = str(fd, "type") as TransactionType;
    if (type !== "INCOME" && type !== "EXPENSE") throw new Error("Tipo inválido.");
    const method = str(fd, "paymentMethod") as PaymentMethod;
    if (!(method in PAYMENT_LABEL)) throw new Error("Forma de pagamento inválida.");
    const amount = parseDecimal(fd.get("amount"), "valor");
    if (amount <= 0) throw new Error("O valor deve ser maior que zero.");
    await db.transaction.create({
      data: {
        clinicId: me.clinicId,
        type,
        category: str(fd, "category", "Categoria"),
        description: str(fd, "description", "Descrição"),
        amount,
        paymentMethod: method,
        occurredAt: localToInstant(str(fd, "date", "Data"), parseHHMM("12:00"), me.timezone),
        userId: me.id,
      },
    });
    revalidatePath("/financeiro");
    return "Lançamento registrado.";
  });
}

export async function deleteTransactionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const id = str(fd, "id");
    const t = await db.transaction.findFirst({ where: { id, clinicId: me.clinicId } });
    if (!t) throw new Error("Lançamento não encontrado.");
    await db.$transaction(async (tx) => {
      await tx.transaction.delete({ where: { id } });
      if (t.appointmentId) {
        const appt = await tx.appointment.findUnique({ where: { id: t.appointmentId }, select: { patientId: true } });
        await audit(tx, {
          user: me,
          entity: "PAYMENT",
          entityId: t.id,
          action: "Excluiu pagamento",
          changes: [
            { field: "amount", label: "Valor", from: t.amount.toFixed(2), to: null },
            { field: "paymentMethod", label: "Forma de pagamento", from: PAYMENT_LABEL[t.paymentMethod], to: null },
            { field: "paidAt", label: "Pago em", from: t.occurredAt.toISOString(), to: null },
          ],
          patientId: appt?.patientId,
          appointmentId: t.appointmentId,
        });
      }
    });
    revalidatePath("/financeiro");
    return "Lançamento excluído.";
  });
}
