import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./test",
  workers: 1,
  reporter: [["list"], ["json", { outputFile: "../../reports/inputs/dev-app.json" }]],
  use: { baseURL: "http://127.0.0.1:43981", trace: "retain-on-failure" },
  webServer: [
    {
      command: "bun src/server.ts",
      url: "http://127.0.0.1:43981/openapi.json",
      env: {
        NODE_ENV: "development",
        PORT: "43981",
        PING_REPORT: "test/fixtures/ping.json",
        POSTCODES_PAIR: "test/fixtures/invalid-service.json",
        POSTCODES_REPORT: "test/fixtures/consumer.json",
        TRUST_REPORT: "test/fixtures/blocked.json",
        EXPLORATION_REPORT: "test/fixtures/exploration.json",
      },
    },
    {
      command: "bun src/server.ts",
      url: "http://127.0.0.1:43982/openapi.json",
      env: { NODE_ENV: "production", PORT: "43982" },
    },
  ],
});
