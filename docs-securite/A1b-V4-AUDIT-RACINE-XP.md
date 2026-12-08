# Audit ciblé — racine du bug de progression XP

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `b643629`
**Mode :** **LECTURE SEULE ABSOLUE** — aucun fichier modifié, aucune migration créée, aucune écriture en base, aucun déploiement
**Project ref :** `mpihbxbyzbfwvoprbuph` (PostgreSQL 17)

---

# SYNTHÈSE

> ## La racine n'est pas une mauvaise formule. C'est un **référentiel vide** qui fait autorité.
>
> **`hero_xp` est conçue comme le référentiel d'autorité de l'XP. Elle n'a jamais été alimentée, parce que `claim_combat_reward` n'a jamais été appelée. `save_json` a donc rempli ce rôle par accident.**
>
> **Brancher la fonction aujourd'hui fait passer le joueur du niveau 9 au niveau 4.**

**Trois référentiels coexistent pour la même donnée :**

| Référentiel | Valeur mesurée | Qui l'écrit | Qui fait autorité |
|---|---|---|---|
| **`hero_xp`** | **absent** (0 ligne) | `claim_combat_reward` — **jamais appelée** | **c'est lui qui DEVRAIT** |
| **`save_json`** (`xp`, `level`) | 146 / **9** | **le client** | **c'est lui qui le fait** |
| **`heroes.level`** (colonne) | **9** | **le client** (`level: state.level`) | affichage / `hero_public` |

---

# 1. LA RACINE EXACTE

## 1.1 La mesure

```sql
select h.user_id, h.level, (h.save_json->>'level')::int as sj_level,
       (h.save_json->>'xp')::int as sj_xp, x.xp, x.level
  from public.heroes h left join public.hero_xp x on x.user_id = h.user_id;
```

| `heroes.level` | `save_json.level` | `save_json.xp` | **`hero_xp`** |
|---|---|---|---|
| **9** | **9** | **146** | **❌ AUCUNE LIGNE** |

## 1.2 La chaîne causale

```
1. 0009 crée hero_xp et claim_combat_reward        → table vide
2. claim_combat_reward n'est JAMAIS appelée        → grep → 0 appelant
3. Les combats créditent l'XP LOCALEMENT           → App.tsx:827, applyXpGain
4. syncHeroToCloud pousse save_json ENTIER         → l'XP locale survit
5. save_json devient l'autorité DE FAIT            → par accident
6. hero_xp reste vide                              → l'autorité DE DROIT n'a rien
7. claim_combat_reward suppose hero_xp à jour      → 0009:737
8. → brancher = repartir de (0, 1) et écraser      → RÉGRESSION
```

## 1.3 La ligne exacte du défaut

```sql
-- 0009_server_ledger.sql:730-737
INSERT INTO public.hero_xp (user_id, xp, level)
VALUES (me, 0, 1)                       -- ← initialise à ZÉRO, sans lire save_json
ON CONFLICT (user_id) DO NOTHING;

SELECT * INTO v_xp_row FROM public.hero_xp WHERE user_id = me FOR UPDATE;

v_pool := v_xp_row.xp + v_xp;           -- ← 737 : part de 0, ignore les 146 XP
```

```sql
-- 0009_server_ledger.sql:757-763 — l'écrasement
UPDATE public.heroes
   SET save_json = jsonb_set(
         jsonb_set(save_json, '{xp}',    to_jsonb(v_pool), true),
                        '{level}', to_jsonb(v_lvl),  true),
```

> **`to_jsonb(v_pool)` écrit une valeur ABSOLUE. `save_json.xp = 146` devient `v_pool`.**

## 1.4 Pourquoi `claim_combat_reward` utilise `hero_xp` sans reprendre `save_json`

**Parce que son auteur supposait que `hero_xp` était déjà alimentée.** Le commentaire de `0009:816` le dit :

