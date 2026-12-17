# Data models

## Summary

A Pool holds Bets. A Bet holds 2–10 ordered Outcomes, or takes a free-text answer when it is open-ended. A Pick is one User's answer to one Bet, and a second answer replaces the first. The SQL migrations are the reference for tables and constraints. Flask is the only door to these tables: row-level security is on with no policies, and Flask's secret key bypasses it ([ADR 0003](adr/0003-flask-is-the-only-door-to-app-tables.md)).

## Migrations

- See [`001_init.sql`](../backend/migrations/001_init.sql),
  [`002_create_pool_fn.sql`](../backend/migrations/002_create_pool_fn.sql)
  (an unused alternative),
  [`003_enable_rls.sql`](../backend/migrations/003_enable_rls.sql),
  [`003a_create_user_on_signup.sql`](../backend/migrations/003a_create_user_on_signup.sql),
  [`003b_remove_guest_user.sql`](../backend/migrations/003b_remove_guest_user.sql),
  [`004_multiple_choice.sql`](../backend/migrations/004_multiple_choice.sql),
  [`20261104210948_pool_contains_bets.sql`](../backend/migrations/20261104210948_pool_contains_bets.sql),
  [`20261125120000_open_ended_bets.sql`](../backend/migrations/20261125120000_open_ended_bets.sql)
  and [`20261201141000_resolve_open_ended_bets.sql`](../backend/migrations/20261201141000_resolve_open_ended_bets.sql).
- [Supabase Project (if you have permissions)](https://supabase.com/dashboard/project/xtaralttpdpluhkffryk)

The SQL migrations are the reference for tables and constraints. The service
sets `decider_id = creator_id`; this is not a database default.

## Pools and Bets (issue #29)

See [ADR 0004](adr/0004-pools-contain-bets.md) for the design decisions.

- `pools` holds the name, description, creator, decider, creation date and shared
  deadline. A new Pool has no Bets; only its creator can add them before the deadline.
- `bets.pool_id` links each Bet to its Pool. `bets` holds the statement,
  presentation (`radio` by default, or `dropdown`) and optional winning Outcome.
- `outcomes.bet_id` links each option to its Bet.
- `outcomes.position` stores the authored order, starting at 0. The repository
  sorts by it so clients receive options in the order the organizer entered them.
- A Bet has between 2 and 10 options. Uniqueness and non-empty labels are
  enforced by `pools/service.py`; the frontend mirrors the same rules.
- `picks` stores one answer per `(bet_id, user_id)`. A second submission
  replaces the row (`UNIQUE (bet_id, user_id)`), so changing a Pick never
  duplicates it. The participant is the logged-in User from the access token; the
  API refuses a `user_id` in the body. The service refuses picks once the deadline
  has passed or that Bet already has a winner.
- Composite foreign keys ensure a Pick and a winning Outcome refer to an
  Outcome of the same Bet. Deleting a Pool cascades to its Bets, Outcomes and Picks.

Row-level security is enabled without policies on `users`, `pools`, `bets`,
`outcomes` and `picks` by migrations 003 and #29. Flask connects with the secret
key, which bypasses RLS (ADR 0003); the frontend never accesses these tables directly.

The #29 migration creates one Bet per existing Pool, reusing the old Pool ID.
It preserves Pool URLs, Outcome/Pick IDs, option order, presentation and winners.
Applied to the shared database and verified on staging on 2026-11-05.
No Round table is introduced.

## Open-ended Bets (issues #179 and #180)

- `20261125120000_open_ended_bets.sql` (#179, US28) adds `bets.answer_type`
  (`'choice'` by default, or `'text'`), keeping `presentation` a choice-only
  concern. On `picks`, `outcome_id` becomes nullable and `answer_text` is added,
  with check constraints ensuring each Pick stores either an `outcome_id` or an
  `answer_text` (never both) and that `answer_text` is 1–500 characters with no
  leading or trailing whitespace.
- `20261201141000_resolve_open_ended_bets.sql` (#180, US33) adds
  `bets.text_judgements` (`JSONB`) and a stored generated column `bets.resolved`
  (`winning_outcome_id IS NOT NULL OR text_judgements IS NOT NULL`), with a
  check constraint ensuring choice Bets keep `text_judgements` null and text
  Bets keep `winning_outcome_id` null with `text_judgements` either null or a
  JSON object.
