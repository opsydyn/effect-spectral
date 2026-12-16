import { Data, Effect, Exit, Match, Option, Predicate, Schema, SchemaAST } from "effect";
import { ProblemDetails } from "effect/http";
import {
  HttpApi,
  type HttpApiEndpoint,
  type HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";

import { readBody } from "./response-body.js";
import { acceptsHeaders } from "./response-headers.js";
import { openApiDrift, type PublicationIssue } from "./response-openapi.js";
import { type Progress, verifyStream } from "./response-stream.js";

type Reason =
  | PublicationIssue
  | "expected-sse"
  | "short-stream"
  | "invalid-stream-sample"
  | "invalid-event"
  | "invalid-record"
  | "stream-failure"
  | "stream-retry"
  | "unknown-endpoint"
  | "undocumented-status"
  | "unexpected-method"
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
  | "contract-error";

type Observation = {
  readonly group: string;
  readonly endpoint: string;
  readonly status: number;
  readonly mediaType: string | null;
};

export class ResponseContractError extends Data.TaggedError("ResponseContractError")<
  Observation & { readonly reason: Reason }
> {}

type Input = {
  readonly response: Response;
  readonly checkOpenApi?: boolean;
  /** Set to the actual method for HEAD requests handled by a GET endpoint. */
  readonly requestMethod?: string;
  /** Require this many records, events or bytes, then stop reading the clone. */
  readonly streamSampleSize?: number;
  readonly maxBodyBytes?: number;
  readonly expectedStatus?: number;
  readonly expectedMediaType?: string;
};

type Route = {
  readonly endpoint: HttpApiEndpoint.Top;
  readonly method: string;
  readonly path: string;
  readonly schemas: ReadonlyArray<Schema.Top>;
};

function reflect<Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  observed: Observation,
) {
  const matches: Array<Route> = [];
  HttpApi.reflect(api, {
    onGroup: () => undefined,
    predicate: ({ group, endpoint }) =>
      group.identifier === observed.group && endpoint.identifier === observed.endpoint,
    onEndpoint: ({ endpoint, successes, errors }) => {
      const streams = Array.from(endpoint.success).filter((schema) =>
        matchesStream(schema, observed.status),
      );
      const schemas = [
        ...streams,
        ...(successes.get(observed.status) ?? []),
        ...(errors.get(observed.status) ?? []),
      ];
      matches.push({ endpoint, method: endpoint.method, path: endpoint.path, schemas });
    },
  });
  return matches[0];
}

const media = (value: string | null) => value?.split(";")[0]?.trim().toLowerCase() || null;

function unwrap(schema: Schema.Top) {
  return Match.value(schema).pipe(
    Match.when(HttpApiSchema.isWithHeaders, (wrapped) => wrapped.schema),
    Match.orElse(() => HttpApiSchema.getEncodeToWithHeadersParts(schema)?.body ?? schema),
  );
}

const streamTag = Schema.is(Schema.Literals(["StreamSse", "StreamNdjson", "StreamUint8Array"]));

function isStream(schema: Schema.Top): schema is HttpApiSchema.StreamSchema {
  return Predicate.hasProperty(schema, "_tag") && streamTag(schema._tag);
}

function statusOf({ ast }: Schema.Top) {
  return (
    SchemaAST.resolveAt<number>("httpApiStatus")(ast) ?? ast.context?.annotations?.httpApiStatus
  );
}

function matchesStream(schema: Schema.Top, status: number) {
  const body = unwrap(schema);
  const code = statusOf(schema) ?? statusOf(body) ?? 200;
  return isStream(body) && code === status;
}

const streamOf = Option.liftPredicate(isStream);

function variant(schema: Schema.Top) {
  const parts = HttpApiSchema.getEncodeToWithHeadersParts(schema);
  const body = unwrap(schema);
  const stream = Option.getOrUndefined(streamOf(body));
  const headers = Match.value(schema).pipe(
    Match.when(HttpApiSchema.isWithHeaders, (wrapped) => wrapped.headers),
    Match.orElse(() => parts && Schema.toCodecStringTree(parts.headers)),
  );
  const encoding = HttpApiSchema.getResponseEncodingSchema(schema);
  const empty = HttpApiSchema.isNoContent(body.ast);
  const types = stream?.contentTypes ?? [encoding.contentType];
  const contentTypes = types.map(media);
  return { body, headers, empty, contentTypes, stream, encoding: encoding._tag };
}

