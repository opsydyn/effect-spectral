import { it as test } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApi } from "effect/http-api";
import { TestClock } from "effect/testing";
import { expect, it, type TestContext, vi } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";
import { readRuntime } from "../../src/runtime.js";

const api = HttpApi.make("Runtime");

const check = {
  name: "Socket <script>",
  source: "Local model",
  recordedAt: "2026-12-15",
  outcome: "failed",
  lifecycle: {
    states: { covered: 5, total: 6 },
    transitions: { covered: 18, total: 25 },
    transitionPairs: { covered: 0, total: 0 },
  },
  trace: {
    reason: "Wrong closer",
    events: ["open", "leave"],
    expected: "clientClosing",
    observed: "serverClosing",
  },
  replay: {
    seed: 6455,
    path: "22",
    replayPath: "BF:B",
    command: "bun moon run effect-spectral:test-model",
  },
} as const;

const evidence = { version: 1, checks: [check] } as const;
const url = new URL("http://localhost/docs/quality");
const request = (method = "GET") => new Request(url + ".json", { method });

async function shared({ onTestFinished }: TestContext) {
  const load = vi.fn(() => evidence);
  const layer = HttpApiSpectral.layer(api, { runtimeEvidence: Effect.sync(load) });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  const [html, json] = await Promise.all([app.handler(new Request(url)), app.handler(request())]);
  const snapshot = await json.json();
  expect(snapshot.runtime).toEqual({ state: "ready", evidence });
  expect(snapshot).toMatchObject({
    state: "ready",
    report: { passed: true },
    runtime: { state: "ready", evidence },
  });
  const page = await html.text();
  expect(page).toContain("Runtime contracts");
  expect(page).toContain("Socket &lt;script&gt;");
  expect(page).toContain("Wrong closer");
  expect(page).toContain("15 Dec 2026");
  expect(page).toContain('aria-label="States" value="5" max="6"');
  expect(page).toContain('aria-label="Transitions" value="18" max="25"');
  expect(page).toContain("Trace and replay");
  expect(page).toContain("<li><code>leave</code></li>");
  expect(page).toContain("serverClosing");
  expect(page).toContain("clientClosing");
  expect(page).toContain("bun moon run effect-spectral:test-model");
  expect(page).toContain("BF:B");
  expect(load).toHaveBeenCalledTimes(1);
  await app.handler(request("POST"));
  expect(load).toHaveBeenCalledTimes(2);
}

it("shares runtime evidence across HTML and JSON without changing the static result", shared);

async function unavailable({ onTestFinished }: TestContext) {
  const fail = Effect.fail(new Error("private/key"));
  const load = vi
    .fn()
    .mockReturnValueOnce(Effect.succeed({ ...evidence }))
    .mockReturnValueOnce(fail)
    .mockReturnValueOnce(Effect.succeed({ version: 2, checks: [] }))
    .mockReturnValue(Effect.succeed({ version: 1, checks: [] }));
  const layer = HttpApiSpectral.layer(api, { runtimeEvidence: Effect.suspend(load) });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  await app.handler(request());

  for (const state of ["unavailable", "invalid"]) {
    const response = await app.handler(request("POST"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ state: "ready", runtime: { state, evidence } });
    const html = await (await app.handler(new Request(url))).text();
    expect(html).toContain("Showing the last valid evidence");
    expect(html).not.toContain("private/key");
  }

  const next = await app.handler(request("POST"));
  expect(await next.json()).toMatchObject({
    runtime: { state: "ready", evidence: { version: 1, checks: [] } },
  });
  const page = await (await app.handler(new Request(url))).text();
  expect(page).toContain("No runtime checks recorded");
  expect(page).not.toContain("Wrong closer");
}

it(
  "isolates source failure and invalid refresh, then replaces stale evidence on recovery",
  unavailable,
);

