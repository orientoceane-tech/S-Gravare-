# A1b — Corrections finales (provenance et lots)

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `9f0322f`
**Nature :** **conception et lecture seule** — aucune modification, aucune migration, aucun déploiement
**Statut :** en attente de validation finale

---

# Résumé

| Ta précision | Traitement |
|---|---|
| **1** — La disparition d'un objet n'est pas imputable à `sell_items` si une autre opération a pu le retirer | §1 — **garde de provenance** par `saveUpdatedAt` |
| **2** — Lots indépendants, aucun recrédit sur nouvelle tentative | §2 — **registre des lots confirmés** |

**Et un fait qui donne sa portée à ta précision 1** : j'ai recensé les opérations serveur capables de retirer un objet. **Il n'en existe qu'une — `sell_items` — mais une seconde est écrite et non branchée, ce qui suffit à justifier ta garde.**

---

# 1. La provenance de la disparition

## 1.1 Recensement des opérations serveur qui touchent `inventory`

```bash
grep -rn "jsonb_set(save_json, '{inventory}'" supabase/migrations/*.sql
```

| Fichier | Fonction | Statut |
|---|---|---|
| `0009_server_ledger.sql` | `sell_items(jsonb)` | ⚠️ **ancienne signature, remplacée par 0010** |
| `0010_sell_items_shards.sql` | `sell_items(jsonb, text)` | ✅ **active** |

**Et `claim_combat_reward` (0009:672) ?**

```bash
grep -c "inventory" <corps de claim_combat_reward>   →  0
```

**Elle ne touche pas à l'inventaire.** Elle modifie `xp` et les compteurs.

## 1.2 Ce que cela signifie

**Aujourd'hui, un seul chemin serveur retire un objet : `sell_items`.**

**Mais ta précision reste nécessaire**, pour trois raisons :

| # | Raison |
|---|---|
| 1 | `claim_combat_reward` **existe** et sera branchée en A2 — elle pourrait alors distribuer du butin et modifier l'inventaire |
| 2 | aucune contrainte **structurelle** n'empêche une future fonction de retirer un objet |
| 3 | attribuer une disparition sans preuve de provenance est **faux par principe**, même quand c'est vrai en pratique |

**Je ne peux pas conclure « c'est forcément `sell_items` » sur la seule observation du code actuel**, parce que le code change et que d'autres clients existent.

## 1.3 La garde de provenance — `saveUpdatedAt`

### Ce que j'ai vérifié

`saveUpdatedAt` est écrit **exclusivement par le client** :

| Fichier | Ligne | Contexte |
|---|---|---|
| `statsAndCombat.ts:403` | `saveUpdatedAt: now` | création d'une partie |
| `statsAndCombat.ts:619` | `saveUpdatedAt: source.saveUpdatedAt ?? Date.now()` | migration de format |
| `saveMigration.ts:64`, `:234` | idem | migration et encodage de transfert |

**Aucune fonction SQL ne le réécrit.** `sell_items` ne modifie que `{inventory}` via `jsonb_set`.

### La conséquence

> **`sell_items` ne change pas `saveUpdatedAt`.**

Donc :

| Observation | Interprétation |
|---|---|
| `saveUpdatedAt` **inchangé** depuis l'instantané | l'écriture serveur vient **d'une fonction SQL** — seule `sell_items` retire un objet → **provenance compatible** |
| `saveUpdatedAt` **changé** | une **autre** écriture est intervenue — `pushCloudSave` client, un autre appareil, une restauration. **Provenance inconnue** |

### L'algorithme corrigé

