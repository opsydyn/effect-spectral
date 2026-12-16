import { DateTime, Effect, Match, Option, Schema } from "effect";

import { assessEntry, consolidate } from "./registry-gate.js";
import { hours, registryDetails, registryStatus } from "./registry.js";
import { review } from "./runtime-review.js";
import { decideService, serviceProfile } from "./services.js";

const label = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(256));

const count = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER),
);

const measure = Schema.Struct({ covered: count, total: count }).check(
  Schema.makeFilter(({ covered, total }) => covered <= total),
);

const lifecycle = Schema.Struct({
  states: measure,
  transitions: measure,
  transitionPairs: Schema.optionalKey(measure),
});

const trace = Schema.Struct({
  reason: label,
  events: Schema.Array(label).check(Schema.isMaxLength(64)),
  index: Schema.optionalKey(count),
  expected: Schema.optionalKey(label),
  observed: Schema.optionalKey(label),
});

const replay = Schema.Struct({
  command: Schema.optionalKey(label),
  seed: Schema.optionalKey(Schema.Int),
  path: Schema.optionalKey(label),
  replayPath: Schema.optionalKey(label),
  runs: Schema.optionalKey(count),
}).check(Schema.makeFilter(({ command, seed }) => command !== undefined || seed !== undefined));

function validDate(value: string) {
  const date = DateTime.make(value);
  return Option.isSome(date) && DateTime.formatIsoDateUtc(date.value) === value.slice(0, 10);
}

const recordedAt = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/),
  Schema.makeFilter(validDate),
);

const revision = Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64}|unknown)$/));

const provenance = Schema.Struct({
  task: label,
  revision,
  workspace: Schema.Literals(["clean", "dirty", "unknown"]),
  moon: label,
  vitest: label,
  xstate: label,
  xstateTest: label,
  passed: count,
  failed: count,
  skipped: count,
});

const common = {
  provenance: Schema.optionalKey(provenance),
  name: label,
  source: label,
  recordedAt,
  lifecycle: Schema.optionalKey(lifecycle),
  replay: Schema.optionalKey(replay),
};

const discipline = Schema.Literals(["specify", "verify", "attack"]);
const normal = { outcome: Schema.Literals(["passed", "skipped"]), note: Schema.optionalKey(label) };
const traced = { outcome: Schema.Literals(["failed", "detected"]), trace };
const fields = { ...common, discipline: Schema.optionalKey(discipline) };

const check = Schema.Union([
  Schema.Struct({ ...fields, ...normal }),
  Schema.Struct({ ...fields, ...traced }),
]);

const observation = Schema.Union([
  Schema.Struct({ ...common, discipline, ...normal }),
  Schema.Struct({ ...common, discipline, ...traced }),
]);

const binding = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),
  workspace: Schema.Literals(["clean", "dirty"]),
  sha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  seconds: count,
});

const counts = {
  binding: Schema.optionalKey(binding),
  version: label,
  recordedAt,
  caught: count,
  missed: count,
  timeout: count,
  unviable: count,
  unreliable: count,
  untested: count,
  budgetSkipped: count,
  notMutated: count,
  survivors: Schema.Array(label).check(Schema.isMaxLength(20)),
  files: Schema.Array(label).check(Schema.isMaxLength(20)),
};

function consistent(m: typeof summary.Type) {
  return m.survivors.length <= m.missed && Number.isSafeInteger(m.caught + m.missed);
}

const summary = Schema.Struct({ ...counts, tool: Schema.optionalKey(label) });
const mutation = summary.check(Schema.makeFilter(consistent));

const namedMutation = Schema.Struct({ ...counts, tool: label }).check(
  Schema.makeFilter(consistent),
);

const triangle = Schema.Struct({ subject: label, revision, recordedAt });

const portable = Schema.Struct({
  version: Schema.Literal(1),
  triangle,
  checks: Schema.Array(observation).check(Schema.isMaxLength(100)),
  mutation: Schema.optionalKey(namedMutation),
});

