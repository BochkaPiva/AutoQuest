import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3462";
const site = new URL(baseURL);
const https = site.protocol === "https:";
const supabase = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? baseURL);
if (!["localhost", "127.0.0.1"].includes(site.hostname)) {
  throw new Error("Run Playwright against a local MADZONE server.");
}
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !["localhost", "127.0.0.1"].includes(supabase.hostname)) {
  throw new Error("Point NEXT_PUBLIC_SUPABASE_URL at local Supabase before running E2E tests.");
}

export default defineConfig({
  testDir: "./tests/e2e",
  // The review, dispatch and roster suites share accounts and mutable local games.
  workers: 1,
  timeout: 45_000,
  use: {
    ...devices["Pixel 7"],
    baseURL,
    ignoreHTTPSErrors: https,
    trace: "retain-on-failure",
  },
  webServer: {
    command: https ? `node scripts/test-https.mjs ${site.port || "3462"}`
      : `npm start -- --hostname 127.0.0.1 --port ${site.port || "3462"}`,
    url: `${baseURL}/api/health`,
    ignoreHTTPSErrors: https,
    env: { TELEGRAM_LOGIN_ENABLED: "false", LEGACY_EMAIL_SIGN_IN_ENABLED: "true" },
    stdout: "pipe",
    reuseExistingServer: Boolean(process.env.PLAYWRIGHT_BASE_URL),
  },
});
