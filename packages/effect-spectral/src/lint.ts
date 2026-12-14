import { coverage, methods } from "./coverage.js"
import {
  Spectral,
  type ISpectralDiagnostic,
  type RulesetFunctionContext,
} from "@stoplight/spectral-core"
import { Resolver } from "@stoplight/spectral-ref-resolver"
import { Data, Effect, Match } from "effect"
import { OpenApi, type HttpApi, type HttpApiGroup } from "effect/http-api"

class GenerationError extends Data.TaggedError("GenerationError")<{ readonly cause: unknown }> {}
class RulesetError extends Data.TaggedError("RulesetError")<{ readonly cause: unknown }> {}
class ExecutionError extends Data.TaggedError("ExecutionError")<{ readonly cause: unknown }> {}

const operations = `$.paths[*][${methods.join(",")}]`
// Spectral decodes rule-result segments before locating the original document node.
const encodeSegment = (part: string | number) =>
  String(part).replaceAll("~", "~0").replaceAll("/", "~1")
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
  )
const required = (given: string, field: string) => ({
  given,
  severity: "warn" as const,
  resolved: false,
  then: { field, function: missingText },
})
const createEngine = () => {
  const engine = new Spectral({ resolver: new Resolver() })
  engine.setRuleset({
    rules: {
      "info-description": required("$.info", "description"),
      "operation-description": required(operations, "description"),
      "effect-operation-summary": required(operations, "summary"),
    },
  })
  return engine
}

const escapeSegment = (part: string | number) => "/" + encodeSegment(part)
const levels = ["error", "warn", "info", "hint"] as const
const operationDetails = (
  spec: OpenApi.OpenAPISpec,
  [root, path, method]: ISpectralDiagnostic["path"],
) => {
  return Match.value([root, path, method] as const).pipe(
    Match.when(["paths", Match.string, Match.is(...methods)], ([, route, verb]) => ({
      path: route,
      method: verb.toUpperCase(),
      operationId: spec.paths[route]?.[verb]?.operationId,
    })),
    Match.orElse(() => ({})),
  )
}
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
  Match.orElse(() => "Review the generated OpenAPI document."),
)
const normalize = (spec: OpenApi.OpenAPISpec) => (diagnostic: ISpectralDiagnostic) => ({
  code: String(diagnostic.code),
  message: diagnostic.message,
  recommendation: guidance(String(diagnostic.code)),
  severity: levels[diagnostic.severity],
  pointer: diagnostic.path.map(escapeSegment).join(""),
  ...operationDetails(spec, diagnostic.path),
})

type Finding = Readonly<ReturnType<ReturnType<typeof normalize>>>
export type Report = {
  readonly coverage: ReturnType<typeof coverage>
  readonly findings: ReadonlyArray<Finding>
}
export const lint = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
) => {
  function* inspectContract() {
    const spec = yield* Effect.try({
      try: () => OpenApi.fromApi(api),
      catch: (cause) => new GenerationError({ cause }),
    })
    const engine = yield* Effect.try({
      try: createEngine,
      catch: (cause) => new RulesetError({ cause }),
    })
    const diagnostics = yield* Effect.tryPromise({
      try: () => engine.run({ ...spec }),
      catch: (cause) => new ExecutionError({ cause }),
    })
    const report: Report = { coverage: coverage(spec), findings: diagnostics.map(normalize(spec)) }
    return report
  }
  return Effect.gen(inspectContract)
}

type Threshold = (typeof levels)[number] | "never"
class ThresholdError extends Data.TaggedError("ThresholdError")<{
  readonly report: Report
  readonly threshold: Threshold
}> {}
export const check = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  options: { readonly failOn?: Threshold } = {},
) => {
  const threshold = options.failOn ?? "error"
  const limit = { error: 0, warn: 1, info: 2, hint: 3, never: -1 }[threshold]
  const passes = (report: Report) =>
    report.findings.every((finding) => levels.indexOf(finding.severity) > limit)
  return lint(api).pipe(
    Effect.filterOrFail(passes, (report) => new ThresholdError({ report, threshold })),
  )
}
