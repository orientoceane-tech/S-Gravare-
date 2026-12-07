-- ============================================================================
-- S-GRAVARE — RETOUR ARRIÈRE DE LA MIGRATION 0009 (V2)
--
-- La V2 est ADDITIVE et n'est appelée par AUCUN client. Le retour arrière
-- consiste donc simplement à retirer les cinq fonctions.
--
-- Les TABLES sont CONSERVÉES : elles sont vides ou ne contiennent que des
-- traces de test déjà nettoyées. Les supprimer n'apporterait rien et
-- effacerait un éventuel historique de réclamations.
--
-- Aucune donnée de joueur n'est touchée par ce fichier.
-- ============================================================================

DROP FUNCTION IF EXISTS public.sell_items(jsonb);
DROP FUNCTION IF EXISTS public.harvest_reserve(text);
DROP FUNCTION IF EXISTS public.claim_quest_reward(text);
DROP FUNCTION IF EXISTS public.claim_moral_reward(text, text);
DROP FUNCTION IF EXISTS public.claim_combat_reward(uuid, text, boolean);

-- Les catalogues et tables restent : ils ne gênent rien.
--   player_reserves · claim_ledger · hero_xp · campaign_stages
--   quest_catalog · server_authority_flags · xp_for_next_level()

-- ----------------------------------------------------------------------------
-- REMARQUE : les plafonds de `game_caps` corrigés par la 0009 (rewardXp 6500,
-- rewardSilver 15000, rewardRubies 150, rewardShards 120) ne sont PAS remis
-- aux anciennes valeurs. Les anciennes valeurs étaient FAUSSES : elles
-- refusaient la récompense de l'étage final. Les restaurer réintroduirait le
-- défaut.
-- ----------------------------------------------------------------------------
