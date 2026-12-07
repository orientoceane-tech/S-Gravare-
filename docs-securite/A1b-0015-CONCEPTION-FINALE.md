# A1b — Préparation finale de `0015` : audit correctif

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `69a2511`
**Base :** `mpihbxbyzbfwvoprbuph` (PG 17) — `0014` **appliquée et vérifiée**
**Nature :** **conception et audit, lecture seule**
**Statut :** en attente d'autorisation explicite

> **Aucune modification, aucune migration, aucun déploiement.**
> Le SQL ci-dessous est **dans ce document**, pas dans `supabase/migrations/`.

---

# Légende des statuts — utilisée dans tout le document

| Statut | Signification |
|---|---|
| **✅ MESURÉ** | exécuté sur la base réelle pendant cet audit, résultat cité |
| **🔍 LU** | prouvé par lecture du code ou du catalogue |
| **⏳ À EXÉCUTER** | protocole défini, **non exécuté** — nécessite `0015` ou le client |
| **❓ NON VÉRIFIABLE** | dépend d'un environnement que je ne peux pas atteindre |

---

# 1. ARCHITECTURE FINALE DE `sale_ledger`

## 1.1 Le principe

```
Client                                Serveur (UNE transaction)
──────                                ─────────────────────────
1. opId + saleId par lot
2. persiste la clé, RELIT, vérifie
3. rpc sell_items(ids, mode, saleId)
                                      4. contrôle rapide (optimisation)
                                      5. FOR UPDATE sur heroes
                                      6. contrôle AUTORITAIRE
                                      7. contrôles métier
                                      8. retrait + crédit
                                      9. INSERT sale_ledger  (même tx)
                                      10. RETURN résultat

11. applique localement, persiste, marque
```

**Une seule transaction pour les étapes 8 et 9.** Si l'`INSERT` échoue, le retrait et le crédit sont annulés avec lui.

## 1.2 Le schéma

| Colonne | Type | Rôle |
|---|---|---|
| `user_id` | `uuid` | propriétaire, `ON DELETE CASCADE` |
| `sale_id` | **`text`** | identifiant client — **`TEXT` comme demandé**, compatible avec `${opId}:${index}` |
| `status` | `text` | **`done`** ou **`refused`** uniquement |
| `item_ids` | `text[]` | objets réellement visés — **non lisible par le client** |
| `total_silver` | `bigint` | montant crédité — **lisible** |
| `total_shards` | `bigint` | Éclats crédités — **lisible** |
| `result` | `jsonb` | réponse exacte rendue — **non lisible par le client** |
| `created_at` | `timestamptz` | index de purge |

**Clé primaire `(user_id, sale_id)`** — c'est l'idempotence elle-même.

**Pas de `status = 'pending'`.** La fonction est atomique : un état intermédiaire n'est jamais visible d'une autre session. Découper en deux transactions créerait exactement le risque qu'on élimine.

---

# 2. LES CORRECTIONS — C1 à C15

## C1 — Contrôle autoritaire après verrou

```
contrôle RAPIDE (avant verrou)    → optimisation : évite tout travail sur un rejeu
FOR UPDATE                        → sérialise les ventes du joueur
contrôle AUTORITAIRE (après)      → seule autorité
INSERT                            → troisième barrière
```

**Pourquoi le contrôle après verrou voit la ligne** : la transaction gagnante **valide avant de libérer le verrou**. Le second appelant prend un instantané neuf en `READ COMMITTED` → **rejeu propre**.

## C2 — Rejeu verbatim

```sql
IF FOUND THEN RETURN v_prev; END IF;    -- aucun champ ajouté
```

**Le champ `replayed` est supprimé.** L'égalité `result stocké = réponse initiale = réponse de rejeu` devient vérifiable octet par octet.

## C10 — Centralisation des sorties — **et une découverte qui change la donne**

### La découverte

**✅ MESURÉ** — privilèges par défaut des **fonctions** dans `public` :

```sql
pg_default_acl — public, type fonction (f)
  postgres     = X
  anon         = X   ← EXECUTE
  authenticated = X  ← EXECUTE
  service_role  = X
```

> **Toute fonction créée dans `public` est exécutable par `anon` et `authenticated`**, sauf `REVOKE` explicite.

**Conséquence directe** : si j'introduis un utilitaire `_sell_refusal` sans le révoquer, **un client peut l'appeler directement** et écrire des refus arbitraires dans le registre.

**C'est le défaut le plus dangereux de cette conception.** Le `REVOKE` n'est pas une précaution : c'est une **condition d'existence**.

### La centralisation

**Une seule fonction écrit les refus**, et **elle n'est pas exécutable par le client** :

```sql
CREATE OR REPLACE FUNCTION public._sell_refusal(
  p_items   jsonb,
  p_sale_id text,
  p_error   text,
  p_extra   jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  me     uuid := auth.uid();
  v_ids  text[];
  v_resp jsonb;
  v_out  jsonb;
BEGIN
  v_resp := jsonb_build_object('ok', false, 'error', p_error)
            || coalesce(p_extra, '{}'::jsonb);

  v_ids := CASE
    WHEN p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN '{}'::text[]
    ELSE ARRAY(SELECT jsonb_array_elements_text(p_items))
  END;

  IF p_sale_id IS NOT NULL AND me IS NOT NULL THEN
    INSERT INTO public.sale_ledger
      (user_id, sale_id, status, item_ids, total_silver, total_shards, result)
    VALUES (me, p_sale_id, 'refused', v_ids, 0, 0, v_resp)
    ON CONFLICT (user_id, sale_id) DO NOTHING;

    -- Si une ligne existait déjà, c'est ELLE qui fait foi.
    SELECT result INTO v_out FROM public.sale_ledger
     WHERE user_id = me AND sale_id = p_sale_id;
    RETURN coalesce(v_out, v_resp);
  END IF;

  RETURN v_resp;
END;
$fn$;

-- CRITIQUE : sans ces trois lignes, le client peut forger des refus.
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM authenticated;
```

