-- ============================================================================
-- S-GRAVARE — MIGRATION 0007 (V0) : SAUVEGARDE DE SÛRETÉ
--
-- Rôle : photographier l'état réel AVANT toute modification des règles.
-- C'est un filet, pas une fonctionnalité : rien de ce que fait cette migration
-- n'est visible ni utilisable par un joueur.
--
-- ÉTAT PHOTOGRAPHIÉ (contrôle du 2026-11-29) :
--   argent 5 524 · diamants 128 · Éclats 111 · honneur 148
--   niveau 3 · XP 228 · 8 objets équipés · 4 lignes ressources · 2 cristaux
--
-- Les copies sont figées (`AS SELECT`, pas de vue) : une modification future
-- de `heroes` ne les fait pas bouger. C'est exactement ce qu'on veut d'un
-- point de retour.
--
-- ACCÈS : `REVOKE ALL ... FROM anon, authenticated` + RLS sans aucune règle
-- = porte fermée deux fois. Un joueur ne peut pas lire la sauvegarde des
-- autres, et le RLS refuse tout même si un GRANT revenait par erreur.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Copie figée du héros : toute la progression est dans `save_json`
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sgv_backup_2026_11 AS
SELECT gen_random_uuid() AS backup_id, user_id, hero_name, clan_tag, lineage, class_id,
       level, honor, power, atk, max_hp, def, crit, save_json, updated_at, gender,
       NOW() AS backed_up_at
FROM public.heroes;

-- ----------------------------------------------------------------------------
-- 2. Copies figées des portefeuilles et des archives de sauvegarde
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sgv_backup_resources_2026_11 AS
SELECT gen_random_uuid() AS backup_id, user_id, resource_id, amount, updated_at, NOW() AS backed_up_at
FROM public.player_resources;

CREATE TABLE IF NOT EXISTS public.sgv_backup_crystals_2026_11 AS
SELECT gen_random_uuid() AS backup_id, user_id, crystal_id, quantity, updated_at, NOW() AS backed_up_at
FROM public.crystal_wallets;

CREATE TABLE IF NOT EXISTS public.sgv_backup_snapshots_2026_11 AS
SELECT gen_random_uuid() AS backup_id, id, user_id, save_json, hero_level, reason, created_at, NOW() AS backed_up_at
FROM public.save_snapshots;

-- ----------------------------------------------------------------------------
-- 3. Repère de contrôle : l'état attendu, relisible à tout moment pour prouver
--    qu'aucune modification n'a fait bouger un solde par accident.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sgv_reference_state (
  user_id uuid PRIMARY KEY,
  silver bigint, rubies bigint, shards bigint, honor bigint,
  hero_level int, hero_xp int, save_version text,
  inventory_count int, equipped_count int,
  captured_at timestamptz DEFAULT now()
);

INSERT INTO public.sgv_reference_state
SELECT h.user_id,
       coalesce((h.save_json->>'silver')::bigint,0),
       coalesce((h.save_json->>'rubies')::bigint,0),
       coalesce((h.save_json->>'soulShards')::bigint,0),
       coalesce((h.save_json->>'honor')::bigint,0),
       coalesce((h.save_json->>'level')::int,1),
       coalesce((h.save_json->>'xp')::int,0),
       h.save_json->>'saveVersion',
       jsonb_array_length(coalesce(h.save_json->'inventory','[]'::jsonb)),
       (select count(*)::int from jsonb_each(coalesce(h.save_json->'equipped','{}'::jsonb))),
       now()
FROM public.heroes h
ON CONFLICT (user_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. Verrouillage : aucun accès joueur, ni anonyme
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.sgv_backup_2026_11 FROM anon, authenticated;
REVOKE ALL ON public.sgv_backup_resources_2026_11 FROM anon, authenticated;
REVOKE ALL ON public.sgv_backup_crystals_2026_11 FROM anon, authenticated;
REVOKE ALL ON public.sgv_backup_snapshots_2026_11 FROM anon, authenticated;
REVOKE ALL ON public.sgv_reference_state FROM anon, authenticated;

ALTER TABLE public.sgv_backup_2026_11 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgv_backup_resources_2026_11 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgv_backup_crystals_2026_11 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgv_backup_snapshots_2026_11 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgv_reference_state ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- RESTAURATION (procédure, à n'exécuter qu'en cas de besoin)
--
--   1. Vérifier l'écart :
--        SELECT * FROM public.sgv_reference_state;
--   2. Restaurer le JSON du héros depuis la copie figée :
--        UPDATE public.heroes h
--           SET save_json = b.save_json, updated_at = NOW()
--          FROM public.sgv_backup_2026_11 b
--         WHERE b.user_id = h.user_id;
--   3. Restaurer les soldes serveur :
--        DELETE FROM public.player_resources;
--        INSERT INTO public.player_resources (user_id, resource_id, amount, updated_at)
--        SELECT user_id, resource_id, amount, NOW() FROM public.sgv_backup_resources_2026_11;
--        DELETE FROM public.crystal_wallets;
--        INSERT INTO public.crystal_wallets (user_id, crystal_id, quantity, updated_at)
--        SELECT user_id, crystal_id, quantity, NOW() FROM public.sgv_backup_crystals_2026_11;
--
--   Les copies ne sont jamais écrasées par cette migration (`IF NOT EXISTS`) :
--   rejouer le fichier ne détruit pas le point de retour.
-- ----------------------------------------------------------------------------
