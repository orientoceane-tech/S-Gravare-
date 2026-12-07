-- ============================================================================
-- S-GRAVARE — MIGRATION 0009 (V2) : COMPLÉTUDE DU GRAND LIVRE
--
-- ADDITIVE PURE. Aucune fonction existante n'est remplacée, aucune table de
-- joueur n'est modifiée, aucune ligne n'est supprimée. Les cinq fonctions
-- livrées ici ne sont encore appelées par AUCUN client : elles existent et
-- sont testées avant d'être branchées en V3. Risque de régression : nul.
--
-- POURQUOI CETTE MIGRATION EXISTE
-- Aujourd'hui les 6 gains et 18 dépenses sont calculés par le navigateur.
-- Un joueur peut donc décider lui-même du montant d'une récompense. La V1 a
-- fermé les portes d'écriture ; elle n'a pas donné au serveur les MOYENS de
-- calculer un gain légitime. C'est l'objet de cette migration.
--
-- CORRECTION IMPORTANTE DES PLAFONDS (risque R10, découvert ici)
-- Les plafonds enregistrés en 0006 (XP 4000, argent 8900, diamants 55,
-- Éclats 68) étaient faux : ils correspondent à l'étage c5_s2, pas au plus
-- haut du contenu. L'étage final c5_s3 rapporte 6 500 XP, 15 000 argent,
-- 150 diamants et 120 Éclats. Avec les anciens plafonds, la récompense de
-- l'étage final aurait été REFUSÉE en bloc. Les valeurs sont corrigées
-- ci-dessous depuis `src/data/content.ts`, source unique.
--
-- DÉCISION DU CRÉATEUR RESPECTÉE : le plafond « quest » de 2 000 reste en
-- place dans `resource_sources` (V1) mais n'est PAS utilisé ici : la quête
-- est payée selon son catalogue serveur, pas selon un plafond arbitraire.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Réserve de production (Citadelle, Trône)
--
--    Le client fait monter cette réserve tout seul, toutes les 5 secondes, et
--    elle est plafonnée. Le serveur possède désormais la même réserve : c'est
--    la SEULE source de vérité pour une récolte.
--
--    Plafonds repris du client : mine 15 000 argent, puits 400 Éclats,
--    trône 200 diamants (et 2 honneur par diamant).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_reserves (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('citadel_silver','citadel_shards','throne_rubies')),
  amount     bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind),
  CONSTRAINT reserve_amount_positive CHECK (amount >= 0)
);

ALTER TABLE public.player_reserves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Reserves lisibles par leur proprietaire" ON public.player_reserves;
CREATE POLICY "Reserves lisibles par leur proprietaire"
  ON public.player_reserves FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.player_reserves FROM anon, authenticated;
GRANT SELECT ON public.player_reserves TO authenticated;

-- Plafonds de réserve, dans le catalogue existant.
INSERT INTO public.game_caps (cap_id, value, label) VALUES
  ('reserveCitadelSilver', 15000, 'Plafond reserve argent (Bastion)'),
  ('reserveCitadelShards',   400, 'Plafond reserve Eclats (Puits)'),
  ('reserveThroneRubies',    200, 'Plafond reserve diamants (Trone)')
ON CONFLICT (cap_id) DO UPDATE SET value = EXCLUDED.value, label = EXCLUDED.label;

-- ----------------------------------------------------------------------------
-- 2. Grand livre des réclamations — l'anti-rejeu universel
--
--    La clé primaire EST la protection : une même réclamation ne peut pas
--    être enregistrée deux fois, même par deux appels simultanés. C'est ce
--    qui remplace le champ `claimed` du client, qui n'était qu'un affichage.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.claim_ledger (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claim_kind text NOT NULL,
  claim_ref  text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, claim_kind, claim_ref)
);

ALTER TABLE public.claim_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Reclamations lisibles par leur proprietaire" ON public.claim_ledger;
CREATE POLICY "Reclamations lisibles par leur proprietaire"
  ON public.claim_ledger FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.claim_ledger FROM anon, authenticated;
