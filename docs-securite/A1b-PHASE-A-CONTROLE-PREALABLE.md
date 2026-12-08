# Contrôle préalable d'autorisation — migration `source`

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `03f9563`
**Mode :** **LECTURE SEULE ET PRÉPARATION** — aucune migration appliquée, aucune écriture SQL, aucun fichier modifié, aucune opération Git
**Project ref :** `mpihbxbyzbfwvoprbuph`

---

# SYNTHÈSE — TROIS DÉCOUVERTES QUI CHANGENT LA DONNE

| # | Découverte | Conséquence |
|---|---|---|
| **1** | **Aucun `config.toml` — projet Supabase non lié** | **la CLI ne peut pas appliquer la migration** ; elle passera par le connecteur |
| **2** | **Le dépôt a 14 fichiers, le registre 34 entrées — aucun nom ne correspond** | **risque de collision FICHIER : nul ; collision REGISTRE : nul ; cohérence : rompue** |
| **3** | **Les versions du registre sont des horodatages, pas des préfixes** | **`0016` ne peut pas entrer en collision**, mais **ne sera pas reconnu par `db push`** |

> ## **L'identifiant `0016` est libre. Mais il n'a jamais été un identifiant de registre — c'est une convention de dépôt.**

---

# 1. REGISTRE DES MIGRATIONS

## 1.1 Le prochain identifiant disponible

**Côté dépôt** — fichiers présents :

| Séquence | Fichier | Statut |
|---|---|---|
| `0001` … `0013` | 13 fichiers | présents |
| **`0014`** | `0014_sell_items_distinct` | présent — **exécuté, non tracé** |
| **`0015`** | — | ✅ **LIBRE dans le dépôt** |
| **`0016`** | — | ✅ **libre** |

> ⚠️ **`0015` avait été réservé dans la conception A1b pour `sale_ledger`.** **Le prendre pour `source` créerait une collision de NUMÉRO avec un chantier documenté mais non démarré.**

## 1.2 La comparaison dépôt ↔ registre — **faite ligne à ligne**

