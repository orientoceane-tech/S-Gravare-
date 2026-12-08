# Phase A — Migration `source` sur `hero_xp`

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `048f9d7`
**Mode :** **PRÉPARATION UNIQUEMENT** — migration **non appliquée**, `hero_xp` **non amorcée**, aucun fichier modifié
**Project ref :** `mpihbxbyzbfwvoprbuph`

---

# SYNTHÈSE DE COMPATIBILITÉ

| Usage de `hero_xp` | Fichier:ligne | Compatible avec l'ajout de `source` ? |
|---|---|---|
| **`CREATE TABLE`** | `0009:245-250` | ✅ table vide, 0 ligne |
| **RLS + politique `SELECT`** | `0009:252-256` | ✅ **la colonne reste lisible par le propriétaire** |
| **`REVOKE` / `GRANT`** | `0009:258-259` | ✅ droits **au niveau table**, insensibles aux colonnes |
| **`v_xp_row public.hero_xp`** | `0009:690` | ⚠️ **à analyser — §4.1** |
| **`INSERT (user_id, xp, level)`** | `0009:730` | ✅ **colonnes explicites → `DEFAULT` s'applique** |
| **`SELECT * INTO v_xp_row`** | `0009:734` | ⚠️ **à analyser — §4.2** |
| **`UPDATE … SET xp, level, updated_at`** | `0009:752` | ✅ **`source` non mentionnée → inchangée** |
| **Vues dépendantes** | — | ✅ **0** (mesuré) |

> **Deux points d'attention, aucun bloquant. Aucune ligne de code à modifier.**

---

# 1. LE SQL COMPLET DE LA MIGRATION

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

## 1.1 Le `_down`

```sql
-- ============================================================================
-- S-GRAVARE — MIGRATION 0016 (RETOUR ARRIERE)
-- ============================================================================
ALTER TABLE public.hero_xp
  DROP CONSTRAINT IF EXISTS hero_xp_source_check;

ALTER TABLE public.hero_xp
  DROP COLUMN IF EXISTS source;
```

> **`DROP COLUMN` est instantané et ne touche aucune autre colonne.** **Réversibilité complète.**

## 1.2 Pourquoi `DROP CONSTRAINT IF EXISTS` avant `ADD CONSTRAINT`

**`ADD CONSTRAINT` sans `DROP` préalable échouerait en `42710` (duplicate_object) si la contrainte existait déjà.** `IF EXISTS` rend la migration **rejouable**.

---

# 2. LES VALEURS AUTORISÉES

| Valeur | Signification | Écrite par |
|---|---|---|
| **`'server'`** | gain normal crédité par le serveur | `claim_combat_reward` — **automatiquement, par le `DEFAULT`** |
| **`'legacy_backfill'`** | amorçage historique depuis `save_json` | la transaction de la phase B |

## 2.1 Pourquoi `text` + `CHECK` et non un `enum`

| Critère | `text` + `CHECK` | `enum` PostgreSQL |
|---|---|---|
| Ajouter une valeur | **`DROP`/`ADD CONSTRAINT` — atomique, transactionnel** ✅ | `ALTER TYPE … ADD VALUE` — **hors transaction avant PG 12**, et non annulable |
| Retirer une valeur | idem, simple | impossible sans recréer le type |
| Lisibilité | `CHECK` lisible | type nommé |
| Verrouillage | bref | ⚠️ plus lourd |

> **Le jour où un troisième type de provenance apparaît (import, restauration de snapshot), il faudra ajouter une valeur. `text` + `CHECK` le permet en une instruction transactionnelle.**

## 2.2 Un risque que le `CHECK` ne couvre pas

> ⚠️ **Le `CHECK` porte sur le nouvel état inséré, mais un `NULL` est rejeté par `NOT NULL` — pas par le `CHECK`.**
> **Les deux sont nécessaires : `NOT NULL` interdit l'absence, `CHECK` interdit une valeur inconnue.**

---

# 3. LE COMPORTEMENT DE `DEFAULT 'server'`

## 3.1 Les trois cas

