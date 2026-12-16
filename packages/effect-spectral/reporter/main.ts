import * as NodeChildProcessSpawner from "@effect/platform-node-shared/NodeChildProcessSpawner";
import * as NodeFileSystem from "@effect/platform-node-shared/NodeFileSystem";
import * as NodePath from "@effect/platform-node-shared/NodePath";
import { Config, DateTime, Effect, FileSystem, Layer, Match, Option, Schema, Stream } from "effect";
import { ChildProcess } from "effect/process";
import type { Reporter, TestModule, TestRunEndReason } from "vitest/node";

import { runtimeSchema } from "../src/runtime.js";

const platform = Layer.provideMerge(
  NodeChildProcessSpawner.layer,
  Layer.merge(NodeFileSystem.layer, NodePath.layer),
);

const withPlatform = Effect.provide(platform);
const pkgVersion = Schema.Struct({ version: Schema.String });
const manifest = Schema.decodeUnknownEffect(Schema.fromJsonString(pkgVersion));

function* version(name: string) {
  const fs = yield* FileSystem.FileSystem;
  const raw = yield* fs.readFileString(name + "/package.json");
  const pkg = yield* manifest(raw);
  return pkg.version;
}

function* readGit(args: readonly string[]) {
  const handle = yield* ChildProcess.make("git", args, { stderr: "ignore" });
  const output = yield* Stream.mkString(Stream.decodeText(handle.stdout));
  const code = yield* handle.exitCode;
  return Match.value(Number(code)).pipe(
    Match.when(0, () => output.trim()),
    Match.orElse(() => "unknown"),
  );
}

const git = Effect.fnUntraced(readGit, Effect.scoped, Effect.option);

function* origin() {
  const tree = yield* git(["status", "--porcelain"]);
  const status = Option.getOrElse(tree, () => "unknown");
  const workspace = Match.value(status).pipe(
    Match.when("", () => "clean"),
    Match.when("unknown", () => "unknown"),
    Match.orElse(() => "dirty"),
  );
  const task = yield* Config.String("MOON_TARGET").pipe(Config.withDefault("Vitest CLI"));
  const head = yield* git(["rev-parse", "HEAD"]);
  const revision = Option.getOrElse(head, () => "unknown");
  const moon = yield* version("../../node_modules/@moonrepo/cli");
  const vitest = yield* version("node_modules/vitest");
  const xstate = yield* version("node_modules/xstate");
  const xstateTest = yield* version("node_modules/@xstate/test");
  return { task, revision, workspace, moon, vitest, xstate, xstateTest };
}

const models = [
  { name: "WebSocket lifecycle", file: "test/model/conversation.test.ts" },
  { name: "Quality cache lifecycle", file: "test/model/quality.test.ts" },
];

const failedState = Schema.is(Schema.Literal("failed"));
const interrupted = Schema.is(Schema.Literal("interrupted"));
const passedState = Schema.is(Schema.Literal("passed"));

function results(module: TestModule | undefined) {
  const tests = Array.from(module?.children.allTests() ?? []);
  const passed = tests.filter((testCase) => passedState(testCase.result().state)).length;
  const failed = tests.filter((testCase) => failedState(testCase.result().state));
  const skipped = tests.length - passed - failed.length;
  return { passed, failed, skipped, tests };
}

function runFailed(incomplete: boolean, module: TestModule | undefined, failures: number) {
  return incomplete || failedState(module?.state()) || Boolean(failures);
}

function observations(module: TestModule | undefined) {
  const { passed, failed, skipped, tests } = results(module);
  const measurements = tests.map((t) => t.meta()).filter((meta) => "measurement" in meta);
  const measurement = measurements[0]?.measurement;
  const measured =
    measurements.length === 1 && measurement !== undefined && "lifecycle" in measurement;
  return { passed, failed, skipped, tests, measurement, measured };
}

function evidence(module: TestModule | undefined) {
  const { passed, failed, skipped, tests, measurement, measured } = observations(module);
  const counterexample = tests.map((t) => t.meta().counterexample).find(Boolean);
  const details = (counterexample && { replay: counterexample.replay }) || measurement;
  return { passed, failed, skipped, measured, details, counterexample };
}

function summarize(module: TestModule | undefined, incomplete: boolean) {
  const { passed, failed, skipped, measured, details, counterexample } = evidence(module);
  const counts = { passed, failed: failed.length, skipped };
  const fault = runFailed(incomplete, module, failed.length);
  const result = Match.value({ fault, skipped, measured }).pipe(
    Match.when({ fault: true }, () => ({
      outcome: "failed",
      trace: counterexample?.trace ?? {
        reason: "Model run failed or interrupted",
        events: failed.map((t) => t.name),
      },
    })),
    Match.when({ skipped: 0, measured: true }, () => ({ outcome: "passed" })),
    Match.orElse(() => ({ outcome: "skipped", note: "Incomplete model run" })),
  );
  return {
    counts,
    result,
    measurement: details,
  };
}

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(runtimeSchema), {
  onExcessProperty: "error",
});

function* priorRuns() {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs.readFileString("../../reports/runtime.json");
  const last = yield* decode(text);
  return [{ checks: last.checks }, ...(last.history ?? [])].slice(0, 5);
}

const validate = Schema.decodeUnknownEffect(runtimeSchema, { onExcessProperty: "error" });
const encode = Schema.encodeEffect(Schema.fromJsonString(runtimeSchema));

function* publish(modules: readonly TestModule[], incomplete: boolean) {
  const provenance = yield* origin();
  const now = yield* DateTime.now;
  const recordedAt = DateTime.formatIso(now);

  function check({ name, file }: (typeof models)[number]) {
    const module = modules.find((m) => m.relativeModuleId === file);
    const { counts, result, measurement } = summarize(module, incomplete);
    return {
      ...measurement,
      name,
      source: "Moon · Vitest · XState",
      recordedAt,
      provenance: { ...provenance, ...counts },
      ...result,
    };
  }

  const read = Effect.gen(priorRuns);
  const saved = yield* Effect.option(read);
  const history = Option.getOrElse(saved, () => []);
  const report = yield* validate({ version: 1, checks: models.map(check), history });
  const json = yield* encode(report);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory("../../reports", { recursive: true });
  const temp = yield* fs.makeTempFileScoped({ directory: "../../reports" });
  yield* fs.writeFileString(temp, json);
  yield* fs.rename(temp, "../../reports/runtime.json");
}

export default class ModelReporter implements Reporter {
  async onTestRunEnd(
    modules: readonly TestModule[],
    errors: readonly unknown[],
    reason: TestRunEndReason,
  ) {
    const incomplete = Boolean(errors.length) || interrupted(reason);
    const write = Effect.gen(() => publish(modules, incomplete));
    const program = write.pipe(Effect.scoped, withPlatform);
    await Effect.runPromise(program);
  }
}
