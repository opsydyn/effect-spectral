import { HttpRouter } from "effect/http";
import { HttpApi, OpenApi } from "effect/http-api";
import { expect, it, type TestContext } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

const api = HttpApi.make("Notes");
const baseline = OpenApi.fromApi(api);
const request = (suffix: string) => new Request("http://localhost/check" + suffix);

const mount = (options: Parameters<typeof HttpApiSpectral.layer>[1]) =>
  HttpRouter.toWebHandler(HttpApiSpectral.layer(api, options), { disableLogger: true });

async function disabled({ onTestFinished }: TestContext) {
  const app = mount({ path: "/check" });
  onTestFinished(app.dispose);
  expect((await app.handler(request("/compatibility"))).status).toBe(404);
  expect((await app.handler(request("/compatibility.json"))).status).toBe(404);
  expect(await (await app.handler(request(""))).text()).not.toContain(
    'href="/check/compatibility"',
  );
}

it("requires a baseline before linking or mounting comparisons", disabled);

async function invalid({ onTestFinished }: TestContext) {
  const app = mount({ path: "/check", compatibility: { baseline: { openapi: "secret-path" } } });
  onTestFinished(app.dispose);
  const failure = await app.handler(request("/compatibility"));
  expect(failure.status).toBe(503);
  const html = await failure.text();
  expect(html).toContain("Comparison unavailable");
  expect(html).not.toContain("secret-path");
  expect(html).not.toContain("No breaking changes");
  const json = await app.handler(request("/compatibility.json"));
  expect(json.status).toBe(503);
  expect(await json.json()).toEqual({
    error: "Comparison unavailable. Check the configured OpenAPI snapshots.",
  });
  expect((await app.handler(request(".json"))).status).toBe(200);
}

it("redacts invalid snapshots without disrupting documentation checks", invalid);

async function escaped({ onTestFinished }: TestContext) {
  const before = {
    ...baseline,
    info: { ...baseline.info, version: "<script>version</script>" },
    paths: { "/a~1/<script>": { get: { responses: { "200": { description: "private text" } } } } },
  };
  const app = mount({
    path: "/check",
    compatibility: { baseline: before, previews: [{ label: "<script>", document: baseline }] },
  });
  onTestFinished(app.dispose);
  const response = await app.handler(request("/compatibility"));
  const html = await response.text();
  expect(response.status).toBe(200);
  expect(html).toContain("/a~1/&lt;script&gt;");
  expect(html).toContain("/paths/~1a~01~1&lt;script&gt;/get");
  expect(html).toContain("&lt;script&gt;version&lt;/script&gt;");
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("private text");
  expect(html).toContain('href="/check/compatibility.json"');
  expect(html).toContain('aria-current="false" href="/check">API quality</a>');
  expect(html).toContain('aria-current="true" href="/check/compatibility">Compatibility</a>');
  expect(html).toContain('href="/check/compatibility.json"><svg aria-hidden="true"');
}

it("decodes route segments once and escapes labels, pointers and versions", escaped);

async function lostResponses({ onTestFinished }: TestContext) {
  const response = { description: "Service response" };
  const before = {
    ...baseline,
    paths: {
      "/ready": { get: { responses: { "200": response, "404": response, "503": response } } },
    },
  };
  const after = { ...baseline, paths: { "/ready": { get: { responses: { "200": response } } } } };
  const app = mount({
    path: "/check",
    compatibility: { baseline: before, previews: [{ label: "Next", document: after }] },
  });
  onTestFinished(app.dispose);
  const html = await (await app.handler(request("/compatibility?preview=1"))).text();
  expect(html).toContain('aria-current="false" href="/check/compatibility">Live API</a>');
  expect(html).toContain('aria-current="true" href="/check/compatibility?preview=1">Next</a>');
  expect(html).toContain('href="/check/compatibility.json?preview=1"');
  expect(html).toContain("2 blocking changes");
  expect(html).toContain("1 affected operation");
  expect(html).toContain("HTTP 503");
  expect(html).toContain("HTTP 404");
  expect(html).toContain("Restore the status");
}

it("counts both lost statuses once per affected operation", lostResponses);

async function announcements({ onTestFinished }: TestContext) {
  const app = mount({
    path: "/check",
    compatibility: { baseline, previews: [{ label: "Invalid", document: {} }] },
  });
  onTestFinished(app.dispose);

  for (const suffix of ["", "/compatibility"]) {
    const response = await app.handler(request(suffix));
    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(/<div\b[^>]*role="status"/);
  }

  const failure = await app.handler(request("/compatibility?preview=1"));
  expect(failure.status).toBe(503);
  expect(await failure.text()).toMatch(/<div\b[^>]*role="alert"[^>]*>Comparison unavailable/);
}

it(
  "uses neutral containers for dashboard status and comparison failure announcements",
  announcements,
);
