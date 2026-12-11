import { getCurrentUser } from "@/lib/auth";
import { logAccess } from "@/lib/access";
import { buildPatientExport } from "@/lib/patient-export";

/** Arquivo JSON com os dados do paciente (LGPD). Somente administradores da clínica. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return Response.json({ erro: "Não autenticado." }, { status: 401 });
  if (user.role !== "ADMIN") return Response.json({ erro: "Apenas administradores exportam dados de pacientes." }, { status: 403 });
  const { id } = await ctx.params;
  const data = await buildPatientExport(user, id);
  if (!data) return Response.json({ erro: "Paciente não encontrado." }, { status: 404 });
  await logAccess(user, { patientId: id, resource: "DATA_EXPORT" });
  const slug = data.titular["Nome"]?.toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "paciente";
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="dados-${slug}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
