import { mkdtempDisposable, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { expect, it, vi } from "vitest"
import { main } from "../../src/main.js"
import { createHash } from "node:crypto"
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const invoke = (...args: readonly string[]) => main(args, "1.0.0", digest)
const files = { spec: "test/fixtures/incomplete.json", policy: "test/fixtures/advisory.json" }

it("blocks incomplete documentation by default and loads explicit advisory policy", async ({
  onTestFinished,
}) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined)
  onTestFinished(() => log.mockRestore())
  expect(await invoke("lint", files.spec)).toBe(1)
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('"preset":"strict"'))
  expect(await invoke("lint", files.spec, files.policy)).toBe(0)
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('"preset":"recommended"'))
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('"failOn":"never"'))
})
it("returns usage failure for missing arguments and invalid policy", async ({ onTestFinished }) => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
  onTestFinished(() => error.mockRestore())
  expect(await invoke()).toBe(2)
  expect(error).toHaveBeenCalledTimes(1)
  expect(error).toHaveBeenCalledWith(expect.stringContaining("--help"))
  expect(await invoke("lint", files.spec, files.spec)).toBe(2)
  expect(error).toHaveBeenLastCalledWith(expect.stringContaining("effect-spectral lint failed"))
})

it("fails closed when a policy file is missing or invalid UTF-8", async ({ onTestFinished }) => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined)
  onTestFinished(() => error.mockRestore())
  onTestFinished(() => log.mockRestore())
  const directory = await mkdtempDisposable(join(tmpdir(), "spectral-policy-"))
  onTestFinished(() => directory.remove())
  const path = join(directory.path, "policy.json")
  expect(await invoke("lint", files.spec, path)).toBe(2)
  await writeFile(path, Uint8Array.of(255))
  expect(await invoke("lint", files.spec, path)).toBe(2)
  expect(error).toHaveBeenCalledTimes(2)
  expect(log).not.toHaveBeenCalled()
})