function aligned(value: typeof portable.Type) {
  const sha = value.triangle.revision;
  const binding = value.mutation?.binding;
  const checks = value.checks.every((c) => !c.provenance || c.provenance.revision === sha);
  return checks && (!binding || binding.revision === sha);
}

export const triangleEvidence = portable.check(Schema.makeFilter(aligned));
export type TriangleEvidence = typeof triangleEvidence.Type;
const isPortable = Schema.is(triangleEvidence);
const prior = Schema.Struct({ checks: Schema.Array(check).check(Schema.isMaxLength(100)) });
const runs = Schema.Array(prior).check(Schema.isMaxLength(5));

const suite = {
  passed: count,
  failed: count,
  skipped: count,
  complete: Schema.Boolean,
};

const tests = Schema.NullOr(Schema.Struct(suite));
const campaign = Schema.Struct({ name: label, seed: Schema.Int, numRuns: count, status: label });

const properties = Schema.NullOr(
  Schema.Struct({ ...suite, campaigns: Schema.Array(campaign).check(Schema.isMaxLength(100)) }),
);

const recordedModel = Schema.Struct({
  name: label,
  outcome: Schema.Literals(["passed", "failed", "skipped", "detected"]),
  lifecycle: Schema.optionalKey(lifecycle),
  trace: Schema.optionalKey(trace),
  replay: Schema.optionalKey(
    Schema.Struct({
      seed: Schema.optionalKey(Schema.Int),
      runs: Schema.optionalKey(count),
      path: Schema.optionalKey(label),
      replayPath: Schema.optionalKey(label),
    }),
  ),
});

const reason = Schema.String.check(Schema.isMaxLength(512));
const messages = Schema.Array(reason).check(Schema.isMaxLength(400));
const percent = count.check(Schema.isLessThanOrEqualTo(100));
const commit = Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/));
const base = Schema.NullOr(commit);

const gate = Schema.Struct({ passed: Schema.Boolean, reasons: messages }).check(
  Schema.makeFilter((g) => g.passed === (g.reasons.length === 0)),
);

const schedule = Schema.Struct({
  seed: count,
  status: label,
  events: Schema.Array(label).check(Schema.isMaxLength(32)),
  snapshots: Schema.Array(label).check(Schema.isMaxLength(32)),
});

const schedules = Schema.Array(schedule).check(Schema.isMaxLength(100));

export const trustReport = Schema.Struct({
  version: Schema.Literal(1),
  revision,
  workspace: Schema.Literals(["dirty", "clean"]),
  ci: Schema.Boolean,
  generatedAt: recordedAt,
  durationMs: count,
  gate,
  comparison: Schema.Struct({ expected: base, actual: base, changes: messages }),
  policy: Schema.Struct({
    minimumMutationPercent: percent,
    maximumCoverageDrop: percent,
    maximumMutationDrop: percent,
  }),
  specify: Schema.Struct({ properties, modelSuite: tests }),
  verify: Schema.Struct({ examples: tests, dashboard: tests, compatibility: tests }),
  attack: Schema.Struct({
    simulation: label,
    exploration: label,
    traces: Schema.optionalKey(schedules),
  }),
  mutate: Schema.Struct({
    outcomes: Schema.NullOr(mutation),
    scope: Schema.Array(label).check(Schema.isMaxLength(20)),
  }),
  runtime: Schema.Struct({
    version: Schema.Literal(1),
    checks: Schema.Array(recordedModel).check(Schema.isMaxLength(100)),
  }),
  gaps: messages,
}).check(
  Schema.makeFilter(
    (r) =>
      !r.gate.passed ||
      (r.comparison.expected === r.comparison.actual && r.comparison.changes.length === 0),
  ),
);

const explorationResult = Schema.Struct({
  version: Schema.Literal(1),
  tool: Schema.Literal("0.8.1"),
  recordedAt,
  revision: commit,
  workspace: Schema.Literals(["clean", "dirty"]),
  source: Schema.Literals(["nightly", "manual", "local"]),
  status: Schema.Literals(["passed", "violated", "incomplete"]),
  property: Schema.Literals([
    "",
    "available",
    "refreshProgress",
    "noUnhandledPromiseRejections",
    "noUncaughtExceptions",
  ]),
  actions: count,
  replayActions: Schema.NullOr(count),
});

