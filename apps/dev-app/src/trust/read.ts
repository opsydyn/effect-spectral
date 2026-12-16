import ping from "../../../triangle-example/profile.json" with { type: "json" }
import postcode from "../postcodes/profile.json" with { type: "json" }
import { Config, Effect, Option, Schema } from "effect"
import { HttpApiSpectral } from "@opsydyn/effect-spectral"

const limit = 1024 * 1024
const bounded = Schema.Number.check(Schema.isLessThanOrEqualTo(limit))
const check = Schema.decodeUnknownEffect(bounded)
function reader<A, I>(
  schema: Schema.Codec<A, I>,
  variable: string,
  location: URL,
  options: { readonly onExcessProperty?: "error" } = {},
) {
  const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(schema), options)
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
    const path = yield* Config.String(variable).pipe(Config.withDefault(defaultPath))
    const file = Bun.file(path)
    const exists = Effect.tryPromise(() => file.exists())
    const report = yield* parse(file).pipe(Effect.when(exists))
    return Option.getOrElse(report, () => "missing" as const)
  }
  const read = Effect.fnUntraced(
    load,
    Effect.option,
    Effect.map(Option.getOrElse(() => "invalid" as const)),
  )
  return { read }
}
export const { read: readTrust } = reader(
  HttpApiSpectral.TrustReport,
  "TRUST_REPORT",
  new URL("../../../../reports/trust/triangle.json", import.meta.url),
)
export const { read: readExploration } = reader(
  HttpApiSpectral.Exploration,
  "EXPLORATION_REPORT",
  new URL("../../../../reports/exploration.json", import.meta.url),
)

export const { read: readConsumer } = reader(
  HttpApiSpectral.ConsumerComparison,
  "POSTCODES_REPORT",
  new URL("../../../../reports/postcodes/latest.json", import.meta.url),
)

const portable = HttpApiSpectral.TriangleEvidence
const pair = Schema.Struct({ baseline: portable, candidate: portable })
const pingReport = reader(
  portable,
  "PING_REPORT",
  new URL("../../../triangle-example/reports/triangle.json", import.meta.url),
  { onExcessProperty: "error" },
)
const postcodeReports = reader(
  pair,
  "POSTCODES_PAIR",
  new URL("../../../../reports/postcodes/pair.json", import.meta.url),
  { onExcessProperty: "error" },
)
const decodeProfile = Schema.decodeUnknownEffect(HttpApiSpectral.ServiceProfile, {
  onExcessProperty: "error",
})
export function* serviceReports() {
  const profile = yield* decodeProfile(postcode)
  const reports = yield* postcodeReports.read()
  const entry = (typeof reports === "object" && reports) || { candidate: reports }
  const single = { profile: yield* decodeProfile(ping), candidate: yield* pingReport.read() }
  return [single, { profile, ...entry }]
}
