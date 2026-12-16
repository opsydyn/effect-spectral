# Effect Spectral

Check the documentation generated from an Effect HTTP API before starting a server. Each finding includes a rule, severity, JSON Pointer and suggested Effect annotation.

[Try the read-only dashboard](https://opsydyn.github.io/effect-spectral/quality.html) · [Compare API versions](https://opsydyn.github.io/effect-spectral/compatibility.html) · [Browse all examples](https://opsydyn.github.io/effect-spectral/)

## Install

Choose one command in your application directory. Effect is a peer dependency. These examples use Effect 4.2.1, Node 24.15.0 and Bun 1.4.4. The package exports ESM and TypeScript declarations.

```sh
npm install @opsydyn/effect-spectral@0.1.0 effect@4.2.1
```

```sh
bun add @opsydyn/effect-spectral@0.1.0 effect@4.2.1
```

## Check your first endpoint

Save this as `check.mts`. You can lint the API before writing a handler or starting a server.

```ts
import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Effect } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

const list = HttpApiEndpoint.get("list", "/tracks");
const group = HttpApiGroup.make("tracks");
const library = HttpApi.make("Library");
const draft = library.add(group.add(list));
const report = await Effect.runPromise(HttpApiSpectral.lint(draft));
console.log(report.findings.length); // 3

const documented = list
  .annotate(OpenApi.Summary, "List tracks")
  .annotate(OpenApi.Description, "Return every track in the library.");
const api = library.add(group.add(documented)).annotate(OpenApi.Description, "Browse music.");
const checked = await Effect.runPromise(HttpApiSpectral.check(api, { failOn: "warn" }));
console.log(checked.passed); // true
```

Run `node check.mts` or `bun check.mts`. The first line prints `3` for the missing API description, endpoint summary and endpoint description. The second prints `true` after the annotations fix all three. To inspect individual findings, print `report.findings`. To check an existing service, pass your own `HttpApi` to `HttpApiSpectral.lint`.

For a browser view, [mount the quality layer](#serve-quality-beside-scalar) in development. For CI with an existing OpenAPI file, [use the CLI](#standalone-cli). The CLI defaults to strict rules. The library defaults to recommended rules.

## Choose a policy

Use `{"preset":"server"}` for deployed HTTP APIs. Missing summaries, empty or blank operation tags (`effect-operation-tags`) and duplicate IDs (`operation-operationId-unique`) are errors. Missing descriptions, operation IDs (`operation-operationId`), 2xx or 3xx responses (`operation-success-response`) and server URLs (`oas3-api-servers`) are warnings. Enable `info-contact` explicitly to require a non-blank name, URL or email. The six new rules are off in recommended and strict. Server leaves publication and Problem Details checks off unless enabled individually.

The recommended preset warns on missing API descriptions, endpoint summaries and endpoint descriptions. The default threshold is `error`, so warnings alone pass. Strict makes all three errors and adds group, named schema and numeric 4xx/5xx response description checks.

```ts
const policy = {
  preset: "strict",
  rules: { "effect-group-description": "warn" },
} as const;
const { document, report: publication } = await Effect.runPromise(
  HttpApiSpectral.audit(api, policy),
);
const qualityRoutes = HttpApiSpectral.layer(api, policy);
```

Overrides accept `error`, `warn`, `info`, `hint` or `off`. Set `failOn` to a severity or `never`. Inspection returns findings even when the threshold fails. Enforcement with `check` fails with a `ThresholdError` carrying the report. Handle `GenerationError`, `RulesetError` and `ExecutionError` separately. Coverage measures whether text is present and cannot establish that the text is accurate.

## Standalone CLI

Run the installed executable from a consumer directory. Supply local UTF-8 OpenAPI 3.1 JSON generated from Effect. The commands read files and write a single JSON report to stdout. They do not import application modules, start servers or fetch URLs.

```sh
./node_modules/.bin/effect-spectral --help
./node_modules/.bin/effect-spectral lint --help
./node_modules/.bin/effect-spectral --version
./node_modules/.bin/effect-spectral --completions zsh
./node_modules/.bin/effect-spectral lint openapi.json > quality.json
./node_modules/.bin/effect-spectral lint openapi.json policy.json
./node_modules/.bin/effect-spectral compare baseline.json openapi.json review.json > comparison.json
```

The executable uses Effect 4.2.1’s `effect/cli` commands and `@effect/platform-node-shared` services. These APIs are marked unstable in the pinned version. CLI code stays outside the library entry point. The default launcher uses Node. To run under Bun, prefix the same command with `bun`. Inside package scripts, use `effect-spectral` directly. Both commands exit 0 on pass, 1 on blocking findings and 2 on invalid input or execution failure. On 2, read stderr and discard the output. Help, version and completion commands write text to stdout. The CLI runs non-interactively.

**Lint** defaults to the strict preset, including when a policy file omits the preset. Use `{"preset":"recommended"}` for the library's default behaviour. The policy accepts the overrides below. Lint checks the documentation fields used by the rules and coverage metrics. Validate the full specification separately.

**Compare** takes a protected review file containing the exact baseline SHA-256, a nonblank review reference and an array of exceptions. Start with an empty list. Replace the placeholders below with approved values. Calculate the digest over the original baseline bytes using `shasum -a 256 baseline.json`.

```json
{
  "sha256": "<64 lowercase hex digits>",
  "review": "<approved review reference>",
  "exceptions": []
}
```

Each exception needs a matching change's `code`, exact `pointer` and a nonblank `reason`. Bind the review to the exact candidate bytes using a top-level `candidateSha256`. Only `operation-removed` and `response-required-removed` accept baseline-only exceptions. The report keeps waived changes. Missing, stale or duplicate approvals and mismatched digests fail the command. Protect the review independently of the proposed change.

## Verify a response in a test

Pass a fresh Web Response to `verifyResponse`. The library example above uses the default 204 success schema. Substitute the result of a handler or fetch in your test.

```ts
const observed = await Effect.runPromise(
  HttpApiSpectral.verifyResponse(api, {
    group: "tracks",
    endpoint: "list",
    response: new Response(null, { status: 204 }),
    expectedStatus: 204,
    maxBodyBytes: 0,
    checkOpenApi: true,
  }),
);
```

The group and endpoint are Effect identifiers. For a negotiated response, set `expectedMediaType` to the representation your test expects, such as `"application/json"`. Omitting the expectations accepts any declared status and matching representation. The verifier reads a clone, checks the encoded body against the Effect schemas and returns metadata only. Handle `ResponseContractError` in the Effect error channel. Its `reason` separates an undeclared status or media type from a valid declaration that failed your test expectation.

Buffered responses support JSON, text and empty bodies. JSON checks reject excess fields unless the schema allows them. A present problem status must match HTTP. Declared response headers are decoded case-insensitively. The default read budget is 1 MiB. Set `maxBodyBytes` to a non-negative safe integer to change it. Oversized bodies fail with `body-too-large`. Set `checkOpenApi: true` to compare the generated operation, observed status, media types, header shapes and schemas with an override-free endpoint. Compare the served document separately. The verifier makes no requests and adds no middleware.

HEAD responses must have zero body bytes. For a HEAD request handled by a GET endpoint, pass `requestMethod: request.method` so the verifier applies HEAD semantics.

For `StreamNdjson`, `StreamSse` and `StreamUint8Array`, verification reads through EOF by default. For a live response, set `streamSampleSize` to a positive safe integer and apply a test timeout. The result's `stream` field reports `mode`, `coverage` (`"complete"` or `"sample"`) and `count` in records, dispatched events or bytes. An early EOF fails a requested sample. The same byte budget applies to streams. The caller owns the original response and should consume or cancel it after the test. For reconnection, use `HttpApiSpectral.verifySse(api, options)`. Supply `group`, `endpoint`, a positive `streamSampleSize`, a non-negative `maxReconnects` and a `connect({ attempt, headers, signal })` callback returning a fresh response promise. Forward the headers and signal to fetch. The journey owns its responses, resumes from the last validated ID and returns `{ attempts, count }`. Interrupt the Effect or set a timeout to cancel. It retries connection failures, unreadable bodies, early EOF and Effect retry signals. HTTP errors, invalid events and explicit stream failures stop the journey. The default delay is one second. A server retry directive updates it. Delays are capped at 60 seconds. The byte limit applies per response.

Use `HttpApiSpectral.verifyWebSocketUpgrade({ method, requestHeaders, status, responseHeaders, expectedProtocol })` for a captured HTTP/1.1 handshake. Pass two Web Headers objects. The optional protocol pins the selected subprotocol. The helper checks the version, nonce, status 101, connection and upgrade tokens, accept digest and protocol negotiation. It rejects negotiated extensions. It opens no sockets. Effect 4.2.1 excludes WebSocket from its generic Upgrade schema.

## Verify a WebSocket conversation

Pass a capture of complete messages in order. Each schema receives the original text or Uint8Array sent by its side. Use `Schema.fromJsonString` for JSON over text.

```ts
import { Schema } from "effect";

const conversation = await Effect.runPromise(
  HttpApiSpectral.verifyWebSocketConversation({
    client: Schema.fromJsonString(Schema.Struct({ subscribe: Schema.String })),
    server: Schema.fromJsonString(Schema.Struct({ price: Schema.Int })),
    expectedMessages: [{ from: "client" }, { from: "server" }],
    expectedClose: { client: 1000, server: 1000 },
    events: [
      { type: "open" },
      { type: "message", from: "client", data: '{"subscribe":"book"}' },
      { type: "message", from: "server", data: '{"price":10}' },
      { type: "close", from: "client", code: 1000, reason: "done" },
      { type: "close", from: "server", code: 1000 },
    ],
  }),
);
```

Omit `expectedMessages` for arbitrary message order or add a `schema` to a step for additional checks. The default `maxMessageBytes` is 1 MiB per message. A complete capture includes an open and one close from each side. Use `allowPartial: true` to inspect a prefix. No messages are accepted once closing starts. Omit a close code for an empty close and use `null` to expect that absence. Handle `WebSocketConversationError` by its zero-based `index` and `reason`. The result reports state, counts and close codes without payloads.

## Trusted operation rules

Supply one Layer containing all consumer rules. The example checks the library API above.

```ts
import type { OperationRule } from "@opsydyn/effect-spectral";
import { Layer } from "effect";

const versioned: OperationRule = {
  id: "library.version",
  severity: "error",
  recommendation: "Prefix public paths with /v1/.",
  inspect: ({ path }) => Effect.succeed(path.startsWith("/v1/") ? null : "Missing API version"),
};
const libraryRules = HttpApiSpectral.rulesLayer(versioned);
const local = await Effect.runPromise(HttpApiSpectral.lint(api).pipe(Effect.provide(libraryRules)));
const localRoutes = HttpApiSpectral.layer(api).pipe(Layer.provide(libraryRules));
```

The unversioned example fails its threshold. Use the same Layer for `audit` or `check`. Each callback receives a copy of the path, uppercase method, operation ID, summary, description and response status keys. Return an Effect producing null or one non-blank message. Messages and recommendations are limited to 1,024 characters. IDs start with a lowercase ASCII letter and allow letters, digits, dots and hyphens up to 80 characters. Built-in IDs and duplicate IDs are reserved.

Rules run in order after built-ins. Each rule shares a one-second cooperative deadline across all operations. Validation, execution, invalid output and timeout failures raise `CustomRuleError` even with `failOn: "never"`. Local causes can contain private data. The dashboard retains the last good report on failure. Reports include consumer IDs and severities under `policy.custom`.

Only inject trusted code. Callbacks have process privileges and synchronous work can block interruption. Policy JSON and the CLI accept built-in rules only. No rule discovery or code loading occurs.

## RFC 9457 Problem Details

The dashboard separates adoption, malformed declarations and uninspected findings. Expand a finding to read the relevant RFC section. The JSON report adds `finding.problem.category` and `finding.problem.section` for these rules. Existing severity overrides and thresholds still apply. Check the optional `report.uninspected` list for skipped constraints or examples even when policy passes. Each entry includes a JSON Pointer, section and review guidance.

Strict warns when a 4xx or 5xx response lacks `application/problem+json`. This is an adoption policy. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html#section-3) describes the representation. Set `{"rules":{"rfc9457-problem-details":"error"}}` to require it or choose `off` to keep an existing JSON contract.

For declared problem responses, strict checks the object schema and standard members at error severity. The IDs are `rfc9457-object-schema`, `rfc9457-type-uri`, `rfc9457-instance-uri`, `rfc9457-title-string`, `rfc9457-detail-string` and `rfc9457-status-consistency`. Recommended leaves all seven off. Members are optional and extensions are allowed.

### Declare and verify a native 404

Append this to the [first endpoint](#check-your-first-endpoint) and add `Schema` to the import from `effect`. Use `HttpApiSchema.asProblem` for a typed error with a fixed HTTP status. A handler can fail with `new HttpApiError.NotFound()`. This example builds a test response with Effect 4.2.1 and checks the original bytes before decoding them.

```ts
import { HttpServerResponse, ProblemDetails } from "effect/http";
import { HttpApiError, HttpApiSchema } from "effect/http-api";

const missing = HttpApiError.NotFound.pipe(HttpApiSchema.asProblem({ title: "Not Found" }));
const findBook = HttpApiEndpoint.get("find", "/books/:id", {
  params: { id: Schema.String },
  error: missing,
});
const booksApi = HttpApi.make("Books").add(HttpApiGroup.make("books").add(findBook));
const reply = HttpServerResponse.toWeb(
  ProblemDetails.toResponse({ type: ProblemDetails.blankType, title: "Not Found", status: 404 }),
);
const observedProblem = await Effect.runPromise(
  HttpApiSpectral.verifyResponse(booksApi, {
    group: "books",
    endpoint: "find",
    response: reply,
    expectedStatus: 404,
    expectedMediaType: ProblemDetails.contentType,
  }),
);
const decodedProblem = await Effect.runPromise(
  Schema.decodeUnknownEffect(ProblemDetails.Schema)(await reply.json()),
);
```

For a real test, replace `reply` with the response from your handler. Verification reads a clone. Effect's `ProblemDetails.Schema` can supply `about:blank`, discard mistyped standard members and preserve extensions. Decoding first can hide a malformed value. For a custom error, declare the fields and extensions you send and use `HttpApiSchema.asJson({ contentType: ProblemDetails.contentType })`.

On Effect 4.2.1, using the generic codec as the endpoint schema generates a composed `status`. Strict lint reports it as uninspected. Use a fixed error or an explicit literal status when the contract guarantees one. OpenAPI checks inspect declarations and inline examples. Runtime verification checks the declared encoding and compares a supplied body status with the HTTP status.

## Serve quality beside Scalar

Merge `qualityRoutes` with the API's HTTP router in development. GET `/docs/quality` serves HTML and GET `/docs/quality.json` returns the cached snapshot. POST to refresh. On inspection failure the routes return 503 and keep the last successful report if available. Check the snapshot state before trusting cached data. An inspected policy failure still returns 200.

Keep these routes private. The layer provides no authentication. Leave it unmounted in production unless access is explicitly controlled. Store exported documents securely because examples can contain sensitive data.

### Add runtime evidence

Supply a trusted Effect through `runtimeEvidence`. This example attaches the successful conversation example above to the quality dashboard as a recorded sample.

```ts
import type { RuntimeEvidence } from "@opsydyn/effect-spectral";
import { DateTime } from "effect";

const sampleEvidence = {
  version: 1,
  checks: [
    {
      name: "WebSocket subscription",
      source: "Local example transcript",
      recordedAt: DateTime.formatIso(await Effect.runPromise(DateTime.now)),
      outcome: "passed",
      note: conversation.state,
    },
  ],
} as const satisfies RuntimeEvidence;
const evidenceRoutes = HttpApiSpectral.layer(api, {
  ...policy,
  runtimeEvidence: Effect.succeed(sampleEvidence),
});
```

The first read and each explicit refresh load the source once per shared run. Use a lazy Effect for fresh probes. Omitting the option preserves the original dashboard and JSON shape. `HttpApiSpectral.RuntimeEvidence` exposes the version 1 schema. Each check can include `lifecycle` counts for states, transitions and transition pairs, and a `replay` with a seed or command. Failed checks and detected injected faults require a `trace` with a reason and ordered event labels.

Model checks may include `provenance` with the task, full Git revision or `unknown`, workspace state (`clean`, `dirty` or `unknown`), versions (`moon`, `vitest`, `xstate`, `xstateTest`) and test counts (`passed`, `failed`, `skipped`). On successful inspection with at least one such check, `runtime.assessedAt` records UTC and `runtime.freshness` follows check order. A check with provenance is fresh for 24 hours from recording, stale thereafter or future-dated if ahead of the clock. Other checks have unknown freshness. Refresh to reassess. Age alone cannot confirm revision identity.

For regression review, pass optional `head` (full current Git hash or `unknown`) and `history` (up to five earlier `{ checks }` objects, newest first) in the version 1 report. The dashboard compares each check with a unique match by name and task in the immediately preceding run. Read `runtime.review` in check order for revision status, whether a match exists and changes. A matching revision can still have a dirty working tree. History and Git lookup belong to the caller.

An optional `mutation` summary takes `version`, `recordedAt`, counts for `caught`, `missed`, `timeout`, `unviable`, `unreliable`, `untested`, `budgetSkipped` and `notMutated`, and up to twenty entries each in `files` and `survivors`. Only caught and missed mutants enter the percentage. All other counts stay visible. Never send runner logs or raw fixtures through the dashboard.

An optional `mutation.binding` records `version` (1), Git `revision`, `workspace` (clean or dirty), the raw outcomes file’s `sha256` and elapsed `seconds`. Verify the digest before passing this metadata to the layer. The dashboard compares supplied revisions with the configured head. The layer performs no Git or filesystem operations.

To show a consolidated Triangle of Trust report, decode the version 1 artifact with `Schema.decodeUnknownEffect(HttpApiSpectral.TrustReport)` and include the decoded value as `trust` alongside `version` and `checks` in your runtime evidence. The schema projects the dashboard fields and drops extra artifact fields, including replay commands. Supply `"missing"` or `"invalid"` for those states, or omit `trust` to hide the panel. Provide only trusted, redacted data. The panel shows the recorded gate independently of the Spectral result. Its replay links reveal workspace commands for manual use. Optional `attack.traces` entries include a numeric seed, status, events and snapshots. The dashboard projection excludes scheduler decisions. Tear remains a development dependency.

For the optional browser exploration panel, decode a version 1 summary with `HttpApiSpectral.Exploration` and pass it as `exploration` on the runtime evidence. Supply `"invalid"` on decoding failure or omit the field to hide the region. The recorded browser result has its own revision and timestamp. It does not change the workspace gate or documentation policy. Keep raw browser traces and screenshots private.

Read `runtime.state` and `runtime.evidence` separately from `report.passed` in the quality JSON. Invalid or unavailable sources retain the last valid evidence with a warning. Only supply safe display text. Commands appear as text and never execute in the dashboard.

## Compare versions

Pass a reviewed OpenAPI 3.1 baseline and the candidate document to `HttpApiSpectral.compare(baseline, document)` and run the returned Effect. Inspect `passed` and `changes`. Invalid or unsupported shapes can fail with `SchemaError`.

To add the read-only compatibility dashboard, pass `HttpApiSpectral.layer(api, { compatibility: { baseline } })` a trusted, parsed baseline. GET `/docs/quality/compatibility` compares it with the live HttpApi. Append `.json` for the raw comparison before any release exceptions. Optionally set `compatibility.previews` to an array of `{ label, document }` and select a preview with `?preview=1` for the first entry. A valid result returns 200 even when blocked. Invalid snapshots return 503. Results are cached per candidate until the layer is rebuilt. Keep this view private and verify baseline provenance in the host.

The checker covers operation removals, mandatory inputs, lost response guarantees, local schema references and structural changes to allOf, anyOf and oneOf. It does not fetch remote references, prove schema equivalence or validate all OpenAPI semantics. Review findings against actual clients before enforcing them.

## Licence

[MIT](LICENSE) · Copyright © 2026 Alan P Currie.

## Portable Triangle of Trust evidence

The tarball includes a Bun service, a response collector, a smoke test, inherited
Moon tasks and a draft 2020-12 schema under `dist/consumer`. In a fresh project
with Effect and @effect/platform-bun 4.2.1 installed alongside this package,
copy the starter's `src` directory into the project. Run `bun src/collect.ts`,
`bun run effect-spectral evidence reports/triangle.json`, then `bun src/smoke.ts`.
Run `bun src/server.ts` and open http://127.0.0.1:43990/docs/quality.

Use `bun run effect-spectral evidence-schema` for structural validation tooling.
The CLI's `evidence FILE` command also enforces semantic constraints. It exits
2 for invalid input. A valid report can contain failed checks. Enforce outcomes
in the collector or CI. For strict decoding in Effect, use
`Schema.decodeUnknownEffect(HttpApiSpectral.TriangleEvidence, { onExcessProperty: "error" })`.
Pass the decoded report through the layer's optional `runtimeEvidence` effect.
Keep evidence redacted and mount the dashboard only where appropriate.

For Moon, copy `dist/consumer/triangle.yml` to `.moon/tasks/`, tag the project
`triangle-consumer` and define package scripts `trust:collect` and `trust:smoke`
that run the two Bun scripts above. Run `bun moon run orders:trust-smoke`
with your project ID in place of orders.

## Service profiles and regression gates

Copy `dist/consumer/profile.json` into a project and adapt its ID, subject
and required checks. The `service-gate PROFILE CANDIDATE [BASELINE]` command
reads portable evidence and returns JSON with the service ID, subject, pass
status and reasons. Exit codes are 0 for pass, 1 for blocked, and 2 for an
invalid file or execution failure. The inherited `trust-gate` task collects
and checks a single report. Supply the baseline explicitly through the CLI
when comparing revisions.

```json
{
  "version": 1,
  "id": "orders",
  "subject": "Orders",
  "required": [
    { "discipline": "verify", "name": "GET /orders" },
    { "discipline": "specify", "name": "Totals", "minimumRuns": 100 }
  ],
  "requireBaseline": true,
  "mutation": { "minimumPercent": 90, "maximumDrop": 2 }
}
```

Each required discipline and name must pass once. Failed observations also
block the gate. The optional mutation rule uses caught divided by caught plus
missed. The allowed drop is in percentage points. It requires complete,
clean, revision-bound results. Independently verify the source revision and
raw mutation digest in your producer. Keep the policy under review separately
from submitted evidence.

Use `HttpApiSpectral.ServiceProfile` for schema validation. The Effect
`HttpApiSpectral.evaluateService({ profile, candidate, baseline })` uses the
same policy as the CLI. To render up to 20 services, supply an array of these
inputs as `services` in the runtime evidence envelope. Use unique profile IDs.
A producer can supply `"missing"` or `"invalid"` for an unreadable report.
The dashboard exposes results under `runtime.serviceGates` and keeps the
static Spectral verdict independent. The portable Triangle v1 format is unchanged.

## Discover local services

Copy `dist/consumer/registry.ts` alongside your Bun app. Create a
`services.json` file next to the profile and reports directory.

```json
{
  "version": 1,
  "services": [
    {
      "id": "ping",
      "profile": "profile.json",
      "report": "reports/triangle.json",
      "maxAgeHours": 24
    }
  ]
}
```

Inside your runtime evidence Effect, use `yield* readRegistry("services.json")`
and spread its result into the existing version 1 envelope with its checks.
The reader resolves local JSON paths relative to the manifest. Use exactly
one of `report` for a portable candidate or `pair` for an object containing
`baseline` and `candidate`. Profile IDs must match the registry. Only load
trusted manifests and redacted reports. Other runtimes can validate manifests
with `HttpApiSpectral.ServiceRegistry` and supply their own file reader.

Refresh reloads the files. The dashboard compares the oldest candidate
timestamp with the configured window (1–8760 hours, default 24). Future
timestamps take precedence. Freshness is informational by default. Set `requireFresh` on an entry to block stale or future evidence. Check `runtime.assessedAt` before relying on cached results.

## Enforce a registry in CI

Run `bun run effect-spectral registry-gate services.json` after collecting
evidence. The command reads existing files without executing producers.
The starter includes `dist/consumer/services.json` for Ping and the inherited
`trust-registry` Moon task. Configure task dependencies in the consumer.

The version 1 JSON report contains the assessment time, overall pass flag,
totals, invalid profile IDs and independent results with reasons, revisions,
lost checks and before/after mutation counts. Missing or malformed evidence
blocks its service. Empty registries and invalid profiles also block. The
exit codes are 0 for pass, 1 for blocked and 2 for an unreadable or malformed
manifest or execution error. Only exits 0 and 1 produce a report on stdout.

Use `requireFresh: true` with `maxAgeHours` on individual entries to enforce
the age window. The dashboard uses the same decision. The standalone service
gate has no registry policy. For programmatic use, provide Effect FileSystem
and Path to `HttpApiSpectral.readRegistry(file)`, then pass its result to
`HttpApiSpectral.evaluateRegistry`. The supplied Bun reader provides both services.

## Pin a registry for review

```sh
bun run effect-spectral registry-snapshot services.json > proposed.json
# After independent review, use the protected copy with the same evidence files.
bun run effect-spectral registry-verify services.json approved.json previous.json
```

The version 1 snapshot records SHA-256 over the exact manifest, profile and
report or pair bytes. Every report needs a full Git revision. Keep snapshots
outside the input files. Verification recalculates the gate, including freshness,
and checks the pins. The optional previous snapshot compares pass or block
outcomes by service ID. Removing a service blocks verification.

Exit 1 retains JSON for blocked services, digest or revision mismatches, or
removals. Exit 2 means unusable input, including unknown revisions. Use
`registry-gate` to diagnose incomplete evidence. Protect approved and historical
snapshots separately from proposed changes. Digests alone cannot establish
who produced evidence or which code ran.
