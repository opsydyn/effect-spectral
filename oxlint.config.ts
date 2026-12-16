import { allRules, dddStrict, jsPlugins } from "@opsydyn/oxlint-effect";
import { defineConfig } from "oxlint";

export default defineConfig({
  plugins: ["typescript", "import"],
  jsPlugins: [...jsPlugins],
  rules: {
    ...allRules,
    ...dddStrict.rules,
    "import/first": "error",
    "sort-imports": ["error", { ignoreDeclarationSort: true, ignoreCase: true }],
    "typescript/no-explicit-any": "error",
  },
});
