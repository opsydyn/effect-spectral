import { Match, Option, Schema } from "effect";

import { escape } from "./escape.js";
import { revision } from "./runtime-review.js";
import type { RuntimeSnapshot, trustReport } from "./runtime.js";

type Report = typeof trustReport.Type;
type Model = Report["runtime"]["checks"][number];

function list(items: readonly string[]) {
  return (
    (items.length && `<ul>${items.map((s) => "<li>" + escape(s) + "</li>").join("")}</ul>`) || ""
  );
}

function suite(name: string, value: Report["verify"]["examples"]) {
  return Option.match(Option.fromNullishOr(value), {
    onNone: () => `<p>${name} unavailable</p>`,
    onSome: (t) =>
      `<p>${name} · ${t.passed} passed${(t.complete && " ") || `, ${t.failed} failed, ${t.skipped} skipped · incomplete`}</p>`,
  });
}

function link(key: string, text: string) {
  return `<a href="#trust-${key}">${text} ↗</a>`;
}

function mutations(r: Report) {
  return Option.match(Option.fromNullishOr(r.mutate.outcomes), {
    onNone: () => "<p>Mutation evidence unavailable</p>",
    onSome: (m) => {
      const total = m.caught + m.missed;
      const score =
        (total && `${m.caught}/${total} caught (${Math.floor((1000 * m.caught) / total) / 10}%)`) ||
        "No conclusive outcomes";
      const ids = m.survivors.map((id) => `<code>${escape(id)}</code>`).join(" ");
      return `<p>${score} · ${m.missed} survived</p><small>${m.unviable} unviable · ${m.notMutated} not mutated · ${m.timeout + m.unreliable + m.untested + m.budgetSkipped} incomplete</small>
 ${(ids && `<p>Survivor IDs (${m.survivors.length} shown)</p>${ids}`) || ""}`;
    },
  });
}

function dimensions(r: Report) {
  const { specify, verify, attack } = r;
  return `<div class="trust-grid">
 <div><h3>Specify</h3>${suite("Properties", specify.properties)}${suite("Models", specify.modelSuite)}
 ${link("models", "Replay models")} ${link("properties", "Replay properties")}</div>
 <div><h3>Verify</h3>${suite("Examples", verify.examples)}${suite("Dashboard", verify.dashboard)}${suite("Compatibility", verify.compatibility)}</div>
 <div><h3>Attack</h3><p>Exploration · ${escape(attack.exploration)}</p><p>Simulation · ${escape(attack.simulation)}</p>${(attack.traces && link("simulation", "Replay simulation")) || ""}</div>
 <div><h3>Mutate</h3>${mutations(r)}${link("mutation", "Replay mutations")}</div></div>`;
}

function baseline({ expected, actual, changes }: Report["comparison"]) {
  function summary(sha: string) {
    const status = Match.value(actual).pipe(
      Match.when(null, () => "Baseline unavailable"),
      Match.when(sha, () => (changes.length && "Comparison flagged") || "No regression detected"),
      Match.orElse((other) => "Wrong baseline · " + other.slice(0, 12)),
    );
    return `PR against main · ${sha.slice(0, 12)} · ${status}`;
  }

  return Option.match(Option.fromNullishOr(expected), {
    onNone: () => "No PR baseline requested",
    onSome: summary,
  });
}

function explanation(c: Report["comparison"]) {
  return Match.value(c).pipe(
    Match.when(
      (v) => !v.expected,
      () => "",
    ),
    Match.when(
      (v) => !v.actual,
      () => "Restore a successful main artifact for the exact base revision before comparing.",
    ),
    Match.when(
      (v) => v.actual !== v.expected,
      () =>
        "The downloaded revision differs from the requested base. Restore the matching main artifact.",
    ),
    Match.when(
      (v) => v.changes.length > 0,
      () =>
        "Read each change from main to this run. Review coverage losses against the allowed drop and replay any surviving mutations.",
    ),
    Match.orElse(() => ""),
  );
}

