# Consumer qualification

## In-repo status API

Use the pinned toolchains and [workspace setup](../README.md#verification). Run from the workspace root.

```sh
bun install --frozen-lockfile
bun run check
bun moon run root:qualify
```

Playwright starts two loopback servers, checks both readiness states, compares the served OpenAPI with the audited document and runs the compatibility CLI against the [v1 fixture](../apps/compat-api/baseline/status-v1.json). Removing 503 must yield exactly one `response-removed` at `/paths/~1v1~1ready/get/responses/503` and exit 1. The Record Library also compares its served API with its own fixture.

The [qualification script](../qualification/run.sh) packs the library, checks the archive and installs it with a [frozen lockfile](../qualification/bun.lock) and fresh cache. It executes the shipped examples on Bun and Node. The [CLI probe](../qualification/check-cli.sh) invokes the installed binary for Effect CLI help, package version, Zsh completions, invalid arguments, strict lint and reviewed comparison. It checks exit codes 0, 1 and 2 on each runtime, including rejection of a mismatched baseline. A copy of the app's API and handlers runs on Bun with the installed package. This checks strict lint, Scalar, refresh, isolation, document parity and comparison. The script prints a private temporary directory for inspection. No other checkout is required.

## Optional local trials

Run these tasks with trusted local Git checkouts. Each includes the status check. Keep the temporary directory private because it contains consumer code.

### Postcodes.io

`bun moon run root:qualify-postcodes` reads [the server API](https://github.com/opsydyn/postcodesio-effect-client/blob/dbaf17e32c19e94acd63d2f1c9f7f5958ada5f7b/src/server/Api.ts) and two schema modules from `../postcodesio-effect-client` or `POSTCODES_ROOT`. The checkout must have its pinned Effect 4.0.0-beta.101 installed. The [adapter](../qualification/postcodes.sh) generates and hashes the original OpenAPI document. In a separate copy it updates unstable HTTP imports and switches TaggedErrorClass to TaggedError for Effect 4.2.1. It leaves the checkout untouched and makes no postcode requests.

The four-path trial checks identity comparisons and expects 9 recommended and 13 strict findings on 4.2.1. Comparing the beta document with the migrated document flags four anyOf changes on postcode fields and two oneOf changes on bulk lookup and outcode responses. Inspect the new integer bounds and composed schemas with the consumer owner. A passing probe means these differences were reproduced. Native beta support, wire compatibility and the full client remain unverified.

### OpenSubsonic

`bun moon run root:qualify-music` reads the generated contract at `6c6278e94126b90d0321e86503416ea3e5b3be2b` from `../widmo` or `MLEKO_ROOT`. It runs on Bun and Node.

**Mleko.** The unchanged generated contract has all 172 summaries, 172 operation descriptions and 97 eligible error descriptions. Strict policy reports 16 group descriptions and 62 named schema descriptions missing. Review these in the source specification or generator before regenerating. The probe mounts Scalar and quality routes around the contract. It does not start a music server or perform authentication.

The original P5 run rejected `allOf`. The current probe compares a cloned document, then widens `Search3Response` in a separate copy to allow null. It requires exactly two findings, one per method on /rest/search3.

### Refresh a reviewed build

The standalone lockfile pins the tarball integrity even when the package version is unchanged. A changed build should fail frozen installation until the package change has been reviewed. In the temporary consumer printed by the task, run `bun update @opsydyn/effect-spectral --lockfile-only --ignore-scripts --cache-dir ../cache`. Inspect the diff against `qualification/bun.lock` before updating that file and rerunning qualification. A code-only change should update only the tarball checksum.

## Before publishing

- Review the [recorded evidence](evidence/p7.json) and findings with consumer owners. Select an independently approved baseline and protect its digest and exceptions.
- Run the locked checks on a clean hosted runner using the status app. This checkout has no configured Git remote.
- Restrict adoption to the [documented comparison scope](compatibility.md).
- Keep the package private until the [release gates](release.md#release-gates) are met. Update the tarball name and isolated lockfile together when changing the version.
