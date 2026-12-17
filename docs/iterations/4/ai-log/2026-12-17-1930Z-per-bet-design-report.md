# Design report: per-Bet phases and the Schedule

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) as an implementation sub-agent in T3 Code, with the `code-review` and `pr` skills, and lychee for the offline link check.
- **Outcome:** Task [#631](https://github.com/MESW-LES-2627/les-project-group-8/issues/631). The design report now covers US47's per-Bet phases. It adds §4.3 (change scenario "Per-Bet lock and deadline"), a §5.2 subsection that tests the pattern's own claims against #415's diff, `Schedule` and Closure of Operations in §5.7, §6.11 Speculative Generality (`bet_deadline` ignoring its Bet), and §6.7's implementation status. `architecture.md`'s Bet-state paragraphs were also updated.
- **Delegated:**
  - The AI read #631, ADR 0016, the per-Bet grilling record and the #415 diff, and wrote the sections.
  - It checked every code link against the cited commit.
  - A two-axis review by sub-agents (standards and spec) found wrong claims, which the AI then fixed.
- **What we decided ourselves, and why:**
  - #415 is not merged yet, so the sections cite its branch head `86fea0e` instead of a merge commit.
  - §6.11 was first "Partially implemented", since `bet_deadline` still returned the Pool's deadline at #415. After the branch was rebased onto #630, which removes `bet_deadline`, it became "Implemented" (Inline Method), and §5.7 now names `Pool.schedule_for`.
- **Where it was wrong:**
  - The first draft said every per-Bet action had asked two states. Only Pick, withdraw and resolve had; a Bet edit asked only the Pool's state and deletion only the Bet's.
  - The draft hedged one §5.2 verdict ("held in part") where the ticket asked for confirmed or refuted.
  - The draft counted "four phases" for the Bet, which has three plus the Resolution.
  - The draft's Pick guard link was off by one line.
  - All of these were fixed in the review-fix commit.
- **How we checked:**
  - `lychee --offline --include-fragments` on the design and architecture docs: 0 errors.
  - The sub-agent reviews checked 18 permalinks line by line.
  - The "Closure of Operations" citation was checked against the local copy of the *DDD Reference* (2015-03), printed page 24, and now gives that page.
- **Notes:**
  - Once #415 merges, its SHA may differ from `86fea0e` if the branch is rebased; the links then need updating.

## Follow-up: review on #659

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, with the `grill-with-docs` skill, and lychee for the offline link check.
- **Outcome:** [#659](https://github.com/MESW-LES-2627/les-project-group-8/pull/659) drops §4.3, §6.11 and the §6.7 status update, as decided in [grilling-design-report-cap.md](../../../assets/iterations/4/grilling-design-report-cap.md).
- **Delegated:** The AI read both review comments and #659's diff, ran the grilling, removed the two sections and every link to them, folded the §5.2 subsection under the existing Iteration 4 heading, and wrote the record.
- **What we decided ourselves, and why:** The report holds exactly two change scenarios and ten code smells, because only those are graded; the reviewer said so and Alef confirmed it.
- **Where it was wrong:** The AI first read the scenario comment as a misreading, since §4.1 and §4.2 were unchanged; the reviewer meant that no scenario should be added.
- **How we checked:** `lychee --offline --include-fragments` on the design and architecture docs: 0 errors.
