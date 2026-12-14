import { Effect } from "effect"
import { expect, it } from "vitest"
import * as fc from "fast-check"
import { HttpApiSpectral } from "../../src/index.js"

function contract(required: readonly string[], summary: string) {
  const content = { "application/json": { schema: { type: "object", required } } }
  const get = { summary, responses: { "200": { description: "OK", content } } }
  return {
    openapi: "3.1.0",
    info: { title: "Library", version: "1" },
    paths: { "/tracks": { get } },
  }
}
async function verifyGuarantees(fields: string[], summary: string) {
  const original = contract(fields, "List tracks")
  const next = contract(fields.toReversed(), summary)
  const result = await Effect.runPromise(HttpApiSpectral.compare(original, next))
  expect(result).toMatchObject({ passed: true, changes: [] })
  const removed = contract(fields.slice(1), summary)
  const broken = await Effect.runPromise(HttpApiSpectral.compare(original, removed))
  expect(broken).toMatchObject({ passed: false })
  expect(broken.changes).toMatchObject([{ field: fields[0], code: "response-required-removed" }])
}
const keys = fc.uniqueArray(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 12 })
const guarantees = fc.asyncProperty(keys, fc.string(), verifyGuarantees)
it("keeps required field identity across reordering and documentation edits", () =>
  fc.assert(guarantees, { seed: 808, numRuns: 100 }))
