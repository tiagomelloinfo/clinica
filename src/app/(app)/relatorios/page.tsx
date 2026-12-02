import { requireUser } from "@/lib/auth";
import { hoursReport } from "@/lib/schedule";
import { Empty, PageHeader, Stat } from "@/components/ui";
import { addDays, formatDateBR, formatDuration, monthRangeISO, startOfWeekISO, todayISO } from "@/lib/time";

export const metadata = { title: "Horas trabalhadas" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default async function HoursPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const user = await requireUser(["ADMIN", "PROFESSIONAL"]);
  const tz = user.timezone;
  const sp = await searchParams;
  const today = todayISO(tz);
  const month = monthRangeISO(today.slice(0, 7));
  let from = sp.de && ISO.test(sp.de) ? sp.de : month.first;
  let to = sp.ate && ISO.test(sp.ate) ? sp.ate : month.last;
  if (to < from) [from, to] = [to, from];
  if (addDays(from, 366) < to) to = addDays(from, 366);

  const rows = await hoursReport({
    clinicId: user.clinicId,
    from,
    to,
    tz,
    professionalId: user.role === "PROFESSIONAL" ? user.id : undefined,
  });

  const sum = (k: "availableMin" | "elapsedAvailableMin" | "attendedMin" | "idleMin" | "scheduledFutureMin" | "attendedInAvailabilityMin") =>
    rows.reduce((s, r) => s + r[k], 0);
  const occupancy = sum("elapsedAvailableMin") ? sum("attendedInAvailabilityMin") / sum("elapsedAvailableMin") : 0;

  const presets = [
    { label: "Este mês", de: month.first, ate: month.last },
    { label: "Esta semana", de: startOfWeekISO(today), ate: addDays(startOfWeekISO(today), 6) },
    { label: "Últimos 30 dias", de: addDays(today, -29), ate: today },
  ];

  return (
    <div>
      <PageHeader
        title={user.role === "ADMIN" ? "Horas trabalhadas × ociosas" : "Minhas horas"}
        subtitle={`Período: ${formatDateBR(from)} a ${formatDateBR(to)}`}
      />
      <div className="mb-6 flex flex-wrap items-end gap-2">
        <form className="flex flex-wrap items-end gap-2" action="/relatorios">
          <label><span className="label">De</span><input type="date" name="de" defaultValue={from} className="input" /></label>
          <label><span className="label">Até</span><input type="date" name="ate" defaultValue={to} className="input" /></label>
          <button className="btn-secondary">Aplicar</button>
        </form>
        {presets.map((p) => (
          <a key={p.label} href={`/relatorios?de=${p.de}&ate=${p.ate}`} className="btn-secondary">{p.label}</a>
        ))}
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Disponibilidade no período" value={formatDuration(sum("availableMin"))} hint={`${formatDuration(sum("elapsedAvailableMin"))} já transcorridas`} />
        <Stat label="Horas atendidas" value={formatDuration(sum("attendedMin"))} tone="green" />
        <Stat label="Horas ociosas" value={formatDuration(sum("idleMin"))} tone="amber" hint="Disponível e já transcorrido, sem atendimento" />
        <Stat label="Taxa de ocupação" value={`${Math.round(occupancy * 100)}%`} tone="teal" hint={`${formatDuration(sum("scheduledFutureMin"))} ainda agendadas`} />
      </div>

      {rows.length === 0 ? (
        <Empty>Nenhum profissional de saúde cadastrado.</Empty>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Profissional</th>
                <th className="text-right">Disponível</th>
                <th className="text-right">Bloqueado</th>
                <th className="text-right">Atendido</th>
                <th className="text-right">Ocioso</th>
                <th className="text-right">Agendado (futuro)</th>
                <th className="text-right">Faltas</th>
                <th className="w-48">Ocupação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.professionalId}>
                  <td>
                    <p className="font-medium">{r.name}</p>
                    {r.specialty && <p className="text-xs text-slate-500">{r.specialty}</p>}
                  </td>
                  <td className="text-right">
                    {formatDuration(r.availableMin)}
                    <p className="text-xs text-slate-400">{formatDuration(r.elapsedAvailableMin)} transcorrido</p>
                  </td>
                  <td className="text-right text-slate-500">{r.blockedMin ? formatDuration(r.blockedMin) : "—"}</td>
                  <td className="text-right text-emerald-700">
                    {formatDuration(r.attendedMin)}
                    <p className="text-xs text-slate-400">{r.appointmentsCompleted} atendimentos</p>
                  </td>
                  <td className="text-right text-amber-700">{formatDuration(r.idleMin)}</td>
                  <td className="text-right">{formatDuration(r.scheduledFutureMin)}</td>
                  <td className="text-right">{r.appointmentsNoShow} <span className="text-xs text-slate-400">({formatDuration(r.noShowMin)})</span></td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.min(100, r.occupancy * 100)}%` }} />
                      </div>
                      <span className="w-10 text-right text-xs">{Math.round(r.occupancy * 100)}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-xs text-slate-500">
        Como é calculado: <strong>Disponível</strong> vem da disponibilidade semanal cadastrada pelo profissional, descontados férias, folgas e feriados (coluna <strong>Bloqueado</strong>).{" "}
        <strong>Atendido</strong> soma a duração dos agendamentos marcados como “Atendido” (usando o início e fim reais da consulta quando registrados). <strong>Ocioso</strong> é o tempo de
        disponibilidade já transcorrido em que não houve atendimento (faltas e horários vagos contam como ociosos). A ocupação é
        atendido dentro da disponibilidade ÷ disponibilidade transcorrida.
      </p>
    </div>
  );
}
