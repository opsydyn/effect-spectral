import { Effect, Option } from "effect";

type Reader = ReadableStreamDefaultReader<Uint8Array>;
const unavailable = () => "body-unavailable" as const;

function* consume(reader: Reader, limit: number) {
  const decoder = new TextDecoder();
  let text = String();
  const next = Effect.tryPromise({ try: () => reader.read(), catch: unavailable });
  let remaining = limit;
  let chunk = yield* next;

  while (!chunk.done) {
    const bytes = chunk.value;
    remaining -= bytes.byteLength;
    yield* Effect.void.pipe(
      Effect.filterOrFail(
        () => remaining >= 0,
        () => "body-too-large" as const,
      ),
    );
    text += decoder.decode(bytes, { stream: true });
    chunk = yield* next;
  }

  return text + decoder.decode();
}

const drain = Effect.fnUntraced(consume);

function release(reader: Reader) {
  // Cancelling a tee branch can wait for the caller's copy. Never join that promise.
  void reader.cancel().catch(() => undefined);
  reader.releaseLock();
}

function* open(source: () => Response) {
  const acquire = Effect.try({
    try: () => Option.fromUndefinedOr(source().body?.getReader()),
    catch: unavailable,
  });

  function close(option: Option.Option<Reader>) {
    for (const reader of Option.toArray(option)) release(reader);

    return Effect.void;
  }

  return yield* Effect.acquireRelease(acquire, close);
}

export const openReader = Effect.fnUntraced(open);

function* read(response: Response, limit: number) {
  const reader = yield* openReader(() => response.clone());
  return yield* Option.match(reader, {
    onNone: () => Effect.succeed(String()),
    onSome: (reader) => drain(reader, limit),
  });
}

export const readBody = Effect.fnUntraced(read, Effect.scoped);
