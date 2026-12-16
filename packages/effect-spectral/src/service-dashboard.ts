import { Array as Arr, Match, Schema } from "effect";

import { escape } from "./escape.js";
import type { RuntimeEvidence, RuntimeSnapshot, TriangleEvidence } from "./runtime.js";
import type { ServiceProfile } from "./services.js";

type Entry = NonNullable<RuntimeEvidence["services"]>[number];
type Gate = NonNullable<RuntimeSnapshot["serviceGates"]>[number];

function observations(report: TriangleEvidence) {
  const { revision, recordedAt } = report.triangle;
  const m = report.mutation;
  const mutation =
    (m &&
      `<p>${escape(m.tool)} · ${m.caught} caught · ${m.missed} survived · ${m.unviable} unviable</p>`) ||
    "<p>No mutation evidence</p>";

  function row(c: TriangleEvidence["checks"][number]) {
    const runs = (c.replay?.runs && " · " + c.replay.runs + " runs") || "";
    return `<li>${c.discipline} · ${escape(c.name)} · ${c.outcome}${runs}</li>`;
  }

  const rows = report.checks.map(row);
  return `<p>Candidate <code>${revision.slice(0, 12)}</code> · ${recordedAt}</p><ul>${rows.join("")}</ul>${mutation}`;
}

function policy(p: ServiceProfile) {
  const checks = p.required.map(
    (c) => escape(c.name) + ((c.minimumRuns && " ≥ " + c.minimumRuns + " runs") || ""),
  );
  const m = p.mutation;
  const threshold =
    (m && ` · Mutation ≥ ${m.minimumPercent}% · Allowed drop ${m.maximumDrop} pp`) || "";
  return `<p>Required · ${checks.join(", ")}${threshold}</p>`;
}

function ageLabel(gate: Gate) {
  const freshness = {
    fresh: "Fresh",
    future: "Future timestamp",
    stale: "Stale",
    unavailable: "Unavailable",
  }[gate.freshness];
  return (
    freshness +
    " · " +
    gate.maxAgeHours +
    "h window" +
    ((gate.requireFresh && " · Freshness required") || "")
  );
}

function card({ profile, candidate, baseline }: Entry, gate: Gate) {
  const status =
    (gate.passed && '<span class="outcome" data-result="passed">Passed</span>') ||
    '<span class="outcome" data-result="failed">Blocked</span>';
  const prior =
    (typeof baseline === "object" &&
      `<p>Baseline <code>${baseline.triangle.revision.slice(0, 12)}</code></p>`) ||
    "";
  const body = (typeof candidate === "object" && observations(candidate)) || "";
  const problems = gate.reasons.map((r) => `<li>${escape(r)}</li>`).join("");
  return `<div><h3>${escape(profile.subject)} ${status}</h3><p class="service-age" data-age="${gate.freshness}">${ageLabel(gate)}</p>${prior}${body}${policy(profile)}${(problems && '<ul class="gate-issues">' + problems + "</ul>") || ""}</div>`;
}

const isReady = Schema.is(Schema.Literal("ready"));
const states = ["Passed", "Blocked", "Fresh", "Stale", "Future", "Unavailable"];

export function serviceFilters(query: URLSearchParams) {
  const service = query.get("service");
  const state = states.find((s) => s === query.get("state"));
  const id = service && /^[a-z][a-z0-9-]{0,62}$/.test(service);
  return { ...(id && { service }), ...(state && { state }) };
}

type Filters = ReturnType<typeof serviceFilters>;

const option = (value: string, label: string, selected?: string) =>
  `<option value="${escape(value)}"${(value === selected && " selected") || ""}>${escape(label)}</option>`;

function controls(gates: readonly Gate[], params: URLSearchParams, filters: Filters) {
  const ids = gates.map((g) => option(g.id, g.subject, filters.service)).join("");
  const choices = states.map((s) => option(s, s, filters.state)).join("");
  const reset = escape(params.toString());
  return `<form class="service-filter" action="#services" aria-label="Filter services">
 <input type="hidden" name="tab" value="${escape(params.get("tab") ?? "")}"><input type="hidden" name="q" value="${escape(params.get("q") ?? "")}">
 <select name="service" aria-label="Service"><option value="">All services</option>${ids}</select>
 <select name="state" aria-label="Service state"><option value="">All states</option>${choices}</select>
 <button>Apply filters</button><a href="?${reset}#services">Clear service filters</a></form>`;
}

function matches(gate: Gate, filters: Filters) {
  const verdict = (gate.passed && "Passed") || "Blocked";
  const state =
    !filters.state || filters.state === verdict || filters.state.toLowerCase() === gate.freshness;
  return state && (!filters.service || filters.service === gate.id);
}

function overview(runtime: RuntimeSnapshot, params: URLSearchParams, filters: Filters) {
  const entries = runtime.evidence?.services ?? [];
  const gates = runtime.serviceGates ?? [];
  const rows = Arr.zip(entries, gates).filter(([, gate]) => matches(gate, filters));
  const results = rows.map(([entry, gate]) => card(entry, gate)).join("");
  const count = `<span>${rows.length} of ${gates.length}</span>`;
  const empty =
    "<div>No matching services. Clear service filters to see all results.</div>" as const;
  const assessed = (runtime.assessedAt && `<small>Assessed ${runtime.assessedAt}</small>`) || "";
  return `<div class="runtime-head"><h2 id="services" tabindex="-1">Service gates ${count}</h2>${assessed}</div>
 ${controls(gates, params, filters)}<div class="trust-grid">${results || empty}</div>`;
}

function notice(registry: RuntimeEvidence["registry"]) {
  return Match.value(registry).pipe(
    Match.when(undefined, () => ""),
    Match.when("invalid", () => "Invalid service registry. Check the manifest and refresh."),
    Match.when("missing", () => "Service registry missing."),
    Match.orElse(
      (r) =>
        (r.invalidProfiles.length && "Unavailable profiles · " + r.invalidProfiles.join(", ")) ||
        "",
    ),
  );
}

export function servicePanel(
  runtime: RuntimeSnapshot | undefined,
  params: URLSearchParams,
  filters: Filters,
) {
  const registry = runtime?.evidence?.registry;
  const message = notice(registry);
  const show = runtime && runtime.evidence?.services?.length;
  const body =
    (show && overview(runtime, params, filters)) ||
    '<div class="runtime-head"><h2 id="services">Service gates</h2></div>';
  const warning =
    runtime &&
    !isReady(runtime.state) &&
    '<p class="runtime-warning">Refresh failed. Showing previous service results.</p>';
  const info = message || (!show && "No services registered.");
  const status = info && `<p class="runtime-warning">${escape(info)}</p>`;
  return (
    ((show || registry) &&
      `<section class="overview trust consumer" aria-labelledby="services">${warning || ""}${body}${status || ""}</section>`) ||
    ""
  );
}
