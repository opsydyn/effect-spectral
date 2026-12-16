# Stage an Effect Spectral release candidate

The [workflow](../.github/workflows/npm-stage.yml) has two operations. Pull requests and default manual runs rehearse. Only an explicit `stage` dispatch on `main` can request the protected job. Neither job can approve the package on npm. The default installation tag stays untouched by the workflow.

## Rehearse without registry writes

```sh
bun install --frozen-lockfile
bun moon run root:rehearse-stage
shasum -a 256 reports/npm-stage/opsydyn-effect-spectral.tgz
```

The uncached Moon task downloads the checksum-pinned npm 11.21.3 CLI. It builds and validates the existing private Bun archive, then prepares a separate copy with the exact RC version, public installation instructions and no private flag, scripts or development dependencies. The source manifest and both tracked lockfiles stay private and unchanged. npm packs the isolated copy. The archive must match its prepared files and the private package file list.

The offline npm staging dry run checks the version and SHA-512. Only the isolated consumer lock receives the new integrity. The frozen install exercises the README, CLI, Triangle example and HTTP contracts before copying the qualified archive to `reports/npm-stage/`. Use output from a successful run only. A dry run does not prove registry authentication or generate an attestation.

See the [local rehearsal results](evidence/p15-stage.json). The [private review digest](p15-review.md) cannot authorise the public tarball. Record the commit, version and **public tarball SHA-256** shown in the Actions summary. Download the artifact and hash the extracted tarball, not the Actions zip.

## First registration and trusted publishing

The package was absent from public npm lookup on 16 December 2026. The organisation listed `opsydyn` as owner. Verify the intended maintainer with `npm whoami`, scope rights and 2FA before proceeding. Confirm the current package and publisher settings on npmjs.com.

**First staging is a public action.** [npm staged publishing](https://docs.npmjs.com/staged-publishing/) creates a public `0.0.0-stage` placeholder for a new package. Its candidate contents stay unavailable to the public until approval. Get explicit authorisation for first registration. If npm requires initial maintainer staging before publisher settings exist, use a separately reviewed bootstrap plan. Do not approve a bootstrap version lacking required provenance. There is no token fallback in the workflow.

When package settings are available, configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers/) for GitHub Actions with these values.

| Setting                                | Value                     |
| -------------------------------------- | ------------------------- |
| Owner and repository                   | `opsydyn/effect-spectral` |
| Workflow filename                      | `npm-stage.yml`           |
| Environment                            | `npm-stage`               |
| Allowed action                         | `npm stage publish` only  |
| Direct publish and dist-tag management | Both disabled             |

Create the relationship close to the first authorised run. npm documents a two-day window for initial validation. Confirm its status on npm after the first successful operation. Never enter an npm token into a workflow input.

## Request staging

1. Complete the [human reviews](p15-review.md). Identify the approved RC on main. Confirm that the successful workspace checks and rehearsal cover the exact revision. Compare its installed behaviour and public archive digest with the review record.
2. Choose **Rehearse or stage npm RC** in Actions, select `main`, choose `stage` and supply the exact RC version and 64-character lowercase SHA-256. A different version, digest or main revision requires fresh review.
3. The preparation job verifies the GitHub environment settings, matching main checks and archive. Review that run's summary before approving the GitHub environment. Only `opsydyn` is configured as reviewer. Self-review is allowed, administrator bypass is disabled and the deployment policy allows only the `main` branch.
4. The protected job uses GitHub-hosted OIDC without checking out project code. It downloads the same run's artifact, verifies its digest and manifest, then requests staging with public access, `--tag next`, `--ignore-scripts` and `--provenance`. Record the run, stage ID and digest. If interrupted, inspect the npm staging queue before retrying.

## P15.5 release decision

Using an authenticated maintainer account, inspect the [staged entry](https://docs.npmjs.com/cli/v11/commands/npm-stage/) and download it for independent digest and provenance review. Reject unexpected contents or identity. Approval with npm 2FA releases the version publicly. Require a separate human decision. After approval verify the registry integrity, provenance, repository, tag and a clean install of the exact version on Bun and Node. Stable release and promotion to `latest` remain separate decisions.
