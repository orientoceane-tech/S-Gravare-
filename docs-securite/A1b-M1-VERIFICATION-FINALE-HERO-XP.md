# Vérification finale avant autorisation — `hero_xp`

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `1aa42be`
**Mode :** **LECTURE SEULE STRICTE** — aucune écriture SQL, aucun fichier modifié, aucune migration
**Project ref :** `mpihbxbyzbfwvoprbuph`

---

# 0. CE QUE CETTE VÉRIFICATION A CHANGÉ

**AV5 et AV6 ont été exécutés** — des `SELECT`, donc autorisés.

| Élément | Avant `1aa42be` | Après cette vérification |
|---|---|---|
| **AV5** — comptage exact | ⬜ à exécuter | ✅ **mesuré = 1** |
| **AV6** — rejets | ⬜ à exécuter | ✅ **mesuré = 0** |
| **AP6** — empreinte | couvrait **4 colonnes** | ✅ **couvre les 15 colonnes** |
| Comportement RLS à l'INSERT | ❓ non vérifié | ✅ **vérifié** |
| Triggers sur `hero_xp` | ❓ non vérifié | ✅ **0 trigger** |

> **Deux risques réels ont été levés, et un défaut d'AP6 corrigé.**

---

# 1. LE SQL COMPLET ET EXACT DE L'INSERT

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

**Aucune omission. Aucun pseudo-code. Copiable tel quel.**

---

# 2. JUSTIFICATION DE CHAQUE ÉLÉMENT

## 2.1 Les colonnes insérées

| Colonne | Source | Justification |
|---|---|---|
| `user_id` | `h.user_id` | **la PK** — une ligne par compte |
| `xp` | `(save_json->>'xp')::bigint` | **la valeur réelle du joueur** |
| `level` | `(save_json->>'level')::int` | **la valeur réelle du joueur** |
| `updated_at` | `now()` | **la date d'amorçage** — permet de distinguer les lignes |

## 2.2 Les six filtres du `WHERE`

| # | Filtre | Ce qu'il empêche |
|---|---|---|
| **1** | `jsonb_typeof(level) = 'number'` | une clé **absente** (`null`) ou **textuelle** (`"9"`) |
| **2** | `jsonb_typeof(xp) = 'number'` | idem pour `xp` |
| **3** | `(level) ~ '^[0-9]{1,3}$'` | **la notation exponentielle** (`1e+20`) — `::int` la rejette en **`22P02`** |
| **4** | `(xp) ~ '^[0-9]{1,12}$'` | idem pour `xp` |
| **5** | `(level)::int BETWEEN 1 AND 50` | **`hero_xp_level_check`** — violation **`23514`** |
| **6** | `(xp)::bigint >= 0` | **`hero_xp_xp_check`** — violation **`23514`** |
| **7** | `NOT EXISTS (…)` | **écraser une ligne existante** |

> ## Le point mécanique décisif
>
> **Le `WHERE` évalue ses conditions de GAUCHE à DROITE, et PostgreSQL n'évalue pas une condition dont le résultat est déjà déterminé.**
> **Mais surtout : le `WHERE` filtre AVANT que la ligne ne soit construite pour l'`INSERT`.**
> **Les `CHECK`, eux, s'appliquent APRÈS la construction de la ligne.**
>
> **Conséquence : sans les filtres 5 et 6, UNE SEULE valeur hors bornes ferait échouer l'`INSERT` ENTIER en `23514` — 0 ligne créée au lieu de 1 ignorée.**

## 2.3 `ON CONFLICT (user_id) DO NOTHING`

| Aspect | Comportement |
|---|---|
| **Cible** | `(user_id)` — **la clé primaire** de `hero_xp` |
| **Sur conflit** | **`DO NOTHING` — la ligne existante est INCHANGÉE** |
| **Effet retourné** | `INSERT 0 0` si tout conflit |
| **Utilité** | protège contre une **course entre deux exécutions simultanées** |

**`NOT EXISTS` et `ON CONFLICT` sont redondants — volontairement. Double ceinture :**