| # | Fichier du dépôt | Version enregistrée | Nom enregistré | Correspond ? |
|---:|---|---|---|---|
| 1 | `0001_base_schema` | `20261130130638` | `base_multiplayer_schema` | ⚠️ **nom différent** |
| 2 | `0002_roles_and_admin_space` | `20261130130653` | `roles_and_admin_space` | ⚠️ **suffixe identique** |
| 3 | — | `20261201071148` | **`enforce_mute_on_chat`** | 🔴 **ABSENT du dépôt** |
| 4 | — | `20261201071527` | **`announcements_updated_at`** | 🔴 **ABSENT du dépôt** |
| 5 | `0003_public_private_split` | `20261202052714` | `public_private_split` | ✅ **correspond** |
| 6 | — | `20261202052727` | **`harden_hero_public_view`** | 🔴 **ABSENT du dépôt** |
| 7 | — | `20261202052739` | **`hero_public_readable_profiles`** | 🔴 **ABSENT du dépôt** |
| 8 | `0004_crystal_wallet_authority` | `20261202053347` | `crystal_wallet_authority` | ✅ **correspond** |
| 9 | — | `20261202053406` | **`fix_crystal_fusion_direction`** | 🔴 **ABSENT du dépôt** |
| 10 | `0005_six_rarities` | `20261202053529` | `six_rarities` | ✅ **correspond** |
| 11 | — | `20261202053540` | **`fix_save_version_flag`** | 🔴 **ABSENT du dépôt** |
| 12 | `0006_resource_authority` | `20261202054557` | `resource_authority` | ✅ **correspond** |
| 13 | — | `20261202054604` | **`resource_authority_functions`** | 🔴 **ABSENT du dépôt** |
| 14 | — | `20261202054610` | **`grant_combat_rewards`** | 🔴 **ABSENT du dépôt** |
| 15 | — | `20261202054654` | **`claim_initial_resources`** | 🔴 **ABSENT du dépôt** |
| 16 | — | `20261202055052` | **`audit_item_duplicates`** | 🔴 **ABSENT du dépôt** |
| 17 | `0007_pre_securisation_backup` | `20261202075302` | `v0_safety_backup` | ⚠️ **nom différent** |
| 18 | — | `20261202075316` | **`v1_ledger_tables`** | 🔴 **ABSENT du dépôt** |
| 19 | — | `20261202075324` | `v1_harden_apply_resource_op` | 🔴 **ABSENT** |
| 20 | — | `20261202075335` | `v1_harden_apply_crystal_op` | 🔴 **ABSENT** |
| 21 | — | `20261202075343` | `v1_initial_crystals_and_deprecations` | 🔴 **ABSENT** |
| 22 | — | `20261202081046` | `v2_ledger_tables` | 🔴 **ABSENT** |
| 23 | — | `20261202081056` | `v2_catalogs` | 🔴 **ABSENT** |
| 24 | — | `20261202081100` | `v2_xp_curve` | 🔴 **ABSENT** |
| 25 | — | `20261202081117` | `v2_sell_and_harvest` | 🔴 **ABSENT** |
| 26 | — | `20261202081127` | `v2_quest_and_moral` | 🔴 **ABSENT** |
| 27 | — | `20261202081134` | `v2_combat_reward` | 🔴 **ABSENT** |
| 28 | — | `20261202081217` | `v2_daily_quests` | 🔴 **ABSENT** |
| 29 | — | `20261202081317` | `v2_fix_harvest_returning` | 🔴 **ABSENT** |
| 30 | `0008_resource_rpc_hardening` | `20261202131231` | **`v3_l1_sell_items_shards`** | 🔴 **contenu discordant** |
| 31 | — | `20261202131842` | `v3_l3_quest_hardening` | 🔴 **ABSENT** |
| 32 | `0011_quest_reward_hardening` | `20261202131849` | `v3_l3_claim_quest_reward` | ⚠️ **proche** |
| 33 | `0012_moral_reward_hardening` | `20261202132222` | `v3_l4_moral_hardening` | ✅ **correspond** |
| 34 | `0013_wallet_reconciliation` | `20261202173118` | `v3_l0_wallet_reconciliation` | ✅ **correspond** |
| — | **`0009_server_ledger`** | **AUCUNE** | **—** | 🔴 **ABSENT DU REGISTRE** |
| — | **`0010_sell_items_shards`** | **AUCUNE** | **—** | 🔴 **ABSENT DU REGISTRE** |
| — | **`0014_sell_items_distinct`** | **AUCUNE** | **—** | 🔴 **ABSENT DU REGISTRE** |

## 1.3 Le bilan — sans enjolivement

| Indicateur | Valeur |
|---|---|
| **Fichiers principaux du dépôt** | **14** |
| **Entrées du registre** | **34** |
| **Fichiers sans entrée au registre** | **3** — `0009`, `0010`, **`0014`** |
| **Entrées sans fichier correspondant** | **20** |
| **Correspondances exactes (nom identique)** | **5** sur 14 |
| **Correspondances approximatives** | **6** |
| **Renumérotations** | **1 confirmée** — `0008_resource_rpc_hardening` ↔ `v3_l1_sell_items_shards` |

> ## 🔴 **Le registre et le dépôt décrivent DEUX HISTOIRES DIFFÉRENTES.**
>
> **`0009_server_ledger` — qui crée `hero_xp` et `claim_combat_reward`, le cœur de cette mission — n'est PAS dans le registre.**

## 1.4 Pourquoi la CLI ne peut pas appliquer

**Mesuré :**

| Élément | Valeur |
|---|---|
| `supabase/config.toml` | ❌ **ABSENT** |
| `supabase/schema.sql` | présent (autre chose) |
| **Conséquence** | **`supabase db push` ne peut pas cibler ce projet** |

**Preuves sur le registre :**