async function rejected({ onTestFinished }: TestContext) {
  const values = [
    { ...check, recordedAt: "not a date" },
    { ...check, recordedAt: "2026-02-31" },
    { ...check, lifecycle: { ...check.lifecycle, states: { covered: 7, total: 6 } } },
    { ...check, trace: { ...check.trace, rawBody: "private/key" } },
    { ...check, replay: {} },
    { ...check, trace: undefined },
    { ...check, provenance: { ...provenance, revision: "<script>" } },
    { ...check, provenance: { ...provenance, failed: -1 } },
  ];
  const load = vi.fn(() => ({ version: 1, checks: [values.shift()] }));
  const layer = HttpApiSpectral.layer(api, { runtimeEvidence: Effect.sync(load) });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);

  for (const attempt of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const response = await app.handler(request("POST"));
    const snapshot = await response.json();
    expect(snapshot).toMatchObject({
      attempt,
      state: "ready",
      runtime: { state: "invalid", evidence: null },
    });
    const page = await (await app.handler(new Request(url))).text();
    expect(page).toContain("No previous evidence");
    expect(page).not.toContain("private/key");
  }
}

it("rejects malformed coverage, unknown fields and incomplete trace data", rejected);

async function absent({ onTestFinished }: TestContext) {
  const app = HttpRouter.toWebHandler(HttpApiSpectral.layer(api), { disableLogger: true });
  onTestFinished(app.dispose);
  const data = await (await app.handler(request())).json();
  expect(data).not.toHaveProperty("runtime");
  const html = await (await app.handler(new Request(url))).text();
  expect(html).not.toContain("Runtime contracts");
  expect(html).toMatch(/<\/dl><\/section><\/div>\s*<section aria-labelledby="findings">/);
}

it("preserves unconfigured snapshots and pages", absent);

async function defect({ onTestFinished }: TestContext) {
  const layer = HttpApiSpectral.layer(api, {
    runtimeEvidence: Effect.die(new Error("private/secret")),
  });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  const data = await (await app.handler(request())).json();
  expect(data).toMatchObject({ state: "ready", runtime: { state: "unavailable", evidence: null } });
  expect(data.runtime).toEqual({ state: "unavailable", evidence: null });
  const html = await (await app.handler(new Request(url))).text();
  expect(html).toContain("Runtime evidence unavailable");
  expect(html).not.toContain("private/secret");
}

it("redacts provider defects on first read", defect);

async function escaped({ onTestFinished }: TestContext) {
  const sample = {
    ...check,
    trace: { reason: "<script>", events: ["<b>", "a & b"], index: 0 },
    replay: { seed: 0, command: "<img src=x>" },
  };
  const settings = {
    version: 1,
    checks: [
      sample,
      {
        name: "Deferred",
        outcome: "skipped",
        note: "<secret>",
        source: "CI",
        recordedAt: "2026-12-15",
      },
    ],
  };
  const layer = HttpApiSpectral.layer(api, { runtimeEvidence: Effect.succeed({ ...settings }) });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  const page = await (await app.handler(new Request(url))).text();

  for (const token of [
    "&lt;script&gt;",
    "a &amp; b",
    "&lt;img src=x&gt;",
    "Skipped",
    "&lt;secret&gt;",
    "<code>0</code>",
    "No eligible items",
  ])
    expect(page).toContain(token);

  expect(page).not.toContain("<script>");
}

it("escapes trace, replay and skip notes while preserving zero-valued metadata", escaped);

async function partial({ onTestFinished }: TestContext) {
  const value = {
    version: 1,
    checks: [
      {
        name: "Read",
        source: "Local",
        recordedAt: "2026-12-15T10:11:12.014Z",
        outcome: "passed",
        replay: { command: "bun run check" },
      },
    ],
  };
  const layer = HttpApiSpectral.layer(api, { runtimeEvidence: Effect.succeed({ ...value }) });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  const page = await (await app.handler(new Request(url))).text();
  expect(page).not.toContain("Assessed ");
  expect(page).toContain("10:11:12 UTC");
  expect(page).toMatch(/10:11:12 UTC<\/time><\/small>\s*<\/div>/);
  expect(page).toContain("bun run check");
  const fields = page.split("<h4>Replay</h4>")[1]?.split("</dl>")[0];
  expect(
    fields
      ?.replaceAll(/<[^>]+>/g, " ")
      .trim()
      .split(/\s+/),
  ).toEqual(["Command", "bun", "run", "check"]);
  expect(page).not.toContain("Failure trace");
  expect(page).not.toContain('aria-label="Transition pairs"');
}

