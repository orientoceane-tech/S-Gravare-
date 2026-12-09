# A4 — Audit complet de l'attribution XP des sept modes

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · base `03c5103`
**NATURE :** **ANALYSE ET CONCEPTION — aucune implémentation.**

| Interdit | Respecté |
|---|---|
| Lecture seule | ✅ |
| Changement de code | ✅ **aucun** — arbre Git propre |
| Écriture SQL | ✅ **aucune** — une seule requête `GROUP BY` de contrôle |
| Migration | ✅ **aucune** |
| Déploiement | ✅ **aucun** |
| Appel de récompense réel | ✅ **aucun** |
| Création de projet Supabase | ✅ **aucune** |
| Modification de compte ou de sauvegarde | ✅ **aucune** |

---

# SYNTHÈSE — CINQ CONSTATS QUI DÉCIDENT DE LA CONCEPTION

| # | Constat | Preuve |
|---|---|---|
| **1** | **Aucun des sept modes n'attribue d'XP par le serveur.** Toute l'XP est créditée par `applyXpGain` à `App.tsx:827`, **en local**. | §1.1 |
| **2** | **Toute la chaîne de récompense tient en UNE fonction** : `handleFinishCombat` (`App.tsx:770`). Sept modes partagent un seul point d'écriture. | §1.2 |
| **3** | 🔴 **Le client est autoritaire sur l'XP de deux façons** : il écrit `save_json` **et** la colonne `heroes.level` en `upsert` (`supabaseCloud.ts:66-82`). **Un `hero_xp` alimenté côté serveur serait écrasé au prochain combat.** | §1.4 |
| **4** | 🔴 **Aucune idempotence côté client** : pas d'`opId`, pas de `combatId`. Le seul garde-fou est `reportedRef` (`CombatScreen.tsx:136`), **détruit au remontage du composant**. | §1.5 |
| **5** | 🔴 **La campagne est rejouable à l'infini, XP comprise.** L'XP est créditée **ligne 827** ; le contrôle `clearedStages` est **ligne 845**, et il ne bloque que `clearedStages`. | §2.1 |

> ## **Le constat 3 est le plus important.**
> **Brancher `claim_combat_reward` AVANT de fermer l'écriture client transformera une divergence en EFFACEMENT :**
> `hero_xp` crédite → le client réécrit `save_json` avec **ses** valeurs locales → **le gain serveur disparaît.**
> **C'est le scénario S2, mesuré ligne à ligne, pas supposé.**

---

# 1. PREUVES DE L'ATTRIBUTION XP ACTUELLE

## 1.1 Le point unique d'attribution

**`src/App.tsx:826-840` — le seul endroit où l'XP de combat est créditée :**

```ts
// Grant currencies & XP (plafonné au niveau 50 par progression.ts)
const progressed = applyXpGain(prev.level, prev.xp, combatCtx.rewards.xp);   // :827
const leveled = progressed.leveledTo;                                        // :828
if (leveled) {
  setLeveledUpTo(leveled);
  playSfx('levelup', prev.soundEnabled);
  next.energy = Math.max(next.energy, next.maxEnergy);   // ⚠️ recharge d'énergie gratuite
}
if (progressed.capped && prev.level < MAX_HERO_LEVEL) { ... }
next.level = progressed.level;      // :838
next.xp    = progressed.xp;         // :839
next.silver      += combatCtx.rewards.silver;       // :840
next.rubies      += combatCtx.rewards.rubies;       // :841
next.soulShards  += combatCtx.rewards.soulShards;   // :842
```

**Cette séquence est atteinte par les sept modes** — `applyXpGain` est **hors** de toutes les branches `combatCtx.mode === …` (celles-ci commencent à `:844`, `:866`, `:892`, `:900`, `:916`, `:931`, `:933`).

**Fichier d'implémentation : `src/engine/progression.ts`**
- `MAX_HERO_LEVEL = 50` — **`:8`**
- `xpForNextLevel(level)` — **`:82-88`** — `round(20 · level^1.29 · (1 + (level−29)·0,05 si level ≥ 30))`
- `applyXpGain(level, xp, gain)` — **`:104-125`** — boucle `while (lvl < 50)`, puis **`xpPool = 0` au plafond**

**Le calcul XP est identique au serveur :** `xp_for_next_level` en production porte la même formule (empreinte `493c5a76…`). **La courbe n'est pas à réinventer : elle est déjà des deux côtés.**

## 1.2 Un seul point d'entrée, sept modes

**`src/components/CombatScreen.tsx:518-532`** — `concludeBattle` appelle `onFinishCombat` **une seule fois**, protégé par `reportedRef` :

```ts
const concludeBattle = (won, finalDamage, finalTurn) => {
  setAutoMode(false);
  setFinished(won ? 'victory' : 'defeat');
  ...
  if (!reportedRef.current) {
    reportedRef.current = true;
    onFinishCombat({ victory: won, totalDamageDealt: finalDamage, turns: finalTurn });
  }
};
```

**`CombatResultPayload` (`CombatScreen.tsx:44-48`) ne contient QUE trois champs :**
`victory`, `totalDamageDealt`, `turns`.

> ## 🔴 **Il ne contient ni le mode, ni l'`stage_id`, ni l'identifiant de combat.**
> **Le serveur ne peut donc PAS valider un résultat avec ce contrat actuel. C'est le point de rupture de conception n° 1.**

## 1.3 Les conditions de victoire — deux régimes seulement

**`src/components/CombatScreen.tsx:502-504` :**

```ts
const won =
  simEnemies.every((e) => e.hp <= 0) ||
  (context.mode === 'worldboss' && simTotalDmg > 0);
```

| Régime | Modes | Condition |
|---|---|---|
| **Élimination totale** | `campaign`, `arena`, `revenge`, `throne`, `pit`, `raid` | **tous les ennemis à `hp <= 0`** |
| **Dégât > 0** | **`worldboss`** | **n'importe quel dégât suffit** |

**En cas de défaite : `App.tsx:776-781` — sortie immédiate, `arenaStreak = 0` si arène, aucune autre récompense.**

