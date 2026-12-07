# A1b — Conception détaillée

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `c64dca1`
**Nature :** **conception uniquement** — aucun code modifié, aucune migration lancée
**Statut :** en attente de ta validation

---

# Résumé

| Ta condition | Traitement |
|---|---|
| **Lots calculés sur les valeurs réelles, sous 5 000** | §2 — calcul par `sellValue` réels, marge de sécurité |
| **Échec d'un lot : ni retrait ni crédit pour ce lot ; les précédents acquis** | §2.4 — arrêt séquentiel, état par lot |
| **Réponse perdue : vérifier l'état serveur avant de replier** | §3 — **faisable sans changer le serveur** |

**Et une découverte technique importante** : la vérification d'état de ta condition 3 est **réalisable en lecture seule**, avec les fonctions déjà présentes. **Aucune nouvelle fonction serveur n'est nécessaire.**

---

# 1. La migration `DISTINCT` — plan complet

## 1.1 Le numéro

Dernière migration : **`0013_wallet_reconciliation.sql`**.

| Fichier | Rôle |
|---|---|
| `supabase/migrations/0014_sell_items_distinct.sql` | correctif |
| `supabase/migrations/0014_down.sql` | retour arrière |

## 1.2 Le correctif

```sql
-- ============================================================================
-- 0014 (A1b) — DÉDUPLICATION DES IDENTIFIANTS DE VENTE
--
-- Avant : `array_agg(value)` conservait les doublons envoyés par le client.
-- Un client pouvait transmettre ["item_A" x 200] : la boucle de prix comptait
-- l'objet 200 fois, le retrait n'en retirait qu'un, et le total était plafonné
-- à 5 000 par `salvage`. Gain réel : ×33 sur un objet vert, sans aucune panne.
--
-- Après : chaque identifiant ne compte qu'une fois. Le prix, le retrait et le
-- décompte d'Éclats reposent tous sur `v_ids`, donc les trois deviennent
-- cohérents par construction.
--
-- Aucune donnée de joueur n'est touchée.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sell_items(
  p_items jsonb,
  p_mode  text DEFAULT 'single'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
  -- … corps strictement identique à 0010 …
  -- SEULE LIGNE MODIFIÉE :
  SELECT array_agg(DISTINCT value) INTO v_ids
    FROM jsonb_array_elements_text(p_items) AS value;
  -- … suite identique …
$fn$;

REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items(jsonb, text) TO authenticated;
```

## 1.3 Pourquoi `CREATE OR REPLACE` et non `ALTER`

Une fonction plpgsql n'a pas de partie « modifiable ». **`CREATE OR REPLACE` est le seul moyen**, et c'est la méthode employée par `0011` et `0012`.

**Conséquence : aucun verrou de table, aucune interruption de service.** Les appels en cours terminent sur l'ancienne version, les suivants prennent la nouvelle.

## 1.4 Le retour arrière

```sql
-- ============================================================================
-- RETOUR ARRIÈRE DE LA 0014
-- Rejoue le corps de `sell_items` livré en 0010 (sans DISTINCT).
-- Aucune donnée de joueur touchée.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sell_items(p_items jsonb, p_mode text DEFAULT 'single')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
  -- corps 0010 à l'identique
  SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;
  -- suite identique
$fn$;

REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items(jsonb, text) TO authenticated;
```

## 1.5 Risques de la migration

| Risque | Gravité | Analyse |
|---|---|---|
| Changement de comportement pour un client **légitime** | 🟢 **nul** | Un client honnête n'envoie jamais de doublon |
| Appel en cours pendant le remplacement | 🟢 nul | `CREATE OR REPLACE` est atomique |
| Signature modifiée | 🟢 nul | **Identique** : `(jsonb, text)` |
| Données de joueur touchées | 🟢 nul | La fonction ne s'exécute pas pendant la migration |
| Retour arrière incomplet | 🟢 nul | Le corps 0010 est conservé à l'identique |

**C'est une migration à risque quasi nul** : elle ne change qu'une agrégation, sans toucher aux données.

