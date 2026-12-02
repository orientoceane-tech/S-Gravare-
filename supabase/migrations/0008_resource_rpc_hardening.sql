-- ============================================================================
-- S-GRAVARE — MIGRATION 0008 (V1) : VERROU DES TROIS RPC DE RESSOURCES
--
-- OBJECTIF : fermer les failles démontrées, sans encore câbler les 24 points
-- de gain/dépense du client (c'est la V3). Cette migration est ADDITIVE plus
-- un durcissement : aucune table de joueur n'est supprimée, aucun solde n'est
-- modifié.
--
-- LES QUATRE FAILLES REFERMÉES (toutes reproduites avant modification) :
--
--   A1/A2  `apply_resource_op('silver', 10000, 'grant')` créditait librement.
--          → Le gain exige désormais une SOURCE déclarée et plafonnée dans
--            `resource_sources`. Sans source : BAD_SOURCE.
--
--   B1     `apply_crystal_op('dismantle', …, 'cursed')` produisait des cristaux
--          à partir de rien, en boucle.
--          → Le démantèlement exige l'IDENTIFIANT d'un objet réellement présent
--            au SAC, refuse les objets équipés, et la clé primaire de
--            `dismantled_items` interdit un second démantèlement du même objet.
--
--   B2     `apply_crystal_op('grant', 6, 50)` offrait 50 cristaux mythiques.
--          → L'opération « grant » n'existe plus. La reprise d'un portefeuille
--            local passe par `claim_initial_crystals()`, UNE SEULE FOIS.
--
--   C1/C2  `grant_combat_rewards()` créditait des combats non joués, sans
--          aucune trace d'unicité.
--          → Exécution retirée à tous les rôles. Aucun appelant dans le client
--            (vérifié), donc aucune fonctionnalité n'est cassée. Elle sera
--            réintroduite en V2 avec calcul serveur + registre anti-rejeu.
--
-- NON-RÉGRESSION : les 18 dépenses (achats) et le démantèlement depuis le sac
-- continuent de fonctionner à l'identique. `consume`, `fuse` et `buy` gardent
-- leur signature et leur comportement (`buy` reste refusé comme avant).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Registre des démantèlements
--    La clé primaire (user_id, item_id) EST la protection anti-rejeu : deux
--    appels simultanés pour le même objet ne peuvent pas réussir deux fois.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dismantled_items (
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_id        text NOT NULL,
  rarity_legacy  text,
  yield_crystal  text,
  yield_amount   int,
  dismantled_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_id)
);

ALTER TABLE public.dismantled_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Historique de demantelement lisible par son proprietaire"
  ON public.dismantled_items;
CREATE POLICY "Historique de demantelement lisible par son proprietaire"
  ON public.dismantled_items FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.dismantled_items FROM anon, authenticated;
