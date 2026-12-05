import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:5187",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node dev/servidor.mjs",
    url: "http://127.0.0.1:5187",
    reuseExistingServer: false,
    env: {
      PORT: "5187",
      DEMO_MODE: "true",
      IA_SIMULADA: "true",
      DATA_DIR: mkdtempSync(join(tmpdir(), "govflex-e2e-")),
    },
  },
});
