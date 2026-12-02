-- ============================================================================
-- S-GRAVARE — RETOUR ARRIÈRE DE LA MIGRATION 0008 (V1)
--
-- À n'exécuter QUE si la V1 doit être annulée.
--
-- ATTENTION — CE QUE CE FICHIER NE PEUT PAS ANNULER :
--   • Les démantèlements enregistrés dans `dismantled_items` après la V1
--     restent : les cristaux ont été crédités pour de bon. Les annuler
--     créerait un déséquilibre inverse (objets démantelés mais cristaux
--     retirés). On les CONSERVE.
--   • Les cristaux crédités par `claim_initial_crystals` restent également.
--   • Aucun solde de joueur n'est modifié par ce fichier.
--
-- CE QUE CE FICHIER FAIT : rouvre les anciennes signatures pour que le client
-- actuel continue de fonctionner si la V1 était recalée. Il ne faut PAS le
-- lancer « pour voir » : il rétablit les failles A1, B1 et B2.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Restitution de `apply_resource_op` sans source (signature 3 arguments)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_resource_op(
  p_resource TEXT,
  p_amount   BIGINT,
  p_op       TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  me       UUID := auth.uid();
  v_wallet JSONB;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_resource IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.resource_catalog WHERE resource_id = p_resource
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_RESOURCE');
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT');
  END IF;

  IF p_op = 'spend' THEN
    UPDATE public.player_resources
       SET amount = amount - p_amount, updated_at = NOW()
     WHERE user_id = me AND resource_id = p_resource AND amount >= p_amount;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NOT_ENOUGH');
    END IF;
  ELSIF p_op = 'grant' THEN
    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, p_resource, 0)
    ON CONFLICT (user_id, resource_id) DO NOTHING;
    UPDATE public.player_resources
       SET amount = amount + p_amount, updated_at = NOW()
     WHERE user_id = me AND resource_id = p_resource;
  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_OP');
  END IF;

  SELECT COALESCE(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;
  RETURN jsonb_build_object('ok', true, 'wallet', v_wallet);
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT) TO authenticated;

DROP FUNCTION IF EXISTS public.apply_resource_op(TEXT, BIGINT, TEXT, TEXT);

-- ----------------------------------------------------------------------------
-- 2. Restitution de `grant_combat_rewards` (telle qu'en migration 0006)
-- ----------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.grant_combat_rewards(INT, BIGINT, INT, INT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. `apply_crystal_op` : la version 0004 est restaurée telle quelle.
--    Le détail du corps est repris de supabase/migrations/0004_crystal_wallet_authority.sql
--    (section 3) pour éviter toute divergence entre le dépôt et la base.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_crystal_op(
  p_op     TEXT,
  p_tier   INT  DEFAULT NULL,
  p_amount INT  DEFAULT NULL,
  p_extra  TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  me        UUID := auth.uid();
  v_crystal TEXT;
  v_next    TEXT;
  v_own     INT;
  v_need    INT;
  v_yield   INT;
  v_wallet  JSONB;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_op = 'buy' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BUY_DEFERRED');
  END IF;

  IF p_op = 'dismantle' THEN
    IF p_extra IS NULL
       OR p_extra NOT IN ('common', 'rare', 'epic', 'legendary', 'cursed') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_RARITY');
    END IF;

    SELECT crystal_id, dismantle_yield INTO v_crystal, v_yield
      FROM public.crystal_catalog WHERE dismantle_of = p_extra;

    IF v_crystal IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NO_YIELD');
    END IF;

    INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
    VALUES (me, v_crystal, v_yield)
    ON CONFLICT (user_id, crystal_id)
    DO UPDATE SET quantity = public.crystal_wallets.quantity + v_yield,
                  updated_at = NOW();
  ELSE
    IF p_tier IS NULL OR p_tier < 1 OR p_tier > 6 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_TIER');
    END IF;

    SELECT crystal_id INTO v_crystal
      FROM public.crystal_catalog WHERE tier = p_tier;

    INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
    VALUES (me, v_crystal, 0)
    ON CONFLICT (user_id, crystal_id) DO NOTHING;

    SELECT quantity INTO v_own
      FROM public.crystal_wallets
     WHERE user_id = me AND crystal_id = v_crystal;

    IF p_op = 'consume' THEN
      v_need := COALESCE(p_amount, 0);
      IF v_need <= 0 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT');
      END IF;
      IF v_own < v_need THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_ENOUGH_CRYSTALS');
      END IF;
      UPDATE public.crystal_wallets
         SET quantity = quantity - v_need, updated_at = NOW()
       WHERE user_id = me AND crystal_id = v_crystal;
    ELSIF p_op = 'fuse' THEN
      SELECT fuse_from, fuse_count INTO v_next, v_need
        FROM public.crystal_catalog WHERE crystal_id = v_crystal;
      IF v_next IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_FUSABLE');
      END IF;
      IF v_own < v_need THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_ENOUGH_CRYSTALS');
      END IF;
      UPDATE public.crystal_wallets
         SET quantity = quantity - v_need, updated_at = NOW()
       WHERE user_id = me AND crystal_id = v_crystal;
      INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
      VALUES (me, v_next, 1)
      ON CONFLICT (user_id, crystal_id)
      DO UPDATE SET quantity = public.crystal_wallets.quantity + 1, updated_at = NOW();
    ELSIF p_op = 'grant' THEN
      INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
      VALUES (me, v_crystal, COALESCE(p_amount, 0))
      ON CONFLICT (user_id, crystal_id)
      DO UPDATE SET quantity = public.crystal_wallets.quantity + COALESCE(p_amount, 0),
                    updated_at = NOW();
    ELSE
      RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_OP');
    END IF;
  END IF;

  SELECT COALESCE(jsonb_object_agg(crystal_id, quantity), '{}'::jsonb)
    INTO v_wallet FROM public.crystal_wallets WHERE user_id = me;
  RETURN jsonb_build_object('ok', true, 'wallet', v_wallet);
END;
$function$;

-- ----------------------------------------------------------------------------
-- 4. Les tables ajoutées (dismantled_items, initial_crystal_claims,
--    resource_sources) sont CONSERVÉES : elles ne gênent rien et gardent
--    l'historique. Les supprimer effacerait la preuve des démantèlements.
--    `claim_initial_crystals` est conservée aussi : inoffensive.
-- ----------------------------------------------------------------------------
