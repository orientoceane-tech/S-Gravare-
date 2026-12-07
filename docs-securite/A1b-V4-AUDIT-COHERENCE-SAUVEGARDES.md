# S-Gravare — Audit final de cohérence des sauvegardes (V4)

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `8fad448`
**Mode :** **lecture seule** — aucun fichier modifié, aucune migration, aucune écriture en base, aucun déploiement
**Référence :** `8fad448`

---

# VERDICT

> ## 🔴 **V4 NON PRÊT EN L'ÉTAT**
>
> **Deux défauts découverts pendant cet audit, dont un indépendant de V4 :**
>
> 1. **`syncHeroToCloud` écrit `heroes` en entier SANS aucun contrôle** (`supabaseCloud.ts:59-88`) — et **elle est encore appelée dans le jeu** (`App.tsx:938`). **Toute garde posée sur `pushCloudSave` est donc contournée** par ce chemin.
> 2. **`syncHeroToCloud` est appelée à l'intérieur d'un updater `setState`** (`App.tsx:773-943`), ligne **938**. Sous `StrictMode` — **actif** — l'updater est double-invoqué : **deux `upsert` par combat**.
>
> **Conséquence : la protection de `saveRev` que je proposais est inopérante tant que le point 1 n'est pas fermé.**

---

# 1. AUTORITÉ DE LA RÉVISION

## 1.1 Le constat central : deux chemins d'écriture, pas un

**Recherche des écritures client sur `heroes` :**

```bash
grep -rn "from('heroes')" src/ | grep -v select
```

| Fichier:ligne | Fonction | Contrôle d'ancienneté | Détail |
|---|---|---|---|
| `cloudSaveService.ts:187` | `pushCloudSave` | ❌ **aucun** | `upsert(..., { onConflict: 'user_id' })` |
| **`supabaseCloud.ts:66`** | **`syncHeroToCloud`** | ❌ **aucun** | `upsert(..., { onConflict: 'user_id' })` |

**Appelants de `syncHeroToCloud` :**

| Fichier:ligne | Contexte |
|---|---|
| `App.tsx:938` | **synchro silencieuse à chaque victoire de combat** |
| `CloudAccountModal.tsx:98` | action du panneau de compte |
| `CloudAccountModal.tsx:122` | action du panneau de compte |

> **`syncHeroToCloud` est vivante, elle écrit `save_json` en entier, et elle ignore toute garde.**

## 1.2 Et elle est appelée dans un updater

**`App.tsx:773`** ouvre `setState((prev) => {`. La ligne **938** s'y trouve :

```ts
      // Opportunistic silent cloud sync if logged in
      syncHeroToCloud(next, computeHeroStats(next)).catch(() => {});
      return next;                                    // ligne 940
    });                                               // ligne 941
```

| Fait | Conséquence |
|---|---|
| Appel **dans** l'updater | React peut **invoquer l'updater deux fois** en développement (`StrictMode`, `main.tsx:11`) |
| `syncHeroToCloud` est **async** | l'appel part **deux fois** |
| Effet | **deux `upsert` par victoire de combat**, deux écritures `heroes`, deux archivages |

**C'est un défaut réel, indépendant de `saveRev`** — mais il **aggrave** tout mécanisme de version posé dans `App.tsx`.

## 1.3 Ce que V4 doit faire — et dans quel ordre

| # | Mesure | Ferme |
|---|---|---|
| **M1** | **Supprimer `syncHeroToCloud`** et faire passer ses appelants par `pushCloudSave` | le contournement **total** |
| **M2** | Déplacer l'appel **hors** de l'updater (dans un `useEffect` sur `[state]`) | la double invocation |
| **M3** | `REVOKE UPDATE ON heroes FROM authenticated` | l'écriture directe par un client forgé |
| **M4** | `push_save(p_base_rev, p_save)` comparant `save_rev` | la révision falsifiée |
| **M5** | `GRANT EXECUTE ON push_save TO authenticated` seul | le seul chemin d'écriture |

> **L'ordre compte : M1 et M2 avant M3/M4.** Poser une garde en laissant un chemin non gardé ouvert ne protège rien.

## 1.4 Les cinq démonstrations demandées

