"use server";

import { revalidatePath } from "next/cache";
import { Prisma, type PaymentMethod, type StockMovementType } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";
import { MOVEMENT_LABEL, PAYMENT_LABEL, parseDecimal } from "@/lib/format";

export async function saveProductAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const id = optStr(fd, "id");
    const data = {
      name: str(fd, "name", "Nome"),
      unit: str(fd, "unit", "Unidade"),
      sku: optStr(fd, "sku"),
      minQuantity: parseDecimal(fd.get("minQuantity") || "0", "estoque mínimo"),
      active: id ? fd.get("active") === "on" : true,
    };
    if (id) {
      const found = await db.product.findFirst({ where: { id, clinicId: me.clinicId } });
      if (!found) throw new Error("Produto não encontrado.");
      await db.product.update({ where: { id }, data });
      revalidatePath(`/estoque/${id}`);
    } else {
      await db.product.create({ data: { ...data, clinicId: me.clinicId } });
    }
    revalidatePath("/estoque");
    return "Produto salvo.";
  });
}

/**
 * Registra movimentação de estoque.
 * - Compra: aumenta saldo, recalcula custo médio e (opcionalmente) lança despesa no caixa.
 * - Uso / ajuste de saída: baixa pelo custo médio. Pode ser vinculado a um atendimento.
 */
export async function addMovementAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser();
    const type = str(fd, "type", "Tipo") as StockMovementType;
    if (!(type in MOVEMENT_LABEL)) throw new Error("Tipo de movimentação inválido.");
    if (me.role !== "ADMIN" && type !== "USAGE") {
      throw new Error("Apenas administradores registram compras e ajustes.");
    }
    const quantity = parseDecimal(fd.get("quantity"), "quantidade");
    if (quantity <= 0) throw new Error("A quantidade deve ser maior que zero.");

    const appointmentId = optStr(fd, "appointmentId");
    if (appointmentId) {
      const appt = await db.appointment.findFirst({ where: { id: appointmentId, clinicId: me.clinicId } });
      if (!appt) throw new Error("Atendimento não encontrado.");
      if (me.role === "PROFESSIONAL" && appt.professionalId !== me.id) throw new Error("Este atendimento não é seu.");
    }

    const productId = str(fd, "productId", "Produto");
    const addToCash = fd.get("addToCash") === "on";
    const method = (optStr(fd, "paymentMethod") ?? "PIX") as PaymentMethod;
    if (!(method in PAYMENT_LABEL)) throw new Error("Forma de pagamento inválida.");

    await db.$transaction(async (tx) => {
      // trava a linha do produto para evitar corrida no saldo
      await tx.$executeRaw`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
      const product = await tx.product.findFirst({ where: { id: productId, clinicId: me.clinicId } });
      if (!product) throw new Error("Produto não encontrado.");

      const q = new Prisma.Decimal(quantity);
      const isIn = type === "PURCHASE" || type === "ADJUSTMENT_IN";
      let unitCost: Prisma.Decimal;
      let newAvg = product.avgCost;

      if (type === "PURCHASE") {
        const total = parseDecimal(fd.get("totalCost"), "valor total da compra");
        if (total < 0) throw new Error("Valor inválido.");
        unitCost = new Prisma.Decimal(total).div(q);
        const prevQty = Prisma.Decimal.max(product.quantity, 0);
        const newQty = prevQty.add(q);
        newAvg = prevQty.mul(product.avgCost).add(new Prisma.Decimal(total)).div(newQty);
      } else if (type === "ADJUSTMENT_IN") {
        unitCost = product.avgCost;
      } else {
        if (product.quantity.lt(q)) {
          throw new Error(`Estoque insuficiente: saldo atual ${product.quantity.toString()} ${product.unit}.`);
        }
        unitCost = product.avgCost;
      }

      const movement = await tx.stockMovement.create({
        data: {
          clinicId: me.clinicId,
          productId,
          type,
          quantity: q,
          unitCost,
          totalCost: unitCost.mul(q).toDecimalPlaces(2),
          note: optStr(fd, "note"),
          appointmentId,
          userId: me.id,
        },
      });

      await tx.product.update({
        where: { id: productId },
        data: {
          quantity: isIn ? product.quantity.add(q) : product.quantity.sub(q),
          avgCost: newAvg,
        },
      });

      if (type === "PURCHASE" && addToCash && movement.totalCost.gt(0)) {
        await tx.transaction.create({
          data: {
            clinicId: me.clinicId,
            type: "EXPENSE",
            category: "Compra de insumos",
            description: `Compra: ${quantity} ${product.unit} de ${product.name}`,
            amount: movement.totalCost,
            paymentMethod: method,
            stockMovementId: movement.id,
            userId: me.id,
          },
        });
      }
    });

    revalidatePath("/estoque");
    revalidatePath(`/estoque/${productId}`);
    if (appointmentId) revalidatePath(`/agenda/${appointmentId}`);
    revalidatePath("/financeiro");
    return "Movimentação registrada.";
  });
}
