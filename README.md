# Effect Spectral

Run documentation checks against an Effect 4 HTTP contract before starting a server. Effect Spectral checks API descriptions, operation descriptions and summaries. It rejects blank text. See the [project brief](project.md), [decision](docs/adr/0001-lint-effect-contracts.md) and [roadmap](roadmap.md).

[Explore the dashboard showcase](https://opsydyn.github.io/effect-spectral/) · [Inspect API findings](https://opsydyn.github.io/effect-spectral/quality.html) · [Compare breaking changes](https://opsydyn.github.io/effect-spectral/compatibility.html) · [Review sample trust evidence](https://opsydyn.github.io/effect-spectral/evidence.html)

## Try it

[Effect Spectral 0.1.0](https://www.npmjs.com/package/@opsydyn/effect-spectral/v/0.1.0) is the first stable release. Install it with npm or Bun. Effect is a peer dependency. We tested these examples with Effect 4.2.1.

```sh
npm install @opsydyn/effect-spectral effect@4.2.1
# or
bun add @opsydyn/effect-spectral effect@4.2.1
```

For the exact 0.1.0 build, use the [pinned install commands](packages/effect-spectral/README.md#install). See the [release notes](packages/effect-spectral/CHANGELOG.md) and [publication checks](docs/p16-stable.md#publication-evidence).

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

`lint` returns a report. `check` returns the same report on success and fails with `ThresholdError` carrying the report and threshold when any finding meets or exceeds it. The default is `error`. Use `warn` to enforce the three built-in documentation rules. The remaining choices are `info`, `hint` and `never`. Even with `never`, generation, rule setup and engine failures remain typed as `GenerationError`, `RulesetError` and `ExecutionError`.

Findings include a JSON Pointer to the closest existing node. Operation findings also include method, path and the generated operation ID. The rules target the eight standard OpenAPI 3.1 path methods. External documents are not fetched. Enable strict for group, schema and error descriptions and [RFC 9457 Problem Details](docs/problem-details.md). See [publication policy, migration and CI exports](docs/publication.md). Full OpenAPI validation remains out of scope.

## Explore the package

See the [package guide](packages/effect-spectral/README.md) for policy examples, [mount the quality dashboard](#integrate-the-layer) in development or [lint an exported file](#standalone-cli) in CI. Only contributors running the workspace checks need the [repository setup](#verification).

Use a [trusted operation rule](packages/effect-spectral/README.md#trusted-operation-rules) to add team conventions to the library or dashboard. Supply the rules through one Effect Layer. The standalone CLI keeps its closed JSON policy.

The [runtime contracts panel](docs/runtime-dashboard.md) shows observed checks, recorded lifecycle coverage, failure traces and replay information alongside Spectral findings. The development app probes its own tracks handler. Moon generates versioned WebSocket and quality-cache model results with Git provenance and freshness on each model run. The dashboard compares the latest two model runs, checks the recorded Git revision and shows local Mutant Café outcomes. [Replay a counterexample](docs/runtime-dashboard.md#replay-counterexamples) before rerunning the seeded campaigns.

Try the [portable Triangle of Trust starter](docs/consumer-adoption.md) with `bun moon run triangle-example:dev`. It checks a real Ping response before serving the [local dashboard](http://127.0.0.1:43990/docs/quality).

Run `bun moon run triangle-example:trust-gate` to evaluate a [service profile](docs/consumer-adoption.md#service-gates). The development dashboard discovers services from [services.json](services.json). [Register another service](docs/consumer-adoption.md#discover-services-from-a-registry) and filter by verdict or evidence freshness.

Run `bun moon run root:registry-gate` to [check every registered service](docs/consumer-adoption.md#enforce-the-registry-in-ci) and save a consolidated JSON report.

## Verify a handler response

Use [HttpApiSpectral.verifyResponse](docs/runtime-verification.md) inside tests to check buffered responses, HEAD, NDJSON, server-sent events and byte streams against an Effect endpoint. For live feeds use `streamSampleSize` and a test timeout. Declared headers are checked and reads default to 1 MiB. Enable `checkOpenApi` to catch response drift introduced by documentation overrides. Pass an expected status and media type to distinguish allowed declarations from the outcome your scenario requires. The original response remains readable for business assertions.

Use [transport verification](docs/transport-verification.md) to exercise an SSE reconnect journey, check an HTTP/1.1 WebSocket upgrade or verify a WebSocket conversation against client and server schemas.

## Standalone CLI

The [packaged CLI](packages/effect-spectral/README.md#standalone-cli) accepts exported OpenAPI 3.1 JSON without an application runtime or Moon checkout. From an installed consumer, run the following commands.

```sh
./node_modules/.bin/effect-spectral lint openapi.json > quality.json
./node_modules/.bin/effect-spectral compare baseline.json openapi.json review.json > comparison.json
```

Use `effect-spectral lint --help` or `effect-spectral compare --help` in a package script for command details. Generate shell completions with `effect-spectral --completions zsh`. Lint defaults to strict. Pass a [policy file](docs/publication.md) after the snapshot to override it. Comparison uses the same [review and digest rules](docs/compatibility.md) as the demo. Exit 0 accepts, 1 blocks and 2 signals an input or execution failure.

## Read coverage and recommendations

For [Problem Details](docs/problem-details.md#review-the-dashboard), filter by adoption, malformed declarations or uninspected findings. Check the separate review notes even when the policy passes.

Each finding includes a `recommendation` with the Effect annotation to review. The dashboard displays this same text. Coverage describes the whole generated document even when you filter the findings. It never changes the policy result.

`report.coverage` contains five pairs of `documented` and `total` counts. A zero denominator appears as N/A. Count text only if at least one character remains after trimming.

| Field        | Eligible entries                                     | What counts as documented                                    |
| ------------ | ---------------------------------------------------- | ------------------------------------------------------------ |
| summaries    | Published path and method pairs                      | Operation summary                                            |
| descriptions | The same operations                                  | Operation description                                        |
| groups       | Entries in the top-level tags array                  | Tag description                                              |
| schemas      | Named entries in components.schemas, once per key    | Component description                                        |
| errors       | Each explicit numeric 400–599 response per operation | Response description other than the generic `Error` fallback |

These are presence checks. A generated identifier used as a response description can count. Inspect the actual text before release. Inline schemas, default responses, range keys and excluded operations do not enlarge their respective denominators. The API overview description has a lint rule of its own.

## Run the documentation demo

```sh
bun moon run dev-app:dev
```

Visit the [quality dashboard](http://127.0.0.1:43980/docs/quality), [Scalar](http://127.0.0.1:43980/docs), [OpenAPI document](http://127.0.0.1:43980/openapi.json) or [JSON report](http://127.0.0.1:43980/docs/quality.json). The loopback demo intentionally leaves five gaps across the library API, tracks, artists and albums. Set PORT to change the port.

![Quality dashboard](docs/screenshots/dashboard.png)

Use **Skip to findings** with the keyboard, then Tab to search by route, operation, rule or severity. Select a category and expand a finding with Enter or Space to see the suggested Effect annotation, target and JSON Pointer. **Re-run** keeps the applied filters. **Reset** shows the full list again. A failed refresh labels any previous results as stale.

The dashboard uses native controls and server-rendered HTML. A clean report keeps coverage visible and omits the findings controls. [Mobile preview](docs/screenshots/mobile.png).

### Integrate the layer

```ts
import { Layer } from "effect";
import { HttpApiScalar } from "effect/http-api";

// Use the same api as HttpApiBuilder.layer(api, { openapiPath: "/openapi.json" }).
const developmentDocs = Layer.mergeAll(
  HttpApiScalar.layer(api),
  HttpApiSpectral.layer(api, { path: "/docs/quality" }),
);
```

Provide the merged routes to the same router as the API. The path defaults to `/docs/quality`. The JSON route appends `.json`. Navigation assumes Scalar at `/docs` and the contract at `/openapi.json`. Mount only where appropriate. The layer has no built-in authentication. The demo mounts it only under `NODE_ENV=development`, which the Moon dev task explicitly sets.

- GET starts the first inspection, shares work in progress and reuses the settled report. Ordinary API and Scalar requests never trigger inspection.
- POST to the JSON route refreshes and returns the new snapshot. POST to the HTML route redirects back to GET. Browser requests marked cross-site or same-site cannot refresh.
- A snapshot includes `state`, `attempt`, `completedAt` (last successful time in Unix milliseconds) and `report`. On failure GET and JSON POST return 503 with the last successful report or null. POST again to retry. Exception details stay private.
- Disconnecting one reader leaves other readers running. Layer disposal interrupts the Effect fiber. An already started Spectral promise can still finish. Rebuild the layer when the contract changes.

See [ADR 0002](docs/adr/0002-serve-quality.md) and the [local P2 evidence](docs/evidence/p2.json).

## Compare contract versions

Run `bun moon run dev-app:dev` and open [Compatibility](http://127.0.0.1:43980/docs/quality/compatibility). Compare the live Record Library with v1, then select **Preview 1.1** for a required query parameter or **Preview 2.0** for a removed operation. Expand a change to see the suggested fix and exact comparison pointer.

![Compatibility dashboard showing the removed albums operation](docs/screenshots/compatibility.png)

See [mounting and review](docs/compatibility.md#dashboard) and the [mobile preview](docs/screenshots/compatibility-mobile.png).

Run the [compatibility trial](docs/compatibility.md) separately from documentation checks to catch removed operations, stricter inputs and weakened responses across nested and locally referenced schemas.

## Consumer qualification

Run `bun moon run compat-api:dev` and open [Scalar](http://127.0.0.1:43984/docs) or [quality](http://127.0.0.1:43984/docs/quality). The [status app](apps/compat-api/src/api.ts) serves health and readiness. Set `READY=false` to exercise its documented 503.

Run `bun moon run root:qualify` to install the private tarball in isolation and check the app against its pinned contract. No sibling repository is required. The [consumer guide](docs/consumer-qualification.md) explains the optional Postcodes.io and OpenSubsonic checks. Run `bun moon run root:qualify-parity` with the Elysia checkout for [shared document fixtures and handler probes](docs/p9-parity.md).

## Verification

[Replay concurrent requests and dashboard faults](docs/dashboard-simulation.md) with Tear or review [nightly Bombadil exploration](docs/dashboard-simulation.md#review-nightly-evidence) and replay a stalled refresh.

[Review Triangle of Trust reports](docs/ci-evidence.md#review-in-the-dashboard) in the quality dashboard, inspect PR regressions and replay the affected suites.

```sh
bun install --frozen-lockfile
(cd apps/dev-app && bun run playwright install chromium --only-shell)
bun run check
bun moon run effect-spectral:test
bun moon run effect-spectral:test-properties
bun moon run effect-spectral:test-mutation-effect
```

The aggregate check covers strict Oxlint, Oxfmt, Fallow, TypeScript, build, Vitest, XState and Playwright. Use `bun run trust` for [the CI regression gates and consolidated Triangle of Trust report](docs/ci-evidence.md), including scoped mutation testing. Caching is disabled during qualification.

Run `bun run format` to apply Oxfmt or `bun run format:check` to check without writing. Oxfmt adds semicolons, groups imports and preserves side-effect import order. Leave a blank line after imports and between functions, classes and distinct blocks of logic. Run `bun run lint` to check named import order, imports before re-exports and the strict Effect rules.

The [initial P1 snapshot](docs/evidence/p1.json) records 12 examples and two properties. The pointer property found a regression on a literal `~0` in a route. The fixed version passes the same seed. The [original P2 snapshot](docs/evidence/p2.json) records the earlier v5 run.

The current cache tests follow [Stately’s XState v6 model-based testing guide](https://stately.ai/docs/xstate/v6/model-based-testing). Each path uses a fresh Effect scope and compares the live cache state with the model after each event. The suite checks all ten edges, replays concurrent refresh and retry, and exercises all 32 transition pairs across 100 generated sequences at seed 808. See [v6 evidence and peer compatibility](docs/evidence/xstate-v6.json). Both beta dependencies are test-only and pinned.

In P1, [Mutant Café](https://github.com/joelhooks/mutant-cafe) caught 36 of 36 selected mutations. It skipped 15 locations and used TypeScript 6.0.2 internally, while the workspace compiler was 7.0.2. Inspect the local `packages/effect-spectral/mutants.out` directory after a run for individual diffs.

The [P8 mutation report](docs/evidence/p8-mutation.json) distinguishes the full library run from focused replays. The first run found gaps in dashboard navigation, candidate selection and CLI coverage. The follow-up tests check the preview links, exact exception matching, policy file errors and exit diagnostics. One generated mutation introduced a circular return type and could not run.

To reproduce the consumer check, run `bun pm pack --filename ./opsydyn-effect-spectral.tgz` in the package directory. Install the tarball and Effect 4.2.1 in an empty ESM project. Run the example under Node and Bun. Check the incomplete contract with each threshold. Only error and never should succeed. Hosted CI and independent review remain outstanding.
