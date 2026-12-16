import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const track = Schema.Struct({ title: Schema.String }).annotate({
  identifier: "Track",
  description: "Track details",
});

const bad = Schema.Struct({ reason: Schema.String }).pipe(HttpApiSchema.status(400));

const list = HttpApiEndpoint.get("list", "/tracks", { success: track, error: bad }).annotate(
  OpenApi.Summary,
  "List tracks",
);

const excluded = true;
const hidden = HttpApiEndpoint.get("internal", "/internal").annotate(OpenApi.Exclude, excluded);

const group = HttpApiGroup.make("catalog")
  .add(list, hidden)
  .annotate(OpenApi.Description, "Browse music");

const api = HttpApi.make("Library").add(group);

function* verifyCounts() {
  const report = yield* HttpApiSpectral.lint(api);
  expect(report.coverage).toEqual({
    groups: { documented: 1, total: 1 },
    summaries: { documented: 1, total: 1 },
    descriptions: { documented: 0, total: 1 },
    schemas: { documented: 1, total: 1 },
    errors: { documented: 0, total: 1 },
  });
}

it.effect("counts published descriptions and excludes the generic Error fallback", () =>
  Effect.gen(verifyCounts),
);

const forbidden = Schema.Struct({ message: Schema.String })
  .annotate({ description: "Access denied" })
  .pipe(HttpApiSchema.status(403));

const put = HttpApiEndpoint.put("update", "/tracks", { success: track, error: forbidden })
  .annotate(OpenApi.Description, "Update the library.")
  .annotate(OpenApi.Summary, "   ");

const mixed = HttpApi.make("Library").add(group.add(put));

function* verifyMixed() {
  const { coverage } = yield* HttpApiSpectral.lint(mixed);
  expect(coverage.errors).toEqual({ documented: 1, total: 2 });
  expect(coverage.summaries).toEqual({ documented: 1, total: 2 });
  expect(coverage.descriptions).toEqual({ documented: 1, total: 2 });
  expect(coverage.schemas).toEqual({ documented: 1, total: 1 });
}

it.effect("counts operations per method, errors per status and shared schemas once", () =>
  Effect.gen(verifyMixed),
);
