import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MovementForm } from "@/components/movement-form";
import { ProductForm } from "@/components/product-form";
import { Empty, PageHeader, Stat } from "@/components/ui";
import { money, MOVEMENT_LABEL, qty, toNumber } from "@/lib/format";
import { formatDateTimeBR } from "@/lib/time";

export const metadata = { title: "Produto" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const product = await db.product.findFirst({
    where: { id, clinicId: user.clinicId },
    include: {
      movements: {
        include: { user: { select: { name: true } }, appointment: { include: { patient: { select: { name: true } } } } },
        orderBy: { occurredAt: "desc" },
        take: 200,
      },
    },
  });
  if (!product) notFound();
  const isAdmin = user.role === "ADMIN";

  return (
    <div className="max-w-6xl">
      <PageHeader title={product.name} actions={<Link href="/estoque" className="btn-secondary">Voltar</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Saldo" value={`${qty(product.quantity)} ${product.unit}`} tone={product.quantity.lte(product.minQuantity) ? "red" : "slate"} />
        <Stat label="Custo médio" value={money(product.avgCost)} />
        <Stat label="Valor em estoque" value={money(toNumber(product.quantity) * toNumber(product.avgCost))} tone="teal" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Movimentações</h2>
          {product.movements.length === 0 ? <Empty>Sem movimentações.</Empty> : (
            <div className="card overflow-x-auto p-0">
              <table className="table">
                <thead><tr><th>Data</th><th>Tipo</th><th className="text-right">Qtd.</th><th className="text-right">Custo unit.</th><th className="text-right">Total</th><th>Detalhes</th></tr></thead>
                <tbody>
                  {product.movements.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{formatDateTimeBR(m.occurredAt, user.timezone)}</td>
                      <td>{MOVEMENT_LABEL[m.type]}</td>
                      <td className="text-right">{qty(m.quantity)}</td>
                      <td className="text-right">{money(m.unitCost)}</td>
                      <td className="text-right">{money(m.totalCost)}</td>
                      <td className="text-xs text-slate-500">
                        {m.user?.name}
                        {m.appointment && <> · <Link className="link" href={`/agenda/${m.appointment.id}`}>{m.appointment.patient.name}</Link></>}
                        {m.note && <> · {m.note}</>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="space-y-6">
          {product.active && (
            <section className="card">
              <h2 className="mb-3 font-semibold">Nova movimentação</h2>
              <MovementForm products={[]} fixedProductId={product.id} isAdmin={isAdmin} />
            </section>
          )}
          {isAdmin && (
            <section className="card">
              <h2 className="mb-3 font-semibold">Editar produto</h2>
              <ProductForm product={product} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
