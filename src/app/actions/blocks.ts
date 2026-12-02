"use server";

import { revalidatePath } from "next/cache";
import type { BlockKind } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";
import { BLOCK_LABEL } from "@/lib/blocks";
import { isProviderIn } from "@/lib/members";
import { BUSY_STATUSES } from "@/lib/schedule";
import { dayRange, localToInstant, parseHHMM } from "@/lib/time";

/**
 * Cria um bloqueio. Administrador: para qualquer profissional ou para a clínica inteira.
 * Profissional: somente para si.
 */
export async function createBlockAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN", "PROFESSIONAL"]);
    const kind = str(fd, "kind", "Tipo") as BlockKind;
    if (!(kind in BLOCK_LABEL)) throw new Error("Tipo inválido.");

    const target = optStr(fd, "professionalId"); // vazio = clínica inteira
    if (me.role !== "ADMIN" && target !== me.id) throw new Error("Você só pode bloquear a sua própria agenda.");
    if (target && !(await isProviderIn(me.clinicId, target))) throw new Error("Profissional não encontrado nesta clínica.");

    const from = str(fd, "from", "Data inicial");
    const to = optStr(fd, "to") ?? from;
    if (to < from) throw new Error("A data final deve ser igual ou posterior à inicial.");
    const startTime = optStr(fd, "startTime");
    const endTime = optStr(fd, "endTime");
    if (!!startTime !== !!endTime) throw new Error("Informe início e fim do horário, ou deixe ambos vazios para o dia inteiro.");

    const startsAt = startTime ? localToInstant(from, parseHHMM(startTime), me.timezone) : dayRange(from, me.timezone).start;
    const endsAt = endTime ? localToInstant(to, parseHHMM(endTime), me.timezone) : dayRange(to, me.timezone).end;
    if (endsAt <= startsAt) throw new Error("O fim do bloqueio deve ser depois do início.");

    await db.scheduleBlock.create({
      data: { clinicId: me.clinicId, professionalId: target, kind, reason: optStr(fd, "reason"), startsAt, endsAt, createdById: me.id },
    });

    const affected = await db.appointment.count({
      where: {
        clinicId: me.clinicId,
        ...(target ? { professionalId: target } : {}),
        status: { in: [...BUSY_STATUSES].filter((s) => s !== "COMPLETED") },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
    });
    revalidatePath("/bloqueios");
    revalidatePath("/agenda");
    return affected
      ? `Bloqueio criado. Atenção: ${affected} agendamento(s) ativo(s) nesse período precisam ser remarcados ou cancelados.`
      : "Bloqueio criado.";
  });
}

export async function deleteBlockAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN", "PROFESSIONAL"]);
    const block = await db.scheduleBlock.findFirst({ where: { id: str(fd, "id"), clinicId: me.clinicId } });
    if (!block) throw new Error("Bloqueio não encontrado.");
    if (me.role !== "ADMIN" && block.professionalId !== me.id) throw new Error("Você só pode remover bloqueios da sua agenda.");
    await db.scheduleBlock.delete({ where: { id: block.id } });
    revalidatePath("/bloqueios");
    revalidatePath("/agenda");
    return "Bloqueio removido.";
  });
}
