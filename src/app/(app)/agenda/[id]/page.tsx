import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Field, PageHeader } from "@/components/ui";
import { setStatusAction, rescheduleAction, registerPaymentAction } from "@/app/actions/appointments";
import { addMovementAction } from "@/app/actions/stock";
import { money, qty, PAYMENT_LABEL, STATUS_COLOR, STATUS_LABEL, toNumber } from "@/lib/format";
import { formatDateBR, formatDateTimeBR, formatMinutes, isoDateOf, minuteOfDay, weekdayOf, WEEKDAYS } from "@/lib/time";

export const metadata = { title: "Agendamento" };

export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const appt = await db.appointment.findFirst({
    where: { id, clinicId: user.clinicId, ...(user.role === "PROFESSIONAL" ? { professionalId: user.id } : {}) },
    include: {
      patient: true,
      professional: { select: { name: true, specialty: true } },
      service: true,
      createdBy: { select: { name: true } },
      transactions: { orderBy: { occurredAt: "asc" } },
      stockMovements: { include: { product: true }, orderBy: { occurredAt: "asc" } },
    },
  });
  if (!appt) notFound();

  const products = await db.product.findMany({
    where: { clinicId: user.clinicId, active: true },
    orderBy: { name: "asc" },
  });

  const tz = user.timezone;
  const date = isoDateOf(appt.startsAt, tz);
  const start = minuteOfDay(appt.startsAt, tz);
  const duration = Math.round((appt.endsAt.getTime() - appt.startsAt.getTime()) / 60000);
  const paid = appt.transactions.filter((t) => t.type === "INCOME").reduce((s, t) => s + toNumber(t.amount), 0);
  const supplyCost = appt.stockMovements
    .filter((m) => m.type === "USAGE" || m.type === "ADJUSTMENT_OUT")
    .reduce((s, m) => s + toNumber(m.totalCost), 0);
  const canPay = user.role !== "PROFESSIONAL";

  const statusButtons = (["CONFIRMED", "COMPLETED", "NO_SHOW", "CANCELED", "SCHEDULED"] as const).filter((s) => s !== appt.status);

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={appt.patient.name}
        subtitle={
          <>
            {WEEKDAYS[weekdayOf(date)]}, {formatDateBR(date)} · {formatMinutes(start)}–{formatMinutes(start + duration)} ·{" "}
            {appt.professional.name}
          </>
        }
        actions={
          <>
            <Badge className={STATUS_COLOR[appt.status]}>{STATUS_LABEL[appt.status]}</Badge>
            <Link href={`/agenda?date=${date}`} className="btn-secondary">Voltar à agenda</Link>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card">
            <h2 className="mb-3 font-semibold">Detalhes</h2>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="label">Serviço</dt><dd>{appt.service?.name ?? "—"}</dd></div>
              <div><dt className="label">Valor previsto</dt><dd>{money(appt.price)}</dd></div>
              <div><dt className="label">Cliente</dt><dd><Link className="link" href={`/pacientes/${appt.patientId}`}>{appt.patient.name}</Link></dd></div>
              <div><dt className="label">Telefone</dt><dd>{appt.patient.phone ?? "—"}</dd></div>
              <div><dt className="label">Agendado por</dt><dd>{appt.createdBy?.name ?? "—"}</dd></div>
              <div><dt className="label">Criado em</dt><dd>{formatDateTimeBR(appt.createdAt, tz)}</dd></div>
              {appt.notes && <div className="col-span-2"><dt className="label">Observações</dt><dd className="whitespace-pre-wrap">{appt.notes}</dd></div>}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              {statusButtons.map((s) => (
                <ActionForm key={s} action={setStatusAction}>
                  <input type="hidden" name="id" value={appt.id} />
                  <input type="hidden" name="status" value={s} />
                  <SubmitButton className={s === "COMPLETED" ? "btn-primary" : s === "CANCELED" ? "btn-danger" : "btn-secondary"}>
                    {{ CONFIRMED: "Confirmar", COMPLETED: "Marcar como atendido", NO_SHOW: "Cliente faltou", CANCELED: "Cancelar", SCHEDULED: "Voltar para agendado" }[s]}
                  </SubmitButton>
                </ActionForm>
              ))}
            </div>
          </section>

          <section className="card">
            <h2 className="mb-1 font-semibold">Insumos utilizados</h2>
            <p className="mb-3 text-xs text-slate-500">Dá baixa no estoque pelo custo médio e vincula o consumo a este atendimento.</p>
            {appt.stockMovements.length > 0 && (
              <table className="table mb-4">
                <thead><tr><th>Produto</th><th>Qtd.</th><th className="text-right">Custo</th></tr></thead>
                <tbody>
                  {appt.stockMovements.map((m) => (
                    <tr key={m.id}>
                      <td>{m.product.name}</td>
                      <td>{qty(m.quantity)} {m.product.unit}</td>
                      <td className="text-right">{money(m.totalCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {products.length ? (
              <ActionForm action={addMovementAction} resetOnSuccess className="grid gap-3 sm:grid-cols-[1fr_120px_auto] sm:items-end">
                <input type="hidden" name="type" value="USAGE" />
                <input type="hidden" name="appointmentId" value={appt.id} />
                <Field label="Produto">
                  <select name="productId" className="input" required>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} (saldo {qty(p.quantity)} {p.unit})</option>
                    ))}
                  </select>
                </Field>
                <Field label="Quantidade">
                  <input name="quantity" inputMode="decimal" required className="input" />
                </Field>
                <SubmitButton className="btn-secondary">Registrar uso</SubmitButton>
              </ActionForm>
            ) : (
              <p className="text-sm text-slate-500">Nenhum produto cadastrado no estoque.</p>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="card">
            <h2 className="mb-3 font-semibold">Financeiro do atendimento</h2>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt>Valor previsto</dt><dd>{money(appt.price)}</dd></div>
              <div className="flex justify-between"><dt>Recebido</dt><dd className="text-emerald-700">{money(paid)}</dd></div>
              <div className="flex justify-between"><dt>Custo de insumos</dt><dd className="text-rose-700">{money(supplyCost)}</dd></div>
              <div className="flex justify-between border-t border-slate-100 pt-1 font-semibold"><dt>Margem</dt><dd>{money(paid - supplyCost)}</dd></div>
            </dl>
            {appt.transactions.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-slate-500">
                {appt.transactions.map((t) => (
                  <li key={t.id}>{formatDateTimeBR(t.occurredAt, tz)} · {PAYMENT_LABEL[t.paymentMethod]} · {money(t.amount)}</li>
                ))}
              </ul>
            )}
            {canPay && (
              <ActionForm action={registerPaymentAction} resetOnSuccess className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <input type="hidden" name="id" value={appt.id} />
                <Field label="Valor recebido (R$)">
                  <input name="amount" inputMode="decimal" defaultValue={Math.max(0, toNumber(appt.price) - paid).toFixed(2).replace(".", ",")} className="input" required />
                </Field>
                <Field label="Forma de pagamento">
                  <select name="paymentMethod" className="input">
                    {Object.entries(PAYMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
                <SubmitButton>Registrar pagamento</SubmitButton>
              </ActionForm>
            )}
          </section>

          <section className="card">
            <h2 className="mb-3 font-semibold">Remarcar</h2>
            <ActionForm action={rescheduleAction} className="space-y-3">
              <input type="hidden" name="id" value={appt.id} />
              <Field label="Data"><input type="date" name="date" defaultValue={date} className="input" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Horário"><input type="time" name="time" defaultValue={formatMinutes(start)} className="input" required /></Field>
                <Field label="Duração (min)"><input type="number" name="durationMin" min={5} max={600} step={5} defaultValue={duration} className="input" required /></Field>
              </div>
              <Field label="Observações"><textarea name="notes" rows={2} defaultValue={appt.notes ?? ""} className="input" /></Field>
              <SubmitButton className="btn-secondary">Salvar alterações</SubmitButton>
            </ActionForm>
          </section>
        </div>
      </div>
    </div>
  );
}
