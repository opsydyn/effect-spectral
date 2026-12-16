import { Effect } from "effect";
import * as fc from "fast-check";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";
import { campaign } from "./campaign.js";

const contract = (schema: unknown) => {
  const content = { "application/json": { schema } };
  const get = { responses: { "200": { description: "OK", content } } };
  return {
    openapi: "3.1.0",
    info: { version: "1", title: "Library" },
    paths: { "/items": { get } },
  };
};

const variant = (value: string) => ({ type: "string", const: value });
const variants = fc.uniqueArray(fc.string(), { minLength: 2, maxLength: 7 });

async function permute(values: string[]) {
  const branches = values.map(variant);
  const reverse = branches.toReversed();
  const original = contract({ oneOf: branches, anyOf: branches, allOf: [{ required: values }] });
  const reordered = contract({
    oneOf: reverse,
    anyOf: reverse,
    allOf: [{ required: values.toReversed() }],
  });
  const stable = await Effect.runPromise(HttpApiSpectral.compare(original, reordered));
  expect(stable.changes).toEqual([]);
  const narrow = contract({ anyOf: branches.slice(1) });
  const wide = contract({ anyOf: reverse });
  const changed = await Effect.runPromise(HttpApiSpectral.compare(narrow, wide));
  expect(changed.changes).toMatchObject([{ code: "response-anyOf-changed" }]);
}

it("ignores branch and required order while detecting an extra literal response", ({ task }) =>
  fc.assert(fc.asyncProperty(variants, permute), campaign(task, 808, 64)));
