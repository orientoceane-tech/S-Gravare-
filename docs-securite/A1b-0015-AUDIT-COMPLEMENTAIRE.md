# A1b — Audit complémentaire final de `0015`

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `d2c8a1a`
**Base :** `mpihbxbyzbfwvoprbuph` (PG 17) — `0014` appliquée
**Nature :** **audit, lecture seule**
**Statut :** en attente de validation explicite

> **Aucun fichier modifié, aucune migration créée ou appliquée, aucun déploiement.**
> Le SQL est dans ce document.

---

# 1. C13 — La reprise locale, entièrement revue

## 1.1 Ton objection est fondée — et elle va plus loin que je ne l'avais vu

`expectSilver` comparait des **soldes absolus**. Une quête ou un combat crédité entre deux étapes déplace la valeur : la comparaison devient fausse dans les deux sens.

| Situation | `expectSilver` | Réalité | Décision |
|---|---|---|---|
| Quête +500 créditée entre-temps | 14 144 | 14 644 | `>` → **gel à tort** |
| Vente de 535 appliquée, puis −535 impossible (monotone) | — | — | — |

**Le solde ne peut donc pas être une preuve.** Il est le *résultat* de l'opération, pas son *témoin*.

## 1.2 Le principe corrigé

> **L'identité de la vente est la preuve. Le solde n'est qu'une conséquence.**

Deux exigences en découlent :

1. **La preuve doit être persistée** — pas seulement en mémoire, sinon elle meurt au rechargement.
2. **La preuve et le solde doivent être écrits ensemble** — une seule écriture, atomique.

## 1.3 Où faire vivre la preuve — les trois emplacements, arbitrés

| Emplacement | Persiste au rechargement | Cohérent avec le solde | Verdict |
|---|---|---|---|
| **Mémoire (`useRef`)** | ❌ **non** | — | ❌ **rejeté** |
| **Clé `localStorage` séparée** | ✅ | ❌ **deux écritures distinctes** — un crash entre les deux = incohérence | ❌ **insuffisant** |
| **`save_json` (`appliedSaleIds`)** | ✅ | ✅ **même écriture que le solde** | ✅ **retenu** |

> **La clé séparée ne répondrait pas à ta demande** : « la preuve et le solde doivent être persistés de manière cohérente ». Deux écritures successives ne le garantissent pas.

## 1.4 Vérification de faisabilité — un champ inconnu survit-il ?

**🔍 LU** — `upgradeLegacySave` reconstruit l'objet mais commence par :

```ts
return {
  ...defaults,
  ...source,        // ← ligne 576 : les champs inconnus sont PRÉSERVÉS
  mythicMercenaries,
  ...
  saveUpdatedAt: source.saveUpdatedAt ?? Date.now(),
};
```

**`...source` est présent.** Un `appliedSaleIds` posé dans la sauvegarde **survit** au rechargement et à la migration de format.

**Et il est transmis au cloud** par `pushCloudSave` (`save_json: save`) : la preuve **voyage avec la sauvegarde**, donc un second appareil ne réappliquera pas la même vente.

## 1.5 Le marqueur

```ts
// src/types/game.ts — champ OPTIONNEL, purement additif
appliedSaleIds?: string[];   // identifiants de vente déjà appliqués localement
```

**Écriture atomique — solde ET preuve ensemble :**

```ts
function applyOnce(lot: PendingLot) {
  const prev = stateRef.current;

  // Idempotence par l'identifiant : rejouer ne fait rien.
  if ((prev.appliedSaleIds ?? []).includes(lot.saleId)) return;

  const next = {
    ...prev,
    silver: prev.silver + lot.silverDelta,          // le crédit
    soulShards: prev.soulShards + lot.shardsDelta,
    inventory: prev.inventory.filter((i) => !lot.ids.includes(i.id)),
    appliedSaleIds: [...(prev.appliedSaleIds ?? []), lot.saleId].slice(-100),
  };

  persistSaveToStorage(next);   // ← UNE écriture : solde + preuve + inventaire
  setState(next);
}
```

| Propriété | Mécanisme |
|---|---|
| **Preuve durable** | `appliedSaleIds` dans `save_json` |
| **Cohérence** | **une seule** écriture (`persistSaveToStorage`) |
| **Idempotence** | garde sur `includes(lot.saleId)` **avant** toute écriture |
| **Borne mémoire** | `.slice(-100)` — 100 identifiants, taille négligeable (~4 Ko) |

## 1.6 L'algorithme de reprise — **aucune comparaison de soldes**

