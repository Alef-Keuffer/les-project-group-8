# Writing guide

Every document opens with a succinct summary. Detail sits one click away.

## The rule

Start each document with a short summary: what it is, the answer or decision, and the one figure or link the reader needs. Put everything else one click away, in one of two ways:

- **A `<details>` block** in the same file, for detail that belongs with the summary:

  ```html
  <details>
  <summary>See more</summary>

  The long tables, evidence and reasoning go here.

  </details>
  ```

  Leave a blank line after `<summary>` and before `</details>` so GitHub renders the Markdown inside.

- **A linked file**, for detail that stands on its own or is long enough to need its own page. The summary links to it.

This applies to every document, not only those the iteration claim (`docs/iterations/N/CLAIM.md`, see [evaluation](evaluation.md)) links to. Existing documents follow the rule when they are next changed; there is no sweep.

## Deliverables: the executive summary

A deliverable is a document the iteration claim links. Every deliverable opens with an executive summary in this form, which the [Pages site](pipeline.md#the-site) reads as the summary:

- The first `##` heading after the `#` title is exactly `## Summary`.
- The summary is everything from that heading to the next `##` heading. Keep it to one or two short paragraphs: what the document is, its answer or decision, and the one figure or link the reader needs.
- Nothing but blank lines sits between the title and `## Summary`. Text that used to open the document goes under the summary or its own heading.

The AI agent that writes or updates a deliverable writes or updates its summary in the same change, so the summary always matches the document. A human reviews it in the pull request, and it is committed to the tag. Summaries are never generated at build time: those would be unreviewed claims about our evidence that are not on the tag. A deliverable not written yet, such as a retrospective before the review, says in its summary what will be filled in. The iteration's AI critique discloses that the AI writes the summaries.

`site/src/lib/summaries.test.ts` fails when a deliverable the current iteration's claim links, or one of the living documents it lists, does not open with `## Summary`.

Decided in decision 15 of the [Pages site redesign grilling record](https://github.com/MESW-LES-2627/les-project-group-8/blob/8a61199f6df4ad3176f7c0faa0ba8d94635c62b8/docs/assets/iterations/4/grilling-staging-site-redesign.md) and in [ADR 0017](https://github.com/MESW-LES-2627/les-project-group-8/blob/8a61199f6df4ad3176f7c0faa0ba8d94635c62b8/docs/adr/0017-the-site-is-the-reading-surface-the-claim-is-the-contract.md).

## Why

Alef summed up the professor's iteration 3 feedback in the grilling record (Q3) as asking for "a very succinct summary, where if I wanted to understand more about it, I could be pointed to a more detailed version". Long documents overload the reader, human or agent: the point gets lost, and an agent spends its context on detail it did not need.

Decided in Q14 and Q14b, and quoted from Q3, of the [link-maxxing grilling record](assets/iterations/4/grilling-link-maxxing.md).