```
--   joueur écrivant hero_xp ................ 42501 permission denied   OK
--   claim_ledger : 0 · player_reserves : 0 · hero_xp : 0 (nettoyés)
```

**Le test prévoyait `hero_xp : 0` après nettoyage — un état vide était considéré comme normal.** La migration a été écrite pour **V2**, avec la mention explicite (`0009:287`) :

```
--    Toutes renvoient un JSON {ok, ...}. Aucune ne fait confiance au client
--    pour un montant. Aucune n'est encore appelée en V2.
```

> **Le branchement n'a jamais eu lieu. `hero_xp` est restée vide depuis `0009`.**

## 1.5 Les autres fonctions reproduisent-elles ce défaut ? — **NON**

| Fonction | Lit `save_json` ? | Écrit | Reprend l'existant ? |
|---|---|---|---|
| **`sell_items`** | ✅ `SELECT save_json … FOR UPDATE` (`0014:329`) | `{inventory}` | ✅ **oui — lit puis modifie** |
| **`claim_quest_reward`** | ✅ `SELECT save_json … FOR UPDATE` (`0011:517`) | `{quests}` | ✅ **oui** |
| **`claim_moral_reward`** | ✅ `SELECT save_json … FOR UPDATE` (`0012:628`) | `{decidedBossShards}` | ✅ **oui** |
| **`claim_combat_reward`** | ❌ **jamais** | `{xp}`, `{level}` | ❌ **NON** |

> **`claim_combat_reward` est la SEULE fonction qui écrase sans lire.** C'est aussi la seule dont l'écriture est **absolue** (`to_jsonb(v_pool)`) au lieu d'être **dérivée de l'existant**.

## 1.6 Le fait qui aggrave : `save_json` est écrasé en entier par le client

**`supabaseCloud.ts:81`** et **`cloudSaveService.ts:187`** envoient `save_json` **complet**. Donc :

- l'écriture serveur de `{xp}` (`757`) est **immédiatement défaite** par la synchro suivante ;
- **`hero_xp` et `save_json` divergent à chaque combat.**

---

# 2. TOUTES LES FONCTIONS SERVEUR CONCERNÉES

## 2.1 Tableau récapitulatif

| Fonction | Tables **lues** | Tables **modifiées** | Idempotence |
|---|---|---|---|
| **`claim_combat_reward`** | `campaign_stages`, `hero_xp`, `heroes` | **`claim_ledger`**, `player_resources`, **`hero_xp`**, `heroes` | ✅ `claim_ledger` |
| **`claim_quest_reward`** | `quest_catalog`, `quest_progress`(†), `heroes` | **`claim_ledger`**, `player_resources`, `crystal_wallets`, `heroes` | ✅ `claim_ledger` |
| **`claim_moral_reward`** | `campaign_stages`, `heroes` | **`claim_ledger`**, `player_resources`, `heroes` | ✅ `claim_ledger` |
| **`sell_items`** | `heroes` | **`heroes`**, `player_resources` | ❌ **aucune** |
| **`harvest_reserve`** | `player_reserves` | `player_reserves`, `player_resources` | ❌ aucune |

**Note** : `harvest_reserve` **n'écrit pas** `heroes` (vérifié par `grep`).

## 2.2 L'ordre des verrous — **défaut de concurrence**

| Fonction | Ordre mesuré | Ligne |
|---|---|---|
| **`sell_items`** | **1. `heroes` FOR UPDATE** → 2. `player_resources` (INSERT) | `0014:329` puis `385` |
| **`claim_quest_reward`** | 1. `claim_ledger` → **2. `heroes` FOR UPDATE** → 3. `player_resources` | `517` puis `536` |
| **`claim_moral_reward`** | 1. `claim_ledger` → **2. `heroes` FOR UPDATE** | `628` |
| **`claim_combat_reward`** | 1. `claim_ledger` → **2. `player_resources`** → 3. **`hero_xp` FOR UPDATE** → 4. **`heroes` (UPDATE)** | `712`, `724`, `734`, `757` |

