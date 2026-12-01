import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field } from "@/components/ui";
import { loginAction } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";

export const metadata = { title: "Entrar" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <div className="card">
      <h1 className="mb-4 text-lg font-semibold">Entrar</h1>
      <ActionForm action={loginAction} className="space-y-4">
        <Field label="E-mail">
          <input name="email" type="email" required autoComplete="email" className="input" />
        </Field>
        <Field label="Senha">
          <input name="password" type="password" required autoComplete="current-password" className="input" />
        </Field>
        <SubmitButton className="btn-primary w-full">Entrar</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm text-slate-500">
        Nova clínica? <Link href="/cadastro" className="link">Cadastre-se</Link>
      </p>
    </div>
  );
}
