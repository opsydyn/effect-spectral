import { compare } from "./compatibility.js"
import { policySchema, type Options } from "./policy.js"
import { render } from "./dashboard.js"
import { Effect, Match } from "effect"
import { HttpRouter, HttpServerResponse as Response, type HttpServerRequest } from "effect/http"
import type { HttpApi, HttpApiGroup } from "effect/http-api"
import { audit, lint, check } from "./lint.js"
import { makeQuality, type Snapshot } from "./quality.js"

const headers = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
}
const options = (snapshot: Snapshot) => ({
  headers,
  status: { ready: 200, failed: 503 }[snapshot.state],
})
const json = (snapshot: Snapshot) => Response.jsonUnsafe(snapshot, options(snapshot))
const layer = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  { path = "/docs/quality", ...policy }: Options & { readonly path?: `/${string}` } = {},
) => {
  const dataPath = `${path}.json` as const
  function register(router: HttpRouter.HttpRouter) {
    function* install() {
      const cache = yield* makeQuality(lint(api, policy))
      const blocked = Effect.succeed(Response.empty({ status: 403 }))
      const redirect = Response.redirect(path, { status: 303, headers })
      const refresh = (respond: typeof json) => {
        const rerun = Effect.map(cache.refresh, respond)
        const bySite = Match.type<string | undefined>().pipe(
          Match.when("cross-site", () => blocked),
          Match.when("same-site", () => blocked),
          Match.orElse(() => rerun),
        )
        return (req: HttpServerRequest.HttpServerRequest) => bySite(req.headers["sec-fetch-site"])
      }
      const page = (req: HttpServerRequest.HttpServerRequest) => {
        const query = new URLSearchParams(req.url.split("?")[1])
        const html = (snapshot: Snapshot) =>
          Response.text(render(snapshot, path, query), {
            ...options(snapshot),
            contentType: "text/html; charset=utf-8",
          })
        return cache.read.pipe(Effect.map(html))
      }
      yield* router.add("GET", path, page)
      yield* router.add(
        "POST",
        path,
        refresh(() => redirect),
      )
      yield* router.add("GET", dataPath, Effect.map(cache.read, json))
      yield* router.add("POST", dataPath, refresh(json))
    }
    const registration = Effect.gen(install)
    return registration
  }
  return HttpRouter.use(register)
}
export const HttpApiSpectral = { Policy: policySchema, compare, audit, lint, check, layer }