## 1.6 Procédure de vérification — sans écrire

Ta consigne permanente : tester sur `begin…rollback` avec le rôle `authenticated`.

```sql
begin;
-- simule le JWT d'un joueur de test
select set_config('request.jwt.claims', '{"sub":"<uuid>"}', true);
set local role authenticated;

-- 1) le doublon ne compte plus qu'une fois
select public.sell_items('["item_A","item_A","item_A"]'::jsonb, 'single');
-- attendu : sold = 1, silver = sellValue(item_A)

-- 2) une vente normale reste intacte
select public.sell_items('["item_A","item_B"]'::jsonb, 'single');
-- attendu : sold = 2

-- 3) mode bulk : les Éclats suivent le décompte dédupliqué
select public.sell_items('["item_A","item_A"]'::jsonb, 'bulk');
-- attendu : sold = 1, shards = 2   (et non 4)

rollback;
```

**Le point 3 est le plus important** : avant correction, `v_count` valait 2 et les Éclats 4 pour un seul objet retiré.

---

# 2. Le découpage en lots

## 2.1 Le principe

**Constituer des lots dont la somme des `sellValue` réels ne dépasse jamais le plafond serveur**, avec une marge.

```ts
const SALVAGE_CAP = 5000;      // resource_sources.salvage.max_amount
const LOT_SAFETY_MARGIN = 0.9; // on vise 4 500, pas 5 000
const LOT_TARGET = Math.floor(SALVAGE_CAP * LOT_SAFETY_MARGIN); // 4500
```

## 2.2 Pourquoi une marge

Le plafond serveur porte sur `v_total`, calculé **côté serveur** à partir de `sellValue` **stockés dans `save_json`**.

Si le local et le serveur divergent d'un seul objet (vente passée sur un autre appareil), la somme locale et la somme serveur diffèrent.

**Une marge de 10 % absorbe cette divergence** pour toute vente réaliste.

## 2.3 L'algorithme

```ts
function buildSaleLots(items: EquipmentItem[]): EquipmentItem[][] {
  const lots: EquipmentItem[][] = [];
  let current: EquipmentItem[] = [];
  let currentTotal = 0;

  for (const item of items) {
    const value = Math.max(0, Math.round(item.sellValue || 0));

    // Un objet seul dépassant le plafond ne peut pas être vendu.
    if (value > LOT_TARGET) continue;

    if (currentTotal + value > LOT_TARGET && current.length > 0) {
      lots.push(current);
      current = [];
      currentTotal = 0;
    }
    current.push(item);
    currentTotal += value;
  }
  if (current.length > 0) lots.push(current);
  return lots;
}
```

### Propriétés garanties

| Propriété | Preuve |
|---|---|
| **Chaque lot ≤ 4 500** | la condition `currentTotal + value > LOT_TARGET` ferme le lot avant dépassement |
| **Aucun objet perdu** | chaque objet est poussé dans exactement un lot |
| **Ordre préservé** | parcours séquentiel de l'inventaire |
| **Objet trop cher écarté proprement** | `continue` — jamais inclus, jamais facturé |

## 2.4 Le déroulé séquentiel — ta condition 2

