# Pin join request timestamp in showcase screenshots

- **Who:** Alef Keuffer.
- **Tools:** T3 Code (Antigravity, Gemini 4 Neon (Medium)), `grilling` skill.
- **Outcome:** Pinned pending Join request `created_at` in [`frontend/e2e/pool.ts`](../../../../frontend/e2e/pool.ts) and [`frontend/e2e/screens.showcase.ts`](../../../../frontend/e2e/screens.showcase.ts), documented in [`grilling-screenshot-timestamps.md`](../../../assets/iterations/4/grilling-screenshot-timestamps.md).
- **Delegated:** Diagnosing the time-based screenshot diff on PR #486, running the grilling rounds, implementing the DB timestamp pin in `frontend/e2e/`, writing the grilling record, and opening the PR into `staging`.
- **How we checked:** `pnpm check` in `frontend/` (`svelte-check --tsconfig ./tsconfig.json`, which includes `e2e/`) passed with 0 errors and 0 warnings; `lychee --offline --include-fragments` passed on both new Markdown files with 0 errors. CI `screenshots.yml` and `e2e.yml` verify the showcase run end to end on the PR.
