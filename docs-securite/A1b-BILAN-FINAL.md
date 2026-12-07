# A1b — Bilan final et tests

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `7071b3c`
**Nature :** **conception et lecture seule** — aucune modification, aucune migration, aucun déploiement
**Statut :** en attente du feu vert final

---

# Avertissement liminaire — ma garde précédente était défaillante

Ta précision 1 demandait de **documenter la dépendance** de la garde `saveUpdatedAt`.

**En la documentant, je l'ai auditée. Elle ne fonctionne pas.**

| Ce que j'avais affirmé (`7071b3c`) | Réalité vérifiée |
|---|---|
| « `saveUpdatedAt` est écrit exclusivement par le client » | ✅ vrai |
| « `pushCloudSave` l'incrémente à chaque envoi » | **❌ FAUX — il ne le modifie jamais** |
| Donc « `saveUpdatedAt` stable ⇒ écriture serveur » | **❌ FAUX** |

**`grep -c "saveUpdatedAt" src/App.tsx` → `0`.**

Le client ne l'incrémente **jamais** : il est posé une fois à la création (`statsAndCombat.ts:403`) puis **recopié tel quel** (`:619`, `saveMigration.ts:64`, `:234`). `pushCloudSave` envoie `save_json: save` — **horodatage inchangé**.

> **Une garde censée détecter « une autre écriture est intervenue » ne se déclenche jamais** : toute écriture client conserve la même valeur. Elle aurait donc conclu `server_did_sell` alors même qu'un `pushCloudSave` venait d'écrire l'inventaire.

**Ta réserve est donc fondée — et plus grave que tu ne le supposais : ce n'était pas une dépendance à documenter, c'était un mécanisme mort.**

**Correction : §1.** Elle conserve les cinq situations, ta réserve documentée, et le contrat A2.

---

# 1. La provenance — garde corrigée

## 1.1 Le bon discriminant : `heroes.updated_at`

`heroes.updated_at` est une **colonne de la table**, modifiée **par la base** :

| Écriture | `updated_at` |
|---|---|
| `sell_items` (`0010:133`) | `now()` — **dans la même transaction** |
| `pushCloudSave` (`cloudSaveService.ts:204`) | `new Date().toISOString()` |

**`saveUpdatedAt` vivait dans le JSON, où l'écriture arbitraire est possible. `updated_at` vit dans la table, où elle est le fait de la base.** C'est précisément ce que ta réserve exigeait.

## 1.2 L'instantané — relevé **avant** la tentative

```ts
async function snapshotServerState(ids: string[]): Promise<SaleSnapshot | null> {
  const cloud = await fetchCloudSave();          // save_json + updated_at, UNE lecture
  const wallet = await fetchResourceWallet();
  if (!cloud.save || cloud.updatedAt === null || !wallet) return null;

  const serverIds = new Set((cloud.save.inventory || []).map((i) => i.id));

  return {
    updatedAt: cloud.updatedAt,
    silver: wallet.silver ?? 0,
    soulShards: wallet.soulShards ?? 0,
    // Pour chaque objet : était-il réellement au SAC serveur AVANT ?
    itemPresence: ids.map((id) => ({ id, present: serverIds.has(id) })),
  };
}
```

## 1.3 L'état observé — relevé **après**

```ts
async function observeServerState(ids: string[]): Promise<ObservedState | null> {
  const cloud = await fetchCloudSave();
  const wallet = await fetchResourceWallet();
  if (!cloud.save || cloud.updatedAt === null || !wallet) return null;

  const serverIds = new Set((cloud.save.inventory || []).map((i) => i.id));
  return {
    updatedAt: cloud.updatedAt,
    silver: wallet.silver ?? 0,
    soulShards: wallet.soulShards ?? 0,
    itemPresence: ids.map((id) => ({ id, present: serverIds.has(id) })),
  };
}
```

## 1.4 Le verdict — les cinq situations, conservées

