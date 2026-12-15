# Server policy

Choose `{ preset: "server" }` in `HttpApiSpectral.check`, `lint`, `audit` or the HTTP layer. For an exported contract, save the following as `policy.json` and run `effect-spectral lint openapi.json policy.json`. This example adds a contact warning and requires deployment metadata.

```json
{
  "preset": "server",
  "rules": { "info-contact": "warn", "oas3-api-servers": "error" }
}
```

## Defaults

| Rule                                    | Server | Remedy                                                                                                                       |
| --------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------- |
| effect-operation-summary                | error  | Add OpenApi.Summary to the endpoint.                                                                                         |
| effect-operation-tags                   | error  | Keep HttpApiGroup tags or provide a non-empty list of non-blank names.                                                       |
| operation-operationId-unique            | error  | Resolve every conflicting ID. Effect 4.2.1 can reject duplicates during generation. Imported contracts link each occurrence. |
| operation-operationId                   | warn   | Retain the generated ID or set OpenApi.Identifier.                                                                           |
| operation-success-response              | warn   | Document a 2xx or 3xx status. The ranges 2XX and 3XX count. A default alone is insufficient.                                 |
| oas3-api-servers                        | warn   | Add OpenApi.Servers with at least one entry. Every URL must contain text. Relative URLs are accepted.                        |
| info-description, operation-description | warn   | Add OpenApi.Description on the API and its endpoints.                                                                        |
| info-contact                            | off    | Supply a name, URL or email under info.contact with an API-level OpenApi.Transform.                                          |

Server focuses on usable operations. Strict retains publication checks including Problem Details. The six new IDs default to off in strict and recommended. Enable any individually through rules. The default threshold is error. Coverage stays independent of policy.

The metadata checks test presence only. They do not fetch URLs, check email syntax or resolve tag names. Only root servers and operations under paths are inspected. The CLI still rejects blank operation IDs at the input boundary. Missing IDs produce lint findings.

## Local comparison

Compared the Effect server preset, Elysia 1.5.3 server at 116fbf8 and Spectral OAS recommended 1.22.0 through the sibling's lintOpenApi on the same generated Effect 4.2.1 documents. Counts include warnings and errors.

| Document                                             | Effect | Elysia | OAS |
| ---------------------------------------------------- | -----: | -----: | --: |
| Status                                               |      1 |      1 |   2 |
| Status with servers and contact                      |      0 |      0 |   0 |
| Readiness missing summary, tags, ID and 200 response |      5 |      6 |   5 |
| Readiness sharing the health ID                      |      3 |      2 |   3 |
| Library demo                                         |      6 |      6 |   5 |

For the variations, clone the status document before each change. Use a root server URL of `/` and contact name `Ops` for the hosted case. For duplicate IDs change only `/v1/ready` GET to `status.health`.

Elysia emits two missing-tag findings for the same operation. Effect emits one and points to every duplicate ID. OAS recommended warns about missing contact and skips summary checks in these fixtures. Keep the explicit rule map to preserve severity and avoid duplicate guidance. These probes establish behaviour on two APIs and three variations. Full OAS validation remains separate.
