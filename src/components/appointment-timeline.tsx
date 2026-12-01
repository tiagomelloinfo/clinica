import type { Appointment } from "@prisma/client";
import { formatDateTimeBR } from "@/lib/time";

/** Datas do ciclo do agendamento, sempre no fuso da clínica */
export function AppointmentTimeline({ appt, tz, createdByName }: { appt: Appointment; tz: string; createdByName?: string | null }) {
  const fmt = (d: Date | null) => (d ? formatDateTimeBR(d, tz) : null);
  const items: [string, string | null, string?][] = [
    ["Agendado em", fmt(appt.createdAt), createdByName ? `por ${createdByName}` : undefined],
    ["Horário marcado", `${fmt(appt.startsAt)} – ${formatDateTimeBR(appt.endsAt, tz).slice(11)}`],
    ["Confirmação de comparecimento", fmt(appt.confirmedAt)],
    ["Início da consulta", fmt(appt.startedAt)],
    ["Fim da consulta", fmt(appt.endedAt)],
  ];
  if (appt.canceledAt) items.push(["Cancelado em", fmt(appt.canceledAt), appt.cancelReason ? `Motivo: ${appt.cancelReason}` : undefined]);
  if (appt.noShowAt) items.push(["Falta registrada em", fmt(appt.noShowAt)]);
  const duration = appt.startedAt && appt.endedAt ? Math.round((appt.endedAt.getTime() - appt.startedAt.getTime()) / 60000) : null;

  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.map(([label, value, hint]) => (
        <div key={label}>
          <dt className="label">{label}</dt>
          <dd className={value ? "font-mono" : "text-slate-400"}>{value ?? "—"}</dd>
          {hint && <dd className="text-xs text-slate-500">{hint}</dd>}
        </div>
      ))}
      {duration !== null && (
        <div>
          <dt className="label">Duração real</dt>
          <dd>{duration} min</dd>
        </div>
      )}
    </dl>
  );
}
