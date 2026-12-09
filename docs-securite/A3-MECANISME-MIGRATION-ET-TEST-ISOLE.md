# A3 — Concevoir un test XP isolé et déterminer le mécanisme de migration

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · base `2631824`
**NATURE :** **EXCLUSIVEMENT PRÉPARATOIRE — cette mission n'autorise rien.**

| Interdit | Respecté |
|---|---|
| `INSERT` / `UPDATE` / `DELETE` en production | ✅ **aucun** |
| `BEGIN` / `ROLLBACK` de test sur la production | ✅ **aucun** |
| Migration appliquée | ✅ **aucune** |
| Branche créée | ✅ **aucune** |
| Déploiement | ✅ **aucun** |
| Changement de code ou de configuration | ✅ **aucun** |
| Données du compte niveau 9 / XP 146 | ✅ **intactes** — vérifié en fin de mission |

**Requêtes exécutées :** uniquement des `SELECT` de catalogue et de comptage.

---

# SYNTHÈSE

| # | Conclusion | Preuve |
|---|---|---|
| **1** | **Aucune migration n'a jamais été appliquée par un outil automatisé de ce dépôt.** Le dépôt ne contient ni CLI liée, ni `config.toml`, ni CI, ni script. | §1.2 |
| **2** | **Les 20 fichiers de migration ont TOUJOURS été nommés `0001`..`0014`. Jamais de forme horodatée.** Aucun renommage, aucune suppression dans les 96 commits. | §1.1 |
| **3** | **`0014` n'a pas d'entrée au registre parce qu'elle a été exécutée par le connecteur / l'éditeur SQL, qui n'écrit aucune trace.** C'est **une propriété du chemin**, pas un accident. | §1.4 |
| **4** | **Le format horodaté 14 caractères est celui du Dashboard Supabase.** Il a été **produit par un clic**, pas par le dépôt. **Un fichier du dépôt ne peut pas reproduire ce format sans décider d'un horodatage.** | §1.3 |
| **5** | **`claim_combat_reward` n'a AUCUN appelant dans le client.** **Aucun mode de combat ne crédite d'XP via le serveur.** Les 7 modes créditent en local (`App.tsx:827`). | §3.1 |
| **6** | 🔴 **Rejouer `0009_server_ledger.sql` réécrirait le mauvais corps de `claim_combat_reward`, écraserait la courbe XP vivante et créerait 4 tables inexistantes du registre.** **C'est le principal risque d'erreur de cette phase.** | §1.7 |
| **7** | **La seule voie conforme à tes règles est un projet temporaire indépendant.** Les branches et la transaction sur production sont écartées **par tes règles, pas par mon jugement**. | §2 |

---

# 1. MÉCANISME RÉEL DE MIGRATION

## 1.1 Question 5 — le mécanisme accepte-t-il les fichiers horodatés ?

### Ce que le dépôt contient

