-- US50: one conditional write, including any replacement of Outcomes.
BEGIN;

CREATE FUNCTION public.update_bet(p_pool_id uuid, p_bet_id uuid, p_now timestamptz, p_changes jsonb)
RETURNS TABLE (saved jsonb)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  closes_at timestamptz;
BEGIN
  -- Keep closePicking from moving the deadline during the edit.
  SELECT deadline INTO closes_at FROM public.pools WHERE id = p_pool_id FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;

  -- A Pick's bet_id foreign key takes KEY SHARE. Wait for in-flight Picks
  -- before reading them, and block new ones until the edit commits.
  PERFORM 1 FROM public.bets
    WHERE id = p_bet_id AND pool_id = p_pool_id AND NOT resolved FOR UPDATE;
  IF NOT FOUND OR closes_at <= greatest(p_now, clock_timestamp()) THEN RETURN; END IF;

  IF p_changes ?| ARRAY['answer_type', 'options'] AND
     EXISTS (SELECT 1 FROM public.picks WHERE bet_id = p_bet_id) THEN
    RETURN;
  END IF;

  IF p_changes ? 'options' THEN
    DELETE FROM public.outcomes WHERE bet_id = p_bet_id;
    INSERT INTO public.outcomes (bet_id, label, position)
      SELECT p_bet_id, label, ordinal - 1
      FROM jsonb_array_elements_text(p_changes->'options') WITH ORDINALITY AS options(label, ordinal);
  END IF;

  UPDATE public.bets SET
    statement = coalesce(p_changes->>'statement', statement),
    answer_type = coalesce(p_changes->>'answer_type', answer_type),
    presentation = coalesce(p_changes->>'presentation', presentation)
  WHERE id = p_bet_id;

  RETURN QUERY SELECT to_jsonb(b) || jsonb_build_object('outcomes',
    (SELECT jsonb_agg(o) FROM public.outcomes o WHERE o.bet_id = b.id))
    FROM public.bets b WHERE b.id = p_bet_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_bet FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_bet TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