```ts
async function sellInLots(items, mode) {
  const lots = buildSaleLots(items);
  const sold: string[] = [];
  let totalSilver = 0, totalShards = 0;

  for (const lot of lots) {
    const ids = lot.map(i => i.id);
    const outcome = await callSellItems(ids, mode);

    // ÉCHEC OU INCERTITUDE : on s'arrête. Ce lot n'est ni retiré ni crédité.
    if (outcome.status !== 'ok') {
      applyConfirmedSales(sold, totalSilver, totalShards);  // les précédents restent acquis
      if (outcome.status === 'refused') {
        showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Vente refusée.'}`);
      }
      return;
    }

    // Succès confirmé : ce lot est acquis.
    sold.push(...ids);
    totalSilver += outcome.data.silver;
    totalShards += outcome.data.shards;
  }

  applyConfirmedSales(sold, totalSilver, totalShards);
}
```

### Ce que cela garantit

| Ta condition | Réalisation |
|---|---|
| **Aucun objet du lot en échec retiré** | `applyConfirmedSales` ne reçoit que les lots `ok` |
| **Aucun crédit pour ce lot** | le crédit suit `sold`, qui l'exclut |
| **Lots précédents acquis** | ils sont dans `sold` avant l'arrêt |

### Le point sensible : l'application différée

**Aucune modification d'état n'a lieu avant la boucle.** `applyConfirmedSales` est appelé **une seule fois**, à la fin, avec l'ensemble confirmé.

**Conséquence** : le joueur voit **une seule mise à jour**, pas une par lot. Pas de clignotement, pas d'inventaire intermédiaire.

```ts
function applyConfirmedSales(ids: string[], silver: number, shards: number) {
  if (ids.length === 0) return;
  setState(prev => ({
    ...prev,
    silver: prev.silver + silver,
    soulShards: prev.soulShards + shards,
    inventory: prev.inventory.filter(i => !ids.includes(i.id)),
  }));
}
```

## 2.5 Le cas d'un objet seul trop cher

`sellValue > 4 500` : **impossible aujourd'hui**.

| Niveau | Objet mythique (`statMult 3,4`) |
|---|---|
| 50 | `45 × 3,4 × 11,78 = 1 802` |

**Marge de 2,5× avant d'atteindre le plafond.** Le `continue` est une protection défensive, pas un cas réel.

---

# 3. La gestion des réponses perdues — ta condition 3

## 3.1 Le problème

Aujourd'hui, une réponse perdue tombe en `unreachable` et le repli local **crédite et retire l'objet**. Or le serveur a peut-être déjà agi.

**Ta condition : vérifier l'état serveur avant de replier.**

## 3.2 Ce que la vérification doit apprendre

| Question | Comment y répondre |
|---|---|
| L'objet est-il **encore dans l'inventaire serveur** ? | `loadHeroFromCloud()` → `save_json.inventory` |
| Le solde serveur a-t-il **augmenté** ? | `fetchResourceWallet()` → `silver`, `soulShards` |

**Les deux fonctions existent déjà** (`supabaseCloud.ts:92` et `:271`). **Aucune nouvelle fonction serveur.**

## 3.3 L'algorithme de vérification

```ts
type RecoveryVerdict = 'server_did_sell' | 'server_did_not_sell' | 'unknown';

