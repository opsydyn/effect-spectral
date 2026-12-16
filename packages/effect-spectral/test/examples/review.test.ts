import { createHash } from "node:crypto";

import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { reviewedComparison } from "../../src/cli.js";

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function snapshot(paths: string) {
  const text = `{"openapi":"3.1.0","info":{"title":"Books","version":"1"},"paths":${paths}}`;
  return { text, bytes: new TextEncoder().encode(text) };
}

const before = snapshot('{"/books":{"get":{"responses":{"200":{"description":"OK"}}}}}');
const after = snapshot("{}");

const { removal, stale } = {
  removal: '{"code":"operation-removed","pointer":"/paths/~1books/get","reason":"fixture"}',
  stale: '{"code":"operation-removed","pointer":"/paths/~1authors/get","reason":"fixture"}',
};

function check(exceptions: readonly string[], candidate = after) {
  const review = `{"sha256":"${digest(before.bytes)}","candidateSha256":"${digest(candidate.bytes)}","review":"fixture","exceptions":[${exceptions.join(",")}]}`;
  return reviewedComparison(before, after, review, digest);
}

function* waiver() {
  expect(yield* check([])).toMatchObject({
    passed: false,
    changes: [{ code: "operation-removed" }],
  });
  expect(yield* check([removal])).toMatchObject({
    passed: true,
    changes: [{ pointer: "/paths/~1books/get" }],
  });

  for (const entries of [[stale], [removal, removal]]) {
    expect((yield* Effect.flip(check(entries))).message).toBe("Stale or duplicate exception");
  }
}

it.effect("only an exact exception waives the removed operation", () => Effect.gen(waiver));

it.effect("rejects a waiver pinned to different candidate bytes", () =>
  Effect.gen(function* () {
    const mismatch = yield* Effect.flip(check([removal], before));
    expect(mismatch.message).toBe("Candidate digest missing or mismatched");
  }),
);
