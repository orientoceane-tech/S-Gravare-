# Réconciliation des migrations et préparation de T-SRC-3

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · base `306a845`
**Mode :** **AUDIT ET PRÉPARATION** — **aucune écriture SQL sur la base réelle**, **aucune migration appliquée**, **aucun fichier de code modifié**, **aucune migration créée**, **aucun projet Supabase créé ni connecté**
**Project ref :** `mpihbxbyzbfwvoprbuph`
**Nature des requêtes exécutées :** uniquement des `SELECT` de catalogue (`pg_class`, `pg_proc`, `pg_constraint`, `pg_attribute`, `pg_policy`, `information_schema`, `supabase_migrations.schema_migrations`)

---

# SYNTHÈSE — CE QUI CHANGE PAR RAPPORT À `306a845`

`306a845` concluait : *« le dépôt et le registre décrivent deux histoires différentes »*. **C'était exact mais incomplet, et une de ses conclusions était fausse.** Cette mission a mesuré les fonctions vivantes, pas seulement les fichiers.

| # | Découverte | Correction apportée à `306a845` |
|---|---|---|
| **1** | **Le dépôt n'est pas la source de vérité.** Plusieurs fichiers ont été **réécrits après coup** pour devenir des copies de la base. | `0002` contient **zéro instruction SQL** — c'est un **texte de remplacement**. |
| **2** | **`0002_roles_and_admin_space.sql` est un placeholder de 11 lignes de commentaires.** 13 fonctions vivantes ne sont créées **par aucun fichier du dépôt**. | 🔴 **NOUVEAU** |
| **3** | **`0009_server_ledger.sql` n'est PAS ce qui tourne en production.** La fonction `claim_combat_reward` en base utilise `v_cur_xp`/`v_cur_lvl` ; le fichier `0009` utilise `v_xp_row public.hero_xp` + `SELECT * INTO`. | 🔴 **CORRECTION MAJEURE** — `306a845` et `A1b-PHASE-A-COLONNE-SOURCE.md` §4.1/§4.2 raisonnaient sur **une fonction que la production n'exécute pas**. |
| **4** | **La réattribution `0008 ↔ v3_l1_sell_items_shards` est fausse.** `0008` ne crée pas `sell_items`. | 🔴 **CORRECTION** de `306a845` §1.2 ligne 30 |
| **5** | **`0015` est exactement ce que la conception disait : `sale_ledger`.** Et elle **n'a jamais été appliquée**, ni en base, ni au registre. | ✅ **CONFIRMÉ** (`306a845` le supposait) |
| **6** | **`0014` est en base et vivante** — empreinte du corps `sell_items` **identique** à `0014_sell_items_distinct.sql`. | ✅ **PROUVÉ** (au-delà de « les objets existent ») |

> ## ⚠️ **La conclusion opérationnelle la plus lourde : T-SRC-3 ne teste pas la bonne fonction.**
> **La fonction en production n'utilise pas `%ROWTYPE` ni `SELECT * INTO` sur `hero_xp`.**
> **T-SRC-3, tel que rédigé, ne prouverait donc PAS ce qu'il prétend prouver.**

---

# 1. RÉCONCILIATION DES MIGRATIONS

## 1.1 `0015` — ce qu'elle est, exactement

### Question 1 — Contenu exact de `0015` dans le dépôt

```
supabase/migrations/0015_sale_ledger.sql   → ABSENT
supabase/migrations/0015_down.sql          → ABSENT
```

**Le fichier n'existe pas.** Recherche exhaustive dans le dépôt : `0015` n'apparaît **que** dans des documents de conception sous `docs-securite/`.

### Question 2 — `0015` correspond-elle à `sale_ledger` ?

**OUI. Sans ambiguïté.** Trois documents convergent, et le contenu du SQL est identique entre eux :

| Document | Commit | Date | Rôle |
|---|---|---|---|
| `A1b-AUDIT-CONCEPTION-SALE-LEDGER.md` | `d2286bd` | 2026-12-07 | audit + conception initiale |
| `A1b-0015-CONCEPTION-FINALE.md` | `d2c8a1a` | 2026-12-07 | conception finale (corrections C1–C18) |
| `A1b-0015-AUDIT-COMPLEMENTAIRE.md` | `290cbbd` | 2026-12-07 | audit complémentaire (**version la plus aboutie**) |

**Objets que `0015` créerait** (relevé dans `A1b-0015-CONCEPTION-FINALE.md` §3.1 et `A1b-0015-AUDIT-COMPLEMENTAIRE.md` §5.1) :

| Objet | Nature | Doc |
|---|---|---|
| `public.sale_ledger` | table | `:359` / `:397` |
| `public._sell_refusal(...)` | fonction | `:412` / `:445` |
| `public.sell_items(...)` | `CREATE OR REPLACE` — **ajoute `p_sale_id`** | `:462` / `:681` |
| `public.sell_items_idem(...)` | fonction **nouvelle** | `:495` (doc complémentaire seulement) |

**Point de désaccord entre documents — déclaré :** `A1b-0015-CONCEPTION-FINALE.md` **ne contient pas `sell_items_idem`**, alors que `A1b-0015-AUDIT-COMPLEMENTAIRE.md` l'introduit et que `A1b-VALIDATION-C13-C10-T13-ACL.md` en dépend. **La conception `0015` n'est donc pas encore figée entre ses deux dernières versions.** Ce n'est pas mon rôle de trancher.

### Question 3 — `0015` a-t-elle été appliquée directement dans le Dashboard ?

**NON. Mesuré, quatre preuves indépendantes :**

| Preuve | Requête | Résultat |
|---|---|---|
| Table finale | `to_regclass('public.sale_ledger')` | **`NULL`** — n'existe pas |
| Fonction d'idempotence | `to_regproc('public.sell_items_idem')` | **`ABSENT`** |
| Fonction de refus | `to_regproc('public._sell_refusal')` | **`ABSENT`** |
| Registre | `count(*) WHERE name ILIKE '%sale%' OR statements ILIKE '%sale_ledger%'` | **0** |
| Registre | `count(*) WHERE version LIKE '0015%'` | **0** |

**Et la signature vivante le confirme :** la fonction en base est `sell_items(jsonb, text)` — **elle n'a pas de paramètre `p_sale_id`**, qui serait le marqueur d'une `0015` appliquée.

> **Verdict : `0015` est une conception écrite, jamais exécutée. Aucune collision possible avec `0016`.**

### Question 4 — Migrations présentes en base mais absentes du dépôt

**13 fonctions vivantes n'ont aucun `CREATE FUNCTION` dans le dépôt** (mesure par empreinte de corps, §1.4) :

```
admin_add_owner_email · admin_delete_chat · admin_list_players · admin_overview
admin_set_role · admin_set_status · block_muted_chat · claim_owner_admin
guard_profile · handle_new_player · is_admin · is_moderator · my_role
```

Ces 13 fonctions correspondent à **5 entrées du registre** : `roles_and_admin_space`, `enforce_mute_on_chat`, et les 3 entrées `harden_hero_public_view` / `hero_public_readable_profiles` / `announcements_updated_at` (corps DDL, sans fonction).

**Le fichier `0002_roles_and_admin_space.sql` prétend les couvrir. Il ne le fait pas :**

