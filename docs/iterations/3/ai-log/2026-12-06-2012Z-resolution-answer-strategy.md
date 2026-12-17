# Move the Bet's resolution parsing into the answer strategy

- **Who:** João Cerqueira.
- **Tools:** Claude Code desktop (Claude Opus 5.5).
- **Outcome:** `AnswerStrategy` gains `parse_resolution`, so `Bet.resolve` no longer branches on the answer type (branch `joao/resolve-answer-strategy`).
- **Delegated:** While reviewing [design.md §5.1](../../../design/5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type), pointed out that `Bet.resolve` branched on `answer_type` although the same Bet delegated answer parsing to its strategy. Added `parse_resolution` to `ChoiceAnswerStrategy` and `TextAnswerStrategy`, renamed `parse` to `parse_answer`, and moved `ChoiceResolution` and `TextResolution` into `answers.py`, still importable from `pools.models`. Kept every error message and the order of the checks.
- **What we decided ourselves, and why:**
  - João chose to change the code instead of only describing the branch as a limitation in §5.1.
  - He accepted the proposed scope: storage (`_answer_columns`, `_to_resolution`) and JSON stay out of the strategy, because they belong to the repository and HTTP layers; scoring's `_is_correct` stays in `scores`, because it reads the Resolution and the judgement `PickService` already puts on each text Pick.
- **How we checked:** `pytest` before and after the change (289 passed, 4 skipped); the US17–US20 and US33 acceptance tests pin resolution through the HTTP API. No new tests, since the behavior does not change.