| Cas d'insertion | `source` obtenu | Pourquoi |
|---|---|---|
| **`INSERT INTO hero_xp (user_id, xp, level)`** — **le cas de `0009:730`** | **`'server'`** ✅ | colonne omise → `DEFAULT` |
| `INSERT … (user_id, xp, level, source) VALUES (…, 'legacy_backfill')` | `'legacy_backfill'` | valeur explicite |
| `INSERT … (user_id, xp, level, source) VALUES (…, NULL)` | **`23502`** | `NOT NULL` — **impossible à contourner** |

## 3.2 La preuve par le code

```sql
-- 0009:730, tel qu'il est écrit aujourd'hui :
INSERT INTO public.hero_xp (user_id, xp, level)
VALUES (me, 0, 1)
ON CONFLICT (user_id) DO NOTHING;
```

> **Les trois colonnes sont listées explicitement. `source` est omise.**
> **Donc `DEFAULT 'server'` s'applique — sans la moindre modification de `claim_combat_reward`.**

## 3.3 Ce que `DEFAULT` **ne** fait pas

| Idée fausse | Réalité |
|---|---|
| ❌ « `DEFAULT` s'applique aussi aux `UPDATE` » | **non** — un `UPDATE` qui ne mentionne pas `source` la **laisse inchangée** |
| ❌ « `DEFAULT` réécrit les lignes existantes » | **non** — `ADD COLUMN … DEFAULT` remplit **les lignes existantes** à la création ; ici **0 ligne** |
| ❌ « `DEFAULT` protège d'un `source` invalide » | **non** — c'est le `CHECK` qui le fait |

> **Point important sur `ADD COLUMN … DEFAULT` : depuis PostgreSQL 11, l'ajout d'une colonne avec `DEFAULT` constant est une opération de métadonnées — aucune réécriture de table.** **Sur 0 ligne, c'est de toute façon instantané.**

---

# 4. LA COMPATIBILITÉ FONCTION PAR FONCTION

## 4.1 `v_xp_row public.hero_xp` — `0009:690`

```sql
DECLARE
  v_xp_row   public.hero_xp;      -- ← type composite de la TABLE
```

| Question | Réponse |
|---|---|
| Le type composite est-il figé à la compilation ? | **NON** — en PL/pgSQL, un type de ligne est **résolu à l'exécution** |
| Faut-il recompiler la fonction ? | **NON** — `plpgsql` récompense automatiquement au premier appel suivant un changement de type |
| `v_xp_row.xp` reste-t-il valide ? | **OUI** — la colonne existe toujours |
| Un accès à `v_xp_row.source` serait-il possible ? | **OUI** — après la migration, sans modifier la fonction |

> ✅ **Compatible. Aucune modification nécessaire.**

## 4.2 `SELECT * INTO v_xp_row` — `0009:734`

```sql
SELECT * INTO v_xp_row FROM public.hero_xp WHERE user_id = me FOR UPDATE;
```

| Question | Réponse |
|---|---|
| `SELECT *` renverra-t-il 5 colonnes au lieu de 4 ? | **OUI** |
| `INTO v_xp_row` acceptera-t-il ? | **OUI** — `v_xp_row` est du **type de la table**, donc de même structure |
| Y a-t-il un risque de `42703` ou `42804` ? | **NON** — les deux côtés évoluent ensemble |
| Le `FOR UPDATE` reste-t-il valide ? | **OUI** |

> ✅ **Compatible.** ⚠️ **Mais c'est le seul point qui mérite un test explicite (T-SRC-3)**, car c'est le seul endroit où une évolution de structure croise une affectation.

## 4.3 `INSERT INTO public.hero_xp (user_id, xp, level)` — `0009:730`

✅ **Compatible — colonnes explicites, `DEFAULT` s'applique** (§3.2).

## 4.4 `UPDATE public.hero_xp SET xp = …, level = …, updated_at = …` — `0009:752`

| Question | Réponse |
|---|---|
| `source` est-elle mentionnée ? | **NON** |
| Que devient-elle ? | **INCHANGÉE** |
| Une ligne `'legacy_backfill'` créditée par un combat change-t-elle de provenance ? | **NON — elle reste `legacy_backfill`** |

