import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3462";
const supabase = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? baseURL);
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !["localhost", "127.0.0.1"].includes(supabase.hostname)) {
  throw new Error("Point NEXT_PUBLIC_SUPABASE_URL at local Supabase before running E2E tests.");
}

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45_000,
  use: {
    ...devices["Pixel 7"],
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm start -- --hostname 127.0.0.1 --port 3462",
    url: `${baseURL}/api/health`,
    env: { TELEGRAM_LOGIN_ENABLED: "false", LEGACY_EMAIL_SIGN_IN_ENABLED: "true" },
    stdout: "pipe",
  },
});
