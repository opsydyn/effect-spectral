import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const item = Schema.Struct({ id: Schema.Int });

const head = HttpApiEndpoint.head("metadata", "/items", {
  success: HttpApiSchema.WithHeaders(item, { etag: Schema.String }),
});

const records = HttpApiEndpoint.get("records", "/records", {
  success: [item, HttpApiSchema.StreamNdjson({ schema: item, maxElementBytes: 32 })],
});

const events = HttpApiEndpoint.get("events", "/events", {
  success: HttpApiSchema.StreamSse({ data: item }),
});

const bytes = HttpApiEndpoint.get("bytes", "/bytes", {
  success: HttpApiSchema.StreamUint8Array({
    contentType: ["application/octet-stream", "audio/wav"],
  }),
});

const api = HttpApi.make("Feed").add(HttpApiGroup.make("feed").add(head, records, events, bytes));

function* metadata() {
  const target = { group: "feed", endpoint: "metadata", checkOpenApi: true } as const;
  const headers = { "content-type": "application/json", "content-length": "100", etag: "abc" };

  for (const response of [
    new Response(null, { headers }),
    new Response(null, { headers: { etag: "abc" } }),
  ]) {
    expect(yield* HttpApiSpectral.verifyResponse(api, { ...target, response })).toMatchObject({
      method: "HEAD",
    });
  }

  const body = HttpApiSpectral.verifyResponse(api, {
    ...target,
    response: new Response(Uint8Array.of(239, 187, 191), { headers }),
  });
  expect(yield* Effect.flip(body)).toMatchObject({ reason: "unexpected-body" });
  const missing = HttpApiSpectral.verifyResponse(api, { ...target, response: new Response(null) });
  expect(yield* Effect.flip(missing)).toMatchObject({ reason: "invalid-headers" });
}

it.effect("checks HEAD representation metadata and forbids even a BOM", () => Effect.gen(metadata));

const wire = (value: string, type: string) =>
  new Response(value, { headers: { "content-type": type } });

const lines = (value: string) => wire(value, "application/x-ndjson");
const sse = (value: string) => wire(value, "text/event-stream; charset=utf-8");

function* finite() {
  const target = { group: "feed", endpoint: "records", checkOpenApi: true } as const;
  const response = lines('{"id":1}\n\n{"id":2}\r\n');
  const result = yield* HttpApiSpectral.verifyResponse(api, { ...target, response });
  expect(result).toMatchObject({ stream: { mode: "ndjson", count: 2, coverage: "complete" } });
  expect(response.bodyUsed).toBeFalsy();
  yield* HttpApiSpectral.verifyResponse(api, { ...target, response: Response.json({ id: 1 }) });

  for (const value of ['{"id":1}\n{"id":false}\n', "{broken}\n", " ".repeat(33) + '{"id":1}\n']) {
    const invalid = HttpApiSpectral.verifyResponse(api, { ...target, response: lines(value) });
    expect(yield* Effect.flip(invalid)).toMatchObject({ reason: "invalid-record" });
  }
}

it.effect("checks every NDJSON record and keeps negotiated JSON working", () => Effect.gen(finite));

function* live() {
  const target = { group: "feed", endpoint: "events", checkOpenApi: true } as const;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of new TextEncoder().encode(
        ': ping\r\n\r\nid: 1\r\ndata: {"id":\r\ndata: 2}\r\n\r\n',
      ))
        controller.enqueue(Uint8Array.of(byte));
    },
  });
  const response = new Response(stream, { headers: { "content-type": "text/event-stream" } });
  const sample = yield* HttpApiSpectral.verifyResponse(api, {
    ...target,
    response,
    streamSampleSize: 1,
  });
  expect(sample).toMatchObject({ stream: { mode: "sse", count: 1, coverage: "sample" } });
  expect(response.bodyUsed).toBeFalsy();
  yield* Effect.promise(() => response.body?.cancel() ?? Promise.resolve());
  const malformed = HttpApiSpectral.verifyResponse(api, {
    ...target,
    response: sse('data: {"id":"bad"}\n\n'),
  });
  expect(yield* Effect.flip(malformed)).toMatchObject({ reason: "invalid-event" });
  const short = HttpApiSpectral.verifyResponse(api, {
    ...target,
    response: sse(": ping\n\n"),
    streamSampleSize: 1,
  });
  expect(yield* Effect.flip(short)).toMatchObject({ reason: "short-stream" });
}

