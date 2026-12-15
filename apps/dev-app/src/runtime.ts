import { HttpApiSpectral, type RuntimeEvidence } from "@opsydyn/effect-spectral"
import { DateTime, Effect, Result } from "effect"
import previous from "../../../docs/evidence/p10-conversation.json" with { type: "json" }
import { api } from "./api.js"

const { model, date: recordedAt } = previous
const { negativeControl: fault, propertyTest } = model
const archived = {
  source: "Archived · Effect Spectral · XState v6",
  recordedAt,
}
const history = [
  {
    ...archived,
    name: "WebSocket lifecycle",
    outcome: "passed",
    lifecycle: {
      states: { covered: model.states.length, total: model.states.length },
      transitions: model.transitions,
      transitionPairs: propertyTest.transitionPairs,
    },
    replay: { command: model.command, seed: propertyTest.seed, runs: propertyTest.completedRuns },
  },
  {
    ...archived,
    name: "Reversed close initiator",
    source: "Archived · Injected fault",
    outcome: "detected",
    trace: {
      reason: fault.fault,
      events: fault.events,
      expected: fault.model,
      observed: fault.observed,
    },
    replay: { seed: fault.seed, path: fault.path, replayPath: fault.replayPath },
  },
] as const satisfies RuntimeEvidence["checks"]

function* inspect(handler: (request: Request) => Promise<Response>) {
  const response = yield* Effect.tryPromise(() => handler(new Request("http://localhost/tracks")))
  const check = HttpApiSpectral.verifyResponse(api, {
    group: "catalog",
    endpoint: "list",
    response,
    expectedStatus: 200,
    checkOpenApi: true,
  })
  const outcome = yield* Effect.result(check)
  const now = yield* DateTime.now
  const base = {
    name: "GET /tracks",
    source: "In-process · Record Library",
    recordedAt: DateTime.formatIso(now),
  }
  const current = Result.match(outcome, {
    onSuccess: () => ({ ...base, outcome: "passed" as const }),
    onFailure: (error) => ({
      ...base,
      outcome: "failed" as const,
      trace: { reason: error.reason, events: ["GET /tracks", String(error.status)] },
    }),
  })
  return { version: 1, checks: [current, ...history] } as const satisfies RuntimeEvidence
}
export const probe = Effect.fnUntraced(inspect)
