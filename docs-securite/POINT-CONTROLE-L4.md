# Point de contrôle — LOT L4 (choix moral)

**Date :** 2026-11-29
**Version :** V3 / lot L4
**Statut :** appliqué en base · compilé · **non déployé**

---

## 1. Ce que L4 règle

`claim_moral_reward` est maintenant appelée par le client. La V2 avait une vérification faible : l'étape devait exister au catalogue, **et c'est tout**. Un joueur pouvait prendre la récompense du choix moral de n'importe quelle étape, sans l'avoir terminée — y compris une étape jamais jouée.

**Deux contrôles ajoutés :**

| Contrôle | Détail |
|---|---|
| L'étape doit être un **boss d'acte terminé** | `c1_s3`, `c2_s3`, `c3_s3`, `c4_s3`, `c5_s3` — les 5 seules étapes à boss du contenu, et présentes dans `clearedStages` |
| Le choix ne doit pas déjà être exprimé | si `decidedBossShards` contient l'étape → `ALREADY_DECIDED` |

La protection définitive reste `claim_ledger` : **une récompense par étape, à vie**. Le choix moral alimente les points de pureté et de corruption (bloc de puissance, +4 % PV ou +5 % ATQ par point) : il ne doit pas être farmable.

---

## 2. Fichiers modifiés

| Fichier | Nature |
|---|---|
| `supabase/migrations/0012_moral_reward_hardening.sql` | **nouveau** — fonction durcie |
| `supabase/migrations/0012_down.sql` | **nouveau** — retour arrière |
| `src/App.tsx` | `callMoralReward` ajouté ; `handleChooseMoralAlignment` raccordé |
| `docs/assets/index-ERE2xV7_.js` | bundle reconstruit |

---

## 3. Migrations SQL

| Objet | Changement |
|---|---|
| `claim_moral_reward(text, text)` | **remplacée** — étape boss terminée + anti-double-choix |

Aucune table créée ou modifiée. Aucune ligne supprimée.

---

## 4. Gains raccordés : 4 sur 12

| Site | État |
|---|---|
| R7 `handleSellItem` | ✅ L1 |
| R8 `handleSellAllCommonRare` | ✅ L1 |
| R10 `handleClaimQuest` | ✅ L3 |
| **R6 `handleChooseMoralAlignment`** | ✅ **L4** |

Restent 8 : R1 campagne, R2 butin de gemmes, R3 arène, R4 boss, R5 trône, R9 citadelle.

---

## 5. Dépenses restantes : 19 sur 19

Aucune touchée.

---

## 6. Tests : 8 réussis, 0 échoué

| Test | Résultat |
|---|---|
| `c1_s3` terminé + pureté (cas réel) | +25 diamants ✅ |
| `c2_s3` **non terminé** | `STAGE_NOT_CLEARED` ✅ |
| `c1_s1` (pas un boss) | `NOT_A_BOSS_STAGE` ✅ |
| Choix « neutre » | `BAD_CHOICE` ✅ |
| Étape inexistante | `UNKNOWN_STAGE` ✅ |
| `c1_s3` rejoué, **autre** choix | `ALREADY_DECIDED` ✅ |
| `c1_s3` rejoué, même choix | `ALREADY_DECIDED` ✅ |
| **Joueur écrivant `claim_ledger`** | **`42501 permission denied`** ✅ |

Ce dernier test est le plus important : il prouve que **le registre lui-même est inviolable**, même par son propriétaire. Un joueur ne peut pas effacer sa réclamation pour la refaire.

**Compilation :** `tsc` et `build` sans erreur. Bundle contient `claim_moral_reward`, et toujours `claim_quest_reward`, `sell_items`, `claim_initial_crystals`.

---

## 7. Risques de compatibilité

| # | Risque | Gravité | État |
|---|---|---|---|
| R21 | Le client en production n'appelle pas encore → aucune régression | nul | — |
| R22 | `c1_s3` est le seul boss que tu as terminé : si tu avais déjà choisi côté client, le serveur refuserait | faible | vérifié : `decidedBossShards` est vide |
| R23 | `clearedStages` vit dans `save_json` → un joueur falsifiant cette liste pourrait débloquer le choix d'une étape non jouée | moyen | voir §8 |

**R23 — portée réelle :** le contrôle empêche le vol de récompense sur une étape jamais jouée dans les faits. Il ne résiste pas à un joueur qui falsifie **aussi** `clearedStages`. La fermeture complète demande V4 étendu aux compteurs.

---

## 8. ⚠️ Découverte importante : le portefeuille serveur est en retard

En lisant le portefeuille renvoyé par le serveur, une incohérence est apparue :

| | Serveur (`player_resources`) | Ta partie (`save_json`) |
|---|---|---|
| Argent | **5 524** | **7 809** |
| Diamants | **128** | **201** |
| Éclats | **111** | **107** |
| Honneur | 148 | 148 |

Dernière écriture serveur : **07:32:55**. Ton héros a été modifié à **08:21:41**.

**Diagnostic :** c'est le comportement documenté de `applyResourceWallet`, qui retient **la valeur la plus haute**. Tes gains locaux étant supérieurs, le serveur ne les a jamais écrasés — et ils ne lui ont jamais été transmis non plus, puisque les gains passent encore par le client.

**Ce n'est pas une perte de données.** Ta progression est intacte dans `save_json`. Mais **tant que ce décalage existe, les récompenses calculées par le serveur partiront de 5 524**, pas de 7 809.

**Conséquence concrète :** si tu réclames maintenant une quête, le serveur crédite ses 800 argent sur 5 524 → 6 324. Ton client, lui, retient la valeur la plus haute (7 809 + 800). Tu ne perds rien, mais les deux compteurs divergent de plus en plus.

**C'est le chantier à traiter avant de raccorder les gros gains.** Deux options, à décider ensemble :

1. **Migration de rattrapage unique** — une fonction, exécutée une fois, qui aligne `player_resources` sur `save_json` (avec plafond). Simple, immédiat.
2. **Raccordement de tous les gains d'abord** (L5, L2, L6) — la base se met à jour naturellement, mais il faut une règle de réconciliation.

Je recommande **l'option 1 avant L5**, sinon le premier combat raccordé créera un écart définitif.

---

## 9. État des sauvegardes

Aucune modification : tous les tests ont tourné en transaction annulée. Les 4 copies V0 et les 10 archives sont intactes.

---

## 10. Retour arrière

1. **Fonction** — `0012_down.sql` restaure la version V2. Immédiat.
2. **Code** — `git revert` du commit L4 + redéploiement.

Aucune donnée menacée : L4 crédite les mêmes montants et refuse seulement ce qui n'est pas mérité.

---

## 11. Déploiement : aucune action

Production inchangée : `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n`.

---

## 12. Ce que j'attends

- **L4 est-elle validée ?**
- **Le décalage du portefeuille (§8) : on fait la migration de rattrapage maintenant, ou on la planifie avec L5 ?**

Mon avis : **rattrapage maintenant**. C'est une fonction unique, testée, et elle est indispensable avant le premier gain important raccordé.

Ensuite, pour la suite des lots : **L6 (gemmes/fragments)**, qui demande deux tables serveur ; puis **L2 (réserves)**, qui exige d'abord un dépôt périodique.
