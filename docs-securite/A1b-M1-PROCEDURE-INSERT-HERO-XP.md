# Dernière vérification opérationnelle — avant `INSERT` `hero_xp`

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `078f9f8`
**Mode :** **LECTURE SEULE** — aucune écriture, aucun fichier modifié, aucune migration
**Project ref :** `mpihbxbyzbfwvoprbuph`

---

# 1. LE RÔLE EFFECTIF D'EXÉCUTION — **confirmé, mesuré**

```sql
select current_user, session_user, current_setting('is_superuser'),
       pg_get_userbyid((select relowner from pg_class where oid='public.hero_xp'::regclass));
```

| Élément | Valeur mesurée |
|---|---|
| **`current_user`** | **`postgres`** ✅ |
| `session_user` | **`postgres`** |
| `current_setting('is_superuser')` | **`off`** |
| `rolsuper` | **`false`** |
| `has_table_privilege(current_user, 'public.hero_xp', 'INSERT')` | **`true`** ✅ |
| **Propriétaire de `hero_xp`** | **`postgres`** |

> **`postgres` est propriétaire mais N'EST PAS superutilisateur.**
> **Cela compte : les contraintes `CHECK` et la FK s'appliquent pleinement — aucun contournement possible.**
> **Et parce que `relforcerowsecurity = false`, le propriétaire contourne la RLS. L'`INSERT` réussira.**

---

# 2. LE SQL EXACT DE L'INSERT

```sql
INSERT INTO public.hero_xp (user_id, xp, level, updated_at)
SELECT h.user_id,
       (h.save_json->>'xp')::bigint,
       (h.save_json->>'level')::int,
       now()
  FROM public.heroes h
 WHERE jsonb_typeof(h.save_json->'level') = 'number'
   AND jsonb_typeof(h.save_json->'xp')    = 'number'
   AND (h.save_json->>'level') ~ '^[0-9]{1,3}$'
   AND (h.save_json->>'xp')    ~ '^[0-9]{1,12}$'
   AND (h.save_json->>'level')::int  BETWEEN 1 AND 50
   AND (h.save_json->>'xp')::bigint >= 0
   AND NOT EXISTS (SELECT 1 FROM public.hero_xp x
                    WHERE x.user_id = h.user_id)
ON CONFLICT (user_id) DO NOTHING;
```

## 2.1 Filtrage avant conversion — le mécanisme précis

> **PostgreSQL construit la ligne cible à partir du `SELECT`, puis applique les `CHECK`.**
> **Le `WHERE` est évalué AVANT la construction.**
>
> **Donc : un `level = 51` est écarté par le filtre 5 → il n'entre jamais dans le `INSERT` → le `CHECK` ne le voit jamais → `23514` ne se déclenche pas.**

**Sans les filtres 5-6** : une seule valeur hors bornes ferait échouer **l'`INSERT` entier** — **0 compte amorcé au lieu de N-1.**

**Sur l'ordre d'évaluation interne du `WHERE`** : PostgreSQL **n'evalue pas une expression si le résultat est déjà déterminé** (court-circuit sur `AND`). **Mais la robustesse ne doit pas reposer sur ce détail d'implémentation.** Le regex `^[0-9]+$` est placé **avant** le cast **parce qu'il est correct de le placer là** — pas parce qu'on suppose un court-circuit garanti.

## 2.2 Traitement des lignes déjà existantes

| Mécanisme | Effet |
|---|---|
| **`NOT EXISTS`** | la ligne n'est **même pas sélectionnée** |
| **`ON CONFLICT (user_id) DO NOTHING`** | en cas de conflit : **la ligne existante reste INCHANGÉE** |
| **Aucun `DO UPDATE`** | **jamais de mise à jour** |

> **`DO NOTHING` et non `DO UPDATE` — c'est la distinction qui garantit l'absence de modification.**

## 2.3 Traitement d'une erreur

| Erreur | Cause | Comportement |
|---|---|---|
| **`23514`** (check violation) | filtre défaillant | **transaction entière annulée** |
| **`23503`** (FK violation) | `user_id` absent de `auth.users` | **transaction annulée** |
| **`22P02`** (invalid text) | cast impossible | **transaction annulée** |
| **`42501`** (permission) | rôle non propriétaire | **transaction annulée** |

