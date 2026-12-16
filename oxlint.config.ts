import { allRules, dddStrict, jsPlugins } from "@opsydyn/oxlint-effect";
import { defineConfig } from "oxlint";

export default defineConfig({
  plugins: ["typescript"],
  jsPlugins: [...jsPlugins],
  rules: {
    ...allRules,
    ...dddStrict.rules,
    "typescript/no-explicit-any": "error",
  },
});
