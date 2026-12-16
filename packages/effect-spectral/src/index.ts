import { Context, Effect, Match, Option } from "effect";
import { HttpRouter, type HttpServerRequest, HttpServerResponse as Response } from "effect/http";
import { type HttpApi, type HttpApiGroup, OpenApi } from "effect/http-api";

import { comparisonRoutes, type Compatibility } from "./comparison-dashboard.js";
import { compare } from "./compatibility.js";
import { verifyWebSocketConversation } from "./conversation.js";
import { Rules, rulesLayer } from "./custom.js";
import { render } from "./dashboard.js";
import { audit, check, lint } from "./lint.js";
import { type Options, policySchema } from "./policy.js";
import { makeQuality, type Snapshot } from "./quality.js";
import { verifySse } from "./recovery.js";
import { readRegistry } from "./registry-reader.js";
import { serviceRegistry } from "./registry.js";
import { verifyResponse } from "./response.js";
import {
  consumerComparison,
  evaluateRegistry,
  evaluateService,
  type EvidenceSource,
  exploration,
  runtimeSchema,
  triangleEvidence,
  trustReport,
} from "./runtime.js";
import { serviceProfile } from "./services.js";
import { verifyWebSocketUpgrade } from "./websocket.js";

export type { ServiceRegistry } from "./registry.js";
export type { ServiceProfile } from "./services.js";
export type { RuntimeEvidence, TriangleEvidence } from "./runtime.js";
export { WebSocketConversationError, type WebSocketEvent } from "./conversation.js";
export { WebSocketUpgradeError } from "./websocket.js";
export { SseConnectionError } from "./recovery.js";
export { ResponseContractError } from "./response.js";
export type { OperationRule } from "./custom.js";
export { CustomRuleError } from "./custom.js";

const headers = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

const options = (snapshot: Snapshot) => ({
  headers,
  status: { ready: 200, failed: 503 }[snapshot.state],
});

const json = (snapshot: Snapshot) => Response.jsonUnsafe(snapshot, options(snapshot));

const layer = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  {
    path = "/docs/quality",
    compatibility,
    runtimeEvidence,
    ...policy
  }: Options & {
    readonly path?: `/${string}`;
    readonly compatibility?: Compatibility;
    readonly runtimeEvidence?: EvidenceSource;
  } = {},
) => {
  const dataPath = `${path}.json` as const;

  function register(router: HttpRouter.HttpRouter) {
    function* install() {
      const rules = yield* Rules;
      const cache = yield* makeQuality(
        lint(api, policy).pipe(Effect.provideService(Rules, rules)),
        runtimeEvidence,
      );
      const blocked = Effect.succeed(Response.empty({ status: 403 }));
      const title = Context.getOrElse(api.annotations, OpenApi.Title, () => api.identifier);
      const configured = Option.fromUndefinedOr(compatibility);

      for (const settings of Option.toArray(configured)) {
        const live = () => OpenApi.fromApi(api);
        yield* comparisonRoutes({ router, path, apiTitle: title, headers, settings, live });
      }

      const queryOf = (req: HttpServerRequest.HttpServerRequest) =>
        new URLSearchParams(req.url.split("?").slice(1).join("?"));
      const redirect = (req: HttpServerRequest.HttpServerRequest) => {
        const query = queryOf(req);
        const filters = new URLSearchParams(
          [...query].filter(([key]) => ["tab", "q", "service", "state"].includes(key)),
        );
        const suffix = (filters.size && "?" + filters.toString()) || "";
        return Response.redirect(path + suffix, { status: 303, headers });
      };
      const refresh = (respond: typeof json) => {
        const rerun = Effect.map(cache.refresh, respond);
        const bySite = Match.type<string | undefined>().pipe(
          Match.when("cross-site", () => blocked),
          Match.when("same-site", () => blocked),
          Match.orElse(() => rerun),
        );
        return (req: HttpServerRequest.HttpServerRequest) => bySite(req.headers["sec-fetch-site"]);
      };
      const linked = Option.isSome(configured);
      const page = (req: HttpServerRequest.HttpServerRequest) => {
        const query = queryOf(req);
        const html = (snapshot: Snapshot) =>
          Response.text(render(snapshot, path, query, title, linked), {
            ...options(snapshot),
            contentType: "text/html; charset=utf-8",
          });
        return cache.read.pipe(Effect.map(html));
      };
      yield* router.add("GET", path, page);
      yield* router.add("POST", path, (req) => refresh(() => redirect(req))(req));
      yield* router.add("GET", dataPath, Effect.map(cache.read, json));
      yield* router.add("POST", dataPath, refresh(json));
    }

    const registration = Effect.gen(install);
    return registration;
  }

  return HttpRouter.use(register);
};

export const HttpApiSpectral = {
  ServiceRegistry: serviceRegistry,
  readRegistry,
  ServiceProfile: serviceProfile,
  evaluateRegistry,
  evaluateService,
  Policy: policySchema,
  RuntimeEvidence: runtimeSchema,
  TriangleEvidence: triangleEvidence,
  TrustReport: trustReport,
  Exploration: exploration,
  ConsumerComparison: consumerComparison,
  rulesLayer,
  verifyResponse,
  verifySse,
  verifyWebSocketUpgrade,
  verifyWebSocketConversation,
  compare,
  audit,
  lint,
  check,
  layer,
};
