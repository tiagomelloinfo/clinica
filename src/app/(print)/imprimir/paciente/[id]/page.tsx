import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { logAccess } from "@/lib/access";
import { buildPatientExport } from "@/lib/patient-export";
import { PrintBar } from "@/components/print-bar";

export const metadata = { title: "Dados do paciente (LGPD)" };

function Pairs({ data }: { data: Record<string, unknown> }) {
  return (
    <dl className="grid grid-cols-[minmax(0,12em)_minmax(0,1fr)] gap-x-4 gap-y-1">
      {Object.entries(data).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-600">{k}</dt>
          <dd className="whitespace-pre-wrap">{v === null || v === "" || v === undefined ? "—" : String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 break-inside-avoid-page">
      <h2 className="mb-2 border-b border-slate-300 pb-1 text-[12pt] font-bold">{title}</h2>
      {children}
    </section>
  );
}

const human = (k: string) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).toLowerCase().replace(/^./, (c) => c.toUpperCase());

export default async function PatientExportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["ADMIN"]);
  const { id } = await params;
  const data = await buildPatientExport(user, id);
  if (!data) notFound();
  await logAccess(user, { patientId: id, resource: "DATA_EXPORT" });
  const { sobre } = data;

  return (
    <>
      <PrintBar
        backHref={`/pacientes/${id}?aba=dados`}
        backLabel="Voltar ao cliente"
        extra={<a href={`/api/pacientes/${id}/exportar`} className="btn-secondary">Baixar arquivo JSON</a>}
      />
      <article className="sheet text-[10pt]">
        <header className="mb-6 border-b-2 border-teal-700 pb-2">
          <p className="text-lg font-bold">Relatório de dados pessoais — {String(data.titular["Nome"])}</p>
          <p className="text-slate-600">{sobre.descricao}</p>
          <p className="mt-1 text-slate-600">Gerado em {sobre.geradoEm} por {sobre.geradoPor}.</p>
        </header>

        <Section title="Controlador dos dados">
          <Pairs data={{ Clínica: sobre.controlador.nome, CNPJ: sobre.controlador.cnpj, Endereço: sobre.controlador.endereco, Telefone: sobre.controlador.telefone, "E-mail": sobre.controlador.email, Finalidade: sobre.finalidade, Compartilhamento: sobre.compartilhamento }} />
        </Section>
        <Section title="Dados cadastrais"><Pairs data={data.titular} /></Section>
        <Section title="Consentimento">
          <Pairs data={{ "Registrado em": data.consentimento.registradoEm, "Registrado por": data.consentimento.registradoPor, "Revogado em": data.consentimento.revogadoEm }} />
        </Section>
        <Section title="Ficha de anamnese">
          {data.anamnese ? (
            <>
              <Pairs data={Object.fromEntries(data.anamnese.campos.map((f) => [f.campo, f.valor]))} />
              <p className="mt-2 text-slate-500">
                Preenchida em {data.anamnese.preenchidaEm} por {data.anamnese.preenchidaPor} · última edição em {data.anamnese.ultimaEdicaoEm} por {data.anamnese.ultimaEdicaoPor}
              </p>
            </>
          ) : (
            <p>Não há ficha de anamnese.</p>
          )}
        </Section>
        <Section title={`Consultas (${data.consultas.length})`}>
          {data.consultas.length === 0 && <p>Nenhuma consulta.</p>}
          {data.consultas.map((c, i) => (
            <div key={i} className="mb-3 break-inside-avoid border-l-2 border-slate-300 pl-3">
              <p className="font-semibold">{c.horarioMarcado} · {c.profissional} · {c.status}</p>
              <Pairs
                data={Object.fromEntries(
                  Object.entries(c)
                    .filter(([k, v]) => !["horarioMarcado", "profissional", "status", "registroClinico", "pagamentos"].includes(k) && v !== null)
                    .map(([k, v]) => [human(k), k === "valor" ? `R$ ${Number(v).toFixed(2).replace(".", ",")}` : v]),
                )}
              />
              {c.registroClinico && <div className="mt-1"><Pairs data={Object.fromEntries(c.registroClinico.map((f) => [f.campo, f.valor]))} /></div>}
              {c.pagamentos.map((p, j) => <p key={j} className="text-slate-600">Pagamento: R$ {p.valor.toFixed(2).replace(".", ",")} · {p.forma} · {p.pagoEm}</p>)}
            </div>
          ))}
        </Section>
        <Section title={`Documentos emitidos (${data.documentos.length})`}>
          {data.documentos.length === 0 && <p>Nenhum documento.</p>}
          {data.documentos.map((d) => (
            <div key={d.numero} className="mb-2 break-inside-avoid">
              <p className="font-semibold">{d.tipo} nº {d.numero} · {d.emitidoEm} · {d.emitidoPor}</p>
              <Pairs data={Object.fromEntries(Object.entries(d.conteudo as Record<string, unknown>).filter(([, v]) => v !== null && v !== "").map(([k, v]) => [human(k), v]))} />
            </div>
          ))}
        </Section>
        <Section title={`Acessos aos dados clínicos (${data.acessos.length})`}>
          {data.acessos.length === 0 && <p>Nenhum acesso registrado.</p>}
          <ul>{data.acessos.map((a, i) => <li key={i}>{a.quando} · {a.quem} ({a.perfil}) · {a.oQue}</li>)}</ul>
        </Section>
        <Section title={`Histórico de alterações (${data.historicoDeAlteracoes.length})`}>
          <ul>{data.historicoDeAlteracoes.map((h, i) => <li key={i}>{h.quando} · {h.quem} ({h.perfil}) · {h.acao}{h.campos.length ? `: ${h.campos.join(", ")}` : ""}</li>)}</ul>
        </Section>
      </article>
    </>
  );
}
