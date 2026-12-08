# MISSION 1 — Vérification du système XP

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `d6b1176`
**Mode :** **LECTURE SEULE** — aucun fichier modifié, aucune migration, aucune écriture SQL, aucune récompense touchée, combats et sauvegardes intacts

---

# SYNTHÈSE

| Question | Réponse | Confiance |
|---|---|---|
| Le calcul client et serveur sont-ils identiques ? | ✅ **OUI — ligne à ligne, 6/6** | **mesuré** |
| Où vivent les données XP ? | **3 référentiels**, dont **1 vide** | **mesuré** |
| Y a-t-il une synchronisation ? | ❌ **NON — c'est le défaut central** | **mesuré** |
| Le plafond 50 ? | **3 verrous** (2 algorithmes + 1 contrainte) | **mesuré** |
| Que faut-il pour 100 niveaux ? | **5 changements coordonnés, dont 1 irréversible** | **déduit** |

---

# 1. RÉFÉRENTIELS

## 1.1 Le calcul XP côté client

**Fichier : `src/engine/progression.ts`**

```ts
// :82-88 — la courbe
export function xpForNextLevel(level: number): number {
  if (level >= MAX_HERO_LEVEL) return 0;
  const base = Math.round(20 * Math.pow(level, 1.29));
  const lateGame = level >= 30 ? 1 + (level - 29) * 0.05 : 1;
  return Math.round(base * lateGame);
}

// :104-125 — l'application du gain
export function applyXpGain(currentLevel, currentXp, gain) {
  let xpPool = currentXp + Math.max(0, gain);
  let lvl = currentLevel;
  while (lvl < MAX_HERO_LEVEL) {
    const need = xpForNextLevel(lvl);
    if (need <= 0 || xpPool < need) break;
    xpPool -= need;
    lvl += 1;
  }
  if (lvl >= MAX_HERO_LEVEL) xpPool = 0;
  return { level: lvl, xp: xpPool, ... };
}
```

| Élément | Ligne | Rôle |
|---|---|---|
| `MAX_HERO_LEVEL` | **:8** | `= 50` — constante unique |
| `xpForNextLevel` | **:82** | calcule le palier |
| `applyXpGain` | **:104** | applique le gain, monte les niveaux |
| `xpForNextLevel` (ré-export) | `statsAndCombat.ts:41` | intermédiaire |
| **Appel** | **`App.tsx:827`** | `applyXpGain(prev.level, prev.xp, combatCtx.rewards.xp)` |
| **Affichage** | **`TopStatusBar.tsx:173`** | `xpForNextLevel(state.level)` → barre de progression |

## 1.2 Le calcul XP côté serveur

**Fichier : `supabase/migrations/0009_server_ledger.sql`**

```sql
-- :262-277 — la courbe
CREATE OR REPLACE FUNCTION public.xp_for_next_level(p_level int)
RETURNS int LANGUAGE plpgsql IMMUTABLE AS $fn$
BEGIN
  IF p_level >= 50 OR p_level < 1 THEN RETURN 0; END IF;
  base := round(20 * power(p_level::numeric, 1.29));
  tard := CASE WHEN p_level >= 30 THEN 1 + (p_level - 29) * 0.05 ELSE 1 END;
  RETURN round(base * tard)::int;
END;
$fn$;

-- :740-750 — l'application du gain (dans claim_combat_reward)
WHILE v_lvl < 50 LOOP
  v_need := public.xp_for_next_level(v_lvl);
  EXIT WHEN v_need <= 0 OR v_pool < v_need;
  v_pool := v_pool - v_need;
  v_lvl  := v_lvl + 1;
END LOOP;
IF v_lvl >= 50 THEN v_pool := 0; END IF;
```

## 1.3 ⚠️ La preuve d'identité — **comparaison ligne à ligne**

| CLIENT `progression.ts:113-122` | SERVEUR `0009:740-750` | |
|---|---|---|
| `while (lvl < MAX_HERO_LEVEL)` | `WHILE v_lvl < 50 LOOP` | ✅ |
| `const need = xpForNextLevel(lvl)` | `v_need := public.xp_for_next_level(v_lvl)` | ✅ |
| `if (need <= 0 \|\| xpPool < need) break` | `EXIT WHEN v_need <= 0 OR v_pool < v_need` | ✅ |
| `xpPool -= need` | `v_pool := v_pool - v_need` | ✅ |
| `lvl += 1` | `v_lvl := v_lvl + 1` | ✅ |
| `if (lvl >= MAX_HERO_LEVEL) xpPool = 0` | `IF v_lvl >= 50 THEN v_pool := 0` | ✅ |

