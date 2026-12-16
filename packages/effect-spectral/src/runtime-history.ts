import { Match, Option } from "effect";

import { escape } from "./escape.js";
import { revision } from "./runtime-review.js";
import type { RuntimeEvidence, RuntimeSnapshot } from "./runtime.js";

const revisions = {
  same: "Same revision",
  different: "Different revision",
  unknown: "Revision unknown",
};

type Row = NonNullable<RuntimeSnapshot["review"]>[number];

export function comparison(row: Row | undefined) {
  return Option.match(Option.fromUndefinedOr(row), {
    onNone: () => "",
    onSome: (result) => {
      const changes = result.changes
        .map((change) => `<strong>${escape(change)}</strong>`)
        .join(" · ");
      const baseline = (result.compared && "No regression detected") || "No matching baseline";
      return `<p>${revisions[result.revision]} · ${changes || baseline}</p>`;
    },
  });
}

type Mutation = NonNullable<RuntimeEvidence["mutation"]>;

function score(m: Mutation) {
  const total = m.caught + m.missed;
  return Match.value(total).pipe(
    Match.when(0, () => "N/A"),
    Match.orElse(
      () => m.caught + " / " + total + " (" + Math.floor((1000 * m.caught) / total) / 10 + "%)",
    ),
  );
}

function origin(m: Mutation, head?: string) {
  return Option.match(Option.fromUndefinedOr(m.binding), {
    onNone: () => "Revision unknown",
    onSome: (b) => {
      const status = revisions[revision(b.revision, head)];
      return status + " · " + escape(b.revision.slice(0, 12)) + " (" + b.workspace + ")";
    },
  });
}

function effectiveness(m: Mutation, head?: string) {
  const survivors = m.survivors.map(escape).join(", ");
  return `<div class="runtime-summary"><h3>Mutation effectiveness · ${escape(m.tool ?? "Mutant Café")} ${escape(m.version)}</h3>
 <p><strong>${score(m)}</strong> caught among conclusive results · ${m.missed} survived</p>
 <small>Report modified ${escape(m.recordedAt)} · ${origin(m, head)} · ${m.files.map(escape).join(", ")}</small>
 <p>${m.timeout} timed out · ${m.unviable} unviable · ${m.unreliable} unreliable · ${m.untested} untested · ${m.budgetSkipped} budget-skipped · ${m.notMutated} not mutated</p>
 ${(survivors && "<p>Survivor IDs (up to 20) · " + survivors + "</p>") || ""}</div>`;
}

type Check = RuntimeEvidence["checks"][number];

function totals(metrics: Check["lifecycle"]) {
  const coverage =
    metrics &&
    [metrics.states, metrics.transitions, metrics.transitionPairs]
      .map((v) => v && v.covered + "/" + v.total)
      .filter(Boolean)
      .join(" · ");
  return (coverage && " · " + coverage) || "";
}

function previousTrace(c: Check) {
  const replay = c.replay;
  const steps = "trace" in c && c.trace.events.map(escape).join(" → ");
  const tokens = [replay?.seed, replay?.path, replay?.replayPath]
    .filter((v) => v !== undefined)
    .map((v) => escape(String(v)))
    .join(" · ");
  return (steps && "<br>" + steps + ((tokens && " · Replay " + tokens) || "")) || "";
}

function historyRow(c: Check) {
  const p = c.provenance;
  return `<li><strong>${escape(c.name)}</strong> · ${c.outcome} · ${escape(c.recordedAt)} · ${escape(p?.revision.slice(0, 12) ?? "unknown")} ${p?.workspace ?? ""}
 ${totals(c.lifecycle)}${previousTrace(c)}</li>`;
}

export function history(e: RuntimeEvidence | null) {
  const runs = e?.history
    ?.map((run) => "<ul>" + run.checks.map(historyRow).join("") + "</ul>")
    .join("");
  const prior =
    e?.history &&
    `<div class="runtime-summary"><a href="#run-history" aria-controls="run-history">Previous runs (${e.history.length}) <span aria-hidden="true">↓</span></a>
    <section class="past-runs" tabindex="-1" id="run-history" aria-label="Model run history">
    <small>Newest first · States, transitions and pairs</small>${runs || "<p>No previous runs recorded.</p>"}
    <a href="#runtime">Back to runtime contracts</a></section></div>`;
  const mutation = e?.mutation && effectiveness(e.mutation, e.head);
  const missing =
    e?.history && '<div class="runtime-summary">Mutation effectiveness unavailable</div>';
  return (prior || "") + (mutation || missing || "");
}
