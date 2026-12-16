import { Deferred, Effect } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApi } from "effect/http-api";
import { expect, it, type TestContext, vi } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

async function overlap({ onTestFinished }: TestContext) {
  const started = await Effect.runPromise(Deferred.make<void>());
  const release = await Effect.runPromise(Deferred.make<void>());
  const fault = vi.fn(() => ({ version: 2, checks: [] }));
  const source = Deferred.succeed(started, undefined).pipe(
    Effect.andThen(Deferred.await(release)),
    Effect.map(fault),
  );
  const layer = HttpApiSpectral.layer(HttpApi.make("Burst"), { runtimeEvidence: source });
  const app = HttpRouter.toWebHandler(layer, { disableLogger: true });
  onTestFinished(app.dispose);
  const url = new URL("http://localhost/docs/quality");
  const refresh = app.handler(new Request(url + ".json", { method: "POST" }));
  await Effect.runPromise(Deferred.await(started));
  const page = app.handler(new Request(url));
  const readers = Array.from({ length: 8 }, () => app.handler(new Request(url + ".json")));
  await Effect.runPromise(Deferred.succeed(release, undefined));
  const responses = await Promise.all([refresh, ...readers]);
  const first = await responses[0]?.clone().json();
  expect(first).toMatchObject({
    attempt: 1,
    state: "ready",
    runtime: { state: "invalid", evidence: null },
  });

  for (const response of responses) {
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(first);
  }

  expect(await (await page).text()).toContain("Invalid runtime evidence.");
  expect(fault).toHaveBeenCalledTimes(1);
}

it(
  "shares a dashboard refresh across HTML and eight JSON readers despite malformed evidence",
  overlap,
);
