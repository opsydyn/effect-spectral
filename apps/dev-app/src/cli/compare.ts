import { BunServices } from "@effect/platform-bun"
import { HttpApiSpectral } from "@opsydyn/effect-spectral"
import { Console, Effect, FileSystem, Schema } from "effect"
import { createHash } from "node:crypto"

const text = Schema.String.check(Schema.isPattern(/\S/))
const legacy = Schema.is(Schema.Literals(["operation-removed", "response-required-removed"]))
const hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const exception = Schema.Struct({
  code: text,
  pointer: text,
  reason: text,
})
const reviewSchema = Schema.Struct({
  sha256: hash,
  candidateSha256: Schema.optionalKey(hash),
  review: text,
  exceptions: Schema.Array(exception),
})
const decodeReview = Schema.decodeUnknownEffect(Schema.fromJsonString(reviewSchema), {
  onExcessProperty: "error",
})
const parse = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))
const encode = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
type Location = Pick<typeof exception.Type, "code" | "pointer">
const key = (location: Location) => location.code + ":" + location.pointer
function enforce(changes: readonly Location[], exceptions: readonly Location[]) {
  const waived = new Set(exceptions.map(key))
  const observed = new Set(changes.map(key))
  const valid =
    waived.size === exceptions.length && exceptions.every((entry) => observed.has(key(entry)))
  return { valid, passed: changes.every((change) => waived.has(key(change))) }
}
function matchesCandidate(review: typeof reviewSchema.Type, actual: string) {
  return (
    review.candidateSha256 === actual ||
    (review.candidateSha256 === undefined && review.exceptions.every((e) => legacy(e.code)))
  )
}
function* inspect() {
  const fs = yield* FileSystem.FileSystem
  const review = yield* decodeReview(yield* fs.readFileString(Bun.argv[4] ?? ""))
  const bytes = yield* fs.readFile(Bun.argv[2] ?? "")
  yield* Effect.succeed(digest(bytes)).pipe(
    Effect.filterOrFail(
      (value) => value === review.sha256,
      () => new Error("Baseline mismatch"),
    ),
  )
  const before = yield* parse(new TextDecoder().decode(bytes))
  const candidate = yield* fs.readFile(Bun.argv[3] ?? "")
  const candidateSha256 = yield* Effect.succeed(digest(candidate)).pipe(
    Effect.filterOrFail(
      (actual) => matchesCandidate(review, actual),
      () => new Error("Candidate digest missing or mismatched"),
    ),
  )
  const after = yield* parse(new TextDecoder().decode(candidate))
  const result = yield* HttpApiSpectral.compare(before, after)
  const { passed } = yield* Effect.succeed(enforce(result.changes, review.exceptions)).pipe(
    Effect.filterOrFail(
      (decision) => decision.valid,
      () => new Error("Stale or duplicate exception"),
    ),
  )
  yield* Console.log(yield* encode({ ...result, ...review, candidateSha256, passed }))
  return Number(!passed)
}
const failed = Console.error(
  "Comparison failed. Check snapshots, baseline digest and review.",
).pipe(Effect.map(() => 2))
const withBun = Effect.provide(BunServices.layer)
const program = Effect.gen(inspect)
const task = program.pipe(
  withBun,
  Effect.catchCause(() => failed),
)
process.exitCode = await Effect.runPromise(task)
