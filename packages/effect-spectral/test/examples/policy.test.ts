import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const item = Schema.Struct({ id: Schema.String }).annotate({ identifier: "Item" });
const missing = Schema.Struct({ reason: Schema.String }).pipe(HttpApiSchema.status(404));
const get = HttpApiEndpoint.get("get", "/items", { success: item, error: missing });
const group = HttpApiGroup.make("items").add(get);
const api = HttpApi.make("Store").add(group);

function* verifyStrict() {
  const baseline = yield* HttpApiSpectral.lint(api);
  const strict = yield* HttpApiSpectral.lint(api, { preset: "strict" });
  expect(baseline.findings).toHaveLength(3);
  expect(strict.coverage).toEqual(baseline.coverage);
  expect(strict.findings.map((f) => f.severity).sort()).toEqual([
    ...Array(6).fill("error"),
    "warn",
  ]);
  expect(strict.findings.map((f) => f.pointer).sort()).toEqual([
    "/components/schemas/Item",
    "/info",
    "/paths/~1items/get",
    "/paths/~1items/get",
    "/paths/~1items/get/responses/404",
    "/paths/~1items/get/responses/404/description",
    "/tags/0",
  ]);
}

it.effect("strict enforces six documentation requirements and warns about JSON errors", () =>
  Effect.gen(verifyStrict),
);

function* verifyAudit() {
  const options = {
    preset: "strict",
    rules: {
      "effect-group-description": "off",
      "info-description": "hint",
      "effect-operation-summary": "info",
    },
  } as const;
  const { document, report } = yield* HttpApiSpectral.audit(api, options);
  expect(document).toEqual(OpenApi.fromApi(api));
  expect(report.passed).toBeFalsy();
  expect(report.findings.map((f) => f.severity).sort()).toEqual([
    "error",
    "error",
    "error",
    "hint",
    "info",
    "warn",
  ]);
  const failure = yield* HttpApiSpectral.check(api, options).pipe(Effect.flip);
  expect(failure).toMatchObject({ _tag: "ThresholdError", report });
  const allowed = yield* HttpApiSpectral.check(api, { ...options, failOn: "never" });
  expect(allowed.passed).toBeTruthy();
  expect(allowed.coverage).toEqual(report.coverage);
}

it.effect("exports the inspected contract and enforces severity overrides", () =>
  Effect.gen(verifyAudit),
);

function* verifyInvalid() {
  const invalid = {
    preset: "strict",
    rules: { "info-description": "error", misspelled: "warn" },
  } as const;
  const failure = yield* HttpApiSpectral.check(api, invalid).pipe(Effect.flip);
  expect(failure._tag).toBe("RulesetError");
}

it.effect("rejects misspelled rules instead of silently passing", () => Effect.gen(verifyInvalid));