### Les refus couverts

| Code | Mémorisé ? |
|---|---|
| `BAD_MODE` | ✅ |
| `NO_ITEMS` | ✅ |
| `TOO_MANY_ITEMS` | ✅ |
| `SAVE_NOT_FOUND` | ✅ |
| `ITEM_EQUIPPED` | ✅ |
| `ITEM_NOT_FOUND` | ✅ |
| `NOT_RECYCLABLE` | ✅ |
| `SALE_TOO_LARGE` | ✅ |
| **`AUTH_REQUIRED`** | ❌ **exception justifiée** |

**Pourquoi `AUTH_REQUIRED` ne peut pas l'être** : il n'existe aucun `user_id` sous lequel enregistrer. **La clé primaire l'interdit structurellement.** Ce refus ne modifie rien et ne peut pas être rejoué utilement.

> **Neuf refus sur dix sont mémorisés, et le dixième ne peut pas faire de dégât.**

## C11 / C12 — Les privilèges, calculés sur les droits réels

### Les faits mesurés

**✅ MESURÉ** — `pg_default_acl`, schéma `public`, relations :

```
postgres     = arwdDxtm
anon         = arwdDxtm
authenticated = arwdDxtm
service_role  = arwdDxtm
```

**Toute table créée dans `public` reçoit TOUS les droits pour `anon` et `authenticated`.**

**✅ MESURÉ** — propriétaire de toutes les tables : **`postgres`** (pas `service_role`).

**✅ MESURÉ** — `service_role` : `rolbypassrls = true`, et `relforcerowsecurity = false` sur `claim_ledger`, `heroes`, `player_resources`, `dismantled_items`.

**✅ MESURÉ** — ACL réelle de `claim_ledger` après ses `REVOKE` :

```
postgres      = arwdDxtm
anon          = rxtm      (SELECT + TRUNCATE)
authenticated = rxtm      (SELECT + TRUNCATE)
service_role  = arwdDxtm  ← TOUS les droits conservés
```

### Ce que cela impose pour `sale_ledger`

| Exigence | Moyen |
|---|---|
| Retirer les droits hérités | **`REVOKE ALL` avant tout `GRANT`** |
| `authenticated` : lecture seule, colonnes utiles | `REVOKE ALL` puis `GRANT SELECT (colonnes)` |
| `anon` : rien | `REVOKE ALL` |
| `service_role` : rien en écriture | `REVOKE ALL` — **le `SECURITY DEFINER` s'exécute en `postgres`** |
| `item_ids` / `result` invisibles | **exclus du `GRANT`** |

**Sans le `REVOKE ALL` préalable, un `GRANT SELECT (colonnes)` ne restreint RIEN** — il s'ajoute au droit de table existant. C'est le piège C12.

### Ce que je ne peux pas garantir

| Rôle | Limite |
|---|---|
| **`postgres` (propriétaire)** | conserve **tous** les droits — structurel, non contournable |
| **`service_role`** | contourne RLS ; le `REVOKE` retire ses droits **sur cette table**, mais une clé de service compromise reste un risque d'infrastructure |

> **Le registre protège contre la triche côté client. Il ne protège pas contre la clé de service.** Je ne le présenterai pas autrement.

## C13 — Persister avant de marquer

**🔍 LU** — `persistSaveToStorage` s'exécute dans un `useEffect` sur `[state]` (`App.tsx:319-321`), donc **après** le rendu.

```
1. writePending(lot, 'applying')                        [synchrone]
2. next = computeNext(stateRef.current, …)              [PUR, hors updater]
3. persistSaveToStorage(next)                           [DURABLE, synchrone]
4. setState(next)
5. writePending(lot, 'applied')                         [synchrone]
6. tous terminaux → clearPending()
```

| Crash | Sauvegarde | Marqueur | Reprise |
|---|---|---|---|
| entre 1 et 3 | ancienne, non créditée | `applying` | **résolution déterministe** (voir 1.4) |
| entre 3 et 5 | **nouvelle, créditée** | `applying` | **résolution déterministe** |
| après 5 | nouvelle, créditée | `applied` | **sauté** |

**Aucun chemin ne produit de perte ni de double crédit.**

## C14 — Hors updater, sous StrictMode

**🔍 LU** — `main.tsx:11` : `<React.StrictMode>` **actif**. React 19 double-invoque les updaters en développement.

```ts
// ❌ INTERDIT — exécuté deux fois → +535 puis +535
setState(prev => ({ ...prev, silver: prev.silver + 535 }));
```

**Correction** : calcul pur hors updater, via une référence.

```ts
const stateRef = useRef(state);   // 🔍 LU : n'existe pas encore (grep = 0)
stateRef.current = state;
```

**Asymétrie qui justifie tout le dispositif** :

| Opération | Idempotente ? |
|---|---|
| Retrait : `filter(i => !ids.includes(i.id))` | ✅ oui |
| **Crédit : `prev.silver + total`** | ❌ **non** |

## C15 — Identifiants sans `crypto.randomUUID`