it.effect("samples live SSE across split chunks and counts only dispatched events", () =>
  Effect.gen(live),
);

function* binary() {
  const response = new Response(Uint8Array.of(0, 255, 128, 42), {
    headers: { "content-type": "audio/wav" },
  });
  const options = { group: "feed", endpoint: "bytes", response, checkOpenApi: true } as const;
  const full = yield* HttpApiSpectral.verifyResponse(api, options);
  expect(full.stream).toEqual({ mode: "uint8array", count: 4, coverage: "complete" });
  const part = yield* HttpApiSpectral.verifyResponse(api, {
    ...options,
    maxBodyBytes: 2,
    streamSampleSize: 2,
  });
  expect(part.stream).toEqual({ mode: "uint8array", count: 2, coverage: "sample" });
  const over = HttpApiSpectral.verifyResponse(api, { ...options, maxBodyBytes: 3 });
  expect(yield* Effect.flip(over)).toMatchObject({ reason: "body-too-large" });

  for (const streamSampleSize of [0, -1, 0.1, Infinity]) {
    const invalid = HttpApiSpectral.verifyResponse(api, { ...options, streamSampleSize });
    expect(yield* Effect.flip(invalid)).toMatchObject({ reason: "invalid-stream-sample" });
  }

  expect(yield* Effect.promise(() => response.bytes())).toEqual(Uint8Array.of(0, 255, 128, 42));
}

it.effect("bounds opaque bytes independently of text decoding and transport chunk sizes", () =>
  Effect.gen(binary),
);

function* controls() {
  const options = { group: "feed", endpoint: "events" } as const;

  for (const [value, reason] of [
    ["retry: 1000\n\n", "stream-retry"],
    ["event: effect/http-api/stream/failure\ndata: {}\n\n", "stream-failure"],
    ["data: bad\n\n", "invalid-event"],
  ] as const) {
    const check = HttpApiSpectral.verifyResponse(api, { ...options, response: sse(value) });
    expect(yield* Effect.flip(check)).toMatchObject({ reason });
  }

  const response = sse('data: {"id":1}\n\ndata: bad\n\n');
  const first = yield* HttpApiSpectral.verifyResponse(api, {
    ...options,
    response,
    streamSampleSize: 1,
  });
  expect(first.stream?.count).toBe(1);
  const all = HttpApiSpectral.verifyResponse(api, { ...options, response });
  expect(yield* Effect.flip(all)).toMatchObject({ reason: "invalid-event" });
}

it.effect("distinguishes retry, failure and invalid data beyond an SSE sample", () =>
  Effect.gen(controls),
);

function* named() {
  const codec = Schema.Struct({
    event: Schema.Literal("stock"),
    id: Schema.optional(Schema.String),
    data: Schema.String,
  });
  const stream = HttpApiSchema.StreamSse({ events: codec }).pipe(HttpApiSchema.status(206));
  const success = HttpApiSchema.WithHeaders(stream, { "x-feed": Schema.Literal("stock") });
  const route = HttpApiEndpoint.get("stock", "/stock", { success });
  const service = HttpApi.make("Stock").add(HttpApiGroup.make("feed").add(route));
  const check = (name: string, feed: string, status: number) =>
    HttpApiSpectral.verifyResponse(service, {
      group: "feed",
      endpoint: "stock",
      checkOpenApi: true,
      response: new Response(`event: ${name}\ndata: Café\n\n`, {
        status,
        headers: { "content-type": "text/event-stream", "x-feed": feed },
      }),
    });
  expect((yield* check("stock", "stock", 206)).stream).toEqual({
    mode: "sse",
    count: 1,
    coverage: "complete",
  });
  expect(yield* Effect.flip(check("news", "stock", 206))).toMatchObject({
    reason: "invalid-event",
  });
  expect(yield* Effect.flip(check("stock", "news", 206))).toMatchObject({
    reason: "invalid-headers",
  });
  expect(yield* Effect.flip(check("stock", "stock", 200))).toMatchObject({
    reason: "undocumented-status",
  });
}

