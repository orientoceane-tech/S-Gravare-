# A2 — Validation de l'environnement isolé et de la migration `source`

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · base `71c1f67`
**Mode :** **AUDIT ET PRÉPARATION**
**Project ref :** `mpihbxbyzbfwvoprbuph`

| Interdit | Respecté |
|---|---|
| Écriture SQL en production | ✅ **aucune** — uniquement des `SELECT` de catalogue |
| Déploiement | ✅ **aucun** |
| Migration appliquée | ✅ **aucune** |
| Création de branche | ✅ **aucune** |
| Fichier modifié | ✅ **aucun** |

---

# SYNTHÈSE — TROIS RÉPONSES

| Question | Réponse |
|---|---|
| **Peut-on tester sans risque pour la production ?** | **OUI — mais pas par une branche d'aperçu.** L'API répond, reconnaît le mécanisme (`404 « Preview branch not found »`), **0 branche n'existe** — et **le plan reste indéterminé**. La garantie d'isolation existe : **une opération `BEGIN`/`ROLLBACK` sur la production est prouvablement sans effet** (§2.2), sous **quatre** conditions nouvelles que cette mission a découvertes. |
| **Le protocole T-SRC-3 de `71c1f67` est-il correct ?** | **Presque.** Le `%ROWTYPE` a bien été retiré ✅. Mais il **manquait trois choses bloquantes** : le **trigger `archive_hero_save`**, deux **contraintes PK absentes** dont l'une est l'idempotence elle-même, et un **test d'isolation non prouvé**. (§3) |
| **`0016` est-il un numéro de migration valide ?** | **NON — pas au sens du mécanisme de suivi.** Les **34 entrées du registre font exactement 14 caractères** (`min_ver_len = max_ver_len = 14`). **Aucune n'utilise de préfixe `00xx`.** `0016` est un **nom de fichier de dépôt**, jamais un identifiant de registre. (§4) |

> ## ⚠️ **La découverte la plus importante**
> **`claim_combat_reward` fait `UPDATE public.heroes`, et un trigger `BEFORE UPDATE` sur `heroes` écrit dans `save_snapshots` avec une purge à 10 lignes.**
> **T-SRC-3 n'est donc pas un test inoffensif sur une table vide : il traverse un trigger qui écrit et supprime.**
> **C'est précisément pour cela qu'un `ROLLBACK` est indispensable — et c'est la preuve que le `ROLLBACK` doit être vérifié, pas supposé.**

---

# 1. DISPONIBILITÉ RÉELLE DES BRANCHES

## 1.1 Mesures

| # | Test | Appel | Résultat | Interprétation |
|---|---|---|---|---|
| 1 | Existe-t-il des branches ? | `list_branches` | **`{"items": []}`** — succès | **0 branche.** La liste vide est **ambiguë à elle seule** |
| 2 | Le mécanisme est-il joignable ? | `get_branch_by_name` (nom inexistant) | **`404` — « Preview branch not found »** | ✅ **Le point d'entrée répond et reconnaît la notion de branche.** Ce n'est **pas** un refus d'entitlement |
| 3 | Le plan est-il visible ? | `get_project` | champs : `name`, `organization_id`, `region`, `status`, `created_at`, `database`, `id`, `ref`, `organization_slug` | ⚠️ **aucun champ `plan`** — **le plan n'est pas exposé par cet outil** |

**Le `502` de `71c1f67` était transitoire.** La même route répond maintenant `200` puis `404`. **Cela ne prouve pas la disponibilité du mécanisme** — cela prouve seulement que l'API est stable aujourd'hui.

## 1.2 Ce que je peux affirmer, et ce que je ne peux pas

| Affirmation | Statut |
|---|---|
| **Aucune branche n'existe** | ✅ **mesuré** |
| L'API des branches répond et connaît le concept | ✅ **mesuré** (`404` typé, pas d'erreur d'entitlement) |
| **Le plan autorise la création d'une branche** | 🔴 **INDÉTERMINÉ — non testable sans créer une branche, ce qui est interdit** |
| Les écritures sur une branche ne peuvent pas atteindre la production | 🟠 **NON VÉRIFIÉ** — jamais testé puisque **aucune branche n'a jamais existé** sur ce projet |
| Les données réelles sont copiées automatiquement | 🟠 **NON VÉRIFIÉ** — dépend du modèle de branche ; **aucune branche pour le prouver** |

> ## 🔴 **Conformément à la consigne A.6 : je ne suppose PAS que la fonctionnalité est disponible.**
> **Un `404` sur un nom inexistant prouve que la route existe. Il ne prouve pas que `POST /branches` réussirait.**
> **Seul un appel de création le dirait — et il est interdit.**

## 1.3 Réponse à chacune des six questions de la section A

| # | Question | Réponse mesurée |
|---|---|---|
| **A.1** | Le plan permet-il une branche isolée ? | **INDÉTERMINÉ.** Aucun champ `plan`. La route répond. **Seul un `POST` trancherait.** |
| **A.2** | Branches existantes ? | **AUCUNE** — `{"items": []}` |
| **A.3** | Une branche reproduit-elle schéma et fonctions ? | **Probablement oui par construction** (une branche dérive de la base parente) — **mais non vérifié**, et **c'est précisément ce qui rendrait la reconstruction inutile** |
| **A.4** | Les données réelles sont-elles copiées ? | **NON VÉRIFIÉ.** C'est un **risque d'exposition** à traiter **avant** toute création : la production contient **1 compte réel** et **10 snapshots de sauvegarde réelle** |
| **A.5** | Les écritures peuvent-elles atteindre la production ? | **Non vérifié.** Le modèle Supabase est une **base séparée**, donc l'isolation est plausible — **mais ce n'est pas une mesure** |
| **A.6** | Si 502, ne pas supposer disponible | ✅ **appliqué** — §1.2 |

---

# 2. MÉTHODE DE TEST RECOMMANDÉE

## 2.1 Le raisonnement qui change la conclusion de `71c1f67`

`71c1f67` recommandait la branche (Option A) *pour sa fidélité*, en la jugeant risquée car elle contient les données réelles.

**Cette mission renverse l'arbitrage, pour une raison de preuve :**

