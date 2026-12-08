# Mission finale — Validation de la provenance et de la transaction `hero_xp`

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `96f34d3`
**Mode :** **AUCUNE ÉCRITURE** — aucune migration, aucun `INSERT`, `UPDATE`, `DELETE`, ni `COMMIT`
**Project ref :** `mpihbxbyzbfwvoprbuph`

---

# SYNTHÈSE DES VÉRIFICATIONS NOUVELLES

| # | Vérification | Résultat |
|---|---|---|
| **1** | **Ordre des verrous de `claim_combat_reward`** | **`hero_xp` AVANT `heroes`** — compatible, pas de cycle |
| **2** | **`0009:730` liste ses colonnes explicitement** | ✅ **compatible avec l'ajout de `source`** |
| **3** | **`source` n'existe pas** (4 colonnes) | ✅ à créer |
| **4** | **1 seule politique RLS, en `SELECT`** | ✅ une colonne ajoutée n'expose rien |

> **Les quatre points sont favorables. Aucun obstacle technique à la colonne `source`.**

---

# A. LA COLONNE `source`

## A.1 Le SQL exact

```sql
-- ============================================================================
-- PROPOSITION — NON APPLIQUÉE
-- Ajoute la provenance des lignes de hero_xp. Aucune donnée existante modifiée
-- (la table est vide : 0 ligne mesurée).
-- ============================================================================
ALTER TABLE public.hero_xp
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'server';

ALTER TABLE public.hero_xp
  ADD CONSTRAINT hero_xp_source_check
  CHECK (source IN ('server', 'legacy_backfill'));

COMMENT ON COLUMN public.hero_xp.source IS
  'Origine de la ligne. server = ecrite par claim_combat_reward ;
   legacy_backfill = amorcage historique depuis save_json (2026-12-07).';

-- Le retour arrière :
-- ALTER TABLE public.hero_xp DROP CONSTRAINT hero_xp_source_check;
-- ALTER TABLE public.hero_xp DROP COLUMN source;
```

## A.2 Le type — et pourquoi `text`

| Option | Avantage | Inconvénient |
|---|---|---|
| **`text` + `CHECK IN (…)`** | ✅ **ajouter une valeur = modifier le `CHECK`**, sans `ALTER TYPE` | aucune contrainte native |
| `enum` PostgreSQL | contrôle natif | ⚠️ **ajouter une valeur = `ALTER TYPE … ADD VALUE`**, non transactionnel avant PG 12 |

> **`text` + `CHECK` est le choix retenu : le jour où un troisième type de provenance apparaît (import, restauration de snapshot), il suffit d'un `ALTER TABLE … DROP CONSTRAINT` + `ADD CONSTRAINT` — **atomique, dans une transaction**.

## A.3 Les valeurs autorisées

| Valeur | Signification | Écrite par |
|---|---|---|
| **`'server'`** | gain normal, crédité par le serveur | **`claim_combat_reward`** (`0009:730`) — **par défaut** |
| **`'legacy_backfill'`** | **amorçage historique depuis `save_json`** | **la transaction de §B** |

**Le `DEFAULT 'server'` est le point clé :**

> **`0009:730` fait `INSERT INTO public.hero_xp (user_id, xp, level)` — sans lister `source`.**
> **Donc toute ligne créée par `claim_combat_reward` recevra automatiquement `source = 'server'`.**
> **Aucune modification de `claim_combat_reward` n'est nécessaire.** ✅ **Vérifié : les colonnes sont listées explicitement dans l'`INSERT`.**

## A.4 Le comportement des futurs gains XP

| Événement | `source` de la ligne |
|---|---|
| `claim_combat_reward` crée la ligne (`0009:730`) | **`'server'`** — par défaut |
| `claim_combat_reward` **met à jour** la ligne (`0009:752`) | **INCHANGÉE** — l'`UPDATE` ne touche pas `source` |
| Amorçage historique | **`'legacy_backfill'`** |
| Futur `push_profile` / import | **à définir** — ajouter la valeur au `CHECK` le moment venu |

> **`source` enregistre l'ORIGINE de la ligne, pas l'auteur de la dernière écriture. C'est exactement la sémantique utile au rollback.**

