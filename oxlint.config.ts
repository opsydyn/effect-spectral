import { defineConfig } from "oxlint"
import { allRules, dddStrict, jsPlugins } from "@opsydyn/oxlint-effect"

export default defineConfig({
  plugins: ["typescript"],
  jsPlugins: [...jsPlugins],
  rules: {
    ...allRules,
    ...dddStrict.rules,
    "typescript/no-explicit-any": "error",
  },
})
