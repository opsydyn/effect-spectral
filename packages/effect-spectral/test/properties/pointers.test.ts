import { Effect } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import * as fc from "fast-check";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";
import { campaign } from "./campaign.js";

const verifyPointer = async (suffix: string) => {
  const path = `/tracks/~/${suffix}` as const;
  const endpoint = HttpApiEndpoint.get("lookup", path).annotate(OpenApi.Identifier, "customLookup");
  const api = HttpApi.make("Library").add(HttpApiGroup.make("tracks").add(endpoint));
  const report = await Effect.runPromise(HttpApiSpectral.lint(api));
  const findings = report.findings.filter((finding) => finding.path !== undefined);
  expect(findings).toHaveLength(2);

  for (const finding of findings) {
    expect(finding).toMatchObject({ operationId: "customLookup", path, method: "GET" });
    expect(finding.pointer.split("/").slice(1).map(decodePointer)).toEqual(["paths", path, "get"]);
  }
};

const decodePointer = (segment: string) => segment.replaceAll("~1", "/").replaceAll("~0", "~");

const suffixes = fc.string({
  unit: fc.constantFrom("~", "0", "1", "x", "a"),
  minLength: 1,
  maxLength: 12,
});

const roundTrip = fc.asyncProperty(suffixes, verifyPointer);

it("round-trips operation pointers and honors explicit IDs", ({ task }) =>
  fc.assert(roundTrip, campaign(task, 808, 32)));
