import { BunHttpServer } from "@effect/platform-bun";
import { Effect, Layer, Match, Schema } from "effect";
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";

const health = HttpApiEndpoint.get("health", "/v1/health", {
  success: Schema.Struct({ status: Schema.Literal("ok"), version: Schema.String }),
})
  .annotate(OpenApi.Summary, "Check health")
  .annotate(OpenApi.Description, "Return the running API version.");

const unavailable = Schema.Struct({ ready: Schema.Literal(false), reason: Schema.String })
  .annotate({ description: "Service cannot accept requests yet." })
  .pipe(HttpApiSchema.status(503));

const ready = HttpApiEndpoint.get("ready", "/v1/ready", {
  success: Schema.Struct({ ready: Schema.Boolean }),
  error: unavailable,
})
  .annotate(OpenApi.Summary, "Check readiness")
  .annotate(OpenApi.Description, "Check whether the service accepts requests.");

const status = HttpApiGroup.make("status")
  .add(health, ready)
  .annotate(OpenApi.Description, "Service availability.");

export const api = HttpApi.make("Status")
  .add(status)
  .annotate(OpenApi.Title, "Effect Spectral Status")
  .annotate(OpenApi.Version, "1.0.0")
  .annotate(OpenApi.Description, "Health and readiness for the compatibility example.");

const readiness = Match.type<boolean>().pipe(
  Match.when(Boolean, () => Effect.succeed({ ready: true })),
  Match.orElse(() => Effect.fail({ ready: false, reason: "Service unavailable" } as const)),
);

export function routes({ available }: { readonly available: boolean }) {
  const handlers = HttpApiBuilder.group(api, "status", (group) =>
    group
      .handle("health", () => Effect.succeed({ status: "ok", version: "1.0.0" } as const))
      .handle("ready", () => readiness(available)),
  );
  return HttpApiBuilder.layer(api, { openapiPath: "/openapi.json" }).pipe(
    Layer.provide(handlers),
    Layer.provide(BunHttpServer.layerHttpServices),
  );
}
