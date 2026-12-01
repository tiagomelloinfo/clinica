"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";

export async function savePatientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let createdId: string | null = null;
  const result = await run(async () => {
    const me = await assertUser(["ADMIN", "RECEPTIONIST", "PROFESSIONAL"]);
    const id = optStr(fd, "id");
    const birth = optStr(fd, "birthDate");
    const data = {
      name: str(fd, "name", "Nome"),
      document: optStr(fd, "document"),
      phone: optStr(fd, "phone"),
      email: optStr(fd, "email"),
      notes: optStr(fd, "notes"),
      birthDate: birth ? new Date(`${birth}T00:00:00Z`) : null,
    };
    if (id) {
      const found = await db.patient.findFirst({ where: { id, clinicId: me.clinicId } });
      if (!found) throw new Error("Cliente não encontrado.");
      await db.patient.update({ where: { id }, data });
      revalidatePath(`/pacientes/${id}`);
    } else {
      createdId = (await db.patient.create({ data: { ...data, clinicId: me.clinicId } })).id;
    }
    revalidatePath("/pacientes");
    return "Cliente salvo.";
  });
  if (createdId && !result?.error) redirect(`/pacientes/${createdId}`);
  return result;
}
