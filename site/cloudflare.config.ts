import { bindings, defineConfig, triggers } from "cf/config";

const LOCAL_DB_ID = "00000000-0000-4000-8000-00000000a7a1";
const PROD_DB_ID = "06c5d0c1-1ba8-41b0-88df-dc272961f9a1";
const LOCAL_FILES_ID = "00000000-0000-4000-8000-00000000f11e";
const PROD_FILES_ID = "11856b29-3f57-436e-9b08-1c596f2754b1";

export default defineConfig(({ mode }) => ({
  worker: {
    name: "atlal",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./src/worker.ts",
    domains: ["atlal.saeed.cool"],
    triggers: [triggers.scheduled({ schedule: "0 3 * * *" })],
    env: {
      DB: bindings.d1(mode === "production" ? { name: "atlal", id: PROD_DB_ID } : { name: "atlal", id: LOCAL_DB_ID }),
      FILES: bindings.d1(mode === "production" ? { name: "atlal-files", id: PROD_FILES_ID } : { name: "atlal-files", id: LOCAL_FILES_ID }),
      SESSION: bindings.kv(mode === "production" ? { id: "47ed585e30a24839a714f6fe43a8cf84" } : {}),
      SESSION_SECRET: bindings.secret(),
      ADMIN_TOKEN: bindings.secret(),
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      SITE_PASSWORD: bindings.secret(),
      ADMIN_GITHUB_LOGINS: bindings.secret(),
      DEV_LOGIN: bindings.secret(),
    },
  },
}));