```sql
-- 0002_roles_and_admin_space.sql — INTÉGRALITÉ DU FICHIER (11 lignes)
-- ============================================================
-- S-GRAVARE : Rôles (admin / moderator / player) + Espace Administration
-- Migration appliquée sur le projet Supabase « S-Gravare ».
-- ============================================================
-- Contenu identique à la migration « roles_and_admin_space » exécutée en production :
--  * public.profiles          : rôle + statut (suspension / mute) de chaque compte
--  * public.admin_bootstrap   : e-mails du/des propriétaire(s) du royaume
--  * public.announcements     : annonces officielles
--  * public.admin_actions     : journal des actions de l'équipe
--  * garde-fou anti-escalade de privilèges + API admin_* (SECURITY DEFINER)
-- Voir le détail complet dans l'historique des migrations Supabase du projet.
```

**Mesure : `0` instruction SQL.** Le fichier **renvoie explicitement** à l'historique Supabase, qu'il ne peut pas remplacer. **Le dépôt est, pour cette migration, un pointeur — pas une copie.**

### Question 5 — Entrées du registre sans fichier correspondant

**29 entrées sur 34** n'ont pas de fichier dont le corps correspond (contre 20 estimées par nom à `306a845`). La méthode par empreinte (§1.4) est plus stricte que la méthode par nom. Le tableau complet est en §1.3.

### Question 6 — Aucune suppression, aucun renommage, aucune recréation

| Contrôle | Résultat |
|---|---|
| Fichiers dans `supabase/migrations/` avant / après | **20 / 20** |
| `git status --porcelain` | **0 ligne** |
| HEAD | **`306a845`** — inchangé |

**Aucun fichier n'a été créé, supprimé, renommé ou recréé.**

---

## 1.2 Ce que `0015` et `0016` sont, en une phrase chacun

| Identifiant | Nature | État | Risque de collision |
|---|---|---|---|
| **`0014`** | `sell_items` + `DISTINCT` | **appliquée, vivante, non tracée** | — |
| **`0015`** | `sale_ledger` + `sell_items` v3 | **conçue, jamais écrite, jamais appliquée** | **nul** |
| **`0016`** | `source` sur `hero_xp` | **conçue, non écrite** | **nul** |

> **`0015` n'est pas « réservé » au sens d'un registre. C'est un numéro libre dans le dépôt, associé par convention à un chantier documenté. `0016` ne peut entrer en collision avec rien.**

---

## 1.3 Table de correspondance — 20 fichiers du dépôt

**Fichier = 20 · Entrées de registre = 34 · Aucune entrée ne porte un numéro `00xx`.**

### A. Fichiers principaux (14)

| Fichier | Nom | Au registre ? | En base ? | Empreinte de corps | Statut |
|---|---|---|---|---|---|
| `0001_base_schema.sql` | base_multiplayer_schema | ✅ `20261130130638` | ✅ | tables `heroes`/`arena_logs`/`chat_messages` présentes ; **corps différent** | 🟡 **inconnu** |
| `0002_roles_and_admin_space.sql` | roles_and_admin_space | ✅ `20261130130653` | ✅ | **fichier = 0 instruction** · 13 fonctions vivantes non reproduites | 🔴 **ROMPU** |
| `0003_public_private_split.sql` | public_private_split | ✅ `20261202052714` | ✅ | `archive_hero_save` : `763a41…` ≠ base / registre `ebf129…` | 🟡 **inconnu** |
| `0004_crystal_wallet_authority.sql` | crystal_wallet_authority | ✅ `20261202053347` | ✅ | `apply_crystal_op` : `9d2887…` ≠ base / registre | 🟡 **inconnu** |
| `0005_six_rarities.sql` | six_rarities | ✅ `20261202053529` | ✅ | `rarity_new_to_legacy` **= base = registre** ✅ · `rarity_legacy_to_new` ≠ | 🟠 **partiel** |
| `0006_resource_authority.sql` | resource_authority (+4) | ✅ 5 entrées | ✅ | `audit_item_duplicates` **= base = registre** ✅ · 4 autres ≠ | 🟠 **partiel** |
| `0007_pre_securisation_backup.sql` | v0_safety_backup | ✅ `20261202075302` | ✅ | **fichier normalisé = registre, au caractère près** ✅ `3220b5af…` | ✅ **CONFIRMÉ** |
| `0008_resource_rpc_hardening.sql` | **aucun nom** | 🔴 **non** | ✅ | 3 fonctions, **toutes ≠ base et ≠ registre** | 🔴 **non tracé** |
| `0009_server_ledger.sql` | **aucun nom** | 🔴 **non** | 🟠 **partiellement** | `xp_for_next_level` **= base = registre** ✅ · `sell_items` = registre v2 ≠ base · **`claim_combat_reward` ≠ base** | 🔴 **NON FIDÈLE** |
| `0010_sell_items_shards.sql` | v3_l1_sell_items_shards | ✅ `20261202131231` | ✅ **historique** | corps **= registre exactement** ✅ · **remplacé en base par `0014`** | ✅ **CONFIRMÉ** |
| `0011_quest_reward_hardening.sql` | v3_l3_claim_quest_reward (+quest_hardening) | ✅ 2 entrées | ✅ | `claim_quest_reward` ≠ base | 🟡 **inconnu** |
| `0012_moral_reward_hardening.sql` | v3_l4_moral_hardening | ✅ `20261202132222` | ✅ | `claim_moral_reward` **= base = registre** ✅ `0d8f70…` | ✅ **CONFIRMÉ** |
| `0013_wallet_reconciliation.sql` | v3_l0_wallet_reconciliation | ✅ `20261202173118` | ✅ | `reconcile_resource_wallet` **= base = registre** ✅ `f52914…` | ✅ **CONFIRMÉ** |
| `0014_sell_items_distinct.sql` | **aucun nom** | 🔴 **non** | ✅ | `sell_items` **= base** (insensible aux espaces) ✅ `a86978…` | ✅ **VIVANT** · 🔴 **non tracé** |

### B. Fichiers `_down` (6)

| Fichier | Au registre | En base | Remarque |
|---|---|---|---|
| `0008_down.sql` | — | — | restaure `apply_resource_op` + `apply_crystal_op` v0 |
| `0009_down.sql` | — | — | 296 car. — **ne restaure que des `DROP`** |
| `0011_down.sql` | — | — | restaure `claim_quest_reward` **v2** (`69a16e…`) |
| `0012_down.sql` | — | — | restaure `claim_moral_reward` **v2** — **identique à `0009`** (`80774c…`) |
| `0013_down.sql` | — | — | 129 car. — commentaires seulement |
| `0014_down.sql` | — | — | restaure `sell_items` **v3** (`7648f8…`) — **identique à `0010`** |

> **Les `_down` ne sont jamais tracés au registre — c'est normal. Mais `0013_down.sql` (129 caractères de commentaires) ne contient vraisemblablement aucun SQL : à vérifier avant tout usage.**

### C. Bilan chiffré

| Indicateur | `306a845` (par nom) | **Cette mission (par empreinte de corps)** |
|---|---|---|
| Fichiers principaux | 14 | **14** |
| Entrées de registre | 34 | **34** |
| Fichiers **entièrement** confirmés | 4 par nom | **5** `0007`, `0010`, `0012`, `0013`, `0014` |
| Fichiers **partiellement** confirmés | — | **2** `0005`, `0006` |
| Fichiers **non fidèles / non tracés** | 3 | **4** `0002`, `0008`, `0009`, `0014` |
| Fichiers au **statut inconnu** | — | **4** `0001`, `0003`, `0004`, `0011` |
| Entrées de registre **sans fichier correspondant** | 20 | **29** |
| Fonctions vivantes **sans aucun fichier** | non mesuré | **13** |

