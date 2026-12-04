# Point de contrôle — LOT L1 (ventes au forgeron)

**Date :** 2026-11-29
**Version :** V3 / lot L1
**Statut :** appliqué en base · compilé · **non déployé** (en attente de ta validation)

---

## 1. Correction exigée : `sell_items` crédite les 2 Éclats

**Migration 0010.** La fonction accepte maintenant un second paramètre `p_mode` (`'single'` ou `'bulk'`).

**Le point de sécurité :** le client n'envoie **pas** le nombre d'Éclats. Il indique seulement lequel des deux gestes il fait, et le **serveur applique sa propre règle** :

| Mode | Règle serveur |
|---|---|
| `bulk` | 2 Éclats par objet, **et uniquement** des objets `white` ou `green` (le serveur revérifie la rareté lui-même) |
| `single` | Aucun Éclat, n'importe quelle rareté |

Si j'avais accepté un paramètre « Éclats par objet » venu du client, un joueur aurait envoyé 1 000 et se serait crédité une fortune. C'est exactement ce que tu m'as demandé d'éviter.

---

## 2. Fichiers modifiés

| Fichier | Nature |
|---|---|
| `supabase/migrations/0010_sell_items_shards.sql` | **nouveau** — fonction corrigée |
| `src/App.tsx` | `callSellItems` ajouté ; `handleSellItem` et `handleSellAllCommonRare` raccordés |
| `docs/assets/index-B0EjTCLr.js` | bundle reconstruit |

**Aucun autre fichier touché.** Pas de modification de `supabaseCloud.ts`, `cloudSaveService.ts` ni d'un composant.

---

## 3. Fonctions SQL concernées

| Fonction | État |
|---|---|
| `sell_items(jsonb, text)` | **remplacée** (crédite argent + Éclats) |
| `sell_items(jsonb)` — ancienne signature | **supprimée** (une seule surcharge, pas d'ambiguïté) |
| Toutes les autres (`harvest_reserve`, `claim_*`, `apply_resource_op`…) | **inchangées** |

Aucune table créée, modifiée ou supprimée.

---

## 4. Gains raccordés

| # | Handler | Avant | Après |
|---|---|---|---|
| R7 | `handleSellItem` | argent calculé par le client | argent lu sur l'objet **par le serveur** |
| R8 | `handleSellAllCommonRare` | argent + `length*2` Éclats, côté client | **2 Éclats/objet calculés par le serveur** |

**Les 10 autres points de gain restent inchangés** (R1-R6, R9, R10, butin de gemmes, arène/boss). Aucun n'a été touché, aucun n'a disparu.

**Dépenses :** 0 raccordée dans ce lot (L7 les couvre). Les 19 points de dépense sont intacts.

---

## 5. Tests

### Réussis — 8

| Test | Résultat |
|---|---|
| Lot de 3 objets blancs/verts (45+130+25) | **200 argent + 6 Éclats** ✅ = `3 × 2` |
| Lot contenant un objet violet | `NOT_RECYCLABLE` ✅ |
| Mode inconnu (`'gratuit'`) | `BAD_MODE` ✅ |
| Vente unitaire d'un violet | 900 argent, **0 Éclat** ✅ |
| Ancien appel `sell_items('[ids]')` sans mode | fonctionne (défaut `single`) ✅ |
| Lot sur **4 objets verts réels** du sac | **535 argent + 8 Éclats** ✅ = `4 × 2` |
| `anon` sur `sell_items` | `EXECUTE = false` ✅ |
| Objet équipé / inexistant / liste vide | `ITEM_EQUIPPED` / `ITEM_NOT_FOUND` / `NO_ITEMS` ✅ (V2, non régressés) |

### Échoués — 0

### Compilation

- `npx tsc -b` : **aucune erreur**
- `npm run build` : **succès**
- Bundle vérifié : contient `sell_items` et `p_mode`

---

## 6. Erreurs de compatibilité

**Aucune détectée.**

Le repli local est conservé : si le serveur est injoignable, l'ancien calcul reprend. Un joueur hors ligne peut toujours vendre. C'est la règle « ne désactiver aucune fonctionnalité avant que son remplacement soit opérationnel ».

**Une limite à connaître :** quand le serveur répond, le solde local peut sembler « sauter » d'un instant, parce que la valeur serveur remplace la valeur locale. C'est voulu — `applyResourceWallet` retient la plus haute. L'écart se résorbe à la synchronisation suivante.

---

## 7. État des sauvegardes

**Tu as joué entre-temps — et c'est une bonne nouvelle.**

| | Repère T20 (07:53) | Maintenant (08:21, par toi) |
|---|---|---|
| Argent | 5 524 | **7 809** |
| Diamants | 128 | **201** |
| Éclats | 111 | **107** |
| Honneur | 148 | 148 |
| Niveau / XP | 3 / 228 | **9 / 146** |
| Équipés | 8 | 8 |
| Au sac | 0 | **4 objets verts** |

Ces changements datent de **08:21:41**, soit après mes tests V2 (08:13) et avant les tests L1 (13:13). **Ce sont tes données de jeu réelles, pas une fuite de mes tests.**

Je l'ai vérifié explicitement : `claim_ledger`, `player_reserves`, `hero_xp`, `dismantled_items` et `initial_crystal_claims` sont **tous vides**. Aucune transaction de test n'a été validée.

Les 4 copies V0 et les 10 archives sont intactes. Ton état d'avant (5 524 / niveau 3) reste restaurable via `CloudAccountModal` ou `sgv_backup_2026_11`.

---

## 8. Retour arrière

**Trois niveaux, du plus rapide au plus complet :**

1. **Drapeau** — non applicable ici : L1 n'est pas piloté par un drapeau (le repli local joue ce rôle). Si tu veux un drapeau, je l'ajoute.
2. **Fonction** — rejouer la définition de la V2 (conservée dans `0009_server_ledger.sql`, section 7.1). Immédiat.
3. **Code** — `git revert` du commit L1 + redéploiement. Le client revient au calcul local seul.

Aucune donnée de joueur n'est menacée par un retour arrière : L1 ne fait que créditer les mêmes montants qu'avant.

---

## 9. Déploiement : aucune action faite

La production tourne toujours sur `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n`. Le bundle L1 est compilé et commité, **pas déployé**.

**À noter :** la base est modifiée (migration 0010 appliquée). Le client en production n'appelle pas encore `sell_items` — il utilise l'ancien chemin local. Il n'y a donc **aucun risque** à laisser la production en l'état.

---

## 10. Ce que j'attends

Conformément à ta règle « après chaque lot, arrête-toi » :

- **L1 est-elle validée ?**
- **Prochain lot : L2 (réserves), L3 (quêtes), L4 (choix moral) ou L6 (gemmes/fragments) ?**

Mon avis : **L3 (quêtes)** est le lot le plus sûr et le plus rapide — `claim_quest_reward` est déjà testée, le catalogue serveur porte les 10 quêtes, et il n'y a aucune dépendance externe (contrairement à L2 qui exige un dépôt périodique des réserves).
