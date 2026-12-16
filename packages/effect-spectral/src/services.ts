import { Match, Option, Schema } from "effect";

import { serviceId } from "./registry.js";
import type { TriangleEvidence } from "./runtime.js";

const text = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(256));
const percent = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(100));
const clean = Schema.is(Schema.Literal("clean"));
const passed = Schema.is(Schema.Literal("passed"));
const failed = Schema.is(Schema.Literal("failed"));
const unknownRevision = Schema.is(Schema.Literal("unknown"));

const runs = Schema.Int.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER),
);

const requirement = Schema.Struct({
  name: text,
  discipline: Schema.Literals(["specify", "verify", "attack"]),
  minimumRuns: Schema.optionalKey(runs),
});

type Key = typeof requirement.Type;
const key = (r: Key) => r.discipline + "/" + r.name;
const unique = (rs: readonly Key[]) => new Set(rs.map(key)).size === rs.length;

export const serviceProfile = Schema.Struct({
  version: Schema.Literal(1),
  id: serviceId,
  subject: text,
  required: Schema.Array(requirement).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
    Schema.makeFilter(unique),
  ),
  requireBaseline: Schema.optionalKey(Schema.Boolean),
  mutation: Schema.optionalKey(Schema.Struct({ minimumPercent: percent, maximumDrop: percent })),
});

export type ServiceProfile = typeof serviceProfile.Type;
type Input = TriangleEvidence | "invalid" | "missing";

type Entry = {
  readonly profile: ServiceProfile;
  readonly candidate: Input;
  readonly baseline?: Input;
};

type Check = TriangleEvidence["checks"][number];
type Mutation = NonNullable<TriangleEvidence["mutation"]>;
const issue = (ok: boolean, reason: string) => (ok && []) || [reason];

function requirements(profile: ServiceProfile, c: TriangleEvidence) {
  const checks = new Map(c.checks.map((check) => [key(check), check]));

  function required(rule: Key) {
    const check = checks.get(key(rule));
    return Match.value(check).pipe(
      Match.when(undefined, () => [key(rule) + " missing"]),
      Match.when({ outcome: "passed" }, (v) =>
        issue((v.replay?.runs ?? 0) >= (rule.minimumRuns ?? 0), key(rule) + " below minimum runs"),
      ),
      Match.orElse((v) => [key(rule) + " " + v.outcome]),
    );
  }

  return [
    ...issue(unique(c.checks), "Duplicate check identity"),
    ...profile.required.flatMap(required),
  ];
}

const conclusive = (m: Mutation) => m.caught + m.missed;

function usable(m: Mutation) {
  const complete = m.timeout + m.unreliable + m.untested + m.budgetSkipped === 0;
  const bound = clean(m.binding?.workspace);
  return complete && bound && conclusive(m) > 0;
}

function difference(a: Mutation, b: Mutation, drop: number) {
  const prior = BigInt(conclusive(a));
  const next = BigInt(conclusive(b));
  const loss = BigInt(a.caught) * next - BigInt(b.caught) * prior;
  const comparable = a.tool === b.tool && a.version === b.version;
  return [
    ...issue(comparable, "Mutation tool changed"),
    ...issue(loss * 100n <= BigInt(drop) * prior * next, "Mutation effectiveness dropped"),
  ];
}

function mutationGate(
  p: NonNullable<ServiceProfile["mutation"]>,
  c: TriangleEvidence,
  b?: TriangleEvidence,
) {
  function candidate(m: Mutation) {
    const sufficient = BigInt(m.caught) * 100n >= BigInt(p.minimumPercent) * BigInt(conclusive(m));
    const prior = b?.mutation;
    const comparison =
      (b &&
        ((prior && usable(prior) && difference(prior, m, p.maximumDrop)) || [
          "Baseline mutation evidence incomplete",
        ])) ||
      [];
    return [
      ...issue(usable(m), "Mutation evidence incomplete or unbound"),
      ...issue(sufficient, "Below minimum mutation percentage"),
      ...comparison,
    ];
  }

  return Option.match(Option.fromUndefinedOr(c.mutation), {
    onNone: () => ["Mutation evidence missing"],
    onSome: candidate,
  });
}

export function lostChecks(b: TriangleEvidence, c: TriangleEvidence) {
  const current = new Map(c.checks.map((check) => [key(check), check]));

  function lost(check: Check) {
    const observed = current.get(key(check));
    const change = {
      name: check.name,
      discipline: check.discipline,
      previous: check.outcome,
      current: observed?.outcome ?? "missing",
    };
    return (passed(observed?.outcome) && []) || [change];
  }

  return b.checks.filter((v) => passed(v.outcome)).flatMap(lost);
}

function regressions(b: TriangleEvidence, c: TriangleEvidence) {
  const different = b.triangle.revision !== c.triangle.revision;
  const pinned = !unknownRevision(b.triangle.revision) && !unknownRevision(c.triangle.revision);
  return [
    ...issue(pinned && different, "Distinct known revisions required"),
    ...issue(unique(b.checks), "Duplicate baseline checks"),
    ...lostChecks(b, c).map((change) => key(change) + " no longer passing"),
  ];
}

function evaluate(profile: ServiceProfile, c: TriangleEvidence, b?: TriangleEvidence) {
  const failures = c.checks.filter((v) => failed(v.outcome)).map((v) => key(v) + " failed");
  const reasons = [
    ...issue(c.triangle.subject === profile.subject, "Candidate subject mismatch"),
    ...requirements(profile, c),
    ...failures,
    ...((b && regressions(b, c)) || []),
    ...((profile.mutation && mutationGate(profile.mutation, c, b)) || []),
  ];
  return Array.from(new Set(reasons));
}

export function decideService({ profile, candidate, baseline }: Entry) {
  const prior = typeof baseline === "object" && baseline;
  const source = typeof candidate === "object" && candidate;
  const expected = profile.requireBaseline || baseline !== undefined;
  const issues = [
    ...((expected && !prior && ["Baseline " + (baseline || "missing")]) || []),
    ...((prior && issue(prior.triangle.subject === profile.subject, "Baseline subject mismatch")) ||
      []),
    ...((source && evaluate(profile, source, prior || undefined)) || ["Candidate " + candidate]),
  ];
  return { id: profile.id, subject: profile.subject, passed: issues.length === 0, reasons: issues };
}
