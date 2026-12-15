# P9.5 · Cross-framework qualification

The [local evidence](evidence/p9-parity.json) covers two distinct questions. Can the linter locate defects in an exported contract? Does the handler actually send what its contract declares? An unchanged specification can pass the first check while a handler fails the second.

## Replay

From Effect Spectral, use the pinned toolchain and a trusted Elysia Spectral checkout at `../elysia-spectral` or set `ELYSIA_ROOT` to its absolute path.

```sh
bun install --frozen-lockfile
bun run check
bun moon run root:qualify-parity
```

The uncached [parity task](../qualification/parity/run.sh) needs the Git object for [Elysia Spectral 116fbf8](https://github.com/opsydyn/elysia-spectral/tree/116fbf84aca879ced27f35020d56662d002f36cf). It extracts tracked sources, manifests and the lockfile into a temporary directory. Bun installs with a frozen lockfile and lifecycle scripts disabled. Registry access may be needed. This leaves the sibling checkout and its installed packages untouched. The reference harness typechecks with its own compiler and skips dependency declaration checks.

The standard `root:qualify` task runs the Effect handler and fault controls without the Elysia checkout. The optional parity task adds the Elysia handler and paired lint checks. Both use the installed private Effect tarball. No published package or additional runtime dependency is required.

## Same document, two lint engines

The [fixture table](../qualification/parity/reference.test.ts.in) varies the 503 response on GET /v1/ready in the [OpenAPI 3.1 baseline](../apps/compat-api/baseline/status-v1.json). Each variant is written once. The installed Effect CLI and Elysia's source-level strict engine read those same bytes. The probe asserts the Effect exit status, diagnostic codes, severities and JSON Pointers. Only RFC 9457 findings from Elysia are compared because its strict preset includes broader OAS policy.

| 503 declaration                         | Effect                           | Elysia                                |
| --------------------------------------- | -------------------------------- | ------------------------------------- |
| Ordinary JSON                           | Adoption warning at the response | Adoption warning at the document root |
| Problem media with a string schema      | Object schema error              | No RFC finding                        |
| Problem status fixed to 404             | Status error at the property     | No RFC finding                        |
| Boolean title                           | Title error at the property      | No RFC finding                        |
| Problem status fixed to 503             | No RFC finding                   | No RFC finding                        |
| Matching problem with charset parameter | No RFC finding                   | Adoption warning at the document root |

These are expected differences. Review any changed expectation against the fixture and the implementation. This comparison covers a narrow set of error declarations.

## Same HTTP expectations, two handlers

The [shared probe](../qualification/cli/wire.ts.in) calls real in-process web handlers through the Request and Response APIs. The [Effect app](../qualification/cli/problem.test.ts.in) uses the native NotFound error encoder. The Elysia app explicitly returns a JSON response and uses its OpenAPI plugin. The probes check their own served 3.1.0 and 3.0.3 documents respectively. Both declare the 404 problem media and status. The independently specified body contains exactly `type: "about:blank"`, `title: "Not Found"` and `status: 404`. This exact shape belongs to the fixtures. [RFC 9457 §3.1](https://www.rfc-editor.org/rfc/rfc9457.html#section-3.1) permits other shapes.

| Accept request                                         | Observed on both fixtures |
| ------------------------------------------------------ | ------------------------- |
| Header absent                                          | 404 problem               |
| `*/*`                                                  | 404 problem               |
| `application/problem+json`                             | 404 problem               |
| `application/json`                                     | 404 problem               |
| `application/json;q=1, application/problem+json;q=0.5` | 404 problem               |
| `application/problem+json;q=0, text/plain;q=1`         | 404 problem               |

These handlers serve a fixed representation. The last case demonstrates that even an explicit exclusion does not produce a 406 here. [RFC 9110 §12.4.1](https://www.rfc-editor.org/rfc/rfc9110.html#section-12.4.1) allows a server to disregard an unsatisfied negotiation preference. A client may still be unable to process the response. Services promising negotiation should specify and test their own fallback and rejection behaviour.

Three deliberate Effect handler changes keep the served document equal to the original. The probe requires a distinct assertion failure for each changed value. It checks HTTP 500 instead of 404, ordinary JSON instead of problem media and a body status of 500 inside a 404 response. These controls test the probe itself. No traffic interception or runtime linting is added to consumer services.

## Review limits

This is a local regression suite. It does not exercise proxy rewriting, multiple available representations, middleware-generated failures or all Elysia features. Run the [consumer trials](consumer-qualification.md) and review the [release gates](release.md#release-gates) before publication.
