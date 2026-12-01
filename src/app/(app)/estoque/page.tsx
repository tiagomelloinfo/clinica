import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MovementForm } from "@/components/movement-form";
import { ProductForm } from "@/components/product-form";
import { Badge, Empty, PageHeader, Stat } from "@/components/ui";
import { money, MOVEMENT_LABEL, qty, toNumber } from "@/lib/format";
import { formatDateTimeBR } from "@/lib/time";

export const metadata = { title: "Estoque" };

export default async function StockPage() {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const [products, recent] = await Promise.all([
    db.product.findMany({ where: { clinicId: user.clinicId }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.stockMovement.findMany({
      where: { clinicId: user.clinicId },
      include: { product: true, user: { select: { name: true } } },
      orderBy: { occurredAt: "desc" },
      take: 15,
    }),
  ]);
  const active = products.filter((p) => p.active);
  const low = active.filter((p) => p.quantity.lte(p.minQuantity));
  const inventoryValue = active.reduce((s, p) => s + toNumber(p.quantity) * toNumber(p.avgCost), 0);

  return (
    <div>
      <PageHeader title="Estoque" subtitle="Insumos da clínica: compras, consumo e saldo atual." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Produtos ativos" value={active.length} />
        <Stat label="Abaixo do mínimo" value={low.length} tone={low.length ? "red" : "green"} />
        <Stat label="Valor em estoque" value={money(inventoryValue)} hint="Saldo × custo médio" tone="teal" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          {products.length === 0 ? (
            <Empty>Nenhum produto cadastrado.</Empty>
          ) : (
            <div className="card overflow-x-auto p-0">
              <table className="table">
                <thead><tr><th>Produto</th><th className="text-right">Saldo</th><th className="text-right">Mínimo</th><th className="text-right">Custo médio</th><th></th></tr></thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                      <td><Link href={`/estoque/${p.id}`} className="link">{p.name}</Link>{p.sku && <span className="ml-2 text-xs text-slate-400">{p.sku}</span>}</td>
                      <td className="text-right font-medium">{qty(p.quantity)} {p.unit}</td>
                      <td className="text-right text-slate-500">{qty(p.minQuantity)}</td>
                      <td className="text-right">{money(p.avgCost)}</td>
                      <td>{p.active && p.quantity.lte(p.minQuantity) && <Badge className="border-rose-200 bg-rose-50 text-rose-700">Repor</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2 className="mb-3 mt-8 font-semibold">Últimas movimentações</h2>
          {recent.length === 0 ? <Empty>Sem movimentações.</Empty> : (
            <div className="card overflow-x-auto p-0">
              <table className="table">
                <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th className="text-right">Qtd.</th><th className="text-right">Valor</th><th>Por</th></tr></thead>
                <tbody>
                  {recent.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{formatDateTimeBR(m.occurredAt, user.timezone)}</td>
                      <td>{m.product.name}</td>
                      <td>{MOVEMENT_LABEL[m.type]}{m.appointmentId && <Link href={`/agenda/${m.appointmentId}`} className="link ml-1 text-xs">(atendimento)</Link>}</td>
                      <td className={`text-right ${m.type === "PURCHASE" || m.type === "ADJUSTMENT_IN" ? "text-emerald-700" : "text-rose-700"}`}>
                        {m.type === "PURCHASE" || m.type === "ADJUSTMENT_IN" ? "+" : "−"}{qty(m.quantity)}
                      </td>
                      <td className="text-right">{money(m.totalCost)}</td>
                      <td className="text-slate-500">{m.user?.name ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-6">
          {active.length > 0 && (
            <section className="card">
              <h2 className="mb-3 font-semibold">{isAdmin ? "Nova movimentação" : "Registrar uso de produto"}</h2>
              <MovementForm products={active.map((p) => ({ id: p.id, name: p.name, unit: p.unit }))} isAdmin={isAdmin} />
            </section>
          )}
          {isAdmin && (
            <section className="card">
              <h2 className="mb-3 font-semibold">Novo produto</h2>
              <ProductForm />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
