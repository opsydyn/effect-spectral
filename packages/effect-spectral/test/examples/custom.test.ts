import { expect, it } from "@effect/vitest";
import { Data, Effect, Fiber, Match } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import { TestClock } from "effect/testing";

import { HttpApiSpectral, type OperationRule } from "../../src/index.js";

const list = HttpApiEndpoint.get("list", "/books/~all")
  .annotate(OpenApi.Summary, "Books")
  .annotate(OpenApi.Description, "Browse books");

const api = HttpApi.make("Store")
  .add(HttpApiGroup.make("books").add(list))
  .annotate(OpenApi.Description, "Store");

const versionMessage = Match.type<string>().pipe(
  Match.when(
    (path) => path.startsWith("/v1/"),
    () => null,
  ),
  Match.orElse(() => "Unversioned route"),
);

const rule = HttpApiSpectral.rulesLayer({
  id: "store-version",
  severity: "error",
  recommendation: "Use /v1.",
  inspect: ({ path }) => Effect.succeed(versionMessage(path)),
});

const withStore = Effect.provide(rule);

function* version() {
  const audit = yield* HttpApiSpectral.audit(api).pipe(withStore);
  expect(audit.report.passed).toBeFalsy();
  expect(audit.report.findings).toEqual([
    {
      code: "store-version",
      severity: "error",
      recommendation: "Use /v1.",
      message: "Unversioned route",
      pointer: "/paths/~1books~1~0all/get",
      method: "GET",
      path: "/books/~all",
      operationId: "books.list",
    },
  ]);
  const failure = yield* HttpApiSpectral.check(api).pipe(withStore, Effect.flip);
  expect(failure).toMatchObject({ _tag: "ThresholdError", report: audit.report });
  expect((yield* HttpApiSpectral.check(api)).findings).toEqual([]);
}

it.effect("applies injected operation rules only inside the provided scope", () =>
  Effect.gen(version),
);

const base: OperationRule = {
  id: "org.rule",
  severity: "warn",
  recommendation: "Update your route.",
  inspect: () => Effect.succeed(null),
};

const rejected = (...rules: ReadonlyArray<OperationRule>) => {
  const provide = Effect.provide(HttpApiSpectral.rulesLayer(...rules));
  return HttpApiSpectral.lint(api, { failOn: "never" }).pipe(provide, Effect.flip);
};

class Denied extends Data.TaggedError("Denied")<{ readonly reason: string }> {}

const denied = new Denied({ reason: "private" });

function* collisions() {
  const first = { ...base, inspect: () => Effect.fail(denied) };
  expect(yield* rejected(first, base)).toMatchObject({
    _tag: "CustomRuleError",
    reason: "collision",
    ruleId: base.id,
  });
  expect(yield* rejected({ ...base, id: "info-contact" })).toMatchObject({ reason: "collision" });
  expect(yield* rejected({ ...base, id: "bad id" })).toMatchObject({ reason: "invalid" });
}

it.effect("validates all IDs before invoking callbacks, including inactive built-ins", () =>
  Effect.gen(collisions),
);

function* failures() {
  expect(yield* rejected({ ...base, inspect: () => Effect.fail(denied) })).toMatchObject({
    reason: "failed",
    cause: denied,
  });
  expect(yield* rejected({ ...base, inspect: () => Effect.die("defect") })).toMatchObject({
    reason: "failed",
    cause: "defect",
  });
  expect(yield* rejected({ ...base, inspect: () => Effect.succeed(" ".repeat(2)) })).toMatchObject({
    reason: "output",
  });
}

it.effect("rejects failures, defects and malformed messages even in report-only mode", () =>
  Effect.gen(failures),
);

function* timeout() {
  const stalled = yield* rejected({
    ...base,
    inspect: () => Effect.sleep(2000).pipe(Effect.map(() => null)),
  }).pipe(Effect.forkChild);
  yield* TestClock.adjust(1000);
  expect(yield* Fiber.join(stalled)).toMatchObject({ reason: "timeout", ruleId: base.id });
}

it.effect("interrupts a stalled rule after one second", () => Effect.gen(timeout));

const next = HttpApiEndpoint.post("create", "/v1/books");
const multi = HttpApi.make("Store").add(HttpApiGroup.make("books").add(list, next));

function* sharedBudget() {
  const slow: OperationRule = {
    ...base,
    inspect: () => Effect.sleep(600).pipe(Effect.map(() => null)),
  };
  const provided = Effect.provide(HttpApiSpectral.rulesLayer(slow));
  const task = HttpApiSpectral.lint(multi).pipe(provided, Effect.flip);
  const pending = yield* Effect.forkChild(task);
  yield* TestClock.adjust(999);
  expect(pending.pollUnsafe()).toBeUndefined();
  yield* TestClock.adjust(1);
  expect(yield* Fiber.join(pending)).toMatchObject({ reason: "timeout", ruleId: base.id });
}

it.effect("shares one deadline across all operations of a rule", () => Effect.gen(sharedBudget));

function* ordered() {
  const consumer: OperationRule = {
    ...base,
    inspect: ({ method, responseStatuses }) =>
      Effect.succeed([method, ...responseStatuses].join(" ")),
  };
  const provided = Effect.provide(
    HttpApiSpectral.rulesLayer(base, { ...consumer, id: "org.status" }),
  );
  const report = yield* HttpApiSpectral.check(multi).pipe(provided);
  expect(report.findings.slice(-2).map(({ message }) => message)).toEqual(["GET 204", "POST 204"]);
  expect(report.policy.custom).toEqual([
    { id: "org.rule", severity: "warn" },
    { id: "org.status", severity: "warn" },
  ]);
}

it.effect("keeps silent rules in policy and orders findings after built-ins", () =>
  Effect.gen(ordered),
);
