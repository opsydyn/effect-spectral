import { Spectral } from "@stoplight/spectral-core";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import { afterEach, expect, it, vi } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

const group = HttpApiGroup.make("tracks").add(HttpApiEndpoint.get("list", "/tracks"));
const api = HttpApi.make("Library").add(group);
const open = () => HttpRouter.toWebHandler(HttpApiSpectral.layer(api), { disableLogger: true });
const request = (method = "GET") => new Request("http://localhost/docs/quality.json", { method });

afterEach(() => {
  vi.restoreAllMocks();
});

async function lifecycle({ onTestFinished }: import("vitest").TestContext) {
  const app = open();
  onTestFinished(app.dispose);
  const run = vi.spyOn(Spectral.prototype, "run");
  const first = await app.handler(request());
  expect(first.status).toBe(200);
  expect(first.headers.get("cache-control")).toContain("no-store");
  const latest = await first.json();
  expect(latest).toMatchObject({
    state: "ready",
    attempt: 1,
    report: { findings: expect.any(Array) },
  });
  expect(await (await app.handler(request())).json()).toEqual(latest);
  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls[0]?.[0]).toEqual(OpenApi.fromApi(api));
  run.mockRejectedValueOnce(new Error("private/secret.key"));
  const failure = await app.handler(request("POST"));
  expect(failure.status).toBe(503);
  const body = await failure.json();
  expect(body).toEqual({ ...latest, state: "failed", attempt: 2 });
  expect((await app.handler(request())).status).toBe(503);
  const retry = await app.handler(request("POST"));
  expect(await retry.json()).toMatchObject({ state: "ready", attempt: 3, report: latest.report });
  expect(run).toHaveBeenCalledTimes(3);
}

it("retains the previous report on failed refresh until explicit retry", lifecycle);

async function page({ onTestFinished }: import("vitest").TestContext) {
  const app = open();
  onTestFinished(app.dispose);
  const url = new URL("http://localhost/docs/quality");
  const res = await app.handler(new Request(url.href + "?q=%3Cscript%3E"));
  expect(res.headers.get("content-type")).toContain("text/html");
  const html = await res.text();
  expect(html).toContain("No matching findings");
  expect(html).not.toContain("<script>");
  expect(html).toContain("&lt;script&gt;");
  const forbidden = await app.handler(
    new Request(url, { method: "POST", headers: { "sec-fetch-site": "cross-site" } }),
  );
  expect(forbidden.status).toBe(403);
  const retry = await app.handler(new Request(url, { method: "POST" }));
  expect(retry.status).toBe(303);
  expect(await (await app.handler(request())).json()).toMatchObject({ attempt: 2 });
}

it("escapes search values, rejects cross-site refreshes and redirects after rerun", page);

async function initialFailure({ onTestFinished }: import("vitest").TestContext) {
  const app = open();
  onTestFinished(app.dispose);
  vi.spyOn(Spectral.prototype, "run").mockRejectedValueOnce(new Error("private/secret.key"));
  const first = await app.handler(request());
  expect(first.status).toBe(503);
  expect(await first.json()).toEqual({
    state: "failed",
    attempt: 1,
    report: null,
    completedAt: null,
  });
  const dashboard = await app.handler(new Request("http://localhost/docs/quality"));
  const body = await dashboard.text();
  expect(body).not.toContain("secret.key");
  expect(body).toContain("Inspection failed");
  expect(await (await app.handler(request("POST"))).json()).toMatchObject({
    state: "ready",
    attempt: 2,
  });
}

it("redacts a failed initial run and recovers on POST", initialFailure);

async function filterFindings({ onTestFinished }: import("vitest").TestContext) {
  const app = open();
  onTestFinished(app.dispose);
  const page = await app.handler(
    new Request("http://localhost/docs/quality?tab=Summaries&q=TrAcKs"),
  );
  expect(page.status).toBe(200);
  const body = await page.text();
  expect(body).toContain("Documentation needs attention");
  expect(body).toContain("Operation summaries");
  expect(body).toContain("0 / 1");
  expect(body).toContain("No eligible items");
  expect(body).toContain("effect-operation-summary");
  expect(body).toContain("OpenApi.Summary");
  expect(body).toContain("tracks.list");
  expect(body).not.toContain("operation-description");
  expect(body).not.toContain("info-description");
  expect(body).toContain("?tab=Descriptions&amp;q=TrAcKs");
  expect(body).toContain("Descriptions <span>1</span>");
}

it("keeps the term in tab links and limits visible rows to the selected rule", filterFindings);

async function cleanDashboard({ onTestFinished }: import("vitest").TestContext) {
  const documented = HttpApi.make("Health").annotate(OpenApi.Description, "Health checks");
  const routes = HttpApiSpectral.layer(documented, { path: "/quality" });
  const app = HttpRouter.toWebHandler(routes, { disableLogger: true });
  onTestFinished(app.dispose);
  const page = await app.handler(new Request("http://localhost/quality"));
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain("All documentation checks passed");
  expect(html).not.toContain('role="search"');
  expect((await app.handler(request())).status).toBe(404);
  const data = await app.handler(new Request("http://localhost/quality.json"));
  expect(await data.json()).toMatchObject({ state: "ready", report: { findings: [] } });
}

it("reports clean documentation at a custom mount point", cleanDashboard);

