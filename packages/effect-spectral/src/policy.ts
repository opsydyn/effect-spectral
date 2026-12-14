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
})
export const policySchema = Schema.Struct({
  preset: Schema.optionalKey(Schema.Literals(["recommended", "strict"])),
  rules: Schema.optionalKey(overrides),
  failOn: Schema.optionalKey(Schema.Literals([...levels, "never"])),
})
export type Options = typeof policySchema.Type
const severityByPreset = {
  recommended: { core: "warn", extra: "off" },
  strict: { core: "error", extra: "error" },
} as const
export const resolvePolicy = ({ preset = "recommended", rules, failOn = "error" }: Options) => {
  const { core, extra } = severityByPreset[preset]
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
      ...rules,
    },
  } as const
}
export type Policy = ReturnType<typeof resolvePolicy>
export const decodePolicy = Schema.decodeUnknownEffect(policySchema, { onExcessProperty: "error" })
