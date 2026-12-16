import { Data, Effect, Result, Schema } from "effect";
import type { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { verifyConnectedResponse } from "./response.js";

type Connection = {
  readonly attempt: number;
  readonly headers: Headers;
  readonly signal: AbortSignal;
};

type Options = {
  readonly connect: (connection: Connection) => Promise<Response>;
  readonly streamSampleSize: number;
  readonly maxReconnects: number;
  readonly retryDelayMs?: number;
  readonly maxBodyBytes?: number;
  readonly checkOpenApi?: boolean;
};

export class SseConnectionError extends Data.TaggedError("SseConnectionError")<{
  readonly reason: "invalid-options" | "connect-failed" | "invalid-event-id";
}> {}

const retryable = Schema.is(
  Schema.Literals(["connect-failed", "short-stream", "stream-retry", "body-unavailable"]),
);

const natural = (value: number) => Number.isSafeInteger(value) && value >= 0;

function valid(options: Options) {
  const size = options.streamSampleSize;
  return (
    natural(size) &&
    size > 0 &&
    natural(options.maxReconnects) &&
    natural(options.retryDelayMs ?? 1000) &&
    natural(options.maxBodyBytes ?? 0)
  );
}

function requestHeaders(id: string | undefined) {
  const headers = new Headers({ accept: "text/event-stream" });

  for (const value of [id ?? ""].filter((v) => v.length > 0)) {
    headers.set("Last-Event-ID", value);
  }

  return headers;
}

/** Sample an SSE endpoint across bounded attempts. Each connection gives this
 * verifier ownership of its response. Forward the headers and abort signal.
 */
export const verifySse = <
  Id extends string,
  Groups extends HttpApiGroup.Constraint,
  Group extends HttpApiGroup.Identifier<Groups>,
>(
  api: HttpApi.HttpApi<Id, Groups>,
  input: Options & {
    readonly group: Group;
    readonly endpoint: HttpApiEndpoint.Identifier<
      HttpApiGroup.EndpointsWithIdentifier<Groups, NoInfer<Group>>
    >;
  },
) => {
  function* journey() {
    yield* Effect.void.pipe(
      Effect.filterOrFail(
        () => valid(input),
        () => new SseConnectionError({ reason: "invalid-options" }),
      ),
    );
    let lastId: string | undefined;
    let delay = input.retryDelayMs ?? 1000;
    let count = 0;
    let attempts = 0;
    const progress = {
      event(id: string | undefined) {
        count += 1;
        lastId = id ?? lastId;
      },
      retry(ms: number) {
        delay = ms;
      },
    };

    function* attempt() {
      attempts += 1;
      const controller = new AbortController();

      function abort() {
        controller.abort();
        return Effect.void;
      }

      yield* Effect.addFinalizer(abort);
      const headers = yield* Effect.try({
        try: () => requestHeaders(lastId),
        catch: () => new SseConnectionError({ reason: "invalid-event-id" }),
      });
      const sent = headers.get("last-event-id") ?? "";
      yield* Effect.void.pipe(
        Effect.filterOrFail(
          () => sent === (lastId ?? ""),
          () => new SseConnectionError({ reason: "invalid-event-id" }),
        ),
      );
      const response = yield* Effect.tryPromise({
        try: () => input.connect({ attempt: attempts, headers, signal: controller.signal }),
        catch: () => new SseConnectionError({ reason: "connect-failed" }),
      });
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          void response.body?.cancel().catch(() => undefined);
        }),
      );
      const options = {
        ...input,
        response,
        streamSampleSize: input.streamSampleSize - count,
        expectedStatus: 200,
      };
      yield* verifyConnectedResponse(api, options, progress);
    }

    const run = Effect.fnUntraced(attempt, Effect.scoped, Effect.result);
    let result = yield* run();

    while (
      Result.isFailure(result) &&
      attempts <= input.maxReconnects &&
      retryable(result.failure.reason)
    ) {
      yield* Effect.sleep(Math.min(delay, 60000));
      result = yield* run();
    }

    yield* Effect.fromResult(result);
    return { attempts, count } as const;
  }

  return Effect.gen(journey);
};
