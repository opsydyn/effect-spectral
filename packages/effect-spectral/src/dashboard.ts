import { Match } from "effect"
import type { Snapshot } from "./quality.js"
import type { Report } from "./lint.js"
import { styles } from "./styles.js"

type Finding = Report["findings"][number]
const escape = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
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
  )
const row = (f: Finding) => `<details><summary>
<span class="route"><b>${escape(f.method ?? "API")}</b> ${escape(f.path ?? location(f))}</span>
<span><strong>${escape(f.message)}</strong><small>${escape(f.code)}</small></span>
<span class="severity" data-level="${f.severity}">${escape(f.severity)}</span><span class="arrow" aria-hidden="true">⌄</span></summary>
<section><p>${escape(f.recommendation)}</p><code>${escape(f.operationId ?? "API metadata")} · ${escape(f.pointer)}</code></section></details>`

const status = (snapshot: Snapshot, count: number) =>
  Match.value(snapshot.state).pipe(
    Match.when(
      "failed",
      () =>
        (snapshot.report && "Refresh failed. Showing the last successful report.") ||
        "Inspection failed. Retry to load findings.",
    ),
    Match.when(
      "ready",
      () => (count > 0 && "Documentation needs attention") || "All documentation checks passed",
    ),
    Match.exhaustive,
  )
const tabs = ["All", "Summaries", "Descriptions"] as const
const includes = (tab: string, f: Finding) =>
  Match.value(tab).pipe(
    Match.when("Summaries", () => f.code.endsWith("summary")),
    Match.when("Descriptions", () => f.code.endsWith("description")),
    Match.orElse(() => true),
  )
const matches = (search: string) => (f: Finding) =>
  [f.path, f.method, f.operationId, f.code, f.pointer, f.message, f.severity]
    .join(" ")
    .toLowerCase()
    .includes(search)
const filterLink = (
  tab: string,
  term: string,
  selected: string,
  findings: ReadonlyArray<Finding>,
) => {
  const count = findings.filter((f) => includes(tab, f)).length
  const params = new URLSearchParams({ tab, q: term })
  return `<a aria-current="${tab === selected}" href="?${escape(params.toString())}">${tab} <span>${count}</span></a>`
}
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", timeStyle: "medium" })
const time = Match.type<number | null>().pipe(
  Match.when(null, () => "No successful run"),
  Match.orElse((ms) => clock.format(ms) + " UTC"),
)
const metric = (label: string, { documented, total }: Report["coverage"]["groups"]) => {
  const value = Match.value(total).pipe(
    Match.when(0, () => '<span title="No eligible items">N/A</span>'),
    Match.orElse(
      () =>
        `<strong>${documented} / ${total}</strong><progress aria-label="${label}" value="${documented}" max="${total}"></progress>`,
    ),
  )
  return `<div><dt>${label}</dt><dd>${value}</dd></div>`
}
const coveragePanel = Match.type<Snapshot["report"]>().pipe(
  Match.when(null, () => ""),
  Match.orElse(
    ({ coverage }) => `<section aria-label="Documentation coverage" class="coverage">
 <h2>Coverage</h2><dl>${metric("Operation summaries", coverage.summaries)}
 ${metric("Operation descriptions", coverage.descriptions)}
 ${metric("Groups", coverage.groups)}${metric("Schemas", coverage.schemas)}${metric("Error responses", coverage.errors)}</dl></section>`,
  ),
)
const active = Match.type<string>().pipe(
  Match.when("off", () => false),
  Match.orElse(() => true),
)
function describePolicy(report: Report) {
  const { policy, passed } = report
  const count = Object.values(policy.rules).filter(active).length
  const outcome = (passed && "Policy passed") || "Policy failed"
  return `${outcome} · ${policy.preset} · ${count} active rules · fail on ${policy.failOn}`
}
const policyLine = Match.type<Snapshot["report"]>().pipe(
  Match.when(null, () => ""),
  Match.orElse(describePolicy),
)
export const render = (snapshot: Snapshot, path: string, query: URLSearchParams) => {
  const term = query.get("q")?.trim() ?? ""
  const tab = tabs.find((label) => label === query.get("tab")) ?? "All"
  const findings = snapshot.report?.findings ?? []
  const predicate = matches(term.toLowerCase())
  const searched = findings.filter(predicate)
  const results = searched.filter((f) => includes(tab, f))
  const title = status(snapshot, findings.length)
  const empty = (findings.length > 0 && "No matching findings") || title
  const links = tabs.map((label) => filterLink(label, term, tab, searched)).join("")
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>API quality · Effect Spectral</title><style>${styles}</style></head>
 <body><header><nav><a class="brand" href="${escape(path)}"><i aria-hidden="true"></i>Effect Spectral</a><a href="/docs">API docs ↗</a><a href="/openapi.json">OpenAPI ↗</a></nav></header>
 <main><div class="heading"><div><small>OPENAPI &nbsp; / &nbsp; DOCUMENTATION</small><h1>API quality</h1></div>
 <form method="post" action="${escape(path)}"><button>↻ &nbsp; Re-run</button></form></div>
 <aside data-state="${snapshot.state}" role="status"><div><strong>${title}</strong><small>${policyLine(snapshot.report)}</small><small>Run #${snapshot.attempt} · Last success &nbsp;${time(snapshot.completedAt)}</small></div>
 <a href="${escape(path)}.json">JSON report ↗</a></aside>
 ${coveragePanel(snapshot.report)}
 <div class="tools"><h2>Findings <span>${results.length}</span></h2>
 <form role="search"><input type="hidden" name="tab" value="${tab}"><input aria-label="Search findings" type="search" placeholder="Route, operation or rule" name="q" value="${escape(term)}"><button>Search</button></form></div>
 <div class="filters">${links}<a href="${escape(path)}">Reset</a></div>
 <article>${results.map(row).join("") || `<p class="empty">${empty}</p>`}</article>
 <footer>Effect Spectral &nbsp; / &nbsp; OpenAPI 3.1</footer></main></body></html>`
}
