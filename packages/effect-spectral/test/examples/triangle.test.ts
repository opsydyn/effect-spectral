import { Effect, Schema } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApi } from "effect/http-api";
import { expect, it, type TestContext } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

const recordedAt = "2026-12-16T10:00:00Z" as const;

const input = {
  version: 1,
  triangle: { subject: "Orders <internal>", revision: "unknown", recordedAt },
  checks: [
    {
      name: "order total",
      discipline: "specify",
      source: "property",
      recordedAt,
      outcome: "passed",
      replay: { seed: 12, runs: 25 },
    },
    {
      name: "GET /orders",
      discipline: "verify",
      source: "contract",
      recordedAt,
      outcome: "failed",
      trace: { reason: "wrong response", events: ["GET /orders", "404"] },
    },
  ],
};

async function portable({ onTestFinished }: TestContext) {
  const runtimeEvidence = Effect.sync(() => input);
  const api = HttpApi.make("Orders");
  const app = HttpRouter.toWebHandler(HttpApiSpectral.layer(api, { runtimeEvidence }), {
    disableLogger: true,
  });
  onTestFinished(app.dispose);
  const url = new URL("http://localhost/docs/quality");
  const res = await app.handler(new Request(url + ".json"));
  expect(await res.json()).toMatchObject({
    report: { passed: true },
    runtime: { state: "ready", evidence: input },
  });
  const html = await (await app.handler(new Request(url))).text();
  expect(html).toContain("Triangle of Trust");
  expect(html).toContain("Orders &lt;internal&gt;");
  expect(html).toContain("wrong response");
  expect(html).toContain("Attack · No evidence");
  expect(html).toContain("Mutate · No evidence");
  expect(html).not.toContain("bun moon");
}

it("serves portable checks without repository tasks or synthetic results", portable);
const valid = Schema.is(HttpApiSpectral.TriangleEvidence);

function reject() {
  expect(valid(input)).toBeTruthy();
  expect(valid({ ...input, version: 2 })).toBeFalsy();
  const broken = { ...input.checks[0], outcome: "failed" };
  expect(valid({ ...input, checks: [broken] })).toBeFalsy();
  expect(valid({ ...input, checks: [{ ...input.checks[0], discipline: "other" }] })).toBeFalsy();
  const spill = {
    ...input.checks[0],
    lifecycle: { states: { covered: 3, total: 2 }, transitions: { covered: 0, total: 0 } },
  };
  expect(valid({ ...input, checks: [spill] })).toBeFalsy();
  expect(
    valid({ ...input, checks: Array.from({ length: 101 }, () => input.checks[0]) }),
  ).toBeFalsy();
  const accepts = Schema.is(HttpApiSpectral.RuntimeEvidence);
  expect(accepts({ ...input, checks: [broken] })).toBeFalsy();
}

it("rejects incompatible versions, invalid checks and impossible coverage", reject);

function mutationBinding() {
  const revision = "a".repeat(40);
  const binding = { version: 1, revision, workspace: "clean", sha256: "b".repeat(64), seconds: 1 };
  const summary = {
    binding,
    version: "1.0",
    recordedAt,
    caught: 1,
    missed: 1,
    timeout: 0,
    unviable: 0,
    unreliable: 0,
    untested: 0,
    budgetSkipped: 0,
    notMutated: 0,
    survivors: ["one"],
    files: ["test.ts"],
  };
  const record = { ...input, triangle: { ...input.triangle, revision }, mutation: summary };
  expect(valid(record)).toBeFalsy();
  const mutation = { ...summary, tool: "Example" };
  expect(valid({ ...record, mutation })).toBeTruthy();
  expect(valid({ ...input, mutation })).toBeFalsy();
  expect(valid({ ...record, mutation: { ...mutation, missed: 0 } })).toBeFalsy();
}

it(
  "requires named portable mutation results bound to the same revision when supplied",
  mutationBinding,
);
