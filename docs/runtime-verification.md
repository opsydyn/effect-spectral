# P10 · Verify an HTTP response

Use `HttpApiSpectral.verifyResponse` in a test that already owns the request and handler. Supply the Effect group and endpoint identifiers and a fresh Web Response. The identifiers are checked by TypeScript. The API uses Effect 4.2.1 reflection and adds no dependencies or application routes.

```ts
const response = await app.handler(new Request("http://localhost/v1/ready"));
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
);
assert.equal(observed.path, "/v1/ready");
assert.deepEqual(await response.json(), { ready: false, reason: "Service unavailable" });
```

This example assumes the readiness handler is configured to fail. See the [installed status consumer](../qualification/cli/status.test.ts.in) for the complete setup. The business assertion checks the actual reason string independently of schema validation.

## Contract and expectations

1. Select the endpoint by group and endpoint identifiers. The caller owns the association between request and endpoint. The output path is the Effect route template.
2. Look up the observed HTTP status across reflected successes, declared errors and middleware errors. An optional expected status narrows what the scenario allows.
3. Select schemas by the base Content-Type, ignoring case, parameters and surrounding whitespace. An optional expected media type can pin a particular representation even when the endpoint declares several. Empty responses require no media type and no body.
4. Decode declared headers for each candidate using its synchronous header codec. Names are case-insensitive. Extra transport headers are ignored. The body must match a candidate that accepted the headers.
5. With `checkOpenApi: true`, compare the generated response declaration with the endpoint before documentation overrides.
6. Read a clone. Apply the HEAD and stream rules below where applicable. For buffered bodies, parse JSON or read text, then check the encoded side of the matching Effect schemas. At least one must accept the wire value. The verifier rejects undeclared fields on closed structures. For Problem Details, a supplied status must equal the HTTP status.
7. Return group, endpoint, method, path, status and media type. No response payload or decoder diagnostics are attached to the result or the typed error.

The verifier accepts any matching declaration when expectations are omitted. Supply an expected status when, for example, a declared 404 should fail a success journey. For negotiation, send the desired Accept header in the test and independently specify what the server should select. The helper does not infer a preferred format.

## HEAD requests

A declared HEAD endpoint verifies status, expected representation and declared headers. It permits a missing Content-Type unless the test explicitly requires one. If present, representation metadata can describe a non-empty GET. The verifier rejects any actual bytes, even a UTF-8 BOM. It cannot establish that the supplied Content-Length equals a separate GET's length. See [RFC 9110 §9.3.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.3.2).

Effect can route HEAD to GET. In that case select the GET endpoint and pass `requestMethod: request.method`. The result reports HEAD and the optional OpenAPI check examines the declared GET operation. Without this option the verifier uses the declared method. It never infers HEAD from an empty body.

## Stream verification

For a live feed, limit both the sample and the time spent waiting for it.

```ts
const observed = await Effect.runPromise(
  HttpApiSpectral.verifyResponse(api, {
    group: "store",
    endpoint: "events",
    response,
    expectedStatus: 200,
    expectedMediaType: "text/event-stream",
    streamSampleSize: 2,
    maxBodyBytes: 65536,
    checkOpenApi: true,
  }).pipe(Effect.timeout("5 seconds")),
);
assert.deepEqual(observed.stream, { mode: "sse", coverage: "sample", count: 2 });
```

| Effect declaration | Count and validation                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `StreamNdjson`     | Decode each non-empty record with the JSON codec. Apply the declared `maxElementBytes`.    |
| `StreamSse`        | Use Effect's SSE parser and the declared data or named event codec. Comments do not count. |
| `StreamUint8Array` | Count opaque bytes. A byte count gives no evidence about the underlying file format.       |

The verifier looks up streams on endpoint success declarations because buffered reflection omits them. It checks declared media aliases and status and compares `x-effect-stream` when publication checks are enabled. Use self-contained codecs. Stream decoding can run schema transformations and supplies no additional services.

Omit `streamSampleSize` to verify through EOF. A complete stream can contain zero records. Only dispatched events count, so an unterminated SSE event can be discarded at EOF under [SSE parsing rules](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation). Use a positive sample to require progress. A sample makes no claim about the rest of the stream. The verifier releases its clone on completion, failure or interruption. Finish or cancel the original response in your test.

