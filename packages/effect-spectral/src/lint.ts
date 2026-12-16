import {
  type ISpectralDiagnostic,
  type RulesetFunctionContext,
  Spectral,
} from "@stoplight/spectral-core";
import { Resolver } from "@stoplight/spectral-ref-resolver";
import { Data, Effect, Match } from "effect";
import { ProblemDetails } from "effect/http";
import { type HttpApi, type HttpApiGroup, OpenApi } from "effect/http-api";

import { coverage, type Documentation, methods } from "./coverage.js";
import { inspectRules, type OperationRule, prepareRules } from "./custom.js";
import { decodePolicy, levels, type Options, type Policy, resolvePolicy } from "./policy.js";
import { problemRules } from "./problem-details.js";
import { type Gap, problemReview, type ReviewRun } from "./problem-review.js";
import { serverGuidance, serverRules } from "./server-rules.js";

class GenerationError extends Data.TaggedError("GenerationError")<{ readonly cause: unknown }> {}

class RulesetError extends Data.TaggedError("RulesetError")<{ readonly cause: unknown }> {}

class ExecutionError extends Data.TaggedError("ExecutionError")<{ readonly cause: unknown }> {}

const operations = `$.paths[*][${methods.join(",")}]`;

// Spectral decodes rule-result segments before locating the original document node.
const encodeSegment = (part: string | number) =>
  String(part).replaceAll("~", "~0").replaceAll("/", "~1");

const missingText = (input: unknown, _options: unknown, context: RulesetFunctionContext) =>
  Match.value(input).pipe(
    Match.when(
      (value: unknown) => typeof value === "string" && value.trim().length > 0,
      () => [],
    ),
    Match.orElse(() => [
      {
        path: context.path.map(encodeSegment),
        message: "Provide a non-blank " + String(context.path.at(-1)) + ".",
      },
    ]),
  );

const errorText = (input: unknown, options: unknown, context: RulesetFunctionContext) => {
  const status = String(context.path.at(-2));
  const meaningful = Match.value(input).pipe(
    Match.when(Match.string, (text) => text.trim().replace(/^Error$/, "")),
    Match.orElse(() => undefined),
  );
  return Match.value(status).pipe(
    Match.when(
      (code: string) => /^[45]\d\d$/.test(code),
      () => missingText(meaningful, options, context),
    ),
    Match.orElse(() => []),
  );
};

const required = (
  given: string,
  field: string,
  severity: Policy["rules"][keyof Policy["rules"]],
  validate = missingText,
) => ({
  given,
  severity,
  resolved: false,
  then: { field, function: validate },
});

const createEngine = ({ rules }: Policy, spec: Documentation, review: ReviewRun) => {
  const engine = new Spectral({ resolver: new Resolver() });
  engine.setRuleset({
    rules: {
      ...serverRules(rules, operations, spec, encodeSegment),
      ...problemRules(review, rules, operations, spec.components?.schemas ?? {}, encodeSegment),
      "info-description": required("$.info", "description", rules["info-description"]),
      "operation-description": required(operations, "description", rules["operation-description"]),
      "effect-operation-summary": required(
        operations,
        "summary",
        rules["effect-operation-summary"],
      ),
      "effect-group-description": required(
        "$.tags[*]",
        "description",
        rules["effect-group-description"],
      ),
      "effect-schema-description": required(
        "$.components.schemas[*]",
        "description",
        rules["effect-schema-description"],
      ),
      "effect-error-description": required(
        `${operations}.responses[*]`,
        "description",
        rules["effect-error-description"],
        errorText,
      ),
    },
  });
  return engine;
};

const escapeSegment = (part: string | number) => "/" + encodeSegment(part);

const operationDetails = (
  spec: Documentation,
  [root, path, method]: ISpectralDiagnostic["path"],
) => {
  return Match.value([root, path, method] as const).pipe(
    Match.when(["paths", Match.string, Match.is(...methods)], ([, route, verb]) => ({
      path: route,
      method: verb.toUpperCase(),
      operationId: spec.paths[route]?.[verb]?.operationId,
    })),
    Match.orElse(() => ({})),
  );
};

const uriRule = Match.is("rfc9457-type-uri", "rfc9457-instance-uri");
const textRule = Match.is("rfc9457-title-string", "rfc9457-detail-string");

