"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "./action-form";
import { addMovementAction } from "@/app/actions/stock";

const LABELS = {
  PURCHASE: "Compra (entrada)",
  USAGE: "Uso / consumo (saída)",
  ADJUSTMENT_IN: "Ajuste de entrada",
  ADJUSTMENT_OUT: "Ajuste de saída / perda",
} as const;

const PAYMENTS: Record<string, string> = {
  PIX: "PIX", CASH: "Dinheiro", CREDIT_CARD: "Cartão de crédito", DEBIT_CARD: "Cartão de débito", BANK_TRANSFER: "Transferência", OTHER: "Outro",
};

export function MovementForm({
  products,
  isAdmin,
  fixedProductId,
}: {
  products: { id: string; name: string; unit: string }[];
  isAdmin: boolean;
  fixedProductId?: string;
}) {
  const [type, setType] = useState<keyof typeof LABELS>(isAdmin ? "PURCHASE" : "USAGE");
  const types = isAdmin ? (Object.keys(LABELS) as (keyof typeof LABELS)[]) : (["USAGE"] as const);

  return (
    <ActionForm action={addMovementAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      {fixedProductId ? (
        <input type="hidden" name="productId" value={fixedProductId} />
      ) : (
        <label className="block sm:col-span-2">
          <span className="label">Produto</span>
          <select name="productId" className="input" required>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
          </select>
        </label>
      )}
      <label className="block">
        <span className="label">Tipo</span>
        <select name="type" value={type} onChange={(e) => setType(e.target.value as keyof typeof LABELS)} className="input">
          {types.map((t) => <option key={t} value={t}>{LABELS[t]}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="label">Quantidade</span>
        <input name="quantity" inputMode="decimal" required className="input" placeholder="Ex.: 10 ou 0,5" />
      </label>
      {type === "PURCHASE" && (
        <>
          <label className="block">
            <span className="label">Valor total da compra (R$)</span>
            <input name="totalCost" inputMode="decimal" required className="input" placeholder="0,00" />
          </label>
          <label className="block">
            <span className="label">Pago com</span>
            <select name="paymentMethod" className="input">
              {Object.entries(PAYMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="addToCash" defaultChecked /> Lançar como despesa no caixa
          </label>
        </>
      )}
      <label className="block sm:col-span-2">
        <span className="label">Observação</span>
        <input name="note" className="input" placeholder="Fornecedor, nota fiscal, motivo do ajuste..." />
      </label>
      <div className="sm:col-span-2"><SubmitButton>Registrar movimentação</SubmitButton></div>
    </ActionForm>
  );
}
