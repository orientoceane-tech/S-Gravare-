# S-GRAVARE — PLAN D'EXÉCUTION : PROTECTION DES SAUVEGARDES ET DES RESSOURCES

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` (HEAD `3fd3d0a`)
**Statut :** **PLAN UNIQUEMENT.** Aucune modification de code, aucune migration SQL, aucun changement Supabase / Vercel / GitHub, aucun déploiement.
**Validation requise avant la moindre ligne exécutée.**

> Fichier placé dans `docs-securite/` et **jamais** dans `docs/`, qui est la cible du build Vite et serait écrasé.

---

# 1. CONDITION PRÉALABLE — INVENTAIRE DES DEVISES DANS `save_json`

## 1.1 Ce qui peut être falsifié, classé par nature

`GameSaveState` compte **62 champs de premier niveau**. En voici l'analyse économique complète.

### Bloc A — Les 8 champs monétaires (à protéger)

| Champ | Type | Rôle | Aujourd'hui |
|---|---|---|---|
| `silver` | number | argent | falsifiable |
| `rubies` | number | diamants | falsifiable |
| `soulShards` | number | Éclats d'Âme | falsifiable |
| `honor` | number | honneur | falsifiable |
| `crystalInventory` | Record | cristaux d'Éveil | falsifiable (et doublonne `crystal_wallets`) |
| `gemsInventory` | Record | gemmes runiques | falsifiable |
| `mercFragments` | Record | fragments de race | falsifiable |
| `xp` | number | expérience du héros | falsifiable |

### Bloc B — Les 3 réserves à retirer (convertisseurs déguisés)

Ce sont des soldes en attente, transformés en devise par un simple clic. **C'est la faille la plus rentable du jeu.**

| Champ | Plafond | Conversion | Plafond de conversion |
|---|---|---|---|
| `citadelStoredSilver` | 15 000 | `handleHarvestCitadel` → `silver` | 15 000 argent / clic |
| `citadelStoredShards` | 400 | `handleHarvestCitadel` → `soulShards` | 400 Éclats / clic |
| `throneStoredRubies` | 200 | `handleClaimThroneRubies` → `rubies` + `honor` | **200 diamants + 400 honneur** / clic |

Ces trois champs sont **modifiables librement dans `save_json`**, puis convertis par le client. Les sécuriser est **indispensable**, sinon verrouiller les RPC ne sert à rien.

### Bloc C — Les 2 jetons à usage unique (réclamables en boucle)

| Champ | Écrit par | Faille |
|---|---|---|
| `decidedBossShards` (string[]) | `handleChooseMoralAlignment` | si le stageId n'y est pas, +25 diamants **ou** +20 Éclats |
| `quests[].claimed` | `handleClaimQuest` | si `false`, + jusqu'à 120 Éclats |

Effacer le tableau ou remettre `claimed: false` rend le gain rejouable à l'infini.

### Bloc D — Les 4 points de puissance (triche de combat, hors devises)

| Champ | Effet réel | Plafond |
|---|---|---|
| `corruptionPoints` | **+5 % ATQ et +1,5 critique par point** | **aucun** |
| `purityPoints` | **+4 % PV et DEF par point** | **aucun** |
| `clanLevel` | +2 % par niveau sur ATQ/PV/DEF | aucun |
| `isThroneKing` | +10 % sur tout | booléen |

100 points de corruption = **+500 % d'attaque**. Ce n'est pas une devise, mais c'est exploitable et **borné par le même garde**. Je le signale sans élargir le périmètre.

### Bloc E — Ce qui n'a aucune valeur économique (à ne PAS verrouiller)

`heroName`, `lineage`, `gender`, `classId`, `heroId`, `energy`, `soundEnabled`, `training`, `equipped`, `inventory`, `socketedGems`, `mercenaries`, `mounts`, `clearedStages`, `pitFloor`, `citadelBuildings`, `clanName`, `clanTag`, `chatLog`, `defenseLogs`, `companions`, `activeCompanionElement`, `lastEnergyTick`, `lastCitadelTick`, `saveUpdatedAt`, `saveVersion`…

**Ces champs doivent rester librement modifiables par leur propriétaire.** C'est la garantie qu'aucune fonctionnalité ne casse.

## 1.2 Le circuit de falsification, de bout en bout

```
1. Le joueur ouvre les outils du navigateur
2. localStorage  →  oublie que le jeu relit aussi le cloud
3. OU : appels REST directs à Supabase avec son JWT
      update heroes set save_json = jsonb_set(...,'{silver}','9999999')
   → RLS autorise : auth.uid() = user_id  ✅ (politique correcte)
   → Aucune contrainte sur le CONTENU de save_json  ❌
