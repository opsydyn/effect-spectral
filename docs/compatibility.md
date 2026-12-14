# Compare two Effect snapshots

A documentation score can improve when an endpoint disappears. Run this trial independently of publication policy. Use the [audit writer](publication.md) to generate a candidate even when documentation findings block publication. Discard outputs on audit exit 2.

## Try the fixtures

From the repository root, compare the same baseline with two candidates. The first passes. The second reports removal of GET /albums and exits 1.

```sh
bun moon run dev-app:compare -- test/fixtures/library-v1.json test/fixtures/library-v1.json test/fixtures/review.json
bun moon run dev-app:compare -- test/fixtures/library-v1.json test/fixtures/library-v2.json test/fixtures/review.json
```

The fixtures simulate review only. For a real deployment, have the API owner review the published snapshot and any exceptions. Pin its exact bytes with `shasum -a 256 baseline.json`. Store that digest, a review reference and the exception list in a protected review file. Retrieve the approved inputs independently of the proposed change. Never derive the expected digest from the candidate. Formatting the baseline changes its digest.

Start with an empty exceptions array. A review file permitting the fixture removal would look like this.

```json
{
  "sha256": "c25d9c742fbc885d9ddb8d392d2d8d0570cf1308ee435efec898390681f2f0b3",
  "review": "fixture-only",
  "exceptions": [
    {
      "code": "operation-removed",
      "pointer": "/paths/~1albums/get",
      "reason": "Fixture clients migrated to the replacement catalog."
    }
  ]
}
```

Each exception matches one rule and an exact JSON Pointer in the pinned baseline. The comparison retains waived changes. Stale or duplicate entries, blank reasons, missing review references and mismatched digests fail the run. The CLI checks the supplied data. Authenticating the reviewer and protecting the files are responsibilities of the consuming CI workflow.

## CI outcomes

Build with `bun moon run effect-spectral:build`. From apps/dev-app, run the process directly to capture JSON without Moon logs.

```sh
bun src/cli/compare.ts baseline.json candidate.json review.json > compatibility.json
```

| Exit | Meaning                                                          |
| ---- | ---------------------------------------------------------------- |
| 0    | All detected changes have exceptions or no changes were detected |
| 1    | At least one detected change remains unapproved                  |
| 2    | Input, review, file or comparison failure. Discard the output    |

In memory, `yield* HttpApiSpectral.compare(baseline, candidate)` accepts parsed documents and returns versions, changes and a raw pass flag. Only the CLI applies review policy. Neither version strings nor documentation severity affect the comparison.

## Trial boundary

Use validated OpenAPI 3.1 JSON snapshots. This projection checks eight standard path methods by exact path and compares required fields in application/json responses per status, at the object root and one array item level. Each field pointer identifies the original required array entry. A missing status or JSON body can therefore yield lost fields. An operation removal produces one finding. Added routes, summary edits and reordered required entries pass.

The decoder rejects references on path items and responses, and references or composition with allOf, anyOf or oneOf at the inspected schema levels. It does not resolve documents. This is a narrow trial. It does not validate the full specification or cover request changes, nested properties, type changes, other media types or response removals without required fields. Passing does not establish general client compatibility. Evaluate a broader engine against the same fixtures before adopting a release gate.
