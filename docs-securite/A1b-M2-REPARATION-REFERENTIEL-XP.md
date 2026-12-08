# MISSION 2 — Conception de la réparation du référentiel XP

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `e4bf718`
**Mode :** **LECTURE SEULE** — aucune migration créée, aucun fichier modifié, aucune écriture en base
**Contraintes respectées :** récompenses inchangées · courbe inchangée · niveaux 51-100 non activés

---

# SYNTHÈSE

| # | Constat | Conséquence |
|---|---|---|
| **1** | **Un seul point de crédit XP dans tout le client** (`App.tsx:827`) | **le branchement est simple** |
| **2** | **`claim_combat_reward` ne couvre QUE la campagne** | 🔴 **6 modes sur 7 ne peuvent pas être branclés** |
| **3** | **`hero_xp` n'a aucune colonne d'origine** | 🔴 **`0017_down` ne peut pas être exact** |
| **4** | **1 seul compte, 0 divergence, 0 donnée invalide** | ✅ **le risque de données est nul aujourd'hui** |

> ## ⚠️ **La découverte centrale : `claim_combat_reward` n'a pas été conçue pour ce jeu.**
> **Elle sert les 15 étapes de la campagne et refuse tout le reste en `UNKNOWN_STEP`.**
> **Or 6 modes sur 7 — Arène, Revanche, Trône, Boss mondial, Puits, Raid — n'ont aucun `stageId`.**

---

# 1. AMORCER `hero_xp` SANS PERTE

## 1.1 La source

`save_json` contient les valeurs réelles. Mesuré :

| `heroes.level` | `save_json.level` | `save_json.xp` | `hero_xp` |
|---|---|---|---|
| 9 | 9 | 146 | **ABSENT** |

**`save_json` est cohérent avec `heroes.level`** — les deux sont écrits par le client au même moment.

## 1.2 La requête d'amorçage

```sql
-- PROPOSITION — non créée
INSERT INTO public.hero_xp (user_id, xp, level, updated_at)
SELECT h.user_id,
       coalesce((h.save_json->>'xp')::bigint, 0),
       coalesce((h.save_json->>'level')::int, 1),
       now()
  FROM public.heroes h
 WHERE h.save_json ? 'level'
   AND (h.save_json->>'level') ~ '^[0-9]+$'
   AND (h.save_json->>'level')::int BETWEEN 1 AND 50
ON CONFLICT (user_id) DO NOTHING;
```

## 1.3 Pourquoi chaque clause

| Clause | Raison |
|---|---|
| `WHERE save_json ? 'level'` | **ne copie jamais une sauvegarde sans niveau** |
| `~ '^[0-9]+$'` | **écarte les valeurs non numériques** avant le cast (évite `22P02`) |
| `BETWEEN 1 AND 50` | **respecte `hero_xp_level_check`** — sinon la ligne serait rejetée |
| `coalesce(…, 0)` / `(…, 1)` | **défaut seulement si la clé manque** — jamais si elle existe |
| **`ON CONFLICT DO NOTHING`** | **ne remplace JAMAIS une ligne existante** |

> **La règle « ne jamais remplacer automatiquement une progression par zéro » est respectée par construction : une ligne existante n'est jamais touchée.**

## 1.4 Un cas que l'amorçage ne peut pas résoudre

**Un joueur avec `save_json.level = 9` mais `save_json.xp = 9999`** (incohérent) :

| Traitement | Résultat |
|---|---|
| Copie brute | `hero_xp.xp = 9999` — **respecte le `CHECK (xp >= 0)`** ✅ |
| Mais | **9999 > besoin du palier 9 (340)** — incohérence conservée |

> **Ce n'est pas un problème d'amorçage, c'est un problème de cohérence interne de `save_json`.**
> **Décision requise** : soit on copie tel quel (fidélité), soit on normalise (cohérence). **Je recommande la fidélité** — **on ne réécrit pas les données d'un joueur pendant un amorçage.**

**Aujourd'hui : 0 cas** (`xp_negatif = 0`, `level_hors_bornes = 0`).

---

# 2. LES COMPTES ABSENTS, INCOMPLETS OU DIVERGENTS

## 2.1 La requête de diagnostic

