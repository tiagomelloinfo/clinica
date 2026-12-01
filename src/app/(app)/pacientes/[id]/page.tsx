import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PatientForm } from "@/components/patient-form";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { money, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import { formatDateTimeBR } from "@/lib/time";

export const metadata = { title: "Cliente" };

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const patient = await db.patient.findFirst({
    where: { id, clinicId: user.clinicId },
    include: {
      appointments: {
        where: user.role === "PROFESSIONAL" ? { professionalId: user.id } : {},
        include: { professional: { select: { name: true } }, service: { select: { name: true } } },
        orderBy: { startsAt: "desc" },
        take: 100,
      },
    },
  });
  if (!patient) notFound();

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={patient.name}
        actions={
          <>
            <Link href={`/agenda/novo?patient=${patient.id}`} className="btn-primary">Agendar</Link>
            <Link href="/pacientes" className="btn-secondary">Voltar</Link>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-4 font-semibold">Dados cadastrais</h2>
          <PatientForm patient={patient} />
        </section>
        <section className="card">
          <h2 className="mb-4 font-semibold">Histórico de atendimentos</h2>
          {patient.appointments.length === 0 ? (
            <Empty>Nenhum atendimento.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {patient.appointments.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div>
                    <Link href={`/agenda/${a.id}`} className="link">{formatDateTimeBR(a.startsAt, user.timezone)}</Link>
                    <p className="text-xs text-slate-500">{a.professional.name}{a.service ? ` · ${a.service.name}` : ""} · {money(a.price)}</p>
                  </div>
                  <Badge className={STATUS_COLOR[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