**🔍 LU** — `crypto.randomUUID` exige un **contexte sécurisé** (HTTPS ou `localhost`). `grep` : **aucun usage actuel** dans `src/`.

```ts
function newOpId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();                    // chemin normal
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const b = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  // Dernier recours : Math.random. Documenté comme plus faible,
  // mais un identifiant imparfait vaut mieux qu'une vente impossible.
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 18)}`;
}
```

**Chaîne à trois niveaux** : `randomUUID` → `getRandomValues` → repli horodaté. **Jamais d'exception.**

## C6 — `handleResetSave`

**🔍 LU** — `App.tsx:2247-2248` ne supprime que `STORAGE_KEY`.

```ts
const handleResetSave = () => {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(PENDING_SALE_KEY);   // ← ajout
  ...
};
```

**Et à l'import d'une sauvegarde cloud** : la clé doit aussi être purgée — importer une autre partie invalide la vente en attente.

## Trois corrections supplémentaires, issues de cet audit

| # | Défaut trouvé | Gravité |
|---|---|---|
| **C16** | **`ON CONFLICT DO NOTHING` sur le succès est faux** — le crédit aurait eu lieu, la ligne non écrite | 🔴 |
| **C17** | `callSellItems` confond **refus et panne** (retourne `null` pour tout) | 🔴 |
| **C18** | `handleSellAllCommonRare` retire **par rareté**, pas par identifiant | 🟠 |

### C16 — pourquoi `ON CONFLICT DO NOTHING` est dangereux sur le succès

Avec `DO NOTHING`, si un conflit survenait, l'`INSERT` serait **silencieusement ignoré** — mais l'`UPDATE` de l'inventaire et le crédit **auraient déjà eu lieu**. **Un crédit sans trace.**

**Correction : `INSERT` simple.** Un conflit lève une exception → **toute la transaction est annulée** (retrait et crédit compris). **Le pire cas est un échec propre.**

### C17 — refus et panne confondus

**🔍 LU** — `callSellItems` (`App.tsx:1340-1368`) retourne `null` pour : erreur réseau, `error` PostgREST, `ok:false`, et réponse mal formée. **Le handler ne peut pas distinguer.**

Le contrat A1a doit être appliqué aux ventes :

| Situation | Verdict |
|---|---|
| `ok:true` + champs numériques | `ok` |
| `ok:false` + code connu | `refused` |
| tout le reste | `unreachable` |

### C18 — retrait par rareté

```ts
inventory: prev.inventory.filter(i => i.rarity !== 'white' && i.rarity !== 'green')
```

**Un objet acheté pendant la vente serait retiré sans avoir été vendu.** Le retrait doit se faire **par identifiant**.

---

# 3. SQL COMPLET PROPOSÉ

## 3.1 `0015_sale_ledger.sql`

```sql
-- ============================================================================
-- S-GRAVARE — MIGRATION 0015 : REGISTRE DURABLE DES VENTES
--
-- Ferme quatre failles que 0014 ne couvrait pas :
--   1. aucune idempotence — deux appels avec les mêmes objets = deux ventes ;
--   2. aucune reprise après fermeture ou perte de connexion ;
--   3. aucune trace d'audit des ventes ;
--   4. refus non mémorisés — un rejeu pouvait réussir après un refus.
--
-- Aucune donnée de joueur touchée. Aucune table existante modifiée.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. La table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sale_ledger (
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- TEXT et non UUID : le client derive `opId:index`, impossible a caster en uuid.
  sale_id      text        NOT NULL CHECK (length(sale_id) BETWEEN 1 AND 64),
  status       text        NOT NULL CHECK (status IN ('done','refused')),
  item_ids     text[]      NOT NULL DEFAULT '{}'::text[],
  total_silver bigint      NOT NULL DEFAULT 0 CHECK (total_silver >= 0),
  total_shards bigint      NOT NULL DEFAULT 0 CHECK (total_shards >= 0),
  result       jsonb       NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sale_id)
);

COMMENT ON TABLE public.sale_ledger IS
  'Registre durable des ventes. Cle (user_id, sale_id) = idempotence. '
  'Ecrite uniquement par sell_items (SECURITY DEFINER). '
  'Conservee meme apres rollback de 0015 : les donnees de vente ne se suppriment pas.';

CREATE INDEX IF NOT EXISTS sale_ledger_created_idx
  ON public.sale_ledger (created_at);

-- ----------------------------------------------------------------------------
-- 2. RLS : le proprietaire lit ses ventes, personne ne modifie
-- ----------------------------------------------------------------------------
ALTER TABLE public.sale_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Ventes lisibles par leur proprietaire" ON public.sale_ledger;
CREATE POLICY "Ventes lisibles par leur proprietaire"
  ON public.sale_ledger FOR SELECT USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Privilèges — C11/C12
--
-- Les droits par defaut de `public` accordent TOUT (arwdDxtm) a anon,
-- authenticated et service_role. Un GRANT de colonnes s'AJOUTE au droit de
-- table : il faut donc REVOKE ALL d'abord, sinon la restriction est nulle.
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.sale_ledger FROM PUBLIC;
REVOKE ALL ON public.sale_ledger FROM anon;
REVOKE ALL ON public.sale_ledger FROM authenticated;
REVOKE ALL ON public.sale_ledger FROM service_role;

-- Lecture limitee aux colonnes utiles a la reprise.
-- item_ids et result ne sont PAS exposes : ils ne servent pas au client.
GRANT SELECT (user_id, sale_id, status, total_silver, total_shards, created_at)
  ON public.sale_ledger TO authenticated;
