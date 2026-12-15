# P11 · Runtime contracts in the quality dashboard

Run `bun moon run dev-app:dev` and open [Runtime contracts](http://127.0.0.1:43980/docs/quality#runtime). The panel appears between documentation coverage and findings. Search and category filters apply only to Spectral findings.

![Runtime panel showing handler, lifecycle coverage and the recorded reversed close initiator trace](screenshots/runtime.png)

[View the 320px layout](screenshots/runtime-mobile.png)

## Read the evidence

- **GET /tracks** calls the Record Library handler in process and verifies the actual response on the first inspection and each re-run. The timestamp belongs to this check.
- **WebSocket lifecycle** shows the archived Effect Spectral XState v6 run. Choose **Replay** to see the model command, seed and run count. The coverage denominators refer to the verifier model. They do not measure the Record Library.
- **Reversed close initiator** is a deliberately injected fault from the [P10 experiment](evidence/p10-conversation.json). **Trace and replay** shows the failing sequence, the expected and observed states and the reproduction tokens. A detected control demonstrates that the model caught that fault. It is separate from a failing application check.

The links work with Enter and fragment navigation. **Back to runtime contracts** closes the expanded section and preserves the search. Trace fragments use row positions within the current report. Commands and tokens are displayed as text. Review them before replaying anything locally.

## Supply a report

The [installed example](../packages/effect-spectral/README.md#add-runtime-evidence) shows the simplest fixed report. For a changing source, provide a lazy Effect. Keep file access, network policy and credential handling in the host application. The [demo adapter](../apps/dev-app/src/runtime.ts) combines a new handler observation with the archived model artifact.

```ts
const runtimeEvidence = Effect.tryPromise(() => Bun.file("./reports/runtime.json").json())
const routes = HttpApiSpectral.layer(api, { runtimeEvidence })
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

The [layer-scoped cache](adr/0002-serve-quality.md) loads static and runtime evidence concurrently once per run. HTML and JSON share that result. Re-run starts a new inspection and reloads the configured source. It does not regenerate the archived model or execute replay commands. Omit `runtimeEvidence` to keep the original JSON and HTML.

| JSON field                          | How to interpret it                                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `state`, `report.passed`            | Static inspection availability and documentation policy. HTTP 503 still indicates a static inspection failure.              |
| `runtime.state`                     | `ready` for a valid report, `invalid` for rejected input, `unavailable` for a failed or timed-out source.                   |
| `runtime.evidence`                  | Latest valid input or null if none has loaded. A failed refresh labels previous evidence as stale. An empty list clears it. |
| `runtime.evidence.checks[].outcome` | Individual check result. A ready source can contain failures.                                                               |

The source gets a five-second Effect timeout. Use interruptible effects and bound source sizes before decoding. A synchronous callback can block the process. The dashboard escapes HTML and omits source exceptions. Keep diagnostics private. The demo leaves the layer unmounted in production.

Run `bun run check` and `bun moon run root:qualify-parity`. See the [local evidence](evidence/p11-dashboard.json) for browser checks, the installed example and mutation replay.