it.effect("honours named event codecs, declared headers and non-default stream status", () =>
  Effect.gen(named),
);

function* boundaries() {
  const options = { group: "feed", endpoint: "records" } as const;
  const valid = ['{"id":1}', ""].join("\n");
  const response = lines(valid + "bad\n");
  const sample = yield* HttpApiSpectral.verifyResponse(api, {
    ...options,
    response,
    streamSampleSize: 1,
  });
  expect(sample.stream?.coverage).toBe("sample");
  const limited = HttpApiSpectral.verifyResponse(api, {
    ...options,
    response: lines(valid),
    maxBodyBytes: valid.length - 1,
  });
  expect(yield* Effect.flip(limited)).toMatchObject({ reason: "body-too-large" });
  const buffered = HttpApiSpectral.verifyResponse(api, {
    ...options,
    response: Response.json({ id: 1 }),
    streamSampleSize: 1,
  });
  expect(yield* Effect.flip(buffered)).toMatchObject({ reason: "invalid-stream-sample" });
  const failed = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error("transport"));
    },
  });
  const unreadable = new Response(failed, { headers: { "content-type": "application/x-ndjson" } });
  const interrupted = HttpApiSpectral.verifyResponse(api, { ...options, response: unreadable });
  expect(yield* Effect.flip(interrupted)).toMatchObject({ reason: "body-unavailable" });
}

it.effect("checks only requested records and distinguishes transport and budget failures", () =>
  Effect.gen(boundaries),
);

function* publication() {
  const original = OpenApi.fromApi(api);
  const operation = original.paths["/events"]?.get;
  const response = operation?.responses[200];
  const schema = response?.content?.["text/event-stream"]?.schema;
  const changed = api.annotate(OpenApi.Override, {
    paths: {
      "/events": {
        get: {
          ...operation,
          responses: {
            200: { ...response, content: { "text/event-stream": { schema } } },
          },
        },
      },
    },
  });
  const verify = HttpApiSpectral.verifyResponse(changed, {
    group: "feed",
    endpoint: "events",
    checkOpenApi: true,
    response: sse('data: {"id":1}\n\n'),
  });
  expect(yield* Effect.flip(verify)).toMatchObject({ reason: "openapi-schema" });
}

it.effect("detects removed x-effect-stream even with unchanged event schema", () =>
  Effect.gen(publication),
);

function* fallback() {
  const options = {
    group: "feed",
    endpoint: "records",
    response: new Response(null, { headers: { "content-type": "application/x-ndjson" } }),
  } as const;
  const checked = yield* HttpApiSpectral.verifyResponse(api, { ...options, requestMethod: "HEAD" });
  expect(checked.method).toEqual("HEAD");
  expect(checked.stream).toBeUndefined();
  const mismatch = HttpApiSpectral.verifyResponse(api, { ...options, requestMethod: "POST" });
  expect(yield* Effect.flip(mismatch)).toMatchObject({ reason: "unexpected-method" });
  const sample = HttpApiSpectral.verifyResponse(api, {
    ...options,
    requestMethod: "HEAD",
    streamSampleSize: 1,
  });
  expect(yield* Effect.flip(sample)).toMatchObject({ reason: "invalid-stream-sample" });
}

it.effect(
  "checks an explicit HEAD request routed to GET without inferring it from an empty body",
  () => Effect.gen(fallback),
);

function* absent() {
  const response = new Response(null, { headers: { "content-type": "text/event-stream" } });
  const target = { group: "feed", endpoint: "events", response } as const;
  const complete = yield* HttpApiSpectral.verifyResponse(api, target);
  expect(complete.stream).toEqual({ mode: "sse", coverage: "complete", count: 0 });
  const requested = HttpApiSpectral.verifyResponse(api, { ...target, streamSampleSize: 1 });
  expect(yield* Effect.flip(requested)).toMatchObject({ reason: "short-stream" });
}

it.effect("counts a null stream body as zero and rejects a requested sample", () =>
  Effect.gen(absent),
);
