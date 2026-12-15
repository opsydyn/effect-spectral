# Effect Spectral

Check the documentation generated from an Effect HTTP API before starting a server. Each finding includes a rule, severity, JSON Pointer and suggested Effect annotation.

## Install the private candidate

Use the reviewed tarball with the Effect 4 peer dependency. The package exports ESM and TypeScript declarations. Local qualification uses Bun 1.4.4 and Node 24.15.0.

```sh
bun add effect@4.2.1 ./opsydyn-effect-spectral-0.1.0-rc.1.tgz
```

## Check your first endpoint

```ts
import { HttpApiSpectral } from "@opsydyn/effect-spectral"
import { Effect } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

const list = HttpApiEndpoint.get("list", "/tracks")
const group = HttpApiGroup.make("tracks")
const library = HttpApi.make("Library")
const draft = library.add(group.add(list))
const report = await Effect.runPromise(HttpApiSpectral.lint(draft))
console.log(report.findings.length) // 3

const documented = list
  .annotate(OpenApi.Summary, "List tracks")
  .annotate(OpenApi.Description, "Return every track in the library.")
const api = library.add(group.add(documented)).annotate(OpenApi.Description, "Browse music.")
const checked = await Effect.runPromise(HttpApiSpectral.check(api, { failOn: "warn" }))
console.log(checked.passed) // true
```

The recommended preset warns on missing API descriptions, endpoint summaries and endpoint descriptions. The default threshold is `error`, so warnings alone pass. Strict makes all three errors and adds group, named schema and numeric 4xx/5xx response description checks.

```ts
const policy = {
  preset: "strict",
  rules: { "effect-group-description": "warn" },
} as const
const { document, report: publication } = await Effect.runPromise(
  HttpApiSpectral.audit(api, policy),
)
const qualityRoutes = HttpApiSpectral.layer(api, policy)
```

Overrides accept `error`, `warn`, `info`, `hint` or `off`. Set `failOn` to a severity or `never`. Inspection returns findings even when the threshold fails. Enforcement with `check` fails with a `ThresholdError` carrying the report. Handle `GenerationError`, `RulesetError` and `ExecutionError` separately. Coverage measures whether text is present and cannot establish that the text is accurate.

## Serve quality beside Scalar

Merge `qualityRoutes` with the API's HTTP router in development. GET `/docs/quality` serves HTML and GET `/docs/quality.json` returns the cached snapshot. POST to refresh. On inspection failure the routes return 503 and keep the last successful report if available. Check the snapshot state before trusting cached data. An inspected policy failure still returns 200.

Keep these routes private. The layer provides no authentication. Leave it unmounted in production unless access is explicitly controlled. Store exported documents securely because examples can contain sensitive data.

## Compare versions

Pass a reviewed OpenAPI 3.1 baseline and the candidate document to `HttpApiSpectral.compare(baseline, document)` and run the returned Effect. Inspect `passed` and `changes`. Invalid or unsupported shapes can fail with `SchemaError`.

To add the read-only compatibility dashboard, pass `HttpApiSpectral.layer(api, { compatibility: { baseline } })` a trusted, parsed baseline. GET `/docs/quality/compatibility` compares it with the live HttpApi. Append `.json` for the raw comparison before any release exceptions. Optionally set `compatibility.previews` to an array of `{ label, document }` and select a preview with `?preview=1` for the first entry. A valid result returns 200 even when blocked. Invalid snapshots return 503. Results are cached per candidate until the layer is rebuilt. Keep this view private and verify baseline provenance in the host.

The checker covers operation removals, mandatory inputs, lost response guarantees, local schema references and structural changes to allOf, anyOf and oneOf. It does not fetch remote references, prove schema equivalence or validate all OpenAPI semantics. Review findings against actual clients before enforcing them.

## Licence

[MIT](LICENSE) · Copyright © 2026 Alan P Currie.
