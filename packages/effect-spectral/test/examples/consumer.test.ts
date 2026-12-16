import { Schema } from "effect";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

const sample = {
  seed: 9457,
  runs: 100,
  caught: 2,
  missed: 0,
  unviable: 4,
  survivors: [],
  version: "0.2.0",
};

const before = { ...sample, revision: "a".repeat(40) };
const after = { ...sample, revision: "b".repeat(40) };

const valid = {
  version: 1,
  profile: "postcodes",
  recordedAt: "2026-12-16T12:00:00Z",
  harness: "c".repeat(64),
  before,
  after,
  passed: true,
  reasons: [],
};

const accepts = Schema.is(HttpApiSpectral.RuntimeEvidence);

function accepted(consumer: unknown) {
  return accepts({ version: 1, checks: [], consumer });
}

function validate() {
  const survivor = "f".repeat(24);
  const loss = { ...after, caught: 1, missed: 1, survivors: [survivor] };
  expect(accepted(valid)).toBeTruthy();
  expect(accepted({ ...valid, after: before })).toBeFalsy();
  expect(accepted({ ...valid, after: { ...after, revision: "$(invalid)" } })).toBeFalsy();
  expect(accepted({ ...valid, after: { ...after, survivors: [survivor] } })).toBeFalsy();
  expect(accepted({ ...valid, passed: false })).toBeFalsy();
  expect(accepted({ ...valid, after: loss })).toBeFalsy();
  expect(
    accepted({ ...valid, after: loss, passed: false, reasons: ["More survivors"] }),
  ).toBeTruthy();
}

it("rejects inconsistent consumer comparisons and unsafe revisions", validate);
