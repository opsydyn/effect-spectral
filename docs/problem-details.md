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

## Use native Effect encoding

```ts
import { HttpApiEndpoint, HttpApiError, HttpApiSchema } from "effect/http-api"

const missing = HttpApiError.NotFound.pipe(HttpApiSchema.asProblem({ title: "Not Found" }))
const lookup = HttpApiEndpoint.get("find", "/books", { error: missing })
```

Effect 4.2.1 emits a local component with a fixed status and title for this example. The [installed consumer](../qualification/cli/problem.test.ts.in) checks the generated document against the served specification, then verifies the actual 404 response has the problem media type and the expected three members. For a custom body use a structured schema with `HttpApiSchema.status` and `HttpApiSchema.asJson({ contentType: "application/problem+json" })`. Changing media or replacing an existing error body can break clients. Run the separate compatibility comparison first.

## What goes beyond Elysia

The [Elysia 1.5.3 rule](https://github.com/opsydyn/elysia-spectral/blob/116fbf8/packages/elysia-spectral/src/presets/strict.ts) checks media presence. We replayed the same Status API 503 and three in-memory variations through both local strict engines. Only RFC findings are shown.

| 503 representation                  | Elysia           | Effect                   |
| ----------------------------------- | ---------------- | ------------------------ |
| Existing JSON response              | Adoption warning | Adoption warning         |
| Problem media with a string schema  | None             | Object schema error      |
| Problem object declaring status 404 | None             | Status consistency error |
| Problem object declaring status 503 | None             | None                     |

**Next priorities.** Compare declared responses with observed headers and payloads across content negotiation and middleware failures. Track stable problem type identities and conflicting titles across operations, allowing localisation. Show unsupported or uninspected schemas separately in the dashboard. Keep organisation-specific requirements such as a mandatory trace ID in an explicitly registered policy. Share fixtures before extracting shared implementation.

## Boundaries and replay

The [rules](../packages/effect-spectral/src/problem-details.ts) inspect response media, direct object properties, member `const`, `enum`, `example` and `examples`, and inline media examples including named values. A reference finding points to the consuming schema so the operation stays visible. Only direct local schema references under `#/components/schemas/` are followed, with JSON Pointer escaping and a limit of 32 hops. Missing, cyclic and external problem schemas fail the explicit object check. No remote fetch is needed.

Use validated OpenAPI 3.1 input. The CLI expects inline response objects with descriptions. The checks do not evaluate arbitrary composition, reference siblings, external examples or all possible values of unconstrained schemas. URI checks use a character and percent escape screen plus URL parsing with a base. They cannot establish full RFC 3986 conformance or that a URI resolves. Static findings cannot guarantee runtime behaviour.

Run `bun run check`, then `bun moon run root:qualify`. For consumer-specific commands see [qualification](consumer-qualification.md). For the scoped mutation command and generated status cases see [P9 evidence](evidence/p9-problems.json).
