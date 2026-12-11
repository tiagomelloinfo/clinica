import Link from "next/link";
import { notFound } from "next/navigation";
import type { AppointmentStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AppointmentTimeline } from "@/components/appointment-timeline";
import { AuditTrail } from "@/components/audit-trail";
import { RecordForm } from "@/components/clinical-forms";
import { Badge, Field, PageHeader } from "@/components/ui";
import { setStatusAction, rescheduleAction, registerPaymentAction, setTimesAction, updatePriceAction } from "@/app/actions/appointments";
import { addMovementAction } from "@/app/actions/stock";
import { canReadClinical } from "@/lib/audit";
import { logAccess } from "@/lib/access";
import { DocumentSection } from "@/components/document-forms";
import { DOC_TYPES, canViewDoc, issueBlocker } from "@/lib/documents";
import { money, qty, PAYMENT_LABEL, STATUS_COLOR, STATUS_LABEL, toNumber } from "@/lib/format";
import { formatDateBR, formatDateTimeBR, formatMinutes, isoDateOf, minuteOfDay, toDateTimeLocal, weekdayOf, WEEKDAYS } from "@/lib/time";

export const metadata = { title: "Agendamento" };

type Btn = { status: AppointmentStatus; label: string; style: string; clinicalOnly?: boolean };

function statusButtons(current: AppointmentStatus): Btn[] {
  const confirm: Btn = { status: "CONFIRMED", label: "Confirmar comparecimento", style: "btn-secondary" };
  const start: Btn = { status: "IN_PROGRESS", label: "Iniciar consulta", style: "btn-primary", clinicalOnly: true };
  const finish: Btn = { status: "COMPLETED", label: "Finalizar consulta", style: "btn-primary", clinicalOnly: true };
  const noShow: Btn = { status: "NO_SHOW", label: "Cliente faltou", style: "btn-secondary" };
  const back: Btn = { status: "SCHEDULED", label: "Voltar para agendado", style: "btn-secondary" };
  switch (current) {
    case "SCHEDULED": return [confirm, start, noShow];
    case "CONFIRMED": return [start, noShow, back];
    case "IN_PROGRESS": return [finish, { ...confirm, label: "Voltar para confirmado" }];
    case "COMPLETED": return [{ ...start, label: "Reabrir consulta", style: "btn-secondary" }];
    case "CANCELED":
    case "NO_SHOW": return [{ ...back, label: "Reativar agendamento" }];
  }
}

