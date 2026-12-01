import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Empty, Field, PageHeader } from "@/components/ui";
import { saveServiceAction } from "@/app/actions/clinic";
import { toNumber } from "@/lib/format";

export const metadata = { title: "Serviços" };

export default async function ServicesPage() {
  const user = await requireUser(["ADMIN"]);
  const services = await db.service.findMany({ where: { clinicId: user.clinicId }, orderBy: [{ active: "desc" }, { name: "asc" }] });
  return (
    <div className="max-w-5xl">
      <PageHeader title="Serviços" subtitle="Consultas e procedimentos oferecidos. Definem duração e valor padrão dos agendamentos." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {services.length === 0 && <Empty>Nenhum serviço cadastrado.</Empty>}
          {services.map((s) => (
            <ActionForm key={s.id} action={saveServiceAction} className={`card grid gap-3 sm:grid-cols-[1fr_110px_120px_auto_auto] sm:items-end ${s.active ? "" : "opacity-60"}`}>
              <input type="hidden" name="id" value={s.id} />
              <Field label="Nome"><input name="name" defaultValue={s.name} required className="input" /></Field>
              <Field label="Duração (min)"><input name="durationMin" type="number" min={5} step={5} defaultValue={s.durationMin} className="input" /></Field>
              <Field label="Valor (R$)"><input name="price" inputMode="decimal" defaultValue={toNumber(s.price).toFixed(2).replace(".", ",")} className="input" /></Field>
              <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={s.active} /> Ativo</label>
              <SubmitButton className="btn-secondary">Salvar</SubmitButton>
            </ActionForm>
          ))}
        </div>
        <section className="card h-fit">
          <h2 className="mb-3 font-semibold">Novo serviço</h2>
          <ActionForm action={saveServiceAction} resetOnSuccess className="space-y-3">
            <Field label="Nome"><input name="name" required className="input" placeholder="Ex.: Consulta inicial" /></Field>
            <Field label="Duração (min)"><input name="durationMin" type="number" min={5} step={5} defaultValue={30} className="input" /></Field>
            <Field label="Valor (R$)"><input name="price" inputMode="decimal" defaultValue="0,00" className="input" /></Field>
            <SubmitButton>Cadastrar</SubmitButton>
          </ActionForm>
        </section>
      </div>
    </div>
  );
}
