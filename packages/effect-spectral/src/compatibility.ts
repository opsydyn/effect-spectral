import { Effect, Schema, Option, Match } from "effect"
import { methods } from "./coverage.js"

const text = Schema.String.check(Schema.isPattern(/\S/))
const required = Schema.optionalKey(Schema.Array(Schema.String))
const unsupported = Schema.optionalKey(Schema.Never)
const inline = {
  required,
  $ref: unsupported,
  allOf: unsupported,
  oneOf: unsupported,
  anyOf: unsupported,
}
const shape = Schema.Struct({ ...inline, items: Schema.optionalKey(Schema.Struct(inline)) })
const media = Schema.Struct({ schema: Schema.optionalKey(shape) })
const response = Schema.Struct({
  $ref: unsupported,
  description: Schema.String,
  content: Schema.optionalKey(Schema.Struct({ "application/json": Schema.optionalKey(media) })),
})
const operation = Schema.optionalKey(
  Schema.Struct({
    responses: Schema.Record(Schema.String, response),
  }),
)
const pathItem = Schema.Struct({
  $ref: unsupported,
  get: operation,
  put: operation,
  post: operation,
  delete: operation,
  options: operation,
  head: operation,
  patch: operation,
  trace: operation,
})
const document = Schema.Struct({
  openapi: Schema.String.check(Schema.isPattern(/^3\.1\.\d+$/)),
  info: Schema.Struct({ title: text, version: text }),
  paths: Schema.Record(Schema.String, pathItem),
})
const decode = Schema.decodeUnknownEffect(document)
const escape = (s: string) => s.replaceAll("~", "~0").replaceAll("/", "~1")
type Operation = NonNullable<(typeof pathItem.Type)["get"]>
const operations = (spec: typeof document.Type) =>
  Object.entries(spec.paths).flatMap(([path, item]) =>
    methods.flatMap((method) =>
      Option.toArray(Option.fromNullishOr(item[method])).map((op) => ({
        pointer: "/paths/" + escape(path) + "/" + method,
        op,
      })),
    ),
  )
function fieldsForResponse([status, res]: [string, typeof response.Type]) {
  const schema = res.content?.["application/json"]?.schema
  const root = "/responses/" + escape(status) + "/content/application~1json/schema"
  return [
    { suffix: root, fields: schema?.required ?? [] },
    { suffix: root + "/items", fields: schema?.items?.required ?? [] },
  ]
}
const guarantees = (op: Operation) => Object.entries(op.responses).flatMap(fieldsForResponse)
type Change =
  | { readonly code: "operation-removed"; readonly pointer: string }
  | { readonly code: "response-required-removed"; readonly pointer: string; readonly field: string }
function removedFields(pointer: string, old: Operation, next: Operation): readonly Change[] {
  const retained = new Map(guarantees(next).map((g) => [g.suffix, new Set(g.fields)]))
  return guarantees(old).flatMap(({ suffix, fields }) =>
    fields
      .map((field, index) => ({
        code: "response-required-removed" as const,
        pointer: pointer + suffix + "/required/" + index,
        field,
      }))
      .filter(({ field }) => !retained.get(suffix)?.has(field)),
  )
}
const lost = (pointer: string, old: Operation, next: Operation | undefined): readonly Change[] =>
  Match.value(next).pipe(
    Match.when(undefined, () => [{ code: "operation-removed" as const, pointer }]),
    Match.orElse((op) => removedFields(pointer, old, op)),
  )
export const compare = (baseline: unknown, candidate: unknown) => {
  function* inspect() {
    const before = yield* decode(baseline)
    const after = yield* decode(candidate)
    const current = new Map(operations(after).map(({ pointer, op }) => [pointer, op]))
    const changes = operations(before).flatMap(({ pointer, op }) =>
      lost(pointer, op, current.get(pointer)),
    )
    return {
      from: before.info.version,
      to: after.info.version,
      passed: changes.length === 0,
      changes,
    }
  }
  return Effect.gen(inspect)
}
