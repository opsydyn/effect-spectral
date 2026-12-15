---
status: accepted
date: 2026-12-14
decision-makers: Alan Currie
---

# Make publication policy explicit and keep artifact I/O in the consumer

## Context

ADR 0001 separates inspection and enforcement. ADR 0002 serves cached results. Teams need stricter release checks without changing local defaults or executing rules loaded from a contract.

## Decision

Use a closed set of six rule IDs. Recommended retains the three core warnings. Strict makes those errors and requires tag, named component schema and numeric 4xx/5xx response descriptions at error severity. An explicit rule severity including off wins over the preset. Validate external options and reject unknown keys. Coverage remains independent of policy.

Expose an in-memory audit returning the inspected OpenAPI document, report and threshold outcome. Use the same implementation for lint, check and the layer. Only the consumer writes files. Keep snapshots off HTTP quality responses. Return CI status 0 on pass, 1 on a policy violation and 2 on configuration, generation, inspection or output failure.

### P9.1 amendment

The [Problem Details rule set](../problem-details.md) extends the closed map from six to thirteen IDs. Default checks and thresholds stay unchanged. Strict separates the adoption warning from invalid declarations. The library still accepts only data for built-in rules. No executable policy loading or remote reference retrieval was added.

### P9.2 amendment

The [server preset](../server-policy.md) adds six configurable IDs for a total of nineteen. Preserve existing recommended and strict defaults. Keep contact opt-in and distinguish imported duplicate IDs from native generation failures. The comparison with Elysia and Spectral OAS recommended supports selecting individual rules to avoid duplicate grouping findings and unexpected contact warnings.

### P9.3 amendment

Support [trusted operation rules](../../packages/effect-spectral/README.md#trusted-operation-rules) separately from the closed JSON policy. Use one explicit Effect Layer per set. The default is empty. The HTTP layer captures the set during route installation so requests cannot supply new rules. Consumers provide resolved callbacks with no remaining service requirements. Rule code runs in the host process and can perform arbitrary I/O. Review it like application code.

Validate the complete set before invoking callbacks. Reserve all built-in IDs, including disabled ones. Reject duplicate IDs. Iterate rules in declaration order, then paths in document order and methods in the same order used for coverage. Pass a fresh operation summary and response status list to each callback. The library owns the pointer, severity, location and threshold. Preserve built-in findings first. Record even silent rule IDs in the report.

A one-second deadline applies to each rule across the whole contract. Effect interruption is cooperative and waits for finalizers. Blocking JavaScript, uninterruptible work and hostile code require stronger isolation. No discovery, dynamic imports, user-supplied URLs or arbitrary Spectral functions are supported by this interface.

## Consequences and alternatives

A fixed rule map permits gradual adoption and reproducible reports. Loading arbitrary scripts or resolving remote rules would require a different trust model. A second generation step could diverge from inspection. Full specifications may contain sensitive examples, so retain artifacts only in trusted locations. Assess Bruno separately.

## Implementation and verification

Extend packages/effect-spectral/src with policy decoding and reporting. Exercise the dev app writer with isolated directories. No new production dependencies.

- [x] Check default compatibility, overriding and disabling rules, invalid input and threshold behaviour.
- [x] Check HTML and JSON agree on the selected policy without exposing the document.
- [x] Run clean, failing and invalid audits in child processes and compare parsed artifacts.
- [x] Record local timings, migration steps, mutation results and review gaps.
