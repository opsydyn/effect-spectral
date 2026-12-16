import { Option, Schema } from "effect";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";
import { serviceAge } from "../../src/registry.js";

const ping = { id: "ping", profile: "apps/ping/profile.json", report: "reports/ping.json" };
const shop = { id: "shop", profile: "shop.json", pair: "reports/shop.json", maxAgeHours: 12 };

function accepts(...services: readonly unknown[]) {
  const decode = Schema.decodeUnknownOption(HttpApiSpectral.ServiceRegistry, {
    onExcessProperty: "error",
  });
  return Option.isSome(decode({ version: 1, services }));
}

function contract() {
  expect(accepts(ping, shop)).toBeTruthy();
  expect(accepts(ping, ping)).toBeFalsy();
  expect(accepts({ ...shop, report: "also.json" })).toBeFalsy();
  expect(accepts({ ...shop, maxAgeHours: 0 })).toBeFalsy();
  expect(accepts({ ...ping, command: "ignored" })).toBeFalsy();
  expect(accepts(...Array.from({ length: 21 }, (_, n) => ({ ...ping, id: "a" + n })))).toBeFalsy();
}

it("discovers unique single reports and pairs with bounded age policies", contract);

it.each([
  "../escape.json",
  "x/../a.json",
  "/absolute.json",
  "https://example.org/x.json",
  "a\\b.json",
  "./file.json",
])("rejects external or ambiguous locations %s", (path) => {
  expect(accepts({ ...ping, report: path })).toBeFalsy();
});

function ages() {
  const now = Date.parse("2026-12-16T12:00:00Z");
  const triangle = { subject: "Orders", revision: "unknown", recordedAt: "2026-12-16T12:00:00Z" };

  function state(recordedAt: string) {
    const check = {
      discipline: "verify",
      name: "list",
      source: "fixture",
      outcome: "passed",
      recordedAt,
    };
    const decode = Schema.decodeUnknownSync(HttpApiSpectral.TriangleEvidence);
    const candidate = decode({ version: 1, triangle, checks: [check] });
    return serviceAge({ candidate, maxAgeHours: 12 }, now).freshness;
  }

  expect(state("2026-12-16T00:00:00.001Z")).toBe("fresh");
  expect(state("2026-12-16T00:00:00Z")).toBe("stale");
  expect(state("2026-12-16T12:00:00.001Z")).toBe("future");
  expect(serviceAge({ candidate: "invalid" }, now)).toEqual({
    maxAgeHours: 24,
    freshness: "unavailable",
  });
}

it("uses the oldest observation, with exact expiry and future clock handling", ages);
