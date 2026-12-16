import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { HttpApiSpectral } from "../../src/index.js";

const client = Schema.fromJsonString(Schema.Struct({ subscribe: Schema.String }));
const server = Schema.fromJsonString(Schema.Struct({ price: Schema.Int }));
const open = { type: "open" } as const;
const subscribe = { type: "message", from: "client", data: '{"subscribe":"book"}' } as const;
const price = { type: "message", from: "server", data: '{"price":10}' } as const;
const leave = { type: "close", from: "client", code: 1000 } as const;
const reply = { type: "close", from: "server", code: 1000 } as const;

const contract = {
  client,
  server,
  expectedMessages: [
    { from: "client" },
    { from: "server", schema: Schema.fromJsonString(Schema.Struct({ price: Schema.Literal(10) })) },
  ],
  expectedClose: { client: 1000, server: 1000 },
  events: [open, subscribe, price, leave, reply],
} as const;

function* session() {
  const result = yield* HttpApiSpectral.verifyWebSocketConversation(contract);
  expect(result).toEqual({
    state: "closed",
    messages: { client: 1, server: 1 },
    closeCodes: { client: 1000, server: 1000 },
  });
  const wrong = HttpApiSpectral.verifyWebSocketConversation({
    ...contract,
    events: [open, price, subscribe, leave, reply],
  });
  expect(yield* Effect.flip(wrong)).toMatchObject({ reason: "unexpected-message", index: 1 });
}

it.effect("checks a subscription and reply in order and both close codes", () =>
  Effect.gen(session),
);

const verify = HttpApiSpectral.verifyWebSocketConversation;

function* messages() {
  for (const data of ['{"price":11}', '{"price":false}', "broken", '{"price":10,"extra":1}']) {
    const bad = verify({
      ...contract,
      events: [open, subscribe, { ...price, data }, leave, reply],
    });
    expect(yield* Effect.flip(bad)).toMatchObject({ reason: "invalid-message", index: 2 });
  }

  const request = verify({
    ...contract,
    events: [open, { ...subscribe, data: price.data }, price, leave, reply],
  });
  expect(yield* Effect.flip(request)).toMatchObject({ reason: "invalid-message", index: 1 });
  const early = verify({ ...contract, events: [open, subscribe, reply, leave] });
  expect(yield* Effect.flip(early)).toMatchObject({ reason: "missing-message", index: 2 });
  const extra = verify({ ...contract, events: [open, subscribe, price, price, leave, reply] });
  expect(yield* Effect.flip(extra)).toMatchObject({ reason: "unexpected-message", index: 3 });
}

it.effect("constrains both message directions and each expected step", () => Effect.gen(messages));

function* binary() {
  const send = { ...subscribe, data: Uint8Array.of(0, 255) };
  const receive = { ...price, data: "é" };
  const settings = {
    client: Schema.Uint8Array,
    server: Schema.String,
    events: [open, send, send, receive, reply, leave],
    maxMessageBytes: 2,
  };
  expect((yield* verify(settings)).messages).toEqual({ client: 2, server: 1 });

  for (const [event, index] of [
    [send, 1],
    [receive, 1],
  ] as const) {
    const overflow = verify({ ...settings, events: [open, event], maxMessageBytes: 1 });
    expect(yield* Effect.flip(overflow)).toMatchObject({ reason: "message-too-large", index });
  }

  const mixed = verify({ ...settings, events: [open, { ...send, data: "a" }] });
  expect(yield* Effect.flip(mixed)).toMatchObject({ reason: "invalid-message" });

  for (const maxMessageBytes of [-1, NaN, 0.1, Infinity]) {
    expect(yield* Effect.flip(verify({ ...settings, maxMessageBytes }))).toMatchObject({
      reason: "invalid-limit",
    });
  }
}

it.effect("counts binary and UTF-8 bytes and permits multiple sends", () => Effect.gen(binary));

function* codes() {
  for (const code of [999, 1004, 1005, 1006, 1015, 1016, 2999, 3000.5, 5000]) {
    const bad = verify({ client, server, events: [open, { ...leave, code }, reply] });
    expect(yield* Effect.flip(bad)).toMatchObject({ reason: "invalid-close-code", index: 1 });
  }

  for (const code of [
    1000, 1001, 1002, 1003, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014, 3000, 3999, 4000, 4999,
  ]) {
    const result = yield* verify({ client, server, events: [open, { ...leave, code }, reply] });
    expect(result.closeCodes).toEqual({ client: code, server: 1000 });
  }

  const extension = verify({ client, server, events: [open, { ...reply, code: 1010 }, leave] });
  expect(yield* Effect.flip(extension)).toMatchObject({ reason: "invalid-close-code" });
  const mismatch = verify({ ...contract, expectedClose: { server: 1001 } });
  expect(yield* Effect.flip(mismatch)).toMatchObject({ reason: "unexpected-close-code", index: 4 });
}

it.effect("rejects reserved and out-of-range wire codes and checks close expectations", () =>
  Effect.gen(codes),
);

function* reasons() {
  const reason = "é".repeat(61) + "a";
  const empty = { type: "close", from: "client" } as const;
  const valid = yield* verify({
    client,
    server,
    events: [open, { ...reply, reason }, empty],
    expectedClose: { client: null },
  });
  expect(valid.closeCodes).toEqual({ client: null, server: 1000 });

  for (const event of [
    { ...leave, reason: reason + "b" },
    { ...empty, reason },
    { ...leave, reason: "\ud800" },
  ]) {
    const invalid = verify({ client, server, events: [open, event, reply] });
    expect(yield* Effect.flip(invalid)).toMatchObject({ reason: "invalid-close-reason" });
  }
}

it.effect("allows empty closes and validates the 123-byte reason limit", () => Effect.gen(reasons));

function* lifecycle() {
  for (const events of [[], [open], [open, reply]]) {
    const result = verify({ client, server, events });
    expect(yield* Effect.flip(result)).toMatchObject({
      reason: "incomplete",
      index: events.length,
    });
  }

  for (const events of [
    [open, open],
    [open, reply, reply],
    [open, leave, price],
    [open, reply, leave, subscribe],
  ]) {
    const result = verify({ client, server, events, allowPartial: true });
    expect(yield* Effect.flip(result)).toMatchObject({
      reason: "invalid-transition",
      index: events.length - 1,
    });
  }
}

it.effect("requires a complete lifecycle and rejects late or duplicate events in prefixes", () =>
  Effect.gen(lifecycle),
);

function* text() {
  const bad = verify({
    client: Schema.String,
    server,
    events: [open, { ...subscribe, data: "\ud800" }, leave, reply],
  });
  expect(yield* Effect.flip(bad)).toMatchObject({ reason: "invalid-message", index: 1 });
  const empty = verify({
    client: Schema.String,
    server,
    events: [open, { ...subscribe, data: "" }, leave, reply],
    maxMessageBytes: 0,
  });
  expect((yield* empty).messages.client).toBe(1);
}

it.effect("rejects ill-formed text and permits a zero-byte message", () => Effect.gen(text));
