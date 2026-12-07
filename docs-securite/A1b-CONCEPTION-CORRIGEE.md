# A1b — Conception corrigée

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `a58a621`
**Nature :** **conception et lecture seule** — aucun code modifié, aucune migration créée, aucun déploiement
**Statut :** en attente de ta validation finale

---

# Les cinq corrections

| # | Ta demande | Traitement |
|---|---|---|
| **1** | `unknown` : jamais de crédit local | §3 — **repli supprimé**, gel + revérification |
| **2** | Comparer les identifiants exacts + solde avant/après | §2 — l'identifiant devient la preuve primaire |
| **3** | Tests de la migration : retrait, argent, Éclats, rollback | §4.A — **5 tests** |
| **4** | Lots : cible 4 500, application différée | §4 — conservé tel quel |
| **5** | Tests : vérification impossible, état contradictoire, revérification | §5 — **31 tests** |

---

# 1. Ce que change ta correction 1

## 1.1 Mon erreur

J'avais écrit :

> `unknown` → **repli local**, par prudence. Ta règle permanente : aucune perte.

**C'était une erreur de raisonnement.** En cas d'incertitude, le repli local **crédite et retire l'objet** — deux actions irréversibles sur la base d'une information qu'on vient de déclarer incertaine.

| Choix | Si le serveur a vendu | Si le serveur n'a pas vendu |
|---|---|---|
| **Repli** (mon erreur) | **double crédit** | correct |
| **Gel** (ta correction) | vue locale périmée, **aucune perte** | **aucune modification** |

**Le gel est le seul choix qui ne peut pas produire d'irréversibilité à partir d'une incertitude.**

## 1.2 La conséquence, et pourquoi elle rend le système convergent

Avec le gel, un joueur dont la vérification échoue **ne perd rien et ne gagne rien**. Son inventaire et ses soldes restent **inchangés**.

L'état peut alors se résoudre de deux façons :

| Scénario réel | Ce qui se passe au **prochain essai de vente** |
|---|---|
| Le serveur **avait vendu** | `sell_items` répond **`ITEM_NOT_FOUND`** → **ta décision 2** : retrait local sans crédit. **Convergence.** |
| Le serveur **n'avait pas vendu** | `sell_items` réussit normalement. **Convergence.** |

**Ta correction 1 et ta décision 2 se complètent parfaitement** : le gel ne laisse jamais de situation bloquée, parce que le prochain appel tranche.

**C'est un argument décisif en faveur du gel** — et il n'existait pas dans ma conception précédente.

## 1.3 Une divergence assumée avec A1a

| | A1a (quêtes) | A1b (ventes) |
|---|---|---|
| Incertitude | **repli local** | **gel** |

**Pourquoi cette différence :** une quête crédite **de la monnaie**, une vente **détruit un bien**. Le repli d'une quête au pire sur-crédite ; le repli d'une vente au pire **fait disparaître un objet**. **A1b est délibérément plus strict.**

**A1a n'est pas modifié.**

---

# 2. La vérification — les identifiants comme preuve primaire

## 2.1 Ta correction

> *Une simple augmentation du solde ne suffit pas, car d'autres gains peuvent intervenir entre les lectures.*

**Exact.** Mon algorithme précédent concluait `server_did_sell` sur `silverGrew || shardsGrew` — un gain de combat dans l'intervalle aurait suffi à le tromper.

## 2.2 La hiérarchie corrigée

| Rang | Preuve | Force |
|---|---|---|
| **1** | **Les identifiants exacts sont-ils absents de l'inventaire serveur ?** | **Déterminante** — `sell_items` les a retirés atomiquement |
| 2 | Le solde a-t-il augmenté **d'au moins** le montant attendu ? | **Corroborante** |

**L'identifiant est la preuve primaire ; le solde ne fait que confirmer.**

## 2.3 Ce que la lecture sert réellement

`loadHeroFromCloud()` (`supabaseCloud.ts:92`) exécute :

```ts
.from('heroes').select('save_json').eq('user_id', userData.user.id)
```

**Il lit `save_json` après l'`UPDATE` de `sell_items`.** C'est donc **l'état serveur réel**, pas un cache.

`fetchResourceWallet()` lit `player_resources`, mis à jour par la **même transaction** que l'`UPDATE`. **Les deux lectures sont cohérentes entre elles.**

## 2.4 L'algorithme corrigé

