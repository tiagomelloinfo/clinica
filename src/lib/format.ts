import type { AppointmentStatus, PaymentMethod, StockMovementType } from "@prisma/client";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

type Numeric = number | string | { toString(): string } | null | undefined;

export function toNumber(v: Numeric): number {
  if (v === null || v === undefined) return 0;
  return typeof v === "number" ? v : Number(v.toString());
}

export const money = (v: Numeric) => brl.format(toNumber(v));
export const qty = (v: Numeric) => num.format(toNumber(v));

/** Aceita "1.234,56", "1234,56" ou "1234.56" */
export function parseDecimal(input: FormDataEntryValue | null, field = "valor"): number {
  const raw = String(input ?? "").trim().replace(/\s|R\$/g, "");
  if (!raw) throw new Error(`Informe o ${field}.`);
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const n = Number(normalized);
  if (!Number.isFinite(n)) throw new Error(`Valor inválido para ${field}.`);
  return n;
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  SCHEDULED: "Agendado",
  CONFIRMED: "Confirmado",
  IN_PROGRESS: "Em atendimento",
  COMPLETED: "Atendido",
  CANCELED: "Cancelado",
  NO_SHOW: "Faltou",
};

export const STATUS_COLOR: Record<AppointmentStatus, string> = {
  SCHEDULED: "bg-sky-100 text-sky-800 border-sky-300",
  CONFIRMED: "bg-indigo-100 text-indigo-800 border-indigo-300",
  IN_PROGRESS: "bg-violet-100 text-violet-800 border-violet-300",
  COMPLETED: "bg-emerald-100 text-emerald-800 border-emerald-300",
  CANCELED: "bg-slate-100 text-slate-500 border-slate-300 line-through",
  NO_SHOW: "bg-amber-100 text-amber-800 border-amber-300",
};

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  CASH: "Dinheiro",
  PIX: "PIX",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  BANK_TRANSFER: "Transferência",
  HEALTH_INSURANCE: "Convênio",
  OTHER: "Outro",
};

export const MOVEMENT_LABEL: Record<StockMovementType, string> = {
  PURCHASE: "Compra (entrada)",
  USAGE: "Uso / consumo (saída)",
  ADJUSTMENT_IN: "Ajuste de entrada",
  ADJUSTMENT_OUT: "Ajuste de saída / perda",
};

export const INCOME_CATEGORIES = ["Consulta / procedimento", "Venda de produto", "Convênio", "Outras receitas"];
export const EXPENSE_CATEGORIES = [
  "Compra de insumos",
  "Aluguel",
  "Salários e comissões",
  "Água / luz / internet",
  "Impostos",
  "Manutenção",
  "Marketing",
  "Outras despesas",
];
