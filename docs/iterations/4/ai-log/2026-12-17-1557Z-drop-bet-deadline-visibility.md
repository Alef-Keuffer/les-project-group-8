# Drop the redundant "At the bet's deadline" Pick visibility

- **Who:** João Cerqueira.
- **Tools:** Claude Code (Claude Opus 5.5) in the desktop app; svelte-check and Vitest.
- **Outcome:** The Pick visibility select no longer offers "At the bet's deadline", which behaves the same as "At the pool's deadline" now that US47 is dropped. [#622](https://github.com/MESW-LES-2627/les-project-group-8/issues/622).
- **Delegated:** Claude confirmed in `Pool.bet_deadline()` that a Bet's deadline is its Pool's. It then removed the choice from the forms, showed Pools stored with `at_bet_deadline` as `at_pool_deadline`, and updated the component and e2e tests.
- **What we decided ourselves, and why:** João asked for a small frontend-only change. The API value, the database default and the backend tests stay, so existing Pools need no migration. Editing such a Pool saves `at_pool_deadline`, which reveals at the same moment, so it can never hide a revealed Bet.
- **How we checked:** `pnpm check` and all 447 Vitest tests passed locally. The e2e suite needs the Supabase CLI, so it runs in CI.
