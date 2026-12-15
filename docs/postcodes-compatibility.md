# Postcodes.io compatibility investigation

**Five findings still block the corrected candidate.** Four are nullable postcode integers and one covers those bounds inside the bulk result. No exceptions were applied.

| Snapshot compared with beta          | Previous comparator | Current comparator |
| ------------------------------------ | ------------------: | -----------------: |
| Adapted beta sources on Effect 4.2.1 |                   6 |                  5 |
| Original upgrade                     |                  11 |                  9 |
| Closed responses at `f0a7667`        |                   7 |                  5 |

The [composition rules](compatibility.md#composed-schemas) now recognise the redundant object constraints and matching singleton union in this example. The four unexpected openings still block the original upgrade. The response correction remains necessary. The absence of a bulk request finding does not establish how unknown request keys are handled.

## Original failure

The upgraded encoder preserves a new field inside `codes`. The previous decoder rejects that payload with `onExcessProperty: "error"` for both a single postcode and a bulk result. This is a reproducible risk for strict consumers. The field is synthetic and no live incident was observed.

## Original comparator findings

The [baseline](https://github.com/opsydyn/postcodesio-effect-client/tree/3679d93388e91d082115cd146656a62c01eb320f) uses Effect 4.0.0-beta.101. The [upgrade](https://github.com/opsydyn/postcodesio-effect-client/tree/d862545ef52620ffb56154842e66060c06140b3f) uses Effect 4.2.1 and regenerated schemas. Both documents declare API version `0.0.1`. Use the [snapshot hashes and exact findings](evidence/p8-postcodes.json) to distinguish them.

Running the old schemas on 4.2.1 with only import and tagged error spelling changes reproduces the six P7 findings. The native upgrade reports the same six pointers plus five more. The meaning of the bulk result change also differs.

| Findings                  | Location                                                                                        | Evidence                                                                                                                                                             |
| ------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4 response objects opened | GET postcode, its `codes`, POST bulk item, GET place                                            | The old schemas disallow extra properties. The new schemas allow them. Default codecs strip the tested extra fields before the upgrade and retain them afterwards.   |
| 1 response oneOf change   | POST bulk item `result`                                                                         | Object and null remain disjoint under anyOf. The nested postcode and codes now allow extra fields. The union finding covers this additional exposure.                |
| 1 request allOf change    | POST bulk request                                                                               | The named `BulkLookupRequest` preserves extra fields previously stripped. Both versions accept 1 and 100 postcodes and reject 0 and 101. Check forwarding behaviour. |
| 4 response anyOf changes  | GET postcode `eastings`, `northings`, `index_of_multiple_deprivation`, `senedd_constituency_no` | The document adds safe integer bounds. Both runtime guards accept null and both safe endpoints, and reject 1.5 and values one beyond each endpoint.                  |
| 1 response oneOf change   | GET outcode                                                                                     | A single object branch moves to anyOf. Both versions retain the extra field and reject null. No constraint difference identified for this shape.                     |

The last five findings appear representational for the cases tested. Structural comparison cannot prove schema equivalence. The installed CLI returned exit 1 with no exceptions. Documentation lint is separate. Recommended findings stayed at nine and strict findings rose from 13 to 14 because the new named request lacks a description.

## Closed response replay

The client now sets `additionalProperties: false` in the production spec normaliser for the postcode, its codes, the bulk item and the place. Regeneration reuses the postcode shape for non-null bulk results. Both strict beta decoders accept the corrected JSON. The four object openings disappear. The bulk result union still changes structurally even though its nested extension risk is resolved for these fixtures.

## How the seven findings were isolated

The following local checks used client commit `f0a7667` and the packed comparator from the qualification run. They supplement the Moon task and describe the previous comparator.

| Findings                                 | Cause and evidence                                                                                                                                                                                                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Four postcode fields and one bulk result | Both documents now use `oneOf` for object or null in bulk results. The object carries safe integer bounds on the four nullable fields above and `quality`. Removing only those bounds from copies of the single and nested postcode schemas cleared all five findings.                |
| One outcode                              | Changing the single-branch `anyOf` back to `oneOf` alone left the finding in place. The branch also includes an `allOf` requiring an object with unrestricted extra properties. The enclosing object already guarantees this. Removing that redundant branch too cleared the finding. |
| One bulk request                         | Removing the same redundant object constraint from `BulkLookupRequest` cleared the last finding while leaving the request open. The 1–100 limits still apply inline.                                                                                                                  |

These cumulative edits were diagnostic only. The [evidence](evidence/p8-postcodes.json) records the counts. The comparator does not flag every standalone integer bound change. Both runtimes agreed on guards, encoding and decoding for the five postcode fields in single and bulk results and six place coordinates. They accepted zero and both safe endpoints and rejected adjacent unsafe values, a fraction and a numeric string. The declared response range narrowed, so generated client types may still change.

### Bulk forwarding

The local replay used `HttpRouter.toWebHandler` with the real [handlers](https://github.com/opsydyn/postcodesio-effect-client/blob/f0a7667b72c6c264fdec9f14099f5455b416dfb4/src/server/handlers.ts) and replaced Fetch with an in-memory recorder. Each POST included `future: "field"`. Batches of 1 and 100 returned 200 and sent exactly the original postcode array under the single key `postcodes`. Batches of 0 and 101 returned 400 without calling Fetch. The handler extracts the array and [the service](https://github.com/opsydyn/postcodesio-effect-client/blob/f0a7667b72c6c264fdec9f14099f5455b416dfb4/src/internal/ApiService.ts) constructs a fresh payload.

**Recommendation for owner review.** Preserve the handler’s accept-and-ignore behaviour. Direct users of the generated request codec can still observe extra keys. Review the five remaining pointers against the recorded candidate digest before granting any exceptions. Keep generic composition checks in place for other APIs.

## Replay

Run `bun moon run root:qualify-postcodes` using the [checkout instructions](consumer-qualification.md#postcodesio). The task verifies snapshot hashes, identity comparisons, lint counts and change pointers against the packed library. The [codec probe](../qualification/cli/postcodes-codecs.test.ts.in) uses historical fixtures, adds `future: "field"`, and passes JSON from the new encoder to both strict decoders. A passing task confirms the expected incompatibility.

To test the correction, run `POSTCODES_REPLAY_CLOSED=1 bun moon run root:qualify-postcodes`. This also executes the trusted checkout’s working copy of `generated/PostcodesProduction.ts` with the pinned server sources. It reruns both codecs and asserts that exactly the four opening findings disappear. Compare the generated file and OpenAPI hashes with the [recorded evidence](evidence/p8-postcodes.json).

Scope is limited to the four-path example API and selected generated codecs. Only the bulk handler was exercised in memory. Full client coverage and the hosted provider remain unverified.
