import { Effect, Schema } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApi } from "effect/http-api";
import { expect, it, type TestContext, vi } from "vitest";

import archive from "../../../../docs/evidence/p11-ci.json" with { type: "json" };
import { HttpApiSpectral } from "../../src/index.js";

const url = new URL("http://localhost/docs/quality");
const report = Schema.decodeUnknownSync(HttpApiSpectral.TrustReport)(archive.report);
const api = HttpApi.make("Workspace");

function fixture({ onTestFinished }: TestContext) {
  const load = vi.fn<() => unknown>(() => ({ version: 1, checks: [], trust: report }));
  const layer = HttpApiSpectral.layer(api, { runtimeEvidence: Effect.sync(load) });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);

  async function refresh(trust: unknown) {
    load.mockReturnValue({ version: 1, checks: [], trust });
    await app.handler(new Request(url + ".json", { method: "POST" }));
    const response = await app.handler(new Request(url));
    return response.text();
  }

  return { app, refresh };
}

async function recorded(context: TestContext) {
  const { app, refresh } = fixture(context);
  const response = await app.handler(new Request(url));
  const html = await response.text();
  expect(html).toContain("Gate passed");
  expect(html).toContain("No PR baseline requested");
  expect(html).toContain("46/46 caught");
  expect(html).toContain("Examples · 148 passed");
  expect(html).toContain("Exploration · unsupported");
  const invalid = await refresh({ ...report, version: 2 });
  expect(invalid).toContain("Showing the last available report");
  expect(await refresh("invalid")).toContain("Invalid workspace report");
  const missing = await refresh("missing");
  expect(missing).toContain("No workspace report");
  expect(missing).not.toContain('href="#trust-all"');
  expect(await refresh(report)).toContain("Gate passed");
}

it("keeps a recorded local gate separate from refresh failures and recovers", recorded);

async function unavailable(context: TestContext) {
  const { app, refresh } = fixture(context);
  const expected = "a".repeat(40);
  const comparison = { expected, actual: null, changes: [] };
  const gate = { passed: false, reasons: ["Main baseline unavailable"] };
  const blocked = { ...report, gate, comparison, mutate: { ...report.mutate, outcomes: null } };
  const html = await refresh(blocked);
  expect(html).toContain("Restore a successful main artifact");
  expect(html).toContain("Mutation evidence unavailable");
  expect(html).not.toContain("Gate passed");
  const snapshot = await app.handler(new Request(url + ".json"));
  expect(await snapshot.json()).toMatchObject({
    report: { passed: true },
    runtime: { state: "ready" },
  });
  const wrong = await refresh({
    ...blocked,
    comparison: { ...comparison, actual: "b".repeat(40) },
  });
  expect(wrong).toContain("Wrong baseline · bbbbbbbbbbbb");
}

it("explains missing or mismatched baselines without changing Spectral policy", unavailable);
const valid = Schema.is(HttpApiSpectral.TrustReport);

function invalid() {
  const comparison = { expected: "a".repeat(40), actual: null, changes: [] };
  expect(valid({ ...report, comparison })).toBeFalsy();
  const value = "a".repeat(40) + " && echo unsafe";
  expect(
    valid({ ...report, comparison: { expected: value, actual: value, changes: [] } }),
  ).toBeFalsy();
  expect(valid({ ...report, gate: { passed: true, reasons: ["Failed"] } })).toBeFalsy();
}

it("rejects command injection in replay revisions and contradictory passing gates", invalid);

const session = {
  version: 1,
  tool: "0.8.1",
  source: "nightly",
  revision: "a".repeat(40),
  workspace: "clean",
  recordedAt: "2026-12-15T12:00:00Z",
  status: "passed",
  actions: 3,
  property: "",
  replayActions: null,
};

const validSession = Schema.is(HttpApiSpectral.Exploration);

function rejectContradictions() {
  expect(validSession(session)).toBeTruthy();
  expect(validSession({ ...session, actions: 0 })).toBeFalsy();
  expect(validSession({ ...session, status: "violated" })).toBeFalsy();
  expect(validSession({ ...session, property: "refreshProgress" })).toBeFalsy();
  expect(validSession({ ...session, replayActions: 3 })).toBeFalsy();
  expect(validSession({ ...session, status: "violated", property: "<script>" })).toBeFalsy();
}

it("rejects inconsistent browser outcomes and unknown property names", rejectContradictions);