```ts
type RecoveryVerdict = 'server_did_sell' | 'server_did_not_sell' | 'unknown';

type SaleSnapshot = {
  silver: number;
  soulShards: number;
  saveUpdatedAt: number | undefined;   // ← nouveau : trace de provenance
};

async function verifySaleOutcome(
  ids: string[],
  before: SaleSnapshot,
  expected: SaleSnapshot
): Promise<RecoveryVerdict> {
  const [remote, wallet] = await Promise.all([
    loadHeroFromCloud(),
    fetchResourceWallet(),
  ]);

  // Lecture impossible : on ne conclut rien.
  if (!remote.save || !wallet) return 'unknown';

  // ---- GARDE DE PROVENANCE (précision 1) ----
  //
  // `sell_items` ne réécrit QUE `{inventory}` : `saveUpdatedAt` doit être
  // resté celui de l'instantané. S'il a changé, une autre écriture est
  // intervenue (client, autre appareil, restauration) et la disparition
  // d'un objet ne peut plus être imputée à `sell_items`.
  //
  // On ne conclut donc jamais sur la seule observation des identifiants.
  const provenanceKnown =
    before.saveUpdatedAt !== undefined &&
    remote.save.saveUpdatedAt === before.saveUpdatedAt;
  if (!provenanceKnown) return 'unknown';

  // ---- Preuve primaire : les identifiants ----
  const serverIds = new Set((remote.save.inventory || []).map((i) => i.id));
  const present = ids.filter((id) => serverIds.has(id));

  // Tous présents : aucune vente n'a eu lieu.
  if (present.length === ids.length) return 'server_did_not_sell';

  // Retrait PARTIEL : sell_items est atomique, il ne peut pas le produire.
  if (present.length > 0) return 'unknown';

  // ---- Corroboration du solde, jamais autonome (précision 1) ----
  //
  // Le solde ne fait que confirmer ; il ne prouve jamais à lui seul.
  // Il peut monter pour des raisons sans rapport (combat, quête).
  const silverOk = (wallet.silver ?? 0) >= before.silver + expected.silver;
  const shardsOk = (wallet.soulShards ?? 0) >= before.soulShards + expected.shards;

  return silverOk && shardsOk ? 'server_did_sell' : 'unknown';
}
```

## 1.4 Les cinq situations, après correction

| # | Provenance | Identifiants | Solde | Verdict |
|---|---|---|---|---|
| 1 | **changée** | quelconque | quelconque | **`unknown`** |
| 2 | stable | tous présents | quelconque | `server_did_not_sell` |
| 3 | stable | **partiellement** absents | quelconque | **`unknown`** |
| 4 | stable | tous absents | **≥ attendu** | `server_did_sell` |
| 5 | stable | tous absents | **insuffisant** | **`unknown`** |

**Le solde n'intervient qu'à l'étape 4-5, et jamais seul.**

## 1.5 Ce que la garde change en pratique

| Cas | Avant (ma conception 9f0322f) | Après |
|---|---|---|
| Autre appareil a synchronisé entre-temps | pouvait conclure `server_did_sell` à tort | **`unknown` → gel** |
| Combat crédité dans l'intervalle | identifiants présents → `did_not_sell` (correct) | inchangé |
| Restauration depuis l'historique | pouvait tromper | **`unknown`** |

**La garde transforme un faux positif possible en gel.** C'est exactement ta demande.

## 1.6 Le cas où la garde ne peut pas s'appliquer

`saveUpdatedAt` est **absent** (sauvegarde ancienne, format pré-version 2) → `provenanceKnown = false` → **`unknown`**.

**Conséquence** : les très vieilles sauvegardes gèlent au lieu de replier. **C'est le choix sûr**, et ta règle le commande.

---

# 2. Les lots indépendants — précision 2

## 2.1 Le scénario que tu décris

> Lots 1 et 2 confirmés, lot 3 `unknown`.

| Exigence | Réalisation |
|---|---|
| Lots 1 et 2 **restent acquis** | ils sont appliqués et mémorisés |
| Lot 3 **strictement inchangé** | aucune écriture locale pour lui |
| Lots 4+ **non exécutés** | arrêt immédiat |
| Nouvelle tentative **ne recrédite pas** 1 et 2 | **registre des lots confirmés** |

## 2.2 Le registre des lots confirmés