## Failure handling

A failed check produces `ResponseContractError`. Use the `reason` field for stable assertions.

| Reason                                                    | Inspect                                                                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `unexpected-method`                                       | Request method disagrees with the selected endpoint outside HEAD fallback.                                       |
| `invalid-stream-sample`, `short-stream`                   | Require a positive safe integer for a stream and enough records, events or bytes before EOF.                     |
| `invalid-record`, `invalid-event`                         | Inspect framing, parser limits and declared codecs.                                                              |
| `stream-failure`, `stream-retry`                          | Effect reserved failure event or retry directive. The verifier neither decodes the failure cause nor reconnects. |
| `unknown-endpoint`                                        | The selected group or endpoint could not be found.                                                               |
| `undocumented-status`, `undocumented-media-type`          | No matching response declaration.                                                                                |
| `unexpected-status`, `unexpected-media-type`              | The scenario expected another declared outcome or representation.                                                |
| `invalid-json`, `invalid-body`, `unexpected-body`         | Inspect syntax, encoded fields or a body sent with an empty response.                                            |
| `problem-status`                                          | The Problem Details status disagrees with HTTP.                                                                  |
| `unsupported-encoding`                                    | The selected encoding is binary or form data.                                                                    |
| `invalid-headers`                                         | Check required fields, optional values and header codecs.                                                        |
| `invalid-body-limit`, `body-too-large`                    | Check the configured byte budget and the actual response size.                                                   |
| `openapi-operation`, `openapi-status`                     | Check the generated path, method and explicit status.                                                            |
| `openapi-media-type`, `openapi-headers`, `openapi-schema` | Inspect the generated media set, header shapes or body schemas.                                                  |
| `body-unavailable`                                        | Check for a consumed, locked or unreadable response.                                                             |
| `contract-error`                                          | Inspect Effect reflection and schema construction.                                                               |

## Boundaries

Use finite responses or explicit samples. The default `maxBodyBytes` is 1,048,576. Supply a non-negative safe integer, including zero for an empty response. The reader counts bytes from the clone regardless of Content-Length, decodes split UTF-8 and cancels its branch on overflow. This limits accepted bytes. A single chunk, transport buffering, the original branch and parsed objects can consume more memory. Set a test timeout for stalled streams. For reconnection and HTTP/1.1 WebSocket handshakes, see [transport verification](transport-verification.md). Generic upgrade declarations remain unsupported by verifyResponse. Repeated headers follow Web Headers semantics. Content parameters and request validation are outside this helper. For buffered body schemas the wire check does not execute domain transformations.

The Effect endpoint remains authoritative. The optional OpenAPI check compares `OpenApi.fromApi(api)` against the isolated endpoint with operation overrides, transforms and exclusion cleared. It examines every representation of the observed status. Response descriptions may change. Header names and media keys ignore case. Header required flags, header schemas, body schemas and reachable local schema components are compared structurally. Equivalent rewrites, renamed components and schema metadata changes can produce a difference. This check skips other statuses and does not fetch external references. Continue to compare the served document separately. The [P9 probes](p9-parity.md) check the published 404 schema and exact body alongside this verifier. The [stock consumer](../qualification/cli/response.test.ts.in) selects JSON or text by exact Accept value and triggers the built-in Problem Details middleware with an invalid query. It demonstrates two representations without implementing general HTTP negotiation.

## Replay

Run `bun run check` and `bun moon run root:qualify`. The [examples](../packages/effect-spectral/test/examples/response.test.ts) cover declared variants and failures. The [seeded property](../packages/effect-spectral/test/properties/response.test.ts) checks a numeric status against HTTP and verifies that the original response remains readable. Replay the [contract cases](../packages/effect-spectral/test/examples/response-contract.test.ts) for header, budget and publication failures. See the [stream cases](../packages/effect-spectral/test/examples/response-stream.test.ts), [stream evidence](evidence/p10-stream.json), [extension results](evidence/p10-contract.json) and [local evidence](evidence/p10-response.json) for mutation scope and qualification.
