import { compareRuns } from "./policy.js";

type Sample = {
  readonly seed: number;
  readonly runs: number;
  readonly revision: string;
  readonly caught: number;
  readonly missed: number;
  readonly version: string;
  readonly unviable: number;
};

const policy = { minimumMutationPercent: 0, maximumMutationDrop: 0, maximumCoverageDrop: 0 };

function problem(ok: boolean, message: string) {
  return (ok && []) || [message];
}

export function comparePostcodes(before: Sample, after: Sample, base: string, head: string) {
  const old = before.caught + before.missed;
  const next = after.caught + after.missed;
  const revisions = [
    ...problem(before.revision === base, "Baseline revision mismatch"),
    ...problem(after.revision === head, "Candidate revision mismatch"),
    ...problem(base !== head, "Identical revisions"),
    ...problem(before.version === after.version, "Mutation tool changed"),
    ...problem(before.seed === after.seed, "Property seed changed"),
  ];
  return (
    (revisions.length && revisions) || [
      ...problem(after.runs >= before.runs, "Property runs decreased"),
      ...problem(old > 0 && next > 0, "Missing conclusive mutants"),
      ...problem(next >= old, "Fewer conclusive mutants"),
      ...problem(after.unviable <= before.unviable, "More unviable mutants"),
      ...problem(after.missed <= before.missed, "More surviving mutants"),
      ...compareRuns(
        { models: [], mutation: after },
        { models: [], mutation: before, revision: base },
        base,
        policy,
      ),
    ]
  );
}
