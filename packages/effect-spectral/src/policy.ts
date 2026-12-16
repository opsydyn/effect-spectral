import { Schema } from "effect";

export const levels = ["error", "warn", "info", "hint"] as const;
const severity = Schema.optionalKey(Schema.Literals([...levels, "off"]));

const overrides = Schema.Struct({
  "operation-operationId": severity,
  "operation-operationId-unique": severity,
  "effect-operation-tags": severity,
  "operation-success-response": severity,
  "oas3-api-servers": severity,
  "info-contact": severity,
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
});

export const policySchema = Schema.Struct({
  preset: Schema.optionalKey(Schema.Literals(["recommended", "server", "strict"])),
  rules: Schema.optionalKey(overrides),
  failOn: Schema.optionalKey(Schema.Literals([...levels, "never"])),
});

export type Options = typeof policySchema.Type;
const inactive = { advisory: "off", required: "off" } as const;

const severityByPreset = {
  recommended: { core: "warn", summary: "warn", adoption: "off", extra: "off", ...inactive },
  server: {
    core: "warn",
    summary: "error",
    adoption: "off",
    extra: "off",
    advisory: "warn",
    required: "error",
  },
  strict: { core: "error", summary: "error", adoption: "warn", extra: "error", ...inactive },
} as const;

export const resolvePolicy = ({ preset = "recommended", rules, failOn = "error" }: Options) => {
  const { core, extra, adoption, summary, advisory, required } = severityByPreset[preset];
  return {
    preset,
    failOn,
    rules: {
      "operation-operationId": advisory,
      "operation-operationId-unique": required,
      "effect-operation-tags": required,
      "operation-success-response": advisory,
      "oas3-api-servers": advisory,
      "info-contact": "off",

      "info-description": core,
      "operation-description": core,
      "effect-operation-summary": summary,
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
  } as const;
};

export type Policy = ReturnType<typeof resolvePolicy>;
export const decodePolicy = Schema.decodeUnknownEffect(policySchema, { onExcessProperty: "error" });