| # | À démontrer | État actuel | **Après V4 complet** |
|---|---|---|---|
| 1 | Le serveur est **seul** à incrémenter | ❌ **faux** — le client envoie `save_json` entier | ✅ `push_save` ignore toute valeur client, incrémente `save_rev` |
| 2 | Une révision **ancienne** est rejetée | ❌ **faux** — aucun contrôle | ✅ `p_base_rev <> save_rev` ⇒ **refus** |
| 3 | Une révision **identique** n'écrase pas une sauvegarde différente | ❌ **faux** | ✅ refus, sauf si `p_save = save_json` (idempotent) |
| 4 | Les conflits entre appareils sont **détectés** | ❌ **faux** — `resolveSaveConflict` compare un **score**, pas une version | ✅ `save_rev` divergent ⇒ **conflit explicite** |
| 5 | Aucune vente confirmée n'est **annulée** | ❌ **faux** — `syncHeroToCloud` y parvient | ✅ impossible : `save_json` n'est plus écrivable par le client |

## 1.5 Le schéma de `push_save`

```sql
-- PROPOSITION — non créée
ALTER TABLE public.heroes
  ADD COLUMN IF NOT EXISTS save_rev bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.push_save(
  p_base_rev bigint,
  p_save     jsonb,
  p_hero     jsonb          -- colonnes publiques : nom, clan, niveau, stats…
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  me      uuid := auth.uid();
  v_rev   bigint;
  v_cur   jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  SELECT save_rev, save_json INTO v_rev, v_cur
    FROM public.heroes WHERE user_id = me FOR UPDATE;

  IF v_rev IS NULL THEN
    -- Première sauvegarde : insertion.
    INSERT INTO public.heroes (user_id, save_json, save_rev, updated_at)
    VALUES (me, p_save, 0, now());
    RETURN jsonb_build_object('ok', true, 'save_rev', 0);
  END IF;

  -- Idempotence : même révision ET même contenu -> rien à faire.
  IF p_base_rev = v_rev AND p_save = v_cur THEN
    RETURN jsonb_build_object('ok', true, 'save_rev', v_rev);
  END IF;

  -- Toute autre divergence est un conflit : le client doit relire.
  IF p_base_rev <> v_rev THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'STALE_SAVE',
      'save_rev', v_rev          -- le client adopte cette révision
    );
  END IF;

  -- Le client a fourni une révision valide : le SERVEUR incrémente.
  UPDATE public.heroes
     SET save_json = p_save,
         save_rev  = v_rev + 1,
         updated_at = now()
   WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'save_rev', v_rev + 1);
END;
$fn$;

REVOKE ALL ON FUNCTION public.push_save(bigint, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.push_save(bigint, jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.push_save(bigint, jsonb, jsonb) TO authenticated;

-- LA mesure qui rend tout le reste effectif :
REVOKE INSERT, UPDATE, DELETE ON public.heroes FROM anon, authenticated;
```

> **Sans le `REVOKE` final, `push_save` n'est qu'une voie parmi d'autres.** Avec lui, c'est **la seule**.

## 1.6 La vente et la révision — interaction

`sell_items_idem` écrit `save_json` en `SECURITY DEFINER` (propriétaire `postgres`). **Il n'est pas concerné par le `REVOKE`.**

**Mais il doit incrémenter `save_rev`**, sinon le client croirait sa sauvegarde à jour alors que le serveur a changé l'inventaire :

```sql
UPDATE public.heroes
   SET save_json = jsonb_set(save_json, '{inventory}', v_kept, true),
       save_rev  = coalesce(save_rev, 0) + 1,     -- ← ajout
       updated_at = now()
 WHERE user_id = me;
```

**Effet** : après une vente, la révision serveur avance. Le client qui tenterait `push_save` avec l'ancienne révision reçoit **`STALE_SAVE`** et **adopte** l'inventaire sans l'objet vendu.

> **C'est ce qui empêche une synchronisation ancienne d'annuler une vente.**

---

# 2. DEUX APPAREILS SIMULTANÉS

## 2.1 La stratégie de résolution

Avec `push_save`, la règle est **une seule** :

> **La révision serveur est l'autorité. Le client doit fournir la révision qu'il a lue. Sinon, il relit.**

| Situation | `p_base_rev` vs `save_rev` | Résultat |
|---|---|---|
| Client à jour | égales | ✅ écriture, `save_rev + 1` |
| Client en retard | inférieure | ❌ **`STALE_SAVE`** → **adoption** du serveur |
| Client en avance (impossible) | supérieure | ❌ `STALE_SAVE` — signe de falsification |
| Contenu identique | égales | ✅ idempotent, `save_rev` inchangée |