> ⚠️ **C'est la conséquence fonctionnelle importante, déjà documentée : `source` enregistre l'ORIGINE, pas la dernière écriture.** **Le rollback devra combiner provenance et égalité de valeurs.**

## 4.5 RLS et droits — `0009:252-259`

| Élément | Impact |
|---|---|
| `ENABLE ROW LEVEL SECURITY` | aucun |
| Politique `FOR SELECT USING (auth.uid() = user_id)` | ✅ **la politique porte sur les LIGNES, pas les colonnes** — `source` devient lisible avec le reste |
| `REVOKE INSERT, UPDATE, DELETE, TRUNCATE FROM anon, authenticated` | ✅ **au niveau table** — couvre la nouvelle colonne |
| `GRANT SELECT TO authenticated` | ✅ **au niveau table** |

> ✅ **Aucun `GRANT`/`REVOKE` à ajuster.**

## 4.6 Les autres usages

| Usage | Impact |
|---|---|
| `0007:52` — `hero_xp int` dans une table de sauvegarde **différente** | ✅ **homonyme, aucun rapport** |
| **Vues dépendantes de `hero_xp`** | ✅ **0 mesuré** |
| Autres fonctions | ✅ **aucune** — `hero_xp` n'apparaît que dans `claim_combat_reward` |

---

# 5. LES NEUF CONTRÔLES T-SRC

## T-SRC-1 — la colonne existe avec le bon type

```sql
SELECT column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'hero_xp' AND column_name = 'source';
```

**Attendu : 1 ligne — `source` · `text` · `NO` · `'server'::text`**

## T-SRC-2 — les valeurs autorisées sont contraintes

```sql
SELECT conname, pg_get_constraintdef(oid) AS def
  FROM pg_constraint
 WHERE conrelid = 'public.hero_xp'::regclass AND contype = 'c';
```

**Attendu : `hero_xp_source_check` présent — `CHECK (source = ANY (ARRAY['server'::text, 'legacy_backfill'::text]))`**
*(plus les deux `CHECK` préexistants `xp >= 0` et `level` 1-50)*

## T-SRC-3 — `claim_combat_reward` fonctionne toujours ⚠️ **LE PLUS IMPORTANT**

```sql
BEGIN;
  -- Combat de test sur un compte fictif, terminé par ROLLBACK.
  SELECT public.claim_combat_reward(
           gen_random_uuid(),      -- p_combat_id neuf
           'c1_s1',                -- étape valide
           false
         ) AS resultat;
ROLLBACK;
```

**Attendu : `ok: true` — pas de `42703`, `42804` ni `42P01`.**
**C'est le test qui prouve que `SELECT * INTO v_xp_row` accepte la 5ᵉ colonne.**

> ⚠️ **Ce test doit être exécuté en `BEGIN`/`ROLLBACK` — jamais en `COMMIT`.**

## T-SRC-4 — une ligne créée par le serveur porte `source = 'server'`

```sql
BEGIN;
  SELECT public.claim_combat_reward(gen_random_uuid(), 'c1_s1', false);
  SELECT source FROM public.hero_xp
   WHERE user_id = current_setting('request.jwt.claim.sub', true)::uuid;
ROLLBACK;
```

**Attendu : `server`**

## T-SRC-5 — un `source` invalide est rejeté

```sql
BEGIN;
  INSERT INTO public.hero_xp (user_id, xp, level, source)
  VALUES (gen_random_uuid(), 0, 1, 'pirate');
ROLLBACK;
```

**Attendu : `23514` — `new row violates check constraint "hero_xp_source_check"`**

## T-SRC-6 — un `source` NULL est rejeté

```sql
BEGIN;
  INSERT INTO public.hero_xp (user_id, xp, level, source)
  VALUES (gen_random_uuid(), 0, 1, NULL);
ROLLBACK;
```

**Attendu : `23502` — `null value in column "source" violates not-null constraint`**

## T-SRC-7 — `claim_combat_reward` se recompile sans erreur

```sql
SELECT p.proname,
       pg_get_functiondef(p.oid) IS NOT NULL AS definition_presente,
       pg_get_function_result(p.oid)          AS retour
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'claim_combat_reward';
```

