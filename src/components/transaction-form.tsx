"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "./action-form";
import { createTransactionAction } from "@/app/actions/finance";

export function TransactionForm({
  incomeCategories,
  expenseCategories,
  payments,
  today,
}: {
  incomeCategories: string[];
  expenseCategories: string[];
  payments: Record<string, string>;
  today: string;
}) {
  const [type, setType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const cats = type === "INCOME" ? incomeCategories : expenseCategories;
  return (
    <ActionForm action={createTransactionAction} resetOnSuccess className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {(["INCOME", "EXPENSE"] as const).map((t) => (
          <label key={t} className={`cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium ${type === t ? (t === "INCOME" ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-rose-500 bg-rose-50 text-rose-700") : "border-slate-300"}`}>
            <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
            {t === "INCOME" ? "Entrada" : "Saída"}
          </label>
        ))}
      </div>
      <label className="block">
        <span className="label">Categoria</span>
        <select key={type} name="category" className="input">{cats.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <label className="block">
        <span className="label">Descrição</span>
        <input name="description" required className="input" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">Valor (R$)</span>
          <input name="amount" inputMode="decimal" required className="input" placeholder="0,00" />
        </label>
        <label className="block">
          <span className="label">Data</span>
          <input name="date" type="date" defaultValue={today} required className="input" />
        </label>
      </div>
      <label className="block">
        <span className="label">Forma de pagamento</span>
        <select name="paymentMethod" className="input">{Object.entries(payments).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </label>
      <SubmitButton>Lançar</SubmitButton>
    </ActionForm>
  );
}
