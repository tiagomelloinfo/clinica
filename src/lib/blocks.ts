import type { BlockKind } from "@prisma/client";

export const BLOCK_LABEL: Record<BlockKind, string> = {
  VACATION: "Férias",
  DAY_OFF: "Folga",
  HOLIDAY: "Feriado / clínica fechada",
  OTHER: "Outro",
};

export function blockMessage(kind: BlockKind, reason?: string | null) {
  return `Horário bloqueado: ${BLOCK_LABEL[kind]}${reason ? ` (${reason})` : ""}.`;
}