const violatedStatus = Schema.is(Schema.Literal("violated"));
const passedStatus = Schema.is(Schema.Literal("passed"));

function coherent(run: typeof explorationResult.Type) {
  const violated = violatedStatus(run.status);
  const consistent = violated === Boolean(run.property);
  const replay = run.replayActions === null || (violated && run.replayActions > 0);
  return consistent && replay && (!passedStatus(run.status) || run.actions >= 2);
}

export const exploration = explorationResult.check(Schema.makeFilter(coherent));
const survivorId = Schema.String.check(Schema.isPattern(/^[a-f0-9]{24}$/));

const consumerSample = Schema.Struct({
  revision: commit,
  seed: Schema.Int,
  runs: count.check(Schema.isGreaterThan(0)),
  version: label,
  caught: count,
  missed: count,
  unviable: count,
  survivors: Schema.Array(survivorId).check(Schema.isMaxLength(20)),
}).check(
  Schema.makeFilter(
    (s) =>
      s.survivors.length === Math.min(20, s.missed) &&
      new Set(s.survivors).size === s.survivors.length &&
      Number.isSafeInteger(s.caught + s.missed),
  ),
);

const comparison = Schema.Struct({
  version: Schema.Literal(1),
  profile: Schema.Literal("postcodes"),
  recordedAt,
  harness: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  before: consumerSample,
  after: consumerSample,
  passed: Schema.Boolean,
  reasons: Schema.Array(label).check(Schema.isMaxLength(20)),
});

function maintained(a: typeof consumerSample.Type, b: typeof consumerSample.Type) {
  const prior = a.caught + a.missed;
  const next = b.caught + b.missed;
  const measured = prior > 0 && next >= prior;
  const losses = b.missed > a.missed || b.unviable > a.unviable;
  return measured && !losses;
}

function consistentComparison({ before, after, passed, reasons }: typeof comparison.Type) {
  const same = before.seed === after.seed && before.version === after.version;
  const clear = same && after.runs >= before.runs && maintained(before, after);
  const coherent = passed === clear && passed === (reasons.length === 0);
  return before.revision !== after.revision && coherent;
}

export const consumerComparison = comparison.check(Schema.makeFilter(consistentComparison));
const input = Schema.Union([triangleEvidence, Schema.Literals(["missing", "invalid"])]);

const serviceInput = Schema.Struct({
  profile: serviceProfile,
  candidate: input,
  baseline: Schema.optionalKey(input),
});

const decodeService = Schema.decodeUnknownEffect(serviceInput, { onExcessProperty: "error" });

export function evaluateService(value: unknown) {
  return decodeService(value).pipe(Effect.map(decideService));
}

const registered = Schema.Struct({
  ...serviceInput.fields,
  maxAgeHours: Schema.optionalKey(hours),
  requireFresh: Schema.optionalKey(Schema.Boolean),
});

const services = Schema.Array(registered).check(
  Schema.isMaxLength(20),
  Schema.makeFilter((items) => new Set(items.map((item) => item.profile.id)).size === items.length),
);

const registryInput = Schema.Struct({
  services,
  registry: Schema.optionalKey(registryDetails),
}).check(
  Schema.makeFilter((input) => {
    const ids = [
      ...input.services.map((v) => v.profile.id),
      ...(input.registry?.invalidProfiles ?? []),
    ];
    return ids.length <= 20 && new Set(ids).size === ids.length;
  }),
);

const strictRegistry = Schema.decodeUnknownEffect(registryInput, { onExcessProperty: "error" });

function* evaluateAll(input: unknown) {
  const value = yield* strictRegistry(input);
  const now = yield* DateTime.now;
  return consolidate(value.services, value.registry?.invalidProfiles ?? [], now);
}

export const evaluateRegistry = Effect.fnUntraced(evaluateAll);

