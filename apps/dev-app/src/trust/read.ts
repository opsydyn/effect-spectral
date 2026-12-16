import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Config, Effect, Option, Schema } from "effect";

import { readRegistry } from "./registry.js";

const limit = 1024 * 1024;
const bounded = Schema.Number.check(Schema.isLessThanOrEqualTo(limit));
const check = Schema.decodeUnknownEffect(bounded);

function reader<A, I>(schema: Schema.Codec<A, I>, variable: string, location: URL) {
  const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(schema));
  const defaultPath = Bun.fileURLToPath(location);

  function* contents(file: Bun.BunFile) {
    yield* check(file.size);
    const text = yield* Effect.tryPromise(() => file.slice(0, limit).text());
    return yield* decode(text);
  }

  const parse = Effect.fnUntraced(
    contents,
    Effect.option,
    Effect.map(Option.getOrElse(() => "invalid" as const)),
  );

  function* load() {
    const path = yield* Config.String(variable).pipe(Config.withDefault(defaultPath));
    const file = Bun.file(path);
    const exists = Effect.tryPromise(() => file.exists());
    const report = yield* parse(file).pipe(Effect.when(exists));
    return Option.getOrElse(report, () => "missing" as const);
  }

  const read = Effect.fnUntraced(
    load,
    Effect.option,
    Effect.map(Option.getOrElse(() => "invalid" as const)),
  );
  return { read };
}

export const { read: readTrust } = reader(
  HttpApiSpectral.TrustReport,
  "TRUST_REPORT",
  new URL("../../../../reports/trust/triangle.json", import.meta.url),
);

export const { read: readExploration } = reader(
  HttpApiSpectral.Exploration,
  "EXPLORATION_REPORT",
  new URL("../../../../reports/exploration.json", import.meta.url),
);

export const { read: readConsumer } = reader(
  HttpApiSpectral.ConsumerComparison,
  "POSTCODES_REPORT",
  new URL("../../../../reports/postcodes/latest.json", import.meta.url),
);

const pathDefault = Bun.fileURLToPath(new URL("../../../../services.json", import.meta.url));

export function* serviceReports() {
  const file = yield* Config.String("SERVICE_REGISTRY").pipe(Config.withDefault(pathDefault));
  const ping = yield* Config.option(Config.String("PING_REPORT"));
  const postcodes = yield* Config.option(Config.String("POSTCODES_PAIR"));
  const overrides = new Map<string, string>([
    ...Option.toArray(ping).map((v) => ["ping", v] as const),
    ...Option.toArray(postcodes).map((v) => ["postcodes", v] as const),
  ]);

  return yield* readRegistry(file, overrides);
}
