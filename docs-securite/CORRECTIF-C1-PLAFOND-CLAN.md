# Correctif C1 — plafonnement du bonus de clan

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare`
**Statut :** appliqué et testé · **non déployé** · **aucune migration**

---

## 1. Ce qui est corrigé

La Bénédiction de Bannière n'avait aucune borne. `clanLevel` vient de la sauvegarde du joueur, elle-même modifiable : une contribution falsifiée à 300 000 donnait un niveau 1 001, donc **+2 006 %** de Force, PV et Armure.

Le bonus est désormais **plafonné à +10 %**, dans le calcul central, donc identique dans **tous** les modes de jeu.

---

## 2. Fichiers effectivement modifiés

| Fichier | Lignes changées |
|---|---|
| `src/engine/statsAndCombat.ts` | +50 / −2 |
| `src/components/ClanTavernView.tsx` | +2 / −1 |
| `docs/` (bundle reconstruit) | régénéré |

**Deux fichiers source, rien d'autre.**

---

## 3. Détail des changements

### 3.1 Une seule règle, partagée

J'ai ajouté dans `statsAndCombat.ts` :

```ts
export const CLAN_BONUS_MAX_PCT = 10;

export function getClanBonusPct(
  state: Pick<GameSaveState, 'clanName' | 'clanLevel'>
): number {
  if (!state.clanName) return 0;
  const rawLevel = Number.isFinite(state.clanLevel) ? state.clanLevel : 0;
  const rawPct = 4 + rawLevel * 2;
  return Math.min(CLAN_BONUS_MAX_PCT, Math.max(0, rawPct));
}
```

Puis, à l'endroit exact demandé :

```ts
// avant
const clanPct = state.clanName ? 4 + state.clanLevel * 2 : 0;
// après
const clanPct = getClanBonusPct(state);
```

**Pourquoi une fonction plutôt qu'un `Math.min` en ligne :** ton cahier des charges C1 §3 exige que l'affichage « corresponde au bonus réellement appliqué ». Si le calcul et l'affichage recopient chacun la formule, ils divergeront au premier changement. Ici les deux lisent **la même fonction**, donc l'écran ne peut plus mentir.

### 3.2 Robustesse demandée

`Number.isFinite` écarte `undefined`, `null`, `NaN` et l'infini.

Le point important : **une valeur invalide retombe sur 4 %** (base du niveau 0), et **jamais sur `NaN`**. Un `NaN` se serait propagé dans ATK, PV et DEF et aurait rendu le héros **incalculable** — bien pire que le bug corrigé.

### 3.3 Affichage aligné

```tsx
// avant
+{4 + state.clanLevel * 2}% Force, PV & Armure
// après
+{getClanBonusPct(state)}% Force, PV & Armure
```

Le plafond s'applique donc aussi à ce que le joueur **lit**.

### 3.4 Ce qui n'a pas bougé

`clanLevel`, `clanContribution`, `clanName`, `clanTag` sont **intacts** dans `types/game.ts` (vérifié). La progression historique du clan continue d'être écrite et affichée telle quelle. Seul le **bonus appliqué** est borné.

---

## 4. Résultats des tests

### 4.1 Tableau demandé — 15/15

| Situation | Attendu | Obtenu | |
|---|---|---|---|
| Aucun clan | 0 % | **0 %** | ✅ |
| Clan niveau 0 | 4 % | **4 %** | ✅ |
| Clan niveau 1 | 6 % | **6 %** | ✅ |
| Clan niveau 2 | 8 % | **8 %** | ✅ |
| Clan niveau 3 | 10 % | **10 %** | ✅ |
| Clan niveau 10 | 10 % | **10 %** | ✅ |
| Clan niveau 100 | 10 % | **10 %** | ✅ |
| Clan niveau 1 000 | 10 % | **10 %** | ✅ |
| Niveau négatif (−5) | 0 % | **0 %** | ✅ |
| Niveau négatif (−100) | 0 % | **0 %** | ✅ |
| Invalide (`NaN`) | pas d'excès | **4 %** | ✅ |
| Invalide (`null`) | pas d'excès | **4 %** | ✅ |
| Invalide (`undefined`) | pas d'excès | **4 %** | ✅ |
| Infini | pas d'excès | **4 %** | ✅ |
| **Contribution 300 000 (niveau 1 001)** | 10 % | **10 %** | ✅ |

### 4.2 Plafond identique sur ATK / PV / DEF

| | Niveau 3 | Niveau 1 000 | |
|---|---|---|---|
| Attaque | 172 | **172** | ✅ |
| PV | 1 205 | **1 205** | ✅ |
| Armure | 76 | **76** | ✅ |

Aucun clan (0 %) : ATQ 158 · PV 1 111 · DEF 70 — bien inférieur. Le bonus existe, il est simplement borné.

### 4.3 Exploit refermé

| | Attaque | PV | Armure |
|---|---|---|---|
| Avant le correctif (niveau 1 001) | ~3 517 | ~34 000 | ~3 900 |
| **Après** | **172** | **1 205** | **76** |

Le joueur gonflé a maintenant **exactement** les statistiques d'un clan plafonné.

---

## 5. Non-régression

### 5.1 Ta sauvegarde réelle — aucun changement

Contribution 100 → niveau 1 → **+6 %**, sous le plafond. Les valeurs doivent être **rigoureusement identiques** au relevé d'avant correctif :

| | Avant | Après | |
|---|---|---|---|
| Attaque | 381 | **381** | ✅ |
| PV | 2 361 | **2 361** | ✅ |
| Armure | 274 | **274** | ✅ |
| Puissance | 3 502 | **3 502** | ✅ |

**Tu ne perds pas un seul point.**

### 5.2 Autres bonus — intacts

| Bonus | Effet mesuré |
|---|---|
| Sans clan | ATQ 365 · PV 2 242 · DEF 260 |
| **Trône** | ATQ 392 · PV 2 441 |
| Pureté (2 pts) | PV 2 520 |
| Corruption (2 pts) | ATQ 409 |
| Citadelle (donjon niv. 5) | PV 2 679 |
| Rang d'Arène (5 000 honneur) | ATQ 441 |

### 5.3 Le Trône : une vérification qui a corrigé mon propre test

Mon premier test supposait que le Trône multipliait par 1,10. **Il est rouge** — et c'était mon hypothèse qui était fausse, pas le code.

Le Trône ajoute **+10 points de pourcentage additifs**, exactement comme le bonus de clan. Preuve : sur le même héros,

| | Delta ATQ | Delta PV |
|---|---|---|
| Bonus de clan à 10 % | **+14** | **+94** |
| Trône | **+14** | **+94** |

**Identiques.** Le calcul du Trône est inchangé, et l'audit confirme qu'il n'a pas été touché.

### 5.4 Portée : tous les modes

`computeHeroStats` est appelé à **un seul endroit** qui alimente toute l'interface — `App.tsx:162`, un `useMemo` :

```js
const stats = useMemo(() => computeHeroStats(state), [state]);
```

`CombatScreen` reçoit ces statistiques en **prop**. Campagne, Arène PvE, Arène PvP, Fosse sans fin, Boss mondial et Trône passent donc tous par le même calcul. **La correction est globale par construction**, sans avoir touché un seul mode.

*(Boss de guilde : inexistant, voir A2-01.)*

---

## 6. Erreurs TypeScript et compilation

| Contrôle | Résultat |
|---|---|
| `npx tsc -b --noEmit` | **0 erreur** |
| `npm run build` | **✅ succès** (3,28 s) |

---

## 7. Confirmations demandées

| | |
|---|---|
| **Migration Supabase exécutée** | ❌ **aucune** — `git status supabase/` vide |
| **Déploiement en production** | ❌ **aucun** — production toujours `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n` |
| **`main` touchée** | ❌ non — `7173923`, intacte |
| **C2 / C3 commencés** | ❌ non |
| Fichiers hors périmètre modifiés | ❌ aucun |

### Périmètre respecté, point par point

| Interdit | État |
|---|---|
| Autres bonus (Trône, équipements, lignées, Arène, bâtiments) | ✅ intacts |
| Formules de dégâts | ✅ intacts — `CombatScreen.tsx` non ouvert |
| PV des adversaires | ✅ intacts |
| Récompenses | ✅ intactes |
| Système de contribution | ✅ intact — `handleDonateClan` non touché |
| Niveau historique des clans | ✅ intact |
| Données Supabase | ✅ intactes |
| Migrations SQL | ✅ aucune |
| Autres modes de combat | ✅ intacts |
| Sauvegardes existantes | ✅ compatibles — aucun champ retiré |
| Champs `clanLevel` / `clanContribution` / `clanName` / `clanTag` | ✅ **tous présents** |

---

## 8. Retour arrière

```bash
git revert <sha>
```

Deux fichiers, aucun impact sur les données. Une sauvegarde existante reste lisible dans les deux sens.

---

## 9. Ce que ce correctif ne règle pas

**La faille F1 reste ouverte.** `save_json` est toujours modifiable par son propriétaire — un joueur peut encore gonfler son or, ses niveaux ou ses objets.

Ce correctif ferme **une** conséquence exploitable : le bonus de clan illimité. Il ne ferme pas la cause.

Pour la suite, l'option **B** de la démonstration (recalculer `clanLevel` côté serveur depuis une table de guildes) reste la bonne réponse — elle s'inscrit naturellement dans A2-03.

---

**En attente de ta validation avant toute étape suivante.**