---

## 1.4 La méthode d'empreinte — et sa validation

**Un hash md5 de fichier ne prouve rien** (un commentaire suffit à le changer). J'ai donc comparé le **corps des fonctions**, normalisé **exactement** comme PostgreSQL.

**Normalisation reproduite :**
```
1. suppression des commentaires de ligne  →  regexp_replace(x, '--[^\n]*', '', 'g')
2. btrim(x)          →  retire UNIQUEMENT des espaces (' ') aux extrémités
3. regexp_replace(x, '[[:space:]]+', ' ', 'g')
4. lower(x)
5. md5()
```

> **⚠️ Le piège qui a failli fausser tout le rapport.** `btrim(x)` sans second argument **ne retire que le caractère espace**, jamais `\n`. Un `strip()` Python retire aussi `\n` → **2 caractères d'écart et un md5 différent pour un corps pourtant identique.** C'est ce décalage (2723 vs 2721) qui m'a fait croire à tort que `0012` divergeait de la base. **Corrigé et revalidé : `0012` est identique à l'octet près.**

**Validation croisée obligatoire** — un corps calculé comme identique a été **relu intégralement** contre `pg_get_functiondef` :

| Contrôle | Résultat |
|---|---|
| `claim_moral_reward` — md5 corps fichier `0012` | `0d8f70dacf070598f37fc3b87c23fa4b` |
| `claim_moral_reward` — md5 corps **mesuré en base** | `0d8f70dacf070598f37fc3b87c23fa4b` ✅ |
| `claim_moral_reward` — md5 corps **mesuré au registre** | `0d8f70dacf070598f37fc3b87c23fa4b` ✅ |
| Diff mot à mot fichier ↔ base | **0 différence** |

**Second contrôle, insensible aux espaces** (suppression de tout `[[:space:]]` avant hash), pour détecter un simple reformatage :

| Objet | Empreinte insensible aux espaces | Verdict |
|---|---|---|
| `sell_items` **en base** | `a8697895f9553bcb4303bf05d25bdd9a` | — |
| `sell_items` de `0014_sell_items_distinct.sql` | `a8697895f9553bcb4303bf05d25bdd9a` | ✅ **IDENTIQUE** |
| `sell_items` de `0010_sell_items_shards.sql` | `33513b4d0ea4d707829711f9e3b215b9` | ✗ (ancienne version) |
| `sell_items` de `0014_down.sql` | `33513b4d0ea4d707829711f9e3b215b9` | ✗ (restaure bien `0010`) |
| `claim_combat_reward` **en base** | `ad4abc18ee9e87f7ce4cc8f8ec9ec978` | — |
| `claim_combat_reward` de `0009_server_ledger.sql` | `3be0e9f55dab9b6b98d0bc84f2fa3518` | 🔴 **DIFFÉRENT** |

> **L'écart de `sell_items` entre `0014` et la base n'était que du reformatage (`( select` ↔ `(select`, `wanted.id )` ↔ `wanted.id)`). L'écart de `claim_combat_reward` est du CODE.**

---

## 1.5 🔴 `0009_server_ledger.sql` n'est pas ce qui tourne — mesure

**La fonction en production est différente du fichier.** Diff mot à mot (normalisé, insensible aux espaces), **mesuré** :

| Élément | `0009_server_ledger.sql` | **Base = registre `v2_combat_reward`** |
|---|---|---|
| Déclaration | `v_xp_row public.hero_xp;` | *(aucune — supprimée)* |
| Déclaration | — | `v_cur_xp bigint; v_cur_lvl int;` |
| Compteur de niveau | `v_leveled int;` | `v_old_lvl int;` |
| Lecture | **`SELECT * INTO v_xp_row … FOR UPDATE`** | **`SELECT xp, level INTO v_cur_xp, v_cur_lvl … FOR UPDATE`** |
| Source du pool | `v_pool := v_xp_row.xp + v_xp;` | `v_pool := v_cur_xp + v_xp;` |
| Comparaison retour | `'leveled_up', v_leveled > v_xp_row.level` | `'leveled_up', v_lvl > v_old_lvl` |

**Preuve indépendante par le registre** — marqueurs cherchés dans le `statements` de l'entrée `20261202081134 v2_combat_reward` :

| Marqueur | Registre | `0009` |
|---|---|---|
| contient `v_xp_row` | **`false`** | `true` |
| contient `v_cur_xp` | **`true`** | `false` |
| contient `v_leveled` | **`false`** | `true` |
| contient `SELECT * INTO v_xp_row` | **`false`** | `true` |

**Empreinte exacte : corps base = corps registre = `d318db4c0267530e8be5e55a120c4076`.** Le fichier `0009`, lui, ne correspond à rien.

