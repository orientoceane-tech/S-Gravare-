# Plan V3 / V4 — mis à jour selon ta validation

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` — HEAD `263120c`
**Nature de ce document :** plan seulement. Aucune migration, aucun code, aucun déploiement.

---

## 0. Mise au point indispensable avant de lire

Ta demande reprend le plan initial. **V1 et V2 sont déjà livrées et déployées** (ton « Go » puis ta demande V2). Ce document **adapte V3 et V4** à ta validation, et signale deux endroits où ta demande ne correspond plus à l'état réel.

### Les 5 points de ta validation — où ils en sont

| # | Ta décision | État |
|---|---|---|
| 1 | Procéder par versions | ✅ V0, V1, V2 livrées séparément |
| 2 | Plafond quête 2 000 conservé mais non suffisant | ⚠️ **Dépassé par les faits** — la V2 ne s'en sert plus (voir §1) |
| 3 | Pas de démantèlement d'équipement équipé, aucun déséquipement auto | ✅ **Livré et testé** en V1 (`ITEM_EQUIPPED`) |
| 4 | XP attribuée côté serveur, niveau et progression à jour | ✅ **Livré et testé** en V2 (test 7) |
| 5 | Serveur de combat en phase ultérieure, non développé | ✅ Respecté — **mais ta numérotation le nomme V4** (voir §2) |

### La condition préalable : `save_json`

Elle est remplie **sur le diagnostic**, pas sur la fermeture. J'ai fait le travail d'identification que tu demandais (§3). La fermeture elle-même est ce qu'il reste à faire, et c'est l'objet du V4 §7.

---

## 1. Point n° 2 : le plafond de 2 000

Tu demandes de « conserver provisoirement un plafond de 2 000 pour les récompenses de quête ». **La V2 ne l'utilise pas, et c'est volontaire.**

La V2 calcule la récompense depuis `quest_catalog`, une table serveur qui porte les 10 vraies quêtes (montant maximal : 900 argent, 40 diamants, 30 Éclats). Un plafond arbitraire de 2 000 serait soit inutile (aucune quête ne l'atteint), soit dangereux (il refuserait une future quête légitime).

Le plafond existe toujours dans `resource_sources` pour l'ancien chemin, mais **le chemin neuf ne s'appuie pas dessus** — ce qui respecte l'esprit de ta décision : *la récompense est calculée et autorisée côté serveur*, pas bornée par un chiffre rond.

**Décision à prendre :** je laisse le plafond dormir, ou tu veux qu'il soit explicitement retiré de `resource_sources` ?

---

## 2. Point n° 5 : ta numérotation place le serveur de combat en V4

Ton message dit « Planifier le serveur de combat autoritaire **V4** ». Dans notre plan, V4 est le garde `save_json` et le serveur de combat est **V5**. Je propose de **suivre ta numérotation** :

| Version | Contenu |
|---|---|
| V0 | Sauvegarde de sûreté — ✅ livrée |
| V1 | Verrou des 3 RPC — ✅ livrée |
| V2 | Grand livre : 5 fonctions de calcul — ✅ livrée |
| **V3** | Câblage client par lots (ce document, §5) |
| **V4** | **Garde `save_json`** + bascule stricte (ce document, §7) |
| **V5** | Serveur de combat autoritaire — planifié, **non développé** |

Si tu préfères garder « serveur de combat = V4 », dis-le et je renomme. L'important est que le **contenu** ne change pas.

---

## 3. Condition préalable — `heroes.save_json` : l'état des lieux

### 3.1 Pourquoi c'est la faille racine

`heroes` n'a **aucune protection par colonne**. Vérifié en base :

```
RLS "Mise a jour de son propre heros" : USING (auth.uid() = user_id)
```

Un joueur peut donc réécrire **n'importe quelle colonne de sa ligne** — pas seulement `save_json`, mais aussi `level` et `honor` qui alimentent la vue publique `hero_public` de l'Arène. Prouvé en V1 : un `update heroes set save_json = jsonb_set(... 'silver' ... '9999999')` **a été accepté**.

### 3.2 Les 8 champs monétaires falsifiables

| Champ | Devise | Écrit par le client |
|---|---|---|
| `silver` | Argent | oui |
| `rubies` | Diamants | oui |
| `soulShards` | Éclats d'Âme | oui |
| `honor` | Honneur | oui — **et aussi en colonne `heroes.honor`** |
| `crystalInventory` | Cristaux | oui |
| `gemsInventory` | Gemmes | oui |
| `mercFragments` | Fragments de race | oui |
| `xp` + `level` | Expérience | oui |

Plus 3 réserves (`citadelStoredSilver`, `citadelStoredShards`, `throneStoredRubies`) et 2 jetons rejouables (`decidedBossShards`, `quests[].claimed`) — portés en V2 par `player_reserves` et `claim_ledger`.

### 3.3 Tous les points de lecture et d'écriture du client

**Écriture vers le cloud — 2 chemins, et ils sont le vrai problème :**

| Fichier | Ligne | Ce qui est écrit |
|---|---|---|
| `src/lib/supabaseCloud.ts` | 82 | `save_json: state` — **la sauvegarde entière** |
| `src/services/cloudSaveService.ts` | 203 | `save_json: save` — idem |

Les deux envoient **tout l'objet**, y compris les 8 champs monétaires. C'est par là qu'un solde local gonflé entre en base.

**Écriture de la colonne `honor` — 2 chemins :**
`supabaseCloud.ts:76` et `cloudSaveService.ts:197`, tous deux `honor: state.honor`.

**Lecture :** `supabaseCloud.ts:100` et `cloudSaveService.ts:140` (`select save_json`), consommées par `upgradeLegacySave` puis par **12 composants** d'affichage (`TopStatusBar`, `CampaignView`, `ArenaView`, `HeroForgeView`, `CitadelView`, `ClanTavernView`, `MountsView`, `MercenariesView`, `MythicMercenariesView`, `AwakeningForge`, `CompanionsView`, `CombatScreen`). Ces lectures sont **saines** : elles ne font qu'afficher.

### 3.4 Comment empêcher la falsification — la source de vérité unique

Ta demande est précise : *une* source de vérité. Voici la répartition proposée, et elle est déjà à moitié construite par les V1/V2 :

| Donnée | Source de vérité | Table | État |
|---|---|---|---|
| Argent, diamants, Éclats, honneur | serveur | `player_resources` | ✅ V1 |
| Cristaux | serveur | `crystal_wallets` | ✅ V1 |
| XP et niveau | serveur | `hero_xp` | ✅ V2 |
| Réserves (citadelle, trône) | serveur | `player_reserves` | ✅ V2 |
| Jetons de réclamation | serveur | `claim_ledger` | ✅ V2 |
| **Gemmes** | serveur | `player_gems` | ❌ **à créer** |
| **Fragments de race** | serveur | `player_fragments` | ❌ **à créer** |
| Inventaire, équipement, quêtes, progression | **`save_json`** (légitime) | `heroes` | inchangé |

**Le principe :** `save_json` cesse d'être une source de vérité pour les devises et devient un **cache d'affichage**. On ne le supprime pas, on ne le vide pas : les 62 champs non monétaires (inventaire, équipement, quêtes, étages, montures…) restent la propriété du joueur, et doivent le rester.

**La protection technique (V4) :** un trigger `BEFORE INSERT OR UPDATE ON heroes` qui, **avant chaque écriture**, remplace les clés monétaires par la valeur serveur. Le client peut envoyer ce qu'il veut : la base écrase. Le déclencheur est piloté par un drapeau (`save_json_guard`), donc **désactivable en une ligne**.

### 3.5 Préserver les sauvegardes existantes

Acquis, et re-testé à chaque version :

- **4 copies figées** en V0 (`sgv_backup_*`), inaccessibles aux joueurs.
- **10 archives** dans `save_snapshots`, restaurables individuellement depuis `CloudAccountModal` (déjà en production, testé).
- **Aucune migration depuis V0 n'a supprimé une ligne ni modifié une valeur de `save_json`.** L'état de ton compte est identique au repère T20 après chaque version.

---

## 4. Correction de mes propres chiffres

Ta demande cite « **12 points de gain et 19 points de dépense** ». Mes rapports annonçaient « 6 gains / 18 dépenses ». **Nos deux chiffres sont faux, et voici pourquoi.**

### Gains — le décompte dépend du découpage

`handleClaimCombat` couvre **cinq modes** (campagne, arène, boss mondial, fosse, raid) dans une seule fonction. Selon qu'on compte les *handlers*, les *lignes de crédit* ou les *combinaisons de devises*, on obtient 6, 11 ou 13.

**Le chiffre qui compte pour le développement : 12 sites de crédit.**

| # | Site | Devises |
|---|---|---|
| R1 | `handleClaimCombat` — campagne (707-709, 694) | argent, diamants, Éclats, **XP** |
| R2 | `handleClaimCombat` — butin (657 / 1180) | **gemmes** |
| R3 | `handleClaimCombat` — arène (734) | honneur (30) |
| R4 | `handleClaimCombat` — boss (760, 770, 791) | honneur (60/90), **diamants (+80)** |
| R5 | `handleClaimThroneRubies` (493-494) | diamants + honneur |
| R6 | `handleChooseMoralAlignment` (819-820) | diamants ou Éclats |
| R7 | `handleSellItem` (1141) | argent |
| R8 | `handleSellAllCommonRare` (1155-1156) | argent **+ Éclats (×2 objet)** |
| R9 | `handleHarvestCitadel` (1778-1779) | argent + Éclats |
| R10 | `handleClaimQuest` (1828-1830) | argent, diamants, Éclats (+ cristaux) |

### Dépenses — 19 handlers, 23 sites de débit

Ta demande dit **19** et elle a raison. Mon rapport disait 18 : **j'avais manqué `handleRecruitMerc`**, dont le débit en Éclats est **conditionnel** (le joueur paie en fragments *ou* en Éclats).

En cherchant, j'ai trouvé **trois autres débits manqués** :

| Handler | Ligne | Ce que mon rapport avait raté |
|---|---|---|
| `handleRecruitMerc` | 1552 | Éclats, **conditionnel** |
| `handlePromoteMercGrade` | 1591 | **Fragments de race** (je ne comptais que les 4 devises) |
| `handleUnequipGem` | 1193 | Retrait de gemme (destruction, pas dépense) |

**Décompte honnête : 19 handlers de dépense, 23 sites de débit, dont 4 paiements « au choix »** (Éclats *ou* fragments ; Éclats *ou* diamants).

### Et une divergence qui change le développement

**R8 : vendre tout le commun/rare rapporte aussi des Éclats** (`sellable.length * 2`). Ma fonction `sell_items` de la V2 ne crédite **que l'argent**. J'avais annoncé dans le rapport V2 que la V2 couvrait `handleSellAllCommonRare` : **c'est inexact pour les Éclats.** À corriger dans la V3 (§8, migration 0010).

---

## 5. V3 — câblage du client, par lots

**Règle absolue, reprise de ta demande :** aucune fonctionnalité n'est désactivée avant que son remplacement soit **opérationnel et testé**. C'est pourquoi chaque lot a son drapeau, à `false` jusqu'à validation.

### 7 lots (au lieu de 5 — le découpage a changé)

| Lot | Contenu | Handlers | Fonction serveur | Prérequis |
|---|---|---|---|---|
| **L1** | Ventes au forgeron | `handleSellItem`, `handleSellAllCommonRare` | `sell_items` + Éclats (0010) | — |
| **L2** | Réserves | `handleHarvestCitadel`, `handleClaimThroneRubies` | `harvest_reserve` | dépôt périodique des réserves |
| **L3** | Quêtes | `handleClaimQuest` | `claim_quest_reward` | — |
| **L4** | Choix moral | `handleChooseMoralAlignment` | `claim_moral_reward` | — |
| **L5** | Combat — campagne, XP, boss, arène | `handleClaimCombat` (4 modes sur 5) | `claim_combat_reward` | ⚠️ V4 **d'abord** (voir §6) |
| **L6** | Gemmes et fragments | butin, `handleRecruitMerc`, `handlePromoteMercGrade` | `grant_gem`, `spend_fragments` | tables serveur |
| **L7** | Dépenses (18 handlers d'achat) | les achats | `apply_resource_op('spend')` existant | L1-L6 validés |

### Pourquoi L5 dépend du V4

En V2, `claim_combat_reward` met à jour `hero_xp` **et** `save_json.level`/`xp`. Mais tant que le garde du V4 n'existe pas, le client peut **réécrire `save_json.xp` juste après**. Brancher le combat avant le garde reviendrait à payer les récompenses puis laisser le joueur effacer la trace de son niveau.

**Ordre impératif : V4 avant L5.** Les lots L1-L4 et L6-L7 peuvent passer avant.

### Le patron commun, non négociable

```
1. le serveur débite (ou crédite) et répond
2. SI succès  → le client applique la contrepartie localement
3. SI échec   → toast explicite, contrepartie NON accordée
```

Aucune contrepartie n'est jamais accordée avant confirmation du serveur. En cas de coupure réseau, le joueur ne perd **rien** : la demande n'a pas abouti, l'action est refusée proprement.

---

## 6. Ce que L2 et L6 exigent en plus

**L2 — les réserves n'avancent pas toutes seules.** Aujourd'hui le navigateur fait monter `citadelStoredSilver`/`throneStoredRubies` toutes les 5 secondes. `player_reserves` existe et sait payer, mais **rien ne le remplit**. Il faut ajouter un **dépôt périodique côté client** qui pousse vers la base (ou calculer la production côté serveur, plus tard). Sans cela, L2 paierait toujours 0.

**L6 — deux tables manquent.** `gemsInventory` et `mercFragments` vivent encore entièrement dans `save_json`, et les gemmes se gagnent en butin. Tant que ce n'est pas serveur, le garde du V4 **doit les exclure** : les figer maintenant empêcherait le joueur de gagner ses gemmes.

---

## 7. V4 — le garde `save_json`

### Le mécanisme

```
TRIGGER BEFORE INSERT OR UPDATE ON heroes
  pour chaque clé monétaire :
    save_json.clé := valeur serveur