> ⚠️ **`sell_items` prend `heroes` EN PREMIER. `claim_combat_reward` prend `heroes` EN DERNIER.**
>
> **Deux transactions concurrentes peuvent se bloquer mutuellement.**

### Le scénario de deadlock

```
T1 (sell_items)              T2 (claim_combat_reward)
─────────────────────────    ──────────────────────────────
LOCK heroes         ←────    (attend player_resources)
LOCK player_resources ←────  LOCK player_resources (tenu)
  ⏳ attend T2                 LOCK hero_xp
                             ⏳ attend heroes (tenu par T1)
```

**PostgreSQL détecte et tue l'une des deux** (`deadlock detected`). **L'opération échoue — pour l'utilisateur : « erreur inconnue ».**

| Risque | Probabilité | Effet |
|---|---|---|
| **Deadlock** `sell_items` ⟷ `claim_combat_reward` | faible (même joueur, deux appareils, simultané) | **une opération échoue** |
| **`ALREADY_CLAIMED` après perte de réponse** | moyenne | le joueur **croit** avoir échoué, mais a été payé |

**C'est le scénario exact que tu as demandé de préserver (« vente A + victoire B simultanées »).** Il **peut** fonctionner, mais **l'ordre des verrous n'est pas normalisé.**

## 2.3 Les risques par fonction

| Fonction | Double attribution | Perte de progression | Écrasement |
|---|---|---|---|
| **`claim_combat_reward`** | ✅ protégé (`claim_ledger`) | 🔴 **OUI — `hero_xp` vide** | 🔴 **`save_json` absolu** |
| **`claim_quest_reward`** | ✅ protégé | 🟢 non (lit puis modifie) | 🟢 limité à `{quests}` |
| **`claim_moral_reward`** | ✅ protégé | 🟢 non | 🟢 limité |
| **`sell_items`** | ❌ **aucune idempotence** (avant `0015`) | 🟢 non | 🟢 limité à `{inventory}` |
| **`harvest_reserve`** | 🟢 `FOR UPDATE` sur `player_reserves` | 🟢 non | — |

---

# 3. L'EXAMEN DU CLIENT

## 3.1 Les appels aux fonctions serveur

| Fonction serveur | Appelée par le client ? |
|---|---|
| `sell_items` | ✅ `App.tsx:1340` (`callSellItems`) |
| `claim_quest_reward` | ✅ A1a |
| `claim_moral_reward` | ✅ A1a |
| `claim_combat_reward` | ❌ **AUCUN appelant** |
| `harvest_reserve` | ⚠️ non branchée |

## 3.2 Les écritures directes dans `heroes`

| Chemin | Fichier:ligne | Colonnes écrites |
|---|---|---|
| **`syncHeroToCloud`** | `supabaseCloud.ts:66-88` | **`level: state.level`**, `hero_name`, `clan_tag`, `lineage`, `class_id`, `gender`, `honor`, `power`, `atk`, `max_hp`, `def`, `crit`, **`save_json: state`** |
| **`pushCloudSave`** | `cloudSaveService.ts:187` | **idem, `level: save.level`** |

> **`heroes.level` et `heroes.save_json.level` sont écrits par le CLIENT.** Aucune migration ne les écrit.

## 3.3 Le client peut-il écraser une progression serveur correcte ? — **OUI**

### Le calcul d'XP du client est identique au serveur

```ts
// src/engine/progression.ts:82-88
export function xpForNextLevel(level: number): number {
  if (level >= MAX_HERO_LEVEL) return 0;
  const base = Math.round(20 * Math.pow(level, 1.29));
  const lateGame = level >= 30 ? 1 + (level - 29) * 0.05 : 1;
  return Math.round(base * lateGame);
}
```
```sql
-- 0009:262-277 (serveur)
base := round(20 * power(p_level::numeric, 1.29));
tard := CASE WHEN p_level >= 30 THEN 1 + (p_level - 29) * 0.05 ELSE 1 END;
```

