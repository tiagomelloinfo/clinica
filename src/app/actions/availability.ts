"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, type ActionState } from "@/lib/forms";
import { mergeIntervals, parseHHMM } from "@/lib/time";

/**
 * Substitui a disponibilidade semanal de um profissional.
 * Campos esperados: slot-<weekday>-<n>-start / slot-<weekday>-<n>-end
 */
export async function saveAvailabilityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN", "PROFESSIONAL"]);
    const professionalId = str(fd, "professionalId");
    if (me.role === "PROFESSIONAL" && professionalId !== me.id) {
      throw new Error("Você só pode alterar a sua própria disponibilidade.");
    }
    const prof = await db.user.findFirst({
      where: { id: professionalId, clinicId: me.clinicId, role: "PROFESSIONAL" },
    });
    if (!prof) throw new Error("Profissional não encontrado.");

    const rows: { weekday: number; startMinute: number; endMinute: number }[] = [];
    for (let wd = 0; wd < 7; wd++) {
      const intervals = [];
      for (let n = 0; n < 6; n++) {
        const s = String(fd.get(`slot-${wd}-${n}-start`) ?? "").trim();
        const e = String(fd.get(`slot-${wd}-${n}-end`) ?? "").trim();
        if (!s && !e) continue;
        if (!s || !e) throw new Error("Preencha início e fim de cada faixa de horário.");
        const start = parseHHMM(s);
        const end = parseHHMM(e);
        if (end <= start) throw new Error(`Faixa ${s}–${e}: o fim deve ser depois do início.`);
        intervals.push({ start, end });
      }
      for (const iv of mergeIntervals(intervals)) {
        rows.push({ weekday: wd, startMinute: iv.start, endMinute: iv.end });
      }
    }

    await db.$transaction([
      db.availability.deleteMany({ where: { clinicId: me.clinicId, professionalId } }),
      db.availability.createMany({
        data: rows.map((r) => ({ ...r, clinicId: me.clinicId, professionalId })),
      }),
    ]);
    revalidatePath("/disponibilidade");
    revalidatePath("/agenda");
    return "Disponibilidade salva.";
  });
}
