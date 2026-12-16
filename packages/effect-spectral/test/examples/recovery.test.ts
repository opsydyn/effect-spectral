import { expect, it } from "@effect/vitest";
import { Effect, Fiber, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { TestClock } from "effect/testing";

import { HttpApiSpectral } from "../../src/index.js";

const success = HttpApiSchema.StreamSse({ data: Schema.Int });
const endpoint = HttpApiEndpoint.get("updates", "/updates", { success });
const api = HttpApi.make("Feed").add(HttpApiGroup.make("feed").add(endpoint));

const target = {
  group: "feed",
  endpoint: "updates",
  streamSampleSize: 2,
  maxReconnects: 1,
  checkOpenApi: true,
} as const;

const events = (body: string) =>
  new Response(body, { headers: { "content-type": "text/event-stream" } });

function* recover() {
  const ids: Array<string | null> = [];
  const signals: Array<AbortSignal> = [];
  const replies = [events("id: a\ndata: 1\n\nretry: 50\n\n"), events("id: b\ndata: 2\n\n")];
  const journey = HttpApiSpectral.verifySse(api, {
    ...target,
    connect: ({ headers, signal, attempt }) => {
      ids.push(headers.get("last-event-id"));
      signals.push(signal);
      return Promise.resolve(replies[attempt - 1] ?? events(""));
    },
  });
  const fiber = yield* Effect.forkChild(journey);
  yield* TestClock.adjust(49);
  expect(ids).toEqual([null]);
  yield* TestClock.adjust(1);
  expect(yield* Fiber.join(fiber)).toEqual({ count: 2, attempts: 2 });
  expect(ids).toEqual([null, "a"]);
  expect(signals.every((signal) => signal.aborted)).toBeTruthy();
}

it.effect("reconnects after the requested delay with the last validated ID", () =>
  Effect.gen(recover),
);

function* cancel(stage: "connect" | "read" | "backoff") {
  const signals: AbortSignal[] = [];
  const pending = new Promise<Response>(() => undefined);
  const body = new ReadableStream<Uint8Array>();
  const responses = {
    connect: pending,
    read: Promise.resolve(new Response(body, { headers: { "content-type": "text/event-stream" } })),
    backoff: Promise.resolve(events("")),
  };
  const task = HttpApiSpectral.verifySse(api, {
    ...target,
    connect: ({ signal }) => {
      signals.push(signal);
      return responses[stage];
    },
  });
  const fiber = yield* Effect.forkChild(task);
  yield* TestClock.adjust(1);
  yield* Fiber.interrupt(fiber);
  yield* TestClock.adjust(2000);
  expect(signals).toHaveLength(1);
  expect(signals[0]?.aborted).toBeTruthy();
}

for (const stage of ["connect", "read", "backoff"] as const) {
  it.effect(`interrupts ${stage} without reopening`, () => Effect.gen(() => cancel(stage)));
}

function* failures() {
  const ids: Array<string | null> = [];
  const replies = [
    () => Promise.reject(new Error("offline")),
    () => Promise.resolve(events("id: a\ndata: 1\n\n")),
    () => Promise.resolve(events("id:\ndata: 2\n\n")),
    () => Promise.resolve(events("data: 3\n\n")),
  ];
  const task = HttpApiSpectral.verifySse(api, {
    ...target,
    streamSampleSize: 3,
    maxReconnects: 3,
    retryDelayMs: 0,
    connect: ({ headers, attempt }) => {
      ids.push(headers.get("last-event-id"));
      return replies[attempt - 1]?.() ?? Promise.reject();
    },
  });
  const fiber = yield* Effect.forkChild(task);
  yield* TestClock.adjust(10);
  expect(yield* Fiber.join(fiber)).toEqual({ attempts: 4, count: 3 });
  expect(ids).toEqual([null, null, "a", null]);
}

it.effect("recovers from failed connections and EOF and honours an empty ID reset", () =>
  Effect.gen(failures),
);

function* terminal() {
  for (const [reply, reason] of [
    [events("data: false\n\n"), "invalid-event"],
    [events("event: effect/http-api/stream/failure\ndata: {}\n\n"), "stream-failure"],
    [new Response(null, { status: 204 }), "undocumented-status"],
  ] as const) {
    const attempts: number[] = [];
    const task = HttpApiSpectral.verifySse(api, {
      ...target,
      connect: ({ attempt }) => {
        attempts.push(attempt);
        return Promise.resolve(reply);
      },
    });
    expect(yield* Effect.flip(task)).toMatchObject({ reason });
    expect(attempts).toEqual([1]);
  }
}

it.effect("never hides bad data, declared stream failures or HTTP 204 behind retries", () =>
  Effect.gen(terminal),
);

function* limits() {
  const calls: number[] = [];
  const connect = ({ attempt }: { readonly attempt: number }) => {
    calls.push(attempt);
    return Promise.reject(new Error("offline"));
  };
  const invalid = HttpApiSpectral.verifySse(api, { ...target, maxReconnects: -1, connect });
  expect(yield* Effect.flip(invalid)).toMatchObject({ reason: "invalid-options" });
  expect(calls).toEqual([]);
  const run = HttpApiSpectral.verifySse(api, { ...target, connect });
  const failed = Effect.flip(run);
  const fiber = yield* Effect.forkChild(failed);
  yield* TestClock.adjust(1000);
  expect(yield* Fiber.join(fiber)).toMatchObject({ reason: "connect-failed" });
  expect(calls).toEqual([1, 2]);
}

it.effect("validates budgets before opening and returns the final error at exhaustion", () =>
  Effect.gen(limits),
);

function* disconnected() {
  const failed = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error("disconnected"));
    },
  });
  const first = new Response(failed, { headers: { "content-type": "text/event-stream" } });
  const next = events("data: 1\n\ndata: 2\n\n");
  const replies = [first, next];
  const run = HttpApiSpectral.verifySse(api, {
    ...target,
    connect: ({ attempt }) => Promise.resolve(replies[attempt - 1] ?? next),
  });
  const fiber = yield* Effect.forkChild(run);
  yield* TestClock.adjust(1000);
  expect(yield* Fiber.join(fiber)).toEqual({ attempts: 2, count: 2 });
}

