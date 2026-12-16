import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { HttpApiSpectral } from "../../src/index.js";

const document = (schema: unknown, schemas: Readonly<Record<string, unknown>> = {}) => {
  const content = { "application/json": { schema } };
  const post = { requestBody: { content }, responses: { "200": { description: "OK", content } } };
  return {
    openapi: "3.1.0",
    info: { title: "Store", version: "1" },
    paths: { "/items": { post } },
    components: { schemas },
  };
};

const id = { type: "object", required: ["id"] };
const title = { type: "object", required: ["title"] };

function* intersection() {
  const both = document({ allOf: [id, title] });
  const reversed = document({ allOf: [{ ...title, description: "Title" }, id] });
  const less = document({ allOf: [id] });
  expect((yield* HttpApiSpectral.compare(both, reversed)).changes).toEqual([]);
  const weakened = yield* HttpApiSpectral.compare(both, less);
  expect(weakened.changes).toEqual([
    {
      code: "response-allOf-changed",
      pointer: "/paths/~1items/post/responses/200/content/application~1json/schema/allOf",
    },
  ]);
  const restricted = yield* HttpApiSpectral.compare(less, both);
  expect(restricted.changes).toEqual([
    {
      code: "request-allOf-changed",
      pointer: "/paths/~1items/post/requestBody/content/application~1json/schema/allOf",
    },
  ]);
}

it.effect(
  "allOf accepts reordered branches and catches lost guarantees or extra input constraints",
  () => Effect.gen(intersection),
);

const string = { type: "string" };
const number = { type: "number" };

function* unions() {
  const narrow = document({ anyOf: [string] });
  const wide = document({ anyOf: [string, number] });
  const swapped = document({ anyOf: [number, string] });
  expect((yield* HttpApiSpectral.compare(wide, swapped)).changes).toEqual([]);
  const widen = yield* HttpApiSpectral.compare(narrow, wide);
  expect(widen.changes).toMatchObject([{ code: "response-anyOf-changed" }]);
  const restrict = yield* HttpApiSpectral.compare(wide, narrow);
  expect(restrict.changes).toMatchObject([{ code: "request-anyOf-changed" }]);
  const unconstrained = yield* HttpApiSpectral.compare(wide, document({}));
  expect(unconstrained.changes).toMatchObject([{ code: "response-anyOf-changed" }]);
}

it.effect("anyOf catches output widening and input narrowing", () => Effect.gen(unions));

function* exclusivity() {
  const either = document({ oneOf: [string, number] });
  const swapped = document({ oneOf: [number, string] });
  expect((yield* HttpApiSpectral.compare(either, swapped)).changes).toEqual([]);
  const duplicate = document({ oneOf: [string, number, string] });
  const result = yield* HttpApiSpectral.compare(either, duplicate);
  expect(result.changes.map((change) => change.code)).toEqual([
    "response-oneOf-changed",
    "request-oneOf-changed",
  ]);
}

it.effect("oneOf preserves duplicate counts and treats a change as requiring review", () =>
  Effect.gen(exclusivity),
);

function* nested() {
  const ref = { $ref: "#/components/schemas/Item" };
  const shape = { properties: { "result/list": { items: { anyOf: [ref, string] } } } };
  const baseline = document(shape, { Item: { allOf: [id, { oneOf: [number, string] }] } });
  const inline = document({
    properties: {
      "result/list": { items: { anyOf: [string, { allOf: [{ oneOf: [string, number] }, id] }] } },
    },
  });
  expect((yield* HttpApiSpectral.compare(baseline, inline)).changes).toEqual([]);
  const next = document(shape, { Item: { allOf: [title, { oneOf: [number, string] }] } });
  const report = yield* HttpApiSpectral.compare(baseline, next);
  expect(report.changes.map((c) => c.pointer)).toEqual([
    "/paths/~1items/post/responses/200/content/application~1json/schema/properties/result~1list/items/anyOf",
    "/paths/~1items/post/requestBody/content/application~1json/schema/properties/result~1list/items/anyOf",
  ]);
}

it.effect("expands nested references in place and reports the consuming composition", () =>
  Effect.gen(nested),
);

