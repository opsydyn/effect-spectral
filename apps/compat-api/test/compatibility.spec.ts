import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { expect, type PlaywrightTestArgs, test, type TestInfo } from "@playwright/test";
import { Effect, Schema } from "effect";

import { api } from "../src/api.js";
import { compareFile } from "./cli/check.js";

const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

async function actual({ request }: PlaywrightTestArgs, info: TestInfo) {
  const good = await request.get("/openapi.json");
  const unavailable = await request.get("http://127.0.0.1:43986/openapi.json");
  const { document } = await Effect.runPromise(HttpApiSpectral.audit(api));
  expect(await good.json()).toEqual(document);
  expect(await unavailable.json()).toEqual(document);
  const result = compareFile(info.outputPath("candidate.json"), await good.text());
  expect(result.status, result.stderr).toBe(0);
  expect(parse(result.stdout)).toMatchObject({ from: "1.0.0", passed: true, changes: [] });
}

test("both running servers match the audited API and pass the pinned v1 comparison", actual);

async function missingFailure({ request }: PlaywrightTestArgs, info: TestInfo) {
  const candidate = await (await request.get("/openapi.json")).json();
  expect(Reflect.deleteProperty(candidate.paths["/v1/ready"].get.responses, "503")).toBeTruthy();
  const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
  const result = compareFile(info.outputPath("missing-503.json"), encode(candidate));
  expect(result.status, result.stderr).toBe(1);
  expect(parse(result.stdout)).toMatchObject({
    passed: false,
    changes: [{ code: "response-removed", pointer: "/paths/~1v1~1ready/get/responses/503" }],
  });
}

test("omitting the live readiness failure blocks the candidate", missingFailure);
