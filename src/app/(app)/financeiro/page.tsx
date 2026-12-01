import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TransactionForm } from "@/components/transaction-form";
import { Empty, PageHeader, Stat } from "@/components/ui";
import { deleteTransactionAction } from "@/app/actions/finance";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, money, PAYMENT_LABEL, toNumber } from "@/lib/format";
import { currentMonth, dayRange, formatDateTimeBR, formatMonthBR, monthRangeISO, shiftMonth, todayISO } from "@/lib/time";

export const metadata = { title: "Financeiro" };

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const user = await requireUser(["ADMIN"]);
  const tz = user.timezone;
  const sp = await searchParams;
  const month = sp.mes && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : currentMonth(tz);
  const { first, next } = monthRangeISO(month);
  const range = { gte: dayRange(first, tz).start, lt: dayRange(next, tz).start };

  const [transactions, consumption, completed] = await Promise.all([
    db.transaction.findMany({
      where: { clinicId: user.clinicId, occurredAt: range },
      include: { user: { select: { name: true } } },
      orderBy: { occurredAt: "desc" },
    }),
    db.stockMovement.aggregate({
      where: { clinicId: user.clinicId, occurredAt: range, type: { in: ["USAGE", "ADJUSTMENT_OUT"] } },
      _sum: { totalCost: true },
    }),
    db.appointment.aggregate({
      where: { clinicId: user.clinicId, startsAt: range, status: "COMPLETED" },
      _count: true,
      _sum: { price: true },
    }),
  ]);

  const income = transactions.filter((t) => t.type === "INCOME").reduce((s, t) => s + toNumber(t.amount), 0);
  const expense = transactions.filter((t) => t.type === "EXPENSE").reduce((s, t) => s + toNumber(t.amount), 0);
  const supplyCost = toNumber(consumption._sum.totalCost);

  const byCategory = new Map<string, { type: string; total: number }>();
  for (const t of transactions) {
    const key = `${t.type}:${t.category}`;
    const cur = byCategory.get(key) ?? { type: t.type, total: 0 };
    cur.total += toNumber(t.amount);
    byCategory.set(key, cur);
  }
  const byMethod = new Map<string, number>();
  for (const t of transactions.filter((t) => t.type === "INCOME")) {
    byMethod.set(t.paymentMethod, (byMethod.get(t.paymentMethod) ?? 0) + toNumber(t.amount));
  }

  return (
    <div>
      <PageHeader
        title="Financeiro"
        subtitle={formatMonthBR(month)}
        actions={
          <>
            <Link href={`/financeiro?mes=${shiftMonth(month, -1)}`} className="btn-secondary">← Mês anterior</Link>
            <Link href={`/financeiro?mes=${shiftMonth(month, 1)}`} className="btn-secondary">Próximo mês →</Link>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Entradas" value={money(income)} tone="green" hint={`${completed._count} atendimentos realizados (${money(completed._sum.price)} previsto)`} />
        <Stat label="Saídas" value={money(expense)} tone="red" />
        <Stat label="Saldo do mês" value={money(income - expense)} tone={income - expense >= 0 ? "teal" : "red"} />
        <Stat label="Insumos consumidos" value={money(supplyCost)} tone="amber" hint="Custo dos produtos usados no período (custo médio)" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <section className="card overflow-x-auto p-0">
            <h2 className="px-5 pt-5 font-semibold">Lançamentos</h2>
            {transactions.length === 0 ? (
              <div className="p-5"><Empty>Nenhum lançamento neste mês.</Empty></div>
            ) : (
              <table className="table mt-3">
                <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pagamento</th><th className="text-right">Valor</th><th></th></tr></thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap">{formatDateTimeBR(t.occurredAt, tz)}</td>
                      <td>
                        {t.appointmentId ? <Link className="link" href={`/agenda/${t.appointmentId}`}>{t.description}</Link> : t.description}
                        <p className="text-xs text-slate-400">{t.user?.name}</p>
                      </td>
                      <td>{t.category}</td>
                      <td>{PAYMENT_LABEL[t.paymentMethod]}</td>
                      <td className={`whitespace-nowrap text-right font-medium ${t.type === "INCOME" ? "text-emerald-700" : "text-rose-700"}`}>
                        {t.type === "INCOME" ? "+" : "−"} {money(t.amount)}
                      </td>
                      <td>
                        <ActionForm action={deleteTransactionAction}>
                          <input type="hidden" name="id" value={t.id} />
                          <SubmitButton className="text-xs text-rose-600 hover:underline">excluir</SubmitButton>
                        </ActionForm>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="card">
            <h2 className="mb-3 font-semibold">Novo lançamento</h2>
            <TransactionForm incomeCategories={INCOME_CATEGORIES} expenseCategories={EXPENSE_CATEGORIES} payments={PAYMENT_LABEL} today={todayISO(tz)} />
          </section>
          <section className="card">
            <h2 className="mb-3 font-semibold">Por categoria</h2>
            {byCategory.size === 0 ? <p className="text-sm text-slate-500">—</p> : (
              <ul className="space-y-1 text-sm">
                {[...byCategory.entries()].sort((a, b) => b[1].total - a[1].total).map(([key, v]) => (
                  <li key={key} className="flex justify-between">
                    <span>{key.split(":")[1]}</span>
                    <span className={v.type === "INCOME" ? "text-emerald-700" : "text-rose-700"}>{money(v.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card">
            <h2 className="mb-3 font-semibold">Entradas por forma de pagamento</h2>
            {byMethod.size === 0 ? <p className="text-sm text-slate-500">—</p> : (
              <ul className="space-y-1 text-sm">
                {[...byMethod.entries()].map(([k, v]) => (
                  <li key={k} className="flex justify-between"><span>{PAYMENT_LABEL[k as keyof typeof PAYMENT_LABEL]}</span><span>{money(v)}</span></li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