| Élément | État | Conséquence |
|---|---|---|
| `supabase/config.toml` | ❌ **ABSENT** | `supabase link` impossible → **CLI inutilisable** |
| `SUPABASE_ACCESS_TOKEN` / project-ref | ❌ **aucune occurrence** dans le dépôt | **aucun projet lié** |
| `.github/workflows/` | ❌ **ABSENT** | **aucune CI/CD** |
| `package.json` → `scripts` | `dev`, `build`, `preview` — **rien d'autre** | **aucun script de migration** |
| dépendance Supabase | `@supabase/supabase-js` **uniquement** | **pas de `supabase` CLI** |
| **Edge Functions** | **`{"items": []}` — 0** (mesuré) | **aucun déploiement par fonction** |
| `supabase/schema.sql` | présent, **86 lignes** (schéma d'origine) | **ce n'est pas un registre de migrations** |

> ## **Réponse : aucun outil du dépôt n'applique de migration. Le dépôt est un ARCHIVE de SQL, pas un pipeline.**

### Les 20 fichiers n'ont jamais eu de nom horodaté

**Historique Git complet (96 commits, `--all`, `--diff-filter=ADR`) :**

| Contrôle | Résultat |
|---|---|
| Fichiers **jamais** apparus sous un nom horodaté | ✅ **aucun** — les 20 fichiers ont toujours été `0001`..`0014` |
| Renommages | ✅ **0** |
| Suppressions | ✅ **0** |
| Ajouts | **20 fichiers, tous au format `00NN_`** |

**Correspondance temporelle troublante — à ne pas surinterpréter :**

| Commit | horodatage (UTC) | Fichiers ajoutés | Version(s) du registre dans les ~70 s |
|---|---|---|---|
| `a8f1a7d` | 2026-11-30 13:11:04 | `0001`, `0002` | `…130638`, `…130653` |
| `0e448cf` | 2026-12-02 05:37:55 | `0005` | `…053529` |
| `bd2956b` | 2026-12-02 05:28:20 | `0003` | `…052714` |
| `ec94205` | 2026-12-02 07:55:40 | `0007` | `…075302` |

> **Je ne conclus PAS que les versions aient été calculées depuis l'horodatage du fichier.** L'écart `0012` (45 s) et `0013` (46 s) affaiblit cette hypothèse. **Ce qui est mesuré : les deux horloges sont proches, ce qui est normal si le même humain a écrit le fichier puis cliqué « Run » dans la foulée. C'est une observation, pas une preuve.**

## 1.2 Question 1 & 2 — comment les migrations sont réellement appliquées

**Chaîne reconstituée par élimination et corroboration :**

```
1. Un fichier SQL est rédigé dans le dépôt, nommé « 00NN_nom.sql ».
2. Son contenu est COPIÉ-COLLÉ dans l'éditeur SQL du Dashboard Supabase
   (ou collé dans le connecteur, qui exécute du SQL brut).
3. Le Dashboard exécute le SQL et écrit, LUI-MÊME, une entrée
   supabase_migrations.schema_migrations dont :
     - version    = horodatage 14 car. de SON horloge (AAAAMMJJHHMMSS)
     - name       = nom saisi par l'opérateur
     - statements = le SQL collé
     - created_by = l'e-mail du compte connecté au Dashboard
     - idempotency_key = NULL  ← le Dashboard n'en produit pas
     - rollback        = NULL  ← jamais utilisé
4. Le connecteur (execute_query), lui, exécute le SQL SANS RIEN ÉCRIRE.
```

**Preuves convergentes :**

| Indice | Valeur mesurée | Ce qu'il exclut |
|---|---|---|
| `created_by` | **`orientoceane39@gmail.com` sur 34/34** — jamais un rôle de service | ❌ une CI (aurait un jeton de service) |
| `idempotency_key` | **`NULL` sur 34/34** | ❌ la CLI (`db push` en génère un) |
| `statements` | **renseigné sur 34/34** | ⚠️ renseigné par le Dashboard **et** par la CLI — **n'exclut rien** |
| `rollback` | **`NULL` sur 34/34** | ❌ `migration repair` (aurait pu le renseigner) |
| **format `version`** | **14 caractères sur 34/34**, horodatage | ✅ **format du Dashboard** |
| **nombre de tables** | **`schema_migrations` est la SEULE table** du schéma `supabase_migrations` | ⚠️ `migration repair` ajoute `supabase_migrations.seeds` — **pas de trace de repair** |

> **Le point décisif : `idempotency_key = NULL` sur 34/34.** C'est la signature d'une saisie manuelle. **Combiné à l'absence totale de `config.toml`, au format 14 caractères et à 0 Edge Function, la voie CLI est exclue.**

## 1.3 Question 3 — comment le registre est alimenté, et par quoi

| Colonne | Contrainte | Valeur |
|---|---|---|
| **`version`** | **`PRIMARY KEY`**, `text` | **14 caractères**, `min = max = 14` |
| `name` | nullable | nom lisible — **sans lien mécanique avec le nom du fichier** |
| `statements` | nullable (`text[]`) | **le SQL réellement exécuté** |
| `created_by` | nullable | e-mail du compte Dashboard |
| `idempotency_key` | **`UNIQUE`**, nullable | **jamais renseigné** |
| `rollback` | nullable (`text[]`) | **jamais renseigné** |

> ## **Le registre est un JOURNAL DE CE QUI A ÉTÉ TAPÉ, pas un REFLET DU DÉPÔT.**
> **Aucune correspondance automatique entre un fichier `00NN_` et une `version` à 14 caractères n'existe. Elle est créée à la main, et elle ne l'a pas été pour 3 fichiers.**

## 1.4 Question 4 — pourquoi `0014` est en production sans entrée

**Réponse : par construction du chemin utilisé, pas par accident.**

Le connecteur (`execute_query`) et l'éditeur SQL **exécutent** le SQL. **Le connecteur n'écrit rien dans `schema_migrations`** — c'est un exécuteur, pas un outil de migration.

**Les faits mesurés autour de `0014` :**

| Fait | Mesure |
|---|---|
| `0014_sell_items_distinct.sql` ajouté par `69a2511` le **2026-12-07** | ✅ Git |
| `sell_items` en production contient `DISTINCT` | ✅ **empreinte de corps identique à `0014`** (insensible aux espaces, `a8697895…`) |
| `version_max` du registre | **`20261202173118`** = **2026-12-02**, soit **5 jours AVANT** |
| Entrée `0014` au registre | **0** |
| Mtime de `0014` | **2026-12-07 16:29:50** |

> **`0014` est appliquée. Le registre s'arrête 5 jours avant. Rien n'a enregistré son passage.**
>
> **⚠️ Et le registre contient `20261202131231 v3_l1_sell_items_shards` dont le contrôle précédent a montré qu'il a été écrit — donc il existait. `0014` n'a pas été « ajoutée au registre puis effacée » : elle n'y a jamais été mise.**

**Corollaire mesuré :** `0009_server_ledger.sql` (qui crée `hero_xp`) n'a **aucune** entrée au registre — alors que les **4 tables** qu'il crée y figurent via `20261202081046 v2_ledger_tables`. **Le dépôt et le registre sont deux récits d'événements différents, écrits à deux endroits.**

## 1.5 La conséquence qu'il faut regarder en face

**3 fichiers sur 14 n'ont jamais été tracés : `0009`, `0010`, `0014`.**
**0 fichier sur 14 n'a un nom horodaté.**

> ## 🔴 **Le dépôt n'a JAMAIS été la source de vérité des migrations. Il n'y a donc aucun « mécanisme » à respecter — il y a une HABITUDE à documenter.**
>
> **Conséquence directe sur ta question 6 : on ne peut pas « choisir un numéro » en se fondant sur le mécanisme, puisque le mécanisme n'existe pas. Il faut choisir une CONVENTION, puis s'y tenir.**

## 1.6 Ce que cela implique pour le nom du fichier — **aucune décision prise**

**Trois voies coexistent, et elles ne sont pas équivalentes :**

| Voie | Nom de fichier | Écrit le registre ? | Compatible avec l'usage réel ? |
|---|---|---|---|
| **Dashboard / éditeur SQL** | **libre** — `0016_…` convient | ❌ **non, sauf saisie manuelle** | ✅ **c'est ce qui a toujours été fait** |
| **Connecteur** | libre | ❌ **non** | ✅ |
| **CLI `db push`** | **exige `AAAAMMJJHHMMSS_nom.sql`** | ✅ oui, automatiquement | 🔴 **exige `config.toml` + `link` — changement de configuration, donc interdit par cette mission** |

**Ce que je peux affirmer sans décider :**
- **Avec la voie actuelle, `0016_hero_xp_source.sql` fonctionne** — et laisse **le même trou que `0014`**.
- **Le trou ne se fermera jamais par le nom du fichier.** Il ne se ferme que par **une écriture explicite dans `schema_migrations`**, ou par un `db push` après liaison.
- **Le format horodaté n'est pas une convention du dépôt : il n'y a jamais eu un seul fichier ainsi nommé.**

> ⚠️ **Je ne tranche pas.** Les trois critères de décision sont en §6.

## 1.7 🔴 Le risque que cette mission a mis au jour — rejouer `0009` serait destructeur

**`0009_server_ledger.sql` est le SEUL fichier du dépôt qui contient un `CREATE OR REPLACE FUNCTION public.claim_combat_reward`.**

| Contrôle | Mesure |
|---|---|
| Fichiers définissant `claim_combat_reward` | **`0009_server_ledger.sql` — un seul** |
| Sa version | **périmée** — corps `b666c182…`, alors que la production est `d318db4c…` |
| Contenu supplémentaire de `0009` | **`UPDATE public.quest_catalog SET daily = …`**, `UPDATE game_caps`, et **`CREATE TABLE` de `hero_xp`, `claim_ledger`, `player_reserves`, `quest_catalog`, `campaign_stages`, `server_authority_flags`** |

**Si `0009` était rejoué — par exemple parce qu'on le croyait « la migration qui crée `hero_xp` » :**

| Effet | Conséquence |
|---|---|
| `claim_combat_reward` **réécrite** avec le corps `%ROWTYPE` périmé | 🔴 **régression silencieuse de la fonction de production** |
| `xp_for_next_level` **réécrite** depuis `0009` | 🟠 **écrase la courbe vivante** (`v2_xp_curve`, `493c5a76…`) |
| `CREATE TABLE IF NOT EXISTS` sur 4 tables absentes | 🟠 **crée `server_authority_flags`, `player_reserves`, `quest_catalog`** — **aucune n'est dans le dépôt sous cette forme** |
| `UPDATE quest_catalog SET daily` | 🟠 **modifie un catalogue** |

> ## **`0009` ne doit JAMAIS être rejoué. Ce n'est pas une migration : c'est une PHOTOGRAPHIE reconstituée d'un état passé.**
> **Il n'y a aucune protection technique contre cette erreur.** Le seul garde-fou est cette phrase.

---

# 2. ENVIRONNEMENT ISOLÉ — évaluation des trois possibilités

## 2.0 Le cadre imposé par tes règles

**Tes règles interdisent deux des trois méthodes, avant même toute analyse technique :**

| Règle | Méthode écartée |
|---|---|
| « Aucun `INSERT`, `UPDATE`, `DELETE` … en production » | **toute méthode écrivant sur la production** |
| « **Aucun `BEGIN`/`ROLLBACK` de test sur la production** » | 🔴 **écarte explicitement la méthode recommandée à `2631824`** |
| « Aucune branche créée » | **branche (pour cette mission)** |
| « Aucun changement de code ou de configuration » | 🔴 **écarte `config.toml` + `supabase link`** |

> ## **Conclusion : sur les trois options, seule une est conforme. Ce n'est pas un choix de préférence, c'est une contrainte.**

## 2.1 Option 1 — Branche Supabase

| Critère | Évaluation |
|---|---|
| **Disponibilité** | 🔴 **INCONNUE.** API joignable (`200` liste, `404` typé), **0 branche existante**, mais **`get_project` n'expose aucun champ `plan`**. **Une API accessible ne prouve pas un droit de création** (ta consigne B). |
| **Isolation des données** | 🟠 **INCONNUE.** Aucune branche n'a jamais existé sur ce projet → **comportement de copie jamais observé**. La production contient **1 compte réel** et **10 snapshots de sauvegarde réelle**. |
| **Isolation des secrets** | 🟠 **INCONNUE.** Une branche dérive du parent : **clés et configuration non vérifiées**. |
| **Reproduire fonctions et triggers réels** | ✅ **OUI, par construction** — une branche EST la production à un instant T (à condition que la copie soit prouvée). |
| **Coût / limitation** | 🟠 **branchement = plan payant** (non vérifié). Limite du plan Free non applicable. |
| **Suppression après test** | `delete_branch(branch_id)` — **outil disponible**. ⚠️ refusé sur la branche par défaut ; **irréversible**. |
| **Conforme à tes règles (cette mission)** | ❌ **non — création interdite** |

## 2.2 Option 2 — Projet Supabase temporaire

| Critère | Évaluation |
|---|---|
| **Disponibilité** | ✅ **CONFIRMÉE.** `create_project(plan = "free")` est exposé ; l'organisation `ychrspwmkpbduewxzetp` est accessible. **Limite du plan Free sur le nombre de projets : non vérifiée** (aucun outil ne l'expose). |
| **Isolation des données** | ✅ **TOTALE.** Base neuve, **aucune donnée copiée**, **aucun accès** aux données de production. |
| **Isolation des secrets** | ✅ **TOTALE.** Les secrets sont créés à la demande (`create_secrets`) ; **rien n'est hérité**. |
| **Reproduire fonctions et triggers réels** | 🟠 **PARTIELLEMENT — et c'est la limite.** Le schéma se rejoue, mais **13 fonctions sur 30 n'ont aucun DDL au dépôt** (§3.4) : leurs corps doivent être **recopiés depuis `pg_get_functiondef`**, ce qui est **faisable et traçable**, mais **ne teste pas « le dépôt »**. |
| **Coût / limitation** | ✅ **Gratuit.** ⚠️ **un projet Free inactif est mis en pause** — sans conséquence ici. |
| **Suppression après test** | ✅ **`delete_project` — irréversible, nette.** Aucune trace laissée en production. |
| **Conforme à tes règles** | ✅ **OUI** — base distincte, aucune écriture en production, aucune branche |

