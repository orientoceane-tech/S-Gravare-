# F1 voie A — Audit et conception de la validation serveur

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · HEAD `325ba5d`
**Nature :** **audit et conception uniquement** — aucun code modifié, aucune migration, aucun déploiement
**Statut :** en attente de validation du plan

---

## Résumé pour décision

**La voie A est plus avancée que prévu, et le problème est ailleurs que là où on le croyait.**

L'infrastructure serveur existe déjà à 70 % : les tables d'autorité, l'anti-doublon, l'archivage des sauvegardes et quatre RPC durcies sont en place et fonctionnent.

**Le défaut central n'est pas l'absence de serveur. C'est qu'une seule ligne neutralise tout :**

```ts
// App.tsx:1066 — applyResourceWallet
if (server > prev[key]) next[key] = server; // on ne baisse jamais
```

Le client **refuse d'adopter un solde serveur inférieur au sien**. Toute opération falsifiée localement est donc **définitivement acquise**. C'est ce qui rend les verrous serveur décoratifs aujourd'hui.

**Trois découvertes qui changent le plan :**

| # | Découverte | Conséquence |
|---|---|---|
| 1 | `grant_combat_rewards` **existe**, fait confiance aux montants du client, et **n'est appelée par personne** | À réécrire avant de la brancher — sinon on remplace une faille par une autre |
| 2 | Le trigger `trg_archive_hero_save` archive **déjà** chaque version dans `save_snapshots` | La conservation est acquise : la voie A est **réversible par construction** |
| 3 | Les 6 modes de combat ne partagent **qu'un seul** point de crédit (`App.tsx:709-711`) | Un branchement couvre 7 gains sur 12 |

**Recommandation :** 6 lots, ~2 900 lignes, dans un ordre où **chaque lot est indépendamment réversible** et où le risque de perte de progression est nul.

---

# 1. Périmètre falsifiable aujourd'hui

Les 68 champs de `GameSaveState` sont écrits en bloc par le client via `save_json`. Parmi eux, **24 champs sensibles**.

## 1.1 Ressources et monnaies

| Champ | Nature | Autorité serveur | État |
|---|---|---|---|
| `silver` | monnaie principale | `player_resources` | ⚠️ table présente, contournée |
| `rubies` | monnaie premium | `player_resources` | ⚠️ idem |
| `soulShards` | monnaie de progression | `player_resources` | ⚠️ idem |
| `honor` | score de classement | `player_resources` | ⚠️ idem |
| `crystalInventory` | 6 tiers de cristaux | `crystal_wallets` | ✅ **L4 — déjà autoritaire** |

## 1.2 Progression

| Champ | Effet si falsifié | Protection |
|---|---|---|
| `level` | accès à tout le contenu | ❌ **aucune** |
| `xp` | montée en niveau instantanée | ❌ **aucune** |
| `training.*` | +PV/+ATQ/+DEF | ⚠️ coût en argent seulement |
| `purityPoints` | +4 % PV/pt | ✅ **plafonné (F1 voie B)** |
| `corruptionPoints` | +5 % Force/pt | ✅ **plafonné (F1 voie B)** |
| `honor` | rang d'Arène → bonus d'ATQ | ❌ **aucune** |

## 1.3 Puissance de combat

| Champ | Effet | Protection |
|---|---|---|
| `clanLevel` | +4 à +10 % | ✅ **plafonné (C1)** |
| `citadelBuildings[].level` | +4 % par niveau | ✅ **plafonné (F1 voie B)** |
| `equipped` | objets et statistiques | ❌ **aucune** |
| `inventory` | objets, revente | ⚠️ `sell_items` vérifie l'existence, pas la propriété réelle |
| `gemsInventory` / `socketedGems` | gemmes | ❌ **aucune** |
| `mercenaries` / `mythicEquipment` / `mounts` | niveaux, étoiles | ❌ **aucune** |

## 1.4 Énergie

`energy`, `maxEnergy`, `lastEnergyTick` — **0 ligne dans les migrations**. Entièrement client. C'est l'objet du lot énergie séparé.

## 1.5 Mécaniques compétitives

`isThroneKing`, `throneKingPower`, `worldBossHp`, `worldBossTotalDmgDealt`, `pitFloor`, `arenaWins`, `arenaStreak`.

**Note :** tu m'as demandé de ne pas toucher au Trône. Ces champs restent hors périmètre de ce plan.

---

