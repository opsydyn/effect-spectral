import { serviceRegistry, type ServiceRegistry } from "./registry.js"
import { serviceProfile } from "./services.js"
import { triangleEvidence } from "./runtime.js"
import { Effect, FileSystem, Stream, Match, Option, Path, Schema } from "effect"

const strict = { onExcessProperty: "error" } as const
const portable = triangleEvidence
const pair = Schema.Struct({ baseline: portable, candidate: portable })
const manifest = serviceRegistry
const limit = 1024 * 1024
const size = Schema.Number.check(Schema.isLessThanOrEqualTo(limit))
const validateSize = Schema.decodeUnknownEffect(size)
const regular = Schema.decodeUnknownEffect(Schema.Literal("File"))
const allowed = Schema.decodeUnknownEffect(Schema.Literal(true))
type Row = ServiceRegistry["services"][number]
type Root = { readonly dir: string; readonly overrides: ReadonlyMap<string, string> }

function decodeText(chunks: readonly Uint8Array[]) {
  const decoder = new TextDecoder("utf-8", { fatal: true })
  return chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode()
}
function* contents<A, I>(file: string, schema: Schema.Codec<A, I>) {
  const fs = yield* FileSystem.FileSystem
  const info = yield* fs.stat(file)
  yield* regular(info.type)
  yield* validateSize(Number(info.size))
  const chunks = yield* Stream.runCollect(fs.stream(file, { bytesToRead: limit + 1 }))
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0)
  yield* validateSize(length)
  const text = yield* Effect.try(() => decodeText(chunks))
  const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(schema), strict)
  return yield* decode(text)
}
function* confined<A, I>(
  root: Root,
  relative: string,
  schema: Schema.Codec<A, I>,
  override?: string,
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = yield* fs.realPath(override ?? path.join(root.dir, relative))
  yield* allowed(Boolean(override) || file.startsWith(root.dir + path.sep))
  return yield* contents(file, schema)
}
function* evidence<A, I>(root: Root, id: string, relative: string, schema: Schema.Codec<A, I>) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const override = root.overrides.get(id)
  const exists = fs.exists(override ?? path.join(root.dir, relative))
  const read = Effect.gen(() => confined(root, relative, schema, override))
  const valid = read.pipe(Effect.option, Effect.map(Option.getOrElse(() => "invalid" as const)))
  const result = yield* valid.pipe(Effect.when(exists))
  return Option.getOrElse(result, () => "missing" as const)
}
function* candidate(root: Root, row: Row) {
  const kind = Match.value(row).pipe(
    Match.when({ report: Match.string }, (r) => evidence(root, row.id, r.report, portable)),
    Match.orElse((r) => evidence(root, row.id, r.pair, pair)),
  )
  const data = yield* kind
  const paired = typeof data === "object" && "baseline" in data
  return (paired && data) || { candidate: data }
}
function* resolve(root: Root, row: Row) {
  const profile = yield* confined(root, row.profile, serviceProfile)
  yield* allowed(profile.id === row.id)
  const input = yield* candidate(root, row)
  return {
    profile,
    ...input,
    maxAgeHours: row.maxAgeHours ?? 24,
    requireFresh: row.requireFresh ?? false,
  }
}
function* discover(file: string, overrides: ReadonlyMap<string, string>) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const config = yield* contents(file, manifest)
  const folder = path.dirname(path.resolve(file))
  const dir = yield* fs.realPath(folder)
  const root = { dir, overrides }
  function register(row: Row) {
    const task = Effect.gen(() => resolve(root, row))
    return task.pipe(
      Effect.option,
      Effect.map((service) => ({ id: row.id, service })),
    )
  }
  const records = yield* Effect.forEach(config.services, register, { concurrency: 4 })
  const invalidProfiles = records.filter((r) => Option.isNone(r.service)).map((r) => r.id)
  return {
    registry: { invalidProfiles },
    services: records.flatMap((r) => Option.toArray(r.service)),
  }
}
function* load(file: string, overrides: ReadonlyMap<string, string> = new Map()) {
  const fs = yield* FileSystem.FileSystem
  const data = Effect.gen(() => discover(file, overrides))
  const result = yield* data.pipe(Effect.when(fs.exists(file)))
  return Option.getOrElse(result, () => ({ registry: "missing" as const }))
}
export const readRegistry = Effect.fnUntraced(
  load,
  Effect.option,
  Effect.map(Option.getOrElse(() => ({ registry: "invalid" as const }))),
)
