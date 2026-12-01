import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { AvailabilityEditor } from "@/components/availability-editor";
import { Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Disponibilidade" };

export default async function AvailabilityPage({ searchParams }: { searchParams: Promise<{ prof?: string }> }) {
  const user = await requireUser(["ADMIN", "PROFESSIONAL"]);
  const sp = await searchParams;

  const professionals =
    user.role === "ADMIN"
      ? await db.user.findMany({
          where: { clinicId: user.clinicId, role: "PROFESSIONAL", active: true },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [{ id: user.id, name: user.name }];

  const selected = professionals.find((p) => p.id === sp.prof) ?? professionals[0];
  const availability = selected
    ? await db.availability.findMany({ where: { clinicId: user.clinicId, professionalId: selected.id } })
    : [];

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Disponibilidade semanal"
        subtitle="Horários em que o profissional atende. A agenda usa essa grade para oferecer horários livres e o relatório de horas calcula o tempo ocioso a partir dela."
      />
      {user.role === "ADMIN" && professionals.length > 0 && (
        <form className="mb-4 flex items-center gap-2" action="/disponibilidade">
          <select name="prof" defaultValue={selected?.id} className="input w-auto">
            {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn-secondary">Selecionar</button>
        </form>
      )}
      {selected ? (
        <div className="card">
          <h2 className="mb-4 font-semibold">{selected.name}</h2>
          <AvailabilityEditor key={selected.id} professionalId={selected.id} initial={availability} />
        </div>
      ) : (
        <Empty>Nenhum profissional de saúde ativo. Cadastre em Equipe.</Empty>
      )}
    </div>
  );
}
