import { test, expect, type PlaywrightTestArgs } from "@playwright/test"

async function evidence({ page, request }: PlaywrightTestArgs) {
  await page.goto("/docs/quality?tab=Summaries&q=tracks")
  const panel = page.getByRole("region", { name: "Runtime contracts", exact: true })
  await expect(panel.getByRole("article").filter({ hasText: "GET /tracks" })).toContainText(
    "Passed",
  )
  await expect(panel.getByRole("progressbar", { name: "States" })).toHaveAttribute("value", "6")
  await expect(
    panel.getByRole("progressbar", { name: "Transitions", exact: true }),
  ).toHaveAttribute("max", "25")
  await expect(panel.getByRole("progressbar", { name: "Transition pairs" })).toHaveAttribute(
    "value",
    "35",
  )
  await panel.getByRole("link", { name: "Replay", exact: true }).press("Enter")
  await expect(panel.getByText("bun moon run effect-spectral:test-model")).toBeVisible()
  const snapshot = await (await request.get("/docs/quality.json")).json()
  expect(snapshot.runtime).toMatchObject({
    state: "ready",
    evidence: {
      version: 1,
      checks: [
        { name: "GET /tracks", outcome: "passed" },
        { name: "WebSocket lifecycle", outcome: "passed", replay: { seed: 6455, runs: 2000 } },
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
test("shows handler evidence and archived coverage alongside filtered Spectral findings", evidence)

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
