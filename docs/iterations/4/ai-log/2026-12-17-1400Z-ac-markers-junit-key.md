# Backend acceptance tests name their ACs; JUnit uploaded per tree key

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, with the `tdd` skill and four parallel sub-agents; GitHub CLI.
- **Outcome:** [#579](https://github.com/MESW-LES-2627/les-project-group-8/issues/579): the `ac`/`no_ac` pytest markers (`backend/tests/ac_markers.py`), every acceptance test tagged, `scripts/test-key.sh` with its self-check, and Backend CI uploading `junit-<key>-backend`.
- **Delegated:** The AI wrote the marker plugin and key script test-first, wired Backend CI, and split the tagging of 37 acceptance files across four sub-agents, which read the AC texts in `i03.d011`, `i03.d003` and the iteration 4 story issues.
- **How we checked:** A script compared every `i03.d011` AC-to-pytest pair with the `ac` properties in a local JUnit XML run (115 pairs, none missing); the diff of the test files adds only decorators and imports; the full suite and `lint-imports` pass locally.
- **Notes:** Some tags are judgement calls, flagged by the sub-agents (for example 2.1 on `test_decider_cannot_be_chosen_in_the_request`, 28.1 on `test_bet_with_an_invalid_answer_type_is_rejected`, 41.4 on the Creator filter's id-spelling test). Two `i03.d011` rows name tests since renamed (`test_pool_past_its_deadline_is_closed`, `test_reading_a_pool_includes_the_result`); their new names carry the ACs.
