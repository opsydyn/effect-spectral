import { Schema } from "effect"
const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const campaign = Schema.Struct({ seed: Schema.Int, numRuns: count })
const assertion = Schema.Struct({
  fullName: Schema.String,
  status: Schema.String,
  meta: Schema.Struct({ campaign: Schema.optionalKey(campaign) }),
})
const suite = Schema.Struct({ endTime: Schema.Number, assertionResults: Schema.Array(assertion) })
const vitest = Schema.Struct({
  numTotalTests: count,
  numPassedTests: count,
  numFailedTests: count,
  success: Schema.Boolean,
  startTime: Schema.Number,
  testResults: Schema.Array(suite),
})
const playwright = Schema.Struct({
  stats: Schema.Struct({
    duration: Schema.Number,
    expected: count,
    unexpected: count,
    skipped: count,
    flaky: count,
  }),
  errors: Schema.Array(Schema.Unknown),
})
export const readVitest = Schema.decodeUnknownEffect(Schema.fromJsonString(vitest))
export const readBrowser = Schema.decodeUnknownEffect(Schema.fromJsonString(playwright))
const failed = Schema.is(Schema.Literal("failed"))
export function unit(report: typeof vitest.Type) {
  const tests = report.testResults.flatMap((s) => s.assertionResults)
  const campaigns = tests.flatMap(
    (t) => (t.meta.campaign && [{ name: t.fullName, status: t.status, ...t.meta.campaign }]) || [],
  )
  const failures = tests.filter((t) => failed(t.status)).map((t) => t.fullName)
  const end = Math.max(report.startTime, ...report.testResults.map((s) => s.endTime))
  const complete =
    report.success &&
    report.numTotalTests === tests.length &&
    report.numPassedTests === tests.length
  return {
    passed: report.numPassedTests,
    failed: report.numFailedTests,
    skipped: report.numTotalTests - report.numPassedTests - report.numFailedTests,
    durationMs: end - report.startTime,
    failures,
    campaigns,
    complete,
  }
}
export function browser(report: typeof playwright.Type) {
  const { duration, expected, unexpected, skipped, flaky } = report.stats
  const complete = report.errors.length + unexpected + skipped + flaky === 0
  return { durationMs: duration, passed: expected, failed: unexpected, skipped, flaky, complete }
}
