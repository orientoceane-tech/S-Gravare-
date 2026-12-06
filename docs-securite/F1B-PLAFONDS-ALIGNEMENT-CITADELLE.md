# F1 voie B — plafonds d'alignement moral et de Citadelle

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare`
**Statut :** appliqué et testé · **non déployé** · **aucune migration**

---

## 1. Ce qui est corrigé

Trois multiplicateurs non bornés, tous lisibles dans `save_json` — donc tous falsifiables via F1 :

| Champ | Formule d'origine | Effet si falsifié |
|---|---|---|
| `purityPoints` | `× 4` → PV | `500` → **+2 000 % de PV** |
| `corruptionPoints` | `× 5` → Force, `× 1,5` → crit | `1000` → **+5 000 % de Force** |
| `citadelBuildings[].level` | `× 4` → PV/Force/Armure | `999` → **+4 000 %** |

**Après ce correctif, ces trois effets sont bornés.** Le plafond de `clanLevel` (C1) était la quatrième porte ; elle est déjà fermée.

---

## 2. Fichier modifié

| Fichier | Lignes |
|---|---|
| `src/engine/statsAndCombat.ts` | +78 / −4 |

**Un seul fichier.** Aucun composant, aucune migration, aucune règle de jeu touchée ailleurs.

---

## 3. Détail des changements

### 3.1 Principe : borner l'effet, jamais le stock

C'est le cœur de ta consigne — *« Ne pas effacer les points déjà acquis »*.

Les fonctions ajoutées bornent **le calcul**, pas la donnée :

```ts
export const MORAL_POINTS_MAX = 5;

function clampedMoralPoints(raw: unknown): number {
  const value = Number.isFinite(raw) ? raw : 0;
  return Math.min(MORAL_POINTS_MAX, Math.max(0, Math.floor(value)));
}