```ts
async function resumeLots(p: PendingSale) {
  for (const lot of p.lots) {
    // ---- 1. Preuve durable : déjà appliqué, on saute ----
    if ((stateRef.current.appliedSaleIds ?? []).includes(lot.saleId)) {
      mark(lot, 'applied');
      continue;
    }

    // ---- 2. Interrogation du registre serveur ----
    const rec = await fetchSaleRecord(lot.saleId);

    if (rec === 'unreachable') {          // réseau ou permission
      mark(lot, 'unknown');
      return;                             // GEL, lots suivants non exécutés
    }

    // ---- 3. Jamais enregistrée ----
    if (rec === null) {
      if (!allIdsPresent(lot.ids)) { mark(lot, 'unknown'); return; }
      await sendLot(p, lot);              // rejouer avec LE MÊME saleId
      continue;
    }

    // ---- 4. Refus mémorisé ----
    if (rec.status === 'refused') { mark(lot, 'refused'); continue; }

    // ---- 5. Vente confirmée par le serveur ----
    // On n'applique que si les objets sont ENCORE dans cette sauvegarde.
    // Sinon la sauvegarde a changé (réinitialisation, import) : on ne
    // crédite pas une partie qui n'a pas envoyé cette vente.
    if (!allIdsPresent(lot.ids)) { mark(lot, 'unknown'); return; }
    applyOnce(lot);
  }
}
```

| Ta garantie | Mécanisme |
|---|---|
| **Aucun double crédit** | garde `appliedSaleIds` **avant** toute écriture |
| **Aucune perte de crédit** | écriture synchrone ; si elle n'a pas eu lieu, la preuve est absente → on réapplique |
| **Aucune application sur une nouvelle sauvegarde** | `allIdsPresent` + purge à la réinitialisation |
| **Aucune décision sur un solde** | **aucune comparaison de solde dans tout l'algorithme** |
| **Aucun crédit sur vente non confirmée** | `applyOnce` seulement sur `ok` ou `status='done'` |

## 1.7 Les trois points de rupture, rejoués

| Crash | `applyOnce` exécuté ? | `appliedSaleIds` | Au redémarrage |
|---|---|---|---|
| avant l'écriture | non | absent | `appliedSaleIds` absent → `done` → **applique** |
| **pendant l'écriture** | — | — | `persistSaveToStorage` est **synchrone** : l'écriture est entière ou absente |
| après l'écriture | oui | **présent** | **saute** |

> **`localStorage.setItem` est synchrone et atomique au niveau de la clé** : il n'existe pas d'état « à moitié écrit ». C'est ce qui rend les trois cas décisifs et sans ambiguïté.

**Le gel ne sert plus qu'aux cas où le serveur est injoignable ou l'état incohérent** — plus jamais à arbitrer un doute sur un solde.

---

# 2. C10 — Les refus, triés

## 2.1 Tous les chemins de sortie de `sell_items`

**🔍 LU** — `0014` contient **11 `RETURN`** :

| # | Code | Nature | **Mémorisé ?** |
|---|---|---|---|
| 1 | `AUTH_REQUIRED` | **authentification** | ❌ **non — aucun `user_id`** |
| 2 | `BAD_MODE` | **entrée invalide** | ❌ **non** |
| 3 | `NO_ITEMS` | **entrée invalide** | ❌ **non** |
| 4 | `TOO_MANY_ITEMS` | **entrée invalide** | ❌ **non** |
| 5 | `SAVE_NOT_FOUND` | **état technique** | ❌ **non** |
| 6 | **`ITEM_EQUIPPED`** | **règle métier** | ✅ **oui** |
| 7 | **`ITEM_NOT_FOUND`** | **règle métier** | ✅ **oui** |
| 8 | **`NOT_RECYCLABLE`** | **règle métier** | ✅ **oui** |
| 9 | **`SALE_TOO_LARGE`** | **règle métier** | ✅ **oui** |
| — | Réseau, HTTP, PostgREST | **n'atteint jamais la fonction** | — |

## 2.2 Pourquoi ce tri, et pas « tout mémoriser »

Ta consigne : *ne pas enregistrer artificiellement les erreurs techniques comme des refus métier.*

| Cas | Si on le mémorisait |
|---|---|
| `AUTH_REQUIRED` | **impossible** — pas de `user_id` pour la clé primaire |
| `BAD_MODE` / `NO_ITEMS` / `TOO_MANY_ITEMS` | un **appel corrigé** avec le même `sale_id` recevrait **l'ancienne erreur** → vente bloquée pour une faute de forme |
| `SAVE_NOT_FOUND` | idem : une sauvegarde créée ensuite resterait bloquée |