| Indicateur | Valeur | Interprétation |
|---|---|---|
| `statements` renseignés | **34/34** | écrits par le **Dashboard** ou la CLI |
| `created_by` | `orientoceane39@gmail.com` sur **34/34** | ✅ **pas un rôle de service** |
| `idempotency_key` | **0/34** | ⚠️ **une migration `db push` en génère une** |

> **L'absence totale d'`idempotency_key` et la présence de `created_by` pointent vers le Dashboard.** **Cela expliquerait pourquoi `0014` n'a pas été tracée.**
>
> **Je ne peux pas l'affirmer — je n'ai pas accès au journal d'audit.** **C'est une déduction, pas une mesure.**

## 1.5 La collision — réponse aux quatre questions

| Question | Réponse |
|---|---|
| **Doublons de fichier ?** | ❌ **AUCUN** — `0015` et `0016` libres dans le dépôt |
| **Migrations absentes du registre ?** | 🔴 **3** — `0009`, `0010`, `0014` |
| **Divergences ?** | 🔴 **20 entrées sans fichier**, 5 correspondances exactes sur 14 |
| **Collision possible pour la nouvelle migration ?** | ✅ **NON** — ni en numéro de fichier, ni en version de registre |

**Pourquoi `0016` ne peut pas entrer en collision :**

| Espace de noms | Contenu | `0016` y figure ? |
|---|---|---|
| **Noms de fichiers du dépôt** | `0001` … `0014` | ❌ **non — libre** |
| **`version` du registre** | horodatages `20261202…` | ❌ **impossible par construction** |

> ✅ **Aucune collision possible.**
> ⚠️ **Mais `0016` ne sera jamais reconnu par `db push` comme une migration du registre — puisque le dépôt n'est de toute façon pas relié.**

## 1.6 Une collision de NUMÉRO que je dois signaler

> ## ⚠️ **`0015` est réservé par un chantier documenté (`0015_sale_ledger`, conception `60d68f8` + `8fad448`).**
>
> **Prendre `0015` pour `source` créerait un conflit avec cette conception.** **D'où `0016`.**

**Mais cela crée une **dette de numérotation** : `0015` restera un trou jusqu'à ce que `sale_ledger` soit écrit.

---

# 2. LE TEST T-SRC-3

## 2.1 Le scénario exact

**Objectif : prouver que `claim_combat_reward` fonctionne après l'ajout de `source`, sans laisser aucune trace.**