**Courbes identiques.** `applyXpGain` (`progression.ts:104-125`) reproduit exactement la boucle serveur. **Ce n'est donc pas la formule qui est fausse.**

### Mais l'autorité est inversée

```
Client : applique le gain en local → save_json.xp/level
Client : pushCloudSave / syncHeroToCloud → ÉCRASE save_json ENTIER
Serveur: claim_combat_reward → écrit dans hero_xp ET save_json
Client : synchro suivante → ÉCRASE ce que le serveur vient d'écrire
```

> **L'écriture serveur est toujours annulée par le client.** Le serveur n'est **pas** la source de vérité.

## 3.4 Le scénario de perte par ancienne sauvegarde locale

```
1. Appareil A : niveau 9, 146 xp → pushCloudSave → cloud = 9 / 146
2. Appareil B : sauvegarde locale ancienne (niveau 7, 300 xp)
3. B se connecte → useCloudSave hydrate → resolveSaveConflict
4. computeProgressScore : inventory.length * 500 domine le score
5. B est jugé "meilleur" (plus d'objets) → winner = 'local'
6. B pousse → cloud = 7 / 300   ← RÉGRESSION DE 2 NIVEAUX
```

**`computeProgressScore` (`cloudSaveService.ts:40-58`)** :

```
… + (inventory.length || 0) * 500 + …
```

> **500 points par objet : l'inventaire domine l'XP.** Un joueur qui **vend** ses objets voit son score **baisser** — et peut perdre l'arbitrage.

---

# 4. DONNÉES, MIGRATIONS, SCHÉMA

## 4.1 Schéma mesuré

| Table | Colonne | Type | NOT NULL | Défaut |
|---|---|---|---|---|
| **`hero_xp`** | `user_id` | uuid | ✅ | — (PK) |
| | `xp` | **bigint** | ✅ | `0` |
| | `level` | **integer** | ✅ | `1` |
| | `updated_at` | timestamptz | ✅ | `now()` |
| **`heroes`** | `level` | **integer** | ✅ | `1` |
| | `save_json` | **jsonb** | ✅ | — |
| | `updated_at` | timestamptz | ✅ | `now()` |

## 4.2 Contraintes

| Table | Contrainte | Définition |
|---|---|---|
| `hero_xp` | **PK** | `(user_id)` |
| `hero_xp` | `hero_xp_level_check` | **`level >= 1 AND level <= 50`** ✅ |
| `hero_xp` | `hero_xp_xp_check` | **`xp >= 0`** ✅ |
| `hero_xp` | FK | `user_id → auth.users(id) ON DELETE CASCADE` |
| `claim_ledger` | **PK** | `(user_id, claim_kind, claim_ref)` ✅ |
| **`heroes`** | **PK** | `(user_id)` |
| **`heroes`** | **`level` — AUCUN CHECK** | ⚠️ **`level` peut recevoir n'importe quoi** |

> **`hero_xp.level` est borné 1-50. `heroes.level` ne l'est pas.** Incohérence.

## 4.3 Index

**Aucun index secondaire sur `hero_xp`** — la PK suffit (accès par `user_id`). **Correct.**

## 4.4 RLS et privilèges — **une anomalie**

| Table | RLS | **ACL mesurée** | Verdict |
|---|---|---|---|
| **`heroes`** | ✅ | **`anon=arwdDxtm`** | 🔴 **`anon` a INSERT, UPDATE, DELETE** |
| | | `authenticated=arwdDxtm` | ⚠️ **écriture directe possible** |
| **`hero_xp`** | ✅ | `anon=rxtm`, `authenticated=rxtm` | ✅ **lecture seule** |
| **`player_resources`** | ✅ | `anon=rxtm`, `authenticated=rxtm` | ✅ |
| **`claim_ledger`** | ✅ | `anon=rxtm`, `authenticated=rxtm` | ✅ |

