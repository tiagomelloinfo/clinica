import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, PageHeader } from "@/components/ui";
import { changePasswordAction, updateProfileAction } from "@/app/actions/auth";
import { formatDateTimeBR } from "@/lib/time";

export const metadata = { title: "Meu perfil" };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ novo?: string }> }) {
  const account = await requireAccount();
  const user = await db.user.findUniqueOrThrow({
    where: { id: account.id },
    include: { accountLogs: { orderBy: { createdAt: "desc" }, take: 10 } },
  });
  const sp = await searchParams;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Meu perfil" subtitle="Seu perfil é seu e independe de clínica. As clínicas às quais você se vincular verão estes dados." />
      {sp.novo && (
        <p className="mb-4 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">
          Conta criada! Complete seu perfil. Para atender pacientes, peça a uma clínica para vincular o seu e-mail ou crie a sua em “Minhas clínicas”.
        </p>
      )}
      <section className="card mb-6">
        <ActionForm action={updateProfileAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome"><input name="name" defaultValue={user.name} required className="input" /></Field>
          <Field label="E-mail (login)"><input name="email" type="email" defaultValue={user.email} required className="input" /></Field>
          <Field label="Telefone"><input name="phone" defaultValue={user.phone ?? ""} className="input" /></Field>
          <label className="flex items-center gap-2 pt-6 text-sm">
            <input type="checkbox" name="isProfessional" defaultChecked={user.isProfessional} /> Sou profissional de saúde
          </label>
          <Field label="Especialidade"><input name="specialty" defaultValue={user.specialty ?? ""} className="input" /></Field>
          <Field label="Registro profissional"><input name="registry" defaultValue={user.registry ?? ""} className="input" placeholder="CRM, CRO, CREFITO..." /></Field>
          <Field label="Apresentação / formação" className="sm:col-span-2">
            <textarea name="bio" rows={4} defaultValue={user.bio ?? ""} className="input" />
          </Field>
          <div className="sm:col-span-2"><SubmitButton>Salvar perfil</SubmitButton></div>
        </ActionForm>
      </section>
      <section className="card">
        <h2 className="mb-3 font-semibold">Alterar senha</h2>
        <ActionForm action={changePasswordAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
          <Field label="Senha atual"><input name="current" type="password" required className="input" autoComplete="current-password" /></Field>
          <Field label="Nova senha (mín. 8)"><input name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></Field>
          <div className="sm:col-span-2"><SubmitButton>Alterar senha</SubmitButton></div>
        </ActionForm>
        <p className="mt-3 text-xs text-slate-500">Esqueceu a senha? Peça ao administrador da sua clínica ou ao administrador do app uma senha provisória.</p>
      </section>
      {user.accountLogs.length > 0 && (
        <section className="card mt-6">
          <h2 className="mb-3 font-semibold">Eventos de segurança da sua conta</h2>
          <ul className="space-y-1 text-sm">
            {user.accountLogs.map((l) => (
              <li key={l.id}>
                <span className="font-mono text-xs">{formatDateTimeBR(l.createdAt, "America/Sao_Paulo")}</span> · {l.action} por {l.actorName} ({l.actorRole})
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
