# Compare two Effect snapshots

A documentation score can improve when an endpoint disappears. Run this trial independently of publication policy. Use the [audit writer](publication.md) to generate a candidate even when documentation findings block publication. Discard outputs on audit exit 2.

## Dashboard

Pass a parsed, independently selected baseline to the quality layer. The application owns loading and verifying snapshots. Previews are optional. This example takes its documents from the host.

```ts
const diagnostics = HttpApiSpectral.layer(api, {
  compatibility: {
    baseline,
    previews: [{ label: "Preview 2.0", document: proposal }],
  },
});
```

With the default quality path, open [the demo](http://127.0.0.1:43980/docs/quality/compatibility) after `bun moon run dev-app:dev`. The Live API view compares the baseline with the OpenAPI generated from the layer's HttpApi. The demo also offers two fixtures. Preview 1.1 requires the page query parameter on GET /tracks. Preview 2.0 removes GET /albums. The status app at port 43984 compares its live contract against the v1 status fixture.

- GET `/docs/quality/compatibility` serves the dashboard. GET `/docs/quality/compatibility.json` returns the raw comparison. Both follow a custom quality path.
- Append `?preview=1` for the first configured preview. Unknown preview IDs return 404. The browser cannot submit documents or supply a file path or URL.
- A completed comparison returns 200, including when `passed` is false. Invalid documents return a redacted 503. Each candidate is compared on first access and cached for that layer's lifetime. Rebuild the layer to replace inputs or retry a failed comparison. Re-running documentation checks leaves comparisons unchanged.
- Each blocking change includes the affected method, route, rule and pointer. Expand the row for remediation. Multiple changes to one method and route count as one affected operation.
- The dashboard shows raw findings before exceptions. The CLI verifies digests and applies the review policy below. A clean report covers only the supported rules.

Omitting `compatibility` leaves both comparison routes unmounted. Protect diagnostics because removed paths, schema names and version information may be sensitive. Only enable previews for trusted snapshots that the intended audience can inspect.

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

Each exception matches one rule and one exact comparison pointer. Copy the pair from the report. The CLI includes the candidate file's SHA-256 digest as `candidateSha256`. For any exception beyond `operation-removed` and `response-required-removed`, include this digest at the top level of the protected review file. A changed candidate needs a new review. The two original rules still accept baseline-only reviews. A supplied candidate digest must always match.

For example, comparing `library-v1.json` with `required-query.json` flags `request-parameter-required` at `/paths/~1tracks/get/parameters/query/page`. A reason should explain how existing clients will supply the new parameter.

The comparison retains waived changes. Stale or duplicate entries, blank reasons, missing review references and mismatched digests fail the run. The CLI checks the supplied data. Authenticating the reviewer and protecting the files are responsibilities of the consuming CI workflow.

## CI outcomes

Build with `bun moon run effect-spectral:build`. From apps/dev-app, run the process directly to capture JSON without Moon logs.

```sh
./node_modules/.bin/effect-spectral compare baseline.json candidate.json review.json > compatibility.json
```

| Exit | Meaning                                                          |
| ---- | ---------------------------------------------------------------- |
| 0    | All detected changes have exceptions or no changes were detected |
| 1    | At least one detected change remains unapproved                  |
| 2    | Input, review, file or comparison failure. Discard the output    |

In memory, `yield* HttpApiSpectral.compare(baseline, candidate)` accepts parsed documents and returns versions, changes and a raw pass flag. Only the CLI applies review policy. Neither version strings nor documentation severity affect the comparison.

## What the comparison checks

Use validated OpenAPI 3.1 JSON generated from your Effect contract. The comparison matches the eight standard methods by exact path and compares schema constraints in the direction that matters for existing callers.

| Change                                                                                  | Outcome                          |
| --------------------------------------------------------------------------------------- | -------------------------------- |
| Remove a method, response status or declared request or response media type             | Block                            |
| Require a body, parameter or nested input field                                         | Block                            |
| Remove an accepted parameter or remove a property from a closed request object          | Block                            |
| Change an input from number to integer or restrict a scalar enum                        | Block                            |
| Drop a required response field or a nested response schema                              | Block                            |
| Change an output from integer to number or expand a scalar enum                         | Block                            |
| Close an open request object or open a closed response object                           | Block                            |
| Add an operation, document a summary, reorder required fields or relax a required input | Pass when no other change blocks |

A removed operation produces a single finding. Removed statuses suppress child media findings. The checks treat parameter removals and disappearing response properties conservatively, including optional ones. Review them against the consumer before waiving.

### Locate a change

Pointers follow the expanded contract at the operation that uses a schema. They can differ from literal file pointers. Follow local `#/components/schemas/…` references in place when reading them. A shared schema may produce separate findings for several operations. Parameters use location and name in place of an array index. Header names are case insensitive, and operation parameters override path defaults. Required array positions refer to the baseline for lost outputs and the candidate for newly required inputs. Path and field segments use JSON Pointer escaping.

### Composed schemas

The checker compares decoded branches at each use of a schema. It ignores branch order, descriptions, required-field order and enum order. It expands local references before matching, including nested properties, array items and dictionary values. Sibling constraints still run through the ordinary rules.

| Keyword | Block on input                                  | Block on output                                 |
| ------- | ----------------------------------------------- | ----------------------------------------------- |
| `allOf` | A new constraint branch                         | Loss of a constraint branch                     |
| `anyOf` | Loss of an accepted alternative                 | A new possible alternative                      |
| `oneOf` | Any change to branch membership or multiplicity | Any change to branch membership or multiplicity |

Two narrow rewrites avoid spurious findings.

- When a schema explicitly declares `type: "object"`, an inline `allOf` member containing only `type: "object"` and optionally `additionalProperties: true` or `{}` adds no constraint. The walker still visits the branch. Extra keywords, closed objects and typed dictionaries retain their own branches.
- A single `oneOf` alternative and a single `anyOf` alternative impose the same match requirement when their decoded branch signatures agree. This rule applies at the compared node only when neither side also declares the other union keyword. Duplicate exclusive branches, competing alternatives and changes to supported constraints still trigger review.

For example, adding a null alternative to the OpenSubsonic search response produces `response-anyOf-changed` at both GET and POST uses of the shared response. The pointer ends at the composition keyword, so branch order has no effect on exception identity. Each waiver needs the candidate digest.

An absent `anyOf` imposes no alternative restriction. Adding the first restriction can narrow accepted inputs. Removing the last restriction can widen outputs. A duplicate `oneOf` branch matters because a value matching two alternatives fails the exactly-one requirement. Replacing one branch with a different shape can trigger review even when the new shape is logically equivalent. The checker compares structure without proving set inclusion between arbitrary JSON schemas.

### Limits

The walker makes no network requests. Each document has a depth limit of 64, a 10,000-visit budget for ordinary schemas and a separate 20,000-visit budget shared by all composition branches and their descendants. Repeated references consume visits. Unresolved, remote, cyclic or excessive traversal fails inspection. The decoder rejects empty composition lists, type arrays, boolean schemas, negation and conditional schemas. References to path items, response objects, request bodies and parameters remain unsupported.

Use validated OpenAPI input. Scalar literals, patterns and numeric bounds contribute to branch identity. The ordinary rules do not compare every standalone constraint. Authentication, headers on responses and behavioural changes still need independent review. See [the original checks](evidence/p4-evolution.json) and [composition evidence](evidence/p6.json).
