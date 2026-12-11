import { redirect } from "next/navigation";
import { getAccount } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field } from "@/components/ui";
import { changePasswordAction, logoutAction } from "@/app/actions/auth";

export const metadata = { title: "Criar nova senha" };

export default async function ForcedPasswordChangePage() {
  const account = await getAccount();
  if (!account) redirect("/login");
  if (!account.mustChangePassword) redirect("/");
  return (
    <div className="card">
      <h1 className="text-lg font-semibold">Crie uma nova senha</h1>
      <p className="mb-4 text-sm text-slate-500">
        Olá, {account.name}. Sua senha foi redefinida por um administrador. Digite a senha provisória que você recebeu e escolha uma senha
        nova, que só você vai saber.
      </p>
      <ActionForm action={changePasswordAction} className="space-y-4">
        <Field label="Senha provisória">
          <input name="current" type="password" required autoComplete="current-password" className="input" />
        </Field>
        <Field label="Nova senha (mín. 8 caracteres)">
          <input name="password" type="password" minLength={8} required autoComplete="new-password" className="input" />
        </Field>
        <SubmitButton className="btn-primary w-full">Salvar nova senha</SubmitButton>
      </ActionForm>
      <form action={logoutAction} className="mt-4 text-center">
        <button className="text-sm text-slate-500 hover:underline">Sair</button>
      </form>
    </div>
  );
}
