-- ============================================================================
-- S-GRAVARE — ROLLBACK DE LA MIGRATION 0014
--
-- Restaure le corps EXACT de `sell_items` tel qu'il était après 0010 :
-- la ligne `array_agg(value)` sans `DISTINCT`.
--
-- Aucune table modifiée. Aucune donnée touchée. Aucune signature changée.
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

  -- Corps de 0010 : SANS DISTINCT (comportement antérieur restauré).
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
