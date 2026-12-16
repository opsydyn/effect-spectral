import { Data, Effect, Match, Option, Schema } from "effect";

const side = Schema.Literals(["client", "server"]);
type Side = typeof side.Type;

const eventSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("open") }),
  Schema.Struct({
    type: Schema.Literal("message"),
    from: side,
    data: Schema.Union([Schema.String, Schema.Uint8Array]),
  }),
  Schema.Struct({
    type: Schema.Literal("close"),
    from: side,
    code: Schema.optionalKey(Schema.Number),
    reason: Schema.optionalKey(Schema.String),
  }),
]);

export type WebSocketEvent = typeof eventSchema.Type;
type Message = Extract<WebSocketEvent, { type: "message" }>;
type Close = Extract<WebSocketEvent, { type: "close" }>;
type Step = { readonly from: Side; readonly schema?: Schema.Decoder<unknown> };
type Codes = Readonly<Partial<Record<Side, number | null>>>;

type Contract = {
  readonly client: Schema.Decoder<unknown>;
  readonly server: Schema.Decoder<unknown>;
  readonly events: ReadonlyArray<WebSocketEvent>;
  readonly expectedMessages?: ReadonlyArray<Step>;
  readonly expectedClose?: Codes;
  readonly maxMessageBytes?: number;
  readonly allowPartial?: boolean;
};

type Snapshot = {
  readonly state: "connecting" | "open" | "clientClosing" | "serverClosing" | "closed";
  readonly messages: Readonly<Record<Side, number>>;
  readonly closeCodes: Codes;
};

type Reason =
  | "invalid-event"
  | "invalid-limit"
  | "invalid-transition"
  | "message-too-large"
  | "invalid-message"
  | "unexpected-message"
  | "missing-message"
  | "invalid-close-code"
  | "invalid-close-reason"
  | "unexpected-close-code"
  | "incomplete"
  | "contract-error";

export class WebSocketConversationError extends Data.TaggedError("WebSocketConversationError")<{
  readonly index: number;
  readonly reason: Reason;
}> {}

const initial = (): Snapshot => ({
  state: "connecting",
  messages: { client: 0, server: 0 },
  closeCodes: {},
});

const isOpen = Schema.is(Schema.Literal("open"));
const isClosed = Schema.is(Schema.Literal("closed"));
const validEvent = Schema.is(eventSchema);
const bytes = new TextEncoder();

const standard = Schema.is(
  Schema.Literals([1000, 1001, 1002, 1003, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014]),
);

const range = Schema.isBetween({ minimum: 3000, maximum: 4999 });
const application = Schema.is(Schema.Int.check(range));
const server = Schema.is(Schema.Literal("server"));
const connecting = Schema.is(Schema.Literal("connecting"));

function validCode({ code, from }: Close) {
  const restricted = code === 1010 && server(from);
  const assigned = standard(code) || application(code);
  return code === undefined || (assigned && !restricted);
}

function validReason({ code, reason = "" }: Close) {
  const hasStatus = code !== undefined || reason.length === 0;
  return hasStatus && reason.isWellFormed() && bytes.encode(reason).length <= 123;
}

function count(snapshot: Snapshot) {
  return snapshot.messages.client + snapshot.messages.server;
}

function failure(index: number, reason: Reason) {
  return new WebSocketConversationError({ index, reason });
}

function requireCheck(ok: boolean, index: number, reason: Reason) {
  return Effect.void.pipe(
    Effect.filterOrFail(
      () => ok,
      () => failure(index, reason),
    ),
  );
}

function validate(schema: Schema.Decoder<unknown>, message: Message, index: number) {
  const decode = Schema.decodeUnknownEffect(schema, { onExcessProperty: "error" });
  return decode(message.data).pipe(
    Effect.mapError(() => failure(index, "invalid-message")),
    Effect.asVoid,
  );
}