> ⚠️ **`worldboss` est un mode « victoire automatique ».** Un joueur qui inflige 1 dégât est « victorieux » et reçoit **l'intégralité** de `220 + niveau×35` XP. **Toute validation serveur devra en tenir compte : la notion de « victoire » n'a pas le même sens selon le mode.**

## 1.4 🔴 Le client est autoritaire — les deux chemins d'écrasement

### Chemin A — `syncHeroToCloud` (`src/lib/supabaseCloud.ts:59-86`)

```ts
const { error } = await sb.from('heroes').upsert({
  user_id: user.id, hero_name, clan_tag, lineage, class_id, gender,
  level: state.level,            // ← écrase heroes.level
  honor, power, atk, max_hp, def, crit,
  save_json: state,              // ← écrase save_json EN ENTIER
  updated_at: new Date().toISOString(),
}, { onConflict: 'user_id' });
```

**Appelé à :**
- **`App.tsx:938`** — **dans `handleFinishCombat`, immédiatement après le crédit XP** 🔴
- `CloudAccountModal.tsx:98` et `:122`

> **`App.tsx:938` est la ligne la plus dangereuse du système pour cette mission.** À chaque fin de combat, le client **réécrit `save_json` et `level`** avec ses propres valeurs recalculées localement.

### Chemin B — `pushCloudSave` (autosave **4 s**, `useCloudSave.ts:21`)

`useCloudSave.ts:88`, `:164`, `:190`, `:213` → `pushCloudSave` (`cloudSaveService.ts:187/196/203`) → même `upsert` de `save_json`.

### Pourquoi c'est bloquant pour `hero_xp`

| Étape | Ce qui se passe | Résultat |
|---|---|---|
| 1 | `claim_combat_reward` crédite `hero_xp` : **146 → 221** | `hero_xp` **correct** |
| 2 | Le client, lui, calcule **localement** à partir de son `save_json` | `save_json.xp` **correct aussi** |
| 3 | **Mais si les deux divergent d'un seul point**, `App.tsx:938` réécrit `save_json` **avec la valeur locale** | **le serveur perd la main** |
| 4 | L'appel serveur **échoue** (réseau) et le repli local crédite | `save_json` **+75**, `hero_xp` **inchangé** → **divergence** |
| 5 | Au combat suivant, `hero_xp` fait autorité et **écrase** `save_json` | 🔴 **le gain local est perdu** |

> **C'est exactement le scénario S2 déjà documenté. Cette mission le confirme par les lignes, pas par principe.**

## 1.5 🔴 Aucune idempotence côté client

**Recherche exhaustive dans `src/` : `opId`, `combatId`, `combat_id`, `appliedSaleIds`, `claimedQuestIds`, `idempot` → 0 occurrence** (hors un commentaire à `App.tsx:140`).

| Mécanisme | Présent ? | Portée |
|---|---|---|
| `reportedRef` (`CombatScreen.tsx:136`) | ✅ | **mémoire du composant — perdu au remontage** |
| `claim_ledger` (clé primaire) | ✅ **serveur** | **jamais alimenté par un combat** |
| Un identifiant de combat persistant | ❌ | — |

**`claim_combat_reward` exige un `p_combat_id uuid` (`BAD_COMBAT_ID` si `NULL`) — et le client n'en produit aucun.**

> **Conséquence : le contrat actuel rend le branchement IMPOSSIBLE sans ajouter un identifiant de combat côté client.**

## 1.6 Les synchronisations avec `save_json`

| Déclencheur | Fichier | Écrit |
|---|---|---|
| **Fin de combat** | `App.tsx:938` | **`save_json` + `level`** 🔴 |
| Autosave périodique (4 s) | `useCloudSave.ts:88/164/190/213` | `save_json` |
| Connexion / changement de compte | `CloudAccountModal.tsx:98/122` | `save_json` |
| **Serveur — crédit de combat** | `claim_combat_reward`, étape 11 | **`save_json` `{xp}`,`{level}` + `level`** |
| Serveur — vente | `sell_items` | `save_json` `{inventory}` |
| Serveur — choix moral | `claim_moral_reward` | `save_json` `{decidedBossShards}`,`{purityPoints}`,`{corruptionPoints}` |

> **Deux écrivains sur les mêmes champs `{xp}` et `{level}` : le client (`:938`) et le serveur (`claim_combat_reward`). Aucun arbitrage entre eux. C'est le cœur du problème de conception.**

---

# 2. CARTOGRAPHIE DES SEPT MODES

## 2.1 Tableau maître