# 2. Gains et dépenses hors serveur

## 2.1 Les six modes de combat convergent vers un point unique

`handleFinishCombat` (`App.tsx:639`) est le **seul** point de crédit, lignes 709-711.

| Mode | Ligne de définition | Récompenses |
|---|---|---|
| Campagne | `:341` | `stage.rewards × rewardMult` — **statique dans `content.ts`** |
| Arène | `:380` | `65 + rival.level × 18` — rival **déterministe** |
| Vengeance | `:435` | formule sur `state.level` |
| Trône *(hors périmètre)* | `:475` | formule sur `state.level` |
| Boss mondial | `:530` | formule sur `state.level` |
| Fosse | `:580` | formule sur `pitFloor` |
| Forteresse | `:628` | formule sur `state.level` |

**Découverte :** à l'exception de la Campagne (table statique) et de l'Arène (rival calculé par fonction pure du niveau), **toutes les récompenses sont recalculables côté serveur** à partir de données déjà en base. **Aucun générateur aléatoire n'intervient dans les récompenses** — le hasard ne concerne que le butin d'équipement.

C'est ce qui rend le lot A2 réaliste : le serveur peut recalculer, pas seulement borner.

## 2.2 Gains — 12 au total

| # | Gain | Handler | Source | Serveur ? |
|---|---|---|---|---|
| G1 | Campagne | `handleFinishCombat:709` | `content.ts` | ❌ |
| G2 | Arène | idem | rival déterministe | ❌ |
| G3 | Vengeance | idem | formule | ❌ |
| G4 | Trône | idem | formule | ❌ *(hors périmètre)* |
| G5 | Boss mondial | idem | formule | ❌ |
| G6 | Fosse | idem | formule | ❌ |
| G7 | Forteresse | idem | formule | ❌ |
| G8 | Quête | `handleClaimQuest:2010` | `q.reward*` local | ✅ **RPC, avec repli** |
| G9 | Alignement moral | `handleChooseMoralAlignment:869` | serveur | ✅ **RPC, avec repli** |
| G10 | Récolte Citadelle | `handleHarvestCitadel:1903` | local | ❌ |
| G11 | Revente d'objets | `handleSellItem:1248` | `target.sellValue` | ✅ **RPC, avec repli** |
| G12 | Quête initiale | `supabaseCloud.ts:314` | serveur | ✅ |

**Raccordés réellement : 4/12.** Les quatre le sont **avec un repli local** (voir §4.3).

## 2.3 Dépenses — 19 au total

| # | Dépense | Handler | Serveur ? |
|---|---|---|---|
| D1 | Entraînement | `handleTrainStat:1369` | ❌ |
| D2 | Raffinage | `handleRefineSlot:1416` | ❌ |
| D3 | Montée de niveau mercenaire | `handleLevelUpMerc:1765` | ❌ |
| D4 | Promotion d'étoile | `handlePromoteStarMerc:1780` | ❌ |
| D5 | Mercenaire mythique | `handleRecruitMythicMerc:1454` (200 rubis) | ❌ |
| D6 | Niveau mythique | `handleLevelUpMythicMerc:1500` | ❌ |
| D7 | Éveil d'objet | `handleAwakenItem:1173` | ❌ |
| D8 | Éveil mythique | `handleAwakenMythicEquipment:1602` | ❌ |
| D9 | Amélioration mythique | `handleUpgradeMythicEquipment:1635` | ❌ |
| D10 | Achat de cristal | `handleBuyCrystal:1130` | 🟡 `apply_crystal_op` |
| D11 | Fusion de cristaux | `handleFuseCrystals` | 🟡 idem |
| D12 | Achat de sac de gemmes | `handleBuyGemPouch:1302` (280 argent) | ❌ |
| D13 | Déblocage de monture | `handleUnlockMount:1844` | ❌ |
| D14 | Nourrir la monture | `handleFeedMount:1869` | ❌ |
| D15 | Ascension de monture | `handleAscendMount` | ❌ |
| D16 | Compagnon | `handleUnlockCompanion:1805` | ❌ |
| D17 | Amélioration de bâtiment | `handleUpgradeCitadelBuilding:1926` | ❌ |
| D18 | Don au clan | `handleDonateClan:2038` (300 argent) | ❌ |
| D19 | Élixir d'énergie | `handleRefillEnergy:298` (10 rubis) | ❌ |

**Raccordées réellement : 0/19.**