async function verifySaleOutcome(
  ids: string[],
  walletBefore: { silver: number; soulShards: number }
): Promise<RecoveryVerdict> {
  const [remote, walletAfter] = await Promise.all([
    loadHeroFromCloud(),
    fetchResourceWallet(),
  ]);

  // L'une des deux lectures a échoué : on ne peut pas conclure.
  if (!remote.save || !walletAfter) return 'unknown';

  const serverInventory = (remote.save.inventory || []).map(i => i.id);
  const stillThere = ids.filter(id => serverInventory.includes(id));
  const allGone = stillThere.length === 0;

  const silverGrew = (walletAfter.silver ?? 0) > walletBefore.silver;
  const shardsGrew = (walletAfter.soulShards ?? 0) > walletBefore.soulShards;

  if (allGone && (silverGrew || shardsGrew)) return 'server_did_sell';
  if (stillThere.length === ids.length) return 'server_did_not_sell';
  return 'unknown';   // état mixte : on ne tranche pas
}
```

## 3.4 La décision selon le verdict

| Verdict | Signification | Action |
|---|---|---|
| **`server_did_sell`** | objets retirés **et** solde augmenté | **retirer localement, ne rien créditer** — le serveur a payé |
| **`server_did_not_sell`** | objets toujours présents | **repli local** — comportement actuel |
| **`unknown`** | lecture impossible ou état mixte | **repli local**, par prudence |

### Pourquoi `unknown` conserve le repli

Ta règle permanente : **aucune perte**. Si on ne sait pas, on choisit l'option qui ne fait pas disparaître un bien sans compensation.

**Conséquence assumée** : un double crédit reste possible quand la vérification elle-même échoue. C'est un cas **beaucoup plus étroit** que l'actuel — il faut une **double** panne : celle de la vente, puis celle de la vérification.

## 3.5 Le coût

**Deux lectures supplémentaires**, uniquement en cas de réponse non concluante. **Aucune dans le cas normal.**

| Cas | Lectures |
|---|---|
| Succès | 0 supplémentaire |
| Refus explicite | 0 supplémentaire |
| **Réponse incertaine** | **2** (`loadHeroFromCloud`, `fetchResourceWallet`) |

## 3.6 Ce que la vérification ne peut pas faire

| Limite | Raison |
|---|---|
| Distinguer une vente **d'un autre appareil** | les deux ont vidé l'inventaire |
| Conclure si `save_json` n'a pas encore été réécrit côté serveur | `loadHeroFromCloud` sert l'état **actuel** |
| Remplacer `claim_ledger` | les ventes n'y figurent pas |

**La vérification réduit le risque, elle ne l'annule pas.** Je le dis explicitement : **A1b ne garantit pas l'absence de double crédit** sur vente. Il le rend très improbable.

**La garantie viendra d'A2**, quand le serveur sera seul à écrire les soldes.

---

# 4. Les 22 tests actualisés

## 4.1 Contrat (7 tests)

| # | Test | Attendu |
|---|---|---|
| 1 | `{ok:true, silver, shards}` | `ok` |
| 2 | `{ok:true}` sans `silver` | `unreachable` |
| 3 | `{ok:true, silver:'100'}` chaîne | `unreachable` |
| 4 | `{silver:0, shards:0}` | **`ok`** — zéro légitime |
| 5 | `ITEM_EQUIPPED` | `refused` |
| 6 | `SALE_TOO_LARGE` | `refused` |
| 7 | Code inconnu | `unreachable` |

## 4.2 Comportement des handlers (5 tests)

| # | Test | Attendu |
|---|---|---|
| 8 | Refus `ITEM_EQUIPPED` | **objet conservé**, aucun crédit |
| 9 | Refus `NOT_RECYCLABLE` | **objet conservé**, aucun crédit |
| 10 | **Refus `ITEM_NOT_FOUND`** | **objet retiré**, aucun crédit *(ta décision 2)* |
| 11 | Panne réseau → vérification : `server_did_not_sell` | **repli** — retrait + crédit |
| 12 | Panne réseau → vérification : `server_did_sell` | **retrait sans crédit** |

## 4.3 Découpage en lots (5 tests)

| # | Test | Attendu |
|---|---|---|
| 13 | 10 objets, total 1 700 | **1 lot**, 1 appel |
| 14 | **30 objets verts au niveau 9 (5 130)** | **2 lots** (4 104 + 1 026) |
| 15 | 100 objets | lots multiples, **aucun > 4 500** |
| 16 | **Un lot échoue au milieu** | **arrêt — lots précédents acquis, lot en échec intact** |
| 17 | Inventaire vide | **aucun appel** |

## 4.4 Vérification d'état (3 tests)

| # | Test | Attendu |
|---|---|---|
| 18 | Objets absents + solde augmenté | **`server_did_sell`** → retrait sans crédit |
| 19 | Objets présents | **`server_did_not_sell`** → repli |
| 20 | Lecture impossible | **`unknown`** → repli |

## 4.5 Non-régression sur ta sauvegarde réelle (2 tests)

| # | Test | Critère |
|---|---|---|
| **21** | Charger **ta sauvegarde** (4 objets : 2 verts, 1 blanc, 1 légendaire) | puissance **3 677** · soldes **13 609 · 256 · 247 · 148** |
| **22** | `npx tsc -b --noEmit` + `npm run build` + `git diff` | 0 erreur · succès · **aucune ligne** des combats ni d'`applyResourceWallet` |

### Le test 21 en détail

Ta sauvegarde contient exactement **4 objets d'inventaire** :

| Objet | Rareté | `sellValue` |
|---|---|---|
| Dagues de Nyx — Heaume (niv. 8) | green | 158 |
| Dagues de Nyx — Arme (niv. 8) | green | 158 |
| Dagues de Nyx — Grèves (niv. 6) | green | 130 |
| Dagues de Nyx — Heaume (niv. 3) | green | 89 |

**Total : 535 argent** — un seul lot, très en dessous du plafond.

**Test de découpage complémentaire (simulé)** : dupliquer cet inventaire 8 fois donne 32 objets → **2 lots**, comme au test 14.

**Aucune donnée réelle n'est modifiée** : la simulation se fait sur une copie en mémoire.

---

# 5. Fichiers concernés

## 5.1 Code

| Fichier | Fonction | Nature |
|---|---|---|
| **`src/App.tsx`** | `callSellItems` | retour typé `CallOutcome<SellPayload>` |
| | `handleSellItem` | refus → objet conservé ; `ITEM_NOT_FOUND` → retiré sans crédit |
| | `handleSellAllCommonRare` | **découpage en lots** + application différée |
| | `buildSaleLots` (**nouvelle**) | découpage |
| | `verifySaleOutcome` (**nouvelle**) | vérification d'état |
| | `applyConfirmedSales` (**nouvelle**) | application unique |
| | `SellPayload`, `isValidSellPayload` | types et validation |
| | `BUSINESS_REFUSALS` | **déjà prêt** depuis A1a |

**Un seul fichier.**

## 5.2 Migrations

| Fichier | Statut |
|---|---|
| `supabase/migrations/0014_sell_items_distinct.sql` | 📋 à créer — **non lancée** |
| `supabase/migrations/0014_down.sql` | 📋 à créer — **non lancée** |

## 5.3 Ce qui ne serait pas modifié

`applyResourceWallet` · les crédits de combat · `player_resources` · la persistance · le Trône, le clan, la pureté, la corruption, la Citadelle · quêtes et alignement moral (**A1a**, intact) · `dismantled_items`.

---

# 6. Ordre d'exécution proposé

| Étape | Action | Bloquant ? |
|---|---|---|
| **1** | **Migration 0014** (`DISTINCT`) + `_down` | ✅ **avant tout** |
| 2 | Tests 0014 sur `begin…rollback` | ✅ |
| 3 | A1b — contrat et validation | — |
| 4 | A1b — découpage en lots | — |
| 5 | A1b — vérification d'état | — |
| 6 | Les 22 tests | — |
| 7 | Arrêt et présentation | ✅ |

**Chaque étape est réversible individuellement.** Aucun déploiement en production.

---

# 7. Risques résiduels — déclarés

| # | Risque | Gravité | Statut |
|---|---|---|---|
| 1 | **Double crédit si la vérification échoue aussi** | 🟠 | **réduit, non supprimé** — A2 |
| 2 | Objet vendu sur un autre appareil pendant la vérification | 🟢 | `unknown` → repli |
| 3 | Divergence local/serveur des `sellValue` | 🟢 | marge de 10 % absorbe |
| 4 | Vente partielle (lot 2 sur 3 échoue) | 🟢 | **voulu** — ta condition 2 |
| 5 | Latence accrue sur incertitude | 🟢 | 2 lectures, cas rare |

**Le risque 1 est le seul significatif, et je ne le présente pas comme résolu.**

---

# 8. Ce que je ne fais pas

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration lancée | ❌ **aucune** |
| `dismantled_items` | ❌ reporté à A3 |
| Déploiement | ❌ **aucun** |
| Écriture en base | ❌ **aucune** |

---

## Confirmations

| | |
|---|---|
| Nature | **conception** |
| Arbre de travail | ✅ propre, HEAD `c64dca1` |
| `main` | ✅ intacte — `7173923` |
| A1a | ✅ **intact**, non retouché |

---

**J'attends ta validation. Rien ne sera implémenté avant.**
