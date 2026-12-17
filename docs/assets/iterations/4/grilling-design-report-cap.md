# Grilling session: two change scenarios and ten smells

- **Date:** 2026-12-17 UTC.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill.
- **Trigger:** João's review of
  [#659](https://github.com/MESW-LES-2627/les-project-group-8/pull/659):
  "future change scenario is view of a certain commit, it must not change with
  code current code changes. It must reflect the code at the time, so dont
  change it", and "no need to add one more, its supposed to be only 10 hahaa".
- **Result:** #659 drops the new §4.3 change scenario and the new §6.11 code
  smell, and leaves §6.7 as it was. It amends Q4/Q8 of the
  [per-Bet grilling record](grilling-per-bet-deadline.md).

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and its recommended
answer.

## 1. Facts the AI looked up

- #659 left the bodies of §4.1 and §4.2 unchanged. It added one intro line
  ("Each scenario ends with what was built since") and appended §4.3, whose
  analysis is pinned to `29a0c78`.
- The repository records no cap on scenarios or smells. Q4/Q8 of the per-Bet
  record placed the material in §4.3 and §6.11 for that reason.
- No other open issue or PR plans a third scenario or an eleventh smell.

## 2. Decisions

| # | Topic | Decision |
| :- | :- | :- |
| Q1 | What the reviewer means | Alef: "he said not to add a new scenario. There can only be two in the document. Only two will be graded." |
| Q2 | Cap | Alef: "the cap is real. We can't have 11 code smells too. It can't be in the design document". The design report holds exactly two change scenarios and ten code smells. |
| Q3 | What #659 removes | Only what #659 introduced: §4.3, §6.11, their index entries and summary-table row, the intro line, and the counts go back to two and ten. The existing *Since then* subsections of §4.1 and §4.2 stay. Alef: "yes, only what we introduced." |
| Q4 | What #659 keeps | The extensions to existing patterns: the §5.2 per-Bet subsection, folded under the existing Iteration 4 subsection, and `Schedule` in §5.7. Alef: "I think so." |
| Q5 | The dropped content | Dropped. ADR 0016, the per-Bet grilling record and #630 already hold the decision, its alternatives and the Inline Method. Alef: "agree." |
| Q6 | Writing the cap down | No. Alef: "I think this will not happen again. No need to add it." |
| Q8 | §6.7's status | Reverted. Its analysis is pinned to `06aac94`, the bullets described later code, and the status stayed "Not implemented". `6-code-smells.md` leaves #659. Alef: "yes". |
| Q7 | Amending the old decision | A dated note on Q4/Q8 of the per-Bet record, its wording kept, pointing here. #631 loses its §4.3 and §6.11 bullets, and both review threads get a reply. Alef: "sure". |

## 3. Glossary changes

None.
