import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field } from "@/components/ui";
import { signupAction } from "@/app/actions/auth";

export const metadata = { title: "Cadastrar clínica" };

export default function SignupPage() {
  return (
    <div className="card">
      <h1 className="text-lg font-semibold">Cadastrar clínica</h1>
      <p className="mb-4 text-sm text-slate-500">Você será o administrador da clínica.</p>
      <ActionForm action={signupAction} className="space-y-4">
        <Field label="Nome da clínica">
          <input name="clinicName" required className="input" />
        </Field>
        <Field label="CNPJ (opcional)">
          <input name="document" className="input" />
        </Field>
        <Field label="Seu nome">
          <input name="name" required className="input" />
        </Field>
        <Field label="E-mail">
          <input name="email" type="email" required autoComplete="email" className="input" />
        </Field>
        <Field label="Senha (mín. 8 caracteres)">
          <input name="password" type="password" minLength={8} required autoComplete="new-password" className="input" />
        </Field>
        <SubmitButton className="btn-primary w-full">Criar clínica</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm text-slate-500">
        Já tem conta? <Link href="/login" className="link">Entrar</Link>
      </p>
    </div>
  );
}