**Les quatre refus retenus sont exactement ceux qui dépendent de l'état du jeu** — les seuls qu'un rejeu pourrait voir changer.

**Mes erreurs précédentes, corrigées :**
- `d2286bd` : **1 refus sur 11** couvert.
- `d2c8a1a` : **9 sur 11** — trop, car `BAD_MODE`, `NO_ITEMS`, `TOO_MANY_ITEMS`, `SAVE_NOT_FOUND` ne sont pas des refus métier.
- **Aujourd'hui : 4 sur 4 refus métier. Les 5 autres ne sont délibérément pas mémorisés.**

## 2.3 `_sell_refusal` — non exécutable par le client

**❓ NON VÉRIFIABLE aujourd'hui** (la fonction n'existe pas), mais **le risque est mesuré** :

**✅ MESURÉ** — privilèges par défaut des fonctions dans `public` :

```
pg_default_acl — public, type fonction (f)
  postgres = X | anon = X | authenticated = X | service_role = X
```

> **Toute fonction créée est exécutable par `anon` et `authenticated`** sans `REVOKE` explicite.

Sans les trois `REVOKE`, **un client pourrait appeler `_sell_refusal` directement** et écrire des refus arbitraires dans son registre — par exemple pour « blanchir » une vente en `refused`.

```sql
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM authenticated;
```

**Test de non-exécutabilité : `42501` attendu — T11.**

---

# 3. T13 — Compatibilité PostgREST

## 3.1 Une décision d'architecture qui supprime le risque

**Tu me demandes de tester le comportement de l'argument par défaut. Je propose mieux : ne plus en dépendre.**

### Le problème de l'approche « étendre la signature »

`DROP FUNCTION sell_items(jsonb,text)` puis `CREATE sell_items(jsonb,text,text DEFAULT NULL)` :

| Risque | Conséquence si PostgREST ne remplit pas `p_sale_id` |
|---|---|
| **Ancien appel** `{p_items, p_mode}` | **échec PGRST202** → **toutes les ventes cassent** |

**C'est le risque R1, et il est inutile.**

### La solution : une fonction à part, et un relais

```sql
-- Nouvelle fonction, nom distinct : aucune surcharge, aucune ambiguïté possible.
CREATE FUNCTION public.sell_items_idem(p_items jsonb, p_mode text, p_sale_id text)
  ...

-- L'ancienne signature reste, inchangée de nom et de comportement.
-- Elle relaie simplement, sans idempotence.
CREATE FUNCTION public.sell_items(p_items jsonb, p_mode text DEFAULT 'single')
  → RETURN public.sell_items_idem(p_items, p_mode, NULL);
```

| Bénéfice | |
|---|---|
| **Anciens appels** | `sell_items` existe toujours, 2 arguments → **aucun changement, aucun risque** |
| **Nouveaux appels** | `sell_items_idem` avec 3 arguments → **aucune surcharge du même nom** |
| **PostgREST** | deux fonctions aux **noms différents** → **jamais d'ambiguïté** |
| **T13** | **le mode d'échec disparaît** |

> **Ce choix élimine R1 au lieu de le mesurer.** C'est la meilleure réponse à ta demande : un risque qu'on ne court plus n'a pas besoin d'être testé.

## 3.2 Le protocole T13 — à exécuter quand même

**Même avec cette architecture, l'ancien appel doit être prouvé intact.** Protocole exact :

### Étape 1 — Inventaire des surcharges (SQL)

```sql
select p.oid::regprocedure::text as signature, pg_get_function_arguments(p.oid) as args
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('sell_items','sell_items_idem')
 order by 1;
```
**Attendu** : **2 lignes**, `sell_items(jsonb,text)` et `sell_items_idem(jsonb,text,text)`.

### Étape 2 — Ancien appel, SQL direct

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub','<uid>','role','authenticated')::text, true);
set local role authenticated;
select public.sell_items('[<id>]'::jsonb, 'single');    -- 2 arguments
rollback;
```
**Attendu** : `ok:true` · **pas** de `42883` (*function does not exist*).

### Étape 3 — Ancien appel, **via PostgREST** (le seul qui compte)

```http
POST https://mpihbxbyzbfwvoprbuph.supabase.co/rest/v1/rpc/sell_items
Authorization: Bearer <JWT joueur>
Content-Type: application/json