> **`heroes` est la SEULE table où `anon` possède l'écriture.** Les politiques RLS (`auth.uid() = user_id`) bloquent en pratique — `auth.uid()` est `NULL` pour `anon` — mais **c'est une protection par accident, pas par construction.** Les quatre autres tables sont correctement en `rxtm`.

## 4.5 L'historique des migrations — **divergence mesurée**

```sql
select version, name from supabase_migrations.schema_migrations order by version;
```

| Constat | Détail |
|---|---|
| **34 migrations enregistrées** | `base_multiplayer_schema` (20261130130638) → `v3_l0_wallet_reconciliation` (20261202173118) |
| **`0014` ABSENTE du registre** | mais **`sell_items` porte `DISTINCT`** (mesuré) |
| **`0015` absente** | conforme — non créée |
| **`push_profile`, `restore_snapshot`** | absentes — conformes |

> **`0014` a été appliquée par un moyen qui n'a pas écrit dans `schema_migrations`.** L'effet est là ; la trace ne l'est pas. **Un futur `supabase db push` pourrait la rejouer.**

## 4.6 Le précédent à réutiliser : `guard_profile`

**`profiles` est protégée par un trigger `BEFORE UPDATE` :**

```sql
create or replace function public.guard_profile()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if coalesce(current_setting('sgrav.authorized', true), '') = 'on' then
    return new;                       -- ← contournement pour les fonctions autorisées
  end if;
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Seul un administrateur peut modifier les roles.';
  end if;
  ...
  return new;
end;
$function$;
```

> **`heroes` n'a AUCUN équivalent.** `trg_archive_hero_save` ne fait qu'archiver — il ne protège rien.

**Ce trigger est le modèle exact de ce qu'il faut pour `heroes`.**

## 4.7 Récupérer les progressions existantes sans perte

**La bonne nouvelle : rien n'est perdu.** Les valeurs sont intactes dans `save_json` :

| Source | Valeur | Fiable ? |
|---|---|---|
| `save_json.xp` / `save_json.level` | **146 / 9** | ✅ **oui — c'est l'état réel du joueur** |
| `heroes.level` (colonne) | **9** | ✅ oui — écrit par le client, cohérent |
| `hero_xp` | **vide** | ❌ rien à récupérer |

**La récupération est une simple copie `save_json` → `hero_xp`.** Aucune donnée n'est perdue, **à condition de ne PAS brancher avant.**

---

# 5. SCÉNARIOS CONCRETS DE PERTE

| # | Scénario | Perte |
|---|---|---|
| **S1** | Brancher `claim_combat_reward` sans amorce | **niveau 9 → 4-6**, xp 146 → 0 |
| **S2** | Combat gagné, puis `syncHeroToCloud` | l'écriture `{xp}` du serveur est **annulée** |
| **S3** | A vend, B gagne un combat, B synchronise | **la vente de A est effacée** de `save_json` |
| **S4** | B revient avec une vieille sauvegarde | **régression** arbitrée par `computeProgressScore` |
| **S5** | A et B simultanés (`sell_items` ⟷ `claim_combat_reward`) | **deadlock** → une opération échoue |
| **S6** | `save_json` et `hero_xp` divergents | le serveur devient **incohérent avec l'affichage** |

---

# 6. AUTRES ANOMALIES DÉCOUVERTES

