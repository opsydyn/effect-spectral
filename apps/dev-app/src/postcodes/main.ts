import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Config, DateTime, Effect, Schema } from "effect";

import { verifyBinding } from "../evidence.js";
import { comparePostcodes } from "../trust/postcodes.js";
import profile from "./profile.json" with { type: "json" };

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(HttpApiSpectral.TriangleEvidence), {
  onExcessProperty: "error",
});

const validate = Schema.decodeUnknownEffect(HttpApiSpectral.TriangleEvidence, {
  onExcessProperty: "error",
});

const encode = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const passed = Schema.Literal("passed");

const lookup = (name: string) =>
  Schema.Struct({
    name: Schema.Literal(name),
    discipline: Schema.Literal("verify"),
    outcome: passed,
  });

const workload = Schema.decodeUnknownEffect(
  Schema.Struct({
    triangle: Schema.Struct({ subject: Schema.Literal("Postcodes.io") }),
    checks: Schema.Tuple([
      lookup("lookupPostcode 200"),
      lookup("lookupPostcode 404"),
      Schema.Struct({
        name: Schema.Literal("Typed error guards"),
        discipline: Schema.Literal("specify"),
        outcome: passed,
        replay: Schema.Struct({
          seed: Schema.Int,
          runs: Schema.Int.check(Schema.isGreaterThan(0)),
        }),
      }),
    ]),
    mutation: Schema.Struct({
      binding: Schema.Struct({ workspace: Schema.Literal("clean") }),
      files: Schema.Tuple([Schema.Literal("Errors.ts")]),
      budgetSkipped: Schema.Literal(0),
      timeout: Schema.Literal(0),
      untested: Schema.Literal(0),
      unreliable: Schema.Literal(0),
    }),
  }),
);

const limit = 16 * 1024 * 1024;
const size = Schema.Number.check(Schema.isLessThanOrEqualTo(limit));
const validateSize = Schema.decodeUnknownEffect(size);

function* read(path: string) {
  const file = Bun.file(path);
  yield* validateSize(file.size);
  return yield* Effect.tryPromise(() => file.slice(0, limit).text());
}

function* write(path: string, data: unknown) {
  const json = yield* encode(data);
  yield* Effect.tryPromise(() => Bun.write(path, json + "\n"));
}

function* load(dir: string) {
  const record = yield* decode(yield* read(dir + "/checks.json"));
  const path = dir + "/results/outcomes.json";
  const raw = yield* read(path);
  const binding = yield* read(dir + "/binding.json");
  const mutation = yield* verifyBinding(raw, binding, Bun.file(path).lastModified);
  const report = yield* validate({ ...record, mutation: { ...mutation, tool: "Mutant Café" } });
  const required = yield* workload(report);
  yield* write(dir + "/triangle.json", report);
  const { caught, missed, version, unviable } = mutation;
  return {
    report,
    revision: report.triangle.revision,
    ...required.checks[2].replay,
    caught,
    missed,
    version,
    unviable,
    survivors: mutation.survivors,
  };
}

function* compare() {
  const dir = yield* Config.String("POSTCODE_RUN");
  const base = yield* Config.String("POSTCODE_BASE_SHA");
  const head = yield* Config.String("POSTCODE_HEAD_SHA");
  const { report: baseline, ...before } = yield* load(dir + "/base");
  const { report: candidate, ...after } = yield* load(dir + "/head");
  const reasons = comparePostcodes(before, after, base, head);
  const passed = reasons.length === 0;
  const harness = yield* Config.String("POSTCODE_HARNESS_SHA256");
  yield* write(dir + "/comparison.json", {
    version: 1,
    harness,
    base,
    head,
    before,
    after,
    passed,
    reasons,
  });
  const recordedAt = DateTime.formatIso(yield* DateTime.now);
  const summary = yield* Schema.decodeUnknownEffect(HttpApiSpectral.ConsumerComparison)({
    version: 1,
    profile: "postcodes",
    recordedAt,
    harness,
    before,
    after,
    passed,
    reasons,
  });
  const gate = yield* HttpApiSpectral.evaluateService({ profile, baseline, candidate });
  yield* write(dir + "/service-gate.json", gate);
  yield* write(dir + "/pair.json", { baseline, candidate });
  yield* write(dir + "/consumer.json", summary);
  return Number(!passed || !gate.passed);
}

const program = Effect.gen(compare);
process.exitCode = await Effect.runPromise(program);
