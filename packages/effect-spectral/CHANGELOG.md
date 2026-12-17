# Changelog

## [0.1.1](https://github.com/opsydyn/effect-spectral/compare/v0.1.0...v0.1.1) (2026-12-17)


### Documentation

* record stable 0.1.0 publication and verify reproducible installs ([17defd7](https://github.com/opsydyn/effect-spectral/commit/17defd73f3180b84cef0497efc0028374d0bf1f1))

## 0.1.0 (2026-12-16)

### Highlights

- First stable release for Effect HTTP APIs. Lint OpenAPI documentation, compare reviewed snapshots and verify HTTP, streaming and WebSocket contracts. Mount the quality dashboard only behind appropriate access controls.
- Upgrade from RC.3 without changing imports. The public TypeScript declarations, CLI exit codes and Triangle v1 evidence schema are unchanged. RFC 9457 recommendations now explain how to declare native Effect errors with a fixed status.
- Install with `npm install @opsydyn/effect-spectral@0.1.0 effect@4.2.1` or `bun add @opsydyn/effect-spectral@0.1.0 effect@4.2.1`. The peer range is `^4.2.1`. Qualification covered Effect 4.2.1 on Node 24.15.0 and Bun 1.4.4.
- Safari and VoiceOver have not been manually tested. The Postcodes.io fixture retains five blocking compatibility findings with no waivers. See the [stable review](https://github.com/opsydyn/effect-spectral/blob/main/docs/p16-stable.md).

### Documentation

- align native Effect Problem Details guidance and verify raw RFC 9457 diagnostics ([b1ae4c3](https://github.com/opsydyn/effect-spectral/commit/b1ae4c3fb89f29853859ffb21e93221d16053f01))
- qualify public onboarding and rehearse the first stable archive ([6a740a9](https://github.com/opsydyn/effect-spectral/commit/6a740a91b7f5f0440be1fb2eac8b94ab4b5d9bd2))

## [0.1.0-rc.3](https://github.com/opsydyn/effect-spectral/compare/v0.1.0-rc.1...v0.1.0-rc.3) (2026-12-16)

### Highlights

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

### Features

- add opt-in server policy and operation diagnostics ([5226ee7](https://github.com/opsydyn/effect-spectral/commit/5226ee73b9dd72668d3eb298ab4eba19d6acc17e))
- check dashboard refresh progress and surface nightly Bombadil evidence ([ffd5bdd](https://github.com/opsydyn/effect-spectral/commit/ffd5bdd5e65d54e837fe6fcbcbf0e656cb1480ee))
- compare runtime evidence, replay counterexamples and show mutation effectiveness ([64e6799](https://github.com/opsydyn/effect-spectral/commit/64e679931d49549683c9eb089a506363da29ea42))
- discover services from a registry and filter dashboard gates by freshness ([b41af85](https://github.com/opsydyn/effect-spectral/commit/b41af85e5f07166fe66d790a3109c0b22442e176))
- display runtime contract evidence alongside Spectral findings ([172647a](https://github.com/opsydyn/effect-spectral/commit/172647a78e76a3ddc471525ef9cf9abdb2360a7a))
- distinguish RFC 9457 adoption, malformed declarations and inspection gaps ([dd2bf03](https://github.com/opsydyn/effect-spectral/commit/dd2bf03a73ff675f548cc83c67a0c2ff0f2ef743))
- enforce registry-wide freshness and regression gates in the CLI and CI ([2d85ab2](https://github.com/opsydyn/effect-spectral/commit/2d85ab29a883cda21edaa588c80cfe7553847f87))
- evaluate reusable service profiles in the CLI, Moon and quality dashboard ([312bef4](https://github.com/opsydyn/effect-spectral/commit/312bef43322969eefd1fc2a0f73a4580134801f1))
- generate model evidence with provenance and freshness from Moon and Vitest ([c9ca672](https://github.com/opsydyn/effect-spectral/commit/c9ca672e5aa3dbd925c14b22b5b058abae130a15))
- improve the quality dashboard and preserve filters across refreshes ([995fcb0](https://github.com/opsydyn/effect-spectral/commit/995fcb03a47baea798a2e072e09e8ba5e8ef928f))
- inject trusted operation rules through an Effect layer ([e1d28a8](https://github.com/opsydyn/effect-spectral/commit/e1d28a88791419d96179422471b3af87ab4d00f0))
- pin registry artifacts and compare service outcomes across revisions ([a7d468b](https://github.com/opsydyn/effect-spectral/commit/a7d468b4feb28d1ab644f070aacce4400f468fb8))
- publish Triangle of Trust evidence and gate PR regressions against main ([831c5e0](https://github.com/opsydyn/effect-spectral/commit/831c5e019e8a1bf1ccf1760455f66b8f14245dd9))
- replay dashboard faults with Tear and trial Bombadil exploration ([76290bf](https://github.com/opsydyn/effect-spectral/commit/76290bf449723cb41855d0899a660d949c51f9da))
- ship Effect CLI commands for snapshot lint and reviewed comparison ([4087e8c](https://github.com/opsydyn/effect-spectral/commit/4087e8c97125093869cb9cc19dba8337ca3fe0e4))
- ship portable Triangle evidence, Moon tasks and an Effect HTTP starter ([5dfc5ca](https://github.com/opsydyn/effect-spectral/commit/5dfc5ca1e229d7631f360ba2ac3097384225b21f))
- show live and preview API compatibility with operation-specific guidance ([a76009a](https://github.com/opsydyn/effect-spectral/commit/a76009ab71707549e7976de2d38555066ca72828))
- surface consumer comparisons and pinned replay in the quality dashboard ([b5e0e71](https://github.com/opsydyn/effect-spectral/commit/b5e0e71aefd844465cb79ae076397930f63c5da7))
- surface Triangle of Trust reports and replay commands in the quality dashboard ([e454e20](https://github.com/opsydyn/effect-spectral/commit/e454e207d999269bb0d26dd110b2e3cb8f08f0c4))
- validate RFC 9457 Problem Details in strict policy ([8ed072b](https://github.com/opsydyn/effect-spectral/commit/8ed072bc091b1ec82bd47e8d7f43262c2cfb197e))
- verify bidirectional WebSocket conversations and close lifecycles ([aa92126](https://github.com/opsydyn/effect-spectral/commit/aa92126f7753d27801b3da360287c87443d221ff))
- verify buffered HTTP responses against Effect endpoint schemas ([1c90bdf](https://github.com/opsydyn/effect-spectral/commit/1c90bdf2aa496d9cfce67dc93fa3d7622cae3f90))
- verify HEAD and bounded NDJSON, SSE and byte streams ([0d3341a](https://github.com/opsydyn/effect-spectral/commit/0d3341ab82709209925b1ea353581ff2aa76b472))
- verify response headers, bound body reads and check OpenAPI overrides ([afb9f76](https://github.com/opsydyn/effect-spectral/commit/afb9f76419b914e366e29083626611a01b1c32b2))
- verify SSE recovery and captured WebSocket upgrades ([50d182d](https://github.com/opsydyn/effect-spectral/commit/50d182d33899b08b1a9fc02e2abcb415fdb3822f))

### Bug Fixes

- recognise redundant schema constraints and strengthen P8 mutation coverage ([a544e86](https://github.com/opsydyn/effect-spectral/commit/a544e868953928c35a1174e64d675d585680576f))
- use valid dashboard status and alert semantics and record P8 qualification ([208e09c](https://github.com/opsydyn/effect-spectral/commit/208e09c214a1882045527923bc2233085d04c99c))

### Miscellaneous Chores

- prepare the first provenance-backed release candidate for review ([4f10732](https://github.com/opsydyn/effect-spectral/commit/4f10732aa20ae942722dd4651d31d4bb0a55d580))

## 0.1.0-rc.1 · 2026-12-15

First private release candidate for Effect 4.

- Inspect an HttpApi with recommended or strict documentation checks and per-rule severity overrides.
- Return the inspected OpenAPI document, findings, annotation guidance and coverage from one audit.
- Mount optional HTML and JSON routes with shared refresh and last-successful report recovery.
- Compare OpenAPI 3.1 snapshots for changes to operations, request inputs, response guarantees and composed schemas.

The comparison checks a subset of JSON Schema. Review composition changes before blocking a release.
