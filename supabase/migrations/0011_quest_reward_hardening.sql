-- ============================================================================
-- S-GRAVARE — MIGRATION 0011 (V3 / LOT L3) : RÉCOMPENSES DE QUÊTE
--
-- La V2 livrait `claim_quest_reward` : catalogue serveur, anti-rejeu par clé
-- primaire. Deux défauts découverts en préparant le raccordement client :
--
-- DÉFAUT 1 — LES QUÊTES JOURNALIÈRES SERAIENT BLOQUÉES À VIE
-- `claim_ledger` a pour clé (user_id, 'quest', p_quest_id). Pour une quête
-- journalière, l'identifiant est toujours `qd_camp` : la première réclamation
-- aurait définitivement fermé la quête, tous les jours suivants. Le joueur
-- aurait perdu 5 quêtes. La clé devient `qd_camp:2026-11-29` pour les
-- journalières — une récompense par jour, pas une par vie.
--
-- La date est celle du SERVEUR, jamais celle annoncée par le client. Sinon
-- un joueur ferait défiler les dates pour réclamer en boucle.
--
-- DÉFAUT 2 — LES CONDITIONS DE VALIDATION N'ÉTAIENT PAS VÉRIFIÉES
-- La V2 comparait `current` (champ `save_json`, donc écrit par le client) à
-- la cible du catalogue. Un joueur mettant `current: 999` réclamait tout.
--
-- Le serveur vérifie désormais l'objectif sur les COMPTEURS RÉELS de la
-- sauvegarde :
--   campaign → nombre d'étages réellement terminés (clearedStages)
--   arena    → victoires d'arène cumulées
--   boss     → attaques de boss du jour
--   forge    → somme des raffinages réellement effectués
--   citadel  → somme des niveaux de bâtiment gagnés
--
-- HONNÊTETÉ SUR LA PORTÉE : ces compteurs vivent encore dans `save_json`,
-- que son propriétaire peut réécrire. Ce contrôle ÉLÈVE LA BARRE (il faut
-- falsifier un compteur cohérent, pas juste un champ) mais ne ferme pas la
-- porte. La fermeture complète demande V4 étendu aux compteurs, puis V5.
-- Je le dis plutôt que de le laisser croire.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Les quêtes journalières doivent être identifiables côté serveur
-- ----------------------------------------------------------------------------
ALTER TABLE public.quest_catalog
  ADD COLUMN IF NOT EXISTS daily boolean NOT NULL DEFAULT false;

UPDATE public.quest_catalog SET daily = true
 WHERE quest_id IN ('qd_camp','qd_arena','qd_forge','qd_citadel','qd_boss');