**Attendu : 1 ligne, `retour = jsonb`**

## T-SRC-8 — aucune vue ne dépend de `hero_xp`

```sql
SELECT count(*) AS vues_dependantes
  FROM pg_depend d
  JOIN pg_rewrite r ON r.oid = d.objid
  JOIN pg_class c   ON c.oid = r.ev_class
 WHERE d.refobjid = 'public.hero_xp'::regclass
   AND c.oid <> 'public.hero_xp'::regclass
   AND c.relkind = 'v';
```

**Attendu : `0`** — ✅ **déjà mesuré à 0**

## T-SRC-9 — non-régression absolue

```sql
SELECT
  (SELECT md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id))
     FROM public.heroes h)                                                   AS emp_heroes,
  (SELECT count(*) FROM public.heroes)                                       AS n_heroes,
  (SELECT md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY p.user_id, p.resource_id))
     FROM public.player_resources p)                                         AS emp_ressources,
  (SELECT md5(string_agg(to_jsonb(c)::text, E'\n' ORDER BY c.user_id, c.crystal_id))
     FROM public.crystal_wallets c)                                          AS emp_cristaux,
  (SELECT md5(string_agg(to_jsonb(s)::text, E'\n' ORDER BY s.user_id, s.created_at))
     FROM public.save_snapshots s)                                           AS emp_snapshots;
```

**Attendu — identique aux valeurs relevées avant :**

| Indicateur | Valeur attendue |
|---|---|
| `emp_heroes` | **`b5a6ced7671e5e290b4e1b42a60a0210`** |
| `n_heroes` | **1** |
| `emp_ressources` | **`59fabca789ed39e18dc6caf8739a4ab1`** |
| `emp_cristaux` | **`dc71059590352d5fe755d5fa4a457db8`** |
| `emp_snapshots` | **`613c8232c4d211fb0367a9938d4d9469`** |

---

# 6. VÉRIFICATION AVANT / APRÈS DE LA STRUCTURE ET DES FONCTIONS

## 6.1 La requête de structure — à exécuter AVANT puis APRÈS

```sql
SELECT a.attname AS colonne,
       format_type(a.atttypid, a.atttypmod) AS type,
       a.attnotnull AS not_null,
       pg_get_expr(d.adbin, d.adrelid) AS defaut,
       a.attnum AS position
  FROM pg_attribute a
  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
 WHERE a.attrelid = 'public.hero_xp'::regclass
   AND a.attnum > 0 AND NOT a.attisdropped
 ORDER BY a.attnum;
```

**AVANT — mesuré aujourd'hui :**

| Position | Colonne | Type | NOT NULL | Défaut |
|---:|---|---|---|---|
| 1 | `user_id` | `uuid` | ✅ | — |
| 2 | `xp` | `bigint` | ✅ | `0` |
| 3 | `level` | `integer` | ✅ | `1` |
| 4 | `updated_at` | `timestamptz` | ✅ | `now()` |

**APRÈS — attendu :**

| Position | Colonne | Type | NOT NULL | Défaut |
|---:|---|---|---|---|
| 1 | `user_id` | `uuid` | ✅ | — |
| 2 | `xp` | `bigint` | ✅ | `0` |
| 3 | `level` | `integer` | ✅ | `1` |
| 4 | `updated_at` | `timestamptz` | ✅ | `now()` |
| **5** | **`source`** | **`text`** | ✅ | **`'server'::text`** |

> **Les 4 premières colonnes sont IDENTIQUES, dans le même ordre, avec le même défaut. La nouvelle est ajoutée en position 5.**

## 6.2 La requête de fonctions — à exécuter AVANT puis APRÈS

```sql
SELECT p.proname,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       pg_get_function_result(p.oid)             AS retour,
       md5(pg_get_functiondef(p.oid))            AS empreinte_definition
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'claim_combat_reward';
```

**Attendu : `empreinte_definition` IDENTIQUE avant et après.**

> **La migration ne fait aucun `CREATE OR REPLACE FUNCTION` — la définition de `claim_combat_reward` ne doit donc pas changer d'un octet.**
> **C'est la preuve que la migration est purement additive sur le schéma.**

