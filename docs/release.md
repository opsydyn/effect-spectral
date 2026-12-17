# Release qualification

Install [stable 0.1.0](p16-stable.md#publication-evidence) with `npm install @opsydyn/effect-spectral@0.1.0 effect@4.2.1` or follow the [package guide](../packages/effect-spectral/README.md). The [workspace manifest](../packages/effect-spectral/package.json) stays private. The public archive is prepared in an isolated directory.

The [RC.3 review](p15-rc3.md) records approval, publication under `next` and verification of the public tarball. The [P15.3 checklist](p15-review.md) records the earlier private rehearsal. The [P8 readiness review](p8-readiness.md) documents the earlier candidate.

## Reproduce the candidate

Use Node 24.15.0 and Bun 1.4.4 from the repository pins. Install Chromium as described in the [workspace instructions](../README.md#verification).

```sh
bun install --frozen-lockfile
bun run check
bun moon run root:package-check
```

The last command prints the temporary consumer directory and archive digest. It checks the exact archive contents, ESM and declaration entry points, dependency boundary, version and private flag. It installs from a frozen lockfile in an isolated cache, compares the installed dist directory against the build and executes the bundled README examples under strict TypeScript, Bun and Node. The [CI workflow](../.github/workflows/check.yml) runs these checks without either sibling checkout. It has no publication step.

## Status API review

Run `bun moon run root:qualify` to repeat the package checks and exercise the [in-repo service](../apps/compat-api/src/api.ts) using the installed package. The CI workflow runs this task. See [consumer qualification](consumer-qualification.md) for the optional external trials.

Review [the v1 fixture](../apps/compat-api/baseline/status-v1.json) against the intended client contract. GET /v1/health returns status and version. GET /v1/ready declares both a 200 readiness result and a 503 JSON failure with a reason. The tests check both states and deliberately remove the failure response in a copy.

The [fixture review file](../apps/compat-api/baseline/review.json) only exercises the digest gate. Keep a real approval reference, digest and exceptions under independent control as described in the [comparison guide](compatibility.md).

## P9 review

Review [the P9.5 results](p9-parity.md) alongside the [machine-readable evidence](evidence/p9-parity.json). Replay the optional parity and consumer checks with the intended private archive. Confirm the expected differences in RFC diagnostics, the fixed 404 behaviour and the unresolved Postcodes.io changes with their owners. The [P15.3 scan](evidence/p15-review.json) covers the refreshed draft. Repeat the review if the release digest changes.

## Release gates

- The private candidate carries the [MIT licence](../packages/effect-spectral/LICENSE), copyright © 2026 Alan P Currie.
- The [GitHub repository](https://github.com/opsydyn/effect-spectral) is public and has [issues](https://github.com/opsydyn/effect-spectral/issues) enabled. The source manifest remains private. See the [staging record](npm-stage.md) for the original placeholder and earlier RC uploads.
- Obtain consumer review of the baseline. Repeat qualification against the intended release runtime.
- Verify the exact revision on hosted CI and retain the successful run and package digest.
- Require human release approval. Publishing requires a separate decision and a new review of the private flag and archive checks.

When any packed byte changes, follow the [lockfile refresh instructions](consumer-qualification.md#refresh-a-reviewed-build). The package manifest is the version source for the CLI and archive checks. For a new version, change the manifest and changelog, then run `bun moon run root:refresh-candidate` and review both lockfiles. The consumer stages `opsydyn-effect-spectral.tgz` under a fixed filename and pins its integrity. Keep different builds in separate directories and identify the approved archive by digest.

## First stable release

See the [0.1.0 publication evidence](p16-stable.md#publication-evidence). Keep the private and publishable digests separate. The [staging workflow](../.github/workflows/npm-stage.yml) targets numeric RCs and stable 0.1.x versions under `next`. The [draft workflow](../.github/workflows/release-please.yml) skips GitHub releases and cannot stage a package. Approval in npm makes the selected version public.

## Comparison with Elysia Spectral

At Elysia Spectral revision `116fbf8`, Release Please manages a package
changelog and tags without a component prefix. On release creation, its
[workflow](https://github.com/opsydyn/elysia-spectral/blob/116fbf8/.github/workflows/release-please.yml)
checks the released SHA and runs `npm publish --access public --provenance`
when `NPM_TOKEN` is configured. A separate
[manual workflow](https://github.com/opsydyn/elysia-spectral/blob/116fbf8/.github/workflows/publish.yml)
accepts a Git ref.

Effect Spectral uses the same single-package Node strategy and unprefixed
version tags in its configuration. The [draft PR workflow](../.github/workflows/release-please.yml)
only prepares draft release PRs. It has no npm credentials, publish
step, tag creation or GitHub release step. Treat the source, draft PR and workflow logs as public. The package must retain `private: true` during rehearsal.

## Rehearse a draft release PR

Use a full checkout with the pinned tools. The local rehearsal reads committed package history and copies the current working tree into a temporary repository. Review the working tree first.

```sh
bun install --frozen-lockfile
bun moon run root:rehearse-release
```

This uncached task needs npm access for temporary tooling. It uses the Release
Please library version locked by [action v5.0.3](https://github.com/googleapis/release-please-action/tree/v5.0.3).
It reads the local first-parent history, assumes no prior hosted tags or releases
and prepares a temporary Git repository. Its GitHub adapter supplies local commit
messages, paths and file contents. The real manifest builder generates the draft.
The [configuration](../release-please-config.json) starts after the stable merge `e2aefa5`. Release Please infers the version from package commits. The [draft check](../qualification/prepare-release.sh) requires exactly the next 0.1.x patch. A feature or breaking change that calls for another release line needs separate review. Do not force it into a patch.

The rehearsal validates both schemas and rejects a draft containing an unexpected README or a skipped patch. It checks that prior changelog entries are intact, retains optional Unreleased highlights and removes the new comparison link because this repository has no release tags. It qualifies an isolated installation, checks the exact five-file diff and runs an offline staging preview. Inspect the patch, changelog and archive under `reports/stable-proposal.*/`. Never upload a local rehearsal. See the [0.1.1 rehearsal](evidence/p17-patch.json).

### After publishing a patch

Before the next proposal, verify the published package and provenance. Set `bootstrap-sha` to the verified merge that updated the [manifest](../.release-please-manifest.json). The local rehearsal and hosted qualification compare this boundary with the last first-parent manifest change. Without a Git tag, this step keeps earlier release notes out of future drafts. Clear the merged PR’s `autorelease: pending` label only after publication verification and a successful local rehearsal. Keep `release-as` unset.

## Hosted draft review

The workflow runs on pushes to main or manual dispatch on main in
`opsydyn/effect-spectral`. The repository permits GitHub Actions to create and approve pull requests. The default token remains read-only. The draft workflow requests write permissions for its own job and never approves or merges a PR. Follow the [action token guidance](https://github.com/googleapis/release-please-action#github-credentials)
for the optional `RELEASE_PLEASE_TOKEN`. With the built-in token, check whether
the required workflows actually ran for the final draft SHA. Dispatch checks
on the draft branch when needed and verify the separate PR comparison on hosted CI.

1. Inspect the generated version, changelog and manifest. The workflow checks
   the same-repository draft identity and uses the trusted main scripts. It
   rejects changed scripts, a public package or paths beyond those three files.
2. The preparation step moves handwritten highlights into the proposed release,
   formats the files, refreshes both locks and runs private consumer qualification.
   It appends a commit to the draft branch with a normal fast-forward push.
   If that fails, inspect the failure and the current branch head. Release Please regenerates the bot branch on each run, even when the PR body is unchanged. Keep manual changes on separate branches. Rerun from current main to retry qualification.
3. Inspect the resulting five files and require checks on the exact final SHA.
   Keep the draft open during rehearsal. Merging without tagging can leave a
   pending release that prevents subsequent proposals. Review the first tag,
   publication settings and human approval separately.
