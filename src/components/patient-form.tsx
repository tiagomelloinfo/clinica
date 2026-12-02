import { ActionForm, SubmitButton } from "./action-form";
import { Field } from "./ui";
import { savePatientAction } from "@/app/actions/patients";

type P = {
  id: string;
  name: string;
  document: string | null;
  birthDate: Date | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
};

export function PatientForm({ patient }: { patient?: P }) {
  return (
    <ActionForm action={savePatientAction} className="grid gap-4 sm:grid-cols-2">
      {patient && <input type="hidden" name="id" value={patient.id} />}
      <Field label="Nome completo" className="sm:col-span-2">
        <input name="name" defaultValue={patient?.name} required className="input" />
      </Field>
      <Field label="CPF"><input name="document" defaultValue={patient?.document ?? ""} className="input" /></Field>
      <Field label="Data de nascimento">
        <input name="birthDate" type="date" defaultValue={patient?.birthDate?.toISOString().slice(0, 10) ?? ""} className="input" />
      </Field>
      <Field label="Telefone"><input name="phone" defaultValue={patient?.phone ?? ""} className="input" /></Field>
      <Field label="E-mail"><input name="email" type="email" defaultValue={patient?.email ?? ""} className="input" /></Field>
      <Field label="Observações administrativas (não clínicas)" className="sm:col-span-2">
        <textarea name="notes" rows={3} defaultValue={patient?.notes ?? ""} className="input" />
      </Field>
      {!patient && (
        <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2">
          <input type="checkbox" name="consent" className="mt-1" />
          <span>
            O cliente autorizou o tratamento dos seus dados pessoais e de saúde por esta clínica, para fins de atendimento
            (LGPD, art. 11). Marque somente após a assinatura do termo.
          </span>
        </label>
      )}
      <div className="sm:col-span-2"><SubmitButton>Salvar</SubmitButton></div>
    </ActionForm>
  );
}
