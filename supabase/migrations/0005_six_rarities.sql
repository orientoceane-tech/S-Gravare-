-- ============================================================================
-- S-GRAVARE — MIGRATION 0005 : SYSTÈME DE RARETÉS À SIX NIVEAUX
--
-- Cible validée : Blanc → Vert → Bleu → Violet → Légendaire → Mythique.
--
-- Le point délicat : l'ancien système comptait CINQ niveaux et n'en avait pas
-- six. Il manque donc une couleur. Deux options existaient :
--
--   Option A (retenue) : conversion nominale, un palier Bleu vide qui servira
--     aux futurs équipements de mercenaire. AUCUNE perte, AUCUN objet ne
--     change de puissance.
--
--   Option B (écartée) : éclater l'ancien « épique » en Bleu + Violet, ce qui
--     aurait changé la puissance d'objets déjà possédés par des joueurs.
--
-- Correspondance appliquée :
--   common    → white
--   rare      → green
--   epic      → purple          (le Bleu reste vide)
--   legendary → legendary
--   cursed    → mythic
--
-- L'ANCIENNE VALEUR EST CONSERVÉE dans `rarity_legacy` : la conversion reste
-- réversible, et le déblocage par niveau continue de raisonner sur l'ancienne
-- échelle (donc sur des données que la base connaît déjà).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Catalogue des raretés
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rarity_catalog (
  rarity_id     TEXT PRIMARY KEY,
  ordinal       INT  NOT NULL UNIQUE,
  label         TEXT NOT NULL,
  color_hex     TEXT NOT NULL,
  stat_mult     NUMERIC NOT NULL,
  min_hero_level INT NOT NULL,
  legacy_value  TEXT,
  can_drop      BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO public.rarity_catalog
  (rarity_id, ordinal, label, color_hex, stat_mult, min_hero_level, legacy_value, can_drop)
VALUES
  ('white',    1, 'Blanc',      '#D6D3D1', 1.00,  1, 'common',    true),
  ('green',    2, 'Vert',       '#34D399', 1.38,  1, 'rare',      true),
  ('blue',     3, 'Bleu',       '#38BDF8', 1.62, 12, NULL,        false),
  ('purple',   4, 'Violet',     '#A855F7', 1.85, 12, 'epic',      true),
  ('legendary',5, 'Légendaire', '#F59E0B', 2.50, 30, 'legendary', true),
  ('mythic',   6, 'Mythique',   '#EF4444', 3.40, 30, 'cursed',    true)
ON CONFLICT (rarity_id) DO NOTHING;

ALTER TABLE public.rarity_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Catalogue raretes en lecture publique" ON public.rarity_catalog;
CREATE POLICY "Catalogue raretes en lecture publique"
  ON public.rarity_catalog
  FOR SELECT
  USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.rarity_catalog FROM anon, authenticated;
GRANT SELECT ON public.rarity_catalog TO anon, authenticated;

-- Le palier bleu existe mais ne peut pas encore tomber : aucun objet existant
-- ne doit y être projeté, sinon certaines pièces gagneraient en puissance.
UPDATE public.rarity_catalog SET can_drop = false WHERE rarity_id = 'blue';

-- ----------------------------------------------------------------------------
-- 2. Fonctions de conversion, réversibles
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rarity_new_to_legacy(p_rarity TEXT)
RETURNS TEXT LANGUAGE sql STABLE
AS $$
  SELECT COALESCE(
    (SELECT legacy_value FROM public.rarity_catalog WHERE rarity_id = p_rarity),
    -- Le Bleu n'a pas d'équivalent : on le rapporte sur l'ancien « rare »,
    -- qui partage le même niveau de déblocage.
    CASE WHEN p_rarity = 'blue' THEN 'rare' ELSE 'common' END
  );
$$;

CREATE OR REPLACE FUNCTION public.rarity_legacy_to_new(p_legacy TEXT)
RETURNS TEXT LANGUAGE sql STABLE
AS $$
  SELECT COALESCE(
    (SELECT rarity_id FROM public.rarity_catalog WHERE legacy_value = p_legacy),
    'white'
  );
$$;

REVOKE ALL ON FUNCTION public.rarity_new_to_legacy(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rarity_legacy_to_new(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rarity_new_to_legacy(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rarity_legacy_to_new(TEXT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Migration de la sauvegarde : réécriture des raretés d'équipement.
--
--    On parcourt les objets portés et rangés, on conserve l'ancienne valeur
--    dans `rarityLegacy`, et on écrit la nouvelle. Aucun autre champ n'est
--    touché : statistiques, raffinage, Éveil et cristaux restent intacts.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  r       RECORD;
  v_map   JSONB;
  v_items JSONB;
  v_slots JSONB;
BEGIN
  SELECT jsonb_object_agg(legacy_value, rarity_id) INTO v_map
    FROM public.rarity_catalog WHERE legacy_value IS NOT NULL;

  FOR r IN SELECT user_id, save_json FROM public.heroes LOOP
    v_items := COALESCE(r.save_json->'inventory', '[]'::jsonb);
    v_slots := COALESCE(r.save_json->'equipped', '{}'::jsonb);

    UPDATE public.heroes h
       SET save_json = jsonb_set(
             jsonb_set(
               jsonb_set(
                 h.save_json,
                 '{inventory}',
                 (
                   SELECT COALESCE(jsonb_agg(
                     CASE
                       WHEN it->>'rarity' IS NULL THEN it
                       ELSE (it - 'rarity')
                            || jsonb_build_object('rarity', v_map->(it->>'rarity'))
                            || jsonb_build_object('rarityLegacy', it->>'rarity')
                     END), '[]'::jsonb)
                   FROM jsonb_array_elements(v_items) AS it
                 ),
                 false
               ),
               '{equipped}',
               (
                 SELECT COALESCE(jsonb_object_agg(
                   key,
                   CASE
                     WHEN value->>'rarity' IS NULL THEN value
                     ELSE (value - 'rarity')
                          || jsonb_build_object('rarity', v_map->(value->>'rarity'))
                          || jsonb_build_object('rarityLegacy', value->>'rarity')
                   END), '{}'::jsonb)
                 FROM jsonb_each(v_slots)
               ),
               false
             ),
             '{saveVersion}', '3'::jsonb, false
           )
     WHERE h.user_id = r.user_id;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Contrôle final : aucune rareté ancienne ne doit subsister en surface.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  leftovers INT;
BEGIN
  SELECT count(*) INTO leftovers
    FROM public.heroes h,
         jsonb_array_elements(COALESCE(h.save_json->'inventory', '[]'::jsonb)) it
   WHERE it->>'rarity' IN ('common', 'rare', 'epic', 'legendary', 'cursed');

  IF leftovers > 0 THEN
    RAISE EXCEPTION 'Des raretés anciennes subsistent dans les inventaires.';
  END IF;
END $$;
