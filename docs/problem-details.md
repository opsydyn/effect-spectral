# Problem Details for Effect HTTP APIs

Use the strict preset to catch malformed error contracts before clients rely on them. [RFC 9457 §3](https://www.rfc-editor.org/rfc/rfc9457.html#section-3) defines a JSON object served as `application/problem+json`. Asking every documented 4xx and 5xx response to offer it is a team policy. A service can adopt that policy gradually.

## Rules

All seven rules are off under recommended. Strict uses the following defaults. Override any rule by ID through `rules` in the library, HTTP layer or standalone CLI policy.

| ID                           | Strict | What it checks                                                                                                                            |
| ---------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `rfc9457-problem-details`    | warn   | Explicit 400–599, 4XX and 5XX responses should offer the problem media type. Media names are case insensitive and may include parameters. |
| `rfc9457-object-schema`      | error  | A declared problem representation needs an explicit object schema. Inline example bodies must be objects.                                 |
| `rfc9457-type-uri`           | error  | A declared type is a string. Check literal values as URI references. Omission defaults to `about:blank`.                                  |
| `rfc9457-instance-uri`       | error  | An instance is a string URI reference. Relative references are allowed.                                                                   |
| `rfc9457-status-consistency` | error  | Status is numeric. Concrete values must be integers from 100 to 599 matching the enclosing code or range when specified.                  |
| `rfc9457-title-string`       | error  | A declared title is a string.                                                                                                             |
| `rfc9457-detail-string`      | error  | A declared detail is a string.                                                                                                            |

[Standard members](https://www.rfc-editor.org/rfc/rfc9457.html#section-3.1) are optional. Extensions are allowed. A declared problem media type triggers the six structural checks even on `default` or a success status. Missing media alone does not trigger them. Multiple media types may coexist. A warning passes at the default error threshold. To gate adoption, use this policy.

```json
{ "preset": "strict", "rules": { "rfc9457-problem-details": "error" } }
```

## Review the dashboard

Open `/docs/quality` and use the filters above Findings. Each category appears when a corresponding finding exists. The label describes what the check found and stays the same when a team changes severity. Expand a row to see the remedy, operation, JSON Pointer and an RFC Editor link. Following the link sends no referrer.

| Filter      | Meaning                                                | Action                                                                                                      |
| ----------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Adoption    | The error response lacks the preferred representation. | Review client compatibility before adding or replacing a media type.                                        |
| Malformed   | The declaration or example fails an enabled rule.      | Check the value against the linked section and rerun the check.                                             |
| Uninspected | A rule could not establish the required shape.         | Resolve the reference or review the schema manually. Existing strict failures continue to block by default. |

The separate **Uninspected checks** panel lists constraints and examples that were skipped without producing a policy finding. A policy can pass while the dashboard says **Documentation review incomplete**. For example, an explicit object can pass the shape check while an `allOf` constraint or an externally stored example remains unchecked. Findings from known bad values remain visible alongside these notes.

The JSON report adds `problem.category` and `problem.section` to built-in Problem Details findings. Categories are `adoption`, `malformed` and `uninspected`. Sections follow [the representation](https://www.rfc-editor.org/rfc/rfc9457.html#section-3) and [individual members](https://www.rfc-editor.org/rfc/rfc9457.html#section-3.1). The optional top-level `uninspected` array holds supplementary notes with `pointer`, `section` and `message`. Consumers looking for all review work should inspect both locations. Existing thresholds apply to findings only. A missing local reference may also trigger Spectral's own `invalid-ref` error.

The checker flags composition at the root or standard members, ignored constraints beside schema references, unreachable schema references and named examples without inline values. It reports recognised limits only for enabled checks. Empty notes do not establish complete schema evaluation. Review [the local evidence](evidence/p9-dashboard.json) before changing gates.

## Use native Effect encoding

```ts
import { HttpApiEndpoint, HttpApiError, HttpApiSchema } from "effect/http-api";

const missing = HttpApiError.NotFound.pipe(HttpApiSchema.asProblem({ title: "Not Found" }));
const lookup = HttpApiEndpoint.get("find", "/books", { error: missing });
```

Effect 4.2.1 emits a local component with a fixed status and title for this example. The [installed consumer](../qualification/cli/problem.test.ts.in) checks the generated document against the served specification, then verifies the actual 404 response has the problem media type and the expected three members. For a custom body import `ProblemDetails` from `effect/http` and use a structured schema with `HttpApiSchema.status` and `HttpApiSchema.asJson({ contentType: ProblemDetails.contentType })`. Changing media or replacing an existing error body can break clients. Run the separate compatibility comparison first.

## Verify before decoding

Use [the packaged example](../packages/effect-spectral/README.md#declare-and-verify-a-native-404) to construct a test response with `ProblemDetails.toResponse`. Supply the intended status explicitly. Effect uses HTTP 500 when the status is absent. In a handler test, pass the actual response to [verifyResponse](runtime-verification.md). It checks a clone against the endpoint's encoded schema. The caller can then decode the original body with `ProblemDetails.Schema`.

| Input with HTTP 404 | Effect 4.2.1 consumer decode                           | Verification with the generic problem codec |
| ------------------- | ------------------------------------------------------ | ------------------------------------------- |
| `{"traceId":"abc"}` | Supplies `type: "about:blank"` and keeps the extension | Accepts the omitted standard members        |
| `{"status":"404"}`  | Drops the string status                                | Reports `problem-status`                    |
| `{"title":42}`      | Drops the numeric title                                | Reports `invalid-body`                      |

The [native codec tests](../packages/effect-spectral/test/examples/problem-details.test.ts) exercise both paths. The [middleware fixture](../qualification/cli/response.test.ts.in) also verifies a real 400 from `HttpApiMiddleware.layerProblemDetails()`. Decoding for consumption can discard evidence of a producer error. Keep raw OpenAPI examples and response bytes available for diagnosis.

Strict lint inspects the generated document independently. In Effect 4.2.1, the generic codec emits an `anyOf` for status that includes non-finite number strings. The status rule reports this composition as **uninspected** at error severity. For an endpoint with a known status, use `asProblem` or declare a literal status. Keep a genuinely variable contract accurate and review its alternatives. The static URI and example checks apply to documentation. Runtime verification enforces the declared encoding and status agreement.

## What goes beyond Elysia

The [Elysia 1.5.3 rule](https://github.com/opsydyn/elysia-spectral/blob/116fbf8/packages/elysia-spectral/src/presets/strict.ts) checks media presence. We replayed the same Status API 503 and three in-memory variations through both local strict engines. Only RFC findings are shown.

| 503 representation                  | Elysia           | Effect                   |
| ----------------------------------- | ---------------- | ------------------------ |
| Existing JSON response              | Adoption warning | Adoption warning         |
| Problem media with a string schema  | None             | Object schema error      |
| Problem object declaring status 404 | None             | Status consistency error |
| Problem object declaring status 503 | None             | None                     |

The [P9.5 regression suite](p9-parity.md) adds a boolean title, a parameterised media type and HTTP probes for fixed error responses.

**Next priorities.** Check middleware-generated failures and services that offer multiple representations. Track stable problem type identities and conflicting titles across operations, allowing localisation. Keep organisation-specific requirements such as a mandatory trace ID in an explicitly registered policy. Share fixtures before extracting shared implementation.

## Boundaries and replay

The [rules](../packages/effect-spectral/src/problem-details.ts) inspect response media, direct object properties, member `const`, `enum`, `example` and `examples`, and inline media examples including named values. A reference finding points to the consuming schema so the operation stays visible. Only direct local schema references under `#/components/schemas/` are followed, with JSON Pointer escaping and a limit of 32 hops. Missing, cyclic and external problem schemas fail the explicit object check. No remote fetch is needed.

Use validated OpenAPI 3.1 input. The CLI expects inline response objects with descriptions. The checks do not evaluate arbitrary composition, reference siblings, external examples or all possible values of unconstrained schemas. URI checks use a character and percent escape screen plus URL parsing with a base. They cannot establish full RFC 3986 conformance or that a URI resolves. Static findings cannot guarantee runtime behaviour.

Run `bun run check`, then `bun moon run root:qualify`. For consumer-specific commands see [qualification](consumer-qualification.md). For the scoped mutation command and generated status cases see [P9 evidence](evidence/p9-problems.json).
