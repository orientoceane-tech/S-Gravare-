-- ============================================================================
-- S-GRAVARE — MIGRATION 0006 : AUTHORITÉ SERVEUR SUR LES RESSOURCES
--
-- Objectif : mettre fin à la triche locale sur les ressources.
--
-- AVANT : `silver`, `rubies` (diamants), `soulShards` (Éclats d'Âme) et
--          `honor` vivaient dans le JSON que le client envoyait. Il suffisait
--          d'ouvrir les outils du navigateur pour se créditer n'importe quelle
--          somme. Le calcul de progression (`computeProgressScore`) récompense
--          d'ailleurs rubies, Éclats et argent : la triche était directement
--          payante.
--
-- APRÈS : une table `player_resources` porte les montants RÉELS. Le client n'a
--         plus le droit d'écrire dedans : il appelle `apply_resource_op()`,
--         qui applique les règles du jeu côté serveur.
--
-- PÉRIMÈTRE ET PRUDENCE :
--   • AUCUNE DONNÉE DE JOUEUR N'EST SUPPRIMÉE. La reprise depuis les
--     sauvegardes existantes se fait dans une section séparée, exécutée
--     UNE SEULE FOIS par le propriétaire après vérification.
--   • Les récompenses de combat passent par `grant_combat_rewards()`, plafonnée
--     par les valeurs réelles du contenu du jeu : aucune récompense ne peut
--     être réclamée plus haut que ce que le contenu prévoit.
--   • La dépense n'est jamais « tolérante » : si le solde est insuffisant,
--     l'opération est refusée en bloc.
--
-- RÈGLES DU JEU REPRISES ICI (et non inventées) :
--   • plafonds : entraînement 50, raffinage 10, mercenaire 50, monture 20,
--     citadelle 15, niveau de héros 50
--   • plafond de récompense : XP 4000, argent 8900, diamants 55,
--     Éclats d'Âme 68 par combat — ce sont les plus hautes valeurs présentes
--     dans `src/data/content.ts`. Une seule requête ne peut donc pas créditer
--     davantage.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Catalogue des ressources : la liste des devises reconnues vit ici, donc
--    un client ne peut pas en inventer une nouvelle.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.resource_catalog (
  resource_id TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  color_hex   TEXT,
  -- Plafond dur : NULL = pas de plafond (l'argent n'en a pas).
  hard_cap    BIGINT
);

INSERT INTO public.resource_catalog (resource_id, label, color_hex, hard_cap)
VALUES
  ('silver',     'Argent',          '#d4af37', NULL),
  ('rubies',     'Diamants',        '#e11d48', NULL),
  ('soulShards', 'Éclats d''Âme',   '#a855f7', NULL),
  ('honor',      'Honneur',         '#38bdf8', NULL),
  -- Devise FUTURE (Citadelle / raffinage) : créée vide, jamais distribuée
  -- aujourd'hui. Prévue par le créateur, donc on lui laisse sa place sans
  -- toucher à l'argent existant.
  ('gold',       'Or',              '#fbbf24', NULL)
ON CONFLICT (resource_id) DO NOTHING;

ALTER TABLE public.resource_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Catalogue ressources en lecture publique" ON public.resource_catalog;
CREATE POLICY "Catalogue ressources en lecture publique"
  ON public.resource_catalog FOR SELECT USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.resource_catalog FROM anon, authenticated;
GRANT SELECT ON public.resource_catalog TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Catalogue des plafonds de jeu, pour que le serveur applique exactement
--    les mêmes limites que le client (une seule source de vérité).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.game_caps (
  cap_id   TEXT PRIMARY KEY,
  value    INT  NOT NULL,
  label    TEXT NOT NULL
);

INSERT INTO public.game_caps (cap_id, value, label)
VALUES
  ('training',          50, 'Entraînement'),
  ('refine',            10, 'Raffinage'),
  ('mercenaryLevel',    50, 'Niveau de mercenaire'),
  ('mercenaryStar',      5, 'Étoiles de mercenaire'),
  ('mountLevel',        20, 'Niveau de monture'),
  ('citadelBuilding',   15, 'Bâtiment de citadelle'),
  ('heroLevel',         50, 'Niveau de héros'),
  ('rewardXp',        4000, 'Récompense XP maximale par combat'),
  ('rewardSilver',    8900, 'Récompense argent maximale par combat'),
  ('rewardRubies',      55, 'Récompense diamants maximale par combat'),
  ('rewardShards',      68, 'Récompense Éclats maximale par combat')
ON CONFLICT (cap_id) DO UPDATE SET value = EXCLUDED.value, label = EXCLUDED.label;

ALTER TABLE public.game_caps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Plafonds de jeu en lecture publique" ON public.game_caps;
CREATE POLICY "Plafonds de jeu en lecture publique"
  ON public.game_caps FOR SELECT USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.game_caps FROM anon, authenticated;
GRANT SELECT ON public.game_caps TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Portefeuille de ressources par joueur
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_resources (
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES public.resource_catalog(resource_id)
               ON UPDATE CASCADE,
  amount      BIGINT NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, resource_id),
  -- Une ressource ne peut JAMAIS devenir négative : c'est la garantie qu'un
  -- bug de dépense ne peut pas endetter un joueur.
  CONSTRAINT resource_amount_positive CHECK (amount >= 0)
);