> **Dans une transaction explicite, TOUTE erreur provoque le rollback complet.** **Aucune insertion partielle n'est possible.**

---

# 3. LA PROCÉDURE ATOMIQUE

## 3.1 Le principe

> **AV5 et AV6 ne doivent pas être la protection. Ils sont un diagnostic.**
> **La protection, c'est le `BEGIN … COMMIT` avec des préconditions RE-VÉRIFIÉES à l'intérieur de la transaction, et un verrou qui empêche tout changement entre la vérification et l'insertion.**

## 3.2 Le SQL — transaction unique

```sql
BEGIN;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 1 — Verrouiller la ligne source AVANT toute vérification.
--          FOR UPDATE empêche toute modification concurrente de cette ligne
--          de heroes jusqu'au COMMIT. C'est la vraie protection, pas AV5/AV6.
-- ═══════════════════════════════════════════════════════════════════════════
SELECT h.user_id, h.save_json, h.level
  FROM public.heroes h
 WHERE h.user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid
   FOR UPDATE;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 2 — Préconditions RE-VÉRIFIÉES sous verrou. Toute anomalie ⇒ rollback.
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_h      public.heroes;
  v_exists int;
BEGIN
  SELECT * INTO v_h FROM public.heroes
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'P1: compte introuvable dans heroes';
  END IF;

  -- P2 : la ligne hero_xp doit être ABSENTE.
  SELECT count(*) INTO v_exists FROM public.hero_xp
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
  IF v_exists <> 0 THEN
    RAISE EXCEPTION 'P2: hero_xp contient deja % ligne(s) pour ce compte', v_exists;
  END IF;

  -- P3 : les donnees sources doivent etre EXACTEMENT 9 / 146.
  IF (v_h.save_json->>'level') IS DISTINCT FROM '9' THEN
    RAISE EXCEPTION 'P3: level source = %, attendu 9', v_h.save_json->>'level';
  END IF;
  IF (v_h.save_json->>'xp') IS DISTINCT FROM '146' THEN
    RAISE EXCEPTION 'P3: xp source = %, attendu 146', v_h.save_json->>'xp';
  END IF;

  -- P4 : coherence colonne / save_json.
  IF v_h.level <> (v_h.save_json->>'level')::int THEN
    RAISE EXCEPTION 'P4: heroes.level=% diverge de save_json.level=%',
      v_h.level, v_h.save_json->>'level';
  END IF;

  -- P5 : typing et bornes (les memes filtres que l'INSERT).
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
-- ÉTAPE 3 — L'INSERTION, strictement limitée au compte autorisé.
-- ═══════════════════════════════════════════════════════════════════════════
WITH insere AS (
  INSERT INTO public.hero_xp (user_id, xp, level, updated_at)
  SELECT h.user_id, (h.save_json->>'xp')::bigint, (h.save_json->>'level')::int, now()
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
  RETURNING user_id, xp, level
)
SELECT count(*) AS lignes_inserees FROM insere;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 4 — Contrôles immédiats. Tout écart ⇒ rollback.
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_n     int;
  v_hx    public.hero_xp;
  v_h     public.heroes;
BEGIN
  -- C1 : exactement 1 ligne au total.
  SELECT count(*) INTO v_n FROM public.hero_xp;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'C1: hero_xp contient % lignes, 1 attendue', v_n;
  END IF;

  -- C2 : la ligne porte bien 9 / 146.
  SELECT * INTO v_hx FROM public.hero_xp
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
  IF v_hx.level IS DISTINCT FROM 9 OR v_hx.xp IS DISTINCT FROM 146 THEN
    RAISE EXCEPTION 'C2: valeurs inserees level=%, xp=% (attendu 9, 146)',
      v_hx.level, v_hx.xp;
  END IF;

  -- C3 : heroes est inchange (niveau toujours 9, save_json toujours 146).
  SELECT * INTO v_h FROM public.heroes
   WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
  IF v_h.level <> 9 OR (v_h.save_json->>'xp') <> '146' THEN
    RAISE EXCEPTION 'C3: heroes a ete modifie pendant la transaction';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- ÉTAPE 5 — Décision humaine. Si tout est vert, remplacer ROLLBACK par COMMIT.
-- ═══════════════════════════════════════════════════════════════════════════
ROLLBACK;   -- ← par défaut : RIEN n'est écrit. Passage à COMMIT = décision explicite.
COMMIT;
```