type Variant = ReturnType<typeof variant>;
const parse = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const mismatchedStatus = (value: unknown, observed: Observation) =>
  observed.mediaType === ProblemDetails.contentType &&
  Match.record(value) &&
  Object.hasOwn(value, "status") &&
  value.status !== observed.status;

function accepts(schema: Schema.Top, value: unknown) {
  const encoded = Schema.toEncoded(schema);
  const decode = Schema.decodeUnknownExit(encoded, { onExcessProperty: "error" });
  return Exit.isSuccess(decode(value));
}

const isGet = Schema.is(Schema.Literal("GET"));
const isSse = Schema.is(Schema.Literal("sse"));
const isHead = Schema.is(Schema.Literal("HEAD"));

const emptyFailure = Match.type<"body-too-large" | "body-unavailable">().pipe(
  Match.when("body-too-large", () => "unexpected-body" as const),
  Match.when("body-unavailable", () => "body-unavailable" as const),
  Match.exhaustive,
);

function select(variants: ReadonlyArray<Variant>, observed: Observation, method: string) {
  const head = isHead(method);
  const omitted = observed.mediaType === null;

  function matches(entry: Variant) {
    const optional = head && (entry.empty || omitted);
    const empty = entry.empty && omitted;
    const represented = !entry.empty && entry.contentTypes.includes(observed.mediaType);
    return optional || empty || represented;
  }

  return variants.filter(matches);
}

const supportedEncoding = Schema.is(Schema.Literals(["Json", "Text"]));

function* checkBody(
  response: Response,
  observed: Observation,
  matching: ReadonlyArray<Variant>,
  limit: number,
) {
  const error = (reason: Reason) => new ResponseContractError({ ...observed, reason });
  const kind = matching[0]?.encoding;
  const empty = matching.some((entry) => entry.empty);
  const supported = empty || supportedEncoding(kind);
  const read = readBody(response, limit).pipe(Effect.mapError(error));
  const raw = yield* Match.value(supported).pipe(
    Match.when(Boolean, () => read),
    Match.orElse(() => Effect.fail(error("unsupported-encoding"))),
  );
  const noContent = Effect.void.pipe(
    Effect.filterOrFail(
      () => raw.length === 0,
      () => error("unexpected-body"),
    ),
  );

  function* validate() {
    const json = parse(raw).pipe(Effect.mapError(() => error("invalid-json")));
    const value = yield* Match.value(kind).pipe(
      Match.when("Json", () => json),
      Match.orElse(() => Effect.succeed(String(raw))),
    );
    const valid = Effect.try({
      try: () => matching.some((entry) => accepts(entry.body, value)),
      catch: () => error("contract-error"),
    });
    yield* valid.pipe(
      Effect.filterOrFail(
        () => !mismatchedStatus(value, observed),
        () => error("problem-status"),
      ),
      Effect.filterOrFail(Boolean, () => error("invalid-body")),
    );
  }

  yield* Match.value(empty).pipe(
    Match.when(Boolean, () => noContent),
    Match.orElse(() => Effect.gen(validate)),
  );
}

const verifyBody = Effect.fnUntraced(checkBody);

function* checkRepresentation(
  input: Input,
  observed: Observation,
  method: string,
  accepted: ReadonlyArray<Variant>,
  limit: number,
  progress: Progress | undefined,
) {
  const { response, streamSampleSize: sample } = input;
  const error = (reason: Reason) => new ResponseContractError({ ...observed, reason });
  const entry = Match.value(method).pipe(
    Match.when("HEAD", () => undefined),
    Match.orElse(() => accepted[0]?.stream),
  );
  const validSample = sample !== undefined && Number.isSafeInteger(sample) && sample > 0;
  const sampling = entry !== undefined && validSample;
  yield* Effect.void.pipe(
    Effect.filterOrFail(
      () => progress === undefined || isSse(entry?.mode),
      () => error("expected-sse"),
    ),
    Effect.filterOrFail(
      () => sample === undefined || sampling,
      () => error("invalid-stream-sample"),
    ),
  );
  const noBody = readBody(response, 0).pipe(
    Effect.mapError((reason) => error(emptyFailure(reason))),
    Effect.asVoid,
  );
  const buffered = Match.value(method).pipe(
    Match.when("HEAD", () => noBody),
    Match.orElse(() => verifyBody(response, observed, accepted, limit)),
    Effect.map(() => undefined),
  );

  function inspect(schema: HttpApiSchema.StreamSchema) {
    return verifyStream(response, schema, limit, sample, progress).pipe(
      Effect.mapError(error),
      Effect.catchDefect(() => Effect.fail(error("contract-error"))),
    );
  }

  return yield* Match.value(entry).pipe(
    Match.when(undefined, () => buffered),
    Match.orElse(inspect),
  );
}

