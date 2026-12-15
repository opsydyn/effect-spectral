import { openApiDrift, type PublicationIssue } from "./response-openapi.js"
import { readBody } from "./response-body.js"
import { acceptsHeaders } from "./response-headers.js"
import { Data, Effect, Exit, Match, Option, Schema } from "effect"
import { ProblemDetails } from "effect/http"
import {
  HttpApi,
  type HttpApiEndpoint,
  type HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api"

type Reason =
  | PublicationIssue
  | "unknown-endpoint"
  | "undocumented-status"
  | "unexpected-status"
  | "undocumented-media-type"
  | "unexpected-media-type"
  | "unsupported-encoding"
  | "body-unavailable"
  | "invalid-body-limit"
  | "body-too-large"
  | "invalid-json"
  | "invalid-headers"
  | "invalid-body"
  | "problem-status"
  | "unexpected-body"
  | "contract-error"

type Observation = {
  readonly group: string
  readonly endpoint: string
  readonly status: number
  readonly mediaType: string | null
}
export class ResponseContractError extends Data.TaggedError("ResponseContractError")<
  Observation & { readonly reason: Reason }
> {}

type Input = {
  readonly response: Response
  readonly checkOpenApi?: boolean
  readonly maxBodyBytes?: number
  readonly expectedStatus?: number
  readonly expectedMediaType?: string
}
type Route = {
  readonly endpoint: HttpApiEndpoint.Top
  readonly method: string
  readonly path: string
  readonly schemas: ReadonlyArray<Schema.Top>
}
function reflect<Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  observed: Observation,
) {
  const matches: Array<Route> = []
  HttpApi.reflect(api, {
    onGroup: () => undefined,
    predicate: ({ group, endpoint }) =>
      group.identifier === observed.group && endpoint.identifier === observed.endpoint,
    onEndpoint: ({ endpoint, successes, errors }) => {
      const schemas = [
        ...(successes.get(observed.status) ?? []),
        ...(errors.get(observed.status) ?? []),
      ]
      matches.push({ endpoint, method: endpoint.method, path: endpoint.path, schemas })
    },
  })
  return matches[0]
}
const media = (value: string | null) => value?.split(";")[0]?.trim().toLowerCase() || null
function variant(schema: Schema.Top) {
  const parts = HttpApiSchema.getEncodeToWithHeadersParts(schema)
  const body = Match.value(schema).pipe(
    Match.when(HttpApiSchema.isWithHeaders, (wrapped) => wrapped.schema),
    Match.orElse(() => parts?.body ?? schema),
  )
  const headers = Match.value(schema).pipe(
    Match.when(HttpApiSchema.isWithHeaders, (wrapped) => wrapped.headers),
    Match.orElse(() => parts && Schema.toCodecStringTree(parts.headers)),
  )
  const encoding = HttpApiSchema.getResponseEncodingSchema(schema)
  const empty = HttpApiSchema.isNoContent(body.ast)
  const contentType = media(encoding.contentType)
  return { body, headers, empty, contentType, encoding: encoding._tag }
}
type Variant = ReturnType<typeof variant>
const parse = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))
const mismatchedStatus = (value: unknown, observed: Observation) =>
  observed.mediaType === ProblemDetails.contentType &&
  Match.record(value) &&
  Object.hasOwn(value, "status") &&
  value.status !== observed.status
