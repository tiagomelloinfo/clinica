import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { AgendaGrid, Legend, type GridColumn } from "@/components/agenda-grid";
import { PageHeader, Empty } from "@/components/ui";
import { availabilityFor, blockedIntervals, BUSY_STATUSES, loadBlocks, splitByDay } from "@/lib/schedule";
import { BLOCK_LABEL } from "@/lib/blocks";
import { providerMembershipWhere } from "@/lib/members";
import {
  addDays,
  dayRange,
  formatDateBR,
  isoDateOf,
  localToInstant,
  minuteOfDay,
  startOfWeekISO,
  subtractIntervals,
  todayISO,
  weekdayOf,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  type Interval,
} from "@/lib/time";

export const metadata = { title: "Agenda" };

type SP = Promise<{ date?: string; prof?: string; view?: string }>;

export default async function AgendaPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const tz = user.timezone;
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayISO(tz);
  const isPro = user.role === "PROFESSIONAL";

  const professionals = await db.user.findMany({
    where: { memberships: { some: providerMembershipWhere(user.clinicId) }, ...(isPro ? { id: user.id } : {}) },
    include: { availabilities: { where: { clinicId: user.clinicId } } },
    orderBy: { name: "asc" },
  });

  const profFilter = isPro ? user.id : sp.prof && professionals.some((p) => p.id === sp.prof) ? sp.prof : undefined;
  const view = sp.view === "semana" && (profFilter || professionals.length === 1) ? "semana" : "dia";
  const selected = profFilter ?? (view === "semana" ? professionals[0]?.id : undefined);

  const days = view === "semana" ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeekISO(date), i)) : [date];
  const range = { start: dayRange(days[0], tz).start, end: dayRange(days[days.length - 1], tz).end };
  const shownProfs = selected ? professionals.filter((p) => p.id === selected) : professionals;

  const appts = await db.appointment.findMany({
    where: {
      clinicId: user.clinicId,
      professionalId: { in: shownProfs.map((p) => p.id) },
      startsAt: { lt: range.end },
      endsAt: { gt: range.start },
      status: { not: "CANCELED" },
    },
    include: { patient: { select: { name: true } }, service: { select: { name: true } } },
    orderBy: { startsAt: "asc" },
  });

  // compromissos em outras clínicas: só ocupam horário, sem nenhum dado (paciente, clínica)
  const busyElsewhere = await db.appointment.findMany({
    select: { professionalId: true, startsAt: true, endsAt: true },
    where: {
      clinicId: { not: user.clinicId },
      professionalId: { in: shownProfs.map((p) => p.id) },
      startsAt: { lt: range.end },
      endsAt: { gt: range.start },
      status: { in: [...BUSY_STATUSES] },
    },
  });

  const blocks = await loadBlocks(user.clinicId, shownProfs.map((p) => p.id), range.start, range.end);

  const now = new Date();
  const today = todayISO(tz);
  let minStart = 8 * 60;
  let maxEnd = 18 * 60;

  function buildColumn(profId: string, day: string, title: string, subtitle?: string): GridColumn {
    const prof = shownProfs.find((p) => p.id === profId)!;
    const availability = availabilityFor(prof.availabilities, weekdayOf(day));
    const dayAppts = appts
      .filter((a) => a.professionalId === profId && isoDateOf(a.startsAt, tz) === day)
      .map((a) => {
        const start = minuteOfDay(a.startsAt, tz);
        const end = isoDateOf(a.endsAt, tz) === day ? minuteOfDay(a.endsAt, tz) : 24 * 60;
        return {
          id: a.id,
          start,
          end,
          status: a.status,
          title: a.patient.name,
          subtitle: a.service?.name ?? undefined,
        };
      });
    for (const iv of [...availability, ...dayAppts]) {
      minStart = Math.min(minStart, iv.start);
      maxEnd = Math.max(maxEnd, iv.end);
    }
    const elsewhere = busyElsewhere
      .filter((b) => b.professionalId === profId && isoDateOf(b.startsAt, tz) === day)
      .map((b): Interval => ({ start: minuteOfDay(b.startsAt, tz), end: isoDateOf(b.endsAt, tz) === day ? minuteOfDay(b.endsAt, tz) : 24 * 60 }));
    const dayBlocks = blocks
      .filter((b) => b.professionalId === null || b.professionalId === profId)
      .flatMap((b) =>
        (splitByDay(b.startsAt, b.endsAt, tz).get(day) ?? []).map((iv) => ({
          ...iv,
          label: `${BLOCK_LABEL[b.kind]}${b.reason ? ` · ${b.reason}` : ""}`,
        })),
      );
    const free = subtractIntervals(availability, [
      ...blockedIntervals(blocks, profId, day, tz),
      ...dayAppts.filter((a) => a.status !== "NO_SHOW").map((a): Interval => ({ start: a.start, end: a.end })),
      ...elsewhere,
    ]);
    const freeSlots: GridColumn["freeSlots"] = [];
    for (const iv of free) {
      for (let m = iv.start; m + 15 <= iv.end; m += 30) {
        if (localToInstant(day, m, tz) <= now) continue;
        freeSlots.push({ minute: m, href: `/agenda/novo?prof=${profId}&date=${day}&time=${m}` });
      }
    }
    return { key: `${profId}-${day}`, title, subtitle, availability, appointments: dayAppts, blocks: dayBlocks, freeSlots, highlight: day === today };
  }

  const columns =
    view === "semana" && shownProfs[0]
      ? days.map((d) => buildColumn(shownProfs[0].id, d, `${WEEKDAYS_SHORT[weekdayOf(d)]} ${formatDateBR(d).slice(0, 5)}`))
      : shownProfs.map((p) => buildColumn(p.id, date, p.name, p.specialty ?? undefined));

  const step = view === "semana" ? 7 : 1;
  const qs = (d: string, extra: Record<string, string | undefined> = {}) => {
    const params = new URLSearchParams({ date: d });
    const v = extra.view ?? (view === "semana" ? "semana" : undefined);
    const p = "prof" in extra ? extra.prof : profFilter;
    if (v) params.set("view", v);
    if (p) params.set("prof", p);
    return `/agenda?${params}`;
  };

  return (
    <div>
      <PageHeader
        title={isPro ? "Minha agenda" : "Agenda da clínica"}
        subtitle={
          view === "semana"
            ? `Semana de ${formatDateBR(days[0])} a ${formatDateBR(days[6])}${shownProfs[0] ? ` — ${shownProfs[0].name}` : ""}`
            : `${WEEKDAYS[weekdayOf(date)]}, ${formatDateBR(date)}`
        }
        actions={
          <Link href={`/agenda/novo?date=${date}${profFilter ? `&prof=${profFilter}` : ""}`} className="btn-primary">
            Novo agendamento
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={qs(addDays(date, -step))} className="btn-secondary">←</Link>
        <Link href={qs(today)} className="btn-secondary">Hoje</Link>
        <Link href={qs(addDays(date, step))} className="btn-secondary">→</Link>
        <form className="flex flex-wrap items-center gap-2" action="/agenda">
          <input type="date" name="date" defaultValue={date} className="input w-auto" />
          {!isPro && (
            <select name="prof" defaultValue={profFilter ?? ""} className="input w-auto">
              <option value="">Todos os profissionais</option>
              {professionals.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
          <select name="view" defaultValue={view} className="input w-auto">
            <option value="dia">Dia</option>
            <option value="semana">Semana (1 profissional)</option>
          </select>
          <button className="btn-secondary">Ver</button>
        </form>
      </div>

      {professionals.length === 0 ? (
        <Empty>
          Nenhum profissional de saúde vinculado a esta clínica.{" "}
          {user.role === "ADMIN" && <Link href="/equipe" className="link">Vincule profissionais em Equipe</Link>}
        </Empty>
      ) : (
        <>
          <div className="mb-3"><Legend /></div>
          <AgendaGrid columns={columns} startMin={Math.floor(minStart / 60) * 60} endMin={Math.ceil(maxEnd / 60) * 60} />
        </>
      )}
    </div>
  );
}
