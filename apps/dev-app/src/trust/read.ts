import { Config, Effect, Option, Schema } from "effect"
import { HttpApiSpectral } from "@opsydyn/effect-spectral"
const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(HttpApiSpectral.TrustReport))
const limit = 1024 * 1024
const bounded = Schema.Number.check(Schema.isLessThanOrEqualTo(limit))
const check = Schema.decodeUnknownEffect(bounded)
const location = new URL("../../../../reports/trust/triangle.json", import.meta.url)
const defaultPath = Bun.fileURLToPath(location)
function* contents(file: Bun.BunFile) {
  yield* check(file.size)
  const text = yield* Effect.tryPromise(() => file.slice(0, limit).text())
  return yield* decode(text)
}
const parse = Effect.fnUntraced(
  contents,
  Effect.option,
  Effect.map(Option.getOrElse(() => "invalid" as const)),
)
function* load() {
  const path = yield* Config.String("TRUST_REPORT").pipe(Config.withDefault(defaultPath))
  const file = Bun.file(path)
  const exists = Effect.tryPromise(() => file.exists())
  const report = yield* parse(file).pipe(Effect.when(exists))
  return Option.getOrElse(report, () => "missing" as const)
}
export const readTrust = Effect.fnUntraced(
  load,
  Effect.option,
  Effect.map(Option.getOrElse(() => "invalid" as const)),
)
