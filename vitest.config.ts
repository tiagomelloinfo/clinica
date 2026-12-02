import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/clinica_test?schema=public";

export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    // "server-only" lança erro fora do Next; nos testes vira um módulo vazio
    alias: { "server-only": path.resolve(__dirname, "tests/empty.ts") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false, // testes de integração compartilham o banco de teste
    env: {
      DATABASE_URL: TEST_DB,
      DIRECT_URL: TEST_DB,
      SESSION_SECRET: "test-secret-test-secret-test-secret-123456",
      TZ: "UTC",
    },
  },
});