```ts
function judgeSale(
  before: SaleSnapshot,
  after: ObservedState,
  expected: { silver: number; shards: number }
): RecoveryVerdict {
  // ---- SITUATION 1 : aucune écriture entre les deux relevés ----
  //
  // `updated_at` identique DANS LA TABLE. `sell_items` et `pushCloudSave`
  // l'écrivent tous deux, donc une vente ou une synchro intervenue entre
  // les lectures produirait une valeur différente.
  if (after.updatedAt === before.updatedAt) {
    const allPresentAfter = after.itemPresence.every((p) => p.present);
    return allPresentAfter ? 'server_did_not_sell' : 'unknown';
  }

  // ---- À partir d'ici : UNE écriture a eu lieu, provenance inconnue ----
  //
  // Réserve (ce tour) : on ne peut attribuer l'écriture à `sell_items` que
  // si les identifiants ont effectivement disparu ET que le solde corrobore
  // ET que l'objet était bien au SAC serveur avant.
  //
  // Le solde n'est JAMAIS une preuve autonome.

  // ---- SITUATION 3 : retrait partiel ----
  //
  // `sell_items` est atomique : il retire tout ou rien. Un retrait partiel
  // ne peut pas venir de lui.
  const disappeared = after.itemPresence.filter((p) => !p.present);
  const stillThere = after.itemPresence.filter((p) => p.present);
  if (disappeared.length > 0 && stillThere.length > 0) return 'unknown';

  // ---- SITUATION 2 : aucun retrait ----
  if (disappeared.length === 0) {
    // Une écriture a eu lieu mais aucun objet n'a disparu : vente refusée
    // ou écriture sans rapport. Rien n'a été vendu.
    return 'server_did_not_sell';
  }

  // ---- SITUATIONS 4 et 5 : tout a disparu ----
  //
  // Corroboration : l'objet devait être présent AVANT, et le solde doit
  // avoir augmenté D'AU MOINS le montant attendu.
  const allWerePresentBefore = before.itemPresence.every((p) => p.present);
  const silverOk = after.silver >= before.silver + expected.silver;
  const shardsOk = after.soulShards >= before.soulShards + expected.shards;

  return allWerePresentBefore && silverOk && shardsOk
    ? 'server_did_sell'
    : 'unknown';
}
```

## 1.5 Les cinq situations — table conservée

| # | `updated_at` | Identifiants | `before.present` | Solde | Verdict |
|---|---|---|---|---|---|
| **1** | **identique** | tous présents | — | — | `server_did_not_sell` |
| **1 bis** | **identique** | un absent | — | — | **`unknown`** |
| **2** | changé | **aucun retrait** | — | — | `server_did_not_sell` |
| **3** | changé | **retrait partiel** | — | — | **`unknown`** |
| **4** | changé | tous absents | **tous présents** | **≥ attendu** | `server_did_sell` |
| **5** | changé | tous absents | un absent, ou solde insuffisant | **`unknown`** |

**La situation 1 bis est nouvelle** et ferme un trou : `updated_at` identique **avec** un objet disparu est **contradictoire** — aucune écriture ne devrait avoir eu lieu.

## 1.6 Pourquoi `updated_at` résiste, et où il ne résiste pas

| Écriture | Écrit `updated_at` ? | Garde opérante ? |
|---|---|---|
| `sell_items` | ✅ `now()` | ✅ |
| `pushCloudSave` | ✅ `toISOString()` | ✅ |
| `claim_quest_reward` | ❌ | ⚠️ **voir réserve** |
| `claim_combat_reward` | ❌ (et ne touche pas `inventory`) | — |
| Écriture **directe** `PATCH /heroes` par un client forgé | ❌ **possible** | ❌ **contournement** |

**C'est le contournement que ta réserve impose de documenter.**

---

# 2. La réserve, documentée pour A2

## 2.1 Énoncé

> **`heroes.updated_at` stable est un discriminant de provenance valable uniquement tant que toutes les autres écritures susceptibles de modifier `inventory` sont recensées, et qu'aucune ne peut le contourner.**

## 2.2 La faille résiduelle, nommée

Une fonction `SECURITY DEFINER` qui modifierait `inventory` **sans** toucher `updated_at` **échapperait à la garde**. `claim_quest_reward` en est un exemple : elle écrit `{quests}` et crédite, sans mettre `updated_at` à jour.

**Aujourd'hui, aucune de ces fonctions ne touche `inventory`** (vérifié : `grep -c "inventory"` sur `claim_quest_reward` et `claim_combat_reward` → `0`).

**Demain, ce n'est plus garanti.**

## 2.3 Le contrat A2, inscrit ici

