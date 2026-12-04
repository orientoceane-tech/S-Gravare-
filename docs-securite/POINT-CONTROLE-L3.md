# Point de contrôle — LOT L3 (récompenses de quête)

**Date :** 2026-11-29
**Version :** V3 / lot L3
**Statut :** appliqué en base · compilé · **non déployé**

---

## 1. Ce que L3 règle

`claim_quest_reward` est maintenant appelée par le client. Le serveur choisit seul le montant et vérifie l'objectif.

**Deux défauts sérieux ont été trouvés en préparant ce lot** — et l'un d'eux aurait coûté 5 quêtes à chaque joueur.

### Défaut 1 — les quêtes journalières seraient mortes à vie

`claim_ledger` avait pour clé `(user_id, 'quest', 'qd_camp')`. Or l'identifiant d'une journalière est **toujours le même** : `qd_camp`. La première réclamation aurait fermé la quête **définitivement**, tous les jours suivants.

Le joueur aurait perdu ses **5 quêtes journalières**, sans aucun message d'erreur. La clé devient `qd_camp:2026-11-29` — **une récompense par jour**, pas une par vie.

La date est celle du **serveur**. Si j'avais accepté une date du client, il suffisait de changer son horloge pour réclamer en boucle.

### Défaut 2 — les conditions n'étaient pas vérifiées

La V2 comparait `current` (un champ que le client écrit) à la cible. Un joueur mettant `current: 999` réclamait tout.

Le serveur vérifie désormais sur les **compteurs réels** :

| Catégorie | Compteur réel |
|---|---|
| Campaign | nombre d'étages terminés (`clearedStages`) |
| Arena | victoires d'arène cumulées (`arenaWins`) |
| Boss | attaques de boss du jour (`worldBossAttacksToday`) |
| Forge | somme des raffinages effectués |
| Citadel | somme des niveaux de bâtiment gagnés |

---

## 2. Fichiers modifiés

| Fichier | Nature |
|---|---|
| `supabase/migrations/0011_quest_reward_hardening.sql` | **nouveau** — fonction durcie + colonne `daily` |
| `supabase/migrations/0011_down.sql` | **nouveau** — retour arrière |
| `src/App.tsx` | `callClaimQuest` ajouté ; `handleClaimQuest` raccordé |
| `docs/assets/index-DG7iIrsR.js` | bundle reconstruit |

Aucun autre fichier touché.

---

## 3. Migrations SQL

| Objet | Changement |
|---|---|
| `quest_catalog` | **colonne `daily`** ajoutée (booléen, défaut `false`) ; 5 journalières marquées `true` |
| `claim_quest_reward(text)` | **remplacée** — objectif vérifié + clé journalière datée |

Aucune table créée. Aucune ligne supprimée. Aucune donnée de joueur modifiée par la migration.

---

## 4. Gains raccordés : 3 sur 12

| Site | État |
|---|---|
| R7 `handleSellItem` | ✅ L1 |
| R8 `handleSellAllCommonRare` | ✅ L1 |
| **R10 `handleClaimQuest`** | ✅ **L3** |

Les 9 restants : R1 campagne, R2 butin de gemmes, R3 arène, R4 boss, R5 trône, R6 moral, R9 citadelle. **Aucun n'a disparu.**

---

## 5. Dépenses restantes : 19 sur 19

Aucune dépense raccordée (L7 les couvre). **Aucune n'a été touchée ni supprimée.**

---

## 6. Tests : 9 réussis, 0 échoué

