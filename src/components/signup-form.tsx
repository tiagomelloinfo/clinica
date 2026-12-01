"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "./action-form";
import { signupAction } from "@/app/actions/auth";

export function SignupForm() {
  const [isProfessional, setIsProfessional] = useState(true);
  const [withClinic, setWithClinic] = useState(false);
  return (
    <ActionForm action={signupAction} className="space-y-4">
      <label className="block"><span className="label">Seu nome</span><input name="name" required className="input" /></label>
      <label className="block"><span className="label">E-mail</span><input name="email" type="email" required autoComplete="email" className="input" /></label>
      <label className="block">
        <span className="label">Senha (mín. 8 caracteres)</span>
        <input name="password" type="password" minLength={8} required autoComplete="new-password" className="input" />
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isProfessional" checked={isProfessional} onChange={(e) => setIsProfessional(e.target.checked)} />
        Sou profissional de saúde
      </label>
      {isProfessional && (
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3">
          <label className="block"><span className="label">Especialidade</span><input name="specialty" className="input" /></label>
          <label className="block"><span className="label">Registro (CRM, CRO...)</span><input name="registry" className="input" /></label>
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="withClinic" checked={withClinic} onChange={(e) => setWithClinic(e.target.checked)} />
        Quero cadastrar uma clínica (serei o administrador)
      </label>
      {withClinic && (
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3">
          <label className="block"><span className="label">Nome da clínica</span><input name="clinicName" required className="input" /></label>
          <label className="block"><span className="label">CNPJ (opcional)</span><input name="document" className="input" /></label>
        </div>
      )}
      <SubmitButton className="btn-primary w-full">Criar conta</SubmitButton>
    </ActionForm>
  );
}
