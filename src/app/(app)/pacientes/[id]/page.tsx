import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { AuditTrail } from "@/components/audit-trail";
import { AnamnesisForm } from "@/components/clinical-forms";
import { PatientForm } from "@/components/patient-form";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { RECORD_LABELS, canReadClinical } from "@/lib/audit";
import { money, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import { formatDateTimeBR, formatMinutes, minuteOfDay } from "@/lib/time";

export const metadata = { title: "Cliente" };

type Tab = "dados" | "anamnese" | "consultas" | "historico";

export default async function PatientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const clinical = canReadClinical(user.role);
  const requested = (await searchParams).aba as Tab | undefined;
  const tabs: { key: Tab; label: string }[] = clinical
    ? [
        { key: "anamnese", label: "Ficha de anamnese" },
        { key: "consultas", label: "Histórico de consultas" },
        { key: "dados", label: "Dados cadastrais" },
        { key: "historico", label: "Histórico de alterações" },
      ]
    : [
        { key: "dados", label: "Dados cadastrais" },
        { key: "consultas", label: "Agendamentos" },
        { key: "historico", label: "Histórico de alterações" },
      ];
  const tab = tabs.find((t) => t.key === requested)?.key ?? tabs[0].key;
  const tz = user.timezone;

  const patient = await db.patient.findFirst({ where: { id, clinicId: user.clinicId } });
  if (!patient) notFound();

  const header = (
    <PageHeader
      title={patient.name}
      subtitle={[patient.phone, patient.email, patient.birthDate && `Nascimento: ${patient.birthDate.toISOString().slice(0, 10).split("-").reverse().join("/")}`]
        .filter(Boolean)
        .join(" · ")}
      actions={
        <>
          <Link href={`/agenda/novo?patient=${patient.id}`} className="btn-primary">Agendar</Link>
          <Link href="/pacientes" className="btn-secondary">Voltar</Link>
        </>
      }
    />
  );

  const nav = (
    <div className="mb-6 flex flex-wrap gap-1 border-b border-slate-200">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={`/pacientes/${patient.id}?aba=${t.key}`}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t.key ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );

  let body: React.ReactNode = null;

  if (tab === "dados") {
    body = <section className="card max-w-3xl"><PatientForm patient={patient} /></section>;
  }

  if (tab === "anamnese" && clinical) {
    const a = await db.anamnesis.findUnique({
      where: { patientId: patient.id },
      include: { createdBy: { select: { name: true } }, updatedBy: { select: { name: true } } },
    });
    body = (
      <section className="card">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Ficha de anamnese</h2>
          {a ? (
            <p className="text-xs text-slate-500">
              Preenchida por {a.createdBy?.name ?? "—"} em {formatDateTimeBR(a.createdAt, tz)} · última edição por {a.updatedBy?.name ?? "—"} em{" "}
              {formatDateTimeBR(a.updatedAt, tz)} · <Link className="link" href={`/pacientes/${patient.id}?aba=historico`}>ver versões</Link>
            </p>
          ) : (
            <p className="text-xs text-amber-700">Ainda não preenchida.</p>
          )}
        </div>
        {user.role === "ADMIN" && <p className="mb-3 text-xs text-slate-500">Somente leitura: apenas profissionais de saúde editam a anamnese.</p>}
        <AnamnesisForm patientId={patient.id} anamnesis={a ?? null} readOnly={user.role !== "PROFESSIONAL"} />
      </section>
    );
  }

  if (tab === "consultas") {
    const appointments = await db.appointment.findMany({
      where: { clinicId: user.clinicId, patientId: patient.id },
      include: {
        professional: { select: { name: true, specialty: true } },
        service: { select: { name: true } },
      },
      orderBy: { startsAt: "desc" },
      take: 200,
    });
    const records = clinical
      ? await db.consultationRecord.findMany({
          where: { clinicId: user.clinicId, patientId: patient.id },
          include: { updatedBy: { select: { name: true } } },
        })
      : [];
    const recordOf = new Map(records.map((r) => [r.appointmentId, r]));
    const canOpen = (profId: string) => user.role !== "PROFESSIONAL" || profId === user.id;

    body = appointments.length === 0 ? (
      <Empty>Nenhum agendamento.</Empty>
    ) : !clinical ? (
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Data</th><th>Profissional</th><th>Serviço</th><th>Status</th><th className="text-right">Valor</th></tr></thead>
          <tbody>
            {appointments.map((a) => (
              <tr key={a.id}>
                <td><Link className="link" href={`/agenda/${a.id}`}>{formatDateTimeBR(a.startsAt, tz)}</Link></td>
                <td>{a.professional.name}</td>
                <td>{a.service?.name ?? "—"}</td>
                <td><Badge className={STATUS_COLOR[a.status]}>{STATUS_LABEL[a.status]}</Badge></td>
                <td className="text-right">{money(a.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <ol className="space-y-4">
        {appointments.map((a) => {
          const r = recordOf.get(a.id);
          return (
            <li key={a.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {formatDateTimeBR(a.startsAt, tz)}
                    <span className="font-normal text-slate-500"> · {a.professional.name}{a.professional.specialty ? ` (${a.professional.specialty})` : ""}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {a.service?.name ?? "Atendimento"} · Agendado em {formatDateTimeBR(a.createdAt, tz)}
                    {a.confirmedAt && ` · Confirmado em ${formatDateTimeBR(a.confirmedAt, tz)}`}
                    {a.startedAt && ` · Início ${formatDateTimeBR(a.startedAt, tz)}`}
                    {a.endedAt && ` · Fim ${formatMinutes(minuteOfDay(a.endedAt, tz))}`}
                    {a.canceledAt && ` · Cancelado em ${formatDateTimeBR(a.canceledAt, tz)}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className={STATUS_COLOR[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                  {canOpen(a.professionalId) && <Link className="btn-secondary px-3 py-1 text-xs" href={`/agenda/${a.id}`}>Abrir</Link>}
                </div>
              </div>
              {r ? (
                <>
                  <dl className="mt-3 grid gap-3 border-t border-slate-100 pt-3 md:grid-cols-2">
                    {Object.entries(RECORD_LABELS).map(([field, label]) => (
                      <div key={field}>
                        <dt className="label">{label}</dt>
                        <dd className="whitespace-pre-wrap text-sm">{(r as unknown as Record<string, string | null>)[field] || <span className="text-slate-400">—</span>}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 text-xs text-slate-400">Última edição por {r.updatedBy?.name ?? "—"} em {formatDateTimeBR(r.updatedAt, tz)}</p>
                </>
              ) : (
                ["COMPLETED", "IN_PROGRESS"].includes(a.status) && <p className="mt-3 text-sm text-slate-400">Sem registro clínico.</p>
              )}
            </li>
          );
        })}
      </ol>
    );
  }

  if (tab === "historico") {
    const entries = await db.auditLog.findMany({
      where: {
        clinicId: user.clinicId,
        patientId: patient.id,
        ...(clinical ? {} : { entity: { in: ["APPOINTMENT", "PAYMENT"] } }),
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    });
    body = (
      <section className="card">
        <h2 className="mb-1 font-semibold">Histórico de alterações</h2>
        <p className="mb-4 text-xs text-slate-500">
          Toda inclusão ou alteração {clinical ? "na anamnese, nos registros das consultas, " : ""}nos agendamentos e pagamentos, com data, hora e autor. Clique para ver o antes e depois.
        </p>
        <AuditTrail entries={entries} tz={tz} />
      </section>
    );
  }

  return (
    <div className="max-w-6xl">
      {header}
      {nav}
      {body}
    </div>
  );
}