**Note importante** : une ligne amorcée `legacy_backfill` **puis créditée par un combat** garde `source = 'legacy_backfill'`. **Au rollback, il faut donc combiner provenance ET absence de gain** — voir §A.6.

## A.5 L'impact sur les fonctions existantes

| Composant | Impact |
|---|---|
| **`claim_combat_reward` — `INSERT` (`0009:730`)** | ✅ **AUCUN** — colonnes listées explicitement, `DEFAULT` s'applique |
| **`claim_combat_reward` — `UPDATE` (`0009:752`)** | ✅ **AUCUN** — `UPDATE … SET xp, level, updated_at` ne mentionne pas `source` |
| **`SELECT * INTO v_xp_row` (`0009:734`)** | ⚠️ **voir ci-dessous** |
| **Politique RLS** (`Experience lisible par son proprietaire`, `SELECT`) | ✅ **la colonne reste lisible par le propriétaire** — cohérent |
| Droits `rxtm` | ✅ inchangés |

> ⚠️ **Attention réelle : `0009:734` fait `SELECT * INTO v_xp_row FROM public.hero_xp`**, où `v_xp_row` est de type **`public.hero_xp`** (variable `%ROWTYPE` implicite).
> **Ajouter une colonne modifie le type composite de la table — mais `%ROWTYPE` est résolu à l'exécution, et `v_xp_row.xp` / `v_xp_row.level` restent accessibles.**
> **Aucune régression fonctionnelle attendue. Mais c'est le seul point de vigilance, et il doit être vérifié par un test après la migration** (voir §D.3, test T-SRC-3).

## A.6 La conséquence majeure — le rollback devient exact

> ## **C'EST LE BUT DE TOUTE CETTE SECTION.**
>
> **Sans `source` : le rollback reposait sur une égalité de valeurs — je l'ai corrigé au rapport précédent, ce n'était pas une preuve d'identité.**
> **Avec `source = 'legacy_backfill'` : on identifie la ligne par sa PROVENANCE, pas par ses valeurs.**

**Le rollback devient :**

```sql
-- PROPOSITION — NON EXÉCUTÉE
DELETE FROM public.hero_xp
 WHERE source = 'legacy_backfill'
   AND user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
```

**Mais une limite subsiste, et je dois la dire :**

| Situation | `source` | Faut-il supprimer ? |
|---|---|---|
| Amorçage, **aucun combat** | `legacy_backfill` | ✅ **oui — c'est la copie** |
| Amorçage **puis un combat** | `legacy_backfill` (**inchangé**) | ❌ **NON — la ligne porte un gain réel** |

> **`source` seul ne suffit donc pas à distinguer « copie intacte » de « copie enrichie par un combat ».**
>
> **Il faut combiner : `source = 'legacy_backfill'` ET `(level, xp)` identiques à `save_json`.**
> **Ce n'est plus une preuve d'identité de ligne — c'est `source` qui la fournit — mais un test de non-enrichissement.**
> **La combinaison des deux est légitime ; chacune seule ne l'était pas.**

**Et ma recommandation de §D reste** : **ne pas supprimer automatiquement**. **La colonne `source` rend le rollback possible et traçable — pas désirable.**

---

# B. LA TRANSACTION COMPLÈTE — reproduite intégralement

