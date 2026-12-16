import { expect, type PlaywrightTestArgs, test } from "@playwright/test";
import { Effect, Option } from "effect";

import { parseMutation } from "../src/evidence.js";

async function evidence({ page, request }: PlaywrightTestArgs) {
  await page.goto("/docs/quality?tab=Summaries&q=tracks");
  const panel = page.getByRole("region", { name: "Runtime contracts", exact: true });
  await expect(panel.getByRole("article").filter({ hasText: "GET /tracks" })).toContainText(
    "Passed",
  );
  const socket = panel.getByRole("article").filter({ hasText: "WebSocket lifecycle" });
  await expect(socket).toContainText("Fresh");
  await expect(socket).toContainText(/Same revision|Revision unknown/);
  await expect(panel).toContainText("Mutation effectiveness");
  await expect(socket).toContainText("effect-spectral:test-model");
  await expect(socket).toContainText("XState 6.");
  await expect(socket.getByRole("progressbar", { name: "States" })).toHaveAttribute("value", "6");
  await expect(
    socket.getByRole("progressbar", { name: "Transitions", exact: true }),
  ).toHaveAttribute("max", "25");
  await expect(socket.getByRole("progressbar", { name: "Transition pairs" })).toHaveAttribute(
    "value",
    "35",
  );
  await socket.getByRole("link", { name: "Replay", exact: true }).press("Enter");
  await expect(socket.getByText("bun moon run effect-spectral:test-model")).toBeVisible();
  const snapshot = await (await request.get("/docs/quality.json")).json();
  expect(snapshot.runtime).toMatchObject({
    state: "ready",
    freshness: ["unknown", "fresh", "fresh", "unknown"],
    assessedAt: expect.any(String),
    evidence: {
      version: 1,
      checks: [
        { name: "GET /tracks", outcome: "passed" },
        {
          name: "WebSocket lifecycle",
          outcome: "passed",
          replay: { seed: 6455, runs: 2000 },
          provenance: {
            passed: 3,
            failed: 0,
            skipped: 0,
            task: "effect-spectral:test-model",
            revision: expect.stringMatching(/^(?:[a-f0-9]{40}|unknown)$/),
          },
        },
        {
          name: "Quality cache lifecycle",
          outcome: "passed",
          replay: { seed: 808, runs: 100 },
          lifecycle: {
            states: { covered: 4, total: 4 },
            transitions: { covered: 10, total: 10 },
            transitionPairs: { covered: 32, total: 32 },
          },
          provenance: { passed: 6, failed: 0, skipped: 0 },
        },
        {
          name: "Reversed close initiator",
          outcome: "detected",
          trace: { events: ["open", "leave"] },
        },
      ],
    },
  });
  expect(snapshot.runtime.evidence.history.length).toBeLessThanOrEqual(5);
  expect(snapshot.runtime.review[1].revision).toMatch(/^(same|unknown)$/);
  expect(snapshot.report.findings).toHaveLength(5);
  await panel.getByRole("link", { name: /Previous runs/ }).press("Enter");
  const history = panel.getByRole("region", { name: "Model run history" });
  await expect(history).toBeFocused();
  await expect(history.getByRole("list")).toHaveCount(snapshot.runtime.evidence.history.length);
  await history.getByRole("link", { name: "Back to runtime contracts" }).press("Enter");
  await expect(history).toBeHidden();
}

test(
  "shows handler evidence and generated model coverage alongside filtered Spectral findings",
  evidence,
);

async function replay({ page }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/docs/quality?tab=Summaries&q=tracks");
  await page.getByRole("link", { name: "Trace and replay" }).press("Enter");
  const panel = page.getByRole("region", { name: "Reversed close initiator details" });
  await expect(panel).toBeFocused();
  await expect(panel.getByRole("listitem")).toHaveText(["open", "leave"]);
  await expect(panel).toContainText("clientClosing");
  await expect(panel).toContainText("serverClosing");
  await expect(panel).toContainText("BF:B");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await panel.getByRole("link", { name: "Back to runtime contracts" }).press("Enter");
  await expect(panel).toBeHidden();
  await expect(page.getByRole("searchbox")).toHaveValue("tracks");
}

test("opens the recorded counterexample and replay by keyboard at 320px", replay);

const sample = `{"schemaVersion":2,"tool":"mutant.cafe","toolVersion":"0.2.0","selected":4,"run":3,"budgetSkipped":1,"notMutated":[{}],"results":[
 {"outcome":"caught","mutant":{"id":"aaaaaaaaaaaaaaaaaaaaaaaa","file":"/private/src/reader.ts"}},
 {"outcome":"missed","mutant":{"id":"bbbbbbbbbbbbbbbbbbbbbbbb","file":"/private/src/reader.ts"},"output":"private raw error"},
 {"outcome":"unreliable","mutant":{"id":"cccccccccccccccccccccccc","file":"src/reader.ts"}}
]}`;

async function read(text: string) {
  const program = Effect.gen(() => parseMutation(text, 0));
  const safe = Effect.option(program);
  const result = await Effect.runPromise(safe);
  return Option.getOrUndefined(result);
}

test("imports only conclusive mutation counts, gaps and safe survivor metadata", async () => {
  expect(await read(sample)).toEqual({
    version: "0.2.0",
    recordedAt: "1970-01-01T00:00:00.000Z",
    caught: 1,
    missed: 1,
    unreliable: 1,
    timeout: 0,
    unviable: 0,
    untested: 0,
    budgetSkipped: 1,
    notMutated: 1,
    files: ["reader.ts"],
    survivors: ["bbbbbbbbbbbbbbbbbbbbbbbb"],
  });

  for (const text of [
    sample.replace('"run":3', '"run":2'),
    sample.replace("cccccccccccccccccccccccc", "aaaaaaaaaaaaaaaaaaaaaaaa"),
    sample.replace("unreliable", "passing"),
    "{}",
  ])
    expect(await read(text)).toBeUndefined();
});