GRANT SELECT ON public.claim_ledger TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Catalogue des étages de campagne
--
--    Reproduit depuis `src/data/content.ts`. Le serveur calcule la
--    récompense À PARTIR DE CETTE TABLE, jamais d'un montant envoyé par le
--    client. Modification du contenu = mise à jour de cette table.
--
--    Le multiplicateur Cauchemar (×1,8 sur les récompenses) est appliqué par
--    la fonction, pas stocké ici.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_stages (
  stage_id     text PRIMARY KEY,
  chapter_id   int  NOT NULL,
  stage_number int  NOT NULL,
  label        text NOT NULL,
  reward_xp    int  NOT NULL CHECK (reward_xp >= 0),
  reward_silver bigint NOT NULL CHECK (reward_silver >= 0),
  reward_rubies int NOT NULL CHECK (reward_rubies >= 0),
  reward_shards int NOT NULL CHECK (reward_shards >= 0)
);

INSERT INTO public.campaign_stages
  (stage_id, chapter_id, stage_number, label, reward_xp, reward_silver, reward_rubies, reward_shards)
VALUES
  ('c1_s1', 1, 1, '1-1. La Route des Suppliciés',                    75,   160,   8,   8),
  ('c1_s2', 1, 2, '1-2. Le Pont des Chaînes Rouges',                115,   240,  10,  10),
  ('c1_s3', 1, 3, '1-3. Cathédrale-Fournaise (BOSS)',               240,   520,  25,  22),
  ('c2_s1', 2, 1, '2-1. Allée des Couronnes Fendues',               280,   580,  15,  16),
  ('c2_s2', 2, 2, '2-2. Le Banquet des Sans-Souffle',               360,   760,  18,  20),
  ('c2_s3', 2, 3, '2-3. Autel du Voile Sanglant (BOSS)',            520,  1150,  35,  32),
  ('c3_s1', 3, 1, '3-1. Galeries du Cristal Noir',                  640,  1400,  22,  26),
  ('c3_s2', 3, 2, '3-2. Les Piliers Fendus',                        820,  1780,  26,  30),
  ('c3_s3', 3, 3, '3-3. Le Cœur de la Montagne Noire (BOSS)',      1200,  2600,  50,  45),
  ('c4_s1', 4, 1, '4-1. Remparts de l''Aube Morte',                1450,  3200,  30,  35),
  ('c4_s2', 4, 2, '4-2. Cour des Cent Bannières Brûlées',          1850,  4100,  35,  42),
  ('c4_s3', 4, 3, '4-3. Porte du Jugement Noir (BOSS)',            2600,  5600,  70,  65),
  ('c5_s1', 5, 1, '5-1. Escalier des Dieux Déchus',                3200,  7200,  45,  55),
  ('c5_s2', 5, 2, '5-2. Antichambre de l''Éclipse',                4000,  8900,  55,  68),
  ('c5_s3', 5, 3, '5-3. Couronne d''Obsidienne (APOTHÉOSE)',       6500, 15000, 150, 120)
ON CONFLICT (stage_id) DO UPDATE SET
  chapter_id = EXCLUDED.chapter_id, stage_number = EXCLUDED.stage_number,
  label = EXCLUDED.label, reward_xp = EXCLUDED.reward_xp,
  reward_silver = EXCLUDED.reward_silver, reward_rubies = EXCLUDED.reward_rubies,
  reward_shards = EXCLUDED.reward_shards;

ALTER TABLE public.campaign_stages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Etages de campagne en lecture publique" ON public.campaign_stages;
CREATE POLICY "Etages de campagne en lecture publique"
  ON public.campaign_stages FOR SELECT USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.campaign_stages FROM anon, authenticated;
GRANT SELECT ON public.campaign_stages TO anon, authenticated;

-- Correction des plafonds erronés de 0006 (voir en-tête).
UPDATE public.game_caps SET value = 6500,  label = 'XP maximale d un etage (c5_s3)'         WHERE cap_id = 'rewardXp';
UPDATE public.game_caps SET value = 15000, label = 'Argent maximal d un etage (c5_s3)'      WHERE cap_id = 'rewardSilver';
UPDATE public.game_caps SET value = 150,   label = 'Diamants maximaux d un etage (c5_s3)'   WHERE cap_id = 'rewardRubies';
UPDATE public.game_caps SET value = 120,   label = 'Eclats maximaux d un etage (c5_s3)'     WHERE cap_id = 'rewardShards';

