import { bindings, defineConfig, triggers } from "cf/config";

const LOCAL_DB_ID = "00000000-0000-4000-8000-00000000a7a1";

export default defineConfig(({ mode }) => ({
  worker: {
    name: "atlal",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./src/worker.ts",
    triggers: [triggers.scheduled({ schedule: "0 3 * * *" })],
    env: {
      DB: bindings.d1(mode === "production" ? { name: "atlal" } : { name: "atlal", id: LOCAL_DB_ID }),
      FILES: bindings.r2({ name: "atlal-files" }),
      SESSION_SECRET: bindings.secret(),
      ADMIN_TOKEN: bindings.secret(),
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      SITE_PASSWORD: bindings.secret(),
      ADMIN_GITHUB_LOGINS: bindings.secret(),
      DEV_LOGIN: bindings.secret(),
    },
  },
}));