it.effect("recovers after a transport read failure", () => Effect.gen(disconnected));

function* guard() {
  const route = HttpApiEndpoint.get("updates", "/updates", { success: Schema.Int });
  const buffered = HttpApi.make("Feed").add(HttpApiGroup.make("feed").add(route));
  const wrong = HttpApiSpectral.verifySse(buffered, {
    ...target,
    connect: () => Promise.resolve(Response.json(1)),
  });
  expect(yield* Effect.flip(wrong)).toMatchObject({ reason: "expected-sse" });
  const limited = HttpApiSpectral.verifySse(api, {
    ...target,
    maxBodyBytes: 1,
    connect: () => Promise.resolve(events("data: 1\n\n")),
  });
  expect(yield* Effect.flip(limited)).toMatchObject({ reason: "body-too-large" });
}

it.effect("enforces SSE declarations and per-attempt byte limits", () => Effect.gen(guard));

function* partial() {
  const reset = Promise.withResolvers<void>();
  const observed: Array<string | null> = [];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("id: first\ndata: 1\n\n"));
      void reset.promise.then(() => controller.error(new Error("reset")));
    },
  });
  const stream = new Response(body, { headers: { "content-type": "text/event-stream" } });
  const next = events("data: 2\n\n");
  const replies = [stream, next];
  const run = HttpApiSpectral.verifySse(api, {
    ...target,
    connect: ({ headers, attempt }) => {
      observed.push(headers.get("last-event-id"));
      return Promise.resolve(replies[attempt - 1] ?? next);
    },
  });
  const fiber = yield* Effect.forkChild(run);
  yield* TestClock.adjust(1);
  reset.resolve();
  yield* TestClock.adjust(1000);
  expect(yield* Fiber.join(fiber)).toEqual({ count: 2, attempts: 2 });
  expect(observed).toEqual([null, "first"]);
}

it.effect("retains validated progress when the connection fails mid-stream", () =>
  Effect.gen(partial),
);

function* invalidId() {
  const attempts: number[] = [];
  const run = HttpApiSpectral.verifySse(api, {
    ...target,
    connect: ({ attempt }) => {
      attempts.push(attempt);
      return Promise.resolve(events("id: a \ndata: 1\n\n"));
    },
  });
  const failure = Effect.flip(run);
  const fiber = yield* Effect.forkChild(failure);
  yield* TestClock.adjust(1000);
  expect(yield* Fiber.join(fiber)).toMatchObject({ reason: "invalid-event-id" });
  expect(attempts).toEqual([1]);
}

it.effect("does not reconnect with an event ID silently changed by Headers", () =>
  Effect.gen(invalidId),
);
