# S-GRAVARE — DIAGNOSTIC CIBLÉ : SÉCURITÉ DES RESSOURCES

**Date :** 2026-11-29
**Projet Supabase :** `mpihbxbyzbfwvoprbuph`
**Branche :** `arena/562dc403-s-gravare` (HEAD `3fd3d0a`)
**Portée :** `apply_resource_op`, `apply_crystal_op`, `grant_combat_rewards` (+ leurs dépendances directes)
**État :** diagnostic et plan uniquement. **Aucune modification appliquée, aucune migration lancée, aucun déploiement.**

> Ce dossier est placé dans `docs-securite/` et **jamais** dans `docs/`, qui est la cible du build Vite et serait écrasé.

---

# PARTIE 1 — CAUSE RACINE (le point que l'audit précédent n'avait pas nommé)

## Les devises vivent à deux endroits, et le joueur écrit dans le second

| Stockage | Contenu | Écriture joueur |
|---|---|---|
| `player_resources` | argent, diamants, Éclats, honneur | **interdite** (`42501` confirmé) |
| `crystal_wallets` | cristaux d'Éveil | **interdite** (confirmé) |
| `heroes.save_json` | **une copie complète** de argent, diamants, Éclats, honneur | **AUTORISÉE** |

**Prouvé en base (rôle `authenticated`, transaction annulée) :**

```
update public.heroes
   set save_json = jsonb_set(save_json, '{silver}', '9999999'::jsonb, true)
 where user_id = <son propre compte>;
→ 9999999 écrit, aucune erreur
```

La politique RLS `Mise a jour de son propre heros` (`auth.uid() = user_id`) est
**correcte** : elle empêche d'écrire chez autrui. Mais elle autorise le joueur à
écrire **n'importe quoi** dans sa propre sauvegarde, y compris ses soldes.

### Conséquence 1 — sécuriser les trois fonctions ne suffit pas

Même parfaitement verrouillées, `apply_resource_op` et consorts resteraient
**contournables** : le joueur n'a qu'à écrire directement dans `save_json`. Et comme
le client applique le portefeuille serveur en **maximum** (correctif du commit
`3fd3d0a`, pour ne pas appauvrir), une valeur gonflée localement **n'est jamais
corrigée vers le bas**.

### Conséquence 2 — `computeProgressScore` rémunère la triche

Le classement se calcule sur `rubies×60 + soulShards×25 + silver` : la triche
locale devient directement du classement.

### C'est pourquoi le plan est en 3 vagues

| Vague | Contenu | Dépendance |
|---|---|---|
| **V1** | Verrouillage SQL des trois fonctions (autonome, sans risque de perte) | aucune |
| **V2** | Filtre d'écriture sur `save_json` : les colonnes de devises ne viennent plus du client | V1 |
| **V3** | Câblage des 31 points de gain/dépense du client vers le serveur | V1+V2, les plus lourds |

**Sans V2, V1 donne une fausse impression de sécurité.** Je le dis explicitement
plutôt que de livrer un verrou sur une porte et laisser la fenêtre ouverte.

---

# PARTIE 2 — VULNÉRABILITÉS CONFIRMÉES PAR EXPLOITATION

Toutes les requêtes ci-dessous ont été exécutées en rôle `authenticated` réel, puis
**annulées** (`rollback`). Résultats bruts du moteur PostgreSQL.

## A. `apply_resource_op` — attribution libre de ressources

**Cause exacte :** la branche `ELSE` (opération `grant`) ne vérifie **aucune source**.
N'importe quel joueur authentifié crédite ce qu'il veut, autant de fois qu'il veut.

```sql
-- code réel, branche grant
UPDATE public.player_resources
   SET amount = amount + p_amount, updated_at = NOW()
 WHERE user_id = me AND resource_id = p_resource;
```

Le seul garde-fou est un plafond de 10 000 par appel — en boucle, il ne vaut rien.

**Exploitation :**

| Attaque | Résultat obtenu |
|---|---|
| `apply_resource_op('silver', 10000, 'grant')` | `ok:true` → argent 5 524 → **15 524** |
| rappel immédiat | `ok:true` → **25 524** |

## B. `apply_crystal_op` — cristaux gratuits et démantèlement infini

**Cause exacte n°1 (`grant`) :** identique à A, plafond 50 par appel seulement.

**Cause exacte n°2 (`dismantle`) :** la fonction prend une **rareté en texte**
(`p_extra`), cherche le rendement dans le catalogue, et **crédite sans jamais
vérifier qu'un équipement a été détruit**. Aucun identifiant d'objet n'est transmis.
Appeler `dismantle('cursed')` en boucle fabrique des Noyaux Maudits à l'infini.