| | **campaign** | **arena** | **revenge** | **throne** | **worldboss** | **pit** | **raid** |
|---|---|---|---|---|---|---|---|
| **Déclencheur** | `handleStartCampaignStage` `App.tsx:447` | `handleFightArenaRival` `:484` | `handleRevengeLog` `:523` | `handleChallengeThrone` `:578` | `handleAttackWorldBoss` `:634` | `handleEnterPitFloor` `:672` | `handleRaidFortress` `:723` |
| **`mode` posé à** | `:460` | `:493` | `:532` | `:588` | `:643` | `:690` | `:738` |
| **`stageId` posé ?** | ✅ **`:463`** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Coût énergie** | `stage.energyCost` `:448` (5→10) | **4** `:485` | **4** `:524` | **6** `:579` | **8** `:635` | **6** `:673` | **6** `:726` |
| **Victoire** | élimination totale | élimination | élimination | élimination | **dégât > 0** | élimination | élimination |
| **Formule XP** | `stage.rewards.xp × (1,8 si cauchemar)` `:473` | **`65 + level×18`** `:512` | **`110 + level×25`** `:567` | **`200 + level×30`** `:607` | **`220 + level×35`** `:662` | **`120 + fl×40`** `:712` | **`140 + level×25`** `:760` |
| **Lieu du crédit XP** | **`App.tsx:827`** | **`:827`** | **`:827`** | **`:827`** | **`:827`** | **`:827`** | **`:827`** |
| **Argent** | `×1,8` `:474` | `rival.silverReward` | `(180+lv×65)×1,5` | `550+lv×80` | `550+lv×90` | `180+fl×95` | `fort.silverLoot×(1+lv×0,15)` |
| **Diamants** | `×1,8` `:475` | **6** | **12** | **30** | **20** | **8+fl×2** | **10** |
| **Éclats** | `×1,8` `:476` | **6** | **12** | **25** | **22** | `10+fl×4` | `fort.shardLoot` |
| **Honneur** | — | `rival.honorReward` `:866` | **65** `:892` | **90** `:900` | — | — | — |
| **Autre récompense** | `clearedStages` `:845` · moral `:852` | `arenaWins`, `arenaStreak` `:868-869` | `defenseLogs.revenged` `:896` | **`isThroneKing`, `throneStoredRubies=6`** `:901` | `worldBossHp`, `+80 rubis` si tué | `pitFloor += 1` `:932` | `raidsWon += 1` `:934` |
| **Idempotence** | 🔴 **AUCUNE** (voir §2.2) | 🔴 aucune | 🟠 `revenged` (cosmétique) | 🟠 `isThroneKing` (état, pas une limite) | 🟠 `worldBossAttacksToday` **incrémenté, jamais vérifié** | 🔴 aucune | 🔴 aucune |
| **Appel serveur** | ❌ **aucun** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Sync `save_json`** | `:938` | `:938` | `:938` | `:938` | `:938` | `:938` | `:938` |
| **Risque de double attribution** | 🔴 **rejouable à l'infini** | 🟠 farm illimité (énergie) | 🟠 farm illimité | 🟠 farm illimité | 🟠 **« victoire » à 1 dégât** | 🟠 illimité | 🟠 illimité |

## 2.2 Campaign — le risque le plus concret

**`App.tsx:826-846`, ordre exact :**

```
:827  const progressed = applyXpGain(prev.level, prev.xp, combatCtx.rewards.xp);   ← XP CRÉDITÉE
:838  next.level = progressed.level;
:839  next.xp    = progressed.xp;
:845  if (!next.clearedStages.includes(combatCtx.stageId)) {                       ← SEULEMENT ICI
:846    next.clearedStages = [...next.clearedStages, combatCtx.stageId];           ← bloqué si déjà fait
```

> ## 🔴 **La garde `clearedStages` protège l'avancement du récit, pas la récompense.**
> **Rejouer une étape déjà terminée crée `schedaedStages` inchangé, MAIS :**
> **— l'XP est créditée (`:827`),**
> **— l'argent, les diamants et les éclats sont crédités (`:840-842`),**
> **— le butin et les gemmes sont tirés (`:787`, `:801`).**
>
> **Aucune limite de farm : `c1_s1` (5 énergie → 75 XP) peut être rejoué indéfiniment.**
> **Et à chaque niveau gagné, `:832` recharge l'énergie AU MAXIMUM — ce qui alimente la boucle.**

**Réponses aux neuf questions de la mission pour ce mode :**

| Question | Réponse |
|---|---|
| Déclencheur de fin | `concludeBattle` → `onFinishCombat` (`CombatScreen:518`) |
| Calcul XP actuel | `Math.round(stage.rewards.xp * (nightmare ? 1.8 : 1.0))` `:473` |
| Lieu de l'ajout | **`App.tsx:827`** |
| Victoire / défaite | élimination totale / `:776` sortie sans récompense |
| Récompenses | XP, argent, diamants, éclats, butin, `clearedStages`, choix moral |
| Idempotence | **aucune sur la récompense** — `clearedStages` seulement |
| Sync `save_json` | `:938` + autosave 4 s |
| Appel serveur | **aucun** |
| Double attribution | **rejouable à volonté** |

## 2.3 Arena & Revenge

| | arena | revenge |
|---|---|---|
| Récompense honneur | `:866` `next.honor += rewards.honor \|\| 30` | `:892` `\|\| 60` |
| Compteur | `arenaWins += 1`, `arenaStreak += 1` `:868-869` | `arenaWins += 1` `:893` |
| Journal de défense | `defenseLogs` — **35 % de contre-attaque simulée** `:871-887` | marque `revenged: true` `:896` |
| **Aucun appel serveur** | ❌ | ❌ |

> ⚠️ **`arena_logs` existe en base (`0001`) mais n'est JAMAIS écrite par le client.** Les `defenseLogs` restent dans `save_json`. **Le « combat d'arène contre un vrai joueur » est simulé localement.**

## 2.4 Throne & Worldboss

| | throne | worldboss |
|---|---|---|
| Récompense d'état | **`isThroneKing = true`, `throneStoredRubies = 6`** `:901-902` | `worldBossHp`, `worldBossTotalDmgDealt`, `worldBossAttacksToday` `:917-919` |
| Bonus | `honor += 90` `:903` | **`+80 rubis` si le boss tombe** `:924` |
| **`worldBossAttacksToday`** | — | **incrémenté `:919`, JAMAIS comparé à une limite** 🔴 |
| Victoire | élimination | **dégât > 0** `CombatScreen:504` |

> 🔴 **`worldBossAttacksToday` est un compteur qui ne sert à rien : aucune condition ne le lit.** Le « nombre d'attaques par jour » n'est pas limité côté code — **seule l'énergie (8 par attaque) freine.**

## 2.5 Pit & Raid

