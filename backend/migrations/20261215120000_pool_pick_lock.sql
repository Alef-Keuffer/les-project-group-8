-- #408 (US46), ADR 0009: Pool Pick lock time.
-- Nullable: empty means Picks lock at the Pool's deadline, so existing Pools behave as today.

BEGIN;

ALTER TABLE public.pools
  ADD COLUMN lock_at TIMESTAMPTZ,
  ADD CONSTRAINT pools_lock_at_lte_deadline CHECK (lock_at IS NULL OR lock_at <= deadline);

NOTIFY pgrst, 'reload schema';

COMMIT;
