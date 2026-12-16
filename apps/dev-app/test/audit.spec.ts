import { expect, type PlaywrightTestArgs, test, type TestInfo } from "@playwright/test";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { api } from "../src/api.js";
import { readArtifact, run } from "./cli/artifacts.js";

const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

async function failure({ request }: PlaywrightTestArgs, info: TestInfo) {
  const served = await request.get("/openapi.json");
  const out = info.outputPath("reports");
  const result = run("src/audit.ts", out);
  expect(result.status, result.stderr).toBe(1);
  const spec = await readArtifact(out, "openapi.json");
  expect(parse(spec)).toEqual(OpenApi.fromApi(api));
  expect(parse(spec)).toEqual(await served.json());
  const report = await readArtifact(out, "quality.json");
  expect(parse(report)).toMatchObject({
    passed: false,
    policy: { preset: "strict" },
    findings: expect.any(Array),
  });
}

test("strict CI writes the snapshot and report even on policy failure", failure);

async function clean({ request: _request }: PlaywrightTestArgs, info: TestInfo) {
  const out = info.outputPath("clean");
  const result = run("test/cli/clean.ts", out);
  expect(result.status, result.stderr).toBe(0);
  expect(parse(await readArtifact(out, "quality.json"))).toMatchObject({
    passed: true,
    findings: [],
  });
  expect(parse(await readArtifact(out, "openapi.json"))).toHaveProperty(["paths", "/items"]);
}

test("clean publication exits zero", clean);

async function invalid({ request: _request }: PlaywrightTestArgs, info: TestInfo) {
  const out = info.outputPath("invalid");
  const result = run("test/cli/invalid.ts", out);
  expect(result.status, result.stderr).toBe(2);
  await expect(readArtifact(out, "quality.json")).rejects.toMatchObject({ code: "ENOENT" });
}

test("generation failure exits two without a report", invalid);

test("an unusable output path exits two", () => {
  const result = run("src/audit.ts", "package.json/reports");
  expect(result.status, result.stderr).toBe(2);
});

async function configured({ request: _request }: PlaywrightTestArgs, info: TestInfo) {
  const out = info.outputPath("configured");
  const result = run(
    "src/audit.ts",
    out,
    '{"preset":"recommended","rules":{"info-description":"off"}}',
  );
  expect(result.status, result.stderr).toBe(0);
  const report = parse(await readArtifact(out, "quality.json"));
  expect(report).toMatchObject({
    passed: true,
    policy: { preset: "recommended", rules: { "info-description": "off" } },
  });
}

test("a data-only policy can override the publication default", configured);

async function badPolicy({ request: _request }: PlaywrightTestArgs, info: TestInfo) {
  const out = info.outputPath("bad-policy");
  const result = run("src/audit.ts", out, '{"preset":"strict","rules":{"typo":"off"}}');
  expect(result.status, result.stderr).toBe(2);
  await expect(readArtifact(out, "openapi.json")).rejects.toMatchObject({ code: "ENOENT" });
}

test("invalid policy exits two before writing files", badPolicy);