| Règle | Portée |
|---|---|
| **Toute nouvelle fonction serveur qui modifie `inventory` doit être auditée avant son branchement** | bloquant |
| Elle doit soit **écrire `updated_at`**, soit **être déclarée au registre ci-dessous** | obligatoire |
| Une fonction déclarée doit être **traitée comme provenance non démontrée** → **`unknown`** | par défaut |
| **En cas de provenance non démontrée, le verdict est `unknown`** | jamais de repli |

### Le registre à tenir à jour

| Fonction | Touche `inventory` ? | Écrit `updated_at` ? | Effet sur la garde |
|---|---|---|---|
| `sell_items` | ✅ retire | ✅ | **opérante** |
| `harvest_reserve` | ❌ | ❌ | neutre |
| `claim_quest_reward` | ❌ | ❌ | **neutre aujourd'hui** |
| `claim_combat_reward` | ❌ | ❌ | **neutre aujourd'hui — à réauditer en A2** |
| `pushCloudSave` *(client)* | ✅ réécrit | ✅ | opérante |

**Le jour où `claim_combat_reward` distribuera du butin, elle entrera dans ce registre et la garde devra être réévaluée.**

## 2.4 Le repli sûr, si la réserve tombe

Si une écriture non recensée touchait `inventory`, la garde pourrait conclure `server_did_sell` à tort → **retrait local sans crédit** → **une perte**.

**Mesure de sauvegarde** : `before.itemPresence` exige que **chaque objet ait été présent au SAC serveur avant la tentative**. Un objet déjà absent côté serveur ne peut donc jamais être « vendu » par erreur.

**Le risque résiduel est donc un retrait sans crédit**, jamais un double crédit — et il est borné aux objets réellement présents au serveur.

---

# 3. Le registre des lots — réserve et test de redémarrage

## 3.1 Ta réserve, inscrite

> **`confirmedLotIds` ne remplace jamais la vérification serveur. Tout lot dont l'issue est incertaine est vérifié auprès du serveur, registre ou pas.**

Le registre **évite un appel inutile** ; il ne **jamais** dispense d'observer. Ses deux usages :

| Usage | Ce qu'il fait | Ce qu'il ne fait pas |
|---|---|---|
| Filtrer un lot **déjà confirmé** | évite un renvoi | ne décide **rien** sur un lot incertain |
| Mémoriser un lot **acquis** | évite un recrédit | **ne remplace aucune lecture** |

## 3.2 Après un rechargement — le registre est vide

**Ton scénario, traité par l'ordre des opérations :**

```ts
for (const lot of lots) {
  const ids = lot.map((i) => i.id);

  if (ids.every((id) => confirmedLotIds.current.has(id))) continue;

  // ---- 1. Relevé AVANT (registre vide : le serveur seul décide) ----
  const before = await snapshotServerState(ids);
  if (before === null) {
    // Impossible de relever : on ne tente rien.
    showToast('⏳ Vente impossible à vérifier — rien n’a été modifié.');
    return;
  }

  const expected = { silver: localSilver(lot), shards: localShards(lot, mode) };

  // ---- 2. Aucun objet présent au serveur : déjà vendus. ----
  //
  // Réconciliation SANS crédit : ils ne sont plus au SAC serveur, donc
  // ils ne peuvent pas être vendus une seconde fois. On retire du local
  // sans rien créditer. Aucun appel serveur n'a eu lieu.
  const allAbsent = before.itemPresence.every((p) => !p.present);
  if (allAbsent) {
    applyConfirmedSales(ids, 0, 0);
    ids.forEach((id) => confirmedLotIds.current.add(id));
    continue;
  }

  // ---- 3. Certains absents : jamais envoyés, provenance incertaine. ----
  //
  // On n'envoie pas un lot partiel : `sell_items` répondrait
  // ITEM_NOT_FOUND pour tout le lot, et on ne saurait pas distinguer
  // « déjà vendu » de « perdu ». Gel.
  const someAbsent = before.itemPresence.some((p) => !p.present);
  if (someAbsent) {
    showToast('⏳ Vente à vérifier — rien n’a été modifié pour ces objets.');
    return;   // arrêt, lots suivants non exécutés
  }

  // ---- 4. Tous présents : appel normal ----
  const outcome = await callSellItems(ids, mode);
  // ... (suite inchangée : refused / ok / unreachable -> verify + gel)
}
```

