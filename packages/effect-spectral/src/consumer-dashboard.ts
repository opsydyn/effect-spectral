import { Match, Schema } from "effect";

import { escape } from "./escape.js";
import type { consumerComparison, RuntimeSnapshot } from "./runtime.js";

type Comparison = typeof consumerComparison.Type;
type Sample = Comparison["before"];

function result(name: string, s: Sample) {
  const ids = s.survivors.map((id) => `<li><code>${id}</code></li>`).join("");
  const more = s.missed - s.survivors.length;
  const remaining = (more && `<p>${more} more in raw results</p>`) || "";
  return `<div><h3>${name} · <code title="${s.revision}">${s.revision.slice(0, 12)}</code></h3>
 <p>Seed ${s.seed} · ${s.runs} runs</p>
 <strong>${s.caught}/${s.caught + s.missed} caught</strong> · ${s.missed} survived · ${s.unviable} unviable
 <p>Mutant Café ${escape(s.version)}</p>${(ids && "<ul>" + ids + "</ul>") || ""}${remaining}</div>`;
}

function recorded(r: Comparison) {
  const badge =
    (r.passed && '<span class="outcome" data-result="passed">No regression</span>') ||
    '<span class="outcome" data-result="failed">Comparison blocked</span>';
  const reasons = r.reasons.map((s) => `<li>${escape(s)}</li>`).join("");
  return `<div class="trust-source">${badge}<span>Postcodes.io · Typed error guards</span><small>Recorded ${r.recordedAt}</small></div>
 ${(reasons && '<div class="runtime-summary"><ul>' + reasons + "</ul></div>") || ""}
 <div class="trust-grid">${result("Baseline", r.before)}${result("Candidate", r.after)}</div>
 <div class="runtime-summary"><strong>Evidence gaps</strong><p>Mutation testing covers only Errors.ts. Unviable mutations are excluded. Lookup tests use offline fixtures. No exploration evidence.</p>
 <a href="#consumer-replay">Replay property and mutations ↗</a></div>
 <div id="consumer-replay" tabindex="-1" class="trust-action"><strong>Run from the Effect Spectral workspace</strong>
 <code>POSTCODES_BASE=${r.before.revision} POSTCODES_HEAD=${r.after.revision} bun moon run root:trust-postcodes</code>
 <p>Uses the current test files. Compare their SHA-256 digest with the recorded harness before interpreting results.</p>
 <code>${r.harness}</code><a href="#consumer">Back to comparison</a></div>`;
}

const ready = Schema.is(Schema.Literal("ready"));

export function consumerPanel(runtime?: RuntimeSnapshot) {
  const body = Match.value(runtime?.evidence?.consumer).pipe(
    Match.when(undefined, () => ""),
    Match.when(
      "invalid",
      () =>
        '<p class="runtime-warning">Invalid consumer comparison. Rebuild the report and refresh.</p>',
    ),
    Match.when(
      "missing",
      () =>
        '<p class="runtime-summary">No Postcodes.io comparison. Run <code>bun moon run root:trust-postcodes</code> and refresh.</p>',
    ),
    Match.orElse(recorded),
  );
  const warning =
    runtime &&
    !ready(runtime.state) &&
    '<p class="runtime-warning">Refresh failed. Showing the previous comparison.</p>';
  return (
    (body &&
      `<section class="overview trust consumer" aria-labelledby="consumer"><div class="runtime-head"><h2 id="consumer" tabindex="-1">Consumer comparison</h2></div>${warning || ""}${body}</section>`) ||
    ""
  );
}
