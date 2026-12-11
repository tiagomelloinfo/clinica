import { requireUser } from "@/lib/auth";
import { listProviders } from "@/lib/members";
import { confirmationList } from "@/lib/confirmations";
import { PrintBar } from "@/components/print-bar";
import { addDays, formatDateBR, formatDateTimeBR, formatMinutes, minuteOfDay, todayISO, weekdayOf, WEEKDAYS } from "@/lib/time";

export const metadata = { title: "Lista de confirmações" };

export default async function PrintConfirmationsPage({ searchParams }: { searchParams: Promise<{ date?: string; prof?: string }> }) {
  const user = await requireUser(["ADMIN", "RECEPTIONIST"]);
  const tz = user.timezone;
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : addDays(todayISO(tz), 1);
  const prof = (await listProviders(user.clinicId)).find((p) => p.id === sp.prof) ?? null;
  const list = await confirmationList(user.clinicId, date, tz, prof?.id);

  return (
    <>
      <PrintBar backHref={`/confirmacoes?date=${date}${sp.prof ? `&prof=${sp.prof}` : ""}`} backLabel="Voltar" />
      <article className="sheet">
        <header className="mb-6 border-b-2 border-teal-700 pb-2">
          <p className="text-lg font-bold">{user.clinicName} · Confirmações</p>
          <p className="text-[10pt] text-slate-600">
            {WEEKDAYS[weekdayOf(date)]}, {formatDateBR(date)}{prof ? ` · ${prof.name}` : " · todos os profissionais"} · {list.length} consultas ·
            impresso em {formatDateTimeBR(new Date(), tz)}
          </p>
        </header>
        {list.length === 0 ? (
          <p>Nenhuma consulta a confirmar.</p>
        ) : (
          <table className="w-full border-collapse text-[10pt]">
            <thead>
              <tr className="border-b border-slate-400 text-left">
                <th className="py-1 pr-2">Hora</th><th className="pr-2">Paciente</th><th className="pr-2">Telefone</th><th className="pr-2">Profissional</th>
                <th className="w-16 text-center">Confirmou</th><th className="w-40">Observação</th>
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id} className="border-b border-slate-200 align-top">
                  <td className="py-2 pr-2 font-mono">{formatMinutes(minuteOfDay(a.startsAt, tz))}</td>
                  <td className="pr-2">{a.patient.name}</td>
                  <td className="whitespace-nowrap pr-2 font-mono">{a.patient.phone ?? "—"}</td>
                  <td className="pr-2">{a.professional.name}</td>
                  <td className="text-center">{a.status === "CONFIRMED" ? "✔" : "☐"}</td>
                  <td className="border-l border-slate-200" />
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </>
  );
}
