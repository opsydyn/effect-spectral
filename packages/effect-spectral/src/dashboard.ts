import { Match } from "effect";

import { consumerPanel } from "./consumer-dashboard.js";
import { escape } from "./escape.js";
import type { Report } from "./lint.js";
import type { Gap, Problem } from "./problem-review.js";
import type { Snapshot } from "./quality.js";
import { runtimePanel } from "./runtime-dashboard.js";
import { serviceFilters, servicePanel } from "./service-dashboard.js";
import { styles } from "./styles.js";
import { explorationPanel, trustPanel } from "./trust-dashboard.js";

type Finding = Report["findings"][number];

const location = (f: Finding) =>
  Match.value(f.pointer).pipe(
    Match.when(
      (p) => p.startsWith("/tags/"),
      () => "Group",
    ),
    Match.when(
      (p) => p.startsWith("/components/schemas/"),
      () => "Schema",
    ),
    Match.orElse(() => "Overview"),
  );

const icons = {
  mark: "M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-9v4",
  external: "M6 18 18 6M7 6h11v11",
  refresh: "M20 10a8 8 0 1 0-1 6M20 4v6h-6",
  expand: "m6 9 6 6 6-6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  pass: "m5 12 4 4L19 6",
  alert: "M12 6v7m0 4v.5",
  json: "M8 3H6v7l-3 2 3 2v7h2M16 3h2v7l3 2-3 2v7h-2",
};

export function icon(name: keyof typeof icons) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
}

const severity = { warn: "Warning", error: "Error", info: "Info", hint: "Hint" };

const categories = {
  adoption: "Adoption",
  malformed: "Malformed",
  uninspected: "Uninspected",
} as const;

const standard = (section: string) =>
  `<a class="standard" rel="noreferrer" href="https://www.rfc-editor.org/rfc/rfc9457.html#section-${escape(section)}">RFC 9457 §${escape(section)} ${icon("external")}</a>`;

const label = (problem: Problem | undefined) =>
  (problem && `<span class="kind">${categories[problem.category]}</span>`) || "";

const reference = (problem: Problem | undefined) => (problem && standard(problem.section)) || "";

const row = (f: Finding) => `<details><summary>
<span class="route"><b>${escape(f.method ?? "API")}</b> ${escape(f.path ?? location(f))}</span>
<span>${label(f.problem)}<strong>${escape(f.message)}</strong><small>${escape(f.code)}</small></span>
<span class="severity" data-level="${f.severity}">${severity[f.severity]}</span><span class="arrow">${icon("expand")}</span></summary>
<section class="advice"><h3>Suggested fix</h3><p>${escape(f.recommendation)}</p>
<dl><dt>Target</dt><dd><code>${escape(f.operationId ?? "API metadata")}</code></dd>
<dt>JSON Pointer</dt><dd><code>${escape(f.pointer || "(root)")}</code></dd></dl>${reference(f.problem)}</section></details>`;

function status(snapshot: Snapshot) {
  return Match.value(snapshot.state).pipe(
    Match.when("failed", () => ({
      state: "failed",
      signal: icon("alert"),
      title:
        (snapshot.report && "Refresh failed. Showing the last successful report.") ||
        "Inspection failed. Retry to load findings.",
    })),
    Match.when(
      "ready",
      () =>
        (snapshot.report?.uninspected?.length && {
          state: "attention",
          signal: icon("alert"),
          title: "Documentation review incomplete",
        }) ||
        (snapshot.report?.findings.length && {
          state: "attention",
          signal: icon("alert"),
          title: "Documentation needs attention",
        }) || { state: "clean", signal: icon("pass"), title: "All documentation checks passed" },
    ),
    Match.exhaustive,
  );
}

const baseTabs = ["All", "Summaries", "Descriptions"] as const;
const problemTabs = Object.values(categories);

function tabsFor(findings: ReadonlyArray<Finding>) {
  const present = problemTabs.filter((tab) =>
    findings.some((f) => f.problem && categories[f.problem.category] === tab),
  );
  return [...baseTabs, ...present];
}

