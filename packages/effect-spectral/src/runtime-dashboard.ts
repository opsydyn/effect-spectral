import { Match, Option } from "effect";

import { escape } from "./escape.js";
import { comparison, history } from "./runtime-history.js";
import type { RuntimeEvidence, RuntimeSnapshot } from "./runtime.js";

type Check = RuntimeEvidence["checks"][number];
type Trace = Extract<Check, { readonly trace: unknown }>["trace"];
type Coverage = NonNullable<Check["lifecycle"]>;
type Replay = NonNullable<Check["replay"]>;

const labels = {
  passed: "Passed",
  failed: "Failed",
  detected: "Fault detected",
  skipped: "Skipped",
};

function metric(label: string, { covered, total }: Coverage["states"]) {
  const value = Match.value(total).pipe(
    Match.when(0, () => '<span title="No eligible items">N/A</span>'),
    Match.orElse(
      () =>
        `<strong>${covered} / ${total}</strong><progress aria-label="${label}" value="${covered}" max="${total}"></progress>`,
    ),
  );
  return `<div><dt>${label}</dt><dd>${value}</dd></div>`;
}

function coverage(value: Coverage) {
  const pairs = value.transitionPairs;
  return `<dl class="runtime-metrics" aria-label="Lifecycle coverage">${metric("States", value.states)}${metric("Transitions", value.transitions)}${(pairs && metric("Transition pairs", pairs)) || ""}</dl>`;
}

function field(name: string, value: string | number | undefined) {
  return Option.match(Option.fromUndefinedOr(value), {
    onNone: () => "",
    onSome: (item) => `<div><dt>${name}</dt><dd><code>${escape(String(item))}</code></dd></div>`,
  });
}

function failure(trace: Trace) {
  const steps = trace.events.map((event) => `<li><code>${escape(event)}</code></li>`).join("");
  return `<div><h4>Failure trace</h4><p>${escape(trace.reason)}</p><ol>${steps}</ol>
 <dl>${field("Event index", trace.index)}${field("Expected", trace.expected)}${field("Observed", trace.observed)}</dl></div>`;
}

function replay(value: Replay) {
  return `<div><h4>Replay</h4><dl>${field("Seed", value.seed)}${field("Path", value.path)}${field("Replay path", value.replayPath)}${field("Runs", value.runs)}${field("Command", value.command)}</dl></div>`;
}

function detail(item: Check, index: number) {
  const id = "runtime-" + index;
  const trace = "trace" in item && failure(item.trace);
  const playback = item.replay && replay(item.replay);
  const blocks = [trace, playback].filter(Boolean);
  const label = Match.value(blocks.length).pipe(
    Match.when(2, () => "Trace and replay"),
    Match.orElse(() => (item.replay && "Replay") || "Failure trace"),
  );
  return (
    (blocks.length &&
      `<a class="inspect" href="#${id}" aria-controls="${id}">${label} <span aria-hidden="true">↓</span></a>
 <section class="runtime-detail" id="${id}" tabindex="-1" aria-label="${escape(item.name)} details">
 ${blocks.join("")}
 <a href="#runtime">Back to runtime contracts</a></section>`) ||
    ""
  );
}

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const clock = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

function timestamp(value: string) {
  const stamp = Date.parse(value);
  return Match.value(value.length).pipe(
    Match.when(10, () => day.format(stamp)),
    Match.orElse(() => clock.format(stamp) + " UTC"),
  );
}

const ages = { fresh: "Fresh", stale: "Stale", future: "Future timestamp", unknown: "Age unknown" };

function origin(item: Check, index: number, runtime: RuntimeSnapshot) {
  return Option.match(Option.fromUndefinedOr(item.provenance), {
    onNone: () => "",
    onSome: (p) => {
      const status = runtime.freshness?.[index] ?? "unknown";
      return `<p><strong>${ages[status]}</strong> · ${escape(p.task)} · <code title="${escape(p.revision)}">${escape(p.revision.slice(0, 12))}</code> (${p.workspace})</p>
      <small>Moon ${escape(p.moon)} · Vitest ${escape(p.vitest)} · XState ${escape(p.xstate)} · @xstate/test ${escape(p.xstateTest)}</small>
      ${comparison(runtime.review?.[index])}<p>${p.passed} passed · ${p.failed} failed · ${p.skipped} skipped</p>`;
    },
  });
}

