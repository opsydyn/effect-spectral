import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const snapshot = (version: string, paths: unknown) => ({
  openapi: "3.1.0",
  info: { title: "Library", version },
  paths,
});

const operation = { responses: { "200": { description: "OK" } } };

const baseline = snapshot("1", { "/a~b/tracks": { get: operation } });
const removed = snapshot("2", { "/a~b/tracks": { post: operation } });

it.effect("flags a removed method even when the path survives", () =>
  Effect.gen(function* () {
    const report = yield* HttpApiSpectral.compare(baseline, removed);
    expect(report).toMatchObject({
      from: "1",
      to: "2",
      passed: false,
      changes: [{ code: "operation-removed", pointer: "/paths/~1a~0b~1tracks/get" }],
    });
  }),
);

const tracks = (required: readonly string[]) => {
  const schema = {
    type: "array",
    items: {
      type: "object",
      required,
      properties: { artist: { type: "string" }, title: { type: "string" } },
    },
  };
  const content = { "application/json": { schema } };
  const get = { responses: { "200": { description: "OK", content } } };
  return { "/tracks": { get } };
};

const original = snapshot("1", tracks(["title", "artist"]));
const revised = snapshot("2", tracks(["title"]));

function* responseChange() {
  const result = yield* HttpApiSpectral.compare(original, revised);
  expect(result.changes).toEqual([
    {
      code: "response-required-removed",
      pointer:
        "/paths/~1tracks/get/responses/200/content/application~1json/schema/items/required/1",
      field: "artist",
    },
  ]);
}

it.effect("detects a lost guarantee on each returned track", () => Effect.gen(responseChange));

function* compatible() {
  const next = snapshot("1.1", {
    ...tracks(["artist", "title"]),
    "/albums": { get: { ...operation, summary: "Albums" } },
  });
  const result = yield* HttpApiSpectral.compare(original, next);
  expect(result).toMatchObject({ passed: true, changes: [] });
}

it.effect("accepts additions and reordered required keys", () => Effect.gen(compatible));

function* unsupported() {
  const content = { "application/json": { schema: { $ref: "#/components/schemas/Track" } } };
  const get = { responses: { "200": { description: "OK", content } } };
  const ref = snapshot("1", { "/tracks": { get } });
  const result = yield* HttpApiSpectral.compare(ref, ref).pipe(Effect.flip);
  expect(result._tag).toBe("SchemaError");
}

it.effect("rejects an unresolved response shape instead of reporting a pass", () =>
  Effect.gen(unsupported),
);

const exchange = (schema: unknown, version: string) => {
  const response = { description: "OK", content: { "application/json": { schema } } };
  return snapshot(version, { "/tracks": { get: { responses: { "200": response } } } });
};

function* responseRemoved() {
  const result = yield* HttpApiSpectral.compare(
    exchange({ type: "string" }, "1"),
    snapshot("2", { "/tracks": { get: { responses: { "204": { description: "Empty" } } } } }),
  );
  expect(result.changes).toEqual([
    { code: "response-removed", pointer: "/paths/~1tracks/get/responses/200" },
  ]);
}

it.effect("flags a removed response even without required fields", () =>
  Effect.gen(responseRemoved),
);

function component(version: string, required: readonly string[], kind: string) {
  const ref = { $ref: "#/components/schemas/Meta" };
  const schema = { type: "object", properties: { "a/b": { type: "array", items: ref } } };
  const Meta = { type: "object", required, properties: { artist: { type: kind } } };
  return { ...exchange(schema, version), components: { schemas: { Meta } } };
}

function* nested() {
  const old = component("1", ["artist"], "string");
  const next = component("2", [], "number");
  const result = yield* HttpApiSpectral.compare(old, next);
  expect(result.changes).toEqual(
    expect.arrayContaining([
      {
        code: "response-required-removed",
        field: "artist",
        pointer:
          "/paths/~1tracks/get/responses/200/content/application~1json/schema/properties/a~1b/items/required/0",
      },
      {
        code: "response-type-changed",
        pointer:
          "/paths/~1tracks/get/responses/200/content/application~1json/schema/properties/a~1b/items/properties/artist/type",
      },
    ]),
  );
}

