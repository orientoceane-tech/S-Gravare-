# Mission 1 — Préparation de la sécurisation de `hero_xp`

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `90857a5`
**Mode :** **AUDIT ET PRÉPARATION UNIQUEMENT** — aucun fichier modifié, aucune migration créée ou appliquée, aucune écriture SQL, aucune donnée de joueur touchée
**Project ref :** `mpihbxbyzbfwvoprbuph`

---

# 1. L'ÉTAT RÉEL CONSTATÉ — re-mesuré

**Le cas signalé est confirmé à l'identique.** Rien n'a changé depuis la dernière mesure.

```sql
select (select count(*) from public.hero_xp)      as hero_xp_lignes,
       (select count(*) from public.heroes)        as heroes_lignes,
       (select count(*) from auth.users)           as comptes_auth;
```

| Référentiel | Valeur mesurée |
|---|---|
| **`hero_xp` — lignes** | **0** |
| **`heroes` — lignes** | **1** |
| `auth.users` — comptes | **1** |
| `heroes` — utilisateurs distincts | **1** |

```sql
select h.user_id, h.level, (h.save_json->>'level'), (h.save_json->>'xp'), ...
  from public.heroes h left join public.hero_xp x on x.user_id = h.user_id;
```

| `user_id` | `heroes.level` | `save_json.level` | `save_json.xp` | `hero_xp` |
|---|---|---|---|---|
| `be4a0110-818f-4a88-9c2f-a03a7512ef2d` | **9** | **9** | **146** | **ABSENT** |

## 1.1 Vérifications de type — faites

| Contrôle | Résultat |
|---|---|
| `jsonb_typeof(save_json->'level')` | **`number`** ✅ |
| `jsonb_typeof(save_json->'xp')` | **`number`** ✅ |
| Valeur texte de `level` | `"9"` — **pas de notation scientifique** ✅ |
| Valeur texte de `xp` | `"146"` ✅ |

> **Ce contrôle n'est pas cosmétique** : `to_jsonb(1e20)` produirait une notation exponentielle qu'un cast `::int` rejetterait. **Ici les deux valeurs sont des entiers simples — le cast est sûr.** Le filtre de sécurité reste nécessaire pour les futurs comptes.

## 1.2 Empreintes de référence — relevées

```sql
select md5(string_agg(h.user_id::text || '|' || h.save_json::text || '|' ||
                      h.level::text || '|' || h.updated_at::text,
                      E'\n' order by h.user_id)) as empreinte_heroes
  from public.heroes h;
```

| Empreinte | Valeur |
|---|---|
| **`heroes` (complète)** | **`aeb5767de1493df4acabf225997bc710`** |
| `hero_xp` | `null` (table vide) |

> **C'est la preuve de non-régression n°1.** Après l'amorçage, cette empreinte **doit être identique**.

## 1.3 Vérifications structurelles

| Contrôle | Résultat |
|---|---|
| Comptes `auth.users` **sans** ligne `heroes` | **0** |
| Lignes `heroes` **orphelines** (sans compte `auth.users`) | **0** |
| Comptes avec **plusieurs** héros | **0** |
| PK `heroes` | `(user_id)` — **1 héros par compte, garanti** |

## 1.4 Les contraintes qui s'appliqueront

| Table | Contrainte | Impact sur l'amorçage |
|---|---|---|
| **`hero_xp`** | **PK `(user_id)`** | **doublon impossible** — base de l'`ON CONFLICT` |
| **`hero_xp`** | **`CHECK (level >= 1 AND level <= 50)`** | une valeur hors bornes **ferait échouer tout l'INSERT** |
| **`hero_xp`** | **`CHECK (xp >= 0)`** | idem |
| **`hero_xp`** | FK `user_id → auth.users(id) ON DELETE CASCADE` | **0 orphelin mesuré** ✅ |
| `hero_xp` ACL | `anon`/`authenticated` = **`rxtm`** (lecture seule) | ✅ **le client ne peut pas écrire** |
| `heroes` ACL | `anon`/`authenticated` = **`arwdDxtm`** | ⚠️ écriture client possible — **hors du périmètre de cette mission** |

---

# 2. LE NOMBRE EXACT DE COMPTES CONCERNÉS

| Catégorie | Nombre |
|---|---|
| **Comptes totaux** | **1** |
| **À amorcer** (absents de `hero_xp`) | **1** |
| Déjà présents et cohérents | **0** |
| Déjà présents et divergents | **0** |
| Avec valeurs invalides (nulles, négatives, hors bornes) | **0** |
| Avec plusieurs héros | **0** |