```ts
type RecoveryVerdict =
  | 'server_did_sell'
  | 'server_did_not_sell'
  | 'unknown';

type SaleSnapshot = { silver: number; soulShards: number };

async function verifySaleOutcome(
  ids: string[],                    // identifiants EXACTS du lot
  before: SaleSnapshot,             // soldes relevés AVANT la tentative
  expected: SaleSnapshot            // montants crédités par sell_items
): Promise<RecoveryVerdict> {
  const [remote, wallet] = await Promise.all([
    loadHeroFromCloud(),
    fetchResourceWallet(),
  ]);

  // Lecture impossible : on ne conclut rien.
  if (!remote.save || !wallet) return 'unknown';

  const serverIds = new Set((remote.save.inventory || []).map((i) => i.id));
  const present = ids.filter((id) => serverIds.has(id));
  const absent = ids.length - present.length;

  // --- Preuve primaire : les identifiants ---

  // Tous encore présents : le serveur n'a pas retiré les objets.
  if (present.length === ids.length) return 'server_did_not_sell';

  // Aucun présent : le serveur les a retirés. On exige la corroboration
  // du solde, sans quoi le retrait vient d'une autre source.
  if (absent === ids.length) {
    const silverOk =
      (wallet.silver ?? 0) >= before.silver + expected.silver;
    const shardsOk =
      (wallet.soulShards ?? 0) >= before.soulShards + expected.shards;
    return silverOk && shardsOk ? 'server_did_sell' : 'unknown';
  }

  // Retrait PARTIEL : sell_items est atomique, il ne peut pas produire
  // ce résultat. L'absence vient d'ailleurs -> contradictoire.
  return 'unknown';
}
```

## 2.5 Les quatre situations, et leur traitement

| Situation | Verdict | Justification |
|---|---|---|
| Tous les identifiants **présents** | `server_did_not_sell` | `sell_items` n'a rien retiré |
| Tous **absents** + solde **≥ attendu** | `server_did_sell` | retrait + paiement cohérents |
| Tous **absents** + solde **insuffisant** | **`unknown`** | retrait venu d'ailleurs — on ne sait pas si ce paiement est le nôtre |
| **Retrait partiel** | **`unknown`** | **état contradictoire** : impossible via `sell_items` |

### Pourquoi `>=` et non `===`

D'autres gains peuvent intervenir entre les lectures — ta remarque. **`>=` est donc la seule forme qui ne produise pas de faux négatif.**

Un **faux positif** exigerait que des identifiants aient disparu **et** que le solde ait monté d'au moins le montant attendu **sans** que la vente ait eu lieu. Les deux ensemble sont improbables, et le résultat serait un **retrait local sans crédit** — pas un double crédit.

## 2.6 Le cas du mode `single`

`v_per_item = 0` en mode `single` → `v_shards = 0`.

**En vente simple, le contrôle des Éclats est donc `>=` sur une valeur nulle** — il passe toujours, ce qui est correct.

---

# 3. Le gel et la revérification

## 3.1 Ce qui se passe sur `unknown`

**Aucune modification locale.** Ni crédit, ni retrait.

```ts
// Verdict unknown — ta correction 1.
// On ne touche NI l'inventaire NI les soldes. Aucune action irréversible
// ne doit découler d'une information incertaine.
showToast('⏳ Vente à vérifier — rien n’a été modifié sur votre partie.');
```

Le lot reste dans l'inventaire local. **Le joueur peut réessayer** : le prochain appel tranche (§1.2).

## 3.2 La revérification programmée

Ta demande : *« prévoir une nouvelle vérification »*.

```ts
const RECHECK_DELAYS_MS = [1500, 4000];   // deux revérifications

async function verifyWithRetry(ids, before, expected) {
  let verdict = await verifySaleOutcome(ids, before, expected);

  for (const delay of RECHECK_DELAYS_MS) {
    if (verdict !== 'unknown') return verdict;
    await sleep(delay);
    verdict = await verifySaleOutcome(ids, before, expected);
  }
  return verdict;   // peut rester 'unknown'
}
```

| Point | Choix |
|---|---|
| Nombre de revérifications | **2** |
| Délais | **1,5 s** puis **4 s** |
| Total maximal | **5,5 s** |
| Pourquoi ces délais | le premier couvre une écriture serveur en vol, le second une latence réseau |
| Si toujours `unknown` | **gel définitif pour cette tentative** — le joueur tranche en réessayant |

## 3.3 Pourquoi s'arrêter à deux

Un nombre fini est nécessaire : **on ne peut pas faire attendre indéfiniment**. Deux essais couvrent la latence réaliste ; au-delà, le problème est durable et **le réessai du joueur est plus fiable qu'une boucle silencieuse**.

