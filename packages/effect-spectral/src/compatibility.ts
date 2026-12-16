import { Effect, Equal, HashMap, HashSet, Match, Option, Ref, Schema } from "effect";

import { methods } from "./coverage.js";
import { escape, walker } from "./shapes.js";

const text = Schema.String.check(Schema.isPattern(/\S/));
const unsupported = Schema.optionalKey(Schema.Never);
const media = Schema.Struct({ schema: Schema.optionalKey(Schema.Unknown) });
const content = Schema.Record(Schema.String, media);

const response = Schema.Struct({
  $ref: unsupported,
  description: Schema.String,
  content: Schema.optionalKey(content),
});

const body = Schema.Struct({
  $ref: unsupported,
  required: Schema.optionalKey(Schema.Boolean),
  content,
});

const parameter = Schema.Struct({
  $ref: unsupported,
  name: text,
  in: Schema.Literals(["query", "header", "cookie", "path"]),
  required: Schema.optionalKey(Schema.Boolean),
  schema: Schema.optionalKey(Schema.Unknown),
  content: unsupported,
});

const parameters = Schema.optionalKey(Schema.Array(parameter));

const operation = Schema.optionalKey(
  Schema.Struct({
    parameters,
    requestBody: Schema.optionalKey(body),
    responses: Schema.Record(Schema.String, response),
  }),
);

const pathItem = Schema.Struct({
  $ref: unsupported,
  parameters,
  get: operation,
  put: operation,
  post: operation,
  delete: operation,
  options: operation,
  head: operation,
  patch: operation,
  trace: operation,
});

const document = Schema.Struct({
  openapi: Schema.String.check(Schema.isPattern(/^3\.1\.\d+$/)),
  info: Schema.Struct({ title: text, version: text }),
  components: Schema.optionalKey(
    Schema.Struct({ schemas: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)) }),
  ),
  paths: Schema.Record(Schema.String, pathItem),
});

const decode = Schema.decodeUnknownEffect(document);
type Operation = NonNullable<(typeof pathItem.Type)["get"]>;

const operations = (spec: typeof document.Type) =>
  Object.entries(spec.paths).flatMap(([path, item]) =>
    methods.flatMap((method) =>
      Option.toArray(Option.fromNullishOr(item[method])).map((op) => ({
        pointer: "/paths/" + escape(path) + "/" + method,
        inherited: item.parameters ?? [],
        op,
      })),
    ),
  );

function mediaFor(root: string, entries: typeof content.Type) {
  return Object.entries(entries).map(([mime, item]) => ({
    pointer: root + "/content/" + escape(mime),
    value: item.schema,
  }));
}

function responses(pointer: string, op: Operation) {
  return Object.entries(op.responses).map(([status, res]) => ({
    pointer: pointer + "/responses/" + escape(status),
    content: res.content ?? {},
  }));
}

type Entry = ReturnType<typeof operations>[number];

function paramKey(param: typeof parameter.Type) {
  const name = Match.value(param.in).pipe(
    Match.when("header", () => param.name.toLowerCase()),
    Match.orElse(() => param.name),
  );
  return param.in + "/" + escape(name);
}

const isPath = Schema.is(Schema.Literal("path"));

const numericSubtype = (expected: unknown, actual: unknown) =>
  Match.value([expected, actual] as const).pipe(
    Match.when(["number", "integer"], () => true),
    Match.orElse(() => false),
  );

function request({ pointer, op, inherited }: Entry) {
  const all = [...inherited, ...(op.parameters ?? [])];
  const effective = new Map(all.map((p) => [paramKey(p), p]));
  const params = Array.from(effective, ([key, p]) => ({
    pointer: pointer + "/parameters/" + key,
    value: p.schema,
    required: p.required === true || isPath(p.in),
  }));
  const root = pointer + "/requestBody";
  const media = mediaFor(root, op.requestBody?.content ?? {});
  const mandatory = [
    ...params
      .filter((p) => p.required)
      .map((p) => ({ code: "request-parameter-required", pointer: p.pointer })),
    ...[{ code: "request-body-required", pointer: root }].filter(
      () => op.requestBody?.required === true,
    ),
  ];
  return { params, media, mandatory };
}