> ## **1 compte sera initialisé. Aucun autre.**

---

# 3. LES DIVERGENCES CONSTATÉES

| Comparaison | Résultat |
|---|---|
| `heroes.level` vs `save_json.level` | **9 = 9** ✅ **cohérents** |
| `save_json.level` vs `hero_xp` | `hero_xp` **absent** — non comparable |
| `save_json.xp` vs `hero_xp` | `hero_xp` **absent** — non comparable |

> **Aucune divergence de valeur. Le seul écart est une ABSENCE, pas une incohérence.**
> **C'est précisément ce qui rend l'amorçage sûr : il n'y a rien à arbitrer.**

---

# 4. LE SQL D'AMORÇAGE PROPOSÉ

## 4.1 Le SQL exact

```sql
-- ============================================================================
-- AMORÇAGE DE hero_xp  —  PROPOSITION, NON EXÉCUTÉE
--
-- Ne touche JAMAIS : heroes.save_json, heroes.level, inventory, monnaies,
-- quêtes, récompenses, ni aucune autre donnée de joueur.
-- Écrit uniquement dans public.hero_xp, et uniquement les lignes manquantes.
-- ============================================================================
INSERT INTO public.hero_xp (user_id, xp, level, updated_at)
SELECT h.user_id,
       (h.save_json->>'xp')::bigint,
       (h.save_json->>'level')::int,
       now()
  FROM public.heroes h
 WHERE jsonb_typeof(h.save_json->'level') = 'number'      -- 1. clé présente et numérique
   AND jsonb_typeof(h.save_json->'xp')    = 'number'      -- 2. clé présente et numérique
   AND (h.save_json->>'level') ~ '^[0-9]{1,3}$'           -- 3. entier simple, pas d'exposant
   AND (h.save_json->>'xp')    ~ '^[0-9]{1,12}$'          -- 4. entier simple
   AND (h.save_json->>'level')::int  BETWEEN 1 AND 50     -- 5. respecte le CHECK
   AND (h.save_json->>'xp')::bigint >= 0                  -- 6. respecte le CHECK
   AND NOT EXISTS (SELECT 1 FROM public.hero_xp x
                    WHERE x.user_id = h.user_id)          -- 7. n'écrase JAMAIS
ON CONFLICT (user_id) DO NOTHING;                        -- 8. ceinture et bretelles
```

## 4.2 Pourquoi chaque clause — la justification ligne par ligne

| # | Clause | Ce qu'elle empêche |
|---|---|---|
| **1-2** | `jsonb_typeof(...) = 'number'` | une clé **absente** ou **textuelle** (`"9"` au lieu de `9`) → cast impossible |
| **3-4** | `~ '^[0-9]{1,3}$'` / `{1,12}` | **la notation exponentielle** (`1e+20`) que `::int` rejette en `22P02` |
| **5** | `BETWEEN 1 AND 50` | **`hero_xp_level_check`** — une seule valeur hors bornes **annulerait tout l'INSERT** |
| **6** | `>= 0` | **`hero_xp_xp_check`** — même raison |
| **7** | `NOT EXISTS` | **écraser une ligne existante** (règle « ne jamais remplacer sans arbitrage ») |
| **8** | `ON CONFLICT DO NOTHING` | **une course** entre deux exécutions simultanées |

> **Point crucial sur 5 et 6 : sans ces filtres, UNE SEULE valeur invalide ferait échouer l'INSERT en entier.** `WHERE` filtre **avant** le cast ; le `CHECK` s'applique **après**. **C'est toute la différence entre « 1 compte ignoré » et « 0 compte amorcé ».**

## 4.3 Ce que ce SQL **ne fait pas** — et c'est volontaire

| Ne fait pas | Pourquoi |
|---|---|
| ❌ Mettre `xp = 0` si la clé est absente | **ce serait remplacer une progression par zéro** |
| ❌ Corriger un `level` hors bornes | **ce serait réécrire une donnée de joueur** |
| ❌ Mettre à jour une ligne `hero_xp` existante | **arbitrage humain requis** |
| ❌ Toucher `save_json` ou `heroes.level` | **interdit par la mission** |
| ❌ Créer une ligne pour un compte sans héros | **rien à amorcer** |

## 4.4 Le comptage préalable — **à exécuter avant l'INSERT**