> ## 🔴 **CONSÉQUENCE DIRECTE SUR T-SRC-3 — c'est le point le plus important de ce rapport**
>
> **`A1b-PHASE-A-COLONNE-SOURCE.md` §4.1 et §4.2 démontrent la compatibilité de la 5ᵉ colonne en s'appuyant sur `v_xp_row public.hero_xp` (`0009:690`) et `SELECT * INTO v_xp_row` (`0009:734`).**
> **CES LIGNES NE S'EXÉCUTENT PAS EN PRODUCTION.** La production lit `SELECT xp, level INTO …` — **colonnes explicites, aucun `%ROWTYPE`, aucun `SELECT *`.**
>
> **T-SRC-3, tel que rédigé (« c'est le test qui prouve que `SELECT * INTO v_xp_row` accepte la 5ᵉ colonne »), ne prouverait rien : il testerait un chemin de code absent de la base.**
>
> **La conclusion de compatibilité reste vraie — mais pour une autre raison, et elle doit être reformulée.**
> Une colonne ajoutée en fin de table ne casse **ni** `SELECT *` **ni** `SELECT xp, level INTO` **ni** un `INSERT` à colonnes explicites. **Le risque `42703` / `42804` invoqué à `306a845` n'existe pas sur la fonction réellement déployée.** Il existe **seulement si `0009` était un jour appliqué** — et il ne l'est pas.

---

## 1.6 🟠 `0002` — le dépôt n'est pas la source de vérité

**Les 13 fonctions vivantes absentes du dépôt sont toutes des `SECURITY DEFINER` d'administration.** Elles sont visibles dans `pg_proc`, elles ont un `proacl` cohérent, elles fonctionnent — mais **le dépôt ne permet pas de les recréer.**

**Conséquence pour la reproductibilité :** un environnement reconstruit **uniquement** à partir de `supabase/migrations/` **n'aurait pas d'espace d'administration fonctionnel.** Ce n'est pas bloquant pour T-SRC-3 (§2), mais **c'est bloquant pour toute reconstruction complète.**

**Ce que ce n'est PAS :** aucune migration n'est supprimée, aucun chantier n'est invalidé. **Le fichier `0002` est honnête** — il déclare explicitement « Voir le détail complet dans l'historique des migrations Supabase du projet ». **Le problème est l'absence de `config.toml` et de lien CLI : il n'existe aucun moyen de rapatrier cet historique.**

---

## 1.7 Un écart non résolu — déclaré

**`hero_public` est encore `security_invoker = false`**, alors que le registre contient `20261202052727 harden_hero_public_view` dont le `statements` parle de « la vue était auto-modifiable… on … ».

| Contrôle | Mesure |
|---|---|
| `pg_class.reloptions` pour `hero_public` | **`security_invoker=false`** |
| `hero_public` ACL | `anon=rm`, `authenticated=rm` — **`m` (MAINTAIN) visible** |
| Règles `ON UPDATE/INSERT/DELETE` sur la vue | **aucune** |
| Triggers sur `heroes` | **`trg_archive_hero_save`** (unique) |

**Deux lectures possibles, je ne tranche pas :**
1. La migration a utilisé une protection différente du `security_invoker` (triggers, `REVOKE`).
2. La protection n'est pas celle attendue.

**Hors périmètre de cette mission — signalé, non investigué.** Cela reste cohérent avec la règle posée : **ne pas déduire qu'une migration est appliquée parce que ses objets existent.**

---

## 1.8 Migrations au statut inconnu — liste explicite

| Fichier / entrée | Pourquoi le statut reste inconnu |
|---|---|
| `0001_base_schema.sql` | corps différent des 3 entrées candidates ; impossible d'isoler quelle entrée il reproduit |
| `0003_public_private_split.sql` | `archive_hero_save` ne correspond ni à la base ni au registre |
| `0004_crystal_wallet_authority.sql` | `apply_crystal_op` ne correspond à aucune version ; la version vivante est `v1_harden_apply_crystal_op` |
| `0008_resource_rpc_hardening.sql` | **aucune entrée ne lui correspond** ; ses 3 fonctions ont toutes été remplacées depuis |
| `0011_quest_reward_hardening.sql` | `claim_quest_reward` ne correspond à aucune version |
| `0006_resource_authority.sql` | 4 des 5 corps divergent |
| registre `20261202052727 harden_hero_public_view` | §1.7 — protection non confirmée |
| registre `20261202052739 hero_public_readable_profiles` | dépend de §1.7 |
| registre `20261202075316 v1_ledger_tables` | 3 tables présentes, mais **aucun fichier** ne contient ce DDL |
| registre `20261202081046 v2_ledger_tables` | 4 tables présentes (`claim_ledger`, `hero_xp`, `player_reserves`, `server_authority_flags`) — **créées par `0009` dans le dépôt, par `v2_ledger_tables` au registre** |

> **Note structurelle sur `v2_ledger_tables` : le registre dit que `hero_xp` et `claim_ledger` ont été créées par `20261202081046 v2_ledger_tables`. Le dépôt les crée dans `0009_server_ledger.sql`.** Les deux décrivent le même objet par deux chemins différents. **C'est la meilleure preuve disponible que `0009` est une renumérotation/consolidation rétrospective de plusieurs entrées du registre** — hypothèse, pas mesure.

---

# 2. PROJET SUPABASE JETABLE — plan de création

## 2.1 Ce que je n'ai pas fait, et pourquoi

| Contrainte | Respectée |
|---|---|
| Ne pas créer de projet payant | ✅ **aucun projet créé** |
| Ne pas connecter un nouveau projet sans autorisation | ✅ **rien connecté** |
| Ne pas utiliser de données personnelles réelles | ✅ **aucune donnée copiée** |

**Aucun `create_project`, `create_branch`, `create_migration` ni `execute_query` d'écriture n'a été appelé.**

**Trois tentatives de mesure ont échoué, sans effet de bord :**
- `list_branches` → **`502`** du fournisseur. **Le plan de branchement Supabase n'a donc pas pu être vérifié.**
- deux `SELECT` de catalogue → **`502`** transitoires, réexécutés avec succès.

## 2.2 Deux options — décision requise

| | **Option A — branche Supabase** | **Option B — projet jetable** |
|---|---|---|
| Nature | branche de base (`create_branch`) | nouveau projet |
| Coût | **nécessite un plan payant** (entitlement non vérifié — `list_branches` a répondu 502) | **gratuit** (limite du plan Free) |
| Isolation | **forte** — copie de la base parente | **totale** — base neuve, schéma rejoué |
| Schéma | **identique par construction** ✅ | **reconstruit — donc forcément incomplet** (cf. §2.4) |
| Données | **contiendrait les données réelles** 🟠 | **aucune donnée réelle** ✅ |
| Autorisation | **oui, requise** | **oui, requise** |

> **Recommandation — qui a changé depuis `306a845`.**
>
> `306a845` recommandait un projet jetable. **Compte tenu de §2.4, je recommande l'Option A si le plan le permet, sinon l'Option B avec un renoncement explicite.**
>
> **Raison : l'Option B ne reproduira pas fidèlement le schéma**, puisqu'au moins 13 fonctions et 4 tables de catalogue **ne sont pas reconstituables depuis le dépôt**. Un test T-SRC-3 sur une reconstruction incomplète **mesurerait une base qui n'existe nulle part**.
>
> **Contrepartie assumée de l'Option A : elle contient les données réelles.** Elle n'est acceptable **que** si le protocole reste **intégralement en `BEGIN`/`ROLLBACK`** — ce que le §3 impose de toute façon — **et** si le compte de test est fictif.

## 2.3 Ce que l'environnement doit contenir pour T-SRC-3

**Périmètre strictement minimal — mesuré, pas supposé.** Pour exécuter `claim_combat_reward` de bout en bout, il faut **exactement** :

| # | Objet | Rôle dans le test | Réversible depuis le dépôt ? |
|---|---|---|---|
| 1 | `auth.users` | FK `ON DELETE CASCADE` ×4 | ✅ natif Supabase |
| 2 | `auth.uid()` | identité ; **`LANGUAGE sql STABLE`** — voir §2.5 | ✅ natif Supabase |
| 3 | `public.heroes` | **15 colonnes** — cible de l'`UPDATE` final | ✅ `0001` + `0003` (col. `gender`) |
| 4 | `public.hero_xp` | **4 colonnes** — cible du `source` | ✅ `0009` |
| 5 | `public.player_resources` | crédit argent/diamants/éclats | ✅ `0006` |
| 6 | `public.crystal_wallets` | **non utilisée** par la fonction, demandée dans la mission | ✅ `0004` |
| 7 | `public.claim_ledger` | déduplication `combat_id` | ✅ `0009` |
| 8 | `public.campaign_stages` | **15 lignes** — `UNKNOWN_STEP` si absente | ✅ `0009` |
| 9 | `public.resource_catalog` | FK `player_resources.resource_id` | ✅ `0006` |
| 10 | `public.crystal_catalog` | FK `crystal_wallets.crystal_id` | ✅ `0004` |
| 11 | `public.xp_for_next_level(int)` | courbe de niveau | ✅ `0009` |
| 12 | `public.claim_combat_reward(uuid,text,boolean)` | **le sujet du test** | 🔴 **non — voir §2.4** |

**DDL exact de `hero_xp` (mesuré en base, identique à `0009:245`) :**

```sql
CREATE TABLE IF NOT EXISTS public.hero_xp (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  xp         bigint NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level      int    NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 50),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

**Contraintes mesurées (4) :** `hero_xp_pkey` · `hero_xp_xp_check` · `hero_xp_level_check` (1..50) · `hero_xp_user_id_fkey`.
**Droits mesurés :** `RLS = true` · `FORCE RLS = false` · `propriétaire = postgres` · `REVOKE INSERT/UPDATE/DELETE/TRUNCATE FROM anon, authenticated` · `GRANT SELECT TO authenticated` · 1 politique `SELECT` (`auth.uid() = user_id`) · **aucun trigger**.

**DDL exact de `claim_ledger` :**

```sql
CREATE TABLE IF NOT EXISTS public.claim_ledger (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claim_kind text NOT NULL,
  claim_ref  text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, claim_kind, claim_ref)
);
```

> **La PK composite `(user_id, claim_kind, claim_ref)` EST le mécanisme d'idempotence.** C'est elle, et elle seule, qui transforme un second `combat_id` en `23505` → `ALREADY_CLAIMED`. **Un environnement de test qui n'aurait pas cette PK ne testerait pas la déduplication.**

**Les 15 étages mesurés** (`0009:111-125`, confirmés par `min=75`, `max=6500`, `count=15`) :

| `stage_id` | XP | Argent | Diamants | Éclats |
|---|---:|---:|---:|---:|
| `c1_s1` | 75 | 160 | 8 | 8 |
| `c1_s2` | 115 | 240 | 10 | 10 |
| `c1_s3` | 240 | 520 | 25 | 22 |
| `c2_s1` | 280 | 580 | 15 | 16 |
| `c2_s2` | 360 | 760 | 18 | 20 |
| `c2_s3` | 520 | 1 150 | 35 | 32 |
| `c3_s1` | 640 | 1 400 | 22 | 26 |
| `c3_s2` | 820 | 1 780 | 26 | 30 |
| `c3_s3` | 1 200 | 2 600 | 50 | 45 |
| `c4_s1` | 1 450 | 3 200 | 30 | 35 |
| `c4_s2` | 1 850 | 4 100 | 35 | 42 |
| `c4_s3` | 2 600 | 5 600 | 70 | 65 |
| `c5_s1` | 3 200 | 7 200 | 45 | 55 |
| `c5_s2` | 4 000 | 8 900 | 55 | 68 |
| `c5_s3` | 6 500 | 15 000 | **150** | 120 |

**Catalogues mesurés — 5 ressources, 6 cristaux :**

| `resource_catalog` | `hard_cap` | | `crystal_catalog` | `tier` |
|---|---|---:|---|---:|
| `silver` (Argent) | `NULL` | | `crystal_fer` | 1 |
| `gold` (Or) | `NULL` | | `crystal_acier` | 2 |
| `rubies` (Diamants) | `NULL` | | `crystal_ambre` | 3 |
| `honor` (Honneur) | `NULL` | | `crystal_royal` | 4 |
| `soulShards` (Éclats d'Âme) | `NULL` | | `crystal_maudit` | 5 |
| | | | `crystal_mythique` | 6 |

## 2.4 🔴 Ce que l'environnement isolé NE pourra PAS reproduire fidèlement

**C'est la limite centrale de toute la section B, et elle doit être dite avant d'ouvrir un projet.**

| Objet | Pourquoi la reproduction sera infidèle |
|---|---|
| **`claim_combat_reward`** | **Le dépôt contient une version périmée (`0009`).** La version vivante a été saisie **manuellement depuis `pg_get_functiondef`** pendant cette mission. **C'est faisable, mais ce n'est plus « rejouer le dépôt » : c'est recopier la production.** |
| **`sell_items`** | idem — reconstituable depuis `0014` **avec un écart d'espaces** (sans conséquence fonctionnelle) |
| **`apply_crystal_op`, `apply_resource_op`** | versions vivantes **absentes du dépôt** — recopie nécessaire |
| **13 fonctions d'administration** | **aucun DDL dans le dépôt** — hors périmètre T-SRC-3 |
| **4 tables de catalogue** | créées par `v2_ledger_tables` au registre, `0009` dans le dépôt — divergence de définition possible |
| **`heroes` (15 colonnes)** | reconstituable, mais **`save_json` doit contenir un objet de forme connue** — le vrai contient 146 XP / niveau 9 |

> ## **Conséquence à accepter explicitement**
> **Un environnement reconstruit depuis le dépôt valide « le dépôt est cohérent », PAS « la production est sûre ».**
> **La seule façon de tester la production avec certitude est la branche Supabase (Option A).**
> **Si l'Option B est retenue, T-SRC-3 doit être considéré comme un test de NON-RÉGRESSION SUR LE DÉPÔT, et non comme la preuve finale.**

## 2.5 Piège de reproductibilité — `auth.uid()` est `LANGUAGE sql`

**Mesuré en base :**
```
CREATE OR REPLACE FUNCTION auth.uid()
 RETURNS uuid LANGUAGE sql STABLE