## 2.3 Option 3 — Autre environnement indépendant (PostgreSQL local)

| Critère | Évaluation |
|---|---|
| **Disponibilité** | ✅ **VÉRIFIÉE DANS CET ENVIRONNEMENT : `docker`, `podman`, `psql`, `postgres`, `initdb`, `pg_ctl`, `supabase` — TOUS ABSENTS.** Un PostgreSQL local serait possible **hors de ce sandbox**, sur ta machine. |
| **Isolation des données** | ✅ **TOTALE.** |
| **Isolation des secrets** | ✅ **TOTALE.** |
| **Reproduire fonctions et triggers réels** | 🟠 **PARTIELLEMENT — il faut RECRÉER `auth.users`, `auth.uid()`, les rôles `anon`/`authenticated`/`service_role`, `gen_random_uuid()`.** **Faisable, mais c'est une reconstruction, donc une source de divergence.** |
| **Coût / limitation** | ✅ **nul.** ⚠️ **effort de mise en place le plus élevé**, et **aucune garantie que le comportement `auth.uid()` soit identique**. |
| **Suppression après test** | ✅ **`DROP DATABASE` ou suppression du conteneur.** |
| **Conforme à tes règles** | ✅ **OUI** |

## 2.4 Comparaison finale

| | Branche | **Projet temporaire** | PostgreSQL local |
|---|---|---|---|
| Conforme aux règles | ❌ | ✅ | ✅ |
| Fidélité des fonctions réelles | ✅ | 🟠 (recopie) | 🟠 (recopie) |
| Isolation de la production | 🟠 inconnue | ✅ **totale** | ✅ totale |
| Données réelles exposées | 🟠 probable | ✅ **aucune** | ✅ aucune |
| Vérifiable de bout en bout | ❌ (plan inconnu) | ✅ **oui** | ✅ oui |
| Effort | — | **modéré** | élevé |

