import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Config, Effect, Layer, Match } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";

import baseline from "../test/fixtures/library-v1.json" with { type: "json" };
import removal from "../test/fixtures/library-v2.json" with { type: "json" };
import pagination from "../test/fixtures/required-query.json" with { type: "json" };
import { api } from "./api.js";
import { probe } from "./runtime.js";

const compatibility = {
  baseline,
  previews: [
    { label: "Preview 1.1", document: pagination },
    { label: "Preview 2.0", document: removal },
  ],
};

const catalog = HttpApiBuilder.group(api, "catalog", (handlers) =>
  handlers
    .handle("list", () => Effect.succeed([{ title: "Empty Room", artist: "North Loop" }]))
    .handle("artists", () => Effect.succeed(["North Loop"]))
    .handle("albums", () => Effect.succeed(["After Hours"])),
);

const routes = HttpApiBuilder.layer(api, { openapiPath: "/openapi.json" }).pipe(
  Layer.provide(catalog),
);

const handlers = routes.pipe(Layer.provide(BunHttpServer.layerHttpServices));
const open = Effect.try(() => HttpRouter.toWebHandler(handlers, { disableLogger: true }));

const runtimeEvidence = Effect.acquireUseRelease(
  open,
  (app) => probe(app.handler),
  (app) => Effect.promise(app.dispose),
);

const docs = HttpApiScalar.layer(api);

const diagnostics = Match.type<string>().pipe(
  Match.when("development", () => HttpApiSpectral.layer(api, { compatibility, runtimeEvidence })),
  Match.orElse(() => Layer.empty),
);

function* start() {
  const port = yield* Config.Int("PORT").pipe(Config.withDefault(43980));
  const mode = yield* Config.String("NODE_ENV").pipe(Config.withDefault("production"));
  const app = Layer.mergeAll(routes, docs, diagnostics(mode));
  const server = BunHttpServer.layer({ hostname: "127.0.0.1", port });
  yield* HttpRouter.serve(app).pipe(Layer.provide(server), Layer.launch);
}

BunRuntime.runMain(Effect.gen(start));
