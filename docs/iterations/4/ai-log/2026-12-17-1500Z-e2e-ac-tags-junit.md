# Playwright specs name their ACs; JUnit uploaded per tree key

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, with the `tdd` skill; GitHub CLI.
- **Outcome:** [#583](https://github.com/MESW-LES-2627/les-project-group-8/issues/583): every acceptance spec test carries one `@ac:<id>` tag per AC id starting its title, `frontend/e2e/ac-tags.ts` checks that and turns the tags into `ac` JUnit properties, and E2E uploads `junit-<key>-e2e`.
- **Delegated:** The AI probed Playwright's JUnit reporter (it drops tags; annotations become properties), wrote the fixture test-first, retitled the 12 specs whose AC ids were at the end or missing, and tagged the specs with a script.
- **How we checked:** The full E2E suite under `CI=1` passed locally (133 tests); a script checked every test case in the JUnit XML: the 121 with AC ids in their titles have exactly those `ac` properties. A local run without `CI` writes no `junit.xml`. `pnpm check` and `actionlint` pass.
- **Notes:** `i03.d011` puts 32.1, 32.3 and 32.5–32.7 on `leaderboard.spec.ts`; those tests moved to `record.spec.ts` with US34 (88133e4e), and the 32.6 check now lives in the 34.12 test, so it is tagged `32.6, 34.12`. Tests that name no AC (session, retry, ordering) carry no tag.
