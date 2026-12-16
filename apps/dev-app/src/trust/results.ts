import { Option, Schema } from "effect";

const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const campaign = Schema.Struct({ seed: Schema.Int, numRuns: count });

const simulation = Schema.Struct({
  seed: count,
  picks: Schema.Array(count).check(Schema.isMinLength(1), Schema.isMaxLength(2048)),
  events: Schema.Array(Schema.String),
  snapshots: Schema.Array(Schema.String),
  cancelled: Schema.Boolean,
  stable: Schema.Boolean,
  retained: Schema.Boolean,
  starts: count,
  loads: count,
});

const assertion = Schema.Struct({
  fullName: Schema.String,
  status: Schema.String,
  meta: Schema.Struct({
    campaign: Schema.optionalKey(campaign),
    simulation: Schema.optionalKey(simulation),
  }),
});

const suite = Schema.Struct({ endTime: Schema.Number, assertionResults: Schema.Array(assertion) });

const vitest = Schema.Struct({
  numTotalTests: count,
  numPassedTests: count,
  numFailedTests: count,
  success: Schema.Boolean,
  startTime: Schema.Number,
  testResults: Schema.Array(suite),
});

const playwright = Schema.Struct({
  stats: Schema.Struct({
    duration: Schema.Number,
    expected: count,
    unexpected: count,
    skipped: count,
    flaky: count,
  }),
  errors: Schema.Array(Schema.Unknown),
});

export const readVitest = Schema.decodeUnknownEffect(Schema.fromJsonString(vitest));
export const readBrowser = Schema.decodeUnknownEffect(Schema.fromJsonString(playwright));
const failed = Schema.is(Schema.Literal("failed"));

export function unit(report: typeof vitest.Type) {
  const tests = report.testResults.flatMap((s) => s.assertionResults);
  const campaigns = tests.flatMap(
    (t) => (t.meta.campaign && [{ name: t.fullName, status: t.status, ...t.meta.campaign }]) || [],
  );
  const traces = tests.flatMap(
    (t) => (t.meta.simulation && [{ ...t.meta.simulation, status: t.status }]) || [],
  );
  const failures = tests.filter((t) => failed(t.status)).map((t) => t.fullName);
  const end = Math.max(report.startTime, ...report.testResults.map((s) => s.endTime));
  const complete =
    report.success &&
    report.numTotalTests === tests.length &&
    report.numPassedTests === tests.length;
  return {
    passed: report.numPassedTests,
    failed: report.numFailedTests,
    skipped: report.numTotalTests - report.numPassedTests - report.numFailedTests,
    durationMs: end - report.startTime,
    failures,
    campaigns,
    traces,
    complete,
  };
}

export function browser(report: typeof playwright.Type) {
  const { duration, expected, unexpected, skipped, flaky } = report.stats;
  const complete = report.errors.length + unexpected + skipped + flaky === 0;
  return { durationMs: duration, passed: expected, failed: unexpected, skipped, flaky, complete };
}

type Trial = ReturnType<typeof unit>["traces"][number];
const passed = Schema.is(Schema.Literal("passed"));

function exercised(trial: Trial) {
  return (
    passed(trial.status) &&
    trial.cancelled &&
    trial.retained &&
    trial.stable &&
    trial.starts === 3 &&
    trial.loads === 3
  );
}

export function campaignComplete(traces: readonly Trial[]) {
  const seeds = new Set(traces.map((t) => t.seed));
  const paths = new Set(traces.map((t) => t.picks.join(",")));
  const planned = Array.from({ length: 24 }, (_, i) => 1201 + i);
  return (
    traces.length === planned.length &&
    planned.every((seed) => seeds.has(seed)) &&
    paths.size > 1 &&
    traces.every(exercised)
  );
}

function summary(result: ReturnType<typeof unit>) {
  const complete = result.complete && campaignComplete(result.traces);
  return (complete && result.traces.length + " schedules replayed") || "failed or incomplete";
}

export function attack(result: ReturnType<typeof unit> | null) {
  const state = Option.match(Option.fromNullishOr(result), {
    onNone: () => "unavailable",
    onSome: summary,
  });
  return {
    simulation: "Tear · " + state,
    exploration: "Bombadil · separate trial",
    traces: result?.traces ?? [],
    results: result && {
      passed: result.passed,
      failed: result.failed,
      failures: result.failures,
      durationMs: result.durationMs,
    },
  };
}
