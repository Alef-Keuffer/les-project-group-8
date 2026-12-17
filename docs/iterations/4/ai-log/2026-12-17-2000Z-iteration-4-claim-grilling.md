# Plan the iteration 4 claim and what is left before `iter-4`

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `grill-with-docs` skill (`grilling` + `domain-modeling`), `pr` skill.
- **Outcome:** The [grilling record](../../../assets/iterations/4/grilling-iteration-4-claim.md): the shape of `docs/iterations/4/CLAIM.md` and the eleven items of a "Close iteration 4" epic, tickets still to be created.
- **Delegated:** The AI read `docs/evaluation.md`, the iteration 3 claim, ADRs 0014, 0015 and 0017, the link-maxxing and site redesign records, `site/src/lib/claim.ts` and the open site issues, checked the published `/staging/` Product Increment, asked two rounds of questions with recommended answers, and wrote the record.
- **What we decided ourselves, and why:** Alef rejected linking the vision where the vision board session left it (`i04.d001-vision.md`) and chose to move it to the living `docs/vision.md`, so it follows ADR 0015. Alef rejected a stub AI critique: the iteration 4 log entries already hold enough to write it. Alef asked to turn the claim scaffold into the whole list of what is needed to finish the iteration.
- **Where it was wrong:** The session's branch was cut from `main`, which lacks every iteration 4 document; the AI found this from `staging`'s history before writing and rebased onto `origin/staging`.
- **How we checked:** The Product Increment gaps (no `route:`, US39–US42 without an outcome, no US47 GIF) were read from `https://mesw-les-2627.github.io/les-project-group-8/staging/increment.md` on 2026-12-17, after a green `publish.yml` run.
