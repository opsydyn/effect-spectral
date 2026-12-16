import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { documentation } from "../../src/coverage.js";
import { HttpApiSpectral } from "../../src/index.js";
import { inspectDocumentation } from "../../src/lint.js";
import { resolvePolicy } from "../../src/policy.js";

const decode = Schema.decodeUnknownSync(documentation);
const tagRule = Schema.is(Schema.Literal("effect-operation-tags"));
const duplicateRule = Schema.is(Schema.Literal("operation-operationId-unique"));

const endpoint = HttpApiEndpoint.get("ready", "/v1/ready")
  .annotate(OpenApi.Description, "Check readiness")
  .annotate(OpenApi.Summary, "Ready");

const api = HttpApi.make("Status")
  .add(HttpApiGroup.make("status").add(endpoint))
  .annotate(OpenApi.Description, "Health checks");

const server = { preset: "server" } as const;

function* defaults() {
  const report = yield* HttpApiSpectral.check(api, server);
  expect(report.findings).toMatchObject([
    { code: "oas3-api-servers", severity: "warn", pointer: "" },
  ]);
  const hosted = api.annotate(OpenApi.Servers, [{ url: "/" }]);
  expect((yield* HttpApiSpectral.check(hosted, server)).findings).toEqual([]);
}

it.effect("server accepts generated groups and IDs and advises on missing hosts", () =>
  Effect.gen(defaults),
);

function* broken() {
  const bad = endpoint.annotate(OpenApi.Override, {
    tags: ["  "],
    operationId: undefined,
    summary: " ",
    responses: { 404: { description: "Missing" } },
  });
  const contract = HttpApi.make("Broken").add(HttpApiGroup.make("status").add(bad));
  const report = yield* HttpApiSpectral.lint(contract, {
    ...server,
    rules: { "info-contact": "warn", "oas3-api-servers": "off" },
  });
  expect(report.passed).toBeFalsy();
  expect(report.findings.map((f) => [f.code, f.severity]).sort()).toEqual([
    ["effect-operation-summary", "error"],
    ["effect-operation-tags", "error"],
    ["info-contact", "warn"],
    ["info-description", "warn"],
    ["operation-operationId", "warn"],
    ["operation-success-response", "warn"],
  ]);
  expect(report.findings.find((f) => tagRule(f.code))).toMatchObject({
    pointer: "/paths/~1v1~1ready/get/tags",
    method: "GET",
  });
}

it.effect("server flags missing IDs, grouping and responses once and honours overrides", () =>
  Effect.gen(broken),
);

function* duplicated() {
  const other = HttpApiEndpoint.post("other", "/v1/other").annotate(
    OpenApi.Identifier,
    "status.ready",
  );
  const contract = HttpApi.make("Duplicate").add(HttpApiGroup.make("status").add(endpoint, other));
  const error = yield* HttpApiSpectral.lint(contract, server).pipe(Effect.flip);
  expect(error._tag).toBe("GenerationError");
  const doc = OpenApi.fromApi(api);
  const post = doc.paths["/v1/ready"]?.get;
  const imported = decode({
    ...doc,
    paths: { ...doc.paths, "/v1/other": { post } },
  });
  const report = yield* inspectDocumentation(imported, resolvePolicy(server));
  expect(
    report.findings
      .filter((f) => duplicateRule(f.code))
      .map((f) => f.pointer)
      .sort(),
  ).toEqual(["/paths/~1v1~1other/post/operationId", "/paths/~1v1~1ready/get/operationId"]);
}

it.effect("preserves generation failures and links both imported duplicates", () =>
  Effect.gen(duplicated),
);

const policy = resolvePolicy({ ...server, rules: { "info-contact": "error" } });

function snapshot(servers: unknown, contact: unknown, tags: unknown, code: string) {
  const get = {
    operationId: "x",
    tags,
    description: "Lookup",
    summary: "Get",
    responses: { [code]: { description: "OK" } },
  };
  return inspectDocumentation(
    decode({
      openapi: "3.1.0",
      info: { title: "X", description: "X", version: "1", contact },
      servers,
      paths: { "/x": { get } },
    }),
    policy,
  );
}

function* metadata() {
  for (const code of ["204", "302", "2XX", "3XX"]) {
    const good = yield* snapshot([{ url: "/" }], { email: "ops@example.org" }, ["X"], code);
    expect(good.findings).toEqual([]);
  }

  const bad = yield* snapshot([{ url: "/" }, { url: " " }], { name: " " }, [], "default");
  expect(bad.findings.map((f) => f.code).sort()).toEqual([
    "effect-operation-tags",
    "info-contact",
    "oas3-api-servers",
    "operation-success-response",
  ]);
}

it.effect("retains metadata, ranges and redirects through snapshot decoding", () =>
  Effect.gen(metadata),
);
