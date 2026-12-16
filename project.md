# Effect Spectral

**Give the author of an Effect HTTP API a useful answer to “what is missing from my docs?”** Run the same checks in a test, in CI and beside Scalar or Swagger. A finding should name the operation, point into the published document and show which Effect annotation to change.

## First user journey

A developer adds `GET /tracks` to the `tracks` group. The API compiles and the endpoint appears in Scalar. A documentation check flags the missing operation summary and descriptions. The developer adds `OpenApi.Summary` and `OpenApi.Description`, runs the check again and gets a clean report. No listening server, database or handlers should be necessary.

The initial assessment used Effect 4.2.1 and the [Elysia reference](https://github.com/opsydyn/elysia-spectral) at 116fbf8. Its recommended preset produced three warnings for the incomplete API and zero after annotation. That was a source-level experiment. The Elysia runtime expects an application instance and its advice refers to Elysia route options. Keep the reference project independent.

## Product contract

- [Simulate concurrent dashboard requests](docs/dashboard-simulation.md) with pinned Tear and virtual time. Preserve decisions and failures. Check refresh progress with Bombadil, replay reduced failures and share bounded nightly summaries. Keep raw browser traces private and separate from merge gates.

- Publish [workspace assurance evidence](docs/ci-evidence.md) separately from consumer HTTP reports. Compare main-bound PRs with the exact base revision and verify mutation provenance. Display the recorded gate independently in the opt-in dashboard, with reviewed replay commands and visible revision differences.

- Serve [runtime evidence](docs/runtime-dashboard.md) only when explicitly configured. Keep its availability, outcomes and recording times separate from the documentation result. Share one evidence load per layer run and label stale data. Generate model evidence in the workspace with Moon, Vitest and XState v6. Keep test tooling and artifact I/O outside the published library. Preserve bounded prior model runs, surface regressions and revision drift, replay saved XState counterexamples and report conclusive mutation results separately from unmeasured cases.

- Generate OpenAPI from the same `HttpApi` value and options as the documentation. Compare against the served JSON in an integration test before promising parity. Raw routers without a contract need a separate document input.
- Separate inspection from enforcement. Lint returns findings even when policy fails. Check fails at or above the selected severity. Distinguish generation, ruleset and execution failures from a valid report with findings.
- Preserve rule code, message, severity and JSON Pointer. Resolve method, path and operation ID from the generated document when present. Handle root findings, escaped paths, overrides and excluded endpoints. Avoid invented TypeScript line numbers.
- Start with missing summaries and descriptions. Later add group and schema guidance, security and error documentation where evidence exists. Avoid duplicating guarantees already provided by Effect.
- Keep policy configurable. Recommended should suit local development. Strict publication checks should make their additional requirements explicit. Support custom rulesets only with a documented trust boundary.
- Offer opt-in routes for `/docs/quality` and `/docs/quality.json` alongside `/docs` and `/openapi.json`. Keep diagnostics private by default. Avoid linting on ordinary requests. Show the last successful run separately from refresh failures.
- Provide [opt-in response verification](docs/runtime-verification.md) for tests. Check a caller-supplied response, including HEAD and finite or sampled NDJSON, SSE and byte streams, against the selected Effect endpoint. Validate declared headers, bound reads by byte count and optionally compare the generated OpenAPI response with its endpoint. Preserve the original body for independent assertions. Keep the served OpenAPI comparison separate. Exercise bounded SSE recovery through a caller-provided connector and verify captured HTTP/1.1 WebSocket upgrades independently of Effect endpoint reflection. Check complete WebSocket messages, their direction and order, and close observations using caller-supplied captures. Exercise the lifecycle independently with XState v6 in tests. See [transport verification](docs/transport-verification.md).

## Engineering standard

Use Bun workspaces and Moon projects with Proto pins. Prefer strict TypeScript, immutable data, schemas at untrusted boundaries, tagged errors and Effect Layers for dependencies with lifetimes. Use the in-house [Oxlint plugin](https://github.com/opsydyn/oxlint-effect), Oxfmt and Fallow. Keep a single formatter. See [roadmap](roadmap.md) for implementation status.

### Triangle of Trust

| Discipline | Evidence that matters here                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Specify    | Generate contracts and severity combinations. Assert stable findings, threshold monotonicity and valid pointers. Model refresh states when a runtime exists. |
| Verify     | Compare known clean and incomplete APIs, direct and served documents, CI exits and browser journeys.                                                         |
| Attack     | Inject invalid rulesets, interrupted work and late completions. Replay races with recorded seeds.                                                            |
| Mutate     | Prefer [Mutant Café](https://github.com/joelhooks/mutant-cafe). Challenge assertions across all three disciplines. Review surviving changes individually.    |

Keep the product’s **API quality report** separate from the **engineering trust report**. The latter records independent test evidence, replay details and gaps. Neither justifies a single trust score. Human review of behaviour, counterexamples and survivors remains required.

## Scope

Target Effect 4 first. Qualify Node and Bun runtimes separately. Defer a shared engine until both adapters demonstrate the same behaviour on fixtures. A separate search demo, a generic testing framework and a second documentation renderer are outside this initial repository.

## Consumer evidence

[Portable Triangle of Trust v1](docs/consumer-adoption.md) lets another Effect HTTP service supply observations without importing this workspace's CI history or task names. The Effect schema owns semantic validation. JSON Schema supports structural checks across languages. Producers own outcome gates, provenance and redaction. The dashboard only reads evidence and keeps static documentation results separate.

[Service profiles](docs/consumer-adoption.md#service-gates) define required observations and optional regression thresholds. Consumers supply the policy and evidence separately. The CLI and dashboard share one evaluator. Each service has an independent verdict, separate from the documentation report and the workspace gate.

The [registry](services.json) lists the local profiles and reports the development app reads on refresh. The reader owns filesystem access. The library validates the manifest and renders the resulting services. Freshness describes the evidence at assessment time. It blocks a service only when its registry entry enables `requireFresh`. The dashboard and registry CLI share the same decision logic.

The [snapshot CLI](docs/consumer-adoption.md#verify-registry-integrity) binds a registry to exact artifact bytes and declared service revisions. Consumers own independent review, snapshot retention and selection of the previous run. Verification rechecks live freshness and reports service outcome changes.