```sql
-- PROPOSITION — non créée ; à exécuter en lecture
select
  count(*)                                                        as total,
  count(*) filter (where not (h.save_json ? 'level')
                      or not (h.save_json ? 'xp'))                as incomplets,
  count(*) filter (where (h.save_json->>'level') !~ '^[0-9]+$')   as level_non_numerique,
  count(*) filter (where coalesce((h.save_json->>'level')::int,0)
                      not between 1 and 50)                       as level_hors_bornes,
  count(*) filter (where coalesce((h.save_json->>'xp')::int,-1) < 0) as xp_negatif,
  count(*) filter (where x.user_id is null)                       as absents_de_hero_xp,
  count(*) filter (where x.user_id is not null
                      and (x.level is distinct from (h.save_json->>'level')::int
                        or x.xp   is distinct from (h.save_json->>'xp')::bigint))
                                                                  as divergents
  from public.heroes h
  left join public.hero_xp x on x.user_id = h.user_id;
```

## 2.2 Le résultat — **mesuré**

| Indicateur | Valeur |
|---|---|
| `total` | **1** |
| `incomplets` | **0** |
| `level_non_numerique` | **0** |
| `level_hors_bornes` | **0** |
| `xp_negatif` | **0** |
| **`absents_de_hero_xp`** | **1** ← le seul cas |
| `divergents` | **0** (aucune ligne à comparer) |

**Il n'y a qu'un seul compte : le compte de test/admin (T1c).** Le seul cas est **« absent »**, pas « incohérent ».

> **Cette requête doit renvoyer `absents = 0` après l'amorçage. C'est le critère d'acceptation n°1.**

## 2.3 La classification des cas

| Cas | Traitement | Aujourd'hui |
|---|---|---|
| **Absent** (pas de ligne `hero_xp`) | **amorcer** | **1 cas** |
| **Incomplet** (`save_json` sans `level` ou `xp`) | **ne pas amorcer** — journaliser | 0 |
| **Non numérique** | **ne pas amorcer** — journaliser | 0 |
| **Hors bornes** (level ∉ [1,50], xp < 0) | **ne pas amorcer** — journaliser | 0 |
| **Divergent** (ligne existe, valeurs ≠) | **NE PAS toucher** — arbitrage manuel | 0 |

> **Le cas « divergent » est le plus dangereux : il ne faut surtout pas écraser `hero_xp` par `save_json`** — on ne sait pas lequel est juste.
> **Aujourd'hui il n'y en a aucun. C'est ce qui rend l'amorçage sans risque.**

---

# 3. BRANCHER `claim_combat_reward` SANS RÉGRESSION

## 3.1 La découverte bloquante

```sql
-- 0009:705-708
SELECT * INTO v_stage FROM public.campaign_stages WHERE stage_id = p_stage_id;
IF v_stage.stage_id IS NULL THEN
  RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_STEP');
END IF;
```

| Élément | Mesure |
|---|---|
| `campaign_stages` | **15 lignes** — `c1_s1` … `c5_s3` |
| `stageId` fourni par le client | **seulement en mode campagne** (`App.tsx:463`) |
| Modes **sans** `stageId` | **Arène, Revanche, Trône, Boss mondial, Puits, Raid** |

**Vérifié mode par mode :**

| Ligne | Mode | `stageId` ? |
|---|---|---|
| `:460` | campaign | ✅ `stageId: stage.id` |
| `:493` | arena | ❌ |
| `:532` | revenge | ❌ |
| `:588` | throne | ❌ |
| `:643` | worldboss | ❌ |
| `:690` | pit | ❌ |
| `:738` | raid | ❌ |

> ## 🔴 **Brancher tel quel : 6 modes sur 7 retourneraient `UNKNOWN_STEP` — ni XP, ni argent, ni or.**
> **Ce serait une régression majeure, exactement ce que la contrainte interdit.**

## 3.2 Les deux régressions à éviter

| # | Régression | Cause |
|---|---|---|
| **R-A** | **Perte de la totalité des gains hors campagne** | `UNKNOWN_STEP` = rejet total |
| **R-B** | **`save_json.xp` écrasé par `v_pool`** | `0009:737` part de `hero_xp`, vide |

## 3.3 La conception — brancher la campagne d'abord

**Option 1 — Brancher uniquement la campagne (recommandée)**