```sql
-- Combien de lignes SERONT créées exactement ?
SELECT count(*) AS a_creer
  FROM public.heroes h
 WHERE jsonb_typeof(h.save_json->'level') = 'number'
   AND jsonb_typeof(h.save_json->'xp')    = 'number'
   AND (h.save_json->>'level') ~ '^[0-9]{1,3}$'
   AND (h.save_json->>'xp')    ~ '^[0-9]{1,12}$'
   AND (h.save_json->>'level')::int  BETWEEN 1 AND 50
   AND (h.save_json->>'xp')::bigint >= 0
   AND NOT EXISTS (SELECT 1 FROM public.hero_xp x WHERE x.user_id = h.user_id);
```

**Attendu aujourd'hui : `1`.** Si le résultat diffère, **ne pas exécuter l'INSERT** — analyser d'abord.

## 4.5 Les comptes qui **seront ignorés** — et pourquoi

```sql
SELECT h.user_id,
       jsonb_typeof(h.save_json->'level') AS type_level,
       jsonb_typeof(h.save_json->'xp')    AS type_xp,
       h.save_json->>'level'              AS level_brut,
       h.save_json->>'xp'                 AS xp_brut,
       CASE
         WHEN jsonb_typeof(h.save_json->'level') IS DISTINCT FROM 'number'
           OR jsonb_typeof(h.save_json->'xp')    IS DISTINCT FROM 'number'
           THEN 'non numerique ou absent'
         WHEN (h.save_json->>'level') !~ '^[0-9]{1,3}$'
           OR (h.save_json->>'xp')    !~ '^[0-9]{1,12}$'
           THEN 'format inattendu'
         WHEN (h.save_json->>'level')::int NOT BETWEEN 1 AND 50
           THEN 'level hors bornes'
         WHEN (h.save_json->>'xp')::bigint < 0
           THEN 'xp negative'
       END AS motif_rejet
  FROM public.heroes h
 WHERE NOT EXISTS (SELECT 1 FROM public.hero_xp x WHERE x.user_id = h.user_id)
   AND (h.user_id NOT IN (
          SELECT h2.user_id FROM public.heroes h2
           WHERE jsonb_typeof(h2.save_json->'level') = 'number'
             AND jsonb_typeof(h2.save_json->'xp') = 'number'
             AND (h2.save_json->>'level') ~ '^[0-9]{1,3}$'
             AND (h2.save_json->>'xp') ~ '^[0-9]{1,12}$'
             AND (h2.save_json->>'level')::int BETWEEN 1 AND 50
             AND (h2.save_json->>'xp')::bigint >= 0));
```

**Attendu aujourd'hui : 0 ligne.**

---

# 5. LES RISQUES — cas par cas

| # | Cas | Comportement prévu | Aujourd'hui |
|---|---|---|---|
| **1** | **Compte absent de `hero_xp`** | **ligne créée** avec `save_json.level`, `save_json.xp` | **1 cas** |
| **2** | **Présent et cohérent** | **`NOT EXISTS` → ignoré.** Aucune écriture | 0 |
| **3** | **Présent mais divergent** | **ignoré, JAMAIS écrasé.** ⚠️ **nécessite un arbitrage humain** | 0 |
| **4a** | Valeur **nulle / clé absente** | **ignoré** — non amorcé, **jamais remplacé par 0** | 0 |
| **4b** | Valeur **négative** | **ignoré** (violerait `CHECK (xp >= 0)`) | 0 |
| **4c** | `level` **hors 1-50** | **ignoré** (violerait `CHECK`) | 0 |
| **4d** | Valeur **non numérique** | **ignoré** par `jsonb_typeof` | 0 |
| **5** | **Plusieurs héros pour un compte** | **impossible** — PK `(user_id)` sur `heroes` | **0** |

## 5.1 Le cas le plus dangereux — et mon refus explicite

> ## ⚠️ **Cas 3 : compte présent mais divergent.**
>
> **Si `hero_xp` dit « niveau 7 » et `save_json` dit « niveau 9 », on ne sait pas lequel est juste.**
> **`save_json` reflète ce que le joueur a VU. `hero_xp` reflète ce que le SERVEUR a crédité.**
> **Écraser soit l'un soit l'autre, c'est décider arbitrairement de la progression d'un joueur.**
>
> **Ma position : `NOT EXISTS` garantit qu'on ne le fait jamais automatiquement.**
> **Ce cas devra être traité par une requête d'audit dédiée, jamais par un `INSERT`.**
>
> **Aujourd'hui : 0 cas. La décision peut donc être différée sans risque.**

