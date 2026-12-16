import { expect, it } from "@effect/vitest";
import { assertTestCoverage, createSut, propertyTest, testPaths } from "@xstate/test";
import { Deferred, Effect, Exit, Fiber, Queue, Scope } from "effect";
import * as fc from "fast-check";
import type { TestContext } from "vitest";
import { createMachine, types } from "xstate";

import { resolvePolicy } from "../../src/policy.js";
import { makeQuality } from "../../src/quality.js";
import { campaign, record } from "./measure.js";

const model = createMachine({
  id: "quality",
  schemas: {
    events: { read: types<{}>(), refresh: types<{}>(), success: types<{}>(), failure: types<{}>() },
  },
  initial: "idle",
  states: {
    idle: { on: { read: { target: "running" }, refresh: { target: "running" } } },
    running: {
      on: {
        read: { target: "running" },
        refresh: { target: "running" },
        success: { target: "ready" },
        failure: { target: "failed" },
      },
    },
    ready: { on: { read: { target: "ready" }, refresh: { target: "running" } } },
    failed: { on: { read: { target: "failed" }, refresh: { target: "running" } } },
  },
});

const empty = { documented: 0, total: 0 };

const report = {
  findings: [],
  policy: resolvePolicy({}),
  passed: true,
  coverage: { groups: empty, summaries: empty, descriptions: empty, schemas: empty, errors: empty },
};

function* sharedRead() {
  const started = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  const wait = Deferred.await(release).pipe(Effect.interruptible);
  const run = Deferred.succeed(started, undefined).pipe(
    Effect.andThen(wait),
    Effect.map(() => report),
  );
  const cache = yield* makeQuality(run);
  expect(yield* cache.status).toBe("idle");
  const first = yield* Effect.forkChild(cache.read);
  yield* Deferred.await(started).pipe(Effect.interruptible);
  expect(yield* cache.status).toBe("running");
  const second = yield* Effect.forkChild(cache.refresh, { startImmediately: true });
  yield* Fiber.interrupt(first);
  yield* Deferred.succeed(release, undefined);
  expect(yield* Fiber.join(second)).toMatchObject({ state: "ready", attempt: 1, report });
  expect(yield* cache.read).toMatchObject({ state: "ready", attempt: 1 });
}

it.effect("interrupting one reader preserves the run for concurrent refresh", () =>
  Effect.gen(sharedRead),
);

function* shutdown() {
  const scope = yield* Scope.make();
  const started = yield* Deferred.make<void>();
  const stopped = yield* Deferred.make<void>();
  const markStopped = Deferred.succeed(stopped, undefined);
  const delay = Effect.sleep("1 hour");
  const work = Deferred.succeed(started, undefined).pipe(
    Effect.andThen(delay),
    Effect.onInterrupt(() => markStopped),
    Effect.map(() => report),
  );
  const cache = yield* Scope.provide(makeQuality(work), scope);
  const reader = yield* Effect.forkChild(cache.read);
  yield* Deferred.await(started).pipe(Effect.interruptible);
  yield* Scope.close(scope, Exit.void);
  expect(yield* Deferred.isDone(stopped)).toBeTruthy();
  expect(Exit.hasInterrupts(yield* Fiber.await(reader))).toBeTruthy();
}

it.effect("layer closure interrupts the shared work", () => Effect.gen(shutdown));

async function createSession() {
  const scope = await Effect.runPromise(Scope.make());
  const results = await Effect.runPromise(Queue.bounded<Exit.Exit<typeof report>>(1));
  const run = Queue.take(results).pipe(Effect.flatten);
  const cache = await Effect.runPromise(Scope.provide(makeQuality(run), scope));
  const begin = Effect.forkIn(scope, { startImmediately: true });
  const read = begin(cache.read);
  const refresh = begin(cache.refresh);
  const success = Queue.offer(results, Exit.succeed(report)).pipe(Effect.andThen(cache.read));
  const failure = Queue.offer(results, Exit.die("simulated failure")).pipe(
    Effect.andThen(cache.read),
  );
  return {
    events: {
      read: async () => {
        await Effect.runPromise(read);
      },
      refresh: async () => {
        await Effect.runPromise(refresh);
      },
      success: async () => {
        await Effect.runPromise(success);
      },
      failure: async () => {
        await Effect.runPromise(failure);
      },
    },
    read: () => Effect.runPromise(cache.status),
    dispose: () => Effect.runPromise(Scope.close(scope, Exit.void)),
  };
}

const sut = createSut(model, { create: createSession, projectModel: (snapshot) => snapshot.value });

async function verifyEdges() {
  const { coverage } = await testPaths(model, { pathGenerator: "edges", sut });
  // The beta marks the runtime serialization domain unknown. Check the four concrete values too.
  expect(coverage.states.covered).toEqual(['"failed"', '"idle"', '"ready"', '"running"']);
  expect(coverage.transitions.covered).toHaveLength(10);
  assertTestCoverage(coverage, { transitions: 1, stateNodes: 1, unknown: "fail" });
}

it("exercises every enabled cache event from every reachable state", verifyEdges);

it("replays concurrent refresh, failure and retry", async () => {
  await testPaths(model, {
    sut,
    strictReplay: true,
    fromEvents: [
      { type: "refresh" },
      { type: "refresh" },
      { type: "failure" },
      { type: "refresh" },
      { type: "success" },
    ],
  });
});

it("refresh starts a new run after success", async () => {
  await testPaths(model, {
    sut,
    strictReplay: true,
    fromEvents: [{ type: "refresh" }, { type: "success" }, { type: "refresh" }],
  });
});

const seed = 808;

async function verifySequences({ task }: TestContext) {
  const complete = record(task, model.id, seed);
  const run = campaign(task, model.id, seed);
  const { coverage } = await propertyTest(model, {
    sut: { ...sut, complete: run.complete },
    seed,
    numRuns: 100,
    maxCommands: 24,
    failures: run.failures,
    events: {
      read: fc.constant({}),
      refresh: fc.constant({}),
      success: { generate: fc.constant({}), when: ({ snapshot, event }) => snapshot.can(event) },
      failure: { generate: fc.constant({}), when: ({ snapshot, event }) => snapshot.can(event) },
    },
  });
  complete(coverage);
  expect(coverage.exploration.completedRuns).toBe(100);
  expect(coverage.transitionPairs.covered).toHaveLength(32);
  assertTestCoverage(coverage, {
    transitions: 1,
    stateNodes: 1,
    transitionPairs: 1,
    unknown: "fail",
  });
}

it("matches the cache across seeded command sequences", verifySequences);