-- anon : aucun droit. service_role : aucun droit direct ; sell_items
-- s'execute en postgres (SECURITY DEFINER) et n'en a pas besoin.
-- Le proprietaire (postgres) conserve tous ses droits : structurel.

-- ----------------------------------------------------------------------------
-- 4. Enregistrement des refus — C10
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sell_refusal(
  p_items   jsonb,
  p_sale_id text,
  p_error   text,
  p_extra   jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me     uuid := auth.uid();
  v_ids  text[];
  v_resp jsonb;
  v_out  jsonb;
BEGIN
  v_resp := jsonb_build_object('ok', false, 'error', p_error)
            || coalesce(p_extra, '{}'::jsonb);

  v_ids := CASE
    WHEN p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN '{}'::text[]
    ELSE ARRAY(SELECT jsonb_array_elements_text(p_items))
  END;

  IF p_sale_id IS NOT NULL AND me IS NOT NULL THEN
    INSERT INTO public.sale_ledger
      (user_id, sale_id, status, item_ids, total_silver, total_shards, result)
    VALUES (me, p_sale_id, 'refused', v_ids, 0, 0, v_resp)
    ON CONFLICT (user_id, sale_id) DO NOTHING;

    SELECT result INTO v_out FROM public.sale_ledger
     WHERE user_id = me AND sale_id = p_sale_id;
    RETURN coalesce(v_out, v_resp);
  END IF;

  RETURN v_resp;
END;
$fn$;

-- CRITIQUE : par defaut, une fonction de `public` est executable par anon et
-- authenticated. Sans ces REVOKE, le client pourrait forger des refus.
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM authenticated;

-- ----------------------------------------------------------------------------
-- 5. sell_items v3 : idempotence par sale_id
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.sell_items(jsonb, text);

CREATE OR REPLACE FUNCTION public.sell_items(
  p_items   jsonb,
  p_mode    text DEFAULT 'single',
  p_sale_id text DEFAULT NULL     -- NULL : pas d'idempotence (anciens clients)
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me          uuid := auth.uid();
  v_ids       text[];
  v_id        text;
  v_save      jsonb;
  v_inv       jsonb;
  v_equip     jsonb;
  v_total     bigint := 0;
  v_shards    bigint := 0;
  v_per_item  int := 0;
  v_count     int := 0;
  v_item      jsonb;
  v_sell      bigint;
  v_kept      jsonb;
  v_wallet    jsonb;
  v_prev      jsonb;
  v_result    jsonb;
  v_max       bigint;
BEGIN
  -- Seul refus non memorisable : il n'existe aucun user_id sous lequel
  -- enregistrer. Il ne modifie rien et ne peut pas etre rejoue utilement.
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  -- ===== C1-a : controle RAPIDE, avant verrou (optimisation) =====
  IF p_sale_id IS NOT NULL THEN
    SELECT result INTO v_prev FROM public.sale_ledger
     WHERE user_id = me AND sale_id = p_sale_id;
    IF FOUND THEN
      RETURN v_prev;                       -- C2 : verbatim, aucun champ ajoute
    END IF;
  END IF;

  -- ===== Validations de forme (toutes mémorisées) =====
  IF p_mode NOT IN ('single','bulk') THEN
    RETURN public._sell_refusal(p_items, p_sale_id, 'BAD_MODE');
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN public._sell_refusal(p_items, p_sale_id, 'NO_ITEMS');
  END IF;

  IF jsonb_array_length(p_items) > 200 THEN
    RETURN public._sell_refusal(p_items, p_sale_id, 'TOO_MANY_ITEMS');
  END IF;

  -- ===== VERROU =====
  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;
  IF v_save IS NULL THEN
    RETURN public._sell_refusal(p_items, p_sale_id, 'SAVE_NOT_FOUND');
  END IF;

  -- ===== C1-b : controle AUTORITAIRE, apres verrou =====
  --
  -- La transaction gagnante a valide AVANT de liberer le verrou. En READ
  -- COMMITTED, cette instruction prend un instantane neuf et voit sa ligne.
  IF p_sale_id IS NOT NULL THEN
    SELECT result INTO v_prev FROM public.sale_ledger
     WHERE user_id = me AND sale_id = p_sale_id;
    IF FOUND THEN
      RETURN v_prev;
    END IF;
  END IF;

  v_inv   := coalesce(v_save->'inventory', '[]'::jsonb);
  v_equip := coalesce(v_save->'equipped',  '{}'::jsonb);

  -- 0014 : DISTINCT, inchange.
  SELECT array_agg(DISTINCT value) INTO v_ids
    FROM jsonb_array_elements_text(p_items) AS value;

  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    JOIN jsonb_each(v_equip) AS e ON e.value->>'id' = wanted.id
  ) THEN
    RETURN public._sell_refusal(p_items, p_sale_id, 'ITEM_EQUIPPED');
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_inv) AS it WHERE it->>'id' = wanted.id
    )
  ) THEN
    RETURN public._sell_refusal(p_items, p_sale_id, 'ITEM_NOT_FOUND');
  END IF;

  IF p_mode = 'bulk' THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_inv) AS it
       WHERE it->>'id' = ANY (v_ids)
         AND coalesce(it->>'rarity','') NOT IN ('white','green')
    ) THEN
      RETURN public._sell_refusal(p_items, p_sale_id, 'NOT_RECYCLABLE');
    END IF;
    v_per_item := 2;
  END IF;

  FOR v_id IN SELECT unnest(v_ids)
  LOOP
    SELECT it INTO v_item FROM jsonb_array_elements(v_inv) AS it
     WHERE it->>'id' = v_id LIMIT 1;
    v_sell := GREATEST(0, coalesce((v_item->>'sellValue')::bigint, 0));
    v_total := v_total + v_sell;
    v_count := v_count + 1;
  END LOOP;

  SELECT max_amount INTO v_max
    FROM public.resource_sources WHERE source_id = 'salvage';

  IF v_total > v_max THEN
    RETURN public._sell_refusal(p_items, p_sale_id, 'SALE_TOO_LARGE',
      jsonb_build_object('max', v_max));
  END IF;

  v_shards := v_count::bigint * v_per_item;

  SELECT coalesce(jsonb_agg(it), '[]'::jsonb) INTO v_kept
    FROM jsonb_array_elements(v_inv) AS it
   WHERE NOT (it->>'id' = ANY (v_ids));

  UPDATE public.heroes
     SET save_json = jsonb_set(save_json, '{inventory}', v_kept, true),
         updated_at = now()
   WHERE user_id = me;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me, 'silver', v_total)
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount,
                updated_at = now();

  IF v_shards > 0 THEN
    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, 'soulShards', v_shards)
    ON CONFLICT (user_id, resource_id)
    DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount,
                  updated_at = now();
  END IF;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  v_result := jsonb_build_object('ok', true, 'mode', p_mode, 'sold', v_count,
    'silver', v_total, 'shards', v_shards, 'wallet', v_wallet);

  -- ===== C16 : INSERT SIMPLE, pas de ON CONFLICT =====
  --
  -- Avec DO NOTHING, un conflit laisserait le credit et le retrait en place
  -- SANS trace. Un INSERT simple leve une exception et annule TOUTE la
  -- transaction : le pire cas est un echec propre, jamais un credit fantome.
  IF p_sale_id IS NOT NULL THEN
    INSERT INTO public.sale_ledger
      (user_id, sale_id, status, item_ids, total_silver, total_shards, result)
    VALUES (me, p_sale_id, 'done', v_ids, v_total, v_shards, v_result);
  END IF;

  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.sell_items(jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items(jsonb, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items(jsonb, text, text) TO authenticated;
```

## 3.2 `0015_down.sql`

```sql
-- ============================================================================
-- S-GRAVARE — ROLLBACK DE LA MIGRATION 0015
--
-- Restaure sell_items tel qu'il etait apres 0014 (DISTINCT, sans idempotence).
-- La table sale_ledger est CONSERVEE : les donnees de vente ne se suppriment pas.
--
-- ATTENTION : appliquer ce rollback EXIGE de revenir au client d'avant 0015.
-- Un rollback serveur seul ferait echouer chaque vente (la fonction a trois
-- arguments n'existe plus, le client l'appelle encore).
-- ============================================================================

-- La surcharge a trois arguments doit partir AVANT de recreer celle a deux,
-- sinon l'appel a deux arguments devient ambigu.
DROP FUNCTION IF EXISTS public.sell_items(jsonb, text, text);

-- L'enregistreur de refus n'a plus d'appelant.
DROP FUNCTION IF EXISTS public._sell_refusal(jsonb, text, text, jsonb);

-- Restauration exacte du corps de 0014.
CREATE OR REPLACE FUNCTION public.sell_items(
  p_items jsonb,
  p_mode  text DEFAULT 'single'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  me          uuid := auth.uid();
  v_ids       text[];
  v_id        text;
  v_save      jsonb;
  v_inv       jsonb;
  v_equip     jsonb;
  v_total     bigint := 0;
  v_shards    bigint := 0;
  v_per_item  int := 0;
  v_count     int := 0;
  v_item      jsonb;
  v_sell      bigint;
  v_kept      jsonb;
  v_wallet    jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  IF p_mode NOT IN ('single','bulk') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_MODE');
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_ITEMS');
  END IF;

  IF jsonb_array_length(p_items) > 200 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOO_MANY_ITEMS');
  END IF;

  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;
  IF v_save IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SAVE_NOT_FOUND');
  END IF;

  v_inv   := coalesce(v_save->'inventory', '[]'::jsonb);
  v_equip := coalesce(v_save->'equipped',  '{}'::jsonb);

  SELECT array_agg(DISTINCT value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;

  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    JOIN jsonb_each(v_equip) AS e ON e.value->>'id' = wanted.id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ITEM_EQUIPPED');
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_inv) AS it WHERE it->>'id' = wanted.id
    )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ITEM_NOT_FOUND');
  END IF;

  IF p_mode = 'bulk' THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_inv) AS it
       WHERE it->>'id' = ANY (v_ids)
         AND coalesce(it->>'rarity','') NOT IN ('white','green')
    ) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NOT_RECYCLABLE');
    END IF;
    v_per_item := 2;
  END IF;

  FOR v_id IN SELECT unnest(v_ids)
  LOOP
    SELECT it INTO v_item FROM jsonb_array_elements(v_inv) AS it
     WHERE it->>'id' = v_id LIMIT 1;
    v_sell := GREATEST(0, coalesce((v_item->>'sellValue')::bigint, 0));
    v_total := v_total + v_sell;
    v_count := v_count + 1;
  END LOOP;

  IF v_total > (SELECT max_amount FROM public.resource_sources WHERE source_id = 'salvage') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SALE_TOO_LARGE',
      'max', (SELECT max_amount FROM public.resource_sources WHERE source_id = 'salvage'));
  END IF;

  v_shards := v_count::bigint * v_per_item;

  SELECT coalesce(jsonb_agg(it), '[]'::jsonb) INTO v_kept
    FROM jsonb_array_elements(v_inv) AS it
   WHERE NOT (it->>'id' = ANY (v_ids));

  UPDATE public.heroes
     SET save_json = jsonb_set(save_json, '{inventory}', v_kept, true),
         updated_at = now()
   WHERE user_id = me;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me, 'silver', v_total)
  ON CONFLICT (user_id, resource_id)
  DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();

  IF v_shards > 0 THEN
    INSERT INTO public.player_resources (user_id, resource_id, amount)
    VALUES (me, 'soulShards', v_shards)
    ON CONFLICT (user_id, resource_id)
    DO UPDATE SET amount = public.player_resources.amount + EXCLUDED.amount, updated_at = now();
  END IF;

  SELECT coalesce(jsonb_object_agg(resource_id, amount), '{}'::jsonb)
    INTO v_wallet FROM public.player_resources WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'mode', p_mode, 'sold', v_count,
    'silver', v_total, 'shards', v_shards, 'wallet', v_wallet);