4. Rechargement : loadHeroFromCloud() lit save_json et l'applique tel quel
5. applyResourceWallet() ne fait QUE monter (correctif 3fd3d0a)
   → la valeur gonflée survit à toutes les synchronisations suivantes
```

**Preuve déjà obtenue** (rôle `authenticated`, transaction annulée) :
`update heroes set save_json = jsonb_set(save_json,'{silver}','9999999')` → **9999999 écrit, aucune erreur**.

## 1.3 Pourquoi le correctif précédent ne suffit pas

Le commit `3fd3d0a` a rendu la fusion « maximum » pour ne **jamais appauvrir** le joueur. C'était la bonne décision *pour cette étape*. Effet de bord assumé : **une valeur gonflée n'est jamais corrigée vers le bas**.

La sortie propre n'est pas de « re-baisser » les soldes, mais de **ne plus jamais laisser le client écrire la devise**.

---

# 2. MODÈLE CIBLE — SOURCE DE VÉRITÉ UNIQUE

| Donnée | Source de vérité | Le client peut-il écrire ? |
|---|---|---|
| argent, diamants, Éclats, honneur | `player_resources` | **non** — uniquement via RPC |
| cristaux | `crystal_wallets` | **non** — uniquement via RPC |
| XP + niveau | `player_resources` (`heroXp`) + `heroes.level` | **non** — uniquement via RPC |
| réserves citadelle / trône | `player_reserves` (nouvelle) | **non** — uniquement via RPC |
| gemmes, fragments | `player_items` (nouvelle) | **non** — uniquement via RPC |
| jetons à usage unique | `claim_ledger` (nouvelle) | **non** — clé primaire = anti-rejeu |
| équipement, inventaire, quêtes, progression | `save_json` | **oui** — inchangé |

**Règle d'or :** `save_json` devient un **cache d'affichage**. À chaque écriture, les clés du bloc A/B/C sont **remplacées par la valeur serveur** ; tout le reste passe intact.

---

# 3. LES 5 VERSIONS ET LEURS DÉPENDANCES

```
V0  SAUVEGARDE DE SÛRETÉ          (préalable absolu, réversible)
     │
     ├──► V1  VERROU DES 3 RPC + PERMISSIONS
     │         │  (autonome, aucun changement client nécessaire)
     │         │
     │         └──► V2  COMPLÉTUDE DU GRAND LIVRE
     │                   (5 nouvelles RPC, purement additives)
     │                   │
     │                   └──► V3  CÂBLAGE CLIENT (par lots, avec drapeaux)
     │                             │  24 opérations, chacune testée
     │                             │
     │                             └──► V4  BASCULE STRICTE + GARDE save_json
     │                                   (le client perd tout droit d'écriture)
     │
     └──────────────────────────────► V5  SERVEUR DE COMBAT (phases ultérieures)
```

## V0 — Sauvegarde de sûreté (avant tout)

| Action | Détail |
|---|---|
| Table `sgv_backup_2026_11` | copie intégrale de `heroes` (`user_id`, `save_json`, `updated_at`) |
| Table `sgv_backup_resources_2026_11` | copie de `player_resources`, `crystal_wallets` |
| `git tag` local | `pre-securisation` (repère de retour code) |
| Export JSON du compte réel | contrôlé avant/après chaque version |

**Elle-même réversible** : `DROP TABLE` suffit, aucune donnée d'origine touchée.

## V1 — Verrouillage des 3 RPC et des permissions

**Aucun changement client nécessaire.** Toutes les fonctionnalités actuelles continuent de marcher, sauf une qui doit être remplacée dans le même mouvement (voir risque R1).

| Fonction | Changement |
|---|---|
| `apply_resource_op` | `grant` exige une **source** (`quest` ≤ 2 000, `salvage` ≤ 5 000, `admin` → `is_admin()`). `UPDATE` conditionnel `WHERE amount >= p_amount` (anti-concurrence). |
| `apply_crystal_op` | `grant` **supprimé** → remplacé par `claim_initial_crystals()` (usage unique, clé primaire sur `user_id`). `dismantle(p_item_id)` vérifie l'objet **dans l'inventaire du joueur**, refuse s'il est **équipé**, l'insère dans `dismantled_items` (PK `(user_id, item_id)`) puis crédite. `FOR UPDATE` sur le portefeuille. |
| `grant_combat_rewards` | **Dépréciée** (renommée `_deprecated_`, `EXECUTE` révoqué). Aucun appelant dans le code : risque nul. Remplacée en V2 par `claim_combat_reward`. |
| Toutes | `REVOKE EXECUTE ... FROM PUBLIC, anon` → `GRANT` à `authenticated` seulement. |

## V2 — Complétude du grand livre (additif pur)

Cinq RPC nouvelles, **aucune n'est encore appelée par le client** : zéro risque de régression. Elles existent et sont testées avant d'être branchées en V3.

| RPC | Remplace (côté client) | Contrôle serveur |
|---|---|---|
| `sell_items(p_items jsonb)` | `handleSellItem`, `handleSellAllCommonRare` | l'objet existe dans l'inventaire du joueur, non équipé ; `sellValue` recalculé par le serveur ; objet retiré |
| `harvest_reserve(p_kind)` | `handleHarvestCitadel`, `handleClaimThroneRubies` | réserve lue en base, remise à zéro atomique |
| `claim_quest_reward(p_quest_id)` | `handleClaimQuest` | quête connue, objectif atteint, insert dans `claim_ledger` |
| `claim_moral_reward(p_stage_id)` | `handleChooseMoralAlignment` | étape connue, insert dans `claim_ledger` (anti-rejeu) |
| `claim_combat_reward(p_combat_id, p_kind, p_stage_id)` | récompenses de combat | `combat_id` unique, montants **calculés par le serveur** depuis `content.ts`, XP + niveau mis à jour |

**XP côté serveur (ta décision n°4)** : `claim_combat_reward` crédite `heroXp`, applique la courbe `xpForNextLevel` (reproduite en SQL depuis `progression.ts`), plafonne au niveau 50, et met à jour `heroes.level` **et** `save_json.level`.

## V3 — Câblage client (le plus long, par lots)

**Correction de mes propres chiffres :** l'audit précédent annonçait « 12 gains et 19 dépenses ». Le recomptage exact donne :

- **6 opérations de gain** (12 lignes)
- **18 opérations de dépense** (20 lignes)

Et une découverte structurante : **aucune des 18 dépenses ne crée de devise.** Ce sont tous des achats en jeu.

### Les 6 gains

| # | Handler | Devise | Source à prouver |
|---|---|---|---|
| G1 | `handleSellItem` | argent | objet réel |
| G2 | `handleSellAllCommonRare` | argent + Éclats | objets réels |
| G3 | `handleHarvestCitadel` | argent + Éclats | réserve en base |
| G4 | `handleClaimThroneRubies` | diamants + honneur | réserve en base |
| G5 | `handleClaimQuest` | argent + diamants + Éclats | quête terminée |
| G6 | `handleChooseMoralAlignment` | diamants **ou** Éclats | décision unique |

### Les 18 dépenses — toutes des achats

| # | Handler | Débit | Contrepartie (reste locale) |
|---|---|---|---|
| D1 | `handleRefillEnergy` | diamants −10 | énergie |
| D2 | `handleBuyCrystal` | argent | **cristaux** |
| D3 | `handleAwakenItem` | argent | éveil d'objet |
| D4 | `handleBuyGemPouch` | argent −280 | **gemmes** |
| D5 | `handleTrainStat` | argent | statistique |
| D6 | `handleRefineSlot` | argent | raffinage |
| D7 | `handleRecruitMythicMerc` | diamants −200 | mercenaire |
| D8 | `handleLevelUpMythicMerc` | argent | niveau |
| D9 | `handleAwakenMythicEquipment` | argent | éveil |
| D10 | `handleUpgradeMythicEquipment` | diamants | niveau |
| D11 | `handleLevelUpMerc` | argent | niveau |
| D12 | `handlePromoteStarMerc` | Éclats | étoile |
| D13 | `handleUnlockCompanion` | Éclats −120 | compagnon |
| D14 | `handleUnlockMount` | Éclats + diamants | monture |
| D15 | `handleFeedMount` | argent | niveau monture |
| D16 | `handleAscendMount` | Éclats | étoile monture |
| D17 | `handleUpgradeCitadelBuilding` | argent + Éclats | bâtiment |
| D18 | `handleDonateClan` | argent −300 | contribution |

**Toutes suivent le même patron obligatoire, dans cet ordre :**

```
1. le serveur débite  (spendResource)
2. SI le débit réussit → le client applique la contrepartie
3. SI le débit échoue → toast explicite, la contrepartie n'est PAS accordée
```

C'est le point qui garantit qu'aucune fonctionnalité ne casse : **la contrepartie n'est jamais accordée gratuitement, et n'est jamais perdue en cas d'échec réseau** (le débit est refusé avant).

**Drapeaux par lot** : chaque groupe (ventes, réserves, quêtes, achats A/B/C) est piloté par une ligne dans `server_authority_flags`. Tant que le drapeau est à `false`, l'ancien chemin local s'applique. **Bascule lot par lot, retour arrière immédiat.**

## V4 — Bascule stricte + garde `save_json`

| Action | Détail |
|---|---|
| Trigger `guard_save_json` | `BEFORE INSERT OR UPDATE ON heroes` : remplace les clés du bloc A/B/C par la valeur serveur. Le reste intact. |
| Colonne `honor` de `heroes` | figée sur `player_resources` (elle alimente `hero_public`, donc l'Arène) |
| `applyResourceWallet` | passe de « maximum » à « valeur serveur » — **seulement ici**, une fois que les 24 opérations sont branchées |
| Mise à jour de `computeProgressScore` | l'honneur falsifié ne peut plus gonfler le score de fusion |

## V5 — Serveur de combat (hors périmètre)

Nécessite des Edge Functions (aucune aujourd'hui). Seule voie pour **prouver** une victoire. À planifier, pas à développer maintenant.

---

# 4. FICHIERS CONCERNÉS

| Fichier | V0 | V1 | V2 | V3 | V4 |
|---|---|---|---|---|---|
| `supabase/migrations/0007_*` (nouveau) | | ● | | | |
| `supabase/migrations/0008_*` (nouveau) | | | ● | | |
| `supabase/migrations/0009_*` (nouveau) | | | | | ● |
| `supabase/migrations/0007_down.sql` … `0009_down.sql` | | ● | ● | | ● |
| `src/lib/supabaseCloud.ts` | | | | ● | ● |
| `src/App.tsx` (24 handlers) | | | | ● | ● |
| `src/engine/progression.ts` (courbe XP en miroir SQL) | | | ● | | |
| `src/engine/itemIntegrity.ts` | | | | ● | |
| `src/services/cloudSaveService.ts` (`honor`, score) | | | | | ● |
| `src/components/CloudAccountModal.tsx` (restauration) | | | | | ● |
| `supabase/schema.sql` (doc, pas d'exécution) | | ● | ● | | ● |

---

# 5. SQL ENVISAGÉ (schéma, non exécuté)

## V1 — `0007_resource_rpc_hardening.sql`

```sql
-- Nouvelle signature, source obligatoire
apply_resource_op(p_resource text, p_amount bigint, p_op text, p_source text DEFAULT NULL)

-- Anti-concurrence : le UPDATE porte la condition, pas le SELECT
UPDATE player_resources SET amount = amount - p_amount
 WHERE user_id = me AND resource_id = p_resource AND amount >= p_amount;
IF NOT FOUND THEN RETURN {ok:false, error:'NOT_ENOUGH'}; END IF;

CREATE TABLE dismantled_items (
  user_id uuid, item_id text, dismantled_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, item_id)            -- ← un objet, un seul démantèlement
);