> ## ✅ **RECOMMANDATION : projet Supabase temporaire (Option 2).**
> **Seule option qui remplit trois conditions simultanément : conforme à tes règles, isolation démontrable, et exécutable avec les outils réellement disponibles.**
> **Sa faiblesse — la recopie de 13 fonctions — est une faiblesse de FIDÉLITÉ, pas de SÉCURITÉ. Et elle est **traçable** : chaque corps recopié est vérifiable par son empreinte (§3.5).**

---

# 3. INVENTAIRE COMPLET DES DÉPENDANCES

## 3.1 Première découverte : le chemin réel est plus court que prévu

**`claim_combat_reward` n'a AUCUN appelant dans le client.** Mesure par recherche exhaustive des `.rpc(` :

| `.rpc(` dans le client | Fonction appelée |
|---|---|
| `App.tsx:960` | `claim_moral_reward` |
| `App.tsx:1126` | `apply_crystal_op` |
| `App.tsx:1349` | `sell_items` |
| `App.tsx:2096` | `claim_quest_reward` |
| `supabaseCloud.ts:241` | `claim_initial_crystals` |
| `supabaseCloud.ts:314` | `claim_initial_resources` |
| `supabaseCloud.ts:344` | `apply_resource_op` |
| `adminService.ts` ×7 | `claim_owner_admin`, `admin_*` |
| **`claim_combat_reward`** | ❌ **AUCUN** |

> ⚠️ **Mise en garde que je me suis faite à moi-même :** une lecture rapide de `App.tsx:961` (`p_stage_id: stageId`) ferait croire à un appelant. **C'est `claim_moral_reward`** — vérifié dans le corps de `callMoralReward`. **Ne pas réintroduire cette erreur.**

**Et les 7 modes de combat créditent l'XP en LOCAL, sans serveur :**

| Ligne | Contenu |
|---|---|
| `App.tsx:827` | **`applyXpGain(prev.level, prev.xp, combatCtx.rewards.xp)`** |
| `App.tsx:844-933` | **branches de mode** : `campaign` · `arena` · `revenge` · `throne` · `worldboss` · `pit` · `raid` |

**`applyXpGain` est **hors** de ces branches : il s'exécute pour **les 7 modes**. `stageId` n'est posé **qu'à `App.tsx:463`** — donc **seul `campaign`**.

> ## **Conséquence structurante : T-SRC-3 teste une fonction que le client n'appelle pas encore. Le test valide le SERVEUR, pas l'intégration. C'est cohérent avec l'ordre des corrections (« brancher `claim_combat_reward` » = étape 1, après l'amorçage).**

## 3.2 Les objets INDISPENSABLES — le chemin d'exécution direct

**Mesure décisive : les seules relations référencées par le corps de la fonction sont**
**`campaign_stages`, `claim_ledger`, `hero_xp`, `heroes`, `player_resources`, `xp_for_next_level`.**
**Plus l'effet de bord du trigger : `save_snapshots`.**

| # | Objet | Type | Pourquoi indispensable | Ce qui casse sans lui |
|---|---|---|---|---|
| 1 | **`campaign_stages`** | Table, **15 lignes** | `SELECT * INTO v_stage` | **`UNKNOWN_STEP`** — la fonction s'arrête, **tout test échoue** |
| 2 | **`claim_ledger`** | Table | `INSERT … EXCEPTION unique_violation` | **Test d'idempotence impossible** |
| 3 | **`claim_ledger_pkey`** | **PK `(user_id, claim_kind, claim_ref)`** | **c'est la déduplication elle-même** | **`ALREADY_CLAIMED` ne se déclenche jamais → double récompense** |
| 4 | **`hero_xp`** | Table, 4 col. | `INSERT` + `SELECT … FOR UPDATE` + `UPDATE` | **`42P01`** |
| 5 | **`hero_xp_pkey`** | PK `(user_id)` | cible du `ON CONFLICT (user_id) DO NOTHING` | **`42P10`** |
| 6 | **`hero_xp_xp_check`** · **`hero_xp_level_check`** | CHECK `xp>=0` · `level 1..50` | bornes | une valeur hors borne ne serait **pas** rejetée |
| 7 | **`heroes`** | Table, **15 col.** | `UPDATE save_json` + `UPDATE level` | **`42P01`** |
| 8 | **`player_resources`** | Table | `INSERT … ON CONFLICT DO UPDATE` | **`42P01`** |
| 9 | **`player_resources_pkey`** | **PK `(user_id, resource_id)`** | **condition d'application du `ON CONFLICT`** | **`42P10`** — **ressemblerait à une régression de `0016`, à tort** |
| 10 | **`save_snapshots`** | Table | **cible du trigger** | **`42P01` dans le trigger → `UPDATE heroes` échoue** |
| 11 | **`trg_archive_hero_save`** | **BEFORE UPDATE, FOR EACH ROW, sur `heroes`** | **s'exécute à l'étape 11 de la fonction** | **effet de bord non testé ; le trigger « réel » ne serait pas le vrai** |
| 12 | **`archive_hero_save()`** | Fonction trigger | corps du trigger | **`42P01` sur le trigger** |
| 13 | **`xp_for_next_level(int)`** | Fonction `IMMUTABLE` | boucle `WHILE v_lvl < 50` | **`42883`** |
| 14 | **`claim_combat_reward(uuid,text,boolean)`** | **LA fonction** | sujet du test | — |
| 15 | **`auth.users`** | Table système | **4 FK `ON DELETE CASCADE`** | **`23503`** |
| 16 | **`auth.uid()`** | Fonction | identité du joueur | **`AUTH_REQUIRED`** |

**= 16 objets indispensables** (les PK/CHECK sont comptés comme contraintes, pas comme objets).

## 3.3 Les dépendances INDIRECTES — nécessaires, mais pas traversées par le corps