function accepts(schema: Schema.Top, value: unknown) {
  const encoded = Schema.toEncoded(schema)
  const decode = Schema.decodeUnknownExit(encoded, { onExcessProperty: "error" })
  return Exit.isSuccess(decode(value))
}
function select(variants: ReadonlyArray<Variant>, observed: Observation) {
  function matches(entry: Variant) {
    return (
      (entry.empty && observed.mediaType === null) ||
      (!entry.empty && entry.contentType === observed.mediaType)
    )
  }
  return variants.filter(matches)
}
const supportedEncoding = Schema.is(Schema.Literals(["Json", "Text"]))
function* checkBody(
  response: Response,
  observed: Observation,
  matching: ReadonlyArray<Variant>,
  limit: number,
) {
  const error = (reason: Reason) => new ResponseContractError({ ...observed, reason })
  const kind = matching[0]?.encoding
  const empty = matching.some((entry) => entry.empty)
  const supported = empty || supportedEncoding(kind)
  const read = readBody(response, limit).pipe(Effect.mapError(error))
  const raw = yield* Match.value(supported).pipe(
    Match.when(Boolean, () => read),
    Match.orElse(() => Effect.fail(error("unsupported-encoding"))),
  )
  const noContent = Effect.void.pipe(
    Effect.filterOrFail(
      () => raw.length === 0,
      () => error("unexpected-body"),
    ),
  )
  function* validate() {
    const json = parse(raw).pipe(Effect.mapError(() => error("invalid-json")))
    const value = yield* Match.value(kind).pipe(
      Match.when("Json", () => json),
      Match.orElse(() => Effect.succeed(String(raw))),
    )
    const valid = Effect.try({
      try: () => matching.some((entry) => accepts(entry.body, value)),
      catch: () => error("contract-error"),
    })
    yield* valid.pipe(
      Effect.filterOrFail(
        () => !mismatchedStatus(value, observed),
        () => error("problem-status"),
      ),
      Effect.filterOrFail(Boolean, () => error("invalid-body")),
    )
  }
  yield* Match.value(empty).pipe(
    Match.when(Boolean, () => noContent),
    Match.orElse(() => Effect.gen(validate)),
  )
}
const verifyBody = Effect.fnUntraced(checkBody)

/** Check a buffered Web Response against the encoded Effect endpoint schemas.
 * Only the clone is read. The caller supplies expected negotiation outcomes.
 */
export const verifyResponse = <
  Id extends string,
  Groups extends HttpApiGroup.Constraint,
  Group extends HttpApiGroup.Identifier<Groups>,
>(
  api: HttpApi.HttpApi<Id, Groups>,
  input: Input & {
    readonly group: Group
    readonly endpoint: HttpApiEndpoint.Identifier<
      HttpApiGroup.EndpointsWithIdentifier<Groups, NoInfer<Group>>
    >
  },
) => {
  function* verify() {
    const { group, endpoint, response, expectedStatus, expectedMediaType } = input
    const status = response.status
    const mediaType = media(response.headers.get("content-type"))
    const observed = { group, endpoint, status, mediaType }
    const error = (reason: Reason) => new ResponseContractError({ ...observed, reason })
    const limit = input.maxBodyBytes ?? 1_048_576
    yield* Effect.void.pipe(
      Effect.filterOrFail(
        () => Number.isSafeInteger(limit) && limit >= 0,
        () => error("invalid-body-limit"),
      ),
    )
    const contract = yield* Effect.try({
      try: () => reflect(api, observed),
      catch: () => error("contract-error"),
    })
    const route = yield* Option.fromUndefinedOr(contract).pipe(
      Effect.fromOption,
      Effect.mapError(() => error("unknown-endpoint")),
    )
    const statusMatches = expectedStatus === undefined || expectedStatus === status
    const mediaMatches = expectedMediaType === undefined || media(expectedMediaType) === mediaType
    const variants = Effect.try({
      try: () => route.schemas.map(variant),
      catch: () => error("contract-error"),
    })
    const matching = yield* variants.pipe(
      Effect.filterOrFail(
        (entries) => entries.length > 0,
        () => error("undocumented-status"),
      ),
      Effect.filterOrFail(
        () => statusMatches,
        () => error("unexpected-status"),
      ),
      Effect.map((entries) => select(entries, observed)),
      Effect.filterOrFail(
        (entries) => entries.length > 0,
        () => error("undocumented-media-type"),
      ),
      Effect.filterOrFail(
        () => mediaMatches,
        () => error("unexpected-media-type"),
      ),
    )
    const accepted = yield* Effect.try({
      try: () => matching.filter((entry) => acceptsHeaders(entry.headers, response.headers)),
      catch: () => error("contract-error"),
    }).pipe(
      Effect.filterOrFail(
        (entries) => entries.length > 0,
        () => error("invalid-headers"),
      ),
    )
    const drift = yield* Effect.try({
      try: () => input.checkOpenApi && openApiDrift(route.endpoint, OpenApi.fromApi(api), status),
      catch: () => error("contract-error"),
    })
    yield* Match.value(drift).pipe(
      Match.when(Match.string, (issue) => Effect.fail(error(issue))),
      Match.orElse(() => verifyBody(response, observed, accepted, limit)),
    )
    return { ...observed, method: route.method, path: route.path } as const
  }
  return Effect.gen(verify)
}
