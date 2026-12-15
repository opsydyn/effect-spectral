import type { TestContext } from "vitest"
type Dimension = {
  readonly covered: readonly string[]
  readonly uncovered: readonly string[]
  readonly unreachable: readonly string[]
  readonly unknown: readonly string[]
}
function measure({ covered, uncovered, unreachable, unknown }: Dimension, root?: string) {
  const eligible = (ids: readonly string[]) => ids.filter((id) => id !== root).length
  return {
    covered: eligible(covered),
    total: eligible(covered) + eligible(uncovered) + eligible(unreachable) + eligible(unknown),
  }
}

type Coverage = {
  readonly stateNodes: Dimension
  readonly transitions: Dimension
  readonly transitionPairs: Dimension
  readonly exploration: { readonly completedRuns: number }
}
function replay(seed: number) {
  return { seed, command: "bun moon run effect-spectral:test-model" }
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
  }
}
declare module "vitest" {
  interface TaskMeta {
    measurement?: ReturnType<typeof metrics> | { readonly replay: ReturnType<typeof replay> }
  }
}
export function record(task: TestContext["task"], root: string, seed: number) {
  task.meta.measurement = { replay: replay(seed) }
  return (coverage: Coverage) => {
    task.meta.measurement = metrics(root, coverage, seed)
  }
}
