# P12 · Dashboard fault injection and exploration

## Run a deterministic campaign

Use `bun install --frozen-lockfile`, then `bun moon run effect-spectral:test-simulation`. This uncached task runs 24 Vitest cases. Each generates a schedule and repeats it with the actual recorded choices. Run `bun run trust` to include the campaign and regenerate the consolidated report. The **Replay simulation** link in the dashboard shows seeds, failure events and snapshots.

The [Tear](https://github.com/anomalyco/tear) 0.3.1 Effect host works with Effect 4.2.1 and Vitest 5.1.2 here. The campaign uses the TypeScript scheduler directly. No external simulation process runs. The local trial with a 16-operation yield budget produced no contested choices in the initial scenario. The checked-in campaign yields every three operations and explicitly yields both waiters. Each seed must encounter contention. The gate checks all seeds from 1201 through 1224, successful assertions, interruption, stable recovery, retention, three loads and at least two different choice sequences. [Observed results](evidence/p12.json)

The [scenario](../packages/effect-spectral/test/simulation/trial.ts) calls the real layer cache. A synthetic inspection and evidence source make the fault timing controllable. Virtual time advances while runnable fibers are idle.

1. Read a good report and start a refresh.
2. Join with one reader and another refresh. Interrupt the initiating client.
3. Fail the inspection after ten virtual milliseconds. Delay evidence past the five-second timeout. Both remaining clients should receive the same failed attempt and retain the original report and evidence.
4. Check that reading the failed attempt does not retry. Refresh explicitly and read again after the original evidence deadline. The recovered snapshot must still be current.

A separate [HTTP integration test](../packages/effect-spectral/test/examples/overlap.test.ts) holds a refresh open while an HTML request and eight JSON requests arrive through the in-process router. Invalid evidence must leave documentation available and load only once. The scheduler trial does not model TCP delivery, OS timing or arbitrary external promises.

## Reproduce a failure

Use the exact checkout and locked dependencies. From the workspace root run the following for seed 1201.

```sh
cd packages/effect-spectral
bun run vitest run test/simulation -t 'seed 1201'
```

The Moon task writes `reports/inputs/simulation.json`. In `reports/trust/triangle.json`, inspect `attack.traces` for seed, ordered scenario events, scheduler picks, observations and assertion status. The snapshot convention is `state/attempt/report-generation/runtime-state`. The fixture uses the synthetic group total as a generation marker. The public dashboard projection omits raw choices. Preserve the report before rerunning. A failure before the scenario returns can leave only the failing test name and seed in the Vitest output.

In an isolated copy, a deliberate fault kept the previous documentation report after a successful retry. Seed 1201 returned `ready/3/1/ready` instead of `ready/3/3/ready`. Two independent failing runs produced the same trace hash. The assertion and the actual choices are retained in [the campaign evidence](evidence/p12.json). The working tree contains the correct cache.

## Explore the UI separately

Use the matching [Bombadil 0.8.1 release](https://github.com/antithesishq/bombadil/releases/tag/v0.8.1) on PATH and a supported Chrome installation. Verify the release digest before execution. This trial used the macOS arm64 binary and a managed headless browser. Use synthetic data only. Browser traces contain screenshots and the local directory includes rendered HTML.

```sh
bun moon run dev-app:test-explore
BOMBADIL_TRACE="$PWD/reports/explore.RUN/trace.bin" bun moon run dev-app:test-explore
```

Substitute the directory printed by the first run. Each invocation starts a new loopback dev app on port 43989, restricts exploration to the quality path prefix, writes a separate ignored trace directory and stops its own server. The default exploration limit is eight seconds. Reproduction follows the trace and can diverge when UI state, app versions or layout change. Keep the same reports and checkout for reproduction.

The default specification exercised search, tabs, replay links and refresh. The recorded session reproduced locally. This supports a separate exploratory trial. It does not establish a liveness guarantee. Before scheduling nightly runs, add an explicit property for a refresh that never returns and demonstrate detection against a controlled fault. Keep screenshots and raw logs outside published artifacts.
