import { defineConfig } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
  {
    ignores: ["dist/**/*", ".next/**/*", "node_modules/**/*", "migrations/**/*", "visadesk-staging-portal/**/*"],
  },
  ...next,
]);
