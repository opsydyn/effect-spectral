import { expect, type PlaywrightTestArgs, test } from "@playwright/test";
import { Schema } from "effect";

import { reviewFile, run } from "./cli/artifacts.js";

const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

function compare(review: string, candidate = "test/fixtures/library-v2.json") {
  const file = reviewFile(test.info().outputPath("review.json"), review);
  return run(
    "node_modules/.bin/effect-spectral",
    "compare",
    "test/fixtures/library-v1.json",
    candidate,
    file,
  );
}

const review = (exceptions = "[]") =>
  `{"sha256":"c25d9c742fbc885d9ddb8d392d2d8d0570cf1308ee435efec898390681f2f0b3","review":"fixture-only","exceptions":${exceptions}}`;

function blocked() {
  const result = compare(review());
  expect(result.status, result.stderr).toBe(1);
  expect(parse(result.stdout)).toMatchObject({
    passed: false,
    changes: [{ code: "operation-removed", pointer: "/paths/~1albums/get" }],
  });
}

test("a removed album route blocks publication independently of documentation", blocked);

const exception = () =>
  '{"code":"operation-removed","pointer":"/paths/~1albums/get","reason":"fixture migration"}';

function waived() {
  const result = compare(review(`[${exception()}]`));
  expect(result.status, result.stderr).toBe(0);
  expect(parse(result.stdout)).toMatchObject({
    passed: true,
    changes: [{ code: "operation-removed" }],
    exceptions: [{ reason: "fixture migration" }],
  });
}

test("a reviewed exception preserves the original change", waived);

test("an exception cannot be reused after the operation returns", () => {
  expect(compare(review(`[${exception()}]`), "test/fixtures/library-v1.json").status).toBe(2);
});

test("duplicate exceptions are invalid", () => {
  expect(compare(review(`[${exception()},${exception()}]`)).status).toBe(2);
});

test("a mismatched digest cannot authorize the baseline", () => {
  expect(compare(review().replace("c25d", "0000")).status).toBe(2);
});

test("a missing review cannot authorize the baseline", () => {
  expect(compare(review().replace("fixture-only", " ")).status).toBe(2);
});

test("unchanged snapshots pass without a waiver", () => {
  expect(compare(review(), "test/fixtures/library-v1.json").status).toBe(0);
});

test("malformed snapshots produce a tool failure", () => {
  expect(compare(review(), "package.json").status).toBe(2);
});

function partialWaiver() {
  const result = compare(review(`[${exception()}]`), "test/fixtures/empty.json");
  expect(result.status, result.stderr).toBe(1);
  expect(parse(result.stdout)).toMatchObject({
    passed: false,
    changes: expect.arrayContaining([expect.objectContaining({ pointer: "/paths/~1tracks/get" })]),
  });
}

test("waiving one operation leaves other removals blocking", partialWaiver);

const queryReview = () =>
  review(
    '[{"code":"request-parameter-required","pointer":"/paths/~1tracks/get/parameters/query/page","reason":"Fixture page rollout"}]',
  );

function queryCandidate() {
  const runQuery = (data: string) => compare(data, "test/fixtures/required-query.json");
  const pinned = queryReview().replace(
    '"review":',
    '"candidateSha256":"91b4139151e588415446305a833329c2305708c1e402b2a53e21376ef5e6cab1","review":',
  );
  expect(runQuery(review()).status).toBe(1);
  expect(runQuery(queryReview()).status).toBe(2);
  expect(runQuery(pinned).status).toBe(0);
  expect(runQuery(pinned.replace("91b4", "0000")).status).toBe(2);
}

test("new rule exceptions require the matching candidate digest", queryCandidate);

async function servedLibrary({ request }: PlaywrightTestArgs) {
  const response = await request.get("/openapi.json");
  expect(response.status()).toBe(200);
  const candidate = reviewFile(test.info().outputPath("served.json"), await response.text());
  const result = compare(review(), candidate);
  expect(result.status, result.stdout + result.stderr).toBe(0);
}

test("the served library contract passes the pinned v1 comparison", servedLibrary);