## 5.2 Deux risques techniques résiduels

| # | Risque | Mitigation |
|---|---|---|
| **R1** | **Cast `::int` sur une valeur inattendue → `22P02`, tout l'INSERT annulé** | **filtres 3-4** (`~ '^[0-9]+$'`) — le `WHERE` filtre **avant** le cast |
| **R2** | **Une valeur hors bornes → `23514`, tout l'INSERT annulé** | **filtres 5-6** — le `WHERE` filtre **avant** le `CHECK` |

> **Ces deux risques ne sont pas théoriques : sans les filtres, un seul compte malformé empêcherait l'amorçage de TOUS les autres.**

---

# 6. LES REQUÊTES DE CONTRÔLE

## 6.1 AVANT — état de référence (déjà relevé)

| # | Requête | Attendu | **Mesuré** |
|---|---|---|---|
| **AV1** | `select count(*) from hero_xp` | 0 | ✅ **0** |
| **AV2** | `select count(*) from heroes` | 1 | ✅ **1** |
| **AV3** | empreinte `md5` de `heroes` | — | ✅ **`aeb5767d…`** |
| **AV4** | `select md5(string_agg(...)) from hero_xp` | `null` | ✅ **`null`** |
| **AV5** | comptage §4.4 (`a_creer`) | 1 | ⬜ **à exécuter** |
| **AV6** | rejets §4.5 | 0 | ⬜ **à exécuter** |

## 6.2 APRÈS — critères d'acceptation

```sql
-- AP1 : comptage
SELECT (SELECT count(*) FROM public.hero_xp)    AS hero_xp_apres,
       (SELECT count(*) FROM public.heroes)     AS heroes_apres;
-- Attendu : hero_xp_apres = 1, heroes_apres = 1
```

```sql
-- AP2 : les comptes réellement initialisés
SELECT h.user_id, h.level AS heroes_level,
       (h.save_json->>'level')::int AS sj_level,
       (h.save_json->>'xp')::int    AS sj_xp,
       x.level AS hx_level, x.xp AS hx_xp
  FROM public.heroes h
  LEFT JOIN public.hero_xp x ON x.user_id = h.user_id
 WHERE x.user_id IS NULL
    OR x.level IS DISTINCT FROM (h.save_json->>'level')::int
    OR x.xp    IS DISTINCT FROM (h.save_json->>'xp')::bigint;
-- Attendu : 0 LIGNE  (aucun absent, aucune divergence)
```

```sql
-- AP3 : comparaison avant/après des valeurs
SELECT user_id, level AS hx_level, xp AS hx_xp, updated_at
  FROM public.hero_xp;
-- Attendu : 1 ligne — level 9, xp 146
```

```sql
-- AP4 : PREUVE qu'aucune progression n'a été perdue
SELECT h.user_id, h.level, (h.save_json->>'level')::int AS sj_level,
       (h.save_json->>'xp')::int AS sj_xp, x.level, x.xp
  FROM public.heroes h JOIN public.hero_xp x ON x.user_id = h.user_id;
-- Attendu : x.level = 9 = h.level = sj_level ; x.xp = 146 = sj_xp
```

```sql
-- AP5 : PREUVE qu'aucune ligne préexistante n'a été écrasée
-- (comparer l'empreinte hero_xp AV4 et AP5 — AV4 était null, donc
--  toute ligne présente après est nécessairement nouvelle)
SELECT md5(string_agg(x.user_id::text || '|' || x.xp::text || '|' || x.level::text,
                      E'\n' order by x.user_id)) AS empreinte_hero_xp_apres
  FROM public.hero_xp x;
```

```sql
-- AP6 : PROTECTION ABSOLUE — l'empreinte de heroes doit être IDENTIQUE
SELECT md5(string_agg(h.user_id::text || '|' || h.save_json::text || '|' ||
                      h.level::text || '|' || h.updated_at::text,
                      E'\n' order by h.user_id)) AS empreinte_heroes_apres
  FROM public.heroes h;
-- Attendu : aeb5767de1493df4acabf225997bc710  ← IDENTIQUE à AV3
```

```sql
-- AP7 : idempotence — rejouer le SQL d'amorçage
-- Attendu : INSERT 0 0  (aucune nouvelle ligne)
```

> ## **AP6 est la preuve la plus importante de toute la mission : elle démontre en une seule valeur que `heroes` — `save_json`, `level`, inventaire, monnaies, quêtes — n'a pas été modifié d'un seul octet.**

