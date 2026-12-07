# S-Gravare — Audit final de validation C13 / C10 / T13 / ACL

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `290cbbd`
**Mode :** **lecture seule** — aucun fichier modifié, aucune migration, aucune écriture en base
**Référence :** audit `290cbbd`

---

# VERDICT

> ## 🔴 **NON VALIDABLE**
>
> **Deux défauts bloquants, découverts pendant cet audit :**
>
> 1. **`persistSaveToStorage` avale ses exceptions** (`statsAndCombat.ts:673-679`) — la persistance peut échouer **silencieusement**. Ma « persistance atomique » n'était donc pas garantie.
> 2. **`computeProgressScore` fait du stockage d'inventaire un critère de progression** (`cloudSaveService.ts:52`). **Vendre un objet abaisse le score** → une sauvegarde cloud antérieure peut **écraser** la vente appliquée.
>
> **Aucun des deux ne remet en cause l'architecture `sale_ledger`.** Les deux ont une correction de conception précise (§5). Mais il faut les corriger **avant** d'implémenter.

---

# 1. C13 — Persistance atomique de la preuve

## 1.1 Le corps exact de `persistSaveToStorage`

**`src/engine/statsAndCombat.ts:673-679`**

```ts
export function persistSaveToStorage(state: GameSaveState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}
```

| Ta question | **Constat** |
|---|---|
| Synchrone ? | ✅ **oui** — `localStorage.setItem` est synchrone |
| Durable avant de poursuivre ? | ⚠️ **seulement si l'écriture réussit** |
| **Signale un échec ?** | ❌ **NON — le `catch` est vide** |

> **`persistSaveToStorage` ne renvoie rien et n'échoue jamais du point de vue de l'appelant.** Un `QuotaExceededError` ou un `SecurityError` (navigation privée, stockage plein, cookies bloqués) est **avalé**.

**Conséquence sur mon `applyOnce`** : après `persistSaveToStorage(next)`, on ne sait **pas** si `next` est sur le disque. Or l'étape suivante est `mark(lot, 'applied')`.

**C'est exactement le défaut C13 que je prétendais avoir corrigé.**

## 1.2 Ce qui reste vrai — et ce qui ne l'est plus

| Affirmation de `290cbbd` | Verdict |
|---|---|
| « solde, inventaire et `appliedSaleIds` sont écrits dans **le même appel** » | ✅ **vrai** |
| « `setItem` est atomique au niveau de la clé » | ✅ **vrai** |
| « **l'écriture est durable avant de marquer `applied`** » | ❌ **FAUX** — elle peut échouer sans le dire |

## 1.3 Le défaut, chiffré

| Situation | `setItem` | `persistSaveToStorage` | Marqueur | Résultat |
|---|---|---|---|---|
| Stockage saturé | lève | **avale** | écrit par `writePendingSync`… **qui échoue aussi** | **vente perdue, aucun crédit** |
| Stockage saturé, clé courte encore possible | `pending` ok, save non | **avale** | `applied` **écrit** | **CRÉDIT PERDU** 🔴 |
| Navigation privée | lève | avale | idem | **CRÉDIT PERDU** 🔴 |

**Le deuxième cas est le plus grave** : la clé de reprise (~300 octets) peut tenir là où la sauvegarde complète (~50 Ko) ne tient plus.

## 1.4 Correction C13-bis — écrire, puis **relire**

```ts
function persistChecked(next: GameSaveState): boolean {
  const raw = JSON.stringify(next);
  try {
    localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    return false;
  }
  // Relecture : c'est la seule preuve que l'écriture a abouti.
  return localStorage.getItem(STORAGE_KEY) === raw;
}
```

**Et dans `applyOnce` :**

```ts
function applyOnce(lot: PendingLot) {
  const prev = stateRef.current;
  if ((prev.appliedSaleIds ?? []).includes(lot.saleId)) return;

  const next = { /* … solde, inventaire, appliedSaleIds … */ };

  if (!persistChecked(next)) {
    // L'écriture a échoué : on ne marque RIEN, on ne crédite RIEN.
    mark(lot, 'unknown');
    showToast('⏳ Stockage local indisponible — vente non appliquée.');
    return;                      // GEL
  }

  setState(next);                // l'état React suit une écriture PROUVÉE
  mark(lot, 'applied');
}
```

