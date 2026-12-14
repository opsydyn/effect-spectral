---
status: accepted
date: 2026-12-14
decision-makers: Alan Currie
---

# Serve opt-in quality routes with a layer-scoped run

## Context

ADR 0001 made inspection independent of the server. The dashboard and JSON clients must agree on one report without linting business requests or exposing diagnostics on a default installation.

## Decision

Mount HttpApiSpectral.layer(api) explicitly. GET /docs/quality renders HTML and GET /docs/quality.json serves a snapshot. POST refreshes. Keep the run in the layer scope. A disconnected reader may stop waiting. Only closing the layer cancels shared Effect work. Spectral promises already running may finish underneath cancellation.

| State   | Read                                        | Refresh                | Completion                          |
| ------- | ------------------------------------------- | ---------------------- | ----------------------------------- |
| Idle    | Start                                       | Start                  | None                                |
| Running | Join                                        | Join                   | Ready on success, failed on failure |
| Ready   | Return latest                               | Start retaining latest | None                                |
| Failed  | Return 503 with last good report if present | Retry                  | None                                |

Use redacted failure states. Do not return exception text. Render data as escaped text. Disable HTTP caching. Production installs omit the layer unless the host explicitly opts in and protects it. Keep the example on loopback.

## Alternatives and consequences

Recomputing on every read duplicates work and a process-wide cache would mix APIs. Per-layer snapshots live until refresh or disposal. The host must rebuild the layer for contract changes. Persistence, automatic polling and authentication providers are outside this slice.

## Implementation and verification

Use Effect 4.2.1 router and scoped fibers in the library, XState v6 model tests, and a Bun dev app with Scalar and Playwright 1.66.0. Keep XState and Playwright out of production dependencies.

The initial v5 graph tests were migrated to xstate 6.0.0-beta.12 and @xstate/test 2.0.0-beta.7 on 2026-12-14 at project owner direction. The lifecycle contract is unchanged. See [verification and replay](../evidence/xstate-v6.json).

- [x] Model the four states before implementing the cache. Check concurrent reads, failed refresh, retry and disposal.
- [x] Verify default route absence and generated document equality.
- [x] Exercise search, navigation, refresh and narrow layouts in Chromium. Run Moon checks.