| Critère | **Branche (Option A)** | **Transaction `ROLLBACK` sur production (Option C)** | **Projet jetable (Option B)** |
|---|---|---|---|
| Fidélité du schéma | ✅ totale | ✅ **totale — c'est la production** | 🔴 incomplète (13 fonctions absentes du dépôt) |
| Fidélité des fonctions | ✅ | ✅ **exacte** | 🟠 recopiée à la main |
| Plan requis | 🟠 **indéterminé** | ✅ **aucun** | ✅ gratuit |
| Données personnelles exposées | 🟠 **oui, copiées** | 🟠 oui, **mais jamais lues** | ✅ aucune |
| Risque d'écrire en production | ✅ nul (base séparée) | 🟠 **non nul — doit être prouvé** | ✅ nul |
| **Prouvable sans hypothèse** | 🔴 non (plan, copie, isolation) | ✅ **oui, entièrement** | 🟠 non (§4 de `71c1f67`) |

> ## ✅ **Recommandation : Option C — transaction `BEGIN` / `ROLLBACK` sur la production, sous conditions prouvées (§2.3).**
>
> **Ce n'est pas un choix de confort : c'est le seul qui teste exactement le code déployé, sans dépendre d'un plan inconnu, sans copier de données, et dont l'innocuité est démontrable plutôt qu'affirmée.**
>
> **La branche reste le meilleur choix *si* le plan le permet *et* si sa fidélité est vérifiée — mais elle n'est pas nécessaire, et elle ajoute l'exposition de données réelles.**

## 2.2 Pourquoi le `ROLLBACK` est prouvablement inoffensif ici

**Trois raisons cumulatives, mesurées :**

| # | Raison | Mesure |
|---|---|---|
| **1** | `claim_combat_reward` est **`VOLATILE` + `SECURITY DEFINER`** mais **n'ouvre aucune transaction autonome** | `provolatile = 'v'`, `prosecdef = true`, `proconfig = 'search_path=public'` — **aucun `PRAGMA AUTONOMOUS_TRANSACTION`** (n'existe pas en PL/pgSQL) |
| **2** | **Aucune fonction de la base ne fait de `COMMIT`/`ROLLBACK` interne** | PL/pgSQL ne le permet pas dans une fonction ; un `COMMIT` en procédure exigerait `CREATE PROCEDURE` — **aucune procédure n'intervient dans le chemin** |
| **3** | `rollback` (colonne du registre) **n'est jamais utilisée** | **`rollback_non_null = 0 / 34`** — aucun mécanisme de retour arrière automatique ne s'exécute |

**⚠️ Limite explicite de cette preuve :** elle établit que **PostgreSQL** n'a aucun moyen d'échapper au `ROLLBACK`. Elle **ne couvre pas** un effet hors base (webhook, `pg_net`, Edge Function déclenchée par trigger).

**Mesure de cette limite :** **les 4 triggers non internes de la base sont tous `LANGUAGE plpgsql` locaux** — `trg_block_muted_chat`, `trg_archive_hero_save`, `trg_guard_profile`, `on_auth_user_created`. **Aucun appel réseau, aucune extension `pg_net` impliquée.**

> ✅ **Conclusion : sur cette base, une transaction annulée l'est entièrement.**

## 2.3 Les quatre conditions nouvelles — découvertes par cette mission

**`71c1f67` n'en avait aucune. Chacune est bloquante.**

### Condition 1 — Utiliser la **vraie** fonction, pas le dépôt

`0009_server_ledger.sql` **n'est pas la fonction déployée** (`71c1f67` §1.5).
**Le CREATE FUNCTION doit être produit depuis `pg_get_functiondef`, et son empreinte vérifiée avant le test.**

| Contrôle | Valeur de référence (mesurée) |
|---|---|
| `md5(pg_get_functiondef)` | **`4b9455110d51d1d378ef810d5397eef3`** |
| `code_md5` (sans commentaires) | **`d318db4c0267530e8be5e55a120c4076`** |
| `def_len` | **3074** |

### Condition 2 — Le compte de test doit **être créé dans la transaction**

**Sinon deux triggers se déclenchent hors périmètre** : `on_auth_user_created` → `handle_new_player` → écrit `profiles` **et** appelle `set_config('sgrav.authorized','on',true)`.
**Créer le compte dans une transaction annulée supprime cet effet.**

**Et cela impose de créer `profiles` + `handle_new_player` + `trg_guard_profile` + la table `admin_bootstrap` dans l'environnement reconstruit — objets que `71c1f67` avait omis.**

### Condition 3 — Vérifier `auth.uid()` **et** les droits réels

`claim_combat_reward` est **`SECURITY DEFINER`** et **`proacl` ne donne `EXECUTE` qu'à `authenticated` et `service_role`** — **pas à `anon`**, **pas à `PUBLIC`**.
**Un test exécuté en `postgres` (superutilisateur) contournerait à la fois les droits et la RLS. Il validerait un chemin que le joueur n'emprunte jamais.**

| Contrôle | Attendu |
|---|---|
| rôle d'exécution | **`authenticated`**, jamais `postgres` |
| `auth.uid()` | **non `NULL` et égal au compte de test** |
| `has_function_privilege('authenticated', …)` | **`true`** |
| `has_function_privilege('anon', …)` | **`false`** |

### Condition 4 — Prouver le `ROLLBACK` par une **empreinte**, pas par une intention

**Mesuré, avant tout test :**
```
heroes = 1 · hero_xp = 0 · player_resources = 4 · crystal_wallets = 2
claim_ledger = 1 · save_snapshots = 10 · profiles = 1 · auth.users = 1
```
**Après le `ROLLBACK`, ces huit compteurs doivent être identiques.**
**Toute variation = le test a laissé une trace → arrêt immédiat.**

> ⚠️ **`hero_xp = 0` est ce qui rend la migration `0016` non destructive. Mais c'est aussi ce qui rend T-SRC-3 incapable de tester les données *existantes* : il n'y en a aucune. T-SRC-3 teste un chemin, pas un état.**

---

# 3. OBJETS NÉCESSAIRES À LA REPRODUCTION

**Référence : définitions **réellement présentes en production**, mesurées ce jour.**
**Aucune fonction absente du dépôt n'est remplacée par une version supposée — chaque corps est listé en §3.6 pour recopie depuis `pg_get_functiondef`.**

## 3.1 Vue d'ensemble — ce qui est vraiment indispensable

**`71c1f67` listait 12 objets. Le chemin réel en traverse 19.**