async function publication({ onTestFinished }: import("vitest").TestContext) {
  const routes = HttpApiSpectral.layer(api, {
    preset: "strict",
    rules: { "info-description": "off" },
  });
  const app = HttpRouter.toWebHandler(routes, { disableLogger: true });
  onTestFinished(app.dispose);
  const snapshot = await (await app.handler(request())).json();
  expect(snapshot).not.toHaveProperty("document");
  expect(snapshot.report).not.toHaveProperty("document");
  expect(snapshot.report.passed).toBeFalsy();
  expect(snapshot.report.findings).toHaveLength(3);
  const html = await (await app.handler(new Request("http://localhost/docs/quality"))).text();
  expect(html).toContain("strict · 12 active rules");
  expect(html).toContain("Policy failed");
  expect(html).toContain("HttpApiGroup");
  expect(html).toContain("<b>API</b> Group");
  expect(html).not.toContain("info-description");
}

it("shows policy status separately from inspection health", publication);

async function staleDashboard({ onTestFinished }: import("vitest").TestContext) {
  const titled = api.annotate(OpenApi.Title, "Books & <script>unsafe</script>");
  const app = HttpRouter.toWebHandler(HttpApiSpectral.layer(titled, { path: "/quality" }), {
    disableLogger: true,
  });
  onTestFinished(app.dispose);
  const url = new URL("http://localhost/quality");
  await app.handler(new Request(url));
  vi.spyOn(Spectral.prototype, "run").mockRejectedValueOnce(new Error("secret.key"));
  const rerun = await app.handler(
    new Request(url.href + "?tab=Summaries&q=tracks&next=elsewhere", { method: "POST" }),
  );
  expect(rerun.status).toBe(303);
  expect(rerun.headers.get("location")).toBe("/quality?tab=Summaries&q=tracks");
  const stale = await app.handler(new Request(url.href + "?tab=Summaries&q=tracks"));
  expect(stale.status).toBe(503);
  const html = await stale.text();
  expect(html).toContain("Books &amp; &lt;script&gt;unsafe&lt;/script&gt;");
  expect(html).not.toContain("secret.key");
  expect(html).toContain("Refresh failed. Showing the last successful report.");
  expect(html).toContain("effect-operation-summary");
  expect(html).not.toContain("operation-description");
}

it("preserves only dashboard filters on failed reruns and escapes the API title", staleDashboard);

async function scopedRules({ onTestFinished }: import("vitest").TestContext) {
  const inspect = vi
    .fn()
    .mockReturnValueOnce(Effect.sync(() => "<script>Review</script>"))
    .mockReturnValueOnce(Effect.die("private-callback"));
  const rules = HttpApiSpectral.rulesLayer({
    id: "team.rule",
    severity: "error",
    recommendation: "Review",
    inspect,
  });
  const routes = HttpApiSpectral.layer(api).pipe(Layer.provide(rules));
  const app = HttpRouter.toWebHandler(routes, { disableLogger: true });
  onTestFinished(app.dispose);
  const latest = await (await app.handler(request())).json();
  expect(latest.report.policy.custom).toEqual([{ id: "team.rule", severity: "error" }]);
  expect(latest.report.passed).toBeFalsy();
  const html = await (await app.handler(new Request("http://localhost/docs/quality"))).text();
  expect(html).toContain("&lt;script&gt;Review&lt;/script&gt;");
  expect(html).toContain("4 active rules");
  const retry = await app.handler(request("POST"));
  expect(retry.status).toBe(503);
  expect(await retry.json()).toEqual({ ...latest, state: "failed", attempt: 2 });
  expect(inspect).toHaveBeenCalledTimes(2);
}

it("captures injected rules at route installation and keeps callback errors private", scopedRules);

const qualityPage = new URL("http://localhost/docs/quality");

function qualityFor(schema: unknown, examples: unknown) {
  const content = { "application/problem+json": { schema, examples } };
  const endpoint = HttpApiEndpoint.get("find", "/lookup")
    .annotate(OpenApi.Override, { responses: { 404: { description: "Missing", content } } })
    .annotate(OpenApi.Description, "Look up a title")
    .annotate(OpenApi.Summary, "Lookup");
  const catalog = HttpApiGroup.make("catalog")
    .add(endpoint)
    .annotate(OpenApi.Description, "Catalog");
  const service = HttpApi.make("Lookup").add(catalog).annotate(OpenApi.Description, "Books");
  return HttpRouter.toWebHandler(HttpApiSpectral.layer(service, { preset: "strict" }), {
    disableLogger: true,
  });
}

async function incomplete({ onTestFinished }: import("vitest").TestContext) {
  const app = qualityFor(
    { type: "object", oneOf: [{ type: "object" }] },
    { "<script>/a": { externalValue: "https://private.invalid/hidden" } },
  );
  onTestFinished(app.dispose);
  const html = await (await app.handler(new Request(qualityPage))).text();
  expect(html).toContain("Documentation review incomplete");
  expect(html).toContain("Policy passed");
  expect(html).toContain("Uninspected checks <span>2");
  expect(html).toContain("&lt;script&gt;~1a");
  expect(html).not.toContain("private.invalid");
  expect(html).not.toContain("All documentation checks passed");
}

it("shows partial inspection even with a passing policy and no findings", incomplete);

async function filtered({ onTestFinished }: import("vitest").TestContext) {
  const app = qualityFor(
    { $ref: "https://private.invalid/problem" },
    { bad: { value: { status: 500 } } },
  );
  onTestFinished(app.dispose);
  const page = async (tab: string) =>
    (await app.handler(new Request(qualityPage.href + "?tab=" + tab))).text();
  const skipped = await page("Uninspected");
  expect(skipped).toContain("Bundle the referenced schema");
  expect(skipped).not.toContain("private.invalid");
  expect(skipped).not.toContain("rfc9457-status-consistency");
  const invalid = await page("Malformed");
  expect(invalid).toContain("rfc9457-status-consistency");
  expect(invalid).toContain("https://www.rfc-editor.org/rfc/rfc9457.html#section-3.1.2");
  expect(invalid).not.toContain("Bundle the referenced schema");
}

it("filters malformed examples separately from uninspected references", filtered);