**Garanties obtenues :**

| Ta garantie | Mécanisme |
|---|---|
| Solde + inventaire + preuve dans **la même sauvegarde** | **une seule** sérialisation, **une seule** clé |
| Persistance **terminée** avant de considérer appliqué | `persistChecked` **relit** et renvoie `true` |
| **Aucun crédit si l'écriture échoue** | `return` avant `setState` |
| Aucun double crédit | `appliedSaleIds`, protégé par la relecture réussie |

## 1.5 Interactions React, `StrictMode`, `pushCloudSave`

**🔍 LU** — `App.tsx:318-321` :

```ts
useEffect(() => { persistSaveToStorage(state); }, [state]);
```

| Élément | Constat | Effet sur C13 |
|---|---|---|
| `setState` → `useEffect` | **asynchrone**, après rendu | **inutilisable comme preuve** — d'où `persistChecked` **avant** `setState` |
| `StrictMode` (`main.tsx:11`) | updaters **double-invoqués** en dev | neutralisé : le crédit est calculé **hors updater**, via `stateRef` |
| **Double écriture** | `persistChecked` puis le `useEffect` réécrit la **même** valeur | **idempotent** — sans conséquence |
| `pushCloudSave` | envoie `save_json: save` après 4 s | **peut écraser le cloud** — voir §1.6 |

## 1.6 L'écrasement par une sauvegarde cloud plus ancienne — **R8 approfondi**

### Le mécanisme

**`cloudSaveService.ts:40-59`** — `computeProgressScore` contient :

```ts
(save.inventory?.length || 0) * 500 +
```

**Retirer un objet de l'inventaire fait donc BAISSER le score.**

**`useCloudSave.ts:76-82`** :

```ts
const winner = resolveSaveConflict(local, remote.save);
if (winner === 'cloud' && remote.save) {
  onApplyCloudSave(remote.save);     // ← la sauvegarde LOCALE est écrasée
}
```

### Le calcul, fait à la main

Vente d'un objet vert (`sellValue` 158, 1 objet dans l'inventaire) :

```
score AVANT la vente : 500 (objet) + 158 (argent)          = 658
score APRÈS la vente :   0 (objet vendu) + 316 (argent)    = 316
                                                       ─────────
                                                    −342  ← le score BAISSE
```

> **Toute vente fait baisser le score de progression.**

### Les trois conséquences

| # | Conséquence | Gravité |
|---|---|---|
| **1** | **Le message « Partie locale la plus avancée » ne s'affiche jamais après une vente** — `winner === 'local'` est faux | 🟠 UX / traçabilité |
| **2** | **Une sauvegarde cloud antérieure peut gagner et écraser la vente appliquée** | 🔴 **R8** |
| **3** | L'objet revient dans l'inventaire, `appliedSaleIds` peut régresser | 🔴 |

### Pourquoi `0015` **aggrave** ce risque

**Aujourd'hui, avec `0014` seule** : le serveur a retiré l'objet de `save_json`. Une sauvegarde cloud antérieure le ramène → **le joueur peut revendre le même objet**, et le serveur le retrouvant dans `save_json` (écrasé) le vendrait.

**C'est déjà une faille d'économie, indépendante de `0015`.**

**Avec `0015`** : `sale_ledger` contient `done` pour ce `saleId`. Mais si `appliedSaleIds` régresse et que l'objet est de retour, le client peut émettre un **nouveau** `saleId` — **le registre ne le protège pas**, puisque c'est une vente différente du point de vue du serveur.

> **`sale_ledger` ne couvre pas ce cas. Il ne peut pas : l'objet est réellement présent au serveur.**

## 1.7 Correction R8 — deux mesures

