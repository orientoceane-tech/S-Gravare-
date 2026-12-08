# Réconciliation et audit XP — plafond 100

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `c118dee`
**Mode :** **LECTURE SEULE ABSOLUE** — aucun fichier modifié, aucune migration, aucun SQL d'écriture, aucun déploiement

---

# 0. SUR LES 100 VALEURS — constat précis

Tu indiques qu'elles ont été définies dans la conversation de conception. **Elles ne sont accessibles ni dans l'espace de travail, ni dans la mémoire de cette session.**

**Ce que contient ma mémoire de session, vérifié :**

| Élément | Contenu |
|---|---|
| Courbe actuelle | `round(20 × L^1.29) × late(L≥30)` — **50 paliers, total 93 020** |
| Courbe que **j'ai proposée** | `round(205.72577 × L^1.2)` — **49 paliers, total 500 000** |
| **100 valeurs** | ❌ **aucune trace** |

**Selon les instructions de cette session, une mémoire condensée n'est pas la conversation d'origine.** Je ne peux donc pas affirmer qu'elles y étaient. **Je ne les inventerai pas** — §1, §2 et §3 restent bloqués.

**En revanche, les points 4 à 8 ne dépendent pas des valeurs.** Ils représentent l'essentiel du travail technique et je les traite intégralement ci-dessous.

**Note utile** : la courbe `round(205.72577 × L^1.2)` que j'ai proposée **s'étend naturellement au-delà de 50** — rien dans sa formule ne l'arrête. **Si c'est elle que tu as validée, il suffit d'appliquer la même formule aux paliers 50 à 99.** Le total changerait évidemment.

---

# 4. LE PLAFOND TECHNIQUE DE 100

**Confirmé : le plafond futur de 100 exige de lever quatre verrous, dont un en base.**

| # | Verrou | Nature | Gravité |
|---|---|---|---|
| **1** | **`hero_xp_level_check` = `CHECK (level <= 50)`** | **contrainte PostgreSQL** | 🔴 **bloquant absolu** |
| **2** | `progression.ts:113` — `while (lvl < MAX_HERO_LEVEL)` | algorithme client | 🔴 |
| **3** | `0009:740` — `WHILE v_lvl < 50 LOOP` | algorithme serveur | 🔴 |
| **4** | `progression.ts:8` — `MAX_HERO_LEVEL = 50` | constante partagée | 🟠 |

---

# 5. LE PLAFOND ACTIF DE 50 — inventaire exhaustif

## 5.1 Les 3 seuls endroits qui **appliquent réellement** le plafond

| # | Fichier:ligne | Code | Effet |
|---|---|---|---|
| **1** | **`progression.ts:113`** | `while (lvl < MAX_HERO_LEVEL)` | **arrête la montée** |
| **2** | **`0009:740`** | `WHILE v_lvl < 50 LOOP` | **arrête la montée (serveur)** |
| **3** | **`hero_xp_level_check`** | `CHECK (level <= 50)` | **rejette en base** |

> **Ce sont les trois verrous réels. Les autres sont de l'affichage.**

## 5.2 Les endroits où `MAX_HERO_LEVEL` est **utilisé** (11 occurrences)

| Fichier:ligne | Usage | Conséquence si on passe à 100 |
|---|---|---|
| `progression.ts:8` | **définition** | la constante |
| `progression.ts:38` | `refineCapForLevel` — `Math.min(MAX_HERO_LEVEL, …)` | **voir §5.3 — bug latent** |
| `progression.ts:83` | `if (level >= MAX_HERO_LEVEL) return 0` | la courbe s'arrête |
| `progression.ts:91` | `isMaxHeroLevel` | test |
| `progression.ts:97` | `totalXpToReach` — borne | ⚠️ **tronquerait le total** |
| `progression.ts:113` | **boucle de montée** | 🔴 **le verrou** |
| `progression.ts:122` | `xpPool = 0` au plafond | perte d'excédent |
| `progression.ts:124` | `capped` | indicateur |
| `TopStatusBar.tsx:172` | `atMaxLevel` | affichage |
| `TopStatusBar.tsx:385`, `:388`, `:612` | libellés | affichage |
| `App.tsx:834`, `:835` | toast « Niveau 50 atteint » | **message devenu faux** |

## 5.3 ⚠️ Un défaut latent que le passage à 100 révèle