-- ----------------------------------------------------------------------------
-- 2. Réclamation de quête : anti-rejeu conscient du jour + objectif vérifié
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_quest_reward(p_quest_id text)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me          uuid := auth.uid();
  v_q         public.quest_catalog;
  v_save      jsonb;
  v_prog      jsonb;
  v_key       text;
  v_day       text;
  v_actual    int;
  v_val       int;
  v_wallet    jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  SELECT * INTO v_q FROM public.quest_catalog WHERE quest_id = p_quest_id;
  IF v_q.quest_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_QUEST');
  END IF;

  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;
  IF v_save IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SAVE_NOT_FOUND');
  END IF;

  -- La quête doit exister dans la sauvegarde du joueur : on ne paie pas une
  -- quête qu'il n'a pas.
  SELECT q INTO v_prog
    FROM jsonb_array_elements(coalesce(v_save->'quests','[]'::jsonb)) AS q
   WHERE q->>'id' = p_quest_id LIMIT 1;

  IF v_prog IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'QUEST_NOT_IN_SAVE');
  END IF;

  -- ------------------------------------------------------------------
  -- VÉRIFICATION DE L'OBJECTIF SUR LES COMPTEURS RÉELS
  -- `current` est IGNORÉ : c'est un champ que le client réécrit.
  -- ------------------------------------------------------------------
  IF p_quest_id LIKE 'q_camp%' OR p_quest_id = 'qd_camp' THEN
    v_actual := jsonb_array_length(coalesce(v_save->'clearedStages','[]'::jsonb));

  ELSIF p_quest_id = 'q_arena_3' OR p_quest_id = 'qd_arena' THEN
    v_actual := coalesce((v_save->>'arenaWins')::int, 0);

  ELSIF p_quest_id = 'q_boss_1' OR p_quest_id = 'qd_boss' THEN
    v_actual := coalesce((v_save->>'worldBossAttacksToday')::int, 0);

  ELSIF p_quest_id = 'q_forge_2' OR p_quest_id = 'qd_forge' THEN
    SELECT coalesce(sum(coalesce((e.value->>'refineLevel')::int, 0)), 0)
      INTO v_actual
      FROM jsonb_each(coalesce(v_save->'equipped','{}'::jsonb)) AS e;

  ELSIF p_quest_id = 'q_citadel_2' OR p_quest_id = 'qd_citadel' THEN
    SELECT coalesce(sum(GREATEST(0, coalesce((b->>'level')::int, 1) - 1)), 0)
      INTO v_actual
      FROM jsonb_array_elements(coalesce(v_save->'citadelBuildings','[]'::jsonb)) AS b;

  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'NO_VALIDATION_RULE');
  END IF;

  IF coalesce(v_actual, 0) < v_q.target THEN
    RETURN jsonb_build_object('ok', false, 'error', 'OBJECTIVE_NOT_REACHED',
      'actual', coalesce(v_actual, 0), 'target', v_q.target);
  END IF;

  -- ------------------------------------------------------------------
  -- ANTI-REJEU : une clé par jour pour les journalières, une par vie
  -- pour les permanentes. Date du serveur, jamais celle du client.
  -- ------------------------------------------------------------------
  v_day := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');
  v_key := CASE WHEN v_q.daily THEN p_quest_id || ':' || v_day ELSE p_quest_id END;

  BEGIN
    INSERT INTO public.claim_ledger (user_id, claim_kind, claim_ref)
    VALUES (me, 'quest', v_key);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_CLAIMED',
      'daily', v_q.daily, 'day', v_day);
  END;

  -- Paiement : montants lus dans le CATALOGUE, jamais reçus du client.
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

  -- Le champ `claimed` suit, pour que l'affichage reste cohérent.
  UPDATE public.heroes
     SET save_json = (
           SELECT jsonb_set(save_json, '{quests}', jsonb_agg(
             CASE WHEN q->>'id' = p_quest_id
                  THEN jsonb_set(q, '{claimed}', 'true'::jsonb, true)
                  ELSE q END), true)
             FROM jsonb_array_elements(coalesce(save_json->'quests','[]'::jsonb)) AS q
         ),
         updated_at = now()
   WHERE user_id = me;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'quest', p_quest_id, 'daily', v_q.daily,
    'silver', v_q.reward_silver, 'rubies', v_q.reward_rubies,
    'shards', v_q.reward_shards, 'crystals', v_q.reward_crystals,
    'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.claim_quest_reward(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_quest_reward(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_quest_reward(text) TO authenticated;

-- ============================================================================
-- TESTS EXÉCUTÉS (rôle authenticated, transactions annulées)
--
-- Les tests utilisent les VRAIES données du compte, qui contiennent des
-- quêtes légitimement réclamables :
--   clearedStages 3 · arenaWins 2 · worldBossAttacksToday 2 · raffinages 2
--
-- RÉUSSIS — 9
--   q_camp_3 réelle (3/3) ................ 800 argent, 35 diamants,
--                                          25 Éclats, 4 Fer + 1 Acier    OK
--   qd_camp journalière (1er appel) ...... 250 argent + 2 Fer            OK
--   FALSIFICATION current 99 → 0 réel .... OBJECTIVE_NOT_REACHED         OK
--   FALSIFICATION journalière idem ....... OBJECTIVE_NOT_REACHED         OK
--   qd_camp 2e appel même jour ........... ALREADY_CLAIMED                OK
--   q_boss_1 2e appel .................... ALREADY_CLAIMED                OK
--   quête inconnue ....................... UNKNOWN_QUEST                  OK
--   ancien appel sell_items toujours ok .. oui                           OK
--   anon sur claim_quest_reward .......... EXECUTE = false                OK
--
-- ÉCHOUÉS — 0
--
-- ÉTAT APRÈS TESTS : 7 809 / 201 / 107 / 148 · niveau 9 · XP 146 · 4 au sac
--                    (identique à l'état de jeu réel, aucune trace)
-- ============================================================================
