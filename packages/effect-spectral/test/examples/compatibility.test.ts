import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HttpApiSpectral } from "../../src/index.js"

const snapshot = (version: string, paths: unknown) => ({
  openapi: "3.1.0",
  info: { title: "Library", version },
  paths,
})
const operation = { responses: { "200": { description: "OK" } } }

const baseline = snapshot("1", { "/a~b/tracks": { get: operation } })
const removed = snapshot("2", { "/a~b/tracks": { post: operation } })

it.effect("flags a removed method even when the path survives", () =>
  Effect.gen(function* () {
    const report = yield* HttpApiSpectral.compare(baseline, removed)
    expect(report).toMatchObject({
      from: "1",
      to: "2",
      passed: false,
      changes: [{ code: "operation-removed", pointer: "/paths/~1a~0b~1tracks/get" }],
    })
  }),
)
const tracks = (required: readonly string[]) => {
  const schema = {
    type: "array",
    items: {
      type: "object",
      required,
      properties: { artist: { type: "string" }, title: { type: "string" } },
    },
  }
  const content = { "application/json": { schema } }
  const get = { responses: { "200": { description: "OK", content } } }
  return { "/tracks": { get } }
}
const original = snapshot("1", tracks(["title", "artist"]))
const revised = snapshot("2", tracks(["title"]))
function* responseChange() {
  const result = yield* HttpApiSpectral.compare(original, revised)
  expect(result.changes).toEqual([
    {
      code: "response-required-removed",
      pointer:
        "/paths/~1tracks/get/responses/200/content/application~1json/schema/items/required/1",
      field: "artist",
    },
  ])
}
it.effect("detects a lost guarantee on each returned track", () => Effect.gen(responseChange))
function* compatible() {
  const next = snapshot("1.1", {
    ...tracks(["artist", "title"]),
    "/albums": { get: { ...operation, summary: "Albums" } },
  })
  const result = yield* HttpApiSpectral.compare(original, next)
  expect(result).toMatchObject({ passed: true, changes: [] })
}
it.effect("accepts additions and reordered required keys", () => Effect.gen(compatible))
function* unsupported() {
  const content = { "application/json": { schema: { $ref: "#/components/schemas/Track" } } }
  const get = { responses: { "200": { description: "OK", content } } }
  const ref = snapshot("1", { "/tracks": { get } })
  const result = yield* HttpApiSpectral.compare(ref, ref).pipe(Effect.flip)
  expect(result._tag).toBe("SchemaError")
}
it.effect("rejects an unresolved response shape instead of reporting a pass", () =>
  Effect.gen(unsupported),
)
