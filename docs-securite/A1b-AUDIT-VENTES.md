# A1b — Audit détaillé des ventes

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `a39266b`
**Nature :** **lecture seule intégrale** — aucune modification de code, aucune migration, aucun déploiement
**Statut :** plan présenté, **en attente de ta validation**

---

# Résumé pour décision

**A1b est applicable sur quêtes permanentes et alignement moral. Sur les ventes, le raisonnement d'A1a ne se transpose pas à l'identique — et j'ai trouvé deux faits qui changent le calcul.**

| # | Découverte | Conséquence |
|---|---|---|
| **1** | Le repli local des ventes **retire l'objet même quand le serveur a échoué** | Un refus serveur **n'annule pas la vente** : elle se poursuit localement |
| **2** | **La vente groupée est déjà cassée au-delà de ~30 objets** (plafond `salvage` = 5 000) | Le serveur refuse, le repli local retire **tous** les objets. **Perte réelle dès aujourd'hui** |

**La découverte 2 est une perte de données en production, indépendante d'A1b.** Elle existe avant A1b et ne serait pas aggravée par lui — mais A1b serait l'occasion de la corriger.

**Conclusion :** A1b est faisable et sûr, **à condition** de traiter ensemble le sort de la vente groupée refusée.

---

# 1. Champs de sauvegarde concernés

## 1.1 Champs lus

| Champ | Usage dans les ventes |
|---|---|
| `inventory[]` | **le seul champ modifiable** |
| `inventory[].id` | identifiant envoyé au serveur |
| `inventory[].rarity` | filtre de la vente groupée (`white` / `green`) |
| `inventory[].sellValue` | **prix crédité par le repli local** |
| `silver` | crédit du repli |
| `soulShards` | crédit du repli (vente groupée uniquement) |

## 1.2 Champ modifié

| Champ | Modification |
|---|---|
| `inventory` | **retrait des objets vendus** — c'est le seul effet réel |

## 1.3 Champs **non** concernés

`socketedGems` · `equipped` · `gemsInventory` · `crystalInventory` · `training` · les monnaies de combats · le Trône · le clan.

**A1b ne touche qu'un tableau et deux soldes, dans un seul chemin d'exécution.**

## 1.4 Le contrat serveur exact

`claim_sell_items` renvoie :

```
ok, mode, sold, silver, shards, wallet
```

