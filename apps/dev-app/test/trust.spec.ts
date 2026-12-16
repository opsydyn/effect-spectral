import { expect, test } from "@playwright/test";
import { Effect, Option, Schema } from "effect";

import { verifyBinding } from "../src/evidence.js";
import { compareRuns, gates } from "../src/trust/policy.js";
import { decodeBaseline, evaluate, type Evidence } from "../src/trust/report.js";

const revision = "a".repeat(40);
const mutation = { caught: 10, missed: 0 };

const model = {
  name: "Connection",
  outcome: "passed",
  lifecycle: {
    states: { covered: 3, total: 3 },
    transitions: { covered: 8, total: 8 },
    transitionPairs: { covered: 12, total: 12 },
  },
} as const;

const policy = { minimumMutationPercent: 90, maximumMutationDrop: 0, maximumCoverageDrop: 0 };
const baseline = { revision, models: [model], mutation };

test("blocks PR coverage and mutation regressions against the exact main revision", () => {
  const next = {
    models: [{ ...model, lifecycle: { ...model.lifecycle, states: { covered: 4, total: 5 } } }],
    mutation: { caught: 9, missed: 1 },
  };
  expect(compareRuns(next, baseline, revision, policy)).toEqual([
    "Connection · states 3/3 → 4/5",
    "Mutation effectiveness 10/10 → 9/10",
  ]);
});

function missing() {
  const other = "b".repeat(40);
  expect(compareRuns(baseline, undefined, revision, policy)).toEqual(["Main baseline unavailable"]);
  expect(compareRuns(baseline, baseline, other, policy)).toEqual([
    "Main baseline revision mismatch",
  ]);
  expect(compareRuns({ ...baseline, models: [] }, baseline, revision, policy)).toEqual([
    "Connection missing or duplicated",
  ]);
  expect(gates({ ...baseline, models: [{ ...model, outcome: "skipped" }] }, policy)).toEqual([
    "Connection failed, skipped or incomplete",
  ]);
  expect(gates({ ...baseline, mutation: { caught: 0, missed: 0 } }, policy)).toEqual([
    "Mutation evidence missing or below minimum",
  ]);
}

test("blocks absent or unrelated baselines, missing models and skipped evidence", missing);

function threshold() {
  const input = {
    models: [{ ...model, lifecycle: { ...model.lifecycle, states: { covered: 4, total: 5 } } }],
    mutation: { caught: 9, missed: 1 },
  };
  expect(
    compareRuns(input, baseline, revision, {
      ...policy,
      maximumMutationDrop: 10,
      maximumCoverageDrop: 20,
    }),
  ).toEqual([]);
  expect(gates(input, policy)).toEqual([]);
  expect(gates(input, { ...policy, minimumMutationPercent: 91 })).toEqual([
    "Mutation evidence missing or below minimum",
  ]);
}

test("applies inclusive thresholds in percentage points", threshold);

async function binding() {
  const text = `{"schemaVersion":2,"tool":"mutant.cafe","toolVersion":"0.2.0","selected":0,"run":0,"budgetSkipped":0,"results":[],"notMutated":[]}`;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const hash = Buffer.from(bytes).toString("hex");
  const metadata = `{"version":1,"revision":"${revision}","workspace":"clean","seconds":12,"sha256":"${hash}"}`;
  const verify = Effect.fnUntraced(verifyBinding);
  const original = await Effect.runPromise(verify(text, metadata, 0));
  expect(original.binding).toMatchObject({ sha256: hash, revision });
  const changed = verify(text + " ", metadata, 0).pipe(Effect.option);
  expect(Option.isNone(await Effect.runPromise(changed))).toBeTruthy();
}

test("binds the mutation bytes to their manifest before associating a revision", binding);

const recordedAt = new Date(0).toISOString();

const provenance = {
  revision,
  workspace: "clean",
  task: "effect-spectral:test-model",
  moon: "2.6.10",
  vitest: "5.1.2",
  xstate: "6.0.0-beta.12",
  xstateTest: "2.0.0-beta.7",
  passed: 1,
  failed: 0,
  skipped: 0,
} as const;

const bound = {
  ...mutation,
  recordedAt,
  version: "0.2.0",
  files: ["runtime-history.ts", "runtime-review.ts"],
  timeout: 0,
  unreliable: 0,
  untested: 0,
  unviable: 2,
  notMutated: 17,
  budgetSkipped: 0,
  survivors: [],
  binding: { version: 1, revision, workspace: "clean", seconds: 42, sha256: "b".repeat(64) },
} as const;

const suite = {
  passed: 1,
  failed: 0,
  skipped: 0,
  durationMs: 10,
  complete: true,
  failures: [],
  traces: [],
  campaigns: [{ seed: 42, numRuns: 10, name: "test", status: "passed" }],
};

const traces = Array.from({ length: 24 }, (_, index) => ({
  seed: 1201 + index,
  picks: [index % 2],
  events: ["read"],
  snapshots: ["ready"],
  cancelled: true,
  retained: true,
  stable: true,
  starts: 3,
  loads: 3,
  status: "passed",
}));

const current = {
  revision,
  ci: true,
  workspace: "clean",
  started: Date.parse(recordedAt),
  checksPassed: true,
  baseline: revision,
  policy,
  suites: {
    simulation: { ...suite, passed: 24, traces },
    examples: suite,
    properties: suite,
    modelSuite: suite,
    dashboard: suite,
    compatibility: suite,
  },
  runtime: {
    version: 1,
    checks: [{ ...model, provenance, source: "Moon", recordedAt }],
    mutation: bound,
  },
} as const satisfies Evidence;

async function compareEvidence() {
  const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
  const json = encode({ version: 1, ...current, gate: { passed: true } });
  const prior = await Effect.runPromise(decodeBaseline(json));
  expect(evaluate(current, prior).gate).toEqual({ passed: true, reasons: [] });
  const wrong = { ...bound, binding: { ...bound.binding, revision: "d".repeat(40) } };
  const next = { ...current, runtime: { ...current.runtime, mutation: wrong } };
  expect(evaluate(next, prior).gate.reasons).toEqual(["Missing or mismatched mutation revision"]);
  expect(evaluate({ ...current, started: current.started + 1 }, prior).gate.reasons).toEqual([
    "Stale or missing run evidence",
  ]);
  expect(evaluate({ ...current, workspace: "dirty" }, prior).gate.reasons).toEqual([
    "CI checkout is not clean",
  ]);
  const empty = { ...current.suites, simulation: suite };
  expect(evaluate({ ...current, suites: empty }, prior).gate.reasons).toContain(
    "Incomplete Tear schedules",
  );
  expect(evaluate(current).gate.reasons).toEqual(["Main baseline unavailable"]);
}

test("requires fresh checks, matching mutation revisions and clean CI evidence", compareEvidence);
