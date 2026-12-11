import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, ROLE_LABEL } from "@/lib/auth";
import { db } from "@/lib/db";
import { AuditTrail } from "@/components/audit-trail";
import { AnamnesisForm } from "@/components/clinical-forms";
import { PatientForm } from "@/components/patient-form";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { RECORD_LABELS, canReadClinical } from "@/lib/audit";
import { ACCESS_LABEL, logAccess } from "@/lib/access";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { setConsentAction } from "@/app/actions/patients";
import { money, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import { formatDateTimeBR, formatDateTimeFull, formatMinutes, minuteOfDay } from "@/lib/time";

export const metadata = { title: "Cliente" };

type Tab = "dados" | "anamnese" | "consultas" | "historico" | "acessos";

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
        ...(user.role === "ADMIN" ? [{ key: "acessos" as const, label: "Acessos a dados clínicos" }] : []),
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
  const consentActive = !!patient.consentAt && !patient.consentRevokedAt;

  const header = (
    <PageHeader
      title={patient.name}
      subtitle={[patient.phone, patient.email, patient.birthDate && `Nascimento: ${patient.birthDate.toISOString().slice(0, 10).split("-").reverse().join("/")}`]
        .filter(Boolean)
        .join(" · ")}
      actions={
        <>
          {consentActive ? (
            <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">Consentimento LGPD</Badge>
          ) : (
            <Link href={`/pacientes/${patient.id}?aba=dados`}>
              <Badge className="border-amber-300 bg-amber-50 text-amber-800">Sem consentimento LGPD</Badge>
            </Link>
          )}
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
    const recorder = patient.consentRecordedById
      ? await db.user.findUnique({ where: { id: patient.consentRecordedById }, select: { name: true } })
      : null;
    body = (
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2"><PatientForm patient={patient} /></section>
        <section className="card h-fit">
          <h2 className="mb-2 font-semibold">Consentimento LGPD</h2>
          {consentActive ? (
            <p className="text-sm">
              Registrado em <span className="font-mono">{formatDateTimeBR(patient.consentAt!, tz)}</span>
              {recorder ? ` por ${recorder.name}` : ""}.
            </p>
          ) : patient.consentRevokedAt ? (
            <p className="text-sm text-amber-800">
              Revogado em <span className="font-mono">{formatDateTimeBR(patient.consentRevokedAt, tz)}</span>. Os registros clínicos já
              existentes são mantidos pelo prazo legal de guarda do prontuário.
            </p>
          ) : (
            <p className="text-sm text-amber-800">Ainda não registrado. Colete a assinatura do termo antes do primeiro atendimento.</p>
          )}
          <ActionForm action={setConsentAction} className="mt-3">
            <input type="hidden" name="id" value={patient.id} />
            {consentActive ? (
              <SubmitButton name="grant" value="0" className="btn-secondary">Registrar revogação</SubmitButton>
            ) : (
              <SubmitButton name="grant" value="1">Registrar consentimento</SubmitButton>
            )}
          </ActionForm>
          <p className="mt-3 text-xs text-slate-500">Cada registro ou revogação entra no histórico de alterações com data, hora e autor.</p>
          {user.role === "ADMIN" && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <h3 className="mb-1 text-sm font-semibold">Pedido do titular (LGPD)</h3>
              <p className="mb-2 text-xs text-slate-500">Relatório completo dos dados deste cliente, para imprimir ou salvar em PDF, e arquivo JSON. A exportação fica registrada.</p>
              <Link href={`/imprimir/paciente/${patient.id}`} className="btn-secondary">Exportar dados</Link>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (tab === "anamnese" && clinical) {
    await logAccess(user, { patientId: patient.id, resource: "ANAMNESIS" });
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
        {!user.isProvider && <p className="mb-3 text-xs text-slate-500">Somente leitura: apenas profissionais de saúde editam a anamnese.</p>}
        <AnamnesisForm patientId={patient.id} anamnesis={a ?? null} readOnly={!user.isProvider} />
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
    if (clinical) await logAccess(user, { patientId: patient.id, resource: "CLINICAL_HISTORY" });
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
        ...(clinical ? {} : { entity: { in: ["PATIENT", "APPOINTMENT", "PAYMENT"] } }),
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    });
    body = (
      <section className="card">
        <h2 className="mb-1 font-semibold">Histórico de alterações</h2>
        <p className="mb-4 text-xs text-slate-500">
          Toda inclusão ou alteração nos dados cadastrais e no consentimento, {clinical ? "na anamnese, nos registros das consultas, " : ""}nos agendamentos e nos pagamentos, com data, hora e autor. Clique para ver o antes e depois.
        </p>
        <AuditTrail entries={entries} tz={tz} />
      </section>
    );
  }

  if (tab === "acessos" && user.role === "ADMIN") {
    const logs = await db.accessLog.findMany({
      where: { clinicId: user.clinicId, patientId: patient.id },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    body = (
      <section className="card">
        <h2 className="mb-1 font-semibold">Acessos a dados clínicos</h2>
        <p className="mb-4 text-xs text-slate-500">
          Quem visualizou a anamnese, o histórico de consultas ou o registro de uma consulta deste cliente. Visualizações repetidas da mesma
          pessoa em até 10 minutos são contadas uma vez.
        </p>
        {logs.length === 0 ? (
          <Empty>Nenhum acesso registrado.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Data e hora</th><th>Quem</th><th>Perfil</th><th>O que acessou</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap font-mono text-xs">{formatDateTimeFull(l.createdAt, tz)}</td>
                    <td>{l.userName}</td>
                    <td>{ROLE_LABEL[l.userRole]}</td>
                    <td>
                      {ACCESS_LABEL[l.resource]}
                      {l.appointmentId && <> · <Link className="link" href={`/agenda/${l.appointmentId}`}>consulta</Link></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
