import Link from "next/link";
import { SignupForm } from "@/components/signup-form";

export const metadata = { title: "Criar conta" };

export default function SignupPage() {
  return (
    <div className="card">
      <h1 className="text-lg font-semibold">Criar conta</h1>
      <p className="mb-4 text-sm text-slate-500">
        Sua conta é pessoal. Profissionais podem se cadastrar sem clínica e depois ser vinculados a uma ou mais clínicas.
      </p>
      <SignupForm />
      <p className="mt-4 text-center text-sm text-slate-500">
        Já tem conta? <Link href="/login" className="link">Entrar</Link>
      </p>
    </div>
  );
}
