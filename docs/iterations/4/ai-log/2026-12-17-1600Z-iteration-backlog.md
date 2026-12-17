# Generate the iteration backlog from the board

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; GitHub CLI; actionlint.
- **Outcome:** [#591](https://github.com/MESW-LES-2627/les-project-group-8/issues/591): `scripts/iteration_backlog.py` generates the iteration backlog (story, epic, estimate, assignee, blocked-by, outcome) from the iteration board as `backlog.md` and `backlog.json`; the publish workflow puts it on `/staging/`, `/iter-N/` and in the `iter-N` Release; `i04.d008-iteration-backlog.md` holds only the sprint goal and the links.
- **Delegated:** The AI wrote the generator test-first on fixture board items (5 tests), made `publish_views.py` link any view another generator wrote into the output directory (1 test), wired the workflow, and updated `docs/pipeline.md` and `docs/evaluation.md`.
- **How we checked:** Unit tests pass; the generator ran against the real Iteration 4 board with a local `gh` token and the real traceability JSON, which showed that issue titles carry a "USnn: " prefix, so rows now take the story file's title. `actionlint` passes.
- **Notes:** Not run in CI: the workflow change needs a push to `staging`. The sprint goal in `i04.d008` was drafted by the AI from the board's description and the scope grilling; the team should confirm it. Tasks and Bugs with no parent story are listed under "Technical work", after the stories.
