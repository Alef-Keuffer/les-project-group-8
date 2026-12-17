# Living documents have one file; bound documents have one per iteration

From iteration 4, the documents the course grades as living lines (vision, MVP,
testing, data model and the OpenAPI contract) each have one file under `docs/`
that changes in place. The claim links each one through the `iter-N` tag
permalink, which is that iteration's frozen version. Bound documents (backlog,
retrospective, AI critique and AI log) stay in `docs/iterations/N/`. The
iteration 0–3 copies stay on `main`, frozen, each with a banner pointing to its
living file, because older AI-log entries link to them.

We chose this because the copies repeat the same facts four or five times on
`main`, and links to them rot: `README.md` still pointed at
`i01.d007.openapi.yaml` in iteration 4. One file also means the
`iter-(N-1)...iter-N` compare shows what really changed in the MVP, which is
the course's rule that an MVP is cut or expanded in public, never quietly
replaced. The course slides require only `docs/iterations/N/CLAIM.md`; the
`iNN.dNNN` file names were our own convention from the iteration 0 scaffold.

## Considered options

- **Copy every document into each iteration folder** (iterations 0–3): each
  copy shows up in the compare as a new file, which hides what changed, and
  each copy's links to its siblings must be fixed by hand.