GRANT SELECT ON public.dismantled_items TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Reprise initiale des cristaux : une seule fois par compte
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.initial_crystal_claims (
  user_id       uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_claimed bigint NOT NULL DEFAULT 0,
  claimed_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.initial_crystal_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Reprise de cristaux lisible par son proprietaire"
  ON public.initial_crystal_claims;
CREATE POLICY "Reprise de cristaux lisible par son proprietaire"
  ON public.initial_crystal_claims FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.initial_crystal_claims FROM anon, authenticated;
GRANT SELECT ON public.initial_crystal_claims TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Catalogue des sources de GAIN
--    Décision du créateur : le plafond « quest » de 2 000 est conservé
--    PROVISOIREMENT, sans jamais le considérer comme une protection
--    suffisante — les récompenses de quête seront calculées côté serveur en
--    V2. Il n'est ici qu'une borne d'urgence contre l'emballement.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.resource_sources (
  source_id      text PRIMARY KEY,
  max_amount     bigint NOT NULL,
  requires_admin boolean NOT NULL DEFAULT false,
  label          text NOT NULL
);

INSERT INTO public.resource_sources (source_id, max_amount, requires_admin, label) VALUES
  ('salvage', 5000,  false, 'Vente d objets au forgeron'),
  ('quest',   2000,  false, 'Recompense de quete'),
  ('reserve', 15000, false, 'Recolte de reserve (citadelle, trone)'),
  ('admin',   100000, true,  'Attribution par un administrateur')
ON CONFLICT (source_id) DO UPDATE SET max_amount = EXCLUDED.max_amount,
  requires_admin = EXCLUDED.requires_admin, label = EXCLUDED.label;

ALTER TABLE public.resource_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sources de ressources en lecture publique" ON public.resource_sources;
CREATE POLICY "Sources de ressources en lecture publique"
  ON public.resource_sources FOR SELECT USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.resource_sources FROM anon, authenticated;
GRANT SELECT ON public.resource_sources TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. `apply_resource_op` durcie : source obligatoire pour tout gain
--
--    Changement de signature (4 arguments). L'ancienne version à 3 arguments
--    est SUPPRIMÉE à la fin de ce fichier : la laisser en place aurait rouvert
--    la faille A1 en un seul appel.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_resource_op(
  p_resource TEXT,
  p_amount   BIGINT,
  p_op       TEXT,
  p_source   TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me          UUID := auth.uid();
  v_max       BIGINT;
  v_needs_adm BOOLEAN;
  v_wallet    JSONB;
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
    -- La dépense vérifie le solde DANS l'instruction : c'est ce qui la rend
    -- atomique. Deux dépenses simultanées ne peuvent pas passer toutes les
    -- deux sur le même solde.
    UPDATE public.player_resources
       SET amount = amount - p_amount, updated_at = NOW()
     WHERE user_id = me AND resource_id = p_resource AND amount >= p_amount;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NOT_ENOUGH');
    END IF;

  ELSIF p_op = 'grant' THEN
    -- SOURCE OBLIGATOIRE : c'est le cœur du correctif.
    IF p_source IS NULL OR p_source = '' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_SOURCE');
    END IF;

    SELECT max_amount, requires_admin INTO v_max, v_needs_adm
      FROM public.resource_sources WHERE source_id = p_source;

    IF v_max IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_SOURCE');
    END IF;

    IF v_needs_adm AND NOT public.is_admin() THEN
      RETURN jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
    END IF;

    IF p_amount > v_max THEN
      RETURN jsonb_build_object('ok', false, 'error', 'SOURCE_AMOUNT_EXCEEDED', 'max', v_max);
    END IF;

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
    INTO v_wallet
    FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT, TEXT) TO authenticated;

-- L'ancienne porte grande ouverte disparaît.
DROP FUNCTION IF EXISTS public.apply_resource_op(TEXT, BIGINT, TEXT);

-- ----------------------------------------------------------------------------
-- 5. `apply_crystal_op` durcie : démantèlement relié à l'objet réel
--
--    `p_extra` portait une RARETÉ. Elle porte maintenant l'IDENTIFIANT de
--    l'objet. Un client périmé qui enverrait encore une rareté reçoit
--    CLIENT_TOO_OLD — jamais un crédit.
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
AS $fn$
DECLARE
  me        UUID := auth.uid();
  v_crystal TEXT;
  v_next    TEXT;
  v_need    INT;
  v_yield   INT;
  v_legend  TEXT;
  v_wallet  JSONB;
  v_item    RECORD;
  v_save    JSONB;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  -- L'achat en argent reste différé tant que l'argent n'est pas autoritaire.
  IF p_op = 'buy' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BUY_DEFERRED');
  END IF;

  IF p_op = 'dismantle' THEN
    IF p_extra IS NULL OR p_extra = '' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'ITEM_ID_REQUIRED');
    END IF;

    -- Client périmé : refuse explicitement, ne crédite rien.
    IF p_extra IN ('common','rare','epic','legendary','cursed',
                   'white','green','purple','mythic') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'CLIENT_TOO_OLD');
    END IF;

    SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me;
    IF v_save IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'SAVE_NOT_FOUND');
    END IF;

    -- L'objet doit exister dans le SAC.
    SELECT item INTO v_item
      FROM jsonb_array_elements(coalesce(v_save->'inventory','[]'::jsonb)) AS item
     WHERE item->>'id' = p_extra
     LIMIT 1;

    IF v_item.item IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'ITEM_NOT_FOUND');
    END IF;

    -- DÉCISION DU CRÉATEUR : un objet équipé n'est JAMAIS démantelé, et il
    -- n'est JAMAIS déséquipé automatiquement. On refuse, point.
    IF EXISTS (
      SELECT 1 FROM jsonb_each(coalesce(v_save->'equipped','{}'::jsonb)) AS e
       WHERE e.value->>'id' = p_extra
    ) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'ITEM_EQUIPPED');
    END IF;

    -- La rareté vient de l'OBJET, jamais d'un paramètre client.
    v_legend := COALESCE(v_item.item->>'rarityLegacy', v_item.item->>'rarity');
    IF v_legend IS NULL OR v_legend NOT IN ('common','rare','epic','legendary','cursed') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_RARITY');
    END IF;

    SELECT crystal_id, dismantle_yield INTO v_crystal, v_yield
      FROM public.crystal_catalog WHERE dismantle_of = v_legend;

    IF v_crystal IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NO_YIELD');
    END IF;

    -- Anti-rejeu : la clé primaire tranche.
    BEGIN
      INSERT INTO public.dismantled_items (user_id, item_id, rarity_legacy, yield_crystal, yield_amount)
      VALUES (me, p_extra, v_legend, v_crystal, v_yield);
    EXCEPTION WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_DISMANTLED');
    END;

    INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
    VALUES (me, v_crystal, v_yield)
    ON CONFLICT (user_id, crystal_id)
    DO UPDATE SET quantity = public.crystal_wallets.quantity + EXCLUDED.quantity,
                  updated_at = NOW();

  ELSE
    -- consume / fuse : inchangés dans l'esprit, mais la dépense devient
    -- atomique (le solde est vérifié dans l'UPDATE).
    IF p_tier IS NULL OR p_tier < 1 OR p_tier > 6 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_TIER');
    END IF;

    SELECT crystal_id INTO v_crystal FROM public.crystal_catalog WHERE tier = p_tier;
    IF v_crystal IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_TIER');
    END IF;

    INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
    VALUES (me, v_crystal, 0)
    ON CONFLICT (user_id, crystal_id) DO NOTHING;

    IF p_op = 'consume' THEN
      v_need := COALESCE(p_amount, 0);
      IF v_need <= 0 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT');
      END IF;

      UPDATE public.crystal_wallets
         SET quantity = quantity - v_need, updated_at = NOW()
       WHERE user_id = me AND crystal_id = v_crystal AND quantity >= v_need;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_ENOUGH_CRYSTALS');
      END IF;

    ELSIF p_op = 'fuse' THEN
      SELECT fuse_from, fuse_count INTO v_next, v_need
        FROM public.crystal_catalog WHERE crystal_id = v_crystal;
      IF v_next IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_FUSABLE');
      END IF;

      UPDATE public.crystal_wallets
         SET quantity = quantity - v_need, updated_at = NOW()
       WHERE user_id = me AND crystal_id = v_crystal AND quantity >= v_need;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_ENOUGH_CRYSTALS');
      END IF;

      INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
      VALUES (me, v_next, 1)
      ON CONFLICT (user_id, crystal_id)
      DO UPDATE SET quantity = public.crystal_wallets.quantity + 1, updated_at = NOW();

    ELSE
      -- « grant » n'existe plus.
      RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_OP');
    END IF;
  END IF;

  SELECT COALESCE(jsonb_object_agg(crystal_id, quantity), '{}'::jsonb)
    INTO v_wallet FROM public.crystal_wallets WHERE user_id = me;
  RETURN jsonb_build_object('ok', true, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.apply_crystal_op(TEXT, INT, INT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_crystal_op(TEXT, INT, INT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.apply_crystal_op(TEXT, INT, INT, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Reprise initiale des cristaux (remplace « grant »)
--
--    Reprise de sûreté pour un joueur qui arrive avec un portefeuille local.
--    Une seule fois par compte (clé primaire), plafonnée par catégorie.
--    Le plafond de 1 000 / catégorie et 5 000 au total est volontairement
--    généreux : il ne bloque aucune progression réelle, il empêche seulement
--    l'injection d'une fortune depuis une sauvegarde gonflée.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_initial_crystals(p_wallet JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me          UUID := auth.uid();
  v_already   timestamptz;
  v_total     BIGINT := 0;
  v_key       TEXT;
  v_val       BIGINT;
  v_crystal   TEXT;
  v_wallet    JSONB;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_wallet IS NULL OR jsonb_typeof(p_wallet) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_WALLET');
  END IF;

  INSERT INTO public.initial_crystal_claims (user_id, total_claimed)
  VALUES (me, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT claimed_at INTO v_already FROM public.initial_crystal_claims WHERE user_id = me;
  IF v_already IS NOT NULL THEN
    SELECT COALESCE(jsonb_object_agg(crystal_id, quantity), '{}'::jsonb)
      INTO v_wallet FROM public.crystal_wallets WHERE user_id = me;
    RETURN jsonb_build_object('ok', true, 'already', true, 'wallet', v_wallet);
  END IF;

  FOR v_key, v_val IN SELECT key, (value)::text::bigint FROM jsonb_each(p_wallet)
  LOOP
    CONTINUE WHEN v_val IS NULL OR v_val <= 0;
    v_val := LEAST(v_val, 1000);
    v_total := v_total + v_val;
    CONTINUE WHEN v_total > 5000;

    SELECT crystal_id INTO v_crystal FROM public.crystal_catalog WHERE crystal_id = v_key;
    CONTINUE WHEN v_crystal IS NULL;

    INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity)
    VALUES (me, v_crystal, v_val)
    ON CONFLICT (user_id, crystal_id)
    DO UPDATE SET quantity = public.crystal_wallets.quantity + EXCLUDED.quantity,
                  updated_at = NOW();
  END LOOP;

  UPDATE public.initial_crystal_claims
     SET total_claimed = v_total, claimed_at = now()
   WHERE user_id = me;

  SELECT COALESCE(jsonb_object_agg(crystal_id, quantity), '{}'::jsonb)
    INTO v_wallet FROM public.crystal_wallets WHERE user_id = me;
  RETURN jsonb_build_object('ok', true, 'already', false, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.claim_initial_crystals(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_initial_crystals(JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_initial_crystals(JSONB) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. `grant_combat_rewards` : exécution retirée
--
--    Vérifié avant retrait : AUCUN appel dans src/. La récompense de combat
--    reste aujourd'hui attribuée côté client, exactement comme avant — donc
--    aucune fonctionnalité n'est cassée par ce retrait.
--    Elle revient en V2, avec les montants calculés par le serveur.
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.grant_combat_rewards(INT, BIGINT, INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.grant_combat_rewards(INT, BIGINT, INT, INT) FROM anon;
REVOKE ALL ON FUNCTION public.grant_combat_rewards(INT, BIGINT, INT, INT) FROM authenticated;

-- ============================================================================
-- TESTS EXÉCUTÉS APRÈS APPLICATION (rôle authenticated, transaction annulée)
--
-- ATTAQUES FERMÉES
--   T1a gain sans source .................... BAD_SOURCE              OK
--   T1b gain depuis une source inconnue ..... UNKNOWN_SOURCE          OK
--   T1c gain « admin » par un joueur ........ FORBIDDEN               OK
--       (rejoué avec un compte non-admin : le propriétaire, lui, EST admin)
--   T1d gain quête 2 001 .................... SOURCE_AMOUNT_EXCEEDED  OK
--   T3a cristaux gratuits ('grant') ......... UNKNOWN_OP              OK
--   T3b démantèlement par rareté ............ CLIENT_TOO_OLD          OK
--   T3c démantèlement par rareté nouvelle ... CLIENT_TOO_OLD          OK
--   T3d démantèlement sans identifiant ...... ITEM_ID_REQUIRED        OK
--   T4  objet inexistant .................... ITEM_NOT_FOUND          OK
--   T5  objet ÉQUIPÉ ........................ ITEM_EQUIPPED           OK
--   T7  démantèlement double ................ ALREADY_DISMANTLED      OK
--   T10 ressources d'autrui illisibles ...... 0 ligne                 OK
--   T11 écriture directe des ressources ..... 42501 permission denied  OK
--
-- NON-RÉGRESSION
--   T2  gain quête 2 000 (légitime) ......... ok, solde crédité       OK
--   T6  démantèlement d'un objet au sac ..... ok, 2 cristaux de Fer   OK
--   T8  dépense légitime de 150 argent ...... ok, solde débité        OK
--   T9  dépense supérieure au solde ......... NOT_ENOUGH              OK
--   T9b dépense négative .................... BAD_AMOUNT              OK
--
-- PRIVILÈGES VÉRIFIÉS
--   anon → apply_resource_op ............... false
--   anon → apply_crystal_op ................ false
--   anon → claim_initial_crystals .......... false
--   anon → grant_combat_rewards ............ false
--   authenticated → grant_combat_rewards ... false
--   authenticated → apply_resource_op ...... true
--   signature à 3 arguments ................ supprimée (0 restante)
--
-- ÉTAT APRÈS TOUS LES TESTS (identique au repère de la V0)
--   argent 5 524 · diamants 128 · Éclats 111 · honneur 148 · niveau 3 · XP 228
--   8 équipés · 0 au sac · cristaux {fer: 6, acier: 2} inchangés
--   dismantled_items : 0 · initial_crystal_claims : 0
--
-- NON COUVERT ICI : le remplacement de `syncCrystalWallet` côté client a été
-- livré dans le même lot (commit suivant). `grant_combat_rewards` n'a AUCUN
-- appelant dans src/ — vérifié par recherche avant retrait.
-- ============================================================================
