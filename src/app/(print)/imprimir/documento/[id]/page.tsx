import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { logAccess } from "@/lib/access";
import { Letterhead, Signature } from "@/components/letterhead";
import { PrintBar } from "@/components/print-bar";
import {
  DOC_LABEL,
  canViewDoc,
  isClinicalDoc,
  numberInWords,
  type CertificateContent,
  type DeclarationContent,
  type ExamRequestContent,
  type PrescriptionContent,
} from "@/lib/documents";
import { formatDateBR, formatDateTimeBR, isoDateOf, MONTHS } from "@/lib/time";

export const metadata = { title: "Documento" };

const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} de ${MONTHS[m - 1].toLowerCase()} de ${y}`;
};

export default async function DocumentPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const doc = await db.clinicalDocument.findFirst({
    where: { id, clinicId: user.clinicId },
    include: { patient: true, clinic: true },
  });
  if (!doc || !canViewDoc(user.role, doc.type)) notFound();
  if (isClinicalDoc(doc.type)) await logAccess(user, { patientId: doc.patientId, resource: "CLINICAL_DOCUMENT", appointmentId: doc.appointmentId });

  const tz = user.timezone;
  const p = doc.patient;
  const cpf = p.document ? `, CPF ${p.document}` : "";
  const number = String(doc.number).padStart(6, "0");
  let body: React.ReactNode;
  let signatureRole: string | undefined;

  switch (doc.type) {
    case "PRESCRIPTION": {
      const c = doc.content as unknown as PrescriptionContent;
      body = (
        <>
          <p className="mb-6"><span className="font-semibold">Paciente:</span> {p.name}{cpf}</p>
          <p className="mb-2 font-semibold">Uso conforme orientação:</p>
          <div className="whitespace-pre-wrap rounded border border-slate-300 p-4 text-[12pt] leading-relaxed">{c.items}</div>
          {c.notes && <p className="mt-4 whitespace-pre-wrap"><span className="font-semibold">Observações:</span> {c.notes}</p>}
        </>
      );
      break;
    }
    case "EXAM_REQUEST": {
      const c = doc.content as unknown as ExamRequestContent;
      body = (
        <>
          <p className="mb-6"><span className="font-semibold">Paciente:</span> {p.name}{cpf}</p>
          <p className="mb-2 font-semibold">Solicito:</p>
          <div className="whitespace-pre-wrap rounded border border-slate-300 p-4 text-[12pt] leading-relaxed">{c.exams}</div>
          {c.indication && <p className="mt-4 whitespace-pre-wrap"><span className="font-semibold">Indicação clínica:</span> {c.indication}</p>}
        </>
      );
      break;
    }
    case "MEDICAL_CERTIFICATE": {
      const c = doc.content as unknown as CertificateContent;
      body = (
        <div className="space-y-4 text-justify text-[12pt] leading-loose">
          <p>
            Atesto, para os devidos fins, que <strong>{p.name}</strong>{cpf} esteve sob meus cuidados profissionais no dia {formatDateBR(c.date)}, das{" "}
            {c.from} às {c.to}
            {c.days > 0 ? (
              <>, necessitando de <strong>{c.days} ({numberInWords(c.days)}) dia{c.days > 1 ? "s" : ""}</strong> de afastamento de suas atividades a partir de {formatDateBR(c.startDate!)}.</>
            ) : (
              <>, devendo ser dispensado(a) de suas atividades durante o período do atendimento.</>
            )}
          </p>
          {c.cid && <p>CID: {c.cid} (incluído com autorização do paciente).</p>}
          {c.notes && <p className="whitespace-pre-wrap">{c.notes}</p>}
        </div>
      );
      break;
    }
    case "ATTENDANCE_DECLARATION": {
      const c = doc.content as unknown as DeclarationContent;
      signatureRole = "Responsável pela emissão";
      body = (
        <div className="space-y-4 text-justify text-[12pt] leading-loose">
          <p>
            Declaramos, para os devidos fins{c.purpose ? ` (${c.purpose})` : ""}, que <strong>{p.name}</strong>{cpf} compareceu a esta clínica no dia{" "}
            {formatDateBR(c.date)}, das {c.from} às {c.to}, para atendimento com {c.professionalName}
            {c.companion ? `, acompanhado(a) por ${c.companion}` : ""}.
          </p>
        </div>
      );
      break;
    }
  }

  return (
    <>
      <PrintBar backHref={doc.appointmentId ? `/agenda/${doc.appointmentId}` : `/pacientes/${doc.patientId}`} backLabel="Voltar à consulta" />
      <article className="sheet">
        <Letterhead clinic={doc.clinic} />
        <h1 className="mb-8 text-center text-lg font-bold uppercase tracking-wide">{DOC_LABEL[doc.type]}</h1>
        <div className="flex-1">{body}</div>
        <p className="mt-10 text-right">{longDate(isoDateOf(doc.issuedAt, tz))}</p>
        <Signature name={doc.issuedByName} info={doc.issuedByInfo} role={signatureRole} />
        <footer className="mt-10 border-t border-slate-200 pt-2 text-[8.5pt] text-slate-500">
          Documento nº {number} · emitido em {formatDateTimeBR(doc.issuedAt, tz)} por {doc.issuedByName}
        </footer>
      </article>
    </>
  );
}
