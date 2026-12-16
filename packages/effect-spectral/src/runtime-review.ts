import { Match, Schema } from "effect";

import type { RuntimeEvidence } from "./runtime.js";

type Check = RuntimeEvidence["checks"][number];
type Counts = NonNullable<Check["lifecycle"]>["states"];
const unknown = Schema.is(Schema.Literal("unknown"));

export function revision(recorded?: string, head?: string) {
  const unavailable = !recorded || !head || unknown(recorded) || unknown(head);
  return Match.value(unavailable).pipe(
    Match.when(Boolean, () => "unknown" as const),
    Match.orElse(() => (recorded === head && ("same" as const)) || ("different" as const)),
  );
}

function ratio(value: Counts) {
  return value.covered + "/" + value.total;
}

function loss(name: string, before?: Counts, after?: Counts) {
  const present = (v: Counts | undefined): v is Counts => Boolean(v?.total);
  return Match.value({ before, after }).pipe(
    Match.when({ before: present, after: present }, (v) => decline(name, v.before, v.after)),
    Match.when({ before: present }, () => [name + " unavailable"]),
    Match.orElse(() => []),
  );
}

function decline(name: string, before: Counts, after: Counts) {
  const dropped =
    BigInt(after.covered) * BigInt(before.total) < BigInt(before.covered) * BigInt(after.total);
  return (dropped && [name + " " + ratio(before) + " → " + ratio(after)]) || [];
}

const outcome = Match.type<{ previous?: Check["outcome"]; current: Check["outcome"] }>().pipe(
  Match.when({ previous: "passed", current: "failed" }, () => ["New failure"]),
  Match.when({ previous: "passed", current: "skipped" }, () => ["Check skipped"]),
  Match.when({ previous: "failed", current: "passed" }, () => ["Recovered"]),
  Match.orElse(() => []),
);

function changes(current: Check, previous: Check) {
  const a = previous.lifecycle;
  const b = current.lifecycle;
  return [
    ...outcome({ previous: previous.outcome, current: current.outcome }),
    ...loss("States", a?.states, b?.states),
    ...loss("Transitions", a?.transitions, b?.transitions),
    ...loss("Transition pairs", a?.transitionPairs, b?.transitionPairs),
  ];
}

export function review(evidence: RuntimeEvidence) {
  const prior = evidence.history?.[0]?.checks ?? [];

  function compare(item: Check) {
    const matches = prior.filter(
      (p) => p.name === item.name && p.provenance?.task === item.provenance?.task,
    );
    const previous = matches.length === 1 && matches[0];
    return {
      revision: revision(item.provenance?.revision, evidence.head),
      changes: (previous && changes(item, previous)) || [],
      compared: Boolean(previous),
    };
  }

  return evidence.checks.map(compare);
}