function* invalid() {
  const ref = { $ref: "#/components/schemas/Loop" };

  for (const schema of [
    { oneOf: [] },
    { anyOf: [false] },
    { allOf: [ref] },
    { oneOf: [{ $ref: "https://example.invalid/schema" }] },
    { anyOf: [{ not: string }] },
  ]) {
    const doc = document(schema, { Loop: { oneOf: [ref] } });
    const error = yield* HttpApiSpectral.compare(doc, doc).pipe(Effect.flip);
    expect(error._tag).toBe("SchemaError");
  }
}

it.effect("rejects malformed, cyclic, remote and unsupported alternatives", () =>
  Effect.gen(invalid),
);

function* maps() {
  const ref = { $ref: "#/components/schemas/Value" };
  const body = { anyOf: [{ type: "object", additionalProperties: ref }] };
  const original = document(body, { Value: string });
  const changed = document(body, { Value: number });
  const result = yield* HttpApiSpectral.compare(original, changed);
  expect(result.changes.map((change) => change.code)).toEqual([
    "response-anyOf-changed",
    "request-anyOf-changed",
  ]);
}

it.effect("follows references used as dictionary values inside a branch", () => Effect.gen(maps));

function* budget() {
  // The same branch list is visited once for the request and once for the response.
  const tooLarge = document({ anyOf: Array.from({ length: 10001 }, () => string) });
  const error = yield* HttpApiSpectral.compare(tooLarge, tooLarge).pipe(Effect.flip);
  expect(error._tag).toBe("SchemaError");
  expect(error.message).toContain("count");
}

it.effect("shares the composition budget across operations and media", () => Effect.gen(budget));

function* siblings() {
  const original = document({ type: "object", required: ["id"], allOf: [title] });
  const candidate = document({ type: "object", allOf: [title] });
  const result = yield* HttpApiSpectral.compare(original, candidate);
  expect(result.changes).toMatchObject([{ code: "response-required-removed", field: "id" }]);
}

it.effect("keeps sibling constraints visible alongside composition", () => Effect.gen(siblings));

const openObject = { type: "object", additionalProperties: {} };
const wrapped = { ...id, allOf: [openObject] };

it.effect("ignores a redundant object intersection and matching singleton union rewrites", () =>
  Effect.gen(function* () {
    for (const [left, right] of [
      [id, wrapped],
      [{ oneOf: [id] }, { anyOf: [wrapped] }],
      [
        { allOf: [title], type: "object" },
        { allOf: [title, openObject], type: "object" },
      ],
    ]) {
      const before = document(left);
      const after = document(right);
      expect((yield* HttpApiSpectral.compare(before, after)).changes).toEqual([]);
      expect((yield* HttpApiSpectral.compare(after, before)).changes).toEqual([]);
    }
  }),
);

function* effectiveIntersections() {
  for (const extra of [
    { ...openObject, additionalProperties: false },
    { ...openObject, additionalProperties: string },
    { ...openObject, minProperties: 2 },
    { ...openObject, required: ["title"] },
    { ...openObject, dependentRequired: { id: ["title"] } },
    { type: "string" },
  ]) {
    const after = document({ ...id, allOf: [openObject, extra] });
    const before = document(id);
    expect((yield* HttpApiSpectral.compare(before, after)).changes).toMatchObject([
      { code: "request-allOf-changed" },
    ]);
    expect((yield* HttpApiSpectral.compare(after, before)).changes).toMatchObject([
      { code: "response-allOf-changed" },
    ]);
  }

  const restricted = document({ allOf: [openObject] });
  expect((yield* HttpApiSpectral.compare(document({}), restricted)).changes).not.toHaveLength(0);
}

it.effect("retains effective intersections even beside an open object branch", () =>
  Effect.gen(effectiveIntersections),
);

function* singletonChanges() {
  const value = { type: "integer", minimum: 0 };
  const baseline = document({ oneOf: [value] });

  for (const [left, right] of [
    [baseline, document({ anyOf: [{ ...value, minimum: 1 }] })],
    [baseline, document({ anyOf: [value, string] })],
    [baseline, document({ anyOf: [value], oneOf: [string] })],
    [document({ oneOf: [value, value] }), document({ anyOf: [value] })],
    [document({ oneOf: [value], anyOf: [string] }), document({ anyOf: [value] })],
  ] as const) {
    expect((yield* HttpApiSpectral.compare(left, right)).changes).not.toHaveLength(0);
    expect((yield* HttpApiSpectral.compare(right, left)).changes).not.toHaveLength(0);
  }
}

it.effect("limits singleton rewrites to identical branches without competing unions", () =>
  Effect.gen(singletonChanges),
);
