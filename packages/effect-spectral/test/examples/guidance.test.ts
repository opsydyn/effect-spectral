import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { HttpApiSpectral } from "../../src/index.js";

const group = HttpApiGroup.make("catalog").add(HttpApiEndpoint.get("list", "/tracks"));
const api = HttpApi.make("Library").add(group);

function* inspectGuidance() {
  const report = yield* HttpApiSpectral.lint(api);
  expect(report.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: "info-description",
        recommendation: expect.stringContaining("OpenApi.Description on HttpApi"),
      }),
      expect.objectContaining({
        code: "effect-operation-summary",
        recommendation: expect.stringContaining("OpenApi.Summary"),
      }),
      expect.objectContaining({
        code: "operation-description",
        recommendation: expect.stringContaining("OpenApi.Description to the endpoint"),
      }),
    ]),
  );
}

it.effect("includes actionable Effect guidance in the report", () => Effect.gen(inspectGuidance));
