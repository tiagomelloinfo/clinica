import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, PageHeader } from "@/components/ui";
import { updateClinicAction } from "@/app/actions/clinic";

export const metadata = { title: "Clínica" };

const TIMEZONES = [
  "America/Sao_Paulo", "America/Bahia", "America/Fortaleza", "America/Recife", "America/Belem",
  "America/Manaus", "America/Cuiaba", "America/Campo_Grande", "America/Porto_Velho", "America/Boa_Vista",
  "America/Rio_Branco", "America/Noronha", "Europe/Lisbon",
];

export default async function ClinicSettingsPage() {
  const user = await requireUser(["ADMIN"]);
  const clinic = await db.clinic.findUniqueOrThrow({ where: { id: user.clinicId } });
  return (
    <div className="max-w-3xl">
      <PageHeader title="Dados da clínica" />
      <div className="card">
        <ActionForm action={updateClinicAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" className="sm:col-span-2"><input name="name" defaultValue={clinic.name} required className="input" /></Field>
          <Field label="CNPJ"><input name="document" defaultValue={clinic.document ?? ""} className="input" /></Field>
          <Field label="Telefone"><input name="phone" defaultValue={clinic.phone ?? ""} className="input" /></Field>
          <Field label="E-mail"><input name="email" type="email" defaultValue={clinic.email ?? ""} className="input" /></Field>
          <Field label="Fuso horário">
            <select name="timezone" defaultValue={clinic.timezone} className="input">
              {(TIMEZONES.includes(clinic.timezone) ? TIMEZONES : [clinic.timezone, ...TIMEZONES]).map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Endereço" className="sm:col-span-2"><input name="address" defaultValue={clinic.address ?? ""} className="input" /></Field>
          <div className="sm:col-span-2"><SubmitButton>Salvar</SubmitButton></div>
        </ActionForm>
      </div>
    </div>
  );
}