```sql
BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- ÉTAPE 0 — Le compte de test. On utilise le compte réel be4a0110…
--           (claim_combat_reward s'appuie sur auth.uid()).
-- ───────────────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  json_build_object('sub', 'be4a0110-818f-4a88-9c2f-a03a7512ef2d',
                    'role', 'authenticated')::text, true);

SET LOCAL ROLE authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- ÉTAPE 1 — EMPREINTES AVANT. Sous verrou, pour une lecture cohérente.
-- ───────────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE t_src3_avant ON COMMIT DROP AS
SELECT
  (SELECT count(*) FROM public.hero_xp)                                     AS n_hero_xp_avant,
  (SELECT count(*) FROM public.claim_ledger)                                AS n_claim_avant,
  (SELECT md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id))
     FROM public.heroes h)                                                  AS emp_heroes_avant,
  (SELECT md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY p.user_id, p.resource_id))
     FROM public.player_resources p)                                        AS emp_pr_avant,
  (SELECT md5(string_agg(to_jsonb(c)::text, E'\n' ORDER BY c.user_id, c.crystal_id))
     FROM public.crystal_wallets c)                                          AS emp_cw_avant,
  (SELECT count(*) FROM public.save_snapshots)                              AS n_snap_avant;

SELECT * FROM t_src3_avant;

-- ───────────────────────────────────────────────────────────────────────────
-- ÉTAPE 2 — L'APPEL. p_combat_id neuf, étape valide, pas de nightmare.
-- ───────────────────────────────────────────────────────────────────────────
SELECT public.claim_combat_reward(
         gen_random_uuid()::uuid,   -- p_combat_id neuf
         'c1_s1',                    -- étape réelle de campaign_stages
         false                       -- pas nightmare
       ) AS resultat;

-- ───────────────────────────────────────────────────────────────────────────
-- ÉTAPE 3 — LES CONTRÔLES. C'est ici que %ROWTYPE et SELECT * INTO sont prouvés.
-- ───────────────────────────────────────────────────────────────────────────
-- 3a. La fonction a répondu ok:true (pas de 42703 / 42804 / 42P01)
-- 3b. source = 'server'
SELECT user_id, xp, level, source
  FROM public.hero_xp
 WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
--   Attendu : 1 ligne, source = 'server', level cohérent, xp cohérent

-- 3c. Les DELTAS, pas les valeurs absolues
SELECT
  (SELECT n_hero_xp_avant FROM t_src3_avant)                              AS hx_avant,
  (SELECT count(*) FROM public.hero_xp)                                    AS hx_apres,
  (SELECT n_claim_avant FROM t_src3_avant)                                 AS cl_avant,
  (SELECT count(*) FROM public.claim_ledger)                               AS cl_apres,
  (SELECT n_snap_avant FROM t_src3_avant)                                  AS snap_avant,
  (SELECT count(*) FROM public.save_snapshots)                             AS snap_apres;
--   Attendu : hx +1 · claim +1 · snapshots +1 (trg_archive_hero_save s'est déclenché)

-- 3d. Les empreintes qui NE DOIVENT PAS bouger
SELECT
  (SELECT emp_heroes_avant FROM t_src3_avant) AS emp_heroes_avant,
  (SELECT md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id))
     FROM public.heroes h)                    AS emp_heroes_apres;
--   ⚠️ NE DOIVENT PAS être comparées : heroes EST modifié par la fonction (:757)
--      Cette colonne sert à DOCUMENTER le changement attendu, pas à le refuser.

-- ───────────────────────────────────────────────────────────────────────────
-- ÉTAPE 4 — ROLLBACK. Aucun effet durable.
-- ───────────────────────────────────────────────────────────────────────────
ROLLBACK;

-- ───────────────────────────────────────────────────────────────────────────
-- ÉTAPE 5 — VÉRIFICATION APRÈS ROLLBACK. Tout doit être revenu.
-- ───────────────────────────────────────────────────────────────────────────
SELECT
  (SELECT count(*) FROM public.hero_xp)          AS hx_apres_rollback,
  (SELECT count(*) FROM public.claim_ledger)     AS cl_apres_rollback,
  (SELECT count(*) FROM public.save_snapshots)   AS snap_apres_rollback,
  (SELECT md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id))
     FROM public.heroes h)                       AS emp_heroes_apres_rollback,
  (SELECT md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY p.user_id, p.resource_id))
     FROM public.player_resources p)             AS emp_pr_apres_rollback,
  (SELECT md5(string_agg(to_jsonb(c)::text, E'\n' ORDER BY c.user_id, c.crystal_id))
     FROM public.crystal_wallets c)              AS emp_cw_apres_rollback;
-- Attendu : hx 0 · cl 1 · snap 10 · emp_heroes b5a6ced7… · emp_pr 59fabca7… · emp_cw dc710595…
```

## 2.2 Ce que ce test prouve — colonne par colonne

| # | Ce qui est vérifié | Où |
|---|---|---|
| **1** | **`%ROWTYPE`** — `v_xp_row public.hero_xp` accepte la 5ᵉ colonne | **implicitement : si le type était incohérent, l'étape 2 lèverait `42804`** |
| **2** | **`SELECT * INTO v_xp_row`** — la 5ᵉ colonne entre dans la variable | **idem — `42703` ou `42P01` sinon** |
| **3** | **`DEFAULT 'server'`** | **étape 3b : `source = 'server'`** |
| **4** | **Aucun gain durable** | **étape 5 : `hero_xp` revient à 0 ligne** |
| **5** | **Aucune ressource durable** | **étape 5 : `emp_pr` inchangée** |
| **6** | **Aucune récompense durable** | **étape 5 : `claim_ledger` revient à 1** |
| **7** | **Aucune sauvegarde durable** | **étape 5 : `save_snapshots` revient à 10** |
| **8** | **Rollback vérifiable** | **étape 5 : toutes les empreintes identiques à AVANT** |

