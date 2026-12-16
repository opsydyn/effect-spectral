import { BunHttpServer } from "@effect/platform-bun";
import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Effect, Layer, Schema } from "effect";
import { HttpApi, HttpApiBuilder, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

const ping = HttpApiEndpoint.get("ping", "/ping", {
  success: Schema.Struct({ answer: Schema.Literal("pong") }),
})
  .annotate(OpenApi.Summary, "Check the service")
  .annotate(OpenApi.Description, "Returns pong when the service is available.");

const group = HttpApiGroup.make("health").add(ping).annotate(OpenApi.Description, "Service health");
export const api = HttpApi.make("Ping").add(group);

const handlers = HttpApiBuilder.group(api, "health", (h) =>
  h.handle("ping", () => Effect.succeed({ answer: "pong" } as const)),
);

export const service = HttpApiBuilder.layer(api, { openapiPath: "/openapi.json" }).pipe(
  Layer.provide(handlers),
  Layer.provide(BunHttpServer.layerHttpServices),
);

export const file = new URL("../reports/triangle.json", import.meta.url);

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(HttpApiSpectral.TriangleEvidence), {
  onExcessProperty: "error",
});

const limit = 1024 * 1024;
const size = Schema.Number.check(Schema.isLessThanOrEqualTo(limit));
const bounded = Schema.decodeUnknownEffect(size);

function* read() {
  const input = Bun.file(file);
  yield* bounded(input.size);
  const text = yield* Effect.tryPromise(() => input.slice(0, limit).text());
  return yield* decode(text);
}

const runtimeEvidence = Effect.gen(read);
export const development = Layer.merge(service, HttpApiSpectral.layer(api, { runtimeEvidence }));
