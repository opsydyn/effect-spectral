import { Exit, Match, Schema, SchemaAST } from "effect";

function names(ast: SchemaAST.AST): ReadonlyArray<string> {
  return Match.value(ast).pipe(
    Match.when(SchemaAST.isObjects, (object) =>
      object.propertySignatures.map((property) => String(property.name)),
    ),
    Match.when(SchemaAST.isUnion, (union) => union.types.flatMap(names)),
    Match.orElse(() => []),
  );
}

function declared(schema: Schema.Top, headers: Headers) {
  const fields = names(SchemaAST.toEncoded(schema.ast));
  const entries = fields
    .filter((name) => headers.has(name))
    .map((name) => [name, headers.get(name)]);
  const decoder = Schema.decodeUnknownExit(Schema.make<Schema.Codec<unknown, unknown>>(schema.ast));
  const input = Object.fromEntries(entries);
  return Exit.isSuccess(decoder(input));
}

export function acceptsHeaders(schema: Schema.Top | undefined, headers: Headers) {
  return schema === undefined || declared(schema, headers);
}
