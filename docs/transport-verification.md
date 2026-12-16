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
});
const checked = journey.pipe(Effect.timeout("10 seconds"));
const { attempts, count } = await Effect.runPromise(checked);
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
});
const { status, protocol } = await Effect.runPromise(check);
```

Use Web Headers on both sides. The [RFC 6455 opening handshake](https://www.rfc-editor.org/rfc/rfc6455.html#section-4) check expects GET, a non-empty Host, version 13, a canonical base64 key encoding 16 bytes, a 101 reply and WebSocket Upgrade with a Connection upgrade token on both sides. It computes Sec-WebSocket-Accept from the exact key and the RFC GUID using Web Crypto. It checks a selected subprotocol against the case-sensitive offer list and optional `expectedProtocol`. The result uses `null` when no subprotocol was selected.

The supported profile accepts only a single WebSocket upgrade token and rejects negotiated extensions. `WebSocketUpgradeError.reason` identifies the failed check. The helper has no access to the HTTP version, path, raw duplicate header lines, key randomness, origin policy, TLS, frames or close handshake. The digest checks protocol agreement and provides no peer authentication.

## Verify complete WebSocket messages

Use the [executable package example](../packages/effect-spectral/README.md#verify-a-websocket-conversation) after an upgrade. Pass a `ReadonlyArray<WebSocketEvent>` to `HttpApiSpectral.verifyWebSocketConversation`. Capture the sender for each event, regardless of which peer logged it. The verifier performs no network I/O.

| Input              | Contract                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client`, `server` | Self-contained Effect decoders for messages sent by the named side. Supply text or Uint8Array. JSON text needs a JSON string codec.                 |
| `expectedMessages` | Optional exact sequence of senders. An optional step schema checks the same wire value alongside the sender schema. An empty list forbids messages. |
| `expectedClose`    | Optional per-side code expectations. Use null for an empty close. The two sides may report different codes.                                         |
| `maxMessageBytes`  | Non-negative safe integer. Defaults to 1 MiB. Measured per captured message in UTF-8 or raw bytes. Bound total capture size separately.             |
| `allowPartial`     | Defaults to false. Enable to inspect a prefix. Earlier invalid events still fail and all required messages must precede the first close.            |

A session starts in `connecting`. A single open allows either peer to send, including consecutive messages. A close moves to `clientClosing` or `serverClosing`. Only the other peer's close can follow. A complete session ends in `closed`. This strict test policy rejects in-flight application messages observed after the first close. Capture a local close request and the peer's close observation separately. One browser close event alone cannot prove both.

The [RFC 6455 close format](https://www.rfc-editor.org/rfc/rfc6455.html#section-5.5.1) leaves 123 UTF-8 bytes for the reason after the code. An omitted code requires an empty reason. The supported profile accepts 1000–1003, 1007–1014 and integral 3000–4999 codes. Code 1010 is client-only. It rejects reserved reporting values such as 1005, 1006 and 1015. The range check does not establish registration or application meaning. See the [IANA close code registry](https://www.iana.org/assignments/websocket/websocket.xhtml#close-code-number).

Results contain state, directional counts and observed close codes. Errors carry a reason and the first failing index. An incomplete transcript points one past its last event. Payloads and close reasons stay out of the report. The input consists of reassembled messages. Frame masking, fragmentation, control frames, compression, TCP shutdown and relationships between dynamic request IDs and replies need separate evidence.

### Lifecycle verification

The [XState v6 model](../packages/effect-spectral/test/model/conversation.test.ts) uses [Stately model-based testing](https://stately.ai/docs/xstate/v6/model-based-testing). It compares the verifier's observation of every prefix with a separate state machine. It projects only invalid transitions to a sixth, rejected state. Other errors fail the test. The edge suite tries five commands in each of five lifecycle states. Seed 6455 drives 2,000 generated runs of up to 16 commands. XState remains a development dependency.

The installed Bun probe captures a subscription at the server and its reply at the client. It records the client's close request and requires a clean peer close with code 1000. See the [conversation evidence](evidence/p10-conversation.json) for coverage, fault replay and scope.

## Replay

Run `bun run check` and `bun moon run root:qualify-parity`. The [SSE tests](../packages/effect-spectral/test/examples/recovery.test.ts) use Effect TestClock. The [handshake tests](../packages/effect-spectral/test/examples/websocket.test.ts) include the published RFC nonce and digest. The [installed consumer](../qualification/cli/transport.test.ts.in) opens an ephemeral loopback listener for two HTTP requests and a real Bun WebSocket upgrade. See the [local evidence](evidence/p10-transport.json).
