import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const item = Schema.Struct({ name: Schema.String }).annotate({ identifier: "Book" });

const success = HttpApiSchema.WithHeaders(item, {
  "X-Count": Schema.FiniteFromString,
  "x-mode": Schema.optionalKey(Schema.Literal("fast")),
});

const lookup = HttpApiEndpoint.get("read", "/books/:id", {
  params: { id: Schema.String },
  success,
});

const contract = (endpoint: typeof lookup) =>
  HttpApi.make("Store").add(HttpApiGroup.make("books").add(endpoint));

const api = contract(lookup);
const target = { group: "books", endpoint: "read" } as const;
const sample = { name: "Café" };

function* headers() {
  const response = Response.json(sample);
  const verification = HttpApiSpectral.verifyResponse(api, { ...target, response });
  expect(yield* Effect.flip(verification)).toMatchObject({ reason: "invalid-headers" });
}

it.effect("rejects a missing declared response header", () => Effect.gen(headers));

const responseFor = (count: string, mode?: string) => {
  const headers = new Headers({ "x-count": count, "x-extra": "ignored" });

  for (const value of [mode].filter((v) => v !== undefined)) headers.set("X-MODE", value);

  return Response.json(sample, { headers });
};

function* validated() {
  for (const response of [responseFor("2"), responseFor("2", "fast")]) {
    yield* HttpApiSpectral.verifyResponse(api, { ...target, response });
  }

  for (const response of [responseFor("wrong"), responseFor("3", "slow")]) {
    const invalid = HttpApiSpectral.verifyResponse(api, { ...target, response });
    expect(yield* Effect.flip(invalid)).toMatchObject({ reason: "invalid-headers" });
  }
}

it.effect(
  "decodes required and optional fields case-insensitively and ignores transport headers",
  () => Effect.gen(validated),
);

function* size() {
  const response = responseFor("1");
  const length = (yield* Effect.promise(() => response.clone().arrayBuffer())).byteLength;
  yield* HttpApiSpectral.verifyResponse(api, { ...target, response, maxBodyBytes: length });
  const over = HttpApiSpectral.verifyResponse(api, {
    ...target,
    response,
    maxBodyBytes: length - 1,
  });
  expect(yield* Effect.flip(over)).toMatchObject({ reason: "body-too-large" });
  expect(response.bodyUsed).toBeFalsy();
}

it.effect("bounds the UTF-8 payload in bytes while keeping the original readable", () =>
  Effect.gen(size),
);

function* override() {
  const hidden = contract(lookup.annotate(OpenApi.Override, { responses: {} }));
  const response = responseFor("1");
  yield* HttpApiSpectral.verifyResponse(hidden, { ...target, response });
  const checked = HttpApiSpectral.verifyResponse(hidden, {
    ...target,
    response,
    checkOpenApi: true,
  });
  expect(yield* Effect.flip(checked)).toMatchObject({ reason: "openapi-status" });
}

it.effect("detects a removed response in the published operation when requested", () =>
  Effect.gen(override),
);

function* changes() {
  const options = { ...target, response: responseFor("2"), checkOpenApi: true } as const;
  yield* HttpApiSpectral.verifyResponse(api, options);
  const summary = contract(lookup.annotate(OpenApi.Override, { summary: "Book" }));
  yield* HttpApiSpectral.verifyResponse(summary, options);
  const original = OpenApi.fromApi(api).paths["/books/{id}"]?.get?.responses[200];
  const changed = (changes: Readonly<Record<string, unknown>>) =>
    contract(
      lookup.annotate(OpenApi.Override, { responses: { 200: { ...original, ...changes } } }),
    );
  yield* HttpApiSpectral.verifyResponse(changed({ description: "OK" }), options);
  const scenarios = [
    [changed({ headers: {} }), "openapi-headers"],
    [changed({ content: {} }), "openapi-media-type"],
    [
      changed({ content: { "application/json": { schema: { type: "string" } } } }),
      "openapi-schema",
    ],
    [api.annotate(OpenApi.Override, { paths: {} }), "openapi-operation"],
    [
      api.annotate(OpenApi.Transform, (spec) => ({
        ...spec,
        components: { schemas: { Book: { type: "integer" } } },
      })),
      "openapi-schema",
    ],
  ] as const;

  for (const [candidate, reason] of scenarios) {
    const check = HttpApiSpectral.verifyResponse(candidate, options);
    expect(yield* Effect.flip(check)).toMatchObject({ reason });
  }
}

it.effect(
  "compares response media, headers and reachable components while allowing editorial overrides",
  () => Effect.gen(changes),
);

