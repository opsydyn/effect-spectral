import { Effect } from "effect";
import { HttpApi } from "effect/http-api";
import { expect, it } from "vitest";

import { HttpApiSpectral } from "../../src/index.js";

const choices = ["error", "warn", "info", "hint"] as const;
const api = HttpApi.make("Catalog");
const thresholds = [...choices, "never"] as const;
const severities = [...choices, "off"] as const;

async function matrix() {
  for (const severity of severities) {
    for (const failOn of thresholds) {
      const rules = { "info-description": severity };
      const report = await Effect.runPromise(HttpApiSpectral.lint(api, { rules, failOn }));
      const expected =
        thresholds.indexOf(failOn) < severities.indexOf(severity) || Object.is(failOn, "never");
      expect(report.passed, `${severity} at ${failOn}`).toBe(expected);
    }
  }
}

it("enforces all 25 severity and threshold combinations", matrix);