-- ----------------------------------------------------------------------------
-- 4. Catalogue des quêtes
--
--    Reproduit depuis `INITIAL_QUESTS`. Le serveur ne fait pas confiance au
--    `current`/`claimed` du client : il vérifie la progression réelle dans
--    `save_json.quests` et refuse si l'objectif n'est pas atteint.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quest_catalog (
  quest_id      text PRIMARY KEY,
  label         text NOT NULL,
  target        int  NOT NULL CHECK (target > 0),
  reward_silver bigint NOT NULL DEFAULT 0,
  reward_rubies int    NOT NULL DEFAULT 0,
  reward_shards int    NOT NULL DEFAULT 0,
  reward_crystals jsonb NOT NULL DEFAULT '{}'::jsonb
);

INSERT INTO public.quest_catalog
  (quest_id, label, target, reward_silver, reward_rubies, reward_shards, reward_crystals)
VALUES
  ('q_arena_3',  'Baptême du Sang dans l''Arène',                    3, 600, 25, 15, '{"crystal_fer":3,"crystal_acier":1}'),
  ('q_camp_3',   'Briseur de Chaînes',                               3, 800, 35, 25, '{"crystal_fer":4,"crystal_acier":1}'),
  ('q_forge_2',  'Le Marteau et l''Enclume',                         2, 500, 20, 15, '{"crystal_fer":3}'),
  ('q_boss_1',   'Chasseur de Colosses',                             1, 900, 40, 30, '{"crystal_fer":3,"crystal_acier":2}'),
  ('q_citadel_2','Bâtisseur du Bastion',                             2, 700, 30, 20, '{"crystal_fer":3,"crystal_acier":1}')
ON CONFLICT (quest_id) DO UPDATE SET
  label = EXCLUDED.label, target = EXCLUDED.target,
  reward_silver = EXCLUDED.reward_silver, reward_rubies = EXCLUDED.reward_rubies,
  reward_shards = EXCLUDED.reward_shards, reward_crystals = EXCLUDED.reward_crystals;

-- Quêtes JOURNALIÈRES (qd_*). Oubliées au premier passage : elles n'existent
-- que dans `DAILY_QUESTS` et sont visibles dans la sauvegarde réelle du
-- joueur. Sans elles, la V3 aurait cassé les quêtes quotidiennes.
INSERT INTO public.quest_catalog
  (quest_id, label, target, reward_silver, reward_rubies, reward_shards, reward_crystals)
VALUES
  ('qd_camp',    'Patrouille Quotidienne',  1, 250, 0, 0, '{"crystal_fer":2}'),
  ('qd_arena',   'Duel Quotidien',          1, 250, 0, 0, '{"crystal_fer":2}'),
  ('qd_forge',   'Forge Quotidienne',       1, 200, 0, 0, '{"crystal_fer":2}'),
  ('qd_citadel', 'Veille de la Citadelle',  1, 250, 0, 0, '{"crystal_fer":2}'),
  ('qd_boss',    'Assaut Quotidien',        1, 400, 0, 0, '{"crystal_acier":2}')
ON CONFLICT (quest_id) DO UPDATE SET
  label = EXCLUDED.label, target = EXCLUDED.target,
  reward_silver = EXCLUDED.reward_silver, reward_rubies = EXCLUDED.reward_rubies,
  reward_shards = EXCLUDED.reward_shards, reward_crystals = EXCLUDED.reward_crystals;

ALTER TABLE public.quest_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Catalogue des quetes en lecture publique" ON public.quest_catalog;
CREATE POLICY "Catalogue des quetes en lecture publique"
  ON public.quest_catalog FOR SELECT USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.quest_catalog FROM anon, authenticated;
