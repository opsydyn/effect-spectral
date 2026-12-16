import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./test",
  workers: 1,
  reporter: [["list"], ["json", { outputFile: "../../reports/inputs/compat-api.json" }]],
  use: { baseURL: "http://127.0.0.1:43985" },
  webServer: [
    {
      command: "bun src/server.ts",
      url: "http://127.0.0.1:43985/openapi.json",
      env: { NODE_ENV: "development", PORT: "43985", READY: "true" },
    },
    {
      command: "bun src/server.ts",
      url: "http://127.0.0.1:43986/openapi.json",
      env: { NODE_ENV: "production", PORT: "43986", READY: "false" },
    },
  ],
});
