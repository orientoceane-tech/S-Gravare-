-- ============================================================================
-- RETOUR ARRIÈRE DE LA 0011 (V3 / L3)
--
-- Rejoue le corps de `claim_quest_reward` livré en 0009 (sans la
-- vérification d'objectif sur les compteurs réels, sans la clé journalière).
-- La colonne `quest_catalog.daily` est CONSERVÉE : inoffensive, et la
-- retirer effacerait une information de catalogue.
-- Aucune donnée de joueur touchée.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_quest_reward(p_quest_id text)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me        uuid := auth.uid();
  v_q       public.quest_catalog;
  v_save    jsonb;
  v_prog    jsonb;
  v_current int;
  v_key     text;
  v_val     int;
  v_wallet  jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  SELECT * INTO v_q FROM public.quest_catalog WHERE quest_id = p_quest_id;
  IF v_q.quest_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_QUEST');
  END IF;

  BEGIN
    INSERT INTO public.claim_ledger (user_id, claim_kind, claim_ref)
    VALUES (me, 'quest', p_quest_id);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_CLAIMED');
  END;

  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;
  IF v_save IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SAVE_NOT_FOUND');
  END IF;

  SELECT q INTO v_prog
    FROM jsonb_array_elements(coalesce(v_save->'quests','[]'::jsonb)) AS q
   WHERE q->>'id' = p_quest_id LIMIT 1;

  IF v_prog IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'QUEST_NOT_IN_SAVE');
  END IF;

  v_current := coalesce((v_prog->>'current')::int, 0);
  IF v_current < v_q.target THEN
    RETURN jsonb_build_object('ok', false, 'error', 'OBJECTIVE_NOT_REACHED');
  END IF;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me, 'silver', v_q.reward_silver), (me, 'rubies', v_q.reward_rubies),
         (me, 'soulShards', v_q.reward_shards)
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();

  FOR v_key, v_val IN SELECT key, (value)::text::int FROM jsonb_each(v_q.reward_crystals)
  LOOP
    CONTINUE WHEN v_val IS NULL OR v_val <= 0;
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.crystal_catalog WHERE crystal_id = v_key);
    INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
    VALUES (me, v_key, v_val)
    ON CONFLICT (user_id, crystal_id)
    DO UPDATE SET quantity = public.crystal_wallets.quantity + EXCLUDED.quantity, updated_at = now();
  END LOOP;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'quest', p_quest_id,
    'silver', v_q.reward_silver, 'rubies', v_q.reward_rubies,
    'shards', v_q.reward_shards, 'crystals', v_q.reward_crystals, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.claim_quest_reward(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_quest_reward(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_quest_reward(text) TO authenticated;
