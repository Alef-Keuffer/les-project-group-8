# Generate the Product Increment: MVP progress block and Delivered in iter-N

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; GitHub CLI; actionlint; lychee.
- **Outcome:** [#592](https://github.com/MESW-LES-2627/les-project-group-8/issues/592): `scripts/product_increment.py` writes `increment.md` and `increment.json` (MVP progress block first, "Delivered in `<ref>`" under "See more"), which the publish workflow puts in the Release body, on Pages and as a Release asset. The `debt` label exists and `docs/agents/issue-tracker.md` says when to use it; `docs/pipeline.md` says the review verdict is hand-written in the claim's Product Increment section and links the generated table.
- **Delegated:** The AI wrote the generator test-first (15 tests on fixture data: rows from the iteration board, route, GIF by id, open `debt` sub-issues, unavailable board and progress, GitHub reads with mocked `gh`), the `publish_views.py` hook (2 tests), the workflow change and the docs.
- **How we checked:** Unit tests pass; the generator ran on this tree's real JSON with `--github` and listed the Iteration 4 board's stories with GIFs pinned to the `screenshots` commit. `actionlint` and offline `lychee` pass.
- **Notes:** Not run live in CI (needs a push). Choices open to review: every story issue on the board is a row, Obsolete and Later included, so a dropped story shows; a tag reads its own "Iteration N" board by title even after it closes; outcome-less stories show `none`.
