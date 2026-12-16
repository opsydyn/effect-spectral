import { DateTime, Match } from "effect";

import { serviceAge } from "./registry.js";
import type { RuntimeEvidence } from "./runtime.js";
import { decideService, lostChecks } from "./services.js";

type Entry = NonNullable<RuntimeEvidence["services"]>[number];

const violations = Match.type<ReturnType<typeof serviceAge>["freshness"]>().pipe(
  Match.when("stale", () => ["Stale evidence"]),
  Match.when("future", () => ["Future evidence timestamp"]),
  Match.orElse(() => []),
);

function revision(input: Entry["baseline"]) {
  return (typeof input === "object" && input.triangle.revision) || null;
}

function mutations(input: Entry["baseline"]) {
  const m = typeof input === "object" && input.mutation;
  return (
    (m && {
      tool: m.tool,
      version: m.version,
      caught: m.caught,
      missed: m.missed,
      unviable: m.unviable,
    }) ||
    null
  );
}

function changes({ baseline, candidate }: Entry) {
  const both = typeof baseline === "object" && typeof candidate === "object";
  return {
    lostChecks: (both && lostChecks(baseline, candidate)) || [],
    mutation: { before: mutations(baseline), after: mutations(candidate) },
  };
}

export function assessEntry(entry: Entry, now: DateTime.Utc) {
  const gate = decideService(entry);
  const age = serviceAge(entry, DateTime.toEpochMillis(now));
  const requireFresh = entry.requireFresh ?? false;
  const extra = (requireFresh && violations(age.freshness)) || [];
  const reasons = [...gate.reasons, ...extra];
  return {
    ...gate,
    ...age,
    requireFresh,
    changes: changes(entry),
    baseline: revision(entry.baseline),
    candidate: revision(entry.candidate),
    passed: reasons.length === 0,
    reasons,
  };
}

export function consolidate(
  entries: readonly Entry[],
  invalidProfiles: readonly string[],
  now: DateTime.Utc,
) {
  const services = entries.map((entry) => assessEntry(entry, now));
  const total = services.length + invalidProfiles.length;
  const passed = services.filter((gate) => gate.passed).length;
  const blocked = total - passed;
  const reasons = [
    ...((total && []) || ["No services registered"]),
    ...invalidProfiles.map((id) => id + " invalid profile"),
  ];
  return {
    version: 1,
    assessedAt: DateTime.formatIso(now),
    passed: total > 0 && blocked === 0,
    summary: { total, passed, blocked },
    invalidProfiles,
    reasons,
    services,
  };
}
