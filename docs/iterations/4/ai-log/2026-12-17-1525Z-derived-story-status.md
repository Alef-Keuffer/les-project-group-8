# Derived story status and MVP progress in the Traceability check

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; GitHub CLI; actionlint; lychee.
- **Outcome:** [#585](https://github.com/MESW-LES-2627/les-project-group-8/issues/585): `scripts/traceability.py` derives each story's status from its issue and the iteration board (or its frozen `status:`) and the MVP progress per outcome and overall, as "N of M stories", in the job summary and the JSON; the rules and JSON fields are in `docs/pipeline.md`.
- **Delegated:** The AI wrote the status and progress rules test-first (11 tests: each status rule, `stretch` on the current board, a legacy frozen status, the denominator), the `gh api graphql` reader for issues and the board, the `PROJECT_TOKEN` step in `traceability.yml`, and the docs.
- **How we checked:** Unit tests pass; a live `--github` run on this tree read the Iteration 4 board and reported 44 of 45 stories Done (US48 In progress; US43, US44 and US56 stretch). `actionlint` and offline `lychee` pass.
- **Notes:** Rules the grilling record left open, chosen by the AI and open to review: an open issue `Not Planned` on the board is Later; `In review`, and an open issue `Done` on the board, are In progress; a story whose issue could not be read (no `PROJECT_TOKEN`, as in a fork's PR) is `Unknown` and still counts in the denominator; an issue closed as a duplicate is Obsolete.