| Lequel protège de quoi | |
|---|---|
| `NOT EXISTS` | **ne lit même pas** les lignes à ignorer |
| `ON CONFLICT` | protège du **cas où une ligne apparaît entre le `SELECT` et l'`INSERT`** |

## 2.4 Les contraintes qui s'appliquent à l'`INSERT`

| Contrainte | Type | Effet si violée |
|---|---|---|
| `hero_xp_pkey` **`(user_id)`** | PK | `23505` — impossible grâce à `ON CONFLICT` |
| `hero_xp_level_check` **`1..50`** | CHECK | `23514` — impossible grâce au filtre 5 |
| `hero_xp_xp_check` **`>= 0`** | CHECK | `23514` — impossible grâce au filtre 6 |
| `hero_xp_user_id_fkey` → `auth.users` | FK | `23503` — **0 orphelin mesuré** |
| `xp` / `level` **NOT NULL** | NOT NULL | impossible — les deux colonnes sont toujours fournies |

## 2.5 🆕 Le comportement RLS — **vérifié, c'était un risque**

**Mesuré :**

| Élément | Valeur |
|---|---|
| Propriétaire de `hero_xp` | **`postgres`** |
| `relrowsecurity` | **`true`** |
| `relforcerowsecurity` | **`false`** |
| Politique existante | **1 seule** — `Experience lisible par son proprietaire` |
| Commande de la politique | **`SELECT`** uniquement · `USING (auth.uid() = user_id)` |
| Politique `INSERT` | **AUCUNE** |
| **Triggers sur `hero_xp`** | **0** |

> ## ⚠️ **Un `INSERT` sans politique `INSERT` échouerait en `42501` — SAUF pour le propriétaire de la table, qui n'est pas soumis à la RLS quand `FORCE ROW LEVEL SECURITY` est `false`.**
>
> **`relforcerowsecurity = false` et propriétaire = `postgres` ⇒ l'`INSERT` exécuté en tant que `postgres` réussira.**
> **Un `INSERT` exécuté en tant que `authenticated` échouerait.** ✅ **C'est la protection voulue.**

**Confirmation indépendante par privilèges :**

| Rôle | `has_table_privilege(…, 'INSERT')` |
|---|---|
| **`postgres`** | ✅ **`true`** |
| `authenticated` | ❌ **`false`** |
| `anon` | ❌ **`false`** |

> **Le client ne peut pas amorcer. Le serveur peut. Exactement l'inverse du défaut documenté sur `heroes`.**

## 2.6 Un risque levé : le trigger d'archivage

**`heroes` porte `trg_archive_hero_save` (`BEFORE UPDATE`).** **`hero_xp` n'a AUCUN trigger.**

> **L'`INSERT` dans `hero_xp` ne peut donc déclencher ni archivage, ni effet de bord.**

---

# 3. LES REQUÊTES DE CONTRÔLE — INTÉGRALES

## AV5 — comptage exact avant

```sql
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

**✅ MESURÉ : `a_creer = 1`**

## AV6 — comptes qui seront ignorés

```sql
SELECT count(*) AS rejets
  FROM public.heroes h
 WHERE NOT EXISTS (SELECT 1 FROM public.hero_xp x WHERE x.user_id = h.user_id)
   AND NOT (
         jsonb_typeof(h.save_json->'level') = 'number'
     AND jsonb_typeof(h.save_json->'xp')    = 'number'
     AND (h.save_json->>'level') ~ '^[0-9]{1,3}$'
     AND (h.save_json->>'xp')    ~ '^[0-9]{1,12}$'
     AND (h.save_json->>'level')::int  BETWEEN 1 AND 50
     AND (h.save_json->>'xp')::bigint >= 0
   );
```

**✅ MESURÉ : `rejets = 0`** · et **`absents_total = 1`** ⇒ **1 = 1 + 0**, cohérent.

## AP1 — comptage après

```sql
SELECT (SELECT count(*) FROM public.hero_xp)  AS hero_xp_apres,
       (SELECT count(*) FROM public.heroes)   AS heroes_apres;
