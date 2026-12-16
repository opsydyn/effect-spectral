import { BunRuntime } from "@effect/platform-bun";
import { Effect, Schema } from "effect";
import { HttpRouter } from "effect/http";

import { development } from "./service.js";

const open = Effect.try(() => HttpRouter.toWebHandler(development, { disableLogger: true }));

const expected = Schema.Struct({
  runtime: Schema.Struct({
    state: Schema.Literal("ready"),
    evidence: Schema.Struct({
      triangle: Schema.Struct({ subject: Schema.Literal("Ping") }),
      checks: Schema.Tuple([
        Schema.Struct({
          discipline: Schema.Literal("verify"),
          name: Schema.Literal("GET /ping"),
          outcome: Schema.Literal("passed"),
        }),
      ]),
    }),
  }),
});

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(expected));

function* smoke() {
  const app = yield* Effect.acquireRelease(open, (app) => Effect.promise(app.dispose));

  async function get(path: string) {
    const response = await app.handler(new Request("http://localhost" + path));
    return response.text();
  }

  const json = yield* Effect.tryPromise(() => get("/docs/quality.json"));
  yield* decode(json);
  const html = yield* Effect.tryPromise(() => get("/docs/quality"));
  const panel = Schema.String.check(
    Schema.isPattern(/Triangle of Trust · Ping/),
    Schema.isPattern(/Verify · 1 passed/),
  );
  yield* Schema.decodeUnknownEffect(panel)(html);
}

const program = Effect.gen(smoke);
BunRuntime.runMain(Effect.scoped(program));