---

# 3. L'infrastructure existante — ce qu'on a déjà

## 3.1 Tables d'autorité

| Table | Rôle | État |
|---|---|---|
| `player_resources(user_id, resource_id, amount)` | monnaies | ✅ **avec `CHECK (amount >= 0)`** |
| `crystal_wallets` | cristaux | ✅ L4 |
| `player_reserves` | réserves (L2, en pause) | ✅ créée |
| `claim_ledger(user_id, claim_kind, claim_ref)` | **anti-doublon par clé primaire** | ✅ |
| `game_caps(cap_id, value)` | plafonds serveur | ✅ **13 valeurs** |
| `save_snapshots` | **archivage des 10 dernières versions** | ✅ **avec trigger** |

## 3.2 Les 13 plafonds déjà en base

`training 50` · `refine 10` · `mercenaryLevel 50` · `mercenaryStar 5` · `mountLevel 20` · `citadelBuilding 15` · `heroLevel 50` · `rewardXp 4000` · `rewardSilver 8900` · `rewardRubies 55` · `rewardShards 68` · `syncSilver 2000000` + 1

**Les plafonds `reward*` correspondent exactement aux récompenses maximales de `content.ts`** (c3_s3 : `xp 4000, silver 8900, rubies 55, shards 68`). Le barème existe donc déjà côté serveur.

## 3.3 Les 4 RPC opérationnelles

| RPC | Table d'autorité | Anti-doublon | État |
|---|---|---|---|
| `claim_quest_reward` | `player_resources` | ✅ `claim_ledger` | ✅ durcie (0011) |
| `claim_moral_reward` | `player_resources` | ✅ `claim_ledger` | ✅ durcie (0012) |
| `sell_items` | `player_resources` | ✅ via `dismantled_items` | ✅ durcie (0010) |
| `apply_crystal_op` | `crystal_wallets` | ✅ | ✅ (0004) |

**Ces quatre-là sont solides.** Le problème n'est pas leur qualité.

## 3.4 Deux fonctions écrites mais jamais branchées

| Fonction | État | Problème |
|---|---|---|
| `grant_combat_rewards` | **aucun appelant** | ⚠️ **fait confiance aux montants envoyés par le client** |
| `claim_combat_reward` | **aucun appelant** | à examiner |
| `harvest_reserve` | **aucun appelant** | à examiner |

### Le piège de `grant_combat_rewards`

La fonction valide que les montants ne dépassent pas `game_caps`, et refuse en bloc sinon. **Mais ces plafonds sont les maxima absolus du jeu** (8 900 argent, 4 000 XP).

Un appel `grant_combat_rewards(p_xp := 4000, p_silver := 8900, ...)` répété en boucle crédite **le maximum à chaque appel**. **Aucun garde-fou contre les appels répétés** — j'ai vérifié : zéro occurrence de `claim_ledger`, de cooldown ou de compteur dans son corps.

**Si on la branchait telle quelle, on remplacerait une faille par une autre, plus rapide.** Elle doit être réécrite avant tout branchement. C'est le point le plus important de cet audit.

---

# 4. Les failles structurelles à corriger

## 4.1 🔴 CRITIQUE — `applyResourceWallet` refuse de descendre

```ts
// App.tsx:1061-1068
const raise = (key) => {
  const server = wallet[key];
  if (typeof server !== 'number') return;
  if (server > prev[key]) next[key] = server; // <<< jamais de baisse
};
```

Le commentaire du code l'assume explicitement :

> *« perdre la progression réelle est bien plus grave que tolérer un solde gonflé »*

**C'était le bon compromis pendant la migration. Ce n'est plus tenable.**

Une fois qu'une valeur falsifiée est dans `save_json`, elle revient à chaque chargement, et le client **la préfère systématiquement** au solde serveur. **Tout le reste de la voie A est neutralisé par ces trois lignes.**

**C'est le verrou n°1 à faire sauter** — mais seulement quand les gains seront tous raccordés, sinon c'est la perte de progression.

## 4.2 🔴 CRITIQUE — le repli local des RPC

Les quatre RPC existantes sont appelées avec un repli silencieux. Exemple, `handleClaimQuest:1995-1999` :

```ts
const server = await callClaimQuest(questId);   // null si échec
const rewardSilver = server ? server.silver : q.rewardSilver;  // <<< repli local
```