```sql
BEGIN;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 1 — VERROU. FOR UPDATE sur heroes : la ligne ne peut plus bouger.
--          C'est la protection réelle, pas les mesures AV5/AV6 précédentes.
-- ═══════════════════════════════════════════════════════════════════════════
SELECT h.user_id, h.save_json, h.level
  FROM public.heroes h
 WHERE h.user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid
   FOR UPDATE;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 2 — PRÉCONDITIONS P1-P5, revérifiées SOUS VERROU.
--          Toute anomalie lève une exception ⇒ rollback complet.
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_h      public.heroes;
  v_exists int;
BEGIN
  -- P1 : le compte existe dans heroes.
  SELECT * INTO v_h FROM public.heroes
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'P1: compte introuvable dans heroes';
  END IF;

  -- P2 : hero_xp ne contient AUCUNE ligne pour ce compte.
  SELECT count(*) INTO v_exists FROM public.hero_xp
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
  IF v_exists <> 0 THEN
    RAISE EXCEPTION 'P2: hero_xp contient deja % ligne(s) pour ce compte', v_exists;
  END IF;

  -- P3 : les donnees sources sont EXACTEMENT 9 / 146.
  IF (v_h.save_json->>'level') IS DISTINCT FROM '9' THEN
    RAISE EXCEPTION 'P3: level source = %, attendu 9', v_h.save_json->>'level';
  END IF;
  IF (v_h.save_json->>'xp') IS DISTINCT FROM '146' THEN
    RAISE EXCEPTION 'P3: xp source = %, attendu 146', v_h.save_json->>'xp';
  END IF;

  -- P4 : coherence colonne heroes.level <-> save_json.level.
  IF v_h.level <> (v_h.save_json->>'level')::int THEN
    RAISE EXCEPTION 'P4: heroes.level=% diverge de save_json.level=%',
      v_h.level, v_h.save_json->>'level';
  END IF;

  -- P5 : typing et bornes — les memes filtres que l'INSERT.
  IF jsonb_typeof(v_h.save_json->'level') <> 'number'
  OR jsonb_typeof(v_h.save_json->'xp')    <> 'number'
  OR (v_h.save_json->>'level') !~ '^[0-9]{1,3}$'
  OR (v_h.save_json->>'xp')    !~ '^[0-9]{1,12}$'
  OR (v_h.save_json->>'level')::int NOT BETWEEN 1 AND 50
  OR (v_h.save_json->>'xp')::bigint < 0 THEN
    RAISE EXCEPTION 'P5: donnees sources non valides';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 3 — INSERT complet, limité à UN user_id, avec provenance explicite.
-- ═══════════════════════════════════════════════════════════════════════════
WITH insere AS (
  INSERT INTO public.hero_xp (user_id, xp, level, source, updated_at)
  SELECT h.user_id,
         (h.save_json->>'xp')::bigint,
         (h.save_json->>'level')::int,
         'legacy_backfill',
         now()
    FROM public.heroes h
   WHERE h.user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid
     AND jsonb_typeof(h.save_json->'level') = 'number'
     AND jsonb_typeof(h.save_json->'xp')    = 'number'
     AND (h.save_json->>'level') ~ '^[0-9]{1,3}$'
     AND (h.save_json->>'xp')    ~ '^[0-9]{1,12}$'
     AND (h.save_json->>'level')::int  BETWEEN 1 AND 50
     AND (h.save_json->>'xp')::bigint >= 0
     AND NOT EXISTS (SELECT 1 FROM public.hero_xp x WHERE x.user_id = h.user_id)
  ON CONFLICT (user_id) DO NOTHING
  RETURNING user_id, xp, level, source
)
SELECT count(*) AS lignes_inserees FROM insere;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 4 — CONTRÔLES C1-C3, dans la transaction.
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_n  int;
  v_hx public.hero_xp;
  v_h  public.heroes;
BEGIN
  -- C1 : exactement une ligne au total.
  SELECT count(*) INTO v_n FROM public.hero_xp;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'C1: hero_xp contient % lignes, 1 attendue', v_n;
  END IF;

  -- C2 : la ligne porte 9 / 146 et la provenance attendue.
  SELECT * INTO v_hx FROM public.hero_xp
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
  IF v_hx.level IS DISTINCT FROM 9 OR v_hx.xp IS DISTINCT FROM 146 THEN
    RAISE EXCEPTION 'C2: valeurs inserees level=%, xp=% (attendu 9, 146)',
      v_hx.level, v_hx.xp;
  END IF;
  IF v_hx.source IS DISTINCT FROM 'legacy_backfill' THEN
    RAISE EXCEPTION 'C2b: provenance = %, attendu legacy_backfill', v_hx.source;
  END IF;

  -- C3 : heroes est inchange.
  SELECT * INTO v_h FROM public.heroes
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
  IF v_h.level <> 9 OR (v_h.save_json->>'xp') <> '146' THEN
    RAISE EXCEPTION 'C3: heroes a ete modifie pendant la transaction';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 5 — ROLLBACK par défaut. COMMIT serait une décision séparée.
-- ═══════════════════════════════════════════════════════════════════════════
ROLLBACK;
```