const problemGuidance = Match.type<string>().pipe(
  Match.when(
    "rfc9457-problem-details",
    () =>
      `This policy encourages a common error format. Use HttpApiSchema.asProblem for an error class or HttpApiSchema.asJson({ contentType: ProblemDetails.contentType }) for a structured ${ProblemDetails.contentType} error.`,
  ),
  Match.when(
    "rfc9457-object-schema",
    () => "Declare a Schema.Struct for the problem body or reference a local object schema.",
  ),
  Match.when(
    "rfc9457-status-consistency",
    () => "Align the numeric status with HttpApiSchema.status or omit the optional member.",
  ),
  Match.when(
    uriRule,
    () =>
      `Use a string URI reference such as /problems/not-found. An omitted type defaults to ${ProblemDetails.blankType}.`,
  ),
  Match.when(textRule, () => "Use Schema.String for this optional Problem Details member."),
  Match.orElse(() => "Review the generated OpenAPI document."),
);

const guidance = Match.type<string>().pipe(
  Match.when("info-description", () => "Describe the API with OpenApi.Description on HttpApi."),
  Match.when(
    "operation-description",
    () => "Add OpenApi.Description to the endpoint to describe what it returns.",
  ),
  Match.when(
    "effect-operation-summary",
    () => "Add OpenApi.Summary to the endpoint with a short action label.",
  ),
  Match.when(
    "effect-group-description",
    () => "Add OpenApi.Description to the HttpApiGroup for this tag.",
  ),
  Match.when(
    "effect-schema-description",
    () => "Add a description annotation to the named Schema with .annotate({ description: ... }).",
  ),
  Match.when(
    "effect-error-description",
    () => "Describe this status on the error Schema with .annotate({ description: ... }).",
  ),
  Match.orElse((code) => serverGuidance.get(code) ?? problemGuidance(code)),
);

const normalize = (spec: Documentation, review: ReviewRun) => (diagnostic: ISpectralDiagnostic) => {
  const pointer = diagnostic.path.map(escapeSegment).join("");
  return {
    code: String(diagnostic.code),
    message: diagnostic.message,
    recommendation: guidance(String(diagnostic.code)),
    severity: levels[diagnostic.severity],
    pointer,
    ...review.describe(String(diagnostic.code), pointer),
    ...operationDetails(spec, diagnostic.path),
  };
};

type Finding = Readonly<ReturnType<ReturnType<typeof normalize>>>;

export type Report = {
  readonly policy: Policy & {
    readonly custom?: ReadonlyArray<Pick<OperationRule, "id" | "severity">>;
  };
  readonly uninspected?: ReadonlyArray<Gap>;
  readonly passed: boolean;
  readonly coverage: ReturnType<typeof coverage>;
  readonly findings: ReadonlyArray<Finding>;
};

function* inspect(spec: Documentation, policy: Policy) {
  const rules = yield* prepareRules(policy);
  const review = problemReview();
  const engine = yield* Effect.try({
    try: () => createEngine(policy, spec, review),
    catch: (cause) => new RulesetError({ cause }),
  });
  const diagnostics = yield* Effect.tryPromise({
    try: () => engine.run({ ...spec }),
    catch: (cause) => new ExecutionError({ cause }),
  });
  const additional = yield* inspectRules(rules, spec, encodeSegment);
  const findings = [...diagnostics.map(normalize(spec, review)), ...additional];
  const custom = rules.map(({ id, severity }) => ({ id, severity }));
  const applied = (custom.length && { ...policy, custom }) || policy;
  const limit = { error: 0, warn: 1, info: 2, hint: 3, never: -1 }[policy.failOn];
  const passed = findings.every((finding) => levels.indexOf(finding.severity) > limit);
  const uninspected = review.notes();
  const report: Report = {
    policy: applied,
    passed,
    coverage: coverage(spec),
    findings,
    ...(uninspected.length && { uninspected }),
  };
  return report;
}

export const inspectDocumentation = Effect.fnUntraced(inspect);

export const audit = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  options: Options = {},
) => {
  function* inspectContract() {
    const policy = yield* decodePolicy(options).pipe(
      Effect.map(resolvePolicy),
      Effect.mapError((cause) => new RulesetError({ cause })),
    );
    const spec = yield* Effect.try({
      try: () => OpenApi.fromApi(api),
      catch: (cause) => new GenerationError({ cause }),
    });
    const report = yield* inspectDocumentation(spec, policy);
    return { document: spec, report } as const;
  }

  return Effect.gen(inspectContract);
};

export const lint = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  options: Options = {},
) => audit(api, options).pipe(Effect.map((result) => result.report));

type Threshold = (typeof levels)[number] | "never";

class ThresholdError extends Data.TaggedError("ThresholdError")<{
  readonly report: Report;
  readonly threshold: Threshold;
}> {}

export const check = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  options: Options = {},
) =>
  lint(api, options).pipe(
    Effect.filterOrFail(
      (report) => report.passed,
      (report) => new ThresholdError({ report, threshold: report.policy.failOn }),
    ),
  );
