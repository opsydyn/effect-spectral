import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HttpServerResponse, ProblemDetails } from "effect/http";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
} from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const strict = { preset: "strict" } as const;

function endpoint(error: Schema.Top) {
  const get = HttpApiEndpoint.get("find", "/a~1/books", { error });
  const group = HttpApiGroup.make("catalog").add(get);
  return HttpApi.make("Library").add(group);
}

const problem = HttpApiSchema.asJson({ contentType: ProblemDetails.contentType });
const status = HttpApiSchema.status(404);

const generic = endpoint(ProblemDetails.Schema.pipe(status, problem));

function* invalidBody() {
  const error = Schema.String.pipe(status, problem);
  const report = yield* HttpApiSpectral.lint(endpoint(error), strict);
  expect(report.findings).toContainEqual(
    expect.objectContaining({
      code: "rfc9457-object-schema",
      severity: "error",
      method: "GET",
      path: "/a~1/books",
      pointer: "/paths/~1a~01~1books/get/responses/404/content/application~1problem+json/schema",
    }),
  );
}

it.effect("rejects a string body even with the Problem Details media type", () =>
  Effect.gen(invalidBody),
);

const codes = (report: { readonly findings: readonly { readonly code: string }[] }) =>
  report.findings
    .map((f) => f.code)
    .filter((code) => code.startsWith("rfc9457-"))
    .sort();

function* composedStatus() {
  const report = yield* HttpApiSpectral.lint(generic, strict);
  expect(codes(report)).toEqual(["rfc9457-status-consistency"]);
  expect(report.findings).toContainEqual(
    expect.objectContaining({
      code: "rfc9457-status-consistency",
      severity: "error",
      problem: { category: "uninspected", section: "3.1.2" },
      recommendation: expect.stringContaining("HttpApiSchema.asProblem"),
    }),
  );
}

it.effect("keeps the native composed status uninspected and recommends a fixed error", () =>
  Effect.gen(composedStatus),
);

const verify = (response: Response) =>
  HttpApiSpectral.verifyResponse(generic, { group: "catalog", endpoint: "find", response });

const decode = Schema.decodeUnknownEffect(ProblemDetails.Schema);

function* nativeResponse() {
  const value = yield* decode({ status: 404, instance: "/requests/27", traceId: "abc" });
  const response = HttpServerResponse.toWeb(ProblemDetails.toResponse(value));
  expect(yield* verify(response)).toMatchObject({
    status: 404,
    mediaType: "application/problem+json",
  });
  expect(yield* Effect.promise(() => response.json())).toEqual({
    type: "about:blank",
    status: 404,
    instance: "/requests/27",
    traceId: "abc",
  });
}

it.effect("checks a native response and preserves its extension for the caller", () =>
  Effect.gen(nativeResponse),
);

function* rawMembers() {
  const malformed = { status: "404", title: 42, traceId: "abc" };
  expect(yield* decode(malformed)).toEqual({ type: "about:blank", traceId: "abc" });
  const init = { status: 404, headers: { "content-type": "application/problem+json" } };
  const drift = yield* Effect.flip(verify(Response.json(malformed, init)));
  expect(drift.reason).toBe("problem-status");
  for (const key of ["type", "instance", "title", "detail"]) {
    const payload = { [key]: 42 };
    expect(yield* decode(payload)).toEqual({ type: "about:blank" });
    const invalid = yield* Effect.flip(verify(Response.json(payload, init)));
    expect(invalid.reason).toBe("invalid-body");
  }
  expect((yield* verify(Response.json({}, init))).status).toBe(404);
}

it.effect("detects malformed wire members that native decoding discards", () =>
  Effect.gen(rawMembers),
);

function* members() {
  const error = Schema.Struct({
    type: Schema.Literal("bad uri"),
    instance: Schema.Literal("/broken%GG"),
    title: Schema.Boolean,
    detail: Schema.Number,
    status: Schema.Literal(500),
  })
    .annotate({ identifier: "Broken" })
    .pipe(status, problem);
  const report = yield* HttpApiSpectral.lint(endpoint(error), strict);
  const links = report.findings.filter((f) => f.problem).map((f) => [f.code, f.problem?.section]);
  expect(Object.fromEntries(links)).toEqual({
    "rfc9457-type-uri": "3.1.1",
    "rfc9457-status-consistency": "3.1.2",
    "rfc9457-title-string": "3.1.3",
    "rfc9457-detail-string": "3.1.4",
    "rfc9457-instance-uri": "3.1.5",
  });
  expect(codes(report)).toEqual([
    "rfc9457-detail-string",
    "rfc9457-instance-uri",
    "rfc9457-status-consistency",
    "rfc9457-title-string",
    "rfc9457-type-uri",
  ]);
}

it.effect("checks all five standard members in a referenced problem", () => Effect.gen(members));

function* nativeProblems() {
  const native = HttpApiError.NotFound.pipe(HttpApiSchema.asProblem({ title: "Not Found" }));
  const extension = Schema.Struct({
    trace: Schema.String,
    instance: Schema.Literal("/problems/27"),
  }).pipe(status, problem);

  for (const error of [native, extension]) {
    const report = yield* HttpApiSpectral.lint(endpoint(error), strict);
    expect(codes(report)).toEqual([]);
  }
}

it.effect(
  "accepts Effect asProblem and relative references with optional members and extensions",
  () => Effect.gen(nativeProblems),
);

function* overrides() {
  const error = Schema.Struct({ reason: Schema.String }).pipe(status);
  const api = endpoint(error);
  expect(codes(yield* HttpApiSpectral.lint(api))).toEqual([]);
  const blocked = yield* HttpApiSpectral.check(api, {
    rules: { "rfc9457-problem-details": "error" },
  }).pipe(Effect.flip);
  expect(blocked).toMatchObject({
    _tag: "ThresholdError",
    report: {
      findings: expect.arrayContaining([
        expect.objectContaining({ code: "rfc9457-problem-details", severity: "error" }),
      ]),
    },
  });
  const disabled = yield* HttpApiSpectral.lint(api, {
    preset: "strict",
    rules: { "rfc9457-problem-details": "off" },
  });
  expect(codes(disabled)).toEqual([]);
}

it.effect("keeps recommended unchanged and honours explicit severity overrides", () =>
  Effect.gen(overrides),
);

function* categories() {
  const error = Schema.String.pipe(status, problem);
  const report = yield* HttpApiSpectral.lint(endpoint(error), strict);
  expect(report.findings).toContainEqual(
    expect.objectContaining({
      code: "rfc9457-object-schema",
      problem: { category: "malformed", section: "3" },
    }),
  );
}

it.effect("identifies malformed problem bodies with the relevant RFC section", () =>
  Effect.gen(categories),
);
