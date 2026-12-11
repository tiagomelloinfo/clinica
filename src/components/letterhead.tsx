import type { Clinic } from "@prisma/client";

/** Cabeçalho com os dados da clínica, para documentos impressos */
export function Letterhead({ clinic }: { clinic: Pick<Clinic, "name" | "document" | "address" | "phone" | "email"> }) {
  const line = [clinic.document && `CNPJ ${clinic.document}`, clinic.phone, clinic.email].filter(Boolean).join(" · ");
  return (
    <header className="mb-8 border-b-2 border-teal-700 pb-3">
      <p className="text-xl font-bold text-teal-800">{clinic.name}</p>
      {clinic.address && <p className="text-[10pt] text-slate-600">{clinic.address}</p>}
      {line && <p className="text-[10pt] text-slate-600">{line}</p>}
    </header>
  );
}

export function Signature({ name, info, role }: { name: string; info?: string | null; role?: string }) {
  return (
    <div className="mx-auto mt-16 w-72 text-center">
      <div className="border-t border-slate-800 pt-1">
        <p className="font-semibold">{name}</p>
        {info && <p className="text-[10pt]">{info}</p>}
        {role && <p className="text-[10pt] text-slate-600">{role}</p>}
      </div>
    </div>
  );
}