| # | Mesure | Effet |
|---|---|---|
| **A** | **`appliedSaleIds` et `saveUpdatedAt` ne doivent PAS dépendre du score** | l'inventaire cesse d'être un critère de progression |
| **B** | **Persister la vente localement, puis pousser immédiatement au cloud** | réduit la fenêtre d'écrasement |

### Mesure A — la bonne correction

`computeProgressScore` compte `inventory.length × 500`. **Vendre fait baisser le score.** Deux options :

| Option | Avantage | Inconvénient |
|---|---|---|
| **A1. Retirer l'inventaire du score** | supprime la cause | modifie une fonction utilisée par la synchro — **hors périmètre A1b** |
| **A2. Ne pas dépendre du score pour `appliedSaleIds`** | **aucune modification** de la synchro | le risque d'écrasement **subsiste** pour le solde |

**Aucune des deux n'est neutre.** **Je ne peux pas trancher seul** : la mesure A1 touche `computeProgressScore`, qui est **hors du périmètre que tu as protégé**, et la mesure A2 ne supprime pas le risque.

**C'est le point qui justifie le verdict NON VALIDABLE.**

---

# 2. Reprise et R8 — les six situations

| # | Situation | Détection | Action | Double crédit ? | Crédit sur partie neuve ? |
|---|---|---|---|---|---|
| **1** | **Appliquée, preuve présente** | `appliedSaleIds` contient `saleId` | **sauter** | ❌ **impossible** | ❌ |
| **2** | **Non appliquée, objets présents** | preuve absente **et** objets présents | **reprendre** (registre → rejouer si absent) | ❌ | ❌ |
| **3** | **Objets disparus autrement** | preuve absente **et** objets absents | **`unknown` → GEL** | ❌ | ❌ |
| **4** | **Changement de sauvegarde** | `appliedSaleIds` absent de la nouvelle sauvegarde | **GEL** (objets absents) | ❌ | ❌ |
| **5** | **Réinitialisation** | clé purgée + `appliedSaleIds` vide | **rien à reprendre** | ❌ | ❌ **purge C6** |
| **6** | **Import d'une sauvegarde** | clé purgée, `appliedSaleIds` de l'ancienne disparaît | **GEL** si objets absents | ❌ | ❌ |

## 2.1 Le cas 3 mérite une preuve détaillée

Une vente est confirmée (`done` dans le registre) mais l'objet n'est **ni** dans l'inventaire local **ni** marqué appliqué.

```
appliedSaleIds  → absent
objets          → absents
registre        → done
```

**Décision : GEL.** Ni crédit, ni retrait.

**Pourquoi ne pas appliquer depuis le registre ?** Parce que l'absence peut avoir **trois causes** :

| Cause | Si on appliquait |
|---|---|
| La vente a eu lieu, l'écriture locale a échoué | correct |
| L'objet a été vendu **à un autre endroit** (démantèlement, autre client) | **double crédit** |
| La sauvegarde a changé | **crédit sur une partie qui n'a pas fait cette vente** |

**Le gel est la seule réponse qui ne peut pas se tromper.** Le joueur réessaie, et le prochain appel tranche.

## 2.2 La preuve qu'aucune situation ne crédite deux fois

| Mécanisme | Couvre |
|---|---|
| `appliedSaleIds` (durable, dans la sauvegarde) | rejeu local |
| **PK `(user_id, sale_id)`** | rejeu serveur |
| **`ITEM_NOT_FOUND`** | objet revendu |
| **`allIdsPresent` avant `applyOnce`** | crédit sur une autre sauvegarde |
| **Gel sur tout état ambigu** | tout le reste |

**Quatre barrières indépendantes. Aucune ne dépend d'une comparaison de soldes.**

---

# 3. C10 — Les onze sorties, classées

## 3.1 Chemins exacts

**`supabase/migrations/0014_sell_items_distinct.sql`**

