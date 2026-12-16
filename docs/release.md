# Private release candidate

The [current package](../packages/effect-spectral/package.json) is a private evaluation build. See the [shipped README](../packages/effect-spectral/README.md), [changelog](../packages/effect-spectral/CHANGELOG.md) and [local evidence](evidence/p7.json).

See the [P8 readiness review](p8-readiness.md) for the tested revision, local package digest and outstanding accessibility work.

## Reproduce the candidate

Use Node 24.15.0 and Bun 1.4.4 from the repository pins. Install Chromium as described in the [workspace instructions](../README.md#verification).

```sh
bun install --frozen-lockfile
bun run check
bun moon run root:package-check
```

The last command prints the temporary consumer directory and archive digest. It checks the exact archive contents, ESM and declaration entry points, dependency boundary, version and private flag. It installs from a frozen lockfile in an isolated cache, compares the installed dist directory against the build and executes the bundled README examples under strict TypeScript, Bun and Node. The [CI workflow](../.github/workflows/check.yml) runs these checks without either sibling checkout. It has no publication step.

## Status API review

Run `bun moon run root:qualify` to repeat the package checks and exercise the [in-repo service](../apps/compat-api/src/api.ts) using the installed release candidate. The CI workflow runs this task. See [consumer qualification](consumer-qualification.md) for the optional external trials.

Review [the v1 fixture](../apps/compat-api/baseline/status-v1.json) against the intended client contract. GET /v1/health returns status and version. GET /v1/ready declares both a 200 readiness result and a 503 JSON failure with a reason. The tests check both states and deliberately remove the failure response in a copy.

The [fixture review file](../apps/compat-api/baseline/review.json) only exercises the digest gate. Keep a real approval reference, digest and exceptions under independent control as described in the [comparison guide](compatibility.md).

## P9 review

Review [the P9.5 results](p9-parity.md) alongside the [machine-readable evidence](evidence/p9-parity.json). Replay the optional parity and consumer checks with the intended private archive. Confirm the expected differences in RFC diagnostics, the fixed 404 behaviour and the unresolved Postcodes.io changes with their owners. The P8 accessibility scan predates the dashboard changes. Repeat it on the candidate proposed for release.

## Release gates

- The private candidate carries the [MIT licence](../packages/effect-spectral/LICENSE), copyright © 2026 Alan P Currie.
- The planned GitHub destination is `opsydyn/effect-spectral`. Verify ownership, repository access, issue tracking and npm scope access before release. The package links describe the intended destination. No remote has been configured in this checkout.
- Obtain consumer review of the baseline. Repeat qualification against the intended release runtime.
- Verify the exact revision on hosted CI and retain the successful run and package digest.
- Require human release approval. Publishing requires a separate decision and a new review of the private flag and archive checks.

When any packed byte changes, follow the [lockfile refresh instructions](consumer-qualification.md#refresh-a-reviewed-build). The package manifest is the version source for the CLI and archive checks. For a new version, change the manifest and changelog, then run `bun moon run root:refresh-candidate` and review both lockfiles. The consumer stages `opsydyn-effect-spectral.tgz` under a fixed filename and pins its integrity. Keep different builds in separate directories and identify the approved archive by digest.

## Comparison with Elysia Spectral

At Elysia Spectral revision `116fbf8`, Release Please manages a package
changelog and tags without a component prefix. On release creation, its
[workflow](https://github.com/opsydyn/elysia-spectral/blob/116fbf8/.github/workflows/release-please.yml)
checks the released SHA and runs `npm publish --access public --provenance`
when `NPM_TOKEN` is configured. A separate
[manual workflow](https://github.com/opsydyn/elysia-spectral/blob/116fbf8/.github/workflows/publish.yml)
accepts a Git ref.

Effect Spectral has no automated version PR, tag or npm publication workflow.
The current qualification script explicitly requires a private package.
A first step toward parity would be a release PR rehearsal that refreshes
the versioned archive checks and consumer lock together, then qualifies the
exact tarball from that revision. Keep npm writes disabled during rehearsal.
