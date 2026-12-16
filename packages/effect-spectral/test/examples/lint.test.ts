import { expect, it } from "@effect/vitest";
import { Spectral } from "@stoplight/spectral-core";
import { Effect } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import { afterEach, vi } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

const list = HttpApiEndpoint.get("list", "/tracks");
const library = HttpApi.make("Library");
const tracks = HttpApiGroup.make("tracks");
const incomplete = library.add(tracks.add(list));

const verifyMissing = (report: Effect.Success<ReturnType<typeof HttpApiSpectral.lint>>) => {
  expect(report.findings).toHaveLength(3);
  expect(report.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "info-description", severity: "warn", pointer: "/info" }),
      expect.objectContaining({
        code: "operation-description",
        severity: "warn",
        operationId: "tracks.list",
      }),
      expect.objectContaining({
        code: "effect-operation-summary",
        severity: "warn",
        pointer: "/paths/~1tracks/get",
        operationId: "tracks.list",
        method: "GET",
        path: "/tracks",
      }),
    ]),
  );
};

it.effect("reports documentation gaps against the generated operation", () =>
  Effect.map(HttpApiSpectral.lint(incomplete), verifyMissing),
);

const documented = list
  .annotate(OpenApi.Summary, "List tracks")
  .annotate(OpenApi.Description, "Returns all tracks.");

const complete = library.add(tracks.add(documented)).annotate(OpenApi.Description, "Browse music.");

it.effect("accepts annotated contracts", () =>
  Effect.map(HttpApiSpectral.lint(complete), (report) => {
    expect(report.findings).toEqual([]);
  }),
);

function* verifyPolicy() {
  const failure = yield* Effect.flip(HttpApiSpectral.check(incomplete, { failOn: "warn" }));
  expect(failure._tag).toBe("ThresholdError");
  expect(failure).toMatchObject({ report: { findings: expect.any(Array) }, threshold: "warn" });
}

it.effect("rejects warnings at the inclusive warning threshold", () => Effect.gen(verifyPolicy));

afterEach(() => {
  vi.restoreAllMocks();
});

it.effect("returns all findings at the default error threshold", () =>
  Effect.map(HttpApiSpectral.check(incomplete), verifyMissing),
);

it.effect("returns findings without enforcement in never mode", () =>
  Effect.map(HttpApiSpectral.check(incomplete, { failOn: "never" }), verifyMissing),
);

it.effect("accepts a clean report even at hint", () =>
  Effect.map(HttpApiSpectral.check(complete, { failOn: "hint" }), (report) => {
    expect(report.findings).toEqual([]);
  }),
);

const duplicate = HttpApiEndpoint.get("another", "/more").annotate(
  OpenApi.Identifier,
  "tracks.list",
);

const invalid = library.add(tracks.add(list, duplicate));

const assertGeneration = (error: unknown) => {
  expect(error).toMatchObject({
    _tag: "GenerationError",
    cause: expect.objectContaining({
      message: expect.stringContaining("Duplicate OpenAPI operationId: tracks.list"),
    }),
  });
};

it.effect("captures generation errors during inspection", () =>
  HttpApiSpectral.lint(invalid).pipe(Effect.flip, Effect.map(assertGeneration)),
);

it.effect("never mode still propagates generation failures", () =>
  HttpApiSpectral.check(invalid, { failOn: "never" }).pipe(
    Effect.flip,
    Effect.map(assertGeneration),
  ),
);

const failure = new Error("Injected Spectral fault");

const verifyRulesetFailure = (error: unknown) => {
  expect(error).toMatchObject({ _tag: "RulesetError", cause: failure });
};

const verifyExecutionFailure = (error: unknown) => {
  expect(error).toMatchObject({ _tag: "ExecutionError", cause: failure });
};

function injectRuleset() {
  vi.spyOn(Spectral.prototype, "setRuleset").mockImplementationOnce(() => {
    throw failure;
  });
  return HttpApiSpectral.check(complete).pipe(Effect.flip, Effect.map(verifyRulesetFailure));
}

it.effect("separates failed rule installation from findings", injectRuleset);

function injectExecution() {
  vi.spyOn(Spectral.prototype, "run").mockRejectedValueOnce(failure);
  return HttpApiSpectral.check(complete).pipe(Effect.flip, Effect.map(verifyExecutionFailure));
}

it.effect("preserves rejected engine runs as typed failures", injectExecution);

const blank = list.annotate(OpenApi.Summary, "  ").annotate(OpenApi.Description, "\t");
const whitespace = library.add(tracks.add(blank)).annotate(OpenApi.Description, " ");

it.effect("rejects blank annotations and points to the existing field", () =>
  Effect.map(HttpApiSpectral.lint(whitespace), (report) => {
    expect(report.findings.map((finding) => finding.pointer).sort()).toEqual([
      "/info/description",
      "/paths/~1tracks/get/description",
      "/paths/~1tracks/get/summary",
    ]);
  }),
);
