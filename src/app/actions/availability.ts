"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, type ActionState } from "@/lib/forms";
import { formatMinutes, mergeIntervals, parseHHMM, WEEKDAYS } from "@/lib/time";
import { isProviderIn } from "@/lib/members";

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
    if (!(await isProviderIn(me.clinicId, professionalId))) throw new Error("Profissional não encontrado nesta clínica.");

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

    // a disponibilidade não pode sobrepor a de outra clínica em que o profissional atende
    const elsewhere = await db.availability.findMany({
      where: { professionalId, clinicId: { not: me.clinicId } },
      include: { clinic: { select: { name: true } } },
    });
    for (const r of rows) {
      const clash = elsewhere.find((o) => o.weekday === r.weekday && o.startMinute < r.endMinute && o.endMinute > r.startMinute);
      if (clash) {
        throw new Error(
          `${WEEKDAYS[r.weekday]} ${formatMinutes(r.startMinute)}–${formatMinutes(r.endMinute)} sobrepõe a disponibilidade em outra clínica ` +
            `(${formatMinutes(clash.startMinute)}–${formatMinutes(clash.endMinute)}).`,
        );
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
