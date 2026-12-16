import { expect, type PlaywrightTestArgs, test } from "@playwright/test";

async function blocked({ page, request }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/docs/quality?q=tracks");
  const panel = page.getByRole("region", { name: "Triangle of Trust" });
  await expect(panel).toContainText("Gate blocked", { timeout: 1500 });
  await expect(panel).toContainText("Different revision");
  await expect(panel).toContainText("main · aaaaaaaaaaaa");
  await expect(panel).toContainText("WebSocket lifecycle · transitions 25/25 → 24/25");
  await expect(panel).toContainText("Mutation effectiveness 46/46 → 45/46");
  await expect(panel).toContainText("abcdef1234567890abcdef12");
  await expect(panel).toContainText("45/46 caught");
  await expect(panel).toContainText("<img src=x>");
  await expect(panel.locator("img")).toHaveCount(0);
  await panel.getByRole("link", { name: "Replay mutations" }).press("Enter");
  await expect(panel.getByText("bun moon run root:trust-mutation", { exact: true })).toBeVisible();
  await panel.getByRole("link", { name: "Replay models" }).press("Enter");
  await expect(
    panel.getByText("bun moon run effect-spectral:test-model", { exact: true }),
  ).toBeVisible();
  await expect(panel).toContainText("Seed 6455");
  await expect(panel).not.toContainText("untrusted-command");
  await expect(panel).toContainText("Transitions 24/25");
  await panel.getByRole("link", { name: "Replay properties" }).press("Enter");
  await expect(
    panel.getByText("bun moon run effect-spectral:test-properties", { exact: true }),
  ).toBeVisible();
  await panel.getByRole("link", { name: "Replay simulation" }).press("Enter");
  await expect(
    panel.getByText("bun moon run effect-spectral:test-simulation", { exact: true }),
  ).toBeVisible();
  await expect(panel.getByText(/Seed 1201 · read → refresh → retry · ready/)).toBeVisible();
  await panel.getByRole("link", { name: "Replay workspace" }).press("Enter");
  await expect(
    panel.getByText("TRUST_BASE=" + "a".repeat(40) + " bun run trust", { exact: true }),
  ).toBeVisible();
  expect(page.url()).toContain("?q=tracks#");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const snapshot = await (await request.get("/docs/quality.json")).json();
  expect(snapshot.runtime.evidence.trust.gate).toMatchObject({ passed: false });
  expect(snapshot.runtime.evidence.trust).not.toHaveProperty("tools");
}

test("reviews a blocked PR and replays from the recorded report on mobile", blocked);

async function nightly({ page, request }: PlaywrightTestArgs) {
  await page.goto("/docs/quality");
  const panel = page.getByRole("region", { name: "Browser exploration" });
  await expect(panel).toContainText("Nightly");
  await expect(panel).toContainText("refreshProgress");
  await expect(panel).toContainText("8 actions · 6 replayed");
  await expect(panel).toContainText("Different revision");
  const snapshot = await (await request.get("/docs/quality.json")).json();
  expect(snapshot.runtime.evidence.exploration).toMatchObject({
    status: "violated",
    source: "nightly",
    replayActions: 6,
  });
}

test("shows nightly browser evidence independently of the workspace gate", nightly);

async function consumer({ page, request }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/docs/quality?q=tracks");
  const panel = page.getByRole("region", { name: "Consumer comparison" });
  await expect(panel).toContainText("Comparison blocked");
  await expect(panel).toContainText("Baseline · aaaaaaaaaaaa");
  await expect(panel).toContainText("Candidate · bbbbbbbbbbbb");
  await expect(panel).toContainText("Mutation effectiveness 2/2 → 1/2");
  await expect(panel).toContainText("ed252581b177dd445532d149");
  await expect(panel).toContainText("Seed 9457 · 100 runs");
  await expect(panel).toContainText("4 unviable");
  await expect(panel).toContainText("No exploration evidence");
  await panel.getByRole("link", { name: "Replay property and mutations" }).press("Enter");
  const command =
    "POSTCODES_BASE=" +
    "a".repeat(40) +
    " POSTCODES_HEAD=" +
    "b".repeat(40) +
    " bun moon run root:trust-postcodes";
  await expect(panel.getByText(command, { exact: true })).toBeVisible();
  expect(page.url()).toContain("?q=tracks#consumer-replay");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await panel.getByRole("link", { name: "Back to comparison" }).press("Enter");
  await expect(panel.getByText(command, { exact: true })).toBeHidden();
  const snapshot = await (await request.get("/docs/quality.json")).json();
  expect(snapshot.runtime.evidence.consumer.after.survivors).toEqual(["ed252581b177dd445532d149"]);
}

test("reviews consumer regressions and replays pinned sources on mobile", consumer);

async function independent({ page, request }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/docs/quality#services");
  const panel = page.getByRole("region", { name: "Service gates" });
  await expect(panel.getByRole("heading", { name: "Ping Passed" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Postcodes.io Blocked" })).toBeVisible();
  await expect(panel).toContainText("Candidate invalid");
  await expect(panel).toContainText("No mutation evidence");
  await expect(panel).not.toContainText("never-show-this");
  const snapshot = await (await request.get("/docs/quality.json")).json();
  expect(snapshot.runtime.serviceGates).toMatchObject([
    { id: "ping", passed: true },
    { id: "postcodes", passed: false },
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
}

test("isolates a malformed service report from its passing neighbour", independent);

async function filterServices({ page, request }: PlaywrightTestArgs) {
  await page.goto("/docs/quality?tab=Summaries&q=tracks#services");
  const panel = page.getByRole("region", { name: "Service gates" });
  const service = panel.getByRole("combobox", { name: "Service", exact: true });
  const state = panel.getByRole("combobox", { name: "Service state" });
  const apply = panel.getByRole("button", { name: "Apply filters" });
  await service.selectOption("ping");
  await apply.press("Enter");
  await expect(panel.getByRole("heading", { name: "Ping Passed" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Postcodes.io Blocked" })).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveValue("tracks");
  await page.getByRole("button", { name: "Re-run" }).click();
  await expect(service).toHaveValue("ping");
  await state.selectOption("Blocked");
  await apply.press("Enter");
  await expect(panel).toContainText("No matching services");
  await panel.getByRole("link", { name: "Clear service filters" }).click();
  await state.selectOption("Unavailable");
  await apply.press("Enter");
  await expect(panel).toContainText("Unavailable · 168h window");
  await expect(panel).toContainText("1 of 2");
  const data = await (await request.get("/docs/quality.json?state=Unavailable")).json();
  expect(data.runtime.serviceGates).toMatchObject([
    { id: "ping", maxAgeHours: 24 },
    { id: "postcodes", freshness: "unavailable" },
  ]);
  expect(data.runtime.registry).toBeUndefined();
  expect(data.runtime.evidence.registry).toEqual({ invalidProfiles: [] });
}

test(
  "filters registered services independently of findings and preserves selection on refresh",
  filterServices,
);
