const guidance = new Map<string, readonly [string, string]>([
  [
    "operation-removed",
    [
      "Operation removed",
      "Restore the operation until existing clients migrate. Keep its original method and path.",
    ],
  ],
  [
    "request-parameter-required",
    [
      "Parameter now required",
      "Make the parameter optional and supply a default for callers that omit it.",
    ],
  ],
  [
    "request-parameter-removed",
    ["Parameter removed", "Keep accepting the original parameter during migration."],
  ],
  [
    "request-body-required",
    ["Request body now required", "Handle requests without a body until all clients supply one."],
  ],
  [
    "request-media-removed",
    ["Request format removed", "Accept the previous media type alongside the new format."],
  ],
  [
    "request-property-removed",
    [
      "Input property removed",
      "Keep the original property in the request schema so existing payloads still decode.",
    ],
  ],
  [
    "request-object-closed",
    [
      "Extra properties rejected",
      "Continue accepting additional properties or migrate callers that send them.",
    ],
  ],
  [
    "request-required-added",
    [
      "Input field now required",
      "Keep the field optional for existing clients and provide a default.",
    ],
  ],
  [
    "request-type-changed",
    ["Input type changed", "Accept the original input type and convert it after decoding."],
  ],
  [
    "request-enum-narrowed",
    [
      "Fewer input values accepted",
      "Restore the previously accepted values and translate them internally.",
    ],
  ],
  [
    "response-removed",
    [
      "Response status removed",
      "Restore the status and its response contract. Verify how existing clients handle it.",
    ],
  ],
  [
    "response-media-removed",
    [
      "Response format removed",
      "Continue serving the original media type for clients requesting it.",
    ],
  ],
  [
    "response-schema-removed",
    [
      "Response schema removed",
      "Restore the missing schema and verify existing decoders against the response.",
    ],
  ],
  [
    "response-required-removed",
    [
      "Response field no longer guaranteed",
      "Keep returning the required field and mark it required in the response schema.",
    ],
  ],
  [
    "response-object-opened",
    [
      "Additional response fields allowed",
      "Preserve the closed response shape for strict decoders.",
    ],
  ],
  [
    "response-type-changed",
    [
      "Output type changed",
      "Return the original type until existing clients can decode the new representation.",
    ],
  ],
  [
    "response-enum-widened",
    [
      "More output values allowed",
      "Limit output to the original values until clients handle the new cases.",
    ],
  ],
  [
    "request-anyOf-changed",
    [
      "Input alternatives changed",
      "Keep accepting all previously valid alternatives. Check each against the new schema.",
    ],
  ],
  [
    "response-anyOf-changed",
    [
      "Output alternatives changed",
      "Check each new alternative against existing decoders. Preserve the previous output constraints.",
    ],
  ],
  [
    "request-allOf-changed",
    ["Input constraints added", "Remove new constraints that reject previously accepted requests."],
  ],
  [
    "response-allOf-changed",
    ["Output constraints removed", "Restore the guarantees existing decoders rely on."],
  ],
  [
    "request-oneOf-changed",
    [
      "Exclusive input alternatives changed",
      "Check that each previously valid input still matches exactly one branch.",
    ],
  ],
  [
    "response-oneOf-changed",
    [
      "Exclusive output alternatives changed",
      "Verify each output matches exactly one branch of the previous schema.",
    ],
  ],
]);

export function remediation(code: string) {
  return (
    guidance.get(code) ??
    (["Contract changed", "Review the original contract with affected clients."] as const)
  );
}
