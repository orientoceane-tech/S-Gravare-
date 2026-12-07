# A1b — Étape 1 : migration `0014` (DISTINCT)

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare`
**Base :** `mpihbxbyzbfwvoprbuph` (PG 17)
**Statut :** **appliquée en base** · tests exécutés · **arrêt demandé respecté**

---

# 1. Fichiers créés

| Fichier | Nature |
|---|---|
| `supabase/migrations/0014_sell_items_distinct.sql` | correction |
| `supabase/migrations/0014_down.sql` | rollback (corps de `0010` exact) |

**Aucun autre fichier modifié.** `src/App.tsx` intact, `claim_ledger` intact, `player_resources` intact.

---

# 2. Diff SQL exact

**Une seule ligne fonctionnelle change.**

```diff
-  SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;
+  SELECT array_agg(DISTINCT value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;
```

**Vérification par diff mécanique** (`0010` contre `0014`, corps seul) :

```
50c50,60
<   SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;
---
>   -- [commentaire explicatif : 10 lignes]
>   SELECT array_agg(DISTINCT value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;
129d138
< (ligne vide)
```

**Constat : la seule différence de code est l'ajout de `DISTINCT`.** Le reste est identique au caractère près.

**Pourquoi une seule ligne suffit** : `v_ids` est la source unique des trois opérations visées.

| Opération | Utilise `v_ids` en |
|---|---|
| Contrôles (équipé, existence) | `unnest(v_ids)` |
| **Prix et nombre d'objets** (donc Éclats) | boucle `FOR v_id IN SELECT unnest(v_ids)` |
| **Retrait de l'inventaire** | `WHERE NOT (it->>'id' = ANY (v_ids))` |

**Dédupliquer à la source rend les trois cohérents par construction** — il n'y a pas de troisième endroit où un doublon pourrait réapparaître.

---

# 3. Résultats réellement exécutés

Tous en `BEGIN … ROLLBACK`, rôle `authenticated` avec JWT simulé, inventaire de test injecté dans la transaction. **Aucune donnée réelle touchée.**

## 3.1 Les huit vérifications demandées

| # | Vérification | Attendu | **Mesuré** | Verdict |
|---|---|---|---|---|
| **1** | Identifiant ×3 traité une fois | `sold = 1` | **`sold = 1`** | ✅ |
| **2** | Retrait unique | inventaire −1 objet | **1 objet restant** *(sur 2)* | ✅ |
| **3** | Prix crédité une fois | `silver = 100` | **`silver = 100`** | ✅ |
| **4** | Éclats `bulk` une fois | `shards = 2` | **`shards = 2`** | ✅ |
| **5** | Vente normale préservée | `sold = 2`, `silver = 300`, `shards = 4` | **`sold = 2`, `silver = 300`, `shards = 4`** | ✅ |
| **6** | Plafond opérationnel | `SALE_TOO_LARGE` | **`SALE_TOO_LARGE`, `max = 5000`** | ✅ |
| **7** | Signature identique | `sell_items(jsonb,text)` | **`sell_items(jsonb,text)`**, 1 surcharge | ✅ |
| **8** | Rollback restaure `0010` | `sold = 3`, `silver = 300` | **`sold = 3`, `silver = 300`** | ✅ |

## 3.2 Tests de refus — tous préservés

| Test | Entrée | **Mesuré** |
|---|---|---|
| Objet violet en `bulk` | `["TEST_P"]` | **`NOT_RECYCLABLE`** |
| Plafond | 6 objets violets distincts (5 400) | **`SALE_TOO_LARGE`, `max = 5000`** |
| Plafond **juste en dessous** | 5 objets violets (4 500) | **`ok`, `sold = 5`** |
| Objet inexistant | `["NOPE"]` | **`ITEM_NOT_FOUND`** |
| Tableau vide | `[]` | **`NO_ITEMS`** |
| Mode inconnu | `'zzz'` | **`BAD_MODE`** |

**Le test « juste en dessous » compte** : il prouve que le plafond n'est pas devenu trop strict. 4 500 passe, 5 400 échoue.

## 3.3 Preuve de réversibilité — exécutée, pas seulement écrite

**J'ai appliqué `0014_down` sur la base, mesuré, puis réappliqué `0014`.**

| Étape | `DISTINCT` en base | `["TEST_W"×3]` mode `single` |
|---|---|---|
| `0014` appliquée | **oui** | `sold = 1`, `silver = 100` |
| **`0014_down` appliquée** | **non** | **`sold = 3`, `silver = 300`** |
| `0014` réappliquée | **oui** | `sold = 1`, `silver = 100` |

> **Le rollback ne se contente pas de « ne pas casser » : il reproduit exactement le défaut d'origine.** C'est la preuve que le corps de `0010` est restauré à l'identique — un rollback qui laisserait la correction en place serait indétectable autrement.

## 3.4 Un test que j'ai mal construit — déclaré

Mon premier test de plafond envoyait **six fois le même identifiant** violet (`["TEST_P"×6]`). Avec `DISTINCT`, cela se réduit à **un objet = 900**, donc **sous le plafond** → la fonction a répondu `ok:true`.

**Ce n'était pas un défaut du code, mais une erreur de ma part** : ce cas ne peut plus déclencher le plafond, précisément parce que la déduplication fonctionne. **Je l'ai refait avec six identifiants distincts** → `SALE_TOO_LARGE`. Le résultat ci-dessus est celui du test corrigé.

---

# 4. Preuve que les données réelles sont inchangées

## 4.1 Empreintes md5, avant et après

| Élément | Avant `0014` | Après tests + rollback + réapplication | |
|---|---|---|---|
| `heroes` | 1 | **1** | ✅ |
| `wallet_md5` | `2c30ca49fb7a1288c433d9cf00c00499` | **`2c30ca49fb7a1288c433d9cf00c00499`** | ✅ |
| `saves_md5` | `be4dbfbf00bd4d08d9e9f62ee048b8c0` | **`be4dbfbf00bd4d08d9e9f62ee048b8c0`** | ✅ |
| `player_resources` | 4 lignes, somme 8 269 | **4 lignes, somme 8 269** | ✅ |
| `claim_ledger` | 1 | **1** | ✅ |
| `dismantled_items` | 0 | **0** | ✅ |
| `player_reserves` | 0 | **0** | ✅ |
| `sale_ledger` | absent | **absent** | ✅ |

**Les deux empreintes sont identiques au caractère près** : aucun inventaire, aucun solde, aucune sauvegarde n'a bougé.

## 4.2 Soldes de l'écran

| | Valeur |
|---|---|
| Argent (`save_json`) | **13 609** |
| Rubis | **256** |
| Éclats | **247** |
| Honneur | **148** |
| Inventaire | **4 objets** |

**Conformes à la référence.** `player_resources` reste à 7 809 / 111 — l'écart connu, non modifié.

---

# 5. État final de la base

```
sell_items
  signature      : sell_items(jsonb,text)
  surcharges     : 1
  DISTINCT actif : oui
  SECURITY DEFINER: true
  owner          : postgres
  ACL            : postgres=X/postgres | authenticated=X/postgres | service_role=X/postgres
```

**ACL identique à l'état antérieur** : `REVOKE`/`GRANT` rejoués à l'identique. `anon` n'a toujours pas `EXECUTE`.

---

# 6. Tests non exécutables à cette étape

| # | Élément | Pourquoi |
|---|---|---|
| 1 | **Appel réel depuis l'application** | déploiement interdit ; le test passe par `execute_query` avec rôle simulé |
| 2 | **Vente depuis le navigateur sur `s-gravare.vercel.app`** | idem — aucun déploiement |
| 3 | Comportement sous charge concurrente | disjoint de `0014` (le `DISTINCT` ne change rien à la concurrence) |
| 4 | `p_sale_id` / PostgREST | dépend de `0015`, **hors périmètre** |
| 5 | Rejeu, idempotence, reprise | dépend de `0015`, **hors périmètre** |

**Précision sur le point 1** : les huit vérifications ont été **réellement exécutées** sur la base de production, avec le vrai corps de la fonction. Ce qui manque est la **couche PostgREST et le client**, pas le code SQL.

---

# 7. Ce que cette migration change concrètement

| Avant | Après |
|---|---|
| `["A" × 30]` → **4 740 argent pour un objet à 158** | **158 argent**, ×30 corrigé |
| `["A" × N]` en `bulk` → **N × 2 Éclats** pour 1 objet | **2 Éclats** |
| Retrait correct, prix et Éclats faux | **les trois cohérents** |

**Aucun changement pour un client honnête** : le client ne produit pas de doublons dans ses lots. La correction ferme une voie de triche **sans modifier le jeu normal** — les tests 5 et 6 le confirment.

---

# 8. Périmètre — respecté

| Interdiction | État |
|---|---|
| Créer `sale_ledger` | ✅ **non créée** — `to_regclass` null |
| Commencer `0015` | ✅ **rien** |
| Modifier `src/App.tsx` | ✅ **intact** |
| Modifier `claim_ledger` | ✅ **intact** — 1 ligne, inchangée |
| Modifier `player_resources` | ✅ **md5 identique** |
| Récompenses de combat ou de quête | ✅ **non touchées** |
| Déployer l'application | ✅ **aucun déploiement** |
| Modifier `main` | ✅ **intacte** |
| Essais sans `ROLLBACK` | ✅ **tous annulés** — md5 identiques |

---

# 9. Point d'attention pour la suite

**`0014` est active en production.** La faille de déduplication est fermée.

**Mais les failles suivantes restent ouvertes**, et `0014` ne les couvre pas :

| # | Faille | Couverte par |
|---|---|---|
| 1 | **Aucune idempotence** — deux appels = deux ventes | `0015` |
| 2 | **Aucune reprise** après fermeture | client |
| 3 | **Repli local sur simple panne** | client |
| 4 | **9 refus sur 11 non mémorisés** *(C10)* | `0015` |

**`0014` corrige ce qui pouvait être corrigé seul, sans dépendance.**

---

**Arrêt ici. Aucune intervention sur `0015` ni sur le client sans ta validation.**
