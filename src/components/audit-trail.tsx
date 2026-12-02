import type { AuditLog } from "@prisma/client";
import type { Change } from "@/lib/audit";
import { ROLE_LABEL } from "@/lib/auth";
import { money, STATUS_LABEL } from "@/lib/format";
import { formatDateTimeFull } from "@/lib/time";

const DATE_FIELDS = new Set(["startsAt", "endsAt", "confirmedAt", "canceledAt", "noShowAt", "startedAt", "endedAt", "paidAt", "consentAt", "consentRevokedAt"]);
const DAY_FIELDS = new Set(["birthDate"]);
const MONEY_FIELDS = new Set(["price", "amount"]);

function show(field: string, v: string | null, tz: string) {
  if (v === null) return <span className="italic text-slate-400">vazio</span>;
  if (DATE_FIELDS.has(field)) return formatDateTimeFull(new Date(v), tz);
  if (DAY_FIELDS.has(field)) return v.slice(0, 10).split("-").reverse().join("/");
  if (MONEY_FIELDS.has(field)) return money(v);
  if (field === "status") return STATUS_LABEL[v as keyof typeof STATUS_LABEL] ?? v;
  return <span className="whitespace-pre-wrap">{v}</span>;
}

/** Histórico de alterações: data/hora (fuso da clínica), autor e o que mudou */
export function AuditTrail({ entries, tz, empty = "Nenhuma alteração registrada." }: { entries: AuditLog[]; tz: string; empty?: string }) {
  if (!entries.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ol className="space-y-2">
      {entries.map((e) => {
        const changes = (e.changes ?? []) as unknown as Change[];
        return (
          <li key={e.id} className="rounded-lg border border-slate-200">
            <details>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                <span>
                  <strong>{e.action}</strong>
                  <span className="text-slate-500"> · {e.userName} ({ROLE_LABEL[e.userRole]})</span>
                </span>
                <span className="font-mono text-xs text-slate-500">{formatDateTimeFull(e.createdAt, tz)}</span>
              </summary>
              {changes.length > 0 && (
                <table className="table border-t border-slate-100 text-xs">
                  <thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
                  <tbody>
                    {changes.map((c) => (
                      <tr key={c.field}>
                        <td className="whitespace-nowrap font-medium">{c.label}</td>
                        <td className="text-slate-500">{show(c.field, c.from, tz)}</td>
                        <td>{show(c.field, c.to, tz)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </details>
          </li>
        );
      })}
    </ol>
  );
}