## 6.3 Les contraintes — avant / après

```sql
SELECT conname, contype, pg_get_constraintdef(oid) AS def
  FROM pg_constraint
 WHERE conrelid = 'public.hero_xp'::regclass
 ORDER BY contype, conname;
```

**AVANT : 4 contraintes** — `hero_xp_pkey` (p), `hero_xp_user_id_fkey` (f), `hero_xp_level_check` (c), `hero_xp_xp_check` (c).
**APRÈS : 5** — idem **+ `hero_xp_source_check` (c)**.

> **Aucune contrainte existante n'est modifiée ni supprimée.**

---

# 7. LES RISQUES DE MIGRATION ET DE RETOUR ARRIÈRE

| # | Risque | Gravité | Analyse |
|---|---|---|---|
| **R1** | **`SELECT * INTO v_xp_row` casse** | 🟠 | **`%ROWTYPE` résolu à l'exécution** → compatible. **Couvert par T-SRC-3** |
| **R2** | **La fonction reste dans un état compilé périmé** | 🟢 | PL/pgSQL **recompile automatiquement** au premier appel après changement de type |
| **R3** | **Verrouillage de la table** | 🟢 | **0 ligne**, `ADD COLUMN … DEFAULT` constant = **métadonnées seules** (PG 11+) |
| **R4** | **`42710` duplicate_object sur la contrainte** | 🟢 | **`DROP CONSTRAINT IF EXISTS`** préalable |
| **R5** | **Le `_down` échoue si `source` porte des données** | 🟢 | **`DROP COLUMN` supprime les données de cette colonne** — assumé, c'est la définition d'un rollback de colonne |
| **R6** | **Un futur `INSERT` oublie `source`** | 🟢 | **`DEFAULT 'server'`** couvre ce cas |
| **R7** | **`source` reste `legacy_backfill` après un combat** | 🟠 | **limite fonctionnelle connue** — le rollback doit combiner provenance + valeurs |
| **R8** | **Migration appliquée hors registre** (leçon de `0014`) | 🟠 | **vérifier `schema_migrations` après application** |
| **R9** | **`CHECK` trop restrictif pour un futur usage** | 🟢 | **`DROP`/`ADD CONSTRAINT` = une instruction** |

## 7.1 Le risque R5 en détail

```sql
-- Si le rollback a lieu APRÈS l'amorçage :
ALTER TABLE public.hero_xp DROP COLUMN source;
-- ⇒ la provenance est perdue pour toutes les lignes.
```

> **Ce n'est pas une perte de progression — `xp` et `level` sont intacts.** **Mais la traçabilité disparaît.** **À ne faire que si l'on renonce définitivement à la provenance.**

## 7.2 La réversibilité, énoncée franchement

| Opération | Réversible ? | Coût |
|---|---|---|
| `ADD COLUMN source` | ✅ **oui** (`DROP COLUMN`) | perte de la provenance |
| `ADD CONSTRAINT hero_xp_source_check` | ✅ **oui** (`DROP CONSTRAINT`) | aucun |
| `COMMENT` | ✅ **oui** (`COMMENT … IS NULL`) | aucun |

> **La migration est entièrement réversible. Elle ne détruit aucune donnée de progression, quel que soit le moment du rollback.**

---

# 8. LA MIGRATION NE MODIFIE AUCUNE PROGRESSION EXISTANTE

| Argument | Preuve |
|---|---|
| **`hero_xp` contient 0 ligne** | **mesuré** |
| La migration est **`ALTER TABLE`** uniquement | **aucun `INSERT`, `UPDATE`, `DELETE`** |
| `ADD COLUMN … DEFAULT` sur table vide | **remplit 0 ligne** |
| **Aucun `UPDATE` de remplissage** | la migration **n'écrit rien** |
| `hero_xp.xp` et `hero_xp.level` | **jamais mentionnés** dans le SQL |

> ## **La migration n'écrit aucune donnée. Elle ne fait que décrire une structure.**

---

# 9. CONFIRMATION — PÉRIMÈTRE RESPECTÉ

