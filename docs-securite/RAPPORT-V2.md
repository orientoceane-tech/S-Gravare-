# V2 — Rapport de livraison : complétude du grand livre

**Date :** 2026-11-29
**Migration :** `supabase/migrations/0009_server_ledger.sql` (+ `0009_down.sql`)
**Nature :** **additive pure**. Aucune fonction existante remplacée, aucune table de joueur modifiée, aucune ligne supprimée.
**Aucun client n'appelle encore ces fonctions** — c'est la V3. Le jeu se comporte exactement comme avant.

---

## 1. Ce que la V2 apporte

Cinq fonctions qui donnent au serveur les **moyens de calculer** un gain légitime. La V1 avait fermé les portes d'écriture ; elle ne savait pas encore payer une récompense.

| Fonction | Remplace | Ce que le serveur vérifie |
|---|---|---|
| `sell_items(p_items)` | `handleSellItem`, `handleSellAllCommonRare` | l'objet est au sac, **non équipé** ; `sellValue` vient de l'objet, pas du client ; l'objet est retiré |
| `harvest_reserve(p_kind)` | `handleHarvestCitadel`, `handleClaimThroneRubies` | le montant vient de `player_reserves`, remise à zéro atomique |
| `claim_quest_reward(p_quest_id)` | `handleClaimQuest` | quête au catalogue, objectif atteint, anti-rejeu par clé primaire |
| `claim_moral_reward(p_stage_id, p_choice)` | `handleChooseMoralAlignment` | étape réelle, une seule récompense par étape |
| `claim_combat_reward(p_combat_id, p_stage_id, p_nightmare)` | récompenses de combat | montants **calculés** depuis `campaign_stages`, `combat_id` unique, **XP + niveau attribués** |

Tables ajoutées : `player_reserves`, `claim_ledger`, `hero_xp`, `campaign_stages`, `quest_catalog`, `server_authority_flags`.

**Ton compte est administrateur**, comme tu l'as dit. Je n'ai donc pas eu à traiter le cas d'un compte non-admin pour cette version : les tests ont tous tourné sur ton identité réelle.

---

## 2. Test 7 — l'XP attribuée correctement (ta décision n°4)

C'est le test que la V1 n'avait pas pu traiter. Il passe.

| Cas | Attendu | Obtenu |
|---|---|---|
| `c1_s1` — 75 XP | niveau 1, 75 en réserve | ✅ |
| `c5_s3` Cauchemar — 11 700 XP | niveau 23, 872 restants | ✅ |
| Départ 92 000 XP au niveau 49 | niveau 50, réserve 0 | ✅ plafond respecté, excédent non conservé |

**Vérification à la main du second cas :** cumul d'XP pour atteindre le niveau 23 = 10 828. Or 11 700 − 10 828 = **872**. Le serveur trouve exactement 872.

**La courbe SQL est identique à la courbe TypeScript**, comparée valeur par valeur sur les niveaux 1 à 12 :
`20 / 49 / 83 / 120 / 159 / 202 / 246 / 292 / 340 / 390 / 441 / 493`.
Niveaux 30 et 49 vérifiés aussi. Ce n'est pas une approximation : c'est la même fonction.

---

## 3. Deux défauts que les tests ont trouvés

Je les signale parce qu'ils auraient cassé le jeu en V3, silencieusement.

**1. La récolte ne créditait rien.** J'avais écrit `UPDATE … RETURNING amount`. Or `RETURNING` renvoie la **nouvelle** valeur — donc 0, puisque c'est 0 que j'écrivais. La fonction rendait toujours `harvested: 0`. Corrigé par un `SELECT … FOR UPDATE` puis une remise à zéro : la récolte verse bien 1 234, et le second appel rend 0.

**2. Cinq quêtes manquaient au catalogue.** Ton compte porte **10 quêtes** : 5 normales (`q_*`) et 5 **journalières** (`qd_*`). Mon premier catalogue n'en listait que 5. En V3, les quêtes quotidiennes auraient été refusées (`UNKNOWN_QUEST`) et n'auraient plus rien rapporté. Les 5 quotidiennes sont ajoutées.