## 3.3 La clé de la protection : `FOR UPDATE`

> **`AV5`/`AV6` mesurés hier ne protègent de rien : entre leur exécution et l'`INSERT`, un combat peut changer le niveau.**
>
> **`SELECT … FOR UPDATE` sur la ligne de `heroes` verrouille cette ligne jusqu'au `COMMIT`.** Toute écriture concurrente (un `UPDATE` de `syncHeroToCloud`) **attend**. **Les préconditions P2-P5 sont donc vérifiées sur une donnée qui ne peut plus bouger.**

| Verrou | Portée |
|---|---|
| `FOR UPDATE` sur `public.heroes` | bloque les `UPDATE`/`DELETE` de cette ligne |
| `INSERT … ON CONFLICT` sur `hero_xp` | verrou de ligne si conflit |

> **Note : `FOR UPDATE` ne bloque pas un `INSERT` concurrent dans `hero_xp`** — ce cas est couvert par `ON CONFLICT DO NOTHING` **et** par le contrôle C1.

## 3.4 Pourquoi `ROLLBACK` par défaut

**La transaction telle quelle ne modifie rien.** Elle **valide les préconditions**, **insère**, **contrôle**, puis **annule**.

> **On peut donc l'exécuter sur un `ROLLBACK` pour vérifier que tout passe — sans aucun effet durable.**
> **Le passage à `COMMIT` est une décision séparée, explicite.**

---

# 4. RETOUR ARRIÈRE — je corrige ma position précédente

## 4.1 Ce que je ne dois pas affirmer

> ## ❌ **La comparaison `(level, xp) = (save_json.level, save_json.xp)` N'EST PAS une preuve d'identité de la ligne.**
>
> **Elle prouve une ÉGALITÉ DE VALEURS, pas que la ligne a été créée par l'amorçage.**
> **Une ligne créée par un combat qui aboutirait aux mêmes valeurs serait indiscernable.**

**Ma présentation précédente laissait entendre une garantie plus forte que la réalité. Je la corrige ici.**

## 4.2 Les limites, énoncées franchement

| # | Limite | Conséquence |
|---|---|---|
| **L1** | **Aucune provenance n'est enregistrée** | impossible d'identifier l'origine d'une ligne |
| **L2** | `updated_at` ne discrimine pas | `claim_combat_reward` le modifie aussi (`0009:752`) |
| **L3** | L'égalité de valeurs est **coïncidentielle** | un combat ramenant exactement 9/146 tromperait le test |
| **L4** | `hero_xp` est **mono-ligne par compte** | on ne peut pas distinguer « la ligne d'amorçage » d'une autre |

## 4.3 La stratégie recommandée — **ne pas supprimer**

> ## **Recommandation : AUCUNE suppression automatique ultérieure.**
>
> **`hero_xp` est reconstructible à tout moment depuis `save_json`.** Une ligne amorcée **n'est pas une donnée précieuse** : c'est une copie.
>
> **Supprimer une ligne pour « annuler un amorçage » est un geste à haut risque pour un bénéfice nul.**

**La procédure recommandée en cas de besoin :**

| Situation | Action |
|---|---|
| **Amorçage jugé erroné AVANT tout combat** | `ROLLBACK` a déjà tout annulé (§3.2) — **rien à faire** |
| **Amorçage erroné APRÈS des combats** | **NE PAS SUPPRIMER.** Corriger la valeur par un `UPDATE` documenté, après analyse |
| **Besoin futur de réversibilité** | **ajouter une colonne `source`** — voir §4.4 |

## 4.4 La seule solution qui rendrait le rollback exact

```sql
-- PROPOSITION FUTURE — non créée, hors périmètre de cette mission
ALTER TABLE public.hero_xp ADD COLUMN IF NOT EXISTS source text;
-- L'amorçage poserait : source = 'backfill_20261207'
-- Le rollback deviendrait : DELETE ... WHERE source = 'backfill_20261207'
```

