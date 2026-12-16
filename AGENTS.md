# Working on Effect Spectral

Read project.md and roadmap.md before changing product scope. Consult existing decisions before changing boundaries. Keep the Elysia repository read-only unless separately asked.

- Use pinned Bun workspaces, Moon tasks, strict TypeScript and Effect 4. Prefer immutable types, tagged unions, branded identifiers where useful and schema validation at boundaries. Avoid enums, casts and implicit exceptions. Use Layers for injected services.
- Agree on a behavioural contract and seek independent review. Start with one failing public test, implement the minimum, run it and refactor. Preserve counterexamples. Do not relax a rule or assertion to unblock a failing implementation.
- Run bun install --frozen-lockfile and bun run check. Use bun run format to apply Oxfmt. Investigate Fallow findings before deleting public exports.
- Leave a blank line after imports and between functions, classes and distinct blocks of logic. Oxfmt preserves these breaks and groups imports. Oxlint checks named imports and keeps imports above re-exports.
- Prefer Mutant Café. Record survivors, replay information and gaps. Never claim that listing mutants or passing examples establishes correctness.
- Keep exploratory tasks uncached. Check tool compatibility before adding tasks. Require human review before release.
