# AC-to-test matrix generated in a PR check

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; GitHub CLI; actionlint; lychee.
- **Outcome:** [#584](https://github.com/MESW-LES-2627/les-project-group-8/issues/584): `scripts/traceability.py` builds the AC-to-test matrix from `docs/stories/`, the tests' AC ids and the key's JUnit artifacts; `traceability.yml` writes it to the job summary and fails on an unknown or superseded AC or a missing story field.
- **Delegated:** The AI wrote the generator test-first over fixture story files and JUnit (13 tests), the workflow with an ADR 0007 path filter, the story-file `manual:` field, and the `pipeline.md`, `testing.md` and stories README changes.
- **How we checked:** The generator run on this tree exits 0 (222 of 293 ACs tested, 71 gaps). On real `junit-<key>` artifacts it reads every backend test name the source scan finds (222, none missing either way) and the E2E titles once escaped quotes are unescaped. An older tree's E2E artifact made it fail on the 1.1 and 32.6 tags #581 dropped, as intended. The workflow's download and build steps ran locally against the live artifact API; `actionlint` and offline `lychee` pass.
- **Notes:** Adding `traceability` to the `staging and main` ruleset is left until the workflow is on `staging`; before then, PRs without it would wait forever on the check. Legacy `status: Obsolete` stories have no gaps.
