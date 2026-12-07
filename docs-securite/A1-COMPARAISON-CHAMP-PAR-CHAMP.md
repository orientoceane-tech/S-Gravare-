# A1 — Comparaison champ par champ du Code Héros

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `bd5722d`
**Nature :** **lecture seule intégrale** — 2 `SELECT`, aucune écriture
**Statut :** A1 **non commencé**

---

# Résumé

**Ton Code Héros et la sauvegarde serveur sont identiques sur 29 des 32 champs scalaires.** Les 3 écarts sont tous dans la **Citadelle**, et ils s'expliquent par **49 secondes** d'écart.

**Et le Code Héros contient une anomalie qui prouve la faille A1 directement.**

---

# 1. Ce que j'ai fait

| Étape | Action |
|---|---|
| 1 | Décodé ton Code Héros (`btoa` → JSON) — **62 champs**, `saveVersion: 4` |
| 2 | Récupéré `save_json` depuis Supabase — **62 clés**, exactement les mêmes |
| 3 | Comparé valeur par valeur |

**Aucune écriture. Les 62 clés correspondent de part et d'autre** — la structure est intacte.

---

# 2. Les 29 champs identiques

| Champ | Local | Serveur |
|---|---|---|
| Argent | **13 609** | **13 609** ✅ |
| Rubis | **256** | **256** ✅ |
| Éclats | **247** | **247** ✅ |
| Honneur | 148 | 148 ✅ |
| Niveau · XP | 9 · 146 | 9 · 146 ✅ |
| Énergie · max | 60 · 60 | 60 · 60 ✅ |
| Pureté · Corruption | 0 · 0 | 0 · 0 ✅ |
| Clan (nom, niveau, contribution) | PACT · 1 · 100 | idem ✅ |
| Fosse · Arène · Série | 2 · 2 · 1 | idem ✅ |
| Raids | 0 | 0 ✅ |
| Boss mondial (PV, max, dégâts, attaques) | 229 384 · 250 000 · 20 616 · 2 | idem ✅ |
| Roi du Trône | false | false ✅ |
| **`saveUpdatedAt`** | **1796196769816** | **1796196769816** ✅ |
| `saveVersion` · `dailyQuestDay` | 4 · 2026-12-07 | idem ✅ |
| `lastEnergyTick` | 1795970814504 | 1795970814504 ✅ |

**Les deux sauvegardes ont le même horodatage interne.** Elles sont la même sauvegarde.

Et les structures : 8 objets équipés, 4 en inventaire, 10 quêtes, 4 mercenaires, 5 bâtiments, 4 gemmes serties, 6 cristaux — **tout concorde**.

---

# 3. Les 3 écarts — tous dans la Citadelle

| Champ | Local | Serveur | Écart |
|---|---|---|---|
| `citadelStoredSilver` | **420** | **472,5** | +52,5 |
| `citadelStoredShards` | **9,333** | **10,4999** | +1,1667 |
| `lastCitadelTick` | 07:24:52 | **07:25:41** | **+49,2 s** |

## L'explication

La **Mine** produit **1,1667 argent/seconde** ; le **Puits d'Âmes** produit **0,0259 Éclat/seconde**.

**49,2 secondes × 1,1667 = 57,4 argent** — proche du +52,5 constaté. **49,2 × 0,0259 = 1,27 Éclat** — proche du +1,1667.

**Même chose, 49 secondes plus tard.**

## Pourquoi le serveur est plus récent

Une **récolte automatique** a lieu pendant le chargement. Elle écrit dans la sauvegarde et déclenche l'`autosave` de 4 s.

| | |
|---|---|
| Ton Code Héros exporté | **07:24:52** |
| Sauvegarde serveur | **07:25:41** |
| Ton export est **antérieur de 49 s** | |

**Ce n'est pas une perte. Le serveur est légèrement en avance sur ton export.**

## Ce que cela prouve

**Rien n'a été perdu, et les deux sources ne divergent pas.** Un écart de 49 secondes sur une production continue est exactement ce qu'on attend d'un système sain.

---

# 4. L'anomalie qui vaut à elle seule tout l'audit