| # | Objet | Statut | Justification |
|---|---|---|---|
| 17 | **`resource_catalog`** (5 lignes) | **indirect mais OBLIGATOIRE** | FK `player_resources.resource_id` → **`23503`** si absente. **Aucune ligne lue par la fonction.** |
| 18 | **`crystal_catalog`** (6 lignes) | **indirect, FACULTATIF** | FK `crystal_wallets.crystal_id` — **`crystal_wallets` n'est pas sur le chemin.** Nécessaire **seulement** au contrôle d'empreinte T-SRC-9. |
| 19 | **`crystal_wallets`** | **indirect, FACULTATIF** | **jamais touchée par `claim_combat_reward`.** Demandée par la mission ; **utile comme témoin d'absence d'effet**, pas comme dépendance. |
| 20 | **`profiles`** | **indirect — SEULEMENT si un compte est créé** | déclenché par `on_auth_user_created` → `handle_new_player` |
| 21 | **`handle_new_player()`** + **`on_auth_user_created`** | **indirect — SEULEMENT si un compte est créé** | idem |
| 22 | **`admin_bootstrap`** | **indirect** | **lue par `handle_new_player`** pour décider du rôle |
| 23 | **`guard_profile()`** + **`trg_guard_profile`** | **indirect, facultatif** | ne se déclenche que sur un `UPDATE profiles` |
| 24 | **`resource_sources`** | **HORS PÉRIMÈTRE** | lue par `sell_items`, **jamais** par `claim_combat_reward` |
| 25 | **`razor` : `hero_public`** | **HORS PÉRIMÈTRE** | vue ; **ne référence pas `hero_xp`** (mesuré) → T-SRC-8 = 0 |

## 3.4 🔴 La limite de fidélité, chiffrée

**30 fonctions existent dans `public`. Le dépôt n'en contient que 17 corps.**

| Catégorie | Nombre | Détail |
|---|---:|---|
| Fonctions au dépôt **et** corps identique à la production | **5** | `audit_item_duplicates`, `rarity_new_to_legacy`, `claim_moral_reward`, `reconcile_resource_wallet`, `xp_for_next_level` |
| Fonctions au dépôt, **corps périmé** | **7** | `apply_crystal_op`, `apply_resource_op`, `archive_hero_save`, `claim_combat_reward`, `harvest_reserve`, `claim_quest_reward`, `claim_initial_*` |
| **Fonctions SANS AUCUN DDL au dépôt** | **13** | `admin_*` ×6, `claim_owner_admin`, `block_muted_chat`, `guard_profile`, `handle_new_player`, `is_admin`, `is_moderator`, `my_role` |

> **Parmi les 16 objets indispensables (§3.2), 2 sont concernés : `claim_combat_reward` (périmée au dépôt) et `archive_hero_save` (périmée au dépôt).**
> **Ils doivent être recopiés depuis `pg_get_functiondef` — pas depuis `0009`.**

## 3.5 Empreintes de vérification — pour prouver que la copie est fidèle

**Après reconstruction, ces valeurs doivent correspondre EXACTEMENT. Sinon, l'environnement ne teste pas la production.**

| Objet | `md5(pg_get_functiondef)` | `code_md5` (sans commentaires) | `def_len` |
|---|---|---|---|
| **`claim_combat_reward(uuid,text,boolean)`** | **`4b9455110d51d1d378ef810d5397eef3`** | `d318db4c0267530e8be5e55a120c4076` | 3074 |
| **`xp_for_next_level(integer)`** | **`665d05829c0a860cb763e3adc307443e`** | `493c5a7604ea4dc410280ba07fd84084` | 418 |
| **`archive_hero_save()`** | **`52593ff7cb4730499aca41f41902819f`** | `ebf129fae047aab9e56cb096ae402899` | 633 |
| `handle_new_player()` | `a46276bb7584d59a3bb119b7381b4fd7` (code) | — | 644 |
| `guard_profile()` | `89353fd71b657fad1bb314fc0480c24b` (code) | — | 671 |

⚠️ **`md5(pg_get_functiondef)` est sensible au formatage** (`btrim` ne retire que des espaces). **Le `code_md5` est le contrôle robuste** ; le `def_md5` est le contrôle strict.

## 3.6 Rôles, RLS et privilèges nécessaires

**Rôles mesurés :**

| Rôle | `rolcanlogin` | `rolsuper` | `rolbypassrls` | Rôle dans le test |
|---|---|---|---|---|
| `anon` | false | false | false | **doit ÉCHOUER** (aucun `EXECUTE`) |
| **`authenticated`** | false | false | false | ✅ **le seul rôle valide pour le test** |
| `postgres` | true | **false** | **true** | 🔴 **`rolbypassrls = true`** → **contourne la RLS** |
| `service_role` | false | false | **true** | 🔴 **`rolbypassrls = true`** |

> ## **Attention à une nuance importante : `postgres` n'est PAS superutilisateur (`rolsuper = false`).**
> **Mais `postgres` a `rolbypassrls = true`, ET il est PROPRIÉTAIRE de toutes les tables, ET `FORCE ROW LEVEL SECURITY = false` sur les 29 relations.**
> **→ un test en `postgres` ne subit NI la RLS, NI les révocations. Il validerait un chemin que le joueur n'emprunte jamais.**

**Politiques RLS minimales (8) :**

| Table | Commande | USING | WITH CHECK |
|---|---|---|---|
| `heroes` | `r` | `auth.uid() = user_id` | — |
| `heroes` | `w` | `auth.uid() = user_id` | `auth.uid() = user_id` |
| `heroes` | `a` | — | `auth.uid() = user_id` |
| `hero_xp` | `r` | `auth.uid() = user_id` | — |
| `player_resources` | `r` | `auth.uid() = user_id` | — |
| `claim_ledger` | `r` | `auth.uid() = user_id` | — |
| `campaign_stages` | `r` | `true` | — |
| `save_snapshots` | `r` | `auth.uid() = user_id` | — |

**Privilèges minimaux :**

| Objet | `anon` | `authenticated` |
|---|---|---|
| `claim_combat_reward` | **❌ aucun** | **`EXECUTE`** |
| `xp_for_next_level` | `EXECUTE` | `EXECUTE` |
| `hero_xp`, `player_resources`, `claim_ledger`, `campaign_stages` | `SELECT` | `SELECT` |
| `heroes` | 🔴 `arwdDxtm` (anomalie A1) | `arwdDxtm` |
| `save_snapshots` | `SELECT` | `SELECT` |
| `resource_catalog`, `crystal_catalog` | `SELECT` | `SELECT` |

