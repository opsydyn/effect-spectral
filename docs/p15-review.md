# P15.3 · Release candidate review

**Human sign-off pending.** Review [draft #1 at d73541a](https://github.com/opsydyn/effect-spectral/commit/d73541a3f466aa41ffa5ef1072247d6c38c299a5) for `@opsydyn/effect-spectral@0.1.0-rc.2`. The version alone cannot identify this build. If the head or digest changes, repeat qualification and record a fresh decision.

```text
SHA-256  542a8c2bf574dc54dca19ad162830da5f594ecb54ac40e84ca3ab39dfc569263
```

The [Pages build](https://github.com/opsydyn/effect-spectral/actions/runs/49822798029) checks the read-only showcase. Use the installed dashboard below for search, refresh and focus testing. The offline npm pack preview matched the Bun archive on all 90 file paths and sizes. These results apply to the private rehearsal. Recheck the public archive after changing its manifest and installation instructions.

## Start the review

From this checkout with Bun 1.4.4 and Node 24.15.0, run

```sh
bash qualification/review-dashboard.sh
```

Open [API quality](http://127.0.0.1:43980/docs/quality) in Safari. The launcher builds the pinned commit in a temporary directory, verifies the archive digest, installs it with a frozen lock and starts a loopback server. Stop it with Ctrl+C. The dashboard deliberately shows **Gate blocked** from a synthetic fixture so reviewers can exercise failures. The hosted gate passed.

## Safari and VoiceOver

Record reviewer, date, macOS and Safari versions, VoiceOver settings, viewport and zoom. For each task record the announcement, focus destination and any extra navigation needed.

- [ ] Use Tab and Enter on **Skip to findings**. Confirm the heading is announced and the next Tab reaches search.
- [ ] Select **Summaries**, search for `tracks`, expand the finding and locate the suggested annotation. Distinguish the documentation warnings from the simulated trust failure.
- [ ] Activate **Re-run**. Check the query and selected filter persist. Record whether the new result is announced and whether you can return to the finding without traversing the header.
- [ ] Search for `absent`, clear the filters and confirm all five findings return.
- [ ] Under **Compatibility**, switch from **Live API** to **Preview 2.0**. Confirm the blocking change and removed `GET /albums` operation are identifiable. Open the JSON report, go back and restore **Live API**.
- [ ] Repeat at narrow width and increased zoom. Check the focus outline on **Replay mutations** and the tracks summary near the bottom edge. Verify baseline and candidate labels make sense without the arrows.

Chromium returned focus to the document body after reload and preview selection. Across 160 tab visits, no control lacked an outline or was completely off screen. Three control and viewport combinations extended less than 0.11 CSS pixels below the viewport in both colour modes. Verify actual usability with VoiceOver before accepting.

## Independent consumer review

- [ ] Identify the reviewer and consumer revision. Verify the package digest and independently select the baseline. Record its source and SHA-256. The fixture review file does not confer approval.
- [ ] Reproduce the [consumer checks](consumer-qualification.md). Review the declared readiness 503 and confirm the removal control blocks. Review the expected [RFC 9457 differences](p9-parity.md) and the limits of [composition comparison](compatibility.md#composed-schemas).
- [ ] Review the five [Postcodes.io findings](postcodes-compatibility.md) against the [exact JSON pointers and snapshot digests](evidence/p15-review.json). Decide whether nullable integer bounds on the four lookup fields and the bulk result meet the consumer contract. The comparison remains blocked. No exceptions were granted.
- [ ] Confirm whether accepting and dropping extra bulk request fields is intentional. In-memory replay forwarded only `postcodes` for sizes 1 and 100. Sizes 0 and 101 returned 400 without an upstream call. Review direct codec behaviour separately.
- [ ] Review OpenSubsonic's 175 strict findings and the two deliberate nullability changes. Record any unsupported consumer scenarios or required follow-up.

## Decision record

| Review                | Reviewer and date | Decision | Evidence, blockers and owner |
| --------------------- | ----------------- | -------- | ---------------------------- |
| Safari and VoiceOver  |                   | Pending  |                              |
| Consumer and baseline |                   | Pending  |                              |

Attach each result to the exact candidate above. Human review, merge and npm publication are separate decisions.

## Automated evidence

[Main checks](https://github.com/opsydyn/effect-spectral/actions/runs/49822463913), [draft preparation](https://github.com/opsydyn/effect-spectral/actions/runs/49822463422) and [PR checks](https://github.com/opsydyn/effect-spectral/actions/runs/49822798020) passed. GitHub tested merge revision `eaad00a` against `6d77e9f`. Both verified report archives show clean workspaces. The PR reported no regressions. Mutant Café caught 46 mutations in two runtime files, with two unviable cases and 17 sites not mutated.

The [evidence file](evidence/p15-review.json) records local consumer replays and 16 axe scans. The scans followed the [P8 procedure](p8-readiness.md#repeat-the-review) with the installed draft, synthetic blocked evidence and two simulated 503 states. Axe reported zero violations and flagged decorative arrows for review. Each arrow was hidden from the accessibility tree and had adjacent text. Contrast against white ranged from 6.53 to 7.11. The keyboard journeys ran in standard and forced colours at both widths. No spoken-output assessment or live provider test was performed.