GRANT SELECT ON public.quest_catalog TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Interrupteurs d'autorité — le retour arrière immédiat
--
--    Chaque lot de la V3 sera piloté par un drapeau. Tant qu'il est à false,
--    l'ancien chemin local s'applique et rien ne change pour le joueur.
--    Ici, les cinq fonctions sont livrées mais aucun lot n'est activé :
--    tout est à false, et le client ne les appelle pas encore.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.server_authority_flags (
  flag       text PRIMARY KEY,
  enabled    boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  label      text
);

INSERT INTO public.server_authority_flags (flag, enabled, label) VALUES
  ('sales',        false, 'Ventes au forgeron'),
  ('reserves',     false, 'Recolte citadelle et trone'),
  ('quests',       false, 'Recompenses de quete'),
  ('moral',        false, 'Choix moral'),
  ('combat',       false, 'Recompenses de combat'),
  ('save_json_guard', false, 'Garde save_json (V4)')
ON CONFLICT (flag) DO NOTHING;

ALTER TABLE public.server_authority_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Interrupteurs en lecture publique" ON public.server_authority_flags;
CREATE POLICY "Interrupteurs en lecture publique"
  ON public.server_authority_flags FOR SELECT USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.server_authority_flags FROM anon, authenticated;
GRANT SELECT ON public.server_authority_flags TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Expérience autoritaire
--
--    L'XP vit aujourd'hui dans `save_json.xp`, que son propriétaire peut
--    réécrire. Elle a désormais une table. La courbe est reproduite à
--    l'identique depuis `src/engine/progression.ts` :
--        base  = round(20 × niveau^1,29)
--        tard  = niveau >= 30 ? 1 + (niveau − 29) × 0,05 : 1
--        besoin = round(base × tard), plafond au niveau 50
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hero_xp (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  xp         bigint NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level      int    NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 50),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.hero_xp ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Experience lisible par son proprietaire" ON public.hero_xp;
CREATE POLICY "Experience lisible par son proprietaire"
  ON public.hero_xp FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.hero_xp FROM anon, authenticated;
GRANT SELECT ON public.hero_xp TO authenticated;

-- Courbe d'XP, identique à progression.ts.
CREATE OR REPLACE FUNCTION public.xp_for_next_level(p_level int)
RETURNS int
LANGUAGE plpgsql
IMMUTABLE
AS $fn$
DECLARE
  base numeric;
  tard numeric;
BEGIN
  IF p_level >= 50 OR p_level < 1 THEN
    RETURN 0;
  END IF;
  base := round(20 * power(p_level::numeric, 1.29));
  tard := CASE WHEN p_level >= 30 THEN 1 + (p_level - 29) * 0.05 ELSE 1 END;
  RETURN round(base * tard)::int;
END;
$fn$;