```ts
/**
 * Lots déjà confirmés par le serveur pour la tentative en cours.
 * Sert uniquement à éviter un double crédit lors d'une nouvelle tentative
 * du joueur sur le MÊME ensemble d'objets. Jamais persisté : sa portée est
 * la session de vente.
 */
const confirmedLotIds = useRef<Set<string>>(new Set());
```

### Pourquoi un `ref` et non un état

Le registre n'a **aucun effet d'affichage**. Un `useState` provoquerait des rendus inutiles. Un `ref` garde la valeur **sans re-render**.

## 2.3 L'algorithme corrigé

```ts
async function sellInLots(items: EquipmentItem[], mode: 'single' | 'bulk') {
  const lots = buildSaleLots(items);           // cible 4 500, inchangé
  let silver = 0;
  let shards = 0;
  const soldIds: string[] = [];

  for (const lot of lots) {
    const ids = lot.map((i) => i.id);

    // Précision 2 — un lot déjà confirmé n'est jamais renvoyé au serveur.
    // La nouvelle tentative ne peut donc pas le recréditer.
    if (ids.every((id) => confirmedLotIds.current.has(id))) {
      continue;
    }

    const before = snapshotWallet(state);           // soldes + saveUpdatedAt
    const outcome = await callSellItems(ids, mode);

    // ---- Échec explicite : les lots précédents restent acquis ----
    if (outcome.status === 'refused') {
      if (outcome.code === 'ITEM_NOT_FOUND') {
        // Les objets ont déjà été vendus ailleurs : retrait, pas de crédit.
        applyConfirmedSales(ids, 0, 0);
        ids.forEach((id) => confirmedLotIds.current.add(id));
        showToast('⚠️ Ces objets avaient déjà été vendus.');
        return;
      }
      applyConfirmedSales(soldIds, silver, shards);
      showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Vente refusée.'}`);
      return;
    }

    // ---- Succès confirmé : ce lot est acquis ----
    if (outcome.status === 'ok') {
      applyConfirmedSales(ids, outcome.data.silver, outcome.data.shards);
      ids.forEach((id) => confirmedLotIds.current.add(id));
      continue;
    }

    // ---- Incertitude : vérification, puis gel si nécessaire ----
    const verdict = await verifyWithRetry(ids, before, outcome.expected);

    if (verdict === 'server_did_sell') {
      // Le serveur a retiré ET payé : retrait local, aucun crédit.
      applyConfirmedSales(ids, 0, 0);
      ids.forEach((id) => confirmedLotIds.current.add(id));
      continue;
    }

    if (verdict === 'server_did_not_sell') {
      // Le serveur n'a rien fait : repli, ce lot est acquis.
      const localSilver = lot.reduce((s, i) => s + (i.sellValue || 0), 0);
      const localShards = mode === 'bulk' ? lot.length * 2 : 0;
      applyConfirmedSales(ids, localSilver, localShards);
      ids.forEach((id) => confirmedLotIds.current.add(id));
      continue;
    }

    // ---- verdict === 'unknown' : GEL (précision 1 + 2) ----
    //
    // Aucune modification pour ce lot. Ni crédit, ni retrait.
    // Les lots précédents sont déjà appliqués et mémorisés.
    // Les lots suivants ne sont pas exécutés.
    applyConfirmedSales(soldIds, silver, shards);
    showToast('⏳ Vente à vérifier — rien n’a été modifié pour ces objets.');
    return;
  }

  applyConfirmedSales(soldIds, silver, shards);
}
```

## 2.4 Ce que cela garantit, point par point

| Ta exigence | Mécanisme | Test |
|---|---|---|
| Lots 1, 2 acquis | `applyConfirmedSales` appelé **à chaque** confirmation | 34 |
| Lot 3 strictement inchangé | branche `unknown` → **aucun appel** d'écriture | 34 |
| Lots 4+ non exécutés | `return` immédiat | 35 |
| Nouvelle tentative ne recrédite pas 1 et 2 | `confirmedLotIds` filtré **avant** l'appel serveur | 36 |

## 2.5 Le point le plus important : le registre est consulté **avant** l'appel

```ts
if (ids.every((id) => confirmedLotIds.current.has(id))) continue;
```

**Le filtre est en tête de boucle, avant `callSellItems`.** Un lot confirmé **n'est jamais renvoyé au serveur** — donc jamais recrédité, ni par A, ni par le serveur.

**Sans ce filtre**, une nouvelle tentative enverrait les lots 1 et 2 déjà vidés → `ITEM_NOT_FOUND` → retrait local sans crédit. **Pas de double crédit, mais un message trompeur.** Le registre évite cela.

## 2.6 Quand le registre se vide

| Événement | Effet |
|---|---|
| Vente terminée intégralement | **vidé** |
| `unknown` rencontré | **conservé** — les lots acquis doivent rester protégés au réessai |
| Le joueur ferme la page | **vidé** (mémoire) |
| Nouvel inventaire différent | les identifiants ne correspondent plus → filtre inopérant, sans danger |

**Portée : la session.** Volontairement non persistant — un registre en base serait une nouvelle table, hors périmètre.

---

# 3. Les tests — 40 au total

## 3.A Migration 0014 (5 tests) — inchangés

| # | Test | Attendu |
|---|---|---|
| 1 | Retrait unique `["A","A","A"]` | `sold = 1` |
| 2 | Crédit unique argent | `silver = sellValue(A)` |
| 3 | Crédit unique Éclats (mode `bulk`) | `sold = 1`, **`shards = 2`** |
| 4 | Vente normale `["A","B"]` | `sold = 2` |
| 5 | **Rollback rejoué** | **`sold = 3`, `silver = 3×`** |

## 3.B Contrat (6 tests) — inchangés

| # | Entrée | Attendu |
|---|---|---|
| 6 | `{ok:true, silver, shards}` | `ok` |
| 7 | `{ok:true}` sans `silver` | `unreachable` |
| 8 | `{silver:'100'}` chaîne | `unreachable` |
| 9 | `{silver:0, shards:0}` | **`ok`** |
| 10 | `ITEM_EQUIPPED` | `refused` |
| 11 | Code inconnu | `unreachable` |

## 3.C Handlers (6 tests) — inchangés

| # | Test | Attendu |
|---|---|---|
| 12 | `ITEM_EQUIPPED` | objet conservé, aucun crédit |
| 13 | `NOT_RECYCLABLE` | objet conservé, aucun crédit |
| 14 | **`ITEM_NOT_FOUND`** | **retiré, aucun crédit** |
| 15 | `server_did_sell` | retrait, aucun crédit |
| 16 | `server_did_not_sell` | repli : retrait + crédit |
| 17 | **`unknown`** | **rien — état local inchangé** |

## 3.D Découpage (5 tests) — inchangés

| # | Test | Attendu |
|---|---|---|
| 18 | 10 objets, 1 700 | 1 lot |
| 19 | 30 objets, 5 130 | **2 lots** |
| 20 | 100 objets | aucun lot > 4 500 |
| 21 | Un lot échoue | arrêt, précédents acquis |
| 22 | Inventaire vide | aucun appel |

## 3.E **Provenance** (5 tests) — ta précision 1

| # | Situation | Attendu |
|---|---|---|
| **23** | **`saveUpdatedAt` changé**, identifiants absents, solde en hausse | **`unknown`** — provenance inconnue |
| **24** | `saveUpdatedAt` stable, tous présents | `server_did_not_sell` |
| **25** | `saveUpdatedAt` stable, **tous absents + solde ≥ attendu** | `server_did_sell` |
| **26** | `saveUpdatedAt` stable, tous absents **+ solde insuffisant** | **`unknown`** |
| **27** | `saveUpdatedAt` **absent** de la sauvegarde | **`unknown`** |

**Le test 23 est le cœur de ta précision** : une disparition dont la provenance n'est pas établie ne conclut **jamais** à une vente.

## 3.F Vérification et revérification (6 tests) — ta correction 5

| # | Situation | Attendu |
|---|---|---|
| 28 | Identifiants **partiellement** absents | **`unknown`** — contradictoire |
| 29 | **Vérification impossible** (les deux lectures échouent) | **`unknown`** |
| 30 | **Solde gonflé par un autre gain**, identifiants présents | `server_did_not_sell` — le solde ne trompe pas |
| 31 | **`unknown` au 1ᵉʳ essai, `server_did_sell` au 2ᵉ** | verdict final `server_did_sell` |
| 32 | `unknown` aux **trois** essais | **`unknown` → gel** |
| 33 | Vérification lente (> 5,5 s) | essais bornés, **aucune boucle** |

## 3.G **Lots indépendants** (4 tests) — ta précision 2

| # | Situation | Attendu |
|---|---|---|
| **34** | **Lots 1 et 2 confirmés, lot 3 `unknown`** | 1 et 2 **appliqués et mémorisés** · lot 3 **ni crédité ni retiré** · lot 4 **non exécuté** |
| **35** | `unknown` au lot 3, puis **nouvelle tentative** | serveur **ne reçoit pas** les lots 1 et 2 · lot 3 renvoyé |
| **36** | Nouvelle tentative après succès total | **aucun appel** — tous mémorisés |
| **37** | `unknown` rencontré, le joueur recharge la page | registre vidé, **aucun double crédit** — la garde serveur opère |

**Le test 35 est le plus important** : il prouve qu'une nouvelle tentative ne recrédite pas les lots déjà confirmés.

## 3.H Non-régression (3 tests)

| # | Test | Critère |
|---|---|---|
| **38** | **Ta sauvegarde réelle** | puissance **3 677** · soldes **13 609 · 256 · 247 · 148** |
| 39 | `tsc` + `build` | 0 erreur · succès |
| 40 | `git diff` | **aucune ligne** des combats, d'`applyResourceWallet`, **ni d'A1a** |

---

# 4. Fichiers concernés

| Fichier | Élément |
|---|---|
| **`src/App.tsx`** | `callSellItems` · `handleSellItem` · `handleSellAllCommonRare` |
| | `buildSaleLots` · `verifySaleOutcome` · `verifyWithRetry` · `applyConfirmedSales` · `snapshotWallet` |
| | `confirmedLotIds` (ref) · `SellPayload` · `isValidSellPayload` · `RecoveryVerdict` · `SaleSnapshot` |
| `supabase/migrations/0014_sell_items_distinct.sql` | **à créer, non lancé** |
| `supabase/migrations/0014_down.sql` | **à créer, non lancé** |

**Un seul fichier de code.** Intouchés : `applyResourceWallet` · combats · `player_resources` · persistance · Trône · clan · pureté · corruption · Citadelle · **A1a** · `dismantled_items` *(A3)*.

---

# 5. Risques résiduels

| # | Risque | Gravité | Statut |
|---|---|---|---|
| 1 | Vue locale périmée après gel | 🟢 | **sans perte** — le réessai tranche |
| 2 | Registre perdu au rechargement | 🟢 | la garde serveur opère (`ITEM_NOT_FOUND`) |
| 3 | Très vieille sauvegarde sans `saveUpdatedAt` | 🟢 | gèle au lieu de replier — **choix sûr** |
| 4 | Deux revérifications insuffisantes | 🟢 | gel + réessai |
| 5 | **Double crédit** | 🟢 **quasi éliminé** | gel + provenance + registre |

---

## Confirmations

| | |
|---|---|
| Nature | **conception et lecture seule** |
| Fichiers modifiés | ❌ **aucun** |
| Migrations créées | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Arbre de travail | ✅ propre, HEAD `9f0322f` |
| A1a | ✅ **intact** |

---

**J'attends ta validation finale avant toute implémentation.**