| Étape | Action |
|---|---|
| 1 | Amorcer `hero_xp` (§1) |
| 2 | Brancher `claim_combat_reward` **pour `mode === 'campaign'` seulement** |
| 3 | Les 6 autres modes **continuent** de créditer en local |
| 4 | Le jour où les modes répétables passent serveur : nouvelle fonction |

**Justification chiffrée :** la campagne représente **23 850 XP** sur les **93 020** du parcours complet — **25,6 %**. C'est le **plus gros bloc unique**, et c'est le seul que le serveur sait calculer aujourd'hui.

**Option 2 — Créer un chemin pour les modes répétables (hors périmètre)**

Nécessiterait une table `combat_modes` avec les récompenses par mode, **que le client ne pourrait pas falsifier**. **Ce n'est pas cette mission.** **Je le signale comme prérequis futur.**

## 3.4 La garde qui empêche R-B

**`claim_combat_reward` doit lire `save_json` avant de l'écraser :**

```sql
-- PROPOSITION — non créée
-- Remplace 0009:730-737
SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;

INSERT INTO public.hero_xp (user_id, xp, level)
SELECT me,
       coalesce((v_save->>'xp')::bigint, 0),      -- ← depuis save_json
       coalesce((v_save->>'level')::int, 1)
ON CONFLICT (user_id) DO NOTHING;
```

> **Sans cette garde, un joueur absent de `hero_xp` repart de `(0, 1)` → niveau 9 → niveau 4.**
> **Avec l'amorçage seul (§1), le risque est couvert une fois — mais il revient pour tout nouveau joueur.**
> **La garde est donc indispensable, même avec l'amorçage.**

## 3.5 Le point de branchement côté client

**`App.tsx:827` est le SEUL endroit où l'XP est créditée** — mesuré :

```
grep applyXpGain  →  progression.ts:104 (définition)
                     App.tsx:16      (import)
                     App.tsx:827     (SEUL appel)
```

**Et les seules écritures d'état :**

```
App.tsx:838   next.level = progressed.level;
App.tsx:839   next.xp    = progressed.xp;
```

> **Le branchement tient en un seul point.** C'est une excellente nouvelle — **et cela ne s'appliquait qu'à la campagne de toute façon.**

---

# 4. LES APPELS CLIENTS QUI CRÉDITENT L'XP

## 4.1 Inventaire exhaustif — **mesuré**

| # | Emplacement | Rôle | Crédite l'XP ? |
|---|---|---|---|
| **1** | **`App.tsx:827`** | `applyXpGain(prev.level, prev.xp, combatCtx.rewards.xp)` | ✅ **LE SEUL** |
| 2 | `progression.ts:104` | définition | — |
| 3 | `App.tsx:16` | import | — |
| 4 | `TopStatusBar.tsx:173` | **lecture** pour l'affichage | ❌ lit |
| 5 | `App.tsx:838-839` | écriture de `next.level` / `next.xp` | ✅ **conséquence de 1** |

> **Un seul point de crédit. Aucun second chemin. Aucun code mort qui crédite.**

## 4.2 Ce que cela implique

| Conséquence | |
|---|---|
| **Le branchement est localisé** | un seul `if (mode === 'campaign')` |
| **Aucun risque de double crédit local** | il n'y a qu'un appel |
| **La régression est détectable** | si `applyXpGain` n'est plus appelé pour la campagne, l'XP ne monte plus |

---

# 5. LES CHEMINS DE SYNCHRONISATION SUSCEPTIBLES D'ÉCRASER

## 5.1 Inventaire — **mesuré**

| # | Chemin | Fichier:ligne | Écrit | Déclencheur |
|---|---|---|---|---|
| **1** | **`syncHeroToCloud`** | `supabaseCloud.ts:66` | **`save_json: state`** (:82) + **`level: state.level`** (:75) | `App.tsx:938`, `CloudAccountModal.tsx:98`, `:122` |
| **2** | **`pushCloudSave`** | `cloudSaveService.ts:187` | **`save_json: save`** (:203) + **`level: save.level`** (:196) | `useCloudSave.ts:88, :164, :190, :213` |

**Les lectures (`supabaseCloud.ts:99`, `cloudSaveService.ts:139`) ne sont pas des risques.**

## 5.2 Les déclencheurs — détaillés

