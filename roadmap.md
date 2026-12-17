# Effect Spectral roadmap

The [project brief](project.md) defines the product. Each milestone below has an observable exit condition. A checked box records local evidence only unless stated otherwise.

## P0 · Reproducible workspace

- [x] Initialise a private Bun workspace, pin Node, Bun and Moon in Proto, and run the Moon quality graph.
- [x] Load the Effect 4 rules from @opsydyn/oxlint-effect including strict DDD. Run Oxfmt and Fallow.
- [x] Record the contract boundary in [ADR 0001](docs/adr/0001-lint-effect-contracts.md).
- [ ] Independently review the expected diagnostics.
- [ ] Verify a frozen install in a clean checkout on CI. Record tool versions, wall time and logs.

## P1 · Lint a contract without a server

**Local exit verified** — The [packed consumer and mutation results](docs/evidence/p1.json) cover the initial documentation rules. Ruleset and engine failure tests use injected faults. Full Elysia fixture parity remains open before any shared extraction.

1. Start with a failing Effect-native test for a missing summary. Generate the document with `OpenApi.fromApi` and run Spectral on the object.
2. Check a clean fixture and a broken fixture covering API and operation descriptions. Preserve operation IDs, including overrides, and escape JSON Pointer segments.
3. Keep `lint` report-only. Introduce `check` for configurable severity thresholds including a report-only mode. Test generation failures, invalid rulesets and lint engine failures separately.
4. Compare fixtures with Elysia before deciding whether to extract any shared code. No Elysia peer dependency.

**Exit** — A consumer imports the package, reproduces the missing-docs findings, fixes them with Effect annotations and sees a clean result. Verify installed package behaviour on Node and Bun separately.

## P2 · Serve quality beside documentation

**Local exit verified** — [ADR 0002](docs/adr/0002-serve-quality.md) and [local evidence](docs/evidence/p2.json) cover the dev service, HTML and JSON routes, cache lifecycle and Chromium journeys. Hosted CI and independent review remain open.

The reference implementation lives in `apps/dev-app`. Mount Scalar, the generated JSON and opt-in HTML and JSON quality routes. Share one run between concurrent readers. Explicitly handle invalidation, cancellation and refresh failure. Never serve raw local files or secrets.

**Exit** — Compare served OpenAPI to lint input. Playwright exercises filtering, navigation and reruns. Test that default production configuration exposes no diagnostics. Model idle, running, success and failed refreshes before building caching.

## P3 · Actionable guidance and governance

