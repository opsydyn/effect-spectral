import { ByteSize, Duration, Effect, Match, Option, Schema, Stream } from "effect";
import { Ndjson, Sse } from "effect/encoding";
import { HttpApiSchema } from "effect/http-api";

import { openReader } from "./response-body.js";

export type Progress = {
  readonly event: (id: string | undefined) => void;
  readonly retry: (millis: number) => void;
};

type Declaration = HttpApiSchema.StreamSchema;
type Bytes = Stream.Stream<Uint8Array, "body-unavailable" | "body-too-large">;
type Reader = ReadableStreamDefaultReader<Uint8Array>;
const unavailable = () => "body-unavailable" as const;

function chunks(reader: Reader, limit: number): Bytes {
  const read = Effect.tryPromise({ try: () => reader.read(), catch: unavailable });

  function* step(remaining: number) {
    yield* Effect.void.pipe(
      Effect.filterOrFail(
        () => remaining >= 0,
        () => "body-too-large" as const,
      ),
    );
    // Let a requested sample finish within the budget even if the same chunk contains more bytes.
    const chunk = yield* read;
    return Match.value(chunk).pipe(
      Match.when({ done: true }, () => undefined),
      Match.orElse(
        ({ value }) => [value.subarray(0, remaining), remaining - value.byteLength] as const,
      ),
    );
  }

  return Stream.unfold(limit, Effect.fnUntraced(step));
}

function decode(schema: Schema.Constraint) {
  const codec = Schema.make<Schema.Codec<unknown, unknown>>(schema.ast);
  return Schema.decodeUnknownEffect(codec, { onExcessProperty: "error" });
}

function records(source: Bytes, entry: HttpApiSchema.StreamNdjson<Schema.Top>) {
  const maxLineBytes = ByteSize.toNumberUnsafe(entry.maxElementBytes);
  const validate = decode(Schema.toCodecJson(entry.schema));
  const issue = Match.type<unknown>().pipe(
    Match.when("body-unavailable", () => "body-unavailable" as const),
    Match.when("body-too-large", () => "body-too-large" as const),
    Match.orElse(() => "invalid-record" as const),
  );
  const decoder = Ndjson.decode<"body-too-large" | "body-unavailable">({
    ignoreEmptyLines: true,
    maxLineBytes,
  });
  return source.pipe(
    Stream.pipeThroughChannel(decoder),
    Stream.mapEffect((value) => validate(value)),
    Stream.mapError(issue),
    Stream.map(() => 1),
  );
}

function events(
  source: Bytes,
  entry: Extract<Declaration, { _tag: "StreamSse" }>,
  progress: Progress | undefined,
) {
  function retry(signal: Sse.Retry) {
    progress?.retry(Duration.toMillis(signal.duration));
    return "stream-retry" as const;
  }

  const validate = decode(entry.events);

  function validateEvent({ event, id, data }: Sse.Event) {
    function record() {
      progress?.event(id);
      return Effect.void;
    }

    const parsed = validate({ event, id, data }).pipe(
      Effect.mapError(() => "invalid-event" as const),
      Effect.tap(record),
    );
    return Match.value(event).pipe(
      Match.when("effect/http-api/stream/failure", () => Effect.fail("stream-failure" as const)),
      Match.orElse(() => parsed),
    );
  }

  const issue = Match.type<unknown>().pipe(
    Match.when("body-unavailable", () => "body-unavailable" as const),
    Match.when("body-too-large", () => "body-too-large" as const),
    Match.when(Sse.Retry.is, retry),
    Match.orElse(() => "invalid-event" as const),
  );
  const decoder = Sse.decode();
  return source.pipe(
    Stream.decodeText,
    Stream.pipeThroughChannel(decoder),
    Stream.mapError(issue),
    Stream.mapEffect(validateEvent),
    Stream.map(() => 1),
  );
}

function units(source: Bytes, entry: Declaration, progress: Progress | undefined) {
  return Match.value(entry).pipe(
    Match.tag("StreamNdjson", (schema) => records(source, schema)),
    Match.tag("StreamSse", (schema) => events(source, schema, progress)),
    Match.tag("StreamUint8Array", () => Stream.map(source, (chunk) => chunk.byteLength)),
    Match.exhaustive,
  );
}

function* inspect(
  response: Response,
  entry: Declaration,
  limit: number,
  sample: number | undefined,
  progress: Progress | undefined,
) {
  const target = sample ?? Infinity;
  const coverage = Match.value(sample).pipe(
    Match.when(undefined, () => "complete" as const),
    Match.orElse(() => "sample" as const),
  );

  function run(reader: Reader) {
    const source = chunks(reader, limit);
    return units(source, entry, progress).pipe(
      Stream.scan(
        () => 0,
        (count, size) => count + size,
      ),
      Stream.takeUntil((count) => count >= target),
      Stream.runLast,
      Effect.map(Option.getOrElse(() => 0)),
    );
  }

  // Reconnecting journeys own the body. A single-response check leaves it with the caller.
  const source = Match.value(progress).pipe(
    Match.when(undefined, () => () => response.clone()),
    Match.orElse(() => () => response),
  );
  const reader = yield* openReader(source);
  const count = Option.match(reader, { onSome: run, onNone: () => Effect.succeed(0) });
  return yield* count.pipe(
    Effect.filterOrFail(
      (n) => sample === undefined || n >= target,
      () => "short-stream" as const,
    ),
    Effect.map((n) => ({ mode: entry.mode, coverage, count: Math.min(n, target) }) as const),
  );
}

export const verifyStream = Effect.fnUntraced(inspect, Effect.scoped);