const includes = (tab: string, f: Finding) =>
  Match.value(tab).pipe(
    Match.when("Summaries", () => f.code.endsWith("summary")),
    Match.when("Descriptions", () => f.code.endsWith("description")),
    Match.when("All", () => true),
    Match.orElse((name) => Boolean(f.problem && categories[f.problem.category] === name)),
  );

const matches = (search: string) => (f: Finding) =>
  [
    f.path,
    f.method,
    f.operationId,
    f.code,
    f.pointer,
    f.message,
    f.severity,
    severity[f.severity],
    f.problem?.category,
    f.problem?.section,
  ]
    .join(" ")
    .toLowerCase()
    .includes(search);

const filterLink = (
  tab: string,
  term: string,
  selected: string,
  findings: ReadonlyArray<Finding>,
  filters: ReturnType<typeof serviceFilters>,
) => {
  const count = findings.filter((f) => includes(tab, f)).length;
  const params = new URLSearchParams({ tab, q: term, ...filters });
  return `<a aria-current="${tab === selected}" href="?${escape(params.toString())}#findings">${tab} <span>${count}</span></a>`;
};

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", timeStyle: "medium" });

const time = Match.type<number | null>().pipe(
  Match.when(null, () => "No successful run"),
  Match.orElse((ms) => "Last success " + clock.format(ms) + " UTC"),
);

const metric = (label: string, { documented, total }: Report["coverage"]["groups"]) => {
  const value = Match.value(total).pipe(
    Match.when(0, () => '<span title="No eligible items">N/A</span>'),
    Match.orElse(
      () =>
        `<strong>${documented} / ${total}</strong><progress aria-label="${label}" value="${documented}" max="${total}"></progress>`,
    ),
  );
  return `<div><dt>${label}</dt><dd>${value}</dd></div>`;
};

const coveragePanel = Match.type<Snapshot["report"]>().pipe(
  Match.when(null, () => ""),
  Match.orElse(
    ({ coverage }) => `<section aria-label="Documentation coverage" class="coverage">
 <h2>Documentation coverage</h2><dl>${metric("Operation summaries", coverage.summaries)}
 ${metric("Operation descriptions", coverage.descriptions)}
 ${metric("Groups", coverage.groups)}${metric("Schemas", coverage.schemas)}${metric("Error responses", coverage.errors)}</dl></section>`,
  ),
);

const active = Match.type<string>().pipe(
  Match.when("off", () => false),
  Match.orElse(() => true),
);

function describePolicy(report: Report) {
  const { policy, passed } = report;
  const count = Object.values(policy.rules).filter(active).length + (policy.custom?.length ?? 0);
  const outcome = (passed && "Policy passed") || "Policy failed";
  const threshold = Match.value(policy.failOn).pipe(
    Match.when("never", () => "report only"),
    Match.orElse((level) => "fail on " + level),
  );
  return `<span class="policy" data-pass="${passed}">${outcome}</span><small>${policy.preset} · ${count} active rules · ${threshold}</small>`;
}

const policyLine = Match.type<Snapshot["report"]>().pipe(
  Match.when(null, () => ""),
  Match.orElse(describePolicy),
);

function findingsPanel(
  findings: ReadonlyArray<Finding>,
  path: string,
  tab: string,
  term: string,
  filters: ReturnType<typeof serviceFilters>,
) {
  const hidden = Object.entries(filters)
    .map(([k, v]) => `<input type="hidden" name="${k}" value="${escape(v)}">`)
    .join("");
  const rest = new URLSearchParams(filters).toString();
  const clear = escape(path + ((rest && "?" + rest) || ""));
  const predicate = matches(term.toLowerCase());
  const searched = findings.filter(predicate);
  const results = searched.filter((f) => includes(tab, f));
  const links = tabsFor(findings)
    .map((label) => filterLink(label, term, tab, searched, filters))
    .join("");
  const reset =
    ((term || tab !== baseTabs[0]) && `<a class="reset" href="${clear}#findings">Reset</a>`) || "";
  const empty = `<div class="empty"><strong>No matching findings</strong><p>Try a different route, operation or rule.</p><a href="${clear}">Clear filters</a></div>`;
  return `<section aria-labelledby="findings">
 <div class="tools"><h2 id="findings" tabindex="-1">Findings <span>${results.length}</span></h2>
 <form role="search" action="${escape(path)}#findings">${hidden}<input type="hidden" name="tab" value="${tab}"><label>${icon("search")}<input aria-label="Search findings" type="search" placeholder="Route or rule" name="q" value="${escape(term)}"></label><button>Search</button></form></div>
 <nav class="filters" aria-label="Filter findings">${links}${reset}</nav>
 <div class="rows">${results.map(row).join("") || empty}</div></section>`;
}

