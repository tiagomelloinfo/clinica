import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader, Stat } from "@/components/ui";
import { money, STATUS_COLOR, STATUS_LABEL, toNumber } from "@/lib/format";
import { hoursReport } from "@/lib/schedule";
import { addDays, dayRange, formatDateBR, formatDuration, formatMinutes, minuteOfDay, monthRangeISO, startOfWeekISO, todayISO, weekdayOf, WEEKDAYS } from "@/lib/time";

export const metadata = { title: "Início" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const user = await requireUser();
  const tz = user.timezone;
  const today = todayISO(tz);
  const { start, end } = dayRange(today, tz);
  const isPro = user.role === "PROFESSIONAL";
  const sp = await searchParams;

  const todays = await db.appointment.findMany({
    where: {
      clinicId: user.clinicId,
      startsAt: { gte: start, lt: end },
      status: { not: "CANCELED" },
      ...(isPro ? { professionalId: user.id } : {}),
    },
    include: { patient: { select: { name: true } }, professional: { select: { name: true } }, service: { select: { name: true } } },
    orderBy: { startsAt: "asc" },
  });

  let stats: React.ReactNode = null;
  if (user.role === "ADMIN") {
    const month = monthRangeISO(today.slice(0, 7));
    const range = { gte: dayRange(month.first, tz).start, lt: dayRange(month.next, tz).start };
    const [inc, exp, products] = await Promise.all([
      db.transaction.aggregate({ where: { clinicId: user.clinicId, type: "INCOME", occurredAt: range }, _sum: { amount: true } }),
      db.transaction.aggregate({ where: { clinicId: user.clinicId, type: "EXPENSE", occurredAt: range }, _sum: { amount: true } }),
      db.product.findMany({ where: { clinicId: user.clinicId, active: true }, select: { quantity: true, minQuantity: true } }),
    ]);
    const low = products.filter((p) => p.quantity.lte(p.minQuantity)).length;
    const balance = toNumber(inc._sum.amount) - toNumber(exp._sum.amount);
    stats = (
      <>
        <Stat label="Agendamentos hoje" value={todays.length} />
        <Stat label="Entradas no mês" value={money(inc._sum.amount)} tone="green" />
        <Stat label="Saldo do mês" value={money(balance)} tone={balance >= 0 ? "teal" : "red"} hint={`Saídas: ${money(exp._sum.amount)}`} />
        <Stat label="Produtos a repor" value={low} tone={low ? "red" : "green"} hint={<Link href="/estoque" className="link">Ver estoque</Link>} />
      </>
    );
  } else if (isPro) {
    const week = startOfWeekISO(today);
    const [row] = await hoursReport({ clinicId: user.clinicId, from: week, to: addDays(week, 6), tz, professionalId: user.id });
    stats = (
      <>
        <Stat label="Meus atendimentos hoje" value={todays.length} />
        <Stat label="Atendido na semana" value={formatDuration(row?.attendedMin ?? 0)} tone="green" />
        <Stat label="Ocioso na semana" value={formatDuration(row?.idleMin ?? 0)} tone="amber" />
        <Stat label="Agendado (restante)" value={formatDuration(row?.scheduledFutureMin ?? 0)} tone="teal" />
      </>
    );
  } else {
    stats = (
      <>
        <Stat label="Agendamentos hoje" value={todays.length} />
        <Stat label="Confirmados" value={todays.filter((a) => a.status === "CONFIRMED").length} tone="teal" />
        <Stat label="A confirmar" value={todays.filter((a) => a.status === "SCHEDULED").length} tone="amber" />
        <Stat label="Atendidos" value={todays.filter((a) => a.status === "COMPLETED").length} tone="green" />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title={`Olá, ${user.name.split(" ")[0]}`}
        subtitle={`${WEEKDAYS[weekdayOf(today)]}, ${formatDateBR(today)}`}
        actions={<Link href="/agenda/novo" className="btn-primary">Novo agendamento</Link>}
      />
      {sp.erro === "permissao" && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Você não tem permissão para acessar aquela página.</p>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats}</div>

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">{isPro ? "Minha agenda de hoje" : "Agenda de hoje"}</h2>
          <Link href="/agenda" className="link text-sm">Abrir agenda</Link>
        </div>
        {todays.length === 0 ? (
          <Empty>Nenhum agendamento para hoje.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {todays.map((a) => (
              <li key={a.id}>
                <Link href={`/agenda/${a.id}`} className="flex items-center justify-between gap-3 py-2 hover:bg-slate-50">
                  <div className="flex items-center gap-4">
                    <span className="w-24 font-mono text-sm text-slate-500">
                      {formatMinutes(minuteOfDay(a.startsAt, tz))}–{formatMinutes(minuteOfDay(a.endsAt, tz))}
                    </span>
                    <div>
                      <p className="font-medium">{a.patient.name}</p>
                      <p className="text-xs text-slate-500">{isPro ? "" : `${a.professional.name} · `}{a.service?.name ?? "Atendimento"}</p>
                    </div>
                  </div>
                  <Badge className={STATUS_COLOR[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