| | pit | raid |
|---|---|---|
| Progression | `pitFloor += 1` `:932` | `raidsWon += 1` `:934` |
| **Plafond** | **aucun** — `PitView.tsx:13` dit « `pitFloor` est lu, jamais écrit » (lecture d'affichage) ; l'écriture est `:932` | aucun |
| XP | `120 + fl×40` `:712` — **croît indéfiniment avec `fl`** | `140 + level×25` |
| Sync `save_json` | `:938` | `:938` |

> ⚠️ **`pitFloor` n'a pas de borne : `fl` peut croître sans limite, et `xp = 120 + fl×40` avec lui.**
> **Le plafond serveur `rewardXp = 6500` (`game_caps`) borne l'étage le plus riche, mais `fl×40` le dépasserait vers `fl ≈ 160`.**

## 2.6 Les plafonds réels en base — mesurés

```sql
game_caps : heroLevel = 50 · rewardXp = 6500 · rewardSilver = 15000
            rewardRubies = 150 · rewardShards = 120
```

> **⚠️ Ces plafonds sont libellés « max étage `c5_s3` » — ce sont des plafonds de CAMPAGNE.**
> **Aucun plafond n'existe pour les six autres modes.** `claim_combat_reward` ne lit d'ailleurs **aucun** `game_caps`.

---

# 3. LA FONCTION SERVEUR ACTUELLE

## 3.1 Ce que la fonction vivante fait réellement

**Signature : `claim_combat_reward(p_combat_id uuid, p_stage_id text, p_nightmare boolean DEFAULT false) → jsonb`**
`VOLATILE` · `SECURITY DEFINER` · `SET search_path TO 'public'` · `md5(pg_get_functiondef) = 4b9455110d51d1d378ef810d5397eef3`

**Relations référencées (mesuré) :** `campaign_stages`, `claim_ledger`, `hero_xp`, `heroes`, `player_resources`, `xp_for_next_level`.

| # | Étape | Ligne du corps | Validation |
|---|---|---|---|
| 1 | `me := auth.uid()` | — | **`AUTH_REQUIRED`** |
| 2 | `p_combat_id IS NULL` | — | **`BAD_COMBAT_ID`** |
| 3 | `SELECT * INTO v_stage FROM campaign_stages WHERE stage_id = p_stage_id` | — | **`UNKNOWN_STEP`** |
| 4 | `INSERT INTO claim_ledger` + `EXCEPTION unique_violation` | — | **`ALREADY_CLAIMED`** |
| 5 | `v_mult := 1.8 si nightmare` | — | — |
| 6 | `v_xp = v_stage.reward_xp × v_mult` etc. | — | — |
| 7 | `INSERT player_resources (silver, rubies, soulShards) ON CONFLICT DO UPDATE` | — | — |
| 8 | `INSERT hero_xp (user_id,xp,level) VALUES (me,0,1) ON CONFLICT DO NOTHING` | — | — |
| 9 | `SELECT xp, level INTO v_cur_xp, v_cur_lvl … FOR UPDATE` | — | — |
| 10 | `WHILE v_lvl < 50` sur `xp_for_next_level` | **`< 50` codé en dur** | — |
| 11 | `UPDATE hero_xp SET xp, level, updated_at` | — | — |
| 12 | `UPDATE heroes SET save_json jsonb_set {xp},{level}, level = v_lvl` | — | — |
| 13 | `RETURN jsonb` + `wallet` | — | — |

## 3.2 Les validations spécifiques à la campagne — c'est le point bloquant

| Validation | Effet sur les six autres modes |
|---|---|
| **`stage_id` doit exister dans `campaign_stages` (15 lignes)** | 🔴 **`arena`, `revenge`, `throne`, `worldboss`, `pit`, `raid` n'ont AUCUN `stage_id`** → **`UNKNOWN_STEP` systématique** |
| `p_nightmare` ne s'applique qu'au multiplicateur | la campagne cauchemar est le seul mode « boosté » |
| Le montant est **lu depuis `campaign_stages`**, jamais reçu du client | ✅ **bonne propriété à conserver** |

> ## **La fonction est intrinsèquement un « crédit d'étage de campagne ». Elle n'a aucune notion de mode.**
> **La brancher telle quelle sur les sept modes est IMPOSSIBLE : six sur sept renverraient `UNKNOWN_STEP`.**

## 3.3 Ce qui manque à la fonction, pour les sept modes

| Besoin | Présent ? |
|---|---|
| Connaître le **mode** | ❌ aucun paramètre |
| Valider un **résultat** (dégâts, victoire) | ❌ `totalDamageDealt` et `turns` **ne sont jamais transmis** |
| Déduplication par **identifiant de combat** | ✅ `p_combat_id` + `claim_ledger` — **mais le client n'en produit aucun** |
| Lire un **plafond** | ❌ `game_caps` n'est jamais lu |
| Gérer le **cas `worldboss` (victoire à 1 dégât)** | ❌ |
| Créditer l'**honneur** | ❌ `honor` est une ressource de `resource_catalog` — **jamais créditée par la fonction** |

## 3.4 Les différences entre la fonction vivante et `0009_server_ledger.sql`

**Mesure par diff mot à mot normalisé (insensible aux espaces) :**

| Élément | `0009_server_ledger.sql` | **Production (= registre `v2_combat_reward`)** |
|---|---|---|
| Déclaration | `v_xp_row public.hero_xp;` | *(supprimée)* |
| Déclaration | `v_leveled int;` | `v_cur_xp bigint; v_cur_lvl int; v_old_lvl int;` |
| Lecture | **`SELECT * INTO v_xp_row … FOR UPDATE`** | **`SELECT xp, level INTO v_cur_xp, v_cur_lvl … FOR UPDATE`** |
| Pool | `v_pool := v_xp_row.xp + v_xp;` | `v_pool := v_cur_xp + v_xp;` |
| Retour | `'leveled_up', v_leveled > v_xp_row.level` | `'leveled_up', v_lvl > v_old_lvl` |
| Empreinte `code_md5` | `b666c1825459ee7403b51a9a1aabe9d0` | **`d318db4c0267530e8be5e55a120c4076`** |

**Preuve indépendante :** le `statements` du registre pour `20261202081134 v2_combat_reward` contient **`v_cur_xp`** (`true`) et **ne contient pas `v_xp_row`** (`false`).

> ## 🔴 **`0009` est PÉRIMÉ. Il ne doit JAMAIS être rejoué : il réécrirait la fonction de production, écraserait la courbe XP vivante et créerait des tables absentes du registre.**
> **Toute la conception doit partir de `pg_get_functiondef`, jamais de `0009`.**

---

# 4. ARCHITECTURE SERVEUR PROPOSÉE

## 4.1 Principe directeur

> **Le serveur devient autoritaire sur l'XP et les soldes ; le client ne fait plus que DEMANDER et AFFICHER.**
> **Mais — et c'est la contrainte de cette mission — pas de bascule globale.**

**Trois invariants non négociables :**

1. **Une récompense par combat** — identifiée par un `combat_id` produit par le client, **clé primaire de déduplication**.
2. **Le montant ne vient jamais du client** — il est **calculé par le serveur** depuis une source de vérité (catalogue ou règle).
3. **Le serveur écrit `hero_xp` ET `save_json` dans la MÊME transaction** — jamais l'un sans l'autre.

## 4.2 Le contrat manquant — `combat_id` et `mode`

**Le contrat actuel (`CombatResultPayload`) ne permet aucune validation. Il doit gagner quatre champs :**

| Champ | Rôle | Pourquoi |
|---|---|---|
| **`combatId`** | uuid v4 généré **au DÉBUT du combat** | **clé d'idempotence** — un rejeu réseau renvoie `ALREADY_CLAIMED`, pas un second crédit |
| **`mode`** | `campaign` \| `arena` \| … | **le serveur doit savoir quelle règle appliquer** |
| **`stageId`** | présent **uniquement** pour `campaign` | l'étage est la source du montant |
| **`victory`** | booléen | **le serveur doit refuser une défaite** |
| **`combatRef`** | identifiant de la cible (rival, donjon, étage de fosse, forteresse) | permet de **valider la cible**, pas seulement le mode |

> ## ⚠️ **`combatId` doit être généré au DÉBUT du combat, pas à la fin.**
> **S'il était généré à la fin, un rejeu après perte de réponse produirait un NOUVEL identifiant → double crédit.**
> **C'est la règle qui ferme la « réponse perdue » documentée à `App.tsx:135-146`.**

## 4.3 Le calcul du montant — une table de règles serveur

**Les sept formules existent déjà, en client. Elles doivent devenir des DONNÉES serveur, pas du code.**

| Mode | Formule (à figer côté serveur) | Source du paramètre |
|---|---|---|
| `campaign` | `stage.reward_xp × (1,8 si cauchemar)` | **`campaign_stages`** ✅ existe |
| `arena` | `65 + niveau × 18` | **niveau serveur** (`hero_xp.level`) |
| `revenge` | `110 + niveau × 25` | idem |
| `throne` | `200 + niveau × 30` | idem |
| `worldboss` | `220 + niveau × 35` | idem |
| `pit` | `120 + étage × 40` | **étage validé serveur** |
| `raid` | `140 + niveau × 25` | idem |

**Recommandation : une table `combat_modes`** (à créer en phase ultérieure, **pas maintenant**) :

```
combat_modes(
  mode text PRIMARY KEY,
  base_xp int NOT NULL,
  per_level_xp int NOT NULL,
  per_step_xp int NOT NULL,        -- pour pit (étage)
  max_xp int NOT NULL,             -- plafond par combat
  requires_stage boolean NOT NULL, -- true pour campaign seulement
  victory_rule text NOT NULL,      -- 'elimination' | 'any_damage'
  base_silver bigint, per_level_silver bigint, ...
)
```

> **Pourquoi une table et non du code :** ajouter un mode ou ajuster une formule ne devient **plus un `CREATE OR REPLACE FUNCTION`** — donc **plus une modification de fonction critique**. C'est le même raisonnement qui a fait choisir `text + CHECK` plutôt qu'un `enum` pour `source`.

**⚠️ Aucune courbe XP n'est inventée.** La courbe de niveau reste `xp_for_next_level` (production, `493c5a76…`) — **identique à `progression.ts:82-88`**. **Les valeurs de `game_caps` ne sont pas remplacées.**

## 4.4 La séparation XP / ressources / autres récompenses

| Couche | Contenu | Autorité proposée |
|---|---|---|
| **XP** | `hero_xp.xp`, `hero_xp.level`, `save_json.{xp}`, `save_json.{level}` | **serveur seul** |
| **Ressources fongibles** | `player_resources` : `silver`, `rubies`, `soulShards`, **`honor`** | **serveur seul** |
| **État de progression** | `save_json.{clearedStages}`, `{pitFloor}`, `{arenaWins}`, `{raidsWon}`, `{isThroneKing}`, `{worldBoss*}` | **serveur, mais validation par mode** |
| **Récompenses aléatoires** | butin d'équipement, gemmes (`Math.random()`) | 🔴 **NON DÉTERMINISTES — voir §6.4** |

> ## ⚠️ **Point mesuré important : `honor` existe DANS LES DEUX MONDES.**
> **`resource_catalog` contient `honor`, et la prod a une ligne `player_resources.resource_id = 'honor'` (mesuré : 4 ressources présentes — `honor`, `rubies`, `silver`, `soulShards`).**
> **MAIS l'honneur de combat est crédité dans `save_json.honor` (`App.tsx:866/892/900`).**
> **→ l'honneur est suivi dans deux endroits sans arbitrage. `claim_combat_reward` ne le crédite jamais. À trancher (§7, Q4).**

## 4.5 Le multiplicateur cauchemar — une validation manquante

**`p_nightmare` est un booléen choisi par le client. Le serveur l'accepte tel quel et applique ×1,8.**

> **Un client modifié pourrait demander `nightmare = true` sur une étape qu'il n'a jamais terminée en cauchemar.**
> **La conception doit valider : `nightmare` exige que `save_json.nightmareClearedStages` contienne... ou plutôt que l'étape soit réellement débloquée en cauchemar.**
> **Ce n'est pas corrigé aujourd'hui. À porter au contrat serveur.**

## 4.6 La gestion des erreurs sans perte de progression

**Le problème mesuré (`App.tsx:135-146`, commentaire du code lui-même) :**

> *« Si le serveur valide une récompense et que la réponse ne parvient pas au client, l'appel tombe en `unreachable` et le repli local crédite à nouveau. Résultat possible : un crédit en base ET un crédit dans la sauvegarde. »*

**Ce que `combatId` règle, et ce qu'il ne règle pas :**

| Situation | Avec `combatId` fixe (généré au début) |
|---|---|
| Réponse perdue après crédit serveur | ✅ **rejeu → `ALREADY_CLAIMED` → le client ne crédite PAS localement** |
| Serveur injoignable au premier appel | ✅ le client **ne crédite rien** (mais le joueur attend) |
| Combat terminé sur un autre appareil | ✅ **même `combatId`** → pas de double |

**Recommandation : trois états explicites, pas deux.**

| État | Action client |
|---|---|
| `ok` | afficher la récompense serveur ; **ne rien recalculer** |
| `ALREADY_CLAIMED` | **afficher l'état serveur actuel** ; ne rien créditer |
| `unreachable` / `refused` | **mettre en file d'attente locale** avec le `combatId` ; **ne PAS créditer** ; rejouer plus tard |

> **⚠️ Ne pas créditer localement en cas d'échec est un CHOIX qui peut mécontenter un joueur hors ligne.**
> **C'est un arbitrage produit, pas technique. Il appartient au propriétaire du jeu (§7, Q2).**

## 4.7 Compatibilité avec les 100 niveaux — **et l'obstacle mesuré**

**Tu demandes une compatibilité avec la table XP 100 niveaux déjà validée.**

| Élément à changer | Emplacement | Nature |
|---|---|---|
| `CHECK level 1..50` | **`hero_xp_level_check`** en base | **contrainte** |
| `xp_for_next_level` : `if p_level >= 50 … RETURN 0` | corps de la fonction | fonction |
| `WHILE v_lvl < 50` | **corps de `claim_combat_reward`, codé en dur** | 🔴 **fonction critique** |
| `MAX_HERO_LEVEL = 50` | **`progression.ts:8`** | client |
| Courbe : 99 paliers | `xp_for_next_level` | fonction |

> ## 🔴 **L'obstacle que cette mission met au jour : `WHILE v_lvl < 50` est CODÉ EN DUR dans le corps de `claim_combat_reward`.**
> **Passer à 100 niveaux exigera un `CREATE OR REPLACE FUNCTION public.claim_combat_reward` — ce que la migration `0016` évite précisément.**
>
> **Recommandation : extraire ce plafond AVANT, en lisant `game_caps.heroLevel` (qui vaut 50 aujourd'hui) au lieu de la constante.**
> **Mais cela modifie la fonction critique → à planifier, pas à improvisier.**
> **Alternative plus sûre : garder 50 et ne lancer les 100 niveaux qu'après stabilisation. La conception doit rester compatible, pas nécessairement l'implémenter.**

---

# 5. PROTECTION DES ANCIENNES SAUVEGARDES — amorçage théorique

> **⚠️ PROCÉDURE THÉORIQUE. Rien de ce qui suit n'est à exécuter.**
> **Le compte `be4a0110-818f-4a88-9c2f-a03a7512ef2d` (niveau 9 / XP 146) est le CAS DE RÉFÉRENCE DOCUMENTAIRE. Il ne doit JAMAIS servir de compte de test.**

## 5.1 Récupérer le niveau et l'XP historiques

**Source unique de vérité actuelle : `heroes.save_json`.** Mesuré sur le compte de référence :

| Élément | Valeur mesurée |
|---|---|
| `heroes.level` | **9** |
| `save_json.level` | **9** |
| `save_json.xp` | **146** |
| `hero_xp` | **0 ligne** |
| `save_json` | **62 clés** |

**Règle de lecture :**
```
level_backfill := coalesce( (save_json->>'level')::int, heroes.level, 1 )
xp_backfill    := coalesce( (save_json->>'xp')::bigint, 0 )
```
**Puis contraindre : `level_backfill BETWEEN 1 AND 50` · `xp_backfill >= 0` · et si `level_backfill = 50` alors `xp_backfill = 0`** (règle du plafond, `progression.ts:122`).

## 5.2 Éviter les doublons

**Trois protections cumulatives :**

| # | Protection | Effet |
|---|---|---|
| 1 | **`INSERT … ON CONFLICT (user_id) DO NOTHING`** | une seule ligne par compte — la PK `hero_xp_pkey` l'impose |
| 2 | **`WHERE NOT EXISTS (SELECT 1 FROM hero_xp WHERE user_id = …)`** | rend l'intention lisible **et** évite un `ON CONFLICT` silencieux |
| 3 | **`RETURNING` + comptage** | **mesurer combien de lignes ont été créées** — attendu : **exactement celles qui manquaient** |

**⚠️ Ne PAS filtrer la source avec `save_json ? 'xp'`** : un compte sans XP explicite a **0 XP légitime**, pas une absence de donnée. **La distinction se fait par `coalesce`, pas par un `WHERE`.**

## 5.3 Traiter une divergence

**Divergences possibles, et l'arbitrage proposé :**

| Cas | Situation | Arbitrage |
|---|---|---|
| **A** | `hero_xp` **absente** | **créer** depuis `save_json` |
| **B** | `hero_xp` **présente**, valeurs **identiques** à `save_json` | **ne rien faire** |
| **C** | `hero_xp` **présente**, valeurs **inférieures** | 🟠 **conserver `hero_xp`, MAIS journaliser** — ne jamais écraser sans arbitrage |
| **D** | `hero_xp` **présente**, valeurs **supérieures** | ✅ **conserver `hero_xp`** (progression acquise) |
| **E** | `hero_xp` **présente**, `level` divergent de `save_json.level` | 🔴 **NE RIEN ÉCRIRE — remonter à l'arbitrage humain** |

> ## **Le cas E est une règle, pas un cas d'école : une divergence de NIVEAU ne se répare pas automatiquement.**
> **C'est l'application directe de ta correction antérieure : « l'égalité de valeurs n'est pas une preuve d'identité de ligne ».**
> **Et sans provenance fiable, la recommandation reste : NE PAS effectuer de suppression automatique ultérieure.**

## 5.4 Préserver une progression supérieure

**Règle unique et non négociable :**

```
niveau_final := GREATEST( niveau hero_xp existant , niveau save_json )
```
**Jamais `LEAST`. Jamais un écrasement « pour cohérence ».**
**Une progression supérieure dans l'un des deux référentiels est une progression ACQUISE — elle ne se perd pas au nom de la cohérence.**

## 5.5 Empêcher tout écrasement de `save_json`

**L'amorçage doit être en LECTURE SEULE sur `heroes`.** Trois garanties :

| Garantie | Moyen |
|---|---|
| Aucune écriture sur `heroes` | la transaction ne contient **aucun `UPDATE public.heroes`** — vérifiable par lecture du SQL |
| Aucun déclenchement de `trg_archive_hero_save` | **il est `BEFORE UPDATE` seulement** → **aucun `UPDATE` = aucun trigger = aucun snapshot** ✅ |
| Empreinte de `heroes` inchangée | comparer `md5(string_agg(…))` **avant et après** |

> **Point mesuré : `trg_archive_hero_save` est `BEFORE UPDATE ON public.heroes` (`tgtype = 19`).**
> **Un `INSERT` dans `hero_xp` ne le déclenche pas. C'est ce qui rend l'amorçage structurellement sûr pour `save_json`.**

## 5.6 Vérifier la conservation exacte, avant et après

**Contrôles exigibles — sur les lignes, pas sur les impressions :**

| # | Contrôle | Attendu |
|---|---|---|
| 1 | **(user_id, save_json->>'level', save_json->>'xp', heroes.level, save_json md5)** relevés **avant** | référence |
| 2 | **Les mêmes, après** | **strictement identiques** |
| 3 | `count(*) FROM heroes` | **identique** |
| 4 | `count(*) FROM save_snapshots` | **identique** (aucun trigger déclenché) |
| 5 | `hero_xp` : lignes créées | **= nombre de comptes sans ligne** |
| 6 | Pour chaque ligne créée : `level = nivel_backfill` **et** `xp = xp_backfill` | **égalité exacte** |
| 7 | `source = 'legacy_backfill'` | **sur 100 % des lignes créées** |
| 8 | `player_resources`, `crystal_wallets`, `claim_ledger` | **inchangés** |

---

# 6. RISQUES IDENTIFIÉS

| # | Risque | Gravité | Preuve |
|---|---|---|---|
| **R1** | **Le client écrase `save_json` et `level` à chaque combat** | 🔴 | `App.tsx:938` · `supabaseCloud.ts:66-82` |
| **R2** | **Aucune idempotence client** — `reportedRef` perdu au remontage | 🔴 | `CombatScreen.tsx:136` |
| **R3** | **La campagne est rejouable à l'infini, XP comprise** | 🔴 | XP `:827` **avant** le contrôle `:845` |
| **R4** | **6 modes sur 7 renverraient `UNKNOWN_STEP`** | 🔴 | `claim_combat_reward` exige un `stage_id` de `campaign_stages` |
| **R5** | **`worldboss` : « victoire » à 1 dégât, récompense pleine** | 🟠 | `CombatScreen.tsx:504` |
| **R6** | **`worldBossAttacksToday` incrémenté, jamais vérifié** | 🟠 | `App.tsx:919` |
| **R7** | **`pitFloor` sans plafond → `xp = 120 + fl×40` croît indéfiniment** | 🟠 | `App.tsx:712`, `:932` |
| **R8** | **`p_nightmare` accepté du client sans validation d'accès** | 🟠 | corps de la fonction |
| **R9** | **`honor` suivi dans `save_json` ET `player_resources`** | 🟠 | mesuré : `honor` présent dans `player_resources` |
| **R10** | **Le butin et les gemmes sont non déterministes et locaux** | 🟠 | `Math.random()` `:787`, `:801` |
| **R11** | **`WHILE v_lvl < 50` codé en dur → les 100 niveaux exigent de modifier la fonction critique** | 🔴 | corps, étape 10 |
| **R12** | **Une récompense gagnée par niveau recharge l'énergie au maximum** | 🟠 | `App.tsx:832` — alimente la boucle de farm |
| **R13** | **`arena_logs` jamais écrite** : l'arène est simulée localement | 🟠 | recherche : 0 écriture |
| **R14** | **Risque d'écrasement simultané** : `App.tsx:938` dans le `setState` → **2 `upsert` sous `StrictMode`** | 🟠 | déjà documenté A6 |

---

# 7. ORDRE DE MISE EN ŒUVRE

## 7.1 La chaîne de dépendances — et ce qui ne peut pas être inversé

```
(1) SÉCURISER LES SAUVEGARDES
     └─ réduire les chemins d'écrasement client (App.tsx:938, autosave)
        SINON tout ce qui suit est annulé à chaque combat.
                 │
                 ▼
(2) AMORCER hero_xp                                   ← CONDITION, pas remplacement
     └─ procédure §5, source = 'legacy_backfill'
        SANS elle, le premier crédit serveur REPART DE ZÉRO.
                 │
                 ▼
(3) CONTRAT SERVEUR DES SEPT MODES
     └─ combatId, mode, stageId, victory, combatRef   + table combat_modes
        SANS lui, la fonction ne peut valider aucun résultat.
                 │
                 ▼
(4) IDEMPOTENCE BOUT EN BOUT
     └─ combatId généré AU DÉBUT · claim_ledger · trois états (ok / ALREADY_CLAIMED / unreachable)
                 │
                 ▼
(5) TESTS ISOLÉS
     └─ projet temporaire · T1→T10 (mission A3) · les 7 modes ajoutés
                 │
                 ▼
(6) BRANCHEMENT PROGRESSIF — UN MODE À LA FOIS
     └─ ordre proposé : campaign → arena → revenge → throne → pit → raid → worldboss
        (worldboss EN DERNIER : sa règle de victoire est la plus permissive)
                 │
                 ▼
(7) SUPPRESSION DE L'ATTRIBUTION LOCALE — mode par mode, après preuve
     └─ App.tsx:827 ne s'applique QU'AUX modes déjà branchés et validés
```

## 7.2 Les trois inversions interdites

| Inversion | Ce qui se passe |
|---|---|
| **Brancher (6) avant (1)** | le client réécrit `save_json` → **le crédit serveur est effacé** à chaque combat |
| **Brancher (6) avant (2)** | `hero_xp` vide → **la progression repart de zéro** (T9 de la mission A3 le démontre) |
| **Supprimer (7) avant (5)** | si le serveur échoue, **le joueur ne reçoit rien** et n'a aucun repli |

## 7.3 Aucune bascule globale

> **Chaque étape est réversible et partielle.**
> **Le mode `campaign` est le seul à pouvoir être branché en premier** — c'est le seul dont le montant vient déjà d'une table serveur (`campaign_stages`).
> **`worldboss` doit être le dernier** : sa victoire à 1 dégât rend toute validation de résultat difficile à définir.

---

# 8. CRITÈRES DE VALIDATION PAR ÉTAPE

| Étape | Critère de passage |
|---|---|
| **(1) Sauvegardes** | **un combat terminé ne fait plus qu'UN `upsert` de `save_json`** · `StrictMode` ne produit pas de double écriture · aucune sauvegarde récente écrasée |
| **(2) Amorçage** | 8 contrôles du §5.6 tous verts · `heroes` **empreinte identique** · `save_snapshots` **inchangé** · `source = 'legacy_backfill'` sur 100 % |
| **(3) Contrat** | 7 modes acceptés · `victory = false` refusé · un `stage_id` de campagne inexistant refusé · montant **jamais** reçu du client |
| **(4) Idempotence** | même `combatId` rejoué → `ALREADY_CLAIMED` · **`save_snapshots` inchangé** · `player_resources` inchangé |
| **(5) Tests** | T1→T10 verts **sur les 7 modes** · empreintes de fonction conformes (§A3 §3.5) |
| **(6) Branchement** | **un mode à la fois** · les autres continuent en local · **aucune régression mesurée** |
| **(7) Suppression locale** | `applyXpGain` **n'est plus atteint** pour les modes branchés · **surveillance : aucune XP perdue sur 100 combats** |

---

# 9. QUESTIONS ENCORE NON RÉSOLUES

| # | Question | Pourquoi elle bloque |
|---|---|---|
| **Q1** | **Le serveur peut-il devenir autoritaire sur `save_json` sans casser le jeu hors ligne ?** | si le client ne peut plus écrire `save_json`, il faut un mode « hors ligne » explicite — **choix produit** |
| **Q2** | **Que faire quand le serveur est injoignable à la fin d'un combat ?** | créditer localement (risque de double) **ou** ne rien créditer (joueur lésé) — **arbitrage propriétaire** |
| **Q3** | **`arena`, `revenge`, `throne` : contre un AUTRE JOUEUR ou simulés ?** | aujourd'hui **simulés** (`defenseLogs` en `save_json`, `arena_logs` jamais écrite) → **un mode « joueur » exigerait un vrai `combat_id` côté serveur, donc une création de combat serveur** |
| **Q4** | **L'honneur : `save_json.honor` ou `player_resources.honor` ?** | **les deux existent** (mesuré) — **il faut un seul référentiel** |
| **Q5** | **`worldboss` : quelle est la définition serveur d'une « victoire » ?** | 1 dégât suffit aujourd'hui → **la validation serveur devrait exiger un seuil**, qui n'existe pas |
| **Q6** | **`pitFloor` : y a-t-il un plafond ?** | `xp = 120 + fl×40` sans borne, et le plafond `rewardXp = 6500` est libellé « c5_s3 » donc **de campagne** |
| **Q7** | **Le butin et les gemmes (`Math.random()`) doivent-ils passer au serveur ?** | non déterministes, donc **non vérifiables** — mais les laisser au client laisse une récompense hors autorité |
| **Q8** | **Les 100 niveaux : avant ou après le branchement ?** | `WHILE v_lvl < 50` est **dans la fonction critique** — y toucher pendant le branchement multiplie les variables |
| **Q9** | **`p_nightmare` : comment valider l'accès au mode cauchemar ?** | le client choisit le booléen ; `nightmareClearedStages` existe mais **n'est pas lu par le serveur** |
| **Q10** | **Une campagne rejouée doit-elle rapporter plein XP, ou un rendement décroissant ?** | aujourd'hui **plein XP à l'infini** — **choix de game design, pas technique** |

---

# 10. RECOMMANDATION

> ## **Ne rien brancher avant (1) et (2).**
>
> **Le risque dominant n'est pas dans `claim_combat_reward` — il est dans `App.tsx:938`.**
> **Tant que le client réécrit `save_json` et `hero_level` après chaque combat, tout crédit serveur est structurellement révocable. Brancher avant de fermer ce chemin, c'est construire sur du sable.**
>
> **Ensuite, et seulement ensuite, le mode `campaign` est le seul branchement à faible risque** : c'est le seul dont le montant est déjà serveur.
>
> **Les six autres modes exigent d'abord un contrat enrichi (`combatId`, `mode`, `victory`, `combatRef`) et une table de règles — deux ajouts ADDITIFS, sans toucher à la fonction critique.**

**Trois convictions, appuyées sur des mesures et non sur des principes :**

1. **La courbe XP n'a pas besoin d'être inventée** : client (`progression.ts:82-88`) et serveur (`xp_for_next_level`, `493c5a76…`) portent **la même formule**. Le travail est de rendre le **montant** autoritaire, pas la **courbe**.
2. **`0016` (colonne `source`) reste sûre et indépendante.** Elle ne touche ni la fonction, ni les sept modes. **Elle peut être appliquée avant tout le reste** — c'est même l'ordre le plus sûr, puisque `hero_xp` est vide.
3. **La contrainte des 100 niveaux se heurte à un obstacle précis et localisé** : `WHILE v_lvl < 50` **dans le corps de la fonction**. **Le traiter demande de modifier la fonction critique — donc à planifier séparément, avec ses propres empreintes de vérification.**

**Aucune implémentation n'est autorisée par cette mission. J'arrête ici.**
