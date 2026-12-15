-- Run with psql -v ON_ERROR_STOP=1 against a migrated test DB with a User.
BEGIN;
DO $$
DECLARE
  creator uuid := (SELECT id FROM public.users LIMIT 1);
  pool uuid;
  bet uuid;
  original uuid;
  result jsonb;
BEGIN
  INSERT INTO public.pools (name, deadline, creator_id, decider_id)
    VALUES ('Edit test', now() + interval '1 day', creator, creator) RETURNING id INTO pool;
  INSERT INTO public.bets (pool_id, statement) VALUES (pool, 'Original') RETURNING id INTO bet;
  SELECT saved INTO STRICT result FROM public.update_bet(pool, bet, now(), '{"options":["A","B"]}');
  SELECT id INTO STRICT original FROM public.outcomes WHERE bet_id = bet AND position = 0;

  -- A failed insert must roll back the delete, preserving both original IDs.
  BEGIN
    PERFORM public.update_bet(pool, bet, now(), '{"options":["C",null]}');
    RAISE EXCEPTION 'expected a null label violation';
  EXCEPTION WHEN not_null_violation THEN NULL;
  END;
  ASSERT (SELECT jsonb_agg(o ORDER BY position) FROM public.outcomes o WHERE bet_id = bet)
       = (SELECT jsonb_agg(item ORDER BY item->>'position') FROM jsonb_array_elements(result->'outcomes') item);

  INSERT INTO public.picks (bet_id, outcome_id, user_id) VALUES (bet, original, creator);
  ASSERT NOT EXISTS (SELECT FROM public.update_bet(pool, bet, now(), '{"options":["C","D"]}'));
  ASSERT EXISTS (SELECT FROM public.picks WHERE outcome_id = original);
  ASSERT EXISTS (SELECT FROM public.update_bet(pool, bet, now(), '{"statement":"Edited"}'));

  UPDATE public.pools SET deadline = now() WHERE id = pool;
  ASSERT NOT EXISTS (SELECT FROM public.update_bet(pool, bet, now() - interval '1 hour', '{"statement":"Late"}'));
  ASSERT (SELECT statement FROM public.bets WHERE id = bet) = 'Edited';
END;
$$;
ROLLBACK;