**Si le serveur refuse la réclamation (déjà réclamée, hors barème), le client crédite quand même**, avec les montants locaux.

Un appel répété à `claim_quest_reward` sur une quête déjà réclamée : le serveur répond `ok: false`, le client ignore le refus et **crédite une seconde fois**.

**L'anti-doublon serveur est correct. Il est contourné par le client.**

## 4.3 🟠 Un compte hors ligne peut rejouer indéfiniment

Combats, quêtes et ventes fonctionnent **sans serveur**. Un joueur qui bloque le réseau accumule des gains légitimes — au sens du moteur — et les pousse d'un bloc au retour.

**Ce n'est pas une perte de données : c'est une surface d'abus.** La conception doit choisir entre refuser ces gains (perte) ou les accepter avec un plafond horaire (tolérance bornée).

## 4.4 🟠 `save_json` permet de réécrire l'ensemble de la progression

Même avec des RPC correctes, `pushCloudSave` envoie l'état **complet**. Un `level: 49` écrit directement dans `save_json` est accepté : la RLS autorise l'écriture et le trigger archive l'ancienne version.

**C'est ce que la voie C fermera.** En attendant, un trigger de validation (§5, lot A4) peut neutraliser les champs les plus dangereux sans verrouiller l'écriture.

---

# 5. Plan en 6 lots

Chaque lot est **indépendamment réversible** et **ne casse rien s'il est arrêté là**.

## Vue d'ensemble

| Lot | Objet | Risque | Réversible | Perte possible |
|---|---|---|---|---|
| **A1** | Neutraliser le repli local | 🟢 faible | ✅ | **aucune** |
| **A2** | Combats serveur (7 gains) | 🟠 moyen | ✅ | **aucune** avec idempotence |
| **A3** | Dépenses serveur (19) | 🟠 moyen | ✅ | **aucune** |
| **A4** | Trigger de validation `save_json` | 🟠 moyen | ✅ | **aucune** (archive) |
| **A5** | Basculer `applyResourceWallet` | 🔴 **élevé** | ✅ | **possible** — garde-fous requis |
| **A6** | Fermer `save_json` | 🔴 élevé | ✅ | **possible** — après A1-A5 |

---

## LOT A1 — Neutraliser le repli local

**Objectif :** quand la RPC répond `ok: false`, le client **cesse de créditer** et prévient le joueur.

**Périmètre :** 4 handlers existants (`handleClaimQuest`, `handleChooseMoralAlignment`, `handleSellItem`, `handleSellAllCommonRare`).

**Effet :** divise par deux le débit d'abus sans toucher à une seule ligne de serveur.

**Tests :** rejouer une quête déjà réclamée → refus serveur → **aucun crédit local**, message clair. Vérifier qu'un refus réseau (pas un refus métier) reste tolérant.

**Risque :** un joueur hors ligne ne peut plus réclamer de quête. **À traiter : distinguer « serveur dit non » de « serveur injoignable ».** Le premier refuse, le second met en file d'attente.

---

## LOT A2 — Combats serveur

**Objectif :** les 7 gains de combat passent par une RPC qui **recalcule** la récompense.

**Fonction nécessaire :** `claim_combat_reward(p_mode, p_ref, p_outcome)` — **à réécrire, pas à réutiliser telle quelle**.

Principe :

1. le client envoie **le mode et l'identifiant** de l'affrontement, **jamais les montants** ;
2. le serveur recalcule depuis `content.ts` (à porter en table) et `state.level` ;
3. le serveur vérifie `claim_ledger (user_id, 'combat', mode:ref:timestamp)` ;
4. le serveur crédite `player_resources`.

**Dépendance forte :** les formules de `App.tsx:380-628` et de `content.ts` doivent devenir des **tables serveur**. C'est le plus gros travail du plan (≈ 600 lignes SQL).

**Pourquoi c'est faisable :** aucune récompense n'utilise de tirage aléatoire. Le serveur peut produire exactement le même montant que le client — pas d'approximation, donc **pas de perte**.

**Tests :** comparaison exhaustif client/serveur sur les 6 modes × 50 niveaux → montants identiques. Rejeu du même combat → refus. Appel direct avec montants forgés → rejeté (les montants ne sont pas des paramètres).

---

## LOT A3 — Dépenses serveur

**Objectif :** les 19 dépenses vérifient le solde **en base** et débitent atomiquement.