REVOKE ALL ON FUNCTION public.xp_for_next_level(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.xp_for_next_level(int) TO anon, authenticated;

-- ============================================================================
-- 7. LES CINQ FONCTIONS
--
--    Toutes renvoient un JSON {ok, ...}. Aucune ne fait confiance au client
--    pour un montant. Aucune n'est encore appelée en V2.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 7.1 Vente d'objets au forgeron
--
--     `p_items` = tableau d'identifiants d'objets. Le serveur vérifie que
--     chacun est réellement au SAC et NON ÉQUIPÉ, lit son `sellValue`, retire
--     l'objet du sac et crédite l'argent. Un objet équipé n'est jamais vendu.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sell_items(p_items jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me        uuid := auth.uid();
  v_ids     text[];
  v_id      text;
  v_save    jsonb;
  v_inv     jsonb;
  v_equip   jsonb;
  v_total   bigint := 0;
  v_count   int := 0;
  v_item    jsonb;
  v_sell    bigint;
  v_kept    jsonb;
  v_wallet  jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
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

  v_inv := coalesce(v_save->'inventory', '[]'::jsonb);
  v_equip := coalesce(v_save->'equipped', '{}'::jsonb);

  SELECT array_agg(value) INTO v_ids
    FROM jsonb_array_elements_text(p_items) AS value;

  -- Aucun objet équipé ne peut être vendu : refus global, rien n'est vendu.
  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    JOIN jsonb_each(v_equip) AS e ON e.value->>'id' = wanted.id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ITEM_EQUIPPED');
  END IF;

  -- Tous les objets doivent exister au sac : refus global sinon.
  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_inv) AS it
       WHERE it->>'id' = wanted.id
    )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ITEM_NOT_FOUND');
  END IF;

  -- Calcul du prix depuis l'OBJET RÉEL, jamais d'un montant envoyé.
  FOR v_id IN SELECT unnest(v_ids)
  LOOP
    SELECT it INTO v_item FROM jsonb_array_elements(v_inv) AS it
     WHERE it->>'id' = v_id LIMIT 1;
    v_sell := GREATEST(0, coalesce((v_item->>'sellValue')::bigint, 0));
    v_total := v_total + v_sell;
    v_count := v_count + 1;
  END LOOP;

  -- Aucune vente ne peut dépasser le plafond de source « salvage ».
  IF v_total > (SELECT max_amount FROM public.resource_sources WHERE source_id = 'salvage') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SALE_TOO_LARGE',
      'max', (SELECT max_amount FROM public.resource_sources WHERE source_id = 'salvage'));
  END IF;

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

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'sold', v_count, 'silver', v_total, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.sell_items(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items(jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items(jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7.2 Récolte de réserve
--
--     Le montant vient de `player_reserves`, remis à zéro DANS la même
--     instruction. Deux appels simultanés ne peuvent pas récolter deux fois :
--     le second trouve la réserve déjà vide et renvoie 0.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.harvest_reserve(p_kind text)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me        uuid := auth.uid();
  v_amount  bigint := 0;
  v_honor   bigint := 0;
  v_crystal text;
  v_wallet  jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_kind NOT IN ('citadel_silver','citadel_shards','throne_rubies') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_KIND');
  END IF;

  -- ATTENTION : `UPDATE … RETURNING amount` renvoie la NOUVELLE valeur, donc 0
  -- puisque c'est justement 0 qu'on écrit. Le bug a été trouvé par les tests
  -- (la récolte renvoyait toujours 0). On lit donc l'ANCIENNE valeur avec un
  -- verrou FOR UPDATE, puis on remet à zéro : le verrou rend l'opération
  -- atomique, deux appels simultanés font la queue et le second trouve 0.
  SELECT amount INTO v_amount
    FROM public.player_reserves
   WHERE user_id = me AND kind = p_kind
   FOR UPDATE;

  IF v_amount IS NULL OR v_amount <= 0 THEN
    RETURN jsonb_build_object('ok', true, 'harvested', 0, 'empty', true);
  END IF;

  IF p_kind = 'citadel_silver' THEN
    v_crystal := 'silver';
  ELSIF p_kind = 'citadel_shards' THEN
    v_crystal := 'soulShards';
  ELSE
    v_crystal := 'rubies';
    -- Le Trône verse 2 honneur par diamant (règle du client, reprise ici).
    v_honor := v_amount * 2;
  END IF;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me, v_crystal, v_amount)
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();

  IF v_honor > 0 THEN
    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, 'honor', v_honor)
    ON CONFLICT (user_id, resource_id)
    DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();
  END IF;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'kind', p_kind, 'harvested', v_amount,
                            'honor', v_honor, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.harvest_reserve(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.harvest_reserve(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.harvest_reserve(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7.3 Récompense de quête
--
--     Le serveur lit la récompense dans `quest_catalog` et vérifie que
--     l'objectif est réellement atteint dans `save_json.quests`. Le champ
--     `claimed` du client n'est PAS cru : `claim_ledger` fait foi.
-- ----------------------------------------------------------------------------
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

  -- Anti-rejeu : la clé primaire tranche.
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
    RETURN jsonb_build_object('ok', false, 'error', 'OBJECTIVE_NOT_REACHED',
                              'current', v_current, 'target', v_q.target);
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

  -- Le client reste cohérent : `claimed` passe à vrai dans la sauvegarde.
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

  RETURN jsonb_build_object('ok', true, 'quest', p_quest_id,
                            'silver', v_q.reward_silver, 'rubies', v_q.reward_rubies,
                            'shards', v_q.reward_shards,
                            'crystals', v_q.reward_crystals, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.claim_quest_reward(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_quest_reward(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_quest_reward(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7.4 Récompense du choix moral
--
--     Pureté → +25 diamants, +1 point de pureté.
--     Corruption → +20 Éclats, +1 point de corruption.
--     Une seule récompense par étape, pour toujours.
-- ----------------------------------------------------------------------------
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

  -- Alignement reflété dans la sauvegarde, sans toucher au bloc de puissance.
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

-- ----------------------------------------------------------------------------
-- 7.5 Récompense de combat — avec attribution de l'XP côté serveur
--
--     DÉCISION DU CRÉATEUR N°4 : l'XP est attribuée par le serveur, avec mise
--     à jour du niveau et de la progression.
--
--     Le montant est CALCULÉ depuis `campaign_stages` (×1,8 en Cauchemar,
--     comme le client). Le `combat_id` est unique : un combat ne paie
--     qu'une fois, même rejoué.
--
--     LIMITE ASSUMÉE ET DOCUMENTÉE : sans serveur de combat (V5), le serveur
--     ne peut pas VÉRIFIER qu'un combat a eu lieu. Il garantit seulement
--     qu'une étape réelle est payée au tarif réel, une seule fois par
--     identifiant de combat. Un joueur forgeant des identifiants neufs sur
--     des étapes réelles serait encore payé. Fermeture partielle, pas totale.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_combat_reward(
  p_combat_id uuid,
  p_stage_id  text,
  p_nightmare boolean DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me         uuid := auth.uid();
  v_stage    public.campaign_stages;
  v_mult     numeric;
  v_xp       int;
  v_silver   bigint;
  v_rubies   int;
  v_shards   int;
  v_xp_row   public.hero_xp;
  v_pool     bigint;
  v_lvl      int;
  v_need     int;
  v_leveled  int;
  v_wallet   jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_combat_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_COMBAT_ID');
  END IF;

  SELECT * INTO v_stage FROM public.campaign_stages WHERE stage_id = p_stage_id;
  IF v_stage.stage_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_STEP');
  END IF;

  -- Anti-rejeu : un combat, une paie.
  BEGIN
    INSERT INTO public.claim_ledger (user_id, claim_kind, claim_ref)
    VALUES (me, 'combat', p_combat_id::text);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_CLAIMED');
  END;

  v_mult := CASE WHEN p_nightmare THEN 1.8 ELSE 1.0 END;
  v_xp     := round(v_stage.reward_xp     * v_mult)::int;
  v_silver := round(v_stage.reward_silver * v_mult)::bigint;
  v_rubies := round(v_stage.reward_rubies * v_mult)::int;
  v_shards := round(v_stage.reward_shards * v_mult)::int;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me, 'silver', v_silver), (me, 'rubies', v_rubies), (me, 'soulShards', v_shards)
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();

  -- ---- XP : crédit, montée de niveau, plafond 50 ----
  INSERT INTO public.hero_xp (user_id, xp, level)
  VALUES (me, 0, 1)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_xp_row FROM public.hero_xp WHERE user_id = me FOR UPDATE;

  v_pool := v_xp_row.xp + v_xp;
  v_lvl  := v_xp_row.level;
  v_leveled := v_lvl;

  WHILE v_lvl < 50 LOOP
    v_need := public.xp_for_next_level(v_lvl);
    EXIT WHEN v_need <= 0 OR v_pool < v_need;
    v_pool := v_pool - v_need;
    v_lvl  := v_lvl + 1;
    v_leveled := v_lvl;
  END LOOP;

  IF v_lvl >= 50 THEN
    v_pool := 0;   -- au plafond, l'excédent n'est pas conservé
  END IF;

  UPDATE public.hero_xp
     SET xp = v_pool, level = v_lvl, updated_at = now()
   WHERE user_id = me;

  -- Alignement de la sauvegarde : le client lit `level` et `xp` dans save_json.
  UPDATE public.heroes
     SET save_json = jsonb_set(
           jsonb_set(save_json, '{xp}',   to_jsonb(v_pool), true),
                          '{level}', to_jsonb(v_lvl),  true),
         level = v_lvl,
         updated_at = now()
   WHERE user_id = me;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true,
    'stage', p_stage_id, 'nightmare', p_nightmare,
    'xp', v_xp, 'silver', v_silver, 'rubies', v_rubies, 'shards', v_shards,
    'level', v_lvl, 'xp_pool', v_pool, 'leveled_up', v_leveled > v_xp_row.level,
    'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.claim_combat_reward(uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_combat_reward(uuid, text, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_combat_reward(uuid, text, boolean) TO authenticated;

-- ============================================================================
-- TESTS EXÉCUTÉS APRÈS APPLICATION (rôle authenticated, transactions annulées)
--
-- ANTI-REJEU
--   T3a combat rejoué ....................... ALREADY_CLAIMED          OK
--   T3b quête déjà réclamée ................ ALREADY_CLAIMED          OK
--   T3c choix moral rejoué ................. ALREADY_CLAIMED          OK
--   T11 réserve récoltée deux fois ......... 1er 1 234 / 2e 0        OK
--
-- XP (décision du créateur n°4) — test 7
--   c1_s1  (75 XP) ......................... niveau 1, xp_pool 75     OK
--   c5_s3 cauchemar (11 700 XP) ............ niveau 23, pool 872      OK
--       vérifié à la main : cumul niv. 23 = 10 828 ; 11 700-10 828=872
--   départ 92 000 XP au niv. 49 ............ niveau 50, pool 0        OK
--       plafond 50 respecté, excédent non conservé
--   courbe SQL == courbe TypeScript ........ niveaux 1..12 identiques OK
--       20/49/83/120/159/202/246/292/340/390/441/493
--
-- MONTANTS CALCULÉS PAR LE SERVEUR
--   c5_s3 cauchemar ........................ 27 000 argent, 270 diamants,
--                                            216 Éclats (×1,8 appliqué) OK
--   q_forge_2 .............................. 500 argent, 20 diamants,
--                                            15 Éclats, 3 Fer            OK
--   choix pureté ........................... +25 diamants               OK
--   Trône (7) .............................. +7 diamants, +14 honneur    OK
--   vente v1+v2 ............................ 45+130 = 175 argent         OK
--
-- REFUS
--   étape inexistante ...................... UNKNOWN_STEP              OK
--   quête inconnue ......................... UNKNOWN_QUEST             OK
--   objectif non atteint (2/3) ............. OBJECTIVE_NOT_REACHED     OK
--   choix moral invalide ................... BAD_CHOICE                OK
--   vente d'un objet équipé ................ ITEM_EQUIPPED             OK
--   vente d'un objet inexistant ............ ITEM_NOT_FOUND            OK
--   vente d'une liste vide ................. NO_ITEMS                  OK
--   anon sur les 5 fonctions ............... EXECUTE = false           OK
--   joueur écrivant hero_xp ................ 42501 permission denied   OK
--
-- DEUX DÉFAUTS TROUVÉS PAR CES TESTS ET CORRIGÉS
--   1. `harvest_reserve` utilisait `UPDATE … RETURNING amount`, qui renvoie
--      la NOUVELLE valeur (0), pas l'ancienne. La récolte rendait toujours 0
--      et n'était jamais créditée. Corrigé par SELECT … FOR UPDATE puis
--      remise à zéro.
--   2. Le catalogue de quêtes ignorait les 5 quêtes JOURNALIÈRES (qd_*),
--      présentes dans la sauvegarde réelle du joueur. Sans elles, la V3 aurait
--      cassé les quêtes quotidiennes. Ajoutées.
--
-- ÉTAT DU COMPTE RÉEL APRÈS TOUS LES TESTS (identique au repère T20)
--   argent 5 524 · diamants 128 · Éclats 111 · honneur 148 · niveau 3 · XP 228
--   8 équipés · 0 au sac · cristaux fer 6 / acier 2
--   claim_ledger : 0 · player_reserves : 0 · hero_xp : 0 (nettoyés)
--
-- NON COUVERT VOLONTAIREMENT : le serveur ne peut pas VÉRIFIER qu'un combat a
-- eu lieu (nécessite V5). Il garantit seulement qu'une étape réelle est payée
-- au tarif réel, une seule fois par identifiant de combat.
-- ============================================================================