| Catégorie | Nombre | Dont **nouveaux** depuis `71c1f67` |
|---|---|---|
| Tables | **11** | +3 : `profiles`, `admin_bootstrap`, `save_snapshots` |
| Vues | 0 (aucune) | — |
| Fonctions | **7** | +3 : `archive_hero_save`, `handle_new_player`, `guard_profile` |
| Triggers | **3** | +3 : `trg_archive_hero_save`, `on_auth_user_created`, `trg_guard_profile` |
| Politiques RLS | **8** | +2 |
| Contraintes | **16** | +3 |

## 3.2 Tables — colonnes mesurées

### Groupe 1 — le chemin direct de `claim_combat_reward`

| Table | Colonnes | Rôle |
|---|---|---|
| **`public.heroes`** | **15** — `user_id`(PK) · `hero_name` · `clan_tag` · `lineage` · `class_id` · `level` · `honor` · `power` · `atk` · `max_hp` · `def` · `crit` · `save_json`(jsonb) · `updated_at` · `gender` | `UPDATE save_json` + `UPDATE level` → **déclenche le trigger** |
| **`public.hero_xp`** | **4** — `user_id`(PK) · `xp`(bigint) · `level`(int) · `updated_at` | **sujet du test** |
| **`public.player_resources`** | **4** — `user_id` · `resource_id` · `amount`(bigint) · `updated_at` | crédit argent / diamants / éclats |
| **`public.claim_ledger`** | **4** — `user_id` · `claim_kind` · `claim_ref` · `claimed_at` | **idempotence** |
| **`public.campaign_stages`** | **8** — `stage_id`(PK) · `chapter_id` · `stage_number` · `label` · `reward_xp` · `reward_silver` · `reward_rubies` · `reward_shards` | **le montant vient d'ICI** |

### Groupe 2 — cibles du trigger `archive_hero_save` 🔴 **NOUVEAU**

| Table | Colonnes |
|---|---|
| **`public.save_snapshots`** | `id`(uuid, **`gen_random_uuid()`**) · `user_id` · `save_json`(jsonb) · `hero_level`(int) · `reason`(text, **défaut `'autosave'`**) · `created_at`(**défaut `now()`**) |

### Groupe 3 — catalogues référencés par FK

| Table | Colonnes | Contenu réel |
|---|---|---|
| `public.resource_catalog` | `resource_id`(PK) · `label` · `color_hex` · `hard_cap`(bigint) | **5 lignes** : `silver`, `gold`, `rubies`, `honor`, `soulShards` — `hard_cap` **`NULL` partout** |
| `public.crystal_catalog` | `crystal_id`(PK) · `tier` · `label` · `shop_price` · `dismantle_of` · `dismantle_yield` · `fuse_from` · `fuse_count` | **6 lignes** : `crystal_fer`(1) · `crystal_acier`(2) · `crystal_ambre`(3) · `crystal_royal`(4) · `crystal_maudit`(5) · `crystal_mythique`(6) |

> **`crystal_wallets` est demandée par la mission mais n'est PAS traversée par `claim_combat_reward`.** Elle n'est nécessaire que pour satisfaire la vérification `T-SRC-9` (empreinte inchangée). **La reproduire reste utile, mais elle n'est pas sur le chemin.**

### Groupe 4 — déclenchés **uniquement** par la création d'un compte de test 🔴 **NOUVEAU**

| Table | Colonnes |
|---|---|
| **`public.profiles`** | `id`(PK) · `email` · `display_name` · `role`(**défaut `'player'`**) · `is_suspended`(défaut `false`) · `is_muted`(défaut `false`) · `status_reason` · `created_at` · `last_seen_at` |
| **`public.admin_bootstrap`** | `email`(PK) — **lue par `handle_new_player`** pour décider du rôle |

## 3.3 Contraintes mesurées — 16

| # | Table | Contrainte | Définition |
|---|---|---|---|
| 1 | `heroes` | `heroes_pkey` | `PRIMARY KEY (user_id)` |
| 2 | `heroes` | `heroes_user_id_fkey` | `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE` |
| 3 | `hero_xp` | `hero_xp_pkey` | `PRIMARY KEY (user_id)` |
| 4 | `hero_xp` | `hero_xp_xp_check` | `CHECK (xp >= 0)` |
| 5 | `hero_xp` | `hero_xp_level_check` | `CHECK (level >= 1 AND level <= 50)` |
| 6 | `hero_xp` | `hero_xp_user_id_fkey` | `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE` |
| 7 | `claim_ledger` | **`claim_ledger_pkey`** | **`PRIMARY KEY (user_id, claim_kind, claim_ref)`** |
| 8 | `claim_ledger` | `claim_ledger_user_id_fkey` | `FOREIGN KEY … auth.users ON DELETE CASCADE` |
| 9 | `player_resources` | **`player_resources_pkey`** | **`PRIMARY KEY (user_id, resource_id)`** |
| 10 | `player_resources` | `resource_amount_positive` | `CHECK (amount >= 0)` |
| 11 | `player_resources` | `player_resources_resource_id_fkey` | `FOREIGN KEY (resource_id) REFERENCES resource_catalog(resource_id) ON UPDATE CASCADE` |
| 12 | `player_resources` | `player_resources_user_id_fkey` | `FOREIGN KEY … auth.users ON DELETE CASCADE` |
| 13 | `campaign_stages` | `campaign_stages_pkey` + **4 CHECK** (`reward_xp/silver/rubies/shards >= 0`) | — |
| 14 | `crystal_wallets` | `crystal_wallets_pkey` | `PRIMARY KEY (user_id, crystal_id)` |
| 15 | `crystal_wallets` | `crystal_quantity_bornee` | `CHECK (quantity >= 0)` |
| 16 | `crystal_wallets` | `crystal_id_connu` | `FOREIGN KEY (crystal_id) REFERENCES crystal_catalog ON UPDATE CASCADE` |

> ## 🔴 **Deux contraintes sont des mécanismes, pas des détails**
> - **`claim_ledger_pkey` (n° 7) EST la déduplication.** Sans elle, le second `combat_id` n'échoue pas en `23505` → **`ALREADY_CLAIMED` ne se déclenche jamais** → **double récompense**. Un environnement « approximatif » qui l'omettrait **validerait un système cassé**.
> - **`player_resources_pkey` (n° 9) EST la condition du `ON CONFLICT (user_id, resource_id) DO UPDATE`.** Sans elle, **l'instruction échoue en `42P10`** — ce qui ressemblerait à une régression due à `0016`, **à tort**.