**Fonction nécessaire :** `spend_resource(p_kind, p_amount, p_reason, p_ref)` — **existe partiellement** sous le nom `apply_resource_op` (`supabaseCloud.ts:344`) mais n'est **appelée nulle part** (`spendResource:337` jamais utilisée).

**Le point délicat :** le débit doit être **atomique avec la validation du coût**. Le serveur doit vérifier que le prix demandé correspond au barème, pas se contenter de retirer le montant annoncé.

**Dépendance :** `game_caps` contient déjà `training 50`, `refine 10`, `mercenaryLevel 50`… **La moitié du travail est faite.**

**Tests :** pour chaque dépense, vérifier qu'un solde insuffisant est refusé **côté serveur** même si le client croit avoir assez. Vérifier qu'un prix falsifié est rejeté. Vérifier l'absence de solde négatif (`CHECK` en base).

---

## LOT A4 — Trigger de validation de `save_json`

**Objectif :** `save_json` reste **lisible et écriture libre**, mais un trigger `BEFORE UPDATE` refuse les valeurs **impossibles**.

**C'est la voie qui protège sans verrouiller** — exactement ta consigne.

Ce que le trigger peut refuser sans aucun risque de perte :

| Contrôle | Refus |
|---|---|
| `level` > `heroLevel` (50) | impossible |
| `level` < niveau précédent | jamais légitime |
| `amount < 0` | impossible |
| `clanLevel` > 1000 | impossible |
| `purityPoints` / `corruptionPoints` > 5 | au-delà du contenu existant |
| `citadelBuildings[].level` > 15 | plafond du jeu |

**Ce que le trigger ne doit pas toucher :** toute valeur **plausible mais non gagnée**. Il ne peut pas savoir si 5 000 argent ont été gagnés ou écrits. **Ce n'est pas son rôle** — c'est celui de A2/A3/A5.

**Garantie de conservation :** le trigger `trg_archive_hero_save` archive l'état **avant** chaque écriture. **Un refus du trigger laisse la sauvegarde précédente intacte.** Aucune perte possible.

**Tests :** tenter `level: 99` → refus, sauvegarde intacte. Tenter une écriture normale → acceptée sans latence perceptible.

---

## LOT A5 — Basculer `applyResourceWallet` 🔴

**C'est le lot dangereux.** Il fait sauter les trois lignes du §4.1.

**Prérequis absolus — sans eux, c'est une perte de progression :**

1. **A2 terminé** — les 12 gains raccordés ;
2. **A3 terminé** — les 19 dépenses raccordées ;
3. **Une période d'observation** où client et serveur sont comparés **sans que le serveur écrase**, avec un rapport d'écarts.

**Si un écart apparaît entre le solde client et le solde serveur, il faut savoir lequel est juste avant d'écraser.**

**Mécanisme de sécurité recommandé :** un drapeau en base, par joueur, testé sur un compte pilote. Pas un déploiement global.

**Tests :** sur le compte pilote, jouer 20 actions, comparer pas à pas. Puis élargir à 5 comptes.

---

## LOT A6 — Fermer `save_json`

**Uniquement après A1-A5 et tests complets.** L'écriture serait refusée hors d'une liste blanche de champs cosmétiques (nom, son, journal).

**C'est le seul lot qui justifie l'effort des cinq précédents.**

---

# 6. Fonctions serveur à créer

| Fonction | Rôle | Existe ? |
|---|---|---|
| `claim_combat_reward` | recalcul et crédit des 7 gains de combat | ⚠️ **réécrire** |
| `spend_resource` | débit atomique avec validation du barème | 🟡 `apply_resource_op` à adapter |
| `citadel_harvest` | récolte de la Citadelle | 🟡 `harvest_reserve` à examiner |
| `grant_level_reward` | récompense de montée de niveau *(si conservée)* | ❌ |
| `wallet_snapshot` | comparaison client/serveur pour A5 | ❌ |
| `validate_save_json` | trigger de A4 | ❌ |

**Trois fonctions sont nécessaires, trois existent à moitié.** C'est un bon signe : la conception d'origine était saine, elle n'a pas été terminée.

---

# 7. Protection contre les doublons, la falsification et les appels répétés

## 7.1 Doublons

**Mécanisme :** `claim_ledger (user_id, claim_kind, claim_ref)` — **clé primaire composite**. Une seconde insertion échoue nativement.

**Déjà éprouvé** sur quêtes, alignement moral et ventes. À étendre aux combats.