Ce second point mérite d'être souligné : je ne l'ai vu **que** parce que j'ai regardé ta sauvegarde réelle. Le plan ne le mentionnait pas.

---

## 4. Correction d'une erreur du plan (risque R10)

Le plan annonçait que le plafond « quête » de 2 000 avait « une marge ×16 » sur la plus grosse quête (120 Éclats). **C'est exact pour les quêtes, mais faux pour les combats.**

Les plafonds enregistrés en migration 0006 (XP 4 000, argent 8 900, diamants 55, Éclats 68) correspondaient à l'étage **c5_s2**, pas au sommet du contenu. L'étage final **c5_s3** rapporte **6 500 XP, 15 000 argent, 150 diamants, 120 Éclats**.

Avec les anciens plafonds, la récompense de l'étage final aurait été **refusée en bloc** — `REWARD_OUT_OF_BOUNDS`. Le joueur terminant le jeu n'aurait rien touché.

Plafonds corrigés depuis `content.ts` : **6 500 / 15 000 / 150 / 120**.

---

## 5. Les 8 tests obligatoires — état

| # | Test | V1 | V2 |
|---|---|---|---|
| 1 | Augmenter ses propres devises | ✅ | ✅ |
| 2 | Modifier les ressources d'autrui | ✅ | ✅ |
| 3 | Récompense réclamée deux fois | ✅ | ✅ **quête, combat, choix moral, combat rejoué** |
| 4 | Équipement inexistant démantelé | ✅ | ✅ + vente |
| 5 | Équipement équipé démantelé | ✅ | ✅ + **vente d'un objet équipé refusée** |
| 6 | Gains et dépenses légitimes | ✅ | ✅ 5 sources payantes testées |
| 7 | **XP correctement attribuée** | ⏸️ | ✅ **traité** |
| 8 | Sauvegardes conservées | ✅ | ✅ |

**26 contrôles en V2, tous verts.** Détail en fin de `0009_server_ledger.sql`.

---

## 6. État de ton compte — après tous les tests

| | Repère T20 | Après V2 |
|---|---|---|
| Argent | 5 524 | **5 524** |
| Diamants | 128 | **128** |
| Éclats d'Âme | 111 | **111** |
| Honneur | 148 | **148** |
| Niveau / XP | 3 / 228 | **3 / 228** |
| Équipés | 8 | **8** |
| Au sac | 0 | **0** |
| Cristaux | fer 6, acier 2 | **inchangés** |

Tous les tests ont tourné dans des transactions annulées. Deux tables auxiliaires avaient gardé des traces (`player_reserves`, `hero_xp`) : **nettoyées**. `claim_ledger` est vide.

---

## 7. La limite que la V2 ne franchit pas

`claim_combat_reward` **ne peut pas vérifier qu'un combat a eu lieu**. Sans serveur de combat (V5), il garantit seulement :
- qu'une étape **réelle** est payée au **tarif réel** ;
- qu'un même identifiant de combat ne paie **qu'une fois**.

Un joueur forgeant des identifiants neufs sur des étages réels serait encore payé. **Fermeture partielle, pas totale.** C'est structurel, et c'est documenté dans la fonction.

---

## 8. Ce qui reste à faire

- **V3** — brancher les 5 fonctions dans le client, par lots, derrière les drapeaux `server_authority_flags` (tous à `false` aujourd'hui). 6 gains, 18 dépenses.
- **V4** — `guard_save_json` : ferme F1, rend `save_json` non falsifiable.
- **V5** — serveur de combat (hors périmètre, à planifier).

Avant de passer à la V3, je te recommande un test manuel du jeu en ligne : la production n'a pas bougé (V2 n'a rien changé pour le joueur), et il faut confirmer qu'aucune fonctionnalité ne s'est cassée en voyant le jeu tourner.

**https://s-gravare.vercel.app**