| Ligne | Code | Catégorie | **Mémorisé** |
|---|---|---|---|
| **64** | `AUTH_REQUIRED` | **authentification** | ❌ |
| **68** | `BAD_MODE` | **entrée invalide** | ❌ |
| **72** | `NO_ITEMS` | **entrée invalide** | ❌ |
| **76** | `TOO_MANY_ITEMS` | **entrée invalide** | ❌ |
| **81** | `SAVE_NOT_FOUND` | **état technique** | ❌ |
| **104** | `ITEM_EQUIPPED` | **règle métier** | ✅ |
| **114** | `ITEM_NOT_FOUND` | **règle métier** | ✅ |
| **125** | `NOT_RECYCLABLE` | **règle métier** | ✅ |
| **141** | `SALE_TOO_LARGE` | **règle métier** | ✅ |

**Les erreurs réseau n'apparaissent pas** : elles n'atteignent jamais la fonction.

## 3.2 Pourquoi un appel corrigé réussit après un refus non mémorisé

| Motif | Ce qui change | L'appel corrigé réussit ? |
|---|---|---|
| `AUTH_REQUIRED` | session rétablie | ✅ **aucune ligne écrite** |
| `BAD_MODE` | `p_mode` corrigé | ✅ **aucune ligne écrite** |
| `NO_ITEMS` | tableau non vide | ✅ |
| `TOO_MANY_ITEMS` | ≤ 200 objets | ✅ |
| `SAVE_NOT_FOUND` | sauvegarde créée | ✅ |

**Preuve logique** : ces cinq refus **n'écrivent aucune ligne** dans `sale_ledger`. Le `sale_id` reste **libre**. Un second appel avec le même identifiant part donc d'un état vierge.

**Test T9 le vérifiera** : `BAD_MODE` puis appel corrigé avec le même `sale_id` → **doit réussir**.

## 3.3 Les quatre refus métier, et pourquoi eux

| Motif | Pourquoi mémoriser |
|---|---|
| `ITEM_EQUIPPED` | le joueur pourrait **déséquiper** puis rejouer → il faut rendre **le même refus** |
| `ITEM_NOT_FOUND` | l'objet a disparu — rejouer ne peut pas réussir |
| `NOT_RECYCLABLE` | l'objet est violet — rejouer ne peut pas réussir **sur ce lot** |
| `SALE_TOO_LARGE` | le total dépasse 5 000 — rejouer ne peut pas réussir |

> **Ces quatre-là dépendent de l'état du jeu, et un rejeu les verrait possiblement changés.** Les mémoriser garantit que le joueur reçoit **la même réponse** qu'au premier appel.

## 3.4 Aucune erreur technique transformée en refus métier

| Origine | Statut | Écrit dans `sale_ledger` ? |
|---|---|---|
| Réseau | **n'atteint pas la fonction** | ❌ |
| PostgREST / HTTP | **n'atteint pas la fonction** | ❌ |
| `AUTH_REQUIRED` | **SQL** | ❌ **exclu explicitement** |
| `SAVE_NOT_FOUND` | **SQL** | ❌ **exclu explicitement** |
| Entrées invalides | **SQL** | ❌ **exclues explicitement** |

**Trois familles de refus, et seules les quatre règles métier sont persistées.**

## 3.5 Correction — un seul point d'écriture

**Le SQL de `290cbbd` avait une faiblesse** : les refus métier passent par `_sell_refusal`, mais **rien n'empêche structurellement** un futur `RETURN` direct.

**Correction** : un `COMMENT ON FUNCTION` explicite, **et** un test qui compte les `RETURN` (T35).

---

# 4. T13 — Compatibilité PostgREST

## 4.1 Les deux définitions prévues

```sql
-- A. L'ANCIENNE — signature et comportement inchangés.
CREATE OR REPLACE FUNCTION public.sell_items(
  p_items jsonb,
  p_mode  text DEFAULT 'single'
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  RETURN public.sell_items_idem(p_items, p_mode, NULL);
END;
$fn$;

-- B. LA NOUVELLE — nom distinct, aucune surcharge.
CREATE OR REPLACE FUNCTION public.sell_items_idem(
  p_items   jsonb,
  p_mode    text,
  p_sale_id text
) RETURNS JSONB …
```