Les tests utilisent tes **vraies données** (3 étages, 2 victoires d'arène, 2 attaques de boss, 2 raffinages), ce qui permet de tester du légitime et pas seulement des refus.

| Test | Résultat |
|---|---|
| `q_camp_3` réelle (3/3) | 800 argent, 35 diamants, 25 Éclats, 4 Fer + 1 Acier ✅ |
| `qd_camp` journalière, 1ᵉʳ appel | 250 argent + 2 Fer ✅ |
| **Falsification `current` 99, compteur réel 0** | `OBJECTIVE_NOT_REACHED` (actual 0) ✅ |
| **Falsification d'une journalière** | `OBJECTIVE_NOT_REACHED` ✅ |
| `qd_camp` 2ᵉ appel, même jour | `ALREADY_CLAIMED` ✅ |
| `q_boss_1` 2ᵉ appel | `ALREADY_CLAIMED` ✅ |
| Quête inconnue | `UNKNOWN_QUEST` ✅ |
| `anon` sur `claim_quest_reward` | `EXECUTE = false` ✅ |
| L1 (`sell_items`) non régressé | fonctionne ✅ |

**Compilation :** `tsc` sans erreur, `build` sans erreur. Bundle vérifié : contient `claim_quest_reward`, `p_quest_id`, et toujours `sell_items` + `p_mode`.

---

## 7. Risques de compatibilité

| # | Risque | Gravité | État |
|---|---|---|---|
| R17 | Quête journalière déjà réclamée aujourd'hui avant L3 → le `claim_ledger` est vide, donc pas de conflit | faible | vérifié : table vide |
| R18 | Le client en production n'appelle pas encore : aucune régression possible | nul | — |
| R19 | Objectif vérifié plus strict que l'ancien `current` → un joueur pourrait voir une quête « validée à l'écran » refusée | **moyen** | voir ci-dessous |
| R20 | Repli local si serveur injoignable : double paiement possible (serveur + local) en cas de réponse perdue | **moyen** | voir ci-dessous |

**R19 — à connaître :** l'affichage du client incrémente `current` dans certains cas où le compteur réel ne bouge pas (par exemple une quête de catégorie `campaign` déclenchée par un mode de combat autre que la campagne). Le serveur, lui, refuse. C'est **plus strict mais correct** — le joueur ne perd rien, il ne gagne simplement plus ce qu'il n'a pas mérité.

**R20 — le vrai risque :** si le serveur répond mais que la réponse se perd (réseau), le client retombe sur le calcul local et paie une deuxième fois. Le `claim_ledger` empêchera un troisième appel, mais ce doublon ponctuel existe. **Correctif prévu en L4+** : mémoriser l'identifiant de la requête pour rendre l'appel idempotent. À traiter avant la bascule finale.

---

## 8. État des sauvegardes

| | Valeur |
|---|---|
| Argent | 7 809 |
| Diamants | 201 |
| Éclats | 107 |
| Honneur | 148 |
| Niveau / XP | 9 / 146 |
| Équipés | 8 |
| Au sac | 4 objets verts |

**Identique à l'état de jeu réel.** Tous les tests ont tourné en transaction annulée. `claim_ledger` est vide, les autres tables de test aussi.

Les 4 copies V0 et les 10 archives sont intactes.

---

## 9. Retour arrière

**Deux niveaux :**

1. **Fonction** — rejouer `0011_down.sql` : `claim_quest_reward` revient à la version V2 (sans vérification de compteur, clé simple). Immédiat.
2. **Code** — `git revert` du commit L3 + redéploiement. Le client revient au calcul local seul.

La colonne `quest_catalog.daily` est conservée par le retour arrière : la retirer n'apporterait rien et effacerait une information de catalogue.

**Aucune donnée de joueur n'est menacée** : L3 crédite les mêmes montants qu'avant, et refuse seulement ce qui n'était pas mérité.

---

## 10. Déploiement : aucune action

Production inchangée : `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n`.

La base est modifiée, mais le client en production **n'appelle pas** `claim_quest_reward` — il garde l'ancien chemin local. Aucun risque.

---

## 11. Ce que j'attends

- **L3 est-elle validée ?**
- **Prochain lot ?** Mon ordre conseillé : **L4 (choix moral)** — même structure que L3, déjà testée en V2, une seule récompense par étape, aucune dépendance. Puis **L6 (gemmes/fragments)**, qui demande deux tables serveur. **L2 (réserves) en dernier parmi les gains** : la réserve n'est pas alimentée en base, il faut d'abord ajouter un dépôt périodique, sinon la récolte paierait toujours 0.