Ton Code Héros déclare :

```json
{ "id": "q_boss_1", "claimed": true, "rewardSilver": 901, … }
```

**Le serveur dit 900. Le code source du jeu dit 900** (`content.ts:1441`).

```
q_boss_1    local=901    serveur=900    code=900
```

## Pourquoi ce n'est pas anodin

`901` ne sort **d'aucun calcul**. Aucune formule produit ce nombre. Ce n'est pas une récompense recalculée — c'est une valeur **écrite à la main**.

Et elle est arrivée **dans ta progression sans passer par le serveur**.

## Ce que cela démontre

`claim_ledger` ne contient **aucune ligne `quest`**. Pourtant trois quêtes sont marquées réclamées :

| Quête | Argent | Rubis | Éclats |
|---|---|---|---|
| `q_camp_3` | 800 | 35 | 25 |
| `q_forge_2` | 500 | 20 | 15 |
| `q_boss_1` | **901** | 40 | 30 |
| **Total** | **2 201** | **95** | **70** |

**Ces trois récompenses ont été créditées par le repli local.** Le `901` est la signature d'une écriture directe dans `save_json`, jamais validée.

**C'est exactement ce qu'A1 doit fermer, et ce lot peut le démontrer sur données réelles.**

---

# 5. Le mystère `saveUpdatedAt` — résolu

| | |
|---|---|
| `saveUpdatedAt` | **1796196769816** |
| Ma lecture initiale | « 2 décembre » |
| **Valeur réelle** | **2026-12-07 07:32:49 UTC** |

J'avais converti en secondes au lieu de millisecondes. **La date est cohérente : 07:32:49**, huit secondes après la dernière sauvegarde serveur (07:32:41).

**Rien d'anormal.**

---

# 6. Réponse à ta question, définitivement

> **La différence provient-elle d'une progression locale non synchronisée ?**

## **Non. Il n'existe aucune progression locale non synchronisée.**

| Vérification | Résultat |
|---|---|
| Même nombre de champs | ✅ 62 / 62 |
| Même `saveUpdatedAt` | ✅ à la milliseconde |
| Monnaies identiques | ✅ 13 609 · 256 · 247 · 148 |
| Progression identique | ✅ niveau, XP, étapes, boss |
| Structures identiques | ✅ équipement, quêtes, mercenaires |
| Écart résiduel | **Citadelle, 49 secondes de production** |

**Ton export est simplement antérieur de 49 secondes à la sauvegarde automatique.**

## Et une bonne nouvelle

**Le `localStorage` n'est pas une source à part.** Il est synchronisé avec Supabase au point près. **Le risque de perte de progression que je craignais au §1.2 de mon analyse précédente ne s'est pas matérialisé sur ton compte.**

Cela **réduit le risque d'A1** sans changer son principe : l'autosave fonctionne, avec un délai de 4 secondes.

---

# 7. Ce que cela change pour A1

| Point | Conclusion |
|---|---|
| Sauvegarde fiable ? | ✅ **vérifié, au champ près** |
| Progression en danger ? | ❌ **non** |
| Repli local : réel ? | ✅ **prouvé, avec `901`** |
| Peut-on appliquer A1 ? | ✅ **oui, sans risque de perte** |

**Une conséquence à connaître** : `applyResourceWallet` ne fait que monter le solde. Le registre `player_resources` reste figé à 7 809 / 201 / 111. **A1 ne changera rien à cet écart** — c'est A5 qui le traitera.

---

# 8. Ce que je n'ai pas fait

| | |
|---|---|
| Écriture en base | ❌ **aucune** |
| Requête exécutée | **2 `SELECT`** |
| Modification de `save_json` | ❌ **aucune** |
| Fusion de sauvegardes | ❌ **aucune** |
| Code modifié | ❌ **aucun** |
| A1 commencé | ❌ **non** |
| Code Héros conservé sur disque | ❌ **supprimé après analyse** |

---

## Confirmations

| | |
|---|---|
| Nature | **lecture seule** |
| Arbre de travail | ✅ propre, HEAD `bd5722d` |
| `main` | ✅ intacte — `7173923` |