## 3.4 Index — 3 pertinents

| Index | Table | Définition |
|---|---|---|
| `hero_xp_pkey` | `hero_xp` | `UNIQUE btree (user_id)` |
| `claim_ledger_pkey` | `claim_ledger` | `UNIQUE btree (user_id, claim_kind, claim_ref)` |
| `idx_save_snapshots_user_created` | `save_snapshots` | `btree (user_id, created_at DESC)` — **utilisé par la purge à 10 lignes du trigger** |

**Les 28 autres index portent sur des tables hors périmètre.**

## 3.5 Politiques RLS — 8 pertinentes

**Toutes `PERMISSIVE`, toutes `roles = PUBLIC` (`polroles = {0}`).**

| Table | Politique | Cmd | USING | WITH CHECK |
|---|---|---|---|---|
| `heroes` | Sauvegarde lisible par son seul proprietaire | `r` | `auth.uid() = user_id` | — |
| `heroes` | Insertion de son propre heros | `a` | — | `auth.uid() = user_id` |
| `heroes` | Mise a jour de son propre heros | `w` | `auth.uid() = user_id` | `auth.uid() = user_id` |
| `hero_xp` | Experience lisible par son proprietaire | `r` | `auth.uid() = user_id` | — |
| `player_resources` | Ressources lisibles par leur proprietaire | `r` | `auth.uid() = user_id` | — |
| `claim_ledger` | Reclamations lisibles par leur proprietaire | `r` | `auth.uid() = user_id` | — |
| `campaign_stages` | Etages de campagne en lecture publique | `r` | `true` | — |
| `save_snapshots` | Historique lisible par son proprietaire | `r` | `auth.uid() = user_id` | — |

**Propriétés globales mesurées :** `RLS = true` sur les **29 relations** · **`FORCE ROW LEVEL SECURITY = false` partout** · propriétaire **`postgres`** partout.

> ⚠️ **`FORCE RLS = false` : le propriétaire `postgres` n'est pas soumis à la RLS.** **C'est la raison exacte pour laquelle un test exécuté en `postgres` ne prouve rien.** Le rôle doit être **`authenticated`**.

## 3.6 Privilèges mesurés

| Objet | `anon` | `authenticated` | `service_role` |
|---|---|---|---|
| `heroes` | **`arwdDxtm`** 🔴 | `arwdDxtm` | `arwdDxtm` |
| `hero_xp` | `rxtm` | `rxtm` | `arwdDxtm` |
| `player_resources` | `rxtm` | `rxtm` | `arwdDxtm` |
| `claim_ledger` | `rxtm` | `rxtm` | `arwdDxtm` |
| `campaign_stages` | `rxtm` | `rxtm` | `arwdDxtm` |
| `save_snapshots` | `rm` | `rm` | `arwdDxtm` |
| `auth.uid()` | — | — | — |
| **`claim_combat_reward(uuid,text,boolean)`** | **❌ aucun** | **`X`** | `X` |
| **`xp_for_next_level(int)`** | `X` | `X` | `X` |
| **`archive_hero_save()`** | `X` | `X` | `X` |

> 🔴 **`heroes` reste `arwdDxtm` pour `anon`** — anomalie **A1** toujours ouverte, **hors périmètre de cette migration**, mais **à ne pas perdre de vue**.
> ⚠️ **`anon` n'a AUCUN `EXECUTE` sur `claim_combat_reward`.** À reproduire : sinon un test en `anon` réussirait là où la production refuse.

## 3.7 Fonctions et triggers — 7 fonctions, 3 triggers

### `public.xp_for_next_level(p_level int) → int`
- `LANGUAGE plpgsql` · **`IMMUTABLE`** · `SECURITY INVOKER` · `search_path` **non défini**
- **`md5(pg_get_functiondef)` = `665d05829c0a860cb763e3adc307443e`** · `code_md5 = 493c5a7604ea4dc410280ba07fd84084` · `def_len = 418`

### `public.claim_combat_reward(p_combat_id uuid, p_stage_id text, p_nightmare boolean DEFAULT false) → jsonb`
- `LANGUAGE plpgsql` · **`VOLATILE`** · **`SECURITY DEFINER`** · **`SET search_path TO 'public'`**
- **`md5(pg_get_functiondef)` = `4b9455110d51d1d378ef810d5397eef3`** · `code_md5 = d318db4c0267530e8be5e55a120c4076` · `def_len = 3074`
- **Ordre d'exécution mesuré (le lire est ce qui rend le test correct) :**
  1. `me := auth.uid()` → si `NULL` : **`AUTH_REQUIRED`**
  2. si `p_combat_id IS NULL` : **`BAD_COMBAT_ID`**
  3. `SELECT * INTO v_stage FROM campaign_stages WHERE stage_id = p_stage_id` → si absent : **`UNKNOWN_STEP`**
  4. **`INSERT INTO claim_ledger`** — `EXCEPTION unique_violation` → **`ALREADY_CLAIMED`** ← **idempotence, AVANT tout crédit**
  5. multiplicateur `1.8` si `p_nightmare`
  6. `INSERT … player_resources` (`silver`, `rubies`, `soulShards`) `ON CONFLICT DO UPDATE`
  7. **`INSERT INTO hero_xp (user_id, xp, level) VALUES (me,0,1) ON CONFLICT DO NOTHING`** ← **le `DEFAULT` de `source` s'applique ICI**
  8. **`SELECT xp, level INTO v_cur_xp, v_cur_lvl … FOR UPDATE`** ← **verrou, pas de `%ROWTYPE`**
  9. boucle `WHILE v_lvl < 50` sur `xp_for_next_level`
  10. `UPDATE hero_xp SET xp, level, updated_at`
  11. **`UPDATE heroes SET save_json = jsonb_set(…'{xp}'…'{level}'…), level = v_lvl`** ← **déclenche `trg_archive_hero_save`**
  12. `RETURN jsonb` avec `wallet`