| Chemin | Déclencheur | Fréquence |
|---|---|---|
| `syncHeroToCloud` | **victoire de combat** (`App.tsx:938`) | **à chaque combat** |
| | connexion (`CloudAccountModal.tsx:98`) | à la connexion |
| | bouton manuel (`:122`) | manuel |
| `pushCloudSave` | hydratation, conflit (`useCloudSave.ts:88`) | démarrage |
| | **autosave** (`:164`, `AUTOSAVE_DELAY_MS = 4000`) | **toutes les 4 s après changement** |
| | `syncNow` (`:190`) | manuel |
| | `importSave` (`:213`) | import |

## 5.3 Pourquoi ces chemins écrasent le serveur

**Les deux envoient `save_json` **entier** — les 62 clés.**

```
1. serveur : claim_combat_reward écrit save_json.xp = v_pool
2. client  : autosave 4 s plus tard → save_json = état local
3.           ↑ l'état local ne contient PAS l'écriture serveur
4.           ⇒ l'écriture serveur est ANNULÉE
```

> **Tant que ces deux chemins existent, toute correction serveur est défaite en moins de 4 secondes.**

## 5.4 Le chemin qui contourne même la garde

**`App.tsx:938`** est **à l'intérieur** du `setState` ouvert **ligne 773** :

```ts
setState((prev) => {          // 773
  ...
  syncHeroToCloud(next, …).catch(() => {});   // 938
  return next;                                 // 940
});                                            // 941
```

**Sous `StrictMode` (`main.tsx:11`), React rejoue l'updater → 2 `upsert` par victoire.**

> **Un effet de bord dans un updater : c'est un défaut indépendant, et il doit être corrigé avant tout branchement.**

## 5.5 L'ordre de correction — contrainte

> **On ne peut pas brancher `claim_combat_reward` avant d'avoir réduit ces deux chemins**, sinon le serveur écrit et le client efface aussitôt. **Le branchement serait sans effet observable — et donc non testable.**

**Ce n'est pas bloquant au sens strict** (le système ne casse pas), **mais c'est bloquant pour la validation** : aucun test ne pourrait prouver que le branchement fonctionne.

---

# 6. LA MIGRATION — RÉVERSIBLE AUTANT QUE POSSIBLE

## 6.1 La proposition

| # | Nom | Contenu | Réversible ? |
|---|---|---|---|
| **1** | `0016_hero_xp_backfill.sql` | amorçage + requête de contrôle | ⚠️ **voir §6.3** |
| **2** | `0017_combat_reward_guard.sql` | garde : lire `save_json` | ✅ **oui** — `CREATE OR REPLACE` |

**Aucune n'est créée.**

## 6.2 Le contenu de `0016`

```sql
-- PROPOSITION — non créée
BEGIN;

-- Table de journal : rend le rollback exact possible.
CREATE TABLE IF NOT EXISTS public.hero_xp_backfill_log (
  user_id     uuid        NOT NULL,
  backfilled_at timestamptz NOT NULL DEFAULT now(),
  src_level   int         NOT NULL,
  src_xp      bigint      NOT NULL,
  PRIMARY KEY (user_id, backfilled_at)
);

WITH candidats AS (
  SELECT h.user_id,
         (h.save_json->>'xp')::bigint    AS xp,
         (h.save_json->>'level')::int    AS level
    FROM public.heroes h
   WHERE h.save_json ? 'level'
     AND h.save_json ? 'xp'
     AND (h.save_json->>'level') ~ '^[0-9]+$'
     AND (h.save_json->>'xp')    ~ '^[0-9]+$'
     AND (h.save_json->>'level')::int BETWEEN 1 AND 50
     AND (h.save_json->>'xp')::bigint >= 0
     AND NOT EXISTS (SELECT 1 FROM public.hero_xp x WHERE x.user_id = h.user_id)
),
inseres AS (
  INSERT INTO public.hero_xp (user_id, xp, level, updated_at)
  SELECT user_id, xp, level, now() FROM candidats
  ON CONFLICT (user_id) DO NOTHING
  RETURNING user_id
)
INSERT INTO public.hero_xp_backfill_log (user_id, src_level, src_xp)
SELECT c.user_id, c.level, c.xp
  FROM candidats c
  JOIN inseres i ON i.user_id = c.user_id;

COMMIT;
```