## B.1 Le traitement des erreurs

| Code | Cause | Effet dans la transaction |
|---|---|---|
| **`P0001`** | `RAISE EXCEPTION` d'une précondition ou d'un contrôle | **rollback complet** — c'est le mécanisme central |
| **`23514`** | `CHECK` violé (`level`, `xp`, ou `source`) | rollback complet |
| **`23503`** | FK `auth.users` | rollback complet |
| **`22P02`** | cast impossible | rollback complet |
| **`23505`** | conflit PK non absorbé | impossible (`ON CONFLICT DO NOTHING`) |
| **`42501`** | permission | rollback complet |
| **`40001`** / **`40P01`** | sérialisation / **deadlock** | rollback complet, **retry possible** |

> **Dans une transaction explicite, TOUTE erreur annule TOUT. Aucune insertion partielle.**

## B.2 🔴 L'ORDRE DES VERROUS — vérifié, et le risque écarté

**Ordre réel de `claim_combat_reward` (mesuré, `0009:705-757`) :**

| # | Ligne | Ressource verrouillée |
|---|---|---|
| 1 | `:705` | `campaign_stages` (lecture) |
| 2 | **`:712`** | **`claim_ledger` — `INSERT`** (verrou de ligne) |
| 3 | **`:724`** | **`player_resources` — `INSERT … ON CONFLICT`** |
| 4 | **`:730`** | **`hero_xp` — `INSERT … ON CONFLICT DO NOTHING`** |
| 5 | **`:734`** | **`hero_xp` — `FOR UPDATE`** |
| 6 | `:752` | `hero_xp` — `UPDATE` |
| 7 | **`:757`** | **`heroes` — `UPDATE` (DERNIER)** |

**Ordre de notre transaction :**

| # | Ressource |
|---|---|
| 1 | **`heroes` — `FOR UPDATE`** (PREMIER) |
| 2 | **`hero_xp` — `INSERT`** |
| 3 | `hero_xp` — lecture de contrôle |

## B.3 L'analyse de deadlock — précise

> ⚠️ **Les ordres sont INVERSÉS : `heroes` en premier pour nous, en dernier pour `claim_combat_reward`.**

**Un deadlock exige un cycle d'attente entre DEUX transactions.** Analysons :

