# Grill the Psycopg migration (#31)

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `grill-with-docs` skill (`grilling` + `domain-modeling`).
- **Outcome:** The [grilling record](../../../assets/iterations/4/grilling-psycopg-migration.md): #31 becomes an epic of five ordered sub-issues that drop the backend's `supabase` library for Psycopg with one transaction per request. [ADR 0012](../../../adr/0012-flask-reaches-postgres-directly.md) partly supersedes [ADR 0003](../../../adr/0003-flask-is-the-only-door-to-app-tables.md).
- **Delegated:** The AI read #31, #387, the backend repositories and services, the test setup and the frontend's auth code for facts; asked three rounds of questions with recommended answers; and wrote the ADR and the record.
- **What we decided ourselves, and why:** Alef ruled out an ORM (not allowed in the course), kept the Cloudflare move and the frontend's `supabase-js` out of scope, and accepted the rest of the AI's recommendations.
- **Where it was wrong:** The AI claimed from memory that Cloudflare Python Workers cannot run Psycopg or Flask, so a move would need Containers. Both changed in September 2026 (WSGI support; `psycopg` through Hyperdrive). Alef asked for the claim to be verified; a research sub-agent checked Cloudflare's docs, and ADR 0012 and the record were corrected.
- **How we checked:** Code facts cite paths at `staging` commit `6db354c`. Cloudflare and `supabase-js` facts link the docs the sub-agent read on 2026-12-09.

## Ticketing

- **Tools:** Claude Code (Claude Opus 5.5), `to-tickets` skill.
- **Outcome:** #31 became an epic of four new `Task` sub-issues, #510 to #513, chained by native blocking edges after #387, with Estimates 3, 3, 8 and 2 on the Iteration 4 board. #31's title and body were rewritten to the grilling's scope.
- **Delegated:** The AI drafted the breakdown, estimates and issue bodies, created the issues and edges, and rewrote #31.
- **What we decided ourselves, and why:** Alef kept #387 under US43 #351 instead of splitting its connection setup into a new ticket under #31, and let the AI change #31.
- **Notes:** #31 is still assigned to Denis, from before the grilling.
