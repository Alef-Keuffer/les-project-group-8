# Fix US49 E2E failure in deadline authorization test

- **Who:** Negar Poormehdi.
- **Tools:** T3 Code / Antigravity (Gemini 4 Neon).
- **Outcome:** Fixed the failing `45.6` E2E test in [PR #528](https://github.com/MESW-LES-2627/les-project-group-8/pull/528) ([deadline.spec.ts](../../../../frontend/e2e/deadline.spec.ts)) by including `name` in the crafted `?/updatePool` `FormData` payload so it passes SvelteKit form validation and reaches the backend `403` creator-only check.
- **Delegated:** Diagnosing the E2E CI failure from the job logs, recommending updating the test rather than relaxing `validatePoolUpdate`, editing the test, running typecheck, and pushing the fix.
- **How we checked:** `pnpm --dir frontend check` (0 errors, 0 warnings), and PR #528 CI checks.
