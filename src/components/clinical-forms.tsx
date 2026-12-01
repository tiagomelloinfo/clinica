import type { Anamnesis, ConsultationRecord } from "@prisma/client";
import { ActionForm, SubmitButton } from "./action-form";
import { ANAMNESIS_LABELS, RECORD_LABELS } from "@/lib/audit";
import { saveAnamnesisAction, saveRecordAction } from "@/app/actions/clinical";

const ANAMNESIS_HINTS: Record<string, string> = {
  chiefComplaint: "Motivo da procura, nas palavras do paciente",
  currentIllness: "Início, evolução, intensidade, fatores de melhora/piora",
  medicalHistory: "Doenças prévias e crônicas (hipertensão, diabetes...)",
  surgicalHistory: "Cirurgias, internações, traumas",
  familyHistory: "Doenças na família",
  allergies: "Medicamentos, alimentos, látex...",
  medications: "Nome, dose e frequência",
  habits: "Tabagismo, álcool, atividade física, sono, alimentação",
  notes: "",
};

const RECORD_HINTS: Record<string, string> = {
  analysis: "Avaliação, exame físico, hipótese diagnóstica",
  treatment: "Conduta, procedimentos realizados, plano de tratamento",
  prescription: "Medicamentos, posologia e duração",
  referral: "Encaminhamentos, exames solicitados, orientações, retorno",
};

function TextFields({ labels, hints, values, readOnly }: { labels: Record<string, string>; hints: Record<string, string>; values: Record<string, unknown> | null; readOnly: boolean }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {Object.entries(labels).map(([field, label]) => (
        <label key={field} className="block">
          <span className="label">{label}</span>
          <textarea
            name={field}
            rows={3}
            defaultValue={(values?.[field] as string | null) ?? ""}
            placeholder={readOnly ? "—" : hints[field]}
            readOnly={readOnly}
            className={`input ${readOnly ? "bg-slate-50" : ""}`}
          />
        </label>
      ))}
    </div>
  );
}

export function AnamnesisForm({ patientId, anamnesis, readOnly }: { patientId: string; anamnesis: Anamnesis | null; readOnly: boolean }) {
  if (readOnly) return <TextFields labels={ANAMNESIS_LABELS} hints={ANAMNESIS_HINTS} values={anamnesis} readOnly />;
  return (
    <ActionForm action={saveAnamnesisAction} className="space-y-4">
      <input type="hidden" name="patientId" value={patientId} />
      <TextFields labels={ANAMNESIS_LABELS} hints={ANAMNESIS_HINTS} values={anamnesis} readOnly={false} />
      <SubmitButton>Salvar ficha de anamnese</SubmitButton>
    </ActionForm>
  );
}

export function RecordForm({ appointmentId, record, readOnly }: { appointmentId: string; record: ConsultationRecord | null; readOnly: boolean }) {
  if (readOnly) return <TextFields labels={RECORD_LABELS} hints={RECORD_HINTS} values={record} readOnly />;
  return (
    <ActionForm action={saveRecordAction} className="space-y-4">
      <input type="hidden" name="appointmentId" value={appointmentId} />
      <TextFields labels={RECORD_LABELS} hints={RECORD_HINTS} values={record} readOnly={false} />
      <SubmitButton>Salvar registro da consulta</SubmitButton>
    </ActionForm>
  );
}