**Implementation verified locally** — The report and dashboard share Effect recommendations and [coverage definitions](README.md#read-coverage-and-recommendations). See [coverage evidence](docs/evidence/p3-coverage.json).

[ADR 0003](docs/adr/0003-publication-policy.md) covers presets, overrides and the consumer-owned artifact writer. See the [migration guide and Bruno assessment](docs/publication.md) and [policy evidence](docs/evidence/p3-policy.json). Independent review of recommendations against a consumer contract and hosted CI verification remain open.

**Exit** — Human-reviewed recommendations apply to real contracts, CI distinguishes policy failure from tool failure, and consumers can adopt rules incrementally. Publish migration guidance and baseline timings before release.

## P4 · Contract evolution

**Extended comparison verified locally** — [Compare versioned snapshots](docs/compatibility.md) for operation, request, response and nested schema changes. Reviews pin the baseline and bind new rule exceptions to the candidate. See the [initial trial](docs/evidence/p4-trial.json) and [extended checks](docs/evidence/p4-evolution.json). Independent review of a real baseline and qualification against broader changes remain open. Consider Effect 3 only with a separate consumer matrix.

## P5 · Consumer adoption and release qualification

**Local package checks passed.** P6 addresses the original composition gap. The [original P5 trial](docs/evidence/p5.json) covered Rosterium and Mleko. P7 moves the primary check into this workspace.

- [x] Install the tarball outside the workspace, verify build parity and typecheck the consumer.
- [x] Exercise handler isolation, Scalar, OpenAPI parity, refresh and a deliberate removal.
- [x] Check a generated contract on Bun and Node and record unsupported schema composition.
- [ ] Obtain consumer review and an approved baseline. Confirm release scope for composed schemas.
- [ ] Verify the release candidate on hosted CI and obtain human approval before publishing.

## P6 · Composed schemas

**Local comparison and consumer checks** — [Composition rules](docs/compatibility.md#composed-schemas) cover allOf, anyOf and oneOf, including nested references and branch reordering. [P6 evidence](docs/evidence/p6.json) records the OpenSubsonic regression and a deliberate change to a shared response. Logical equivalence of arbitrary JSON schemas remains outside scope.

## P7 · Private release candidate

- [x] Prepare the [private candidate](docs/release.md) with standalone documentation, a changelog and an explicit distribution status.
- [x] Check the installed archive, its declarations and README examples on Bun and Node without private consumer checkouts.
- [x] Compare the live status app with a pinned v1 fixture and verify that dropping 503 blocks the candidate. Record the [local qualification evidence](docs/evidence/p7.json).
- [x] Add optional [Postcodes.io migration and OpenSubsonic probes](docs/consumer-qualification.md).
- [x] Include the MIT licence and verify attribution to Alan P Currie in the packed archive.
- [ ] Confirm repository ownership, review the readiness failure contract and obtain independent baseline approval.
- [ ] Verify hosted CI and obtain human authorisation before distribution.

## P8 · Developer experience and release readiness

- [x] Refresh the quality dashboard beside Scalar. Show the API title, coverage and policy result. Keep filters on rerun and exercise keyboard navigation, mobile reflow, stale data and clean reports.
- [x] [Review local accessibility and release readiness](docs/p8-readiness.md) on `a544e86` and reproduce the private archive twice.
- [x] Correct dashboard status and alert semantics. [Rescan the installed archive](docs/evidence/p8-readiness.json) including unavailable comparison and stale refresh states.
- [ ] Review the [desktop](docs/screenshots/dashboard.png) and [mobile](docs/screenshots/mobile.png) journeys with a consumer and verify VoiceOver behaviour.
- [x] Show [compatibility changes](docs/compatibility.md#dashboard), affected operations and remediation for live contracts and optional previews.
- [x] Package a [standalone CLI](packages/effect-spectral/README.md#standalone-cli) for linting and comparison outside the workspace.
- [x] [Investigate Postcodes.io](docs/postcodes-compatibility.md) on both pinned runtimes and reproduce the strict decoder failure.
- [x] Close the four lookup response shapes and replay single and bulk results against the strict beta decoder locally.
- [x] Isolate the seven remaining findings and verify bulk forwarding with a local Fetch recorder.
- [ ] Obtain consumer review of the exact candidate, response bounds and bulk accept-and-ignore behaviour.
- [x] Ignore redundant object intersections and equivalent singleton unions. Recheck the five remaining Postcodes.io findings and the OpenSubsonic regression.
- [x] Run Mutant Café and [review survivors](docs/evidence/p8-mutation.json). Keep unviable and skipped cases visible before hosted CI and release review.

## P9 · API governance and Elysia parity

- [x] P9.1 · Add [seven Problem Details rules](docs/problem-details.md), preserve recommended behaviour, exercise the native Effect encoder and replay both consumer contracts. [Local evidence](docs/evidence/p9-problems.json).
- [x] P9.2 · Add the [server preset](docs/server-policy.md) and compare operation IDs, grouping, successful responses, contact and server metadata with Elysia. Test the wider Spectral OAS rules against generated Effect contracts before adopting them. [Local evidence](docs/evidence/p9-server.json).
- [x] P9.3 · Prove [typed operation rules](packages/effect-spectral/README.md#trusted-operation-rules) with an installed consumer. Define collision, error, timeout and trust behaviour in [ADR 0003](docs/adr/0003-publication-policy.md#p93-amendment). External discovery remains unsupported. [Local evidence](docs/evidence/p9-custom.json).
- [x] P9.4 · [Separate adoption, malformed declarations and uninspected checks](docs/problem-details.md#review-the-dashboard). Link findings to standard sections and keep incomplete reviews visible when policy passes. [Local evidence](docs/evidence/p9-dashboard.json).
- [x] P9.5 · [Share behavioural fixtures and probe real handlers](docs/p9-parity.md). Repeat mutation and consumer qualification before release review. [Local evidence](docs/evidence/p9-parity.json). Human release approval remains open.

## P10 · Runtime contract verification

- [x] Add [typed verification for buffered responses](docs/runtime-verification.md) with endpoint selection, declared successes and failures, encoded JSON and text, empty responses and explicit scenario expectations.
- [x] Exercise status, content type and body drift alongside the independent P9 assertions. Verify a middleware-generated 400 and a handler with two representations.
- [x] Replay generated problem statuses, scoped mutation testing and installed cross-framework qualification. [Local evidence](docs/evidence/p10-response.json).
- [x] Verify declared headers, bound cloned reads and detect generated OpenAPI response drift after overrides. [Extension evidence](docs/evidence/p10-contract.json).
- [x] Check declared HEAD and GET fallback, finite and sampled NDJSON, server-sent events and raw byte streams. [Stream evidence](docs/evidence/p10-stream.json).
- [x] Verify [SSE recovery and HTTP/1.1 WebSocket upgrades](docs/transport-verification.md), including cursor replay, cancellation during each phase, nonce validation and subprotocol negotiation. [Transport evidence](docs/evidence/p10-transport.json).
- [x] Verify [WebSocket conversations](docs/transport-verification.md#verify-complete-websocket-messages), ordered directional schemas, close codes and XState v6 lifecycle coverage. [Conversation evidence](docs/evidence/p10-conversation.json).

Raw frame fragmentation, masking, negotiated extensions and application-specific correlation across messages remain outside these checks.

## P11 · Runtime evidence dashboard

- [x] Attach versioned, optional runtime checks to the shared quality snapshot. Preserve static policy results and label stale, missing and invalid evidence.
- [x] Present lifecycle coverage, ordered traces, expected and observed states and replay metadata. Keep controls separate from real failures.
- [x] Exercise the [dashboard](docs/runtime-dashboard.md) with a live in-process handler and the recorded P10 WebSocket model. Check narrow screens, keyboard access and the installed package. [Local evidence](docs/evidence/p11-dashboard.json).
- [x] P11.1 · Generate versioned WebSocket and cache lifecycle reports with Moon, Vitest and XState v6. Display Git and tool provenance, per-module counts and age at inspection. [Run and replay](docs/runtime-dashboard.md#generate-model-evidence) · [Local evidence](docs/evidence/p11-generation.json).
- [x] P11.2 · [Keep five prior runs and check Git HEAD](docs/runtime-dashboard.md#compare-runs), replay saved XState failures and show Mutant Café effectiveness alongside coverage. [Local evidence](docs/evidence/p11-history.json).
- [x] P11.3 · [Consolidate CI evidence](docs/ci-evidence.md), bind mutation outcomes to Git and gate regressions against the exact main base. [Local evidence](docs/evidence/p11-ci.json).
- [x] P11.4 · [Inspect Triangle of Trust reports](docs/ci-evidence.md#review-in-the-dashboard) in HTML and JSON. Show PR regressions, survivors and keyboard-accessible replay commands. [Local evidence](docs/evidence/p11-trust-dashboard.json).
- [ ] Verify hosted artifact publication and download on a main run and a PR. Rehearse a blocked regression before enabling required checks.

## P12 · Dashboard fault injection and exploration

- [x] Exercise the shared cache with Tear under overlapping requests, cancellation, inspection failure, runtime timeout and retry. Record and replay scheduler choices.
- [x] Include the bounded simulation campaign in workspace checks and the trust report. Verify concurrent HTTP readers and replay a deliberate stale-report regression.
- [x] Trial a bounded Bombadil session on loopback and rerun the saved trace. [Assessment](docs/dashboard-simulation.md) · [Local evidence](docs/evidence/p12.json).
- [x] P12.1 · [Check refresh progress](docs/dashboard-simulation.md#explore-the-ui-separately), detect a stalled submit, shrink and replay violations, and surface nightly summaries separately from PR gates. [Local evidence](docs/evidence/p12-exploration.json).
- [ ] Verify the scheduled Linux run, artifact retrieval and dashboard import on a hosted checkout.

## P13 · Consumer adoption

- [x] Export portable v1 evidence through Effect and JSON Schema. Validate files with the CLI on Bun and Node.
- [x] Ship opt-in inherited Moon tasks and a [minimal Effect HTTP service](docs/consumer-adoption.md) with the private tarball.
- [x] Exercise the packed consumer and a deliberate contract mismatch. [Local evidence](docs/evidence/p13.json).
- [x] P13.1 · Exercise a [Postcodes.io producer and offline regression gate](docs/consumer-adoption.md#postcodesio-consumer-gate) with the packed dashboard on Bun and Node. [Local results](docs/evidence/p13-postcodes.json).
- [x] P13.2 · [Replay the same Postcodes.io property on two Git revisions](docs/consumer-adoption.md#compare-postcodesio-revisions) and compare digest-bound Mutant Café results.
- [x] P13.3 · [Review consumer comparisons](docs/consumer-adoption.md#review-the-consumer-comparison) in the dashboard with pinned replay, survivor IDs and evidence gaps. [Local evidence](docs/evidence/p13-consumer-dashboard.json).
- [ ] Verify the consumer workflow on a hosted PR after independent review of both checkouts.

## P14 · Reusable service profiles

- [x] Evaluate service-owned profiles and configurable mutation thresholds against portable evidence in Effect, the CLI and Moon.
- [x] [Display independent service decisions](docs/consumer-adoption.md#service-gates) for Ping and Postcodes.io with isolated missing or malformed inputs. [Local results](docs/evidence/p14.json).
- [x] Exercise both profiles from the private tarball and verify an increased property minimum blocks the same candidate.
- [x] P14.1 · [Discover services from a local manifest](docs/consumer-adoption.md#discover-services-from-a-registry) and filter by service, verdict and evidence age. [Local checks](docs/evidence/p14-registry.json).
- [x] P14.2 · [Enforce registry policies in CI](docs/consumer-adoption.md#enforce-the-registry-in-ci), opt into freshness gates and emit a consolidated regression report. [Local results](docs/evidence/p14-registry-gate.json).
- [x] P14.3 · [Pin registry revisions and verify artifacts](docs/consumer-adoption.md#verify-registry-integrity), compare service outcomes and block removals. [Local results](docs/evidence/p14-integrity.json).
- [ ] Verify independently produced reports and reviewed policies against the exact revisions of a hosted pull request.

## P15 · Release engineering

- [x] P15.1 · [Prepare private package metadata and automate version qualification](docs/release.md#release-gates). [Local rehearsal](docs/evidence/p15-candidate.json).
- [x] Verify public GitHub repository access and issue links.
- [x] Verify the npm scope owner. The public npm organisation lists `opsydyn` as owner.
- [x] Verify the npm maintainer and staging access for `opsydyn`.
- [x] P15.2 · [Rehearse Release Please drafts](docs/release.md#rehearse-a-draft-release-pr) with changelog and lockfile updates. [Local results](docs/evidence/p15-release-pr.json).
- [x] P15.3 · Qualify draft `d73541a` on hosted CI, verify the main comparison and replay installed consumer and accessibility checks. [Evidence](docs/evidence/p15-review.json).
- [ ] P15.3 · Complete [Safari VoiceOver and independent consumer sign-off](docs/p15-review.md) for the reviewed digest.
- [x] P15.4 · [Prepare and qualify an npm staging archive](docs/npm-stage.md) with a protected GitHub environment, stage-only workflow and [staging evidence](docs/evidence/p15-stage.json).
- [x] P15.4 · Register the package, verify the staged RC.2 archive and configure stage-only GitHub trust.
- [x] P15.4 · Verify [RC.1 staging through GitHub OIDC](https://github.com/opsydyn/effect-spectral/actions/runs/49878397097) with [Sigstore provenance](https://search.sigstore.dev/?logIndex=4440631507). RC.1 is for validation only.
- [x] P15.5 · [Stage RC.3 with GitHub provenance](docs/p15-rc3.md) and compare the npm download with both rehearsals. [Evidence](docs/evidence/p15-rc3.json).
- [x] P15.5 · Publish [RC.3 under `next`](docs/p15-rc3.md#public-verification) with human approval and verify installation.

## P16 · Public onboarding and first stable release

[0.1.0 on npm](https://www.npmjs.com/package/@opsydyn/effect-spectral/v/0.1.0) shipped on 16 December 2026. [Publication evidence](docs/p16-stable.md#publication-evidence) covers the public tarball, provenance and default installation.

- [x] P16.1 · [Test the RC.3 install](docs/p16-stable.md#p162-results--16-december-2026) with npm and Bun. Run the first endpoint independently on both runtimes. Pin both commands in the packed guide.
- [x] P16.2 · [Rehearse 0.1.0 locally](docs/p16-stable.md) and compare the archive with published RC.3. Preserve the RC-only live policy. [Evidence](docs/evidence/p16.json).
- [x] P16.3 · [Align with native Effect Problem Details](docs/problem-details.md#verify-before-decoding). Preserve strict RFC 9457 findings and verify native responses before decoding.
- [x] P16.3 follow-up · [Review API and tooling compatibility](docs/p16-stable.md#compatibility-review--16-december-2026) and replay consumer and keyboard checks. [Evidence](docs/evidence/p16-compatibility.json).
- [x] [Record the 0.1.0 preparation decision](docs/p16-stable.md#maintainer-decision). Retain `effect@^4.2.1`, plan staging under `next` and accept the consumer and accessibility limitations without waivers.
- [x] P16.4 · Prepare the [local stable proposal](docs/p16-stable.md#p164--local-proposal), release notes and protected publisher checks for 0.1.0 under `next`.
- [x] P16.4 · Clear the RC.3 pending label and review the five-file [release PR #2](https://github.com/opsydyn/effect-spectral/pull/2). Match the hosted rehearsal to the local archive.
- [x] P16.5 · Merge and [qualify main](https://github.com/opsydyn/effect-spectral/actions/runs/49921736668). [Stage 0.1.0](https://github.com/opsydyn/effect-spectral/actions/runs/49923666665) through GitHub OIDC under `next` and verify the signed provenance.
- [x] P16.6 · Publish under `next`, verify clean npm and Bun installs and compare public bytes and provenance. Promote to `latest` and test the unversioned npm install. [Public release record](docs/evidence/p16-publication.json).

## P17 · Release sustainability and adoption

- [x] P17.1 · [Rehearse the next patch](docs/release.md#rehearse-a-draft-release-pr) from the verified stable merge. Reject skipped patches and digest mismatches. Verify the [local 0.1.1 proposal](docs/evidence/p17-patch.json) and clear the pending label on merged PR #2. The patch remains unpublished.
- [x] P17.2 · Use the Node 24 checkout and setup-node revisions pinned by the protected npm workflow for workspace checks, Pages, exploration and draft qualification. Keep Node 24.15.0 and Bun 1.4.4 as the project toolchain.
- [ ] P17.3 · Record a manual Safari and VoiceOver review of the quality dashboard.
- [ ] P17.4 · Investigate the five Postcodes.io findings, rerun the comparison without waivers and qualify another Effect HTTP consumer.

## Assurance work alongside each milestone

Use inherited Moon tasks scoped to participating projects. This table is the target schedule. Only tasks present in Moon configuration are executable. Leave caching off until lockfiles, toolchains, configs, seeds and all source inputs are hashed. Never cache fresh exploration.

| Task                 | Tool and adoption                                              | Trigger                              | Deliberate fault to demonstrate                          |
| -------------------- | -------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------- |
| test                 | Vitest and @effect/vitest                                      | PR                                   | Drop a finding or swallow a generation failure           |
| test-properties      | fast-check                                                     | PR                                   | Reverse threshold comparison or corrupt pointer escaping |
| test-model           | [XState 6 beta and @xstate/test](docs/evidence/xstate-v6.json) | PR                                   | Accept an illegal refresh transition                     |
| test-e2e             | Playwright                                                     | PR                                   | Break navigation or filter results                       |
| test-explore         | Bombadil trial                                                 | Nightly                              | Deadlock controls after reruns                           |
| test-simulation      | Tear trial                                                     | Bounded PR and nightly               | Late completion overwrites latest result                 |
| test-mutation-effect | Mutant Café first                                              | Changed code and weekly              | Suppress a typed error, then weaken its assertion        |
| test-mutation        | Stryker trial for uncovered operators                          | Changed code and weekly if justified | Alter a comparison missed by the Effect trial            |

Treat these fault detections as hypotheses until demonstrated. Check current releases, source, platform and peer requirements before enabling each integration. Separate candidate enumeration from executed mutations. Record unsupported cases without substituting a passing placeholder.

### Trust report acceptance

Store a versioned JSON artifact with revision, tool versions, durations, example results, property counts and seeds, model states and transitions, exploration and simulation runs, mutation counts and scores with denominators, survivors, failure traces, replay tokens and known gaps. Distinguish skipped, unsupported, failed and passed. Reproduce a deliberate failure from the artifact before gating merges. Shrink failures, retain regression cases and obtain human review.
