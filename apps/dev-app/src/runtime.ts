import { HttpApiSpectral, type RuntimeEvidence } from "@opsydyn/effect-spectral";
import { DateTime, Effect, Option, Result, Schema } from "effect";

import previous from "../../../docs/evidence/p10-conversation.json" with { type: "json" };
import { api } from "./api.js";
import { context } from "./evidence.js";
import { readConsumer, readExploration, readTrust, serviceReports } from "./trust/read.js";

const { model, date: recordedAt } = previous;
const { negativeControl: fault } = model;

const history = [
  {
    recordedAt,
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
] as const satisfies RuntimeEvidence["checks"];

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(HttpApiSpectral.RuntimeEvidence), {
  onExcessProperty: "error",
});

const size = Schema.Number.check(Schema.isLessThanOrEqualTo(65536));
const checkSize = Schema.decodeUnknownEffect(size);
const location = new URL("../../../reports/runtime.json", import.meta.url);

function* loadModels() {
  const file = Bun.file(location);
  yield* checkSize(file.size);
  const text = yield* Effect.tryPromise(() => file.slice(0, 65536).text());
  const report = yield* decode(text);
  return report;
}

const exists = Effect.tryPromise(() => Bun.file(location).exists());

function* inspect(handler: (request: Request) => Promise<Response>) {
  const response = yield* Effect.tryPromise(() => handler(new Request("http://localhost/tracks")));
  const check = HttpApiSpectral.verifyResponse(api, {
    group: "catalog",
    endpoint: "list",
    response,
    expectedStatus: 200,
    checkOpenApi: true,
  });
  const outcome = yield* Effect.result(check);
  const now = yield* DateTime.now;
  const base = {
    name: "GET /tracks",
    source: "In-process · Record Library",
    recordedAt: DateTime.formatIso(now),
  };
  const current = Result.match(outcome, {
    onSuccess: () => ({ ...base, outcome: "passed" as const }),
    onFailure: (error) => ({
      ...base,
      outcome: "failed" as const,
      trace: { reason: error.reason, events: ["GET /tracks", String(error.status)] },
    }),
  });
  const models = yield* Effect.gen(loadModels).pipe(
    Effect.when(exists),
    Effect.map(Option.getOrElse(() => ({ checks: [], history: [] }))),
  );
  const missing = {
    name: "Model evidence",
    source: "Development workspace",
    recordedAt: base.recordedAt,
    outcome: "skipped",
    note: "No model results. Run bun moon run effect-spectral:test-model and refresh.",
  } as const;
  const { checks, history: prior } = models;
  const extra = yield* context();
  const trust = yield* readTrust();
  const consumer = yield* readConsumer();
  const exploration = yield* readExploration();
  const generated = (checks.length && checks) || [missing];
  return {
    version: 1,
    ...extra,
    trust,
    exploration,
    consumer,
    ...(yield* serviceReports()),
    history: prior ?? [],
    checks: [current, ...generated, ...history],
  } as const satisfies RuntimeEvidence;
}

export const probe = Effect.fnUntraced(inspect);
