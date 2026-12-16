import { Effect } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import * as fc from "fast-check";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";
import { campaign } from "./campaign.js";

const words = fc.oneof(fc.constantFrom("", " ", "\n", "\t"), fc.string());
const expectedCount = (value: string) => Number(/\S/.test(value));

async function verifyCoverage(summary: string, description: string) {
  const endpoint = HttpApiEndpoint.get("list", "/tracks")
    .annotate(OpenApi.Summary, summary)
    .annotate(OpenApi.Description, description);
  const tracks = HttpApiGroup.make("tracks").add(endpoint);
  const api = HttpApi.make("Library").add(tracks).annotate(OpenApi.Description, "Browse music");
  const { coverage, findings } = await Effect.runPromise(HttpApiSpectral.lint(api));
  expect(coverage.summaries.documented).toBe(expectedCount(summary));
  expect(coverage.descriptions.documented).toBe(expectedCount(description));
  expect(findings.length + coverage.summaries.documented + coverage.descriptions.documented).toBe(
    2,
  );
}

const consistent = fc.asyncProperty(words, words, verifyCoverage);

it("accounts for both operation fields in either coverage or findings", ({ task }) =>
  fc.assert(consistent, campaign(task, 808, 64)));
