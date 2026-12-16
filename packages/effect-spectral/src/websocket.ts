import { Data, Effect, Match, Schema } from "effect";
import { Base64 } from "effect/encoding";

type Handshake = {
  readonly method: string;
  readonly requestHeaders: Headers;
  readonly status: number;
  readonly responseHeaders: Headers;
  readonly expectedProtocol?: string;
};

type Reason =
  | "invalid-request"
  | "invalid-key"
  | "unexpected-status"
  | "invalid-upgrade"
  | "invalid-accept"
  | "invalid-protocol"
  | "unsupported-extensions"
  | "digest-unavailable";

export class WebSocketUpgradeError extends Data.TaggedError("WebSocketUpgradeError")<{
  readonly reason: Reason;
}> {}

const matches = (pattern: RegExp) => Schema.String.check(Schema.isPattern(pattern));
const token = Schema.is(matches(/^[!#$%&'*+.\x5e_\x60|~0-9A-Za-z-]+$/));
// 16 bytes in canonical base64 have four zero padding bits in the last sextet.
const nonce = Schema.is(matches(/^[A-Za-z0-9+/]{21}[AQgw]==$/));
const methodGet = Schema.is(Schema.Literal("GET"));
const version13 = Schema.is(Schema.Literal("13"));
const websocket = Schema.is(Schema.Literal("websocket"));
const switching = Schema.is(Schema.Literal(101));

function fields(value: string | null): ReadonlyArray<string> {
  return Match.value(value).pipe(
    Match.when(null, () => []),
    Match.orElse((text) => text.split(",").map((part) => part.trim())),
  );
}

function upgrade(headers: Headers) {
  const options = fields(headers.get("connection")).map((value) => value.toLowerCase());
  return (
    options.every(token) &&
    options.includes("upgrade") &&
    websocket(headers.get("upgrade")?.toLowerCase())
  );
}

function request({ method, requestHeaders: headers }: Handshake) {
  return (
    methodGet(method) &&
    Boolean(headers.get("host")) &&
    version13(headers.get("sec-websocket-version")) &&
    upgrade(headers)
  );
}

function protocols(input: Handshake, selected: string | null) {
  const offers = fields(input.requestHeaders.get("sec-websocket-protocol"));
  const valid = offers.every(token) && new Set(offers).size === offers.length;
  const offered = selected === null || offers.includes(selected);
  const expected = input.expectedProtocol === undefined || input.expectedProtocol === selected;
  return valid && offered && expected;
}

function failure(reason: Reason) {
  return new WebSocketUpgradeError({ reason });
}

function* verify(input: Handshake) {
  const { requestHeaders, responseHeaders, status } = input;
  const key = requestHeaders.get("sec-websocket-key") ?? "";
  const protocol = responseHeaders.get("sec-websocket-protocol");
  yield* Effect.void.pipe(
    Effect.filterOrFail(
      () => request(input),
      () => failure("invalid-request"),
    ),
    Effect.filterOrFail(
      () => nonce(key),
      () => failure("invalid-key"),
    ),
    Effect.filterOrFail(
      () => switching(status),
      () => failure("unexpected-status"),
    ),
    Effect.filterOrFail(
      () => upgrade(responseHeaders),
      () => failure("invalid-upgrade"),
    ),
    Effect.filterOrFail(
      () => protocols(input, protocol),
      () => failure("invalid-protocol"),
    ),
    Effect.filterOrFail(
      () => !responseHeaders.has("sec-websocket-extensions"),
      () => failure("unsupported-extensions"),
    ),
  );
  // RFC 6455 section 4.2.2 hashes the wire key, including its padding.
  const challenge = new TextEncoder().encode(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
  const digest = yield* Effect.tryPromise({
    try: () => crypto.subtle.digest("SHA-1", challenge),
    catch: () => failure("digest-unavailable"),
  });
  const expected = Base64.encode(new Uint8Array(digest));
  yield* Effect.void.pipe(
    Effect.filterOrFail(
      () => responseHeaders.get("sec-websocket-accept") === expected,
      () => failure("invalid-accept"),
    ),
  );
  return { status: 101, protocol } as const;
}

/** Validate a captured HTTP/1.1 WebSocket handshake without opening a socket. */
export const verifyWebSocketUpgrade = Effect.fnUntraced(verify);
