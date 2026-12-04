-- ============================================================================
-- S-GRAVARE — MIGRATION 0010 (V3 / LOT L1) : CORRECTION DE LA VENTE EN LOT
--
-- DÉFAUT CORRIGÉ
-- La V2 annonçait couvrir `handleSellAllCommonRare`, mais `sell_items` ne
-- créditait QUE l'argent. Or ce handler crédite aussi 2 Éclats d'Âme par
-- objet recyclé (`sellable.length * 2`, src/App.tsx:1156).
--
-- Sans ce correctif, brancher L1 aurait silencieusement supprimé les Éclats
-- de la vente en lot : une fonctionnalité aurait perdu de sa valeur sans
-- qu'aucune erreur ne soit levée.
--
-- POINT DE SÉCURITÉ IMPORTANT
-- Le nombre d'Éclats par objet n'est PAS un paramètre fourni par le client.
-- Un client qui enverrait « 1000 Éclats par objet » se créditerait une
-- fortune. Le client indique seulement LEQUEL des deux gestes il fait
-- ('single' ou 'bulk'), et le SERVEUR applique sa propre règle :
--   • lot   : 2 Éclats par objet, et uniquement des objets blancs ou verts
--   • unité : aucun Éclat
--
-- COMPATIBILITÉ
-- Le second paramètre a une valeur par défaut : `sell_items('[ids]')`
-- continue de fonctionner à l'identique (mode « unité »).
-- Aucune table modifiée, aucune ligne supprimée.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sell_items(
  p_items jsonb,
  p_mode  text DEFAULT 'single'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me          uuid := auth.uid();
  v_ids       text[];
  v_id        text;
  v_save      jsonb;
  v_inv       jsonb;
  v_equip     jsonb;
  v_total     bigint := 0;
  v_shards    bigint := 0;
  v_per_item  int := 0;
  v_count     int := 0;
  v_item      jsonb;
  v_sell      bigint;
  v_kept      jsonb;
  v_wallet    jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_mode NOT IN ('single','bulk') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_MODE');
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_ITEMS');
  END IF;

  IF jsonb_array_length(p_items) > 200 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOO_MANY_ITEMS');
  END IF;

  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;
  IF v_save IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SAVE_NOT_FOUND');
  END IF;

  v_inv   := coalesce(v_save->'inventory', '[]'::jsonb);
  v_equip := coalesce(v_save->'equipped',  '{}'::jsonb);

  SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;

  -- Aucun objet équipé n'est vendu, et rien n'est déséquipé automatiquement.
  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    JOIN jsonb_each(v_equip) AS e ON e.value->>'id' = wanted.id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ITEM_EQUIPPED');
  END IF;

  -- Tous les objets doivent exister au sac.
  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_inv) AS it WHERE it->>'id' = wanted.id
    )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ITEM_NOT_FOUND');
  END IF;

  -- Mode « lot » : le serveur vérifie lui-même que TOUT est blanc ou vert.
  -- Il ne croit pas le client sur la composition de sa sélection.
  IF p_mode = 'bulk' THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_inv) AS it
       WHERE it->>'id' = ANY (v_ids)
         AND coalesce(it->>'rarity','') NOT IN ('white','green')
    ) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NOT_RECYCLABLE');
    END IF;
    v_per_item := 2;   -- règle du jeu, appliquée par le serveur
  END IF;

  -- Prix lu sur l'OBJET RÉEL, jamais sur un montant envoyé.
  FOR v_id IN SELECT unnest(v_ids)
  LOOP
    SELECT it INTO v_item FROM jsonb_array_elements(v_inv) AS it
     WHERE it->>'id' = v_id LIMIT 1;
    v_sell := GREATEST(0, coalesce((v_item->>'sellValue')::bigint, 0));
    v_total := v_total + v_sell;
    v_count := v_count + 1;
  END LOOP;

  IF v_total > (SELECT max_amount FROM public.resource_sources WHERE source_id = 'salvage') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SALE_TOO_LARGE',
      'max', (SELECT max_amount FROM public.resource_sources WHERE source_id = 'salvage'));
  END IF;

  v_shards := v_count::bigint * v_per_item;

  -- Retrait réel des objets du sac.
  SELECT coalesce(jsonb_agg(it), '[]'::jsonb) INTO v_kept
    FROM jsonb_array_elements(v_inv) AS it
   WHERE NOT (it->>'id' = ANY (v_ids));

  UPDATE public.heroes
     SET save_json = jsonb_set(save_json, '{inventory}', v_kept, true),
         updated_at = now()
   WHERE user_id = me;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me, 'silver', v_total)
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();

  IF v_shards > 0 THEN
    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, 'soulShards', v_shards)
    ON CONFLICT (user_id, resource_id)
    DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();
  END IF;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'mode', p_mode, 'sold', v_count,
    'silver', v_total, 'shards', v_shards, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items(jsonb, text) TO authenticated;

-- L'ancienne signature à un argument est remplacée par celle-ci (le second
-- paramètre a une valeur par défaut : l'appel `sell_items('[ids]')` continue
-- de fonctionner). On la retire pour éviter deux surcharges ambiguës.
DROP FUNCTION IF EXISTS public.sell_items(jsonb);

-- ============================================================================
-- TESTS EXÉCUTÉS (rôle authenticated, transactions annulées)
--
-- T21  lot de 3 objets blancs/verts (45+130+25) ... 200 argent, 6 Éclats  OK
--      → exactement `sellable.length * 2`, la règle du client (App.tsx:1156)
-- REFUS lot contenant un objet violet ................ NOT_RECYCLABLE     OK
-- REFUS mode inconnu ................................. BAD_MODE           OK
-- UNITAIRE d'un objet violet ......................... 900 argent, 0 Éclat OK
--      (un objet violet reste vendable à l'unité, comme avant)
-- ANCIEN appel `sell_items('[ids]')` sans mode ....... fonctionne         OK
--      (défaut 'single', compatibilité conservée)
--
-- ÉTAT APRÈS TESTS : compte inchangé (5 524 / 128 / 111 / 148), sac à 0.
-- ============================================================================
