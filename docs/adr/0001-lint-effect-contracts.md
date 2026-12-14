---
status: accepted
date: 2026-12-14
decision-makers: Alan Currie
---

# Lint Effect contracts in memory

## Context

API authors need feedback before handlers and servers are available. The Elysia reference at 116fbf8 demonstrated three missing documentation warnings on an Effect 4.2.1 fixture, but its runtime and remediation text assume Elysia.

## Decision

Use Bun and Moon with Proto pins, strict in-house Oxlint, Oxfmt and Fallow. In packages/effect-spectral expose HttpApiSpectral.lint(api) as an Effect returning findings and HttpApiSpectral.check(api, { failOn }) for enforcement. Generate the document once per run with OpenApi.fromApi. Apply a focused Spectral ruleset for operation summaries and API and operation descriptions. Keep policy failures separate from generation and engine errors. Use the generated operation ID as authoritative.

## Consequences and alternatives

This permits CI without listening sockets. A live JSON fetch could catch serving drift but requires a running service. Compare documents in P2. A shared Elysia runtime would introduce its peer and guidance into the Effect package. Reconsider extraction after fixture parity. Defer dashboard routes, arbitrary ruleset loading and the standalone search demo.

## Implementation and verification

Use Effect 4.2.1 and @stoplight/spectral-core 1.24.1 in src/index.ts. Start with a failing Vitest example, add policy tests and generated inputs, then inspect Mutant Café candidates. Keep mutation runs uncached.

- [x] Run bun run check with zero lint or Fallow findings.
- [x] Verify three warnings on GET /tracks and zero after annotation.
- [x] Check warn rejects the incomplete fixture while error accepts it.
- [x] Verify duplicate operation IDs fail generation through the typed channel.
- [x] Record mutation outcomes and gaps in the repository before release.
