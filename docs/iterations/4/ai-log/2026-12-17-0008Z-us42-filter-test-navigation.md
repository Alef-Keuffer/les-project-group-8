# US42 browser test waits for the Creator filter to clear

- **Who:** João Cerqueira.
- **Tools:** OpenAI Codex (GPT-6).
- **Outcome:** Fixed the test that blocked [PR #545](https://github.com/MESW-LES-2627/les-project-group-8/pull/545) in [the E2E run](https://github.com/MESW-LES-2627/les-project-group-8/actions/runs/49938183968).
- **Delegated:** Codex checked merge eligibility for all three PRs in the stack. The US42 test now waits for the Creator parameter to leave the URL before selecting the All status.
- **How we checked:** The production build succeeded. All three member-filter Playwright tests passed on each of three repetitions against local Supabase.
