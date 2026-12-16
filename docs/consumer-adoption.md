# Bring Triangle of Trust evidence to an Effect HTTP service

Start with one measured response. The [Ping example](../apps/triangle-example/src/service.ts)
mounts `GET /ping` and `GET /openapi.json` on the service. Only the development
layer adds the quality dashboard.

## Try it here

```sh
bun install --frozen-lockfile
bun moon run triangle-example:trust-smoke
bun moon run triangle-example:dev
```

Open [the local dashboard](http://127.0.0.1:43990/docs/quality) or
[its JSON snapshot](http://127.0.0.1:43990/docs/quality.json). Verify shows
one passing observation. Specify, Attack and Mutate show **No evidence**.
The dashboard displays evidence supplied by the app. Refresh reads the
file again. It never runs a test command.

## Start in a separate project

Use the [private candidate](release.md). From this checkout run
`(cd packages/effect-spectral && bun pm pack --filename ./opsydyn-effect-spectral.tgz)`. Copy the resulting tarball
to an empty directory. In that directory with Bun 1.4.4 and Node 24.15.0 run

```sh
printf '%s\n' '{"name":"orders","private":true,"type":"module","scripts":{"trust:collect":"bun src/collect.ts","trust:smoke":"bun src/smoke.ts"}}' >package.json
bun add --exact effect@4.2.1 @effect/platform-bun@4.2.1 ./opsydyn-effect-spectral.tgz
bun add --dev --exact @moonrepo/cli@2.6.10 @types/bun@1.4.5 typescript@7.0.2
kit=node_modules/@opsydyn/effect-spectral/dist/consumer
cp -R "$kit/src" "$kit/profile.json" "$kit/services.json" .
mkdir -p .moon/tasks
cp "$kit/triangle.yml" .moon/tasks/
printf 'projects:\n  sources:\n    orders: "."\nvcs:\n  defaultBranch: main\n' >.moon/workspace.yml
printf 'id: orders\ntags: ["triangle-consumer"]\n' >moon.yml
bun moon run orders:trust-smoke orders:trust-gate
bun moon run orders:trust-registry
bun src/server.ts
```

For an existing workspace keep your own sources and Moon configuration.
Copy [the inherited tasks](../.moon/tasks/triangle.yml) once, add the tag to the
chosen project, and implement the two package scripts in that project. Adapt
[the collector](../apps/triangle-example/src/collect.ts) to your API, handler
layer, group, endpoint and expected status. Update the [smoke assertions](../apps/triangle-example/src/smoke.ts)
to check your subject and outcome. Keep reports out of source control.

| Moon task      | Behaviour                                                                     |
| -------------- | ----------------------------------------------------------------------------- |
| trust-schema   | Print the structural schema. Use the CLI directly for clean JSON output.      |
| trust-validate | Validate an existing reports/triangle.json without overwriting it.            |
| trust-collect  | Run trust:collect in the project directory.                                   |
| trust-check    | Collect, then validate if collection succeeded.                               |
| trust-gate     | Collect, validate and apply profile.json to reports/triangle.json.            |
| trust-registry | Read services.json and evaluate all existing reports without collecting them. |
| trust-smoke    | Run trust-check followed by trust:smoke.                                      |

All seven tasks are uncached. In CI archive the report even on a failed check.
Use a clean output directory per run to prevent accidental reuse of old files.

## Produce v1 evidence

```json
{
  "version": 1,
  "triangle": { "subject": "Ping", "revision": "unknown", "recordedAt": "2026-12-16T10:00:00Z" },
  "checks": [
    {
      "name": "GET /ping",
      "discipline": "verify",
      "source": "In-process HTTP",
      "recordedAt": "2026-12-16T10:00:00Z",
      "outcome": "passed"
    }
  ]
}
```

- Use a full lowercase Git SHA or `unknown`. The example takes `GITHUB_SHA`
  when present. Consumers must independently verify the checked-out revision.
  Supplied check provenance and mutation bindings must match the envelope.
- Supply up to 100 observations across `specify`, `verify` and `attack`.
  Passed and skipped checks can include a note. Failed and detected checks
  require a trace with a reason and events. Include replay seeds or commands
  and lifecycle counts when measured. Redact all data before writing.
- Optional `mutation` names the tool and version, separates caught and missed
  from inconclusive counts and lists up to 20 survivors and 20 files.
  Missing results stay visible as gaps. There is no aggregate score.
- Use the exported `TriangleEvidence` type and `HttpApiSpectral.TriangleEvidence`
  schema. The portable record is a subset of the dashboard input. Existing
  workspace trust reports with PR comparisons use their existing adapter.

```sh
bun run effect-spectral evidence-schema >triangle-v1.schema.json
bun run effect-spectral evidence reports/triangle.json
```

The bundled draft 2020-12 JSON Schema describes structure. The Effect decoder
and CLI also enforce semantic constraints such as valid calendar dates, covered
counts within totals and consistent revisions. The CLI rejects unknown fields,
returns 2 on invalid input and returns 0 for **valid records including failed
observations**. The example collector writes a redacted trace and fails the
task on a contract mismatch. Static Spectral results remain independent.

Keep the dashboard behind development or access controls. The sample reads
at most 1 MiB and strictly decodes JSON before passing it to the layer.
For independent review, change the expected status to 201 on a disposable
copy. Confirm collection fails, the saved trace reports 200, and validation
still succeeds. See [local qualification](evidence/p13.json).

## Postcodes.io consumer gate

The [Postcodes.io client](https://github.com/opsydyn/postcodesio-effect-client)
uses its own Bun test suite. The P13.1 changes in that checkout provide
`bun run trust:check` and an offline CI step. The client needs no dependency
on the private Effect Spectral tarball or Moon.

The test calls the native lookup handler twice through an in-process router.
An injected fetch implementation serves fixtures. Both status and JSON body
must match the known successful lookup and the typed PostcodeNotFound response.
A separate negative control supplies a different valid postcode with status
200 and requires a failed observation. The control stays out of the report.

The producer writes `reports/triangle.json` before asserting the two outcomes.
A mismatch includes a reason and status events without request or response
bodies. CI supplies `GITHUB_SHA`. Local runs default to `unknown`. The workflow
does not upload evidence.

### Replay against the private package

Use a trusted sibling checkout containing the producer changes with its frozen
dependencies installed. From Effect Spectral run

```sh
bun moon run root:qualify-postcodes-evidence
```

Set `POSTCODES_ROOT` to an absolute checkout path for another location. This
uncached task runs the sibling's test script and replaces its local report.
It clears the parent SHA to avoid attributing consumer checks to Effect Spectral.
It then copies the report and API sources to an isolated installation and
checks the CLI, strict schema, dashboard JSON and HTML on Bun and Node.
The static report must equal a direct audit of the same API.

This tests local interoperability. The [historical compatibility findings](postcodes-compatibility.md)
remain a separate release consideration. See [local results](evidence/p13-postcodes.json).

## Compare Postcodes.io revisions

The consumer's `trust:check` also generates 100 identifier and message pairs
using Effect Arbitrary with seed 9457. It checks that missing-resource and
validation errors preserve their fields and that the two public guards
distinguish them. A failed property records its seed and measured run count.
Re-run the consumer command with the same source and harness to replay it.

For a local mutation comparison run the following from Effect Spectral with
both workspaces installed. Use only trusted revisions and checkouts.

```sh
bun moon run root:trust-postcodes
```

The default pair is the consumer's HEAD and its first parent. Pin both
`POSTCODES_BASE` and `POSTCODES_HEAD` to compare specific commits. For a PR
use the exact base and candidate SHAs. Local uncommitted production edits are
excluded. The task archives each revision's src and generated trees, then
runs the same current test files and installed dependencies against both.
The harness digest identifies those test files separately from the two
source revisions. This measures both snapshots under today's contract.

Mutant Café 0.2.0 requires Vitest. A temporary Vitest 5.1.2 project executes
the same property against src/Errors.ts. The native Bun suite remains the
consumer's ordinary CI gate. Mutation comparison is opt-in and local.

The uncached task prints a directory under reports/postcodes. Each side has
the Bun observations, raw mutation outcomes, a SHA-256 binding and a portable
triangle.json. Validate a merged report with the CLI's `evidence` command.
The run's comparison.json records revisions, harness hash, counts and reasons.
Collection or decoding failures can stop the run before comparison.

The comparison requires matching revisions, property seed and mutation tool
version, passed observations, complete mutation execution and conclusive results.
It rejects fewer property runs, fewer conclusive mutants, additional survivors
or unviable cases and any drop in caught fraction. Review survivors by ID in
the full results. A binding checks consistency and cannot authenticate an
untrusted producer. See the [first comparison](evidence/p13-postcodes-trust.json).

## Review the consumer comparison

Run `bun moon run root:trust-postcodes` followed by `bun moon run dev-app:dev`.
Open [Consumer comparison](http://127.0.0.1:43980/docs/quality#consumer).
Use the refresh control after another comparison completes.

![Postcodes.io baseline and candidate with property seed, mutation counts and evidence gaps](screenshots/consumer.png)

Each completed run writes a validated `consumer.json` and atomically replaces
`reports/postcodes/latest.json`, even when a regression blocks the gate. If a
run stops before comparison, the previous completed comparison remains. Check
the recorded time and revisions before relying on it. To inspect an archived
run, set `POSTCODES_REPORT` to its absolute consumer.json path before starting
the app. The development server reads up to 1 MiB. Missing or invalid reports
have their own status and leave the workspace gate and static findings intact.

The panel shows up to 20 survivor IDs per revision. Use the corresponding
results/outcomes.json for the full list. **Replay property and mutations**
reveals the command with both Git revisions pinned. Run it manually from
Effect Spectral with the trusted consumer checkout. The dashboard cannot
execute it. Check the harness digest against the new comparison because the
current test files can change independently of the selected revisions.

The JSON snapshot exposes `runtime.evidence.consumer`. Other integrations can
decode the summary with `HttpApiSpectral.ConsumerComparison` and supply that
optional field on runtime evidence. This first profile supports Postcodes.io
only. It records a comparison under the existing gate rules and does not
change the portable Triangle v1 file format. A passing comparison says
nothing about live Postcodes.io availability or untested application paths.

## Service gates

A profile sets acceptance criteria independently of a producer. Keep it under
review in the consuming repository. Submit each portable Triangle v1 report
separately. The API, CLI and dashboard apply the same evaluator.

```sh
bun moon run triangle-example:trust-gate
bun moon run root:trust-postcodes
bun moon run dev-app:dev
```

The Postcodes.io command needs the trusted sibling checkout described above.
Open [Service gates](http://127.0.0.1:43980/docs/quality#services) and refresh
after collection. Ping works independently when the sibling is absent.

![Service registry showing independent Ping and Postcodes.io results and freshness](screenshots/registry.png)

| Example                                                    | Required evidence                                                      | Policy                                                                                                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [Ping](../apps/triangle-example/profile.json)              | GET /ping passes                                                       | One report. Local revision may be unknown.                                                                  |
| [Postcodes.io](../apps/dev-app/src/postcodes/profile.json) | Both lookup checks pass and the error property runs at least 100 times | Require a baseline, catch at least 90% of conclusive mutations and allow zero percentage points of decline. |

The thresholds are examples. The Postcodes.io comparison also retains its
existing survivor, tool version, seed and workload rules. The Moon task writes
service-gate.json and comparison.json in its run directory and requires both
to pass. The generic gate can pass while the specialised comparison blocks.

### Apply a policy

```sh
bun run effect-spectral service-gate profile.json candidate.json baseline.json
```

Omit the last argument for a single report. Exit 0 means passed, 1 means
blocked, and 2 indicates invalid input or execution failure. The separate
`evidence` command still accepts a valid report of a failed check.

- Match checks by discipline and exact name. Every requirement must pass.
  A failed observation, duplicated identity, subject mismatch or unmet run
  minimum blocks the service. A detected fault alone cannot satisfy a required pass.
- When supplied, a baseline must have the same subject, a different known
  revision and unique checks. Previously passing checks must still pass.
  To prevent omission of the baseline, set `requireBaseline` to true.
- Configure `mutation.minimumPercent` and `mutation.maximumDrop` together.
  Both accept whole numbers from 0 through 100. Compare fractions before
  rounding. Require clean revision bindings and conclusive results, with no
  timeouts, unreliable outcomes, untested cases or budget skips. Unviable
  mutations stay outside the denominator. Verify scope, Git SHAs and raw
  digests in the producer. The generic evaluator checks supplied data only.

### Supply service evidence directly

For a custom adapter, strictly
decode a reviewed profile using `HttpApiSpectral.ServiceProfile`. Decode each
report with `HttpApiSpectral.TriangleEvidence` and map absent or malformed
reports to `"missing"` or `"invalid"` before assembling the runtime envelope.
Provide `services: [{ profile, candidate, baseline }]` with up to 20 unique
lowercase IDs. Omit baseline when unused. Each profile requires a nonempty
list of at most 100 unique requirements. Malformed profiles and duplicate
service IDs invalidate the envelope.

Read decisions from `runtime.serviceGates` in the dashboard JSON. The demo
reads `PING_REPORT` and `POSTCODES_PAIR` with a 1 MiB limit per file. They
default to the Ping report and reports/postcodes/pair.json. For archived
runs select pair.json and consumer.json from the same run via POSTCODES_PAIR
and POSTCODES_REPORT respectively. Check displayed revisions and timestamps.
A failed collection may leave earlier evidence on disk.

## Discover services from a registry

The development app reads [services.json](../services.json) on first inspection
and on **Re-run**. Edit that manifest to add or remove services without changing
TypeScript. GET requests reuse the cached assessment. To select another manifest,
set `SERVICE_REGISTRY` to its absolute path before starting the development app.

For example, save this as services.json in a directory that also contains
the listed profiles and reports.

```json
{
  "version": 1,
  "services": [
    {
      "id": "orders",
      "profile": "orders/profile.json",
      "report": "orders/triangle.json",
      "maxAgeHours": 24
    },
    {
      "id": "catalog",
      "profile": "catalog/profile.json",
      "pair": "catalog/pair.json",
      "maxAgeHours": 168
    }
  ]
}
```

- Use up to 20 unique service IDs. Each must match its profile. Choose either
  a single portable report or a pair containing `baseline` and `candidate`.
- Paths refer to JSON files beneath the manifest directory. Absolute paths,
  parent traversal, remote URLs and commands are invalid. The reader checks
  resolved paths, regular file type and a 1 MiB limit per file. Use a trusted
  directory. Existing `PING_REPORT` and `POSTCODES_PAIR` environment overrides
  remain trusted exceptions for those two IDs. Unset them to use manifest paths.
- A missing or invalid manifest affects the registry section. Unreadable or
  mismatched profiles are listed by ID in `runtime.evidence.registry.invalidProfiles`.
  An unreadable report blocks its own service. The reader never runs collectors.
- The private package includes [the Bun reader](../apps/dev-app/src/trust/registry.ts)
  at `dist/consumer/registry.ts`. Copy it into your app and spread the result
  of `yield* readRegistry("services.json")` into its runtime evidence envelope.
  For other hosts use `HttpApiSpectral.ServiceRegistry` with strict decoding
  and supply a reader for your own storage.

### Interpret freshness and filters

Use **Service** and **Service state** together or independently. For example,
[review stale evidence](http://127.0.0.1:43980/docs/quality?state=Stale#services).
Applying and clearing service filters preserve the findings search. The JSON
endpoint always includes every evaluated service.

The reader uses a 24-hour default. Configure 1–8760 whole hours per service.
At `runtime.assessedAt`, the oldest candidate report, check or mutation timestamp
determines freshness. A timestamp exactly at the limit is stale. Any future
candidate timestamp takes precedence. Missing and invalid candidates show
unavailable. Baseline age is excluded because it describes historical evidence.
Refresh before making a decision using an older snapshot.

The dashboard returns `freshness` and `maxAgeHours` on each entry in
`runtime.serviceGates`. By default age is informational. When a registry entry sets
`requireFresh` to true, stale and future evidence block the registry and
dashboards show the same reason. The standalone service-gate command reads
only a profile and reports, so it has no registry age policy.

## Enforce the registry in CI

Check existing evidence from a consumer with the private package installed.

```sh
bun run effect-spectral registry-gate services.json
```

The CLI reads local files with Effect FileSystem and Path. It does not
execute producers or read dashboard environment overrides. Use the same
manifest and files for the dashboard and CLI. Review the manifest separately
from submitted evidence. Explicitly select the correct Git revisions and
verify mutation digests in the producer.

Set `"requireFresh": true` alongside `"maxAgeHours": 24` for a service that
must provide current evidence. This is the [starter policy](../apps/triangle-example/services.json).
A missing or malformed report always blocks its service. An unusable profile
counts as blocked and appears in `invalidProfiles`. An empty registry fails
closed. All valid entries are assessed at a single time, in manifest order.

| Exit | Meaning                                                               | Output                |
| ---- | --------------------------------------------------------------------- | --------------------- |
| 0    | Every service passed                                                  | Version 1 JSON report |
| 1    | A gate blocked, a profile was unusable or no services were registered | Version 1 JSON report |
| 2    | Unreadable or invalid registry, invocation or execution error         | Diagnostic on stderr  |

Use `summary` for totals and `services` for the individual decisions. Each
service records its revisions, age policy, freshness, reasons, checks that
stopped passing and before/after mutation counts. Counts exclude invalid
profiles from the service detail list but include them in the blocked total.
No aggregate trust score is calculated.

### Run in this checkout

```sh
bun moon run triangle-example:trust-gate
bun moon run root:trust-postcodes
bun moon run root:registry-gate
```

The final task evaluates [services.json](../services.json) without regenerating
evidence. It saves pass and block results to `reports/registry.json`. Exit 2
leaves any previous report untouched. Always check the exit status and the
assessment time. The full local registry uses advisory freshness by default.

The normal workspace CI path runs `triangle-example:trust-registry` after
collecting Ping through Moon. It uses the starter registry so a clean checkout
does not depend on a sibling repository. Postcodes.io is checked by the full
local registry. To enforce all services on a shared runner, provision their
reviewed profiles and collected reports first and point the CLI at that
registry. Keep the gate uncached, preserve its exit code and retain blocked
reports for diagnosis.

For the library API, provide Effect FileSystem and Path, call
`HttpApiSpectral.readRegistry(file)` and pass the result to
`HttpApiSpectral.evaluateRegistry`. A malformed manifest yields a typed
validation failure. A valid registry with policy failures yields a report
with `passed` set to false.

## Verify registry integrity

Keep the manifest, profiles and reports together as one immutable bundle.
Collect from the intended checkout with a full 40 or 64 character lowercase
Git revision for every candidate and baseline. The Ping example reads
`GITHUB_SHA`. Local reports marked `unknown` still work with `registry-gate`.

```sh
bun run effect-spectral registry-snapshot services.json > proposed.json
# In a separate verification job, restore the original bundle and reviewed pins.
bun run effect-spectral registry-verify services.json approved.json previous.json > verification.json
```

1. Review the proposed service IDs and revisions against producer records.
   Compare the manifest and profile policies and inspect the gate reasons with
   `registry-gate`. Protect the accepted snapshot independently from the bundle.
2. Verify the original files against that copy. SHA-256 covers the exact bytes
   decoded by the bounded reader, including whitespace. A pair has a single
   digest covering both reports. Recollecting changes timestamps and requires
   fresh review. The verification clock still enforces current freshness.
3. Optionally supply the previous run's snapshot for history. Select it from
   protected storage in the intended order. The CLI compares service outcomes
   by ID and reports added, removed, unchanged, regressed and recovered services
   with before and after candidate revisions. Unchanged describes pass or block
   status only. Use paired evidence for individual lost checks and mutation
   changes. Retain blocked snapshots for recovery comparisons.

Both commands return 0 on success and 1 with JSON for a gate block.
Verification also blocks on changed pins or removal from history. Exit 2
means unusable inputs, including empty registries, missing files, malformed
pins and unknown revisions. Never promote a failed job's output automatically.
No signatures, Git ancestry checks or producer authentication are implied.
This opt-in check is separate from the default CI gate.
