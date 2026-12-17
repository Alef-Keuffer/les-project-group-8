-- #419/#420 (US48), ADR 0009: Pick visibility and a nullable reveal time on Pools.
-- Existing Pools keep the default, Picks at the Bet's deadline (the Pool's deadline today).

BEGIN;

ALTER TABLE public.pools
  ADD COLUMN pick_visibility TEXT NOT NULL DEFAULT 'at_bet_deadline'
    CONSTRAINT pools_pick_visibility_check CHECK (
      pick_visibility IN ('always', 'at_bet_deadline', 'at_pool_deadline', 'at_reveal_time')
    ),
  ADD COLUMN reveal_at TIMESTAMPTZ,
  ADD CONSTRAINT pools_reveal_at_matches_visibility CHECK (
    (pick_visibility = 'at_reveal_time' AND reveal_at IS NOT NULL)
    OR (pick_visibility <> 'at_reveal_time' AND reveal_at IS NULL)
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
