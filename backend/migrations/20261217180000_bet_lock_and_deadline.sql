-- #414 (US47), ADR 0009 and ADR 0016: a Bet's own Pick lock and deadline.
-- Nullable: empty means the Bet follows its Pool's times, so existing Bets behave as today (AC 47.9).
-- Stored as the Creator set them; "no later than the Pool's deadline" is checked when they are saved,
-- not here, because a Bet's times are clamped by its Pool's when read and never rewritten.

BEGIN;

ALTER TABLE public.bets
  ADD COLUMN lock_at TIMESTAMPTZ,
  ADD COLUMN deadline TIMESTAMPTZ,
  ADD CONSTRAINT bets_lock_at_lte_deadline CHECK (lock_at IS NULL OR deadline IS NULL OR lock_at <= deadline);

NOTIFY pgrst, 'reload schema';

COMMIT;
