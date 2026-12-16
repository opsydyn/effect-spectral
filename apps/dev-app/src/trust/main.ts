import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Config, DateTime, Effect, Option, Schema } from "effect";

import library from "../../../../packages/effect-spectral/package.json" with { type: "json" };
import app from "../../package.json" with { type: "json" };
import { boundMutation, revision } from "../evidence.js";
import { thresholds } from "./policy.js";
import { decodeBaseline, evaluate, type Evidence, targets } from "./report.js";
import { attack, browser, readBrowser, readVitest, unit } from "./results.js";

const decodeModel = Schema.decodeUnknownEffect(
  Schema.fromJsonString(HttpApiSpectral.RuntimeEvidence),
  { onExcessProperty: "error" },
);

const decodePolicy = Schema.decodeUnknownEffect(Schema.fromJsonString(thresholds), {
  onExcessProperty: "error",
});

const encode = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const limit = 16 * 1024 * 1024;
const size = Schema.Number.check(Schema.isLessThanOrEqualTo(limit));
const validateSize = Schema.decodeUnknownEffect(size);

function* read(path: string, start = 0) {
  const file = Bun.file(path);
  yield* validateSize(file.size);
  const fresh = Schema.Number.check(Schema.isGreaterThanOrEqualTo(start));
  yield* Schema.decodeUnknownEffect(fresh)(file.lastModified);
  return yield* Effect.tryPromise(() => file.slice(0, limit).text());
}

function* vitest(name: string, start: number) {
  const text = yield* read("reports/inputs/" + name + ".json", start);
  const result = yield* readVitest(text);
  return unit(result);
}

function* playwright(name: string, start: number) {
  const text = yield* read("reports/inputs/" + name + ".json", start);
  const result = yield* readBrowser(text);
  return browser(result);
}

function* runtime(start: number) {
  const text = yield* read("reports/runtime.json", start);
  const model = yield* decodeModel(text);
  return model.checks;
}

function* baseline() {
  const text = yield* read("reports/main/triangle.json");
  return yield* decodeBaseline(text);
}

const models = Effect.fnUntraced(runtime, Effect.option);
const examples = Effect.fnUntraced(vitest, Effect.option, Effect.map(Option.getOrNull));
const browsers = Effect.fnUntraced(playwright, Effect.option, Effect.map(Option.getOrNull));
const mutation = Effect.fnUntraced(boundMutation, Effect.option);
const reference = Effect.fnUntraced(baseline, Effect.option);

function* collect(start: number) {
  const tests = yield* examples("examples", start);
  const simulation = yield* examples("simulation", start);
  const modelSuite = yield* examples("model", start);
  const properties = yield* examples("properties", start);
  const dashboard = yield* browsers("dev-app", start);
  const compatibility = yield* browsers("compat-api", start);
  const suite = yield* models(start);
  const checks = Option.getOrElse(suite, () => []);
  const score = yield* mutation().pipe(
    Effect.map(Option.filter((m) => Date.parse(m.recordedAt) >= start)),
  );
  const extra = Option.match(score, { onNone: () => ({}), onSome: (mutation) => ({ mutation }) });
  return {
    suites: { simulation, examples: tests, modelSuite, properties, dashboard, compatibility },
    runtime: { version: 1, checks, ...extra },
  } as const;
}

function* publish() {
  const started = yield* Config.Int("TRUST_STARTED");
  const workspace = yield* Config.String("TRUST_WORKSPACE");
  const expected = yield* Config.String("TRUST_REVISION");
  const actions = yield* Config.String("GITHUB_ACTIONS").pipe(Config.withDefault(""));
  const ci = Boolean(actions);
  const node = yield* Config.String("TRUST_NODE");
  const checksPassed = yield* Config.Boolean("TRUST_SUCCESS");
  const target = yield* Config.String("TRUST_BASE").pipe(Config.withDefault(""));
  const text = yield* read("qualification/trust-policy.json");
  const policy = yield* decodePolicy(text);
  const head = yield* Effect.tryPromise(revision);
  const current = yield* collect(started);
  const input: Evidence = {
    ...current,
    policy,
    started,
    workspace,
    revision: head,
    ci,
    checksPassed: checksPassed && head === expected,
    baseline: target,
  };
  const needsBaseline = Effect.succeed(Boolean(target));
  const prior = yield* Effect.when(reference(), needsBaseline).pipe(Effect.map(Option.flatten));
  const assessment = evaluate(input, Option.getOrUndefined(prior));
  const now = yield* DateTime.now;
  const report = {
    version: 1,
    revision: head,
    workspace,
    policy,
    runtime: current.runtime,
    started,
    checksPassed: input.checksPassed,
    ci,
    ...assessment,
    generatedAt: DateTime.formatIso(now),
    durationMs: DateTime.toEpochMillis(now) - started,
    tools: {
      bun: Bun.version,
      node,
      playwright: app.devDependencies["@playwright/test"],
      tear: library.devDependencies["@anomaly/tear"],
      fastCheck: library.devDependencies["fast-check"],
      effect: app.dependencies.effect,
    },
    specify: {
      properties: current.suites.properties,
      modelSuite: current.suites.modelSuite,
      models: current.runtime.checks.map((c) => c.name),
    },
    verify: {
      examples: current.suites.examples,
      dashboard: current.suites.dashboard,
      compatibility: current.suites.compatibility,
    },
    mutate: {
      scope: targets,
      outcomes: current.runtime.mutation ?? null,
    },
    attack: attack(current.suites.simulation),
    gaps: [
      "Tear simulates the cache in process. Bombadil browser traces stay local and outside this gate.",
      "Mutation scope is runtime-review.ts and runtime-history.ts. Unviable cases are excluded from the denominator.",
    ],
  };
  const json = yield* encode(report);
  yield* Effect.tryPromise(() => Bun.write("reports/trust/triangle.json", json + "\n"));
  const summary = markdown(head, target, assessment);
  yield* Effect.tryPromise(() => Bun.write("reports/trust/summary.md", summary));
  return Number(!assessment.gate.passed);
}

const program = Effect.gen(publish);
process.exitCode = await Effect.runPromise(program);

function markdown(head: string, target: string, assessment: ReturnType<typeof evaluate>) {
  const status = (assessment.gate.passed && "Passed") || "Blocked";
  const summary =
    [
      "## Triangle of Trust",
      status,
      "Revision `" + head + "`",
      "Baseline `" + (target || "none") + "`",
      "Mutations caught " +
        assessment.effectiveness.caught +
        " / " +
        assessment.effectiveness.denominator,
      ...assessment.gate.reasons.map((r) => "- " + r),
    ].join("\n\n") + "\n";
  return summary;
}