**Les trois propriétés :**

| Propriété | Mécanisme |
|---|---|
| **Ni écrasement ni zéro** | `NOT EXISTS` + `ON CONFLICT DO NOTHING` |
| **Aucune donnée invalide** | 6 filtres avant le cast |
| **Rollback exact** | **journal des lignes réellement créées** |

## 6.3 🔴 Le problème de réversibilité — et sa solution

**`hero_xp` n'a AUCUNE colonne d'origine.** Structure mesurée : `user_id, xp, level, updated_at`.

> **Sans journal, `DELETE FROM hero_xp` supprimerait aussi d'éventuelles lignes légitimes** créées par `claim_combat_reward`.

**Avec `hero_xp_backfill_log` :**

```sql
-- 0016_down — PROPOSITION, non créée
DELETE FROM public.hero_xp x
 USING public.hero_xp_backfill_log l
 WHERE l.user_id = x.user_id;        -- ne supprime QUE les lignes amorcées

DROP TABLE IF EXISTS public.hero_xp_backfill_log;
```

**Limite honnête :** si un joueur a **gagné de l'XP entre l'amorçage et le rollback**, la ligne `hero_xp` a été mise à jour — **`0016_down` la supprimerait quand même.**

| Situation | `0016_down` exact ? |
|---|---|
| Rollback **immédiat**, aucun combat | ✅ **exact** |
| Rollback après des combats | ⚠️ **supprime les gains** |

> **Le journal rend `0016_down` exact seulement avant toute activité. C'est une limite réelle, pas une approximation.**

**Alternative : ne pas fournir de `_down`** et documenter que **`hero_xp` est reconstructible depuis `save_json` à tout moment** — ce qui est vrai. **C'est peut-être plus honnête que de promettre une réversibilité partielle.**

## 6.4 Le contenu de `0017`

```sql
-- PROPOSITION — non créée. Remplace 0009:730-737 dans claim_combat_reward.
SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;

INSERT INTO public.hero_xp (user_id, xp, level)
SELECT me,
       coalesce((v_save->>'xp')::bigint, 0),
       coalesce((v_save->>'level')::int, 1)
ON CONFLICT (user_id) DO NOTHING;
```

**`_down` : `CREATE OR REPLACE` de la version `0009`.** **Réversible sans perte.**

> ⚠️ **Cette migration modifie une fonction de COMBAT.** Elle est donc **hors du périmètre « ne pas toucher aux combats »** au sens strict — **c'est une modification de `claim_combat_reward`, pas de la logique de combat du client.** **Je le signale explicitement : elle exige ton accord séparé.**

---

# 7. TESTS AVANT ET APRÈS MIGRATION

## 7.1 AVANT — état de référence (lecture seule)

| # | Test | Attendu | Mesuré |
|---|---|---|---|
| **A1** | `select count(*) from hero_xp` | **0** | ✅ **0** |
| **A2** | `save_json` = 9 / 146 | conforme | ✅ **9 / 146** |
| **A3** | requête de diagnostic §2.1 | `absents = 1`, `divergents = 0` | ✅ **mesuré** |
| **A4** | `heroes.level` = `save_json.level` | cohérents | ✅ **9 = 9** |
| **A5** | empreinte `md5` de `heroes` | à relever | ⬜ à exécuter |

**A5 est indispensable** : c'est la preuve que `0016` ne touche **pas** `heroes`.

## 7.2 APRÈS `0016` — critères d'acceptation

| # | Test | Attendu |
|---|---|---|
| **B1** | `select level, xp from hero_xp` | **9, 146** |
| **B2** | requête de diagnostic | **`absents = 0`**, `divergents = 0` |
| **B3** | `hero_xp_backfill_log` | **1 ligne** |
| **B4** | **empreinte `md5` de `heroes`** | **identique à A5** |
| **B5** | rejouer `0016` | **idempotent** — 0 ligne insérée |
| **B6** | `0016_down` en `BEGIN/ROLLBACK` | `hero_xp` revient à **0** |

## 7.3 APRÈS `0017` — non-régression

