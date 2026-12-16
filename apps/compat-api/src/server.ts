import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Config, Effect, Layer, Match } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApiScalar } from "effect/http-api";

import baseline from "../baseline/status-v1.json" with { type: "json" };
import { api, routes } from "./api.js";

const diagnostics = Match.type<string>().pipe(
  Match.when("development", () =>
    HttpApiSpectral.layer(api, { preset: "strict", compatibility: { baseline } }),
  ),
  Match.orElse(() => Layer.empty),
);

const defaults = { available: true };

function* start() {
  const port = yield* Config.Int("PORT").pipe(Config.withDefault(43984));
  const available = yield* Config.Boolean("READY").pipe(Config.withDefault(defaults.available));
  const mode = yield* Config.String("NODE_ENV").pipe(Config.withDefault("production"));
  const server = BunHttpServer.layer({ hostname: "127.0.0.1", port });
  const service = routes({ available });
  const docs = Layer.merge(HttpApiScalar.layer(api), diagnostics(mode));
  const app = Layer.merge(service, docs);
  yield* HttpRouter.serve(app).pipe(Layer.provide(server), Layer.launch);
}

BunRuntime.runMain(Effect.gen(start));
