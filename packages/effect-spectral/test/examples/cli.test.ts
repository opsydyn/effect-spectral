import { createHash } from "node:crypto";
import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it, vi } from "vitest";

import { main } from "../../src/main.js";

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const invoke = (...args: readonly string[]) => main(args, "1.0.0", digest);
const files = { spec: "test/fixtures/incomplete.json", policy: "test/fixtures/advisory.json" };

it("blocks incomplete documentation by default and loads explicit advisory policy", async ({
  onTestFinished,
}) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  onTestFinished(() => log.mockRestore());
  expect(await invoke("lint", files.spec)).toBe(1);
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('"preset":"strict"'));
  expect(await invoke("lint", files.spec, files.policy)).toBe(0);
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('"preset":"recommended"'));
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('"failOn":"never"'));
});

it("returns usage failure for missing arguments and invalid policy", async ({ onTestFinished }) => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => error.mockRestore());
  expect(await invoke()).toBe(2);
  expect(error).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledWith(expect.stringContaining("--help"));
  expect(await invoke("lint", files.spec, files.spec)).toBe(2);
  expect(error).toHaveBeenLastCalledWith(expect.stringContaining("effect-spectral lint failed"));
});

it("fails closed when a policy file is missing or invalid UTF-8", async ({ onTestFinished }) => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  onTestFinished(() => error.mockRestore());
  onTestFinished(() => log.mockRestore());
  const directory = await mkdtempDisposable(join(tmpdir(), "spectral-policy-"));
  onTestFinished(() => directory.remove());
  const path = join(directory.path, "policy.json");
  expect(await invoke("lint", files.spec, path)).toBe(2);
  await writeFile(path, Uint8Array.of(255));
  expect(await invoke("lint", files.spec, path)).toBe(2);
  expect(error).toHaveBeenCalledTimes(2);
  expect(log).not.toHaveBeenCalled();
});

it("checks approved bytes even when the evidence still passes", async ({ onTestFinished }) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  onTestFinished(() => log.mockRestore());
  const dir = await mkdtempDisposable(join(tmpdir(), "spectral-pin-"));
  onTestFinished(() => dir.remove());
  const registry = join(dir.path, "services.json");
  const pins = join(dir.path, "pins.json");
  const evidence = join(dir.path, "report.json");
  await writeFile(
    registry,
    '{"version":1,"services":[{"id":"ping","profile":"profile.json","report":"report.json"}]}',
  );
  await writeFile(
    join(dir.path, "profile.json"),
    '{"version":1,"id":"ping","subject":"Ping","required":[{"name":"ping","discipline":"verify"}]}',
  );
  const raw = `{"version":1,"triangle":{"subject":"Ping","revision":"${"a".repeat(40)}","recordedAt":"2026-01-01"},"checks":[{"name":"ping","discipline":"verify","source":"fixture","outcome":"passed","recordedAt":"2026-01-01"}]}`;
  await writeFile(evidence, raw);
  expect(await invoke("registry-snapshot", registry)).toBe(0);
  await writeFile(pins, String(log.mock.lastCall?.[0]));
  expect(await invoke("registry-verify", registry, pins)).toBe(0);
  await writeFile(evidence, raw + "\n");
  expect(await invoke("registry-verify", registry, pins)).toBe(1);
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining("evidenceSha256"));
  await writeFile(
    evidence,
    raw
      .replace("a".repeat(40), "b".repeat(40))
      .replace('"passed"', '"failed","trace":{"reason":"fault","events":["GET"]}'),
  );
  expect(await invoke("registry-verify", registry, pins, pins)).toBe(1);
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('"status":"regressed"'));
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining("ping.candidate"));
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => error.mockRestore());
  log.mockClear();
  await writeFile(evidence, raw.replace("a".repeat(40), "unknown"));
  expect(await invoke("registry-snapshot", registry)).toBe(2);
  expect(log).not.toHaveBeenCalled();
});
