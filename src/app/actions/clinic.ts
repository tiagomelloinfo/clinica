"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, int, type ActionState } from "@/lib/forms";
import { parseDecimal } from "@/lib/format";

export async function updateClinicAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const timezone = str(fd, "timezone", "Fuso horário");
    try {
      new Intl.DateTimeFormat("pt-BR", { timeZone: timezone });
    } catch {
      throw new Error("Fuso horário inválido.");
    }
    await db.clinic.update({
      where: { id: me.clinicId },
      data: {
        name: str(fd, "name", "Nome"),
        document: optStr(fd, "document"),
        phone: optStr(fd, "phone"),
        email: optStr(fd, "email"),
        address: optStr(fd, "address"),
        timezone,
      },
    });
    revalidatePath("/", "layout");
    return "Dados da clínica atualizados.";
  });
}

export async function saveServiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const id = optStr(fd, "id");
    const durationMin = int(fd, "durationMin", "Duração");
    if (durationMin < 5 || durationMin > 600) throw new Error("Duração deve ficar entre 5 e 600 minutos.");
    const data = {
      name: str(fd, "name", "Nome"),
      durationMin,
      price: parseDecimal(fd.get("price"), "preço"),
      active: id ? fd.get("active") === "on" : true,
    };
    if (id) {
      const found = await db.service.findFirst({ where: { id, clinicId: me.clinicId } });
      if (!found) throw new Error("Serviço não encontrado.");
      await db.service.update({ where: { id }, data });
    } else {
      await db.service.create({ data: { ...data, clinicId: me.clinicId } });
    }
    revalidatePath("/servicos");
    return "Serviço salvo.";
  });
}