*(vérifié en `0010:151` — le champ s'appelle `sold`, pas `count`)*

---

# 2. Le faits qui changent le raisonnement

## 2.1 Le repli local n'est pas un simple crédit

```ts
// App.tsx:1388-1392 — handleSellItem, chemin de repli
setState((prev) => ({
  ...prev,
  silver: prev.silver + target.sellValue,
  inventory: prev.inventory.filter((i) => i.id !== itemId),   // ← RETIRE AUSSI
}));
```

**Le repli ne se contente pas de créditer : il retire l'objet.**

À comparer avec les quêtes, où le repli ne créditait « que » l'argent :

| | Repli quête | Repli vente |
|---|---|---|
| Crédite | ✅ | ✅ |
| **Retire un objet** | ❌ non | ✅ **oui** |

**Conséquence :** un refus serveur sur une vente **ne peut pas** être traité comme sur une quête. Sur une quête, bloquer le repli ne fait que refuser l'argent. Sur une vente, bloquer le repli **laisse l'objet en place** — ce qui est le comportement correct, mais change la nature de l'intervention.

## 2.2 La vente groupée peut dépasser le plafond serveur

`sell_items` refuse si le total dépasse `resource_sources.salvage` = **5 000 argent** :

```sql
IF v_total > (SELECT max_amount FROM public.resource_sources WHERE source_id = 'salvage') THEN
  RETURN jsonb_build_object('ok', false, 'error', 'SALE_TOO_LARGE', 'max', …);
```

Or `sellValue = round(45 × statMult × (1 + (niveau−1) × 0,22))`. Pour un objet **vert** (`statMult = 1,38`) :

| Niveau du héros | Objet vert | Objets pour dépasser 5 000 |
|---|---|---|
| 1 | 62 | **81** |
| **9 (ton niveau)** | **171** | **30** |
| 20 | 322 | 16 |
| 30 | 458 | 11 |
| 50 | 732 | **7** |

## 2.3 Ce qui se passe aujourd'hui dans ce cas

1. Le joueur a **30 objets verts** ;
2. il clique **« Tout recycler »** ;
3. le serveur calcule 5 130 > 5 000 → **`SALE_TOO_LARGE`** ;
4. le client reçoit un refus, `callSellItems` renvoie `null` ;
5. **le repli local retire les 30 objets** et crédite 5 130 localement.

**Le joueur a bien son argent en local. Le serveur, lui, garde les objets.**

**Tant que `save_json` fait foi, le joueur ne perd rien.** Mais **les deux sources divergent**, et `player_resources` n'a rien reçu.

### Est-ce une perte aujourd'hui ?

| | |
|---|---|
| Perte immédiate | ❌ non — `save_json` fait foi |
| **Divergence durable** | ✅ **oui** |
| Risque futur | ⚠️ **si A6 ou A5 arrive sans corriger ce cas, la vente refusée deviendrait une perte** |

**C'est un risque de conception, pas encore un incident.** Je le signale parce qu'A1b est précisément l'endroit où il faut décider quoi faire.

## 2.4 Aucune vente n'est encore enregistrée

```sql
SELECT count(*) FROM public.dismantled_items;   →  0
```

**Zéro vente enregistrée.** `dismantled_items` existe pourtant depuis 0008 et sert d'anti-rejeu — **mais `sell_items` ne l'écrit pas** (`grep -c` → 0).

**Il n'existe donc aucun historique des ventes.** Impossible de savoir combien ont été créditées, ni lesquelles ont divergé.

---

# 3. Règles de validation serveur envisagées

## 3.1 Le contrat de `sell_items`

```ts
type SellPayload = {
  silver: number;
  shards: number;
  wallet?: ResourceWalletRow;
};

const isValidSellPayload = (p: any): p is SellPayload =>
  p !== null && typeof p === 'object' &&
  isNumberField(p.silver) &&
  isNumberField(p.shards);
```

**Même logique qu'A1a :** `{ok:true}` sans `silver` n'est pas une vente à 0, c'est une réponse tronquée.

## 3.2 La classification

| Réponse | Issue | Effet |
|---|---|---|
| `ok:true` + contrat complet | `ok` | crédit serveur, retrait local |
| `ok:false` + code connu | `refused` | **voir §3.3** |
| `ok:false` + `SALE_TOO_LARGE` | `refused` | **voir §3.3 — cas spécifique** |
| Erreur réseau / PostgreSQL / interne | `unreachable` | **repli actuel conservé** |
| `ok:true` incomplet | `unreachable` | repli actuel conservé |

## 3.3 Le point qui exige ta décision

**Sur un refus, que faire de l'objet ?** Trois options :

### Option A — Bloquer le repli entièrement

| | |
|---|---|
| Effet | aucun crédit, **objet conservé** |
| Avantage | se comporte comme A1a |
| **Inconvénient** | sur `SALE_TOO_LARGE`, le joueur **ne peut plus jamais** vendre son lot > 30 objets |

**Régression certaine** : la vente groupée devient impossible dès le niveau 9.

### Option B — Bloquer le repli, sauf `SALE_TOO_LARGE`

| | |
|---|---|
| Effet | refus bloqués, **sauf le dépassement de plafond** qui conserve le repli |
| Avantage | pas de régression sur la vente groupée |
| Inconvénient | un trou subsiste sur ce seul cas |

### Option C — **Bloquer le repli et corriger la vente groupée côté client**

Envoyer les objets **par lots** ne dépassant jamais 5 000, ou plafonner la sélection.

| | |
|---|---|
| Effet | plus aucune vente refusée pour dépassement |
| Avantage | **le trou disparaît**, pas seulement contourné |
| Inconvénient | change le comportement visible (une vente groupée peut devenir deux appels) |

**Ma recommandation : C, avec B comme filet.** Les lots garantissent que le serveur accepte ; B garantit qu'un cas imprévu ne devient pas une perte.

---

# 4. Données à protéger sans empêcher la progression légitime

| Donnée | À protéger de | Sans empêcher |
|---|---|---|
| `inventory` | retrait local sans vente réelle | la vente légitime |
| `silver` | crédit local sur refus | le crédit normal |
| `soulShards` | idem (mode `bulk`) | idem |
| **Vente groupée > 5 000** | refus serveur | **la vente par lots** |

## Règle directrice

> **Un refus serveur ne doit jamais retirer un objet.**
> Un objet retiré sans crédit serveur est une perte en puissance.

**C'est la règle d'A1b.** Elle est plus stricte que celle d'A1a, parce qu'une vente déplace **un bien** et pas seulement de la monnaie.

---

# 5. Risques

| # | Risque | Gravité | Parade |
|---|---|---|---|
| 1 | Vente groupée bloquée au-delà de 5 000 | 🔴 **régression** | option C (lots) |
| 2 | Objet retiré sur refus | 🟠 perte de bien | bloquer le repli |
| 3 | **Réponse perdue** : serveur a vendu, client replie | 🟠 double crédit local | **limite assumée**, cf. §6 |
| 4 | Vente partielle si un lot échoue en cours de route | 🟠 incohérence | traiter les lots séquentiellement, s'arrêter au premier échec |
| 5 | `SALE_TOO_LARGE` mal classé | 🟠 repli crédite un refus | **déjà corrigé** — le code est dans `BUSINESS_REFUSALS` depuis A1a |
| 6 | Objet vendu sur un autre appareil entre-temps | 🟢 | `ITEM_NOT_FOUND` → refus, objet retiré localement ? **à trancher** |

## Le point 6 mérite attention

Si l'objet n'existe plus côté serveur (`ITEM_NOT_FOUND`), **le retirer localement est correct** — il a déjà été vendu ailleurs. **Mais le bloquer aussi.** C'est un cas où le refus justifie le retrait sans crédit.

**Il faut donc une exception à la règle du §4** : `ITEM_NOT_FOUND` → retirer localement, ne rien créditer.

---

# 6. Risque de perte de progression ou de régression

## 6.1 Perte de progression

| Scénario | Avant A1b | Après A1b |
|---|---|---|
| Refus `ITEM_EQUIPPED` | objet **retiré** + argent crédité | objet **conservé**, pas de crédit — **correct** |
| Refus `NOT_RECYCLABLE` | objet **retiré** + argent crédité | objet **conservé** — **correct** |
| Refus `SALE_TOO_LARGE` | 30 objets **retirés** + crédit local | **selon l'option retenue** |
| Refus `ITEM_NOT_FOUND` | objet retiré + crédit local | objet retiré, **pas de crédit** |
| Panne réseau | repli actuel | **repli actuel — inchangé** |

**A1b réduit le nombre de cas où un objet disparaît sans vente réelle.** C'est un gain net.

## 6.2 Régression fonctionnelle

**Une seule, et elle est sérieuse : la vente groupée au-delà de 5 000.**

C'est pourquoi l'option C n'est pas optionnelle : sans elle, A1b **casse une fonctionnalité existante** à partir du niveau 9.

## 6.3 Risque de réponse perdue

**Même limite qu'A1a, mais avec une conséquence différente :**

| | Quête | Vente |
|---|---|---|
| Serveur a agi, réponse perdue | crédit en double | **crédit en double ET objet vendu des deux côtés** |
| Le serveur peut-il rejouer ? | non (`claim_ledger`) | **non** — `ITEM_NOT_FOUND` |

**Pas d'aggravation** : le serveur reste protégé. Seule la copie locale peut doubler.

---

# 7. Fichiers et fonctions qui seraient modifiés

| Fichier | Fonction | Nature |
|---|---|---|
| **`src/App.tsx`** | `callSellItems` | retour typé `CallOutcome<SellPayload>` |
| **`src/App.tsx`** | `handleSellItem` | refus → pas de crédit, objet conservé |
| **`src/App.tsx`** | `handleSellAllCommonRare` | refus → pas de crédit ; **découpage en lots** |
| **`src/App.tsx`** | types `SellPayload`, `isValidSellPayload` | ajout |
| `src/App.tsx` | `BUSINESS_REFUSALS` | **déjà prêt** — `SALE_TOO_LARGE` inclus par A1a |

**Un seul fichier. Aucune migration.**

## Ce qui ne serait pas modifié

`applyResourceWallet` · les crédits de combat · `player_resources` · la persistance · le Trône, le clan, la pureté, la corruption, la Citadelle · `sell_items` côté serveur.

---

# 8. Tests nécessaires

## 8.1 Sur le contrat

| # | Test | Attendu |
|---|---|---|
| 1 | `{ok:true, silver, shards}` | `ok` |
| 2 | `{ok:true}` sans `silver` | `unreachable` |
| 3 | `{ok:true, silver:'100'}` chaîne | `unreachable` |
| 4 | `{silver:0, shards:0}` | **`ok`** — zéro légitime |
| 5 | `{ok:false, error:'ITEM_EQUIPPED'}` | `refused` |
| 6 | `{ok:false, error:'SALE_TOO_LARGE'}` | `refused` |
| 7 | code inconnu | `unreachable` |

## 8.2 Sur le comportement

| # | Test | Attendu |
|---|---|---|
| 8 | Refus `ITEM_EQUIPPED` | **objet conservé**, aucun crédit |
| 9 | Refus `NOT_RECYCLABLE` | **objet conservé**, aucun crédit |
| 10 | Refus `ITEM_NOT_FOUND` | objet retiré, **aucun crédit** |
| 11 | Panne réseau | **repli conservé — objet retiré ET crédité** |
| 12 | Réponse perdue | repli — **limite déclarée** |

## 8.3 Sur la vente groupée

| # | Test | Attendu |
|---|---|---|
| 13 | 10 objets, total < 5 000 | **un seul appel**, succès |
| 14 | **30 objets, total > 5 000** | **découpé en lots**, chacun < 5 000 |
| 15 | 100 objets | lots multiples, tous acceptés |
| 16 | Un lot échoue en cours | **arrêt**, les lots précédents restent vendus |
| 17 | Inventaire vide | aucun appel |

## 8.4 Sur une sauvegarde réelle

| # | Test | Critère |
|---|---|---|
| 18 | Charger **ta sauvegarde** (4 objets) | puissance **3 677**, soldes **13 609 · 256 · 247 · 148** |
| 19 | Vente d'un objet de l'inventaire | crédit = `sellValue`, objet retiré |
| 20 | `npx tsc -b --noEmit` | 0 erreur |
| 21 | `npm run build` | succès |
| 22 | `git diff` | **aucune ligne** des combats ni d'`applyResourceWallet` |

**Les tests 13-16 sont les plus importants** : ils vérifient que la régression du §6.2 n'existe pas.

---

# 9. Ce que je ne fais pas

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration | ❌ **aucune** |
| Migration `sell_items` (`DISTINCT`) | ❌ **non commencée** — chantier séparé |
| Déploiement | ❌ **aucun** |
| Écriture en base | ❌ **aucune** |
| A1b implémenté | ❌ **non** |

---

# 10. Points pour ton arbitrage

| # | Question | Ma recommandation |
|---|---|---|
| **1** | **Que faire d'une vente groupée refusée pour dépassement ?** | **Option C** : découper en lots < 5 000. Sinon régression dès le niveau 9. |
| **2** | Sur `ITEM_NOT_FOUND`, retirer l'objet localement sans crédit ? | **Oui** — il a déjà été vendu ailleurs. |
| **3** | La migration `DISTINCT` avant ou après A1b ? | **Avant** — sinon A1b protège un chemin dont la faille principale reste ouverte. |
| **4** | `dismantled_items` n'est pas alimentée : faut-il l'activer ? | **Hors A1b.** À rattacher à A3. |

---

## Confirmations

| | |
|---|---|
| Nature | **lecture seule** |
| Requêtes | **1 `SELECT`** |
| Code modifié | ❌ **aucun** |
| Migration | ❌ **aucune** |
| Arbre de travail | ✅ propre, HEAD `a39266b` |
| `main` | ✅ intacte — `7173923` |

---

**J'attends ta validation. Rien ne sera implémenté avant.**