type Page = {
  readonly path: string;
  readonly apiTitle: string;
  readonly skip: string;
  readonly section: "API quality" | "Compatibility";
  readonly linked: boolean;
};

export function pageHeader({ path, apiTitle, skip, section, linked }: Page) {
  const link = (label: Page["section"], href: string) =>
    `<a aria-current="${label === section}" href="${escape(href)}">${label}</a>`;
  const navigation =
    (linked &&
      `<nav class="views" aria-label="Reports">${link("API quality", path)}${link("Compatibility", path + "/compatibility")}</nav>`) ||
    "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${section} · ${escape(apiTitle)} · Effect Spectral</title><style>${styles}</style></head>
 <body>${skip}<header><nav aria-label="Documentation"><a class="brand" href="${escape(path)}">${icon("mark")}Effect Spectral</a><a href="/docs">API docs ${icon("external")}</a><a href="/openapi.json">OpenAPI ${icon("external")}</a></nav></header>${navigation}
`;
}

const gapRow = (gap: Gap) =>
  `<li><code>${escape(gap.pointer)}</code><p>${escape(gap.message)}</p>${standard(gap.section)}</li>`;

const gaps = (notes: ReadonlyArray<Gap>) =>
  (notes.length &&
    `<section class="gaps" aria-labelledby="uninspected"><h2 id="uninspected">Uninspected checks <span>${notes.length}</span></h2><p>Review these parts manually. They do not affect the policy result.</p><ul>${notes.map(gapRow).join("")}</ul></section>`) ||
  "";

export const render = (
  snapshot: Snapshot,
  path: string,
  query: URLSearchParams,
  apiTitle: string,
  linked: boolean,
) => {
  const term = query.get("q")?.trim() ?? "";
  const findings = snapshot.report?.findings ?? [];
  const tab = tabsFor(findings).find((label) => label === query.get("tab")) ?? "All";
  const { state, signal, title } = status(snapshot);
  const skip = (findings.length && '<a class="skip" href="#findings">Skip to findings</a>') || "";
  const filters = serviceFilters(query);
  const panel = (findings.length && findingsPanel(findings, path, tab, term, filters)) || "";
  const action = escape(path + "?" + new URLSearchParams({ tab, q: term, ...filters }).toString());
  const top = pageHeader({ path, apiTitle, skip, section: "API quality", linked });
  return `${top}
 <main><div class="heading"><div><small>${escape(apiTitle)}</small><h1>API quality</h1></div>
 <form method="post" action="${action}"><a href="${escape(path)}.json">${icon("json")}JSON report</a><button>${icon("refresh")}Re-run</button></form></div>
 <div class="overview">
 <div class="notice" data-state="${state}" role="status">
 <span class="signal">${signal}</span>
 <div><strong>${title}</strong><div class="metadata">${policyLine(snapshot.report)}</div></div>
 <small class="run">Run #${snapshot.attempt} · ${time(snapshot.completedAt)}</small></div>
 ${coveragePanel(snapshot.report)}</div>
 ${runtimePanel(snapshot.runtime)}
 ${trustPanel(snapshot.runtime)}
 ${servicePanel(snapshot.runtime, new URLSearchParams({ tab, q: term }), filters)}
 ${consumerPanel(snapshot.runtime)}
 ${explorationPanel(snapshot.runtime)}
 ${gaps(snapshot.report?.uninspected ?? [])}
 ${panel}
 <footer>Effect Spectral &nbsp; / &nbsp; OpenAPI 3.1</footer></main></body></html>`;
};
