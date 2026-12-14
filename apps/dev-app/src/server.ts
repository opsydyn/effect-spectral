import { BunHttpServer, BunRuntime } from "@effect/platform-bun"
import { Config, Effect, Layer, Match } from "effect"
import { HttpRouter } from "effect/http"
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api"
import { HttpApiSpectral } from "@opsydyn/effect-spectral"
import { api } from "./api.js"

const catalog = HttpApiBuilder.group(api, "catalog", (handlers) =>
  handlers
    .handle("list", () => Effect.succeed([{ title: "Empty Room", artist: "North Loop" }]))
    .handle("artists", () => Effect.succeed(["North Loop"]))
    .handle("albums", () => Effect.succeed(["After Hours"])),
)
const routes = HttpApiBuilder.layer(api, { openapiPath: "/openapi.json" }).pipe(
  Layer.provide(catalog),
)
const docs = HttpApiScalar.layer(api)
const diagnostics = Match.type<string>().pipe(
  Match.when("development", () => HttpApiSpectral.layer(api)),
  Match.orElse(() => Layer.empty),
)
function* start() {
  const port = yield* Config.Int("PORT").pipe(Config.withDefault(43980))
  const mode = yield* Config.String("NODE_ENV").pipe(Config.withDefault("production"))
  const app = Layer.mergeAll(routes, docs, diagnostics(mode))
  const server = BunHttpServer.layer({ hostname: "127.0.0.1", port })
  yield* HttpRouter.serve(app).pipe(Layer.provide(server), Layer.launch)
}
BunRuntime.runMain(Effect.gen(start))
