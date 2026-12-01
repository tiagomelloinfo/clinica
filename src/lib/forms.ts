import { unstable_rethrow } from "next/navigation";

export type ActionState = { error?: string; ok?: string } | undefined;

/** Executa a lógica de uma server action convertendo exceções em mensagem de erro. */
export async function run(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const ok = await fn();
    return ok ? { ok } : { ok: "Salvo com sucesso." };
  } catch (e) {
    unstable_rethrow(e); // deixa redirect()/notFound() passarem
    const message = e instanceof Error ? e.message : "Erro inesperado.";
    if (message.includes("Unique constraint")) return { error: "Já existe um registro com esses dados." };
    return { error: message };
  }
}

export function str(fd: FormData, name: string, label?: string): string {
  const v = String(fd.get(name) ?? "").trim();
  if (!v) throw new Error(`O campo "${label ?? name}" é obrigatório.`);
  return v;
}

export function optStr(fd: FormData, name: string): string | null {
  const v = String(fd.get(name) ?? "").trim();
  return v || null;
}

export function int(fd: FormData, name: string, label?: string): number {
  const n = Number(str(fd, name, label));
  if (!Number.isInteger(n)) throw new Error(`O campo "${label ?? name}" deve ser um número inteiro.`);
  return n;
}