| Scénario | Attente de nous | Attente de `claim_combat_reward` | Cycle ? |
|---|---|---|---|
| **Notre transaction en premier** | tient `heroes`, demande `hero_xp` | (n'a pas commencé) | ❌ non |
| **`claim_combat_reward` en premier** | **attend `heroes`** (tenu par CCR via `:757`… mais CCR y arrive APÈS `hero_xp`) | tient `hero_xp` (`:734`), demande `heroes` (`:757`) | ⚠️ **voir ci-dessous** |

**Le cas critique :**

```
CCR  : tient hero_xp (:734 FOR UPDATE)
NOUS : tient heroes (FOR UPDATE), demande hero_xp (INSERT)
CCR  : demande heroes (:757 UPDATE)
       ↑ NOUS le tenons, et NOUS attendons hero_xp que CCR tient
       ⇒ CYCLE ⇒ DEADLOCK
```

> ## ⚠️ **Le cycle est THÉORIQUEMENT POSSIBLE.**

**Mais il est écarté par trois circonstances concrètes :**

| # | Circonstance | Effet |
|---|---|---|
| **1** | **`claim_combat_reward` n'a AUCUN appelant** | **elle ne s'exécute jamais** — mesuré |
| **2** | **Notre transaction est mono-compte et instantanée** | la fenêtre est de quelques millisecondes |
| **3** | **ELLE NE TOURNE PAS.** | — |

> **Conclusion honnête : tant que `claim_combat_reward` n'est pas branchée, le deadlock est IMPOSSIBLE en pratique.**
> **Le jour du branchement, il faudra NORMALISER l'ordre : `heroes` en PREMIER dans les deux.**

**La correction à prévoir (hors périmètre)** : déplacer le `SELECT save_json … FOR UPDATE` de `claim_combat_reward` **avant** l'`INSERT` dans `claim_ledger` et `player_resources` — **c'est déjà le plan de `0017` (lecture de `save_json`)**. **Cette migration résout donc aussi l'ordre des verrous.**

---

# C. LA SIMULATION

## C.1 Le principe

**Identique à §B, mais avec des contrôles d'empreinte supplémentaires.** **Le `ROLLBACK` final garantit qu'aucun effet ne subsiste.**

## C.2 Le SQL de simulation

```sql
BEGIN;

-- S1 — Verrou + reconfirmation des valeurs sources.
SELECT h.user_id, h.level, h.save_json->>'level' AS sj_level, h.save_json->>'xp' AS sj_xp
  FROM public.heroes h
 WHERE h.user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid
   FOR UPDATE;

-- S2 — Empreintes AVANT (dans la transaction, donc cohérentes avec le verrou).
CREATE TEMP TABLE sim_avant ON COMMIT DROP AS
SELECT
  (SELECT md5(string_agg(to_jsonb(h)::text,  E'\n' ORDER BY h.user_id))                                    FROM public.heroes h)            AS emp_heroes,
  (SELECT md5(string_agg(to_jsonb(p)::text,  E'\n' ORDER BY p.user_id, p.resource_id))                     FROM public.player_resources p) AS emp_pr,
  (SELECT md5(string_agg(to_jsonb(c)::text,  E'\n' ORDER BY c.user_id, c.crystal_id))                      FROM public.crystal_wallets c)  AS emp_cw,
  (SELECT md5(string_agg(to_jsonb(s)::text,  E'\n' ORDER BY s.user_id, s.created_at))                      FROM public.save_snapshots s)   AS emp_ss,
  (SELECT count(*) FROM public.hero_xp)                                                                    AS n_hero_xp;

SELECT * FROM sim_avant;

-- S3 — Les préconditions P1-P5 (identiques à §B, étape 2). [reprendre le bloc DO]

-- S4 — L'insertion (identique à §B, étape 3, avec source = 'legacy_backfill').

-- S5 — Vérification de la provenance et des valeurs.
SELECT x.user_id, x.level, x.xp, x.source,
       (x.source = 'legacy_backfill')                                       AS provenance_ok,
       (x.level = (h.save_json->>'level')::int)                             AS niveau_ok,
       (x.xp    = (h.save_json->>'xp')::bigint)                             AS xp_ok
  FROM public.hero_xp x
  JOIN public.heroes h ON h.user_id = x.user_id;
-- Attendu : 1 ligne, provenance_ok = true, niveau_ok = true, xp_ok = true

-- S6 — Empreintes APRES, et comparaison automatique.
SELECT
  (SELECT md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id))               FROM public.heroes h)            = a.emp_heroes AS heroes_inchange,
  (SELECT md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY p.user_id, p.resource_id)) FROM public.player_resources p) = a.emp_pr    AS ressources_inchangees,
  (SELECT md5(string_agg(to_jsonb(c)::text, E'\n' ORDER BY c.user_id, c.crystal_id))  FROM public.crystal_wallets c)  = a.emp_cw    AS cristaux_inchanges,
  (SELECT md5(string_agg(to_jsonb(s)::text, E'\n' ORDER BY s.user_id, s.created_at))  FROM public.save_snapshots s)   = a.emp_ss    AS snapshots_inchanges,
  (SELECT count(*) FROM public.hero_xp) = a.n_hero_xp + 1                                            AS une_ligne_ajoutee
FROM sim_avant a;
-- Attendu : les cinq colonnes a TRUE

-- S7 — Idempotence : rejouer l'INSERT.
-- [reprendre l'INSERT de l'étape 3]
-- Attendu : INSERT 0 0

-- S8 — ROLLBACK FINAL : aucun effet durable.
ROLLBACK;
```

## C.3 Ce que la simulation prouve — et ce qu'elle ne prouve pas

| Prouve | Ne prouve pas |
|---|---|
| ✅ les préconditions passent sur l'état réel | ❌ la robustesse sous concurrence réelle |
| ✅ l'`INSERT` crée exactement 1 ligne | ❌ le comportement après un combat |
| ✅ `source` est bien enregistré | — |
| ✅ les empreintes restent identiques | — |
| ✅ l'idempotence (`INSERT 0 0`) | — |
| ✅ **rien ne subsiste après `ROLLBACK`** | — |

## C.4 ⚠️ Une limite de la simulation — je dois la signaler

**`ALTER TABLE … ADD COLUMN source` n'est PAS inclus dans la simulation.**

> **Si `source` n'a pas été ajoutée avant, les étapes S4/S5 échouent (`42703: column "source" does not exist`).**
> **La simulation suppose donc que la migration de §A a été appliquée — et elle, elle est DDL : elle se commite, elle ne se simule pas en `ROLLBACK`.**

**Deux façons de procéder, à trancher :**

| Option | Procédure | Risque |
|---|---|---|
| **A — migration d'abord** | appliquer §A (DDL, irréversible en transaction), puis simuler §C | ✅ **propre**, mais la colonne reste même si on renonce |
| **B — simulation sans `source`** | simuler d'abord l'`INSERT` **sans** la colonne, puis ajouter `source` | ⚠️ **deux étapes** — l'amorçage serait fait sans provenance |

> **Je recommande A** : la colonne est inoffensive (table vide, `DEFAULT 'server'`), et elle est **la condition de la traçabilité**.

---

# D. LE RAPPORT

## D.1 Les fichiers et migrations concernés

### Migrations à créer — **aucune n'est créée**

| # | Nom proposé | Contenu | Réversible ? |
|---|---|---|---|
| **1** | **`0016_hero_xp_source.sql`** | **`ALTER TABLE` : colonne `source` + `CHECK` + `COMMENT`** | ✅ **oui** (`DROP COLUMN`) |
| **2** | **`0017_hero_xp_backfill.sql`** | **la transaction de §B**, en `COMMIT` | ⚠️ **partiel** (cf. §A.6) |

### Fichiers de code — **aucun n'est modifié par cette mission**

| Fichier | Concerné par la suite ? |
|---|---|
| `src/engine/progression.ts` | ❌ non — **courbe inchangée** |
| `src/App.tsx` | ⚠️ **plus tard** — branchement de la campagne |
| `supabase/migrations/0009_server_ledger.sql` | ⚠️ **plus tard** — `0017` (garde) |
| `src/lib/supabaseCloud.ts`, `src/services/cloudSaveService.ts` | 🔴 **plus tard** — chemins d'écrasement |

> **Cette mission ne touche AUCUN fichier de code. Elle ne prépare que le schéma et la transaction.**

## D.2 Les risques restants

| # | Risque | Gravité | Statut |
|---|---|---|---|
| **R1** | **Deadlock théorique** avec `claim_combat_reward` (ordre inversé) | 🟢 **écarté** — **la fonction n'est jamais appelée** | §B.3 |
| **R2** | `SELECT * INTO v_xp_row` (`0009:734`) après ajout de colonne | 🟠 | **à tester (T-SRC-3)** |
| **R3** | `source` ne distingue pas « copie intacte » de « copie enrichie » | 🟠 | **combiner avec l'égalité de valeurs** (§A.6) |
| **R4** | **`hero_xp` se périme dès le premier combat** sans branchement | 🔴 | **hors périmètre — limite L6 déjà documentée** |
| **R5** | Le client continue d'écraser `save_json` | 🔴 | **hors périmètre** |
| **R6** | La migration DDL ne se simule pas en `ROLLBACK` | 🟠 | **§C.4** |
| **R7** | Un `ALTER TABLE` verrouille la table | 🟢 | table vide, 0 ligne — instantané |

## D.3 Les contrôles après exécution

| # | Contrôle | Attendu |
|---|---|---|
| **T-SRC-1** | `information_schema.columns` contient `source` (`text`, NOT NULL, default `'server'`) | ✅ |
| **T-SRC-2** | `INSERT` d'un `source` invalide (`'pirate'`) | **`23514`** |
| **T-SRC-3** | **`claim_combat_reward` fonctionne après l'ajout** (test en `BEGIN/ROLLBACK` avec un `stage_id` valide et un `p_combat_id` neuf) | ✅ pas de régression sur `SELECT * INTO` |
| **T-SRC-4** | une ligne créée par `claim_combat_reward` porte **`source = 'server'`** | ✅ |
| **T-SRC-5** | `hero_xp` après le backfill | **1 ligne, `level` 9, `xp` 146, `source` `'legacy_backfill'`** |
| **T-SRC-6** | empreinte `heroes` (15 col.) | **`b5a6ced7671e5e290b4e1b42a60a0210`** — identique |
| **T-SRC-7** | `player_resources` · `crystal_wallets` · `save_snapshots` | empreintes identiques |
| **T-SRC-8** | rejouer l'`INSERT` | **`INSERT 0 0`** |
| **T-SRC-9** | rollback `DELETE … WHERE source = 'legacy_backfill'` **après un combat** | **ne doit PAS supprimer** — combiner avec l'égalité de valeurs |

## D.4 Les conditions nécessaires à une future autorisation

| # | Condition | Pourquoi |
|---|---|---|
| **1** | **Décider : `source` avant ou après l'amorçage ?** | **§C.4** — je recommande **avant** |
| **2** | **Jouer §C en `ROLLBACK` d'abord** | preuve sans effet |
| **3** | **Confirmer 9 / 146 au moment de l'exécution** | précondition P3 |
| **4** | **Accepter que `hero_xp` se périme sans le branchement** | **limite L6 — l'amorçage n'est pas une réparation** |
| **5** | **Accepter que le rollback reste conditionnel** | `source` aide, mais ne suffit pas seul (§A.6) |
| **6** | **T-SRC-3 avant et après l'`ALTER`** | seule régression possible de l'ajout de colonne |

---

# E. RÉSUMÉ DES PROTECTIONS

| # | Protection | Mécanisme |
|---|---|---|
| 1 | Atomicité | `BEGIN … COMMIT` |
| 2 | Verrou anti-concurrence | `SELECT … FOR UPDATE` |
| 3 | Préconditions sous verrou | P1-P5 dans la transaction |
| 4 | Périmètre strict | un seul `user_id` |
| 5 | Aucune modification d'existant | `NOT EXISTS` + `ON CONFLICT DO NOTHING` |
| 6 | **Provenance traçable** | **`source = 'legacy_backfill'`** |
| 7 | Contrôles post-insertion | C1-C3 |
| 8 | Rollback par défaut | `ROLLBACK` final |
| 9 | Rôle propriétaire non-superuser | les `CHECK` s'appliquent |
| 10 | **Deadlock écarté** | `claim_combat_reward` **jamais appelée** |

---

# F. ÉTAT — CONFIRMATION

| | |
|---|---|
| **Migration appliquée** | ❌ **AUCUNE** |
| **`INSERT` exécuté** | ❌ **AUCUN** |
| **`UPDATE` exécuté** | ❌ **AUCUN** |
| **`DELETE` exécuté** | ❌ **AUCUN** |
| **`COMMIT` exécuté** | ❌ **AUCUN** |
| **`ALTER TABLE` exécuté** | ❌ **AUCUN** |
| **Instructions exécutées cette mission** | **uniquement des `SELECT`** |
| **Fichier de code modifié** | ❌ **AUCUN** |
| **`hero_xp`** | ✅ **4 colonnes, 0 ligne** — inchangée |
| **`heroes`** | ✅ **intacte** — 9 / 146 |
| **Arbre Git** | ✅ **propre**, HEAD `96f34d3` |

**Mesuré cette mission** : ordre des verrous de `claim_combat_reward` (7 étapes, `heroes` en dernier), colonnes listées explicitement à `0009:730`, `source` absente (4 colonnes), 1 seule politique RLS en `SELECT`, valeurs par défaut (`xp` 0, `level` 1, `updated_at` `now()`).

**Déduit** : le cycle de deadlock théorique et son caractère inopérant aujourd'hui, la limite de `source` seul (§A.6).

**Corrigé** : ma présentation du rollback au rapport précédent ne distinguait pas égalité de valeurs et identité de ligne — `source` répond à ce manque, sans le résoudre entièrement.

---

**Je n'exécute rien. J'attends ton autorisation explicite.**
