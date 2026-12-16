import { Effect } from "effect";
import * as fc from "fast-check";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";
import { campaign } from "./campaign.js";

function contract(required: readonly string[], summary: string) {
  const content = { "application/json": { schema: { type: "object", required } } };
  const get = { summary, responses: { "200": { description: "OK", content } } };
  return {
    openapi: "3.1.0",
    info: { title: "Library", version: "1" },
    paths: { "/tracks": { get } },
  };
}

async function verifyGuarantees(fields: string[], summary: string) {
  const original = contract(fields, "List tracks");
  const next = contract(fields.toReversed(), summary);
  const result = await Effect.runPromise(HttpApiSpectral.compare(original, next));
  expect(result).toMatchObject({ passed: true, changes: [] });
  const removed = contract(fields.slice(1), summary);
  const broken = await Effect.runPromise(HttpApiSpectral.compare(original, removed));
  expect(broken).toMatchObject({ passed: false });
  expect(broken.changes).toMatchObject([{ field: fields[0], code: "response-required-removed" }]);
}

const keys = fc.uniqueArray(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 12 });
const guarantees = fc.asyncProperty(keys, fc.string(), verifyGuarantees);

it("keeps required field identity across reordering and documentation edits", ({ task }) =>
  fc.assert(guarantees, campaign(task, 808, 100)));

function payload(required: readonly string[], key: string) {
  const schema = {
    type: "object",
    properties: { [key]: { type: "array", items: { $ref: "#/components/schemas/Input" } } },
  };
  const requestBody = { content: { "application/json": { schema } } };
  const post = { requestBody, responses: { "204": { description: "OK" } } };
  const components = { schemas: { Input: { type: "object", required } } };
  return {
    openapi: "3.1.0",
    info: { title: "Store", version: "1" },
    paths: { "/items": { post } },
    components,
  };
}

async function directions(fields: string[], key: string) {
  const old = payload(fields.slice(1), key);
  const next = payload(fields, key);
  const restricted = await Effect.runPromise(HttpApiSpectral.compare(old, next));
  expect(restricted.changes).toMatchObject([{ field: fields[0], code: "request-required-added" }]);
  const relaxed = await Effect.runPromise(HttpApiSpectral.compare(next, old));
  expect(relaxed.changes).toEqual([]);
}

const requests = fc.asyncProperty(keys, fc.string(), directions);

it("compares required request keys inside referenced array items", ({ task }) =>
  fc.assert(requests, campaign(task, 808, 100)));
