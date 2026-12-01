import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { AppointmentForm } from "@/components/appointment-form";
import { PageHeader, Empty } from "@/components/ui";
import { toNumber } from "@/lib/format";
import { todayISO } from "@/lib/time";

export const metadata = { title: "Novo agendamento" };

export default async function NewAppointmentPage({
  searchParams,
}: {
  searchParams: Promise<{ prof?: string; date?: string; time?: string; patient?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const [professionals, patients, services] = await Promise.all([
    db.user.findMany({
      where: { clinicId: user.clinicId, role: "PROFESSIONAL", active: true, ...(user.role === "PROFESSIONAL" ? { id: user.id } : {}) },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.patient.findMany({ where: { clinicId: user.clinicId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.service.findMany({ where: { clinicId: user.clinicId, active: true }, orderBy: { name: "asc" } }),
  ]);

  const time = sp.time && /^\d+$/.test(sp.time) ? Number(sp.time) : undefined;

  return (
    <div className="max-w-3xl">
      <PageHeader title="Novo agendamento" actions={<Link href="/agenda" className="btn-secondary">Voltar</Link>} />
      {professionals.length === 0 ? (
        <Empty>Não há profissionais de saúde ativos.</Empty>
      ) : patients.length === 0 ? (
        <Empty>
          Cadastre um cliente antes de agendar. <Link href="/pacientes/novo" className="link">Novo cliente</Link>
        </Empty>
      ) : (
        <div className="card">
          <AppointmentForm
            professionals={professionals}
            patients={patients}
            services={services.map((s) => ({ id: s.id, name: s.name, durationMin: s.durationMin, price: toNumber(s.price) }))}
            defaults={{
              professionalId: professionals.some((p) => p.id === sp.prof) ? sp.prof : undefined,
              date: sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayISO(user.timezone),
              time,
              patientId: sp.patient,
            }}
          />
          <p className="mt-4 text-xs text-slate-500">
            Não encontrou o cliente? <Link href="/pacientes/novo" className="link">Cadastrar novo cliente</Link>
          </p>
        </div>
      )}
    </div>
  );
}
