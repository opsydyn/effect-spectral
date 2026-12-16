import { Context, Data, Effect, Layer, Match, Schema } from "effect";

import { type Documentation, methods } from "./coverage.js";
import { levels, type Policy } from "./policy.js";

type Operation = {
  readonly path: string;
  readonly method: string;
  readonly operationId: string | undefined;
  readonly summary: string | undefined;
  readonly description: string | undefined;
  readonly responseStatuses: ReadonlyArray<string>;
};

export type OperationRule = {
  readonly id: string;
  readonly severity: (typeof levels)[number];
  readonly recommendation: string;
  readonly inspect: (
    operation: Operation,
  ) => ReturnType<typeof Effect.fromResult<string | null, unknown>>;
};

export const Rules = Context.Reference<ReadonlyArray<OperationRule>>(
  "@opsydyn/effect-spectral/Rules",
  { defaultValue: () => [] },
);

export const rulesLayer = (...rules: ReadonlyArray<OperationRule>) => Layer.succeed(Rules, rules);

export class CustomRuleError extends Data.TaggedError("CustomRuleError")<{
  readonly cause?: unknown;
  readonly ruleId: string;
  readonly reason: "invalid" | "collision" | "failed" | "timeout" | "output";
}> {}

const message = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(1024));

const definition = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^[a-z][A-Za-z0-9.-]{0,79}$/)),
  severity: Schema.Literals(levels),
  recommendation: message,
  inspect: Schema.declare<OperationRule["inspect"]>(
    (value): value is OperationRule["inspect"] => typeof value === "function",
  ),
});

const definitions = Schema.decodeUnknownEffect(Schema.Array(definition));

function* prepare(policy: Policy) {
  const provided = yield* Rules;
  const rules = yield* definitions(provided).pipe(
    Effect.mapError(
      (cause) => new CustomRuleError({ cause, ruleId: "unknown", reason: "invalid" }),
    ),
  );
  const ids = new Set(Object.keys(policy.rules));

  for (const { id } of rules) {
    const collision = Effect.succeed(ids.has(id));
    yield* Effect.fail(new CustomRuleError({ ruleId: id, reason: "collision" })).pipe(
      Effect.when(collision),
    );
    ids.add(id);
  }

  return rules;
}

export const prepareRules = Effect.fnUntraced(prepare);
const output = Schema.decodeUnknownEffect(Schema.NullOr(message));

function targetsFor([path, item]: [string, Documentation["paths"][string]]) {
  function target(verb: (typeof methods)[number]) {
    const endpoint = item[verb];
    const method = verb.toUpperCase();
    return Match.value(endpoint).pipe(
      Match.when(undefined, () => []),
      Match.orElse(({ operationId, summary, description, responses }) => [
        {
          verb,
          path,
          method,
          operationId,
          summary,
          description,
          responseStatuses: Object.keys(responses),
        },
      ]),
    );
  }

  return methods.flatMap(target);
}

type Target = ReturnType<typeof targetsFor>[number];

function* runOne(rule: OperationRule, target: Target, encode: (part: string) => string) {
  const { verb, responseStatuses, ...operation } = target;
  const { path, method, operationId } = operation;
  const failed = (cause: unknown) =>
    new CustomRuleError({ cause, ruleId: rule.id, reason: "failed" });
  const invoke = Effect.suspend(() =>
    rule.inspect({ ...operation, responseStatuses: [...responseStatuses] }),
  );
  const value = yield* invoke.pipe(
    Effect.mapError(failed),
    Effect.catchDefect((cause) => Effect.fail(failed(cause))),
  );
  const text = yield* output(value).pipe(
    Effect.mapError((cause) => new CustomRuleError({ cause, ruleId: rule.id, reason: "output" })),
  );
  const pointer = "/paths/" + encode(path) + "/" + verb;
  return Match.value(text).pipe(
    Match.when(null, () => []),
    Match.orElse((message) => [
      {
        code: rule.id,
        severity: rule.severity,
        message,
        recommendation: rule.recommendation,
        path,
        method,
        operationId,
        pointer,
      },
    ]),
  );
}

const inspectTarget = Effect.fnUntraced(runOne);

function* inspect(
  rules: ReadonlyArray<OperationRule>,
  spec: Documentation,
  encode: (part: string) => string,
) {
  const targets = (rules.length && Object.entries(spec.paths).flatMap(targetsFor)) || [];

  function* run(rule: OperationRule) {
    const timeout = new CustomRuleError({ ruleId: rule.id, reason: "timeout" });
    const evaluations = Effect.forEach(targets, (target) => inspectTarget(rule, target, encode));
    return yield* evaluations.pipe(
      Effect.timeoutOrElse({ duration: 1000, orElse: () => Effect.fail(timeout) }),
    );
  }

  const evaluate = Effect.fnUntraced(run);
  const results = yield* Effect.forEach(rules, evaluate);
  return results.flat(2);
}

export const inspectRules = Effect.fnUntraced(inspect);
