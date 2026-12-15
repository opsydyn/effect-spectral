import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { documentation } from "../../src/coverage.js"
import { inspectDocumentation } from "../../src/lint.js"
import { resolvePolicy } from "../../src/policy.js"

const decode = Schema.decodeUnknownSync(documentation)
const strict = resolvePolicy({ preset: "strict" })
const ref = { $ref: "#/components/schemas/Issue" }
const plain = { description: "Unavailable" }
const issue = (entry: unknown) => ({
  ...plain,
  content: { "Application/Problem+JSON; charset=utf-8": entry },
})
function inspect(responses: unknown, shape: unknown = {}) {
  const get = { summary: "Find", description: "Find a book", responses }
  const Issue = { description: "Problem", ...(typeof shape === "object" && shape) }
  const doc = decode({
    openapi: "3.1.0",
    info: { title: "Store", version: "1", description: "Store" },
    paths: { "/items": { get } },
    components: { schemas: { Issue } },
  })
  return inspectDocumentation(doc, strict)
}
function* responseClasses() {
  const report = yield* inspect({ 200: plain, default: plain, "4XX": plain, 503: plain })
  expect(report.passed).toBeTruthy()
  expect(report.findings.map((f) => f.pointer).sort()).toEqual([
    "/paths/~1items/get/responses/4XX",
    "/paths/~1items/get/responses/503",
  ])
}
it.effect("adoption warnings only apply to explicit error statuses and error ranges", () =>
  Effect.gen(responseClasses),
)
function* statusExamples() {
  const schema = { type: "object", properties: { status: { type: "integer" } } }
  const report = yield* inspect(
    {
      404: issue({ schema: ref, example: { status: 500 } }),
      "5XX": issue({ schema: ref, examples: { timeout: { value: { status: 504 } } } }),
    },
    schema,
  )
  expect(report.findings).toMatchObject([
    {
      code: "rfc9457-status-consistency",
      pointer:
        "/paths/~1items/get/responses/404/content/Application~1Problem+JSON; charset=utf-8/example/status",
    },
  ])
}
it.effect("checks examples against the consuming response code through local references", () =>
  Effect.gen(statusExamples),
)
function* unresolved() {
  for (const schema of [
    ref,
    { $ref: "https://example.invalid/problem" },
    { $ref: "#/components/schemas/Missing" },
  ]) {
    const report = yield* inspect({ 404: issue({ schema }) }, ref)
    expect(report.findings.map((f) => f.code)).toContain("rfc9457-object-schema")
  }
}
it.effect("reports unresolved, cyclic and external problem schemas", () => Effect.gen(unresolved))
function* invalidExamples() {
  const media = issue({
    schema: { type: "object" },
    examples: {
      "bad/one": { value: { type: "bad type", instance: 3, title: 1, detail: false, status: 404 } },
      scalar: { value: "failed" },
    },
  })
  const report = yield* inspect({ "5XX": media })
  expect(report.findings.map((f) => f.code).sort()).toEqual([
    "rfc9457-detail-string",
    "rfc9457-instance-uri",
    "rfc9457-object-schema",
    "rfc9457-status-consistency",
    "rfc9457-title-string",
    "rfc9457-type-uri",
  ])
  expect(report.findings.map((f) => f.pointer)).toContain(
    "/paths/~1items/get/responses/5XX/content/Application~1Problem+JSON; charset=utf-8/examples/bad~1one/value/status",
  )
}
it.effect("checks named examples and escapes their pointers", () => Effect.gen(invalidExamples))
function* literals() {
  const schema = {
    type: "object",
    properties: {
      status: { type: "integer", enum: [403, 404] },
      instance: { type: "string", examples: ["/safe", "bad url"] },
    },
  }
  const report = yield* inspect({ 404: issue({ schema }) })
  expect(report.findings.map((f) => f.code).sort()).toEqual([
    "rfc9457-instance-uri",
    "rfc9457-status-consistency",
  ])
}
it.effect("matches every enum and schema example against the response", () => Effect.gen(literals))
