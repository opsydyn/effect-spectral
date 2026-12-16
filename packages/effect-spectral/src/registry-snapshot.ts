import { Effect, Match, Option, Schema } from "effect";

import { readArtifacts, readPins } from "./registry-reader.js";
import { serviceId } from "./registry.js";
import { evaluateRegistry } from "./runtime.js";

const sha256 = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
const revision = Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/));

const pin = Schema.Struct({
  id: serviceId,
  profileSha256: sha256,
  evidenceSha256: sha256,
  baseline: Schema.NullOr(revision),
  candidate: revision,
  passed: Schema.Boolean,
});

type Pin = typeof pin.Type;

const snapshot = Schema.Struct({
  version: Schema.Literal(1),
  assessedAt: Schema.String.check(
    Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
    Schema.makeFilter((s) => Number.isFinite(Date.parse(s))),
  ),
  manifestSha256: sha256,
  passed: Schema.Boolean,
  services: Schema.Array(pin).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(20),
    Schema.makeFilter((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
  ),
}).check(Schema.makeFilter((s) => s.passed === s.services.every((row) => row.passed)));

type Snapshot = typeof snapshot.Type;
const validate = Schema.decodeUnknownEffect(snapshot);
type Hash = (bytes: Uint8Array) => string;

export function* capture(file: string, hash: Hash) {
  const { manifestSha256, artifacts, entries } = yield* readArtifacts(file, hash);
  const gate = yield* evaluateRegistry(entries);
  const services = gate.services.map(({ id, candidate, baseline, passed }) => ({
    ...artifacts.find((row) => row.id === id),
    candidate,
    baseline,
    passed,
  }));
  return yield* validate({
    version: 1,
    assessedAt: gate.assessedAt,
    manifestSha256,
    passed: gate.passed,
    services,
  });
}

const fields = ["candidate", "baseline", "profileSha256", "evidenceSha256"] as const;

function differences(current: Snapshot, approved: Snapshot) {
  const expected = new Map(approved.services.map((row) => [row.id, row]));

  function changed(row: Pin) {
    const prior = expected.get(row.id);
    return (
      (prior &&
        fields.filter((key) => row[key] !== prior[key]).map((key) => row.id + "." + key)) || [
        row.id + ".unexpected",
      ]
    );
  }

  const removed = approved.services.filter((row) => !current.services.some((s) => s.id === row.id));
  return [
    ...((current.manifestSha256 === approved.manifestSha256 && []) || ["manifestSha256"]),
    ...current.services.flatMap(changed),
    ...removed.map((row) => row.id + ".missing"),
  ];
}

function history(current: Snapshot, previous: Snapshot) {
  const before = new Map(previous.services.map((row) => [row.id, row]));
  const after = new Map(current.services.map((row) => [row.id, row]));
  const ids = new Set([...before.keys(), ...after.keys()]);

  function change(id: string) {
    const prior = before.get(id);
    const next = after.get(id);
    const status = Match.value([prior?.passed, next?.passed] as const).pipe(
      Match.when([undefined, Match.any], () => "added"),
      Match.when([Match.any, undefined], () => "removed"),
      Match.when([true, false], () => "regressed"),
      Match.when([false, true], () => "recovered"),
      Match.orElse(() => "unchanged"),
    );
    return { id, status, before: prior?.candidate ?? null, after: next?.candidate ?? null };
  }

  return Array.from(ids, change);
}

const removedService = Schema.is(Schema.Literal("removed"));

type Args = {
  readonly file: string;
  readonly approved: string;
  readonly previous: Option.Option<string>;
};

export function* verify({ file, approved, previous }: Args, hash: Hash) {
  const pins = yield* readPins(approved, snapshot);
  const prior = yield* Effect.forEach(Option.toArray(previous), (path) =>
    Effect.gen(() => readPins(path, snapshot)),
  );
  const current = yield* capture(file, hash);
  const mismatches = differences(current, pins);
  const changes = prior.flatMap((s) => history(current, s));
  const passed =
    current.passed && mismatches.length === 0 && !changes.some((c) => removedService(c.status));
  return { version: 1, passed, mismatches, changes, current };
}
