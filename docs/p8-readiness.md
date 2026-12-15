# P8 accessibility and release review

**Keep the candidate private.** The corrected archive passed local qualification. Axe reported zero violations across 16 scans of the installed package. Consumer acceptance, VoiceOver and hosted CI remain open. See the [machine-readable results](evidence/p8-readiness.json).

## Dashboard findings

| Check             | Observation                                                                                                                                                                                                                                           | Action                                                                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Status semantics  | At `a544e86`, axe reported `aria-allowed-role` in all 12 scans. [Quality](../packages/effect-spectral/src/dashboard.ts) and [compatibility](../packages/effect-spectral/src/comparison-dashboard.ts) now use neutral containers with `role="status"`. | The unavailable comparison uses `role="alert"`. Only status panels use the mobile icon grid, so the alert spans the available width.                               |
| Keyboard recovery | Re-run retained the query and selected filter. Both refresh and switching preview loaded a new document with focus on the body. The next Tab after switching preview went to the brand link.                                                          | Check whether a VoiceOver user can identify the new outcome without traversing the header again. Consider a result anchor if the announcement or recovery is poor. |
| Reflow and focus  | No horizontal overflow in the 16 scans. All 18 quality and 10 removal-preview tab stops at both widths stayed in view with a 3px outline. The skip link moved focus to the Findings heading, including under forced colours.                          | Repeat with a consumer using their own zoom and navigation settings.                                                                                               |
| Contrast          | The only incomplete axe check was the decorative version arrow. Its CSS colour `#565d74` on white gives about 6.53 to 1. The visible Baseline and Candidate labels identify both versions.                                                            | Retain the labels and keep the arrow hidden from assistive technology.                                                                                             |

The corrected build retained one status per normal or stale page and one alert for an unavailable comparison. The alert and stale report returned HTTP 503. Both failure states were exercised at both widths. Automated checks cannot establish spoken announcements.

### Repeat the review

Start `bun moon run dev-app:dev`. In a local Playwright Chromium context, scan the following paths at 1440 × 950 and 320 × 720. Expand the first finding or change where present. Run axe-core 4.14.1 with the tags in the evidence file. The review used a temporary installation and allowed script injection in the audit browser only. Application headers stayed unchanged.

- `/docs/quality`, `/docs/quality?tab=Summaries&q=tracks` and `/docs/quality?q=absent`
- `/docs/quality/compatibility`, then `?preview=1` and `?preview=2` on that path

For the installed-package check, use the isolated consumer printed by `root:qualify`. Mount the same demo API and previews through `HttpRouter.toWebHandler`. Use separate handlers to simulate the two failures. Supply an invalid baseline for the unavailable comparison. For stale quality, first load a successful report, simulate a rejected Spectral run during POST, restore the runner and load the page again. The [HTTP tests](../packages/effect-spectral/test/examples/http.test.ts) and [comparison tests](../packages/effect-spectral/test/examples/comparison-dashboard.test.ts) exercise these cases.

For the consumer session, record macOS and Safari versions, VoiceOver settings, spoken output and any recovery steps. Use the quality skip link, search for tracks, expand the advice, re-run and clear an empty search. Confirm the user can distinguish documentation warnings from policy failure. Then switch from Live API to Preview 2.0, locate the removed albums route, open the matching JSON report and return to Live API. Record whether the selected candidate and changed status are clear after navigation.

## Release evidence

The [release checklist](release.md) passed locally with Node 24.15.0 and Bun 1.4.4. All 13 Moon tasks and 114 tests passed. The package-only and status service checks produced the same SHA-256 digest and exercised the installed CLI on Node and Bun. The Postcodes.io and OpenSubsonic qualifications reproduced that digest. The corrected Postcodes.io comparison still blocks on five expected findings. The archive checks verified the private flag, MIT attribution, file inventory, declarations, entry points and installed build.

The status service returned 200 when ready and a declared 503 with a reason when unavailable. Removing 503 blocked comparison at the expected pointer. The success schema allows either boolean, although the healthy handler emits `true`. Ask the consumer whether 200 must guarantee `ready: true` before approving the baseline. The checked-in digest is a fixture.

No Git remote was configured. The [workflow](../.github/workflows/check.yml) runs local-equivalent checks on Ubuntu but the hosted result is unverified. Confirm repository and registry ownership, obtain independent baseline and [Postcodes.io review](postcodes-compatibility.md), and require explicit human release approval. Repeat package verification after any markup change because the digest will change.
