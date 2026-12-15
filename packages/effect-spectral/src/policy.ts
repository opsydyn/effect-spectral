import { Schema } from "effect"

export const levels = ["error", "warn", "info", "hint"] as const
const severity = Schema.optionalKey(Schema.Literals([...levels, "off"]))
const overrides = Schema.Struct({
  "info-description": severity,
  "operation-description": severity,
  "effect-operation-summary": severity,
  "effect-group-description": severity,
  "effect-schema-description": severity,
  "effect-error-description": severity,
  "rfc9457-problem-details": severity,
  "rfc9457-object-schema": severity,
  "rfc9457-type-uri": severity,
  "rfc9457-status-consistency": severity,
  "rfc9457-title-string": severity,
  "rfc9457-detail-string": severity,
  "rfc9457-instance-uri": severity,
})
export const policySchema = Schema.Struct({
  preset: Schema.optionalKey(Schema.Literals(["recommended", "strict"])),
  rules: Schema.optionalKey(overrides),
  failOn: Schema.optionalKey(Schema.Literals([...levels, "never"])),
})
export type Options = typeof policySchema.Type
const severityByPreset = {
  recommended: { core: "warn", adoption: "off", extra: "off" },
  strict: { core: "error", adoption: "warn", extra: "error" },
} as const
export const resolvePolicy = ({ preset = "recommended", rules, failOn = "error" }: Options) => {
  const { core, extra, adoption } = severityByPreset[preset]
  return {
    preset,
    failOn,
    rules: {
      "info-description": core,
      "operation-description": core,
      "effect-operation-summary": core,
      "effect-group-description": extra,
      "effect-schema-description": extra,
      "effect-error-description": extra,
      "rfc9457-problem-details": adoption,
      "rfc9457-object-schema": extra,
      "rfc9457-type-uri": extra,
      "rfc9457-status-consistency": extra,
      "rfc9457-title-string": extra,
      "rfc9457-detail-string": extra,
      "rfc9457-instance-uri": extra,
      ...rules,
    },
  } as const
}
export type Policy = ReturnType<typeof resolvePolicy>
export const decodePolicy = Schema.decodeUnknownEffect(policySchema, { onExcessProperty: "error" })
