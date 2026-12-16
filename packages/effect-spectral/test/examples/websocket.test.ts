import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { HttpApiSpectral } from "../../src/index.js";

function handshake() {
  const requestHeaders = new Headers({
    host: "server.example.com",
    connection: "keep-alive, Upgrade",
    upgrade: "WebSocket",
    "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
    "sec-websocket-version": "13",
    "sec-websocket-protocol": "chat, superchat",
  });
  const responseHeaders = new Headers({
    connection: "Upgrade",
    upgrade: "websocket",
    "sec-websocket-accept": "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=",
    "sec-websocket-protocol": "chat",
  });
  return { method: "GET", status: 101, requestHeaders, responseHeaders };
}

function* example() {
  const pair = handshake();
  const result = yield* HttpApiSpectral.verifyWebSocketUpgrade({
    ...pair,
    expectedProtocol: "chat",
  });
  expect(result).toEqual({ status: 101, protocol: "chat" });
  pair.requestHeaders.set("sec-websocket-key", "AAAAAAAAAAAAAAAAAAAAAA==");
  const stale = HttpApiSpectral.verifyWebSocketUpgrade(pair);
  expect(yield* Effect.flip(stale)).toMatchObject({ reason: "invalid-accept" });
}

it.effect("accepts the RFC 6455 example and binds the response to the exact nonce", () =>
  Effect.gen(example),
);

function* faults() {
  const changes = [
    ["requestHeaders", "host", "", "invalid-request"],
    ["requestHeaders", "connection", "x-upgrade", "invalid-request"],
    ["requestHeaders", "upgrade", "h2c", "invalid-request"],
    ["requestHeaders", "sec-websocket-version", "12", "invalid-request"],
    ["requestHeaders", "sec-websocket-key", "not-a-key", "invalid-key"],
    ["responseHeaders", "connection", "close", "invalid-upgrade"],
    ["responseHeaders", "upgrade", "h2c", "invalid-upgrade"],
    ["responseHeaders", "sec-websocket-accept", "wrong", "invalid-accept"],
    ["responseHeaders", "sec-websocket-protocol", "Chat", "invalid-protocol"],
    ["responseHeaders", "sec-websocket-protocol", "chat, superchat", "invalid-protocol"],
    ["requestHeaders", "sec-websocket-protocol", "chat, chat", "invalid-protocol"],
    ["requestHeaders", "sec-websocket-protocol", "chat, bad protocol", "invalid-protocol"],
    ["responseHeaders", "sec-websocket-extensions", "permessage-deflate", "unsupported-extensions"],
  ] as const;

  for (const [side, name, value, reason] of changes) {
    const pair = handshake();
    pair[side].set(name, value);
    const check = HttpApiSpectral.verifyWebSocketUpgrade(pair);
    expect(yield* Effect.flip(check)).toMatchObject({ _tag: "WebSocketUpgradeError", reason });
  }

  const pair = handshake();

  for (const [change, reason] of [
    [{ method: "POST" }, "invalid-request"],
    [{ status: 200 }, "unexpected-status"],
    [{ expectedProtocol: "superchat" }, "invalid-protocol"],
  ] as const) {
    const check = HttpApiSpectral.verifyWebSocketUpgrade({ ...pair, ...change });
    expect(yield* Effect.flip(check)).toMatchObject({ reason });
  }

  pair.responseHeaders.delete("sec-websocket-protocol");
  pair.requestHeaders.delete("sec-websocket-protocol");
  expect((yield* HttpApiSpectral.verifyWebSocketUpgrade(pair)).protocol).toBeNull();
}

it.effect("checks both sides of the upgrade and exact subprotocol negotiation", () =>
  Effect.gen(faults),
);