function review(r: Report) {
  const { policy: p, gate, comparison: c } = r;
  const reasons = gate.reasons.filter((reason) => !c.changes.includes(reason));
  return `<div class="runtime-summary"><strong>${baseline(c)}</strong>
 ${list(c.changes)}${list(reasons)}<p>${explanation(c)}</p>
 <small>Mutation minimum ${p.minimumMutationPercent}% · Allowed drop in percentage points — coverage ${p.maximumCoverageDrop}, mutation ${p.maximumMutationDrop}</small></div>`;
}

function replay(key: string, command: string, body: string) {
  return `<div class="trust-action" tabindex="-1" id="trust-${key}"><strong>Run from the workspace root</strong>
 <code>${command}</code>${body}<a href="#trust">Back to Triangle of Trust</a></div>`;
}

function counts(m: Model) {
  const c = m.lifecycle;
  const pairs = c?.transitionPairs;
  const measured = pairs && ` · Pairs ${pairs.covered}/${pairs.total}`;
  return (
    (c &&
      `States ${c.states.covered}/${c.states.total} · Transitions ${c.transitions.covered}/${c.transitions.total}${measured || ""}`) ||
    ""
  );
}

function seedInfo(values: NonNullable<Model["replay"]>) {
  const path = values.path && " · Path " + escape(values.path);
  const replayPath = values.replayPath && " · Replay path " + escape(values.replayPath);
  return `Seed ${values.seed ?? "unknown"} · ${values.runs ?? "?"} runs${path || ""}${replayPath || ""}`;
}

function trace(m: Model) {
  const fault = m.trace;
  const steps = fault && [fault.reason, ...fault.events].map(escape).join(" → ");
  const seed = Option.match(Option.fromUndefinedOr(m.replay), {
    onNone: () => "No seed recorded",
    onSome: seedInfo,
  });
  return `<p>${escape(m.name)} · ${m.outcome} · ${seed}</p><small>${counts(m)}</small><small>${steps || ""}</small>`;
}

function workspace({ expected }: Report["comparison"]) {
  return Option.match(Option.fromNullishOr(expected), {
    onNone: () =>
      replay("all", "bun run trust", "<p>Refresh the dashboard after the run completes.</p>"),
    onSome: (sha) =>
      replay(
        "all",
        "TRUST_BASE=" + sha + " bun run trust",
        "<p>First restore the matching main artifact under reports/main/. Refresh after the run completes.</p>",
      ),
  });
}

function simulation({ traces }: Report["attack"]) {
  const trials = traces ?? [];
  const failures = trials.filter((t) => !passed(t.status));
  const rows = failures.map(
    (t) => "Seed " + t.seed + " · " + t.events.join(" → ") + " · " + t.snapshots.join(" → "),
  );
  const seeds = trials.map((t) => t.seed).join(", ");
  return (
    (traces &&
      replay(
        "simulation",
        "bun moon run effect-spectral:test-simulation",
        "<p>Recorded seeds · " + seeds + "</p>" + list(rows),
      )) ||
    ""
  );
}

const passed = Schema.is(Schema.Literal("passed"));

function actions(r: Report) {
  const campaigns = r.specify.properties?.campaigns ?? [];
  const properties = campaigns.map(
    (c) => `${c.name} · Seed ${c.seed} · ${c.numRuns} runs · ${c.status}`,
  );
  const scope = r.mutate.scope.map(escape).join(", ");
  return (
    replay(
      "models",
      "bun moon run effect-spectral:test-model",
      r.runtime.checks.map(trace).join(""),
    ) +
    replay("properties", "bun moon run effect-spectral:test-properties", list(properties)) +
    replay(
      "mutation",
      "bun moon run root:trust-mutation",
      `<p>Rerun the scope and compare survivor IDs · ${scope}</p>`,
    ) +
    simulation(r.attack) +
    workspace(r.comparison)
  );
}

