import { Effect, Schema } from "effect";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

const profile = {
  version: 1,
  id: "orders",
  subject: "Orders",
  required: [{ name: "price", discipline: "specify", minimumRuns: 100 }],
};

const recordedAt = "2026-12-16T00:00:00Z" as const;

const check = {
  name: "price",
  source: "property",
  discipline: "specify",
  outcome: "passed",
  recordedAt,
  replay: { seed: 3, runs: 100 },
};

const candidate = {
  version: 1,
  triangle: { subject: "Orders", recordedAt, revision: "a".repeat(40) },
  checks: [check],
};

const baseline = { ...candidate, triangle: { ...candidate.triangle, revision: "b".repeat(40) } };

async function evaluate(input: unknown) {
  const gate = HttpApiSpectral.evaluateService(input);
  return await Effect.runPromise(gate);
}

async function contracts() {
  expect(await evaluate({ profile, candidate })).toMatchObject({ passed: true, id: "orders" });
  const weaker = { ...candidate, checks: [{ ...check, replay: { seed: 3, runs: 99 } }] };
  expect(await evaluate({ profile, candidate: weaker, baseline })).toMatchObject({ passed: false });
  expect(await evaluate({ profile, candidate: "missing" })).toMatchObject({ passed: false });
  expect(await evaluate({ profile, candidate, baseline: candidate })).toMatchObject({
    passed: false,
  });
  expect(
    await evaluate({ profile, candidate: { ...candidate, checks: [check, check] } }),
  ).toMatchObject({ passed: false });
}

it("enforces the service contract independently of its producer", contracts);

function measured(record: typeof candidate, caught: number) {
  const binding = {
    version: 1,
    revision: record.triangle.revision,
    workspace: "clean",
    seconds: 1,
    sha256: "e".repeat(64),
  };
  const mutation = {
    binding,
    tool: "Tool",
    version: "1",
    recordedAt,
    caught,
    missed: 100 - caught,
    files: ["main.ts"],
    survivors: [],
    unviable: 0,
    timeout: 0,
    unreliable: 0,
    budgetSkipped: 0,
    notMutated: 0,
    untested: 0,
  };
  return { ...record, mutation };
}

async function thresholds() {
  const policy = {
    ...profile,
    requireBaseline: true,
    mutation: { minimumPercent: 90, maximumDrop: 5 },
  };
  const input = { profile: policy, baseline: measured(baseline, 95) };
  const current = measured(candidate, 90);
  expect(await evaluate({ ...input, candidate: current })).toMatchObject({ passed: true });
  const below = await evaluate({ ...input, candidate: measured(candidate, 89) });
  expect(below.reasons).toEqual([
    "Below minimum mutation percentage",
    "Mutation effectiveness dropped",
  ]);
  expect(await evaluate({ profile: policy, candidate: current })).toMatchObject({ passed: false });
  const incomplete = { ...current, mutation: { ...current.mutation, timeout: 1 } };
  expect(await evaluate({ ...input, candidate: incomplete })).toMatchObject({ passed: false });
}

it("enforces inclusive percentage and percentage-point boundaries", thresholds);

function strict() {
  const valid = Schema.is(HttpApiSpectral.ServiceProfile);
  expect(valid({ ...profile, required: [] })).toBeFalsy();
  expect(valid({ ...profile, required: [...profile.required, ...profile.required] })).toBeFalsy();
  const accepts = Schema.is(HttpApiSpectral.RuntimeEvidence);
  const service = { profile, candidate };
  expect(accepts({ version: 1, checks: [], services: [service, service] })).toBeFalsy();
}

it("rejects empty or duplicate requirements and duplicate service ids", strict);