| Ta vérification | Constat |
|---|---|
| Ancienne signature | ✅ **`sell_items(jsonb,text)`, identique** |
| Ancien comportement | ✅ **identique** — `p_sale_id = NULL` ⇒ aucune écriture dans `sale_ledger` |
| Ambiguïté de résolution | ❌ **impossible** — **deux noms différents** |
| Client peut appeler la nouvelle | ✅ `sell_items_idem` a son propre `GRANT` |
| Anciens appels perturbés | ❌ **non** — ils n'empruntent que `sell_items` |

> **C'est précisément pourquoi j'ai abandonné l'extension de signature.** Un `DEFAULT` sur un troisième argument laissait un risque de `PGRST202`. Deux noms distincts **suppriment** le risque.

## 4.2 Requêtes exactes pour T16 → T19

**Base :** `https://mpihbxbyzbfwvoprbuph.supabase.co/rest/v1/rpc/<fonction>`
**En-têtes communs :**
```
apikey: <ANON_KEY>
Authorization: Bearer <JWT joueur>
Content-Type: application/json
Prefer: return=representation
```

### T16 — ancien appel, 2 arguments

```http
POST /rest/v1/rpc/sell_items
{ "p_items": ["<id_objet>"], "p_mode": "single" }
```
| Attendu | Interprétation |
|---|---|
| **`200`** + `{ok:true, sold:1, …}` | ✅ compatible |
| `404` + `PGRST202` | ❌ **bloquant** → `0015_down` |
| `400` + `PGRST203` | ❌ ambiguïté |

### T17 — nouvel appel, 3 arguments

```http
POST /rest/v1/rpc/sell_items_idem
{ "p_items": ["<id_objet>"], "p_mode": "single", "p_sale_id": "t17-1" }
```
**Attendu** : `200` + `{ok:true, sold:1}`. **Rejouer la même requête** → **réponse identique**, solde inchangé, **une seule ligne** dans `sale_ledger`.

### T18 — absence d'ambiguïté

```sql
select p.oid::regprocedure::text, pg_get_function_arguments(p.oid)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('sell_items','sell_items_idem')
 order by 1;
```
**Attendu : 2 lignes exactement.**
```
sell_items(jsonb,text)                 → p_items jsonb, p_mode text DEFAULT 'single'
sell_items_idem(jsonb,text,text)       → p_items jsonb, p_mode text, p_sale_id text
```

### T19 — paramètres manquants

```http
POST /rest/v1/rpc/sell_items_idem
{ "p_items": ["<id>"] }
```
**Attendu** : `404 PGRST202` — **pas** `PGRST203`.

## 4.3 Déclaration

> **Aucun de ces quatre tests n'a été exécuté.** `sell_items_idem` n'existe pas. Les réponses attendues ci-dessus sont des **prédictions**, pas des mesures.

---

# 5. ACL ET SÉCURITÉ

## 5.1 Constaté aujourd'hui — **MESURÉ**

| Élément | Valeur réelle |
|---|---|
| `pg_default_acl` — relations, `public` | `anon`, `authenticated`, `service_role` = **`arwdDxtm`** |
| `pg_default_acl` — fonctions, `public` | **`EXECUTE`** pour `anon`, `authenticated`, `service_role` |
| Propriétaire des tables | **`postgres`** |
| `service_role` | **`rolbypassrls = true`** |
| `relforcerowsecurity` | **`false`** (`claim_ledger`, `heroes`, `player_resources`) |
| ACL `claim_ledger` | `postgres=arwdDxtm` · `anon=rxtm` · `authenticated=rxtm` · `service_role=arwdDxtm` |
| `authenticated` / `claim_ledger` | SELECT ✅ · INSERT ❌ · UPDATE ❌ · DELETE ❌ · TRUNCATE ❌ |
| `sell_items` | `(jsonb,text)` · **1 surcharge** · `DISTINCT` actif · `anon` sans `EXECUTE` |

## 5.2 Attendu après `0015`

### `sale_ledger`