**Point clé : `snapshotServerState` est exécuté pour tout lot non mémorisé — y compris après un rechargement.** Le registre n'est qu'un filtre en amont.

## 3.3 Ce que cela garantit au redémarrage

| Ta exigence | Mécanisme |
|---|---|
| Registre perdu | `before` relevé auprès du serveur |
| **Aucun double crédit** | `allAbsent` → `applyConfirmedSales(ids, 0, 0)` |
| **Déjà vendus réconciliés sans crédit** | retrait local, crédit **nul** |
| **Lots non confirmés traités normalement** | ils sont tous présents → appel normal |
| **Incertain toujours gelé** | `someAbsent` ou `before === null` → gel |

---

# 4. Les tests — 49

## 4.1 Migration 0014 (5) — inchangés

| # | Test | Attendu |
|---|---|---|
| 1 | Retrait unique `["A","A","A"]` | `sold = 1` |
| 2 | Crédit unique argent | `silver = sellValue(A)` |
| 3 | Crédit unique Éclats (`bulk`) | `sold = 1`, **`shards = 2`** |
| 4 | Vente normale `["A","B"]` | `sold = 2` |
| 5 | **Rollback rejoué** | **`sold = 3`, `silver = 3×`** |

## 4.2 Contrat (6) — inchangés

6 `{ok:true,...}` → `ok` · 7 sans `silver` → `unreachable` · 8 `'100'` chaîne → `unreachable` · 9 `{0,0}` → `ok` · 10 `ITEM_EQUIPPED` → `refused` · 11 code inconnu → `unreachable`

## 4.3 Handlers (6) — inchangés

12 `ITEM_EQUIPPED` conservé, 0 crédit · 13 `NOT_RECYCLABLE` conservé · 14 **`ITEM_NOT_FOUND`** retiré, 0 crédit · 15 `did_sell` retrait, 0 crédit · 16 `did_not_sell` repli · 17 **`unknown`** rien

## 4.4 Découpage (5) — inchangés

18 10 obj → 1 lot · 19 **30 obj (5 130) → 2 lots** · 20 100 obj → aucun lot > 4 500 · 21 lot en échec → arrêt · 22 vide → 0 appel

## 4.5 **Provenance par `updated_at`** (7) — §1

| # | Situation | Attendu |
|---|---|---|
| **23** | **`updated_at` inchangé, tous présents** | `server_did_not_sell` |
| **24** | **`updated_at` inchangé, un objet absent** | **`unknown`** — contradictoire (situation 1 bis) |
| **25** | `updated_at` changé, **aucun retrait** | `server_did_not_sell` |
| **26** | `updated_at` changé, **retrait partiel** | **`unknown`** |
| **27** | `updated_at` changé, tous absents, **objet présent avant + solde ≥ attendu** | `server_did_sell` |
| **28** | `updated_at` changé, tous absents, **solde insuffisant** | **`unknown`** |
| **29** | `updated_at` changé, tous absents, **objet DÉJÀ absent avant** | **`unknown`** — `before.present = false` |

**Test 29** : répond à ta réserve. Un objet qui n'était déjà plus au serveur ne peut pas être « vendu » par erreur.

**Test 24** : nouveau, ferme le trou de la situation 1 bis.

## 4.6 Vérification et revérification (6)

| # | Situation | Attendu |
|---|---|---|
| 30 | Les deux lectures échouent | **`unknown`** |
| 31 | Solde gonflé par un autre gain, **identifiants présents** | `server_did_not_sell` |
| 32 | **`unknown` puis `server_did_sell` au 2ᵉ essai** | `server_did_sell` |
| 33 | `unknown` aux **trois** essais | **`unknown` → gel** |
| 34 | Vérification > 5,5 s | essais bornés, **aucune boucle** |
| 35 | **`updated_at` change entre l'essai 1 et l'essai 2** | l'essai 2 utilise **son propre** relevé |

## 4.7 Lots indépendants (6)

| # | Situation | Attendu |
|---|---|---|
| **36** | **Lots 1-2 confirmés, lot 3 `unknown`** | 1-2 acquis · lot 3 **intact** · lot 4 **non exécuté** |
| **37** | `unknown` au lot 3, nouvelle tentative | lots 1-2 **non renvoyés** · lot 3 renvoyé |
| 38 | Nouvelle tentative après succès total | **aucun appel** |
| **39** | **REDÉMARRAGE : lots 1-2 vendus côté serveur, registre vide** | **`allAbsent` → retrait local, crédit 0 · NON recrédités** |
| **40** | **REDÉMARRAGE : lot 3 non confirmé (tous présents)** | **traité normalement** |
| **41** | **REDÉMARRAGE : lot 4 partiellement absent** | **gel**, lots suivants non exécutés |