| # | Anomalie | Gravité |
|---|---|---|
| **A1** | **`heroes` : `anon` a `arwdDxtm`** — écriture accordée à un rôle anonyme | 🔴 |
| **A2** | **`heroes.level` sans `CHECK`** — aucune borne 1-50 | 🟠 |
| **A3** | **Ordre des verrous non normalisé** — `heroes` en 1ᵉʳ (`sell_items`) et en dernier (`claim_combat_reward`) | 🔴 |
| **A4** | **`0014` appliquée hors registre** | 🟠 |
| **A5** | **`computeProgressScore` : 500 pts par objet** — l'inventaire domine l'XP | 🔴 |
| **A6** | **`syncHeroToCloud` dans un updater** (`App.tsx:938`) → 2 `upsert`/combat | 🟠 |
| **A7** | **`hero_xp` et `save_json` : deux sources pour la même donnée** | 🔴 **racine** |
| **A8** | **Aucun trigger de protection sur `heroes`** alors que `profiles` en a un | 🟠 |
| **A9** | **`claim_combat_reward` : écart de 20 XP au niveau 1** (voir note) | 🟢 |

**A9 — détail** : la boucle serveur (`0009:742`) teste `v_need <= 0 OR v_pool < v_need` **avant** d'ajouter. Au niveau 1, `need = 20` : `v_pool = 20` → `20 < 20` est **faux** → **le niveau monte**. `xp=19` → non. **Correct.** Mais `IF v_lvl >= 50 THEN v_pool := 0` (serveur, `0009:748`) vs `if (lvl >= MAX_HERO_LEVEL) xpPool = 0` (client, `progression.ts:123`) — **identiques**. ✅ **Pas d'écart.**

---

# 7. LA CORRECTION

## 7.1 Correction minimale — **arrêter l'hémorragie**

| # | Action | Effet |
|---|---|---|
| **M1** | **Amorcer `hero_xp`** depuis `save_json` | rend le branchement **possible** |
| **M2** | **Ne PAS brancher `claim_combat_reward`** tant que M1 n'est pas vérifiée | évite S1 |
| **M3** | Ajouter un `CHECK` sur `heroes.level` | ferme A2 |
| **M4** | `REVOKE` les droits d'écriture de `anon` sur `heroes` | ferme A1 |

```sql
-- M1 — PROPOSITION, non créée
INSERT INTO public.hero_xp (user_id, xp, level)
SELECT h.user_id,
       coalesce((h.save_json->>'xp')::int, 0),
       coalesce((h.save_json->>'level')::int, 1)
  FROM public.heroes h
ON CONFLICT (user_id) DO NOTHING;
```

**Cette seule instruction suffit à rendre le branchement sûr.**

## 7.2 Correction complète — **l'architecture**

| # | Mesure | Ferme |
|---|---|---|
| **C1** | **Amorcer `hero_xp`** (`0016`) | A7, S1 |
| **C2** | **`claim_combat_reward` lit `save_json`** au lieu de `VALUES (0,1)` | **empêche le défaut de revenir** |
| **C3** | **Trigger `guard_hero`** sur `heroes`, calqué sur `guard_profile` | A8, S3 |
| **C4** | **`push_profile` en liste blanche** (5 clés serveur) | S2 |
| **C5** | **Supprimer `syncHeroToCloud`** | A6, S3 |
| **C6** | **`REVOKE UPDATE ON heroes FROM anon, authenticated`** | A1 |
| **C7** | **Ordre des verrous normalisé** : **`heroes` TOUJOURS en premier** | A3, S5 |
| **C8** | `computeProgressScore` : **retirer le poids de l'inventaire** | A5, S4 |

## 7.3 C2 — la garde qui empêche la rechute

```sql
-- PROPOSITION — non créée
-- Dans claim_combat_reward, remplacer 0009:730-737 par :
SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;

INSERT INTO public.hero_xp (user_id, xp, level)
SELECT me,
       coalesce((v_save->>'xp')::int, 0),        -- ← depuis save_json, PAS zéro
       coalesce((v_save->>'level')::int, 1)
ON CONFLICT (user_id) DO NOTHING;
```

> **Avec cette garde, même un joueur absent de `hero_xp` ne perd rien.**

## 7.4 C3 — le trigger, calqué sur le précédent