> **⚠️ `SECURITY DEFINER` est ce qui permet à la fonction d'écrire alors que `authenticated` n'a que `SELECT`. NE PAS remplacer par `SECURITY INVOKER` : tous les tests échoueraient en `42501`.**

---

# 4. SCÉNARIOS DE TEST — spécifiés, non exécutés

**Préambule commun à tous les scénarios (à rejouer dans l'environnement isolé) :**

```
- Environnement : projet Supabase temporaire, base neuve.
- Compte de test dédié, UUID réservé :
    '00000000-0000-4000-8000-0000000000a3'
  → VÉRIFIÉ ABSENT de la production (auth.users, heroes, hero_xp, claim_ledger : 0 partout).
- Rôle d'exécution : authenticated. JAMAIS postgres, JAMAIS service_role.
- Identité posée par les DEUX clés :
    SET LOCAL request.jwt.claim.sub  = '<uuid>';
    SET LOCAL request.jwt.claims     = '{"sub":"<uuid>"}';
- auth.uid() vérifié non NULL AVANT tout appel.
```

## T1 — Amorçage d'une ligne `hero_xp` depuis l'état historique

| | |
|---|---|
| **Préconditions** | `hero_xp` **vide pour le compte de test** ; `heroes.save_json` = `{"xp":146,"level":9,...}` ; `heroes.level` = 9 |
| **Opérations** | Insérer dans `hero_xp` les valeurs **extraites de `save_json`** : `(user_id, xp=146, level=9, source='legacy_backfill')` |
| **Résultats attendus** | **1 ligne exactement** · `xp = 146` · `level = 9` · `source = 'legacy_backfill'` · `heroes` **inchangé** |
| **Critères d'échec** | plus d'une ligne · `xp`/`level` ≠ source · `source ≠ 'legacy_backfill'` · **`heroes` modifié** · **valeur remplacée alors qu'une ligne existait déjà** |

## T2 — Vérification de `source = 'legacy_backfill'`

| | |
|---|---|
| **Préconditions** | T1 passé |
| **Opérations** | `SELECT source FROM hero_xp WHERE user_id = <test>` |
| **Résultats attendus** | **`legacy_backfill`** ; et **un `UPDATE` ultérieur ne la change PAS** |
| **Critères d'échec** | `server` · `NULL` · **valeur modifiée après un crédit XP** |

## T3 — Création d'une nouvelle ligne avec `source = 'server'` par défaut

| | |
|---|---|
| **Préconditions** | **`hero_xp` VIDE** pour ce compte (état neuf) |
| **Opérations** | Appeler `claim_combat_reward(<uuid neuf>,'c1_s1',false)` — la fonction fait `INSERT INTO hero_xp (user_id, xp, level)`, **sans citer `source`** |
| **Résultats attendus** | ligne créée · **`source = 'server'`** ← prouve que le **`DEFAULT`** s'applique |
| **Critères d'échec** | `23502` (`NOT NULL` violé ⇒ `DEFAULT` absent) · `23514` (`CHECK` ⇒ valeur hors liste) · `source = 'legacy_backfill'` · **`42703`/`42804`** |

## T4 — Attribution XP par la fonction live

| | |
|---|---|
| **Préconditions** | `hero_xp` = `(9, 146)` |
| **Opérations** | `claim_combat_reward(<neuf>,'c1_s1',false)` — **75 XP** |
| **Résultats attendus** | `ok = true` · **`level = 9`, `xp = 221`** · `leveled_up = false` · `silver +160`, `rubies +8`, `soulShards +8` |
| **Critères d'échec** | **tout code d'erreur** · `xp` ≠ 221 · montants ≠ attendus · **`level` changé alors que 75 < 340** |

> ⚠️ **Sur un compte NEUF (1/0), `c1_s1` donne `level = 3`, `xp = 6`.** **Un test qui attendrait `3/6` sur le cas 9/146 conclurait à une régression inexistante.**

## T5 — Idempotence d'une récompense déjà réclamée

| | |
|---|---|
| **Préconditions** | T4 passé (le `combat_id` est désormais dans `claim_ledger`) |
| **Opérations** | **Rejouer le MÊME `combat_id`** |
| **Résultats attendus** | `ok = false` · **`error = 'ALREADY_CLAIMED'`** |
| **Critères d'échec** | `ok = true` · tout autre code · **exception non interceptée (`23505` remontée brute)** |

## T6 — Absence de double attribution des ressources

| | |
|---|---|
| **Préconditions** | T5 passé |
| **Opérations** | Comparer `player_resources`, `hero_xp` et **`save_snapshots`** avant/après le 2ᵉ appel |
| **Résultats attendus** | **`xp`, `level`, `silver`, `rubies`, `soulShards` STRICTEMENT identiques** · **`save_snapshots` identique** |
| **Critères d'échec** | **toute** augmentation · **`save_snapshots` +1** ⇒ **le `UPDATE heroes` a eu lieu malgré `ALREADY_CLAIMED`** |

> 🔑 **`save_snapshots` est le témoin le plus sensible.** Vérifier `xp` ne suffit pas : si l'`INSERT` de `claim_ledger` était placé **après** les crédits, `ALREADY_CLAIMED` serait vrai **et** la sauvegarde aurait bougé. **L'ordre mesuré est le bon** (§3, étape 4 de la fonction : `claim_ledger` avant tout crédit).

## T7 — Comportement du trigger d'archivage

| | |
|---|---|
| **Préconditions** | `heroes.save_json` initial connu · compter les snapshots du compte |
| **Opérations** | T4 (qui provoque l'`UPDATE heroes`) |
| **Résultats attendus** | **+1 snapshot** · `reason = 'autosave'` · **la ligne contient l'ANCIENNE valeur de `save_json`** (celle d'avant le crédit) · `hero_level` = ancien niveau |
| **Critères d'échec** | 0 snapshot (trigger absent) · **+2** (double écriture) · contenu = **nouvelle** valeur (mauvais `OLD`/`NEW`) · `reason` ≠ `autosave` |

**Sous-cas T7b — la purge à 10 lignes :**

| | |
|---|---|
| **Préconditions** | compte avec **exactement 10 snapshots** |
| **Opérations** | un crédit XP |
| **Résultats attendus** | **le total reste 10** — la purge supprime le plus ancien |
| **Critères d'échec** | 11 snapshots (purge inopérante) · **moins de 10** (purge trop agressive) |

## T8 — Absence de perte de progression dans `heroes.save_json`

| | |
|---|---|
| **Préconditions** | `save_json` contenant **au minimum** `{xp, level, inventory, equipped}` — et pour ce test, **des clés témoins** |
| **Opérations** | T4 |
| **Résultats attendus** | **`{xp}` et `{level}` mis à jour** · **TOUTES les autres clés intactes** (`inventory`, `equipped`, `clearedStages`, `rubies`, `energy`, …) · `heroes.level` = `save_json.level` |
| **Critères d'échec** | **une seule clé perdue** · `inventory` modifié · `heroes.level` ≠ `save_json.level` · `save_json` remplacé au lieu d'être modifié |

> **La fonction utilise `jsonb_set(…, true)`** — écriture **chirurgicale** de deux chemins. **Toute perte de clé signifierait que ce n'est pas le vrai corps.**

## T9 — Divergence entre `hero_xp` et `save_json`

| | |
|---|---|
| **Préconditions** | `hero_xp` = `(level 5, xp 50)` **et** `save_json` = `(level 9, xp 146)` — **divergence volontaire** |
| **Opérations** | `claim_combat_reward(<neuf>,'c1_s1',false)` |
| **Résultats attendus** | **c'est `hero_xp` qui fait autorité** : le calcul part de 5/50 → `xp = 125`, `level = 5` … **puis `save_json` est ÉCRASÉ à `(5, 125)`** |
| **Critères d'échec** | le calcul part de `save_json` (⇒ ce n'est pas la vraie fonction) · **`hero_xp` et `save_json` divergents après l'appel** |