**Clé recommandée :** `mode:ref:timestamp_arrondi` — le suffixe temporel empêche qu'un combat légitime rejoué plus tard soit refusé.

## 7.2 Falsification

**Principe directeur : le client n'envoie jamais un montant.**

Il envoie **son intention et son contexte** — mode, identifiant d'étape, choix — et le serveur recalcule. C'est la différence entre `grant_combat_rewards(p_silver := 8900)` (défendable en boucle) et `claim_combat_reward('campaign', 'c3_s3')` (recalculé, vérifié, unique).

## 7.3 Appels répétés

| Niveau | Mécanisme |
|---|---|
| Logique | `claim_ledger` — une réclamation, une clé |
| Débit | `CHECK (amount >= 0)` — jamais d'endettement |
| Volume | Compteur glissant par heure sur les combats |
| Anomalie | Journal des refus, consultable par l'admin |

---

# 8. Conservation des sauvegardes et progressions

## 8.1 Le filet de sécurité existe déjà

**Découverte importante :** le trigger `trg_archive_hero_save` (`0003:152`) archive automatiquement l'état **précédent** de chaque joueur dans `save_snapshots`, à chaque écriture, avec conservation des **10 dernières versions**.

```sql
IF TG_OP = 'UPDATE' AND NEW.save_json IS NOT DISTINCT FROM OLD.save_json THEN
  RETURN NEW;                        -- pas d'écriture : pas d'archive
END IF;
INSERT INTO save_snapshots (...) VALUES (OLD.user_id, OLD.save_json, ...);
```

**Conséquences pour la voie A :**

1. **chaque lot est réversible** : l'état d'avant est en base ;
2. **un trigger qui refuse** laisse la sauvegarde précédente intacte ;
3. **une bascule ratée en A5 est rattrapable** sur les 10 dernières versions.

**C'est le point qui rend la voie A sérieuse.** Sans ce trigger, chaque lot serait un pari.

## 8.2 Règles de sécurité pour l'implémentation

| Règle | Raison |
|---|---|
| **Ne jamais écrire `-` dans `player_resources`** | `CHECK` existant, mais aussi une régression silencieuse |
| **Toute nouvelle RPC validée sur `begin…rollback`** | méthode déjà éprouvée sur A1/A2/B1/B2/C1/C2/F1 |
| **Migration additive + `_down`** | convention du dépôt depuis 0008 |
| **Sauvegarde `sgv_backup_*` avant chaque lot** | déjà pratiquée en 0007 |
| **Aucune bascule sans compte pilote** | A5 est le seul lot qui peut perdre des données |

## 8.3 Le compte de test T1c

Le compte actuel est un compte **administrateur** — les droits y sont plus larges. **Tester A5 d'abord sur un compte ordinaire**, sinon la pilote ne prouve rien.

---

# 9. Dépendances entre systèmes

```
                    ┌─────────────────────┐
                    │  save_json (68 champs)│
                    └──────────┬──────────┘
                               │ écrit en bloc
        ┌──────────────────────┼──────────────────────┐
        │                      │                      │
   ┌────▼─────┐          ┌─────▼──────┐        ┌──────▼──────┐
   │ RESSOURCES│         │ PROGRESSION │        │   COMBAT    │
   │ silver    │◄────────│ level / xp  │───────►│ 6 modes     │
   │ rubies    │         │ training    │        │ récompenses │
   │ soulShards│         └─────┬───────┘        └──────┬──────┘
   │ honor     │               │                       │
   └────┬──────┘               │                       │
        │                      │                       │
   ┌────▼──────┐         ┌─────▼──────┐         ┌──────▼──────┐
   │  19 ACHATS │         │ CITADELLE  │         │   ÉNERGIE   │
   │ équipement │         │ bâtiments  │         │ coût d'entrée│
   │ mercenaires│         │ récolte    │         │ 4 sources   │
   │ montures   │         └────────────┘         └─────────────┘
   └───────────┘                │                      │
        │                       │                      │
        └───────────┬───────────┴──────────────────────┘
                    │
            ┌───────▼────────┐
            │  INVENTAIRE    │
            │ équipement     │
            │ gemmes         │
            │ cristaux (✅)   │
            └────────────────┘
```

## 9.1 Dépendances bloquantes

