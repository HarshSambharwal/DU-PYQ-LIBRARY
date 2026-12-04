import { defineConfig } from "@playwright/test";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const port = process.env.DU_PYQ_TEST_PORT ?? "3191";
if (!/^\d{1,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  throw new Error("DU_PYQ_TEST_PORT must be an unprivileged port between 1024 and 65535.");
}
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  outputDir: "./node_modules/.cache/playwright-results",
  timeout: 60_000,
  expect: { timeout: 12_000 },
  workers: 1,
  use: { baseURL, browserName: "firefox", launchOptions: { timeout: 15_000 } },
  webServer: process.env.DU_PYQ_TEST_USE_RUNNING_SERVER === "1" ? undefined : {
    command: `npm run start -- --hostname 127.0.0.1 --port ${port}`,
    url: `${baseURL}/browse`,
    timeout: 60_000,
  },
});