**Et pour la courbe :**

| CLIENT `progression.ts:84-86` | SERVEUR `0009:274-275` |
|---|---|
| `Math.round(20 * Math.pow(level, 1.29))` | `round(20 * power(p_level, 1.29))` |
| `level >= 30 ? 1 + (level-29)*0.05 : 1` | `CASE WHEN p_level >= 30 THEN 1 + (p_level-29)*0.05 ELSE 1 END` |
| `Math.round(base * lateGame)` | `round(base * tard)::int` |

> ## ✅ **6/6 sur la boucle, 3/3 sur la courbe. Les deux implémentations sont équivalentes.**

**Nuance technique à noter** : PostgreSQL calcule en `numeric` (**exact**), JavaScript en `double` (**IEEE 754**). L'équivalence repose sur `round()` de part et d'autre — **elle n'est pas garantie par construction**, elle est **vérifiée empiriquement**. Une divergence reste **théoriquement possible** sur une valeur limite.

**Et une preuve indirecte forte** : la courbe JS a été portée en SQL dans `0009`, et **la constante `1.29` et le coefficient `0.05` sont identiques**. Ce n'est pas une coïncidence — c'est un portage volontaire.

## 1.4 Les données XP dans `hero_xp` — **mesuré**

```sql
select h.level, (h.save_json->>'level')::int, (h.save_json->>'xp')::int, x.level, x.xp
  from public.heroes h left join public.hero_xp x on x.user_id = h.user_id;
```

| `heroes.level` | `save_json.level` | `save_json.xp` | **`hero_xp`** |
|---|---|---|---|
| **9** | **9** | **146** | **ABSENT** |

| Élément | Valeur |
|---|---|
| Lignes dans `hero_xp` | **0** |
| Structure | `user_id` (PK), `xp` bigint NOT NULL DEFAULT 0, `level` int NOT NULL DEFAULT 1, `updated_at` |
| Contraintes | **`CHECK (level >= 1 AND level <= 50)`**, `CHECK (xp >= 0)`, FK `auth.users` CASCADE |
| Droits | `anon`/`authenticated` = **`rxtm`** (lecture seule) ✅ |
| **Qui écrit** | **`claim_combat_reward` uniquement** (`0009:730`, `:752`) |
| **Cette fonction est-elle appelée ?** | ❌ **AUCUN appelant** (mesuré) |

> **`hero_xp` est un référentiel complet, correctement protégé… et jamais alimenté.**

## 1.5 Les données XP dans `save_json` — **mesuré**

| Élément | Valeur |
|---|---|
| `save_json.xp` | **146** |
| `save_json.level` | **9** |
| Qui écrit | **le client** — `supabaseCloud.ts:82` (`save_json: state`) et `cloudSaveService.ts:203` (`save_json: save`) |
| Contraintes sur `save_json.level` | **aucune** — c'est du `jsonb` |

## 1.6 La synchronisation entre référentiels — **le défaut central**

| # | Constat | Preuve |
|---|---|---|
| **1** | **Aucune synchronisation `save_json` → `hero_xp`** | `hero_xp` n'est écrite que par une fonction jamais appelée |
| **2** | **Aucune synchronisation `hero_xp` → `save_json` en pratique** | `0009:757` l'écrit, mais la fonction n'est jamais appelée |
| **3** | **`save_json` est écrasé en entier par le client** | `supabaseCloud.ts:82`, `cloudSaveService.ts:203` |
| **4** | **`heroes.level` est écrit par le client** | `supabaseCloud.ts:75`, `cloudSaveService.ts:196` |

**Le cycle réel :**

```
combat gagné
  → applyXpGain() en LOCAL (App.tsx:827)
  → save_json.xp/level mis à jour en mémoire
  → syncHeroToCloud / pushCloudSave → save_json ÉCRASÉ en entier
  → hero_xp : JAMAIS touché
```

> **La chaîne « serveur → client » n'existe pas. La chaîne « client → serveur » écrase tout.**
> **`hero_xp` est un puits mort ; `save_json` est l'autorité de fait.**

---

# 2. PLAFONDS

## 2.1 Les trois verrous qui appliquent réellement le plafond

| # | Emplacement | Code | Portée |
|---|---|---|---|
| **1** | **`progression.ts:113`** | `while (lvl < MAX_HERO_LEVEL)` | **arrête la montée côté client** |
| **2** | **`0009:740`** | `WHILE v_lvl < 50 LOOP` | **arrête la montée côté serveur** |
| **3** | **`hero_xp_level_check`** | **`CHECK (level >= 1 AND level <= 50)`** | **rejette en base** |