| Objet | Touché ? |
|---|---|
| **`heroes`** | ❌ **NON** — aucune référence dans le SQL |
| **`heroes.save_json`** | ❌ **NON** |
| **`heroes.level`** | ❌ **NON** |
| **Ressources** (`player_resources`, `crystal_wallets`) | ❌ **NON** |
| **Inventaires** | ❌ **NON** |
| **Quêtes** | ❌ **NON** |
| **Récompenses** (`claim_ledger`, `campaign_stages`) | ❌ **NON** |
| **Sauvegardes** (`save_snapshots`) | ❌ **NON** |
| **`hero_xp` — données** | ❌ **NON** — table vide, aucun `INSERT` |
| **`hero_xp` — structure** | ✅ **OUI** — c'est l'objet de la migration |
| **`claim_combat_reward`** | ❌ **NON** — aucune modification |

**Le seul objet modifié est la STRUCTURE de `public.hero_xp`.**

---

# 10. CONDITIONS POUR UNE AUTORISATION

| # | Condition | Pourquoi |
|---|---|---|
| **1** | **Relever les empreintes AVANT** (§5 · T-SRC-9) | référence de non-régression |
| **2** | **Relever l'empreinte de `claim_combat_reward`** (§6.2) | prouver qu'elle ne change pas |
| **3** | **Appliquer la migration** (DDL, non annulable en transaction) | décision explicite |
| **4** | **Exécuter T-SRC-1 à T-SRC-9** | validation |
| **5** | **T-SRC-3 en `BEGIN`/`ROLLBACK`** | ⚠️ **ne jamais commiter un combat de test** |
| **6** | **Vérifier `schema_migrations`** | leçon de `0014` — trace obligatoire |
| **7** | **Ne PAS amorcer `hero_xp`** dans cette phase | phase B, séparée |

> ## ⚠️ **La phase A est volontairement isolée. Elle n'amorce rien.**
> **Après elle, `hero_xp` contiendra toujours 0 ligne — avec une colonne `source` prête.**

---

# SQL INTÉGRAL — RÉCAPITULATIF

```sql
-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION 0016 — PROVENANCE DES LIGNES hero_xp
-- Table vide (0 ligne). Aucune donnée écrite. Réversible.
-- ═══════════════════════════════════════════════════════════════════════════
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

-- ═══════════════════════════════════════════════════════════════════════════
-- RETOUR ARRIERE (0016_down)
-- ═══════════════════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.hero_xp
  DROP CONSTRAINT IF EXISTS hero_xp_source_check;

ALTER TABLE public.hero_xp
  DROP COLUMN IF EXISTS source;

COMMIT;
```

---

# 11. ÉTAT — CONFIRMATION

| | |
|---|---|
| **Migration appliquée** | ❌ **AUCUNE** |
| **`hero_xp` amorcée** | ❌ **NON** — toujours **0 ligne** |
| **`ALTER TABLE` exécuté** | ❌ **AUCUN** |
| **`INSERT` / `UPDATE` / `DELETE` exécuté** | ❌ **AUCUN** |
| **Fichier modifié** | ❌ **AUCUN** |
| **Instructions exécutées cette mission** | **uniquement des `SELECT`** |
| **`hero_xp`** | ✅ **4 colonnes, 0 ligne** — inchangée |
| **`heroes`** | ✅ **intacte** — 9 / 146 |
| **Arbre Git** | ✅ **propre**, HEAD `048f9d7` |

**Mesuré cette mission** : les 11 usages de `hero_xp` dans les migrations, la déclaration `%ROWTYPE` (`0009:690`), l'`UPDATE` (`0009:752`), l'`INSERT` à colonnes explicites (`0009:730`), les droits au niveau table (`0009:258-259`), **0 vue dépendante**, les 4 colonnes et leurs défauts.

**Déduit** : la compatibilité de `%ROWTYPE` (résolution à l'exécution), le comportement de `DEFAULT` sur `claim_combat_reward`, la réversibilité complète.

**À exécuter** : T-SRC-1 à T-SRC-9, dont **T-SRC-3** (le seul test de non-régression fonctionnelle).

---

**J'attends ton autorisation explicite. Aucune migration n'a été appliquée.**