> **C'est la seule provenance fiable. Tant qu'elle n'existe pas, je recommande de ne pas supprimer.**
> **Cette colonne devrait être ajoutée AVANT l'`INSERT`, dans la même migration.** **C'est une modification du schéma qui t'appartient.**

---

# 5. LES VÉRIFICATIONS APRÈS INSERTION

## 5.1 Références mesurées AVANT — pour comparaison

| Objet | Empreinte / valeur | Lignes |
|---|---|---|
| **`heroes`** (15 colonnes) | **`b5a6ced7671e5e290b4e1b42a60a0210`** | 1 |
| **`hero_xp`** | **`null`** (vide) | **0** |
| **`player_resources`** | **`59fabca789ed39e18dc6caf8739a4ab1`** | 4 |
| **`crystal_wallets`** | **`dc71059590352d5fe755d5fa4a457db8`** | 2 |
| **`claim_ledger` (compte)** | **`cb6a43aba29eede30b6fb13bbd6c5f53`** | 1 |
| **`save_snapshots`** | **`613c8232c4d211fb0367a9938d4d9469`** | 10 |

## 5.2 Les requêtes de contrôle

### V1 — une seule ligne créée

```sql
SELECT count(*) AS hero_xp_lignes FROM public.hero_xp;
-- Attendu : 1
```

### V2 — niveau et XP identiques aux valeurs sources

```sql
SELECT x.user_id, x.level AS hx_level, x.xp AS hx_xp,
       (h.save_json->>'level')::int  AS sj_level,
       (h.save_json->>'xp')::bigint  AS sj_xp,
       (x.level = (h.save_json->>'level')::int
        AND x.xp = (h.save_json->>'xp')::bigint) AS conformes
  FROM public.hero_xp x
  JOIN public.heroes h ON h.user_id = x.user_id;
-- Attendu : 1 ligne, hx_level = 9, hx_xp = 146, conformes = true
```

### V3 — aucune autre ligne touchée

```sql
SELECT
  (SELECT count(*) FROM public.heroes)          AS heroes,
  (SELECT count(*) FROM public.player_resources) AS player_resources,
  (SELECT count(*) FROM public.crystal_wallets)  AS crystal_wallets,
  (SELECT count(*) FROM public.claim_ledger)     AS claim_ledger,
  (SELECT count(*) FROM public.save_snapshots)   AS save_snapshots;
-- Attendu : 1 / 4 / 2 / 1 / 10   ← identiques aux mesures AVANT
```

### V4 — empreinte AP6 de `heroes` inchangée

```sql
SELECT md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id)) AS heroes_empreinte
  FROM public.heroes h;
-- Attendu : b5a6ced7671e5e290b4e1b42a60a0210   ← EXACTEMENT identique
```

### V5 — inventaire, monnaies, quêtes, récompenses

```sql
-- Monnaies : empreinte identique
SELECT md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY p.user_id, p.resource_id)) AS pr_empreinte
  FROM public.player_resources p;
-- Attendu : 59fabca789ed39e18dc6caf8739a4ab1

SELECT md5(string_agg(to_jsonb(c)::text, E'\n' ORDER BY c.user_id, c.crystal_id)) AS cw_empreinte
  FROM public.crystal_wallets c;
-- Attendu : dc71059590352d5fe755d5fa4a457db8

-- Quêtes et inventaire : couverts par l'empreinte heroes (save_json)
--   save_json contient : inventory, quests, silver, rubies, soulShards, honor
--   donc V4 les couvre TOUS.

-- Récompenses : ledger intact
SELECT md5(string_agg(to_jsonb(l)::text, E'\n' ORDER BY l.user_id, l.claim_kind, l.claim_ref)) AS cl_empreinte
  FROM public.claim_ledger l
 WHERE l.user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid;
-- Attendu : cb6a43aba29eede30b6fb13bbd6c5f53

SELECT md5(string_agg(to_jsonb(s)::text, E'\n' ORDER BY s.user_id, s.created_at)) AS ss_empreinte
  FROM public.save_snapshots s;
-- Attendu : 613c8232c4d211fb0367a9938d4d9469
```

