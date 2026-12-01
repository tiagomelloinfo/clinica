import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Clientes" };

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const q = (await searchParams).q?.trim() ?? "";
  const patients = await db.patient.findMany({
    where: {
      clinicId: user.clinicId,
      ...(q
        ? { OR: [
            { name: { contains: q, mode: "insensitive" } },
            { document: { contains: q } },
            { phone: { contains: q } },
          ] }
        : {}),
    },
    include: { _count: { select: { appointments: true } } },
    orderBy: { name: "asc" },
    take: 200,
  });

  return (
    <div>
      <PageHeader title="Clientes" actions={<Link href="/pacientes/novo" className="btn-primary">Novo cliente</Link>} />
      <form className="mb-4 flex gap-2" action="/pacientes">
        <input name="q" defaultValue={q} placeholder="Buscar por nome, CPF ou telefone" className="input max-w-md" />
        <button className="btn-secondary">Buscar</button>
      </form>
      {patients.length === 0 ? (
        <Empty>Nenhum cliente encontrado.</Empty>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Nome</th><th>CPF</th><th>Telefone</th><th>E-mail</th><th className="text-right">Atendimentos</th></tr></thead>
            <tbody>
              {patients.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/pacientes/${p.id}`} className="link">{p.name}</Link></td>
                  <td>{p.document ?? "—"}</td>
                  <td>{p.phone ?? "—"}</td>
                  <td>{p.email ?? "—"}</td>
                  <td className="text-right">{p._count.appointments}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