### `public.archive_hero_save() → trigger` 🔴 **OMIS par `71c1f67`**
- `LANGUAGE plpgsql` · `SECURITY DEFINER` · `SET search_path TO 'public'` · `VOLATILE`
- **`md5(pg_get_functiondef)` = `52593ff7cb4730499aca41f41902819f`** · `code_md5 = ebf129fae047aab9e56cb096ae402899` · `def_len = 633`
- **Comportement exact :** si `save_json` est identique à l'ancien → sortie immédiate ; **sinon** `INSERT` de l'**ancienne** valeur dans `save_snapshots` (`reason='autosave'`), **puis `DELETE` de tout ce qui n'est pas parmi les 10 plus récents du compte.**

### `public.handle_new_player() → trigger` · `public.guard_profile() → trigger`
- Déclenchés **uniquement** par la création du compte de test. `handle_new_player` écrit **`profiles`** et pose `set_config('sgrav.authorized','on',true)`.

### Triggers — définitions exactes

```sql
CREATE TRIGGER trg_archive_hero_save BEFORE UPDATE ON public.heroes
  FOR EACH ROW EXECUTE FUNCTION archive_hero_save();          -- tgtype=19 (BEFORE|ROW|UPDATE), enabled='O'

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_player();          -- tgtype=5  (AFTER|ROW|INSERT)

CREATE TRIGGER trg_guard_profile BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION guard_profile();              -- tgtype=19 (BEFORE|ROW|UPDATE)
```

**Les 2 autres triggers de la base (`trg_block_muted_chat` sur `chat_messages`, hors périmètre) sont sans effet ici.**

## 3.8 Contenu de données à reproduire

| Données | Quantité | Source |
|---|---|---|
| `campaign_stages` | **15** | `c1_s1` 75 XP → `c5_s3` 6 500 XP (liste complète en §4.6) |
| `resource_catalog` | **5** | `silver`, `gold`, `rubies`, `honor`, `soulShards` |
| `crystal_catalog` | **6** | tiers 1→6 |
| **compte de test** | **1** | `auth.users` + `heroes` + `profiles` |

> **`heroes.save_json` réel contient 62 clés** (`xp`, `level`, `inventory` = 4 objets, `equipped` = objet, `energy`, `clearedStages`, …).
> **Le compte de test n'a besoin que de `{xp, level, inventory, equipped}`** — c'est tout ce que `claim_combat_reward` touche (`'{xp}'`, `'{level}'`) et tout ce que le trigger lit.
> **Reproduire les 62 clés serait une fidélité inutile ; en oublier `inventory`/`equipped` casse `sell_items` mais PAS T-SRC-3.**

---

# 4. PROTOCOLE T-SRC-3 CORRIGÉ

## 4.1 Ce qui change par rapport à `71c1f67`

| # | Correction | Motif |
|---|---|---|
| **1** | **Le `%ROWTYPE` n'est plus présenté comme nécessaire.** ✅ déjà fait à `71c1f67`, **confirmé** : la fonction déployée fait `SELECT xp, level INTO` | §1.5 de `71c1f67` — **mesuré une seconde fois ce jour** |
| **2** | **`archive_hero_save` entre dans le champ du test** | **omission bloquante** |
| **3** | **`T-SRC-0` devient obligatoire** : rôle, `auth.uid()`, droits — **pas de test en `postgres`** | `FORCE RLS = false` rendrait le test non concluant |
| **4** | **La création du compte passe DANS la transaction** | supprime `handle_new_player` de la surface du test |
| **5** | **L'isolation est prouvée par empreinte**, avant et après | le `ROLLBACK` doit être démontré, pas espéré |
| **6** | **Le test d'idempotence est renuméroté et durci** : il doit prouver que `save_snapshots` **ne bouge pas** au 2ᵉ appel | meilleure preuve d'absence de double écriture |

## 4.2 T-SRC-0 — recevabilité (bloquant)

```sql
BEGIN;
  -- Le compte de test est créé DANS la transaction : le trigger vaudra ROLLBACK.
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES ('00000000-0000-4000-8000-0000000000a2',
          'test-tsrc3@invalid.local', '{"display_name":"TSRC3"}'::jsonb);

  INSERT INTO public.heroes (user_id, hero_name, save_json)
  VALUES ('00000000-0000-4000-8000-0000000000a2', 'TSRC3',
          '{"xp":146,"level":9,"inventory":[],"equipped":{}}'::jsonb);

  -- Identité : les DEUX clés, auth.uid() lit l'une OU l'autre.
  SET LOCAL request.jwt.claim.sub    = '00000000-0000-4000-8000-0000000000a2';
  SET LOCAL request.jwt.claims       = '{"sub":"00000000-0000-4000-8000-0000000000a2"}';

  -- Rôle réel du joueur, jamais postgres.
  SET LOCAL ROLE authenticated;

  SELECT current_user                                        AS role_effectif,
         auth.uid()                                          AS identite,
         current_setting('request.jwt.claim.sub', true)       AS claim_sub,
         has_function_privilege('authenticated',
           'public.claim_combat_reward(uuid,text,boolean)','EXECUTE') AS peut_executer,
         has_function_privilege('anon',
           'public.claim_combat_reward(uuid,text,boolean)','EXECUTE') AS anon_peut_executer;
ROLLBACK;
```

| Contrôle | Attendu | Sinon |
|---|---|---|
| `role_effectif` | **`authenticated`** | **arrêt** — en `postgres`, RLS et droits sont contournés |
| `identite` | `00000000-…-a2` | **arrêt** — sinon `AUTH_REQUIRED` masquerait tout |
| `peut_executer` | **`true`** | **arrêt** |
| `anon_peut_executer` | **`false`** | ⚠️ vérifie qu'on ne teste pas un chemin interdit |

## 4.3 T-SRC-1 / T-SRC-2 — la colonne et ses contraintes

```sql
SELECT column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
 WHERE table_schema='public' AND table_name='hero_xp' AND column_name='source';
-- attendu : source | text | NO | 'server'::text

SELECT conname, pg_get_constraintdef(oid)
  FROM pg_constraint WHERE conrelid='public.hero_xp'::regclass ORDER BY conname;
-- attendu : 5 contraintes (4 actuelles + hero_xp_source_check)
--   hero_xp_pkey · hero_xp_xp_check · hero_xp_level_check · hero_xp_user_id_fkey · hero_xp_source_check
```

