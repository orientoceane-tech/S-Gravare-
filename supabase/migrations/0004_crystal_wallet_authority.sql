-- ============================================================================
-- S-GRAVARE — MIGRATION 0004 : PORTEFEUILLE DE CRISTAUX AUTORITAIRE
--
-- Objectif : les cristaux d'Éveil deviennent contrôlés par la base.
--
-- AVANT : `crystalInventory` vivait exclusivement dans le JSON du client.
--          Un joueur pouvait écrire `{crystal_mythique: 999999}` dans son
--          stockage et l'envoyer tel quel. Rien ne vérifiait les quantités.
--
-- APRÈS : une table `crystal_wallets` porte les quantités réelles, et toutes
--         les opérations de dépense passent par `apply_crystal_op()`.
--
-- PÉRIMÈTRE VOLONTAIREMENT LIMITÉ :
--   L'achat en argent (`buy`) n'est PAS rendu autoritaire ici. L'argent vit
--   encore dans `save_json`, et le rendre autoritaire demande de traiter
--   d'abord l'ensemble des ressources (phase ultérieure). La fonction refuse
--   donc explicitement cette opération, et le jeu conserve son comportement
--   local pour elle. Rendre un demi-pouvoir serait pire que pas de pouvoir.
--
-- AUCUNE DONNÉE DE JOUEUR N'EST SUPPRIMÉE.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Catalogue des cristaux : miroir de src/data/crystals.ts.
--    Les règles (prix, rendement, fusion) vivent ici et non dans le client :
--    un joueur ne peut pas les modifier pour obtenir plus.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crystal_catalog (
  crystal_id   TEXT PRIMARY KEY,
  tier         INT  NOT NULL UNIQUE,
  label        TEXT NOT NULL,
  shop_price   INT,            -- NULL = non vendable en argent
  dismantle_of TEXT UNIQUE,    -- rareté d'équipement qui le produit
  dismantle_yield INT,
  fuse_from    TEXT,           -- cristal de catégorie inférieure
  fuse_count   INT
);

INSERT INTO public.crystal_catalog
  (crystal_id, tier, label, shop_price, dismantle_of, dismantle_yield, fuse_from, fuse_count)
VALUES
  ('crystal_fer',      1, 'Éclat de Fer',      150,  'common',    2, NULL,            5),
  ('crystal_acier',    2, 'Cristal d''Acier',  450,  'rare',      2, 'crystal_fer',   5),
  ('crystal_ambre',    3, 'Ambre Sang-Rune',   1200, 'epic',      2, 'crystal_acier', 5),
  ('crystal_royal',    4, 'Éclat Royal',       NULL, 'legendary', 3, 'crystal_ambre', 5),
  ('crystal_maudit',   5, 'Noyau Maudit',      NULL, 'cursed',    3, 'crystal_royal', 5),
  ('crystal_mythique', 6, 'Cristal Mythique',  NULL, NULL,     NULL, 'crystal_maudit', 5)
ON CONFLICT (crystal_id) DO NOTHING;

ALTER TABLE public.crystal_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Catalogue cristaux en lecture publique" ON public.crystal_catalog;
CREATE POLICY "Catalogue cristaux en lecture publique"
  ON public.crystal_catalog
  FOR SELECT
  USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.crystal_catalog FROM anon, authenticated;
GRANT SELECT ON public.crystal_catalog TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Portefeuille par joueur
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crystal_wallets (
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  crystal_id  TEXT NOT NULL,
  quantity    INT  NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, crystal_id),
  CONSTRAINT crystal_quantity_bornee CHECK (quantity >= 0),
  CONSTRAINT crystal_id_connu FOREIGN KEY (crystal_id)
    REFERENCES public.crystal_catalog(crystal_id) ON UPDATE CASCADE
);

ALTER TABLE public.crystal_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Portefeuille lisible par son proprietaire" ON public.crystal_wallets;
CREATE POLICY "Portefeuille lisible par son proprietaire"
  ON public.crystal_wallets
  FOR SELECT
  USING (auth.uid() = user_id);

-- Aucune écriture cliente : tout passe par apply_crystal_op().
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.crystal_wallets FROM anon, authenticated;
GRANT SELECT ON public.crystal_wallets TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Fonction unique d'écriture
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

  -- L'achat en argent reste local tant que les ressources ne sont pas
  -- pilotées par la base (phase ultérieure). Refus explicite, pas silencieux.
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

    -- Ligne garantie avant lecture, sinon la quantité est NULL.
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
      DO UPDATE SET quantity = public.crystal_wallets.quantity + 1,
                    updated_at = NOW();

    ELSIF p_op = 'grant' THEN
      -- Réservé aux quêtes : le montant est plafonné côté serveur.
      v_need := COALESCE(p_amount, 0);
      IF v_need <= 0 OR v_need > 50 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT');
      END IF;

      UPDATE public.crystal_wallets
         SET quantity = quantity + v_need, updated_at = NOW()
       WHERE user_id = me AND crystal_id = v_crystal;

    ELSE
      RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_OP');
    END IF;
  END IF;

  SELECT COALESCE(jsonb_object_agg(crystal_id, quantity), '{}'::jsonb)
    INTO v_wallet
    FROM public.crystal_wallets WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'wallet', v_wallet);
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_crystal_op(TEXT, INT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_crystal_op(TEXT, INT, INT, TEXT) TO authenticated;
