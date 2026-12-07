# A1b — Audit et conception : vente sécurisée avec idempotence durable

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `9b1dc3d`
**Nature :** **audit et conception, lecture seule**
**Statut :** en attente de validation explicite

> **Aucun code modifié, aucune migration créée, aucun déploiement, aucune donnée touchée.**
> Le SQL proposé ci-dessous est **dans ce document**, pas dans `supabase/migrations/`.

---

# Synthèse en une page

**Trois constats changent la donne par rapport à ma conception précédente (`9b1dc3d`) :**

| # | Constat | Conséquence |
|---|---|---|
| **1** | **`applyResourceWallet` est monotone** — ne décrémente jamais | **Un crédit local est irréversible.** C'est pourquoi ne jamais créditer sans certitude |
| **2** | **Aucune table ne trace les ventes** | Ni idempotence, ni reprise, ni audit possible aujourd'hui |
| **3** | **`claim_ledger` fournit le modèle exact** — PK composite, écriture réservée au `SECURITY DEFINER` | Le registre peut être bâti sans invention |

**Et une conclusion d'architecture :**

> **`sale_ledger` remplace la garde `updated_at` comme mécanisme principal.** `updated_at` devient un filet de sécurité de second rang, pas la preuve. C'est un progrès, car ta règle — *« ne pas considérer `saveUpdatedAt` comme une preuve de vente »* — devient structurellement respectée.

---

# PHASE 1 — AUDIT

## 1. `sell_items` et son fonctionnement transactionnel

**Fonction active :** `public.sell_items(p_items jsonb, p_mode text DEFAULT 'single')` — `0010_sell_items_shards.sql:27`.

### 1.1 Le déroulé réel

| Étape | Ligne | Opération | Effet |
|---|---|---|---|
| 1 | `:52` | `auth.uid()` | identité |
| 2 | `:55-83` | validations (`AUTH_REQUIRED`, `BAD_MODE`, `NO_ITEMS`, `TOO_MANY_ITEMS` > 200) | refus **avant** toute lecture |
| 3 | `:85` | **`SELECT save_json … FOR UPDATE`** | **pose le verrou de ligne sur `heroes`** |
| 4 | `:92` | `array_agg(value)` | **⚠️ sans `DISTINCT` — voir §2.3** |
| 5 | `:95-100` | objet **équipé** ? | `ITEM_EQUIPPED` |
| 6 | `:103-109` | objet **présent au sac** ? | `ITEM_NOT_FOUND` |
| 7 | `:113-121` | mode `bulk` : tout blanc/vert ? | `NOT_RECYCLABLE` |
| 8 | `:124-131` | prix lu **sur l'objet réel** | `v_total`, `v_count` |
| 9 | `:133` | `v_total > 5 000` ? | `SALE_TOO_LARGE` |
| 10 | `:138` | `v_shards := v_count × v_per_item` | 2 Éclats/objet en `bulk`, 0 en `single` |
| 11 | **`:140-143`** | **`UPDATE heroes` — retrait** | écrit `inventory` **et** `updated_at = now()` |
| 12 | **`:145-147`** | **`INSERT player_resources silver`** | crédit argent |
| 13 | **`:149-154`** | **`INSERT player_resources soulShards`** | crédit Éclats |
| 14 | `:156-157` | relecture du portefeuille | `wallet` retourné |

### 1.2 Transactionnalité — constat vérifié

**La fonction est une transaction unique.** Aucun `COMMIT`, aucun `BEGIN` imbriqué, aucun `EXCEPTION` — donc :

- une erreur **après** l'`UPDATE` annule aussi le retrait ;
- une erreur **avant** l'`UPDATE` ne touche rien ;
- **le retrait et le crédit sont indivisibles.**

**Vérifié :** `grep -c "EXCEPTION\|COMMIT\|ROLLBACK"` sur le corps → **0**.

### 1.3 Ce que cela garantit — et ce que cela ne garantit pas

| Propriété | État |
|---|---|
| Retrait + crédit atomiques | ✅ **garanti** |
| Pas de vente partielle | ✅ **garanti** |
| **Idempotence** | ❌ **absente** |
| **Trace de la vente** | ❌ **absente** |
| **Reprise possible** | ❌ **impossible** |