it.effect("compares nested local schema references in the consuming operation", () =>
  Effect.gen(nested),
);

function input(
  version: string,
  required: readonly string[],
  { mandatory }: { mandatory: boolean },
) {
  const schema = { type: "object", properties: { id: { type: "integer" } }, required };
  const requestBody = { required: mandatory, content: { "application/json": { schema } } };
  const parameters = [
    { name: "limit", in: "query", required: mandatory, schema: { type: "integer" } },
  ];
  return snapshot(version, { "/tracks": { post: { ...operation, requestBody, parameters } } });
}

function* requests() {
  const old = input("1", [], { mandatory: false });
  const next = input("2", ["id"], { mandatory: true });
  const result = yield* HttpApiSpectral.compare(old, next);
  expect(result.changes.map((x) => x.code).sort()).toEqual([
    "request-body-required",
    "request-parameter-required",
    "request-required-added",
  ]);
  const relaxed = yield* HttpApiSpectral.compare(next, old);
  expect(relaxed.passed).toBeTruthy();
}

it.effect("blocks new mandatory input and accepts relaxation", () => Effect.gen(requests));

function* weakened() {
  const old = exchange({ type: "array", items: { type: "string" } }, "1");
  const result = yield* HttpApiSpectral.compare(old, exchange({ type: "array" }, "2"));
  expect(result.changes).toMatchObject([{ code: "response-schema-removed" }]);
  const noMedia = yield* HttpApiSpectral.compare(
    old,
    snapshot("2", { "/tracks": { get: operation } }),
  );
  expect(noMedia.changes).toEqual([
    {
      code: "response-media-removed",
      pointer: "/paths/~1tracks/get/responses/200/content/application~1json",
    },
  ]);
}

it.effect("reports lost item constraints or a removed media type once", () => Effect.gen(weakened));

function* invalidRefs() {
  const local = { $ref: "#/components/schemas/Loop" };
  const loop = { ...exchange(local, "1"), components: { schemas: { Loop: local } } };
  const remote = exchange({ $ref: "https://example.invalid/spec" }, "1");

  for (const doc of [remote, loop]) {
    const error = yield* HttpApiSpectral.compare(doc, doc).pipe(Effect.flip);
    expect(error._tag).toBe("SchemaError");
  }
}

it.effect("fails closed on remote and cyclic references", () => Effect.gen(invalidRefs));

function numeric(kind: string, version: string) {
  const schema = { type: kind };
  const content = { "application/json": { schema } };
  const post = { requestBody: { content }, responses: { "200": { description: "OK", content } } };
  return snapshot(version, { "/tracks": { post } });
}

function* variance() {
  const narrow = numeric("integer", "1");
  const wide = numeric("number", "2");
  const widen = yield* HttpApiSpectral.compare(narrow, wide);
  expect(widen.changes).toMatchObject([{ code: "response-type-changed" }]);
  const restrict = yield* HttpApiSpectral.compare(wide, narrow);
  expect(restrict.changes).toMatchObject([{ code: "request-type-changed" }]);
}

it.effect("allows wider input types and narrower output types", () => Effect.gen(variance));

function choices(values: readonly string[]) {
  const schema = { type: "string", enum: values };
  const content = { "application/json": { schema } };
  const post = { requestBody: { content }, responses: { "200": { description: "OK", content } } };
  return snapshot("1", { "/tracks": { post } });
}

function* valueSets() {
  const narrow = choices(["album"]);
  const wide = choices(["single", "album"]);
  const widen = yield* HttpApiSpectral.compare(narrow, wide);
  expect(widen.changes).toMatchObject([{ code: "response-enum-widened" }]);
  const restrict = yield* HttpApiSpectral.compare(wide, narrow);
  expect(restrict.changes).toMatchObject([{ code: "request-enum-narrowed" }]);
}

it.effect("checks enum membership in the direction of the data", () => Effect.gen(valueSets));

