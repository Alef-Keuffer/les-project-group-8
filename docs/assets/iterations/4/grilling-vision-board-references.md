# Grilling session: one reference note on the vision board

- **Date:** 2026-12-17.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill (`grilling` + `domain-modeling`) from Matt Pocock's
  [Skills For Real Engineers](https://github.com/mattpocock/skills).
- **Input:** the professor's feedback on the Product Vision Board in
  [`i03.d001-vision.md`](../../../iterations/3/i03.d001-vision.md): he did not
  like a hyperlink to the same source on each element.
- **Result:** the decisions below, and Task
  [#633](https://github.com/MESW-LES-2627/les-project-group-8/issues/633) to
  apply them. No glossary term or ADR came out of the session.

This is a structured record of the session, written from the Claude Code
session log. Alef's messages are quoted word for word. The AI's questions are
shortened to their decision and its recommended answer.

## 1. How it started

> Regarding the product vision board. The professor gave us feedback and he
> didn't like a hyperlink to the same source on each element. Can't we do a
> reference note?

In `i03.d001-vision.md`, each of the five block prompts links to the same
Pichler checklist PDF, and the Product block links the glossary five times.

## 2. Decisions

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Which artifact got the feedback | The Markdown board in `i03.d001-vision.md` |
| Q2 | Shape of the reference note | A Markdown footnote `[^pvb]` on each block prompt, one note at the end. Alef chose this over a plain quote with the credit moved to the footer ("let's go with (b). I want to see it.") |
| Q3 | Glossary links in Product | Removed; one line says capitalised terms are defined in the glossary |
| Q4 | Where the change lands | A new `docs/iterations/4/i04.d001-vision.md`, copied from i03; i03 stays as delivered |
| Q5 | References section | Unchanged |
| Q6 | Footnote position | At the end of the file, below References, where GitHub puts footnotes |
| Q7 | Footnote text | Names only the source: "Block prompt quoted from Roman Pichler's Product Vision Board with Checklist." The licence stays in the board footer, which CC BY-SA needs for the adaptation notice |
| Q8 | Marker placement | `[^pvb]` at the end of each prompt, inside the quote, on all five blocks |

## 3. What the board looks like

```markdown
### Vision

> What is the reason for creating the product? What positive change should it create?[^pvb]

...

[^pvb]: Block prompt quoted from Roman Pichler's [Product Vision Board with Checklist][pvb].
```