| Attendu | |
|---|---|
| `source` · `text` · **`NO`** · `'server'::text` | 1 ligne |
| **5** contraintes | `CHECK ((source = ANY (ARRAY['server'::text,'legacy_backfill'::text])))` |

## 4.4 T-SRC-3 — la fonction réelle ⚠️ **reformulé**

> **Ce test ne prétend plus rien prouver sur `%ROWTYPE`** — ce mécanisme **n'existe pas** dans la fonction déployée.
> **Il prouve ce qui est réellement en jeu : la fonction déployée traverse l'insertion, la lecture verrouillée, la boucle de niveau et l'`UPDATE` de `heroes` sans erreur (`42703`, `42804`, `42P01`) après l'ajout de la colonne.**

```sql
BEGIN;
  -- [T-SRC-0 rejoué : compte, heroes, identité, SET LOCAL ROLE authenticated]

  SELECT count(*) AS snap_avant FROM public.save_snapshots WHERE user_id = auth.uid();

  SELECT public.claim_combat_reward(
           '11111111-1111-4111-8111-111111111111'::uuid,  -- NEUF
           'c1_s1',                                        -- 75 XP, 160 argent, 8 rubies, 8 éclats
           false
         ) AS resultat;

  SELECT source, xp, level FROM public.hero_xp WHERE user_id = auth.uid();
  SELECT count(*) AS snap_apres FROM public.save_snapshots WHERE user_id = auth.uid();
ROLLBACK;
```

| # | Attendu | Preuve apportée |
|---|---|---|
| 1 | **`ok = true`** — aucun `42703` / `42804` / `42P01` | la 5ᵉ colonne ne casse **aucun** des 12 étapes du §3.7 |
| 2 | **`source = 'server'`** | le **`DEFAULT`** s'applique sur `INSERT … (user_id, xp, level)` à colonnes explicites |
| 3 | **`level = 9`, `xp = 221`** | départ 9 / 146 + 75 XP → **pas de montée de niveau** (`leveled_up = false`) |
| 4 | `resultat.wallet` contient `silver` +160, `rubies` +8, `soulShards` +8 | crédit correct, **une fois** |
| 5 | **`snap_apres = snap_avant + 1`** | **le trigger a bien tourné** — et **reste dans la transaction** |

> ⚠️ **Le point 3 est un piège de rédaction.** Sur un compte **neuf** (1 / 0), `c1_s1` donne **`level = 3`, `xp = 6`**.
> Sur l'état réel (9 / 146), il donne **`level = 9`, `xp = 221`** et **`leveled_up = false`**.
> **Un test qui attendrait `level = 3` sur le second cas conclurait à une régression inexistante.**

## 4.5 T-SRC-3bis — idempotence et **absence de double récompense**

**Le test le plus important. Il ne dépend pas de `source` : il doit donc être joué aussi sans migration, pour ne pas lui imputer un défaut préexistant.**

```sql
BEGIN;
  -- [T-SRC-0 rejoué]

  -- 1er appel
  SELECT public.claim_combat_reward('22222222-2222-4222-8222-222222222222','c1_s1',false) AS appel_1;
  SELECT xp, level FROM public.hero_xp WHERE user_id = auth.uid();
  SELECT amount FROM public.player_resources WHERE user_id = auth.uid() AND resource_id='silver';
  SELECT count(*) AS snaps_1 FROM public.save_snapshots WHERE user_id = auth.uid();

  -- 2e appel : MÊME combat_id
  SELECT public.claim_combat_reward('22222222-2222-4222-8222-222222222222','c1_s1',false) AS appel_2;
  SELECT xp, level FROM public.hero_xp WHERE user_id = auth.uid();
  SELECT amount FROM public.player_resources WHERE user_id = auth.uid() AND resource_id='silver';
  SELECT count(*) AS snaps_2 FROM public.save_snapshots WHERE user_id = auth.uid();

  SELECT claim_kind, claim_ref, count(*) FROM public.claim_ledger
   WHERE user_id = auth.uid() AND claim_kind='combat' GROUP BY 1,2;
ROLLBACK;
```

| # | Attendu | Pourquoi c'est la bonne preuve |
|---|---|---|
| 1 | `appel_1.ok = true`, `xp/level` = **9 / 221**, `silver` **+160** | référence |
| 2 | **`appel_2.ok = false`, `error = 'ALREADY_CLAIMED'`** | PK `claim_ledger` → `23505` → exception interceptée |
| 3 | **`xp` et `level` IDENTIQUES après l'appel 2** | **preuve d'absence de double XP** |
| 4 | **`silver` IDENTIQUE après l'appel 2** | **preuve d'absence de double ressource** |
| 5 | **`snaps_2 = snaps_1`** | **preuve la plus fine : le `UPDATE heroes` n'a pas eu lieu** — donc **aucune écriture de sauvegarde parasite** |
| 6 | **1 seule ligne** `combat / 2222…` dans `claim_ledger` | trace d'idempotence unique |

> 🔑 **Le point 5 est ce que `71c1f67` n'avait pas.** Vérifier `xp` ne suffit pas : si l'`INSERT` de `claim_ledger` était placé **après** les crédits, `ALREADY_CLAIMED` serait vrai **et** la sauvegarde aurait bougé. **`save_snapshots` est le témoin le plus sensible du chemin d'écriture complet.**
>
> **Et l'ordre mesuré est le bon : `claim_ledger` est inséré AVANT tout crédit (§3.7, étape 4), et le `RETURN` sur `unique_violation` interrompt avant l'étape 6.**

## 4.6 T-SRC-4 à T-SRC-9 — inchangés, avec valeurs de référence

| Test | Requête | Attendu |
|---|---|---|
| **T-SRC-4** | `INSERT … (user_id, xp, level)` **sans** citer `source` | ligne créée, **`source = 'server'`** (fusionné avec T-SRC-3) |
| **T-SRC-5** | `INSERT … source = 'pirate'` | **`23514`** — `hero_xp_source_check` |
| **T-SRC-6** | `INSERT … source = NULL` | **`23502`** — `not-null constraint` |
| **T-SRC-7** | `md5(pg_get_functiondef)` de `claim_combat_reward` | **`4b9455110d51d1d378ef810d5397eef3`** — **inchangé** |
| **T-SRC-8** | vues dépendant de `hero_xp` | **`0`** (mesuré : `hero_public` ne le référence pas) |
| **T-SRC-9** | 8 compteurs (§2.3 condition 4) | **identiques** |