| Dépendance | Sens | Conséquence |
|---|---|---|
| **Énergie → Combat** | l'énergie est débitée **avant** le combat | brancher l'énergie avant les combats casserait la séquence |
| **Niveau → Récompenses** | les formules utilisent `state.level` | le serveur doit connaître le niveau **au moment** du combat |
| **Argent → 19 dépenses** | toute dépense vérifie le solde | A3 doit suivre A2, sinon le solde serveur est faux |
| **`applyResourceWallet` → tout** | il écrase les soldes serveur | **A5 ne peut passer qu'après A2 et A3** |
| **Citadelle → Argent + Éclats** | récolte en deux monnaies | une seule fonction serveur |

## 9.2 Le point de blocage circulaire à éviter

**Énergie débite avant le combat ; le combat crédite après.** Si l'énergie passe au serveur **avant** les combats, un échec de crédit laisse le joueur **débité sans récompense**.

**Ordre recommandé :** combats (A2) → dépenses (A3) → énergie. **Jamais l'inverse.**

Ce point justifie l'ordre de ton planning : F1 voie A d'abord, énergie ensuite.

---

# 10. Risques

| Risque | Gravité | Lot | Mitigation |
|---|---|---|---|
| Perte de progression en basculant `applyResourceWallet` | 🔴 **critique** | A5 | compte pilote + période d'observation |
| Rejeu de combat créditant deux fois | 🔴 critique | A2 | `claim_ledger` obligatoire |
| `grant_combat_rewards` branchée telle quelle | 🔴 critique | A2 | **réécrire, ne pas réutiliser** |
| Formule serveur ≠ formule client | 🟠 moyen | A2 | comparaison exhaustive avant bascule |
| Énergie débitée sans récompense | 🟠 moyen | ordre | combats avant énergie |
| Trigger rejetant une écriture légitime | 🟠 moyen | A4 | journal des refus + réglage progressif |
| Dépendance à l'ordre des lots | 🟠 moyen | global | chaque lot laisse un état cohérent |
| Test sur compte administrateur | 🟠 moyen | A5 | tester sur compte ordinaire |

---

# 11. Tests nécessaires

## 11.1 Par lot

| Lot | Tests | Critère de réussite |
|---|---|---|
| **A1** | rejeu de quête, refus serveur, coupure réseau | aucun crédit sur refus métier ; tolérance sur panne réseau |
| **A2** | 6 modes × 50 niveaux, rejeu, montants forgés | montants identiques au client ; rejeu refusé ; montants ignorés |
| **A3** | 19 dépenses × solde insuffisant × prix falsifié | refus serveur systématique ; aucun solde négatif |
| **A4** | `level: 99`, `purityPoints: 500`, écriture normale | refus des valeurs impossibles ; sauvegarde intacte ; latence nulle |
| **A5** | 20 actions sur compte pilote, comparaison pas à pas | zéro écart entre client et serveur |
| **A6** | écriture complète, écriture partielle, restauration | seuls les champs cosmétiques passent |

## 11.2 Tests transverses permanents

| Test | Fréquence |
|---|---|
| `npx tsc -b --noEmit` | chaque commit |
| `npm run build` | chaque commit |
| Non-régression sur sauvegarde réelle | chaque lot |
| `begin…rollback` sur chaque nouvelle RPC | avant migration réelle |
| Restauration depuis `save_snapshots` | une fois par lot |

---

# 12. Ce que je propose

**Valider le plan, puis démarrer par A1.**

**Pourquoi A1 :** c'est le seul lot qui apporte un gain de sécurité **immédiat**, avec **zéro risque de perte** et **zéro migration**. Il ferme le contournement de l'anti-doublon sans toucher à l'infrastructure.

**Et une question à trancher avant A2 :**

> **Les formules de récompense doivent-elles devenir des tables serveur ?**
>
> C'est le choix structurant du plan. Aujourd'hui elles vivent dans `content.ts` et `App.tsx`. Les recopier en SQL crée un **risque de divergence** futur (une formule modifiée d'un côté seulement).
>
> Une alternative : le serveur lit un **fichier de barème unique** exporté depuis `content.ts`. Plus sûr à long terme, plus lourd à mettre en place.

---

## Confirmations

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration Supabase | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `save_json` verrouillé | ❌ **non** |
| Trône touché | ❌ non |
| Clan touché | ❌ non |
| Systèmes déjà validés touchés | ❌ non |
| `main` | ❌ intacte — `7173923` |
| Arbre de travail | ✅ propre, HEAD `325ba5d` |
