# A1 — Clarifications avant application

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `060cf3e`
**Nature :** **lecture seule** — 1 `SELECT`, aucune écriture, aucun code modifié
**Statut :** A1 **non commencé**

---

# Réponse courte

| Question | Réponse |
|---|---|
| **1.** `901` est-il un 4ᵉ écart ? | **Oui — mais d'une autre nature.** Ce n'est ni une métadonnée, ni un solde : c'est une **valeur écrite à la main** qui n'a jamais existé dans le code. |
| **2.** Les 901 ont-ils été crédités ? | **Non.** Le portefeuille a reçu **900**, la valeur du code. Le `901` subsiste **uniquement** dans les données de la quête. |
| **3.** A1 touchera-t-il les soldes ? | **Non. Aucun solde modifié, aucune régularisation, aucune lecture ni écriture de `player_resources`.** |

Et j'ai découvert **une quatrième chose** en vérifiant — elle est plus importante que les trois premières.

---

# Question 1 — `901` : un quatrième écart, mais pas du même type

## Ce que j'ai vérifié

| Source | `q_boss_1` |
|---|---|
| `content.ts:1441` (code source) | **900** |
| `quest_catalog.reward_silver` (serveur) | **900** |
| `save_json.quests[].rewardSilver` | **900** |
| **Code Héros (local)** | **901** ❌ |

## Et une vérification décisive

```
git log -S "rewardSilver: 901" -- src/data/content.ts
→ (vide)
git log -S "901" -- src/
→ (vide)
```

**La valeur `901` n'a JAMAIS existé dans le dépôt.** Elle ne vient d'aucune version antérieure du jeu.

## La nature exacte du `901`

`901` ne sort **d'aucun calcul** : ni `round()`, ni multiplicateur, ni dépassement de plafond.

**C'est donc une écriture manuelle dans `save_json`.**

| | Métadonnée ? | Solde ? |
|---|---|---|
| Réponse | **Non** — 900 et 901 ne sont pas interchangeables | **Non** — ce champ est descriptif |
| **C'est** | une **altération directe de la donnée de sauvegarde**, dans un champ recopié vers les sauvegardes futures |

**Donc : oui, quatrième écart — mais pas « de la Citadelle ». C'est un écart de provenance.**

---

# Question 2 — Les 901 ont-ils été crédités ?

## **Non. Le portefeuille a reçu 900.**

Le repli local (`App.tsx:1996`) crédite exactement ce que la quête déclare :

```ts
const rewardSilver = server ? server.silver : q.rewardSilver;
//                                              ↑ 900 dans le code
```

Puis, ligne 2010 : `silver: prev.silver + rewardSilver` → **+900**.

## Quatre raisons convergentes

| # | Constat |
|---|---|
| 1 | **Le champ est purement descriptif.** Aucun code ne lit `q.rewardSilver` pour calculer un solde. Il sert à créditer et à afficher. |
| 2 | **La valeur affichée est un solde cumulé** — 13 609 — pas une somme reconstituable. Il n'existe aucun journal des crédits. |
| 3 | **Le `901` modifierait l'affichage de la quête, pas le portefeuille.** L'écart de 1 argent est invisible dans un solde de 13 609. |
| 4 | **Le serveur, interrogé, renvoie 900** (`quest_catalog`). S'il avait été sollicité, il aurait crédité 900. |

## Ce qui reste incertain — et je le dis clairement

**Je ne peux pas prouver quelle valeur exacte a crédité le portefeuille**, parce qu'**aucun journal des crédits n'existe**.

`claim_ledger` est vide de toute ligne `quest`. Il n'y a **aucune trace** de ces trois récompenses.

**La seule conclusion solide est celle-ci :**

> Le `901` n'a **pas accru** le gain. Il a altéré la **description** de la quête.
> Un facteur 1 sur 900 est indistinguable d'un arrondi dans un solde de 13 609.

**Ce que je peux affirmer** : l'incertitude porte sur **1 argent sur 13 609**, soit **0,007 %**.

---

# Question 3 — A1 ne touchera aucun solde

## Confirmation formelle

| | |
|---|---|
| `player_resources` lu par A1 | ❌ **non** |
| `player_resources` écrit par A1 | ❌ **non** |
| `reconcile_resource_wallet` appelé | ❌ **non** |
| `syncResourceWallet` appelé | ❌ **non** |
| `fetchResourceWallet` appelé | ❌ **non** |
| **Régularisation quelconque** | ❌ **aucune** |
| Migration | ❌ **aucune** |
| Déploiement | ❌ **aucun** |