> **Le serveur est correct sur l'atomicité, et nu sur la traçabilité.** C'est exactement le vide que `sale_ledger` doit combler.

### 1.4 Le verrou `FOR UPDATE`

`:85` verrouille la ligne `heroes` jusqu'à la fin de la transaction. **Deux appels concurrents du même joueur sont donc sérialisés** — le second relit un inventaire déjà amputé et reçoit `ITEM_NOT_FOUND`.

**C'est une protection réelle contre le double crédit serveur** : deux `sell_items` simultanés sur les mêmes objets ne peuvent pas tous deux réussir.

**Mais elle ne protège pas** contre un **rejeu séquentiel** avec un inventaire reconstitué, ni contre une réponse perdue suivie d'une nouvelle tentative sur d'**autres** objets.

---

## 2. Migrations et tables de suivi

### 2.1 Recensement

| Migration | Apport |
|---|---|
| `0008` | `dismantled_items`, `initial_crystal_claims`, `resource_sources` (plafonds) |
| `0009` | `player_reserves`, **`claim_ledger`**, `sell_items(v1)`, `claim_quest_reward`, `claim_combat_reward` |
| `0010` | `sell_items(v2, mode)`, `DROP` de la v1 |
| `0011` | durcissement des quêtes |
| `0012` | durcissement des récompenses morales |
| `0013` | réconciliation du portefeuille |

### 2.2 Le modèle à suivre : `claim_ledger`

```sql
CREATE TABLE public.claim_ledger (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claim_kind text NOT NULL,
  claim_ref  text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, claim_kind, claim_ref)
);
```

| Élément | Choix | Réutilisation pour les ventes |
|---|---|---|
| **PK composite** | `(user_id, kind, ref)` | **`(user_id, sale_id)`** |
| RLS | `SELECT` seul pour le propriétaire | identique |
| **Écriture** | `REVOKE INSERT, UPDATE, DELETE … FROM authenticated` | **identique** |
| Écrit par | **la seule fonction `SECURITY DEFINER`** | identique |