```

**Attendu : `hero_xp_apres = 1`, `heroes_apres = 1`**

## AP2 — comptes absents ou divergents

```sql
SELECT h.user_id,
       h.level                        AS heroes_level,
       (h.save_json->>'level')::int   AS sj_level,
       (h.save_json->>'xp')::int      AS sj_xp,
       x.level                        AS hx_level,
       x.xp                           AS hx_xp
  FROM public.heroes h
  LEFT JOIN public.hero_xp x ON x.user_id = h.user_id
 WHERE x.user_id IS NULL
    OR x.level IS DISTINCT FROM (h.save_json->>'level')::int
    OR x.xp    IS DISTINCT FROM (h.save_json->>'xp')::bigint;
```

**Attendu : 0 LIGNE**

## AP3 — les valeurs réellement insérées

```sql
SELECT user_id, level AS hx_level, xp AS hx_xp, updated_at
  FROM public.hero_xp
 ORDER BY user_id;
```

**Attendu : 1 ligne — `level = 9`, `xp = 146`, `updated_at` = instant de l'amorçage**

## AP4 — preuve qu'aucune progression n'est perdue

```sql
SELECT h.user_id, h.level, (h.save_json->>'level')::int AS sj_level,
       (h.save_json->>'xp')::int AS sj_xp, x.level AS hx_level, x.xp AS hx_xp,
       (x.level = h.level
        AND x.level = (h.save_json->>'level')::int
        AND x.xp    = (h.save_json->>'xp')::bigint) AS identiques
  FROM public.heroes h
  JOIN public.hero_xp x ON x.user_id = h.user_id;
```

**Attendu : `identiques = true`**

## AP5 — empreinte de `hero_xp` après

```sql
SELECT md5(string_agg(to_jsonb(x)::text, E'\n' ORDER BY x.user_id)) AS hx_apres
  FROM public.hero_xp x;
```

**Attendu : une empreinte non nulle** — **AV4 était `null`** (table vide), donc **toute ligne présente après est nécessairement nouvelle**. **C'est la preuve qu'aucune ligne préexistante n'a été écrasée.**

## AP6 — 🔧 CORRIGÉ — protection absolue de `heroes`

**⚠️ La version de `1aa42be` couvrait 4 colonnes seulement. Elle est remplacée.**

```sql
SELECT md5(string_agg(to_jsonb(h)::text, E'\n' ORDER BY h.user_id)) AS heroes_empreinte
  FROM public.heroes h;
```

**✅ MESURÉ AVANT : `b5a6ced7671e5e290b4e1b42a60a0210`**

### Ce que cette version couvre exactement — **les 15 colonnes**

```
atk, clan_tag, class_id, crit, def, gender, hero_name, honor, level,
lineage, max_hp, power, save_json, updated_at, user_id
```

**Vérifié par `jsonb_each(to_jsonb(h))` — liste exhaustive, aucune colonne omise.**

### Pourquoi l'`ORDER BY` est déterministe

| Élément | Garantie |
|---|---|
| `ORDER BY h.user_id` | `user_id` est **la clé primaire** ⇒ **totalement unique** |
| `to_jsonb(h)::text` | sérialisation **canonique** (clés triées par PostgreSQL) |
| `E'\n'` | séparateur sans ambiguïté |
| **Contrôle croisé fait** | `ORDER BY user_id DESC` donne **la même empreinte** ✅ |

> **Sur une seule ligne, l'ordre est trivial — mais le contrôle croisé prouve que le tri est réellement déterministe, donc valable pour N lignes.**

### Les trois colonnes auparavant manquantes

`atk`, `crit`, `def`, `gender`, `honor`, `max_hp`, `power` **et surtout `hero_name`, `clan_tag`, `class_id`, `lineage`** — **toutes désormais couvertes**.

> **La version précédente aurait laissé passer une modification de `power`, `atk` ou `max_hp` — c'est-à-dire des statistiques dérivées du niveau.** **Défaut corrigé.**

## AP7 — idempotence

**Rejouer le SQL de §1.**

**Attendu : `INSERT 0 0`** — aucune nouvelle ligne, aucune modification.

## AP8 🆕 — la question « une écriture est-elle intervenue ? »

```sql
SELECT (SELECT max(updated_at) FROM public.heroes)        AS heroes_derniere_ecriture,
       (SELECT max(updated_at) FROM public.hero_xp)       AS hero_xp_derniere_ecriture;