function* inherited() {
  const header = { name: "X-Tenant", in: "header", required: true };
  const old = snapshot("1", {
    "/tracks": {
      parameters: [header],
      get: { ...operation, parameters: [{ ...header, name: "x-tenant", required: false }] },
    },
  });
  const next = snapshot("2", { "/tracks": { parameters: [header], get: operation } });
  const result = yield* HttpApiSpectral.compare(old, next);
  expect(result.changes).toEqual([
    {
      code: "request-parameter-required",
      pointer: "/paths/~1tracks/get/parameters/header/x-tenant",
    },
  ]);
  const removed = yield* HttpApiSpectral.compare(
    next,
    snapshot("3", { "/tracks": { get: operation } }),
  );
  expect(removed.changes).toMatchObject([{ code: "request-parameter-removed" }]);
}

it.effect("honours operation overrides and case-insensitive header identity", () =>
  Effect.gen(inherited),
);

function* malformed() {
  const invalid = exchange(null, "1");
  const failure = yield* HttpApiSpectral.compare(invalid, invalid).pipe(Effect.flip);
  expect(failure._tag).toBe("SchemaError");
}

it.effect("rejects null schema values", () => Effect.gen(malformed));
const optionalText = Schema.optionalKey(Schema.String);
type Text = typeof optionalText | typeof Schema.String;

function library(version: string, artist: Text, page: Text) {
  const meta = Schema.Struct({ artist }).annotate({ identifier: "Meta" });
  const track = Schema.Struct({ meta }).annotate({ identifier: "Track" });
  const endpoint = HttpApiEndpoint.get("list", "/tracks", {
    query: { page },
    success: Schema.Array(track),
  });
  const group = HttpApiGroup.make("catalog").add(endpoint);
  return HttpApi.make("Library").add(group).annotate(OpenApi.Version, version);
}

function* generated() {
  const old = yield* HttpApiSpectral.audit(library("1", Schema.String, optionalText));
  const next = yield* HttpApiSpectral.audit(library("2", optionalText, Schema.String));
  const result = yield* HttpApiSpectral.compare(old.document, next.document);
  expect(result.changes).toEqual([
    {
      code: "response-required-removed",
      pointer:
        "/paths/~1tracks/get/responses/200/content/application~1json/schema/items/properties/meta/required/0",
      field: "artist",
    },
    { code: "request-parameter-required", pointer: "/paths/~1tracks/get/parameters/query/page" },
  ]);
  const relaxed = yield* HttpApiSpectral.compare(next.document, old.document);
  expect(relaxed.passed).toBeTruthy();
}

it.effect("compares two audited Effect contracts through chained component references", () =>
  Effect.gen(generated),
);

function closed(properties: Readonly<Record<string, unknown>>) {
  const schema = { type: "object", additionalProperties: false, properties };
  const content = { "application/json": { schema } };
  const post = { requestBody: { content }, responses: { "204": { description: "OK" } } };
  return snapshot("1", { "/tracks": { post } });
}

function* optionalField() {
  const old = closed({ note: { type: "string" } });
  const next = closed({});
  const result = yield* HttpApiSpectral.compare(old, next);
  expect(result.changes).toMatchObject([{ code: "request-property-removed", field: "note" }]);
  const added = yield* HttpApiSpectral.compare(next, old);
  expect(added.changes).toEqual([]);
}

it.effect("protects optional inputs on closed Effect objects", () => Effect.gen(optionalField));

function* closedContracts() {
  const open = exchange({ type: "object" }, "2");
  const strict = exchange({ type: "object", additionalProperties: false }, "1");
  const result = yield* HttpApiSpectral.compare(strict, open);
  expect(result.changes).toMatchObject([{ code: "response-object-opened" }]);
  const requestBody = { content: { "application/json": { schema: { type: "object" } } } };
  const prior = snapshot("1", { "/tracks": { post: { ...operation, requestBody } } });
  const next = yield* HttpApiSpectral.compare(prior, closed({}));
  expect(next.changes).toMatchObject([
    { code: "response-removed", pointer: "/paths/~1tracks/post/responses/200" },
    { code: "request-object-closed" },
  ]);
  const removed = yield* HttpApiSpectral.compare(
    prior,
    snapshot("2", { "/tracks": { post: operation } }),
  );
  expect(removed.changes).toMatchObject([{ code: "request-media-removed" }]);
}

it.effect("distinguishes object openness from body removal", () => Effect.gen(closedContracts));