**Aucune boucle infinie, aucun blocage d'interface** : la vérification est asynchrone, l'écran reste réactif.

## 3.4 Le coût

| Cas | Lectures supplémentaires |
|---|---|
| Succès | **0** |
| Refus explicite | **0** |
| **Incertitude** | **2 par revérification**, soit **6 au maximum** |

**Le cas normal ne paie rien.**

---

# 4. La migration 0014 — correction 3

## 4.1 Le correctif conservé

```sql
SELECT array_agg(DISTINCT value) INTO v_ids
  FROM jsonb_array_elements_text(p_items) AS value;
```

**Une seule ligne.** Le reste du corps est recopié **à l'identique** depuis `0010`.

## 4.2 Pourquoi cela corrige trois choses d'un coup

`v_ids` est la **seule source** de :

| Élément | Ligne 0010 | Effet du `DISTINCT` |
|---|---|---|
| **Le prix** | `FOR v_id IN SELECT unnest(v_ids)` | un objet compté **une fois** |
| **Le retrait** | `WHERE NOT (it->>'id' = ANY(v_ids))` | déjà dédupliqué — **inchangé** |
| **Les Éclats** | `v_count = v_ids.length` | **un objet → 2 Éclats**, pas 4 |

**Les trois devenaient incohérents ; la déduplication les rend cohérents par construction.**

## 4.3 Fichiers

| Fichier | Contenu |
|---|---|
| `supabase/migrations/0014_sell_items_distinct.sql` | corps 0010 + `DISTINCT` |
| `supabase/migrations/0014_down.sql` | corps 0010 **exact**, sans `DISTINCT` |

**Aucune donnée de joueur touchée. Aucun verrou. `CREATE OR REPLACE` atomique.**

---

# 5. Les tests — 31

## 5.A Migration 0014 (5 tests) — ta correction 3