> ## 🔴 **Ce scénario révèle le comportement le plus dangereux du système actuel — et il doit être testé, pas supposé.**
> **`hero_xp` est la source d'autorité de la fonction, et elle ÉCRASE `save_json`.**
> **Avec `hero_xp` à 0 ligne et `save_json` à 146 XP, la PREMIÈRE exécution de `claim_combat_reward` réinitialiserait la progression à `0 + gain`.**
> **C'est exactement pourquoi l'amorçage est une CONDITION du branchement — et ce test le démontre.**

## T10 — Les sept modes de combat

| | |
|---|---|
| **Préconditions** | `campaign_stages` = 15 lignes |
| **Opérations** | Appeler la fonction avec les `stage_id` du mode concerné |
| **Résultats attendus** | voir table ci-dessous |

| Mode | `stageId` posé ? | `stage_id` ∈ `campaign_stages` ? | Comportement attendu |
|---|---|---|---|
| **campaign** | ✅ `App.tsx:463` | ✅ **oui** | **`ok = true`** — le seul mode couvert |
| **arena** | ❌ | ❌ **non** | **`UNKNOWN_STEP`** |
| **revenge** | ❌ | ❌ | **`UNKNOWN_STEP`** |
| **throne** | ❌ | ❌ | **`UNKNOWN_STEP`** |
| **worldboss** | ❌ | ❌ | **`UNKNOWN_STEP`** |
| **pit** | ❌ | ❌ | **`UNKNOWN_STEP`** |
| **raid** | ❌ | ❌ | **`UNKNOWN_STEP`** |

**Critères d'échec :** un mode non-campagne qui répondrait `ok = true` (⇒ le filtre `UNKNOWN_STEP` ne fonctionne pas) · un `stage_id` campagne qui répondrait `UNKNOWN_STEP`.

> ## **Ce que T10 démontre : la fonction n'est pas neutre pour les 6 autres modes — elle les REFUSE explicitement.**
> **Brancher `claim_combat_reward` sur les 7 modes exigerait d'abord d'enrichir `campaign_stages` (ou de changer la fonction). C'est un prérequis, pas un détail d'implémentation.**

---

# 5. SÉCURITÉ DU PROTOCOLE

## 5.1 Le compte de test n'existe pas et n'existera pas

**Mesure en production (lecture seule, ce jour) pour l'UUID réservé `00000000-0000-4000-8000-0000000000a3` :**

| Table | Lignes trouvées |
|---|---|
| `auth.users` | **0** |
| `public.heroes` | **0** |
| `public.hero_xp` | **0** |
| `public.claim_ledger` | **0** |

**→ L'UUID est libre. Il ne peut entrer en collision avec rien.**

**Et le compte réel `be4a0110-818f-4a88-9c2f-a03a7512ef2d` (niveau 9 / XP 146) n'est jamais cité dans aucun scénario.**

## 5.2 Pourquoi le test ne peut pas atteindre la production

**Avec l'Option 2 (projet temporaire), c'est structurel, pas prudentiel :**

| # | Garantie | Nature |
|---|---|---|
| 1 | **Base distincte**, hôte distinct (`db.<autre-ref>.supabase.co`) | **structurelle** |
| 2 | **Aucune donnée copiée** — le schéma est rejoué, les lignes sont créées | **structurelle** |
| 3 | **Aucun jeton de production** n'est utilisé dans l'environnement de test | **structurelle** |
| 4 | **`delete_project` supprime tout** — aucune trace en production | **structurelle** |
| 5 | Le compte de test n'existe pas en production (§5.1) | **mesurée** |

## 5.3 Ce qu'il faut vérifier **avant** de considérer le test comme isolé

| # | Contrôle | Critère |
|---|---|---|
| 1 | `current_database()` / hôte | **≠ `mpihbxbyzbfwvoprbuph`** |
| 2 | `auth.users` | **0 ligne** au départ |
| 3 | `public.heroes` | **0 ligne** au départ |
| 4 | Aucun secret de production présent | `list_secrets` sur le nouveau projet |
| 5 | Le compte réel absent | `SELECT count(*) FROM auth.users WHERE id = 'be4a0110-…'` → **0** |

> **Sans les contrôles 1 à 5, l'isolation est une intention, pas un fait.**

## 5.4 Suppression après test

**Option 2 :** `delete_project(<ref>)` — **irréversible, immédiat, sans effet sur la production.**
**À faire :** relever les empreintes **avant** suppression (le rapport en dépend), puis supprimer.
**Ne pas** laisser un projet Free inactif : il sera mis en pause puis pourra être repris, créant une surface oubliée.