> **Point important : l'empreinte `heroes` (V4) couvre `save_json` en entier — donc l'inventaire, les quêtes, `silver`, `rubies`, `soulShards` et `honor`. C'est une preuve directe, pas une inférence.**

### V6 — idempotence

```sql
-- Rejouer l'INSERT du §2
-- Attendu : INSERT 0 0
```

### V7 — tableauglobal

```sql
SELECT 'heroes'          AS objet, md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id)) AS empreinte
  FROM public.heroes h
UNION ALL
SELECT 'player_resources', md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY p.user_id, p.resource_id))
  FROM public.player_resources p
UNION ALL
SELECT 'crystal_wallets', md5(string_agg(to_jsonb(c)::text, E'\n' ORDER BY c.user_id, c.crystal_id))
  FROM public.crystal_wallets c
UNION ALL
SELECT 'save_snapshots', md5(string_agg(to_jsonb(s)::text, E'\n' ORDER BY s.user_id, s.created_at))
  FROM public.save_snapshots s;
-- Attendu : les 4 empreintes identiques a AVANT, une par une
```

---

# 6. RÉSUMÉ DES PROTECTIONS

| # | Protection | Mécanisme |
|---|---|---|
| **1** | **Atomicité** | `BEGIN … COMMIT` — toute erreur annule tout |
| **2** | **Verrou anti-concurrence** | **`SELECT … FOR UPDATE`** sur `heroes` |
| **3** | **Préconditions revérifiées SOUS VERROU** | P2-P5 dans la transaction, **pas AV5/AV6** |
| **4** | **Périmètre strict** | un **seul** `user_id` dans l'`INSERT` |
| **5** | **Aucune modification d'existant** | `NOT EXISTS` + `ON CONFLICT DO NOTHING` |
| **6** | **Contrôles post-insertion** | C1-C3 dans la transaction |
| **7** | **Rollback par défaut** | l'instruction finale est `ROLLBACK` |
| **8** | **Rôle propriétaire, non superuser** | les `CHECK` s'appliquent réellement |
| **9** | **Aucune suppression ultérieure recommandée** | §4.3 |

---

# 7. CE QUI RESTE À TRANCHER AVANT EXÉCUTION

| # | Question | Pourquoi |
|---|---|---|
| **1** | **Faut-il ajouter la colonne `source` AVANT l'`INSERT` ?** | **c'est la seule provenance fiable** — sinon pas de rollback exact possible |
| **2** | **Exécuter d'abord en `ROLLBACK`** pour valider la chaîne ? | recommandé — preuve sans effet |
| **3** | **Confirmer les valeurs 9 / 146** au moment de l'exécution | elles sont stables depuis plusieurs mesures |

---

# 8. ÉTAT — CONFIRMATION

| | |
|---|---|
| **Écriture SQL exécutée** | ❌ **AUCUNE** |
| **Instructions exécutées** | **uniquement des `SELECT`** |
| **L'`INSERT` a-t-il été exécuté ?** | ❌ **NON** |
| **Migration créée** | ❌ **AUCUNE** |
| **Fichier modifié** | ❌ **AUCUN** |
| **`heroes`** | ✅ **intacte** — `b5a6ced7…`, **9 / 146** |
| **`hero_xp`** | ✅ **toujours 0 ligne** |
| **`player_resources` · `crystal_wallets` · `claim_ledger` · `save_snapshots`** | ✅ **intacts** — empreintes relevées |
| **Arbre Git** | ✅ **propre**, HEAD `078f9f8` |

**Mesuré cette fois** : rôle effectif `postgres` non-superuser, propriétaire de `hero_xp`, `INSERT` autorisé, état source 9/146 stable, 0 ligne dans `hero_xp`, empreintes de 4 tables de référence.

**Corrigé** : ma présentation antérieure du rollback laissait entendre une preuve d'identité de ligne qu'une comparaison de valeurs ne peut pas fournir. **§4.1 le dit explicitement.**

---

**Je n'exécute pas l'`INSERT`. J'attends ton autorisation explicite.**
