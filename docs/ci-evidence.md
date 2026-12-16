# P11.3 · Triangle of Trust in CI

Run `bun install --frozen-lockfile` and install the pinned Playwright Chromium headless shell from `apps/dev-app`. From the workspace root run `bun run trust`. It runs the uncached workspace checks, then Mutant Café if checks succeed, then evaluates the available evidence. A failed gate exits nonzero. Open `reports/trust/summary.md` and inspect `reports/trust/triangle.json` for the reasons. A local dirty run can pass for development. Only clean CI runs qualify as main baselines.

## Compare a pull request

The [workspace workflow](../.github/workflows/check.yml) evaluates the checked-out GitHub merge revision for PRs. For a PR targeting main it queries successful runs of this workflow for the event’s exact base SHA. The selector accepts only main pushes and manual runs from the same repository. It [downloads the selected run’s artifact](https://github.com/actions/download-artifact) with read-only Actions access. A missing, expired, invalid or mismatched baseline blocks comparison. Other branches and push runs use the absolute gates alone.

Bootstrap by running the workflow on main at the required commit. If the base run is still in progress, wait for success and rerun the PR job. If a report has expired, dispatch on main at that revision or update the PR base to a revision with evidence. Review workflow, policy and threshold edits alongside code. A workflow change on the PR can alter the checks. Require human review before making this a required branch check.

To rehearse locally, extract the trusted main artifact to `reports/main/` and run `TRUST_BASE=<full-base-sha> bun run trust` with the actual SHA substituted. Inspect `comparison.expected`, `comparison.actual` and `gate.reasons`. Resolve a changed mutation scope or runner version through a reviewed baseline migration.

## Read version 1

- **Specify** records property campaign names, seeds, requested run counts, status and model test totals. The runtime section includes lifecycle counts, tool versions, traces and replay metadata when available. [Replay saved counterexamples](runtime-dashboard.md#replay-counterexamples) with the model task.
- **Verify** records Vitest examples and both Playwright suites. Skips, flaky browser results, missing or empty suites and failed checks block the gate.
- **Attack** requires 24 [Tear schedules](dashboard-simulation.md) and replay checks. The report includes seeds, scheduler choices and observed snapshots. [Nightly Bombadil summaries](dashboard-simulation.md#review-nightly-evidence) are imported independently. Browser outcomes do not count toward the PR gate.
- **Mutate** records the tool version, two target files, outcome counts, up to twenty survivor IDs, elapsed seconds and Git binding. The denominator includes caught and missed mutants. Review unviable cases and unmutated locations separately. Timeout, unreliable, untested or budget-skipped outcomes block the gate. Use `bun moon run root:trust-mutation` to rerun this scope.

[Policy](../qualification/trust-policy.json) requires at least 90% caught among conclusive outcomes. Against main, any decrease in this ratio or in a model’s state, transition or transition-pair coverage blocks the PR. These limits use percentage points and exact ratios before display rounding. A missing or duplicated baseline model also blocks. Counts cannot identify a changed transition hidden by an unchanged ratio. There is no overall trust score.

## Publication boundary

[Artifact upload](https://github.com/actions/upload-artifact) retains just the JSON and summary for 30 days, including blocked reports when aggregation succeeds. The job summary shows the verdict. Package qualification runs separately and must succeed for a usable main run. Setup failures or a failed build can prevent aggregation.

Raw JSON, execution logs, browser traces and mutation diagnostics stay in the working directory. Treat test names, model events and replay data as public to artifact readers. Use synthetic fixtures. The mutation task records Git HEAD and workspace state around the run and checks SHA-256 over the outcomes before import. This detects mixed files. It cannot authenticate an author or detect every concurrent edit. Use an isolated checkout per run.

## Review in the dashboard

Run `bun run trust` and then `bun moon run dev-app:dev`. Open [API quality](http://127.0.0.1:43980/docs/quality). The **Triangle of Trust** region reads the last consolidated workspace run. To review a downloaded PR artifact, set `TRUST_REPORT` to the absolute path of its `triangle.json` when starting the dev app. Use **Re-run** after replacing the file. That button refreshes the shared snapshot without starting any test processes.

![Local Triangle of Trust run in the dashboard](screenshots/trust.png)

Check the recorded revision, workspace state and timestamp first. **Same revision** compares commits only. A dirty tree can differ. Runtime contracts can be newer because starting the app runs model tests. The recorded gate and the documentation policy have independent verdicts.

For a PR, the left side of each change is main and the right side is the reviewed run. A decrease from 25/25 to 24/25 transitions loses four percentage points. Even a mutation result above the absolute minimum can regress against main. If comparison evidence is missing or mismatched, restore the exact main artifact before drawing conclusions.

Use Tab and Enter to reveal a replay command. Select the command and run it from the workspace root in the matching checkout. Model replay shows recorded counts, traces and seeds. The model task reuses [saved counterexamples](runtime-dashboard.md#replay-counterexamples) present in that checkout. Property replay reruns the suite with its configured seeds. Mutation replay runs the two-file scope. Compare the displayed IDs against the new outcomes. The pinned Mutant Café CLI has no single-ID selection flag. Individual tasks leave the consolidated report unchanged. Use **Replay workspace** to regenerate it, restoring the baseline under `reports/main/` first for a PR.

The dev app reads at most 1 MiB. The JSON snapshot exposes the bounded display fields under `runtime.evidence.trust`. The layer never executes artifact commands. Missing and malformed artifacts have separate messages. A runtime source failure can retain a previous snapshot with a warning. Consumers that omit trust evidence have no extra region.
