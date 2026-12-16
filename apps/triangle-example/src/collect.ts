import { BunRuntime } from "@effect/platform-bun";
import { HttpApiSpectral, type TriangleEvidence } from "@opsydyn/effect-spectral";
import { Config, DateTime, Effect, Result, Schema } from "effect";
import { HttpRouter } from "effect/http";

import { api, file, service } from "./service.js";

const encode = Schema.encodeEffect(Schema.fromJsonString(HttpApiSpectral.TriangleEvidence));
const open = Effect.try(() => HttpRouter.toWebHandler(service, { disableLogger: true }));

function* collect() {
  const app = yield* Effect.acquireRelease(open, (app) => Effect.promise(app.dispose));
  const response = yield* Effect.tryPromise(() =>
    app.handler(new Request("http://localhost/ping")),
  );
  const check = HttpApiSpectral.verifyResponse(api, {
    group: "health",
    endpoint: "ping",
    expectedStatus: 200,
    response,
    checkOpenApi: true,
  });
  const result = yield* Effect.result(check);
  const outcome = Result.match(result, {
    onSuccess: () => ({ outcome: "passed" as const }),
    onFailure: (error) => ({
      outcome: "failed" as const,
      trace: { reason: error.reason, events: ["GET /ping", String(response.status)] },
    }),
  });
  const revision = yield* Config.String("GITHUB_SHA").pipe(Config.withDefault("unknown"));
  const recordedAt = DateTime.formatIso(yield* DateTime.now);
  const record: TriangleEvidence = {
    version: 1,
    triangle: { subject: "Ping", revision, recordedAt },
    checks: [
      {
        discipline: "verify",
        name: "GET /ping",
        source: "In-process HTTP",
        recordedAt,
        ...outcome,
      },
    ],
  };
  const text = yield* encode(record);
  yield* Effect.tryPromise(() => Bun.write(file, text + "\n"));
  yield* Effect.fromResult(result);
}

const program = Effect.gen(collect);
BunRuntime.runMain(Effect.scoped(program));