const shapeOrEmpty = (value: unknown) =>
  Match.value(value).pipe(
    Match.when(undefined, () => ({})),
    Match.orElse((schema) => schema),
  );

function* projectDocument(spec: typeof document.Type) {
  const { walk } = walker(spec.components?.schemas ?? {}, yield* Ref.make(0), yield* Ref.make(0));

  function* collect(entry: Entry) {
    const { pointer, op } = entry;
    const input = request(entry);
    const inputs = yield* Effect.forEach([...input.params, ...input.media], (item) =>
      walk({ pointer: item.pointer + "/schema", value: shapeOrEmpty(item.value) }),
    );
    const statuses = responses(pointer, op);
    const bodies = statuses.flatMap((entry) => mediaFor(entry.pointer, entry.content));
    const nodes = yield* Effect.forEach(bodies, (body) =>
      walk({ pointer: body.pointer + "/schema", value: shapeOrEmpty(body.value) }),
    );
    return { pointer, statuses, bodies, nodes: nodes.flat(), input, inputs: inputs.flat() };
  }

  return yield* Effect.forEach(operations(spec), (entry) => Effect.gen(() => collect(entry)));
}

const project = Effect.fnUntraced(projectDocument);
type Route = Effect.Success<ReturnType<typeof project>>[number];
type Node = Route["nodes"][number];
type Change = { readonly code: string; readonly pointer: string; readonly field?: string };

function missing(
  before: readonly { pointer: string }[],
  after: readonly { pointer: string }[],
  code: string,
) {
  const retained = new Set(after.map((x) => x.pointer));
  return before.filter((x) => !retained.has(x.pointer)).map(({ pointer }) => ({ code, pointer }));
}

const outputCodes = {
  side: "response",
  openness: "response-object-opened",
  values: "response-enum-widened",
  required: "response-required-removed",
  type: "response-type-changed",
};

const inputCodes = {
  side: "request",
  openness: "request-object-closed",
  values: "request-enum-narrowed",
  required: "request-required-added",
  type: "request-type-changed",
};

function sameSingleton(exclusive: Node, inclusive: Node) {
  const onlyOne = exclusive.shape.oneOf?.length === 1 && exclusive.shape.anyOf === undefined;
  const onlyAny = inclusive.shape.anyOf?.length === 1 && inclusive.shape.oneOf === undefined;
  return (
    onlyOne &&
    onlyAny &&
    HashSet.some(inclusive.anyOf, (branch) => HashMap.has(exclusive.oneOf, branch))
  );
}

function compositionChanges(node: Node, other: Node, codes: typeof outputCodes) {
  const { pointer, allOf, anyOf, oneOf } = node;
  const equivalent = sameSingleton(node, other) || sameSingleton(other, node);
  const widened =
    HashSet.size(anyOf) > 0 &&
    (HashSet.size(other.anyOf) === 0 || !HashSet.isSubset(other.anyOf, anyOf));
  return [
    ...[{ code: codes.side + "-anyOf-changed", pointer: pointer + "/anyOf" }].filter(
      () => !equivalent && widened,
    ),
    ...[{ code: codes.side + "-oneOf-changed", pointer: pointer + "/oneOf" }].filter(
      () => !equivalent && !Equal.equals(oneOf, other.oneOf),
    ),
    ...[{ code: codes.side + "-allOf-changed", pointer: pointer + "/allOf" }].filter(
      () => !HashSet.isSubset(allOf, other.allOf),
    ),
  ];
}