```ts
// progression.ts:36-41
export function refineCapForLevel(heroLevel: number): number {
  const lvl = Math.max(1, Math.min(MAX_HERO_LEVEL, Math.floor(heroLevel || 1)));
  const fromLevel = 1 + Math.floor((lvl - 1) / 5);
  return Math.max(1, Math.min(CAPS.refine, fromLevel));
}
```

**Aujourd'hui** — `MAX_HERO_LEVEL = 50` :

| Niveau | Raffinage max |
|---|---|
| 1 | 1 |
| 10 | 2 |
| 30 | 6 |
| **49** | **10** |
| 50 | 10 |

**Le plafond de raffinage 10 est atteint au niveau 46** (`1 + floor(45/5) = 10`). **`MAX_HERO_LEVEL` n'y joue aucun rôle utile** — il ne fait que **borner inutilement**.

**Après passage à 100** — si `MAX_HERO_LEVEL = 100` :

```
niveau 51  → 1 + floor(50/5) = 11  →  Math.min(CAPS.refine=10, 11) = 10
niveau 100 → 1 + floor(99/5) = 20  →  Math.min(10, 20) = 10
```

> ✅ **Aucune régression** : `CAPS.refine = 10` borne correctement.
> **Mais `MAX_HERO_LEVEL` devient un clamp inutile dans cette fonction** — il masque la vraie borne (`CAPS.refine`). **À nettoyer, pas à corriger en urgence.**

## 5.4 Deux endroits où le plafond est écrit **en dur en commentaire** — devenus faux

| Fichier:ligne | Texte |
|---|---|
| `progression.ts:77` | « Courbe calibrée pour un plafond au niveau **50** » |
| `progression.ts:79` | « Total cumulé pour atteindre le niveau **50** : ~93 000 XP » |
| `progression.ts:32` | « niveau **50** → +10 (plafond absolu) » |
| `App.tsx:826` | « plafonné au niveau **50** par progression.ts » |

> **Un commentaire faux est pire qu'absent** : il induit en erreur le prochain lecteur. **À mettre à jour avec le changement.**

---

# 6. LES MIGRATIONS NÉCESSAIRES POUR 51 → 100

## 6.1 Ce qui doit changer — **quatre chantiers**

| # | Chantier | Nature | Réversible ? |
|---|---|---|---|
| **1** | **`hero_xp_level_check` : 50 → 100** | `ALTER TABLE` | ✅ **oui** (si aucune ligne > 50) |
| **2** | **`xp_for_next_level`** : `IF p_level >= 50` → `>= 100` | `CREATE OR REPLACE` | ✅ |
| **3** | **La courbe elle-même** : 49 → 99 paliers | `CREATE OR REPLACE` | ✅ |
| **4** | **`claim_combat_reward`** : `WHILE v_lvl < 50` → `< 100` | `CREATE OR REPLACE` | ✅ |

## 6.2 La migration de contrainte — **la seule délicate**

```sql
-- PROPOSITION — non créée
ALTER TABLE public.hero_xp DROP CONSTRAINT hero_xp_level_check;
ALTER TABLE public.hero_xp
  ADD CONSTRAINT hero_xp_level_check CHECK (level >= 1 AND level <= 100);
```

**Analyse de réversibilité :**

| Direction | Condition | Risque |
|---|---|---|
| **50 → 100** (montée) | ✅ **toujours sûre** — élargit le domaine | aucun |
| **100 → 50** (retour) | ⚠️ **échoue si une ligne a `level > 50`** | 🔴 **bloquant** |

> **`0018_down` (rollback) sera impossible dès qu'un joueur aura dépassé le niveau 50.**
> **Ce n'est pas un détail : c'est ce qui rend le passage à 100 irréversible en pratique.**

**Mitigation** : avant tout retour arrière, `UPDATE hero_xp SET level = 50 WHERE level > 50` — **ce qui détruit la progression.** Il faut donc **décider que le passage à 100 est définitif**, ou prévoir un `CHECK (level <= 100)` conservé même en rollback.

## 6.3 L'ordre

```
1. ALTER TABLE hero_xp  : CHECK <= 100          [base]
2. xp_for_next_level    : seuil 50 → 100        [serveur]
3. claim_combat_reward  : WHILE < 100           [serveur]
4. progression.ts       : MAX_HERO_LEVEL = 100  [client]
5. Courbe 99 paliers    : serveur ET client, ENSEMBLE
```

