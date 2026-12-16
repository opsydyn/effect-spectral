# P16 · Effect Spectral 0.1.0

[0.1.0](https://www.npmjs.com/package/@opsydyn/effect-spectral/v/0.1.0) shipped on 16 December 2026. Both `latest` and `next` pointed to 0.1.0 after promotion. Use the [package guide](../packages/effect-spectral/README.md#install) to install the exact version.

## Publication evidence

The [publication record](evidence/p16-publication.json) identifies the npm archive, Git revision, checks and signed build. The earlier rehearsal reports below describe different points in the release process.

1. **P16.4** — [PR #2](https://github.com/opsydyn/effect-spectral/pull/2) changed the package version, changelog, release manifest and both Bun locks. The [PR rehearsal](https://github.com/opsydyn/effect-spectral/actions/runs/49919468250) matched the local proposal byte for byte.
2. **P16.5** — [Main checks](https://github.com/opsydyn/effect-spectral/actions/runs/49921736668) passed at [e2aefa5](https://github.com/opsydyn/effect-spectral/commit/e2aefa5fddf34d0871487083fdd67031c528bed9), catching all 46 viable mutations. The [protected workflow](https://github.com/opsydyn/effect-spectral/actions/runs/49923666665) used GitHub OIDC to stage the same bytes under `next`.
3. **P16.6** — After npm approval, the public tarball matched the staged download and the registry integrity value. Sigstore verification covered the GitHub workflow certificate, signature and [transparency log](https://search.sigstore.dev/?logIndex=4442802421). The public SLSA statement matched the verified staged statement, including the archive digest, source revision and workflow run.
4. Clean npm (`@next`) and Bun (`@0.1.0`) installs passed the first endpoint and CLI checks on Node and Bun with Effect 4.2.1. After promotion to `latest`, a fresh npm install without a package version passed the same checks.

To compare a fresh download with the reviewed archive, run these commands in an empty directory.

```sh
npm pack @opsydyn/effect-spectral@0.1.0 --ignore-scripts
echo '98b260d43cf676e929bee52b39acb0775099e8e71fc8d849a4314329bfe365a2  opsydyn-effect-spectral-0.1.0.tgz' | shasum -a 256 -c -
```

## Rehearse locally

The following instructions describe the pre-merge RC.3 checkout at [87898b8](https://github.com/opsydyn/effect-spectral/commit/87898b858291d1e27b1454c093c85f440ca53d08).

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

The later staging, publication and promotion decisions are recorded in the [publication evidence](#publication-evidence).

## Release notes

Effect Spectral checks an Effect HTTP API before its server starts. Authors can inspect warnings in development, enforce thresholds in CI and expose a private quality dashboard alongside API documentation. The CLI checks exported OpenAPI snapshots and compares them with reviewed baselines. Runtime verification and Triangle of Trust evidence are optional.

Applications using RC.3 should try the [first endpoint](../packages/effect-spectral/README.md#check-your-first-endpoint) with Effect 4.2.1. Expect three documentation warnings and a passing check after adding the annotations. Keep the quality routes behind access controls. The library defaults to recommended checks and the CLI defaults to strict checks.

## P16.4 · Local proposal

At [87898b8](https://github.com/opsydyn/effect-spectral/commit/87898b858291d1e27b1454c093c85f440ca53d08), `bun moon run root:rehearse-release` produced the [local proposal](evidence/p16-release.json). Its five-file patch and archive matched the hosted draft. Clearing the pending label on the published [RC.3 PR](https://github.com/opsydyn/effect-spectral/pull/1) allowed Release Please to open PR #2.

## Before publishing

- [x] Review exports, CLI exit codes, evidence schemas, the Effect peer range and [accepted limitations](#maintainer-decision).
- [x] Review the hosted draft and require checks on its final five files.
- [x] Check the manifest, successful main revision, [environment protections](npm-stage.md), exact archive digest and GitHub provenance before npm approval.
- [x] Verify the public installation under `next` before promotion. Check the unversioned install after promotion.
