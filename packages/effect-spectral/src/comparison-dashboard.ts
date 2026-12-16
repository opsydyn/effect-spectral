import { Effect, Match } from "effect";
import {
  type HttpRouter,
  type HttpServerRequest,
  HttpServerResponse as Response,
} from "effect/http";

import { compare } from "./compatibility.js";
import { icon, pageHeader } from "./dashboard.js";
import { escape } from "./escape.js";
import { remediation } from "./remediation.js";

export type Compatibility = {
  readonly baseline: unknown;
  readonly previews?: readonly { readonly label: string; readonly document: unknown }[];
};

type Mount = {
  readonly router: HttpRouter.HttpRouter;
  readonly path: `/${string}`;
  readonly apiTitle: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly settings: Compatibility;
  readonly live: () => unknown;
};

type Report = Effect.Success<ReturnType<typeof compare>>;
type Change = Report["changes"][number];
const decodeSegment = (value: string) => value.replaceAll("~1", "/").replaceAll("~0", "~");

function operation(change: Change) {
  const [, , path = "", method = "", area, first = "", second = ""] = change.pointer.split("/");
  const target = Match.value(area).pipe(
    Match.when("parameters", () => decodeSegment(first) + " · " + decodeSegment(second)),
    Match.when("responses", () => "HTTP " + decodeSegment(first)),
    Match.orElse(() => ""),
  );
  const [title, fix] = remediation(change.code);
  return {
    method: method.toUpperCase(),
    route: decodeSegment(path),
    target,
    title,
    fix,
    ...change,
  };
}

type Row = ReturnType<typeof operation>;

function changeRow(row: Row) {
  const target = [row.target, row.field].filter(Boolean).join(" · ");
  const detail = (target && `<dt>Target</dt><dd><code>${escape(target)}</code></dd>`) || "";
  return `<details><summary><span class="route"><b>${escape(row.method)}</b> ${escape(row.route)}</span>
 <span><strong>${escape(row.title)}</strong><small>${escape(row.code)}</small></span><span class="severity" data-level="error">Blocking</span><span class="arrow">${icon("expand")}</span></summary>
 <section class="advice"><h3>Suggested fix</h3><p>${escape(row.fix)}</p>
 <dl>${detail}<dt>Comparison pointer</dt><dd><code>${escape(row.pointer)}</code></dd></dl></section></details>`;
}

const plural = (count: number, label: string) => count + " " + label + ((count !== 1 && "s") || "");

function summary(rows: readonly Row[]) {
  const operations = new Set(rows.map((row) => row.method + " " + row.route));
  return Match.value(rows.length).pipe(
    Match.when(0, () => ({
      state: "clean",
      signal: icon("pass"),
      title: "No breaking changes detected",
      impacts: "No differences triggered the supported compatibility rules.",
    })),
    Match.orElse((count) => ({
      state: "failed",
      signal: icon("alert"),
      title: plural(count, "blocking change"),
      impacts: plural(operations.size, "affected operation") + " · Review before release",
    })),
  );
}

function results(report: Report) {
  const rows = report.changes.map(operation);
  const { state, signal, title, impacts } = summary(rows);
  const list =
    (rows.length &&
      `<section aria-labelledby="changes"><div class="tools"><h2 id="changes">Contract changes <span>${rows.length}</span></h2></div>
 <div class="rows">${rows.map(changeRow).join("")}</div></section>`) ||
    "";
  return `<div class="overview"><div class="notice" role="status" data-state="${state}">
 <span class="signal">${signal}</span><div><strong>${title}</strong><small>${impacts}</small></div>
 <div class="versions"><div><small>Baseline</small><code>${escape(report.from)}</code></div>
 <span aria-hidden="true">→</span><div><small>Candidate</small><code>${escape(report.to)}</code></div></div></div></div>
 ${list}`;
}

const failed = { error: "Comparison unavailable. Check the configured OpenAPI snapshots." };
type Snapshot = { readonly status: number; readonly body: Report | typeof failed };

function content(snapshot: Snapshot) {
  return Match.value(snapshot.body).pipe(
    Match.when(
      { error: Match.string },
      ({ error }) => `<div class="overview notice" role="alert">${error}</div>`,
    ),
    Match.orElse(results),
  );
}

const candidateKey = (index: number) => (index && String(index)) || "";
const suffix = (key: string) => (key && "?preview=" + key) || "";

function page(mount: Mount, key: string, snapshot: Snapshot) {
  const { path, apiTitle, settings } = mount;
  const url = escape(path + "/compatibility");
  const labels = ["Live API", ...(settings.previews ?? []).map((p) => p.label)];

  function link(label: string, i: number) {
    const id = candidateKey(i);
    return `<a aria-current="${id === key}" href="${url}${suffix(id)}">${escape(label)}</a>`;
  }

  const links = labels.map(link);
  const top = pageHeader({ path, apiTitle, skip: "", linked: true, section: "Compatibility" });
  return `${top}<main><div class="heading"><div><small>${escape(apiTitle)}</small><h1>Compatibility</h1></div>
 <a href="${url}.json${suffix(key)}">${icon("json")}JSON report</a></div>
 <nav aria-label="Candidate" class="filters">${links.join("")}</nav>
 ${content(snapshot)}<footer>Raw comparison · The CLI applies review exceptions.</footer></main></body></html>`;
}

function* register(mount: Mount) {
  const { router, path, headers, live, settings } = mount;
  const candidates = [live, ...(settings.previews ?? []).map((p) => () => p.document)];
  const reads = yield* Effect.forEach(candidates, (candidate) =>
    Effect.try(candidate).pipe(
      Effect.flatMap((document) => compare(settings.baseline, document)),
      Effect.matchCause({
        onSuccess: (body): Snapshot => ({ status: 200, body }),
        onFailure: (): Snapshot => ({ status: 503, body: failed }),
      }),
      Effect.cached,
    ),
  );
  const entries = new Map(reads.map((read, i) => [candidateKey(i), read]));
  const missing = Effect.succeed(Response.empty({ status: 404, headers }));
  const read =
    (render: (key: string, snapshot: Snapshot) => Response.HttpServerResponse) =>
    (req: HttpServerRequest.HttpServerRequest) => {
      const key = new URLSearchParams(req.url.split("?").slice(1).join("?")).get("preview") ?? "";
      const run = entries.get(key);
      return (run && Effect.map(run, (snapshot) => render(key, snapshot))) || missing;
    };
  const url = `${path}/compatibility` as const;
  yield* router.add(
    "GET",
    url,
    read((key, snapshot) =>
      Response.text(page(mount, key, snapshot), {
        headers,
        status: snapshot.status,
        contentType: "text/html; charset=utf-8",
      }),
    ),
  );
  yield* router.add(
    "GET",
    `${url}.json`,
    read((_, snapshot) => Response.jsonUnsafe(snapshot.body, { headers, status: snapshot.status })),
  );
}

export const comparisonRoutes = Effect.fnUntraced(register);
