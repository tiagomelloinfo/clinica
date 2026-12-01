import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PatientForm } from "@/components/patient-form";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Novo cliente" };

export default async function NewPatientPage() {
  await requireUser();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Novo cliente" actions={<Link href="/pacientes" className="btn-secondary">Voltar</Link>} />
      <div className="card"><PatientForm /></div>
    </div>
  );
}