Sur `begin…rollback`, rôle `authenticated`, avec un inventaire de test :

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"<uuid-test>"}', true);
set local role authenticated;
```

| # | Test | Attendu |
|---|---|---|
| **1** | **Retrait unique** : `["A","A","A"]` | inventaire serveur **perd A une seule fois** — `sold = 1` |
| **2** | **Crédit unique en argent** : `["A","A","A"]` mode `single` | `silver = sellValue(A)`, **pas 3×** |
| **3** | **Crédit unique en Éclats** : `["A","A","A"]` mode `bulk` | `sold = 1`, **`shards = 2`** — pas 4 |
| **4** | Vente normale `["A","B"]` | `sold = 2`, `silver = A+B` — **comportement inchangé** |
| **5** | **Rollback** : rejouer `0014_down` puis `["A","A","A"]` | **`sold = 3`, `silver = 3×`** — l'ancien comportement est **exactement restauré** |

**Le test 5 est décisif** : il prouve que le retour arrière est **fidèle**, pas seulement « sans erreur ».

**Le test 3 est le plus révélateur** : avant correction, un seul objet retiré produisait 4 Éclats.

## 5.B Contrat `sell_items` (6 tests)

| # | Entrée | Attendu |
|---|---|---|
| 6 | `{ok:true, silver, shards}` | `ok` |
| 7 | `{ok:true}` sans `silver` | `unreachable` |
| 8 | `{ok:true, silver:'100'}` chaîne | `unreachable` |
| 9 | `{silver:0, shards:0}` | **`ok`** — zéro légitime |
| 10 | `ITEM_EQUIPPED` | `refused` |
| 11 | Code inconnu | `unreachable` |

## 5.C Handlers (6 tests)

| # | Test | Attendu |
|---|---|---|
| 12 | Refus `ITEM_EQUIPPED` | **objet conservé**, aucun crédit |
| 13 | Refus `NOT_RECYCLABLE` | **objet conservé**, aucun crédit |
| 14 | **Refus `ITEM_NOT_FOUND`** | **objet retiré**, **aucun crédit** — ta décision 2 |
| 15 | Verdict `server_did_sell` | **retrait**, **aucun crédit** |
| 16 | Verdict `server_did_not_sell` | **repli : retrait + crédit** |
| 17 | **Verdict `unknown`** | **NI retrait NI crédit — état local inchangé** |

## 5.D Découpage en lots (5 tests)

| # | Test | Attendu |
|---|---|---|
| 18 | 10 objets, 1 700 argent | **1 lot**, 1 appel |
| 19 | **30 objets verts au niveau 9 (5 130)** | **2 lots** : 4 104 + 1 026 |
| 20 | 100 objets | lots multiples, **aucun > 4 500** |
| 21 | **Lot 2 échoue** | **arrêt** — lot 1 acquis, **lot 2 ni retiré ni crédité** |
| 22 | Inventaire vide | **aucun appel** |

## 5.E Vérification d'état (6 tests) — ta correction 5

| # | Situation | Attendu |
|---|---|---|
| 23 | Identifiants absents + solde ≥ attendu | `server_did_sell` |
| 24 | Identifiants présents | `server_did_not_sell` |
| 25 | **Réponse perdue + vérification impossible** (les deux lectures échouent) | **`unknown` → gel** |
| 26 | **État contradictoire** : retrait partiel des identifiants | **`unknown` → gel** |
| 27 | **Identifiants absents mais solde insuffisant** | **`unknown` → gel** |
| 28 | **Revérification** : `unknown` puis `server_did_sell` au 2ᵉ essai | **verdict final `server_did_sell`** |
| 29 | **Solde gonflé par un autre gain** : identifiants **présents**, solde en hausse | **`server_did_not_sell`** — le gain parasite ne trompe pas |

**Le test 29 est la réponse directe à ta correction 2** : une hausse de solde seule ne produit jamais `server_did_sell`, puisque les identifiants priment.

## 5.F Non-régression (3 tests)

| # | Test | Critère |
|---|---|---|
| **30** | **Ta sauvegarde réelle** (4 objets, 535 argent, 1 lot) | puissance **3 677** · soldes **13 609 · 256 · 247 · 148** |
| 31 | `tsc` + `build` + `git diff` | 0 erreur · succès · **aucune ligne** des combats, d'`applyResourceWallet`, ni d'A1a |

**Le test 31 vérifie explicitement qu'A1a reste intact.**

---

# 6. Fichiers concernés

## 6.1 Code — `src/App.tsx` uniquement

| Élément | Nature |
|---|---|
| `callSellItems` | retour `CallOutcome<SellPayload>` |
| `handleSellItem` | refus → conservé · `ITEM_NOT_FOUND` → retiré sans crédit |
| `handleSellAllCommonRare` | découpage + application différée |
| `buildSaleLots` | **nouvelle** |
| `verifySaleOutcome` | **nouvelle** |
| `verifyWithRetry` | **nouvelle** |
| `applyConfirmedSales` | **nouvelle** |
| `SellPayload`, `isValidSellPayload`, `RecoveryVerdict` | types |
| `BUSINESS_REFUSALS` | **déjà prêt** (A1a) |

## 6.2 Migrations — à créer, **non lancées**

`0014_sell_items_distinct.sql` · `0014_down.sql`

## 6.3 Intouchés

`applyResourceWallet` · crédits de combat · `player_resources` · persistance · Trône · clan · pureté · corruption · Citadelle · **A1a** · `dismantled_items` *(A3)*

---

# 7. Ordre d'exécution

| Étape | Action | Bloquant |
|---|---|---|
| **1** | Migration 0014 + `_down` | ✅ |
| **2** | Tests 1-5 sur `begin…rollback` | ✅ |
| **3** | A1b — contrat | |
| **4** | A1b — lots | |
| **5** | A1b — vérification et gel | |
| **6** | Tests 6-31 | |
| **7** | Arrêt et présentation | ✅ |

---

# 8. Risques résiduels — déclarés

| # | Risque | Gravité | Statut |
|---|---|---|---|
| 1 | Vue locale périmée après une vente effectivement faite puis gelée | 🟢 | **sans perte** — le réessai tranche par `ITEM_NOT_FOUND` |
| 2 | Deux revérifications insuffisantes si le serveur est durablement lent | 🟢 | gel + réessai du joueur |
| 3 | Coût réseau en cas d'incertitude | 🟢 | 6 lectures max, cas rare |
| 4 | Divergence `sellValue` local/serveur | 🟢 | marge de 10 % |
| 5 | **Double crédit** | 🟢 **quasi éliminé** | gel sur incertitude |

**Avec ta correction 1, le risque de double crédit passe de « réduit » à « quasi éliminé ».** Il ne subsiste que si le serveur a vendu, la vérification échoue **deux fois**, et le joueur ne réessaie jamais — auquel cas il ne perd rien, il voit seulement une vue locale périmée.

---

## Confirmations

| | |
|---|---|
| Nature | **conception et lecture seule** |
| Fichiers modifiés | ❌ **aucun** |
| Migrations créées | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Arbre de travail | ✅ propre, HEAD `a58a621` |
| `main` | ✅ intacte — `7173923` |
| A1a | ✅ **intact** |

---

**J'attends ta validation finale. Rien ne sera implémenté avant.**
