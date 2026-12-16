# P16 · Preparing 0.1.0

The published build is [0.1.0-rc.3](p15-rc3.md). The first stable target is **0.1.0**. The revised [package guide](../packages/effect-spectral/README.md) applies to the next build. Existing RC.3 installations can run its first example unchanged.

## Rehearse locally

Use the [pinned toolchain](../.prototools) from the workspace root.

```sh
bun install --frozen-lockfile
bun run check
bun moon run root:rehearse-stable
bun moon run root:rehearse-stage
```

Both uncached tasks start from the reviewed private consumer lock and download a checksum-pinned npm CLI. The stable rehearsal removes the RC suffix only in a temporary package. Both builds pin the two README install commands to their own version and run npm staging with `--offline --dry-run` under `next`. The installed first example runs independently as `check.mts` on Node and Bun before the complete examples, CLI, Triangle starter and HTTP contracts run.

| Output after a successful run                          | Purpose                                               |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `reports/stable-rehearsal/opsydyn-effect-spectral.tgz` | Test 0.1.0 locally with the current changelog         |
| `reports/npm-stage/opsydyn-effect-spectral.tgz`        | Exercise the existing RC path with the revised README |

Neither file is a release artifact. The RC version is already published with different documentation. The stable rehearsal has no release commit or registry provenance. Never upload either file. Use [the public RC.3 replay](p15-rc3.md#identify-the-archive) to reproduce the published bytes.

## P16.2 results · 16 December 2026

Both package managers installed RC.3 via `next`. The first example printed `3` and `true` under both runtimes for both installs. The same example passed from the locally packed 0.1.0 archive. All 90 file paths matched published RC.3. Only the README and package version changed. The compiled code and declarations matched byte for byte. See [rehearsal evidence](evidence/p16.json).

## P16.3 · Native Problem Details

The [native integration](problem-details.md#verify-before-decoding) uses the Effect 4.2.1 codec for consumption and response construction. Spectral retains raw status and encoded body checks. The new recommendation for composed statuses changes diagnostic text. The P16.2 archive comparison above predates this change. Both [updated rehearsals](evidence/p16-native.json) passed the typed 404, middleware 400 and drift controls. The stable rehearsal retained all published TypeScript declarations byte for byte.

## Compatibility review · 16 December 2026

The [comparison record](evidence/p16-compatibility.json) binds the public RC.3 download and the P16.3 stable rehearsal to their archive digests. Separate npm installs used Effect 4.2.1. Each install ran on both Node and Bun.

| Surface              | Result                                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Root ESM entry point | The six runtime exports and 21 members of `HttpApiSpectral` matched. All 38 declaration files were byte-identical.                                                                                                             |
| Public schemas       | All eight schemas exported through `HttpApiSpectral` generated matching JSON Schema documents. Both runtimes emitted the exact bundled Triangle v1 schema through `evidence-schema`.                                           |
| CLI                  | Root help and the eight command help pages matched. The [CLI fixtures](../qualification/check-cli.sh) reproduced exit 0 for pass, 1 for blocked and 2 for invalid input on lint and compare.                                   |
| Diagnostic consumers | The Status API snapshot still passed with one adoption warning on the readiness 503. Only its recommendation changed. Use rule codes and pointers for automation.                                                              |
| Postcodes.io         | Both archives returned the same five blocking findings on the pinned snapshots. No exceptions or provider calls were made. Direct decoder users still need to account for [extra request keys](p15-rc3.md#follow-up-controls). |
| Keyboard             | At 320 and 1440 pixels the rehearsal matched the plain HTML control. Chromium Tab and WebKit Option+Tab reached the skip link. WebKit Tab went to Service. These checks do not establish spoken output or Safari behaviour.    |

The package and its pinned `@effect/platform-node-shared@4.2.1` dependency both declare `effect@^4.2.1`. The npm query `npm view 'effect@^4.2.1' version --json` returned only 4.2.1. Keep the peer range and document 4.2.1 as the tested version. Repeat the checks at the lower bound and newest matching release when they differ. Pay particular attention to CLI output, HTTP reflection and Problem Details encoding.

### Maintainer decision

On 16 December 2026, Alan P Currie approved preparing **0.1.0** with the existing `effect@^4.2.1` peer range and `next` as the intended staging tag. He accepted both limitations for this version without waivers. Safari and VoiceOver remain untested. The Postcodes.io comparison remains blocked on all five findings.

This decision covers preparation only. Live staging, npm publication and promotion to `latest` remain separate decisions.

### Publication sequence

Prepare 0.1.0 through a reviewed release PR. Rebuild from the exact merged revision, rehearse with the final changelog and record the new digest. Stage through the protected workflow under `next` once its stable policy is separately approved. Verify the staged bytes and provenance before human npm approval. Recheck the public package and obtain a separate decision for `latest`. Do not reuse either local rehearsal archive.

## Draft release notes

Effect Spectral checks an Effect HTTP API before its server starts. Authors can inspect warnings in development, enforce thresholds in CI and expose a private quality dashboard alongside API documentation. The CLI checks exported OpenAPI snapshots and compares them with reviewed baselines. Runtime verification and Triangle of Trust evidence are optional.

Applications using RC.3 should try the [first endpoint](../packages/effect-spectral/README.md#check-your-first-endpoint) with Effect 4.2.1. Expect three documentation warnings and a passing check after adding the annotations. Keep the quality routes behind access controls. The library defaults to recommended checks and the CLI defaults to strict checks.

## P16.4 · Local proposal

Run `bun moon run root:rehearse-release` with full Git history. Review the generated changelog, five-file patch and 0.1.0 archive together under `reports/stable-proposal.*/`. This exercises Release Please against local history and the protected job’s packing path. The [local record](evidence/p16-release.json) cannot establish GitHub provenance. Rebuild on the final main revision and review its digest separately.

[PR #1](https://github.com/opsydyn/effect-spectral/pull/1) still carried `autorelease: pending` on 16 December. Release Please 17.12.0 recognised that merged release in a local replay. It no longer matched after removing the label from the replay. After reviewing the [RC.3 publication](p15-rc3.md), obtain approval to remove the pending label on GitHub. Run **Draft release PR** from updated main. No RC.3 Git tag exists.

## Before publishing

- [x] Review public exports, CLI exit codes, evidence schemas and the peer dependency range.
- [x] Replay the [RC.3 limitations](p15-rc3.md#follow-up-controls) against the stable rehearsal.
- [x] Record the [0.1.0 decision](#maintainer-decision) on accessibility coverage, consumer findings, peer range and staging tag.
- [ ] Review the hosted draft, including its changelog and both locks. Require checks on the final five-file change.
- [ ] Review the [version policy](../qualification/stage-policy.sh) and confirm the [environment protections](npm-stage.md) on main. Require an exact manifest match, green checks, the reviewed archive digest, GitHub provenance and npm 2FA.
- [ ] Qualify the final versioned archive on the reviewed revision. Obtain human approval for the exact digest and intended tag. Verify public integrity, provenance, installation and CLI behaviour after approval. Treat promotion to `latest` as a separate decision.
