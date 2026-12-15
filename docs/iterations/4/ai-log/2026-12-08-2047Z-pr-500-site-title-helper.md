# Extract product name and page title helper (PR #500)

- **Who:** Alef Keuffer.
- **Tools:** Antigravity (Gemini 4 Neon) in T3 Code, with the `code-review` skill.
- **Outcome:** Extracted `PRODUCT_NAME` and `pageTitle()` into [site.ts](../../../../frontend/src/lib/site.ts) (with unit tests in [site.test.ts](../../../../frontend/src/lib/site.test.ts)) and updated [the root layout](../../../../frontend/src/routes/+layout.svelte) and all nine route pages on [PR #500](https://github.com/MESW-LES-2627/les-project-group-8/pull/500).
- **Delegated:** Reviewed PR #500 along Standards and Spec axes, proposed the `site.ts` extraction for the Duplicated Code and Shotgun Surgery smells, implemented the helper, tests, and route updates, and ran the frontend checks.
- **What we decided ourselves, and why:** Decided to apply the `site.ts` refactoring directly on PR #500 and document the motivating code smells in a PR comment rather than leaving the product name and title suffix repeated across ten Svelte files.
- **How we checked:** `pnpm install --frozen-lockfile`, `pnpm check` (0 errors, 0 warnings), and `pnpm test` (32 files, 210 tests passing) in `frontend/`.