## 2.3 ⚠️ Un point que je dois corriger dans le test précédent

> **`heroes` SERA modifié pendant le test** — c'est le comportement **normal** de `claim_combat_reward` (`0009:757` : `UPDATE public.heroes SET save_json = …`).
>
> **Un test qui exigerait `emp_heroes` inchangée après l'appel ÉCHOUERAIT à tort.**

**La bonne exigence est : `emp_heroes` identique AVANT l'appel et APRÈS le `ROLLBACK`.** **C'est l'étape 5, et c'est la seule comparaison légitime.**

## 2.4 Le risque de ce test sur la base réelle — et ma recommandation

| Risque | Analyse |
|---|---|
| **Gain durable** | ❌ **impossible en `ROLLBACK`** |
| **`trg_archive_hero_save`** | **s'exécute et est annulé par le `ROLLBACK`** — vérifié à l'étape 5 |
| **`SET LOCAL ROLE authenticated`** | ⚠️ **permet d'appeler la fonction comme le ferait le client** — **et `claim_combat_reward` a `SECURITY DEFINER`** |
| **`auth.uid()`** | ⚠️ **dépend de `request.jwt.claims`** — **non garanti dans le contexte du connecteur** |
| **Verrous concurrents** | 🟢 **aucun autre client connecté** |

> ## ⚠️ **Le point réellement risqué n'est pas le gain — c'est `auth.uid()`.**
>
> **Si `set_config('request.jwt.claims', …)` n'est pas correctement interprété, `auth.uid()` renverra `NULL` et la fonction retournera `AUTH_REQUIRED` — le test échouera SANS rien prouver.**

## 2.5 L'environnement isolé — **ma recommandation**

> ## **Je recommande de NE PAS exécuter T-SRC-3 sur la base réelle.**

**Trois raisons :**

| # | Raison |
|---|---|
| **1** | **`auth.uid()` dépend d'un contexte JWT qui n'est pas celui d'un client réel** — le test pourrait passer sans prouver le comportement en production |
| **2** | **Un `SET LOCAL ROLE` mal placé, ou un `COMMIT` accidentel, écrirait un gain réel** |
| **3** | **La base n'a qu'UN compte : le compte de test/admin (T1c). Le toucher, même en `ROLLBACK`, touche la seule progression existante** |

**La solution : `pg_get_functiondef` + analyse statique, plus un test sur un projet Supabase jetable.**

| Option | Procédé | Verdict |
|---|---|---|
| **A — Analyse statique** | lire `pg_get_functiondef`, vérifier que `SELECT * INTO v_xp_row` cible un type `%ROWTYPE` | ✅ **sans aucun risque** — **déjà fait, compatible** |
| **B — Projet jetable** | un projet Supabase de test, schéma cloné, compte fictif | ✅ **recommandé** — **coût : un projet** |
| **C — Base réelle en `ROLLBACK`** | le test §2.1 | ⚠️ **acceptable si `auth.uid()` est vérifié d'abord** |

**Contrôle préalable indispensable si l'option C est retenue :**

```sql
-- À exécuter AVANT le test, dans la même transaction :
BEGIN;
  SELECT set_config('request.jwt.claims',
    json_build_object('sub','be4a0110-818f-4a88-9c2f-a03a7512ef2d',
                      'role','authenticated')::text, true);
  SELECT auth.uid() AS uid_obtenu;
  -- ⚠️ DOIT renvoyer be4a0110-… — si NULL, STOPPER : le test ne prouverait rien.
ROLLBACK;
```

> **Ce contrôle est déjà un test en soi. S'il renvoie `NULL`, l'option C est disqualifiée.**

