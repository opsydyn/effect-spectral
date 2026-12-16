import { HttpApiSpectral, type RuntimeEvidence } from "@opsydyn/effect-spectral";
import { Option, Schema } from "effect";

import { compareRuns, gates, type thresholds } from "./policy.js";
import { type browser, campaignComplete, type unit } from "./results.js";

type Policy = typeof thresholds.Type;
type Tests = ReturnType<typeof unit> | ReturnType<typeof browser>;

export type Evidence = {
  readonly revision: string;
  readonly workspace: string;
  readonly started: number;
  readonly ci: boolean;
  readonly checksPassed: boolean;
  readonly baseline: string;
  readonly policy: Policy;
  readonly runtime: RuntimeEvidence;
  readonly suites: Readonly<Record<string, Tests | null>>;
};

const clean = Schema.is(Schema.Literal("clean"));

const baselineSchema = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/)),
  ci: Schema.Literal(true),
  checksPassed: Schema.Literal(true),
  workspace: Schema.Literal("clean"),
  gate: Schema.Struct({ passed: Schema.Literal(true) }),
  runtime: HttpApiSpectral.RuntimeEvidence,
});

export const decodeBaseline = Schema.decodeUnknownEffect(Schema.fromJsonString(baselineSchema));
type Baseline = typeof baselineSchema.Type;

function issue(ok: boolean, reason: string) {
  return (ok && []) || [reason];
}

function coordinates(runtime: RuntimeEvidence) {
  return runtime.checks.map((check) => check.provenance);
}

function pristineTree(runtime: RuntimeEvidence) {
  return (
    clean(runtime.mutation?.binding?.workspace) &&
    coordinates(runtime).every((p) => clean(p?.workspace))
  );
}

function ownership(
  runtime: RuntimeEvidence,
  revision: string,
  { strict }: { readonly strict: boolean },
) {
  const same = runtime.checks.every((c) => c.provenance?.revision === revision);
  const binding = runtime.mutation?.binding;
  const pristine = pristineTree(runtime);
  return [
    ...issue(same, "Model revision mismatch"),
    ...issue(binding?.revision === revision, "Missing or mismatched mutation revision"),
    ...issue(!strict || pristine, "Dirty or unknown workspace in CI evidence"),
  ];
}

function values(runtime: RuntimeEvidence) {
  return { models: runtime.checks, mutation: runtime.mutation ?? { caught: 0, missed: 0 } };
}

function scope(runtime: RuntimeEvidence) {
  const m = runtime.mutation;
  return [m?.version, ...(m?.files ?? []).toSorted()].join(",");
}

function comparable(base: Baseline, current: Evidence) {
  const prior = values(base.runtime);
  const problems = gates(prior, { ...current.policy, minimumMutationPercent: 0 });
  const complete = problems.length + execution(base.runtime.mutation).length === 0;
  return [
    ...issue(complete, "Incomplete main baseline"),
    ...ownership(base.runtime, base.revision, { strict: true }),
    ...issue(
      scope(base.runtime) === scope(current.runtime),
      "Different mutation tool or target files",
    ),
  ];
}

function compare(input: Evidence, base?: Baseline) {
  const prior = base && { ...values(base.runtime), revision: base.revision };
  const changes = compareRuns(values(input.runtime), prior, input.baseline, input.policy);
  return [...changes, ...((base && comparable(base, input)) || [])];
}

function suiteIssues([name, test]: [string, Tests | null]) {
  const ok = test?.complete && test.passed > 0;
  return issue(Boolean(ok), name + " missing, failed or incomplete");
}

function measurements(input: Evidence) {
  const fresh = input.runtime.checks.every((c) => Date.parse(c.recordedAt) >= input.started);
  const mutation = input.runtime.mutation;
  const time = Date.parse(mutation?.recordedAt ?? "");
  const current = fresh && time >= input.started;
  return [...issue(current, "Stale or missing run evidence"), ...execution(mutation)];
}

function execution(mutation: RuntimeEvidence["mutation"]) {
  const gaps =
    mutation && mutation.timeout + mutation.unreliable + mutation.untested + mutation.budgetSkipped;
  return [...issue(gaps === 0, "Incomplete mutation execution")];
}

const required = [
  "simulation",
  "examples",
  "properties",
  "modelSuite",
  "dashboard",
  "compatibility",
];

export const targets = ["runtime-history.ts", "runtime-review.ts"];

function hasCampaigns(test: Tests | null | undefined) {
  return Boolean(test && "campaigns" in test && test.campaigns.some((c) => c.numRuns > 0));
}

function simulated(test: Tests | null | undefined) {
  return Boolean(test && "traces" in test && campaignComplete(test.traces));
}

function integrity(input: Evidence) {
  return [
    ...issue(input.checksPassed, "Workspace checks or mutation runner failed"),
    ...issue(!input.ci || clean(input.workspace), "CI checkout is not clean"),
    ...measurements(input),
    ...ownership(input.runtime, input.revision, { strict: input.ci }),
    ...required
      .map((name): [string, Tests | null] => [name, input.suites[name] ?? null])
      .flatMap(suiteIssues),
    ...issue(simulated(input.suites.simulation), "Incomplete Tear schedules"),
    ...issue(hasCampaigns(input.suites.properties), "Missing property campaigns"),
    ...issue(
      input.runtime.mutation?.files.toSorted().join(",") === targets.join(","),
      "Unexpected mutation scope",
    ),
  ];
}

export function evaluate(input: Evidence, base?: Baseline) {
  const result = values(input.runtime);
  const comparison = Option.match(Option.liftPredicate(input.baseline, Boolean), {
    onNone: () => [],
    onSome: () => compare(input, base),
  });
  const reasons = [...integrity(input), ...gates(result, input.policy), ...comparison];
  const denominator = result.mutation.caught + result.mutation.missed;
  const percent = Option.match(
    Option.liftPredicate(denominator, (n) => n > 0),
    { onNone: () => null, onSome: (n) => Math.floor((result.mutation.caught * 1000) / n) / 10 },
  );
  return {
    gate: { passed: reasons.length === 0, reasons },
    comparison: {
      expected: input.baseline || null,
      actual: base?.revision ?? null,
      changes: comparison,
    },
    effectiveness: { caught: result.mutation.caught, denominator, percent },
  };
}