---

# 6. LIMITES ET INCONNUES RESTANTES

| # | Limite / inconnue | Gravité | Réductible ? |
|---|---|---|---|
| **L1** | **Le plan Supabase n'est pas exposé.** Le droit de créer une branche reste **inconnu** | 🟠 | ✅ **sans objet si Option 2** |
| **L2** | **13 fonctions sur 30 n'ont aucun DDL au dépôt** ; 2 objets indispensables ont un corps **périmé** au dépôt | 🟠 | ✅ **recopie depuis `pg_get_functiondef` + empreintes §3.5** |
| **L3** | **Aucun test ne portera sur la production.** Un environnement reconstruit valide **le chemin**, pas **l'instance** | 🔴 | 🔴 **irréductible par cette méthode** — c'est le prix de ta règle |
| **L4** | **`claim_combat_reward` n'a aucun appelant** → le test valide le serveur, pas l'intégration client | 🟠 | ✅ **assumé : c'est l'ordre prévu** |
| **L5** | **6 modes sur 7 renvoient `UNKNOWN_STEP`** | 🔴 | 🟠 **prérequis à traiter avant branchement** |
| **L6** | **Le mécanisme de suivi ne se fermera pas par le nom du fichier** | 🔴 | 🟠 **nécessite une écriture explicite dans `schema_migrations` ou un `db push`** |
| **L7** | **`0009` reste un piège actif** — aucun garde-fou technique | 🔴 | 🔴 **seul un commentaire d'en-tête protégerait** |
| **L8** | **`hero_public` toujours `security_invoker = false`** malgré `harden_hero_public_view` au registre | 🟠 | 🟠 **non investigué, hors périmètre** |
| **L9** | **`heroes` en `arwdDxtm` pour `anon`** (anomalie A1) | 🔴 | **hors périmètre, à ne pas oublier** |
| **L10** | **`auth.uid()` est `LANGUAGE sql`** — le nom de la variable dépend de la version de `auth.helpers` ; la poser dans les **deux** clés est obligatoire | 🟠 | ✅ **préambule §4** |

---

# 7. RECOMMANDATION ARGUMENTÉE

## 7.1 Sur le mécanisme de migration

> **Le mécanisme réel est le Dashboard / l'éditeur SQL, avec un registre alimenté PAR CLIC et non par le dépôt.**
> **Il n'existe aucune chaîne automatisée. `0014` est absente du registre parce que le chemin qui l'a appliquée n'écrit jamais.**
>
> **Conséquence : le nom du fichier ne fermera pas le trou. Il faut choisir une convention et l'assumer, puis tracer à la main.**
>
> **Je ne choisis pas le nom.** Les trois critères de décision sont :
> 1. **`0014` et `0009` sont déjà hors registre** → un nom `0016` ne dégraderait rien de plus.
> 2. **Créer `config.toml` violerait ta règle « aucun changement de configuration »** → la voie CLI est exclue **pour cette phase**.
> 3. **Un nom horodaté serait plus proche du format du registre** — mais **aucun fichier du dépôt n'a jamais utilisé ce format**, donc ce serait une **rupture de convention**, pas un alignement.

## 7.2 Sur l'environnement

> ## ✅ **Projet Supabase temporaire, plan gratuit, base neuve, supprimé après le test.**
>
> **Pourquoi :**
> - **Seule option conforme** à tes cinq interdictions simultanément.
> - **Isolation structurelle** de la production, pas prudentielle.
> - **Aucune donnée réelle** exposée — la branche aurait probablement copié le compte et ses 10 snapshots.
> - **Faisable avec les outils disponibles** — la branche dépend d'un plan inconnu, PostgreSQL local est absent du sandbox.
>
> **Sa faiblesse assumée :** la recopie de 2 fonctions indispensables depuis `pg_get_functiondef`. **Elle est bornée et vérifiable** : les empreintes §3.5 prouvent que la copie est fidèle, ou révèlent qu'elle ne l'est pas.

## 7.3 Sur l'ordre

**Cet ordre n'est pas inversable, et chaque étape dépend du précédent :**

| # | Étape | Pourquoi ici |
|---|---|---|
| **1** | Créer le projet temporaire (sur autorisation) | rien d'autre n'est possible sans environnement |
| **2** | Rejouer schéma + données de catalogue + **2 corps recopiés** | sans les vrais corps, le test ne mesure rien |
| **3** | **Vérifier les 5 empreintes §3.5** | **si elles ne correspondent pas, l'environnement est invalide — arrêt** |
| **4** | **Jouer T1 à T10** | le protocole |
| **5** | Relever les résultats, **puis `delete_project`** | le rapport précède la destruction |
| **6** | Seulement ensuite : décider du sort de `0016` (nom, suivi, application) | **la décision de nommer dépend de ce qu'on aura appris** |

> ## **Aucune de ces étapes n'est autorisée par cette mission. Elle les spécifie, rien de plus.**

---

# 8. ÉTAT — inchangé, vérifié

| Objet | Valeur |
|---|---|
| `hero_xp` | **0 ligne · 4 colonnes** |
| `heroes` | **1 ligne · 15 colonnes** |
| **`heroes.level` / `save_json.xp`** | **9 / 146 — INTACTS** |
| `player_resources` · `crystal_wallets` · `claim_ledger` | **4 · 2 · 1** |
| `save_snapshots` | **10** |
| `profiles` · `auth.users` | **1 · 1** |
| `campaign_stages` | **15** |
| Registre | **34 entrées · 14 car. · `rollback` 0/34 · `idempotency_key` 0/34** |
| Branches | **0** |
| Edge Functions | **0** |
| `config.toml` | **absent** |
| Migrations du dépôt | **20 fichiers**, tous `00NN_` depuis leur création |
| Arbre Git | **propre — HEAD `2631824`** |
| Compte de test `…a3` en production | **absent des 4 tables vérifiées** |

**Aucun `INSERT`/`UPDATE`/`DELETE`. Aucun `BEGIN`/`ROLLBACK` de test. Aucune migration appliquée. Aucune branche créée. Aucun déploiement. Aucun changement de code ou de configuration. Compte niveau 9 / XP 146 intact.**

**Cette mission n'autorise aucune exécution. J'arrête ici.**
