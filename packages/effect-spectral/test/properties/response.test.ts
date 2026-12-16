import { Effect, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import * as fc from "fast-check";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";
import { campaign } from "./campaign.js";

const unavailable = Schema.Struct({ status: Schema.Number }).pipe(
  HttpApiSchema.status(503),
  HttpApiSchema.asJson({ contentType: "application/problem+json" }),
);

const ready = HttpApiEndpoint.get("ready", "/ready", { error: unavailable });
const api = HttpApi.make("Service").add(HttpApiGroup.make("checks").add(ready));

async function checkStatus(status: number, media: string) {
  const response = Response.json({ status }, { status: 503, headers: { "content-type": media } });
  const verification = HttpApiSpectral.verifyResponse(api, {
    group: "checks",
    endpoint: "ready",
    response,
  });
  const succeeds = Effect.isSuccess(verification);
  const result = await Effect.runPromise(succeeds);
  expect(result).toBe(status === 503);
  expect(response.bodyUsed).toBeFalsy();
  expect(await response.json()).toEqual({ status });
}

const status = fc.oneof(fc.constant(503), fc.integer({ min: 100, max: 599 }));

const media = fc.constantFrom(
  "APPLICATION/PROBLEM+JSON",
  "application/problem+json; charset=utf-8",
);

it("rejects mismatched body status even when the declared schema permits any number", ({ task }) =>
  fc.assert(fc.asyncProperty(status, media, checkStatus), campaign(task, 10503, 64)));
