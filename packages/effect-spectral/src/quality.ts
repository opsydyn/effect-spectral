import { Clock, Effect, Fiber, identity, Match, SynchronizedRef } from "effect";

import type { lint, Report } from "./lint.js";
import { type EvidenceSource, readRuntime, type RuntimeSnapshot } from "./runtime.js";

export type Snapshot = {
  readonly runtime?: RuntimeSnapshot;
  readonly state: "ready" | "failed";
  readonly attempt: number;
  readonly completedAt: number | null;
  readonly report: Report | null;
};

type State =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Running"; readonly fiber: Fiber.Fiber<Snapshot> }
  | { readonly _tag: "Settled"; readonly snapshot: Snapshot };

type Active = Exclude<State, { readonly _tag: "Idle" }>;
const selected = (state: Active): readonly [Active, State] => [state, state];

const resolve = Match.type<Active>().pipe(
  Match.tag("Running", (state) => Fiber.join(state.fiber)),
  Match.tag("Settled", (state) => Effect.sync(() => state.snapshot)),
  Match.exhaustive,
);

const statusOf = Match.type<State>().pipe(
  Match.tag("Idle", () => "idle"),
  Match.tag("Running", () => "running"),
  Match.tag("Settled", ({ snapshot }) => snapshot.state),
  Match.exhaustive,
);

export const makeQuality = (run: ReturnType<typeof lint>, source?: EvidenceSource) => {
  const inspect = Effect.matchCause(run, { onSuccess: identity, onFailure: () => null });

  function* allocate() {
    const scope = yield* Effect.scope;
    const ref = yield* SynchronizedRef.make<State>({ _tag: "Idle" });
    const start = (previous?: Snapshot) => {
      const attempt = (previous?.attempt ?? 0) + 1;
      const failed = (): Snapshot => ({
        state: "failed",
        attempt,
        report: previous?.report ?? null,
        completedAt: previous?.completedAt ?? null,
      });

      function* execute() {
        const runtime = readRuntime(source, previous?.runtime);
        const [report, extra] = yield* Effect.all([inspect, runtime], { concurrency: 2 });
        const now = yield* Clock.currentTimeMillis;
        const documentation: Snapshot = Match.value(report).pipe(
          Match.when(null, failed),
          Match.orElse((current) => ({
            state: "ready" as const,
            attempt,
            report: current,
            completedAt: now,
          })),
        );
        const snapshot: Snapshot = { ...documentation, ...extra };
        yield* SynchronizedRef.set(ref, { _tag: "Settled", snapshot });
        return snapshot;
      }

      const running = (fiber: Fiber.Fiber<Snapshot>) => selected({ _tag: "Running", fiber });
      const task = Effect.gen(execute);
      return task.pipe(Effect.interruptible, Effect.forkIn(scope), Effect.map(running));
    };
    const settled = (action: "read" | "refresh", state: Extract<State, { _tag: "Settled" }>) =>
      Match.value(action).pipe(
        Match.when("read", () => Effect.succeed(selected(state))),
        Match.when("refresh", () => start(state.snapshot)),
        Match.exhaustive,
      );
    const choose = (action: "read" | "refresh") =>
      Match.type<State>().pipe(
        Match.tag("Idle", () => start()),
        Match.tag("Running", (state) => Effect.succeed(selected(state))),
        Match.tag("Settled", (state) => settled(action, state)),
        Match.exhaustive,
      );
    // Hold the lock only during selection. Waiting on the shared fiber stays interruptible.
    const select = (action: "read" | "refresh") =>
      SynchronizedRef.modifyEffect(ref, choose(action)).pipe(
        Effect.uninterruptible,
        Effect.flatMap(resolve),
      );
    return {
      read: select("read"),
      refresh: select("refresh"),
      status: Effect.map(SynchronizedRef.get(ref), statusOf),
    };
  }

  return Effect.gen(allocate);
};
