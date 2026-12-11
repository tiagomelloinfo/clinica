import { requireUser, ROLE_LABEL } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Field, PageHeader } from "@/components/ui";
import { cancelInviteAction, inviteMemberAction, updateMembershipAction } from "@/app/actions/team";
import { clinicResetPasswordAction } from "@/app/actions/admin";
import { clinicAdminResetBlocker } from "@/lib/password-reset";
import { formatDateTimeBR } from "@/lib/time";

export const metadata = { title: "Equipe" };

function RoleSelect({ defaultValue }: { defaultValue?: string }) {
  return (
    <select name="role" defaultValue={defaultValue ?? "PROFESSIONAL"} className="input">
      {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
}

const STATUS_ORDER = { ACTIVE: 0, PENDING: 1, INACTIVE: 2 } as const;

export default async function TeamPage() {
  const me = await requireUser(["ADMIN"]);
  const memberships = (
    await db.membership.findMany({
      where: { clinicId: me.clinicId },
      include: { user: true, invitedBy: { select: { name: true } } },
      orderBy: { user: { name: "asc" } },
    })
  ).sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  const resetBlockers = new Map(
    await Promise.all(memberships.map(async (m) => [m.userId, await clinicAdminResetBlocker(me, m.userId)] as const)),
  );

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Equipe"
        subtitle="Pessoas vinculadas a esta clínica. Cada pessoa tem sua própria conta e perfil; aqui você controla apenas o vínculo e o acesso a esta clínica."
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          {memberships.map((m) => (
            <details key={m.id} className={`card ${m.status === "INACTIVE" ? "opacity-60" : ""}`}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {m.user.name} {m.userId === me.id && <span className="text-xs text-slate-400">(você)</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {m.user.email}
                    {m.user.isProfessional && m.user.specialty ? ` · ${m.user.specialty}` : ""}
                    {m.user.registry ? ` · ${m.user.registry}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  {m.status === "PENDING" && <Badge className="border-amber-200 bg-amber-50 text-amber-700">Convite pendente</Badge>}
                  {m.status === "INACTIVE" && <Badge>Desvinculado</Badge>}
                  {m.role === "ADMIN" && m.attends && <Badge className="border-sky-200 bg-sky-50 text-sky-700">Também atende</Badge>}
                  <Badge className={m.role === "ADMIN" ? "border-teal-200 bg-teal-50 text-teal-700" : undefined}>{ROLE_LABEL[m.role]}</Badge>
                </div>
              </summary>
              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="mb-3 text-xs text-slate-500">
                  Vínculo criado em {formatDateTimeBR(m.createdAt, me.timezone)}
                  {m.invitedBy ? ` por ${m.invitedBy.name}` : ""}
                  {m.acceptedAt ? ` · aceito em ${formatDateTimeBR(m.acceptedAt, me.timezone)}` : ""}
                </p>
                {m.status === "PENDING" ? (
                  <ActionForm action={cancelInviteAction}>
                    <input type="hidden" name="membershipId" value={m.id} />
                    <SubmitButton className="btn-secondary">Cancelar convite</SubmitButton>
                  </ActionForm>
                ) : (
                  <ActionForm action={updateMembershipAction} className="grid gap-3 sm:grid-cols-3 sm:items-end">
                    <input type="hidden" name="membershipId" value={m.id} />
                    <Field label="Perfil nesta clínica"><RoleSelect defaultValue={m.role} /></Field>
                    <label className="flex items-center gap-2 pb-2 text-sm">
                      <input type="checkbox" name="attends" defaultChecked={m.attends} /> Administrador também atende
                    </label>
                    <label className="flex items-center gap-2 pb-2 text-sm">
                      <input type="checkbox" name="active" defaultChecked={m.status === "ACTIVE"} /> Vínculo ativo
                    </label>
                    <div className="sm:col-span-3"><SubmitButton>Salvar vínculo</SubmitButton></div>
                  </ActionForm>
                )}
                {m.status !== "PENDING" && m.userId !== me.id && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <p className="label">Senha</p>
                    {resetBlockers.get(m.userId) ? (
                      <p className="text-sm text-slate-500">{resetBlockers.get(m.userId)}</p>
                    ) : (
                      <ActionForm action={clinicResetPasswordAction}>
                        <input type="hidden" name="userId" value={m.userId} />
                        <p className="mb-2 text-sm text-slate-500">
                          Gera uma senha provisória para entregar pessoalmente. A pessoa é desconectada e precisa criar uma senha nova no
                          próximo login.
                        </p>
                        <SubmitButton className="btn-secondary">Gerar senha provisória</SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
        <section className="card h-fit">
          <h2 className="mb-1 font-semibold">Vincular pessoa</h2>
          <p className="mb-3 text-xs text-slate-500">
            Se o e-mail já tiver conta (ex.: profissional com perfil próprio), é enviado um convite que ele aceita em “Minhas clínicas”. Caso
            contrário, preencha os dados abaixo para criar a conta.
          </p>
          <ActionForm action={inviteMemberAction} resetOnSuccess className="space-y-3">
            <Field label="E-mail"><input name="email" type="email" required className="input" /></Field>
            <Field label="Perfil nesta clínica"><RoleSelect /></Field>
            <p className="pt-2 text-xs font-medium text-slate-500">Somente para quem ainda não tem conta:</p>
            <Field label="Nome"><input name="name" className="input" /></Field>
            <Field label="Especialidade"><input name="specialty" className="input" placeholder="Para profissionais de saúde" /></Field>
            <Field label="Registro profissional"><input name="registry" className="input" placeholder="CRM, CRO, CREFITO..." /></Field>
            <Field label="Telefone"><input name="phone" className="input" /></Field>
            <Field label="Senha inicial (mín. 8)"><input name="password" type="password" className="input" autoComplete="new-password" /></Field>
            <SubmitButton>Vincular</SubmitButton>
          </ActionForm>
        </section>
      </div>
    </div>
  );
}