```sql
-- PROPOSITION — non créée
CREATE OR REPLACE FUNCTION public.guard_hero()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  -- Les fonctions serveur autorisées posent ce drapeau.
  IF coalesce(current_setting('sgrav.authorized', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

  -- Un client ne peut pas faire BAISSER le niveau ni l'XP.
  IF NEW.level < OLD.level THEN
    RAISE EXCEPTION 'La progression ne peut pas regresser.';
  END IF;

  IF coalesce((NEW.save_json->>'level')::int, 1) < coalesce((OLD.save_json->>'level')::int, 1) THEN
    RAISE EXCEPTION 'La progression ne peut pas regresser.';
  END IF;

  -- Et les cles serveur sont intouchables.
  NEW.save_json := NEW.save_json
                   || jsonb_build_object(
                        'inventory',         OLD.save_json->'inventory',
                        'decidedBossShards', OLD.save_json->'decidedBossShards');

  RETURN NEW;
END;
$fn$;

CREATE TRIGGER trg_guard_hero BEFORE UPDATE ON public.heroes
  FOR EACH ROW EXECUTE FUNCTION public.guard_hero();
```

> **Remarquable : la protection existait déjà dans le projet, pour `profiles`. Il suffisait de la copier.**

## 7.5 Les migrations, **dans l'ordre**

| # | Migration | Contenu | **Bloquant** |
|---|---|---|---|
| **1** | `0016_hero_xp_backfill.sql` + `_down` | **amorce `hero_xp`** + **C2** (garde dans `claim_combat_reward`) | ✅ **T1** |
| **2** | `0017_save_rev_push_profile.sql` + `_down` | `save_rev`, `push_profile` **liste blanche**, **`REVOKE`** | ✅ |
| **3** | `0018_restore_snapshot.sql` + `_down` | restauration filtrée par `sale_ledger` | ✅ |
| **4** | `0019_guard_hero.sql` + `_down` | trigger `guard_hero` + `CHECK level` + **ordre des verrous** | 🟠 |

> **`0016` doit passer AVANT tout branchement. Aucune autre migration ne peut l'anticiper.**

**Attention** : `0019` (trigger) **après** `0017` — le trigger rejetterait sinon les écritures légitimes de `push_profile` sans le drapeau `sgrav.authorized`.

---

# 8. TESTS DE NON-RÉGRESSION

## 8.1 Tests bloquants (avant tout branchement)

| # | Précondition | Opération | Attendu | **Preuve** |
|---|---|---|---|---|
| **T1** | `hero_xp` vide, `save_json` = 9/146 | appliquer `0016` | **`hero_xp.level = 9`, `hero_xp.xp = 146`** | `select level, xp from hero_xp` |
| **T2** | après T1 | `claim_combat_reward(id, stage, false)` (250 xp) | **niveau ≥ 9**, jamais 4 | `save_json.level` |
| **T3** | après T2 | rejouer le **même** `p_combat_id` | **`ALREADY_CLAIMED`** | `hero_xp` inchangé |
| **T4** | joueur **absent** de `hero_xp`, `save_json` = 9/146 | `claim_combat_reward` (**garde C2 seule**) | **niveau ≥ 9** | `hero_xp` créé à 9/146 puis +gain |

## 8.2 Tests de concurrence

| # | Précondition | Opération | Attendu | **Preuve** |
|---|---|---|---|---|
| **T5** | 1 objet, 1 combat | `sell_items` ‖ `claim_combat_reward` **simultanés** | **aucun deadlock** | `pg_stat_database.deadlocks = 0` |
| **T6** | idem | idem, 50 itérations | **0 échec** | journal `deadlock detected` vide |
| **T7** | deux combats | simultanés | **2 lignes** `claim_ledger` | `count(*)` |

## 8.3 Tests de protection

| # | Opération | Attendu | **Preuve** |
|---|---|---|---|
| **T8** | client : `save_json.level = 5` alors que serveur = 9 | **`raise exception`** | le `PATCH` échoue |
| **T9** | client : `heroes.level = 1` | **refusé** | `42501` / exception |
| **T10** | `anon` : `PATCH /heroes` | **refusé** | `permission denied` |
| **T11** | `authenticated` : `PATCH /heroes` | **refusé** après `REVOKE` | `42501` |