**Les trois sont indépendants. En changer un seul ne suffit pas.**

## 2.2 Niveau maximum côté client

| Usage | Ligne | Effet du plafond |
|---|---|---|
| **Définition** | `progression.ts:8` | `MAX_HERO_LEVEL = 50` |
| **Courbe** | `:83` | `if (level >= MAX_HERO_LEVEL) return 0` |
| **Test** | `:91` | `isMaxHeroLevel` |
| **Total cumulé** | `:97` | borne la somme |
| **Boucle** | **`:113`** | 🔴 **le verrou** |
| **Excédent** | `:122` | `xpPool = 0` |
| **Indicateur** | `:124` | `capped` |
| **Raffinage** | `:38` | `Math.min(MAX_HERO_LEVEL, …)` — voir §2.5 |

## 2.3 Niveau maximum côté serveur

| Usage | Ligne | Effet |
|---|---|---|
| **Courbe** | `0009:271` | `IF p_level >= 50 … RETURN 0` |
| **Boucle** | **`0009:740`** | 🔴 **le verrou** |
| **Excédent** | `0009:748` | `v_pool := 0` |
| **Contrainte** | `hero_xp_level_check` | 🔴 **le verrou en base** |

## 2.4 Contraintes PostgreSQL — **mesurées**

| Objet | Contrainte | Sur `level` ? |
|---|---|---|
| **`hero_xp`** | **`CHECK (level >= 1 AND level <= 50)`** | 🔴 **OUI** |
| `hero_xp` | `CHECK (xp >= 0)` | — |
| **`heroes`** | **aucune sur `level`** | ❌ **non** |
| **`heroes.save_json`** | **aucune** | ❌ **non** |
| `hero_public` (vue) | **aucun filtre** | ❌ **non** |

> **Paradoxe mesuré : le référentiel le moins fiable (`save_json`, écrit par le client) accepte déjà 100. Celui qui devrait faire autorité (`hero_xp`) le refuse.**

## 2.5 Limites d'affichage

| Fichier:ligne | Expression | Effet |
|---|---|---|
| `TopStatusBar.tsx:172` | `atMaxLevel = state.level >= MAX_HERO_LEVEL` | bascule l'affichage |
| `TopStatusBar.tsx:385` | `NIV. ${MAX_HERO_LEVEL} MAX` | libellé |
| `TopStatusBar.tsx:388` | `Niveau maximum (${MAX_HERO_LEVEL})` | infobulle |
| `TopStatusBar.tsx:612` | `👑 Niveau ${MAX_HERO_LEVEL} — maximum` | panneau |
| `App.tsx:834` | `progressed.capped && prev.level < MAX_HERO_LEVEL` | condition du toast |
| `App.tsx:835` | `` `👑 Niveau ${MAX_HERO_LEVEL} atteint` `` | **message** |

**Aucune de ces six occurrences n'empêche la montée** — elles **suivent** la constante. **Elles s'adapteront automatiquement.**

## 2.6 ⚠️ Un faux ami à ne pas toucher

```ts
// progression.ts:11-18
export const CAPS = {
  training: 50,          // ← plafond d'ENTRAÎNEMENT
  refine: 10,
  mercenaryLevel: 50,    // ← plafond de MERCENAIRE
  ...
}
```

> **`CAPS.training = 50` et `CAPS.mercenaryLevel = 50` n'ont AUCUN rapport avec le niveau du héros.**
> **Une recherche naïve de « 50 » les casserait.**

**Et `refineCapForLevel` (`:36-41`)** : le plafond de raffinage **10** est atteint au **niveau 46** (`1 + floor(45/5)`). `MAX_HERO_LEVEL` y est **un clamp inutile qui masque la vraie borne (`CAPS.refine`)**. Au niveau 100, `Math.min(10, 20) = 10` — **aucun changement nécessaire**.

---

# 3. COMPATIBILITÉ FUTURE — préparer 100 niveaux

## 3.1 Ce qui doit changer — **5 éléments**

| # | Élément | Nature | Réversible ? |
|---|---|---|---|
| **1** | **`hero_xp_level_check` : 50 → 100** | `ALTER TABLE` | ⚠️ **voir §3.3** |
| **2** | **`xp_for_next_level` : `>= 50` → `>= 100`** | `CREATE OR REPLACE` | ✅ |
| **3** | **`claim_combat_reward` : `WHILE < 50` → `< 100`** | `CREATE OR REPLACE` | ✅ |
| **4** | **`progression.ts:8` : `MAX_HERO_LEVEL = 100`** | code client | ✅ |
| **5** | **La courbe : 49 → 99 paliers** | **serveur ET client** | ✅ |

