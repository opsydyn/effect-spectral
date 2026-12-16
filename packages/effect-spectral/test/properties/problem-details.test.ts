import { Effect } from "effect";
import * as fc from "fast-check";
import { expect, it } from "vitest";

import { inspectDocumentation } from "../../src/lint.js";
import { resolvePolicy } from "../../src/policy.js";
import { campaign } from "./campaign.js";

const policy = resolvePolicy({ rules: { "rfc9457-status-consistency": "error" } });

async function compareStatuses(status: number, other: number) {
  const schema = { type: "object", properties: { status: { type: "integer" } } };
  const media = {
    schema,
    examples: { matching: { value: { status } }, candidate: { value: { status: other } } },
  };
  const response = { description: "Problem", content: { "application/problem+json": media } };
  const get = { description: "Lookup", summary: "Lookup", responses: { [status]: response } };
  const doc = {
    openapi: "3.1.0",
    info: { title: "Books", description: "Books", version: "1" },
    paths: { "/books": { get } },
  };
  const report = await Effect.runPromise(inspectDocumentation(doc, policy));
  expect(report.passed).toBe(status === other);
  const expected = [
    {
      code: "rfc9457-status-consistency",
      pointer:
        "/paths/~1books/get/responses/" +
        status +
        "/content/application~1problem+json/examples/candidate/value/status",
    },
  ].filter(() => status !== other);
  expect(report.findings).toMatchObject(expected);
}

const code = fc.integer({ min: 400, max: 599 });

function pairWith(status: number) {
  const same = fc.constant(status);
  return fc.tuple(same, fc.oneof(same, code));
}

const pair = code.chain(pairWith);
const consistency = fc.asyncProperty(pair, ([status, other]) => compareStatuses(status, other));

it("matches problem examples against the exact consuming response status", ({ task }) =>
  fc.assert(consistency, campaign(task, 9457, 64)));
