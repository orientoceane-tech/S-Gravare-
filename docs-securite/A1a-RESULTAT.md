# A1a — Résultat d'application

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare`
**Statut :** **appliqué et testé** · non déployé · aucune migration

---

# 1. Ce qui a été appliqué

| | |
|---|---|
| Fichier source | **`src/App.tsx` uniquement** |
| Diff source | **+233 / −35** |
| Périmètre | `handleClaimQuest` (permanentes) · `handleChooseMoralAlignment` |
| Quotidiennes | **exclues** |
| Ventes | **non touchées** |
| Combats | **non touchés** |
| Migrations | **aucune** |
| Déploiement | **aucun** |

## Les cinq modifications

| # | Élément | Nature |
|---|---|---|
| 1 | Bloc `A1a` : `CallOutcome`, contrats, `classifyRpc` | **+132 lignes** |
| 2 | `callClaimQuest` — retour typé | remplacement |
| 3 | `callMoralReward` — retour typé | remplacement |
| 4 | `handleClaimQuest` — exclusion des quotidiennes | insertion |
| 5 | `handleChooseMoralAlignment` — refus explicite | insertion |

## Le comportement

| Réponse serveur | Effet |
|---|---|
| `ok:true` + contrat complet | crédit avec **les montants du serveur** — inchangé |
| `ok:false` + code connu, **quête permanente** | **aucun crédit**, message |
| `ok:false` + code connu, **choix moral** | **aucun crédit, aucun point d'alignement**, message |
| `ok:false` + code connu, **quotidienne** | **repli conservé** (exclusion fuseau) |
| Erreur réseau · PostgreSQL · interne | **repli conservé** |
| `ok:true` incomplet ou mal typé | **repli conservé**, jamais un gain de 0 |
| Code de refus inconnu | **repli conservé** |

---

# 2. Résultats des tests — 23/23

## Catégorie 1 — Refus métier

| # | Test | Obtenu |
|---|---|---|
| 1 | `ALREADY_CLAIMED` | **`refused`** ✅ |

## Catégorie 2 — Panne réseau

| # | Test | Obtenu |
|---|---|---|
| 2 | Absence de réponse | **`unreachable`** ✅ |

## Catégorie 3 — Erreur interne

| # | Test | Obtenu |
|---|---|---|
| 3 | `error` non nul (`XX000`) | **`unreachable`** ✅ |

## Catégorie 4 — Réponse perdue

| # | Test | Obtenu |
|---|---|---|
| 4 | Serveur a validé, réponse perdue | **`unreachable`** ✅ |

**Limite documentée dans le code : le repli local peut créditer une seconde fois.**

## Contrat de réponse — la correction 1

| # | Test | Obtenu |
|---|---|---|
| 5 | `{ok:true}` **sans** `silver` | **`unreachable`** ✅ |
| 6 | `{silver:'800'}` chaîne | **`unreachable`** ✅ |
| 7 | Sans `shards` | **`unreachable`** ✅ |
| 8 | `silver: NaN` | **`unreachable`** ✅ |
| **9** | **`{silver:0, rubies:0, shards:0}`** | **`ok`** ✅ — **zéro légitime accepté** |
| 10 | `{silver:800, rubies:35, shards:25}` | **`ok`** ✅ |
| 11 | `{}` ni vrai ni faux | **`unreachable`** ✅ |
| 12 | Code inconnu `XX000` | **`unreachable`** ✅ |
| 13 | `SALE_TOO_LARGE` | **`refused`** ✅ |

**Le test 9 est le plus important : un gain réellement nul reste accepté. La validation ne confond pas `0` et « absent ».**

## Comportement des handlers

| # | Test | Obtenu |
|---|---|---|
| 14 | Quotidienne refusée → repli | **repli** ✅ |
| 15 | Permanente refusée → aucun crédit | **bloqué** ✅ |
| 16 | Succès → montants serveur | **ok, 800** ✅ |

## Contrat moral

| # | Test | Obtenu |
|---|---|---|
| 17 | `{rubies:25, shards:0}` | **`ok`** ✅ |
| 18 | `ALREADY_DECIDED` | **`refused`** ✅ |
| 19 | Sans `shards` | **`unreachable`** ✅ |
| 20 | Réponse absente | **`unreachable`** ✅ |

## Robustesse

| # | Test | Obtenu |
|---|---|---|
| 21 | Payload = chaîne | **`unreachable`** ✅ |
| 22 | Payload = tableau | **`unreachable`** ✅ |
| 23 | `silver: Infinity` | **`unreachable`** ✅ |

```
RESULTAT : 23/23 reussis — TOUS VERTS
```

---

# 3. TypeScript et build

| Contrôle | Résultat |
|---|---|
| `npx tsc -b --noEmit` | **0 erreur** |
| `npm run build` | **✅ succès** (2,92 s) |

---

# 4. Confirmation : ventes et combats intacts

Vérifié par `git diff` sur les lignes ajoutées et supprimées :

| Zone | Commande | Résultat |
|---|---|---|
| **Ventes** | `grep -iE "sellItem\|sellAllCommonRare\|callSellItems\|sellValue"` | **AUCUNE ligne** ✅ |
| **Crédits de combat** | `grep -E "combatCtx\.rewards\|next\.silver\|next\.rubies\|next\.soulShards\|applyXpGain"` | **AUCUNE ligne** ✅ |
| **`applyResourceWallet`** | `grep -E "const raise\|on ne baisse jamais\|server > prev"` | **AUCUNE ligne** ✅ |
| **Migrations** | `git status --short supabase/` | **vide** ✅ |
| Ancien contrat | `grep "await callClaimQuest\|await callMoralReward"` | **0 occurrence** ✅ |

## Non-régression sur ta sauvegarde

| | Valeur |
|---|---|
| Attaque | **407** ✅ |
| PV max | **2 492** ✅ |
| Armure | **283** ✅ |
| **Puissance** | **3 677** ✅ — identique à ta capture |
| Argent · Rubis · Éclats · Honneur | **13 609 · 256 · 247 · 148** ✅ |

```
RESULTAT : AUCUNE REGRESSION
```

---

# 5. Anomalies rencontrées

**Aucune anomalie de code.** Trois points à signaler :

### 5.1 `docs/` régénéré par le build

`npm run build` écrit dans `docs/`, conformément à la configuration du projet. Deux fichiers changent :

| Fichier | Cause |
|---|---|
| `docs/assets/index-DvG9iV7d.js` | ancien bundle **supprimé** |
| `docs/index.html` | nouvelle empreinte de fichier |

**Ce sont des artefacts, pas du code.** Ils sont inclus au commit pour que le dépôt reste cohérent. **Aucun déploiement n'a été lancé** : `docs/` ne sera publié qu'à ta demande.

### 5.2 Le bloc A1a représente 132 lignes

Mon estimation était de +118. L'écart vient des commentaires de documentation — notamment le bloc de limite assumée que tu as demandé d'inscrire dans le code.

### 5.3 Rappel de la limite d'A1a

**A1a ne protège pas contre la réponse perdue.** Si le serveur valide et que la réponse ne parvient pas, le repli local crédite une seconde fois. **Le serveur reste idempotent** : seule la copie locale peut doubler.

**A1a ferme le cas le plus courant — refus reçu. C'est A2 qui ferme la porte.**

---

# 6. Ce qui n'a pas été fait

| | |
|---|---|
| A1b (ventes) | ❌ **non commencé** |
| Migration `sell_items` (DISTINCT) | ❌ **non lancée** |
| Migration quelconque | ❌ aucune |
| Déploiement | ❌ aucun |
| Modification de `save_json` | ❌ aucune |
| `player_resources` | ❌ ni lu, ni écrit |
| Trône · clan · pureté · corruption · Citadelle | ❌ non touchés |
| `main` | ❌ intacte — `7173923` |

---

## Retour arrière

```bash
git revert <sha>
```

Un seul fichier source. Aucune migration, aucune donnée modifiée.

---

**A1a est appliqué et testé. J'attends ta validation avant A1b.**