---

# 3. LA MIGRATION

## 3.1 Nom et identifiant proposés

| Élément | Proposition |
|---|---|
| **Fichier** | **`supabase/migrations/0016_hero_xp_source.sql`** |
| **Fichier de retour arrière** | **`supabase/migrations/0016_down.sql`** |
| **Numéro** | **`0016`** — `0015` est réservé par `sale_ledger` |
| **Version de registre** | **aucune** — le dépôt n'est pas relié ; **la trace devra être vérifiée manuellement** |

## 3.2 Le SQL de migration — intégral

```sql
-- ============================================================================
-- S-GRAVARE — MIGRATION 0016 : PROVENANCE DES LIGNES hero_xp
--
-- Ajoute la colonne `source` pour distinguer une ligne créée par le serveur
-- d'une ligne issue de l'amorçage historique depuis save_json.
--
-- N'ÉCRIT AUCUNE DONNÉE. N'AMORCE RIEN.
-- Ne touche ni heroes, ni les ressources, ni les inventaires, ni les quêtes,
-- ni les récompenses, ni les sauvegardes.
-- La table hero_xp est vide (0 ligne) : aucune progression n'est modifiée.
--
-- Vérifié : aucun CREATE OR REPLACE FUNCTION. claim_combat_reward est
-- inchangée — son empreinte de définition doit rester identique.
-- ============================================================================
BEGIN;

ALTER TABLE public.hero_xp
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'server';

ALTER TABLE public.hero_xp
  DROP CONSTRAINT IF EXISTS hero_xp_source_check;

ALTER TABLE public.hero_xp
  ADD CONSTRAINT hero_xp_source_check
  CHECK (source IN ('server', 'legacy_backfill'));

COMMENT ON COLUMN public.hero_xp.source IS
  'Provenance de la ligne. server = ecrite par claim_combat_reward ; '
  'legacy_backfill = amorcage historique depuis save_json.';

COMMIT;
```

## 3.3 Le SQL de retour arrière — intégral

```sql
-- ============================================================================
-- S-GRAVARE — MIGRATION 0016 (RETOUR ARRIERE)
--
-- Retire la colonne de provenance. Ne touche à aucune autre colonne.
-- ATTENTION : si des lignes existent, leur provenance est définitivement
-- perdue. xp et level restent INTACTS — aucune progression n'est détruite.
-- ============================================================================
BEGIN;

ALTER TABLE public.hero_xp
  DROP CONSTRAINT IF EXISTS hero_xp_source_check;

ALTER TABLE public.hero_xp
  DROP COLUMN IF EXISTS source;

COMMIT;
```

## 3.4 Les neuf contrôles T-SRC — rappel intégral

| # | Contrôle | Requête | Attendu |
|---|---|---|---|
| **1** | La colonne existe | `select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='hero_xp' and column_name='source'` | **1 ligne** · `text` · `NO` · `'server'::text` |
| **2** | Contraintes | `select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid='public.hero_xp'::regclass and contype='c'` | **3 `CHECK`** — `xp`, `level`, **`source`** |
| **3** | **`claim_combat_reward` fonctionne** | §2.1 (en `ROLLBACK`) | **`ok: true`** · `source='server'` |
| **4** | Provenance serveur | après l'appel : `select source from hero_xp where user_id = …` | **`server`** |
| **5** | `source` invalide rejeté | `insert … values (…, 'pirate')` en `BEGIN/ROLLBACK` | **`23514`** |
| **6** | `source` NULL rejeté | `insert … values (…, NULL)` en `BEGIN/ROLLBACK` | **`23502`** |
| **7** | Fonction présente et inchangée | `select md5(pg_get_functiondef(p.oid)) from pg_proc where proname='claim_combat_reward'` | **empreinte identique à AVANT** |
| **8** | Aucune vue dépendante | `select count(*) from pg_depend … relkind='v'` | **`0`** |
| **9** | Non-régression | empreintes `heroes`, `player_resources`, `crystal_wallets`, `save_snapshots` | **identiques à AVANT** |