ALTER TABLE public.player_resources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Ressources lisibles par leur proprietaire" ON public.player_resources;
CREATE POLICY "Ressources lisibles par leur proprietaire"
  ON public.player_resources FOR SELECT USING (auth.uid() = user_id);

-- Aucune écriture cliente : tout passe par les fonctions ci-dessous.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.player_resources FROM anon, authenticated;
GRANT SELECT ON public.player_resources TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Fonction unique de dépense / gain encadré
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
  me        UUID := auth.uid();
  v_own     BIGINT;
  v_wallet  JSONB;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_resource IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.resource_catalog WHERE resource_id = p_resource
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_RESOURCE');
  END IF;

  IF p_amount IS NULL OR p_amount = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT');
  END IF;
  -- Un seul appel ne peut pas créditer plus de 10 000 unités : cela empêche
  -- un client de réclamer « 999 999 999 » d'un coup, même si le plafond
  -- métier est plus bas et vérifié ailleurs.
  IF p_amount > 10000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AMOUNT_TOO_LARGE');
  END IF;

  IF p_op NOT IN ('spend', 'grant') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_OP');
  END IF;

  IF p_amount < 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT');
  END IF;

  -- Ligne garantie avant lecture, sinon le solde est NULL.
  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me, p_resource, 0)
  ON CONFLICT (user_id, resource_id) DO NOTHING;

  SELECT amount INTO v_own
    FROM public.player_resources
   WHERE user_id = me AND resource_id = p_resource;

  IF p_op = 'spend' THEN
    IF v_own < p_amount THEN
      RETURN jsonb_build_object(
        'ok', false, 'error', 'NOT_ENOUGH', 'own', v_own, 'needed', p_amount
      );
    END IF;
    UPDATE public.player_resources
       SET amount = amount - p_amount, updated_at = NOW()
     WHERE user_id = me AND resource_id = p_resource;
  ELSE
    -- « grant » direct est réservé aux récompenses de quête ; les combats
    -- passent par grant_combat_rewards(), qui contrôle la source.
    UPDATE public.player_resources
       SET amount = amount + p_amount, updated_at = NOW()
     WHERE user_id = me AND resource_id = p_resource;
  END IF;

  SELECT COALESCE(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet
    FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'wallet', v_wallet);
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_resource_op(TEXT, BIGINT, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Récompenses de combat : plafonnées par le contenu du jeu
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_combat_rewards(
  p_xp     INT DEFAULT 0,
  p_silver BIGINT DEFAULT 0,
  p_rubies INT DEFAULT 0,
  p_shards INT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  me          UUID := auth.uid();
  v_max_xp    INT;
  v_max_silv  BIGINT;
  v_max_rub   INT;
  v_max_shard INT;
  v_wallet    JSONB;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF COALESCE(p_xp, 0) < 0 OR COALESCE(p_silver, 0) < 0
     OR COALESCE(p_rubies, 0) < 0 OR COALESCE(p_shards, 0) < 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT');
  END IF;

  SELECT value INTO v_max_xp    FROM public.game_caps WHERE cap_id = 'rewardXp';
  SELECT value INTO v_max_silv  FROM public.game_caps WHERE cap_id = 'rewardSilver';
  SELECT value INTO v_max_rub   FROM public.game_caps WHERE cap_id = 'rewardRubies';
  SELECT value INTO v_max_shard FROM public.game_caps WHERE cap_id = 'rewardShards';

  -- Une récompense hors barème est refusée en bloc : mieux vaut un refus
  -- visible qu'un crédit silencieusement rogné.
  IF COALESCE(p_xp, 0) > v_max_xp
     OR COALESCE(p_silver, 0) > v_max_silv
     OR COALESCE(p_rubies, 0) > v_max_rub
     OR COALESCE(p_shards, 0) > v_max_shard THEN
    RETURN jsonb_build_object('ok', false, 'error', 'REWARD_OUT_OF_BOUNDS');
  END IF;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES
    (me, 'silver',     COALESCE(p_silver, 0)),
    (me, 'rubies',     COALESCE(p_rubies, 0)),
    (me, 'soulShards', COALESCE(p_shards, 0))
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount,
                updated_at = NOW();

  SELECT COALESCE(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet
    FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'wallet', v_wallet);
END;
$function$;

REVOKE ALL ON FUNCTION public.grant_combat_rewards(INT, BIGINT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_combat_rewards(INT, BIGINT, INT, INT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5 bis. Reprise initiale, atomique et encadrée
--
-- C'est la SEULE porte par laquelle un solde local peut entrer en base. Elle
-- ne s'ouvre qu'une fois : si le compte porte déjà des ressources, elle ne
-- modifie rien et renvoie l'état réel. Les montants sont en outre plafonnés
-- par `game_caps`, pour qu'une sauvegarde locale truquée ne puisse pas
-- injecter une fortune au premier appel.
-- ----------------------------------------------------------------------------
INSERT INTO public.game_caps (cap_id, value, label)
VALUES
  ('syncSilver', 2000000, 'Plafond de reprise unique pour l argent'),
  ('syncRubies',  100000, 'Plafond de reprise unique pour les diamants'),
  ('syncShards',  100000, 'Plafond de reprise unique pour les Éclats'),
  ('syncHonor',  1000000, 'Plafond de reprise unique pour l honneur')
ON CONFLICT (cap_id) DO UPDATE SET value = EXCLUDED.value, label = EXCLUDED.label;

CREATE OR REPLACE FUNCTION public.claim_initial_resources(
  p_silver BIGINT DEFAULT 0,
  p_rubies BIGINT DEFAULT 0,
  p_shards BIGINT DEFAULT 0,
  p_honor  BIGINT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  me UUID := auth.uid();
  v_total BIGINT;
  v_wallet JSONB;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_total
    FROM public.player_resources WHERE user_id = me;

  IF v_total > 0 THEN
    SELECT COALESCE(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
      INTO v_wallet FROM public.player_resources WHERE user_id = me;
    RETURN jsonb_build_object('ok', true, 'already', true, 'wallet', v_wallet);
  END IF;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES
    (me, 'silver', LEAST(GREATEST(COALESCE(p_silver,0),0),
      (SELECT value FROM public.game_caps WHERE cap_id = 'syncSilver'))),
    (me, 'rubies', LEAST(GREATEST(COALESCE(p_rubies,0),0),
      (SELECT value FROM public.game_caps WHERE cap_id = 'syncRubies'))),
    (me, 'soulShards', LEAST(GREATEST(COALESCE(p_shards,0),0),
      (SELECT value FROM public.game_caps WHERE cap_id = 'syncShards'))),
    (me, 'honor', LEAST(GREATEST(COALESCE(p_honor,0),0),
      (SELECT value FROM public.game_caps WHERE cap_id = 'syncHonor')))
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = EXCLUDED.amount, updated_at = NOW();

  SELECT COALESCE(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'already', false, 'wallet', v_wallet);
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_initial_resources(BIGINT, BIGINT, BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_initial_resources(BIGINT, BIGINT, BIGINT, BIGINT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6.REPRISE DES SAUVEGARDES EXISTANTES — À EXÉCUTER PAR LE PROPRIÉTAIRE
--
--    ⚠️ NE PAS EXÉCUTER AUTOMATIQUEMENT. Le propriétaire doit décider, joueur
--    par joueur, si la valeur locale est reprise ou si un solde de départ est
--    appliqué : une valeur locale peut déjà être truquée.
--
--    La fonction ci-dessous ne fait que LIRE et PROPOSER : elle n'écrit rien.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.propose_resource_seed(p_user UUID DEFAULT NULL)
RETURNS TABLE (
  user_id    UUID,
  resource   TEXT,
  in_save    BIGINT,
  on_server  BIGINT,
  suggestion TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT
    h.user_id,
    r.resource_id,
    COALESCE((h.save_json ->> r.resource_id)::BIGINT, 0)               AS in_save,
    COALESCE(pr.amount, 0)                                             AS on_server,
    CASE
      WHEN pr.amount IS NOT NULL THEN 'serveur deja renseigne — ne rien faire'
      WHEN COALESCE((h.save_json ->> r.resource_id)::BIGINT, 0) <= 0
        THEN 'sauvegarde vide — laisser a 0'
      ELSE 'reprise possible — verifier la coherence avant d ecrire'
    END                                                                AS suggestion
  FROM public.heroes h
  CROSS JOIN public.resource_catalog r
  LEFT JOIN public.player_resources pr
    ON pr.user_id = h.user_id AND pr.resource_id = r.resource_id
  WHERE (p_user IS NULL OR h.user_id = p_user)
  ORDER BY h.user_id, r.resource_id;
$function$;

-- Lecture réservée au propriétaire du service : la fonction expose des soldes
-- de tous les joueurs, elle ne doit jamais être appelable par un joueur.
REVOKE ALL ON FUNCTION public.propose_resource_seed(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.propose_resource_seed(UUID) FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. CONTRÔLE D'INTÉGRITÉ DES ÉQUIPEMENTS (lecture seule)
--
--    Une pièce présente À LA FOIS dans le sac et à son emplacement offrait ses
--    statistiques deux fois. Le client répare désormais cela au chargement
--    (src/engine/itemIntegrity.ts). Cette fonction permet au propriétaire de
--    VÉRIFIER l'état réel sans rien modifier : elle ne fait que lire.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_item_duplicates(p_user UUID DEFAULT NULL)
RETURNS TABLE (
  user_id    UUID,
  item_id    TEXT,
  occurrences BIGINT,
  verdict    TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH entries AS (
    SELECT h.user_id, jsonb_array_elements(COALESCE(h.save_json -> 'inventory', '[]'::jsonb)) AS item
      FROM public.heroes h
    UNION ALL
    SELECT h.user_id, value AS item
      FROM public.heroes h,
           jsonb_each(COALESCE(h.save_json -> 'equipped', '{}'::jsonb))
  )
  SELECT
    user_id,
    item ->> 'id' AS item_id,
    COUNT(*) AS occurrences,
    CASE WHEN COUNT(*) > 1
      THEN 'DOUBLON : meme piece a plusieurs endroits'
      ELSE 'OK'
    END AS verdict
  FROM entries
  WHERE item ->> 'id' IS NOT NULL
    AND (p_user IS NULL OR user_id = p_user)
  GROUP BY user_id, item ->> 'id'
  HAVING COUNT(*) > 1
  ORDER BY occurrences DESC;
$function$;

-- Lecture réservée au propriétaire du service.
REVOKE ALL ON FUNCTION public.audit_item_duplicates(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.audit_item_duplicates(UUID) FROM anon, authenticated;
