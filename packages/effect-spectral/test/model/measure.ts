import { createTestFailureStore, ModelTestFailureError } from "@xstate/test";
import { Match } from "effect";
import type { TestContext } from "vitest";

type Dimension = {
  readonly covered: readonly string[];
  readonly uncovered: readonly string[];
  readonly unreachable: readonly string[];
  readonly unknown: readonly string[];
};

function measure({ covered, uncovered, unreachable, unknown }: Dimension, root?: string) {
  const eligible = (ids: readonly string[]) => ids.filter((id) => id !== root).length;
  return {
    covered: eligible(covered),
    total: eligible(covered) + eligible(uncovered) + eligible(unreachable) + eligible(unknown),
  };
}

type Coverage = {
  readonly stateNodes: Dimension;
  readonly transitions: Dimension;
  readonly transitionPairs: Dimension;
  readonly exploration: { readonly completedRuns: number };
};

function replay(seed: number) {
  return { seed, command: "bun moon run effect-spectral:test-model" };
}

function metrics(root: string, coverage: Coverage, seed: number) {
  return {
    lifecycle: {
      states: measure(coverage.stateNodes, root),
      transitions: measure(coverage.transitions),
      transitionPairs: measure(coverage.transitionPairs),
    },
    replay: {
      ...replay(seed),
      runs: coverage.exploration.completedRuns,
    },
  };
}

declare module "vitest" {
  interface TaskMeta {
    counterexample?: ReturnType<typeof describeFailure>;
    measurement?: ReturnType<typeof metrics> | { readonly replay: ReturnType<typeof replay> };
  }
}

export function record(task: TestContext["task"], root: string, seed: number) {
  task.meta.measurement = { replay: replay(seed) };
  return (coverage: Coverage) => {
    task.meta.measurement = metrics(root, coverage, seed);
  };
}

function tokensFor(error: ModelTestFailureError, seed: number) {
  const tokens = error.replay;
  return {
    ...replay(tokens?.seed ?? seed),
    ...(tokens?.path && { path: tokens.path }),
    ...(tokens?.replayPath && { replayPath: tokens.replayPath }),
  };
}

function describeFailure(error: ModelTestFailureError, seed: number) {
  const events =
    error.fixture?.timeline.map(({ command }) =>
      Match.value(command).pipe(
        Match.when({ type: "event" }, (c) => c.event.type),
        Match.orElse((c) => c.type),
      ),
    ) ?? [];
  return {
    replay: tokensFor(error, seed),
    trace: {
      reason: "XState counterexample",
      events,
    },
  };
}

export function campaign(task: TestContext["task"], root: string, seed: number) {
  const store = createTestFailureStore({ dir: "../../reports/counterexamples", key: root });
  const regressions = createTestFailureStore({ dir: "test/fixtures/counterexamples" });

  async function load(key: string) {
    const reviewed = await regressions.load(key);
    const saved = await store.load(key);
    return [...reviewed, ...saved];
  }

  const failures = { key: root, load, onFailure: store.onFailure };

  function complete({ failure }: { readonly failure?: unknown }) {
    const counterexample =
      failure instanceof ModelTestFailureError && describeFailure(failure, seed);
    Object.assign(task.meta, counterexample && { counterexample });
  }

  return { failures, complete };
}
