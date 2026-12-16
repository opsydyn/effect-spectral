import { expect, test } from "@playwright/test";

import { comparePostcodes } from "../src/trust/postcodes.js";

const base = "a".repeat(40);
const head = "b".repeat(40);
const checks = { seed: 9457, runs: 100 };
const summary = { caught: 2, missed: 0, version: "0.2.0", unviable: 4 };
const old = { revision: base, ...checks, ...summary };
const next = { ...old, revision: head };

test("compares only exact Postcodes revisions and the same property workload", () => {
  expect(comparePostcodes(old, next, base, head)).toEqual([]);
  expect(comparePostcodes(old, next, head, base)).toEqual([
    "Baseline revision mismatch",
    "Candidate revision mismatch",
  ]);
  expect(comparePostcodes(old, { ...next, seed: 3 }, base, head)).toEqual([
    "Property seed changed",
  ]);
  expect(comparePostcodes(old, { ...next, runs: 99 }, base, head)).toEqual([
    "Property runs decreased",
  ]);
});

test("rejects a survivor and loss of conclusive mutation evidence", () => {
  expect(comparePostcodes(old, { ...next, caught: 1, missed: 1 }, base, head)).toContain(
    "Mutation effectiveness 2/2 → 1/2",
  );
  expect(comparePostcodes(old, { ...next, caught: 1, unviable: 5 }, base, head)).toContain(
    "Fewer conclusive mutants",
  );
});

test("rejects absent conclusive evidence, tool drift and identical revisions", () => {
  expect(comparePostcodes(old, { ...next, caught: 0 }, base, head)).toContain(
    "Missing conclusive mutants",
  );
  expect(comparePostcodes(old, { ...next, version: "0.3.0" }, base, head)).toEqual([
    "Mutation tool changed",
  ]);
  expect(comparePostcodes(old, old, base, base)).toEqual(["Identical revisions"]);
  expect(comparePostcodes(old, next, base, head)).toEqual([]);
});
