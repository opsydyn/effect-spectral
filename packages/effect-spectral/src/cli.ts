import { Effect, Schema } from "effect";

import { compare } from "./compatibility.js";

const text = Schema.String.check(Schema.isPattern(/\S/));
const legacy = Schema.is(Schema.Literals(["operation-removed", "response-required-removed"]));
const hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));

const exception = Schema.Struct({
  code: text,
  pointer: text,
  reason: text,
});

const reviewSchema = Schema.Struct({
  sha256: hash,
  candidateSha256: Schema.optionalKey(hash),
  review: text,
  exceptions: Schema.Array(exception),
});

const decodeReview = Schema.decodeUnknownEffect(Schema.fromJsonString(reviewSchema), {
  onExcessProperty: "error",
});

const parse = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
type Location = Pick<typeof exception.Type, "code" | "pointer">;
const key = (location: Location) => location.code + ":" + location.pointer;

function enforce(changes: readonly Location[], exceptions: readonly Location[]) {
  const waived = new Set(exceptions.map(key));
  const observed = new Set(changes.map(key));
  const valid =
    waived.size === exceptions.length && exceptions.every((entry) => observed.has(key(entry)));
  return { valid, passed: changes.every((change) => waived.has(key(change))) };
}

function matchesCandidate(review: typeof reviewSchema.Type, actual: string) {
  return (
    review.candidateSha256 === actual ||
    (review.candidateSha256 === undefined && review.exceptions.every((e) => legacy(e.code)))
  );
}

type Snapshot = { readonly bytes: Uint8Array; readonly text: string };

function* reviewed(
  baseline: Snapshot,
  candidate: Snapshot,
  reviewText: string,
  digest: (bytes: Uint8Array) => string,
) {
  const review = yield* decodeReview(reviewText);
  yield* Effect.succeed(digest(baseline.bytes)).pipe(
    Effect.filterOrFail(
      (value) => value === review.sha256,
      () => new Error("Baseline mismatch"),
    ),
  );
  const before = yield* parse(baseline.text);
  const candidateSha256 = yield* Effect.succeed(digest(candidate.bytes)).pipe(
    Effect.filterOrFail(
      (actual) => matchesCandidate(review, actual),
      () => new Error("Candidate digest missing or mismatched"),
    ),
  );
  const after = yield* parse(candidate.text);
  const result = yield* compare(before, after);
  const { passed } = yield* Effect.succeed(enforce(result.changes, review.exceptions)).pipe(
    Effect.filterOrFail(
      (decision) => decision.valid,
      () => new Error("Stale or duplicate exception"),
    ),
  );
  return { ...result, ...review, candidateSha256, passed };
}

export const reviewedComparison = Effect.fnUntraced(reviewed);