```sql
-- code réel : aucun lien avec l'inventaire
SELECT crystal_id, dismantle_yield INTO v_crystal, v_yield
  FROM public.crystal_catalog WHERE dismantle_of = p_extra;
INSERT INTO public.crystal_wallets ... quantity + v_yield;
```

Point aggravant : la rareté est comparée à d'**anciens** noms (`common`, `cursed`)
alors que le jeu utilise désormais six raretés (`white`…`mythic`). Le démantèlement
légitime dépend entièrement de la conversion faite par le client.

**Exploitation :**

| Attaque | Résultat obtenu |
|---|---|
| `apply_crystal_op('grant', 6, 50, null)` | `ok:true` → **50 Cristaux Mythiques** (palier le plus haut) |
| `apply_crystal_op('dismantle', null, null, 'cursed')` | `ok:true` → +3 Noyaux Maudits, sans objet détruit |

## C. `grant_combat_rewards` — récompenses inventées par le client

**Cause exacte :** la fonction **fait confiance aux quatre montants envoyés par le
client**. Elle ne reçoit ni identifiant de combat, ni étape, ni issue. Les plafonds
(4000 / 8900 / 55 / 68) sont simplement les **maxima du contenu** : les atteindre ne
prouve rien, cela veut juste dire « j'ai demandé le maximum autorisé ».

**Défaut secondaire :** le paramètre `p_xp` est **totalement ignoré**. L'XP du héros
n'est jamais créditée par cette fonction, alors qu'elle est censée « mettre à jour
l'expérience du héros ». Gain silencieusement perdu pour tout appelant futur.

**Exploitation :**

| Attaque | Résultat obtenu |
|---|---|
| `grant_combat_rewards(4000, 8900, 55, 68)` **sans avoir combattu** | `ok:true` |
| rappel immédiat | `ok:true` → argent 43 324, **diamants 238**, Éclats 247 |

## D. Permissions — `anon` peut exécuter les fonctions sensibles

**Cause exacte :** PostgreSQL accorde `EXECUTE` à `PUBLIC` par défaut sur toute
fonction créée. Les `REVOKE ... FROM PUBLIC` n'ont jamais été faits sur ces
fonctions ; les ACL réelles le montrent :

```
apply_crystal_op      → {postgres, anon, authenticated, service_role}
apply_resource_op     → {postgres, anon, authenticated, service_role}
grant_combat_rewards  → {postgres, anon, authenticated, service_role}
claim_initial_resources → {postgres, anon, authenticated, service_role}
```

**Atténuation réelle :** chaque fonction commence par
`IF me IS NULL THEN RETURN AUTH_REQUIRED`. Testé en rôle `anon` : les quatre
renvoient `AUTH_REQUIRED`. **L'impact est donc nul aujourd'hui**, mais la défense
repose sur une seule ligne de code dans chaque fonction. C'est une fragilité, pas
une faille ouverte. À corriger par hygiène.

## E. Ce qui est solide (à ne pas casser)

| Contrôle | Vérification | Résultat |
|---|---|---|
| `anon` ne lit rien | `select` sur `player_resources` | `AUTH_REQUIRED`, 0 ligne |
| Écriture chez un autre joueur | `update ... where user_id = 'autre'` | `42501 permission denied` |
| Insertion directe dans les tables de devises | `insert into player_resources` | `42501 permission denied` |
| Élévation de privilège | `admin_list_players()` en joueur ordinaire | `P0001 Acces reserve a l equipe S-GRAVARE` |
| `claim_owner_admin` | double contrôle `auth.users` + `admin_bootstrap` | sûr |
| Aucune clé privilégiée dans le client | recherche `sb_secret` / `service_role` | 0 occurrence |

---

# PARTIE 3 — FICHIERS ET OBJETS CONCERNÉS

## Fonctions SQL (définitions réelles relues en base)

| Fonction | Propriétaire | SECURITY DEFINER | Exécutable par `anon` |
|---|---|---|---|
| `apply_resource_op(text,bigint,text)` | postgres | oui | **oui** |
| `apply_crystal_op(text,int,int,text)` | postgres | oui | **oui** |
| `grant_combat_rewards(int,bigint,int,int)` | postgres | oui | **oui** |
| `claim_initial_resources(bigint×4)` | postgres | oui | **oui** |
| `audit_item_duplicates(uuid)` | postgres | oui | non (déjà restreint) |
| `propose_resource_seed(uuid)` | postgres | oui | non (déjà restreint) |

## Tables écrites

