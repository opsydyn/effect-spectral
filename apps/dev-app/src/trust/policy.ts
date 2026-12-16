import type { RuntimeEvidence } from "@opsydyn/effect-spectral";
import { Match, Schema } from "effect";

const percent = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(100));

export const thresholds = Schema.Struct({
  minimumMutationPercent: percent,
  maximumMutationDrop: percent,
  maximumCoverageDrop: percent,
});

type Policy = typeof thresholds.Type;
type Model = Pick<RuntimeEvidence["checks"][number], "name" | "lifecycle" | "outcome">;
type Counts = { readonly covered: number; readonly total: number };

type Result = {
  readonly models: readonly Model[];
  readonly mutation: { readonly caught: number; readonly missed: number };
};

type Baseline = Result & { readonly revision: string };

function ratio(count: Counts) {
  return count.covered + "/" + count.total;
}

function drop(name: string, before: Counts, after: Counts, limit: number) {
  const old = BigInt(before.total);
  const now = BigInt(after.total);
  const difference = BigInt(before.covered) * now - BigInt(after.covered) * old;
  const below = difference * 100n > BigInt(limit) * old * now;
  return (below && [name + " " + ratio(before) + " → " + ratio(after)]) || [];
}

const dimensions = ["states", "transitions", "transitionPairs"] as const;
const measured = (c: Counts | undefined): c is Counts => Boolean(c?.total);

function modelChanges(old: Model, models: readonly Model[], limit: number) {
  const matches = models.filter((model) => model.name === old.name);
  const current = matches[0];

  function compare(key: (typeof dimensions)[number]) {
    const before = old.lifecycle?.[key];
    const after = current?.lifecycle?.[key];
    const label = old.name + " · " + key;
    return Match.value({ before, after }).pipe(
      Match.when({ before: measured, after: measured }, (m) =>
        drop(label, m.before, m.after, limit),
      ),
      Match.orElse(() => [label + " unavailable"]),
    );
  }

  return Match.value(matches.length).pipe(
    Match.when(1, () => dimensions.flatMap(compare)),
    Match.orElse(() => [old.name + " missing or duplicated"]),
  );
}

function counts(m: Result["mutation"]) {
  return { covered: m.caught, total: m.caught + m.missed };
}

export function compareRuns(
  current: Result,
  baseline: Baseline | undefined,
  expected: string,
  policy: Policy,
) {
  return Match.value(baseline).pipe(
    Match.when(undefined, () => ["Main baseline unavailable"]),
    Match.when(
      (b) => b.revision !== expected,
      () => ["Main baseline revision mismatch"],
    ),
    Match.orElse((b) => [
      ...b.models.flatMap((model) =>
        modelChanges(model, current.models, policy.maximumCoverageDrop),
      ),
      ...drop(
        "Mutation effectiveness",
        counts(b.mutation),
        counts(current.mutation),
        policy.maximumMutationDrop,
      ),
    ]),
  );
}

const passed = Schema.is(Schema.Literal("passed"));

function modelIssues(model: Model) {
  const complete = dimensions.every((key) => measured(model.lifecycle?.[key]));
  const valid = passed(model.outcome) && complete;
  return (valid && []) || [model.name + " failed, skipped or incomplete"];
}

export function gates(current: Result, policy: Policy) {
  const m = counts(current.mutation);
  const enough =
    BigInt(m.covered) * 100n >= BigInt(policy.minimumMutationPercent) * BigInt(m.total);
  const names = new Set(current.models.map((c) => c.name));
  return [
    ...current.models.flatMap(modelIssues),
    ...((names.size === current.models.length && names.size > 0 && []) || [
      "Missing or duplicated models",
    ]),
    ...((m.total && enough && []) || ["Mutation evidence missing or below minimum"]),
  ];
}