| Rôle | SELECT | INSERT | UPDATE | DELETE | TRUNCATE |
|---|---|---|---|---|---|
| `anon` | ❌ | ❌ | ❌ | ❌ | ❌ |
| `authenticated` | ⚠️ **5 colonnes** | ❌ | ❌ | ❌ | ❌ |
| `service_role` | ❌ | ❌ | ❌ | ❌ | ❌ |
| `postgres` | ✅ | ✅ | ✅ | ✅ | ✅ |

**Colonnes lisibles** : `user_id`, `sale_id`, `status`, `total_silver`, `total_shards`, `created_at`.
**Exclues** : `item_ids`, `result`.

**Prérequis** : `REVOKE ALL` **avant** le `GRANT` — sinon les droits hérités de `pg_default_acl` rendent la restriction **nulle**.

### Fonctions

| Fonction | `anon` | `authenticated` |
|---|---|---|
| `sell_items(jsonb,text)` | ❌ | ✅ |
| `sell_items_idem(jsonb,text,text)` | ❌ | ✅ |
| **`_sell_refusal(...)`** | ❌ **révoqué** | ❌ **révoqué** |

## 5.3 Ce que le client ne peut pas faire

| Action | Mécanisme | Test |
|---|---|---|
| Lire `item_ids` / `result` | hors `GRANT` de colonnes | **T14** |
| Appeler `_sell_refusal` | `REVOKE` explicite | **T11, T12** |
| Modifier le registre | `REVOKE ALL` | **T10** |
| Voir les ventes d'autrui | politique RLS | **T13** |

## 5.4 Limites que je dois déclarer

| Rôle | Limite |
|---|---|
| **`postgres`** | conserve **tous** les droits — structurel, non contournable |
| **`service_role`** | `REVOKE` effectif **sur cette table**, mais reste un rôle d'infrastructure avec `rolbypassrls` |

> **Le registre protège contre la triche côté client. Il ne protège pas contre la clé de service.** Je ne le présenterai pas autrement.

---

# 6. CORRECTIONS DE CONCEPTION NÉCESSAIRES

| # | Correction | Bloquant |
|---|---|---|
| **C19** | `persistChecked` — écrire **puis relire**, ne marquer `applied` que si la relecture concorde | 🔴 **oui** |
| **C20** | `computeProgressScore` compte l'inventaire → **vendre fait baisser le score** → écrasement cloud possible | 🔴 **oui — décision requise de ta part** |
| **C21** | `COMMENT ON FUNCTION` + test T35 comptant les `RETURN` de `sell_items_idem` | 🟠 recommandé |

## C20 — la décision que je ne peux pas prendre seul

**Trois options :**

| Option | Effet | Coût |
|---|---|---|
| **A. Retirer `inventory.length` du score** | supprime la cause | **modifie `computeProgressScore`** — hors périmètre protégé |
| **B. Ajouter `appliedSaleIds` au score** | une vente appliquée fait **monter** le score | modifie aussi la synchro, mais de façon additive |
| **C. Ne rien faire** | risque d'écrasement **subsistant** | **aucune garantie** |

**Ma recommandation : option B.** Elle est **additive**, elle ne retire aucun critère existant, et elle rend une sauvegarde **post-vente** strictement plus avancée qu'une sauvegarde **pré-vente** — ce qui restaure la logique de `resolveSaveConflict`.

**Mais elle touche `computeProgressScore`**, donc **elle sort du périmètre que tu as protégé**. **J'ai besoin de ton arbitrage.**

---

# 7. SCÉNARIOS

## 7.1 Démontrés — **mesurés pendant cet audit**

