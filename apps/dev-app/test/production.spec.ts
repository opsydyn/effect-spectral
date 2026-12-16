import { expect, test } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:43982" });

test("production omits quality routes but serves the API", async ({ request }) => {
  expect((await request.get("/docs/quality")).status()).toBe(404);
  expect((await request.get("/docs/quality.json")).status()).toBe(404);
  expect((await request.post("/docs/quality.json")).status()).toBe(404);
  expect((await request.get("/tracks")).ok()).toBeTruthy();
});