it("renders a UTC timestamp and command without manufacturing trace or coverage", partial);

function* timeout() {
  const delayed = Effect.sleep(6000);
  const source = readRuntime(delayed);
  const fiber = yield* Effect.forkChild(source);
  yield* TestClock.adjust(4999);
  expect(fiber.pollUnsafe()).toBeUndefined();
  yield* TestClock.adjust(1);
  expect(yield* Fiber.join(fiber)).toEqual({ runtime: { state: "unavailable", evidence: null } });
}

test.effect("bounds a stalled evidence source at five seconds", () => Effect.gen(timeout));

const provenance = {
  task: "effect-spectral:test-model",
  revision: "a".repeat(40),
  workspace: "dirty",
  moon: "2.6.10",
  vitest: "5.1.2",
  xstate: "6.0.0-beta.12",
  xstateTest: "2.0.0-beta.7",
  passed: 8,
  failed: 1,
  skipped: 0,
};

async function freshness({ onTestFinished }: TestContext) {
  const value = {
    version: 1,
    checks: [
      { ...check, provenance, recordedAt: "2000-01-01T00:00:00Z" },
      { ...check, provenance, recordedAt: "2999-01-01T00:00:00Z" },
      check,
    ],
  };
  const layer = HttpApiSpectral.layer(api, { runtimeEvidence: Effect.succeed({ ...value }) });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  expect(await (await app.handler(request())).json()).toMatchObject({
    runtime: { state: "ready", freshness: ["stale", "future", "unknown"], evidence: value },
  });
  const page = await (await app.handler(new Request(url))).text();
  expect(page).toMatch(/@xstate\/test 2\.0\.0-beta\.7<\/small>\s*<p>8 passed/);

  for (const token of [
    "Assessed ",
    "aaaaaaaaaaaa",
    "Moon 2.6.10",
    "Stale",
    "Future timestamp",
    "dirty",
    "Vitest 5.1.2",
    "8 passed",
    "1 failed",
  ])
    expect(page).toContain(token);
}

it("distinguishes age, clock skew and untracked evidence from the test outcome", freshness);

function* boundary() {
  const start = new Date(0).toISOString();
  const source = readRuntime(
    Effect.succeed({ version: 1, checks: [{ ...check, provenance, recordedAt: start }] }),
  );
  yield* TestClock.setTime(0);
  expect(yield* source).toMatchObject({ runtime: { assessedAt: start, freshness: ["fresh"] } });
  yield* TestClock.adjust(86_399_999);
  expect(yield* source).toMatchObject({ runtime: { freshness: ["fresh"] } });
  yield* TestClock.adjust(1);
  expect(yield* source).toMatchObject({
    runtime: { assessedAt: "1970-01-02T00:00:00.000Z", freshness: ["stale"] },
  });
}

test.effect("reassesses age at exactly 24 hours without rewriting the recording", () =>
  Effect.gen(boundary),
);

