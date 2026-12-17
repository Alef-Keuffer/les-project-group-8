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

## Why

Alef summed up the professor's iteration 3 feedback in the grilling record (Q3) as asking for "a very succinct summary, where if I wanted to understand more about it, I could be pointed to a more detailed version". Long documents overload the reader, human or agent: the point gets lost, and an agent spends its context on detail it did not need.

Decided in Q14 and Q14b, and quoted from Q3, of the [link-maxxing grilling record](assets/iterations/4/grilling-link-maxxing.md).
