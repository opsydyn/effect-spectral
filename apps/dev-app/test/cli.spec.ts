import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { expect, test } from "@playwright/test";
import { Effect, Schema } from "effect";

import pkg from "../../../packages/effect-spectral/package.json" with { type: "json" };
import { api } from "../src/api.js";
import { reviewFile, run } from "./cli/artifacts.js";

const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

async function strictReport() {
  const result = lint();
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toBe("");
  const expected = await Effect.runPromise(HttpApiSpectral.lint(api, { preset: "strict" }));
  expect(parse(result.stdout)).toEqual(expected);
}

test("standalone lint returns the same strict report as the library", strictReport);

function lint(...args: string[]) {
  return run("node_modules/.bin/effect-spectral", "lint", "test/fixtures/library-v1.json", ...args);
}

function recommended() {
  const file = reviewFile(test.info().outputPath("policy.json"), '{"preset":"recommended"}');
  const result = lint(file);
  expect(result.status, result.stderr).toBe(0);
  expect(parse(result.stdout)).toMatchObject({
    passed: true,
    policy: { preset: "recommended" },
    findings: expect.arrayContaining([expect.objectContaining({ severity: "warn" })]),
  });
}

test("recommended policy preserves warnings and passes", recommended);

function partial() {
  const file = reviewFile(
    test.info().outputPath("policy.json"),
    '{"rules":{"info-description":"off"}}',
  );
  const result = lint(file);
  expect(result.status, result.stderr).toBe(1);
  expect(parse(result.stdout)).toMatchObject({
    passed: false,
    policy: { preset: "strict", rules: { "info-description": "off" } },
  });
}

test("partial policies keep strict defaults", partial);

function rejected() {
  const path = reviewFile(
    test.info().outputPath("invalid.json"),
    '{"preset":"strict","private":"hidden-value"}',
  );
  const valid = reviewFile(test.info().outputPath("valid.json"), '{"preset":"recommended"}');

  for (const result of [
    lint(path),
    lint(valid, "extra"),
    lint("missing-policy.json"),
    run("node_modules/.bin/effect-spectral", "lint", path),
  ]) {
    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("effect-spectral");
    expect(result.stderr).not.toContain("hidden-value");
  }
}

test("bad policies, extra arguments and invalid documents produce no report", rejected);

function invalidPath() {
  const file = reviewFile(
    test.info().outputPath("bad-path.json"),
    '{"openapi":"3.1.0","info":{"title":"Demo","version":"1","description":"good"},"paths":{"oops":{"get":{"responses":{}}}}}',
  );
  const result = run("node_modules/.bin/effect-spectral", "lint", file);
  expect(result.status).toBe(2);
  expect(result.stdout).toBe("");
}

test("invalid path keys cannot disappear into a passing report", invalidPath);

function installedVersion() {
  const version = run("node_modules/.bin/effect-spectral", "--version");
  expect(version.status, version.stderr).toBe(0);
  expect(version.stdout.trim()).toBe("effect-spectral v" + pkg.version);
}

test("Effect CLI exposes the installed version", installedVersion);

function commandHelp() {
  const help = run("node_modules/.bin/effect-spectral", "lint", "--help");
  expect(help.status, help.stderr).toBe(0);
  expect(help.stdout).toContain("effect-spectral lint");
  expect(help.stdout).toContain("<openapi.json>");
  expect(help.stdout).toContain("[<policy.json>]");
  expect(help.stdout).toContain("--completions");
}

test("command help identifies the optional policy and shell completions", commandHelp);
