import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { expect, type PlaywrightTestArgs, test } from "@playwright/test";
import { Effect } from "effect";
import { OpenApi } from "effect/http-api";

import { api } from "../src/api.js";

async function served({ request }: PlaywrightTestArgs) {
  const spec = await request.get("/openapi.json");
  expect(await spec.json()).toEqual(OpenApi.fromApi(api));
  const snapshot = await request.get("/docs/quality.json");
  const report = await Effect.runPromise(HttpApiSpectral.lint(api));
  expect(report.findings).toHaveLength(5);
  expect(await snapshot.json()).toMatchObject({ state: "ready", report });
}

test("served document and findings match the same contract", served);

async function filters({ page }: PlaywrightTestArgs) {
  await page.goto("/docs/quality");
  await expect(page.locator("details")).toHaveCount(5);
  await page.getByRole("link", { name: /Summaries/ }).click();
  await expect(page.locator("details")).toHaveCount(2);
  await page.getByRole("searchbox").fill("tracks");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.locator("details")).toHaveCount(1);
  await page.locator("summary").click();
  await expect(page.getByText(/Add OpenApi.Summary/)).toBeVisible();
  await page.getByText("Reset").click();
  await page.getByText("API docs").click();
  await expect(page).toHaveURL(/\/docs(?:#description\/introduction)?$/);
  await expect(page.getByRole("heading", { name: "Record Library" }).first()).toBeVisible();
  await page.goto("/docs/quality");
  await page.getByText("JSON report").click();
  await expect(page).toHaveURL(/quality\.json$/);
}

test("filters findings, expands advice and follows both documentation links", filters);

async function narrowLayout({ page }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/docs/quality");
  const status = page.getByRole("status");
  const previous = Number((await status.innerText()).match(/Run #(\d+)/)?.[1]);
  await page.getByRole("button", { name: /Re-run/ }).click();
  await expect(status).toContainText(`Run #${previous + 1} ·`);
  await expect(page.locator("details")).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
}

test("a narrow viewport supports refresh and readable findings", narrowLayout);

async function coverage({ page }: PlaywrightTestArgs) {
  await page.goto("/docs/quality?tab=Summaries&q=tracks");
  const panel = page.getByRole("region", { name: "Documentation coverage" });
  await expect(panel.getByRole("progressbar", { name: "Operation summaries" })).toHaveAttribute(
    "value",
    "1",
  );
  await expect(panel.getByRole("progressbar", { name: "Operation descriptions" })).toHaveAttribute(
    "max",
    "3",
  );
  await expect(panel.getByText("N/A")).toHaveCount(2);
  await expect(page.locator("details")).toHaveCount(1);
}

test("filtering the list preserves contract-wide coverage", coverage);

async function filteredRefresh({ page }: PlaywrightTestArgs) {
  await page.goto("/docs/quality?tab=Summaries&q=tracks");
  await page.getByRole("button", { name: /Re-run/ }).press("Enter");
  await expect(page.getByRole("searchbox")).toHaveValue("tracks");
  await expect(page.getByRole("link", { name: /Summaries/ })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.locator("details")).toHaveCount(1);
  await page.locator("summary").press("Space");
  await expect(page.getByText(/Add OpenApi.Summary/)).toBeVisible();
}

test("keyboard refresh preserves the search and selected findings", filteredRefresh);

async function keyboardNavigation({ page }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/docs/quality");
  await expect(page).toHaveTitle(/Record Library/);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to findings" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Findings/ })).toBeFocused();
  await page.keyboard.press("Tab");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("absent");
  await search.press("Enter");
  await expect(page.getByText("No matching findings")).toBeVisible();
  await page.getByRole("link", { name: "Clear filters" }).press("Enter");
  await expect(page.locator("details")).toHaveCount(5);
  await page.locator("summary").first().press("Enter");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
}

test("skip to findings, search and recover at 320px", keyboardNavigation);