---

# 7. LA PROCÉDURE DE RETOUR ARRIÈRE

## 7.1 Le problème — que je dois signaler

**`hero_xp` n'a aucune colonne d'origine** : `user_id, xp, level, updated_at`.

> **`DELETE FROM hero_xp WHERE user_id = '…'` est exact AUJOURD'HUI** (0 ligne préexistante).
> **Mais dans six mois, il supprimerait aussi des lignes légitimes créées par `claim_combat_reward`.**

## 7.2 La procédure — exacte aujourd'hui

```sql
-- ROLLBACK — PROPOSITION, NON EXÉCUTÉE
-- Sûr SEULEMENT parce que hero_xp est vide aujourd'hui.
BEGIN;
  SELECT count(*) FROM public.hero_xp;   -- doit valoir 1 avant
  DELETE FROM public.hero_xp x
   USING public.heroes h
   WHERE x.user_id = h.user_id
     AND x.level = (h.save_json->>'level')::int       -- ne supprime que si c'est
     AND x.xp    = (h.save_json->>'xp')::bigint;      -- exactement la copie
  SELECT count(*) FROM public.hero_xp;   -- doit valoir 0 après
COMMIT;
```

**Cette condition double (`level` ET `xp` identiques à `save_json`) est essentielle** : elle **ne supprime que ce qui est une copie fidèle**. Une ligne modifiée par un combat depuis l'amorçage **ne correspond plus** — **elle est préservée**.

> **C'est une amélioration sur un `DELETE` nu : le rollback devient sûr même plus tard.**

## 7.3 La protection définitive — recommandée pour l'avenir

**Ajouter une colonne de provenance, dans une mission ultérieure :**

```sql
-- PROPOSITION FUTURE — non créée
ALTER TABLE public.hero_xp
  ADD COLUMN IF NOT EXISTS source text DEFAULT 'server';
-- L'amorçage insérerait alors source = 'backfill_0016'
-- Le rollback deviendrait exact : DELETE WHERE source = 'backfill_0016'
```

> **Sans cela, la réversibilité reste conditionnelle. Je le signale comme dette technique.**

---

# 8. CONFIRMATION EXPLICITE

| | |
|---|---|
| **Écriture SQL effectuée** | ❌ **AUCUNE** |
| **Modification de données** | ❌ **AUCUNE** |
| **Migration créée ou appliquée** | ❌ **AUCUNE** |
| **Fichier de code modifié** | ❌ **AUCUN** |
| **`heroes.save_json`** | ✅ **INTACT** — empreinte `aeb5767d…` |
| **`heroes.level`** | ✅ **INTACT** — 9 |
| **Inventaire** | ✅ **INTACT** — 4 objets (mesuré) |
| **Monnaies** | ✅ **INTACTES** |
| **Quêtes** | ✅ **INTACTES** |
| **Récompenses** | ✅ **INCHANGÉES** |
| **`hero_xp`** | ✅ **INCHANGÉE** — toujours 0 ligne |
| **Déploiement** | ❌ **AUCUN** |
| **`main`** | ✅ **non touchée** |
| **Arbre Git** | ✅ **propre**, HEAD `90857a5` |

**Toutes les requêtes exécutées sont des `SELECT`. Aucune instruction `INSERT`, `UPDATE`, `DELETE`, `ALTER`, `CREATE` ou `DROP` n'a été lancée.**

---

# 9. RÉCAPITULATIF

| Question | Réponse |
|---|---|
| Combien de lignes dans `hero_xp` ? | **0** |
| Combien de comptes concernés ? | **1** |
| Y a-t-il des divergences de valeur ? | **Aucune** — le seul écart est une **absence** |
| Combien de lignes seront créées ? | **1** |
| Combien de lignes existantes seront écrasées ? | **0** |
| Combien de comptes seront ignorés ? | **0** |
| `heroes` sera-t-il modifié ? | **NON** — prouvé par AP6 |
| Le rollback est-il sûr ? | **Oui aujourd'hui**, conditionnel demain (§7) |

**Ce qui reste à exécuter, après ton autorisation** : AV5 (comptage = 1), AV6 (rejets = 0), puis l'INSERT, puis AP1-AP7.

**Le seul point non résolu** : la réversibilité définitive exige une colonne `source` — **dette technique documentée, hors périmètre de cette mission.**

---

**J'attends ta validation explicite avant toute exécution.**
