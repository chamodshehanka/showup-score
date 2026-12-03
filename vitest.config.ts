import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, ".") } },
  test: {
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**"],
    env: {
      SHOWUP_HASH_SECRET: "test-secret-not-for-production-0123456789",
      SHOWUP_API_KEYS: "k_test_colombo_0123456789:gdg-colombo,k_test_kandy_0123456789:gdg-kandy",
      SHOWUP_STORE: "memory",
      SHOWUP_AUDIT_LOG: "off",
    },
  },
});