{ "p_items": ["<id>"], "p_mode": "single" }
```

| Réponse | Interprétation |
|---|---|
| `200` + `{ok:true,…}` | ✅ **compatible** |
| **`404` + `PGRST202`** | ❌ **fonction introuvable avec ces paramètres** — bloquant |
| `400` + `PGRST203` | ❌ ambiguïté de surcharge |

### Étape 4 — Nouvel appel, via PostgREST

```http
POST .../rest/v1/rpc/sell_items_idem
{ "p_items": ["<id>"], "p_mode": "single", "p_sale_id": "t13-1" }
```
**Attendu** : `200` + `ok:true`, puis une seconde fois → **réponse identique**, solde inchangé.

### Étape 5 — Absence d'ambiguïté

```http
POST .../rest/v1/rpc/sell_items_idem
{ "p_items": ["<id>"] }        ← paramètres manquants
```
**Attendu** : `404 PGRST202`, **pas** `PGRST203`.

## 3.3 Plan de compatibilité — si l'ancien appel échoue

| Scénario | Plan |
|---|---|
| **Étape 3 en `PGRST202`** | la fonction `sell_items` aurait été altérée → **appliquer `0015_down` immédiatement** ; la table est conservée, aucune donnée perdue |
| `PGRST203` (ambiguïté) | une surcharge parasite existe → `DROP` de la surcharge fautive, puis reprise |
| Étape 4 échoue | le client n'est **pas encore déployé** : aucun impact joueur ; corriger et recommencer |
| Étape 3 **et** 4 échouent | retour complet à l'état `0014` — **le jeu reste jouable** |

> **Avec l'architecture §3.1, l'étape 3 ne peut échouer que si `sell_items` a été mal redéfinie.** Le relais est trivial, donc le risque est quasi nul.

---

# 4. ACL FINALES

## 4.1 Ce qui est mesuré aujourd'hui

**✅ MESURÉ**

| Élément | Valeur réelle |
|---|---|
| Propriétaire des tables | **`postgres`** |
| `pg_default_acl` — relations, `public` | `postgres`, `anon`, `authenticated`, `service_role` = **`arwdDxtm`** |
| `pg_default_acl` — fonctions, `public` | `postgres`, `anon`, `authenticated`, `service_role` = **`X`** |
| `service_role` contourne RLS | **`rolbypassrls = true`** |
| `relforcerowsecurity` (`claim_ledger`, `heroes`, …) | **`false`** |
| ACL réelle `claim_ledger` | `postgres=arwdDxtm` · `anon=rxtm` · `authenticated=rxtm` · `service_role=arwdDxtm` |
| `authenticated` sur `claim_ledger` | SELECT ✅ · INSERT ❌ · UPDATE ❌ · DELETE ❌ · TRUNCATE ❌ |

## 4.2 ACL attendues après `0015`

### Table `sale_ledger`

| Rôle | SELECT | INSERT | UPDATE | DELETE | TRUNCATE |
|---|---|---|---|---|---|
| **`anon`** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **`authenticated`** | ⚠️ **5 colonnes seulement** | ❌ | ❌ | ❌ | ❌ |
| **`service_role`** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **`postgres`** (propriétaire) | ✅ | ✅ | ✅ | ✅ | ✅ |

**Colonnes lisibles par `authenticated`** : `user_id`, `sale_id`, `status`, `total_silver`, `total_shards`, `created_at`.

**Exclues** : `item_ids`, `result` — non nécessaires à la reprise, surface réduite.

**Et le `REVOKE ALL` préalable est obligatoire** : le `GRANT` de colonnes **s'ajoute** au droit de table hérité de `pg_default_acl` ; sans révocation, la restriction est nulle.

**Limite déclarée** : `postgres` conserve tous les droits — **structurel, non contournable**. `service_role` voit ses droits **retirés sur cette table**, mais reste un rôle d'infrastructure doté de `rolbypassrls`.

### Fonctions

| Fonction | `anon` | `authenticated` | `service_role` |
|---|---|---|---|
| `sell_items(jsonb,text)` | ❌ | ✅ **EXECUTE** | ✅ (défaut) |
| `sell_items_idem(jsonb,text,text)` | ❌ | ✅ **EXECUTE** | ✅ (défaut) |
| **`_sell_refusal(...)`** | ❌ | ❌ **révoqué** | ✅ (défaut) |

> **`_sell_refusal` doit être révoquée pour `anon` ET `authenticated`** — sinon le client forge des refus.

---

# 5. SQL COMPLET PROPOSÉ

## 5.1 `0015_sale_ledger.sql`

```sql
-- ============================================================================
-- S-GRAVARE — MIGRATION 0015 : REGISTRE DURABLE DES VENTES
--
-- Ferme quatre failles que 0014 ne couvrait pas :
--   1. aucune idempotence — deux appels = deux ventes ;
--   2. aucune reprise après fermeture ou perte de connexion ;
--   3. aucune trace d'audit ;
--   4. refus métier non mémorisés.
--
-- Aucune donnée de joueur touchée. Aucune table existante modifiée.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. La table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sale_ledger (
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- TEXT : le client dérive `opId:index`, impossible à caster en uuid.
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
  'Ecrite uniquement par sell_items_idem (SECURITY DEFINER). '
  'Conservee meme apres rollback de 0015 : les donnees de vente ne se suppriment pas.';

CREATE INDEX IF NOT EXISTS sale_ledger_created_idx
  ON public.sale_ledger (created_at);

-- ----------------------------------------------------------------------------
-- 2. RLS
-- ----------------------------------------------------------------------------
ALTER TABLE public.sale_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Ventes lisibles par leur proprietaire" ON public.sale_ledger;
CREATE POLICY "Ventes lisibles par leur proprietaire"
  ON public.sale_ledger FOR SELECT USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Privilèges
--
-- pg_default_acl accorde arwdDxtm a anon, authenticated ET service_role.
-- Un GRANT de colonnes s'AJOUTE au droit de table : REVOKE ALL d'abord,
-- sinon la restriction ne restreint rien.
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.sale_ledger FROM PUBLIC;
REVOKE ALL ON public.sale_ledger FROM anon;
REVOKE ALL ON public.sale_ledger FROM authenticated;
REVOKE ALL ON public.sale_ledger FROM service_role;

GRANT SELECT (user_id, sale_id, status, total_silver, total_shards, created_at)
  ON public.sale_ledger TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Enregistrement des refus — 4 refus métier, pas les erreurs techniques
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
    -- DO NOTHING : on ne veut pas lever d'exception sur un refus.
    -- Aucun crédit n'a eu lieu, donc rien à annuler.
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

-- CRITIQUE : par defaut une fonction de public est executable par anon et
-- authenticated. Sans ces REVOKE, le client forge des refus arbitraires.
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._sell_refusal(jsonb, text, text, jsonb) FROM authenticated;

-- ----------------------------------------------------------------------------
-- 5. sell_items_idem : la vente idempotente (nom distinct = zéro surcharge)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sell_items_idem(
  p_items   jsonb,
  p_mode    text,
  p_sale_id text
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
  -- Erreur d'authentification : NON memorisee. Aucun user_id sous lequel
  -- enregistrer, et ce n'est pas un refus metier.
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

  -- ===== Entrees invalides : NON memorisees =====
  -- Les memoriser bloquerait un appel corrige portant le meme sale_id.
  IF p_mode NOT IN ('single','bulk') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_MODE');
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_ITEMS');
  END IF;

  IF jsonb_array_length(p_items) > 200 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOO_MANY_ITEMS');
  END IF;

  -- ===== VERROU =====
  SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;

  -- Etat technique : NON memorise.
  IF v_save IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SAVE_NOT_FOUND');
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

  -- 0014 : DISTINCT, INCHANGE.
  SELECT array_agg(DISTINCT value) INTO v_ids
    FROM jsonb_array_elements_text(p_items) AS value;

  -- ===== A partir d'ici : refus METIER, tous memorises =====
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

  -- ===== C16 : INSERT SIMPLE, jamais DO NOTHING =====
  --
  -- DO NOTHING laisserait le credit et le retrait en place SANS trace.
  -- Un INSERT simple leve une exception et annule TOUTE la transaction :
  -- le pire cas est un echec propre, jamais un credit fantome.
  IF p_sale_id IS NOT NULL THEN
    INSERT INTO public.sale_ledger
      (user_id, sale_id, status, item_ids, total_silver, total_shards, result)
    VALUES (me, p_sale_id, 'done', v_ids, v_total, v_shards, v_result);
  END IF;

  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.sell_items_idem(jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items_idem(jsonb, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items_idem(jsonb, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. sell_items : relais inchange (aucune surcharge, aucun risque PostgREST)
--
-- Meme nom, meme signature qu'aujourd'hui. Les appels existants continuent
-- de fonctionner a l'identique : sans p_sale_id, donc sans idempotence.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sell_items(
  p_items jsonb,
  p_mode  text DEFAULT 'single'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  RETURN public.sell_items_idem(p_items, p_mode, NULL);
END;
$fn$;

REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sell_items(jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.sell_items(jsonb, text) TO authenticated;
```

## 5.2 `0015_down.sql`

```sql
-- ============================================================================
-- S-GRAVARE — ROLLBACK DE LA MIGRATION 0015
--
-- Restaure sell_items tel qu'il etait apres 0014 (DISTINCT, sans idempotence).
-- La table sale_ledger est CONSERVEE : les donnees de vente ne se suppriment pas.
--
-- ATTENTION : revenir en arriere exige aussi de revenir au client precedent.
-- Le client de 0015 appelle sell_items_idem, qui n'existera plus.
-- ============================================================================

-- L'ordre compte : la fonction d'enregistrement n'a plus d'appelant,
-- et sell_items ne doit plus relayer vers une fonction absente.
DROP FUNCTION IF EXISTS public.sell_items_idem(jsonb, text, text);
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
  'Registre des ventes. Conserve apres rollback de 0015 : aucune donnee de vente supprimee. '
  'Plus alimente tant que 0015 n''est pas reappliquee.';
```

---

# 6. LE MÉCANISME DE REPRISE LOCALE

## 6.1 Les structures

```ts
const PENDING_SALE_KEY = 'sgv_pending_sale_v1';

type LotState = 'pending' | 'sending' | 'applied' | 'refused' | 'unknown';

type PendingLot = {
  saleId: string;        // `${opId}:${index}` — STABLE, dérivé, jamais régénéré
  ids: string[];
  mode: 'single' | 'bulk';
  state: LotState;
  silverDelta: number;   // ADDITIONNÉ à l'application, pas une valeur absolue
  shardsDelta: number;
};

type PendingSale = { opId: string; lots: PendingLot[]; startedAt: number };
```

**Note** : `silverDelta` remplace `expectSilver`. On **additionne**, on ne compare plus.

## 6.2 La machine à états

| État | Sens | Au redémarrage |
|---|---|---|
| `pending` | pas envoyé | envoyer avec le même `saleId` |
| `sending` | RPC en vol | **consulter `sale_ledger`** |
| `applied` | appliqué (preuve dans la sauvegarde) | sauter |
| `refused` | refus métier mémorisé | sauter |
| `unknown` | irrésolu | **gel**, lots suivants non exécutés |

**L'état `applying` disparaît** : il n'a plus de raison d'être, puisque `appliedSaleIds` porte la preuve durable. C'est une **simplification** apportée par ta correction.

## 6.3 Écriture vérifiée

```ts
function writePendingSync(p: PendingSale) {
  const raw = JSON.stringify(p);
  localStorage.setItem(PENDING_SALE_KEY, raw);
  if (localStorage.getItem(PENDING_SALE_KEY) !== raw) {
    throw new Error('PENDING_SALE_NOT_PERSISTED');
  }
}
```

**Si l'écriture échoue, la vente n'est pas envoyée.**

## 6.4 Ordre d'application

```
1. writePendingSync(p)                        [synchrone, vérifié]
2. rpc sell_items_idem(ids, mode, saleId)
3. selon le résultat :
   ok        → applyOnce(lot)  →  solde + appliedSaleIds dans UNE écriture
   refused   → marquer refused, rien
   unreachable → marquer unknown, GEL
```

**`applyOnce` est idempotent par `appliedSaleIds`** — le rejouer ne fait rien, même sous `StrictMode`.

## 6.5 Réinitialisation et import

```ts
const handleResetSave = () => {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(PENDING_SALE_KEY);   // C6
  ...
};

// À l'import d'une sauvegarde cloud :
localStorage.removeItem(PENDING_SALE_KEY);     // C6 bis
```

**Et même sans cette purge**, `appliedSaleIds` appartenant à l'ancienne sauvegarde disparaît avec elle : la nouvelle n'a **aucun** identifiant appliqué. **Double sécurité.**

---

# 7. TESTS

## 7.1 ✅ MESURÉ — pendant cet audit

| # | Élément | Résultat |
|---|---|---|
| M1 | `pg_default_acl` relations `public` | `anon`, `authenticated`, `service_role` = **`arwdDxtm`** |
| M2 | `pg_default_acl` fonctions `public` | **`EXECUTE`** pour `anon`, `authenticated`, `service_role` |
| M3 | Propriétaire des tables | **`postgres`** |
| M4 | `service_role` et RLS | **`rolbypassrls = true`** |
| M5 | `relforcerowsecurity` | **`false`** |
| M6 | ACL réelle `claim_ledger` | `authenticated=rxtm` — `REVOKE` **efficaces** |
| M7 | `authenticated` sur `claim_ledger` | SELECT ✅ / INSERT ❌ / UPDATE ❌ / DELETE ❌ / TRUNCATE ❌ |
| M8 | Signature `sell_items` | `sell_items(jsonb,text)`, **1 surcharge**, `DISTINCT` actif |
| M9 | `anon` sur `sell_items` | **`EXECUTE = false`** |
| M10 | `upgradeLegacySave` préserve `...source` | **ligne 576** — un champ inconnu survit |
| M11 | `persistSaveToStorage` synchrone | `localStorage.setItem` direct |
| M12 | `StrictMode` actif | `main.tsx:11` |
| M13 | `callSellItems` confond refus et panne | `null` pour les 4 cas |
| M14 | Retrait par rareté | `:1421-1424` |

## 7.2 ⏳ À EXÉCUTER — 34 tests

### Serveur — idempotence et refus

| # | Test | Critère |
|---|---|---|
| **T1** | **Deux appels simultanés, même `sale_id`** | 1 crédit · 1 ligne · **aucune erreur** |
| T2 | Rejeu d'une vente réussie | `result` **identique**, solde inchangé |
| T3 | **Rejeu d'un refus métier** | refus identique, 0 crédit |
| T4 | `sale_id` réutilisé, objets différents | résultat initial, B et C **non vendus** |
| T5 | Nouveau `sale_id` après refus | **réussit** — le refus ne bloque rien |
| T6 | `sale_id` NULL | comportement d'aujourd'hui, **aucune ligne** |
| T7 | **Refus métier mémorisé (×4)** | `status='refused'`, `result` conforme |
| **T8** | **`BAD_MODE` / `NO_ITEMS` NON mémorisés** | **0 ligne** dans `sale_ledger` |
| **T9** | **Appel corrigé après `BAD_MODE`, même `sale_id`** | **réussit** |

### Serveur — sécurité

| # | Test | Critère |
|---|---|---|
| T10 | `authenticated` : SELECT / INSERT / UPDATE / DELETE | 1 ✅ · **3 × `42501`** |
| T11 | **`_sell_refusal` par `authenticated`** | **`42501`** |
| T12 | **`_sell_refusal` par `anon`** | **`42501`** |
| T13 | `anon` sur `sale_ledger` | **`42501`** partout |
| T14 | `select item_ids` / `result` par `authenticated` | **`42501`** |
| T15 | `service_role` en écriture sur `sale_ledger` | **`42501`** |

### PostgREST — T13 du rapport précédent

| # | Test | Critère |
|---|---|---|
| **T16** | **Ancien appel `{p_items,p_mode}` via HTTP** | **`200`** · pas `PGRST202` |
| T17 | Nouvel appel `{p_items,p_mode,p_sale_id}` via HTTP | `200` |
| T18 | Surcharges distinctes | **2 fonctions, 2 noms** |
| T19 | Paramètres manquants sur `sell_items_idem` | `PGRST202`, **pas** `PGRST203` |

### Client — fermeture et redémarrage

| # | Test | Critère |
|---|---|---|
| **T20** | **Gain de quête entre deux étapes** | **aucun effet** — la preuve est l'identifiant, pas le solde |
| **T21** | **Gain de combat entre deux étapes** | **aucun effet** |
| **T22** | **Perte de réponse réseau** | **0 crédit local** jusqu'à confirmation |
| T23 | Fermeture après écriture de la clé, avant RPC | rejeu même id, **1 crédit** |
| T24 | Fermeture après validation serveur | `appliedSaleIds` absent → **applique une fois** |
| T25 | Fermeture après application | `appliedSaleIds` présent → **saute** |
| **T26** | **Redémarrage, lots à statuts mixtes** | appliqués sautés · `sending` réconciliés · `unknown` gelés |
| T27 | Plusieurs lots, un en `unknown` | lots suivants **non exécutés** |
| **T28** | **Deux ventes simultanées** (deux onglets) | 2 `sale_id` distincts · **aucun recrédit croisé** |
| **T29** | **Changement de sauvegarde** (import cloud) | objets absents → **gel**, aucun crédit |
| **T30** | **Réinitialisation** | clé purgée · **aucun crédit sur la partie neuve** |
| **T31** | **Importation de sauvegarde** | clé purgée · `appliedSaleIds` de l'ancienne **disparaît** |
| T32 | Écriture `localStorage` impossible | **vente non envoyée** |

### Non-régression

| # | Test | Critère |
|---|---|---|
| T33 | **A1a** | **23/23** · soldes **13 609 · 256 · 247 · 148** |
| T34 | **`0014`** + `tsc` + `build` + `git diff` | `sold=1` sur triplon · 0 erreur · **0 ligne** A1a/combats |

## 7.3 ❓ NON VÉRIFIABLE

| # | Élément | Raison |
|---|---|---|
| N1 | `_sell_refusal` renvoie `42501` | la fonction n'existe pas |
| N2 | ACL de `sale_ledger` | la table n'existe pas |
| N3 | Comportement de `service_role` avec la clé réelle | la clé ne quitte pas le serveur |
| N4 | Latence réseau réelle | hors périmètre |
| N5 | Comportement multi-appareils réel | nécessite deux sessions navigateur |

---

# 8. RISQUES RÉSIDUELS

| # | Risque | Gravité | Mitigation |
|---|---|---|---|
| **R1** | **PostgREST et l'ancien appel** | 🟢 **très réduit** | **nom distinct, aucune surcharge** — `sell_items` garde sa signature ; T16 le prouve |
| R2 | `postgres` conserve tous les droits | 🟢 | structurel, assumé |
| R3 | Clé `service_role` compromise | 🟠 | `REVOKE ALL` réduit la surface ; **risque d'infrastructure** |
| R4 | `appliedSaleIds` corrompu ou réinitialisé | 🟢 | le registre serveur `done` **ne recrédite pas** si les objets sont absents → gel |
| **R5** | **`appliedSaleIds` grossit** | 🟢 | `.slice(-100)` |
| R6 | Ventes non tracées pendant un rollback | 🟢 | fenêtre courte, documentée |
| R7 | `sale_ledger` sans purge | 🟢 | index `created_at` prêt ; purge en `0016` |
| **R8** | **Le marqueur vit dans `save_json` — un conflit de sauvegarde pourrait l'écraser** | 🟠 | `resolveSaveConflict` conserve la sauvegarde la plus avancée ; un écrasement perd le marqueur mais **le registre serveur empêche le double crédit** (objets absents → gel) |

**R8 mérite d'être dit** : si une sauvegarde plus ancienne écrasait la locale, `appliedSaleIds` régresserait. **Le code ne recréditerait pas** — parce que les objets de la vente ne sont plus dans l'inventaire de cette sauvegarde → **gel**, pas de crédit.

---

# 9. ORDRE D'IMPLÉMENTATION

| Étape | Action | Tests | **Arrêt** |
|---|---|---|---|
| **1** | Créer `0015_sale_ledger.sql` + `_down` | — | |
| **2** | Appliquer `0015` | — | |
| **3** | **T16 — ancien appel via PostgREST** | T16-T19 | ✅ **BLOQUANT** |
| **4** | Tests serveur idempotence | T1-T9 | |
| **5** | Tests serveur sécurité | T10-T15 | ✅ **arrêt** |
| **6** | Client : `appliedSaleIds`, `C6`, `C15` | T30, T31, T32 | |
| **7** | Client : `C17` (contrat), `C18` (retrait par id) | T22, T23 | |
| **8** | Client : reprise | T24-T29 | ✅ **arrêt** |
| **9** | Non-régression | T33, T34 | ✅ **arrêt final** |

**Aucune étape de déploiement.** Il fera l'objet d'une autorisation distincte.

---

# 10. CE QUI CHANGE PAR RAPPORT À `d2c8a1a`

| Élément | `d2c8a1a` | **Aujourd'hui** |
|---|---|---|
| Preuve de reprise | comparaison de soldes | **`appliedSaleIds` durable** |
| `applying` | état intermédiaire | **supprimé** |
| Refus mémorisés | 9 sur 11 | **4 métier**, 5 techniques exclus |
| Signature | `sell_items` étendue à 3 args | **fonction séparée** `sell_items_idem` + relais |
| Risque PostgREST | 🟠 à mesurer | 🟢 **supprimé par construction** |
| Tests | 26 | **34** |

---

## Confirmations

| | |
|---|---|
| Nature | **audit, lecture seule** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée / appliquée | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Périmètre protégé | ✅ `0014`, `claim_ledger`, A1a, quêtes, combats, récompenses, soldes **intacts** |
| Arbre | ✅ HEAD `d2c8a1a` |

**Aucun des 34 tests de la section 7.2 n'a été exécuté.** Les 14 mesures de la section 7.1 **l'ont été**.

---

**J'attends ta validation explicite avant toute implémentation.**
