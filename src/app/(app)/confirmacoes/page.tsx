import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listProviders } from "@/lib/members";
import { confirmationList } from "@/lib/confirmations";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Empty, Field, PageHeader } from "@/components/ui";
import { setStatusAction } from "@/app/actions/appointments";
import { STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import { addDays, dayRange, formatDateBR, isoDateOf, formatMinutes, minuteOfDay, todayISO, weekdayOf, WEEKDAYS } from "@/lib/time";

export const metadata = { title: "Confirmações" };

export default async function ConfirmationsPage({ searchParams }: { searchParams: Promise<{ date?: string; prof?: string }> }) {
  const user = await requireUser(["ADMIN", "RECEPTIONIST"]);
  const tz = user.timezone;
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : addDays(todayISO(tz), 1);
  const professionals = await listProviders(user.clinicId);
  const prof = professionals.some((p) => p.id === sp.prof) ? sp.prof : undefined;
  const list = await confirmationList(user.clinicId, date, tz, prof);
  // dia vazio (ex.: amanhã é sábado): sugere o próximo dia com consultas a confirmar
  const next = list.length
    ? null
    : await db.appointment.findFirst({
        where: {
          clinicId: user.clinicId,
          status: { in: ["SCHEDULED", "CONFIRMED"] },
          startsAt: { gte: dayRange(addDays(date, 1), tz).start },
          ...(prof ? { professionalId: prof } : {}),
        },
        orderBy: { startsAt: "asc" },
        select: { startsAt: true },
      });
  const nextDate = next ? isoDateOf(next.startsAt, tz) : null;
  const confirmed = list.filter((a) => a.status === "CONFIRMED").length;
  const qs = (d: string) => `/confirmacoes?date=${d}${prof ? `&prof=${prof}` : ""}`;

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Confirmações"
        subtitle={`${WEEKDAYS[weekdayOf(date)]}, ${formatDateBR(date)} · ${list.length} consulta${list.length === 1 ? "" : "s"} · ${confirmed} confirmada${confirmed === 1 ? "" : "s"} · ${list.length - confirmed} a confirmar`}
        actions={
          <Link href={`/imprimir/confirmacoes?date=${date}${prof ? `&prof=${prof}` : ""}`} className="btn-secondary">
            Imprimir lista
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={qs(addDays(date, -1))} className="btn-secondary" aria-label="Dia anterior">←</Link>
        <Link href={qs(addDays(todayISO(tz), 1))} className="btn-secondary">Amanhã</Link>
        <Link href={qs(addDays(date, 1))} className="btn-secondary" aria-label="Próximo dia">→</Link>
        <form className="flex flex-wrap items-center gap-2" action="/confirmacoes">
          <input type="date" name="date" defaultValue={date} className="input w-auto" />
          <select name="prof" defaultValue={prof ?? ""} className="input w-auto">
            <option value="">Todos os profissionais</option>
            {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn-secondary">Ver</button>
        </form>
      </div>

      {list.length > 0 && (
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-200" title={`${confirmed} de ${list.length} confirmadas`}>
          <div className="h-full rounded-full bg-teal-500" style={{ width: `${(confirmed / list.length) * 100}%` }} />
        </div>
      )}

      {list.length === 0 ? (
        <Empty>
          Nenhuma consulta a confirmar nesse dia.
          {nextDate && (
            <>
              {" "}Próximo dia com consultas:{" "}
              <Link href={qs(nextDate)} className="link">{WEEKDAYS[weekdayOf(nextDate)].toLowerCase()}, {formatDateBR(nextDate)}</Link>
            </>
          )}
        </Empty>
      ) : (
        <ul className="space-y-2">
          {list.map((a) => (
            <li key={a.id} className="card flex flex-wrap items-center gap-x-6 gap-y-3 py-3">
              <span className="w-14 font-mono text-lg font-semibold">{formatMinutes(minuteOfDay(a.startsAt, tz))}</span>
              <div className="min-w-48 flex-1">
                <Link href={`/pacientes/${a.patient.id}`} className="font-medium hover:underline">{a.patient.name}</Link>
                <p className="text-xs text-slate-500">{a.professional.name}{a.service ? ` · ${a.service.name}` : ""}</p>
              </div>
              <div className="w-44">
                {a.patient.phone ? (
                  <a href={`tel:${a.patient.phone.replace(/[^\d+]/g, "")}`} className="font-mono text-sm text-teal-700 hover:underline">
                    {a.patient.phone}
                  </a>
                ) : (
                  <span className="text-sm text-amber-700">Sem telefone</span>
                )}
              </div>
              <div className="w-28"><Badge className={STATUS_COLOR[a.status]}>{STATUS_LABEL[a.status]}</Badge></div>
              <div className="flex flex-wrap items-start justify-end gap-2 sm:w-[17rem]">
                {a.status === "SCHEDULED" && (
                  <ActionForm action={setStatusAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="status" value="CONFIRMED" />
                    <SubmitButton className="btn-primary px-3 py-1.5">Confirmar</SubmitButton>
                  </ActionForm>
                )}
                <details className="relative">
                  <summary className="btn-secondary list-none px-3 py-1.5 text-rose-600">Cancelar…</summary>
                  <ActionForm action={setStatusAction} className="absolute right-0 z-30 mt-2 w-72 space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="status" value="CANCELED" />
                    <Field label="Motivo (opcional)"><input name="cancelReason" className="input" placeholder="Ex.: paciente pediu para remarcar" /></Field>
                    <SubmitButton className="btn-danger w-full">Confirmar cancelamento</SubmitButton>
                  </ActionForm>
                </details>
                <Link href={`/agenda/${a.id}`} className="btn-secondary px-3 py-1.5">Abrir</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
