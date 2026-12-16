# Enforce backend dependency rules in CI

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (model unrecorded), Codex (GPT-6.3 Astra), grill-with-docs, grilling, domain-modeling and Import Linter 2.17.
- **Outcome:** Documented [repository responsibilities and guarded writes](../../../architecture.md#dependency-rules), linked them from [AGENTS.md](../../../../AGENTS.md) and added [import checks](../../../../backend/.importlinter) to [backend CI](../../../../.github/workflows/backend-ci.yml).
- **Delegated:** Compared the review of [#538](https://github.com/MESW-LES-2627/les-project-group-8/pull/538) with sibling features, documented the risk of losing a Pick during Outcome replacement and tested the contracts on both versions of the feature.
- **What we decided ourselves, and why:** Alef chose deterministic checks for import boundaries because an agent can miss a written convention. The short pointer in AGENTS.md leaves the examples in one place.
- **Where it was wrong:** The proposed layer order still allowed routes and other modules to import repositories directly. The [repository access contract](../../../../backend/.importlinter) closes that gap.
- **How we checked:** The linter caught the direct import of `pools.states` in [the original change](https://github.com/MESW-LES-2627/les-project-group-8/commit/fdbdeeb350c4d3397bbb7f9014a29a22d350e4f0) and passed on [the revision](https://github.com/MESW-LES-2627/les-project-group-8/commit/56e680a62631d0d00e5f20a60c95efa885014289), staging and this branch. Eight deliberate violations failed in temporary copies. On Python 3.13, 289 tests passed and four hosted Supabase tests skipped without their environment variables.
- **Notes:** Used the pr skill to prepare the pull request. On a temporary merge with staging at `13e80cc`, all four contracts and local links passed. Pytest on Python 3.12 reported 370 passed and the same four skips.
