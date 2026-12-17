# Stage Effect Spectral under next

The [workflow](../.github/workflows/npm-stage.yml) has two operations. Pull requests and default manual runs rehearse. Only an explicit `stage` dispatch on `main` can request the protected job. Neither job can approve the package on npm. The default installation tag stays untouched by the workflow.

## Version checks

The [policy](../qualification/stage-policy.sh) accepts a numeric RC or a stable `0.1.x` patch. The requested version must match both the manifest on main and the archive. For stable versions the first changelog entry must have the matching version and date and no Unreleased section. Run `bash qualification/test-stage.sh` to exercise the policy locally. A rehearsal from the RC branch cannot authorise a stable upload.

## Rehearse without registry writes

```sh
bun install --frozen-lockfile
bun moon run root:rehearse-stage
shasum -a 256 reports/npm-stage/opsydyn-effect-spectral.tgz
```

The uncached Moon task downloads the checksum-pinned npm 11.21.3 CLI. It builds and validates the existing private Bun archive, then prepares a separate copy with the exact manifest version, public installation instructions and no private flag, scripts or development dependencies. The source manifest and both tracked lockfiles stay private and unchanged. npm packs the isolated copy. The archive must match its prepared files and the private package file list.

The offline npm staging dry run checks the version and SHA-512. Only the isolated consumer lock receives the new integrity. The frozen install exercises the README, CLI, Triangle example and HTTP contracts before copying the qualified archive to `reports/npm-stage/`. Use output from a successful run only. A dry run does not prove registry authentication or generate an attestation.

See the [rehearsal and registry results](evidence/p15-stage.json). The [private review digest](p15-review.md) cannot authorise the public tarball. Record the commit, version and **public tarball SHA-256** shown in the Actions summary. Download the artifact and hash the extracted tarball, not the Actions zip.

For the [local stable rehearsal](p16-stable.md), run `bun moon run root:rehearse-stable`. The task writes a separate archive under `reports/stable-rehearsal/`. The offline dry run uses a fresh npm cache so a previous registry lookup cannot change the result. It does not check version availability. [0.1.0 is already public](p16-stable.md#publication-evidence). Do not stage it again.

## First registration and trusted publishing

The maintainer staged RC.2 under `next` with the npm CLI. The downloaded tarball matched the [RC.2 rehearsal](https://github.com/opsydyn/effect-spectral/actions/runs/49857166029) byte for byte. That first upload has no GitHub provenance. The only public version at registration was the [npm placeholder](https://www.npmjs.com/package/@opsydyn/effect-spectral) `0.0.0-stage`.

The [trusted publisher](https://docs.npmjs.com/trusted-publishers/) settings were read back from npm after registration.

| Setting                                | Value                     |
| -------------------------------------- | ------------------------- |
| Owner and repository                   | `opsydyn/effect-spectral` |
| Workflow filename                      | `npm-stage.yml`           |
| Environment                            | `npm-stage`               |
| Allowed action                         | `npm stage publish` only  |
| Direct publish and dist-tag management | Both disabled             |

The [protected validation run](https://github.com/opsydyn/effect-spectral/actions/runs/49878397097) staged RC.1 through GitHub OIDC. npm identified the actor as trusted automation. The downloaded tarball matched the reviewed digest. The [Sigstore entry](https://search.sigstore.dev/?logIndex=4440631507) identifies the workflow on main, the commit and the run. This provenance applies only to RC.1.

**RC.1 is a validation upload only. Leave it unapproved.** RC.2 remains the maintainer upload. The [RC.3 review](p15-rc3.md) covers the candidate staged from main with its own GitHub provenance. Never enter an npm token into a workflow input.

## Request staging

1. Complete the [release review](p16-stable.md#before-publishing). Identify the approved version on main. Confirm that the successful workspace checks and rehearsal cover the exact revision. Compare its installed behaviour and public archive digest with the review record.
2. Choose **Rehearse or stage npm under next** in Actions, select `main`, choose `stage` and supply the exact manifest version and 64-character lowercase SHA-256. A different version, digest or main revision requires fresh review.
3. The preparation job verifies the GitHub environment settings, matching main checks and archive. Review that run's summary before approving the GitHub environment. Only `opsydyn` is configured as reviewer. Self-review is allowed, administrator bypass is disabled and the deployment policy allows only the `main` branch.
4. The protected job uses GitHub-hosted OIDC without checking out project code. It downloads the same run's artifact, verifies its digest and manifest, then requests staging with public access, `--tag next`, `--ignore-scripts` and `--provenance`. Record the run, stage ID and digest. If interrupted, inspect the npm staging queue before retrying.

## Release decision

Using an authenticated maintainer account, inspect the [staged entry](https://docs.npmjs.com/cli/v11/commands/npm-stage/) and download it for independent digest and provenance review. Reject unexpected contents or identity. Approval with npm 2FA releases the version publicly. Require a separate human decision. After approval verify the registry integrity, provenance, repository, tag and a clean install of the exact version on Bun and Node. Stable release and promotion to `latest` remain separate decisions.