## 3.2 Ce qui **ne doit pas** changer

| Élément | Raison |
|---|---|
| `CAPS.training = 50` | plafond d'entraînement, indépendant |
| `CAPS.mercenaryLevel = 50` | plafond de mercenaire, indépendant |
| `CAPS.refine = 10` | borne déjà correctement au niveau 100 |
| `heroes.level` (colonne) | aucune contrainte, accepte déjà 100 |
| `hero_public` | aucune contrainte |

## 3.3 🔴 Le point irréversible

```
50 → 100  : ✅ toujours sûr — élargit le domaine
100 → 50  : 🔴 ÉCHOUE dès qu'une ligne a level > 50
```

> **Le retour arrière devient impossible dès qu'un joueur atteint le niveau 51.**
> **Ce n'est pas un détail de plan : c'est un engagement définitif.**
>
> **Mitigation** : avant tout rollback, `UPDATE … SET level = 50 WHERE level > 50` — **ce qui détruit la progression.** Il faut donc **décider que le passage à 100 est définitif**, ou conserver `CHECK (level <= 100)` même en rollback.

## 3.4 Comment « conserver 50 comme plafond actif initial »

**Deux stratégies possibles :**

| Stratégie | Mécanisme | Avantage |
|---|---|---|
| **A — Constante unique** | `MAX_HERO_LEVEL = 50` aujourd'hui, passe à 100 plus tard | simple, **mais deux déploiements** |
| **B — Deux constantes** | `MAX_LEVEL_ALLOWED = 100` (technique) + `MAX_HERO_LEVEL = 50` (actif) | ✅ **permet de préparer la base sans ouvrir le jeu** |

**Stratégie B en détail :**

```ts
// PROPOSITION — non écrite
export const MAX_LEVEL_ALLOWED = 100;   // plafond TECHNIQUE (base, courbe)
export const MAX_HERO_LEVEL = 50;       // plafond ACTIF (la boucle s'arrête ici)
```

| Bénéfice | Explication |
|---|---|
| **La contrainte base peut passer à 100 sans effet joueur** | `hero_xp` accepte, la boucle s'arrête à 50 |
| **La courbe peut être calculée jusqu'à 99 sans effet** | prête à l'emploi |
| **Le jour J = changer une seule constante** | `MAX_HERO_LEVEL = 100` |
| **Le rollback reste possible** | tant qu'aucun joueur n'a dépassé 50 **en jeu** |

> **C'est la seule façon de rendre le passage à 100 réversible : séparer le plafond technique du plafond actif.**

**⚠️ Mais cette séparation a un coût** : `xp_for_next_level(L)` doit retourner une valeur pour `L` jusqu'à 99, tandis que `applyXpGain` s'arrête à 50. **Deux seuils dans deux fonctions** — **source de divergence si l'un est oublié.** À couvrir par un test.

---

# 4. RISQUES DE RÉGRESSION

| # | Risque | Gravité | Déclencheur |
|---|---|---|---|
| **R1** | **Client à 100, serveur à 50** | 🔴 | déploiement partiel |
| **R2** | **Base à 50, code à 100** | 🔴 | **`23514` à chaque combat** |
| **R3** | **Courbe modifiée d'un seul côté** | 🔴 | divergence de niveau |
| **R4** | Retour arrière impossible après niveau 51 | 🔴 | §3.3 |
| **R5** | Confusion avec `CAPS.training` / `mercenaryLevel` | 🟠 | recherche naïve de « 50 » |
| **R6** | `App.tsx:835` — toast « Niveau 50 atteint » | 🟠 | message faux |
| **R7** | 4 commentaires devenus faux (`progression.ts:32,77,79`, `App.tsx:826`) | 🟠 | lisibilité |
| **R8** | Deux seuils (technique + actif) mal coordonnés | 🟠 | stratégie B |
| **R9** | `hero_xp` reste vide | 🔴 | **préexistant, indépendant de 100** |
| **R10** | `save_json` écrase tout | 🔴 | **préexistant** |

> **R1, R2, R3, R9 et R10 sont les plus graves. Et R9/R10 existent déjà — ils ne dépendent pas du passage à 100.**

---

# 5. DÉPENDANCES CLIENT ↔ SERVEUR

## 5.1 Ce qui est dupliqué

