# Grilling session: deterministic timestamps in PR screenshot diffs

- **Date:** 2026-12-08.
- **Who:** Alef Keuffer, with T3 Code (Antigravity, Gemini 4 Neon (Medium))
  running the `grilling` skill from Matt Pocock's
  [Skills For Real Engineers](https://github.com/mattpocock/skills).
- **Result:** pinned `memberships.created_at` for pending Join requests in
  [`frontend/e2e/pool.ts`](../../../../frontend/e2e/pool.ts) and
  [`frontend/e2e/screens.showcase.ts`](../../../../frontend/e2e/screens.showcase.ts).
- **Summary:** see the
  [raw AI-log entry](../../../iterations/4/ai-log/2026-12-08-0821Z-screenshot-time-diffs.md).

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and recommended answer.

## 1. How it started

> On some PRs, for example PR #486, we're getting screenshot diffs because of
> the time. I think that's not desirable

## 2. Facts the AI looked up

- In [PR #486](https://github.com/MESW-LES-2627/les-project-group-8/pull/486),
  `members` and `members-mobile` showed diffs in the `screenshots.yml` comment.
- [`frontend/e2e/screens.showcase.ts`](../../../../frontend/e2e/screens.showcase.ts)
  calls `page.clock.setFixedTime(new Date('2026-06-01T12:00:00Z'))`, which only
  freezes the browser's JS clock. Postgres still stamps
  `memberships.created_at` with `DEFAULT now()` when `askAs` clicks **Request to
  join**.
- [`frontend/src/lib/components/JoinRequests.svelte`](../../../../frontend/src/lib/components/JoinRequests.svelte)
  renders `Asked <LocalTime iso={request.created_at} />` at minute granularity.
  Because [`.github/workflows/screenshots.yml`](../../../../.github/workflows/screenshots.yml)
  captures the base commit and then the PR commit ~1–2 minutes later,
  `members.png` and `members-mobile.png` diff whenever the minute ticks over.
- `JoinRequests.svelte` is the only component rendering a server-generated
  timestamp (`created_at`). `PoolCard` renders `formatTimeLeft(pool.deadline)`
  (already covered by `page.clock.setFixedTime`), and `pool.deadline` is already
  pinned in [`frontend/e2e/pool.ts`](../../../../frontend/e2e/pool.ts).
- `screenshots.yml` copies the PR's `frontend/e2e/` into the base worktree, so a
  fix inside `frontend/e2e/` applies to both base and PR runs immediately.
- `pools` (`ORDER BY created_at DESC`) and `bets` / `picks` (`created_at, id`)
  rely on `created_at` for display order while their IDs are random UUIDs.
  Because `screens.showcase.ts` creates `Weekend derby` and `Cup final`
  sequentially through the UI, `pools` order is already deterministic; blindly
  overwriting all `created_at` columns to one constant would break it.

## 3. Round 1

| # | Decision | Recommended | Answer |
| :- | :- | :- | :- |
| Q1 | Mechanism for deterministic timestamps | A: pin server-generated timestamps in `frontend/e2e/` via the existing local Supabase client (rather than freezing the backend/DB clock or masking in Playwright) | A |
| Q2 | Scope (`stories.story.ts`) | Leave `stories.story.ts` unchanged; scope to `*.showcase.ts` only | Yes |
| Q3 | Session output | Write the grilling record in `docs/assets/iterations/4/` and implement the fix directly (with AI-log entry) | Yes |

Alef's answer:

> Q1 A. Q2 yes. Q3 yes

## 4. Round 2

| # | Decision | Recommended | Answer |
| :- | :- | :- | :- |
| Q4 | Which rows to pin and to what timestamp | Pin only pending Join requests' `memberships.created_at` to `2026-06-01T11:30:00Z` via a helper in `pool.ts` called inside `askAs` (accepting an optional timestamp parameter), leaving `pools`/`bets`/`picks` `created_at` untouched | Yes |
| Q5 | Docs scope | Leave `GLOSSARY.md`, `docs/adr/`, and `docs/pipeline.md` untouched; add only the grilling record, a brief comment in `screens.showcase.ts`, and the raw AI-log entry | Yes |
| Q6 | Branch base and PR | Rebase `fix/screenshot-time-diffs` onto `origin/staging`, commit, push, and open a PR targeting `staging` | Yes |

Alef's answer:

> Are we going to choose a deterministic choice to order pools?
>
> Q4 yes. Q5 yes. Q6 yes

The AI confirmed that Pools are already ordered deterministically in
`screens.showcase.ts`: `Weekend derby` is created before `Cup final` in separate
UI submissions, so `Cup final` always has a strictly later `created_at` and
sorts first under `ORDER BY created_at DESC`.

## 5. The plan

1. Add `pinJoinRequestTime(path, userName, createdAt = '2026-06-01T11:30:00Z')`
   to [`frontend/e2e/pool.ts`](../../../../frontend/e2e/pool.ts), mirroring
   `closePool()`.
2. Call `pinJoinRequestTime` inside `askAs` in
   [`frontend/e2e/screens.showcase.ts`](../../../../frontend/e2e/screens.showcase.ts)
   (inside the existing `if (await ask.count())` guard so older bases stay
   compatible), and note in the header comment that server-generated timestamps
   rendered in the UI must be pinned via `db`.
3. Rebase onto `origin/staging`, verify locally, and open a PR into `staging`.

Rejected:

- Freezing the backend/DB clock in E2E: touches production writes, interacts
  with deadline validation, and wouldn't fix the base run until merged.
- Playwright `mask`: hides real layout/typography regressions on the timestamp.
- Bulk-pinning `created_at` across all tables to one constant: would break
  deterministic ordering of Pools, Bets, and Picks.

No glossary entries. No ADR: test-tooling change, easy to reverse, does not
touch the domain.
