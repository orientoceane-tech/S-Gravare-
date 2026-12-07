-- ============================================================================
-- S-GRAVARE — MIGRATION 0003 : SÉPARATION PUBLIC / PRIVÉ
--
-- Objectif : la sauvegarde complète (save_json) ne doit plus JAMAIS être
-- lisible par un autre joueur, ni par un visiteur non connecté.
--
-- AVANT : public.heroes mélangeait le profil public d'Arène (nom, niveau,
--          puissance) et la sauvegarde privée (inventaire, ressources) dans
--          la même ligne, avec une politique SELECT `USING (true)`.
--          N'importe qui pouvait donc lire l'intégralité de la progression
--          de n'importe quel joueur, y compris sans compte.
--
-- APRÈS : * public.hero_public  = vue publique, colonnes d'affichage seulement
--         * public.heroes       = sauvegarde privée, lisible par son seul
--                                 propriétaire
--         * public.save_snapshots = historique des 10 dernières sauvegardes
--
-- AUCUNE DONNÉE N'EST SUPPRIMÉE NI MODIFIÉE. Seule la visibilité change.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Genre du héros : passe du JSON privé à une colonne publique.
--    (L'Arène affichait jusqu'ici le portrait correct en lisant save_json.)
-- ----------------------------------------------------------------------------
ALTER TABLE public.heroes
  ADD COLUMN IF NOT EXISTS gender TEXT;

UPDATE public.heroes
   SET gender = COALESCE(NULLIF(save_json->>'gender', ''), 'homme')
 WHERE gender IS NULL;

ALTER TABLE public.heroes
  ALTER COLUMN gender SET DEFAULT 'homme';

-- ----------------------------------------------------------------------------
-- 2. Vue publique : uniquement les données nécessaires à l'Arène, au
--    classement et à l'affichage des rivaux. Aucune ressource, aucun
--    inventaire, aucun historique.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.hero_public AS
SELECT
  user_id,
  hero_name,
  clan_tag,
  lineage,
  class_id,
  gender,
  level,
  honor,
  power,
  atk,
  max_hp,
  def,
  crit,
  updated_at
FROM public.heroes;

COMMENT ON VIEW public.hero_public IS
  'Profil public S-GRAVARE : colonnes d''affichage uniquement. Aucune donnée privée.';

REVOKE ALL ON public.hero_public FROM PUBLIC;
GRANT SELECT ON public.hero_public TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Fermeture de la lecture publique de la sauvegarde privée.
--    La politique `USING (true)` est remplacée par une politique de
--    propriétaire. L'écriture reste limitée à sa propre ligne.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Lecture publique des profils pour Arene et Classement"
  ON public.heroes;
DROP POLICY IF EXISTS "Lecture publique des profils pour Arène et Classement"
  ON public.heroes;

DROP POLICY IF EXISTS "Sauvegarde lisible par son seul proprietaire" ON public.heroes;
CREATE POLICY "Sauvegarde lisible par son seul proprietaire"
  ON public.heroes
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Mise a jour de son propre heros" ON public.heroes;
CREATE POLICY "Mise a jour de son propre heros"
  ON public.heroes
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Insertion de son propre heros" ON public.heroes;
CREATE POLICY "Insertion de son propre heros"
  ON public.heroes
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 4. Historique des sauvegardes : 10 dernières versions par joueur.
--    Aujourd'hui save_json est écrasé à chaque sauvegarde : une erreur de
--    migration ou une fausse manipulation ne laisse aucun recours.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.save_snapshots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  save_json   JSONB NOT NULL,
  hero_level  INT,
  reason      TEXT NOT NULL DEFAULT 'autosave',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_save_snapshots_user_created
  ON public.save_snapshots (user_id, created_at DESC);

ALTER TABLE public.save_snapshots ENABLE ROW LEVEL SECURITY;

-- Le joueur consulte ses propres sauvegardes, et rien d'autre.
DROP POLICY IF EXISTS "Historique lisible par son proprietaire" ON public.save_snapshots;
CREATE POLICY "Historique lisible par son proprietaire"
  ON public.save_snapshots
  FOR SELECT
  USING (auth.uid() = user_id);

-- Aucune politique INSERT : l'écriture passe exclusivement par le
-- déclencheur ci-dessous (SECURITY DEFINER), jamais par le client.
REVOKE INSERT, UPDATE, DELETE ON public.save_snapshots FROM anon, authenticated;

-- Archivage de la version précédente avant chaque écriture.
CREATE OR REPLACE FUNCTION public.archive_hero_save()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.save_json IS NOT DISTINCT FROM OLD.save_json THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.save_snapshots (user_id, save_json, hero_level, reason)
  VALUES (OLD.user_id, OLD.save_json, OLD.level, 'autosave');

  -- On ne conserve que les 10 versions les plus récentes par joueur.
  DELETE FROM public.save_snapshots s
   WHERE s.user_id = OLD.user_id
     AND s.id NOT IN (
       SELECT x.id FROM public.save_snapshots x
        WHERE x.user_id = OLD.user_id
        ORDER BY x.created_at DESC
        LIMIT 10
     );

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_archive_hero_save ON public.heroes;
CREATE TRIGGER trg_archive_hero_save
  BEFORE UPDATE ON public.heroes
  FOR EACH ROW
  EXECUTE FUNCTION public.archive_hero_save();

-- ----------------------------------------------------------------------------
-- 5. Contrôle final (lecture seule, aucune écriture).
--    Résultat attendu : la politique publique de heroes a disparu.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  public_reads INT;
BEGIN
  SELECT count(*) INTO public_reads
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'heroes'
     AND cmd = 'SELECT'
     AND qual = 'true';

  IF public_reads > 0 THEN
    RAISE EXCEPTION 'La lecture publique de heroes est encore active.';
  END IF;
END $$;
