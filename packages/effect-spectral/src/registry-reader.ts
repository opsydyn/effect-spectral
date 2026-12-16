import { Effect, FileSystem, Match, Option, Path, Schema, Stream } from "effect";

import { serviceRegistry, type ServiceRegistry } from "./registry.js";
import { triangleEvidence } from "./runtime.js";
import { serviceProfile } from "./services.js";

const strict = { onExcessProperty: "error" } as const;
const portable = triangleEvidence;
const pair = Schema.Struct({ baseline: portable, candidate: portable });
const manifest = serviceRegistry;
const limit = 1024 * 1024;
const size = Schema.Number.check(Schema.isLessThanOrEqualTo(limit));
const validateSize = Schema.decodeUnknownEffect(size);
const regular = Schema.decodeUnknownEffect(Schema.Literal("File"));
const allowed = Schema.decodeUnknownEffect(Schema.Literal(true));
type Row = ServiceRegistry["services"][number];
type Hash = (bytes: Uint8Array) => string;

type Root = {
  readonly hash?: Hash;
  readonly dir: string;
  readonly overrides: ReadonlyMap<string, string>;
};

function combine(chunks: readonly Uint8Array[], length: number) {
  const bytes = new Uint8Array(length);

  function append(offset: number, chunk: Uint8Array) {
    bytes.set(chunk, offset);
    return offset + chunk.length;
  }

  chunks.reduce(append, 0);
  return bytes;
}

function* contents<A, I>(file: string, schema: Schema.Codec<A, I>, hash?: Hash) {
  const fs = yield* FileSystem.FileSystem;
  const info = yield* fs.stat(file);
  yield* regular(info.type);
  yield* validateSize(Number(info.size));
  const chunks = yield* Stream.runCollect(fs.stream(file, { bytesToRead: limit + 1 }));
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  yield* validateSize(length);
  const bytes = combine(chunks, length);
  const text = yield* Effect.try(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(schema), strict);
  const value = yield* decode(text);
  const sha256 = hash && (yield* Effect.try(() => hash(bytes)));
  return { value, sha256 };
}

function* confined<A, I>(
  root: Root,
  relative: string,
  schema: Schema.Codec<A, I>,
  override?: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = yield* fs.realPath(override ?? path.join(root.dir, relative));
  yield* allowed(Boolean(override) || file.startsWith(root.dir + path.sep));
  return yield* contents(file, schema, root.hash);
}

function* evidence<A, I>(root: Root, id: string, relative: string, schema: Schema.Codec<A, I>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const override = root.overrides.get(id);
  const exists = fs.exists(override ?? path.join(root.dir, relative));
  const read = Effect.gen(() => confined(root, relative, schema, override));
  const valid = read.pipe(Effect.option, Effect.map(Option.getOrElse(() => "invalid" as const)));
  const result = yield* valid.pipe(Effect.when(exists));
  return Option.getOrElse(result, () => "missing" as const);
}

function* candidate(root: Root, row: Row) {
  const kind = Match.value(row).pipe(
    Match.when({ report: Match.string }, (r) => evidence(root, row.id, r.report, portable)),
    Match.orElse((r) => evidence(root, row.id, r.pair, pair)),
  );
  const document = yield* kind;
  const data = Match.value(document).pipe(
    Match.when(Match.string, (s) => s),
    Match.orElse((d) => d.value),
  );
  const paired = typeof data === "object" && "baseline" in data;
  return {
    input: (paired && data) || { candidate: data },
    evidenceSha256: typeof document === "object" && document.sha256,
  };
}

function* resolve(root: Root, row: Row) {
  const { value: profile, sha256: profileSha256 } = yield* confined(
    root,
    row.profile,
    serviceProfile,
  );
  yield* allowed(profile.id === row.id);
  const { input, evidenceSha256 } = yield* candidate(root, row);
  return {
    artifact: { id: row.id, profileSha256, evidenceSha256 },
    service: {
      profile,
      ...input,
      maxAgeHours: row.maxAgeHours ?? 24,
      requireFresh: row.requireFresh ?? false,
    },
  };
}

function* discover(file: string, overrides: ReadonlyMap<string, string>, hash?: Hash) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { value: config, sha256: manifestSha256 } = yield* contents(file, manifest, hash);
  const folder = path.dirname(path.resolve(file));
  const dir = yield* fs.realPath(folder);
  const root = { dir, overrides, ...(hash && { hash }) };

  function register(row: Row) {
    const task = Effect.gen(() => resolve(root, row));
    return task.pipe(
      Effect.option,
      Effect.map((service) => ({ id: row.id, service })),
    );
  }

  const records = yield* Effect.forEach(config.services, register, { concurrency: 4 });
  const invalidProfiles = records.filter((r) => Option.isNone(r.service)).map((r) => r.id);
  const valid = records.flatMap((r) => Option.toArray(r.service));
  return {
    manifestSha256,
    artifacts: valid.map((r) => r.artifact),
    entries: { registry: { invalidProfiles }, services: valid.map((r) => r.service) },
  };
}

function* load(file: string, overrides: ReadonlyMap<string, string> = new Map()) {
  const fs = yield* FileSystem.FileSystem;
  const data = Effect.gen(() => discover(file, overrides));
  const result = yield* data.pipe(
    Effect.map((r) => r.entries),
    Effect.when(fs.exists(file)),
  );
  return Option.getOrElse(result, () => ({ registry: "missing" as const }));
}

export const readRegistry = Effect.fnUntraced(
  load,
  Effect.option,
  Effect.map(Option.getOrElse(() => ({ registry: "invalid" as const }))),
);

export function* readArtifacts(file: string, hash: Hash) {
  const result = yield* discover(file, new Map(), hash);
  yield* allowed(result.entries.registry.invalidProfiles.length === 0);
  return result;
}

export function* readPins<A, I>(file: string, schema: Schema.Codec<A, I>) {
  return (yield* contents(file, schema)).value;
}