function* invalidLimits() {
  for (const maxBodyBytes of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    const check = HttpApiSpectral.verifyResponse(api, {
      ...target,
      response: responseFor("1"),
      maxBodyBytes,
    });
    expect(yield* Effect.flip(check)).toMatchObject({ reason: "invalid-body-limit" });
  }
}

it.effect("rejects invalid byte budgets", () => Effect.gen(invalidLimits));

function* chunks() {
  const bytes = new TextEncoder().encode('{"name":"Café"}');
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));

      controller.close();
    },
  });
  const response = new Response(stream, {
    headers: { "Content-Type": "application/json", "content-length": "1", "x-count": "1" },
  });
  const over = HttpApiSpectral.verifyResponse(api, {
    ...target,
    response,
    maxBodyBytes: bytes.length - 1,
  });
  expect(yield* Effect.flip(over)).toMatchObject({ reason: "body-too-large" });
  yield* HttpApiSpectral.verifyResponse(api, { ...target, response, maxBodyBytes: bytes.length });
  expect(yield* Effect.promise(() => response.json())).toEqual(sample);
}

it.effect(
  "counts actual chunks across a split UTF-8 character despite a misleading Content-Length",
  () => Effect.gen(chunks),
);

function* early() {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(Uint8Array.of(1, 2));
    },
  });
  const response = new Response(stream, {
    headers: { "content-type": "application/json", "x-count": "2" },
  });
  const check = HttpApiSpectral.verifyResponse(api, { ...target, response, maxBodyBytes: 1 });
  expect(yield* Effect.flip(check)).toMatchObject({ reason: "body-too-large" });
  yield* Effect.promise(() => response.body?.cancel() ?? Promise.resolve());
}

it.effect("stops on overflow before end of stream", () => Effect.gen(early));

function* empty() {
  const error = Schema.Struct({ count: Schema.Number }).pipe(
    HttpApiSchema.encodeToWithHeaders(
      { body: HttpApiSchema.Empty(404), headers: { "x-retry": Schema.Int } },
      {
        decode: ({ headers }) => ({ count: headers["x-retry"] }),
        encode: ({ count }) => ({ body: undefined, headers: { "x-retry": count } }),
      },
    ),
  );
  const endpoint = HttpApiEndpoint.get("read", "/books", { error });
  const service = HttpApi.make("Store").add(HttpApiGroup.make("books").add(endpoint));
  const check = (value: string) =>
    HttpApiSpectral.verifyResponse(service, {
      ...target,
      response: new Response(null, { status: 404, headers: { "X-Retry": value } }),
      checkOpenApi: true,
      maxBodyBytes: 0,
    });
  yield* check("1");
  expect(yield* Effect.flip(check("1.5"))).toMatchObject({ reason: "invalid-headers" });
}

it.effect("checks encodeToWithHeaders on an empty error with a zero budget", () =>
  Effect.gen(empty),
);

function* defaultBudget() {
  const endpoint = HttpApiEndpoint.get("read", "/text", {
    success: Schema.String.pipe(HttpApiSchema.asText()),
  });
  const service = HttpApi.make("Store").add(HttpApiGroup.make("books").add(endpoint));
  const limit = 1_048_576;
  const atLimit = new Response("a".repeat(limit));
  yield* HttpApiSpectral.verifyResponse(service, { ...target, response: atLimit });
  const response = new Response("b".repeat(limit + 1));
  const check = HttpApiSpectral.verifyResponse(service, { ...target, response });
  expect(yield* Effect.flip(check)).toMatchObject({ reason: "body-too-large" });
  yield* HttpApiSpectral.verifyResponse(service, { ...target, response, maxBodyBytes: limit + 1 });
}

it.effect("defaults to exactly one MiB and permits an explicit higher budget", () =>
  Effect.gen(defaultBudget),
);

function* scoped() {
  const conflict = Schema.Struct({ message: Schema.String }).pipe(HttpApiSchema.status(409));
  const error = HttpApiSchema.WithHeaders(conflict, { "x-conflict": Schema.Literal("duplicate") });
  const endpoint = HttpApiEndpoint.get("read", "/variant", { success, error });
  const service = HttpApi.make("Store").add(HttpApiGroup.make("books").add(endpoint));
  const check = (headers: Headers) =>
    HttpApiSpectral.verifyResponse(service, {
      ...target,
      response: Response.json({ message: "duplicate" }, { status: 409, headers }),
    });
  yield* check(new Headers({ "x-conflict": "duplicate" }));
  const mismatch = check(new Headers({ "x-count": "1" }));
  expect(yield* Effect.flip(mismatch)).toMatchObject({ reason: "invalid-headers" });
}

it.effect("checks only the headers of the observed status", () => Effect.gen(scoped));
