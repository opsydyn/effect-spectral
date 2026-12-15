import { Effect, Schema, Option, Match, Ref } from "effect"
export const escape = (s: string) => s.replaceAll("~", "~0").replaceAll("/", "~1")
const unsupported = Schema.optionalKey(Schema.Never)
const localRef = Schema.String.check(Schema.isPattern(/^#\/components\/schemas\/(?:[^~/]|~[01])+$/))
const scalar = Schema.Union([Schema.String, Schema.Number, Schema.Boolean, Schema.Null])
const shape = Schema.Struct({
  enum: Schema.optionalKey(Schema.Array(scalar)),
  type: Schema.optionalKey(
    Schema.Literals(["object", "array", "string", "boolean", "null", "integer", "number"]),
  ),
  required: Schema.optionalKey(Schema.Array(Schema.String)),
  additionalProperties: Schema.optionalKey(
    Schema.Union([Schema.Boolean, Schema.Record(Schema.String, Schema.Unknown)]),
  ),
  properties: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  items: Schema.optionalKey(Schema.Unknown),
  allOf: unsupported,
  oneOf: unsupported,
  anyOf: unsupported,
  $ref: Schema.optionalKey(localRef),
}).check(Schema.makeFilter((s) => s.$ref === undefined || Object.keys(s).length === 1))
const decode = Schema.decodeUnknownEffect(shape)
const checkSize = Schema.decodeUnknownEffect(
  Schema.Struct({
    depth: Schema.Number.check(Schema.isLessThanOrEqualTo(64)),
    count: Schema.Number.check(Schema.isLessThanOrEqualTo(10000)),
  }),
)
type Node = {
  readonly parent?: string
  readonly pointer: string
  readonly shape: typeof shape.Type
}
type Input = { readonly parent?: string; readonly pointer: string; readonly value: unknown }
export function walker(components: Readonly<Record<string, unknown>>, count: Ref.Ref<number>) {
  function* visitShape(
    { pointer, value, ...origin }: Input,
    depth: number,
  ): Effect.fn.Return<readonly Node[], Schema.SchemaError> {
    yield* checkSize({ depth, count: yield* Ref.updateAndGet(count, (n) => n + 1) })
    const node = yield* decode(value)
    function resolve(ref: string) {
      const name = ref
        .slice("#/components/schemas/".length)
        .replaceAll("~1", "/")
        .replaceAll("~0", "~")
      return visit({ ...origin, pointer, value: components[name] }, depth + 1)
    }
    function* children() {
      const fields = Object.entries(node.properties ?? {}).map(([key, value]) => ({
        parent: pointer,
        pointer: pointer + "/properties/" + escape(key),
        value,
      }))
      const items = Option.toArray(Option.fromUndefinedOr(node.items)).map((value) => ({
        parent: pointer,
        pointer: pointer + "/items",
        value,
      }))
      const nested = yield* Effect.forEach([...fields, ...items], (child) =>
        visit(child, depth + 1),
      )
      return [{ ...origin, pointer, shape: node }, ...nested.flat()]
    }
    return yield* Match.value(node.$ref).pipe(
      Match.when(Match.string, resolve),
      Match.orElse(() => Effect.gen(children)),
    )
  }
  const visit = Effect.fnUntraced(visitShape)
  return { walk: (input: Input) => visit(input, 0) }
}
