import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { documentation } from "../../src/coverage.js";
import { inspectDocumentation } from "../../src/lint.js";
import { resolvePolicy } from "../../src/policy.js";

const decode = Schema.decodeUnknownSync(documentation);
const strict = resolvePolicy({ preset: "strict" });
const ref = { $ref: "#/components/schemas/Issue" };
const plain = { description: "Unavailable" };

const issue = (entry: unknown) => ({
  ...plain,
  content: { "Application/Problem+JSON; charset=utf-8": entry },
});

function inspect(responses: unknown, shape: unknown = {}) {
  const get = { summary: "Find", description: "Find a book", responses };
  const Issue = { description: "Problem", ...(typeof shape === "object" && shape) };
  const doc = decode({
    openapi: "3.1.0",
    info: { title: "Store", version: "1", description: "Store" },
    paths: { "/items": { get } },
    components: { schemas: { Issue } },
  });
  return inspectDocumentation(doc, strict);
}

function* responseClasses() {
  const report = yield* inspect({ 200: plain, default: plain, "4XX": plain, 503: plain });
  expect(report.passed).toBeTruthy();
  expect(report.findings.map((f) => f.pointer).sort()).toEqual([
    "/paths/~1items/get/responses/4XX",
    "/paths/~1items/get/responses/503",
  ]);
}

it.effect("adoption warnings only apply to explicit error statuses and error ranges", () =>
  Effect.gen(responseClasses),
);

function* statusExamples() {
  const schema = { type: "object", properties: { status: { type: "integer" } } };
  const report = yield* inspect(
    {
      404: issue({ schema: ref, example: { status: 500 } }),
      "5XX": issue({ schema: ref, examples: { timeout: { value: { status: 504 } } } }),
    },
    schema,
  );
  expect(report.findings).toMatchObject([
    {
      code: "rfc9457-status-consistency",
      pointer:
        "/paths/~1items/get/responses/404/content/Application~1Problem+JSON; charset=utf-8/example/status",
    },
  ]);
}

it.effect("checks examples against the consuming response code through local references", () =>
  Effect.gen(statusExamples),
);

function* unresolved() {
  for (const schema of [
    ref,
    { $ref: "https://example.invalid/problem" },
    { $ref: "#/components/schemas/Missing" },
  ]) {
    const report = yield* inspect({ 404: issue({ schema }) }, ref);
    expect(report.findings.map((f) => f.code)).toContain("rfc9457-object-schema");
  }
}

it.effect("reports unresolved, cyclic and external problem schemas", () => Effect.gen(unresolved));

function* invalidExamples() {
  const media = issue({
    schema: { type: "object" },
    examples: {
      "bad/one": { value: { type: "bad type", instance: 3, title: 1, detail: false, status: 404 } },
      scalar: { value: "failed" },
    },
  });
  const report = yield* inspect({ "5XX": media });
  expect(report.findings.map((f) => f.code).sort()).toEqual([
    "rfc9457-detail-string",
    "rfc9457-instance-uri",
    "rfc9457-object-schema",
    "rfc9457-status-consistency",
    "rfc9457-title-string",
    "rfc9457-type-uri",
  ]);
  expect(report.findings.map((f) => f.pointer)).toContain(
    "/paths/~1items/get/responses/5XX/content/Application~1Problem+JSON; charset=utf-8/examples/bad~1one/value/status",
  );
}

it.effect("checks named examples and escapes their pointers", () => Effect.gen(invalidExamples));

function* literals() {
  const schema = {
    type: "object",
    properties: {
      status: { type: "integer", enum: [403, 404] },
      instance: { type: "string", examples: ["/safe", "bad url"] },
    },
  };
  const report = yield* inspect({ 404: issue({ schema }) });
  expect(report.findings.map((f) => f.code).sort()).toEqual([
    "rfc9457-instance-uri",
    "rfc9457-status-consistency",
  ]);
}

it.effect("matches every enum and schema example against the response", () => Effect.gen(literals));

function* partial() {
  const schema = { type: "object", allOf: [ref] };
  const examples = { "private/key": { externalValue: "https://private.invalid/hidden" } };
  const report = yield* inspect({ 404: issue({ schema, examples }) });
  expect(report.passed).toBeTruthy();
  expect(report.findings).toEqual([]);
  expect(report.uninspected?.map((gap) => gap.pointer).sort()).toEqual([
    "/paths/~1items/get/responses/404/content/Application~1Problem+JSON; charset=utf-8/examples/private~1key",
    "/paths/~1items/get/responses/404/content/Application~1Problem+JSON; charset=utf-8/schema",
  ]);
  expect(report.uninspected?.map((gap) => gap.message).join(" ")).not.toContain("private.invalid");
}

it.effect("distinguishes skipped composition and external examples from a complete pass", () =>
  Effect.gen(partial),
);

function* blocked() {
  const report = yield* inspect({ 404: issue({ schema: ref, example: { status: 500 } }) }, ref);
  expect(report.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: "rfc9457-object-schema",
        problem: { category: "uninspected", section: "3" },
      }),
      expect.objectContaining({
        code: "rfc9457-status-consistency",
        problem: { category: "malformed", section: "3.1.2" },
      }),
    ]),
  );
  expect(report.passed).toBeFalsy();
}

it.effect(
  "keeps unresolved references blocking and checks their inline examples independently",
  () => Effect.gen(blocked),
);

function* memberOnly() {
  const get = {
    summary: "X",
    description: "Lookup",
    responses: {
      404: issue({ schema: ref, examples: { remote: { $ref: "#/components/examples/Issue" } } }),
    },
  };
  const document = decode({
    openapi: "3.1.0",
    info: { title: "X", description: "Lookup", version: "1" },
    paths: { "/items": { get } },
  });
  const normal = yield* inspectDocumentation(document, resolvePolicy({}));
  expect(normal.uninspected).toBeUndefined();
  const policy = resolvePolicy({
    rules: { "rfc9457-status-consistency": "error", "rfc9457-title-string": "error" },
  });
  const report = yield* inspectDocumentation(document, policy);
  expect(report.findings).toEqual(normal.findings);
  expect(report.findings.map((f) => f.code)).toEqual(["invalid-ref", "invalid-ref"]);
  expect(report.passed).toBeFalsy();
  expect(report.uninspected).toHaveLength(2);
}

it.effect("reports shared gaps once when only member checks are enabled", () =>
  Effect.gen(memberOnly),
);

function* combined() {
  const schema = { ...ref, properties: { title: { type: "string" } } };
  const status = { type: "string", anyOf: [{ type: "integer" }] };
  const report = yield* inspect(
    { 404: issue({ schema }) },
    { type: "object", properties: { status } },
  );
  expect(report.findings).toMatchObject([
    { code: "rfc9457-status-consistency", problem: { category: "malformed" } },
  ]);
  expect(report.uninspected?.map((note) => note.section).sort()).toEqual(["3", "3.1.2"]);
}

it.effect("retains known defects alongside skipped reference siblings and composition", () =>
  Effect.gen(combined),
);