export function getPurityBonusPct(purityPoints: unknown): number {
  return clampedMoralPoints(purityPoints) * 4;
}
```

**Ce qui reste intact :**
- `purityPoints` et `corruptionPoints` continuent d'être **écrits** (`App.tsx:866-867`) ;
- ils continuent d'être **affichés** (`HeroRosterView`, `HeroForgeView`) ;
- ils restent dans `save_json` avec leur valeur exacte.

Seul le **bonus appliqué au combat** est plafonné. Un joueur qui a 12 points les voit toujours, et gagne toujours son bonus — jusqu'au plafond.

### 3.2 Le plafond de 5 points n'est pas arbitraire

J'ai calé la valeur sur le **contenu réel**, pas sur une volonté de brider :

| Fait | Conséquence |
|---|---|
| **5 étapes à boss d'acte** (`c1_s3` → `c5_s3`) | une seule fois chacune, donc **5 points maximum** pour un joueur honnête |
| À +4 % de PV par point | 5 points = **+20 %**, soit deux niveaux de Donjon |

**Un joueur honnête ne peut jamais être atteint par ce plafond**, parce qu'il ne peut pas dépasser 5 points. La borne ne frappe que la falsification.

### 3.3 Citadelle : le plafond existait déjà, mais au mauvais endroit

`handleUpgradeCitadelBuilding` (`App.tsx:1915`) refuse déjà les niveaux supérieurs à `CAPS.citadelBuilding` (**15**).

**Mais cette vérification vit dans le handler.** Elle protège l'interface, pas le moteur. Un `save_json` modifié portait `level: 999` sans être contrôlé.

Le correctif applique **la même constante** dans le calcul :

```ts
function clampedBuildingLevel(raw: unknown): number {
  return Math.min(CAPS.citadelBuilding, Math.max(0, Math.floor(value)));
}
```

**Aucune nouvelle règle :** c'est le plafond du jeu, déplacé là où il ne peut pas être contourné.

### 3.4 Robustesse

`Number.isFinite` écarte `undefined`, `null`, `NaN` et l'infini, comme dans C1.

**Choix explicite sur l'infini :** une valeur infinie ne peut pas exister en JSON — sa présence signale une corruption ou une falsification. Elle retombe donc sur **0 point**, jamais sur le maximum. On ne récompense pas une donnée invalide.

---

## 4. Tests : 21 vérifications, 21 réussies

### 4.1 Plafonds d'alignement

| Test | Attendu | Obtenu |
|---|---|---|
| Pureté 0 pt | 0 % | **0 %** ✅ |
| Pureté 1 pt | 4 % | **4 %** ✅ |
| Pureté 5 pts | 20 % | **20 %** ✅ |
| **Pureté 500 pts** | 20 % | **20 %** ✅ |
| **Pureté 99 999 pts** | 20 % | **20 %** ✅ |
| Corruption 0 pt | 0 % | **0 %** ✅ |
| Corruption 3 pts | 15 % | **15 %** ✅ |
| **Corruption 1 000 pts** | 25 % | **25 %** ✅ |
| Crit de corruption plafonné | 7,5 % | **7,5 %** ✅ |
| Points négatifs | 0 % | **0 %** ✅ |
| `NaN` · `null` · `undefined` | 0 % | **0 %** ✅ |
| `Infinity` | 0 % *(donnée invalide)* | **0 %** ✅ |

### 4.2 Citadelle

| | Niveau 15 | Niveau 999 | |
|---|---|---|---|
| PV | 1 695 | **1 695** | ✅ |
| Attaque | 245 | **245** | ✅ |
| Armure | 106 | **106** | ✅ |

Une citadelle de départ (niveau 1) donne bien moins : PV 1 168, ATQ 167, DEF 74. Le bonus existe, il est simplement borné.

### 4.3 Non-régression — ta sauvegarde réelle

Tu as **0 point de pureté et 0 de corruption**, et tes bâtiments sont au niveau 1.

| | Avant | Après | |
|---|---|---|---|
| Attaque | 381 | **381** | ✅ |
| PV | 2 361 | **2 361** | ✅ |
| Armure | 274 | **274** | ✅ |
| Puissance | 3 502 | **3 502** | ✅ |
| Bénéfice de clan | 6 % | **6 %** | ✅ |

**Aucun point perdu, aucune statistique modifiée.**

### 4.4 Autres bonus — intacts

| Bonus | Effet |
|---|---|
| Sans clan | ATQ 365 · PV 2 242 · DEF 260 |
| Trône | ATQ 392 · PV 2 441 |
| Pureté 2 pts | PV 2 520 (+159) |
| Donjon niveau 5 | PV 2 679 |
| Rang d'Arène (5 000 honneur) | ATQ 441 |

**Vérifié par diff : aucune ligne du Trône, du clan (C1) ou des lots L1/L3/L4 n'a été touchée.**

---

## 5. Build et compilation

| Contrôle | Résultat |
|---|---|
| `npx tsc -b --noEmit` | **0 erreur** |
| `npm run build` | **✅ succès** (3,06 s) |

---

## 6. Confirmations

| | |
|---|---|
| **Migration Supabase** | ❌ aucune |
| **Déploiement production** | ❌ aucun |
| **`main`** | ❌ intacte — `7173923` |
| **`save_json` en lecture seule** | ❌ **non**, comme demandé |
| Points déjà acquis effacés | ❌ **aucun** |
| Trône touché | ❌ non |

---

## 7. Où en est F1

| Porte | État |
|---|---|
| `clanLevel` | ✅ **fermée (C1)** |
| `purityPoints` | ✅ **fermée (ce lot)** |
| `corruptionPoints` | ✅ **fermée (ce lot)** |
| `citadelBuildings` | ✅ **fermée (ce lot)** |

**Les quatre multiplicateurs de puissance lisibles dans `save_json` sont désormais bornés.**

### Ce qui reste ouvert

F1 n'est pas fermée — seulement ses conséquences sur la puissance de combat. Un joueur peut encore falsifier :

- son **or, ses rubis, ses Éclats** (`silver`, `rubies`, `soulShards`) ;
- son **niveau et son XP** ;
- son **inventaire** et ses **objets équipés** ;
- son **énergie**.

**C'est ce que la voie A (validation serveur) traitera**, puis la voie C (raccordement de tous les flux) fermera définitivement.

---

## 8. Retour arrière

```bash
git revert <sha>
```

Un seul fichier. Les points stockés n'ont jamais été modifiés, donc un retour arrière restitue exactement le comportement d'avant.

---

**En attente de ta validation. Prochaine étape selon ton ordre : l'audit et la conception de la sécurisation serveur (voie A).**
