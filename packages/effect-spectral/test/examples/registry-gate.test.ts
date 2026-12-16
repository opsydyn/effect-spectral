import { Effect } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApi } from "effect/http-api";
import { expect, it, type TestContext } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

function entry(id: string, recordedAt: string) {
  const check = {
    name: "ping",
    discipline: "verify",
    source: "fixture",
    outcome: "passed",
    recordedAt,
  };
  const profile = {
    version: 1,
    id,
    subject: id,
    required: [{ name: "ping", discipline: "verify" }],
  };
  const candidate = {
    version: 1,
    triangle: { subject: id, recordedAt, revision: "unknown" },
    checks: [check],
  };
  return { profile, candidate, maxAgeHours: 12 };
}

async function evaluate(input: unknown) {
  const result = HttpApiSpectral.evaluateRegistry(input);
  return await Effect.runPromise(result);
}

async function mixed() {
  const old = entry("orders", "2000-01-01");
  const strict = { ...entry("search", "2000-01-01"), requireFresh: true };
  const future = { ...entry("stock", "2999-01-01"), requireFresh: true };
  const report = await evaluate({
    services: [old, strict, future],
    registry: { invalidProfiles: ["catalog"] },
  });
  expect(report).toMatchObject({
    version: 1,
    passed: false,
    summary: { total: 4, passed: 1, blocked: 3 },
    invalidProfiles: ["catalog"],
  });
  expect(report.services).toMatchObject([
    { id: "orders", passed: true, freshness: "stale", reasons: [] },
    { id: "search", passed: false, reasons: ["Stale evidence"] },
    { id: "stock", passed: false, reasons: ["Future evidence timestamp"] },
  ]);
}

it("evaluates every service with explicit freshness gates and counts invalid profiles", mixed);

async function empty() {
  const report = await evaluate({ services: [] });
  expect(report.passed).toBeFalsy();
  expect(report.reasons).toContain("No services registered");
}

it("cannot pass an empty registry", empty);

async function comparison() {
  const source = entry("orders", "2000-01-01");

  function report(revision: string) {
    return { ...source.candidate, triangle: { ...source.candidate.triangle, revision } };
  }

  const baseline = report("a".repeat(40));
  const candidate = { ...report("b".repeat(40)), checks: [] };
  const evaluated = await evaluate({
    services: [{ profile: source.profile, baseline, candidate }],
  });
  expect(evaluated.services).toMatchObject([
    {
      passed: false,
      changes: {
        lostChecks: [
          { name: "ping", discipline: "verify", previous: "passed", current: "missing" },
        ],
      },
    },
  ]);
}

it("identifies a previously passing check that vanished", comparison);

async function parity({ onTestFinished }: TestContext) {
  const services = [
    entry("orders", "2000-01-01"),
    { ...entry("search", "2000-01-01"), requireFresh: true },
  ];
  const runtimeEvidence = Effect.sync(() => ({ version: 1, checks: [], services }));
  const layer = HttpApiSpectral.layer(HttpApi.make("Registry"), { runtimeEvidence });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  const expected = await evaluate({ services });
  const json = await app.handler(new Request("http://localhost/docs/quality.json"));
  expect(await json.json()).toMatchObject({
    report: { passed: true },
    runtime: { state: "ready", serviceGates: expected.services },
  });
  const page = await app.handler(new Request("http://localhost/docs/quality?state=Blocked"));
  const html = await page.text();
  expect(html).toContain("Freshness required");
  expect(html).toContain("Stale evidence");
  expect(html).not.toContain("orders <span");
}

it("keeps the dashboard and registry decisions aligned while preserving static findings", parity);
