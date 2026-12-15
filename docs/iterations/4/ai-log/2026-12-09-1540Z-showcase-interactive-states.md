# Capture folded and interactive UI states in the PR showcase

- **Who:** Negar Poormehdi.
- **Tools:** T3 Code / Antigravity (Gemini 4 Neon).
- **Outcome:** Broadened the visual-capture rule in [AGENTS.md](../../../../AGENTS.md) and [pull_request_template.md](../../../../.github/pull_request_template.md), added a Svelte-without-diff warning to [screenshots.yml](../../../../.github/workflows/screenshots.yml), and added folded Edit Pool captures (`edit-pool-open.png`, `edit-pool-closed.png`) to [screens.showcase.ts](../../../../frontend/e2e/screens.showcase.ts).
- **Delegated:** Audited the US49 PR stack (#526–#529) to explain why PR #528's screenshots only showed the "Approve all" button, proposed safeguards so folded/interactive UI changes show up in PR diffs, and applied the rule, workflow, and showcase updates on a branch from `origin/staging`.
- **How we checked:** `pnpm --dir frontend check` (0 errors, 0 warnings) and YAML syntax validation of `.github/workflows/screenshots.yml`.
