# P16 · Preparing 0.1.0

The published build is [0.1.0-rc.3](p15-rc3.md). The proposed first stable version is **0.1.0**. The revised [package guide](../packages/effect-spectral/README.md) applies to the next build. Existing RC.3 installations can run its first example unchanged.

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

## Draft release notes

Effect Spectral checks an Effect HTTP API before its server starts. Authors can inspect warnings in development, enforce thresholds in CI and expose a private quality dashboard alongside API documentation. The CLI checks exported OpenAPI snapshots and compares them with reviewed baselines. Runtime verification and Triangle of Trust evidence are optional.

Applications using RC.3 should try the [first endpoint](../packages/effect-spectral/README.md#check-your-first-endpoint) with Effect 4.2.1. Expect three documentation warnings and a passing check after adding the annotations. Keep the quality routes behind access controls. The library defaults to recommended checks and the CLI defaults to strict checks.

## Before publishing

- [ ] Review the public exports, CLI exit codes, evidence schemas and peer dependency range. Qualification currently exercises Effect 4.2.1. Record any compatibility commitments beyond that version.
- [ ] Revisit the [RC.3 limitations](p15-rc3.md#follow-up-controls). Safari and VoiceOver remain untested. Five findings still block the Postcodes.io comparison. RC.3 acceptance applies only to that release.
- [ ] Review a stable Release Please proposal, including the changelog and both lockfiles. The current [configuration](../release-please-config.json), [proposal checks](../qualification/prepare-release.sh) and [draft rehearsal](../qualification/release-pr.sh) expect prereleases.
- [ ] Review the stable version policy separately. Keep the [protected environment](npm-stage.md), exact digest, successful main checks, GitHub provenance and npm 2FA. The [live policy](../qualification/stage-policy.sh) rejects 0.1.0 today. Add positive and negative stable tests before changing it.
- [ ] Qualify the final versioned archive on the reviewed revision. Obtain human approval for the exact digest and intended tag. Verify public integrity, provenance, installation and CLI behaviour after approval. Treat promotion to `latest` as a separate decision.
