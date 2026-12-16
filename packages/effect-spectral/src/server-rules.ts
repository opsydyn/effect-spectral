import type { RulesetFunctionContext } from "@stoplight/spectral-core";
import { Match, Schema } from "effect";

import { type Documentation, methods } from "./coverage.js";
import type { Policy } from "./policy.js";

const disabled = Schema.is(Schema.Literal("off"));
const text = Schema.String.check(Schema.isPattern(/\S/));
const present = Schema.is(text);
const grouped = Schema.is(Schema.NonEmptyArray(text));
const host = Schema.Struct({ url: text });
const hosted = Schema.is(Schema.NonEmptyArray(host));

const contact = Schema.is(
  Schema.Union([
    Schema.Struct({ name: text }),
    Schema.Struct({ email: text }),
    Schema.Struct({ url: text }),
  ]),
);

const successful = (value: unknown) =>
  Match.record(value) && Object.keys(value).some((code) => /^[23](?:\d\d|XX)$/.test(code));

function duplicateIds(spec: Documentation) {
  const ids = Object.values(spec.paths)
    .flatMap((item) => methods.map((method) => item[method]?.operationId))
    .filter(present);
  return new Set(
    [...Map.groupBy(ids, (id) => id)].filter(([, entries]) => entries.length > 1).map(([id]) => id),
  );
}

export const serverGuidance = new Map<string, string>([
  [
    "operation-operationId",
    "Use OpenApi.Identifier on the endpoint or retain Effect's generated operation ID.",
  ],
  [
    "operation-operationId-unique",
    "Give each endpoint a distinct OpenApi.Identifier across all groups.",
  ],
  [
    "effect-operation-tags",
    "Retain the HttpApiGroup tag or set non-blank tags with OpenApi.Override.",
  ],
  [
    "operation-success-response",
    "Declare a successful response schema with a 2xx or 3xx HttpApiSchema.status.",
  ],
  ["oas3-api-servers", "Annotate the API with OpenApi.Servers and a URL for each server."],
  ["info-contact", "Use OpenApi.Transform to add info.contact with a name, email or URL."],
]);

export function serverRules(
  rules: Policy["rules"],
  operations: string,
  spec: Documentation,
  encode: (part: string | number) => string,
) {
  const duplicates = !disabled(rules["operation-operationId-unique"]) && duplicateIds(spec);
  const rule = (
    id: keyof Policy["rules"],
    given: string,
    field: string,
    valid: (input: unknown) => boolean,
    message: string,
  ) => {
    const validate = (input: unknown, _options: unknown, context: RulesetFunctionContext) =>
      Match.value(input).pipe(
        Match.when(valid, () => []),
        Match.orElse(() => [{ message, path: context.path.map(encode) }]),
      );
    return { given, severity: rules[id], resolved: false, then: { field, function: validate } };
  };
  return {
    "operation-operationId": rule(
      "operation-operationId",
      operations,
      "operationId",
      present,
      "Provide a non-blank operation ID.",
    ),
    "operation-operationId-unique": rule(
      "operation-operationId-unique",
      operations,
      "operationId",
      (value) => !(duplicates && present(value) && duplicates.has(value)),
      "Operation ID is shared by multiple operations.",
    ),
    "effect-operation-tags": rule(
      "effect-operation-tags",
      operations,
      "tags",
      grouped,
      "Provide at least one tag and use non-blank tag names.",
    ),
    "operation-success-response": rule(
      "operation-success-response",
      operations,
      "responses",
      successful,
      "Document a 2xx or 3xx response.",
    ),
    "oas3-api-servers": rule(
      "oas3-api-servers",
      "$",
      "servers",
      hosted,
      "Provide at least one server and a non-blank URL for each server.",
    ),
    "info-contact": rule(
      "info-contact",
      "$.info",
      "contact",
      contact,
      "Provide a contact name, email or URL.",
    ),
  };
}