> **`claim_ledger` est non-inscriptible par `authenticated` (`42501` vérifié lors de l'audit A1).** Le client ne peut donc **ni forger une vente, ni effacer une trace**. C'est le niveau de garantie à reproduire.

### 2.3 `dismantled_items` — présent mais inutilisé

| Fait | Vérification |
|---|---|
| Table créée en `0008` | ✅ |
| **0 ligne** en base | ✅ `select count(*)` |
| **`sell_items` ne l'écrit pas** | ✅ `grep -c` sur le corps → **0** |

**Ce n'est donc pas un registre de ventes.** Ta demande de conception confirme qu'il ne doit pas être détourné : il reste réservé à A3.

### 2.4 Absence de toute table de vente

> **Il n'existe aujourd'hui aucun `sale_id`, aucune trace, aucun résultat mémorisé.**
> Une vente réussie n'est reconstituable **que** par recoupement de deux soldes.

---

## 3. Appels client

### 3.1 Les trois points d'entrée

| Fonction | Ligne | Rôle |
|---|---|---|
| `callSellItems` | `App.tsx:1340` | construit l'appel RPC |
| `handleSellItem` | `:1371` | vente unitaire |
| `handleSellAllCommonRare` | `:1395` | vente groupée |

### 3.2 `callSellItems` — constat

```ts
async function callSellItems(items, mode) { … rpc('sell_items', { p_items, p_mode }) … }
```

| Fait | Portée |
|---|---|
| **Aucun identifiant de vente envoyé** | ❌ |
| **Aucun enregistrement préalable** | ❌ |
| Retour normalisé avec `Number(x) \|\| 0` | ⚠️ **corrigé par A1a pour les quêtes, reste à corriger pour les ventes** |

### 3.3 Aucune génération d'identifiant

```bash
grep -rn "crypto.randomUUID\|uuid" src/App.tsx | grep -c sell   →   0
```

> **Chaque appel est anonyme.** Si la réponse se perd, **rien au monde ne peut dire si la vente a eu lieu**, sauf à recouper deux soldes.

---

## 4. Le repli local

### 4.1 Ce qu'il fait — vérifié

| Handler | Lignes | Comportement sur échec réseau |
|---|---|---|
| `handleSellItem` | `:1388-1392` | **retire l'objet ET crédite** localement |
| `handleSellAllCommonRare` | `:1418-1428` | **retire tous les objets ET crédite** |

### 4.2 La faille, nommée

> **Le repli local s'exécute sur *échec*, pas sur *échec prouvé*.** Une simple coupure réseau déclenche le crédit.

| Scénario | Conséquence |
|---|---|
| Le serveur a **réussi**, la réponse s'est perdue | **double crédit** (serveur + local) |
| Le serveur a **échoué** | crédit local, cohérent par chance |

**Et un second défaut, plus grave encore :**

> **Le repli n'est pas conditionné à la cause.** Un refus métier (`ITEM_EQUIPPED`) et une panne réseau empruntent le même chemin dans les versions antérieures à A1a. A1a a corrigé cela **pour les quêtes uniquement**. **Les ventes n'ont pas été corrigées.**

---

## 5. Synchronisation inventaire / monnaies / serveur

### 5.1 Qui fait foi

| Source | Fait foi ? |
|---|---|
| `heroes.save_json` | ✅ **oui** — l'écran lit cette valeur |
| `player_resources` | ⚠️ secondaire, alimente `fetchResourceWallet` |
| Local (`localStorage`) | non — survit à un rechargement mais perd face au cloud |

**Écart mesuré le 02/12 :**

| | `player_resources` | `save_json` | Écart |
|---|---|---|---|
| Argent | 7 809 | **13 609** | **+5 800** |
| Rubis | 201 | **256** | +55 |
| Éclats | 111 | **247** | +136 |

**Cause prouvée :** crédits du **repli local**, jamais transmis au serveur.

### 5.2 `applyResourceWallet` — le constat décisif

`App.tsx:1060`, logique monotone à `:1066`.

> **Elle ne décrémente jamais.** Un crédit local est donc **définitif** : aucun mécanisme ne peut le retirer.

**C'est la raison structurelle pour laquelle il ne faut jamais créditer sans certitude** — un double crédit local n'est pas rattrapable par le client.

---

## 6. Reprise après fermeture ou perte de connexion

### 6.1 Persistance existante

| Élément | Emplacement |
|---|---|
| Sauvegarde de jeu | `localStorage` — `STORAGE_KEY = 'couronne_obsidienne_s_gravare_v1'` (`statsAndCombat.ts:37`) |
| Sauvegarde corrompue | `STORAGE_BACKUP_KEY` (`:642`) |
| Autosave cloud | `useCloudSave`, délai **4 000 ms** |

### 6.2 Ce qui manque — totalement

| Besoin | État |
|---|---|
| « Vente en cours » persistée | ❌ **inexistant** |
| Identifiant survivant à un rechargement | ❌ **inexistant** |
| Consultation d'un résultat après coup | ❌ **impossible** (aucune table) |
| Reprise au démarrage | ❌ **inexistante** |

### 6.3 La fenêtre de perte, chiffrée

```
t0  clic « vendre »
t1  appel RPC part  ───────────┐
t2  [fermeture / perte réseau] │  ← aucune trace locale
t3  le serveur exécute         │
t4  la réponse n'arrive jamais ┘
t5  redémarrage → le joueur ne sait pas, le code non plus
```

**Durée de la fenêtre : de quelques centaines de ms à plusieurs secondes.** **Aucun mécanisme ne la couvre aujourd'hui.**

---

## 7. Faille `DISTINCT` — confirmée par l'audit

`:92` — `SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items)`

**Aucune déduplication.** Conséquences sur un lot `["item_A","item_A"]` :

| Élément | Calcul | Résultat |
|---|---|---|
| Prix | boucle sur **2** occurrences | **2 × `sellValue`** |
| Retrait | `WHERE NOT (id = ANY(v_ids))` | **A retiré une fois** |
| Éclats (`bulk`) | `v_count = 2`, `v_per_item = 2` | **4 Éclats pour 1 objet** |

**Exploitabilitable ?** Le client ne produit pas de doublons dans ses lots. **Mais `sell_items` est appelable directement par `authenticated`** : un client forgé envoie `["A" × 50]`, obtient **50 × 158 = 7 900** refusé par le plafond… mais `["A" × 30]` passe et donne **4 740 argent pour un objet à 158** — **×30**.

> **L'audit confirme la solution `DISTINCT`.** Elle corrige prix, retrait et Éclats d'un seul coup.

---

# PHASE 2 — RISQUES ENCORE PRÉSENTS

| # | Risque | Gravité | Couvert par |
|---|---|---|---|
| **R1** | **Double crédit sur réponse perdue** | 🔴 | `sale_ledger` + patch client |
| **R2** | **Aucune idempotence** : deux appels = deux ventes | 🔴 | `sale_ledger` |
| **R3** | **Aucune reprise** après fermeture | 🔴 | clé locale + `sale_ledger` |
| **R4** | **Doublons `array_agg`** — ×30 exploitable | 🟠 | `DISTINCT` |
| **R5** | **Repli local sur simple panne** | 🔴 | patch client |
| **R6** | Crédit local **monotone** → irréversible | 🔴 | ne créditer que sur certitude |
| **R7** | Divergence `save_json` / `player_resources` | 🟠 | `sale_ledger` l'expose, A3 la réconcilie |
| **R8** | Aucune trace d'audit des ventes | 🟠 | `sale_ledger` |
| **R9** | `sale_ledger` grossit indéfiniment | 🟢 | purge à 90 jours |
| **R10** | `localStorage` vidé (navigation privée) | 🟢 | le serveur reste la vérité |

---

# PHASE 3 — ARCHITECTURE PROPOSÉE

## 3.1 Vue d'ensemble

```
Client                                   Serveur (une transaction)
──────                                   ──────────────────────────
1. génère sale_id (UUID)
2. persiste { sale_id, lots }  ──────►   ─── AVANT l'appel ────
3. rpc sell_items(ids, mode, sale_id)

                                        4. sale_id déjà vu ?
                                           OUI → retourne `result`  (0 crédit)
                                           NON → verrou, contrôle,
                                                 retrait, crédit,
                                                 INSERT sale_ledger
                                        5. retourne { ok, silver, shards, sale_id }

6. reçoit un résultat net
   → applique localement (retrait + crédit)
   → efface la clé locale

6'. réponse perdue
   → NE RIEN APPLIQUER
   → au redémarrage : relire sale_ledger par sale_id
       done      → appliquer le résultat mémorisé
       absent    → la vente n'a pas eu lieu → rejouer le MÊME sale_id
       illisible → gel
```

## 3.2 La table `sale_ledger`

```sql
-- PROPOSITION — non créée
CREATE TABLE IF NOT EXISTS public.sale_ledger (
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sale_id      uuid        NOT NULL,
  status       text        NOT NULL DEFAULT 'done'
                           CHECK (status IN ('done','refused')),
  item_ids     text[]      NOT NULL,
  total_silver bigint      NOT NULL DEFAULT 0 CHECK (total_silver >= 0),
  total_shards bigint      NOT NULL DEFAULT 0 CHECK (total_shards >= 0),
  result       jsonb       NOT NULL,      -- la réponse exacte rendue au client
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sale_id)
);

CREATE INDEX IF NOT EXISTS sale_ledger_created_idx
  ON public.sale_ledger (created_at);

ALTER TABLE public.sale_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Ventes lisibles par leur proprietaire" ON public.sale_ledger;
CREATE POLICY "Ventes lisibles par leur proprietaire"
  ON public.sale_ledger FOR SELECT USING (auth.uid() = user_id);

-- Écriture réservée au SECURITY DEFINER, comme claim_ledger.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.sale_ledger FROM anon, authenticated;
GRANT SELECT ON public.sale_ledger TO authenticated;
```

### Justification de chaque colonne

| Colonne | Raison |
|---|---|
| **PK `(user_id, sale_id)`** | **l'idempotence elle-même.** Deux INSERT du même couple sont impossibles |
| `status` | distingue une vente réussie d'un **refus mémorisé** |
| `item_ids` | permet de prouver **quels** objets ont été retirés |
| `total_silver` / `total_shards` | trace auditable, indépendante du client |
| **`result`** | **le rejeu rend exactement la réponse initiale** |
| `created_at` | index de purge |

### Pourquoi aucun `status = 'pending'`

**La fonction est atomique.** Un état intermédiaire n'est jamais visible d'une autre session : soit la transaction a validé (ligne `done`), soit elle a échoué (aucune ligne).

> **Un `pending` n'aurait de sens qu'en découpant en deux transactions — ce qui créerait précisément le risque qu'on veut éviter.**

## 3.3 Nouvelle signature

```sql
-- PROPOSITION
DROP FUNCTION IF EXISTS public.sell_items(jsonb, text);

CREATE OR REPLACE FUNCTION public.sell_items(
  p_items   jsonb,
  p_mode    text  DEFAULT 'single',
  p_sale_id uuid  DEFAULT NULL      -- NULL = pas d'idempotence (anciens clients)
) RETURNS JSONB …
```

**Rétrocompatibilité :** `sell_items('[ids]')` et `sell_items('[ids]','bulk')` résolvent vers la nouvelle fonction grâce aux valeurs par défaut. **Aucun appel existant ne casse.**

### Le cœur — le court-circuit idempotent, avant toute lecture

```sql
  -- === IDEMPOTENCE — premier bloc de la fonction ===
  IF p_sale_id IS NOT NULL THEN
    SELECT result INTO v_prev
      FROM public.sale_ledger
     WHERE user_id = me AND sale_id = p_sale_id;

    IF FOUND THEN
      -- Rejeu : on rend la réponse initiale, SANS rien créditer ni retirer.
      RETURN v_prev;
    END IF;
  END IF;
```

**Puis, à la fin, après succès :**

```sql
  v_result := jsonb_build_object(
    'ok', true, 'mode', p_mode, 'sold', v_count,
    'silver', v_total, 'shards', v_shards,
    'wallet', v_wallet, 'sale_id', p_sale_id, 'replayed', false);

  IF p_sale_id IS NOT NULL THEN
    INSERT INTO public.sale_ledger
      (user_id, sale_id, status, item_ids, total_silver, total_shards, result)
    VALUES
      (me, p_sale_id, 'done', v_ids, v_total, v_shards, v_result);
  END IF;

  RETURN v_result;
```

**Et un refus est aussi mémorisé**, pour qu'un rejeu rende le même refus :

```sql
  -- exemple pour SALE_TOO_LARGE
  IF p_sale_id IS NOT NULL THEN
    v_refusal := jsonb_build_object('ok', false, 'error', 'SALE_TOO_LARGE', …);
    INSERT INTO public.sale_ledger
      (user_id, sale_id, status, item_ids, total_silver, total_shards, result)
    VALUES (me, p_sale_id, 'refused', v_ids, 0, 0, v_refusal);
    RETURN v_refusal;
  END IF;
```

> **Mémoriser un refus est essentiel** : sans cela, un rejeu après un refus pourrait réussir si l'état a changé, et le joueur ne comprendrait pas.

### La course concurrente

Deux appelants simultanés avec le **même** `sale_id` :

| Situation | Résolution |
|---|---|
| Le second arrive pendant la transaction du premier | il **attend** le verrou `heroes` (`FOR UPDATE`) |
| Puis il trouve la ligne `sale_ledger` | **retourne le résultat**, ne crédite pas |

**La PK `(user_id, sale_id)` est l'arbitre final.** Si un cas limite passait, l'`INSERT` lèverait une violation d'unicité — la transaction serait annulée **sans crédit**. **Le pire cas est un échec propre, jamais un double crédit.**

### Profondeur de la garantie

| Niveau | Mécanisme | Effet |
|---|---|---|
| 1 | `FOR UPDATE` sur `heroes` | sérialise les ventes d'un joueur |
| 2 | **PK `(user_id, sale_id)`** | **interdit le second enregistrement** |
| 3 | `ITEM_NOT_FOUND` | interdit de revendre un objet absent |

**Trois barrières indépendantes.**

## 3.4 Changements client

### a) Génération et persistance **avant l'appel**

```ts
const PENDING_SALE_KEY = 'sgv_pending_sale_v1';

type PendingSale = {
  saleId: string;
  lots: { ids: string[]; localSilver: number; localShards: number }[];
  startedAt: number;
};

// AVANT le premier appel — durable, synchrone.
localStorage.setItem(PENDING_SALE_KEY, JSON.stringify(pending));
```

**L'écriture précède l'appel.** Si l'application se ferme à l'instant suivant, **la clé existe déjà**.

### b) `sale_id` **stable**, jamais régénéré

```ts
// UN SEUL sale_id pour toute l'opération, y compris les reprises.
// Ta règle : jamais renvoyer une vente confirmée avec un nouvel identifiant.
const saleId = pending.saleId;
```

### c) Remplacement du repli local

| Ancien comportement | Nouveau |
|---|---|
| échec → **crédit local** | échec → **`unknown` → gel** |
| refus traité comme une panne | refus → **aucun crédit, objet conservé** |
| `ITEM_NOT_FOUND` créditait | `ITEM_NOT_FOUND` → **retrait sans crédit** |

### d) Reprise au démarrage

```ts
async function resumePendingSale() {
  const pending = readPending();
  if (!pending) return;

  for (const lot of pending.lots) {
    const record = await fetchSaleRecord(pending.saleId, lot.ids);
    //   ^ lecture RLS de sale_ledger — autorisée par la politique SELECT

    if (!record) {
      // Jamais enregistrée : la vente n'a pas eu lieu. Rejouer le MÊME id.
      await callSellItems(lot.ids, mode, pending.saleId);
    } else if (record.status === 'done') {
      applyConfirmedSales(lot.ids, record.total_silver, record.total_shards);
    } else {
      // Refus mémorisé : rien à créditer, rien à retirer.
    }
  }
  clearPending();
}
```

**`fetchSaleRecord` est une simple lecture RLS** — aucune fonction serveur nouvelle.

### e) Les lots : inchangé

`buildSaleLots` — **cible 4 500**, marge sous les 5 000. **Chaque lot porte son propre `sale_id`** dérivé de la clé primitive, persisté avec elle.

## 3.5 `updated_at` — rétrogradé, pas supprimé

Ta règle : *ne pas le considérer comme une preuve*.

| Usage | Avant (`9b1dc3d`) | Après |
|---|---|---|
| Preuve principale | **oui** | ❌ **non — `sale_ledger` décide** |
| Filet si `sale_ledger` illisible | — | ⚠️ **utilisation interdite** |

**Décision : `updated_at` n'est plus consulté du tout.** Avec un registre durable, il devient inutile, et l'utiliser comme preuve contredirait ta règle.

> **Simplification : le client n'a plus besoin de `snapshotServerState` ni de `judgeSale`.** Le registre répond, ou il ne répond pas — et « ne répond pas » signifie `unknown` → gel.

## 3.6 La correction `DISTINCT`

```sql
-- PROPOSITION
SELECT array_agg(DISTINCT value) INTO v_ids
  FROM jsonb_array_elements_text(p_items) AS value;
```

**Une ligne.** Corrige prix, retrait et Éclats simultanément. Traitée en **migration `0014` séparée**, testée isolément, **avant** A1b.

---

# PHASE 4 — CHANGEMENTS PRÉCIS

## 4.1 Serveur

| Fichier | Nature | Justification |
|---|---|---|
| `0014_sell_items_distinct.sql` | **modif `sell_items`** | `DISTINCT` — §3.6 |
| `0014_down.sql` | rollback | corps 0010 exact |
| `0015_sale_ledger.sql` | **table + `sell_items` v3** | idempotence — §3.2, §3.3 |
| `0015_down.sql` | `DROP TABLE`, restauration `sell_items` v2 | réversibilité |

**Aucune autre fonction touchée.** `claim_quest_reward`, `claim_moral_reward`, `claim_combat_reward`, `harvest_reserve` : **intactes**.

## 4.2 Client — `src/App.tsx` uniquement

| Élément | Nature |
|---|---|
| `PENDING_SALE_KEY`, `PendingSale`, `readPending`/`writePending`/`clearPending` | **nouveaux** |
| `fetchSaleRecord(saleId)` | **nouveau** — lecture RLS |
| `resumePendingSale()` | **nouveau** |
| `callSellItems(items, mode, saleId)` | signature étendue |
| `handleSellItem`, `handleSellAllCommonRare` | repli local **supprimé** |
| `buildSaleLots` | inchangé (cible 4 500) |
| `applyConfirmedSales` | conservé |

**Supprimés de ma conception précédente :** `snapshotServerState`, `observeServerState`, `judgeSale`, `verifySaleOutcome`, `verifyWithRetry`.

## 4.3 Hors périmètre — confirmé

A1a (quêtes permanentes) · récompenses morales · Trône · combats · `harvest_reserve` · pureté · corruption · Citadelle · `dismantled_items` *(A3)* · `applyResourceWallet`.

---

# PHASE 5 — SCÉNARIOS DE TEST

## 5.1 Migration `0014` — DISTINCT (5)

| # | Test | Attendu |
|---|---|---|
| 1 | `["A","A","A"]` | `sold = 1`, retrait **unique** |
| 2 | `["A","A","A"]` mode `single` | `silver = sellValue(A)` |
| 3 | `["A","A","A"]` mode `bulk` | **`shards = 2`** |
| 4 | `["A","B"]` | `sold = 2`, comportement inchangé |
| 5 | **Rollback rejoué** | **`sold = 3`, `silver = 3×`** |

## 5.2 Idempotence serveur (8)

| # | Test | Attendu |
|---|---|---|
| 6 | Appel simple avec `sale_id` | `ok`, ligne `sale_ledger` créée |
| 7 | **Même `sale_id` rejoué** | **`replayed: true`, même réponse, `silver` **non** recrédité** |
| 8 | Rejeu **3 fois** | une seule ligne, un seul crédit |
| 9 | Rejeu d'un **refus** | même refus, rien de crédité |
| 10 | `sale_id` **NULL** | comportement d'aujourd'hui, aucune ligne |
| 11 | `sale_id` **différent**, mêmes objets | **`ITEM_NOT_FOUND`** — pas de seconde vente |
| 12 | **Deux appels concurrents**, même `sale_id` | un seul crédit |
| 13 | `sale_id` d'un **autre joueur** | **invisible** (RLS) |

## 5.3 Perte de connexion (6)

| # | Scénario | Attendu |
|---|---|---|
| **14** | **RPC réussit, réponse perdue** | **aucun crédit local** · `sale_ledger` contient `done` · reprise applique **une fois** |
| **15** | **RPC échoue avant d'atteindre le serveur** | `sale_ledger` **vide** → reprise rejoue → **un seul crédit** |
| **16** | Coupure pendant l'appel, `sale_ledger` **illisible** | **gel**, aucune action locale |
| **17** | Reprise : `sale_ledger` **absent** | rejeu avec **le même** `sale_id` |
| **18** | Reprise : `sale_ledger` **`done`** | application locale une fois, **pas de rejeu** |
| **19** | Reprise répétée **3 fois** | **un seul** crédit |

## 5.4 Double appel (4)

| # | Scénario | Attendu |
|---|---|---|
| **20** | **Double-clic rapide** | deux appels, **même `sale_id`** → un crédit |
| 21 | Deux lots distincts, deux `sale_id` | deux ventes légitimes |
| 22 | Rejeu d'un lot **déjà confirmé** | **`replayed`**, aucun recrédit |
| **23** | **`sale_id` réutilisé avec d'autres objets** | rend la réponse **initiale**, ne crédite pas |

## 5.5 Fermeture de l'application (5)

| # | Scénario | Attendu |
|---|---|---|
| **24** | Fermeture **après** écriture de la clé, **avant** l'appel | clé présente · reprise rejoue · **un crédit** |
| **25** | Fermeture **pendant** l'appel | clé présente · reprise consulte le registre |
| **26** | Fermeture **après** réponse serveur, **avant** application locale | registre `done` · reprise applique |
| **27** | Fermeture **après** application locale | clé effacée · **aucune reprise** |
| **28** | `localStorage` vidé | registre seul · **aucun double crédit** |

## 5.6 Reprise après redémarrage (5)

| # | Scénario | Attendu |
|---|---|---|
| **29** | **Lot 1 `done`, lot 2 jamais parti, lot 3 `done`** | 1 et 3 appliqués · 2 rejoué · **aucun recrédit de 1 et 3** |
| **30** | Lot 2 **incertain** | **gel**, lot 3 **non exécuté** |
| **31** | Registre `done` mais objet **encore local** | retrait local, crédit **depuis le registre** |
| 32 | Registre `refused` | ni retrait, ni crédit |
| 33 | Clé corrompue (JSON invalide) | ignorée, `sale_ledger` consulté si possible |

## 5.7 Règles de sécurité (5)

| # | Règle | Test |
|---|---|---|
| 34 | Jamais créditer sur incertitude | #14, #16 |
| 35 | Jamais retirer sans confirmation | #16, #30 |
| 36 | `unknown` → arrêt des lots | #30 |
| 37 | Jamais de nouvel identifiant sur une vente confirmée | #17, #22 |
| 38 | Marge 4 500 | #39 |

## 5.8 Lots et non-régression (6)

| # | Test | Critère |
|---|---|---|
| 39 | 30 objets niveau 9 (5 130) | **2 lots**, aucun > 4 500 |
| **40** | **Ta sauvegarde réelle** | puissance **3 677** · soldes **13 609 · 256 · 247 · 148** |
| 41 | `tsc` | 0 erreur |
| 42 | `build` | succès |
| 43 | **`git diff` — A1a intact** | 0 ligne des blocs A1a |
| 44 | `git diff` — combats / `applyResourceWallet` | 0 ligne |

**Total : 44 tests.**

---

# PHASE 6 — ORDRE D'EXÉCUTION PROPOSÉ

| Étape | Action | Validation |
|---|---|---|
| **1** | Migration `0014` (`DISTINCT`) + `_down` | **arrêt** |
| **2** | Tests 1-5 sur `begin…rollback` | |
| **3** | Migration `0015` (`sale_ledger` + `sell_items` v3) + `_down` | **arrêt** |
| **4** | Tests 6-13 | |
| **5** | Client : `sale_id`, persistance, reprise | |
| **6** | Tests 14-44 | |
| **7** | Arrêt et bilan | |

**Chaque migration est testée puis arrêtée avant la suivante.**

---

# PHASE 7 — RISQUES RÉSIDUELS

| # | Risque | Gravité | Statut |
|---|---|---|---|
| 1 | `0015` modifie `sell_items` — fonction critique | 🟠 | `_down` testé, réversible |
| 2 | `sale_ledger` croît sans limite | 🟢 | purge 90 j |
| 3 | `localStorage` vidé | 🟢 | registre fait foi · test 28 |
| 4 | Anciens clients (`sale_id` NULL) | 🟢 | comportement préservé · test 10 |
| 5 | `sale_id` réutilisé avec d'autres objets | 🟢 | réponse initiale rendue · test 23 |
| 6 | **Double crédit** | 🟢 **structurellement impossible** | PK + `FOR UPDATE` + `ITEM_NOT_FOUND` |

**Le double crédit n'est plus « quasi éliminé » : il est rendu impossible par trois barrières indépendantes.**

---

## Ce que cette conception apporte sur la précédente

| | `9b1dc3d` | Aujourd'hui |
|---|---|---|
| Preuve de vente | `updated_at` **indirect** | **`sale_ledger` direct** |
| Idempotence | ❌ aucune | ✅ **clé primaire** |
| Reprise après fermeture | ❌ impossible | ✅ **clé locale + registre** |
| Trace d'audit | ❌ | ✅ **`sale_ledger`** |
| Fonctions client | 5 (`snapshot`, `observe`, `judge`, `verify`, `verifyWithRetry`) | **2** (`fetchSaleRecord`, `resumePendingSale`) |

**Plus sûr et plus simple — le registre durable remplace cinq fonctions de déduction.**

---

## Confirmations

| | |
|---|---|
| Nature | **audit et conception, lecture seule** |
| Fichiers modifiés | ❌ **aucun** |
| Migrations créées | ❌ **aucune** — le SQL est **dans ce document** |
| Données touchées | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Arbre | ✅ HEAD `9b1dc3d` |
| A1a | ✅ **intact** |

---

**J'attends ta validation explicite avant toute implémentation.**