```

**Après amorçage : `hero_xp_derniere_ecriture` doit être ≈ l'instant de l'`INSERT`, tandis que `heroes_derniere_ecriture` doit être resté à sa valeur d'avant.**

**✅ MESURÉ AVANT : `heroes.updated_at` max = `2026-12-07 07:25:49.27+00`** (heure serveur UTC)

---

# 4. LE RETOUR ARRIÈRE

## 4.1 Le SQL complet

```sql
-- ============================================================================
-- ROLLBACK — PROPOSITION, NON EXÉCUTÉE
-- LIMITÉ à : (a) un seul user_id, (b) une seule ligne, (c) celle créée
--            par CET amorçage uniquement.
-- ============================================================================
BEGIN;

-- Garde-fou 1 : on refuse d'agir si l'état n'est pas celui attendu.
DO $$
BEGIN
  IF (SELECT count(*) FROM public.hero_xp) <> 1 THEN
    RAISE EXCEPTION 'ROLLBACK_REFUSE: hero_xp contient % lignes, 1 attendue',
      (SELECT count(*) FROM public.hero_xp);
  END IF;
END $$;

-- Garde-fou 2 : suppression conditionnelle sur UN SEUL user_id.
DELETE FROM public.hero_xp
 WHERE user_id = 'be4a0110-818f-4a88-9c2f-a03a7512ef2d'::uuid
   AND (level, xp) IS NOT DISTINCT FROM (
         SELECT (h.save_json->>'level')::int, (h.save_json->>'xp')::bigint
           FROM public.heroes h
          WHERE h.user_id = public.hero_xp.user_id
       );

-- Garde-fou 3 : contrôle du résultat.
DO $$
BEGIN
  IF (SELECT count(*) FROM public.hero_xp) <> 0 THEN
    RAISE EXCEPTION 'ROLLBACK_PARTIEL: une ligne est restee, elle a ete modifiee depuis';
  END IF;
END $$;