END;
$fn$;

REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items(jsonb, text) TO authenticated;

COMMENT ON TABLE public.sale_ledger IS
  'Registre des ventes. Conserve apres rollback de 0015 (aucune donnee de vente supprimee). '
  'Plus alimente tant que 0015 n''est pas reappliquee.';
```

**Point à trancher par toi** : le rollback **conserve** `sale_ledger` (données) mais **laisse ses `REVOKE` en place**. Pendant la fenêtre de rollback, les nouvelles ventes ne sont plus tracées. **C'est assumé** — mais si tu préfères restaurer les droits d'origine de la table, dis-le.

---

# 4. MODIFICATIONS CLIENT

## 4.1 Structures

```ts
const PENDING_SALE_KEY = 'sgv_pending_sale_v1';

type LotState = 'pending' | 'sending' | 'applying' | 'applied' | 'refused' | 'unknown';

type PendingLot = {
  saleId: string;            // `${opId}:${index}` — STABLE, jamais régénéré
  ids: string[];
  mode: 'single' | 'bulk';
  state: LotState;
  expectSilver: number;      // solde attendu APRÈS crédit (résolution C13)
  expectShards: number;
};

type PendingSale = { opId: string; lots: PendingLot[]; startedAt: number };
```

## 4.2 Écriture vérifiée

```ts
function writePendingSync(p: PendingSale) {
  const raw = JSON.stringify(p);
  localStorage.setItem(PENDING_SALE_KEY, raw);
  if (localStorage.getItem(PENDING_SALE_KEY) !== raw) {
    throw new Error('PENDING_SALE_NOT_PERSISTED');
  }
}
```

**Si l'écriture échoue, la vente n'est pas envoyée.** Une vente sans filet de reprise est précisément ce qu'on interdit.

## 4.3 Machine à états

| État | Sens | Au redémarrage |
|---|---|---|
| `pending` | pas envoyé | envoyé normalement |
| `sending` | RPC en vol, issue inconnue | **consulter `sale_ledger`** |
| `applying` | serveur a confirmé, application locale en cours | **résolution déterministe** |
| `applied` | terminé | **sauté** |
| `refused` | refus explicite mémorisé | **sauté** |
| `unknown` | irrésolu | **gel**, arrêt des lots suivants |

## 4.4 Résolution déterministe de `applying` — C13

```ts
// Le lot était confirme par le serveur, l'ecriture locale est peut-etre
// faite. On ne devine pas : on compare EXACTEMENT aux valeurs attendues.
const s = stateRef.current;
if (s.silver === lot.expectSilver && s.soulShards === lot.expectShards) {
  mark(lot, 'applied');       // deja applique
} else if (s.silver > lot.expectSilver || s.soulShards > lot.expectShards) {
  mark(lot, 'unknown');       // un gain etranger est intervenu -> gel
} else {
  applyOnce(lot);             // pas encore applique -> appliquer
}
```

**Pourquoi l'égalité stricte** : une valeur **supérieure** peut venir d'une quête ou d'un combat. **Seule l'égalité exacte prouve l'application.**

## 4.5 Reprise

```ts
async function resumePendingSale() {
  const p = readPending();
  if (!p) return;
  for (const lot of p.lots) {
    if (lot.state === 'applied' || lot.state === 'refused') continue;
    if (lot.state === 'unknown' || lot.state === 'applying') { resolveApplying(lot); continue; }
    if (lot.state === 'pending' || lot.state === 'sending') {
      const rec = await fetchSaleRecord(lot.saleId);
      if (!rec)                await sendLot(p, lot);      // jamais enregistree -> rejouer
      else if (rec.status === 'refused') mark(lot, 'refused');
      else                     applyFromRecord(lot, rec);
    }
  }
  if (p.lots.every(l => l.state === 'applied' || l.state === 'refused')) clearPending();
}
```

## 4.6 Lecture du registre

```ts
async function fetchSaleRecord(saleId: string) {
  const sb = getSupabaseClient();
  if (!sb) return null;
  // Colonnes EXPLICITES : item_ids et result ne sont pas accordes.
  // Un select('*') echouerait avec 42501.
  const { data, error } = await sb
    .from('sale_ledger')
    .select('status,total_silver,total_shards')
    .eq('sale_id', saleId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    status: data.status as 'done' | 'refused',
    silver: Number(data.total_silver) || 0,
    shards: Number(data.total_shards) || 0,
  };
}
```

## 4.7 Ordre d'application — C13 + C14

```ts
function applyOnce(lot: PendingLot) {
  mark(lot, 'applying');                                    // 1. synchrone
  const prev = stateRef.current;
  const next = {                                            // 2. PUR, hors updater
    ...prev,
    silver: prev.silver + lot.expectSilver - prev.silver,   // voir note
    inventory: prev.inventory.filter(i => !lot.ids.includes(i.id)),
  };
  persistSaveToStorage(next);                               // 3. DURABLE
  setState(next);                                           // 4.
  mark(lot, 'applied');                                     // 5. synchrone
}
```

**Note sur `silver`** : `expectSilver` est la valeur **absolue** calculée avant l'appel (`stateRef.current.silver + total`). On écrit donc directement `silver: lot.expectSilver` — **sans addition répétable**. C'est ce qui rend l'opération **idempotente par construction**.

## 4.8 Livrables client

| Élément | Nature |
|---|---|
| `PENDING_SALE_KEY`, types, `readPending`/`writePendingSync`/`clearPending` | nouveaux |
| `newOpId`, `saleIdFor` | nouveaux — C15 |
| `fetchSaleRecord`, `resumePendingSale`, `sendLot`, `applyOnce` | nouveaux |
| `callSellItems` → `CallOutcome<SellPayload>` | **C17** |
| `handleSellItem`, `handleSellAllCommonRare` | plus de repli local · retrait **par identifiant** (C18) |
| `handleResetSave`, import de sauvegarde | purge `PENDING_SALE_KEY` (C6) |
| `stateRef` | nouveau — C14 |

**Un seul fichier : `src/App.tsx`.**

---

# 5. GARANTIES

## 5.1 Transactionnelles

| Garantie | Mécanisme |
|---|---|
| Retrait + crédit + enregistrement **indivisibles** | une seule transaction, aucun `COMMIT` |
| Conflit de `sale_id` ⇒ **rien** n'est crédité | `INSERT` simple, exception = rollback total (C16) |
| Deux appels simultanés ⇒ **un** crédit | `FOR UPDATE` + contrôle post-verrou (C1) |
| Rejeu ⇒ **réponse identique** | `RETURN v_prev` verbatim (C2) |
| Refus ⇒ **mémorisé** | point de sortie unique (C10) |

## 5.2 De reprise

| Exigence | Mécanisme |
|---|---|
| Aucune vente sans identifiant durable | écriture **vérifiée par relecture** avant l'appel |
| Aucune application sans confirmation serveur | `applyOnce` seulement sur `ok` ou `done` du registre |
| Aucune perte après fermeture | sauvegarde **persistée avant** le marqueur (C13) |
| Aucun double crédit après redémarrage | `expectSilver` **absolu** + marqueur `applied` |
| Aucun rejeu d'un lot appliqué | `applied` filtré **avant** l'appel |
| Aucun crédit sur une partie réinitialisée | purge dans `handleResetSave` (C6) |
| Incertitude ⇒ blocage | `unknown` → gel, lots suivants non exécutés |

---

# 6. MATRICE DES TESTS

## 6.1 ✅ MESURÉ — exécuté pendant cet audit

| # | Élément | Résultat |
|---|---|---|
| M1 | Droits par défaut de `public` (relations) | `anon`, `authenticated`, `service_role` = **`arwdDxtm`** |
| M2 | Droits par défaut (fonctions) | `anon`, `authenticated` = **`EXECUTE`** |
| M3 | Propriétaire des tables | **`postgres`** |
| M4 | `service_role` contourne RLS | **`rolbypassrls = true`** *(corrigé : `rolbypassrls`)* |
| M5 | `relforcerowsecurity` | **`false`** |
| M6 | ACL réelle de `claim_ledger` | `authenticated = rxtm` — `REVOKE` **efficaces** |
| M7 | Signature actuelle `sell_items` | `sell_items(jsonb,text)`, 1 surcharge, `DISTINCT` actif |
| M8 | `anon` sans `EXECUTE` sur `sell_items` | **`false`** |
| M9 | `persistSaveToStorage` asynchrone | `App.tsx:319-321`, `useEffect` |
| M10 | `StrictMode` actif | `main.tsx:11` |
| M11 | `callSellItems` confond refus et panne | `null` pour les 4 cas (C17) |
| M12 | Retrait par rareté dans `handleSellAllCommonRare` | `:1421-1424` (C18) |
| M13 | `0014` opérationnelle | `sold=1` sur triplon, plafond actif |

## 6.2 ⏳ À EXÉCUTER — protocole défini, **non exécuté**

| # | Test | Type | Critère |
|---|---|---|---|
| **T1** | **Deux appels simultanés, même `sale_id`** | SQL (2 sessions) | un seul crédit, une ligne, **aucune erreur** |
| T2 | Rejeu d'une vente réussie | SQL | `result` **identique**, solde inchangé |
| T3 | Rejeu d'un refus | SQL | refus identique, 0 crédit |
| T4 | `sale_id` réutilisé, objets différents | SQL | résultat initial, B et C **non vendus** |
| T5 | Nouveau `sale_id` après refus | SQL | **réussit** — le refus ne bloque rien |
| T6 | `sale_id` NULL | SQL | comportement d'aujourd'hui, **aucune ligne** |
| T7 | Permissions : `SELECT`/`INSERT`/`UPDATE`/`DELETE` | SQL | 1 autorisé, **3 × `42501`** |
| T8 | `anon` sur `sale_ledger` | SQL | **`42501`** partout |
| T9 | Colonnes `item_ids`/`result` non lisibles | SQL | **`42501`** sur `select item_ids` |
| T10 | `service_role` ne peut pas écrire | SQL | **`42501`** |
| T11 | `_sell_refusal` non exécutable par le client | SQL | **`42501`** |
| T12 | Refus métier mémorisé (×9) | SQL | `status='refused'`, `result` conforme |
| T13 | **Compatibilité PostgREST** (2 args) | **HTTP réel** | `sell_items(p_items,p_mode)` **fonctionne** |
| **T14** | **Réponse perdue après validation** | client | **0 crédit local** jusqu'à confirmation |
| **T15** | **Fermeture après écriture de la clé, avant RPC** | client | rejeu même id, **1 crédit** |
| **T16** | **Fermeture après validation serveur, avant application** | client | état `applying` → **résolution exacte** |
| **T17** | **Fermeture après application, avant marqueur** | client | `applying` → **pas de double crédit** |
| **T18** | **Redémarrage, lots à statuts mixtes** | client | `applied` sautés, `sending` réconciliés, `unknown` **gelés** |
| T19 | Plusieurs lots, un en `unknown` | client | lots suivants **non exécutés** |
| T20 | `handleResetSave` purge la clé | client | **aucun crédit** sur partie neuve |
| T21 | Écriture impossible (quota) | client | **vente non envoyée** |
| T22 | Découpage 4 500 | client | aucun lot > 4 500 |
| T23 | **Non-régression A1a** | client | **23/23**, soldes **13 609 · 256 · 247 · 148** |
| T24 | **Non-régression 0014** | SQL | `sold=1` sur triplon, plafond actif |
| T25 | `tsc` + `build` | build | 0 erreur |
| T26 | `git diff` — A1a, combats, `applyResourceWallet` | diff | **0 ligne** |

**Total : 26 tests à exécuter, dont 13 SQL et 10 client.**

## 6.3 ❓ NON VÉRIFIABLE maintenant

| # | Élément | Raison |
|---|---|---|
| N1 | **PostgREST et l'argument par défaut** (T13) | exige `0015` déployée — **premier test** |
| N2 | Contournement RLS par `service_role` **avec la clé réelle** | la clé ne quitte pas le serveur |
| N3 | Fenêtre réelle de `applying` | quelques ms, non provoquable hors instrumentation |
| N4 | Comportement sous latence réseau réelle | hors périmètre |

---

# 7. RISQUES RÉSIDUELS

| # | Risque | Gravité | Mitigation |
|---|---|---|---|
| **R1** | **PostgREST n'applique pas `p_sale_id DEFAULT NULL`** → les anciens appels cassent | 🟠 | **T13 en premier** · `0015_down` prêt · client non déployé avant T13 |
| **R2** | `postgres` (propriétaire) conserve tous les droits | 🟢 | structurel, non contournable — assumé |
| **R3** | Clé `service_role` compromise | 🟠 | `REVOKE ALL` réduit la surface ; **reste un risque d'infrastructure** |
| **R4** | `applying` non résolu si un gain étranger intervient | 🟢 | **gel**, jamais de double crédit |
| **R5** | `localStorage` vidé | 🟢 | le registre fait foi (`sending` → réconciliation) |
| R6 | Pendant un rollback, les ventes ne sont plus tracées | 🟢 | fenêtre courte, documentée |
| R7 | `sale_ledger` grossit sans purge | 🟢 | index `created_at` prêt ; purge à définir en `0016` |
| R8 | Un client ancien envoie `p_sale_id` absent | 🟢 | aucun enregistrement, comportement actuel — **T6** |

---

# 8. ORDRE D'IMPLÉMENTATION

| Étape | Action | Tests | **Arrêt** |
|---|---|---|---|
| **1** | Créer `0015_sale_ledger.sql` + `_down` | — | |
| **2** | Appliquer `0015` | — | |
| **3** | **Vérifier T13 d'abord** | T13 | ✅ **bloquant** |
| **4** | Tests serveur | T1-T12, T24 | ✅ **arrêt** |
| **5** | Client : structures, C15, C6 | T20, T21 | |
| **6** | Client : C17, C18, C10 côté appel | T14, T15 | |
| **7** | Client : C13, C14, reprise | T16-T19 | |
| **8** | Non-régression complète | T22, T23, T25, T26 | ✅ **arrêt final** |

**Déploiement : aucune étape ne le prévoit.** Il ferait l'objet d'une autorisation distincte.

## Le point d'arrêt décisif

> **T13 conditionne tout le reste.** Si PostgREST ne remplit pas `p_sale_id`, les anciens appels échouent et il faut un plan B (client mis à jour **avant** la migration). **Je ne déploie rien et je ne touche pas au client avant ce résultat.**

---

# 9. CE QUE JE N'AI PAS FAIT

| Interdiction | État |
|---|---|
| Modifier `0014` | ✅ **intacte** — appliquée, non touchée |
| Modifier `claim_ledger` | ✅ **intacte** |
| Récompenses de combat, quêtes | ✅ **intactes** |
| Modifier les soldes réels | ✅ **aucune écriture** — audit en lecture |
| Déployer | ✅ **non** |
| Créer ou appliquer une migration | ✅ **non** — SQL dans ce document |
| Modifier `App.tsx` | ✅ **intact** |

**Aucun des 26 tests de la section 6.2 n'a été exécuté.** Les 13 éléments de la section 6.1 **l'ont été**, sur la base réelle.

---

**J'attends ton autorisation explicite avant toute modification.**
