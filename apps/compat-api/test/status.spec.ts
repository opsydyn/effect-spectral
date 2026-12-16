import { expect, test } from "@playwright/test";

test("readiness failure is declared by the HTTP contract", async ({ request }) => {
  const failure = await request.get("http://127.0.0.1:43986/v1/ready");
  expect(failure.status()).toBe(503);
  expect(await failure.json()).toEqual({ ready: false, reason: "Service unavailable" });
  const spec = await (await request.get("/openapi.json")).json();
  expect(spec.paths["/v1/ready"].get.responses).toHaveProperty("503");
});

test("the healthy app serves the audited spec beside Scalar", async ({ request }) => {
  const health = await request.get("/v1/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: "ok", version: "1.0.0" });
  const ready = await request.get("/v1/ready");
  expect(ready.status()).toBe(200);
  expect(await ready.json()).toEqual({ ready: true });
  expect((await request.get("/docs")).status()).toBe(200);
  const quality = await request.get("/docs/quality.json");
  expect(await quality.json()).toMatchObject({
    state: "ready",
    attempt: 1,
    report: {
      passed: true,
      findings: [
        {
          code: "rfc9457-problem-details",
          severity: "warn",
          problem: { category: "adoption", section: "3" },
          pointer: "/paths/~1v1~1ready/get/responses/503",
        },
      ],
      policy: { preset: "strict" },
    },
  });
  const refreshed = await request.post("/docs/quality.json");
  expect(await refreshed.json()).toMatchObject({ attempt: 2, state: "ready" });
  expect((await request.get("http://127.0.0.1:43986/docs/quality.json")).status()).toBe(404);
});

test("the dashboard identifies the service and explains its non-blocking JSON warning", async ({
  page,
}) => {
  await page.goto("/docs/quality");
  await expect(page).toHaveTitle(/Effect Spectral Status/);
  await expect(page.getByRole("status")).toContainText("Documentation needs attention");
  await expect(page.getByRole("status")).toContainText("Policy passed");
  await expect(page.locator("summary")).toHaveCount(1);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("link", { name: "Adoption 1" }).press("Enter");
  await expect(page.locator("summary")).toContainText("Adoption");
  await page.getByRole("button", { name: "Re-run" }).click();
  await expect(page.getByRole("link", { name: "Adoption 1" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.locator("summary").press("Enter");
  await expect(page.getByRole("link", { name: "RFC 9457 §3" })).toHaveAttribute(
    "href",
    "https://www.rfc-editor.org/rfc/rfc9457.html#section-3",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(page.getByText(/Use HttpApiSchema.asProblem/)).toBeVisible();
});