AS $function$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$function$
```

**Deux conséquences pour le protocole :**

1. **`auth.uid()` est `STABLE`, pas `VOLATILE`.** Elle lit `current_setting`. Dans une transaction, `SET LOCAL` fonctionne — **mais le nom exact du paramètre dépend de la version de `auth.helpers`.** Le protocole doit donc **poser les deux** (`request.jwt.claim.sub` **et** `request.jwt.claims`), et **vérifier `auth.uid()` avant** d'appeler quoi que ce soit. **C'est une condition que `306a845` avait déjà posée — elle est confirmée et précisée.**
2. **`auth.uid()` renvoie `NULL` si aucune revendication n'est posée.** Or `claim_combat_reward` teste `IF me IS NULL` en premier et renvoie `AUTH_REQUIRED`. **Un test qui ne poserait pas l'identité obtiendrait `AUTH_REQUIRED` et pourrait être confondu avec un succès** (« la fonction répond »). **Le pré-contrôle `auth.uid() IS NOT NULL` n'est pas une précaution : c'est la condition de validité du test.**

---

# 3. PROTOCOLE T-SRC-3

**Format : `BEGIN … ROLLBACK`, une transaction par test. Jamais de `COMMIT`.**

## 3.0 Préambule obligatoire — T-SRC-0

**Ce pré-contrôle conditionne tous les autres. S'il échoue, on arrête.**

```sql
BEGIN;
  -- Le compte de test doit exister, sinon les FK échouent en 23503
  SELECT id FROM auth.users WHERE id = :compte_test;

  -- L'identité doit être posée AVANT l'appel, sinon AUTH_REQUIRED masque tout
  SET LOCAL request.jwt.claim.sub = :compte_test;
  SET LOCAL request.jwt.claims = json_build_object('sub', :compte_test)::text;

  SELECT auth.uid() AS identite_vue, auth.uid() IS NOT NULL AS identite_posee;
ROLLBACK;
```

| Attendu | Sinon |
|---|---|
| `identite_vue = :compte_test` · `identite_posee = true` | **arrêt** — sans identité, tous les tests suivants renverraient `AUTH_REQUIRED` et seraient non concluants |

## 3.1 Les neuf tests

### T-SRC-1 — la colonne existe

```sql
SELECT column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
 WHERE table_schema='public' AND table_name='hero_xp' AND column_name='source';
```
| Attendu | |
|---|---|
| `source` · `text` · **`NO`** · `'server'::text` | 1 ligne |

### T-SRC-2 — les valeurs autorisées sont contraintes

```sql
SELECT conname, pg_get_constraintdef(oid)
  FROM pg_constraint
 WHERE conrelid='public.hero_xp'::regclass;