| Table | Lue par | Écrite par | RLS |
|---|---|---|---|
| `player_resources` | `authenticated` (SELECT) | fonctions uniquement | oui |
| `crystal_wallets` | `authenticated` (SELECT) | fonctions uniquement | oui |
| `heroes` | propriétaire | **propriétaire (INSERT/UPDATE)** | oui — **c'est la faille de la partie 1** |
| `resource_catalog`, `crystal_catalog`, `game_caps` | public | personne | oui |
| `save_snapshots` | propriétaire | trigger `archive_hero_save` | oui |

## Appels RPC réels dans le dépôt

| Fichier | Ligne | Appel |
|---|---|---|
| `src/App.tsx` | 935 | `apply_crystal_op` (via `callCrystalRpc`) |
| `src/App.tsx` | 866, 897, 1076, 1116 | `dismantle`, `fuse`, `buy`, `consume` |
| `src/lib/supabaseCloud.ts` | 233 | `apply_crystal_op` `grant` — **reprise initiale** |
| `src/lib/supabaseCloud.ts` | 312 | `claim_initial_resources` |
| `src/lib/supabaseCloud.ts` | 342 | `apply_resource_op` `spend` (`spendResource`, **jamais appelée**) |
| — | — | **`grant_combat_rewards` : aucun appelant** |

## Interfaces déclenchantes

`HeroForgeView` (démantèlement, raffinage), `AwakeningForge` (fusion, consommation),
`MythicMercenariesView` (achat mythique), `CampaignView`/`CombatScreen` (récompenses),
`TopStatusBar`/`SanctuaryHub` (soldes affichés).

## Fonctions Edge

**Aucune.** `list_edge_functions` → `[]`. Tout le privilège passe par
`SECURITY DEFINER` : il n'existe aucun serveur applicatif intermédiaire.

## Volume du câblage client (pour dimensionner V3)

- **12 sites de gain** (App.tsx lignes 493, 819, 1141, 1155, 1778, 1828…)
- **19 sites de dépense** (App.tsx lignes 296, 1079, 1122, 1177, 1244, 1329…)
- 15 étapes de campagne, 5 chapitres définis dans `content.ts`

---

# PARTIE 4 — CORRECTIONS PROPOSÉES

## V1 — Verrouillage SQL (migration `0007_resource_rpc_hardening.sql`)

**`apply_resource_op`**

