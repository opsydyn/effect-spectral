# Consumer qualification

## Temporary files

Consumer checks, release PR rehearsals and dashboard reviews use separate temporary directories. On exit, including failed checks, the scripts remove their generated dependency directories and isolated Bun caches. Stop the dashboard with Ctrl+C. Archives, manifests, lockfiles, sources and reports remain available in the printed directory until the operating system clears temporary files.

To rerun an installed example, change to the retained consumer directory and run `bun install --frozen-lockfile --ignore-scripts`. For a fresh isolated qualification, rerun the original Moon task. The cleanup never targets the shared Bun cache or the installed dependencies in a sibling checkout.

## In-repo status API

Use the pinned toolchains and [workspace setup](../README.md#verification). Run from the workspace root.

```sh
bun install --frozen-lockfile
bun run check
bun moon run root:qualify
```

Playwright starts two loopback servers, checks both readiness states, compares the served OpenAPI with the audited document and runs the compatibility CLI against the [v1 fixture](../apps/compat-api/baseline/status-v1.json). Removing 503 must yield exactly one `response-removed` at `/paths/~1v1~1ready/get/responses/503` and exit 1. The Record Library also compares its served API with its own fixture.

The [qualification script](../qualification/run.sh) packs the library, checks the archive and installs it with a [frozen lockfile](../qualification/bun.lock) and fresh cache. It executes the shipped examples on Bun and Node. The [CLI probe](../qualification/check-cli.sh) invokes the installed binary for Effect CLI help, package version, Zsh completions, invalid arguments, strict lint and reviewed comparison. It checks exit codes 0, 1 and 2 on each runtime, including rejection of a mismatched baseline. A copy of the app's API and handlers runs on Bun with the installed package. This checks strict lint, Scalar, refresh, isolation, document parity and comparison. The script prints a private temporary directory for inspection. No other checkout is required.

The existing Status API 503 keeps its JSON wire format. Strict reports a single Problem Details adoption warning. The [native problem probe](../qualification/cli/problem.test.ts.in) serves an Effect 404 in memory and compares the actual status, media type and body with the contract. The installed CLI also receives matching and mismatched status literals through a local schema reference.

The [runtime verifier](runtime-verification.md) checks the readiness 503 and the native 404 against Effect schemas alongside the independent wire assertions. The [stock handler](../qualification/cli/response.test.ts.in) serves JSON and text and generates a middleware problem when the page parameter is invalid. These checks also run in each optional trial.

## Optional local trials

Run these tasks with trusted local Git checkouts. Each includes the status check. Keep the temporary directory private because it contains consumer code.

### Elysia Spectral

Run `bun moon run root:qualify-parity` with `../elysia-spectral` or set `ELYSIA_ROOT` to an absolute checkout path. This tests six shared documents and six Accept cases per framework. See the [P9.5 comparison](p9-parity.md) for the pinned revision, deliberate failures and scope. The native Effect probe and its three drift controls also run with ordinary `root:qualify`.

### Postcodes.io

Run `bun moon run root:qualify-postcodes` with `../postcodesio-effect-client` or set `POSTCODES_ROOT` to a local Git checkout containing both [pinned revisions](postcodes-compatibility.md). The [probe](../qualification/postcodes.sh) extracts the four-path server API and its schemas into temporary directories. Frozen installs may need registry access. The sibling checkout needs no installed dependencies and remains untouched. No postcode requests are sent.

Strict now adds three Problem Details warnings to each migration snapshot, bringing the control to 16 and the native upgrade to 17. The task passes when it reproduces the expected differences, including rejection by the older strict decoder. The original comparison remains blocked with nine findings. The optional closed response replay leaves five. See the [investigation and owner decision](postcodes-compatibility.md) before considering exceptions.

### OpenSubsonic

`bun moon run root:qualify-music` reads the generated contract at `6c6278e94126b90d0321e86503416ea3e5b3be2b` from `../widmo` or `MLEKO_ROOT`. It runs on Bun and Node.

**Mleko.** The unchanged generated contract has all 172 summaries, 172 operation descriptions and 97 eligible error descriptions. Strict policy reports 16 group descriptions and 62 named schema descriptions missing. The 97 documented errors each add a Problem Details adoption warning, bringing the strict total to 175. Review these in the source specification or generator before regenerating. The probe mounts Scalar and quality routes around the contract. It does not start a music server or perform authentication.

The original P5 run rejected `allOf`. The current probe compares a cloned document, then widens `Search3Response` in a separate copy to allow null. It requires exactly two findings, one per method on /rest/search3.

### Refresh a reviewed build

The consumer lock pins the tarball integrity even when the version is unchanged.
After reviewing the package changes, run the explicit local refresh from an
installed checkout. A fresh checkout needs the pinned Bun and Moon tools available.

```sh
bun moon run root:refresh-candidate
git diff -- bun.lock qualification/bun.lock
bun install --frozen-lockfile
bun moon run root:qualify
```

The refresh packs a private archive and rehearses a version change on a disposable
copy. A mismatch against the original manifest must fail. It updates the consumer
lock in isolation and runs a fresh frozen install, installed CLI tests and Triangle
checks before refreshing the workspace lock and copying the consumer lock back.
Review any dependency changes. A code-only update should change just the archive
checksum. Ordinary verification never refreshes the locks.

## Before publishing

- Review the [recorded evidence](evidence/p7.json) and findings with consumer owners. Select an independently approved baseline and protect its digest and exceptions.
- Run the locked checks on a clean hosted runner using the status app.
- Restrict adoption to the [documented comparison scope](compatibility.md).
- Keep the package private until the [release gates](release.md#release-gates) are met. Keep the stable qualification filename separate from any versioned release assets.
