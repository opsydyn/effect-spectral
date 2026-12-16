# Private release candidate

The [current package](../packages/effect-spectral/package.json) is a private evaluation build. See the [shipped README](../packages/effect-spectral/README.md), [changelog](../packages/effect-spectral/CHANGELOG.md) and [local evidence](evidence/p7.json).

Use the [P15.3 review checklist](p15-review.md) for the draft archive digest, hosted comparison and pending human decisions. The [P8 readiness review](p8-readiness.md) documents the earlier candidate.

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

Review [the P9.5 results](p9-parity.md) alongside the [machine-readable evidence](evidence/p9-parity.json). Replay the optional parity and consumer checks with the intended private archive. Confirm the expected differences in RFC diagnostics, the fixed 404 behaviour and the unresolved Postcodes.io changes with their owners. The [P15.3 scan](evidence/p15-review.json) covers the refreshed draft. Repeat the review if the release digest changes.

## Release gates

- The private candidate carries the [MIT licence](../packages/effect-spectral/LICENSE), copyright © 2026 Alan P Currie.
- The [GitHub repository](https://github.com/opsydyn/effect-spectral) is public and has [issues](https://github.com/opsydyn/effect-spectral/issues) enabled. The npm package remains marked `private` until publication is approved. The public npm organisation lists `opsydyn` as owner. Verify the authenticated maintainer separately.
- Obtain consumer review of the baseline. Repeat qualification against the intended release runtime.
- Verify the exact revision on hosted CI and retain the successful run and package digest.
- Require human release approval. Publishing requires a separate decision and a new review of the private flag and archive checks.

When any packed byte changes, follow the [lockfile refresh instructions](consumer-qualification.md#refresh-a-reviewed-build). The package manifest is the version source for the CLI and archive checks. For a new version, change the manifest and changelog, then run `bun moon run root:refresh-candidate` and review both lockfiles. The consumer stages `opsydyn-effect-spectral.tgz` under a fixed filename and pins its integrity. Keep different builds in separate directories and identify the approved archive by digest.

## Before the first public release

1. Finish the [candidate review](p15-review.md). Keep the private archive as the rehearsal reference. Record the consumer decision and Safari VoiceOver results against its digest.
2. Confirm the publishing account and its access to the `@opsydyn` scope with two-factor authentication. A public registry lookup for the package returned 404 on 16 December 2026. Check again before choosing the initial registration route.
3. Set up a protected release environment with a required reviewer. Decide how to create the first package. [npm staged publishing](https://docs.npmjs.com/cli/v11/commands/npm-stage/) supports new packages. The local npm 11.12.1 lacks the stage command. npm 11.21.3 exposes it in CLI help. Staging and approval have not been tested against the registry. Configure [trusted publishing](https://docs.npmjs.com/trusted-publishers/) for the exact repository, workflow and environment when package settings are available. Verify provenance on the published artifact.
4. Choose the version and distribution tag explicitly. Use `next` for a public RC and reserve `latest` for an approved stable release. Review release creation in `release-please-config.json`, which currently skips GitHub releases. The draft workflow alone cannot publish.
5. After approval to prepare a public build, review the private checks in `qualification/prepare-release.sh` and `qualification/check-archive.sh`. Retain private rehearsal checks and separately validate a publishable artifact. Update the installation instructions, refresh integrity pins, qualify the exact new digest and obtain human release approval before publication.
6. Verify public installation in clean Bun and Node consumers, CLI behaviour, distribution tag, registry integrity and provenance.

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
only prepares draft release candidates. It has no npm credentials, publish
step, tag creation or GitHub release step. Treat the source, draft PR and workflow logs as public. The package must retain `private: true` during rehearsal.

## Rehearse a draft release PR

From a trusted checkout with full history and the pinned tools, run

```sh
bun install --frozen-lockfile
bun moon run root:rehearse-release
```

This uncached task needs npm access for temporary tooling. It uses the Release
Please library version locked by [action v5.0.3](https://github.com/googleapis/release-please-action/tree/v5.0.3).
It reads the local first-parent history, assumes no prior hosted tags or releases
and writes only to a temporary fixture. Its GitHub adapter supplies local commit
messages, paths and file contents. The real manifest builder generates the draft.
The task checks both upstream schemas, rejects an unexpected README change and
qualifies the staged private package twice, including a fresh frozen install.
The [recorded rehearsal](evidence/p15-release-pr.json) covers this first draft
only. Review the test fixtures and remove the bootstrap setting when moving
beyond the first hosted release.

The [manifest](../.release-please-manifest.json) starts at the private candidate
version. The [configuration](../release-please-config.json) starts history after
`baa23fa`, the original RC commit. Only the library package participates.
Use Conventional Commits such as `feat:` and `fix:` for package changes.
Preserve that Git history on the initial push. A squashed import needs a new
bootstrap decision. The generated comparison links refer to prospective tags
and will be unavailable until the corresponding tags exist.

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