function row(item: Check, index: number, runtime: RuntimeSnapshot) {
  const note = "note" in item && item.note;
  return `<article><div class="runtime-name"><h3>${escape(item.name)}</h3>
 <small>${(item.discipline && disciplines[item.discipline] + " · ") || ""}${escape(item.source)} · <time datetime="${escape(item.recordedAt)}">${timestamp(item.recordedAt)}</time></small>
 ${origin(item, index, runtime)}${(note && `<p>${escape(note)}</p>`) || ""}</div>
 <span class="outcome" data-result="${item.outcome}">${labels[item.outcome]}</span>
 ${(item.lifecycle && coverage(item.lifecycle)) || ""}${detail(item, index)}</article>`;
}

function warningFor(runtime: RuntimeSnapshot) {
  const message = {
    ready: "",
    invalid: "Invalid runtime evidence.",
    unavailable: "Runtime evidence unavailable.",
  }[runtime.state];
  const stale = (runtime.evidence && "Showing the last valid evidence.") || "No previous evidence.";
  return (message && `<p class="runtime-warning">${message} ${stale} Re-run to retry.</p>`) || "";
}

const disciplines = { specify: "Specify", verify: "Verify", attack: "Attack" };

function outcomes(checks: readonly Check[]) {
  const counts = checks.reduce((acc, c) => ({ ...acc, [c.outcome]: acc[c.outcome] + 1 }), {
    passed: 0,
    failed: 0,
    skipped: 0,
    detected: 0,
  });
  return (
    (checks.length &&
      `${counts.passed} passed · ${counts.failed} failed · ${counts.skipped} skipped · ${counts.detected} detected`) ||
    "No evidence"
  );
}

function portfolio(e: RuntimeEvidence | null) {
  return Option.match(Option.fromNullishOr(e), { onNone: () => "", onSome: portable });
}

function portable(e: RuntimeEvidence) {
  function cell(key: keyof typeof disciplines) {
    const checks = e.checks.filter((c) => c.discipline === key);
    return `<div><strong>${disciplines[key]} · ${outcomes(checks)}</strong></div>`;
  }

  const m = e.mutation;
  const score = (m && `${m.caught} caught · ${m.missed} survived`) || "No evidence";
  return Option.match(Option.fromUndefinedOr(e.triangle), {
    onNone: () => "",
    onSome: (
      t,
    ) => `<div class="runtime-summary"><h3>Triangle of Trust · ${escape(t.subject)}</h3><small>${escape(t.revision)} · ${escape(t.recordedAt)}</small></div>
 <div class="trust-grid">${cell("specify")}${cell("verify")}${cell("attack")}<div><strong>Mutate · ${score}</strong></div></div>`,
  });
}

function content(runtime: RuntimeSnapshot) {
  const warning = warningFor(runtime);
  const assessed = runtime.assessedAt && " · Assessed " + timestamp(runtime.assessedAt);
  const checks = runtime.evidence?.checks ?? [];
  const empty =
    (runtime.evidence &&
      !checks.length &&
      '<p class="runtime-empty">No runtime checks recorded.</p>') ||
    "";
  return `<section class="runtime overview" aria-labelledby="runtime"><div class="runtime-head"><h2 tabindex="-1" id="runtime">Runtime contracts</h2>
 <small>Separate from documentation policy${assessed || ""}</small></div>${warning}${portfolio(runtime.evidence)}${empty}${checks.map((item, index) => row(item, index, runtime)).join("")}${history(runtime.evidence)}</section>`;
}

export const runtimePanel = (runtime: RuntimeSnapshot | undefined) =>
  Option.match(Option.fromUndefinedOr(runtime), { onNone: () => "", onSome: content });
