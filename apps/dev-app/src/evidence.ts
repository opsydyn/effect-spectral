import { HttpApiSpectral, type RuntimeEvidence } from "@opsydyn/effect-spectral";
import { DateTime, Effect, Match, Option, Schema } from "effect";

const integer = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const entry = Schema.Struct({
  mutant: Schema.Struct({
    id: Schema.String.check(Schema.isPattern(/^[\da-f]{24}$/)),
    file: Schema.String.check(Schema.isPattern(/(?:^|[\\/])[^\\/]{1,256}$/)),
  }),
  outcome: Schema.Literals(["caught", "missed", "timeout", "untested", "unviable", "unreliable"]),
});

const reportSchema = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  tool: Schema.Literal("mutant.cafe"),
  toolVersion: Schema.String.check(Schema.isPattern(/^\d+\.\d+\.\d+$/)),
  run: integer,
  selected: integer,
  budgetSkipped: integer,
  results: Schema.Array(entry),
  notMutated: Schema.Array(Schema.Unknown),
});

function complete(r: typeof reportSchema.Type) {
  const ids = new Set(r.results.map((v) => v.mutant.id));
  const accounted = r.selected === r.run + r.budgetSkipped;
  return r.results.length === r.run && accounted && ids.size === r.run;
}

const outcomes = reportSchema.check(Schema.makeFilter(complete));
const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(outcomes));

function summarize(report: typeof outcomes.Type, recordedAt: string) {
  const count = (status: (typeof entry.Type)["outcome"]) =>
    report.results.filter((item) => item.outcome === status).length;
  const missed = Schema.is(Schema.Literal("missed"));
  const survivors = report.results
    .filter((r) => missed(r.outcome))
    .map((r) => r.mutant.id)
    .slice(0, 20);
  const names = report.results.map((r) => r.mutant.file.split(/[\\/]/).at(-1) ?? "unknown");
  const files = Array.from(new Set(names)).slice(0, 20);
  return {
    version: report.toolVersion,
    recordedAt,
    caught: count("caught"),
    missed: count("missed"),
    timeout: count("timeout"),
    unviable: count("unviable"),
    unreliable: count("unreliable"),
    untested: count("untested"),
    budgetSkipped: report.budgetSkipped,
    notMutated: report.notMutated.length,
    files,
    survivors,
  } satisfies RuntimeEvidence["mutation"];
}

const location = new URL(
  "../../../packages/effect-spectral/mutants.out/outcomes.json",
  import.meta.url,
);

const limit = 16 * 1024 * 1024;
const checkSize = Schema.Number.check(Schema.isLessThanOrEqualTo(limit));
const validate = Schema.decodeUnknownEffect(checkSize);

function* legacy() {
  const file = Bun.file(location);
  yield* validate(file.size);
  const text = yield* Effect.tryPromise(() => file.slice(0, limit).text());
  return yield* parseMutation(text, file.lastModified);
}

const fromJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const validateReport = Schema.decodeUnknownEffect(HttpApiSpectral.RuntimeEvidence, {
  onExcessProperty: "error",
});

export function* verifyBinding(text: string, metadata: string, modified: number) {
  const digest = yield* Effect.tryPromise(() =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  );
  const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  const binding = yield* fromJson(metadata);
  const summary = yield* parseMutation(text, modified);
  const report = yield* validateReport({
    version: 1,
    checks: [],
    mutation: { ...summary, binding },
  });
  const matches = Schema.decodeUnknownEffect(Schema.Literal(sha256));
  yield* matches(report.mutation?.binding?.sha256);
  const proof = report.mutation?.binding;
  return { ...summary, ...(proof && { binding: proof }) };
}

const metadata = new URL("../../../reports/inputs/binding.json", import.meta.url);
const raw = new URL("mutants.json", metadata);

export function* boundMutation() {
  const file = Bun.file(raw);
  yield* validate(file.size);
  const text = yield* Effect.tryPromise(() => file.slice(0, limit).text());
  const sidecar = yield* Effect.tryPromise(() => Bun.file(metadata).slice(0, 2048).text());
  return yield* verifyBinding(text, sidecar, file.lastModified);
}

export function* parseMutation(text: string, modified: number) {
  const report = yield* decode(text);
  const date = yield* Effect.fromOption(DateTime.make(modified));
  return summarize(report, DateTime.formatIso(date));
}

export async function revision() {
  const git = Bun.spawn(["git", "rev-parse", "HEAD"], {
    cwd: import.meta.dir,
    stdout: "pipe",
    stderr: "ignore",
  });
  const text = await new Response(git.stdout).text();
  const code = await git.exited;
  return Match.value(code).pipe(
    Match.when(0, () => text.trim()),
    Match.orElse(() => "unknown"),
  );
}

export function* context() {
  const current = Effect.tryPromise(revision);
  const result = yield* Effect.option(current);
  const head = Option.getOrElse(result, () => "unknown");
  const bound = yield* Effect.tryPromise(() => Bun.file(metadata).exists());
  const reader = Match.value(bound).pipe(
    Match.when(Boolean, () => boundMutation),
    Match.orElse(() => legacy),
  );
  const read = Effect.gen(reader);
  const score = yield* Effect.option(read);
  const summary = Option.match(score, { onNone: () => ({}), onSome: (mutation) => ({ mutation }) });
  return { head, ...summary };
}
