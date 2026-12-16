# Adopt a publication policy

For deployed APIs, see the [server preset and comparison](server-policy.md).

Existing callers keep the three recommended warnings. The default threshold is `error`, so warnings can coexist with a passing report. Update strict JSON consumers and stored fixtures to accept `policy`, `passed`, `coverage` and each finding's `recommendation`. The [coverage counts](../README.md#read-coverage-and-recommendations) always cover the full contract.

## Roll out one rule at a time

1. Run `lint(api)` and review the generated pointers with the API owner.
2. Enable new checks as warnings. Promote individual rules to errors once the team agrees on the fixes.
3. Use `strict` for publication for the six documentation requirements and [Problem Details checks](problem-details.md). Keep the same options on the quality layer to preview CI results locally.

| Rule                        | Recommended | Strict | Effect change                                                  |
| --------------------------- | ----------- | ------ | -------------------------------------------------------------- |
| `info-description`          | warn        | error  | Annotate the API with `OpenApi.Description`                    |
| `operation-description`     | warn        | error  | Set `OpenApi.Description` on the endpoint                      |
| `effect-operation-summary`  | warn        | error  | Set `OpenApi.Summary` on the endpoint                          |
| `effect-group-description`  | off         | error  | Set `OpenApi.Description` on the group                         |
| `effect-schema-description` | off         | error  | Add a description to the named schema                          |
| `effect-error-description`  | off         | error  | Describe the error schema for each numeric 4xx or 5xx response |

The seven RFC 9457 rules are off under recommended. Strict adds one warning for adoption and six error checks for declared problem responses. [Rule list, migration and limitations](problem-details.md). Strict consumers that block on warnings or expect zero findings should review this before updating.

See the [documented Effect fixture](../apps/dev-app/test/cli/clean.ts) for all six annotations. Inspect the generated text as part of review. A name can satisfy a presence check without explaining the response.

```ts
const policy = {
  preset: "recommended",
  rules: { "effect-group-description": "warn", "effect-operation-summary": "error" },
} as const;
const { document, report } = await Effect.runPromise(HttpApiSpectral.audit(api, policy));
const quality = HttpApiSpectral.layer(api, policy);
```

Overrides win over the preset. Severity descends from `error` through `warn`, `info` and `hint`. Use `off` to omit a rule. Set `failOn` to the least severe finding that blocks publication or `never` to collect findings only. Unknown keys and invalid values fail policy validation. The options accept data for built-in rules only.

For team-specific checks, provide [operation rules](../packages/effect-spectral/README.md#trusted-operation-rules) to the same audit program and dashboard. Call `HttpApiSpectral.rulesLayer(...rules)` once. Multiple providers for the same key can replace one another. Store the reviewed rule source with your application. Run your CI check in that application process since the standalone CLI cannot reproduce injected rules.

Treat `CustomRuleError` as an inspection failure. Its reasons are `invalid`, `collision`, `failed`, `output` and `timeout`. Log only the rule ID and reason in shared logs. A rule that returns a message produces an ordinary finding. Keep messages and recommendations safe for the dashboard. On refresh failure the dashboard returns 503 with its last successful report, if available.

Use `audit` to capture the inspected document and report together, `lint` for the report alone and `check` for typed threshold failure. A policy failure still returns HTTP 200 after successful inspection. Check the snapshot state before using a cached report. The quality endpoints omit the document.

## Export from CI

If you already have a generated OpenAPI 3.1 file, use the [standalone CLI](../packages/effect-spectral/README.md#standalone-cli) to inspect it without loading any application code. Run `./node_modules/.bin/effect-spectral lint openapi.json policy.json > quality.json` with a JSON policy. Omit the policy file for strict checks. Use the reference writer below to generate both files from an HttpApi.

The [reference writer](../apps/dev-app/src/cli/main.ts) runs in Bun. To adapt it, import your own API in [the entry point](../apps/dev-app/src/audit.ts). Give each run a fresh trusted directory. Snapshots can include sensitive examples. Keep both files private.

```sh
bun moon run effect-spectral:build
cd apps/dev-app
bun src/audit.ts reports/preview '{"preset":"recommended","rules":{"effect-group-description":"warn"}}'
```

Omitting the JSON argument selects strict in this writer. An explicit empty object uses the library default. Use the Bun process status directly for CI branching.

| Exit | Meaning                                                         | Reproduce from apps/dev-app               |
| ---- | --------------------------------------------------------------- | ----------------------------------------- |
| 0    | Passed                                                          | `bun test/cli/clean.ts reports/clean`     |
| 1    | Inspected successfully with blocking findings                   | `bun src/audit.ts reports/strict`         |
| 2    | Invalid configuration, generation, inspection or output failure | `bun test/cli/invalid.ts reports/invalid` |

On 0 or 1, read `openapi.json` and `quality.json`. The latter contains the report without the HTTP snapshot envelope. Writes are sequential. Discard the directory on 2 because a partial or previous file can remain. From the root, `bun moon run dev-app:audit` deliberately exits 1 for the incomplete demo. The normal check runs isolated process tests for all three outcomes.

## Bruno feasibility

An isolated Bun trial with `@usebruno/converters@0.18.1` ran `brunoToOpenCollection(await openApiToBruno(document))` twice per snapshot. Both runs produced identical OpenCollection 1.0.0 JSON per fixture. The catalog folder contained GET requests for tracks, artists and albums. The clean fixture preserved GET /items and its description. URLs used `{{baseUrl}}`.

Keep conversion optional and downstream of the snapshot. No converter dependency ships with the library. Before adopting it, configure the base URL and verify actual imports, authentication, path parameters and request bodies in Bruno.

## Reproduce local timings

After building, run this from apps/dev-app. Each preset gets five warmups and 50 sequential audits of the three-operation contract. Values are median and nearest-rank p95 milliseconds. They exclude startup, file output and HTTP. Use [the recorded run](evidence/p3-policy.json) as a local reference only.

```sh
bun -e '
import { api } from "./src/api.ts"
import { HttpApiSpectral } from "@opsydyn/effect-spectral"
import { Effect } from "effect"
for (const preset of ["recommended", "strict"]) {
  const run = () => Effect.runPromise(HttpApiSpectral.audit(api, { preset }))
  for (let i = 0; i < 5; i++) await run()
  const ms = []
  for (let i = 0; i < 50; i++) {
    const start = performance.now()
    await run()
    ms.push(performance.now() - start)
  }
  ms.sort((a, b) => a - b)
  console.log(preset, (ms[24] + ms[25]) / 2, ms[47])
}'
```