```

Le déclencheur ne **refuse** rien : il **remplace**. Un joueur qui envoie 9 999 999 argent se retrouve avec son solde réel. Il ne peut pas le savoir avant d'essayer, et il n'a aucun message d'erreur à contourner.

### Défrichage : ce que le garde couvre, par étapes

| Étape | Clés figées | Condition |
|---|---|---|
| **V4-a** | `silver`, `rubies`, `soulShards`, `honor`, `xp`, `level` | L1, L3, L4 branchés |
| **V4-b** | `crystalInventory` | L1 et L6 branchés |
| **V4-c** | `gemsInventory`, `mercFragments` | L6 branché |
| **V4-d** | colonne `heroes.honor` et `heroes.level` | L5 branché |

Chaque étape a son propre drapeau. **Rien n'est figé avant que sa source serveur soit alimentée.**

### Le piège que je dois éviter, et comment

`applyResourceWallet` (client) retient aujourd'hui **la valeur la plus haute** entre local et serveur. C'est volontaire : tant que les gains sont locaux, remplacer par la valeur serveur effacerait la progression (bug corrigé en `3fd3d0a`).

Le garde du V4 renverse la logique : une fois actif, le serveur **est** la valeur, plus haute ou non. **Il faut donc basculer `applyResourceWallet` en mode « valeur serveur » dans la même livraison que le garde**, sinon le joueur verra un solde différent de celui enregistré. C'est le risque **R2** du plan, et il est classé critique.

---

## 8. SQL envisagé (non exécuté)

### `0010_sell_all_shards.sql` — correction de la V2

```sql
-- handleSellAllCommonRare crédite 2 Éclats par objet vendu.
-- sell_items ne crédite que l'argent : ajout du paramètre, défaut 0 pour
-- ne pas casser les appels existants.
CREATE OR REPLACE FUNCTION public.sell_items(
  p_items JSONB,
  p_shard_per_item INT DEFAULT 0
) RETURNS JSONB ...
```

### `0011_gems_and_fragments.sql` — prérequis de L6

```sql
CREATE TABLE player_gems (
  user_id uuid, gem_key text, qty bigint DEFAULT 0,
  PRIMARY KEY (user_id, gem_key), CHECK (qty >= 0)
);
CREATE TABLE player_fragments (
  user_id uuid, race text, qty bigint DEFAULT 0,
  PRIMARY KEY (user_id, race), CHECK (qty >= 0)
);
```

### `0012_save_json_guard.sql` — le V4

```sql
CREATE FUNCTION guard_save_json() RETURNS trigger AS $$
BEGIN
  IF (SELECT enabled FROM server_authority_flags WHERE flag='save_json_guard') THEN
    NEW.save_json := jsonb_set(NEW.save_json, '{silver}',
      to_jsonb((SELECT amount FROM player_resources
                 WHERE user_id = NEW.user_id AND resource_id='silver')), true);
    -- … rubies, soulShards, honor, xp, level (puis cristaux, gemmes, fragments)
    NEW.honor := (SELECT amount FROM player_resources
                   WHERE user_id = NEW.user_id AND resource_id='honor');
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guard_save_json
  BEFORE INSERT OR UPDATE ON heroes
  FOR EACH ROW EXECUTE FUNCTION guard_save_json();