const verifyRepresentation = Effect.fnUntraced(checkRepresentation);

/** Check a Web Response against an Effect endpoint. Streams default to checking through EOF.
 * Only the clone is read. The caller supplies expected negotiation outcomes.
 */
export const verifyResponse = <
  Id extends string,
  Groups extends HttpApiGroup.Constraint,
  Group extends HttpApiGroup.Identifier<Groups>,
>(
  api: HttpApi.HttpApi<Id, Groups>,
  input: Input & {
    readonly group: Group;
    readonly endpoint: HttpApiEndpoint.Identifier<
      HttpApiGroup.EndpointsWithIdentifier<Groups, NoInfer<Group>>
    >;
  },
) => verifyConnectedResponse(api, input, undefined);

export const verifyConnectedResponse = <
  Id extends string,
  Groups extends HttpApiGroup.Constraint,
  Group extends HttpApiGroup.Identifier<Groups>,
>(
  api: HttpApi.HttpApi<Id, Groups>,
  input: Input & {
    readonly group: Group;
    readonly endpoint: HttpApiEndpoint.Identifier<
      HttpApiGroup.EndpointsWithIdentifier<Groups, NoInfer<Group>>
    >;
  },
  progress: Progress | undefined,
) => {
  function* verify() {
    const { group, endpoint, response, expectedStatus, expectedMediaType } = input;
    const status = response.status;
    const mediaType = media(response.headers.get("content-type"));
    const observed = { group, endpoint, status, mediaType };
    const error = (reason: Reason) => new ResponseContractError({ ...observed, reason });
    const limit = input.maxBodyBytes ?? 1_048_576;
    yield* Effect.void.pipe(
      Effect.filterOrFail(
        () => Number.isSafeInteger(limit) && limit >= 0,
        () => error("invalid-body-limit"),
      ),
    );
    const contract = yield* Effect.try({
      try: () => reflect(api, observed),
      catch: () => error("contract-error"),
    });
    const route = yield* Option.fromUndefinedOr(contract).pipe(
      Effect.fromOption,
      Effect.mapError(() => error("unknown-endpoint")),
    );
    const method = input.requestMethod ?? route.method;
    const fallback = isHead(method) && isGet(route.method);
    const methodMatches = method === route.method || fallback;
    const statusMatches = expectedStatus === undefined || expectedStatus === status;
    const mediaMatches = expectedMediaType === undefined || media(expectedMediaType) === mediaType;
    const variants = Effect.try({
      try: () => route.schemas.map(variant),
      catch: () => error("contract-error"),
    });
    const matching = yield* variants.pipe(
      Effect.filterOrFail(
        () => methodMatches,
        () => error("unexpected-method"),
      ),
      Effect.filterOrFail(
        (entries) => entries.length > 0,
        () => error("undocumented-status"),
      ),
      Effect.filterOrFail(
        () => statusMatches,
        () => error("unexpected-status"),
      ),
      Effect.map((entries) => select(entries, observed, method)),
      Effect.filterOrFail(
        (entries) => entries.length > 0,
        () => error("undocumented-media-type"),
      ),
      Effect.filterOrFail(
        () => mediaMatches,
        () => error("unexpected-media-type"),
      ),
    );
    const accepted = yield* Effect.try({
      try: () => matching.filter((entry) => acceptsHeaders(entry.headers, response.headers)),
      catch: () => error("contract-error"),
    }).pipe(
      Effect.filterOrFail(
        (entries) => entries.length > 0,
        () => error("invalid-headers"),
      ),
    );
    const drift = yield* Effect.try({
      try: () => input.checkOpenApi && openApiDrift(route.endpoint, OpenApi.fromApi(api), status),
      catch: () => error("contract-error"),
    });
    yield* Effect.void.pipe(
      Effect.filterOrFail(
        () => !drift,
        () => error(drift || "contract-error"),
      ),
    );
    const stream = yield* verifyRepresentation(input, observed, method, accepted, limit, progress);
    const metadata = { ...observed, method, path: route.path } as const;
    return { ...metadata, stream } as const;
  }

  return Effect.gen(verify);
};