| Correction | Détail |
|---|---|
| Source obligatoire pour `grant` | nouveau paramètre `p_source` (`'quest'`, `'salvage'`, `'admin'`). `'admin'` → `is_admin()` exigé. Hors liste → refus. |
| Montant par source | `'salvage'` (vente d'objet) ≤ 5000, `'quest'` ≤ 2000, `'admin'` libre |
| Propriétaire | déjà bon (`me := auth.uid()`), conservé |
| Solde | déjà bon (`NOT_ENOUGH`), conservé |
| Atomicité | `UPDATE` conditionnel unique `WHERE amount >= p_amount` : refuse si concurrent |
| Anti-double | pas de doublon possible sur `(user_id, resource_id)` (clé primaire) |

**`apply_crystal_op`**

| Correction | Détail |
|---|---|
| `grant` **supprimé** | remplacé par `claim_initial_crystals()` — usage unique, comme `claim_initial_resources` |
| `dismantle` refondu | signature `dismantle(p_item_id text)`. Vérifie que l'objet **existe dans l'inventaire du joueur**, le retire, puis crédite. Un objet ne peut donc pas être démantelé deux fois : il n'existe plus. |
| Table `dismantled_items` | `(user_id, item_id)` PRIMARY KEY → garantit l'unicité même en course |
| Verrouillage | `SELECT ... FOR UPDATE` sur `crystal_wallets` avant toute écriture |
| Fusion | vérifie quantité **et** cible ; reste atomique |
| Achat `buy` | reste `BUY_DEFERRED` (l'argent doit d'abord devenir autoritaire en V3) |

**`grant_combat_rewards`**

| Correction | Détail |
|---|---|
| Nouvelle signature | `claim_combat_reward(p_combat_id uuid, p_kind, p_ref)` — **plus aucun montant fourni par le client** |
| Table `combat_claims` | `p_combat_id` PRIMARY KEY → **une seule attribution par combat**, défense en course incluse |
| Calcul serveur | récompense lue dans `game_caps` **en fonction du type** (campagne normale / cauchemar 1,8 / boss / fosse) |
| Plafond dérivé | `rewardXpMax` = round(4000 × 1,8) = 7200 pour le mode cauchemar |
| XP du héros | **enfin traitée** : `hero_xp` créditée selon la courbe `xpForNextLevel`, plafond niveau 50 respecté |
| Anti-rejeu | `p_combat_id` inconnu de la table → refus `ALREADY_CLAIMED` |

> **Limite honnête à valider par toi :** sans serveur de combat, « vérifier la
> victoire » ne peut pas être **prouvé**. Le serveur vérifie que l'étape existe, que
> le type est connu et que ce combat n'a jamais été payé. Un joueur qui forge des
> `combat_id` aléatoires pourrait encore réclamer des récompenses d'étapes réelles
> qu'il n'a pas jouées. **Fermer cela exige un serveur de combat autoritaire**
> (V4, hors périmètre). Je préfère te le dire clairement plutôt que de prétendre
> avoir « vérifié la victoire ».

## V2 — Filtre d'écriture sur `save_json` (migration `0008_save_json_guard.sql`)

**Trigger `BEFORE UPDATE ON heroes`** : les clés de devises
(`silver`, `rubies`, `soulShards`, `honor`, `crystalInventory`) sont **remplacées par
leur valeur en base** à chaque écriture. Le reste de `save_json` (niveau, équipement,
inventaire, quêtes, progression) reste **librement modifiable par son propriétaire**.

Effet : la triche par `save_json` devient inopérante **sans retirer aucune autre
liberté** — c'est le point clé pour ne pas casser le jeu.

**Risque à traiter dans le même mouvement :** quand V2 sera actif, le client devra
lire la valeur serveur (et non plus le maximum). Sinon une baisse légitime
(dépense) serait ignorée. Je compte donc **remplacer la fusion « maximum » par une
valeur serveur autoritaire**, mais **seulement après** que V3 ait routé les
dépenses — sinon on réintroduit la perte de gains que le commit `3fd3d0a` a corrigée.

**Ordre impératif : V1 → V3 → bascule du client en autoritaire strict → V2.**

## V3 — Câblage client (TypeScript)

| Élément | Détail |
|---|---|
| `spendResource` | déjà écrite, **jamais branchée** : à appeler sur les 19 sites de dépense |
| Nouveau `claimCombatReward` | utilisé par `CombatScreen` / `CampaignView`, avec `combat_id` généré côté client |
| `dismantleItem(itemId)` | remplace l'appel par rareté |
| Suppression de `syncCrystalWallet` **grant** | remplacé par `claim_initial_crystals` |
| Mode dégradé | si la base est injoignable, aucun débit/credit n'est inventé : message explicite |

## V4 — (hors périmètre, à décider plus tard) serveur de combat autoritaire

Seule voie pour une garantie complète. Nécessite Edge Functions (aucune aujourd'hui).

---

# PARTIE 5 — RISQUES DE COMPATIBILITÉ

| # | Risque | Gravité | Parade prévue |
|---|---|---|---|
| 1 | **Perte de gains** si le client bascule en autoritaire strict avant V3 | **critique** | ordre impératif V1 → V3 → bascule → V2 |
| 2 | `claim_initial_crystals` remplace `grant` : les cristaux locaux d'un joueur neuf ne montent plus en base | moyen | plafond de reprise unique, **test dédié avant migration** |
| 3 | Changement de signature de `dismantle` → ancien client cassé | moyen | l'ancienne branche renvoie `CLIENT_TOO_OLD` au lieu de créditer ; aucun débit n'est perdu |
| 4 | `grant_combat_rewards` n'a **aucun appelant** : renommage sans risque côté client | nul | — |
| 5 | `save_json` filtré : si un jour une devise y est légitimement écrite par le client, elle sera ignorée | moyen | liste blanche explicite, documentée, testée |
| 6 | `claim_initial_resources` tourne pendant les migrations | faible | idempotent déjà prouvé (`already:true` au 2e appel) |
| 7 | Verrous `FOR UPDATE` et appels concurrents | faible | test de concurrence en V4 des tests |
| 8 | `anon` perd `EXECUTE` : un appel non authentifié reçoit `permission denied` au lieu de `AUTH_REQUIRED` | nul | le client n'appelle jamais sans session |

**Aucune migration ne supprime de ligne. Aucune ne touche `heroes` en V1.**

---

# PARTIE 6 — TESTS DE VALIDATION PRÉVUS

Chacun sera exécuté **en rôle réel** (`set local role authenticated` + `request.jwt.claims`),
dans une transaction annulée pour les cas négatifs.

| # | Test | Attendu |
|---|---|---|
| 1 | `apply_resource_op('silver', 10000, 'grant', 'quest')` répété | `1er: ok` / `2e: refus` (source consommée) |
| 2 | `apply_resource_op(..., 'grant', 'n_importe_quoi')` | `BAD_SOURCE` |
| 3 | `apply_resource_op(..., 'grant', 'admin')` en joueur ordinaire | `FORBIDDEN` |
| 4 | `apply_crystal_op('grant', …)` | **`UNKNOWN_OP`** (opération supprimée) |
| 5 | `dismantle('item_inexistant')` | `ITEM_NOT_FOUND` |
| 6 | `dismantle(item_réel)` **deux fois** | `1er: ok` / `2e: ITEM_NOT_FOUND` |
| 7 | `dismantle` d'un objet **équipé** | `ITEM_EQUIPPED` |
| 8 | `claim_combat_reward(même combat_id)` deux fois | `1er: ok` / `2e: ALREADY_CLAIMED` |
| 9 | `claim_combat_reward(étape inexistante)` | `UNKNOWN_STAGE` |
| 10 | `claim_combat_reward` cauchemar | récompense ×1,8, dans le plafond |
| 11 | **XP du héros** après combat | XP créditée, niveau ≤ 50 |
| 12 | `update heroes set save_json = …('silver', 9999999)` après V2 | valeur serveur rétablie |
| 13 | `update heroes set save_json = …('level', 42)` après V2 | **42 conservé** (pas de sur-blocage) |
| 14 | Achat légitime (achat cristal catégorie 1) | **fonctionne** |
| 15 | Dépense légitime (`spendResource`) | **fonctionne** |
| 16 | Fusion de cristaux | **fonctionne** et reste atomique |
| 17 | Écriture chez un autre joueur | `42501` |
| 18 | `anon` sur les 4 fonctions | `permission denied` |
| 19 | Concurrence : 2 dépenses simultanées sur le même solde | une seule passe |
| 20 | **Sauvegarde du compte réel avant/après** | `silver`, `rubies`, `soulShards`, `honor`, `level`, `saveVersion`, inventaire **identiques** |

Le test 20 est un **instantané pris avant toute migration**, à rejouer après : il
démontre que rien n'a bougé.

---

# PARTIE 7 — MIGRATIONS SQL PRÉVUES (non exécutées)

| Fichier | Contenu | Risque de perte |
|---|---|---|
| `0007_resource_rpc_hardening.sql` | nouvelles versions des 3 fonctions, `REVOKE` sur `anon`, tables `dismantled_items` + `combat_claims`, `claim_initial_crystals` | **aucun** (ajout + remplacement de fonctions) |
| `0008_save_json_guard.sql` | trigger de filtre des devises dans `save_json`, `hero_xp` | aucun (trigger uniquement) |
| `0009_client_wiring` (TypeScript, pas SQL) | câblage des 31 sites | aucun (code client) |

---

# PARTIE 8 — DÉCISIONS QUI T'APPARTIENNENT

1. **Ordre proposé :** V1 seule d'abord (verrou immédiat, zéro risque de perte),
   puis V3 + bascule + V2 dans un second temps. Ou tout d'un bloc ?
2. **`grant` `quest`** : je plafonne à 2 000. Confirmes-tu, ou un autre plafond ?
3. **`dismantle`** : l'objet **équipé** doit-il être refusé, ou démantelé avec
   déséquipement automatique ? (je propose : refusé)
4. **XP du héros par le serveur** : je l'active dans `claim_combat_reward`. Cela
   signifie que l'XP venant des combats passera par la base — les autres sources
   d'XP (quêtes) restent locales pour l'instant. D'accord ?
5. **Serveur de combat autoritaire (V4)** : nécessaire pour une garantie complète,
   hors périmètre aujourd'hui. À planifier ?

---

# ANNEXE — PREUVE QUE LE DIAGNOSTIC N'A RIEN MODIFIÉ

Toutes les requêtes d'exploitation ont été exécutées dans un bloc `begin; … rollback;`.
La relecture finale des tables le confirme : les valeurs sont **celles de ta
sauvegarde réelle**, pas les valeurs des attaques.

| Table | État relevé |
|---|---|
| `player_resources` | 4 lignes — argent 5 524, diamants 128, Éclats 111, honneur 148 (= `save_json`) |
| `crystal_wallets` | 2 lignes — Acier 2, Fer 6 (= anciens cristaux réels, **pas** les 50 Mythiques de l'attaque) |
| `heroes.save_json` | `silver 5524`, `rubies 128`, `saveVersion 4` |
| `save_snapshots` | 10 archives |

Aucune ligne créée, modifiée ou supprimée par ce diagnostic.
