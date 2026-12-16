import { Effect, HashMap, HashSet, Match, Option, Ref, Schema } from "effect";

export const escape = (s: string) => s.replaceAll("~", "~0").replaceAll("/", "~1");

const localRef = Schema.String.check(
  Schema.isPattern(/^#\/components\/schemas\/(?:[^~/]|~[01])+$/),
);

const scalar = Schema.Union([Schema.String, Schema.Number, Schema.Boolean, Schema.Null]);
const branches = Schema.optionalKey(Schema.NonEmptyArray(Schema.Unknown));
const unsupported = Schema.optionalKey(Schema.Never);

const shape = Schema.Struct({
  not: unsupported,
  if: unsupported,
  then: unsupported,
  else: unsupported,
  contains: unsupported,
  prefixItems: unsupported,
  dependentSchemas: unsupported,
  patternProperties: unsupported,
  unevaluatedProperties: unsupported,
  exclusiveMinimum: Schema.optionalKey(Schema.Number),
  exclusiveMaximum: Schema.optionalKey(Schema.Number),
  multipleOf: Schema.optionalKey(Schema.Number),
  minProperties: Schema.optionalKey(Schema.Number),
  maxProperties: Schema.optionalKey(Schema.Number),
  uniqueItems: Schema.optionalKey(Schema.Boolean),
  enum: Schema.optionalKey(Schema.NonEmptyArray(scalar)),
  type: Schema.optionalKey(
    Schema.Literals(["object", "array", "string", "boolean", "null", "integer", "number"]),
  ),
  required: Schema.optionalKey(Schema.Array(Schema.String)),
  additionalProperties: Schema.optionalKey(
    Schema.Union([Schema.Boolean, Schema.Record(Schema.String, Schema.Unknown)]),
  ),
  properties: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  items: Schema.optionalKey(Schema.Unknown),
  allOf: branches,
  const: Schema.optionalKey(scalar),
  minimum: Schema.optionalKey(Schema.Number),
  maximum: Schema.optionalKey(Schema.Number),
  minItems: Schema.optionalKey(Schema.Number),
  maxItems: Schema.optionalKey(Schema.Number),
  minLength: Schema.optionalKey(Schema.Number),
  maxLength: Schema.optionalKey(Schema.Number),
  pattern: Schema.optionalKey(Schema.String),
  format: Schema.optionalKey(Schema.String),
  oneOf: branches,
  anyOf: branches,
  $ref: Schema.optionalKey(localRef),
}).check(Schema.makeFilter((s) => s.$ref === undefined || Object.keys(s).length === 1));

const decode = Schema.decodeUnknownEffect(shape);
// Inspect the raw conjunct so an unrecognised keyword cannot become a tautology.
const objectType = Schema.Literal("object");

const openObject = Schema.decodeUnknownOption(
  Schema.Struct({
    type: objectType,
    additionalProperties: Schema.optionalKey(
      Schema.Union([Schema.Literal(true), Schema.Record(Schema.String, Schema.Never)]),
    ),
  }),
  { onExcessProperty: "error" },
);

const isObjectType = Schema.is(objectType);

const checkSize = (limit: number) =>
  Schema.decodeUnknownEffect(
    Schema.Struct({
      depth: Schema.Number.check(Schema.isLessThanOrEqualTo(64)),
      count: Schema.Number.check(Schema.isLessThanOrEqualTo(limit)),
    }),
  );

const checkRegular = checkSize(10000);
const checkBranch = checkSize(20000);
// Branch identity is the set of relative schema locations and their decoded constraints.
type Branch = HashMap.HashMap<string, unknown>;

type Node = {
  readonly allOf: HashSet.HashSet<Branch>;
  readonly anyOf: HashSet.HashSet<Branch>;
  readonly oneOf: HashMap.HashMap<Branch, number>;
  readonly parent?: string;
  readonly pointer: string;
  readonly shape: typeof shape.Type;
};

type Input = { readonly parent?: string; readonly pointer: string; readonly value: unknown };

function signature(nodes: readonly Node[]): Branch {
  function part({ pointer, shape, allOf, anyOf, oneOf }: Node) {
    const {
      properties: _properties,
      additionalProperties,
      items: _items,
      allOf: _all,
      anyOf: _any,
      oneOf: _one,
      enum: values,
      required,
      ...constraints
    } = shape;
    return [
      pointer,
      {
        constraints,
        closed: additionalProperties === false,
        allOf,
        anyOf,
        oneOf,
        required: HashSet.fromIterable(required ?? []),
        values: HashSet.fromIterable(values ?? []),
      },
    ] as const;
  }

  return HashMap.fromIterable(nodes.map(part));
}

function tally(counts: HashMap.HashMap<Branch, number>, item: Branch) {
  const n = HashMap.get(counts, item).pipe(Option.getOrElse(() => 0));
  return HashMap.set(counts, item, n + 1);
}

type Budget = { readonly counter: Ref.Ref<number>; readonly check: typeof checkRegular };

export function walker(
  components: Readonly<Record<string, unknown>>,
  count: Ref.Ref<number>,
  composed: Ref.Ref<number>,
) {
  const regular = { counter: count, check: checkRegular };
  const branch = { counter: composed, check: checkBranch };

  function* visitShape(
    { pointer, value, ...origin }: Input,
    depth: number,
    budget: Budget,
  ): Effect.fn.Return<readonly Node[], Schema.SchemaError> {
    yield* budget.check({ depth, count: yield* Ref.updateAndGet(budget.counter, (n) => n + 1) });
    const node = yield* decode(value);

    function resolve(ref: string) {
      const name = ref
        .slice("#/components/schemas/".length)
        .replaceAll("~1", "/")
        .replaceAll("~0", "~");
      return visit({ ...origin, pointer, value: components[name] }, depth + 1, budget);
    }

    function* children() {
      const fields = Object.entries(node.properties ?? {}).map(([key, value]) => ({
        parent: pointer,
        pointer: pointer + "/properties/" + escape(key),
        value,
      }));
      const items = Option.toArray(Option.fromUndefinedOr(node.items)).map((value) => ({
        parent: pointer,
        pointer: pointer + "/items",
        value,
      }));
      const dictionary = Match.value(node.additionalProperties).pipe(
        Match.when(Match.record, (value) =>
          [{ parent: pointer, pointer: pointer + "/additionalProperties", value }].filter(
            () => Object.keys(value).length > 0,
          ),
        ),
        Match.orElse(() => []),
      );
      const nested = yield* Effect.forEach([...fields, ...items, ...dictionary], (child) =>
        visit(child, depth + 1, budget),
      );

      function* signatures(values: readonly unknown[] = []) {
        const parts = yield* Effect.forEach(values, (value) =>
          visit({ pointer: "", value }, depth + 1, branch),
        );
        return parts.map(signature);
      }

      // Charge even redundant branches against the traversal budget.
      const intersections = yield* signatures(node.allOf);
      const allOf = HashSet.fromIterable(
        intersections.filter(
          (_, index) => !isObjectType(node.type) || Option.isNone(openObject(node.allOf?.[index])),
        ),
      );
      const anyOf = HashSet.fromIterable(yield* signatures(node.anyOf));
      const exclusive = yield* signatures(node.oneOf);
      const oneOf = exclusive.reduce(tally, HashMap.empty<Branch, number>());
      return [{ ...origin, pointer, shape: node, allOf, anyOf, oneOf }, ...nested.flat()];
    }

    return yield* Match.value(node.$ref).pipe(
      Match.when(Match.string, resolve),
      Match.orElse(() => Effect.gen(children)),
    );
  }

  const visit = Effect.fnUntraced(visitShape);
  return { walk: (input: Input) => visit(input, 0, regular) };
}
