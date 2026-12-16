import { EffectHostScheduler } from "@anomaly/tear/host/effect";
import { Data, Effect, Exit, Fiber, Match, Option, Ref } from "effect";

import { resolvePolicy } from "../../src/policy.js";
import { makeQuality, type Snapshot } from "../../src/quality.js";

class ExecutionError extends Data.TaggedError("ExecutionError")<{ readonly cause: unknown }> {}

const empty = { documented: 0, total: 0 };

function report(total: number) {
  return {
    findings: [],
    policy: resolvePolicy({}),
    passed: true,
    coverage: {
      groups: { documented: 0, total },
      summaries: empty,
      descriptions: empty,
      schemas: empty,
      errors: empty,
    },
  };
}

function identity(s: Snapshot) {
  return [s.state, s.attempt, s.report?.coverage.groups.total, s.runtime?.state].join("/");
}

function* requests() {
  const runs = yield* Ref.make(0);
  const loads = yield* Ref.make(0);

  function* inspect() {
    const n = yield* Ref.updateAndGet(runs, (n) => n + 1);
    yield* Effect.sleep(10);
    return yield* Match.value(n).pipe(
      Match.when(2, () => Effect.fail(new ExecutionError({ cause: "injected" }))),
      Match.orElse(() => Effect.succeed(report(n))),
    );
  }

  function* evidence() {
    const n = yield* Ref.updateAndGet(loads, (n) => n + 1);
    yield* Effect.sleep((n === 2 && 5500) || 1);
    return { version: 1, checks: [], history: [] };
  }

  const cache = yield* makeQuality(Effect.gen(inspect), Effect.gen(evidence));
  const first = yield* cache.read;
  const leader = yield* Effect.forkChild(cache.refresh);
  yield* Effect.sleep(1);
  const readers = [cache.read, cache.refresh].map((action) =>
    Effect.andThen(Effect.yieldNow, action),
  );
  const parallel = Effect.all(readers, { concurrency: 2 });
  const waiters = yield* Effect.forkChild(parallel);
  yield* Effect.sleep(1);
  yield* Fiber.interrupt(leader);
  const cancelled = Exit.hasInterrupts(yield* Fiber.await(leader));
  const joined = yield* Fiber.join(waiters);
  const cached = yield* cache.read;
  const recovered = yield* cache.refresh;
  yield* Effect.sleep(600);
  const latest = yield* cache.read;
  return {
    snapshots: [first, ...joined, cached, latest].map(identity),
    cancelled,
    starts: yield* Ref.get(runs),
    loads: yield* Ref.get(loads),
    stable: latest === recovered,
    retained: cached.runtime?.evidence === first.runtime?.evidence,
  };
}

export async function simulate(seed: number, picks?: readonly number[]) {
  const host = new EffectHostScheduler({ seed: BigInt(seed), maxOpsBeforeYield: 3 });
  const schedule = Option.match(Option.fromUndefinedOr(picks), {
    onSome: (values) => ({ replay: values.map((pick, at) => ({ at, pick })) }),
    onNone: () => ({ strategy: "random" as const, seed: BigInt(seed) }),
  });
  host.begin(schedule);
  const run = Effect.gen(requests);
  const result = await host.run(Effect.scoped(run)).finally(() => host.teardown());
  return { ...result, seed, picks: host.log().decisions.map((d) => d.pick) };
}
