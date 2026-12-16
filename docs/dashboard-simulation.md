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

The workspace pins [Bombadil 0.8.1](https://github.com/antithesishq/bombadil/releases/tag/v0.8.1) in the dev app. Use `bun install --frozen-lockfile` with Chrome available. The [custom specification](../apps/dev-app/test/explore/dashboard.ts) runs in a fresh managed browser. Use synthetic data only. Local traces contain screenshots and the working directory includes rendered HTML.

```sh
bun moon run dev-app:test-explore
bun moon run dev-app:test-explore-control
```

Each uncached invocation starts a loopback dev app on port 43989, restricts exploration to the quality path prefix and stops its own server. Run these tasks sequentially. A normal eight-second session must finish without a violation and log both a refresh action and confirmation of a higher run number. A missing confirmation is incomplete evidence. The two-second progress bound is a local test assumption. Slow machines can exceed it.

The specification checks for an enabled Re-run button, a run number and a runtime panel. It samples dashboard links and initiates one refresh. A [bounded temporal property](https://antithesishq.github.io/bombadil/browser/3.4.1-properties.html) requires the displayed attempt to advance. The control cancels the submit event in the disposable browser and leaves the old run visible. It exercises a stalled UI, without hanging the browser thread or introducing a server fault mode.

## Replay a browser failure

The runner prints a unique directory under `reports/`. Replace RUN below with the generated suffix. The workspace-installed executable is under `apps/dev-app/node_modules/.bin/`.

```sh
BOMBADIL_TRACE="$PWD/reports/explore.RUN/trace.bin" bun moon run dev-app:test-explore
BOMBADIL_TRACE="$PWD/reports/explore.RUN/reduced.bin" bun moon run dev-app:test-explore-control
```

Use the first command for normal traces and the second for injected controls. A reproduced violation returns a failing exit on direct replay. The control task without a trace succeeds only after detecting and reproducing the expected violation. Replays and injected controls never replace the normal exploration summary.

The wrapper attempts [experimental shrinking](https://antithesishq.github.io/bombadil/browser/4.2-shrinking-violations.html) on violations with a 50-second budget. It retains the original trace. Only a new browser replay that reports the same property fills the replay action count. A shorter trace is not guaranteed. Keep the same checkout, inputs and browser for reproduction. Inspect a trace locally with `apps/dev-app/node_modules/.bin/bombadil browser inspect PATH`.

## Review nightly evidence

[Dashboard exploration](../.github/workflows/explore.yml) is scheduled for 03:17 UTC and supports manual dispatch. It has no pull-request trigger. It publishes only `exploration.json` for 14 days when the runner produces a summary. Raw traces, logs, screenshots and HTML remain on the runner and disappear when a hosted runner is discarded. To investigate a hosted failure, rerun locally and retain the new trace.

Extract the artifact and set `EXPLORATION_REPORT` to the absolute path of the JSON when starting `bun moon run dev-app:dev`. The default file is `reports/exploration.json` from the local trial. Replace the file and use **Re-run** to refresh the shared snapshot. The **Browser exploration** region shows the source, verdict, action counts, timestamp and revision independently of PR policy. Missing files hide the region. Malformed data displays a warning. The JSON view uses `runtime.evidence.exploration`.

![Local exploration summary](screenshots/exploration.png)

[Local evidence](evidence/p12-exploration.json) covers the positive run, injected failure, reduction and confirmation. Hosted scheduling and artifact transfer remain unverified.
