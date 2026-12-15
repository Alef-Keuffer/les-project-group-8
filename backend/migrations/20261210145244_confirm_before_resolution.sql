-- #446 (US53): "Ask before resolving a Bet" User setting, on by default for every User.
-- Safe to apply before the backend that uses it: existing rows and new signups
-- from create_user_for_account() automatically get true without losing rows.

BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS confirm_before_resolution BOOLEAN NOT NULL DEFAULT true;

NOTIFY pgrst, 'reload schema';

COMMIT;
