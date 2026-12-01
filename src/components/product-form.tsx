import { ActionForm, SubmitButton } from "./action-form";
import { Field } from "./ui";
import { saveProductAction } from "@/app/actions/stock";

type P = { id: string; name: string; unit: string; sku: string | null; minQuantity: { toString(): string }; active: boolean };

export function ProductForm({ product }: { product?: P }) {
  return (
    <ActionForm action={saveProductAction} resetOnSuccess={!product} className="grid gap-3 sm:grid-cols-2">
      {product && <input type="hidden" name="id" value={product.id} />}
      <Field label="Nome" className="sm:col-span-2"><input name="name" defaultValue={product?.name} required className="input" placeholder="Ex.: Álcool 70%" /></Field>
      <Field label="Unidade"><input name="unit" defaultValue={product?.unit ?? "un"} required className="input" placeholder="un, ml, pct, cx" /></Field>
      <Field label="Código / SKU"><input name="sku" defaultValue={product?.sku ?? ""} className="input" /></Field>
      <Field label="Estoque mínimo (alerta)"><input name="minQuantity" inputMode="decimal" defaultValue={product?.minQuantity.toString().replace(".", ",") ?? "0"} className="input" /></Field>
      {product && (
        <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="active" defaultChecked={product.active} /> Ativo</label>
      )}
      <div className="sm:col-span-2"><SubmitButton>{product ? "Salvar produto" : "Cadastrar produto"}</SubmitButton></div>
    </ActionForm>
  );
}