function* message(input: Contract, snapshot: Snapshot, event: Message, index: number) {
  yield* requireCheck(isOpen(snapshot.state), index, "invalid-transition");
  const step = input.expectedMessages?.[count(snapshot)];
  const matches = input.expectedMessages === undefined || step?.from === event.from;
  yield* requireCheck(matches, index, "unexpected-message");
  const wellFormed = typeof event.data !== "string" || event.data.isWellFormed();
  yield* requireCheck(wellFormed, index, "invalid-message");
  const size = Match.value(event.data).pipe(
    Match.when(Match.string, (text) => bytes.encode(text).length),
    Match.orElse((data) => data.byteLength),
  );
  yield* requireCheck(size <= (input.maxMessageBytes ?? 1_048_576), index, "message-too-large");
  yield* validate(input[event.from], event, index);

  for (const schema of Option.toArray(Option.fromUndefinedOr(step?.schema)))
    yield* validate(schema, event, index);

  const messages = { ...snapshot.messages, [event.from]: snapshot.messages[event.from] + 1 };
  return { ...snapshot, messages };
}

const checkMessage = Effect.fnUntraced(message);

function* close(input: Contract, snapshot: Snapshot, event: Close, index: number) {
  const { from, code } = event;
  const next = Match.value(snapshot.state).pipe(
    Match.when("open", () => ({ client: "clientClosing", server: "serverClosing" } as const)[from]),
    Match.whenOr("clientClosing", "serverClosing", () => "closed" as const),
    Match.orElse(() => undefined),
  );
  const state = yield* Option.fromUndefinedOr(next).pipe(
    Effect.fromOption,
    Effect.mapError(() => failure(index, "invalid-transition")),
  );
  yield* requireCheck(snapshot.closeCodes[from] === undefined, index, "invalid-transition");
  yield* requireCheck(validCode(event), index, "invalid-close-code");
  yield* requireCheck(validReason(event), index, "invalid-close-reason");
  const expected = input.expectedClose?.[from];
  const actual = code ?? null;
  yield* requireCheck(
    expected === undefined || actual === expected,
    index,
    "unexpected-close-code",
  );
  const length = input.expectedMessages?.length ?? count(snapshot);
  yield* requireCheck(count(snapshot) === length, index, "missing-message");
  return {
    state,
    messages: snapshot.messages,
    closeCodes: { ...snapshot.closeCodes, [from]: actual },
  };
}

const checkClose = Effect.fnUntraced(close);

function* advance(input: Contract, snapshot: Snapshot, event: WebSocketEvent, index: number) {
  yield* requireCheck(validEvent(event), index, "invalid-event");
  const opening = requireCheck(connecting(snapshot.state), index, "invalid-transition").pipe(
    Effect.map(() => ({ ...snapshot, state: "open" as const })),
  );
  return yield* Match.value(event).pipe(
    Match.when({ type: "open" }, () => opening),
    Match.when({ type: "message" }, (entry) => checkMessage(input, snapshot, entry, index)),
    Match.when({ type: "close" }, (entry) => checkClose(input, snapshot, entry, index)),
    Match.exhaustive,
  );
}

const transition = Effect.fnUntraced(advance);

function* verify(input: Contract) {
  const limit = input.maxMessageBytes ?? 1_048_576;
  yield* requireCheck(Number.isSafeInteger(limit) && limit >= 0, 0, "invalid-limit");
  let snapshot = initial();

  for (const [index, event] of input.events.entries()) {
    snapshot = yield* transition(input, snapshot, event, index).pipe(
      Effect.catchDefect(() => Effect.fail(failure(index, "contract-error"))),
    );
  }

  const finished = input.allowPartial === true || isClosed(snapshot.state);
  yield* requireCheck(finished, input.events.length, "incomplete");
  return snapshot;
}

/** Verify an ordered capture of complete messages and the two close observations. */
export const verifyWebSocketConversation = Effect.fnUntraced(verify);
