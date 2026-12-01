import { requireAccount, ROLE_LABEL } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Empty, Field, PageHeader } from "@/components/ui";
import { createClinicAction, leaveClinicAction, respondInviteAction, selectClinicAction } from "@/app/actions/auth";

export const metadata = { title: "Minhas clínicas" };

export default async function ClinicsPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const account = await requireAccount();
  const sp = await searchParams;
  const memberships = await db.membership.findMany({
    where: { userId: account.id, status: { in: ["ACTIVE", "PENDING"] } },
    include: { clinic: true, invitedBy: { select: { name: true } } },
    orderBy: { clinic: { name: "asc" } },
  });
  const active = memberships.filter((m) => m.status === "ACTIVE");
  const pending = memberships.filter((m) => m.status === "PENDING");

  return (
    <div>
      <PageHeader
        title="Minhas clínicas"
        subtitle="Clientes, agenda e prontuários pertencem a cada clínica. Para atender ou consultar pacientes, entre na clínica com a qual você tem vínculo."
      />
      {sp.erro === "vinculo" && (
        <p className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Você não tem vínculo ativo com essa clínica.</p>
      )}

      {pending.length > 0 && (
        <section className="mb-6 space-y-3">
          <h2 className="font-semibold">Convites</h2>
          {pending.map((m) => (
            <div key={m.id} className="card flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50/40">
              <div>
                <p className="font-medium">{m.clinic.name}</p>
                <p className="text-xs text-slate-500">
                  Convite para {ROLE_LABEL[m.role]}{m.invitedBy ? ` · enviado por ${m.invitedBy.name}` : ""}
                </p>
              </div>
              <ActionForm action={respondInviteAction} className="flex gap-2">
                <input type="hidden" name="membershipId" value={m.id} />
                <SubmitButton name="accept" value="1">Aceitar</SubmitButton>
                <SubmitButton name="accept" value="0" className="btn-secondary">Recusar</SubmitButton>
              </ActionForm>
            </div>
          ))}
        </section>
      )}

      <section className="mb-8">
        <h2 className="mb-3 font-semibold">Clínicas com vínculo ativo</h2>
        {active.length === 0 ? (
          <Empty>
            Você ainda não tem vínculo com nenhuma clínica. Peça ao administrador da clínica para vincular o seu e-mail ({account.email}) ou crie a
            sua própria clínica abaixo.
          </Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {active.map((m) => (
              <div key={m.id} className="card flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{m.clinic.name}</p>
                    <p className="text-xs text-slate-500">{m.clinic.address ?? m.clinic.document ?? ""}</p>
                  </div>
                  <Badge>{ROLE_LABEL[m.role]}</Badge>
                </div>
                <div className="mt-auto flex items-center justify-between gap-2">
                  <form action={selectClinicAction}>
                    <input type="hidden" name="clinicId" value={m.clinicId} />
                    <button className="btn-primary">Entrar</button>
                  </form>
                  <details className="text-right">
                    <summary className="cursor-pointer list-none text-xs text-slate-400 hover:text-rose-600">Encerrar vínculo</summary>
                    <ActionForm action={leaveClinicAction} className="mt-2">
                      <input type="hidden" name="membershipId" value={m.id} />
                      <SubmitButton className="btn-danger px-3 py-1 text-xs">Confirmar saída</SubmitButton>
                    </ActionForm>
                  </details>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card max-w-xl">
        <h2 className="mb-1 font-semibold">Criar uma clínica</h2>
        <p className="mb-3 text-xs text-slate-500">Você será o administrador da nova clínica.</p>
        <ActionForm action={createClinicAction} className="space-y-3">
          <Field label="Nome da clínica"><input name="clinicName" required className="input" /></Field>
          <Field label="CNPJ (opcional)"><input name="document" className="input" /></Field>
          {account.isProfessional && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="attends" defaultChecked /> Também vou atender pacientes nesta clínica</label>
          )}
          <SubmitButton>Criar clínica</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
