import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import * as fc from "fast-check";
import { expect, it } from "vitest";

import { campaign } from "./campaign.js";

const verifySummary = (summary: string) => {
  const endpoint = HttpApiEndpoint.get("list", "/tracks").annotate(OpenApi.Summary, summary);
  const api = HttpApi.make("Library").add(HttpApiGroup.make("tracks").add(endpoint));
  expect(OpenApi.fromApi(api).paths["/tracks"]?.get?.summary).toBe(summary);
};

const summaries = fc.string({ minLength: 1 });
const preservesSummary = fc.property(summaries, verifySummary);

it("preserves the exact summary supplied by the contract author", ({ task }) => {
  fc.assert(preservesSummary, campaign(task, 808, 100));
});