## 8.4 Tests de non-divergence

| # | Opération | Attendu | **Preuve** |
|---|---|---|---|
| **T12** | après chaque combat | `hero_xp.level` **=** `save_json.level` | comparaison |
| **T13** | après `push_profile` | idem | comparaison |
| **T14** | `xp_for_next_level(1..49)` serveur **vs** `xpForNextLevel(1..49)` client | **50/50 identiques** | script comparatif |

> **T14 est déjà prévisible : les deux formules sont identiques (`round(20·l^1.29)`), mais elle doit être EXÉCUTÉE, pas supposée.**

---

# 9. RISQUES ET CONDITIONS DE DÉPLOIEMENT

## 9.1 Conditions **bloquantes**

| # | Condition | Sans elle |
|---|---|---|
| **1** | **`0016` (amorce) appliquée et vérifiée par T1** | **brancher = −3 à −7 niveaux** |
| **2** | **C2 (garde dans la fonction)** appliquée en même temps | le défaut revient au prochain joueur absent |
| **3** | **`_down` testé en `BEGIN/ROLLBACK`** | aucune réversibilité |
| **4** | **Amorce vérifiée sur TOUS les comptes**, pas seulement le compte de test | **il n'y a qu'un compte aujourd'hui, mais ce ne sera pas toujours vrai** |

## 9.2 Conditions **importantes**

| # | Condition |
|---|---|
| **5** | Ordre : `0016` → `0017` → `0019` (le trigger **après** `push_profile`) |
| **6** | `REVOKE` sur `anon` **avant** de considérer `heroes` protégée |
| **7** | **Aucun déploiement** tant que T1-T4 ne passent pas |

## 9.3 Risques résiduels

| # | Risque | Gravité | Statut |
|---|---|---|---|
| **R26** | L'amorce lit `save_json` — si un joueur a un `save_json` corrompu, `hero_xp` hérite de la corruption | 🟢 | `CHECK level 1-50` protège |
| **R27** | Le trigger `guard_hero` peut **rejeter** des écritures légitimes oubliées | 🟠 | nécessite la liste des fonctions autorisées |
| **R28** | `0014` hors registre — un `db push` peut la rejouer | 🟠 | `DISTINCT` idempotent, mais **à tracer** |
| **R29** | `computeProgressScore` (500 pts/objet) — non corrigé par `0016` | 🔴 | **`0017` (C8)** |
| **L1** | Ventes antérieures à `0015` non prouvables | 🟠 | avertissement |

## 9.4 Ce qui est mesuré, ce qui est déduit

| Mesuré en base | Déduit du code |
|---|---|
| `hero_xp` : 0 ligne | la cause est `claim_combat_reward` jamais appelée |
| `save_json` : 9 / 146 | le client écrit `heroes.level` |
| `heroes` ACL : `anon=arwdDxtm` | `anon` bloqué par RLS (`auth.uid()` NULL) |
| 34 migrations, `0014` absente | un `db push` pourrait la rejouer |
| `hero_xp_level_check` 1-50 | `heroes.level` non borné |

> **Aucun test n'a été exécuté.** Les scénarios S1-S6 et T1-T14 sont des **prédictions**, pas des résultats.

---

## Confirmations

| | |
|---|---|
| Mode | **LECTURE SEULE ABSOLUE** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée | ❌ **aucune** |
| Écriture en base | ❌ **aucune** (uniquement `select`) |
| Déploiement | ❌ **aucun** |
| `0014`, `claim_ledger`, A1a, quêtes, combats, soldes | ✅ **intacts** |
| Arbre | ✅ HEAD `b643629` |

---

**J'attends ta validation explicite. Aucune implémentation n'a été commencée.**
