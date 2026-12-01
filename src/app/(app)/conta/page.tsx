import { requireUser, ROLE_LABEL } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, PageHeader } from "@/components/ui";
import { changeOwnPasswordAction } from "@/app/actions/team";

export const metadata = { title: "Minha conta" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="max-w-xl">
      <PageHeader title="Minha conta" subtitle={`${user.name} · ${user.email} · ${ROLE_LABEL[user.role]}`} />
      <div className="card">
        <h2 className="mb-3 font-semibold">Alterar senha</h2>
        <ActionForm action={changeOwnPasswordAction} resetOnSuccess className="space-y-3">
          <Field label="Senha atual"><input name="current" type="password" required className="input" autoComplete="current-password" /></Field>
          <Field label="Nova senha (mín. 8)"><input name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></Field>
          <SubmitButton>Alterar senha</SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
