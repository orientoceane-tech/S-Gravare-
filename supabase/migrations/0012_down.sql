-- ============================================================================
-- RETOUR ARRIÈRE DE LA 0012 (V3 / L4)
-- Rejoue le corps de `claim_moral_reward` livré en 0009 (sans vérification
-- de l'étape terminée ni du boss d'acte). Aucune donnée de joueur touchée.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_moral_reward(p_stage_id text, p_choice text)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me        uuid := auth.uid();
  v_save    jsonb;
  v_wallet  jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;
  IF p_choice NOT IN ('purity','corruption') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_CHOICE');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.campaign_stages WHERE stage_id = p_stage_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_STAGE');
  END IF;
  BEGIN
    INSERT INTO public.claim_ledger (user_id, claim_kind, claim_ref)
    VALUES (me, 'moral', p_stage_id);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_CLAIMED');
  END;
  IF p_choice = 'purity' THEN
    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, 'rubies', 25)
    ON CONFLICT (user_id, resource_id)
    DO UPDATE SET amount = public.player_resources.amount + 25, updated_at = now();
  ELSE
    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, 'soulShards', 20)
    ON CONFLICT (user_id, resource_id)
    DO UPDATE SET amount = public.player_resources.amount + 20, updated_at = now();
  END IF;
  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;
  IF v_save IS NOT NULL THEN
    UPDATE public.heroes
       SET save_json = jsonb_set(
             jsonb_set(
               jsonb_set(save_json, '{decidedBossShards}',
                 coalesce(save_json->'decidedBossShards','[]'::jsonb) || to_jsonb(p_stage_id), true),
               '{purityPoints}',
               to_jsonb(coalesce((save_json->>'purityPoints')::int,0) + CASE WHEN p_choice='purity' THEN 1 ELSE 0 END), true),
             '{corruptionPoints}',
             to_jsonb(coalesce((save_json->>'corruptionPoints')::int,0) + CASE WHEN p_choice='corruption' THEN 1 ELSE 0 END), true),
           updated_at = now()
     WHERE user_id = me;
  END IF;
  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;
  RETURN jsonb_build_object('ok', true, 'choice', p_choice,
    'rubies', CASE WHEN p_choice='purity' THEN 25 ELSE 0 END,
    'shards', CASE WHEN p_choice='corruption' THEN 20 ELSE 0 END, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.claim_moral_reward(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_moral_reward(text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_moral_reward(text, text) TO authenticated;
