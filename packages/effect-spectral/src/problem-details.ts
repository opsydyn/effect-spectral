import type { RulesetFunctionContext } from "@stoplight/spectral-core"
import { Match, Schema } from "effect"
import { ProblemDetails } from "effect/http"
import type { Policy } from "./policy.js"

type Fields = Readonly<Record<string, unknown>>
const fields = Match.type<unknown>().pipe(
  Match.when(Match.record, (value): Fields => value),
  Match.orElse((): Fields => ({})),
)
const text = Schema.is(Schema.String)
const isObject = Schema.is(Schema.Literal("object"))
function resolve(input: unknown, schemas: Fields, depth = 0): Fields {
  const schema = fields(input)
  function follow(link: string): Fields {
    const name = link
      .slice("#/components/schemas/".length)
      .replaceAll("~1", "/")
      .replaceAll("~0", "~")
    const local = /^#\/components\/schemas\/(?:[^~/]|~[01])+$/.test(link)
    const valid = local && depth < 32 && Object.hasOwn(schemas, name)
    return (valid && resolve(schemas[name], schemas, depth + 1)) || {}
  }
  return Match.value(schema.$ref).pipe(
    Match.when(Match.string, follow),
    Match.orElse(() => schema),
  )
}
const media = (name: string) =>
  name.split(";")[0]?.trim().toLowerCase() === ProblemDetails.contentType
const stringType = Schema.is(Schema.Literal("string"))
const numberType = Schema.is(Schema.Literals(["integer", "number"]))
const isSequence = Schema.is(Schema.Array(Schema.Unknown))
const sequence = Match.type<unknown>().pipe(
  Match.when(isSequence, (values) => values),
  Match.orElse(() => []),
)
function literals(schema: Fields) {
  return [
    ...sequence(schema.enum),
    ...sequence(schema.examples),
    ...["const", "example"].filter((key) => Object.hasOwn(schema, key)).map((key) => schema[key]),
  ]
}
// URI references may be relative. URL alone accepts whitespace and malformed escapes.
function uri(value: unknown) {
  return (
    text(value) &&
    !/[^A-Za-z0-9._~:/?#@!$&'()*+,;=%[\]-]|%(?![0-9a-f]{2})/i.test(value) &&
    URL.canParse(value, "https://example.invalid/")
  )
}
type Check = (schema: Fields, status: string) => boolean
function stringMember(validate: (value: unknown) => boolean): Check {
  function check(schema: Fields) {
    const typed =
      stringType(schema.type) ||
      (schema.type === undefined && (Object.hasOwn(schema, "const") || Array.isArray(schema.enum)))
    return typed && literals(schema).every(validate)
  }
  return check
}
const httpCode = Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 599 }))
const validStatus = Schema.is(httpCode)
function statusMember(schema: Fields, status: string) {
  function matches(value: unknown) {
    const valid = validStatus(value)
    const exact = /^\d{3}$/.test(status)
    const family = /^[1-5]XX$/.test(status)
    const exactMatch = !exact || String(value) === status
    const familyMatch = !family || String(value)[0] === status[0]
    return valid && exactMatch && familyMatch
  }
  const typed =
    numberType(schema.type) ||
    (schema.type === undefined && (Object.hasOwn(schema, "const") || Array.isArray(schema.enum)))
  return typed && literals(schema).every(matches)
}
type Target = { readonly check: Check; readonly member?: string }
function memberCheck(schema: Fields, target: Target, schemas: Fields, status: string) {
  const props = fields(schema.properties)
  return Match.value(target.member).pipe(
    Match.when(undefined, () => target.check(schema, status)),
    Match.orElse(
      (key) => !Object.hasOwn(props, key) || target.check(resolve(props[key], schemas), status),
    ),
  )
}
type Sample = { readonly value: unknown; readonly path: string[] }
function samples(entry: Fields, encode: (key: string) => string) {
  const inline = [{ value: entry.example, path: ["example"] }].filter(() =>
    Object.hasOwn(entry, "example"),
  )
  function named([key, raw]: [string, unknown]) {
    const example = fields(raw)
    return [{ value: example.value, path: ["examples", encode(key), "value"] }].filter(() =>
      Object.hasOwn(example, "value"),
    )
  }
  return [...inline, ...Object.entries(fields(entry.examples)).flatMap(named)]
}
function invalidSample(sample: Sample, target: Target, status: string) {
  const body = fields(sample.value)
  function invalid(key: string) {
    return Object.hasOwn(body, key) && !target.check({ const: body[key] }, status)
  }
  return Match.value(target.member).pipe(
    Match.when(undefined, () => !Match.record(sample.value)),
    Match.orElse(invalid),
  )
}
function checkMedia(entry: Fields, schemas: Fields, target: Target, status: string) {
  const schema = resolve(entry.schema, schemas)
  const tail = (Object.hasOwn(entry, "schema") && ["schema"]) || []
  const field = (target.member && !fields(entry.schema).$ref && ["properties", target.member]) || []
  return [[...tail, ...field]].filter(() => !memberCheck(schema, target, schemas, status))
}
export function problemRules(
  rules: Policy["rules"],
  operations: string,
  schemas: Fields,
  encode: (part: string | number) => string,
) {
  function rule(code: keyof Policy["rules"], message: string, target?: Target) {
    function run(response: unknown, _options: unknown, context: RulesetFunctionContext) {
      const status = String(context.path.at(-1))
      const path = context.path.map(encode)
      const content = fields(fields(response).content)
      const keys = Object.keys(content).filter(media)
      function declared(test: Target) {
        function inspect(key: string) {
          const entry = fields(content[key])
          const invalid = samples(entry, encode).filter((sample) =>
            invalidSample(sample, test, status),
          )
          const member = (test.member && [test.member]) || []
          const examples = invalid.map((sample) => [...sample.path, ...member])
          const failed = checkMedia(entry, schemas, test, status)
          return [...failed, ...examples].map((parts) => ({
            path: [...path, "content", encode(key), ...parts],
            message,
          }))
        }
        return keys.flatMap(inspect)
      }
      const missing = /^[45](?:\d\d|XX)$/.test(status) && keys.length === 0
      return Match.value(target).pipe(
        Match.when(undefined, () => [{ path, message }].filter(() => missing)),
        Match.orElse(declared),
      )
    }
    return {
      given: operations + ".responses[*]",
      severity: rules[code],
      resolved: false,
      then: { function: run },
    }
  }
  return {
    "rfc9457-problem-details": rule(
      "rfc9457-problem-details",
      "Declare application/problem+json for this error response.",
    ),
    "rfc9457-object-schema": rule(
      "rfc9457-object-schema",
      "Document a Problem Details object schema.",
      { check: (schema) => isObject(schema.type) },
    ),
    "rfc9457-type-uri": rule("rfc9457-type-uri", "Problem type must be a URI reference.", {
      member: "type",
      check: stringMember(uri),
    }),
    "rfc9457-instance-uri": rule(
      "rfc9457-instance-uri",
      "Problem instance must be a URI reference.",
      { member: "instance", check: stringMember(uri) },
    ),
    "rfc9457-title-string": rule("rfc9457-title-string", "Problem title must be a string.", {
      member: "title",
      check: stringMember(text),
    }),
    "rfc9457-detail-string": rule("rfc9457-detail-string", "Problem detail must be a string.", {
      member: "detail",
      check: stringMember(text),
    }),
    "rfc9457-status-consistency": rule(
      "rfc9457-status-consistency",
      "Problem status must match the HTTP response status.",
      { member: "status", check: statusMember },
    ),
  }
}
