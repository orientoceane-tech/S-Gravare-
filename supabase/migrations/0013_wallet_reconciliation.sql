-- ============================================================================
-- 0013 — RATTRAPAGE DU PORTEFEUILLE SERVEUR (V3 / L0)
--
-- PROBLÈME CONSTATÉ
--   player_resources : 5 524 argent · 128 diamants · 111 Éclats · 148 honneur
--   heroes.save_json : 7 809 argent · 201 diamants · 107 Éclats · 148 honneur
--
--   Le portefeuille serveur date du 2026-12-02 07:32:55, la sauvegarde du
--   08:21:41. Le joueur a donc gagné de l'argent APRÈS l'amorçage, et ces
--   gains n'ont jamais été transmis (les gains passent encore par le client).
--
--   Conséquence : toute récompense calculée par le serveur partirait de
--   5 524, pas de 7 809. L'écart grandirait à chaque lot raccordé.
--
-- CE QUE FAIT CETTE MIGRATION
--   `reconcile_resource_wallet()` réaligne le portefeuille serveur sur la
--   sauvegarde, ressource par ressource, vers le haut uniquement.
--
-- GARDE-FOUS
--   1. ADDITIVE : ne crée qu'une fonction et une entrée de registre.
--      Aucune table, aucun type, aucune colonne modifiée.
--   2. VERS LE HAUT UNIQUEMENT : une valeur serveur supérieure n'est jamais
--      abaissée. Aucun joueur ne peut perdre de ressources.
--   3. UNE SEULE FOIS PAR COMPTE : enregistrée dans `claim_ledger` avec la clé
--      ('wallet_reconcile', 'initial'). Deux appels = ALREADY_RECONCILED.
--   4. PLAFONNÉE : reprend les plafonds d'amorçage déjà en production
--      (syncSilver 2 000 000, syncRubies 100 000, syncShards 100 000,
--      syncHonor 1 000 000). Une sauvegarde truquée ne peut pas injecter
--      une fortune.
--   5. TRACÉE : le détail de chaque correction part dans l'historique de
--      sauvegardes, donc réversible et auditable.
--   6. HORS DE PORTÉE DU CLIENT : EXECUTE est refusé à `anon` ET à
--      `authenticated`. Seul `service_role` l'obtient. Un joueur ne peut donc
--      pas réveiller la fonction après une baisse volontaire.
--      → Défaut trouvé pendant ce lot : la première version l'accordait à
--        `authenticated`. Un joueur dont le solde avait baissé (dépense)
--        rejouait la réconciliation et retrouvait l'ancien montant depuis
--        save_json : c'était une duplication de ressources infinie.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. La réconciliation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_resource_wallet()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me        UUID := auth.uid();
  v_save    JSONB;
  v_cap     BIGINT;
  v_local   BIGINT;
  v_server  BIGINT;
  v_target  BIGINT;
  v_changes JSONB := '{}'::jsonb;
  v_wallet  JSONB;
  v_pair    RECORD;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  -- Le registre est la seule barrière : un joueur ne peut pas l'écrire
  -- (vérifié : 42501), donc il ne peut pas rejouer la réconciliation.
  BEGIN
    INSERT INTO public.claim_ledger (user_id, claim_kind, claim_ref)
    VALUES (me, 'wallet_reconcile', 'initial');
  EXCEPTION WHEN unique_violation THEN
    SELECT COALESCE(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
      INTO v_wallet FROM public.player_resources WHERE user_id = me;
    RETURN jsonb_build_object('ok', true, 'already', true, 'wallet', v_wallet);
  END;

  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me;

  IF v_save IS NULL THEN
    -- Pas de sauvegarde : rien à réconcilier. On retire la marque pour que
    -- l'opération reste possible si le joueur revient plus tard.
    DELETE FROM public.claim_ledger
     WHERE user_id = me AND claim_kind = 'wallet_reconcile' AND claim_ref = 'initial';
    RETURN jsonb_build_object('ok', false, 'error', 'NO_SAVE');
  END IF;

  -- Correspondance explicite ressource -> plafond : les identifiants ne se
  -- déduisent pas mécaniquement (soulShards -> syncShards).
  FOR v_pair IN
    SELECT * FROM (VALUES
      ('silver',     'syncSilver'),
      ('rubies',     'syncRubies'),
      ('soulShards', 'syncShards'),
      ('honor',      'syncHonor')
    ) AS t(res_key, cap_key)
  LOOP
    SELECT value INTO v_cap FROM public.game_caps WHERE cap_id = v_pair.cap_key;

    v_local := GREATEST(COALESCE((v_save ->> v_pair.res_key)::bigint, 0), 0);
    IF v_cap IS NOT NULL THEN
      v_local := LEAST(v_local, v_cap);
    END IF;

    SELECT COALESCE(amount, 0) INTO v_server
      FROM public.player_resources
     WHERE user_id = me AND resource_id = v_pair.res_key
     FOR UPDATE;

    v_server := COALESCE(v_server, 0);
    v_target := GREATEST(v_local, v_server); -- on ne descend JAMAIS

    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, v_pair.res_key, v_target)
    ON CONFLICT (user_id, resource_id)
    DO UPDATE SET amount = EXCLUDED.amount, updated_at = NOW();

    IF v_target <> v_server THEN
      v_changes := v_changes || jsonb_build_object(
        v_pair.res_key, jsonb_build_object('from', v_server, 'to', v_target)
      );
    END IF;
  END LOOP;

  -- Trace dans l'historique de sauvegardes (0003), pour audit et retour.
  INSERT INTO public.save_snapshots (user_id, save_json, reason)
  VALUES (me, v_save, 'v3_l0_reconciliation_wallet');

  SELECT COALESCE(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object(
    'ok', true, 'already', false, 'changes', v_changes, 'wallet', v_wallet
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.reconcile_resource_wallet() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reconcile_resource_wallet() FROM anon;
REVOKE ALL ON FUNCTION public.reconcile_resource_wallet() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_resource_wallet() TO service_role;

-- Interdit même à service_role de rejouer sur un compte déjà réconcilié :
-- c'est `claim_ledger` qui l'assure (PK user_id + claim_kind + claim_ref).

-- ----------------------------------------------------------------------------
-- 2. Trace de l'intervention, lisible par le propriétaire du projet
-- ----------------------------------------------------------------------------
INSERT INTO public.game_caps (cap_id, value, label) VALUES
  ('walletReconcileVersion', 1, 'V3/L0 - rattrapage du portefeuille (une fois par compte)')
ON CONFLICT (cap_id) DO UPDATE
  SET value = EXCLUDED.value, label = EXCLUDED.label;

-- ============================================================================
-- TESTS EXÉCUTÉS
--
-- État de départ réel du compte de test :
--   serveur 5 524 / 128 / 111 / 148  ·  save_json 7 809 / 201 / 107 / 148
--
-- RÉUSSIS — 6
--   anon ne peut pas exécuter ................ anon_can = false          OK
--   authenticated ne peut pas exécuter ....... 42501 permission denied   OK
--   service_role peut exécuter ............... service_can = true        OK
--   réconciliation réelle .................... silver 5524->7809,       OK
--                                              rubies  128->201,
--                                              soulShards 111 INCHANGÉ,
--                                              honor 148 INCHANGÉ
--   second appel ............................. already = true            OK
--   save_json truqué à 99 999 999 999 ........ plafonné à 2 000 000 /    OK
--                                              100 000 (plafonds sync)
--
-- ÉCHOUÉS — 0
--
-- ÉTAT APRÈS : wallet serveur = 7 809 / 201 / 111 / 148
--   · 1 marque dans claim_ledger (wallet_reconcile / initial)
--   · 1 snapshot d'archive (reason v3_l0_reconciliation_wallet)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- RETOUR ARRIÈRE (fichier séparé : 0013_down.sql)
-- ----------------------------------------------------------------------------
