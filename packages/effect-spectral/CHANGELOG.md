# Changelog

## Unreleased

- Prepare a release candidate for review through GitHub Actions with npm staged publishing and signed build provenance. The earlier RC.1 and RC.2 uploads remain unpublished.

- Add monorepo package metadata and qualify private archives against the package manifest version.

- Pin exact registry artifacts and Git revisions, verify reviewed snapshots and compare service outcomes across runs.

- Evaluate a whole registry with optional freshness enforcement, per-service regression evidence and a shared Node and Bun CLI.

- Discover service profiles through a local JSON manifest. Filter dashboard cards by service, gate and evidence freshness. Ship a reusable Bun registry reader.

- Evaluate reusable service profiles through Effect, the service-gate CLI and Moon. Show multiple independent service results in the dashboard.

- Accept portable Triangle of Trust v1 evidence, export JSON Schema and ship reusable Moon tasks with a minimal Effect HTTP service.

- Display a separately recorded Bombadil exploration summary with revision, property violations and verified replay counts.

- Show optional simulation seeds, failure events and snapshot sequences in the Triangle of Trust panel.

- Render an optional Triangle of Trust report in the shared dashboard and JSON snapshot, including baseline changes, survivor IDs and keyboard-accessible replay commands.

- Display optional Git revision and workspace information for mutation evidence.

- Review previous runtime checks, Git revision differences, coverage losses and scoped mutation results.
- Accept optional model provenance on version 1 runtime checks and show freshness at inspection.

- Show optional runtime evidence, lifecycle counts, traces and replay metadata in shared HTML and JSON snapshots.
- Add verifyWebSocketConversation with directional Effect schemas, ordered message expectations, byte limits and close validation.
- Add bounded SSE reconnection and cancellation with verifySse, plus captured HTTP/1.1 handshake validation with verifyWebSocketUpgrade.
- Verify HEAD, including explicit GET fallback, and support bounded full or sampled verification of NDJSON, SSE and byte streams.
- Check declared response headers, cap cloned reads at 1 MiB by default and offer opt-in OpenAPI drift checks for the observed status.
- Add HttpApiSpectral.verifyResponse for buffered Effect responses, including declared middleware errors, scenario expectations and typed ResponseContractError failures.

- Separate RFC 9457 adoption, malformed declarations and inspection gaps in the dashboard and JSON report. Link advice to the relevant RFC section.

- Support trusted consumer operation rules through HttpApiSpectral.rulesLayer with collision checks and a per-rule deadline.

- Add the opt-in server preset and six configurable operation and API metadata rules.

- Add seven configurable RFC 9457 rules. Strict warns about missing Problem Details media and checks declared problem schemas and examples. Recommended retains its existing behaviour.

- Use valid status and alert containers in both dashboards and keep comparison errors full width on mobile.

- Ignore redundant open object constraints inside object schemas and equivalent single-branch rewrites between `oneOf` and `anyOf`. Keep changed bounds and duplicate exclusive branches visible.

- Install the `effect-spectral` CLI with the package for strict documentation lint and reviewed snapshot comparisons on Node or Bun. Effect CLI generates subcommand help, version output and shell completions.

- Preserve quality filters across refreshes and add keyboard navigation.
- Opt into a compatibility dashboard for the live API and named candidate snapshots. Inspect affected operations, comparison pointers and suggested fixes.

## 0.1.0-rc.1 · 2026-12-15

First private release candidate for Effect 4.

- Inspect an HttpApi with recommended or strict documentation checks and per-rule severity overrides.
- Return the inspected OpenAPI document, findings, annotation guidance and coverage from one audit.
- Mount optional HTML and JSON routes with shared refresh and last-successful report recovery.
- Compare OpenAPI 3.1 snapshots for changes to operations, request inputs, response guarantees and composed schemas.

The comparison checks a subset of JSON Schema. Review composition changes before blocking a release.
