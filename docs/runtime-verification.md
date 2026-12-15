# P10 · Verify a buffered response

Use `HttpApiSpectral.verifyResponse` in a test that already owns the request and handler. Supply the Effect group and endpoint identifiers and a fresh Web Response. The identifiers are checked by TypeScript. The API uses Effect 4.2.1 reflection and adds no dependencies or application routes.

```ts
const response = await app.handler(new Request("http://localhost/v1/ready"))
const observed = await Effect.runPromise(
  HttpApiSpectral.verifyResponse(api, {
    group: "status",
    endpoint: "ready",
    response,
    expectedStatus: 503,
    maxBodyBytes: 4096,
    checkOpenApi: true,
    expectedMediaType: "application/json",
  }),
)
assert.equal(observed.path, "/v1/ready")
assert.deepEqual(await response.json(), { ready: false, reason: "Service unavailable" })
```

This example assumes the readiness handler is configured to fail. See the [installed status consumer](../qualification/cli/status.test.ts.in) for the complete setup. The business assertion checks the actual reason string independently of schema validation.

## Contract and expectations

1. Select the endpoint by group and endpoint identifiers. The caller owns the association between request and endpoint. The output path is the Effect route template.
2. Look up the observed HTTP status across reflected successes, declared errors and middleware errors. An optional expected status narrows what the scenario allows.
3. Select schemas by the base Content-Type, ignoring case, parameters and surrounding whitespace. An optional expected media type can pin a particular representation even when the endpoint declares several. Empty responses require no media type and no body.
4. Decode declared headers for each candidate using its synchronous header codec. Names are case-insensitive. Extra transport headers are ignored. The body must match a candidate that accepted the headers.
5. With `checkOpenApi: true`, compare the generated response declaration with the endpoint before documentation overrides.
6. Read a clone. Parse JSON or read text, then check the encoded side of the matching Effect schemas. At least one must accept the wire value. The verifier rejects undeclared fields on closed structures. For Problem Details, a supplied status must equal the HTTP status.
7. Return group, endpoint, method, path, status and media type. No response payload or decoder diagnostics are attached to the result or the typed error.

The verifier accepts any matching declaration when expectations are omitted. Supply an expected status when, for example, a declared 404 should fail a success journey. For negotiation, send the desired Accept header in the test and independently specify what the server should select. The helper does not infer a preferred format.

## Failure handling

A failed check produces `ResponseContractError`. Use the `reason` field for stable assertions.

| Reason                                                    | Inspect                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------- |
| `unknown-endpoint`                                        | The selected group or endpoint could not be found.                    |
| `undocumented-status`, `undocumented-media-type`          | No matching buffered response declaration.                            |
| `unexpected-status`, `unexpected-media-type`              | The scenario expected another declared outcome or representation.     |
| `invalid-json`, `invalid-body`, `unexpected-body`         | Inspect syntax, encoded fields or a body sent with an empty response. |
| `problem-status`                                          | The Problem Details status disagrees with HTTP.                       |
| `unsupported-encoding`                                    | The selected encoding is binary or form data.                         |
| `invalid-headers`                                         | Check required fields, optional values and header codecs.             |
| `invalid-body-limit`, `body-too-large`                    | Check the configured byte budget and the actual response size.        |
| `openapi-operation`, `openapi-status`                     | Check the generated path, method and explicit status.                 |
| `openapi-media-type`, `openapi-headers`, `openapi-schema` | Inspect the generated media set, header shapes or body schemas.       |
| `body-unavailable`                                        | Check for a consumed, locked or unreadable response.                  |
| `contract-error`                                          | Inspect Effect reflection and schema construction.                    |

## Boundaries

Use small, finite responses. The default `maxBodyBytes` is 1,048,576. Supply a non-negative safe integer, including zero for an empty response. The reader counts bytes from the clone regardless of Content-Length, decodes split UTF-8 and cancels its branch on overflow. This limits accepted bytes. A single chunk, transport buffering, the original branch and parsed objects can consume more memory. Set a test timeout for stalled streams. Streaming and upgrade declarations are omitted by Effect reflection and can appear as an undocumented status. Repeated headers follow Web Headers semantics. Content parameters, HEAD semantics and request validation are outside this helper. For transformed schemas the wire check does not execute domain transformations.

The Effect endpoint remains authoritative. The optional OpenAPI check compares `OpenApi.fromApi(api)` against the isolated endpoint with operation overrides, transforms and exclusion cleared. It examines every representation of the observed status. Response descriptions may change. Header names and media keys ignore case. Header required flags, header schemas, body schemas and reachable local schema components are compared structurally. Equivalent rewrites, renamed components and schema metadata changes can produce a difference. This check skips other statuses and does not fetch external references. Continue to compare the served document separately. The [P9 probes](p9-parity.md) check the published 404 schema and exact body alongside this verifier. The [stock consumer](../qualification/cli/response.test.ts.in) selects JSON or text by exact Accept value and triggers the built-in Problem Details middleware with an invalid query. It demonstrates two representations without implementing general HTTP negotiation.

## Replay

Run `bun run check` and `bun moon run root:qualify`. The [examples](../packages/effect-spectral/test/examples/response.test.ts) cover declared variants and failures. The [seeded property](../packages/effect-spectral/test/properties/response.test.ts) checks a numeric status against HTTP and verifies that the original response remains readable. Replay the [contract cases](../packages/effect-spectral/test/examples/response-contract.test.ts) for header, budget and publication failures. See the [extension results](evidence/p10-contract.json) and [local evidence](evidence/p10-response.json) for mutation scope and qualification.
