import { execSync } from "node:child_process";

/** Aplica as migrações no banco de teste (não destrutivo; a limpeza é feita por resetDb nos testes) */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/clinica_test?schema=public";
  if (!/test/.test(url)) throw new Error(`Recusando usar um banco que não parece de teste: ${url}`);
  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
  });
}