function recorded(r: Report, head?: string) {
  const status = {
    same: "Same revision",
    different: "Different revision",
    unknown: "Revision unknown",
  }[revision(r.revision, head)];
  const badge =
    (r.gate.passed && '<span class="outcome" data-result="passed">Gate passed</span>') ||
    '<span class="outcome" data-result="failed">Gate blocked</span>';
  return `<div class="trust-source">${badge}<span>${(r.ci && "CI") || "Local"} · ${r.revision.slice(0, 12)} (${r.workspace}) · ${status}</span>
 <small>${r.generatedAt} · ${Math.round(r.durationMs / 1000)}s</small></div>
 ${review(r)}${dimensions(r)}<div class="trust-gaps">${list(r.gaps)}</div>${actions(r)}`;
}

const ready = Schema.is(Schema.Literal("ready"));

export function trustPanel(runtime?: RuntimeSnapshot) {
  const data = runtime?.evidence;
  const content = Match.value(data?.trust).pipe(
    Match.when(undefined, () => ""),
    Match.when(
      "missing",
      () =>
        '<p class="runtime-summary">No workspace report. Run <code>bun run trust</code> and refresh.</p>',
    ),
    Match.when(
      "invalid",
      () =>
        '<p class="runtime-warning">Invalid workspace report. Run <code>bun run trust</code> and refresh.</p>',
    ),
    Match.orElse((r) => recorded(r, data?.head)),
  );
  const action = typeof data?.trust === "object" && link("all", "Replay workspace");
  const retained =
    runtime &&
    !ready(runtime.state) &&
    '<p class="runtime-warning">Showing the last available report. Refresh failed.</p>';
  return (
    (content &&
      `<section class="trust overview" aria-labelledby="trust"><div class="runtime-head"><h2 tabindex="-1" id="trust">Triangle of Trust</h2>${action || ""}</div>${retained || ""}${content}</section>`) ||
    ""
  );
}

type Exploration = typeof import("./runtime.js").exploration.Type;

function session(run: Exploration, head?: string) {
  const source = { nightly: "Nightly", manual: "Manual", local: "Local" }[run.source];
  const status = {
    passed: "Refresh confirmed",
    violated: "Property violated",
    incomplete: "Incomplete",
  }[run.status];
  const origin = {
    same: "Same revision",
    different: "Different revision",
    unknown: "Revision unknown",
  }[revision(run.revision, head)];
  const replay = Option.match(Option.fromNullishOr(run.replayActions), {
    onNone: () => "",
    onSome: (n) => " · " + n + " replayed",
  });
  const property = run.property && " · " + escape(run.property);
  const guidance = {
    refreshProgress: "The run number failed to advance within two seconds of Re-run.",
    available: "Expected one enabled Re-run button, a run number and one runtime panel.",
    noUnhandledPromiseRejections: "The browser reported an unhandled rejection.",
    noUncaughtExceptions: "The browser reported an uncaught exception.",
    "": "",
  }[run.property];
  return `<div class="runtime-summary"><strong>${source} · ${status}${property || ""}</strong><p>${guidance}</p>
 <p>${run.actions} actions${replay} · Bombadil ${run.tool}</p>
 <small>${run.recordedAt} · ${run.revision.slice(0, 12)} (${run.workspace}) · ${origin}</small></div>`;
}

export function explorationPanel(runtime?: RuntimeSnapshot) {
  const evidence = runtime?.evidence;
  const content = Match.value(evidence?.exploration).pipe(
    Match.when(undefined, () => ""),
    Match.when("missing", () => ""),
    Match.when(
      "invalid",
      () =>
        '<p class="runtime-warning">Invalid exploration summary. Restore a valid artifact and refresh.</p>',
    ),
    Match.orElse((run) => session(run, evidence?.head)),
  );
  const retained =
    runtime &&
    !ready(runtime.state) &&
    '<p class="runtime-warning">Refresh failed. Showing the previous exploration summary.</p>';
  return (
    (content &&
      `<section class="trust overview" aria-labelledby="explore"><div class="runtime-head"><h2 id="explore">Browser exploration</h2><small>Separate from PR gates</small></div>${retained || ""}${content}</section>`) ||
    ""
  );
}