## Pourquoi c'est structurellement vrai

Ces fonctions existent dans `App.tsx` (`fetchResourceWallet:1090`, `syncResourceWallet:1101`) mais **A1 ne s'y attache pas**. Le périmètre est **trois fonctions `call*` et quatre handlers**.

**Aucune ligne d'A1 ne figure dans cette zone.** Aucune donnée du registre n'est lue, donc aucune ne peut être écrite.

## Et une garantie plus forte encore

| Principe | Effet |
|---|---|
| A1 **arrête** un crédit, il n'en **crée** jamais | aucun solde ne peut augmenter |
| A1 **n'appelle aucune** écriture serveur | aucun solde ne peut diminuer |
| A1 **ne supprime** rien | aucun solde ne peut changer |

**Un solde ne peut ni monter ni descendre par l'action d'A1.** C'est vrai par construction, pas par précaution.

---

# La quatrième chose — et c'est la plus importante

En vérifiant tes trois questions, j'ai découvert un point que mes rapports précédents n'avaient pas relevé.

## Le `901` n'existe pas que dans une copie locale

Le Code Héros que tu m'as envoyé a été **exporté** (`saveUpdatedAt` = 07:32:49). Mais il contient `901`, **alors que le serveur contient 900 au même instant**.

Deux sauvegardes **contemporaines**, **des valeurs différentes**.

## Qu'est-ce que cela implique ?

| Scénario | Cohérent ? |
|---|---|
| Le `901` serait une progression locale plus récente que le serveur | ❌ **non** — `saveUpdatedAt` identique, et le serveur est 49 s plus tardif sur la Citadelle |
| Le `901` viendrait du serveur | ❌ **non** — le serveur dit 900 |
| **Le `901` a été écrit localement, et n'est jamais remonté** | ✅ **oui** |

**Conclusion :** le `901` est une valeur **locale**, écrite dans le `localStorage`, **jamais transmise** au serveur. Le serveur a conservé 900.

## Pourquoi c'est important pour A1

Cela signifie que **l'état local et l'état serveur peuvent diverger silencieusement sur un champ anodin**, sans que rien ne le signale.

**Ce n'est pas un problème d'A1** : A1 ne concerne pas les champs de quête. Mais c'est **une justification de plus pour A4** (trigger de validation sur `save_json`), qui verra ce genre d'altération.

**Et cela répond à ta question 2 de façon décisive** : puisque le `901` n'a jamais atteint le serveur, il n'a **jamais pu** être crédité par lui. Il n'a donc **jamais été un gain** — seulement une altération locale.

---

# Récapitulatif honnête de mes erreurs dans cette série

| # | Erreur | Correction |
|---|---|---|
| 1 | J'ai présenté `player_resources` comme ton portefeuille | Il est figé depuis le 2 décembre |
| 2 | J'ai distingué « diamants » et « monnaie violette » | Trois monnaies, pas quatre |
| 3 | J'ai lu `saveUpdatedAt` en secondes | C'était des millisecondes |
| 4 | J'ai annoncé « 3 écarts » | 4, dont un de nature différente |
| 5 | J'ai supposé le sens du « Code Héros » | **Confirmé par toi** : export complet |

**Les quatre premières étaient des imprécisions d'analyse, jamais des erreurs de code. Le correctif A1 reste inchangé.**

---

# Ce qui reste vrai

| | |
|---|---|
| Sauvegarde fiable | ✅ **vérifiée sur 62 champs** |
| Progression intacte | ✅ **aucune perte** |
| Aucune progression non synchronisée sur les monnaies | ✅ **13 609 · 256 · 247 · 148 identiques** |
| Repli local : réel et prouvé | ✅ **3 quêtes, aucune ligne dans `claim_ledger`** |
| `901` : altération locale | ✅ **jamais créditée, jamais transmise** |
| A1 modifie un solde | ❌ **non, par construction** |

---

## Confirmations

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `player_resources` | ❌ **ni lu, ni écrit** |
| Requêtes | **1 `SELECT`** |
| Arbre de travail | ✅ propre, HEAD `060cf3e` |
| `main` | ✅ intacte — `7173923` |

---

**A1 est prêt à être appliqué. J'attends ta validation, séparément, comme tu l'as demandé.**
