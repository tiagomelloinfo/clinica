import { vi } from "vitest";
import type { SessionPayload } from "@/lib/session";

/** Sessão simulada (em globalThis): os testes escolhem quem está logado e em qual clínica */
const g = globalThis as unknown as { __session: SessionPayload | null };
g.__session = null;

vi.mock("@/lib/session", () => {
  const store = globalThis as unknown as { __session: unknown };
  return {
    SESSION_COOKIE: "clinica_session",
    readSession: vi.fn(async () => store.__session),
    createSession: vi.fn(async (p: unknown) => {
      store.__session = p;
    }),
    deleteSession: vi.fn(async () => {
      store.__session = null;
    }),
  };
});

// revalidatePath exige o contexto de requisição do Next
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
