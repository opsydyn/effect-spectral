import type { RulesetFunctionContext } from "@stoplight/spectral-core";
import { Match, Option, Schema } from "effect";
import { ProblemDetails } from "effect/http";

import type { Policy } from "./policy.js";
import type { Limitation, ReviewRun } from "./problem-review.js";

type Fields = Readonly<Record<string, unknown>>;

const fields = Match.type<unknown>().pipe(
  Match.when(Match.record, (value): Fields => value),
  Match.orElse((): Fields => ({})),
);

const text = Schema.is(Schema.String);
const isObject = Schema.is(Schema.Literal("object"));
type Resolution = { readonly schema: Fields; readonly limitation?: Limitation };

function resolve(input: unknown, schemas: Fields, depth = 0): Resolution {
  const schema = fields(input);

  function follow(link: string): Resolution {
    const name = link
      .slice("#/components/schemas/".length)
      .replaceAll("~1", "/")
      .replaceAll("~0", "~");
    const local = /^#\/components\/schemas\/(?:[^~/]|~[01])+$/.test(link);
    const valid = local && depth < 32 && Object.hasOwn(schemas, name);
    const resolved: Resolution = (valid && resolve(schemas[name], schemas, depth + 1)) || {
      schema: {},
      limitation: "reference",
    };
    const siblings = Object.keys(schema).some(
      (key) => !["$ref", "description", "title"].includes(key),
    );
    return (
      (!resolved.limitation && siblings && { ...resolved, limitation: "siblings" }) || resolved
    );
  }

  const composed = ["allOf", "oneOf", "anyOf", "not", "if", "then", "else"].some((key) =>
    Object.hasOwn(schema, key),
  );
  const direct: Resolution = (composed && { schema, limitation: "composition" }) || { schema };
  return Match.value(schema.$ref).pipe(
    Match.when(Match.string, follow),
    Match.orElse(() => direct),
  );
}

const media = (name: string) =>
  name.split(";")[0]?.trim().toLowerCase() === ProblemDetails.contentType;

const stringType = Schema.is(Schema.Literal("string"));
const numberType = Schema.is(Schema.Literals(["integer", "number"]));
const isSequence = Schema.is(Schema.Array(Schema.Unknown));

const sequence = Match.type<unknown>().pipe(
  Match.when(isSequence, (values) => values),
  Match.orElse(() => []),
);

function literals(schema: Fields) {
  return [
    ...sequence(schema.enum),
    ...sequence(schema.examples),
    ...["const", "example"].filter((key) => Object.hasOwn(schema, key)).map((key) => schema[key]),
  ];
}

// URI references may be relative. URL alone accepts whitespace and malformed escapes.
function uri(value: unknown) {
  return (
    text(value) &&
    !/[^A-Za-z0-9._~:/?#@!$&'()*+,;=%[\]-]|%(?![0-9a-f]{2})/i.test(value) &&
    URL.canParse(value, "https://example.invalid/")
  );
}

type Check = (schema: Fields, status: string) => boolean;

function stringMember(validate: (value: unknown) => boolean): Check {
  function check(schema: Fields) {
    const typed =
      stringType(schema.type) ||
      (schema.type === undefined && (Object.hasOwn(schema, "const") || Array.isArray(schema.enum)));
    return typed && literals(schema).every(validate);
  }

  return check;
}

const httpCode = Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 599 }));
const validStatus = Schema.is(httpCode);

function statusMember(schema: Fields, status: string) {
  function matches(value: unknown) {
    const valid = validStatus(value);
    const exact = /^\d{3}$/.test(status);
    const family = /^[1-5]XX$/.test(status);
    const exactMatch = !exact || String(value) === status;
    const familyMatch = !family || String(value)[0] === status[0];
    return valid && exactMatch && familyMatch;
  }

  const typed =
    numberType(schema.type) ||
    (schema.type === undefined && (Object.hasOwn(schema, "const") || Array.isArray(schema.enum)));
  return typed && literals(schema).every(matches);
}

type Target = { readonly check: Check; readonly member?: string };
type Sample = { readonly value: unknown; readonly path: string[] };

