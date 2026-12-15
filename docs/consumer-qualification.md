# Consumer qualification

**Local result for 0.0.0** — The private tarball passed the documentation checks below. The compatibility checker rejected the composed OpenSubsonic schemas. Keep that consumer's compatibility gate disabled until its schema shapes are supported and reviewed.

## Reproduce

Use the versions pinned in `.prototools`, Bash, Git, shasum and diff. The [uncached script](../qualification/run.sh) reads committed files at fixed revisions. Set `MLEKO_ROOT` and `ROSTERIUM_ROOT` to trusted local Git checkouts if they live outside the default sibling folders `../widmo` and `../40k-builder`.

```sh
bun install --frozen-lockfile
bun run check
bun moon run root:qualify
```

The last task prints a private temporary directory and the SHA-256 hashes. It builds a tarball, installs it with the separate [consumer lockfile](../qualification/bun.lock), and compares the installed dist directory with the local build. It stages two TypeScript test templates beside the external sources, runs strict TypeScript including dependency declarations, and applies Oxlint, Oxfmt and Fallow to the probes. The task keeps its temporary directory for inspection. Keep that directory private because it contains consumer code. The task runs locally outside the default CI graph because the checkouts are separate repositories.

## What the runs establish

| Consumer                           | Runtime                                  | Observations                                                                                                                              |
| ---------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Rosterium status handlers          | Bun 1.4.4, Effect 4.2.1                  | Health, readiness, Scalar, generated JSON, quality page, JSON report and refresh succeeded. The unmounted quality page returned 404.      |
| Mleko OpenSubsonic 1.16.1 contract | Bun 1.4.4 and Node 24.15.0, Effect 4.2.1 | Both runtimes found 172 operations across 87 paths. Strict enforcement returned 78 findings. The HTTP report matched the threshold error. |

**Rosterium.** The temporary copy exports the existing private API and sets `openapiPath` on its builder. The original handlers run with an in-memory readiness service that returns true. The five recommended findings drop to four after adding `OpenApi.Description` to the API. The other findings stay identical. The served spec matches the audited document. Comparing the same document passes, and deleting GET /v1/ready in a clone produces one removal. This exercises the Web handler without opening a socket or contacting a catalogue.

Rosterium pins Effect 4.0.1. The main task tests its source on 4.2.1. A separate exploratory run of the status checks succeeded on 4.0.1 with the matching platform-node-shared version forced as in the consumer lock. A fresh unconstrained install selected an incompatible platform dependency. The library peer range remains `^4.2.1`. Treat 4.0.1 as unqualified.

**Mleko.** The unchanged generated contract has all 172 summaries, 172 operation descriptions and 97 eligible error descriptions. Strict policy reports 16 group descriptions and 62 named schema descriptions missing. Review these in the source specification or generator before regenerating. The probe mounts Scalar and quality routes around the contract. It does not start a music server or perform authentication.

The comparison probe verifies the expected typed refusal on `allOf` even for identical snapshots. A passing qualification task therefore includes evidence of a known unsupported case. Never translate that error into a compatible result.

## Before publishing

- Review the [recorded evidence](evidence/p5.json) and findings with consumer owners. Select an independently approved baseline and protect its digest and exceptions.
- Run the locked checks on a clean hosted runner with approved access to the consumer commits. This checkout has no configured Git remote.
- Decide whether compatibility support for composed schemas is required for the intended release. Until then, restrict adoption to the [documented comparison scope](compatibility.md).
- Keep the package private until a version, licence, distribution documentation and release approval are in place. Update the tarball name and isolated lockfile together when changing the version.
