import { Match } from "effect";

const sections = new Map([
  ["rfc9457-problem-details", "3"],
  ["rfc9457-object-schema", "3"],
  ["rfc9457-type-uri", "3.1.1"],
  ["rfc9457-status-consistency", "3.1.2"],
  ["rfc9457-title-string", "3.1.3"],
  ["rfc9457-detail-string", "3.1.4"],
  ["rfc9457-instance-uri", "3.1.5"],
]);

export type Problem = {
  readonly category: "adoption" | "malformed" | "uninspected";
  readonly section: string;
};

export type Gap = { readonly pointer: string; readonly section: string; readonly message: string };
export type Limitation = "reference" | "composition" | "siblings" | "example";

const reasons = {
  reference: "The schema reference is external, missing, cyclic or beyond 32 hops.",
  composition: "Schema composition was not evaluated.",
  siblings: "Constraints beside the schema reference were not evaluated.",
  example: "The named example has no inline value to inspect.",
} as const;

const advice = {
  reference: "Bundle the referenced schema locally and check its reference chain.",
  composition: "Review the composed schema or provide a direct schema for inspection.",
  siblings: "Move sibling constraints into the referenced schema or inline the resolved schema.",
  example: "Provide an inline example value for inspection.",
} as const;

function recommendation(code: string, reason: Limitation) {
  return Match.value({ code, reason }).pipe(
    Match.when(
      { code: "rfc9457-status-consistency", reason: "composition" },
      () =>
        "Review the status alternatives. For a fixed error, use HttpApiSchema.asProblem or declare the HTTP status with Schema.Literal.",
    ),
    Match.orElse(() => advice[reason]),
  );
}

type Review = {
  readonly problem?: Problem;
  readonly message?: string;
  readonly recommendation?: string;
};

export function problemReview() {
  const blocked = new Map<string, Limitation>();
  const partial = new Map<string, Gap>();

  function record(code: string, pointer: string, reason: Limitation, failed: boolean) {
    const section = sections.get(code) ?? "3";
    return Match.value(failed).pipe(
      Match.when(Boolean, () => blocked.set(code + ":" + pointer, reason)),
      Match.orElse(() => note(pointer, reason, section)),
    );
  }

  function describe(code: string, pointer: string): Review {
    const limitation = blocked.get(code + ":" + pointer);

    function metadata(section: string): Review {
      return Match.value(limitation).pipe(
        Match.when(undefined, () => ({ problem: { section, category: category(code) } })),
        Match.orElse((reason) => ({
          problem: { section, category: "uninspected" as const },
          message: reasons[reason],
          recommendation: recommendation(code, reason),
        })),
      );
    }

    return Match.value(sections.get(code)).pipe(
      Match.when(undefined, () => ({})),
      Match.orElse(metadata),
    );
  }

  function note(pointer: string, reason: Limitation, section: string) {
    partial.set(pointer + ":" + section + ":" + reason, {
      pointer,
      section,
      message: reasons[reason] + " " + advice[reason],
    });
  }

  return { record, note, describe, notes: () => [...partial.values()] };
}

const category = Match.type<string>().pipe(
  Match.when("rfc9457-problem-details", () => "adoption" as const),
  Match.orElse(() => "malformed" as const),
);

export type ReviewRun = ReturnType<typeof problemReview>;