> **Les étapes 2, 3 et 4 doivent être dans la même fenêtre de déploiement.** Un client à 100 avec un serveur à 50 (ou l'inverse) **produit des niveaux divergents entre `save_json` et `hero_xp`** — exactement le défaut D9 déjà documenté.

## 6.4 Ce qui ne doit PAS changer

| Élément | Pourquoi |
|---|---|
| `CAPS.refine = 10` | borne déjà correctement (§5.3) |
| `CAPS.training = 50`, `mercenaryLevel = 50` | **plafonds indépendants du niveau du héros** — à ne pas confondre |
| `heroes.level` (colonne) | **aucune contrainte** — accepte déjà 51+ |

> ⚠️ **`CAPS.mercenaryLevel = 50` et `CAPS.training = 50` ne doivent pas être touchés.** Ce sont des plafonds de progression **de mercenaire et d'entraînement**, pas du héros. **Une recherche naïve de « 50 » les casserait.**

---

# 7. CONSÉQUENCES SUR LES SAUVEGARDES

## 7.1 Le chargement d'une sauvegarde ne clampe **pas** le niveau

**Vérifié** : `upgradeLegacySave` (`statsAndCombat.ts:576`) et `loadSaveFromStorage` (`:644`) **ne touchent pas à `state.level`**. Le seul clamp trouvé est `clampedBuildingLevel` (`:214`) — qui concerne **les bâtiments de la Citadelle**, pas le héros.

> **Conséquence favorable** : une sauvegarde à `level: 75` **serait chargée telle quelle**. Aucune migration de sauvegarde n'est nécessaire côté client.

> **Conséquence défavorable** : **rien ne valide ce niveau.** Un `save_json` forgé à `level: 9999` serait accepté. C'est le défaut déjà documenté (client = autorité).

## 7.2 La base accepterait déjà un `save_json.level` à 100

| Emplacement | Contrainte |
|---|---|
| **`heroes.save_json`** | **aucune** — `jsonb`, pas de `CHECK` sur `level` |
| **`heroes.level`** (colonne) | **aucune** |
| **`hero_xp.level`** | 🔴 **`CHECK <= 50`** |

> **Le paradoxe : le référentiel le moins fiable (`save_json`, côté client) accepte déjà 100, tandis que le référentiel censé faire autorité (`hero_xp`) le refuse.**

## 7.3 La vue `hero_public` ne filtre pas le niveau

**Mesuré** : `SELECT user_id, hero_name, clan_tag, lineage, class_id, gender, level, honor, power, atk, max_hp, def, crit, updated_at FROM heroes` — **aucun `WHERE`**.

> **`hero_public` exposera un niveau 75 à `anon` sans difficulté.** Aucun changement requis, **mais aussi aucun garde-fou.**

## 7.4 Les trois référentiels après passage à 100

| Référentiel | Accepte 100 ? | Écrit par | Cohérence |
|---|---|---|---|
| `save_json.level` | ✅ oui (aucune contrainte) | **client** | 🔴 non contrôlé |
| `heroes.level` | ✅ oui (aucune contrainte) | **client** | 🔴 non contrôlé |
| **`hero_xp.level`** | ❌ **non** (`CHECK <= 50`) | serveur | **à lever** |

> **Après la migration, les trois accepteront 100 — mais toujours sans mécanisme de cohérence.** **Le trigger `guard_hero` (déjà proposé) reste nécessaire, et doit être écrit avec `<= 100`.**

## 7.5 Client et serveur — les deux boucles

| Client — `progression.ts:104-125` | Serveur — `0009:739-749` |
|---|---|
| `while (lvl < MAX_HERO_LEVEL)` | `WHILE v_lvl < 50 LOOP` |
| `xpPool -= need; lvl += 1` | `v_pool := v_pool - v_need; v_lvl := v_lvl + 1` |
| `if (lvl >= MAX_HERO_LEVEL) xpPool = 0` | `IF v_lvl >= 50 THEN v_pool := 0` |

**Algorithmes identiques. Seuils différents après modification partielle = divergence garantie.**

---

# 8. RÉCAPITULATIF DES RISQUES

| # | Risque | Gravité |
|---|---|---|
| **R54** | **Les 100 valeurs sont inaccessibles** — §1-§3 bloqués | 🔴 |
| **R55** | **`CHECK <= 50` en base** — verrou absolu | 🔴 |
| **R56** | **Passage à 100 irréversible** dès qu'un joueur dépasse 50 | 🔴 |
| **R57** | Seuils client/serveur à changer **ensemble** | 🔴 |
| **R58** | `App.tsx:834-835` — toast « Niveau 50 atteint » devenu faux | 🟠 |
| **R59** | 4 commentaires devenus faux (`progression.ts:32,77,79`, `App.tsx:826`) | 🟠 |
| **R60** | `MAX_HERO_LEVEL` inutile dans `refineCapForLevel` | 🟢 |
| **R61** | **Confusion possible avec `CAPS.training = 50` et `mercenaryLevel = 50`** | 🟠 **ne pas les toucher** |
| **R62** | `save_json.level` accepte 100 **sans validation** | 🔴 préexistant |
| **R63** | `hero_public` expose le niveau sans filtre | 🟢 |

---

# 9. TESTS NÉCESSAIRES

| # | Test | Attendu | Statut |
|---|---|---|---|
| **T1** | `hero_xp` accepte `level = 51` | ✅ après migration | ⬜ **échoue aujourd'hui — mesuré** |
| **T2** | `hero_xp` accepte `level = 100` | ✅ | ⬜ |
| **T3** | `hero_xp` refuse `level = 101` | ✅ `23514` | ⬜ |
| **T4** | montée 50 → 51 client **et** serveur | même niveau | ⬜ |
| **T5** | `xp_for_next_level(99)` | valeur de la table validée | ⬜ **bloqué (100 valeurs)** |
| **T6** | total 1 → 100 | conforme à la table | ⬜ **bloqué** |
| **T7** | `refineCapForLevel(100)` | **10** (inchangé) | ⬜ |
| **T8** | `CAPS.training` et `mercenaryLevel` | **50, inchangés** | ⬜ |
| **T9** | sauvegarde `level: 75` | chargée sans erreur | ⬜ |
| **T10** | rollback 100 → 50 avec une ligne à 75 | **échoue** (attendu) | ⬜ |
| **T11** | client à 100, serveur à 50 | **divergence détectée** | ⬜ |
| **T12** | `hero_public` avec niveau 75 | exposé | ⬜ |

---

# 10. CONCLUSION

> ## 🔴 **Points 1, 2, 3 bloqués — les 100 valeurs ne sont pas accessibles**
> ## ✅ **Points 4 à 8 traités intégralement**

**Ce que la mission a établi :**

| Fait | Preuve |
|---|---|
| **Le plafond 50 est verrouillé en base** | `CHECK (level >= 1 AND level <= 50)` |
| **3 verrous réels** seulement (2 boucles + 1 contrainte) | inventaire §5.1 |
| **11 usages annexes** de `MAX_HERO_LEVEL` | §5.2 |
| **`refineCapForLevel` n'a pas besoin de changer** | `CAPS.refine = 10` borne déjà |
| **Les sauvegardes ne sont pas clampées** | `upgradeLegacySave` ne touche pas `level` |
| **`hero_public` expose le niveau sans filtre** | `pg_get_viewdef` |
| **Le passage à 100 est irréversible** | contrainte de retour arrière |

**Ce qu'il me faut pour finir** : les 100 valeurs, et la précision **paliers ou cumuls**.

**Alternative que je peux traiter immédiatement** : si tu me confirmes que la courbe validée est **`round(205.72577 × L^1.2)`** (celle que j'ai proposée), je peux **calculer les paliers 50 à 99 et le total 1 → 100** — cette formule s'étend sans modification. **Dis-le-moi et je le produis en lecture seule.**

---

## Confirmations

| | |
|---|---|
| Mode | **LECTURE SEULE ABSOLUE** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée ou appliquée | ❌ **aucune** |
| SQL d'écriture | ❌ **aucun** — uniquement des `select` |
| Déploiement | ❌ **aucun** |
| `main`, combats, quêtes, inventaires, soldes | ✅ **intacts** |
| Arbre | ✅ propre, HEAD `c118dee` |

**Mesuré** : contrainte `CHECK <= 50` en base, 11 usages de `MAX_HERO_LEVEL`, `refineCapForLevel` sur 10 niveaux, `hero_public` sans filtre, absence de clamp de `level` au chargement, absence des 100 valeurs (5 vérifications).

**Non réalisable** : §1, §2, §3 — **je ne les inventerai pas.**

---

**J'attends les 100 valeurs — ou ta confirmation de la formule. Aucune implémentation n'a été commencée.**