-- Le serveur vérifie l'objet dans save_json.inventory, refuse si équipé
apply_crystal_op('dismantle', p_item_id text)

CREATE TABLE initial_crystal_claims (user_id uuid PRIMARY KEY, claimed_at timestamptz);

REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon;
GRANT EXECUTE ... TO authenticated;
```

## V2 — `0008_server_ledger.sql`

```sql
CREATE TABLE player_reserves (
  user_id uuid, kind text,        -- 'citadelSilver','citadelShards','throneRubies'
  amount bigint DEFAULT 0, updated_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, kind), CHECK (amount >= 0)
);

CREATE TABLE claim_ledger (              -- anti-rejeu universel
  user_id uuid, claim_kind text, claim_ref text, claimed_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, claim_kind, claim_ref)   -- ← la clé EST la protection
);

CREATE TABLE player_items (              -- gemmes + fragments
  user_id uuid, item_kind text, item_key text, qty bigint DEFAULT 0,
  PRIMARY KEY (user_id, item_kind, item_key), CHECK (qty >= 0)
);

CREATE TABLE combat_claims (             -- une récompense par combat
  user_id uuid, combat_id uuid PRIMARY KEY, stage_id text, kind text,
  xp int, silver bigint, rubies int, shards int, claimed_at timestamptz DEFAULT now()
);

