# P10 · SSE recovery and WebSocket upgrades

Use [verifyResponse](runtime-verification.md) for a single response that you want to read again. These two opt-in checks cover separate transport behaviours. Neither installs routes or changes your application.

## Resume a server-sent event feed

The following test assumes a GET endpoint named `feed.updates` with a 200 `StreamSse` declaration. It needs three valid events across at most three connections.

```ts
const journey = HttpApiSpectral.verifySse(api, {
  group: "feed",
  endpoint: "updates",
  streamSampleSize: 3,
  maxReconnects: 2,
  retryDelayMs: 250,
  maxBodyBytes: 65536,
  checkOpenApi: true,
  connect: ({ headers, signal }) => fetch(url, { headers, signal }),
})
const checked = journey.pipe(Effect.timeout("10 seconds"))
const { attempts, count } = await Effect.runPromise(checked)
```

The connector receives a one-based attempt number, fresh Headers with Accept set to text/event-stream and a per-attempt AbortSignal. Return a fresh Response and give the verifier exclusive ownership. It releases the reader, cancels the body and aborts the signal on each attempt's exit. Forward the signal so an interrupted fetch can stop. Interrupting the Effect during a connection, read or delay prevents another attempt.

Each valid event advances the count. Its ID becomes the next Last-Event-ID. An absent ID preserves the previous cursor and an empty ID clears it. Only dispatched, validated events advance the cursor. An ID that Web Headers rejects or changes fails with `invalid-event-id`. No events, cursor contents or raw exceptions are returned. The sample counts deliveries, including duplicates. Domain-specific tests should check ordering and exactly-once delivery separately.

| Observation                                                                           | Outcome                                                                                                        |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Target count reached                                                                  | Return `{ attempts, count }` and stop reading.                                                                 |
| Connector rejection, unreadable body or early EOF                                     | Preserve validated progress and retry within the remaining budget.                                             |
| Effect SSE retry signal                                                               | Use the requested delay for the next attempts. The default is 1,000 ms and the cap is 60,000 ms.               |
| Exhaustion                                                                            | Return the last typed error, including `connect-failed`, `short-stream`, `body-unavailable` or `stream-retry`. |
| HTTP status other than 200, including 204                                             | Stop without reconnecting. The required sample was not established.                                            |
| Invalid data, reserved failure event, byte overflow, declaration or publication drift | Stop immediately with a ResponseContractError.                                                                 |

`streamSampleSize` must be a positive safe integer. `maxReconnects`, `retryDelayMs` and `maxBodyBytes` must be non-negative safe integers. Invalid settings fail before the connector runs. The default byte budget is 1 MiB per attempt. Bound elapsed time separately. Handle `SseConnectionError` for connector and configuration failures.

The helper follows the pinned Effect decoder's retry signal. A browser EventSource can update a delay without ending a connection. See the [HTML event stream processing model](https://html.spec.whatwg.org/multipage/server-sent-events.html#processing-model). A connector can store authentication and endpoint details in its own closure. Use a test-controlled URL.

## Check a captured WebSocket opening handshake

Effect 4.2.1 rejects WebSocket in `HttpApiSchema.Upgrade`. A Web Response cannot represent a 101 switching-protocols reply. Collect the request and response at the HTTP/1.1 transport boundary and pass just the method, status and headers.

```ts
const check = HttpApiSpectral.verifyWebSocketUpgrade({
  method: capture.method,
  requestHeaders: capture.requestHeaders,
  status: capture.status,
  responseHeaders: capture.responseHeaders,
  expectedProtocol: "chat",
})
const { status, protocol } = await Effect.runPromise(check)
```

Use Web Headers on both sides. The [RFC 6455 opening handshake](https://www.rfc-editor.org/rfc/rfc6455.html#section-4) check expects GET, a non-empty Host, version 13, a canonical base64 key encoding 16 bytes, a 101 reply and WebSocket Upgrade with a Connection upgrade token on both sides. It computes Sec-WebSocket-Accept from the exact key and the RFC GUID using Web Crypto. It checks a selected subprotocol against the case-sensitive offer list and optional `expectedProtocol`. The result uses `null` when no subprotocol was selected.

The supported profile accepts only a single WebSocket upgrade token and rejects negotiated extensions. `WebSocketUpgradeError.reason` identifies the failed check. The helper has no access to the HTTP version, path, raw duplicate header lines, key randomness, origin policy, TLS, frames or close handshake. The digest checks protocol agreement and provides no peer authentication.

## Replay

Run `bun run check` and `bun moon run root:qualify-parity`. The [SSE tests](../packages/effect-spectral/test/examples/recovery.test.ts) use Effect TestClock. The [handshake tests](../packages/effect-spectral/test/examples/websocket.test.ts) include the published RFC nonce and digest. The [installed consumer](../qualification/cli/transport.test.ts.in) opens an ephemeral loopback listener for two HTTP requests and a real Bun WebSocket upgrade. See the [local evidence](evidence/p10-transport.json).