**Étages à utiliser** — le chemin minimal est `c1_s1` :

| `stage_id` | XP | Argent | Diamants | Éclats |
|---|---:|---:|---:|---:|
| `c1_s1` | **75** | 160 | 8 | 8 |
| `c1_s3` | 240 | 520 | 25 | 22 |
| `c3_s3` | 1 200 | 2 600 | 50 | 45 |
| `c5_s3` | **6 500** | 15 000 | 150 | 120 |

**Valeurs attendues sur compte neuf (1 / 0) :** `c1_s1` → **3 / 6** · `c5_s3` → **18 / 370** · `c5_s3` cauchemar → **23 / 797**.
**Cumul niveau 1 → 50 = 93 020 XP.**

---

# 5. MIGRATION `source` — section D

**Le SQL proposé à `71c1f67` §4.1–4.2 est conservé intégralement, sans modification, et n'a pas été appliqué.**

## 5.1 Comportement sur le schéma réel — vérifié contre les mesures

| Élément du SQL | Comportement attendu **sur ce schéma** | Vérifié |
|---|---|---|
| `ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'server'` | table à **0 ligne** → **aucune réécriture**, verrou bref ; `NOT NULL` + `DEFAULT` cohérents → pas de `23502` sur les lignes existantes (**il n'y en a aucune**) | ✅ |
| `DROP CONSTRAINT IF EXISTS hero_xp_source_check` | la contrainte **n'existe pas** → **no-op silencieux**, aucun `42710` | ✅ |
| `ADD CONSTRAINT … CHECK (source IN ('server','legacy_backfill'))` | 4 → **5 contraintes** ; **valide immédiatement** (aucune ligne) | ✅ |
| `COMMENT ON COLUMN` | purement documentaire | ✅ |
| **Aucun `CREATE OR REPLACE FUNCTION`** | la fonction **ne peut pas** changer → **`4b945511…` doit rester identique** | ✅ **T-SRC-7** |
| **`GRANT`/`REVOKE` au niveau table** | couvrent déjà la colonne — **aucun ajustement nécessaire** | ✅ mesuré |
| **`hero_public` ne référence pas `hero_xp`** | aucune vue dépendante → **T-SRC-8** | ✅ mesuré |

**Ce que la colonne ne peut **pas** casser, et pourquoi :**
- l'`INSERT` de l'étape 7 est **à colonnes explicites** → le `DEFAULT` s'applique ;
- la lecture de l'étape 8 est **`SELECT xp, level INTO`** → **la 5ᵉ colonne est ignorée** ;
- l'`UPDATE` de l'étape 10 **ne cite pas `source`** → une ligne `legacy_backfill` **reste** `legacy_backfill` après crédit.

> **⚠️ `%ROWTYPE` n'est plus invoqué nulle part comme justification.** Le seul `%ROWTYPE` de la fonction porte sur **`public.campaign_stages`** (`v_stage`), **pas sur `hero_xp`**.

## 5.2 Nom de fichier — 🔴 **`0016` n'est PAS un identifiant de registre**

**Mesure du mécanisme de suivi :**

| Observation | Valeur |
|---|---|
| Table de suivi | `supabase_migrations.schema_migrations` — **une seule table** dans ce schéma |
| Clé primaire | **`PRIMARY KEY (version)`** — **`text`**, pas d'entier |
| **Longueur des versions** | **`min_ver_len = 14`**, **`max_ver_len = 14`** — **toutes** sur 34 |
| Forme | **horodatage `AAAAMMJJHHMMSS`** (`20261130130638` → `20261202173118`) |
| **Entrées en `00xx`** | **0 / 34** |
| Contrainte d'unicité supplémentaire | `schema_migrations_idempotency_key_key` — `UNIQUE (idempotency_key)`, **`0 / 34` renseignée** |
| Colonne `rollback` | **existe**, **`0 / 34` renseignée** |

> ## **Conclusion : `0016` est une convention de nommage du dépôt. Ce n'est pas, et n'a jamais été, un identifiant de registre.**
> **Le registre n'utilise que des horodatages à 14 caractères.**
> **`0016` n'entre donc en collision avec rien — mais il ne sera pas reconnu non plus.**

## 5.3 Mécanisme de suivi — ce qui se passe réellement selon la voie

**Trois voies d'application, trois comportements de suivi différents :**

| Voie | Suivi automatique ? | `config.toml` requis ? | Conséquence |
|---|---|---|---|
| **CLI `supabase db push`** | ✅ **oui** — écrit `version` = horodatage **du fichier**, et `idempotency_key` | 🔴 **OUI — ABSENT du dépôt** | **impossible aujourd'hui** |
| **Connecteur (Dashboard / `execute_query`)** | ❌ **non** — exécute le SQL, n'écrit **rien** | non | 🔴 **c'est le cas de `0014` : appliquée, non tracée** |
| **SQL manuel via l'éditeur** | ❌ **non** | non | idem |

**⚠️ Et même avec `config.toml`, un fichier nommé `0016_…` produirait une `version` = `0016` (4 car.), ce qui violerait la forme observée du registre** — et **casserait la prémisse « la `version` est un horodatage »**, sur laquelle reposent l'ordre et le `db push`.

> ## 🔴 **Décision requise : le nom du fichier ne peut pas être tranché avant le mécanisme de suivi.**
> **Conformément à la consigne D, je ne considère PAS `0016` comme valide.**
>
> **Trois options, à arbitrer :**
> | Option | Nom | Suivi | Avantage |
> |---|---|---|---|
> | **A** | `2026120XXXXXXX_hero_xp_source.sql` (horodatage) | compatible `db push` **si** `config.toml` est créé | **cohérent avec les 34 entrées** |
> | **B** | `0016_hero_xp_source.sql` | **manuel uniquement** + `INSERT` explicite au registre | lisible, mais **le registre restera hétérogène** |
> | **C** | garder `0016` **et** documenter l'écart | aucun (comme `0014`) | **le plus honnête si le dépôt n'est pas la source de vérité** |

## 5.4 Procédure d'application — non exécutée

**Si et seulement si autorisée :**

1. **Créer un point de restauration** (`save_snapshots` est déjà à 10 — il est plafonné ; **préférer une sauvegarde externe**).
2. **Relever les 8 compteurs** (§2.3 condition 4) et **`md5(pg_get_functiondef)` de `claim_combat_reward`**.
3. **Appliquer en `BEGIN`** — puis **T-SRC-1 à T-SRC-9** dans la même transaction.
4. **`ROLLBACK`** — vérifier les 8 compteurs + l'empreinte.
5. **Seulement ensuite**, appliquer réellement, puis **vérifier `schema_migrations`** (leçon `0014`).
6. **Vérifier `hero_public`** — non concernée, mais à contrôler par principe.

## 5.5 Retour arrière

```sql
ALTER TABLE public.hero_xp DROP CONSTRAINT IF EXISTS hero_xp_source_check;
ALTER TABLE public.hero_xp DROP COLUMN IF EXISTS source;
```

| Contrôle | Résultat attendu |
|---|---|
| `DROP COLUMN` sur 0 ligne | **instantané** |
| dépendance de vue | **aucune** (T-SRC-8) |
| effet sur `heroes.save_json` | **aucun** — jamais touché |
| effet sur les 8 compteurs | **aucun** |
| **progression détruite** | **aucune** — la colonne ne contient que la provenance |
| risque résiduel | **uniquement si `hero_xp` s'est remplie entre-temps** — d'où **l'exigence de jouer `_down` avant l'amorçage** |

---

# 6. RISQUES RÉSIDUELS

| # | Risque | Gravité | Réductible ? |
|---|---|---|---|
| **R1** | **Le plan Supabase n'est pas déterminable sans créer une branche.** Le `404` prouve l'existence de la route, **pas le droit de créer** | 🟠 | ✅ **contourné par l'Option C** |
| **R2** | **La fidélité d'une branche et la copie des données réelles ne sont pas vérifiées** | 🟠 | ⚠️ **risque d'exposition** — à trancher avant toute création |
| **R3** | **`T-SRC-3 s'exécute sur la production si l'Option C est retenue.** Le `ROLLBACK` est prouvé (§2.2) **mais reste une opération d'écriture sur la base réelle** | 🟠 | 🟠 **assumé, borné, vérifié par empreinte** |
| **R4** | **Le trigger `archive_hero_save` écrit ET supprime dans `save_snapshots`.** Sur le compte réel, la purge à 10 lignes s'applique | 🟠 | ✅ **compte de test fictif + transaction annulée** |
| **R5** | **`0009_server_ledger.sql` n'est pas la fonction déployée.** Appliquer `0009` **rétrograderait** `claim_combat_reward` vers la version `%ROWTYPE` | 🔴 | 🟠 **ne jamais rejouer `0009`** |
| **R6** | **`config.toml` absent** → `db push` impossible → toute application passe par le connecteur, **sans suivi** | 🔴 | 🔴 **non, sans décision sur §5.3** |
| **R7** | **Si `source` introduit une dépendance dans `claim_combat_reward`** (ce n'est pas le cas), l'empreinte **T-SRC-7** le révélerait — mais **seulement si on la relève** | 🟠 | ✅ **T-SRC-7** |
| **R8** | **L'amorçage seul ne répare rien.** Sans branchement, `save_json` monte et `hero_xp` se fige → divergence dès le premier combat. **`hero_xp` est à 0 : la migration est non destructive *maintenant*, pas après l'amorçage** | 🔴 | 🔴 **structurel** |
| **R9** | `heroes` en `arwdDxtm` pour `anon` 🔴 (anomalie A1) | 🔴 | **hors périmètre** — **ne pas oublier** |
| **R10** | **`hero_public` toujours `security_invoker=false`** malgré `harden_hero_public_view` au registre | 🟠 | 🟠 **non investigué** |

---

# 7. CONDITIONS D'AUTORISATION

**Aucune de ces conditions n'est remplie par une simple approbation verbale : chacune est vérifiable.**

| # | Condition | Vérifiable par |
|---|---|---|
| **1** | **Choisir la méthode** : Option C (production + `ROLLBACK`, recommandée) ou Option B (projet jetable, infidèle) ou Option A (branche, si le plan est confirmé) | décision |
| **2** | **Trancher le mécanisme de suivi** (§5.3) → **le nom du fichier en découle**. `0016` **n'est pas validé** | décision |
| **3** | **Le `CREATE FUNCTION` de `claim_combat_reward` est produit depuis `pg_get_functiondef`**, jamais depuis `0009` | empreinte `4b945511…` |
| **4** | **T-SRC-0 est passé** : rôle `authenticated`, `auth.uid()` non `NULL`, `anon` sans `EXECUTE` | §4.2 |
| **5** | **Les 8 compteurs et l'empreinte fonction sont relevés avant**, et **identiques après** | §2.3 |
| **6** | **Compte de test fictif créé DANS la transaction** — jamais le compte `be4a0110-…` | §4.2 |
| **7** | **Test d'idempotence joué deux fois** : avant migration (référence) et après | §4.5 |
| **8** | **`_down` joué en `BEGIN`/`ROLLBACK` avant toute application réelle** | §5.5 |
| **9** | **`schema_migrations` vérifié après application** | leçon `0014` |
| **10** | **Aucune migration de données pendant la phase A** — la colonne seule, rien d'autre | §5.1 |

---

# 8. ÉTAT — inchangé, mesuré

| Objet | Valeur |
|---|---|
| `hero_xp` | **0 ligne · 4 colonnes** |
| `heroes` | **1 ligne · 15 colonnes · 62 clés `save_json`** |
| `heroes.level` / `save_json.level` / `save_json.xp` | **9 / 9 / 146** |
| `player_resources` · `crystal_wallets` · `claim_ledger` | **4 · 2 · 1** |
| `save_snapshots` | **10** (plafond du trigger) |
| `profiles` · `auth.users` | **1 · 1** |
| `campaign_stages` | **15** |
| `sale_ledger` · `sell_items_idem` · `_sell_refusal` | **absents** |
| Registre | **34 entrées · 14 caractères · `rollback` 0/34 · `idempotency_key` 0/34** |
| Branches | **0** |
| `supabase/config.toml` | **absent** |
| Migrations du dépôt | **20 fichiers** |
| Arbre Git | **propre** — HEAD `71c1f67` |

**Aucune écriture SQL en production. Aucun déploiement. Aucune migration appliquée. Aucune branche créée. Aucun fichier modifié. Aucune donnée de production touchée.**

**J'arrête ici.**