async function regression({ onTestFinished }: TestContext) {
  const previous = {
    name: check.name,
    source: check.source,
    recordedAt: "2026-12-14",
    provenance: { ...provenance, failed: 0 },
    outcome: "passed",
    lifecycle: { ...check.lifecycle, states: { covered: 6, total: 6 } },
  };
  const input = {
    version: 1,
    head: "b".repeat(40),
    checks: [{ ...check, provenance }],
    history: [{ checks: [previous] }],
    mutation: {
      version: "0.2.0",
      recordedAt: "2026-12-15",
      caught: 8,
      missed: 2,
      timeout: 1,
      unviable: 0,
      unreliable: 2,
      untested: 0,
      budgetSkipped: 3,
      notMutated: 4,
      survivors: ["first", "second"],
      files: ["runtime.ts"],
    },
  };
  const binding = {
    version: 1,
    revision: "b".repeat(40),
    workspace: "dirty",
    seconds: 10,
    sha256: "c".repeat(64),
  };
  const load = vi
    .fn()
    .mockReturnValueOnce({ ...input })
    .mockReturnValue({ ...input, mutation: { ...input.mutation, binding } });
  const app = HttpRouter.toWebHandler(
    HttpApiSpectral.layer(api, { runtimeEvidence: Effect.sync(load) }),
    { disableLogger: true },
  );
  onTestFinished(app.dispose);
  const snapshot = await (await app.handler(request())).json();
  expect(snapshot).toMatchObject({
    report: { passed: true },
    runtime: {
      state: "ready",
      review: [{ revision: "different", changes: ["New failure", "States 6/6 → 5/6"] }],
    },
  });
  const page = await (await app.handler(new Request(url))).text();

  for (const token of [
    "Different revision",
    "New failure",
    "States 6/6 → 5/6",
    "Previous runs",
    "8 / 10",
    "80%",
    "first",
    "2 unreliable",
    "3 budget-skipped",
    "Report modified 2026-12-15 · Revision unknown",
  ])
    expect(page).toContain(token);

  await app.handler(request("POST"));
  expect(await (await app.handler(new Request(url))).text()).toContain(
    "Report modified 2026-12-15 · Same revision · bbbbbbbbbbbb (dirty)",
  );
}

it(
  "separates model regressions, revision drift and mutation effectiveness from static policy",
  regression,
);

async function recovery({ onTestFinished }: TestContext) {
  const failed = { ...check, provenance };
  const recovered = {
    name: check.name,
    recordedAt: check.recordedAt,
    source: check.source,
    provenance,
    outcome: "passed",
    lifecycle: { states: { covered: 10, total: 12 }, transitions: { covered: 19, total: 30 } },
  };
  const skipped = {
    ...recovered,
    name: "Other",
    outcome: "skipped",
    provenance: { ...provenance, revision: "unknown" },
  };
  const data = {
    version: 1,
    head: provenance.revision,
    checks: [recovered, skipped],
    history: [{ checks: [{ ...recovered, name: "Other" }, failed] }],
  };
  const app = HttpRouter.toWebHandler(
    HttpApiSpectral.layer(api, { runtimeEvidence: Effect.succeed({ ...data }) }),
    { disableLogger: true },
  );
  onTestFinished(app.dispose);
  const snapshot = await (await app.handler(request())).json();
  expect(snapshot.runtime.review).toEqual([
    { revision: "same", compared: true, changes: ["Recovered", "Transitions 18/25 → 19/30"] },
    { revision: "unknown", compared: true, changes: ["Check skipped"] },
  ]);
  const html = await (await app.handler(new Request(url))).text();

  for (const token of [
    "Same revision",
    "Recovered",
    "Revision unknown",
    "open → leave",
    "6455 · 22 · BF:B",
    "5/6 · 18/25",
    "Mutation effectiveness unavailable",
  ])
    expect(html).toContain(token);

  expect(html).not.toContain("<script>");
}

it("matches runs by model and task, comparing ratios with changed denominators", recovery);

function* missing() {
  const old = { ...check, provenance };
  const absent = {
    name: check.name,
    recordedAt: check.recordedAt,
    source: check.source,
    provenance,
    outcome: "skipped",
  };
  const prior = { checks: [old] };
  const input = { version: 1, checks: [absent], head: "unknown" };

  function load(history: ReadonlyArray<typeof prior>) {
    const value = { ...input, history };
    return readRuntime(Effect.succeed({ ...value }));
  }

  expect(yield* load([prior])).toMatchObject({
    runtime: {
      review: [
        {
          revision: "unknown",
          compared: true,
          changes: ["States unavailable", "Transitions unavailable"],
        },
      ],
    },
  });

  for (const cases of [[], [{ checks: [old, old] }]])
    expect(yield* load(cases)).toMatchObject({
      runtime: { review: [{ compared: false, changes: [] }] },
    });

  expect(yield* load(Array.from({ length: 6 }, () => prior))).toMatchObject({
    runtime: { state: "invalid" },
  });
}

test.effect("never invents a regression baseline or treats missing coverage as zero", () =>
  Effect.gen(missing),
);