| # | Ce qui est prouvé | Preuve |
|---|---|---|
| 1 | `persistSaveToStorage` **avale ses exceptions** | `statsAndCombat.ts:673-679` |
| 2 | `setItem` est **synchrone** | API `localStorage` |
| 3 | La persistance passe par un **`useEffect`** | `App.tsx:318-321` |
| 4 | **`computeProgressScore` compte l'inventaire** | `cloudSaveService.ts:52` |
| 5 | **Vendre abaisse le score de 342** | calcul : 658 → 316 |
| 6 | `winner === 'cloud'` **écrase** la sauvegarde locale | `useCloudSave.ts:76-82` |
| 7 | `StrictMode` **actif** | `main.tsx:11` |
| 8 | `upgradeLegacySave` **préserve** les champs inconnus | `statsAndCombat.ts:576` (`...source`) |
| 9 | Les 11 sorties de `sell_items` et leurs lignes | `0014:64-141` |
| 10 | ACL par défaut : `arwdDxtm` / `EXECUTE` | `pg_default_acl` |
| 11 | `REVOKE` **efficaces** sur `claim_ledger` | ACL réelle |
| 12 | `service_role` **contourne RLS** | `rolbypassrls` |

## 7.2 Non exécutés

| # | Élément | Nombre |
|---|---|---|
| 1 | Tests T1-T19, T20-T32, T33-T35 | **35 tests** |
| 2 | Toute mesure d'ACL sur `sale_ledger` | table inexistante |
| 3 | Tout appel HTTP PostgREST | fonction inexistante |
| 4 | Comportement multi-appareils réel | hors portée |
| 5 | Échec de quota réellement provoqué | non testé |

---

# 8. RISQUES RÉSIDUELS

| # | Risque | Gravité |
|---|---|---|
| **R9** | **La persistance locale peut échouer silencieusement** | 🔴 **C19** |
| **R10** | **Une sauvegarde cloud antérieure peut écraser une vente appliquée** | 🔴 **C20** |
| R1 | PostgREST / ancien appel | 🟢 **supprimé par construction** |
| R2 | `postgres` conserve tous les droits | 🟢 structurel |
| R3 | Clé `service_role` compromise | 🟠 infrastructure |
| R4 | `appliedSaleIds` écrasé | 🟢 → gel |
| R5 | `sale_ledger` sans purge | 🟢 index prêt |
| R6 | Ventes non tracées pendant un rollback | 🟢 fenêtre courte |

---

# 9. CONCLUSION

> ## 🔴 **NON VALIDABLE en l'état**

**Deux conditions bloquantes :**

**1. C19 — `persistChecked`.** `persistSaveToStorage` avale ses exceptions. Sans relecture vérifiée, `applyOnce` peut marquer `applied` une vente dont la sauvegarde n'a pas été écrite. **Correction précise fournie ; aucune décision de ta part nécessaire.**

**2. C20 — le score de progression.** `computeProgressScore` compte l'inventaire ; **vendre l'abaisse**. Une sauvegarde cloud antérieure peut donc écraser la vente. **Trois options, dont une recommandation, mais elle touche un fichier hors du périmètre que tu as protégé. J'ai besoin de ton arbitrage.**

## Ce qui est validé

| Élément | Verdict |
|---|---|
| **C10** — classification des 11 refus | ✅ **VALIDÉ** — chemins et lignes fournis |
| **T13** — architecture sans surcharge | ✅ **VALIDÉ** — risque supprimé par construction |
| **ACL** — attendu et mesuré | ✅ **VALIDÉ** — sous réserve de T10-T15 |
| **C13** — preuve durable `appliedSaleIds` | 🟠 **validé dans son principe**, non dans son écriture (C19) |
| Architecture `sale_ledger` | ✅ **VALIDÉE** — non remise en cause |

## Ce que je ne peux pas affirmer

> **Aucun des 35 tests n'a été exécuté.** `sale_ledger` n'existe pas, `sell_items_idem` n'existe pas. **Tout ce qui concerne leur comportement est une prédiction.**

---

## Confirmations

| | |
|---|---|
| Mode | **lecture seule** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée / appliquée | ❌ **aucune** |
| Écriture en base | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `0014`, `claim_ledger`, A1a, quêtes, combats, récompenses, soldes | ✅ **intacts** |
| Arbre | ✅ HEAD `290cbbd` |

---

**J'attends ton arbitrage sur C20, puis ton autorisation explicite.**
