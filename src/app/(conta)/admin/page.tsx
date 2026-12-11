import { notFound } from "next/navigation";
import { requireAccount, ROLE_LABEL, isSuperAdminEmail } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { superResetPasswordAction, superSetActiveAction } from "@/app/actions/admin";
import { formatDateTimeBR } from "@/lib/time";

export const metadata = { title: "Administração do app" };

const TZ = "America/Sao_Paulo";
const STATUS = { ACTIVE: "ativo", PENDING: "convite pendente", INACTIVE: "desvinculado" } as const;

export default async function SuperAdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireAccount();
  if (!me.isSuperAdmin) notFound();
  const q = (await searchParams).q?.trim() ?? "";

  const users = q
    ? await db.user.findMany({
        where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] },
        include: {
          memberships: { include: { clinic: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
          accountLogs: { orderBy: { createdAt: "desc" }, take: 3 },
        },
        orderBy: { name: "asc" },
        take: 50,
      })
    : [];
  const [accounts, clinics] = await Promise.all([db.user.count(), db.clinic.count()]);

  return (
    <div>
      <PageHeader
        title="Administração do app"
        subtitle={`${accounts} contas · ${clinics} clínicas. Aqui você gerencia contas (senha e acesso), sem ver dados de pacientes.`}
      />
      <form className="mb-6 flex gap-2" action="/admin">
        <input name="q" defaultValue={q} placeholder="Buscar conta por nome ou e-mail" className="input max-w-md" autoFocus />
        <button className="btn-secondary">Buscar</button>
      </form>

      {!q ? (
        <Empty>Busque pelo nome ou e-mail da pessoa que pediu ajuda com a senha.</Empty>
      ) : users.length === 0 ? (
        <Empty>Nenhuma conta encontrada para “{q}”.</Empty>
      ) : (
        <ul className="space-y-3">
          {users.map((u) => {
            const master = isSuperAdminEmail(u.email);
            return (
              <li key={u.id} className={`card ${u.active ? "" : "opacity-70"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      {u.name} {u.id === me.id && <span className="text-xs font-normal text-slate-400">(você)</span>}
                    </p>
                    <p className="text-sm text-slate-500">{u.email}{u.isProfessional && u.specialty ? ` · ${u.specialty}` : ""}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {master && <Badge className="border-teal-200 bg-teal-50 text-teal-700">Administrador do app</Badge>}
                      {!u.active && <Badge className="border-rose-200 bg-rose-50 text-rose-700">Conta desativada</Badge>}
                      {u.mustChangePassword && <Badge className="border-amber-200 bg-amber-50 text-amber-800">Aguardando troca da senha provisória</Badge>}
                    </div>
                  </div>
                  {u.id !== me.id && !master && (
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionForm action={superResetPasswordAction} className="max-w-sm">
                        <input type="hidden" name="userId" value={u.id} />
                        <SubmitButton className="btn-primary">Gerar senha provisória</SubmitButton>
                      </ActionForm>
                      <ActionForm action={superSetActiveAction} className="max-w-sm">
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="active" value={u.active ? "0" : "1"} />
                        <SubmitButton className={u.active ? "btn-secondary text-rose-600" : "btn-secondary"}>
                          {u.active ? "Desativar conta" : "Reativar conta"}
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  )}
                </div>
                <div className="mt-3 grid gap-4 border-t border-slate-100 pt-3 text-sm md:grid-cols-2">
                  <div>
                    <p className="label">Clínicas</p>
                    {u.memberships.length === 0 ? (
                      <p className="text-slate-400">Nenhum vínculo.</p>
                    ) : (
                      <ul className="space-y-0.5">
                        {u.memberships.map((m) => (
                          <li key={m.id}>{m.clinic.name} · {ROLE_LABEL[m.role]} <span className="text-slate-400">({STATUS[m.status]})</span></li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="label">Últimos eventos de segurança</p>
                    {u.accountLogs.length === 0 ? (
                      <p className="text-slate-400">Nenhum.</p>
                    ) : (
                      <ul className="space-y-0.5">
                        {u.accountLogs.map((l) => (
                          <li key={l.id}>
                            <span className="font-mono text-xs">{formatDateTimeBR(l.createdAt, TZ)}</span> · {l.action} · {l.actorName} ({l.actorRole})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
