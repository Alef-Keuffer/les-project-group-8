# US56 Withdraw a Pick contract

- **Who:** Denis Dunaev.
- **Tools:** Codex (GPT-6), Git 2.56.0, GitHub CLI 2.102.0, jq 1.8.1, Redocly CLI 2.89.0, pnpm 12.15.0, svelte-check 4.7.6, and the `implement-spec` and `tdd` skills.
- **Outcome:** The iteration 4 OpenAPI contract and frontend types specify how a Member withdraws their own Pick before the Bet's effective Pick lock. [US56](https://github.com/MESW-LES-2627/les-project-group-8/issues/458), [Contract #459](https://github.com/MESW-LES-2627/les-project-group-8/issues/459).
- **Delegated:** Codex checked the story, issue dependencies, and ADR 0009, started the Contract Task, followed the existing `/me` route pattern, and documented the withdrawal without a migration. It restored the existing Pool and Bet delete operations to their implemented paths after Redocly found a duplicate Bet path on staging.
- **How we checked:** Redocly rejected the starting OpenAPI file because it declared the Bet path twice. It validated the updated file with two warnings about the missing license and the lack of a 4xx response on the health endpoint. `pnpm check` passed with zero errors and warnings.
- **Notes:** Frontend #461 waits for #459 to close. Backend #460 also waits for the US47 Backend #415. Acceptance #462 waits for #460 and #461.