export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const clinical = canReadClinical(user.role);
  const appt = await db.appointment.findFirst({
    where: { id, clinicId: user.clinicId, ...(user.role === "PROFESSIONAL" ? { professionalId: user.id } : {}) },
    include: {
      patient: true,
      professional: { select: { name: true, specialty: true } },
      service: true,
      createdBy: { select: { name: true } },
      record: { include: { createdBy: { select: { name: true } }, updatedBy: { select: { name: true } } } },
      transactions: { orderBy: { occurredAt: "asc" }, include: { user: { select: { name: true } } } },
      stockMovements: { include: { product: true }, orderBy: { occurredAt: "asc" } },
    },
  });
  if (!appt) notFound();
  if (clinical && appt.record) await logAccess(user, { patientId: appt.patientId, resource: "CONSULTATION_RECORD", appointmentId: appt.id });

  const [products, auditEntries, documents] = await Promise.all([
    db.product.findMany({ where: { clinicId: user.clinicId, active: true }, orderBy: { name: "asc" } }),
    db.auditLog.findMany({
      where: {
        clinicId: user.clinicId,
        appointmentId: appt.id,
        ...(clinical ? {} : { entity: { in: ["APPOINTMENT", "PAYMENT"] } }),
      },
      orderBy: { createdAt: "desc" },
    }),
    db.clinicalDocument.findMany({ where: { clinicId: user.clinicId, appointmentId: id }, orderBy: { issuedAt: "desc" } }),
  ]);

  const tz = user.timezone;
  const date = isoDateOf(appt.startsAt, tz);
  const start = minuteOfDay(appt.startsAt, tz);
  const duration = Math.round((appt.endsAt.getTime() - appt.startsAt.getTime()) / 60000);
  const paid = appt.transactions.filter((t) => t.type === "INCOME").reduce((s, t) => s + toNumber(t.amount), 0);
  const supplyCost = appt.stockMovements
    .filter((m) => m.type === "USAGE" || m.type === "ADJUSTMENT_OUT")
    .reduce((s, m) => s + toNumber(m.totalCost), 0);
  const canPay = user.role !== "PROFESSIONAL";
  const isOwner = user.isProvider && appt.professionalId === user.id;
  const recordWritable = isOwner && appt.status !== "CANCELED" && appt.status !== "NO_SHOW";
  const buttons = statusButtons(appt.status).filter((b) => !b.clinicalOnly || user.role !== "RECEPTIONIST");
  const canCancel = !["CANCELED", "COMPLETED"].includes(appt.status);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title={appt.patient.name}
        subtitle={
          <>
            {WEEKDAYS[weekdayOf(date)]}, {formatDateBR(date)} · {formatMinutes(start)}–{formatMinutes(start + duration)} ·{" "}
            {appt.professional.name}
            {appt.service ? ` · ${appt.service.name}` : ""}
          </>
        }
        actions={
          <>
            <Badge className={STATUS_COLOR[appt.status]}>{STATUS_LABEL[appt.status]}</Badge>
            <Link href={`/pacientes/${appt.patientId}`} className="btn-secondary">Ficha do cliente</Link>
            <Link href={`/agenda?date=${date}`} className="btn-secondary">Voltar à agenda</Link>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card">
            <h2 className="mb-3 font-semibold">Agendamento</h2>
            <AppointmentTimeline appt={appt} tz={tz} createdByName={appt.createdBy?.name} />
            {appt.notes && (
              <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm"><span className="label">Observações</span>{appt.notes}</p>
            )}
            <div className="mt-4 flex flex-wrap items-start gap-2 border-t border-slate-100 pt-4">
              {buttons.map((b) => (
                <ActionForm key={b.label} action={setStatusAction}>
                  <input type="hidden" name="id" value={appt.id} />
                  <input type="hidden" name="status" value={b.status} />
                  <SubmitButton className={b.style}>{b.label}</SubmitButton>
                </ActionForm>
              ))}
              {canCancel && (
                <details className="relative">
                  <summary className="btn-danger list-none">Cancelar…</summary>
                  <ActionForm action={setStatusAction} className="absolute z-30 mt-2 w-72 space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
                    <input type="hidden" name="id" value={appt.id} />
                    <input type="hidden" name="status" value="CANCELED" />
                    <Field label="Motivo (opcional)"><input name="cancelReason" className="input" /></Field>
                    <SubmitButton className="btn-danger w-full">Confirmar cancelamento</SubmitButton>
                  </ActionForm>
                </details>
              )}
            </div>
          </section>

          {clinical && (
            <section className="card">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Registro da consulta</h2>
                {appt.record && (
                  <p className="text-xs text-slate-500">
                    Criado por {appt.record.createdBy?.name ?? "—"} em {formatDateTimeBR(appt.record.createdAt, tz)} · última edição por{" "}
                    {appt.record.updatedBy?.name ?? "—"} em {formatDateTimeBR(appt.record.updatedAt, tz)}
                  </p>
                )}
              </div>
              {!recordWritable && !appt.record ? (
                <p className="text-sm text-slate-500">
                  {isOwner ? "Consulta cancelada ou com falta — sem registro." : "Nenhum registro feito pelo profissional."}
                </p>
              ) : (
                <RecordForm appointmentId={appt.id} record={appt.record} readOnly={!recordWritable} />
              )}
            </section>
          )}

          <section className="card">
            <h2 className="mb-3 font-semibold">Documentos</h2>
            <DocumentSection
              appointmentId={appt.id}
              tz={tz}
              issued={documents.filter((d) => canViewDoc(user.role, d.type))}
              allowed={Object.fromEntries(
                DOC_TYPES.filter((t) => canViewDoc(user.role, t)).map((t) => [t, issueBlocker(user, t, appt)]),
              )}
              prefill={{ prescription: appt.record?.prescription ?? null, date }}
            />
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
                <Field label="Quantidade"><input name="quantity" inputMode="decimal" required className="input" /></Field>
                <SubmitButton className="btn-secondary">Registrar uso</SubmitButton>
              </ActionForm>
            ) : (
              <p className="text-sm text-slate-500">Nenhum produto cadastrado no estoque.</p>
            )}
          </section>

          <section className="card">
            <h2 className="mb-3 font-semibold">Histórico de alterações</h2>
            <AuditTrail entries={auditEntries} tz={tz} />
          </section>
        </div>

        <div className="space-y-6">
          <section className="card">
            <h2 className="mb-3 font-semibold">Pagamento</h2>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt>Valor da consulta</dt><dd>{money(appt.price)}</dd></div>
              <div className="flex justify-between"><dt>Recebido</dt><dd className="text-emerald-700">{money(paid)}</dd></div>
              <div className="flex justify-between"><dt>Em aberto</dt><dd className="text-amber-700">{money(Math.max(0, toNumber(appt.price) - paid))}</dd></div>
              {user.role === "ADMIN" && (
                <>
                  <div className="flex justify-between"><dt>Custo de insumos</dt><dd className="text-rose-700">{money(supplyCost)}</dd></div>
                  <div className="flex justify-between border-t border-slate-100 pt-1 font-semibold"><dt>Margem</dt><dd>{money(paid - supplyCost)}</dd></div>
                </>
              )}
            </dl>
            {appt.transactions.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                {appt.transactions.map((t) => (
                  <li key={t.id}>
                    <span className="font-mono">{formatDateTimeBR(t.occurredAt, tz)}</span> · {PAYMENT_LABEL[t.paymentMethod]} · <strong>{money(t.amount)}</strong>
                    {t.user && <span className="text-slate-400"> · por {t.user.name}</span>}
                  </li>
                ))}
              </ul>
            )}
            {canPay && (
              <>
                <ActionForm action={updatePriceAction} className="mt-4 flex items-end gap-2 border-t border-slate-100 pt-4">
                  <input type="hidden" name="id" value={appt.id} />
                  <Field label="Valor da consulta (R$)" className="flex-1">
                    <input name="price" inputMode="decimal" defaultValue={toNumber(appt.price).toFixed(2).replace(".", ",")} className="input" required />
                  </Field>
                  <SubmitButton className="btn-secondary">Salvar</SubmitButton>
                </ActionForm>
                <ActionForm action={registerPaymentAction} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                  <input type="hidden" name="id" value={appt.id} />
                  <Field label="Valor pago (R$)">
                    <input name="amount" inputMode="decimal" defaultValue={Math.max(0, toNumber(appt.price) - paid).toFixed(2).replace(".", ",")} className="input" required />
                  </Field>
                  <Field label="Método de pagamento">
                    <select name="paymentMethod" className="input" defaultValue="PIX">
                      {Object.entries(PAYMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field label="Data e hora do pagamento">
                    <input name="paidAt" type="datetime-local" defaultValue={toDateTimeLocal(new Date(), tz)} className="input" required />
                  </Field>
                  <SubmitButton>Registrar pagamento</SubmitButton>
                </ActionForm>
              </>
            )}
          </section>

          <section className="card">
            <h2 className="mb-1 font-semibold">Corrigir horários</h2>
            <p className="mb-3 text-xs text-slate-500">Os botões de status registram a hora automaticamente. Use aqui só para corrigir.</p>
            <ActionForm action={setTimesAction} className="space-y-3">
              <input type="hidden" name="id" value={appt.id} />
              <Field label="Confirmação de comparecimento">
                <input type="datetime-local" name="confirmedAt" defaultValue={toDateTimeLocal(appt.confirmedAt, tz)} className="input" />
              </Field>
              {user.role !== "RECEPTIONIST" && (
                <>
                  <Field label="Início da consulta">
                    <input type="datetime-local" name="startedAt" defaultValue={toDateTimeLocal(appt.startedAt, tz)} className="input" />
                  </Field>
                  <Field label="Fim da consulta">
                    <input type="datetime-local" name="endedAt" defaultValue={toDateTimeLocal(appt.endedAt, tz)} className="input" />
                  </Field>
                </>
              )}
              <SubmitButton className="btn-secondary">Salvar horários</SubmitButton>
            </ActionForm>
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