CREATE TABLE server_authority_flags (    -- interrupteur de retour arrière
  flag text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE hero_xp (user_id uuid PRIMARY KEY, xp bigint DEFAULT 0, level int DEFAULT 1);
```

## V4 — `0009_save_json_guard.sql`

```sql
CREATE FUNCTION guard_save_json() RETURNS trigger AS $$
BEGIN
  IF (SELECT enabled FROM server_authority_flags WHERE flag='save_json_guard') THEN
    NEW.save_json := jsonb_set(NEW.save_json, '{silver}',
        to_jsonb((SELECT amount FROM player_resources WHERE user_id=NEW.user_id AND resource_id='silver')), true);
    -- … idem rubies, soulShards, honor, crystalInventory, gemsInventory, mercFragments, xp
    NEW.honor := (SELECT amount FROM player_resources WHERE user_id=NEW.user_id AND resource_id='honor');
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guard_save_json BEFORE INSERT OR UPDATE ON heroes
  FOR EACH ROW EXECUTE FUNCTION guard_save_json();
```

**Aucun `DELETE`, aucun `UPDATE` de données existantes, aucun `ALTER COLUMN TYPE`.**
Additions de tables + remplacements de fonctions + un trigger.

---

# 6. RISQUES DE COMPATIBILITÉ

| # | Risque | Gravité | Parade |
|---|---|---|---|
| R1 | `apply_crystal_op('grant')` est **utilisé** par `syncCrystalWallet` (reprise initiale des cristaux) | **élevé** | `claim_initial_crystals` livrée **dans la même migration**, testée avant |
| R2 | Si V4 passe avant V3 : **perte des gains** (retour du bug `3fd3d0a`) | **critique** | ordre impératif ; drapeau `save_json_guard` à `false` par défaut |
| R3 | Coupure réseau pendant un achat : débit pris, contrepartie non accordée | moyen | la RPC renvoie le résultat ; le client applique la contrepartie **à la réception** du succès, jamais avant ; file de reprise |
| R4 | Changement de signature `dismantle` → ancien client | moyen | ancienne branche renvoie `CLIENT_TOO_OLD`, ne crédite plus, ne débite pas |
| R5 | `honor` figé casserait l'Arène si le serveur ne suit pas | moyen | `honor` crédité par les mêmes RPC que les autres devises |
| R6 | Trigger `guard_save_json` sur chaque écriture (combat → `syncHeroToCloud`) | faible | trigger `BEFORE`, 8 `jsonb_set`, coût négligeable ; mesuré en test |
| R7 | `save_json` filtré mais client affichant encore l'ancien | moyen | V4 ne passe qu'après V3 complet ; le client applique le wallet renvoyé |
| R8 | Deux onglets ouverts → deux ticks de réserve | faible | `harvest_reserve` est atomique (lecture + remise à zéro verrouillées) |
| R9 | `anon` perd `EXECUTE` : réponse `permission denied` au lieu de `AUTH_REQUIRED` | nul | le client n'appelle jamais sans session |
| R10 | Plafond `quest` 2 000 : une quête rapportant plus serait refusée | faible | vérifié : max de quête = 120 Éclats ; marge ×16 |

---

# 7. TESTS OBLIGATOIRES

Chaque test est exécuté **en rôle réel** (`set local role authenticated` + `request.jwt.claims`), en transaction annulée pour les cas négatifs.

## Les 8 tests que tu as demandés

| # | Test | Attendu |
|---|---|---|
| T1 | Un joueur augmente ses devises | `apply_resource_op grant` sans source → `BAD_SOURCE` ; avec `admin` → `FORBIDDEN` ; `apply_crystal_op grant` → `UNKNOWN_OP` ; `save_json` direct → **valeur serveur rétablie** (V4) |
| T2 | Un joueur modifie les ressources d'un autre | `42501 permission denied` |
| T3 | Récompense réclamée deux fois | `combat_claims` → `ALREADY_CLAIMED` ; quête → idem ; moral → idem |
| T4 | Démanteler un équipement inexistant | `ITEM_NOT_FOUND` |
| T5 | Démanteler un équipement **équipé** | `ITEM_EQUIPPED`, rien n'est crédité |
| T6 | Gains et dépenses légitimes | les 6 gains + les 18 dépenses passent ; solde décrémenté exactement |
| T7 | XP correctement attribuée | XP créditée, niveau recalculé selon la courbe, plafond 50, `save_json.level` aligné |
| T8 | Sauvegardes existantes conservées | instantané avant/après : `level`, `xp`, `saveVersion`, inventaire, équipement, quêtes, étages **identiques** |

## Les 12 tests complémentaires

| # | Test | Attendu |
|---|---|---|
| T9 | Démantèlement deux fois (même objet) | 1er ok / 2e `ITEM_NOT_FOUND` |
| T10 | Deux dépenses concurrentes sur le même solde | une seule passe |
| T11 | `harvest_reserve` appelé deux fois sans attente | 2e renvoie 0 |
| T12 | `save_json` avec `level: 42` (V4 actif) | **42 conservé** — pas de sur-blocage |
| T13 | `save_json` avec `inventory` modifié | **conservé** |
| T14 | Cauchemar ×1,8 | récompense dans le plafond `rewardXpMax` |
| T15 | `claim_combat_reward` sur étape inexistante | `UNKNOWN_STEP` |
| T16 | `anon` sur les 4 fonctions | `permission denied` |
| T17 | `anon` lit `player_resources` | 0 ligne |
| T18 | Drapeau `save_json_guard=false` | **l'ancien comportement revient** (réversibilité prouvée) |
| T19 | Reprise initiale des cristaux | une seule fois, `already:true` au 2e appel |
| T20 | **Compte réel : solde identique avant/après toute la séquence** | argent 5 524, diamants 128, Éclats 111, honneur 148, cristaux Fer 6 / Acier 2 |

T20 est la preuve centrale : un instantané du compte réel est pris **avant V0** et rejoué après chaque version.

---

# 8. RETOUR ARRIÈRE (procédure de récupération)

| Niveau | Action | Délai |
|---|---|---|
| 1. Drapeau | `UPDATE server_authority_flags SET enabled=false WHERE flag='…'` | immédiat, sans SQL de schéma |
| 2. Fonctions | rejouer le corps précédent (conservé dans `0007_down.sql`) | immédiat |
| 3. Tables | les tables V2 sont **additives** : on peut les laisser vides sans effet | immédiat |
| 4. Données | `sgv_backup_2026_11` restaure `heroes` à l'identique | quelques secondes |
| 5. Joueur | les **10 snapshots** existants + `save_snapshots` permettent une restauration individuelle (déjà dans `CloudAccountModal`, testé) | immédiat |
| 6. Code | `git revert` du commit de version + redéploiement | normal |

**Aucune migration ne supprime de ligne. Aucune ne modifie une valeur existante.**

---

# 9. CE QUE JE DOIS TE DIRE FRANCHEMENT

1. **« Vérifier la victoire » reste impossible sans V5.** En V2, `claim_combat_reward` vérifie que l'étape existe, que ce `combat_id` n'a jamais été payé et calcule les montants côté serveur. Un joueur forgeant des `combat_id` aléatoires sur des étapes réelles serait **encore payé**. C'est une fermeture partielle, pas totale.

2. **Le bloc D (puissance) est aussi exploitable** et se corrige avec le même garde. Je l'inclus si tu acceptes qu'il sorte du périmètre « devises ».

3. **La V3 est le gros du travail** : 24 opérations, chacune avec un test. Ce n'est pas une modification en une passe, c'est pourquoi elle est découpée en lots à drapeau.

4. **Deux incohérences déjà connues** restent ouvertes : amélioration mythique en diamants vs achat en cristaux, et le palier Bleu vide.

---

# 10. DÉCISIONS AVANT DÉMARRAGE

| # | Question | Ma proposition |
|---|---|---|
| 1 | V0 (tables de sauvegarde) avant tout ? | oui, obligatoire |
| 2 | On démarre par **V1 seule**, puis revalidation ? | oui — V1 est autonome et sans perte |
| 3 | Bloc D (puissance) inclus dans le garde ? | oui, même mécanisme |
| 4 | `gemsInventory` / `mercFragments` en V2 (`player_items`) ? | oui, sinon la faille reste |
| 5 | V3 découpée en 5 lots à drapeau ? | oui : ventes / réserves / quêtes / achats argent / achats devises |
| 6 | Plafond `salvage` (vente d'objet) à 5 000 ? | à confirmer |
| 7 | Démanteler un objet **équipé** → refusé (ta décision n°3) | confirmé, aucune exception |

**Je m'arrête ici. Aucune modification ne sera faite sans ton « go » explicite, et je propose de livrer V0 + V1 seuls d'abord, tests à l'appui, pour que tu valides sur du concret avant la suite.**
