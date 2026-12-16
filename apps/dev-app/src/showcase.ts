import { BunRuntime } from "@effect/platform-bun";
import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Effect, Schema } from "effect";
import { HttpRouter } from "effect/http";
import { OpenApi } from "effect/http-api";

import blocked from "../test/fixtures/blocked.json" with { type: "json" };
import consumer from "../test/fixtures/consumer.json" with { type: "json" };
import exploration from "../test/fixtures/exploration.json" with { type: "json" };
import baseline from "../test/fixtures/library-v1.json" with { type: "json" };
import removal from "../test/fixtures/library-v2.json" with { type: "json" };
import pagination from "../test/fixtures/required-query.json" with { type: "json" };
import { api } from "./api.js";

const compatibility = {
  baseline,
  previews: [
    { label: "Preview 1.1", document: pagination },
    { label: "Preview 2.0", document: removal },
  ],
};

const runtimeEvidence = Schema.decodeUnknownEffect(HttpApiSpectral.RuntimeEvidence)({
  version: 1,
  checks: blocked.runtime.checks,
  consumer,
  exploration,
  trust: { ...blocked, gaps: ["Synthetic comparison for dashboard review."] },
});

const quality = [
  ["/docs/quality", "quality.html"],
  ["/docs/quality.json", "quality.json"],
  ["/docs/quality?tab=Descriptions", "descriptions.html"],
  ["/docs/quality?tab=Summaries", "summaries.html"],
  ["/docs/quality/compatibility", "compatibility.html"],
  ["/docs/quality/compatibility.json", "compatibility.json"],
  ["/docs/quality/compatibility?preview=1", "preview-1.html"],
  ["/docs/quality/compatibility.json?preview=1", "preview-1.json"],
  ["/docs/quality/compatibility?preview=2", "preview-2.html"],
  ["/docs/quality/compatibility.json?preview=2", "preview-2.json"],
] as const;

const evidence = [
  ["/docs/quality", "evidence.html"],
  ["/docs/quality.json", "evidence.json"],
] as const;

type Pages = typeof quality | typeof evidence;
const navigation = new Map<string, string>([
  ...quality,
  ["/openapi.json", "openapi.json"],
  ["/docs", "index.html"],
  ["/docs/quality#findings", "quality.html#findings"],
  ["?tab=All&q=#findings", "quality.html#findings"],
  ["?tab=Summaries&q=#findings", "summaries.html#findings"],
  ["?tab=Descriptions&q=#findings", "descriptions.html#findings"],
]);

function snapshot(response: Response, file: string) {
  const links = new Map(navigation);
  links.set(
    "/docs/quality.json",
    (file.startsWith("evidence") && "evidence.json") || "quality.json",
  );
  return new HTMLRewriter()
    .on("form[role=search],form button", {
      element(el) {
        el.remove();
      },
    })
    .on("form[method=post]", {
      element(el) {
        el.removeAndKeepContent();
      },
    })
    .on('a[href="/docs"]', {
      element(el) {
        el.setInnerContent("Showcase");
      },
    })
    .on("a", {
      element(el) {
        const href = el.getAttribute("href")?.replaceAll("&amp;", "&") ?? "";
        el.setAttribute("href", links.get(href) ?? href);
      },
    })
    .on("header", {
      element(el) {
        el.after(
          '<aside style="text-align:center;padding:10px;background:#252249;color:white;font:14px/1.5 system-ui">Read-only demo · Synthetic data</aside>',
          { html: true },
        );
      },
    })
    .transform(response)
    .text();
}

const write = (file: string, data: string | Bun.BunFile) =>
  Bun.write(new URL("../../../reports/pages/" + file, import.meta.url), data);

const successful = Schema.decodeUnknownPromise(Schema.Literal(200));

type Handler = (request: Request) => Promise<Response>;

async function save(handler: Handler, path: string, file: string) {
  const response = await handler(new Request("https://example.org" + path));
  await successful(response.status);
  const content =
    (file.endsWith(".json") && (await response.text())) || (await snapshot(response, file));
  await write(file, content);
}

function* render(pages: Pages, options: Parameters<typeof HttpApiSpectral.layer>[1]) {
  const open = Effect.try(() =>
    HttpRouter.toWebHandler(HttpApiSpectral.layer(api, options), { disableLogger: true }),
  );
  yield* Effect.acquireUseRelease(
    open,
    (app) =>
      Effect.forEach(
        pages,
        ([path, file]) => Effect.tryPromise(() => save(app.handler, path, file)),
        { discard: true },
      ),
    (app) => Effect.promise(app.dispose),
  );
}

async function assets() {
  const spec = OpenApi.fromApi(api);
  const document = Response.json(spec);
  await write("openapi.json", await document.text());
  await write("index.html", Bun.file(new URL("../showcase/index.html", import.meta.url)));
  for (const name of [
    "dashboard",
    "compatibility",
    "consumer",
    "exploration",
    "mobile",
    "compatibility-mobile",
    "registry",
    "runtime-history",
    "runtime-mobile",
    "runtime",
    "services",
    "trust",
  ]) {
    await write(
      name + ".png",
      Bun.file(new URL("../../../docs/screenshots/" + name + ".png", import.meta.url)),
    );
  }
}

function* build() {
  yield* render(quality, { compatibility });
  yield* render(evidence, { compatibility, runtimeEvidence });
  yield* Effect.tryPromise(assets);
}

BunRuntime.runMain(Effect.gen(build));