## 2.2 Les six scénarios

### S1 — A vend un objet

`save_rev` : serveur `N` → `N+1` (par `sell_items_idem`). `save_json` : objet retiré, argent crédité.

### S2 — B termine un combat

`save_rev` sur B : `N` (B n'a pas vu la vente de A). B termine son combat, son `save_rev` reste `N`, son contenu diffère (mais **le serveur ne le sait pas encore**).

### S3 — Les deux synchronisent simultanément

```
A : push_save(p_base_rev = N, save_A)   →  save_rev = N+1, contenu = save_A
B : push_save(p_base_rev = N, save_B)   →  save_rev vaut maintenant N+1
                                        →  N <> N+1  ⇒  STALE_SAVE
```

| Appareil | Résultat |
|---|---|
| **A** | ✅ écriture acceptée |
| **B** | ❌ `STALE_SAVE`, reçoit `save_rev = N+1` et **le contenu serveur** |

### ⚠️ La perte que je dois nommer

> **B perd son gain de combat.** Il reçoit la sauvegarde de A, qui ne contient pas la récompense du combat de B.

**Ce n'est pas une perte silencieuse** : l'interface doit afficher « ☁️ Une progression plus récente existe sur un autre appareil ». **Mais c'est une perte de progression.**

**Et c'est précisément ce que ta contrainte interdit** : *« aucune perte de progression »*.

### 2.3 La correction nécessaire — fusion, pas écrasement

**Un simple `STALE_SAVE` ne suffit pas.** Il faut **réappliquer le delta local** sur la sauvegarde adoptée.

| Élément | Fusionnable ? |
|---|---|
| Récompense de combat (`xp`, `silver`, butin) | ✅ **additif** |
| Objets obtenus | ✅ **union par identifiant** |
| `appliedSaleIds` | ✅ **union** — un `saleId` appliqué reste appliqué |
| Étape franchie | ✅ **maximum** |
| Objet **vendu** | ❌ **ne doit pas revenir** — voir ci-dessous |
| Points d'énergie dépensés | ⚠️ **non trivial** |

**Règle de fusion proposée :**

```ts
function mergeStale(local: GameSaveState, remote: GameSaveState): GameSaveState {
  return {
    ...remote,                                     // le serveur fait foi
    silver: Math.max(local.silver, remote.silver),
    soulShards: Math.max(local.soulShards, remote.soulShards),
    xp: Math.max(local.xp, remote.xp),
    // Union des identifiants déjà appliqués : jamais de régression.
    appliedSaleIds: [...new Set([...(remote.appliedSaleIds ?? []), ...(local.appliedSaleIds ?? [])])],
    // Aucun objet vendu ne revient : ce qui est absent du serveur reste absent.
    inventory: remote.inventory,
  };
}
```

**Puis** : re-pousser avec `p_base_rev = save_rev` **fraîchement relue**.

> **Aucun objet vendu ne peut revenir** : `inventory` est pris **du serveur**, jamais de l'union.

**Attention** : `Math.max` sur `silver` **double-compterait** si le serveur avait déjà crédité le combat. **Ce n'est pas une garantie, c'est une mitigation** — et je le déclare (§5, R18).

### S4 — A se déconnecte avant la confirmation

| Élément | État |
|---|---|
| `sell_items_idem` | transaction validée **côté serveur** — la vente existe |
| A ne reçoit pas la réponse | `sending` dans la clé de reprise |
| `save_rev` serveur | **avancée** |
| Au retour de A | registre `done` → applique **une fois** (`appliedSaleIds`) |

**Couvert** — c'est le cas T24/T25 d'A1b.

### S5 — B possède une sauvegarde plus ancienne

`p_base_rev` de B < `save_rev` serveur → **`STALE_SAVE`** → **adoption**.

> **Vente préservée.** C'était l'objectif de C20, et il est atteint **à condition que S1-S3 soient traités**.

### S6 — Les deux vendent simultanément des objets différents

| Élément | Résultat |
|---|---|
| Deux `sale_id` distincts | **2 lignes** `sale_ledger` |
| `sell_items_idem` | `FOR UPDATE` **sérialise** |
| Crédits | **2 crédits légitimes** |
| `save_rev` | `N → N+1 → N+2` |
| Conflit ? | **non** — les opérations sont **indépendantes** |

**Aucun problème.** Les ventes ne passent pas par `push_save` : elles modifient `save_json` **côté serveur**.

## 2.4 Le défaut structurel que révèle S3

> **`push_save` protège l'écrasement, mais il ne fusionne pas.**
>
> **Or ta contrainte est « aucune perte de progression », pas « aucun écrasement ».**

**V4 doit donc inclure une fusion**, sinon il déplace le problème (perte silencieuse → perte signalée mais toujours perte).

---

# 3. RESET ET IMPORT

## 3.1 Le problème posé

> *« Une ancienne sauvegarde ne doit jamais ressusciter un objet vendu sans contrôle. »*

## 3.2 Les cinq cas

| # | Cas | Mécanisme actuel | **Après V4** |
|---|---|---|---|
| **1** | **Réinitialisation locale** | purge `STORAGE_KEY`, `setState(blank)` | nouvelle sauvegarde, `save_rev` **relue** au serveur, `p_base_rev` correcte |
| **2** | **Réinitialisation avec cloud** | idem + le prochain push écrase le cloud | `push_save` avec `p_base_rev` **fraîche** ⇒ acceptée, `save_rev + 1` |
| **3** | **Import d'une sauvegarde ancienne** | `importSave` adopte **intégralement** le snapshot | ⚠️ **voir ci-dessous** |
| **4** | **Import d'un autre appareil** | idem | ⚠️ **voir ci-dessous** |
| **5** | **Restauration d'un snapshot serveur** | `save_snapshots` (10 versions) | ⚠️ **voir ci-dessous** |

## 3.3 Le défaut majeur : `importSave` restaure un `save_json` **ancien**

**`save_snapshots` archive `OLD.save_json`** (`0003:135`) à **chaque** écriture de `heroes`. **La vente est donc archivée** — et un snapshot **antérieur** contient encore l'objet.

```sql
INSERT INTO public.save_snapshots (user_id, save_json, hero_level, reason)
VALUES (OLD.user_id, OLD.save_json, OLD.level, 'autosave');
```

> **Restaurer un snapshot d'avant la vente ressuscite l'objet — et un client forgé n'a même pas besoin d'archive : il peut renvoyer un `save_json` qu'il a gardé.**

## 3.4 La réponse : un **journal de ventes** opposable à toute restauration

**`sale_ledger` contient déjà tout ce qu'il faut** : `item_ids`, `status = 'done'`, `created_at`.

**Contrôle avant toute adoption d'une sauvegarde** (import, snapshot, `STALE_SAVE`) :

```ts
async function purgeSoldItems(candidate: GameSaveState): Promise<GameSaveState> {
  // Tous les saleId déjà appliqués par CE compte, lus du registre serveur.
  const soldIds = await fetchSoldItemIds();   // select item_ids from sale_ledger
                                              // where user_id = me and status = 'done'
  const sold = new Set(soldIds);

  return {
    ...candidate,
    // Un objet vendu ne revient JAMAIS, d'où qu'il vienne.
    inventory: (candidate.inventory ?? []).filter((i) => !sold.has(i.id)),
  };
}
```

**Appliqué à :**

| Chemin | Contrôle |
|---|---|
| `importSave` (snapshot) | ✅ `purgeSoldItems` avant adoption |
| `onApplyCloudSave` (`STALE_SAVE`) | ✅ idem |
| restauration de snapshot | ✅ idem |

> **C'est la réponse directe à ta phrase : « une ancienne sauvegarde ne doit jamais ressusciter un objet vendu sans contrôle ». Le contrôle existe — il est dans `sale_ledger`.**

**Coût** : **une lecture** `sale_ledger` au moment de l'adoption. Négligeable — l'adoption est rare.

**Limite** : `sale_ledger` ne couvre que les ventes **postérieures à `0015`**. Les objets vendus avant n'y sont pas. **Déclaré (R19).**

## 3.5 Réinitialisation — deux précautions

| # | Précaution | Raison |
|---|---|---|
| 1 | `p_base_rev` **relue juste avant** le push | éviter un `STALE_SAVE` inutile |
| 2 | purge de `PENDING_SALE_KEY` | C6 — pas de crédit sur une partie neuve |

**Et le point non évident** : une réinitialisation **ne doit pas** se voir opposer un `STALE_SAVE` en boucle. Elle relit `save_rev` **puis** pousse. C'est une adoption volontaire, **pas un conflit**.

---

# 4. C19 — LES TROIS NIVEAUX

## 4.1 Ce que chaque niveau garantit

| Niveau | Mécanisme | **Garantit** | **Ne garantit pas** |
|---|---|---|---|
| **1. Écriture locale** | `localStorage.setItem` | l'ordre des opérations | **que l'écriture ait abouti** |
| **2. Relecture locale** | comparaison octet à octet | **l'écriture a abouti sur cet appareil** | la durabilité au-delà de la session |
| **3. Confirmation cloud** | `push_save` rend `save_rev` | **le serveur détient cette sauvegarde** | que le client l'ait relue |

## 4.2 Ce que « appliqué » peut vouloir dire — et le choix

| Niveau de confirmation exigé | Coût | Risque |
|---|---|---|
| Local (niveaux 1+2) | **0 réseau** | rechargement depuis un autre appareil → vente non vue |
| **Local + cloud (1+2+3)** | 1 requête | **mais le serveur a déjà la vente via `sell_items`** |

> **La vente est déjà confirmée côté serveur par `sell_items_idem`, qui a écrit `sale_ledger` en `done`.** Exiger une confirmation cloud **supplémentaire** n'ajoute pas de sécurité : le registre est la vérité.

**Décision : « appliqué » = niveaux 1 + 2.** Le niveau 3 sert à **propager**, pas à **confirmer**.

## 4.3 Les états de reprise, pour chaque étape

| # | Fermeture pendant… | Clé `pending` | `save` local | Au redémarrage |
|---|---|---|---|---|
| 1 | écriture de la clé | absente | ancien | vente inexistante |
| 2 | RPC en vol | `sending` | ancien | registre → `done` → applique |
| 3 | **`persistVerified`** | `sending` | **ancien ou nouveau, jamais partiel** | cf. 4 ou 5 |
| 4 | **après `persistVerified` ok, avant `mark`** | `sending` | **nouveau, avec `appliedSaleIds`** | **saute** |
| 5 | **avant `persistVerified`** | `sending` | **ancien, sans `appliedSaleIds`** | **applique** |
| 6 | après `mark` | `applied` | nouveau | saute |
| 7 | **pendant `push_save`** | `applied` | nouveau | `save_rev` local **<** serveur ⇒ `STALE_SAVE` ⇒ adoption + **purge des vendus** |

**Les cas 4 et 5 sont les seuls ambigus** — et `appliedSaleIds`, écrit **dans la même opération** que le crédit, les distingue **sans ambiguïté**.

---

# 5. RISQUES RÉSIDUELS

| # | Risque | Gravité | Couvert par |
|---|---|---|---|
| **R11** | `syncHeroToCloud` écrit sans contrôle | 🔴 | **V4 M1** |
| **R12** | `syncHeroToCloud` dans un updater → double `upsert` | 🟠 | **V4 M2** |
| **R17** | `push_save` **sans fusion** → perte du gain de combat de B | 🔴 | **V4 fusion (§2.3)** |
| **R18** | `Math.max` sur `silver` peut **double-compter** | 🟠 | **mitigation, pas garantie** |
| **R19** | `sale_ledger` ne couvre pas les ventes **antérieures à `0015`** | 🟠 | déclaré |
| **R20** | Un snapshot **antérieur à `0015`** peut ressusciter un objet vendu avant | 🟠 | idem R19 |
| R13 | `save_rev` identique | 🟢 | `push_save` idempotent |
| R14 | Test `canPersistRoughly` approximatif | 🟢 | gel |
| R15 | `archive_hero_save` ne discrimine pas l'origine | 🟢 | sans conséquence |
| R21 | Réinitialisation opposée à un `STALE_SAVE` en boucle | 🟢 | relecture avant push |

---

# 6. MATRICE DES TESTS

## 6.1 Existants — 41, **non exécutés**

T1-T35 (serveur, client, A1b) · T36-T44 (C19, `saveRev`, forge).

## 6.2 Nouveaux — 14 tests (55 au total)

### Autorité de la révision

| # | Préconditions | Opérations | Attendu | **Preuve observable** |
|---|---|---|---|---|
| **T45** | `save_rev = 5` | `push_save(5, X)` | `ok`, `save_rev = 6` | `select save_rev from heroes` |
| **T46** | `save_rev = 6` | `push_save(5, X)` | **`STALE_SAVE`**, `save_rev = 6` | `save_json` **inchangé** |
| **T47** | `save_rev = 6` | `push_save(6, même contenu)` | `ok`, **`save_rev = 6`** (idempotent) | pas d'archivage (`save_json` identique) |
| **T48** | `save_rev = 6` | `push_save(7, X)` | **`STALE_SAVE`** | révision supérieure refusée |
| **T49** | `authenticated` | `PATCH /heroes {save_json}` | **`42501`** | `REVOKE` effectif |
| **T50** | `authenticated` | `INSERT INTO heroes` | **`42501`** | idem |
| **T51** | vente confirmée | `syncHeroToCloud` supprimée → `push_save(old)` | **`STALE_SAVE`** | `inventory` **sans** l'objet |

### Concurrence

| # | Préconditions | Opérations | Attendu | **Preuve** |
|---|---|---|---|---|
| **T52** | `save_rev = N` | A `push_save(N, A)` puis B `push_save(N, B)` | A accepté · **B `STALE_SAVE`** | `save_json` = A |
| **T53** | B reçoit `STALE_SAVE` | fusion locale puis re-push | `ok`, `save_rev = N+2` | gains de A **et** de B présents |
| **T54** | A et B vendent des objets **différents** simultanément | 2 `sell_items_idem` | **2 crédits**, `save_rev + 2` | 2 lignes `sale_ledger` |

### Reset et import

| # | Préconditions | Opérations | Attendu | **Preuve** |
|---|---|---|---|---|
| **T55** | objet vendu (`sale_ledger` `done`) | import d'un snapshot **antérieur** | objet **absent** après import | `inventory` **ne contient pas** l'id |
| **T56** | idem | `STALE_SAVE` → adoption du serveur | objet absent | idem |
| **T57** | idem | réinitialisation + `push_save` | acceptée, `save_rev + 1`, **aucun crédit** | `silver` = valeur neuve |
| **T58** | `PENDING_SALE_KEY` présente | réinitialisation | clé purgée | `localStorage.getItem` → `null` |

## 6.3 Déclaration

> **Aucun de ces 55 tests n'a été exécuté.** `push_save`, `save_rev` et `sale_ledger` **n'existent pas**. Tout résultat ci-dessus est une **prédiction**.

---

# 7. CE QUI CHANGE — CE QUE CET AUDIT CHANGE

| Élément | `8fad448` | **Aujourd'hui** |
|---|---|---|
| Chemins d'écriture de `heroes` | 1 supposé | **2 réels** — `syncHeroToCloud` ignorée |
| `syncHeroToCloud` | non examinée | **🔴 sans garde ET appelée dans un updater** |
| Conflit entre appareils | `STALE_SAVE` suffisant | **🔴 insuffisant — fusion nécessaire** |
| Import de snapshot | non traité | **🔴 ressuscite les objets vendus** — `purgeSoldItems` |
| « Appliqué » | ambigu | **défini : niveaux 1+2** |
| Tests | 41 | **55** |

---

# 8. CONCLUSION

> ## 🔴 **NON VALIDABLE — V4 doit être corrigé avant implémentation**

**Trois conditions bloquantes :**

**1. M1 — supprimer `syncHeroToCloud`** (`supabaseCloud.ts:59-88`, appelée en `App.tsx:938`). **Toute garde posée ailleurs est contournée par ce chemin.** Sans cela, `save_rev` est décoratif.

**2. M2 — sortir l'appel de l'updater** (`App.tsx:773-941`). Sous `StrictMode`, **deux `upsert` par combat**.

**3. Fusion sur `STALE_SAVE`.** Sans fusion, la résolution **perd le gain de combat de l'appareil en retard** — ce que ta contrainte « aucune perte de progression » interdit. **Le `Math.max` proposé est une mitigation, pas une garantie (R18).**

**Ce qui est solide :**

| Élément | Verdict |
|---|---|
| `push_save` avec `p_base_rev` | ✅ **architecture correcte** |
| `REVOKE UPDATE ON heroes` | ✅ **la mesure qui rend tout effectif** |
| `purgeSoldItems` sur import | ✅ **réponse directe à ta contrainte** |
| C19 niveaux 1+2 | ✅ **suffisant** — le registre fait foi |
| Ventes simultanées (S6) | ✅ **sans conflit** |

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
| `0015` et V4 | ✅ **non implémentés** |
| Arbre | ✅ HEAD `8fad448` |

**Aucun des 55 tests n'a été exécuté.** Les constats des §1, §2, §3 sont **mesurés** ; le reste est **conception**.

---

**J'attends ton autorisation explicite avant toute implémentation.**