function samples(entry: Fields, encode: (key: string) => string) {
  const inline = [{ value: entry.example, path: ["example"] }].filter(() =>
    Object.hasOwn(entry, "example"),
  );

  function named([key, raw]: [string, unknown]) {
    const example = fields(raw);
    return [{ value: example.value, path: ["examples", encode(key), "value"] }].filter(() =>
      Object.hasOwn(example, "value"),
    );
  }

  return [...inline, ...Object.entries(fields(entry.examples)).flatMap(named)];
}

function invalidSample(sample: Sample, target: Target, status: string) {
  const body = fields(sample.value);

  function invalid(key: string) {
    return Object.hasOwn(body, key) && !target.check({ const: body[key] }, status);
  }

  return Match.value(target.member).pipe(
    Match.when(undefined, () => !Match.record(sample.value)),
    Match.orElse(invalid),
  );
}

function checkMedia(entry: Fields, schemas: Fields, target: Target, status: string) {
  const root = resolve(entry.schema, schemas);
  const tail = (Object.hasOwn(entry, "schema") && ["schema"]) || [];
  const props = fields(root.schema.properties);

  function test(resolution: Resolution, path: string[]) {
    const failed = !target.check(resolution.schema, status);
    const explicit = ["type", "const", "enum"].some((key) => Object.hasOwn(resolution.schema, key));
    return [{ path, failed, blocked: failed && !explicit, limitation: resolution.limitation }];
  }

  function member(key: string) {
    const field = (!fields(entry.schema).$ref && ["properties", key]) || [];
    return (
      (Object.hasOwn(props, key) && test(resolve(props[key], schemas), [...tail, ...field])) || []
    );
  }

  const checks = Match.value(target.member).pipe(
    Match.when(undefined, () => test(root, tail)),
    Match.orElse(member),
  );
  return { checks, root };
}

export function problemRules(
  review: ReviewRun,
  rules: Policy["rules"],
  operations: string,
  schemas: Fields,
  encode: (part: string | number) => string,
) {
  const objectDisabled = Object.is(rules["rfc9457-object-schema"], "off");

  function rule(code: keyof Policy["rules"], message: string, target?: Target) {
    // Spectral can invoke disabled functions before filtering their results.
    const active = !Object.is(rules[code], "off");

    function run(response: unknown, _options: unknown, context: RulesetFunctionContext) {
      const status = String(context.path.at(-1));
      const path = context.path.map(encode);
      const content = fields(fields(response).content);
      const keys = Object.keys(content).filter((key) => active && media(key));

      function declared(test: Target) {
        function inspect(key: string) {
          const entry = fields(content[key]);
          const invalid = samples(entry, encode).filter((sample) =>
            invalidSample(sample, test, status),
          );
          const member = (test.member && [test.member]) || [];
          const examples = invalid.map((sample) => [...sample.path, ...member]);
          const { checks, root } = checkMedia(entry, schemas, test, status);
          const prefix = "/" + [...path, "content", encode(key)].join("/") + "/";

          for (const check of checks) {
            for (const reason of Option.toArray(Option.fromUndefinedOr(check.limitation))) {
              review.record(code, prefix + check.path.join("/"), reason, check.blocked);
            }
          }

          const failed = checks.filter((check) => check.failed).map((check) => check.path);
          const shared = !test.member || objectDisabled;

          for (const reason of Option.toArray(Option.fromUndefinedOr(root.limitation)).filter(
            () => objectDisabled,
          )) {
            review.note(prefix + "schema", reason, "3");
          }

          const skipped = Object.entries(fields(shared && entry.examples)).filter(
            ([, raw]) => !Object.hasOwn(fields(raw), "value"),
          );

          for (const [name] of skipped) {
            review.note(prefix + "examples/" + encode(name), "example", "3");
          }

          return [...failed, ...examples].map((parts) => ({
            path: [...path, "content", encode(key), ...parts],
            message,
          }));
        }

        return keys.flatMap(inspect);
      }

      const missing = /^[45](?:\d\d|XX)$/.test(status) && keys.length === 0;
      return Match.value(target).pipe(
        Match.when(undefined, () => [{ path, message }].filter(() => missing)),
        Match.orElse(declared),
      );
    }

    return {
      given: operations + ".responses[*]",
      severity: rules[code],
      resolved: false,
      then: { function: run },
    };
  }

  return {
    "rfc9457-problem-details": rule(
      "rfc9457-problem-details",
      `Declare ${ProblemDetails.contentType} for this error response.`,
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
  };
}
