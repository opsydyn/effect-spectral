import { Schema } from "effect";

export const methods = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
] as const;

const text = Schema.String.check(Schema.isPattern(/\S/));
const description = Schema.optionalKey(Schema.String);

const metadata = Schema.StructWithRest(Schema.Struct({ description }), [
  Schema.Record(Schema.String, Schema.Unknown),
]);

const response = Schema.Struct({
  description: Schema.String,
  content: Schema.optionalKey(Schema.Unknown),
});

const operation = Schema.optionalKey(
  Schema.Struct({
    tags: Schema.optionalKey(Schema.Unknown),
    operationId: Schema.optionalKey(text),
    description,
    summary: Schema.optionalKey(Schema.String),
    responses: Schema.Record(Schema.String, response),
  }),
);

const pathItem = Schema.Struct({
  $ref: Schema.optionalKey(Schema.String),
  get: operation,
  put: operation,
  post: operation,
  delete: operation,
  options: operation,
  head: operation,
  patch: operation,
  trace: operation,
}).check(Schema.makeFilter((item) => item.$ref === undefined));

const paths = Schema.Record(Schema.String, pathItem).check(
  Schema.makeFilter((entries) => Object.keys(entries).every((key) => key.startsWith("/"))),
);

const tag = Schema.Struct({ name: text, description });

export const documentation = Schema.Struct({
  openapi: Schema.String.check(Schema.isPattern(/^3\.1\.\d+$/)),
  info: Schema.Struct({
    title: text,
    version: text,
    description,
    contact: Schema.optionalKey(Schema.Unknown),
  }),
  servers: Schema.optionalKey(Schema.Unknown),
  paths,
  tags: Schema.optionalKey(Schema.Array(tag)),
  components: Schema.optionalKey(
    Schema.Struct({ schemas: Schema.optionalKey(Schema.Record(Schema.String, metadata)) }),
  ),
});

export type Documentation = typeof documentation.Type;
const present = (text: unknown) => typeof text === "string" && text.trim().length > 0;

const count = (values: ReadonlyArray<unknown>) =>
  ({
    documented: values.filter(present).length,
    total: values.length,
  }) as const;

const published = (item: typeof pathItem.Type) =>
  methods.map((method) => item[method]).filter((operation) => operation !== undefined);

const errorDescriptions = (operation: NonNullable<(typeof pathItem.Type)["get"]>) =>
  Object.entries(operation.responses)
    .filter(([status]) => /^[45]\d\d$/.test(status))
    .map(([, response]) => response.description?.trim().replace(/^Error$/, ""));

export const coverage = (spec: Documentation) => {
  const operations = Object.values(spec.paths).flatMap(published);
  const schemas = Object.values(spec.components?.schemas ?? {});
  return {
    groups: count((spec.tags ?? []).map((group) => group.description)),
    summaries: count(operations.map((operation) => operation.summary)),
    descriptions: count(operations.map((operation) => operation.description)),
    schemas: count(schemas.map((schema) => schema.description)),
    errors: count(operations.flatMap(errorDescriptions)),
  } as const;
};
