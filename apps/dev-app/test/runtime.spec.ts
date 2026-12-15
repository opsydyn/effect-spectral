import { test, expect, type PlaywrightTestArgs } from "@playwright/test"

async function evidence({ page, request }: PlaywrightTestArgs) {
  await page.goto("/docs/quality?tab=Summaries&q=tracks")
  const panel = page.getByRole("region", { name: "Runtime contracts", exact: true })
  await expect(panel.getByRole("article").filter({ hasText: "GET /tracks" })).toContainText(
    "Passed",
  )
  const socket = panel.getByRole("article").filter({ hasText: "WebSocket lifecycle" })
  await expect(socket).toContainText("Fresh")
  await expect(socket).toContainText("effect-spectral:test-model")
  await expect(socket).toContainText("XState 6.")
  await expect(socket.getByRole("progressbar", { name: "States" })).toHaveAttribute("value", "6")
  await expect(
    socket.getByRole("progressbar", { name: "Transitions", exact: true }),
  ).toHaveAttribute("max", "25")
  await expect(socket.getByRole("progressbar", { name: "Transition pairs" })).toHaveAttribute(
    "value",
    "35",
  )
  await socket.getByRole("link", { name: "Replay", exact: true }).press("Enter")
  await expect(socket.getByText("bun moon run effect-spectral:test-model")).toBeVisible()
  const snapshot = await (await request.get("/docs/quality.json")).json()
  expect(snapshot.runtime).toMatchObject({
    state: "ready",
    freshness: ["unknown", "fresh", "fresh", "unknown"],
    assessedAt: expect.any(String),
    evidence: {
      version: 1,
      checks: [
        { name: "GET /tracks", outcome: "passed" },
        {
          name: "WebSocket lifecycle",
          outcome: "passed",
          replay: { seed: 6455, runs: 2000 },
          provenance: {
            passed: 3,
            failed: 0,
            skipped: 0,
            task: "effect-spectral:test-model",
            revision: expect.stringMatching(/^(?:[a-f0-9]{40}|unknown)$/),
          },
        },
        {
          name: "Quality cache lifecycle",
          outcome: "passed",
          replay: { seed: 808, runs: 100 },
          lifecycle: {
            states: { covered: 4, total: 4 },
            transitions: { covered: 10, total: 10 },
            transitionPairs: { covered: 32, total: 32 },
          },
          provenance: { passed: 6, failed: 0, skipped: 0 },
        },
        {
          name: "Reversed close initiator",
          outcome: "detected",
          trace: { events: ["open", "leave"] },
        },
      ],
    },
  })
  expect(snapshot.report.findings).toHaveLength(5)
}
test(
  "shows handler evidence and generated model coverage alongside filtered Spectral findings",
  evidence,
)

async function replay({ page }: PlaywrightTestArgs) {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto("/docs/quality?tab=Summaries&q=tracks")
  await page.getByRole("link", { name: "Trace and replay" }).press("Enter")
  const panel = page.getByRole("region", { name: "Reversed close initiator details" })
  await expect(panel).toBeFocused()
  await expect(panel.getByRole("listitem")).toHaveText(["open", "leave"])
  await expect(panel).toContainText("clientClosing")
  await expect(panel).toContainText("serverClosing")
  await expect(panel).toContainText("BF:B")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await panel.getByRole("link", { name: "Back to runtime contracts" }).press("Enter")
  await expect(panel).toBeHidden()
  await expect(page.getByRole("searchbox")).toHaveValue("tracks")
}
test("opens the recorded counterexample and replay by keyboard at 320px", replay)