function compareNode(node: Node, other: Node, codes: typeof outputCodes) {
  const { pointer, shape } = node;
  const retained = new Set(other.shape.required);
  const lost = (shape.required ?? [])
    .map((field, i) => ({
      code: codes.required,
      pointer: pointer + "/required/" + i,
      field,
    }))
    .filter((x) => !retained.has(x.field));
  const changed =
    shape.type !== undefined &&
    shape.type !== other.shape.type &&
    !numericSubtype(shape.type, other.shape.type);
  const allowed = new Set(shape.enum);
  const values =
    shape.enum !== undefined &&
    (other.shape.enum === undefined || other.shape.enum.some((value) => !allowed.has(value)));
  const opened = shape.additionalProperties === false && other.shape.additionalProperties !== false;
  return [
    ...compositionChanges(node, other, codes),
    ...[{ code: codes.openness, pointer: pointer + "/additionalProperties" }].filter(() => opened),
    ...lost,
    ...[{ code: codes.values, pointer: pointer + "/enum" }].filter(() => values),
    ...[{ code: codes.type, pointer: pointer + "/type" }].filter(() => changed),
  ];
}

function closedInput(next: Node, old: Node) {
  const allowed = next.shape.properties ?? {};
  const removed = Object.keys(old.shape.properties ?? {}).filter(
    (field) => next.shape.additionalProperties === false && !Object.hasOwn(allowed, field),
  );
  return removed.map((field) => ({
    code: "request-property-removed",
    pointer: next.pointer + "/properties/" + escape(field),
    field,
  }));
}

function requestChanges(old: Route, next: Route): readonly Change[] {
  const mandatory = next.input.mandatory.filter(
    (m) => !old.input.mandatory.some((o) => o.pointer === m.pointer),
  );
  const media = missing(old.input.media, next.input.media, "request-media-removed");
  const params = missing(old.input.params, next.input.params, "request-parameter-removed");
  const previous = new Map(old.inputs.map((n) => [n.pointer, n]));

  function compareInput(n: Node) {
    return Match.value(previous.get(n.pointer)).pipe(
      Match.when(undefined, () => []),
      Match.orElse((other) => [...closedInput(n, other), ...compareNode(n, other, inputCodes)]),
    );
  }

  return [...mandatory, ...media, ...params, ...next.inputs.flatMap(compareInput)];
}

function changesFor(old: Route, next: Route): readonly Change[] {
  const nodes = new Map(next.nodes.map((n) => [n.pointer, n]));
  const statuses = missing(old.statuses, next.statuses, "response-removed");
  const bodies = missing(old.bodies, next.bodies, "response-media-removed").filter(
    (body) => !statuses.some((s) => body.pointer.startsWith(s.pointer + "/")),
  );
  const removed = old.nodes
    .filter((n) => n.parent !== undefined && nodes.has(n.parent) && !nodes.has(n.pointer))
    .map(({ pointer }) => ({ code: "response-schema-removed", pointer }));

  function compareExisting(n: Node) {
    const next = nodes.get(n.pointer);
    return Match.value(next).pipe(
      Match.when(undefined, () => []),
      Match.orElse((other) => compareNode(n, other, outputCodes)),
    );
  }

  const changes = old.nodes.flatMap(compareExisting);
  return [...statuses, ...bodies, ...removed, ...changes, ...requestChanges(old, next)];
}

export const compare = (baseline: unknown, candidate: unknown) => {
  function* inspect() {
    const before = yield* decode(baseline);
    const after = yield* decode(candidate);
    const original = yield* project(before);
    const updated = yield* project(after);
    const current = new Map(updated.map((route) => [route.pointer, route]));

    function diff(old: Route): readonly Change[] {
      return Match.value(current.get(old.pointer)).pipe(
        Match.when(undefined, () => [{ code: "operation-removed", pointer: old.pointer }]),
        Match.orElse((next) => changesFor(old, next)),
      );
    }

    const changes = original.flatMap(diff);
    return {
      from: before.info.version,
      to: after.info.version,
      passed: changes.length === 0,
      changes,
    };
  }

  return Effect.gen(inspect);
};
