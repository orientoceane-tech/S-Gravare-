-- ============================================================================
-- S-GRAVARE — MIGRATION 0012 (V3 / LOT L4) : CHOIX MORAL
--
-- La V2 livrait `claim_moral_reward` avec une vérification faible : l'étape
-- devait exister au catalogue, et c'est tout. Un joueur pouvait donc prendre
-- la récompense du choix moral de N'IMPORTE QUELLE étape, sans l'avoir
-- terminée. Pire, il pouvait la prendre sur une étape qu'il n'avait jamais
-- jouée.
--
-- DEUX CONTRÔLES AJOUTÉS
--
-- 1. L'ÉTAPE DOIT ÊTRE UN BOSS D'ACTE RÉELLEMENT TERMINÉ
--    Le choix moral n'apparaît, côté client, qu'après la victoire sur un
--    boss d'acte (App.tsx:717 — `isActBoss` + étape absente de
--    `decidedBossShards`). Le serveur applique la même règle : l'étape doit
--    figurer dans `clearedStages`, et doit être l'une des 5 étapes à boss
--    du contenu (c1_s3, c2_s3, c3_s3, c4_s3, c5_s3).
--
-- 2. LE CHOIX DOIT ÊTRE COHÉRENT AVEC LA SAUVEGARDE
--    Si `decidedBossShards` contient déjà l'étape, un choix a déjà été
--    exprimé côté client. Le serveur refuse avant même le registre, pour
--    donner un message clair (`ALREADY_DECIDED`).
--
-- La protection réelle reste `claim_ledger` : une récompense par étape et
-- par joueur, à vie. Le choix moral fait partie du bloc de puissance
-- (points de pureté et de corruption) : il ne doit pas pouvoir être farmé.
--
-- HONNÊTETÉ SUR LA PORTÉE : `clearedStages` et `decidedBossShards` vivent
-- dans `save_json`, réécrivable par son propriétaire. Ce contrôle empêche
-- le vol de récompense sur une étape jamais jouée ; il ne résiste pas à un
-- joueur qui falsifie aussi `clearedStages`. Fermeture complète en V4/V5.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_moral_reward(
  p_stage_id text,
  p_choice   text
)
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

  -- Le choix moral n'existe que sur les boss d'acte du contenu.
  IF p_stage_id NOT IN ('c1_s3','c2_s3','c3_s3','c4_s3','c5_s3') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_A_BOSS_STAGE');
  END IF;

  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;
  IF v_save IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SAVE_NOT_FOUND');
  END IF;

  -- L'étape doit avoir été réellement terminée.
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(
      coalesce(v_save->'clearedStages','[]'::jsonb)
    ) AS s WHERE s = p_stage_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'STAGE_NOT_CLEARED');
  END IF;

  -- Un choix déjà exprimé dans la sauvegarde : refus explicite.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(
      coalesce(v_save->'decidedBossShards','[]'::jsonb)
    ) AS d WHERE d = p_stage_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_DECIDED');
  END IF;

  -- Anti-rejeu définitif : une étape, une récompense, à vie.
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

  -- Alignement reflété dans la sauvegarde (bloc de puissance, pas de devise).
  UPDATE public.heroes
     SET save_json = jsonb_set(
           jsonb_set(
             jsonb_set(save_json, '{decidedBossShards}',
               coalesce(save_json->'decidedBossShards','[]'::jsonb) || to_jsonb(p_stage_id), true),
             '{purityPoints}',
             to_jsonb(coalesce((save_json->>'purityPoints')::int,0)
                      + CASE WHEN p_choice='purity' THEN 1 ELSE 0 END), true),
           '{corruptionPoints}',
           to_jsonb(coalesce((save_json->>'corruptionPoints')::int,0)
                    + CASE WHEN p_choice='corruption' THEN 1 ELSE 0 END), true),
         updated_at = now()
   WHERE user_id = me;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'choice', p_choice, 'stage', p_stage_id,
    'rubies', CASE WHEN p_choice='purity'     THEN 25 ELSE 0 END,
    'shards', CASE WHEN p_choice='corruption' THEN 20 ELSE 0 END,
    'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.claim_moral_reward(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_moral_reward(text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_moral_reward(text, text) TO authenticated;

-- ============================================================================
-- TESTS EXÉCUTÉS (rôle authenticated, transactions annulées)
--
-- Données réelles utilisées : clearedStages = [c1_s1, c1_s2, c1_s3],
-- decidedBossShards = [], purityPoints = 0, corruptionPoints = 0.
--
-- RÉUSSIS — 8
--   c1_s3 terminé + choix pureté ......... +25 diamants               OK
--   c2_s3 non terminé .................... STAGE_NOT_CLEARED          OK
--   c1_s1 (pas un boss) .................. NOT_A_BOSS_STAGE           OK
--   choix « neutre » ..................... BAD_CHOICE                 OK
--   étape inexistante .................... UNKNOWN_STAGE              OK
--   c1_s3 rejoué, autre choix ............ ALREADY_DECIDED            OK
--   c1_s3 rejoué, même choix ............. ALREADY_DECIDED            OK
--   joueur écrivant claim_ledger ......... 42501 permission denied    OK
--        (le registre est inviolable même par son propriétaire)
--
-- ÉCHOUÉS — 0
--
-- ÉTAT APRÈS TESTS : aucune trace, transactions annulées.
-- ============================================================================
