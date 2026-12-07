-- ============================================================================
-- RETOUR ARRIÈRE DE LA 0013 (V3 / L0)
--
-- IMPORTANT : ne pas remettre le portefeuille à 5 524 / 128. Ce serait
-- appauvrir le joueur (voir 0013). Le retour arrière retire seulement la
-- fonction et la marque de journal ; les soldes CORRIGÉS restent en place.
--
-- Pour restaurer l'état exact d'avant, utiliser le snapshot archivé :
--   select save_json from public.save_snapshots
--    where reason = 'v3_l0_reconciliation_wallet' and user_id = '<uid>';
-- ============================================================================

DROP FUNCTION IF EXISTS public.reconcile_resource_wallet();

DELETE FROM public.game_caps WHERE cap_id = 'walletReconcileVersion';

-- Optionnel : effacer la marque pour permettre une nouvelle réconciliation.
-- À n'exécuter qu'en connaissance de cause.
-- DELETE FROM public.claim_ledger
--  WHERE claim_kind = 'wallet_reconcile' AND claim_ref = 'initial';