| # | Test | Attendu |
|---|---|---|
| **C1** | joueur **absent** de `hero_xp`, `save_json` = 9/146, combat de campagne | `hero_xp` créé à **9/146**, puis +gain — **jamais niveau 4** |
| **C2** | même `p_combat_id` rejoué | **`ALREADY_CLAIMED`** |
| **C3** | mode **arène** (sans `stageId`) | **`UNKNOWN_STEP`** — comportement attendu, **gain local conservé** |
| **C4** | niveau avant / après un combat de campagne | **ne baisse jamais** |
| **C5** | `sell_items` ‖ `claim_combat_reward` × 50 | **`deadlocks = 0`** |

**C3 est essentiel** : il documente que **6 modes sur 7 restent locaux** — ce n'est **pas** une régression, c'est **la portée réelle du branchement**.

## 7.4 Tests de build

| # | Test | Attendu |
|---|---|---|
| **D1** | `npx tsc -b` | **0 erreur** |
| **D2** | `npm run build` | succès |
| **D3** | 23 tests existants | **23/23** |

---

# 8. RISQUES

| # | Risque | Gravité | Mitigation |
|---|---|---|---|
| **R1** | **6 modes sur 7 non couverts par le serveur** | 🔴 | **brancher la campagne seule (Option 1)** |
| **R2** | `UNKNOWN_STEP` si on branche trop large | 🔴 | **`if (mode === 'campaign')`** |
| **R3** | `0017_down` supprime des gains si rollback tardif | 🟠 | **journal + documentation** |
| **R4** | `syncHeroToCloud`/`pushCloudSave` effacent l'écriture serveur | 🔴 | **à traiter avant validation** |
| **R5** | Double `upsert` sous `StrictMode` | 🟠 | sortir l'appel de l'updater |
| **R6** | `save_json` incohérent (xp > seuil) | 🟢 | 0 cas mesuré — fidélité recommandée |
| **R7** | Divergence `hero_xp` / `save_json` après branchement | 🟠 | **requête de diagnostic en surveillance** |
| **R8** | `0017` modifie une fonction de combat | 🟠 | **accord séparé requis** |

---

# 9. ORDRE D'EXÉCUTION PROPOSÉ

| # | Étape | Prérequis |
|---|---|---|
| **0** | Relever l'empreinte `md5` de `heroes` (A5) | — |
| **1** | **`0016`** — amorçage + journal | accord |
| **2** | Vérifier B1-B6 | `0016` |
| **3** | **`0017`** — garde dans `claim_combat_reward` | accord séparé (combat) |
| **4** | Vérifier C1-C2 | `0017` |
| **5** | **Brancher la campagne côté client** | `0017` **et** réduction des chemins d'écrasement |
| **6** | Vérifier C3-C5 | étape 5 |

> **L'étape 5 sans l'étape « réduction des chemins d'écrasement » rendrait le branchement non testable** (§5.5).

---

# 10. CE QUI EST HORS PÉRIMÈTRE

| Élément | Raison |
|---|---|
| Courbe XP | **interdit** — inchangée |
| Niveaux 51-100 | **interdit** — non activés |
| Récompenses | **interdit** — inchangées |
| Modes répétables côté serveur | **nécessite une table `combat_modes`** — chantier futur |
| `syncHeroToCloud`, `push_profile` | identifiés, **non modifiés** ici |

---

## Confirmations

| | |
|---|---|
| Mode | **LECTURE SEULE** |
| Migrations créées | ❌ **aucune** |
| Fichiers modifiés | ❌ **aucun** |
| Écriture en base | ❌ **aucune** — uniquement des `select` |
| Récompenses | ✅ **inchangées** |
| Courbe | ✅ **inchangée** |
| Niveaux 51-100 | ✅ **non activés** |
| Arbre | ✅ propre, HEAD `e4bf718` |

**Mesuré** : 1 seul point de crédit XP, 6 modes sans `stageId`, 2 chemins d'écriture + leurs 7 déclencheurs, diagnostic des 1 compte (0 divergence, 0 invalide), absence de colonne d'origine dans `hero_xp`, `UNKNOWN_STEP` à `0009:707`.

**Déduit** : l'échec du branchement global, l'insuffisance de `0016_down`.

**Non exécuté** : A5, B1-B6, C1-C5, D1-D3.

---

**J'attends ton autorisation explicite. Aucune implémentation n'a été commencée.**
