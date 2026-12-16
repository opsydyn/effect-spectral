import { expect, type PlaywrightTestArgs, test } from "@playwright/test";

async function reviewRemoval({ page }: PlaywrightTestArgs) {
  await page.goto("/docs/quality");
  await page.getByRole("link", { name: "Compatibility" }).click();
  await expect(page.getByRole("status")).toContainText("No breaking changes detected");
  await page.getByRole("link", { name: "Preview 2.0" }).press("Enter");
  await expect(page.getByRole("status")).toContainText("1 blocking change");
  const row = page.locator("summary");
  await expect(row).toContainText("GET /albums");
  await row.press("Space");
  await expect(page.getByText(/Restore the operation/)).toBeVisible();
  await expect(page.getByText("/paths/~1albums/get", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "JSON report" }).click();
  await expect(page).toHaveURL(/compatibility\.json\?preview=2$/);
}

test("review a removed operation without changing the live comparison", reviewRemoval);

async function pagination({ page }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/docs/quality/compatibility?preview=1");
  await expect(page.getByRole("status")).toContainText("1 blocking change");
  await expect(page.locator("summary")).toContainText("GET /tracks");
  await page.locator("summary").press("Enter");
  await expect(page.getByText(/Make the parameter optional/)).toBeVisible();
  await expect(page.getByText("query · page", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("link", { name: "Live API" }).click();
  await expect(page.getByRole("status")).toContainText("No breaking changes detected");
  await expect(page.locator("details")).toHaveCount(0);
  await page.getByRole("link", { name: "API quality", exact: true }).click();
  await expect(page.locator("details")).toHaveCount(5);
}

test("inspect a required query parameter on mobile and return to the live API", pagination);

async function comparisonJson({ request }: PlaywrightTestArgs) {
  const url = new URL("/docs/quality/compatibility.json", "http://127.0.0.1:43982");
  const result = await request.get(url.pathname + "?preview=2");
  expect(result.headers()["cache-control"]).toContain("no-store");
  expect(await result.json()).toEqual({
    from: "1.0.0",
    to: "2.0.0",
    passed: false,
    changes: [{ code: "operation-removed", pointer: "/paths/~1albums/get" }],
  });
  expect(await (await request.get(url.pathname)).json()).toEqual({
    from: "1.0.0",
    to: "1.0.0",
    passed: true,
    changes: [],
  });
  expect((await request.get(url.pathname + "?preview=999")).status()).toBe(404);
  expect((await request.get(url.href)).status()).toBe(404);
  expect((await request.get("http://127.0.0.1:43982/docs/quality/compatibility")).status()).toBe(
    404,
  );
}

test("preview and live reports stay separate and production exposes neither", comparisonJson);