const envelope = Schema.Struct({
  services: Schema.optionalKey(services),
  registry: Schema.optionalKey(registryStatus),
  consumer: Schema.optionalKey(
    Schema.Union([consumerComparison, Schema.Literals(["missing", "invalid"])]),
  ),
  triangle: Schema.optionalKey(triangle),
  exploration: Schema.optionalKey(
    Schema.Union([exploration, Schema.Literals(["missing", "invalid"])]),
  ),
  trust: Schema.optionalKey(Schema.Union([trustReport, Schema.Literals(["missing", "invalid"])])),
  history: Schema.optionalKey(runs),
  head: Schema.optionalKey(revision),
  mutation: Schema.optionalKey(mutation),
  version: Schema.Literal(1),
  checks: Schema.Array(check).check(Schema.isMaxLength(100)),
});

function coherentEnvelope(value: typeof envelope.Type) {
  return Match.value(value.triangle).pipe(
    Match.when(undefined, () => value.checks.every((c) => !c.discipline)),
    Match.orElse(() => !value.trust && isPortable(value)),
  );
}

export const runtimeSchema = envelope.check(Schema.makeFilter(coherentEnvelope));
export type RuntimeEvidence = typeof runtimeSchema.Type;
export type EvidenceSource = ReturnType<typeof Effect.fromResult<unknown, unknown>>;

function age(item: RuntimeEvidence["checks"][number], now: number) {
  const elapsed = item.provenance && now - Date.parse(item.recordedAt);
  return Match.value(elapsed).pipe(
    Match.when(undefined, () => "unknown" as const),
    Match.when(
      (ms) => ms < 0,
      () => "future" as const,
    ),
    Match.when(
      (ms) => ms >= 86_400_000,
      () => "stale" as const,
    ),
    Match.orElse(() => "fresh" as const),
  );
}

export type RuntimeSnapshot = {
  readonly serviceGates?: readonly ReturnType<typeof assessEntry>[];
  readonly review?: ReturnType<typeof review>;
  readonly freshness?: ReadonlyArray<ReturnType<typeof age>>;
  readonly assessedAt?: string;
  readonly state: "ready" | "invalid" | "unavailable";
  readonly evidence: RuntimeEvidence | null;
};

const decode = Schema.decodeUnknownOption(runtimeSchema, { onExcessProperty: "error" });

export function readRuntime(source: EvidenceSource | undefined, previous?: RuntimeSnapshot) {
  const evidence = previous?.evidence ?? null;
  const retained = previous?.serviceGates && {
    serviceGates: previous.serviceGates,
    ...(previous.assessedAt && { assessedAt: previous.assessedAt }),
  };
  const unavailable = () => ({ runtime: { state: "unavailable" as const, evidence, ...retained } });
  const invalid = () => ({ runtime: { state: "invalid" as const, evidence, ...retained } });

  function inspect(input: unknown, now: DateTime.Utc) {
    function ready(current: RuntimeEvidence) {
      const assessment = current.checks.some((item) => item.provenance) && {
        assessedAt: DateTime.formatIso(now),
        freshness: current.checks.map((item) => age(item, DateTime.toEpochMillis(now))),
      };
      const gates = current.services && {
        assessedAt: DateTime.formatIso(now),
        serviceGates: current.services.map((entry) => assessEntry(entry, now)),
      };
      const comparison = (current.history || current.head) && { review: review(current) };
      return {
        runtime: {
          state: "ready" as const,
          evidence: current,
          ...assessment,
          ...comparison,
          ...gates,
        },
      };
    }

    return Option.match(decode(input), { onNone: invalid, onSome: ready });
  }

  function* assess(input: unknown) {
    const now = yield* DateTime.now;
    return inspect(input, now);
  }

  const evaluate = Effect.fnUntraced(assess);
  const failed = Effect.succeed(unavailable());

  function load(run: EvidenceSource) {
    return run.pipe(
      Effect.timeout(5000),
      Effect.flatMap(evaluate),
      Effect.catchCause(() => failed),
    );
  }

  return Option.match(Option.fromUndefinedOr(source), {
    onNone: () => Effect.succeed({}),
    onSome: load,
  });
}