```
| Attendu | |
|---|---|
| **5 contraintes** — 4 existantes **+** `hero_xp_source_check` | `CHECK ((source = ANY (ARRAY['server'::text,'legacy_backfill'::text])))` |

> **Le compte importe : 4 → 5.** Et **`ADD CONSTRAINT` échouerait en `42710`** si `DROP CONSTRAINT IF EXISTS` était omis — d'où sa présence dans la migration.

### T-SRC-3 — `claim_combat_reward` fonctionne toujours ⚠️ **reformulé**

> **⚠️ Ce test a été reformulé par rapport à `A1b-PHASE-A-COLONNE-SOURCE.md` §T-SRC-3.**
> La version d'origine prétendait prouver que « `SELECT * INTO v_xp_row` accepte la 5ᵉ colonne ».
> **Or la production n'exécute pas `SELECT *`** (§1.5). **Ce test ne peut donc pas prouver cela.**
> Il prouve ce qui est réellement en jeu : **aucun des chemins d'écriture ou de lecture de `hero_xp` ne casse après l'ajout de la colonne.**

```sql
BEGIN;
  SET LOCAL request.jwt.claim.sub = :compte_test;
  SET LOCAL request.jwt.claims = json_build_object('sub', :compte_test)::text;

  SELECT public.claim_combat_reward(
           gen_random_uuid(),      -- p_combat_id NEUF
           'c1_s1',                -- étape valide (75 XP)
           false
         ) AS resultat;

  SELECT source, xp, level FROM public.hero_xp WHERE user_id = :compte_test;
ROLLBACK;
```
| Attendu | Mesure de contrôle |
|---|---|
| `ok = true` · **aucun `42703`, `42804`, `42P01`** | ❌ pas de `ok=false` |
| `source = 'server'` | prouve que le **`DEFAULT`** s'applique sur l'`INSERT` à colonnes explicites |
| `level` / `xp` **cohérents avec la courbe** | §3.2 |

### T-SRC-4 — une ligne créée par le serveur porte `source = 'server'`

**Fusionné avec T-SRC-3** (le `SELECT source` ci-dessus). **Test distinct inutile** — il rejouerait la même transaction.

**Doit être testé en plus, si et seulement si `0009` était un jour appliqué :** le chemin `SELECT * INTO v_xp_row`. **Aujourd'hui, il n'existe pas en production.**

### T-SRC-5 — un `source` invalide est rejeté

```sql
BEGIN;
  INSERT INTO public.hero_xp (user_id, xp, level, source)
  VALUES (:compte_test, 0, 1, 'pirate');
ROLLBACK;
```
| Attendu | |
|---|---|
| **`23514`** — `new row violates check constraint "hero_xp_source_check"` | **le `CHECK` est la seule protection contre une valeur inconnue** |

### T-SRC-6 — un `source` NULL est rejeté

```sql
BEGIN;
  INSERT INTO public.hero_xp (user_id, xp, level, source)
  VALUES (:compte_test, 0, 1, NULL);
ROLLBACK;
```
| Attendu | |
|---|---|
| **`23502`** — `null value in column "source" violates not-null constraint` | **`NOT NULL` et `CHECK` couvrent deux trous différents** — le `CHECK` seul laisserait passer `NULL` |

### T-SRC-7 — la fonction n'a pas été modifiée

```sql
SELECT p.proname,
       md5(pg_get_functiondef(p.oid)) AS empreinte,
       pg_get_function_result(p.oid)  AS retour
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname='claim_combat_reward';
```
| Attendu | Valeur de référence |
|---|---|
| 1 ligne · `retour = jsonb` | **empreinte `md5(pg_get_functiondef)` = `4b9455110d51d1d378ef810d5397eef3`** (mesurée ce jour) |

> **Cette empreinte est le seul contrôle qui détecte une altération silencieuse de la fonction.** La migration `0016` ne contient **aucun `CREATE OR REPLACE FUNCTION`** ; elle ne **peut donc pas** la modifier. **Toute variation = la migration n'a pas fait que ce qu'elle annonçait.**

### T-SRC-8 — aucune vue ne dépend de `hero_xp`

```sql
SELECT count(*) FROM pg_depend d
  JOIN pg_rewrite r ON r.oid = d.objid
  JOIN pg_class v    ON v.oid = r.ev_class
 WHERE d.refobjid = 'public.hero_xp'::regclass AND v.relkind='v';
```
| Attendu | |
|---|---|
| **`0`** | `DROP COLUMN` du `_down` restera sans dépendance |

### T-SRC-9 — non-régression absolue

**Six empreintes avant / après migration. Aucune ne doit changer.**

```sql
SELECT 'heroes'           AS objet, md5(string_agg(t::text,'|' ORDER BY user_id)) AS empreinte FROM public.heroes t
UNION ALL SELECT 'player_resources', md5(string_agg(t::text,'|' ORDER BY user_id, resource_id)) FROM public.player_resources t
UNION ALL SELECT 'crystal_wallets',  md5(string_agg(t::text,'|' ORDER BY user_id, crystal_id))  FROM public.crystal_wallets t
UNION ALL SELECT 'claim_ledger',     md5(string_agg(t::text,'|' ORDER BY user_id, claim_kind, claim_ref)) FROM public.claim_ledger t
UNION ALL SELECT 'save_snapshots',   md5(string_agg(t::text,'|' ORDER BY ctid)) FROM public.save_snapshots t
UNION ALL SELECT 'hero_xp',          count(*)::text FROM public.hero_xp;
```

**Valeurs de référence — mesurées aujourd'hui :**

| Objet | Valeur |
|---|---|
| `hero_xp` | **0 ligne** |
| `heroes` | **1 ligne** |
| `heroes.level` | **9** |
| `heroes.save_json.xp` | **146** |
| `heroes.save_json.level` | **9** |
| `claim_ledger` | **1 ligne** |
| `save_snapshots` | **10 lignes** |

> **`hero_xp` à 0 ligne rend l'ajout de la colonne strictement non destructif : `ALTER TABLE … ADD COLUMN … DEFAULT` n'a aucune ligne à réécrire.** C'est la raison pour laquelle `hero_xp` peut être modifiée maintenant, et **ne pourra plus l'être sans précaution après l'amorçage.**

## 3.2 Test supplémentaire demandé — répétition du même identifiant

**C'est le test de double récompense. Il ne dépend PAS de l'ajout de `source` — il doit donc être joué aussi sur l'environnement isolé, pour ne pas attribuer à `0016` un défaut préexistant.**

```sql
BEGIN;
  SET LOCAL request.jwt.claim.sub = :compte_test;
  SET LOCAL request.jwt.claims = json_build_object('sub', :compte_test)::text;

  -- appel 1
  SELECT public.claim_combat_reward('11111111-1111-1111-1111-111111111111','c1_s1',false) AS appel_1;
  SELECT xp, level, source FROM public.hero_xp WHERE user_id = :compte_test;

  -- appel 2 : MÊME p_combat_id
  SELECT public.claim_combat_reward('11111111-1111-1111-1111-111111111111','c1_s1',false) AS appel_2;
  SELECT xp, level FROM public.hero_xp WHERE user_id = :compte_test;

  -- trace d'idempotence
  SELECT claim_kind, claim_ref, count(*) FROM public.claim_ledger
   WHERE user_id = :compte_test AND claim_kind='combat'
   GROUP BY 1,2;