**Références (T-SRC-9) :**

| Objet | Valeur attendue |
|---|---|
| `heroes` | **`b5a6ced7671e5e290b4e1b42a60a0210`** |
| `player_resources` | **`59fabca789ed39e18dc6caf8739a4ab1`** |
| `crystal_wallets` | **`dc71059590352d5fe755d5fa4a457db8`** |
| `save_snapshots` | **`613c8232c4d211fb0367a9938d4d9469`** |

---

# 4. RISQUES ET CONDITIONS

| # | Risque | Gravité | Réponse |
|---|---|---|---|
| **R1** | **Aucun `config.toml`** — la CLI ne peut pas appliquer | 🟠 | **passer par le connecteur**, puis **vérifier la trace** |
| **R2** | **`0009`, `0010`, `0014` absentes du registre** | 🔴 | **dette préexistante** — hors périmètre, mais **à régulariser** |
| **R3** | **20 entrées du registre sans fichier** | 🔴 | **le dépôt ne reflète pas la base** |
| **R4** | **`0015` réservé** par `sale_ledger` | 🟢 | **contourné par `0016`** — trou assumé |
| **R5** | **`auth.uid()` indisponible** ⇒ T-SRC-3 sans valeur | 🟠 | **contrôle préalable §2.5** |
| **R6** | **T-SRC-3 sur la base réelle** | 🟠 | **recommandé : projet jetable** |
| **R7** | **Migration non tracée dans `schema_migrations`** | 🟠 | **leçon de `0014`** — **vérifier après application** |

## 4.1 Conditions pour une autorisation

| # | Condition | Statut |
|---|---|---|
| **1** | Identifiant `0016` libre, sans collision | ✅ **vérifié** |
| **2** | SQL de migration et de retour arrière complets | ✅ **fournis** |
| **3** | Aucun `CREATE OR REPLACE FUNCTION` | ✅ **vérifié — empreinte de `claim_combat_reward` à confirmer** |
| **4** | **Relever les 4 empreintes avant** | ⬜ **à faire** |
| **5** | **Relever l'empreinte de `claim_combat_reward` avant** | ⬜ **à faire** |
| **6** | **Décider : T-SRC-3 sur base réelle (option C) ou projet jetable (option B)** | ⬜ **décision requise** |
| **7** | **Vérifier `schema_migrations` après application** | ⬜ **après** |
| **8** | **Ne pas amorcer `hero_xp`** dans cette phase | ✅ **la phase A n'amorce rien** |

---

# 5. CONFIRMATION

| | |
|---|---|
| **Migration appliquée** | ❌ **AUCUNE** |
| **Écriture SQL exécutée** | ❌ **AUCUNE** |
| **Instructions exécutées cette mission** | **uniquement des `SELECT`** |
| **Registre modifié** | ❌ **NON** |
| **Fichier modifié** | ❌ **AUCUN** |
| **Opération Git** | ❌ **AUCUNE** — ni commit, ni push, ni changement de branche |
| **`hero_xp`** | ✅ **4 colonnes, 0 ligne** — inchangée |
| **`heroes`** | ✅ **intacte** — 9 / 146 |
| **Arbre Git de travail** | ✅ **inchangé** — HEAD `03f9563` |

> **Note sur le versionnement : le rapport que tu lis est écrit dans un nouveau fichier de documentation. C'est le mécanisme de livraison adopté depuis le début de la mission, non une modification de code.**

**Mesuré cette mission** : les 14 fichiers du dépôt, les **34 entrées** du registre avec `version`/`name`/`created_by`, l'absence de `config.toml`, `idempotency_key = 0/34`, `statements` renseignés 34/34, `0015` et `0016` libres.

**Déduit** : l'application via le Dashboard (non prouvée — pas d'accès au journal d'audit), l'impossibilité d'un `db push`, le risque `auth.uid()`.

---

**J'attends ton autorisation explicite. Aucune migration n'a été appliquée.**
