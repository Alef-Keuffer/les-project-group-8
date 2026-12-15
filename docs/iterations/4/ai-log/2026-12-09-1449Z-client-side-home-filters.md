# Client-side status and role filtering on Home (#521)

- **Who:** Negar Poormehdi.
- **Tools:** Antigravity (Gemini 4 Neon, Medium) in T3 Code; `implement`, `tdd`, and `code-review` skills.
- **Outcome:** Implemented client-side status and role filtering on Home from a single per-scope Pools-list load with SvelteKit 3 shallow routing and URL/history sync for [#521](https://github.com/MESW-LES-2627/les-project-group-8/issues/521).
- **Delegated:** Inspecting SvelteKit 3 shallow routing (`goto(href, { shallow: true })` and `page.shallow?.url`), adding pure filter/count/featured helpers in `frontend/src/lib/poolQuery.ts`, simplifying `frontend/src/routes/+page.server.ts` to one `listPools` request, updating `PoolFilters.svelte`, `+page.svelte`, and `+layout.svelte`, writing unit/component/e2e tests, and running parallel Standards and Spec code reviews.
- **Where it was wrong:** The first commit returned unused `counts` (unfiltered by role) and `query` from `+page.server.ts` while `+page.svelte` recomputed role-filtered `counts`, and the initial e2e test did not assert status badge counts; both were caught by the Standards/Spec code review and fixed in the follow-up commit on the same branch.
- **How we checked:** `svelte-check` (0 errors/warnings), `vitest run --coverage` (40 files, 268 tests passing; 100% coverage on `poolQuery.ts`), and `vite build`. Local Playwright e2e could not run in this environment because `supabase` and `docker` are not installed; e2e will run in CI.
