import { Match, Schema } from "effect";

import type { TriangleEvidence } from "./runtime.js";

export const serviceId = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]{0,62}$/));
export const hours = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(8760));

const relative = Schema.String.check(
  Schema.isMaxLength(512),
  Schema.isPattern(/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.json$/),
);

const common = {
  id: serviceId,
  profile: relative,
  maxAgeHours: Schema.optionalKey(hours),
  requireFresh: Schema.optionalKey(Schema.Boolean),
};

const entry = Schema.Union([
  Schema.Struct({ ...common, report: relative }),
  Schema.Struct({ ...common, pair: relative }),
]);

const entries = Schema.Array(entry).check(
  Schema.isMaxLength(20),
  Schema.makeFilter((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
);

export const serviceRegistry = Schema.Struct({ version: Schema.Literal(1), services: entries });
export type ServiceRegistry = typeof serviceRegistry.Type;

export const registryDetails = Schema.Struct({
  invalidProfiles: Schema.Array(serviceId).check(Schema.isMaxLength(20)),
});

export const registryStatus = Schema.Union([
  Schema.Literals(["missing", "invalid"]),
  registryDetails,
]);

type Sample = {
  readonly candidate: TriangleEvidence | "missing" | "invalid";
  readonly maxAgeHours?: number;
};

function timestamps(report: TriangleEvidence) {
  const times = [report.triangle.recordedAt, ...report.checks.map((c) => c.recordedAt)];
  const mutation = report.mutation;
  return [...times, ...((mutation && [mutation.recordedAt]) || [])].map(Date.parse);
}

export function serviceAge(entry: Sample, now: number) {
  const maxAgeHours = entry.maxAgeHours ?? 24;
  const source = entry.candidate;
  const dates = (typeof source === "object" && timestamps(source)) || [];
  const cutoff = now - maxAgeHours * 3600000;
  const freshness = Match.value(dates).pipe(
    Match.when(
      (d) => d.length === 0,
      () => "unavailable" as const,
    ),
    Match.when(
      (d) => Math.max(...d) > now,
      () => "future" as const,
    ),
    Match.when(
      (d) => Math.min(...d) <= cutoff,
      () => "stale" as const,
    ),
    Match.orElse(() => "fresh" as const),
  );
  return { freshness, maxAgeHours };
}
