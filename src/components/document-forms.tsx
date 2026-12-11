import Link from "next/link";
import type { ClinicalDocument, DocumentType } from "@prisma/client";
import { ActionForm, SubmitButton } from "./action-form";
import { Field } from "./ui";
import { issueDocumentAction } from "@/app/actions/documents";
import { DOC_LABEL } from "@/lib/documents";
import { formatDateTimeBR } from "@/lib/time";

type Props = {
  appointmentId: string;
  allowed: Partial<Record<DocumentType, string | null>>; // tipo -> motivo do bloqueio (null = pode emitir)
  issued: ClinicalDocument[];
  tz: string;
  prefill: { prescription: string | null; date: string };
};

function Hidden({ appointmentId, type }: { appointmentId: string; type: DocumentType }) {
  return (
    <>
      <input type="hidden" name="appointmentId" value={appointmentId} />
      <input type="hidden" name="type" value={type} />
    </>
  );
}

/** Lista de documentos emitidos na consulta e formulários de emissão */
export function DocumentSection({ appointmentId, allowed, issued, tz, prefill }: Props) {
  const types = Object.keys(allowed) as DocumentType[];
  return (
    <div>
      {issued.length > 0 && (
        <ul className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {issued.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>
                <strong>{DOC_LABEL[d.type]}</strong> nº {String(d.number).padStart(6, "0")}
                <span className="text-slate-500"> · {formatDateTimeBR(d.issuedAt, tz)} · {d.issuedByName}</span>
              </span>
              <Link href={`/imprimir/documento/${d.id}`} className="btn-secondary px-3 py-1 text-xs">Imprimir</Link>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        {types.map((type) => {
          const blocker = allowed[type];
          return (
            <details key={type} className="rounded-lg border border-slate-200">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium hover:bg-slate-50">Emitir {DOC_LABEL[type].toLowerCase()}</summary>
              <div className="border-t border-slate-100 p-3">
                {blocker ? (
                  <p className="text-sm text-slate-500">{blocker}</p>
                ) : (
                  <ActionForm action={issueDocumentAction} className="space-y-3">
                    <Hidden appointmentId={appointmentId} type={type} />
                    {type === "PRESCRIPTION" && (
                      <>
                        <Field label="Medicamentos, posologia e duração">
                          <textarea name="items" rows={6} required defaultValue={prefill.prescription ?? ""} className="input font-mono text-[13px]"
                            placeholder={"1. Dipirona 500 mg — 1 comprimido de 6/6h se dor, por até 3 dias"} />
                        </Field>
                        <Field label="Observações (opcional)"><input name="notes" className="input" /></Field>
                        <p className="text-xs text-slate-500">Receita simples. Medicamentos controlados exigem receituário especial próprio.</p>
                      </>
                    )}
                    {type === "EXAM_REQUEST" && (
                      <>
                        <Field label="Exames solicitados">
                          <textarea name="exams" rows={5} required className="input" placeholder={"Hemograma completo\nGlicemia de jejum"} />
                        </Field>
                        <Field label="Indicação clínica (opcional)"><input name="indication" className="input" /></Field>
                      </>
                    )}
                    {type === "MEDICAL_CERTIFICATE" && (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <Field label="Dias de afastamento"><input name="days" type="number" min={0} max={365} defaultValue={0} className="input" /></Field>
                          <Field label="A partir de"><input name="startDate" type="date" defaultValue={prefill.date} className="input" /></Field>
                        </div>
                        <p className="text-xs text-slate-500">Com 0 dias, o atestado cobre apenas o período do atendimento.</p>
                        <Field label="CID (opcional)"><input name="cid" className="input" placeholder="Ex.: M54.5" /></Field>
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="cidAuthorized" className="mt-1" />
                          O paciente autorizou expressamente a inclusão do CID
                        </label>
                        <Field label="Observações (opcional)"><input name="notes" className="input" /></Field>
                      </>
                    )}
                    {type === "ATTENDANCE_DECLARATION" && (
                      <>
                        <Field label="Finalidade (opcional)"><input name="purpose" className="input" placeholder="Ex.: apresentação ao empregador" /></Field>
                        <Field label="Acompanhante (opcional)"><input name="companion" className="input" placeholder="Nome de quem acompanhou o paciente" /></Field>
                        <p className="text-xs text-slate-500">Usa o horário real de início e fim da consulta, quando registrado.</p>
                      </>
                    )}
                    <SubmitButton>Emitir e abrir para impressão</SubmitButton>
                  </ActionForm>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