```

Aucun `DELETE`, aucun `UPDATE` de masse, aucun `ALTER COLUMN TYPE`.

---

## 9. Dépendances entre versions

```
V0 (sauvegarde) ──► V1 (verrou RPC) ──► V2 (calculs serveur)
                                            │
                    ┌───────────────────────┴───────────────┐
                    ▼                                       ▼
            L1 ventes · L3 quêtes · L4 moral        L2 réserves (dépôt requis)
            L6 gemmes/fragments (tables)            L7 dépenses
                    │
                    ▼
            V4 garde save_json  ◄── impératif AVANT L5
                    │
                    ▼
            L5 combat (XP serveur pleinement protégée)
```

**Trois règles dures :**
1. **V4 avant L5** — sinon le joueur efface son niveau après paiement.
2. **Une clé n'est figée qu'une fois sa source serveur alimentée** — sinon on casse un gain.
3. **Chaque lot a son drapeau**, remis à `false` en une ligne.

---

## 10. Risques de compatibilité

| # | Risque | Gravité | Parade |
|---|---|---|---|
| R2 | V4 avant L5 → perte de gains | **critique** | ordre impératif + drapeau à `false` |
| R11 | `sell_items` sans Éclats → vente « tout » moins lucrative | **moyen** | corrigé en 0010 avant L1 |
| R12 | L2 paie 0 : réserve jamais remplie en base | **moyen** | dépôt périodique livré avec L2 |
| R13 | Garde figé sur gemmes → joueur ne gagne plus rien | **élevé** | V4-c seulement après L6 |
| R14 | `applyResourceWallet` non basculé → solde affiché ≠ solde réel | **élevé** | bascule dans la même livraison que V4 |
| R15 | Paiement « au choix » (Éclats ou fragments) mal traduit | moyen | test dédié par handler |
| R16 | Deux onglets ouverts → double réclamation | faible | `claim_ledger` (déjà en place) |

---

## 11. Tests prévus

### Tes 8 tests obligatoires — état actuel

| # | Test | V1 | V2 | V3/V4 |
|---|---|---|---|---|
| 1 | Un joueur n'augmente plus ses devises | ✅ | ✅ | ⏳ **V4** : `save_json` écrasé |
| 2 | Ne peut pas modifier les ressources d'autrui | ✅ | ✅ | — |
| 3 | Récompense non réclamable deux fois | ✅ | ✅ | ⏳ par lot |
| 4 | Équipement inexistant non démantelé | ✅ | ✅ | ✅ + vente |
| 5 | Équipement équipé non démantelé | ✅ | ✅ | ✅ + vente |
| 6 | Gains et dépenses légitimes | ✅ | ✅ | ⏳ **les 12 gains + 23 débits** |
| 7 | XP correctement attribuée | ⏸️ | ✅ | ⏳ après V4 |
| 8 | Sauvegardes conservées | ✅ | ✅ | ⏳ à chaque lot |

### Tests spécifiques V3 / V4

| # | Test | Attendu |
|---|---|---|
| T21 | Vendre « tout le commun/rare » avec 3 objets | argent + **6 Éclats** |
| T22 | L2 avec réserve à 0 en base | `harvested: 0`, rien de cassé |
| T23 | L2 deux onglets | une seule récolte |
| T24 | Garde actif, client envoie `silver: 9999999` | **solde serveur rétabli** |
| T25 | Garde actif, client envoie `level: 42` | **42 conservé** (pas de sur-blocage) |
| T26 | Garde actif, client change `inventory` | **conservé** |
| T27 | Garde **désactivé** (drapeau false) | ancien comportement revient |
| T28 | Les 19 handlers de dépense, un par un | débit exact, contrepartie accordée |
| T29 | Paiement alternatif (Éclats/fragments) | un seul des deux débité |
| T30 | Coupure réseau pendant un achat | rien de débité, contrepartie non accordée |
| T20 | **Compte réel : solde identique avant/après** | 5 524 / 128 / 111 / 148 · niv. 3 · XP 228 · 8 équipés · fer 6 / acier 2 |

---

## 12. Retour arrière

| Niveau | Action | Délai |
|---|---|---|
| 1 | `UPDATE server_authority_flags SET enabled=false WHERE flag='…'` | immédiat, sans schéma |
| 2 | Rejouer le corps précédent des fonctions (`00xx_down.sql`) | immédiat |
| 3 | `git revert` du lot + redéploiement | normal |
| 4 | Restaurer `heroes` depuis `sgv_backup_2026_11` | quelques secondes |
| 5 | Restaurer un joueur depuis ses **10 archives** (`CloudAccountModal`) | immédiat |

**Aucune migration livrée depuis la V0 ne supprime une ligne ni ne modifie une valeur existante.** Les tables de la V2 sont additives et vides.

---

## 13. Ce que j'attends de toi pour démarrer

1. **Numérotation** : je garde « serveur de combat = V5 », ou je suis ta demande et je l'appelle V4 ?
2. **Plafond 2 000** : on le laisse dormir, ou on le retire de `source_resources` ?
3. **Ordre des lots** : L1 → L6 puis V4 puis L5, ou un autre ordre ?
4. **Le plafond des dépenses** : les 18 achats passent par `apply_resource_op('spend')`, déjà en place. Tu veux qu'ils soient branchés tôt (L7 avant la fin) ou en dernier ?

**Rien ne sera modifié avant ta réponse explicite.**

---

## 14. Rappel de l'état livré

| Version | Contenu | Déployé |
|---|---|---|
| V0 | 4 copies de sûreté + repère d'état | ✅ |
| V1 | Verrou des 3 RPC (`BAD_SOURCE`, `ITEM_EQUIPPED`, `ALREADY_DISMANTLED`) | ✅ |
| V2 | 5 fonctions de calcul + `claim_ledger` + `hero_xp` | ✅ |
| **Production** | `s-gravare.vercel.app`, déploiement `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n` | ✅ |

**https://s-gravare.vercel.app**
