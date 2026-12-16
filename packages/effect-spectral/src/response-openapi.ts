import { Equal, identity, Match, Option, Predicate, Record, Schema } from "effect";
import { HttpApi, type HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { methods } from "./coverage.js";

export type PublicationIssue =
  | "openapi-operation"
  | "openapi-status"
  | "openapi-media-type"
  | "openapi-headers"
  | "openapi-schema";

type Document = OpenApi.OpenAPISpec;
type ResponseSpec = OpenApi.OpenApiSpecResponse;

function baseline(endpoint: HttpApiEndpoint.Top) {
  const include = { excluded: false };
  const original = endpoint
    .annotate(OpenApi.Override, {})
    .annotate(OpenApi.Transform, identity)
    .annotate(OpenApi.Exclude, include.excluded);
  const group = HttpApiGroup.make("reference").add(original);
  return OpenApi.fromApi(HttpApi.make("Reference").add(group));
}

function operation(document: Document, path: string, method: string) {
  const item = document.paths[path];
  const verb = methods.find((key) => key === method.toLowerCase());
  return Match.value(verb).pipe(
    Match.when(undefined, () => item?.["x-oai-additionalOperations"]?.QUERY),
    Match.orElse((key) => item?.[key]),
  );
}

function headerShapes(response: ResponseSpec) {
  const entries = Record.map(response.headers ?? {}, (field) => ({
    required: field.required ?? false,
    schema: field.schema,
  }));
  return Record.mapKeys(entries, (name) => name.toLowerCase());
}

function bodies(response: ResponseSpec) {
  const entries = Record.map(response.content ?? {}, (entry) => ({
    schema: entry.schema,
    stream: entry["x-effect-stream"],
  }));
  return Record.mapKeys(entries, (name) => name.toLowerCase());
}

function localName(link: string) {
  return link.slice("#/components/schemas/".length).replaceAll("~1", "/").replaceAll("~0", "~");
}

const localRef = Schema.String.check(Schema.isPattern(/^#\/components\/schemas\//));
const reference = Schema.decodeUnknownOption(Schema.Struct({ $ref: localRef }));

const children = Match.type<unknown>().pipe(
  Match.when(Predicate.isObjectOrArray, (value) => Object.values(value)),
  Match.orElse(() => []),
);

// The set visits each reachable object once, including recursive component definitions.
function shapes(input: unknown, document: Document) {
  const pending = new Set<unknown>([input]);
  const components = new Map<string, unknown>();

  for (const value of pending) {
    for (const child of children(value)) pending.add(child);

    for (const link of Option.toArray(reference(value))) {
      const name = localName(link.$ref);
      const schema = document.components.schemas?.[name];
      components.set(name, schema);
      pending.add(schema);
    }
  }

  return { input, components: Object.fromEntries(components) };
}

function compare(
  expected: ResponseSpec,
  actual: ResponseSpec,
  source: Document,
  published: Document,
): PublicationIssue | undefined {
  const left = bodies(expected);
  const right = bodies(actual);
  const keys = Equal.equals(Object.keys(left).sort(), Object.keys(right).sort());
  const declared = shapes(headerShapes(expected), source);
  const documented = shapes(headerShapes(actual), published);
  const headers = Equal.equals(declared, documented);
  const schemas = Equal.equals(shapes(left, source), shapes(right, published));
  return Match.value({ keys, headers, schemas }).pipe(
    Match.when({ keys: false }, () => "openapi-media-type" as const),
    Match.when({ headers: false }, () => "openapi-headers" as const),
    Match.when({ schemas: false }, () => "openapi-schema" as const),
    Match.orElse(() => undefined),
  );
}

export function openApiDrift(
  endpoint: HttpApiEndpoint.Top,
  published: Document,
  status: number,
): PublicationIssue | undefined {
  const source = baseline(endpoint);
  const path = Object.keys(source.paths)[0] ?? "";
  const expected = operation(source, path, endpoint.method)?.responses[status];
  const actual = operation(published, path, endpoint.method);
  const response = actual?.responses?.[status];
  const pair = Option.all([Option.fromUndefinedOr(expected), Option.fromUndefinedOr(response)]);
  const missing: PublicationIssue = (actual && "openapi-status") || "openapi-operation";
  return Option.match(pair, {
    onNone: () => missing,
    onSome: ([left, right]) => compare(left, right, source, published),
  });
}
