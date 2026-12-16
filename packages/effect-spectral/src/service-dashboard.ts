import { Array as Arr, Schema } from "effect"
import { escape } from "./escape.js"
import type { RuntimeSnapshot, RuntimeEvidence, TriangleEvidence } from "./runtime.js"
import type { ServiceProfile } from "./services.js"

type Entry = NonNullable<RuntimeEvidence["services"]>[number]
type Gate = NonNullable<RuntimeSnapshot["serviceGates"]>[number]
function observations(report: TriangleEvidence) {
  const { revision, recordedAt } = report.triangle
  const m = report.mutation
  const mutation =
    (m &&
      `<p>${escape(m.tool)} · ${m.caught} caught · ${m.missed} survived · ${m.unviable} unviable</p>`) ||
    "<p>No mutation evidence</p>"
  function row(c: TriangleEvidence["checks"][number]) {
    const runs = (c.replay?.runs && " · " + c.replay.runs + " runs") || ""
    return `<li>${c.discipline} · ${escape(c.name)} · ${c.outcome}${runs}</li>`
  }
  const rows = report.checks.map(row)
  return `<p>Candidate <code>${revision.slice(0, 12)}</code> · ${recordedAt}</p><ul>${rows.join("")}</ul>${mutation}`
}
function policy(p: ServiceProfile) {
  const checks = p.required.map(
    (c) => escape(c.name) + ((c.minimumRuns && " ≥ " + c.minimumRuns + " runs") || ""),
  )
  const m = p.mutation
  const threshold =
    (m && ` · Mutation ≥ ${m.minimumPercent}% · Allowed drop ${m.maximumDrop} pp`) || ""
  return `<p>Required · ${checks.join(", ")}${threshold}</p>`
}
function card({ profile, candidate, baseline }: Entry, gate: Gate) {
  const status =
    (gate.passed && '<span class="outcome" data-result="passed">Passed</span>') ||
    '<span class="outcome" data-result="failed">Blocked</span>'
  const prior =
    (typeof baseline === "object" &&
      `<p>Baseline <code>${baseline.triangle.revision.slice(0, 12)}</code></p>`) ||
    ""
  const body = (typeof candidate === "object" && observations(candidate)) || ""
  const problems = gate.reasons.map((r) => `<li>${escape(r)}</li>`).join("")
  return `<div><h3>${escape(profile.subject)} ${status}</h3>${prior}${body}${policy(profile)}${(problems && '<ul class="gate-issues">' + problems + "</ul>") || ""}</div>`
}
const isReady = Schema.is(Schema.Literal("ready"))
export function servicePanel(runtime?: RuntimeSnapshot) {
  const entries = runtime?.evidence?.services
  const gates = runtime?.serviceGates
  const cards = entries && gates && Arr.zipWith(entries, gates, card).join("")
  const warning =
    runtime &&
    !isReady(runtime.state) &&
    '<p class="runtime-warning">Refresh failed. Showing previous service results.</p>'
  return (
    (cards &&
      `<section class="overview trust consumer" aria-labelledby="services"><div class="runtime-head"><h2 id="services">Service gates</h2></div>${warning || ""}<div class="trust-grid">${cards}</div></section>`) ||
    ""
  )
}
