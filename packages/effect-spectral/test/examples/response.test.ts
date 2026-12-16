import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
} from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const missing = HttpApiError.NotFound.pipe(HttpApiSchema.asProblem({ title: "Not Found" }));
const book = Schema.Struct({ title: Schema.String });

const lookup = HttpApiEndpoint.get("find", "/books/:id", {
  params: { id: Schema.String },
  success: book,
  error: missing,
});

const group = HttpApiGroup.make("books").add(lookup);
const api = HttpApi.make("Library").add(group);

const verify = (response: Response) =>
  HttpApiSpectral.verifyResponse(api, { group: "books", endpoint: "find", response });

const body = { type: "about:blank", title: "Not Found", status: 404 };
const problem = { status: 404, headers: { "content-type": "application/problem+json" } };

function* drift() {
  const response = Response.json(body, problem);
  expect(yield* verify(response)).toMatchObject({
    method: "GET",
    path: "/books/:id",
    status: 404,
    mediaType: "application/problem+json",
  });
  expect(response.bodyUsed).toBeFalsy();
  expect(
    yield* Effect.flip(verify(Response.json(body, { ...problem, status: 500 }))),
  ).toMatchObject({ reason: "undocumented-status" });
  expect(yield* Effect.flip(verify(Response.json(body, { status: 404 })))).toMatchObject({
    reason: "undocumented-media-type",
  });
  expect(
    yield* Effect.flip(verify(Response.json({ ...body, status: 500 }, problem))),
  ).toMatchObject({ reason: "problem-status" });
}

it.effect("checks the native 404 and rejects all three P9 drift controls", () => Effect.gen(drift));

function* shapes() {
  const valid = Response.json(
    { title: "A" },
    { headers: { "Content-Type": "Application/JSON; charset=utf-8" } },
  );
  expect((yield* verify(valid)).mediaType).toBe("application/json");
  const malformed = new Response("{", { headers: { "content-type": "application/json" } });
  expect(yield* Effect.flip(verify(malformed))).toMatchObject({ reason: "invalid-json" });

  for (const payload of [{}, { title: 42 }, { title: "A", secret: true }, null]) {
    const failure = yield* Effect.flip(verify(Response.json(payload)));
    expect(failure).toMatchObject({
      _tag: "ResponseContractError",
      reason: "invalid-body",
      group: "books",
      endpoint: "find",
      status: 200,
    });
    expect(failure).not.toHaveProperty("cause");
  }
}

it.effect("validates encoded JSON, including extra fields, without retaining payloads", () =>
  Effect.gen(shapes),
);

const text = Schema.Literal("available").pipe(HttpApiSchema.asText());
const binary = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array());
const formats = HttpApiEndpoint.get("read", "/read", { success: [book, text, binary] });
const empty = HttpApiEndpoint.get("empty", "/empty", { success: HttpApiSchema.Empty(200) });
const formatsApi = HttpApi.make("Format").add(HttpApiGroup.make("formats").add(formats, empty));

function* negotiation() {
  const response = new Response("available");
  const settings = { group: "formats", endpoint: "read", response } as const;
  const checked = yield* HttpApiSpectral.verifyResponse(formatsApi, {
    ...settings,
    expectedMediaType: "text/plain",
  });
  expect(checked.mediaType).toBe("text/plain");
  const unexpected = HttpApiSpectral.verifyResponse(formatsApi, {
    ...settings,
    expectedMediaType: "application/json",
  });
  expect(yield* Effect.flip(unexpected)).toMatchObject({ reason: "unexpected-media-type" });
  const status = HttpApiSpectral.verifyResponse(formatsApi, { ...settings, expectedStatus: 404 });
  expect(yield* Effect.flip(status)).toMatchObject({ reason: "unexpected-status" });
  const wrong = HttpApiSpectral.verifyResponse(formatsApi, {
    ...settings,
    response: new Response("unavailable"),
  });
  expect(yield* Effect.flip(wrong)).toMatchObject({ reason: "invalid-body" });
  const bytes = new Response(new Uint8Array([1]), {
    headers: { "content-type": "application/octet-stream" },
  });
  const unsupported = HttpApiSpectral.verifyResponse(formatsApi, { ...settings, response: bytes });
  expect(yield* Effect.flip(unsupported)).toMatchObject({ reason: "unsupported-encoding" });
}

it.effect("checks a selected representation and rejects unsupported encodings", () =>
  Effect.gen(negotiation),
);

function* noBody() {
  const target = { group: "formats", endpoint: "empty" } as const;
  const response = new Response(null);
  expect(
    (yield* HttpApiSpectral.verifyResponse(formatsApi, { ...target, response })).mediaType,
  ).toBeNull();
  const extra = HttpApiSpectral.verifyResponse(formatsApi, {
    ...target,
    response: new Response(new Uint8Array([1])),
  });
  expect(yield* Effect.flip(extra)).toMatchObject({ reason: "unexpected-body" });
}

it.effect("checks empty responses independently of JSON defaults", () => Effect.gen(noBody));

const encoded = HttpApiEndpoint.get("encoded", "/encoded", {
  success: Schema.Struct({ id: Schema.NumberFromString }),
});

const encodedApi = HttpApi.make("Encoded").add(HttpApiGroup.make("ids").add(encoded));

function* encodedBody() {
  const target = { group: "ids", endpoint: "encoded" } as const;
  const response = Response.json({ id: "1" });
  yield* HttpApiSpectral.verifyResponse(encodedApi, { ...target, response });
  const decoded = HttpApiSpectral.verifyResponse(encodedApi, {
    ...target,
    response: Response.json({ id: 1 }),
  });
  expect(yield* Effect.flip(decoded)).toMatchObject({ reason: "invalid-body" });
  yield* Effect.promise(() => response.text());
  const used = HttpApiSpectral.verifyResponse(encodedApi, { ...target, response });
  expect(yield* Effect.flip(used)).toMatchObject({ reason: "body-unavailable" });
}

it.effect("checks wire values before transformations and rejects consumed responses", () =>
  Effect.gen(encodedBody),
);