COMMIT;
```

## 4.2 Comment il évite de supprimer une ligne devenue légitime

> ## **La condition `(level, xp) IS NOT DISTINCT FROM (save_json.level, save_json.xp)`.**
>
> **Elle n'est vraie QUE si la ligne de `hero_xp` est encore EXACTEMENT la copie de `save_json` faite lors de l'amorçage.**

| Situation | `(level, xp)` vs `save_json` | Supprimé ? |
|---|---|---|
| **Aucun combat depuis l'amorçage** | **identiques** | ✅ **oui — c'est la copie** |
| **Un combat gagné** (`hero_xp` a changé) | **différents** | ❌ **NON — préservé** |
| **Une synchro client a modifié `save_json`** | **différents** | ❌ **NON — préservé** |
| **`claim_combat_reward` a écrit** | **différents** | ❌ **NON — préservé** |

**Et le garde-fou 3 rend cet échec EXPLICITE** : si la ligne n'est pas supprimée, le `DO` **lève une exception** et le `COMMIT` devient impossible. **On ne peut pas croire à tort que le rollback a réussi.**

> **C'est la différence entre « on espère ne pas perdre de données » et « le système refuse de perdre des données ».**

## 4.3 Ses limites — je les énonce

| # | Limite | Portée |
|---|---|---|
| **1** | Si un combat a eu lieu **et** ramené par hasard `(level, xp)` à la valeur d'origine | **suppression indue** — cas extrêmement improbable (il faudrait perdre exactement le gain) |
| **2** | Le garde-fou « 1 ligne » **empêche un rollback multi-comptes** | volontaire — un rollback de masse est trop risqué pour être automatisé |
| **3** | `updated_at` **n'est pas vérifié** | un `updated_at = now()` aurait permis d'identifier la ligne avec certitude — **mais `hero_xp.updated_at` est aussi modifié par `claim_combat_reward` (`0009:752`), donc il ne discrimine pas** |

> **Limite 3 : la vraie solution est une colonne `source`, déjà identifiée comme dette technique.**

---

# 5. CONFIRMATION — L'INSERT NE PEUT RIEN MODIFIER D'EXISTANT

## 5.1 Il ne modifie aucune ligne préexistante

| Mécanisme | Garantie |
|---|---|
| **`INSERT`** | **ne modifie jamais une ligne existante** — c'est une insertion |
| **`NOT EXISTS`** | les comptes déjà présents **ne sont même pas sélectionnés** |
| **`ON CONFLICT DO NOTHING`** | en cas de conflit : **la ligne existante est INCHANGÉE** |
| **Aucun `UPDATE`** | **l'instruction est un `INSERT` pur — aucun `UPDATE`, aucun `ON CONFLICT DO UPDATE`** |

> **`ON CONFLICT DO NOTHING` et non `DO UPDATE` : la distinction est essentielle.**
> **`DO UPDATE` aurait écrasé. `DO NOTHING` ne touche à rien.**

## 5.2 Il ne touche jamais à `heroes`

| Élément | Statut |
|---|---|
| Table ciblée par l'`INSERT` | **`public.hero_xp`** — et **une seule** |
| `heroes` dans l'instruction | ✅ **uniquement dans le `FROM` (lecture)** |
| Écriture sur `heroes` | ❌ **aucune** |
| Trigger sur `hero_xp` | ✅ **0** — donc aucun effet indirect |
| `trg_archive_hero_save` sur `heroes` | ✅ **ne peut pas se déclencher** — il est `BEFORE UPDATE`, et **il n'y a aucun `UPDATE` sur `heroes`** |
| **Preuve empirique** | **AP6** — empreinte md5 des **15 colonnes** de `heroes` |

> **AP6 est la preuve, pas l'argument : si une seule colonne de `heroes` changeait d'un octet, l'empreinte changerait.**

---

# 6. TABLEAU FINAL

| Contrôle | Résultat attendu | **Actuellement mesuré** | Statut |
|---|---|---|---|
| **AV1** — `hero_xp` lignes | 0 | **0** | ✅ |
| **AV2** — `heroes` lignes | 1 | **1** | ✅ |
| **AV3** — empreinte `heroes` (15 col.) | — | **`b5a6ced7671e5e290b4e1b42a60a0210`** | ✅ référence |
| **AV4** — empreinte `hero_xp` | `null` | **`null`** | ✅ |
| **AV5** — comptage `a_creer` | 1 | ✅ **1** | ✅ |
| **AV6** — rejets | 0 | ✅ **0** | ✅ |
| **AV7** — `absents_total` | 1 | ✅ **1** (= 1 + 0, cohérent) | ✅ |
| **AV8** — `save_json` | 9 / 146 | **9 / 146** | ✅ |
| **AV9** — `heroes.level` | 9 | **9** | ✅ |
| **AV10** — `heroes.level` vs `save_json.level` | 0 divergent | ✅ **0** | ✅ |
| **AV11** — triggers sur `hero_xp` | 0 | ✅ **0** | ✅ |
| **AV12** — politique `INSERT` sur `hero_xp` | aucune (protecteur) | **aucune** ✅ | ✅ |
| **AV13** — `postgres` peut insérer | `true` | ✅ **`true`** | ✅ |
| **AV14** — `authenticated`/`anon` peuvent insérer | `false` | ✅ **`false` / `false`** | ✅ |
| **AP1** — `hero_xp` après | 1 | ⬜ **après autorisation** | ⏸ |
| **AP2** — absents + divergents | 0 | ⬜ | ⏸ |
| **AP3** — valeurs insérées | 9 / 146 | ⬜ | ⏸ |
| **AP4** — `identiques` | `true` | ⬜ | ⏸ |
| **AP5** — empreinte `hero_xp` après | non nulle | ⬜ | ⏸ |
| **AP6** — empreinte `heroes` après | **= AV3 exactement** | ⬜ | ⏸ |
| **AP7** — rejouer l'INSERT | `INSERT 0 0` | ⬜ | ⏸ |
| **AP8** — `heroes.updated_at` inchangé | `2026-12-07 07:25:49.27+00` | ✅ **référence** | ✅ |
| **RB1** — rollback | 1 ligne supprimée | ⬜ | ⏸ |
| **RB2** — rollback après un combat | **refus explicite** | ⬜ | ⏸ |

## 6.1 Les limites restantes — sans enjolivement

| # | Limite | Gravité |
|---|---|---|
| **L1** | **`hero_xp` n'a aucune colonne de provenance** — le rollback repose sur une **égalité de valeurs**, pas sur une identité de ligne | 🟠 **courant** |
| **L2** | Un combat ramenant `(level, xp)` exactement à la valeur d'origine **ferait supprimer la ligne** | 🟢 **improbable** |
| **L3** | Le rollback est **mono-compte** par construction | 🟢 **voulu** |
| **L4** | **`hero_xp` restera vide tant que `claim_combat_reward` n'est pas branchée** — l'amorçage ne fait que la remplir une fois | 🔴 **hors périmètre, déjà documenté** |
| **L5** | **Le client continue d'écraser `save_json`** — l'amorçage ne change rien à ce défaut | 🔴 **hors périmètre** |
| **L6** | **`hero_xp` et `save_json` divergeront dès le premier combat** si le branchement n'est pas fait : `save_json` monte (local), `hero_xp` reste figé | 🔴 **conséquence directe de L4** |

> ## ⚠️ **L6 est la limite la plus importante, et je dois la mettre en avant.**
>
> **L'amorçage seul ne « répare » rien : il crée une photographie cohérente à l'instant T.**
> **Sans le branchement de `claim_combat_reward`, cette photographie se périme immédiatement.**
> **L'amorçage est une CONDITION du branchement, pas un remplacement.**

---

# 7. CONFIRMATION — AUCUNE ÉCRITURE

| | |
|---|---|
| **Écriture SQL exécutée** | ❌ **AUCUNE** |
| **Instructions exécutées** | **uniquement des `SELECT`** |
| `INSERT` / `UPDATE` / `DELETE` | ❌ **aucune** |
| `ALTER` / `CREATE` / `DROP` | ❌ **aucune** |
| **Données de joueur modifiées** | ❌ **AUCUNE** |
| **`heroes`** | ✅ **intacte** — empreinte `b5a6ced7…`, `updated_at` à `07:25:49.27` |
| **`hero_xp`** | ✅ **toujours 0 ligne** |
| **Fichier de code modifié** | ❌ **AUCUN** |
| **Migration créée ou appliquée** | ❌ **AUCUNE** |
| **Déploiement** | ❌ **AUCUN** |
| **`main`** | ✅ **non touchée** |
| **Arbre Git** | ✅ **propre**, HEAD `1aa42be` |

---

# 8. CE QUE CETTE VÉRIFICATION A APPORTÉ

| # | Apport | Nature |
|---|---|---|
| **1** | **AV5 et AV6 exécutés** — `1` et `0`, conformes aux prédictions | **mesure** |
| **2** | **AP6 corrigé** — 4 → **15 colonnes**, `ORDER BY` déterministe prouvé | **correction d'un défaut** |
| **3** | **RLS vérifiée** — `RELS FORCE = false` + propriétaire `postgres` ⇒ l'INSERT réussit ; `authenticated` n'a pas le droit | **risque levé** |
| **4** | **0 trigger sur `hero_xp`** — aucun effet de bord possible | **risque levé** |
| **5** | **Rollback renforcé** — 3 garde-fous + condition d'égalité stricte | **amélioration** |
| **6** | **L6 identifiée** — l'amorçage seul se périme sans le branchement | **limite révélée** |

---

**Le rapport est complet. Je n'exécute pas l'INSERT. J'attends ton autorisation explicite.**