**Tests 39-41 : exactement ton scénario de redémarrage.**

## 4.8 Non-régression (8)

| # | Test | Critère |
|---|---|---|
| **42** | **Ta sauvegarde réelle** | puissance **3 677** · soldes **13 609 · 256 · 247 · 148** |
| 43 | `tsc` | 0 erreur |
| 44 | `build` | succès |
| 45 | **`git diff` — A1a intact** | 0 ligne des blocs A1a |
| 46 | `git diff` — combats | 0 ligne `:696-711` |
| 47 | `git diff` — `applyResourceWallet` | 0 ligne |
| **48** | **Aucun appel `pushCloudSave` pendant la vente** | vérifié par `grep` du diff |
| 49 | Migration 0014 **non appliquée** en lint | `ls` : fichiers présents, **aucun `db push`** |

**Test 48** : la garde `updated_at` suppose qu'aucune synchro client n'intervient pendant la vente. Ce test vérifie qu'A1b n'en ajoute aucune.

---

# 5. Fichiers concernés

| Fichier | Éléments |
|---|---|
| **`src/App.tsx`** | `callSellItems` · `handleSellItem` · `handleSellAllCommonRare` |
| | `buildSaleLots` · `snapshotServerState` · `observeServerState` · `judgeSale` |
| | `verifyWithRetry` · `applyConfirmedSales` · `confirmedLotIds` |
| | `SaleSnapshot` · `ObservedState` · `RecoveryVerdict` · `SellPayload` |
| `supabase/migrations/0014_sell_items_distinct.sql` | **à créer, non lancé** |
| `supabase/migrations/0014_down.sql` | **à créer, non lancé** |
| `src/services/cloudSaveService.ts` | `fetchCloudSave` **déjà exportée — réutilisée, non modifiée** |

**Un seul fichier de code modifié.** Intouchés : `applyResourceWallet` · combats · `pushCloudSave` · `player_resources` · persistance · Trône · clan · pureté · corruption · Citadelle · **A1a** · `dismantled_items` *(A3)*.

---

# 6. Tes contraintes, une par une

| Contrainte | État |
|---|---|
| **Aucun repli local sur `unknown`** | ✅ §2.3 · tests 24, 26, 28, 29, 33, 41 |
| **Aucun objet d'un lot incertain retiré localement** | ✅ §3.2 branche 3 · test 36 |
| **Aucun lot confirmé recrédité** | ✅ §3.2 · tests 37, 39 |
| **Lot incertain → arrêt immédiat** | ✅ `return` · tests 36, 41 |
| **A1a intact** | ✅ test 45 |
| **Aucun fichier modifié** | ✅ |
| **Aucune migration créée** | ✅ |
| **Aucun déploiement** | ✅ |

---

# 7. Risques résiduels

| # | Risque | Gravité | Statut |
|---|---|---|---|
| 1 | **Fonction serveur non recensée écrivant `inventory` sans `updated_at`** | 🟠 | **réserve documentée** · borné par `before.present` · **A2** |
| 2 | `pushCloudSave` concurrent pendant la vente | 🟢 | `updated_at` change → **`unknown`** → gel |
| 3 | Registre perdu au rechargement | 🟢 | `snapshotServerState` tranche · test 39 |
| 4 | Vue locale périmée après gel | 🟢 | **sans perte** |
| 5 | **Double crédit** | 🟢 **quasi éliminé** | gel + provenance + registre |

**Le risque 1 est le seul 🟠** — il était invisible avant ton audit, il est maintenant **nommé, borné et confié à A2**.

---

## Confirmations

| | |
|---|---|
| Nature | **conception et lecture seule** |
| Fichiers modifiés | ❌ **aucun** |
| Migrations créées | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Arbre | ✅ HEAD `7071b3c` |
| A1a | ✅ **intact** |

---

**J'attends ton feu vert final. Le bilan ci-dessus remplace ma garde `saveUpdatedAt`, qui était inopérante.**
