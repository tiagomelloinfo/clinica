import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listProviders } from "@/lib/members";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BlockForm } from "@/components/block-form";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { deleteBlockAction } from "@/app/actions/blocks";
import { BLOCK_LABEL } from "@/lib/blocks";
import { dayRange, formatDateBR, formatDateTimeBR, isoDateOf, minuteOfDay, todayISO } from "@/lib/time";

export const metadata = { title: "Bloqueios de agenda" };

/** "02/12/2026" ou "02/12/2026 a 05/12/2026", com horário quando não é dia inteiro */
function describe(startsAt: Date, endsAt: Date, tz: string) {
  const d1 = isoDateOf(startsAt, tz);
  const lastInstant = new Date(endsAt.getTime() - 1);
  const d2 = isoDateOf(lastInstant, tz);
  const wholeDays = minuteOfDay(startsAt, tz) === 0 && dayRange(d2, tz).end.getTime() === endsAt.getTime();
  if (wholeDays) return d1 === d2 ? formatDateBR(d1) : `${formatDateBR(d1)} a ${formatDateBR(d2)}`;
  return `${formatDateTimeBR(startsAt, tz)} até ${formatDateTimeBR(endsAt, tz)}`;
}

export default async function BlocksPage({ searchParams }: { searchParams: Promise<{ passados?: string }> }) {
  const user = await requireUser();
  const tz = user.timezone;
  const showPast = (await searchParams).passados === "1";
  const now = new Date();
  const isAdmin = user.role === "ADMIN";
  const canEdit = isAdmin || user.isProvider;

  const professionals = isAdmin ? await listProviders(user.clinicId) : user.isProvider ? [{ id: user.id, name: user.name }] : [];
  const blocks = await db.scheduleBlock.findMany({
    where: {
      clinicId: user.clinicId,
      ...(showPast ? { endsAt: { lte: now } } : { endsAt: { gt: now } }),
      ...(user.role === "PROFESSIONAL" ? { OR: [{ professionalId: null }, { professionalId: user.id }] } : {}),
    },
    include: { professional: { select: { name: true } }, createdBy: { select: { name: true } } },
    orderBy: { startsAt: showPast ? "desc" : "asc" },
    take: 200,
  });

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Bloqueios de agenda"
        subtitle="Férias, folgas e feriados. Nesses períodos não há horários livres, não é possível agendar e as horas não contam como ociosas."
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 flex gap-2 text-sm">
            <a href="/bloqueios" className={showPast ? "btn-secondary" : "btn-primary"}>Atuais e futuros</a>
            <a href="/bloqueios?passados=1" className={showPast ? "btn-primary" : "btn-secondary"}>Encerrados</a>
          </div>
          {blocks.length === 0 ? (
            <Empty>{showPast ? "Nenhum bloqueio encerrado." : "Nenhum bloqueio programado."}</Empty>
          ) : (
            <ul className="space-y-2">
              {blocks.map((b) => {
                const mine = isAdmin || b.professionalId === user.id;
                return (
                  <li key={b.id} className="card flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">
                        {b.professional?.name ?? "Clínica inteira"}{" "}
                        <Badge className="border-slate-300 bg-slate-100 text-slate-700">{BLOCK_LABEL[b.kind]}</Badge>
                      </p>
                      <p className="text-sm">{describe(b.startsAt, b.endsAt, tz)}{b.reason ? ` · ${b.reason}` : ""}</p>
                      <p className="text-xs text-slate-400">Criado por {b.createdBy?.name ?? "—"} em {formatDateTimeBR(b.createdAt, tz)}</p>
                    </div>
                    {canEdit && mine && (
                      <ActionForm action={deleteBlockAction}>
                        <input type="hidden" name="id" value={b.id} />
                        <SubmitButton className="btn-secondary text-rose-600">Remover</SubmitButton>
                      </ActionForm>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {canEdit && (professionals.length > 0 || isAdmin) && (
          <section className="card h-fit">
            <h2 className="mb-3 font-semibold">Novo bloqueio</h2>
            <BlockForm
              professionals={professionals}
              canChooseClinic={isAdmin}
              defaultProfessionalId={isAdmin ? "" : user.id}
              today={todayISO(tz)}
            />
          </section>
        )}
      </div>
    </div>
  );
}
