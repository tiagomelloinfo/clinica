import { requireUser, ROLE_LABEL } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Field, PageHeader } from "@/components/ui";
import { createMemberAction, updateMemberAction } from "@/app/actions/team";

export const metadata = { title: "Equipe" };

function RoleSelect({ defaultValue }: { defaultValue?: string }) {
  return (
    <select name="role" defaultValue={defaultValue ?? "PROFESSIONAL"} className="input">
      {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
}

export default async function TeamPage() {
  const user = await requireUser(["ADMIN"]);
  const members = await db.user.findMany({ where: { clinicId: user.clinicId }, orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }] });

  return (
    <div className="max-w-6xl">
      <PageHeader title="Equipe" subtitle="Funcionários da clínica e seus perfis de acesso. A clínica sempre mantém ao menos um administrador ativo." />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          {members.map((m) => (
            <details key={m.id} className={`card ${m.active ? "" : "opacity-60"}`}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{m.name} {m.id === user.id && <span className="text-xs text-slate-400">(você)</span>}</p>
                  <p className="text-xs text-slate-500">{m.email}{m.specialty ? ` · ${m.specialty}` : ""}</p>
                </div>
                <div className="flex gap-2">
                  {!m.active && <Badge>Inativo</Badge>}
                  <Badge className={m.role === "ADMIN" ? "border-teal-200 bg-teal-50 text-teal-700" : undefined}>{ROLE_LABEL[m.role]}</Badge>
                </div>
              </summary>
              <ActionForm action={updateMemberAction} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
                <input type="hidden" name="id" value={m.id} />
                <Field label="Nome"><input name="name" defaultValue={m.name} required className="input" /></Field>
                <Field label="E-mail"><input name="email" type="email" defaultValue={m.email} required className="input" /></Field>
                <Field label="Perfil"><RoleSelect defaultValue={m.role} /></Field>
                <Field label="Telefone"><input name="phone" defaultValue={m.phone ?? ""} className="input" /></Field>
                <Field label="Especialidade"><input name="specialty" defaultValue={m.specialty ?? ""} className="input" /></Field>
                <Field label="Registro profissional"><input name="registry" defaultValue={m.registry ?? ""} className="input" placeholder="CRM, CRO, CREFITO..." /></Field>
                <Field label="Nova senha (opcional)"><input name="password" type="password" minLength={8} className="input" autoComplete="new-password" /></Field>
                <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="active" defaultChecked={m.active} /> Ativo</label>
                <div className="sm:col-span-2"><SubmitButton>Salvar</SubmitButton></div>
              </ActionForm>
            </details>
          ))}
        </div>
        <section className="card h-fit">
          <h2 className="mb-3 font-semibold">Novo funcionário</h2>
          <ActionForm action={createMemberAction} resetOnSuccess className="space-y-3">
            <Field label="Nome"><input name="name" required className="input" /></Field>
            <Field label="E-mail (login)"><input name="email" type="email" required className="input" /></Field>
            <Field label="Perfil"><RoleSelect /></Field>
            <Field label="Especialidade"><input name="specialty" className="input" placeholder="Para profissionais de saúde" /></Field>
            <Field label="Registro profissional"><input name="registry" className="input" /></Field>
            <Field label="Telefone"><input name="phone" className="input" /></Field>
            <Field label="Senha inicial (mín. 8)"><input name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></Field>
            <SubmitButton>Cadastrar</SubmitButton>
          </ActionForm>
        </section>
      </div>
    </div>
  );
}
