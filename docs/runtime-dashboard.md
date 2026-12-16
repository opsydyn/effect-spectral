# P11 · Runtime contracts in the quality dashboard

Run `bun moon run dev-app:dev` and open [Runtime contracts](http://127.0.0.1:43980/docs/quality#runtime). The panel appears between documentation coverage and findings. Search and category filters apply only to Spectral findings.

![Runtime panel showing handler, model comparison, archived control and mutation scope](screenshots/runtime.png)

[View the 320px layout](screenshots/runtime-mobile.png) · [Inspect previous runs](screenshots/runtime-history.png)

The two failures shown in history are controlled close-initiator replays. The screenshot shows the existing compatibility and shapes mutation report. The [P11.2 verification](evidence/p11-history.json) records a separate focused run.

## Generate model evidence

Run `bun moon run effect-spectral:test-model` from the workspace root. The uncached task runs Vitest with a [workspace reporter](../packages/effect-spectral/reporter/main.ts). Both `dev-app:dev` and `dev-app:test-e2e` depend on it. The reporter validates a version 1 report and atomically replaces the ignored `reports/runtime.json` on test completion. No test dependencies ship with the library.

Each model file contributes a Vitest result with passed, failed and skipped counts. The seeded XState v6 property test records the seed before execution and adds completed runs and measured coverage when available. State nodes exclude the machine root. Denominators include uncovered, unreachable and unknown entries. The edge and replay examples contribute to Vitest counts only. Missing or partial runs are skipped. Failure traces use event names for model counterexamples and failed test names for other failures. They omit raw errors and stacks. An interrupted run or unhandled error marks both checks failed. A hard kill before publication can leave an older artifact in place.

The dashboard shows the Moon target, installed tool versions, shortened Git HEAD and working tree state sampled at publication. The full revision is in JSON. A dirty tree cannot be reproduced from HEAD alone. Git metadata can be unknown. **Fresh** means the report was less than 24 hours old at inspection. **Stale** starts at 24 hours. **Future timestamp** signals clock skew. This is an age check only. The revision comparison is independent of age. A refresh reads the artifact again without running tests.

The demo accepts local files up to 64 KiB. Missing or empty results show a skipped model check. Unreadable, malformed or oversized files trigger the shared source failure warning. Static findings remain available. Inspect the generated report before sharing it.

To exercise recovery locally, run these commands individually and inspect the file after each. The first intentionally sets a one-millisecond timeout and should fail. The second filters out tests. The last restores full evidence.

```sh
bun moon run effect-spectral:test-model -- --testTimeout=1
bun moon run effect-spectral:test-model -- -t "checks generated lifecycle"
bun moon run effect-spectral:test-model
```

## Compare runs

The Moon reporter stores up to five previous model runs, newest first, alongside the latest checks in the same atomic file. A missing or invalid earlier file starts a new history. Keep one writer per workspace. Choose **Previous runs** to open the history. The first run has no baseline. Refresh reads the file without appending a run. The in-process handler and archived control stay outside model history.

Each current check gets an entry in `runtime.review`. The preceding run must have one matching name and Moon task. A passed check can become a new failure or be skipped. A failed check can recover. Coverage comparisons use exact fractions for states, transitions and transition pairs. A smaller fraction triggers a warning, even if the absolute covered count increased. Losing a previously measurable denominator shows unavailable coverage. These are advisory signals. They do not change the Spectral policy or the HTTP status.

The dev app resolves Git HEAD on inspection. **Different revision** can appear alongside **Fresh**. Unknown revisions never count as matches. **Same revision** compares the two commits only. A dirty workspace at recording can contain uncommitted changes. Concurrent writers, repository identity and source tree hashes remain outside this check.

## Replay counterexamples

Run `bun moon run effect-spectral:test-model`. Before each seeded campaign, XState v6 replays the reviewed fixtures in `packages/effect-spectral/test/fixtures/counterexamples/<model>` and local fixtures in `reports/counterexamples/<model>`. A recurring divergence fails the run. A resolved fixture remains available on subsequent runs. New failures save the portable timeline and fast-check replay metadata locally. Review the fixture for sensitive data before promoting it to the test directory. Use trusted local fixtures only.

The [close-initiator regression](../packages/effect-spectral/test/fixtures/counterexamples/conversation/827b1a0506b0.json) reproduces the two events `open → leave`. A temporary driver change sent the close from the server and failed both generation and replay. The corrected driver passes. The dashboard shows the generated seed and path tokens when supplied. Native fixture replay can omit the original path tokens. See [local verification](evidence/p11-history.json).

## Read mutation effectiveness

The [Triangle of Trust panel](ci-evidence.md#review-in-the-dashboard) shows a separate recorded run. Use that panel when reviewing a PR. The runtime panel below the documentation policy reflects the latest available model and mutation files.

Run `bun moon run root:trust-mutation` and refresh. The dev app verifies the SHA-256 in `reports/inputs/binding.json` against `mutants.json` before displaying the recorded revision and workspace state. A mismatched digest makes the evidence unavailable. To generate all suites together see [Triangle of Trust in CI](ci-evidence.md).

Only when the binding file is absent does the dev app read the legacy `packages/effect-spectral/mutants.out/outcomes.json` from `bun moon run effect-spectral:test-mutation-effect`. That report shows an unknown revision. Both readers limit input to 16 MiB and require Mutant Café schema version 2, consistent counts, recognised outcomes and unique mutant IDs. Raw paths and diagnostics stay local.

Effectiveness is caught divided by caught plus missed. Zero conclusive outcomes display N/A. Timeouts, unviable, unreliable, untested, budget-skipped and unmutated counts remain separate. This figure measures the listed scope only.

## Read the evidence

- **GET /tracks** calls the Record Library handler in process and verifies the actual response on the first inspection and each re-run. The timestamp belongs to this check.
- **WebSocket lifecycle** and **Quality cache lifecycle** show the latest generated model report. Choose **Replay** for the command, seed and completed runs. These counts measure the verifier and cache models. The Record Library has its own handler check.
- **Reversed close initiator** is a deliberately injected fault from the [P10 experiment](evidence/p10-conversation.json). **Trace and replay** shows the failing sequence, the expected and observed states and the reproduction tokens. A detected control demonstrates that the model caught that fault. It is separate from a failing application check.

The links work with Enter and fragment navigation. **Back to runtime contracts** closes the expanded section and preserves the search. Trace fragments use row positions within the current report. Commands and tokens are displayed as text. Review them before replaying anything locally.

## Supply a report

The [installed example](../packages/effect-spectral/README.md#add-runtime-evidence) shows the simplest fixed report. For a changing source, provide a lazy Effect. Keep file access, network policy and credential handling in the host application. The [demo adapter](../apps/dev-app/src/runtime.ts) combines a new handler observation with the archived model artifact.

```ts
const runtimeEvidence = Effect.tryPromise(() => Bun.file("./reports/runtime.json").json());
const routes = HttpApiSpectral.layer(api, { runtimeEvidence });
```

Use the exported `RuntimeEvidence` type when producing a report. The layer validates the decoded object with `HttpApiSpectral.RuntimeEvidence` and rejects extra fields, including nested ones. The host must supply safe display labels. Do not include payloads, headers, secrets, stack traces or unreviewed commands in allowed fields.

```json
{
  "version": 1,
  "checks": [
    {
      "name": "Example conversation",
      "source": "Illustrative fixture",
      "recordedAt": "2026-12-15",
      "outcome": "failed",
      "lifecycle": {
        "states": { "covered": 4, "total": 6 },
        "transitions": { "covered": 7, "total": 25 }
      },
      "trace": {
        "reason": "Unexpected closing peer",
        "events": ["open", "leave"],
        "index": 1,
        "expected": "clientClosing",
        "observed": "serverClosing"
      },
      "replay": { "seed": 6455, "path": "22", "replayPath": "BF:B" }
    }
  ]
}
```

Each check has a name, source, UTC date or timestamp and an outcome. Use `passed` or `skipped` with an optional note. Use `failed` or `detected` with a trace containing a reason and ordered event labels. Event index, expected and observed values are optional. The report accepts up to 100 checks, 64 event labels per trace and 256 characters per text field.

Lifecycle counts are optional. Include states and transitions together and add transition pairs when measured. Counts must be non-negative integers and coverage cannot exceed its total. A zero denominator displays N/A. Missing measurements have no progress bar. Replay needs a command or integer seed and can include path, replayPath and runs. There is no combined trust score.

## Refresh and failure behaviour

The [layer-scoped cache](adr/0002-serve-quality.md) loads static and runtime evidence concurrently once per run. HTML and JSON share that result. Re-run starts a new inspection and reloads the configured source. Regeneration belongs to Moon. Replay commands are display-only. Omit `runtimeEvidence` to keep the original JSON and HTML.

| JSON field                          | How to interpret it                                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `state`, `report.passed`            | Static inspection availability and documentation policy. HTTP 503 still indicates a static inspection failure.              |
| `runtime.state`                     | `ready` for a valid report, `invalid` for rejected input, `unavailable` for a failed or timed-out source.                   |
| `runtime.evidence`                  | Latest valid input or null if none has loaded. A failed refresh labels previous evidence as stale. An empty list clears it. |
| `runtime.evidence.checks[].outcome` | Individual check result. A ready source can contain failures.                                                               |

The source gets a five-second Effect timeout. Use interruptible effects and bound source sizes before decoding. A synchronous callback can block the process. The dashboard escapes HTML and omits source exceptions. Keep diagnostics private. The demo leaves the layer unmounted in production.

Run `bun run check` and `bun moon run root:qualify-parity`. See the [local evidence](evidence/p11-dashboard.json) for browser checks, the installed example and mutation replay.
