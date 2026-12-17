import { defineConfig, devices } from "@playwright/test"

const PORT = Number(process.env.E2E_PORT ?? 3200)
/** Set E2E_BASE_URL to test a deployed demo-mode site instead of a local build. */
const REMOTE_URL = process.env.E2E_BASE_URL
const BASE_URL = REMOTE_URL ?? `http://localhost:${PORT}`

/**
 * End-to-end tests run against a production build in demo mode: no Appwrite,
 * no email, the one-time code is shown on screen. The signing secret below is
 * a throwaway test value, not used anywhere else.
 */
export const E2E_ENV = {
  STRATUS_DEMO_MODE: "true",
  STRATUS_SIGNING_SECRET: "e2e-only-signing-secret-do-not-use-in-production",
  NEXT_PUBLIC_APP_URL: BASE_URL,
}

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: REMOTE_URL
    ? undefined
    : {
        // E2E_SKIP_BUILD=1 reuses an existing build (CI builds in an earlier step).
        command: process.env.E2E_SKIP_BUILD
          ? `npx next start -p ${PORT}`
          : `npm run build && npx next start -p ${PORT}`,
        url: `${BASE_URL}/sign-in`,
        env: E2E_ENV,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
      },
})
