import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  use: {
    baseURL: "http://127.0.0.1:3104",
    viewport: { width: 1280, height: 800 },
    channel: "chrome",
  },
  webServer: {
    command: "AI_PROVIDER=mock npx next start -p 3104",
    url: "http://127.0.0.1:3104",
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      AI_PROVIDER: "mock",
    },
  },
});
