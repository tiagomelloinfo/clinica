import Link from "next/link";
import type { AppointmentStatus } from "@prisma/client";
import { STATUS_COLOR } from "@/lib/format";
import { formatMinutes, type Interval } from "@/lib/time";

export type GridAppt = {
  id: string;
  start: number; // minuto do dia
  end: number;
  title: string;
  subtitle?: string;
  status: AppointmentStatus;
};

export type GridColumn = {
  key: string;
  title: string;
  subtitle?: string;
  availability: Interval[];
  freeSlots: { minute: number; href: string }[];
  appointments: GridAppt[];
  blocks?: { start: number; end: number; label: string }[];
  highlight?: boolean;
};

const PX_PER_MIN = 1.4;

export function AgendaGrid({ columns, startMin, endMin }: { columns: GridColumn[]; startMin: number; endMin: number }) {
  const height = (endMin - startMin) * PX_PER_MIN;
  const hours: number[] = [];
  for (let m = Math.ceil(startMin / 60) * 60; m <= endMin; m += 60) hours.push(m);
  const top = (m: number) => (Math.max(m, startMin) - startMin) * PX_PER_MIN;

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex min-w-fit">
        {/* régua de horas */}
        <div className="sticky left-0 z-20 w-14 shrink-0 border-r border-slate-200 bg-white">
          <div className="h-14 border-b border-slate-200" />
          <div className="relative" style={{ height }}>
            {hours.map((m) => (
              <span key={m} className="absolute right-2 -translate-y-1/2 text-[11px] text-slate-400" style={{ top: top(m) }}>
                {formatMinutes(m)}
              </span>
            ))}
          </div>
        </div>

        {columns.map((col) => (
          <div key={col.key} className="w-48 min-w-48 flex-1 border-r border-slate-100 last:border-r-0">
            <div className={`flex h-14 flex-col justify-center border-b border-slate-200 px-2 text-center ${col.highlight ? "bg-teal-50" : ""}`}>
              <p className="truncate text-sm font-semibold">{col.title}</p>
              {col.subtitle && <p className="truncate text-xs text-slate-500">{col.subtitle}</p>}
            </div>
            <div className="relative bg-slate-50" style={{ height }}>
              {hours.map((m) => (
                <div key={m} className="absolute inset-x-0 border-t border-slate-200/70" style={{ top: top(m) }} />
              ))}
              {col.availability.map((iv) => (
                <div
                  key={`a${iv.start}`}
                  className="absolute inset-x-0 bg-white"
                  style={{ top: top(iv.start), height: (Math.min(iv.end, endMin) - Math.max(iv.start, startMin)) * PX_PER_MIN }}
                />
              ))}
              {(col.blocks ?? []).map((b) => (
                <div
                  key={`b${b.start}`}
                  title={b.label}
                  className="absolute inset-x-0 z-[5] flex items-start justify-center overflow-hidden border-y border-slate-300 pt-1 text-[11px] font-medium text-slate-600"
                  style={{
                    top: top(b.start),
                    height: Math.max(16, (Math.min(b.end, endMin) - Math.max(b.start, startMin)) * PX_PER_MIN),
                    backgroundImage: "repeating-linear-gradient(135deg, rgb(226 232 240) 0 6px, rgb(241 245 249) 6px 12px)",
                  }}
                >
                  <span className="rounded bg-white/80 px-1.5">{b.label}</span>
                </div>
              ))}
              {col.freeSlots.map((s) => (
                <Link
                  key={`f${s.minute}`}
                  href={s.href}
                  title={`Agendar às ${formatMinutes(s.minute)}`}
                  className="group absolute inset-x-1 flex items-center justify-center rounded text-[11px] text-transparent hover:bg-teal-50 hover:text-teal-700"
                  style={{ top: top(s.minute) + 1, height: 30 * PX_PER_MIN - 2 }}
                >
                  + {formatMinutes(s.minute)}
                </Link>
              ))}
              {col.appointments.map((a) => (
                <Link
                  key={a.id}
                  href={`/agenda/${a.id}`}
                  className={`absolute inset-x-1 z-10 overflow-hidden rounded-md border px-2 py-1 text-xs shadow-sm hover:z-20 hover:shadow ${STATUS_COLOR[a.status]}`}
                  style={{ top: top(a.start), height: Math.max(18, (Math.min(a.end, endMin) - Math.max(a.start, startMin)) * PX_PER_MIN - 2) }}
                >
                  <p className="truncate font-semibold">
                    {formatMinutes(a.start)} {a.title}
                  </p>
                  {a.subtitle && <p className="truncate opacity-80">{a.subtitle}</p>}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
      <span className="flex items-center gap-1"><span className="h-3 w-3 rounded border border-slate-300 bg-white" /> Disponível</span>
      <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-slate-100" /> Fora da disponibilidade</span>
      <span className="flex items-center gap-1"><span className="h-3 w-3 rounded border border-slate-300" style={{ backgroundImage: "repeating-linear-gradient(135deg, rgb(226 232 240) 0 3px, rgb(241 245 249) 3px 6px)" }} /> Bloqueado</span>
      {(["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "NO_SHOW"] as const).map((s) => (
        <span key={s} className="flex items-center gap-1">
          <span className={`h-3 w-3 rounded border ${STATUS_COLOR[s]}`} />
          {{ SCHEDULED: "Agendado", CONFIRMED: "Confirmado", IN_PROGRESS: "Em atendimento", COMPLETED: "Atendido", NO_SHOW: "Faltou" }[s]}
        </span>
      ))}
      <span>Clique em um horário livre para agendar.</span>
    </div>
  );
}