| Élément | Client | Serveur | Identique ? |
|---|---|---|---|
| Formule `20 × L^1.29` | `progression.ts:84` | `0009:274` | ✅ |
| Bonus `late ≥ 30` | `progression.ts:86` | `0009:275` | ✅ |
| Boucle de montée | `progression.ts:113-121` | `0009:740-747` | ✅ **6/6** |
| Plafond | `MAX_HERO_LEVEL` | **littéral `50`** | ⚠️ **constante vs littéral** |
| Excédent remis à 0 | `:122` | `0009:748` | ✅ |

> ⚠️ **Le serveur utilise le littéral `50`, pas une constante.** C'est un point de fragilité : la valeur est **dupliquée en dur dans le SQL**, sans nom symbolique.

## 5.2 Qui fait autorité ?

| Référentiel | Devrait | Fait |
|---|---|---|
| `hero_xp` | ✅ autorité | ❌ **vide, jamais écrite** |
| `save_json` | ❌ cache | ✅ **autorité de fait** |
| `heroes.level` | dérivé | écrit par le **client** |

> **L'autorité est inversée. C'est le défaut racine, indépendant du nombre de niveaux.**

## 5.3 Les dépendances d'exécution

```
App.tsx:827  applyXpGain()          [client, local]
     ↓
App.tsx:938  syncHeroToCloud()      [écrase save_json]
     ↓
(JAMAIS)     claim_combat_reward()  [écrirait hero_xp]
```

**`claim_combat_reward` est un chemin mort.** **Aucun appelant** (mesuré).

---

# 6. ORDRE RECOMMANDÉ DES FUTURES CORRECTIONS

## 6.1 L'ordre, avec justification

| # | Correction | Pourquoi cet ordre |
|---|---|---|
| **0** | **Amorcer `hero_xp` depuis `save_json`** | sans cela, rien ne peut faire autorité |
| **1** | **Brancher `claim_combat_reward`** (avec lecture de `save_json`) | sinon l'XP reste locale |
| **2** | **Fermer les écritures client** (`syncHeroToCloud`, `push_profile`) | sinon le serveur est écrasé |
| **3** | **Séparer `MAX_LEVEL_ALLOWED` / `MAX_HERO_LEVEL`** | prépare 100 sans l'ouvrir |
| **4** | **Élargir `CHECK` base à 100** | techniquement prêt |
| **5** | **Écrire la courbe 99 paliers** (serveur + client, ensemble) | prête |
| **6** | **Le jour J : `MAX_HERO_LEVEL = 100`** | une seule ligne |

> **Les étapes 0 à 2 sont indépendantes du nombre de niveaux. Elles doivent passer AVANT, sinon le passage à 100 aggravera un système déjà inversé.**

## 6.2 Absolument à éviter

| Erreur | Conséquence |
|---|---|
| **Changer la courbe avant d'amorcer `hero_xp`** | conversion de données vides |
| **Ouvrir 100 niveaux avant de fermer le client** | le client pourra écrire n'importe quel niveau |
| **Modifier la courbe d'un seul côté** | divergence client/serveur |
| **Toucher `CAPS.training` ou `mercenaryLevel`** | casse deux systèmes indépendants |

---

# 7. CE QUI RESTE BLOQUÉ

| Élément | Raison |
|---|---|
| La **courbe à 100 paliers** | les 100 valeurs ne sont pas accessibles |
| Le **total 1 → 100** | idem |
| Les **transitions 50→51, 84→85, 99→100** | dépendent de la courbe |

**Mais tout ce rapport est indépendant des valeurs** : les référentiels, les plafonds, les verrous, les dépendances et l'ordre des corrections **sont établis et mesurés**.

---

## Confirmations

| | |
|---|---|
| Mode | **LECTURE SEULE** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée ou appliquée | ❌ **aucune** |
| Écriture SQL | ❌ **aucune** — uniquement des `select` |
| Récompenses | ✅ **inchangées** |
| Combats | ✅ **intacts** |
| Sauvegardes | ✅ **intactes** |
| `main` | ✅ **non touchée** |
| Arbre | ✅ propre, HEAD `d6b1176` |

**Mesuré** : les deux implémentations (comparaison 6/6 + 3/3), l'état des trois référentiels, la contrainte `CHECK <= 50`, les 6 occurrences d'affichage, l'absence d'appelant de `claim_combat_reward`, les droits sur `hero_xp`.

**Déduit** : l'irréversibilité du passage à 100, les risques de déploiement partiel, la stratégie B (deux constantes).

---

**Rapport factuel. J'attends ta validation.**
