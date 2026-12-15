# Grilling session: Psycopg migration (#31)

- **Date:** 2026-12-09 UTC.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill (`grilling` + `domain-modeling`) from Matt Pocock's
  [Skills For Real Engineers](https://github.com/mattpocock/skills).
- **Result:** #31 becomes an epic of five ordered sub-issues, and
  [ADR 0012](../../../adr/0012-flask-reaches-postgres-directly.md) partly
  supersedes [ADR 0003](../../../adr/0003-flask-is-the-only-door-to-app-tables.md).
  No glossary changes. Ticketed as #510 to #513.
- **Summary:** see the session entry
  [2026-12-09-0000Z-psycopg-migration-grilling.md](../../../iterations/4/ai-log/2026-12-09-0000Z-psycopg-migration-grilling.md).

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and its answer.

## 1. How it started

> I want to do issue #31. I lot of things changed since it was created. The
> goal was to migrate to psycopg so we could use transactions and also stop
> depending on the supabase library because it's too big. Ditching the supabase
> library would allow us to move our backend from Render to Cloudflare

## 2. Facts the AI looked up

At `staging` commit `6db354c`:

- No Psycopg code exists yet. [#387](https://github.com/MESW-LES-2627/les-project-group-8/issues/387)
  (US43) plans to add the connection setup and is still open.
- The Python `supabase` library is used only by `backend/shared/db.py` and the
  `users`, `picks` and `pools` repositories (about 370 lines), plus the
  integration test `test_rls_back_door.py`. Token checks already use PyJWT and
  JWKS ([ADR 0001](../../../adr/0001-verify-supabase-tokens-locally.md)).
- #31's text predates [ADR 0004](../../../adr/0004-pools-contain-bets.md): it
  speaks of rounds, questions and options. Today `create_pool` inserts one row;
  only `create_bet` writes several (a Bet and its Outcomes) and deletes the Bet
  if the Outcomes fail (`backend/pools/repository.py`).
- `PickService.remove_member` with `picks=delete` writes through two
  repositories: it deletes the membership, then the Picks.
- Acceptance tests run on in-memory fakes (`backend/tests/fakes.py`).
- Sign-up, login and sessions run in the SvelteKit server through
  `@supabase/supabase-js` and `@supabase/ssr`; a trigger on `auth.users`
  creates the User row (`backend/migrations/003a_create_user_on_signup.sql`).
- Cloudflare, checked by a research sub-agent after the AI first answered
  from memory: Python Workers serve Flask through a built-in WSGI server
  ([changelog, 2026-09-02](https://developers.cloudflare.com/changelog/post/2026-09-02-python-workers-web-framework-support/))
  and list `psycopg` as a tested driver through Hyperdrive
  ([guide](https://developers.cloudflare.com/hyperdrive/examples/python-workers/)),
  though which Psycopg mode loads under Pyodide is unconfirmed. Containers are
  GA on the Workers Paid plan and can reach any host and port
  ([outbound traffic](https://developers.cloudflare.com/containers/platform-details/outbound-traffic/)).
  `supabase-js` supports the Workers runtime
  ([README](https://github.com/supabase/supabase-js)).

## 3. Decisions

| # | Question | Answer |
| :- | :- | :- |
| Q1 | Turn #31 into an epic that removes the `supabase` library, one sub-issue per repository plus atomic writes? | Yes. |
| Q2 | Build on #387's connection setup? | Yes. |
| Q3 | Leave the Cloudflare move out of #31? | Yes. (The question claimed the move would need Containers, not Workers; that was wrong, see section 2.) |
| Q4 | One `DATABASE_URL` to Supavisor transaction mode, `prepare_threshold=None`, a `ConnectionPool` per worker? | Yes. |
| Q5 | A new ADR for Flask's new way in, partly superseding ADR 0003? | Yes. |
| Q6 | Plain parameterized SQL, no ORM? | "if that makes sense, we can't use ORM" |
| Q7 | Integration tests against the local Supabase Postgres (ADR 0005's stack)? | Yes. |
| Q8 | One transaction per request, committed under 400 and rolled back otherwise? | "sure" |
| Q9 | Keep the fakes and acceptance tests unchanged? | Yes. |
| Q10 | Move `supabase` to `requirements-dev.txt` for the back-door test? | Yes. |
| Q11 | The sub-issue order below? | Yes. |
| Q12 | Leave the frontend's `supabase-js` out of scope? | Yes. |

Before Q12, Alef asked:

> One thing, is it possible to remove supabase library? Even for the process of
> creating an account?

The AI answered that the backend never uses the library for accounts, and that
the frontend could drop `supabase-js` by calling Supabase Auth's REST endpoints
with `fetch`, at the cost of owning cookie handling and refresh-token rotation;
replacing Supabase Auth itself is not needed for Cloudflare.

## 4. Sub-issues of #31

1. #387: Psycopg connection pool and `DATABASE_URL`.
2. Request-scoped transaction (Q8), and the `users` repository on Psycopg.
3. The `picks` repository on Psycopg.
4. The `pools` repository on Psycopg. `create_bet` drops its cleanup by
   deletion; integration tests force a failure partway through `create_bet`
   and through `remove_member` with `picks=delete`, check the rollback, and
   check that a later valid request succeeds.
5. Remove `get_supabase_client`, `SUPABASE_URL` and `SUPABASE_KEY` from the
   backend; move `supabase` to `requirements-dev.txt`; update
   `backend/.env.example`, the Render environment and the setup docs.

Steps 2 to 4 run both clients side by side. Each step adds integration tests
against the local Supabase Postgres for the repository methods it moves.

## 5. Out of scope

- Moving the backend to Cloudflare (Python Workers with Hyperdrive, or Containers), a later ticket.
- Removing `@supabase/supabase-js` from the frontend; a separate ticket only
  if a size or hosting constraint ever demands it.