ROLLBACK;
```

| # | Attendu | Pourquoi |
|---|---|---|
| 1 | `appel_1.ok = true`, `xp`/`level` cohérents §3.3 | référence |
| 2 | **`appel_2.ok = false`, `error = 'ALREADY_CLAIMED'`** | la PK `(user_id,'combat',combat_id)` → `23505` → **exception interceptée** |
| 3 | **`xp` et `level` inchangés après l'appel 2** | **c'est la preuve de l'absence de double récompense** |
| 4 | **1 seule ligne** dans `claim_ledger` pour ce `combat_id` | la trace d'idempotence est unique |
| 5 | `player_resources` **inchangé** par l'appel 2 | argent/diamants/éclats non doublés |

> **Ordre critique à ne pas manquer :** dans la fonction, l'`INSERT` dans `claim_ledger` est **exécuté AVANT** tout crédit. Le `RETURN` sur `unique_violation` **interrompt la transaction avant les `INSERT` de ressources**. **Si l'ordre était inversé, `ALREADY_CLAIMED` serait vrai ET la récompense doublée.** Le test n°3 est donc le seul qui prouve réellement le mécanisme.

## 3.3 Valeurs attendues — calculées, pas supposées

**Courbe vivante (mesurée, `493c5a76…`) :**
```
xp_for_next_level(l) = round( 20 · l^1,29 · (1 + (l−29)·0,05 si l ≥ 30) )
                      = 0 si l ≥ 50 ou l < 1
```
**Paliers :** niveau 1→2 = **20** · 2→3 = **49** · 3→4 = **83** · 4→5 = **120** · 5→6 = **159** · 6→7 = **202** · 7→8 = **246** · 8→9 = **292** · 9→10 = **340** · 10→11 = **390**
**Cumul niveau 1 → 50 = 93 020 XP** ✅ *(cohérent avec le référentiel validé)*

| Scénario | Départ | Gain | **Attendu `level` / `xp`** | Niveau gagné |
|---|---|---|---|---|
| **T-SRC-3** — `c1_s1` sur compte neuf | 1 / 0 | 75 | **3 / 6** | ✅ |
| **T-SRC-3 (alt.)** — `c1_s1` sur l'état réel | **9 / 146** | 75 | **9 / 221** | ❌ |
| `c5_s3` sur compte neuf | 1 / 0 | 6 500 | **18 / 370** | ✅ |
| `c5_s3` cauchemar (×1,8) sur compte neuf | 1 / 0 | 11 700 | **23 / 797** | ✅ |
| `c5_s3` cauchemar sur l'état réel | 9 / 146 | 11 700 | **24 / 972** | ✅ |

> **Le scénario « alt. » est le plus significatif : sur l'état réel (niveau 9, 146 XP), `c1_s1` ne fait PAS monter de niveau.** `leveled_up = false`. **Un test qui attendrait `leveled_up = true` échouerait à tort.** C'est exactement le genre d'erreur qui ferait conclure à une régression inexistante.

**Ressources attendues pour T-SRC-3 (`c1_s1`, non-cauchemar) :** crédit `silver +160` · `rubies +8` · `soulShards +8`, **chacune une fois**.

## 3.4 Conditions d'exécution — non négociables

| # | Condition | Raison |
|---|---|---|
| 1 | **`BEGIN` par test, `ROLLBACK` systématique** | aucun état laissé, rejouable |
| 2 | **`auth.uid() IS NOT NULL` vérifié avant tout appel** | sinon `AUTH_REQUIRED` masque tout (§2.5) |
| 3 | **compte de test fictif**, jamais le compte `be4a0110-…` | la fonction écrit dans `heroes.save_json` et `heroes.level` |
| 4 | **`p_combat_id` neuf par test** (`gen_random_uuid()`) | sinon `ALREADY_CLAIMED` dès le 1er appel |
| 5 | **ne jamais réutiliser un `combat_id` déjà présent** dans `claim_ledger` | il y a **1 ligne** existante — à ne pas heurter |
| 6 | **comparer `heroes` AVANT l'appel et APRÈS `ROLLBACK`** | ⚠️ `claim_combat_reward` **modifie `heroes`** dans son corps (§1.5, `UPDATE public.heroes SET save_json = …, level = …`). Exiger `heroes` inchangé **après l'appel** serait une erreur |
| 7 | **`_down` testé en `BEGIN`/`ROLLBACK`** | le `DROP COLUMN` ne doit être joué qu'en transaction annulée |
| 8 | **vérifier `schema_migrations` après application** | leçon `0014` : appliquée mais **non tracée** |

> **La condition 6 est une correction déjà enregistrée : l'égalité de valeurs `(level, xp)` entre `save_json` et `hero_xp` n'est PAS une preuve d'identité de ligne. La seule comparaison légitime est l'empreinte de `heroes` avant l'appel et après `ROLLBACK`.**

---

# 4. MIGRATION `source` — SQL complet (proposé, NON créé, NON appliqué)

**Nom : `0016_hero_xp_source.sql` — proposition, NON confirmée.**

**Ce que la §1 change à ce nom :** `0015` est **libre et non appliquée**. Le trou `0015` est donc **un choix de convention**, pas une contrainte. **`0015` reste toutefois associé par trois documents de conception à `sale_ledger`** — le réutiliser créerait une ambiguïté documentaire réelle. **`0016` reste le choix recommandé**, pour cette raison et non pour une raison de registre (le registre n'utilise pas de préfixes `00xx`).

## 4.1 `0016_hero_xp_source.sql`

```sql
-- ============================================================================
-- S-GRAVARE — MIGRATION 0016 : PROVENANCE DES LIGNES hero_xp
--
-- Ajoute la colonne `source` pour distinguer une ligne créée par le serveur
-- d'une ligne issue de l'amorçage historique depuis save_json.
--
-- N'ÉCRIT AUCUNE DONNÉE. N'AMORCE RIEN. Ne touche ni heroes, ni les
-- ressources, ni les inventaires, ni les quêtes, ni les récompenses.
-- La table est vide (0 ligne) : aucune progression existante n'est modifiée.
-- ============================================================================

-- 1. La colonne. NOT NULL + DEFAULT garantit qu'aucune ligne ne peut avoir
--    de provenance inconnue, même les lignes futures insérées sans la citer.
ALTER TABLE public.hero_xp
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'server';

-- 2. Les valeurs autorisées.
ALTER TABLE public.hero_xp
  DROP CONSTRAINT IF EXISTS hero_xp_source_check;

ALTER TABLE public.hero_xp
  ADD CONSTRAINT hero_xp_source_check
  CHECK (source IN ('server', 'legacy_backfill'));

-- 3. Documentation.
COMMENT ON COLUMN public.hero_xp.source IS
  'Provenance de la ligne. server = ecrite par claim_combat_reward ; '
  'legacy_backfill = amorcage historique depuis save_json.';

-- 4. Aucun changement de droits : les GRANT/REVOKE existants sont au niveau
--    table (0009:258-259) et couvrent déjà la nouvelle colonne.
```

## 4.2 `0016_down.sql`

```sql
-- ============================================================================
-- S-GRAVARE — MIGRATION 0016 (RETOUR ARRIERE)
-- ============================================================================
ALTER TABLE public.hero_xp
  DROP CONSTRAINT IF EXISTS hero_xp_source_check;

