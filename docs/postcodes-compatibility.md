# Postcodes.io compatibility investigation

**The local fix resolves four of eleven findings.** The previous strict decoder now accepts the single and bulk fixtures. Seven findings still block the comparison.

## Original failure

The upgraded encoder preserves a new field inside `codes`. The previous decoder rejects that payload with `onExcessProperty: "error"` for both a single postcode and a bulk result. This is a reproducible risk for strict consumers. The field is synthetic and no live incident was observed.

## What changed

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

Six remaining response findings involve integer bounds or composition. Review those separately from the open bulk request. Decide whether to strip, reject or forward unknown request fields before approving the migration. No exception has been applied.

## Replay

Run `bun moon run root:qualify-postcodes` using the [checkout instructions](consumer-qualification.md#postcodesio). The task verifies snapshot hashes, identity comparisons, lint counts and change pointers against the packed library. The [codec probe](../qualification/cli/postcodes-codecs.test.ts.in) uses historical fixtures, adds `future: "field"`, and passes JSON from the new encoder to both strict decoders. A passing task confirms the expected incompatibility.

To test the correction, run `POSTCODES_REPLAY_CLOSED=1 bun moon run root:qualify-postcodes`. This also executes the trusted checkout’s working copy of `generated/PostcodesProduction.ts` with the pinned server sources. It reruns both codecs and asserts that exactly the four opening findings disappear. Compare the generated file and OpenAPI hashes with the [recorded evidence](evidence/p8-postcodes.json).

Scope is limited to the four-path example API and selected generated codecs. HTTP handlers, full client coverage and the hosted provider remain unverified.