ALTER TABLE public.hero_xp
  DROP COLUMN IF EXISTS source;
```

## 4.3 Ce que la §1.5 confirme, et ce qu'elle infirme

| Affirmation de `A1b-PHASE-A-COLONNE-SOURCE.md` | Verdict après mesure |
|---|---|
| « aucun `CREATE OR REPLACE FUNCTION` ⇒ l'empreinte de `claim_combat_reward` doit rester identique » | ✅ **VRAI** — et c'est le contrôle **T-SRC-7** |
| « RLS et `GRANT` au niveau **table** ⇒ aucun ajustement » | ✅ **VRAI** — `REVOKE`/`GRANT` mesurés au niveau table |
| « `:730` `INSERT` à colonnes explicites ⇒ le `DEFAULT` s'applique sans modifier la fonction » | ✅ **VRAI** — la production fait bien `INSERT INTO public.hero_xp (user_id, xp, level)` |
| « `:752` `UPDATE` ne touche pas `source` » | ✅ **VRAI** — `UPDATE … SET xp, level, updated_at` |
| « `0` vue dépendante » | ✅ **VRAI** — T-SRC-8 |
| « `:690`/`:734` `%ROWTYPE` résolu à l'exécution ⇒ compatible » | 🔴 **SANS OBJET** — **ces lignes n'existent pas en production.** Le `%ROWTYPE` vivant porte sur `campaign_stages`, pas sur `hero_xp`. |
| « `SELECT * INTO v_xp_row` accepte la 5ᵉ colonne » (T-SRC-3) | 🔴 **NON TESTABLE EN PRODUCTION** — à reformuler (§3.1) |

> **La migration elle-même n'a pas besoin d'être modifiée : elle est correcte et réversible. C'est la *justification* qui doit être corrigée, pas le SQL.**

---

# 5. RÉSULTATS ATTENDUS — tableau de synthèse

| Test | Attendu | Preuve apportée |
|---|---|---|
| **T-SRC-0** | `auth.uid()` non `NULL` | condition de validité de tous les autres |
| **T-SRC-1** | `text` / `NO` / `'server'` | colonne créée |
| **T-SRC-2** | **5 contraintes** (4 + 1) | `CHECK` en place |
| **T-SRC-3** | `ok = true`, `source = 'server'`, `level/xp` = **3/6** (ou **9/221**) | aucun chemin cassé |
| **T-SRC-5** | **`23514`** | valeur inconnue refusée |
| **T-SRC-6** | **`23502`** | `NULL` refusé |
| **T-SRC-7** | empreinte `4b945511…` **inchangée** | fonction non altérée |
| **T-SRC-8** | `0` vue | `_down` sans dépendance |
| **T-SRC-9** | 6 empreintes inchangées, `hero_xp` = **0 ligne** | aucune progression touchée |
| **Répétition** | `ALREADY_CLAIMED`, **XP inchangé**, **1 ligne** `claim_ledger` | **aucune double récompense** |

---

# 6. RISQUES RESTANTS

| # | Risque | Gravité | Statut |
|---|---|---|---|
| **R1** | **La migration est validée contre un dépôt qui ne représente pas la production.** 13 fonctions et 4 tables n'y sont pas ; `0009` est périmé. | 🔴 | **NOUVEAU** — ne disparaîtra pas sans `config.toml` + lien CLI |
| **R2** | **Le test T-SRC-3 d'origine testait un chemin de code absent** — il aurait « réussi » sans rien prouver | 🔴 | **CORRIGÉ** (§3.1) |
| **R3** | `config.toml` absent → **`supabase db push` impossible** ; le connecteur exécute du SQL brut, **sans transaction gérant les échecs partiels** | 🔴 | inchangé depuis `306a845` |
| **R4** | **`0002` est un placeholder** → toute reconstruction depuis le dépôt produit un environnement **sans administration** | 🟠 | **NOUVEAU** |
| **R5** | `0009` périmé → **si `0009` était appliqué un jour tel quel, `claim_combat_reward` régresserait** vers la version `%ROWTYPE` | 🟠 | **NOUVEAU** — `0009` ne doit **jamais** être rejoué |
| **R6** | `hero_public` toujours `security_invoker=false` malgré `harden_hero_public_view` au registre | 🟠 | §1.7 — **non investigué, hors périmètre** |
| **R7** | Environnement isolé **infidèle par construction** (§2.4) → T-SRC-3 sur Option B valide le dépôt, pas la production | 🟠 | **NOUVEAU** |
| **R8** | `0014` appliquée mais **non tracée** → précédent prouvant que `0016` pourrait l'être aussi | 🟠 | **mitigation : vérifier `schema_migrations` après application** |
| **R9** | Aucune donnée de `hero_xp` → **l'amorçage seul ne répare rien** : sans branchement, `save_json` monte et `hero_xp` se fige ⇒ divergence dès le premier combat | 🔴 | inchangé |
| **R10** | `heroes` reste `arwdDxtm` pour `anon` 🔴 (A1) | 🔴 | inchangé — **hors périmètre de cette migration** |
| **R11** | Les deux conceptions `0015` divergent (`sell_items_idem` présent dans l'une, absent de l'autre) | 🟠 | **NOUVEAU** — à trancher avant tout chantier `0015` |

---

# 7. CE QUI ATTEND TA DÉCISION

| # | Décision | Ma recommandation |
|---|---|---|
| **1** | **Option A (branche Supabase, plan payant, données réelles, fidèle) ou Option B (projet jetable, gratuit, infidèle) ?** | **A si le plan le permet** — sinon **B en acceptant explicitement que T-SRC-3 ne prouve que le dépôt** |
| **2** | **Confirmer `0016`** malgré le trou `0015` | **Oui** — `0015` est libre mais documenté pour `sale_ledger` (3 documents) |
| **3** | **Reformuler T-SRC-3** (le test d'origine ne prouve pas ce qu'il annonce) | **Oui** — §3.1 |
| **4** | **Corriger la §4.1/§4.2 de `A1b-PHASE-A-COLONNE-SOURCE.md`** | **Oui** — la justification, pas le SQL |
| **5** | **Autoriser la création d'un environnement de test** | **Sur ton feu vert uniquement** |
| **6** | **Traiter `0002` et `0009`** (fichiers non fidèles) | **Hors périmètre de l'amorçage** — mais à ne jamais rejouer |

---

# 8. ÉTAT DE LA BASE — inchangé, mesuré

| Objet | Valeur |
|---|---|
| `hero_xp` | **0 ligne · 4 colonnes** (`user_id`, `xp`, `level`, `updated_at`) |
| `heroes` | **1 ligne · 15 colonnes** |
| `heroes.level` / `save_json.level` / `save_json.xp` | **9** / **9** / **146** |
| `claim_ledger` | **1 ligne** |
| `save_snapshots` | **10 lignes** |
| `sale_ledger` | **absent** |
| `sell_items_idem`, `_sell_refusal` | **absents** |
| Registre | **34 entrées** · `version_max = 20261202173118` · **`0015` absente** |

**Aucune écriture SQL. Aucune migration appliquée. Aucun fichier de code modifié. Aucune migration créée. Aucun projet Supabase créé ni connecté. Aucun commit.**

**J'attends ta validation.**
