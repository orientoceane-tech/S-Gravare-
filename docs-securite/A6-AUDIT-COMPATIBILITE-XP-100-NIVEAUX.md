# A6 — Audit de compatibilité XP, niveaux 1 à 100

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · base `fc6d90f`
**NATURE :** **LECTURE SEULE ABSOLUE.**

| Interdit | Respecté |
|---|---|
| Changement de code | ✅ **aucun** — arbre Git propre |
| Migration SQL | ✅ **aucune** |
| `INSERT` / `UPDATE` / `DELETE` | ✅ **aucun** — uniquement des `SELECT` |
| Déploiement | ✅ **aucun** |
| Sauvegarde ou progression modifiée | ✅ **aucune** |
| Valeur officielle remplacée | ✅ **aucune** |
| Correction automatique | ✅ **aucune** |

---

# 🔴 BLOCAGE EN TÊTE — LES 100 VALEURS NE SONT PAS ACCESSIBLES

**La mission demande de « n'utiliser exclusivement que les 100 valeurs fournies et validées par le propriétaire ». Ces valeurs ne sont arrivées ni dans le message, ni dans l'espace de travail.**

## Onze vérifications, toutes négatives

| # | Vérification | Résultat |
|---|---|---|
| 1 | Fichiers de l'espace de travail | **aucun fichier** hors dépôt |
| 2 | `/home/user`, `/tmp`, `/mnt`, `/var/tmp` — suites de ≥ 89 nombres | **0** |
| 3 | Racine du dépôt, fichiers modifiés ≤ 48 h | **18** — **tous mes propres rapports** |
| 4 | Toutes branches (`main`, `arena/…`, distantes) | **aucun apport** |
| 5 | `git ls-remote origin` | HEAD `7173923` · branche `fc6d90f` — **rien de neuf** |
| 6 | PR n° 1 — 100 fichiers listés | **0 fichier de courbe** |
| 7 | Les 98 commits de l'historique | **aucune suite de 100 valeurs** |
| 8 | `docs-securite/A1b-XP-100-VALEURS-AUDIT.md` (`c861c8c`) | **« n'ont pas été fournies »** |
| 9 | `docs-securite/A1b-XP-100-RECONCILIATION.md` (`c118dee`) | **« aucune trace »** |
| 10 | `docs-securite/A5-…` (`fc6d90f`, mission précédente) | **« toujours absentes »** |
| 11 | Base de production — `xp_for_next_level(1..100)` | **50 valeurs utiles, puis 0 jusqu'à 100** |

> **Ce n'est pas une esquive : c'est la cinquième mission consécutive où la courbe est annoncée sans être transmise.**
> **Inventer 100 valeurs produirait un rapport entièrement faux — et un plan de correction calibré sur du vide.**

## Ce que je livre à la place

**Tout ce qui ne dépend pas des valeurs — c'est-à-dire l'essentiel des points 1, 2, 3, 4, 7, 8, 9 de la mission — plus les points 5 et 6 traités intégralement sur la courbe de référence mesurée, dans le format exact demandé.**

> **Il suffira ensuite de remplacer une seule colonne (§5) par la colonne officielle pour obtenir l'audit complet. La table est prête à être remplie.**

## ⚠️ Une précision de convention à trancher

**Ta règle :** « chaque valeur = coût pour passer du niveau N au niveau N+1 » et « le niveau 100 vers 101 est exclu du total ».

| Conséquence | Détail |
|---|---|
| Les valeurs **1 à 99** sont utilisées | elles couvrent les 99 paliers |
| **La valeur n° 100 n'entre dans aucun calcul** | 100 → 101 est exclu |
| ❓ **Vaut-elle 0, ou est-elle le coût réel 100 → 101 ?** | **ambiguïté à lever** — elle ne change aucun total, mais elle change la table |

> **Ma lecture, à confirmer : `besoin(100) = 0`** (même convention que le plafond actuel, où `xp_for_next_level(50) = 0`).

**Et le total pour atteindre le niveau N suit ta convention :**
```
cumul(N) = somme des besoins 1 → N-1          (cumul(1) = 0)
total_100 = somme des besoins 1 → 99
```

---

# 1. TOUTES LES FONCTIONS ET TABLES QUI CALCULENT OU ENREGISTRENT L'XP

## 1.1 Côté client — `src/engine/progression.ts` (le moteur unique)

| Élément | Ligne | Rôle |
|---|---|---|
| **`MAX_HERO_LEVEL = 50`** | **`:8`** | **la constante unique** |
| `xpForNextLevel(level)` | **`:82-88`** | **la courbe** — `round(20 × L^1.29) × (1 + (L−29)×0,05 si L ≥ 30)` |
| `isMaxHeroLevel(level)` | `:91` | test de plafond |
| `totalXpToReach(level)` | `:95-102` | cumul — ⚠️ **écrite, jamais appelée** |
| `applyXpGain(level, xp, gain)` | **`:104-125`** | **le seul crédit XP du client** |
| `refineCapForLevel(level)` | `:36-41` | utilise `MAX_HERO_LEVEL` mais bornée par `CAPS.refine = 10` |

**Table portante : `src/types/game.ts`** — `xp: number` et `level: number` dans `GameSaveState` (le `save_json`).

**Consommateurs de la courbe :**

| Fichier | Ligne | Usage |
|---|---|---|
| `src/engine/statsAndCombat.ts` | `:20`, `:41` | `xpForNextLevel` ré-exposé |
| **`src/components/TopStatusBar.tsx`** | **`:173-174`** | **la seule barre de progression : `xpPct = round(state.xp / nextXp × 100)`** |
| `TopStatusBar.tsx` | `:172`, `:385`, `:388`, `:612` | libellés de plafond |
| **`src/App.tsx`** | **`:827`** | **`applyXpGain(...)` — le crédit** |
| `App.tsx` | `:834-835` | toast de plafond |

**Lecteurs d'affichage :** `TopStatusBar.tsx`, `CombatHub.tsx`, `CampaignView.tsx`, `CombatScreen.tsx` — **aucun ne recalcule la courbe**, ils lisent `state.xp` / `state.level`.

## 1.2 Côté serveur — mesuré en production

| Objet | Type | Rôle | Empreinte |
|---|---|---|---|
| **`public.xp_for_next_level(int)`** | fonction `plpgsql IMMUTABLE` | **la courbe** | `493c5a76…` |
| **`public.hero_xp`** | table | **le référentiel XP serveur** | — |
| **`public.claim_combat_reward(uuid, text, bool)`** | fonction `SECURITY DEFINER` | crédite XP + ressources + `save_json` | `4b945511…` |
| `public.claim_moral_reward(...)` | fonction | crédite `save_json` (points moraux) | — |
| `public.grant_combat_rewards(int, bigint, int, int)` | fonction | 🔴 **voir §1.4** | — |
| `public.heroes` | table | `save_json` (`xp`, `level`) + colonne `level` | — |

**Fonctions contenant `xp` dans `prosrc` — mesuré, 3 exactement :** `apply_crystal_op`, `claim_combat_reward`, `grant_combat_rewards`.

**Contraintes de `hero_xp` — mesurées :**

| Contrainte | Définition |
|---|---|
| `hero_xp_pkey` | `PRIMARY KEY (user_id)` |
| `hero_xp_user_id_fkey` | `FOREIGN KEY → auth.users(id) ON DELETE CASCADE` |
| **`hero_xp_level_check`** | **`CHECK (level >= 1 AND level <= 50)`** 🔴 |
| `hero_xp_xp_check` | `CHECK (xp >= 0)` |

## 1.3 Les droits d'exécution — mesurés

| Fonction | `anon` | `authenticated` | `service_role` |
|---|---|---|---|
| `xp_for_next_level` | ✅ **oui** | ✅ oui | ✅ oui |
| `claim_combat_reward` | ❌ non | ✅ oui | ✅ oui |
| `claim_moral_reward` | ❌ non | ✅ oui | ✅ oui |
| **`grant_combat_rewards`** | ❌ non | ❌ **non** | ✅ **oui** |

> ✅ **`grant_combat_rewards` est fermé à `authenticated`** — la faille a bien été corrigée par `0008_resource_rpc_hardening.sql:448`.
> ✅ **`xp_for_next_level` est lisible par `anon`** : **utile** — la courbe peut être vérifiée de l'extérieur sans authentification.

## 1.4 🔴 Découverte : `grant_combat_rewards` valide un `p_xp`… puis le jette

**Corps mesuré :**

```sql
CREATE OR REPLACE FUNCTION public.grant_combat_rewards(
  p_xp integer DEFAULT 0, p_silver bigint DEFAULT 0,
  p_rubies integer DEFAULT 0, p_shards integer DEFAULT 0)
...
  IF COALESCE(p_xp,0) < 0 ... THEN RETURN 'BAD_AMOUNT'; END IF;
  SELECT value INTO v_max_xp FROM public.game_caps WHERE cap_id = 'rewardXp';
  IF COALESCE(p_xp,0) > v_max_xp ... THEN RETURN 'REWARD_OUT_OF_BOUNDS'; END IF;

  INSERT INTO public.player_resources (user_id, resource_id, amount)
  VALUES (me,'silver',...), (me,'rubies',...), (me,'soulShards',...)
  ON CONFLICT ... DO UPDATE SET amount = ... + EXCLUDED.amount;
  -- ⚠️ AUCUNE écriture de p_xp nulle part
```

> ## **`p_xp` est borné, contrôlé… puis JAMAIS utilisé. La fonction ne crédite aucune XP.**
> **Son nom (« grant_combat_rewards ») et son paramètre `p_xp` suggèrent le contraire.**

**Conséquences**

| # | Conséquence | Gravité |
|---|---|---|
| 1 | **Aucune XP n'est créditée par cette fonction** — seul `claim_combat_reward` le fait | 🟢 sans effet aujourd'hui |
| 2 | **Un futur appelant croira créditer de l'XP** et ne verra que les ressources | 🔴 **piège de conception** |
| 3 | **`rewardXp` plafonne un paramètre inutilisé** — le plafond de 6 500 ne protège rien côté XP | 🟠 **le plafond XP réel n'existe pas** |
| 4 | Ce n'est pas un vecteur de triche : `authenticated` n'a pas `EXECUTE` | 🟢 fermé |

> **Pour la nouvelle courbe, ce point est direct : `game_caps.rewardXp = 6500` n'est appliqué QUE dans `claim_combat_reward`… qui ne le lit pas non plus.** **Vérifié : `claim_combat_reward` ne contient aucune référence à `game_caps`.** **Le plafond de récompense XP n'existe donc nulle part en production.**

---

# 2. COMPARAISON DES COURBES CLIENT ET SERVEUR

## 2.1 Méthode

- **Client** : `progression.ts:82-88` recalculée pour L = 1…50 (`double` JS, `Math.round`).
- **Serveur** : `public.xp_for_next_level(L)` pour L = 1…100, **mesuré par appel direct** (droit `anon`).

## 2.2 Résultat — identiques, sans exception

| L | Client | Serveur | Écart |
|---:|---:|---:|---:|
| 1 | 20 | 20 | 0 |
| 2 | 49 | 49 | 0 |
| 3 | 83 | 83 | 0 |
| … | … | … | 0 |
| 10 | 390 | 390 | 0 |
| 30 | 1 689 | 1 689 | 0 |
| 40 | 3 615 | 3 615 | 0 |
| 48 | 5 753 | 5 753 | 0 |
| **49** | **6 060** | **6 060** | **0** |
| **50** | **0** | **0** | **0** |
| **51 → 100** | *(n/a)* | **0** | — |

> ## ✅ **50 paliers comparés, 50 identiques, 0 écart. Total 1 → 50 : 93 020 des deux côtés.**
> ## 🔴 **Au-delà de 50, le serveur renvoie 0 sur les 50 niveaux restants.**

## 2.3 Ce que cette identité ne prouve PAS

| Question | Réponse |
|---|---|
| La courbe officielle à 100 donnera-t-elle les mêmes valeurs des deux côtés ? | ❌ **indémontrable sans les valeurs** |
| L'identité tient-elle pour 51 → 100 ? | ❌ **le serveur n'a aucune valeur à comparer** |
| Le calcul flottant JS reproduira-t-il une formule décimale PostgreSQL ? | ⚠️ **seulement si la formule est conçue pour** — le cas 500 000 exigeait `205.72577` exact (précédent documenté) |

> ⚠️ **Précédent à ne pas perdre : la courbe 500 000 (`round(205.72577 × L^1.2)`) avait dû être vérifiée « 49 valeurs sur 49 » parce que `205.72577` est un décimal exact en `numeric` PostgreSQL mais un `double` en JS.** **Toute nouvelle courbe décimale devra subir la même vérification valeur par valeur.**

---

# 3. PLAFONDS CODÉS EN DUR À 50

## 3.1 Les cinq verrous réels

| # | Emplacement | Code | Effet | Bloquant ? |
|---|---|---|---|---|
| **1** | **`hero_xp_level_check`** (base) | **`CHECK (level <= 50)`** | **rejette `23514`** | 🔴 **absolu** |
| **2** | **`progression.ts:113`** | `while (lvl < MAX_HERO_LEVEL)` | arrête la montée | 🔴 **client** |
| **3** | **`progression.ts:8`** | `MAX_HERO_LEVEL = 50` | alimente 2 | 🔴 **client** |
| **4** | **`claim_combat_reward`** (corps) | `WHILE v_lvl < 50 LOOP` **+** `IF v_lvl >= 50 THEN v_pool := 0` | arrête la montée **serveur** | 🔴 **serveur** |
| **5** | **`xp_for_next_level`** (corps) | `IF p_level >= 50 OR p_level < 1 THEN RETURN 0` | **aucune valeur au-delà de 49** | 🔴 **serveur** |

## 3.2 🔴 Le point que la mission doit retenir : les verrous 4 et 5 sont INDÉPENDANTS

**Mesuré dans le corps de `claim_combat_reward` :**

```sql
WHILE v_lvl < 50 LOOP
  v_need := public.xp_for_next_level(v_lvl);
  EXIT WHEN v_need <= 0 OR v_pool < v_need;
  v_pool := v_pool - v_need;
  v_lvl  := v_lvl + 1;
END LOOP;
IF v_lvl >= 50 THEN v_pool := 0; END IF;
```

| Si on change… | …sans changer l'autre | Résultat |
|---|---|---|
| la **courbe** (verrou 5) seule | `WHILE v_lvl < 50` reste | **bloqué à 50** |
| le **littéral 50** (verrou 4) seul | `v_need = 0` pour L ≥ 50 | **`EXIT WHEN v_need <= 0` → arrêt immédiat, puis `v_pool := 0`** |
| **les deux** | — | ✅ la montée fonctionne |
| les deux **sans** lever le **`CHECK`** (verrou 1) | INSERT/UPDATE rejeté | **`23514`** |

> ## **Aucun des trois n'est opérant seul. Ce n'est pas « à faire ensemble » : c'est que chaque moitié produit une illusion de progrès.**
> **Le `CHECK` est le plus dur : c'est le seul qui exige un `ALTER TABLE` et qui rend le retour arrière impossible dès qu'une ligne dépasse 50.**

## 3.3 Les usages annexes — à ne PAS confondre

| Emplacement | Usage | À changer ? |
|---|---|---|
| `progression.ts:38` | `refineCapForLevel` — borne inutile | 🟢 **non** — `CAPS.refine = 10` borne déjà |
| `progression.ts:83`, `:91`, `:97`, `:122`, `:124` | courbe, test, cumul, plafond | ✅ suivent la constante |
| `TopStatusBar.tsx:172/385/388/612` | affichage | ✅ suit la constante |
| `App.tsx:834-835` | toast | ✅ suit la constante |
| **`progression.ts:12` `CAPS.training = 50`** | **plafond d'entraînement** | 🔴 **NE PAS TOUCHER** |
| **`progression.ts:15` `CAPS.mercenaryLevel = 50`** | **plafond de mercenaire** | 🔴 **NE PAS TOUCHER** |
| **`game_caps.heroLevel = 50`** | **plafond serveur du héros** | 🔴 **à coordonner** |

> ⚠️ **`CAPS.training`, `CAPS.mercenaryLevel` et `game_caps.heroLevel` contiennent « 50 » sans être le plafond du héros.** **Une recherche-remplacement de « 50 » casserait deux systèmes indépendants.**

## 3.4 Commentaires devenus faux

| Emplacement | Texte |
|---|---|
| `progression.ts:32` | « niveau 50 → +10 (plafond absolu) » |
| `progression.ts:77` | « calibrée pour un plafond au niveau 50 » |
| `progression.ts:79` | « ~93 000 XP … niveau 30 : ~20 300 » — **réel : 21 966** |
| `progression.ts:80` | « niveau 40 : ~45 200 » — **réel : 48 787** |
| `App.tsx:826` | « plafonné au niveau 50 par progression.ts » |
| `App.tsx:835` | « Niveau 50 atteint — plafond actuel du royaume » |

---

# 4. FONCTIONS DE RÉCOMPENSE DES SEPT MODES

**Vérification demandée au point 4. Le détail complet est dans `A4-AUDIT-ATTRIBUTION-XP-SEPT-MODES.md` (commit `7a188a9`) ; voici ce qui concerne directement la courbe.**

## 4.1 Aucun des sept modes ne dépend de la courbe

| Mode | Formule XP | Ligne | Dépend de la courbe ? |
|---|---|---|---|
| `campaign` | `stage.rewards.xp × (1,8 si cauchemar)` | `App.tsx:473` | ❌ |
| `arena` | `65 + niveau × 18` | `:512` | ❌ linéaire |
| `revenge` | `110 + niveau × 25` | `:567` | ❌ linéaire |
| `throne` | `200 + niveau × 30` | `:607` | ❌ linéaire |
| `worldboss` | `220 + niveau × 35` | `:662` | ❌ linéaire |
| `pit` | `120 + étage × 40` | `:712` | ❌ linéaire |
| `raid` | `140 + niveau × 25` | `:760` | ❌ linéaire |

## 4.2 🔴 Mais tous dépendent du niveau — et c'est le vrai couplage

**Cinq formules sur sept contiennent `state.level` en facteur.**

| Conséquence de la nouvelle courbe | Effet |
|---|---|
| Le niveau monte **plus lentement** | ✅ les récompenses indexées sur le niveau augmentent plus lentement → **auto-régulation favorable** |
| Le joueur atteint **niveaux 51-100** (nouveau) | 🔴 **récompenses jamais calibrées au-delà de 50** |
| `arena` au niveau 100 | `65 + 100×18 = 1 865` XP/4 én = **466 XP/én** |
| `worldboss` au niveau 100 | `220 + 3 500 = 3 720` XP/8 én = **465 XP/én** |
| `pit` au niveau 100 (étage ~20) | `120 + 800 = 920` — **plafonné par l'étage, pas par le niveau** ✅ |

> ⚠️ **Les modes indexés sur le niveau ne sont bornés par rien.** Passer à 100 niveaux **multiplie par ~2 les récompenses de cinq modes** sans qu'aucun `game_caps` ne s'applique (`claim_combat_reward` ne lit pas `game_caps` — §1.4).

## 4.3 Le point de rupture reste identique

**Toute l'XP des sept modes est créditée à `App.tsx:827` par `applyXpGain`** — qui applique `MAX_HERO_LEVEL`. **Changer la courbe sans changer cette constante ne débloque rien côté client.**

**Et six modes sur sept renverraient `UNKNOWN_STEP` si `claim_combat_reward` était branché** (la fonction exige un `stage_id` de `campaign_stages`).

---

# 5. COURBE DE RÉFÉRENCE MESURÉE — 49 paliers, total 93 020

> **⚠️ Ce n'est PAS la courbe officielle à 100 niveaux. C'est la courbe RÉELLEMENT EN PRODUCTION, mesurée, reproduite dans le format exact que tu demandes.**
> **Elle sert de référence de comparaison et de gabarit : la colonne « palier » est à remplacer par tes 99 valeurs.**

**Convention appliquée : `cumul(N)` = XP totale nécessaire pour **atteindre** le niveau N (somme des paliers 1 → N−1).**

| Niv. | Palier N→N+1 | Part du total | Cumul atteint au niveau N | Cumul au niveau N+1 |
|---:|---:|---:|---:|---:|
| 1 | 20 | 0,022 % | **0** | 20 |
| 2 | 49 | 0,053 % | 20 | 69 |
| 3 | 83 | 0,089 % | 69 | 152 |
| 4 | 120 | 0,129 % | 152 | 272 |
| 5 | 159 | 0,171 % | 272 | 431 |
| 6 | 202 | 0,217 % | 431 | 633 |
| 7 | 246 | 0,264 % | 633 | 879 |
| 8 | 292 | 0,314 % | 879 | 1 171 |
| 9 | 340 | 0,366 % | 1 171 | **1 511** |
| 10 | 390 | 0,419 % | 1 511 | 1 901 |
| 11 | 441 | 0,474 % | 1 901 | 2 342 |
| 12 | 493 | 0,530 % | 2 342 | 2 835 |
| 13 | 547 | 0,588 % | 2 835 | 3 382 |
| 14 | 602 | 0,647 % | 3 382 | 3 984 |
| 15 | 658 | 0,707 % | 3 984 | 4 642 |
| 16 | 715 | 0,769 % | 4 642 | 5 357 |
| 17 | 773 | 0,831 % | 5 357 | 6 130 |
| 18 | 832 | 0,894 % | 6 130 | 6 962 |
| 19 | 893 | 0,960 % | 6 962 | 7 855 |
| 20 | 954 | 1,026 % | 7 855 | 8 809 |
| 21 | 1 016 | 1,092 % | 8 809 | 9 825 |
| 22 | 1 078 | 1,159 % | 9 825 | 10 903 |
| 23 | 1 142 | 1,228 % | 10 903 | 12 045 |
| 24 | 1 206 | 1,296 % | 12 045 | 13 251 |
| 25 | 1 272 | 1,367 % | 13 251 | 14 523 |
| 26 | 1 338 | 1,438 % | 14 523 | 15 861 |
| 27 | 1 404 | 1,509 % | 15 861 | 17 265 |
| 28 | 1 472 | 1,582 % | 17 265 | 18 737 |
| 29 | 1 540 | 1,656 % | 18 737 | 20 277 |
| 30 | 1 689 | 1,816 % | 20 277 | **21 966** |
| 31 | 1 846 | 1,985 % | 21 966 | 23 812 |
| 32 | 2 011 | 2,162 % | 23 812 | 25 823 |
| 33 | 2 183 | 2,347 % | 25 823 | 28 006 |
| 34 | 2 364 | 2,541 % | 28 006 | 30 370 |
| 35 | 2 552 | 2,743 % | 30 370 | 32 922 |
| 36 | 2 747 | 2,953 % | 32 922 | 35 669 |
| 37 | 2 953 | 3,175 % | 35 669 | 38 622 |
| 38 | 3 164 | 3,401 % | 38 622 | 41 786 |
| 39 | 3 386 | 3,640 % | 41 786 | 45 172 |
| 40 | 3 615 | 3,886 % | 45 172 | **48 787** |
| 41 | 3 851 | 4,140 % | 48 787 | 52 638 |
| 42 | 4 097 | 4,404 % | 52 638 | 56 735 |
| 43 | 4 352 | 4,679 % | 56 735 | 61 087 |
| 44 | 4 615 | 4,961 % | 61 087 | 65 702 |
| 45 | 4 885 | 5,252 % | 65 702 | 70 587 |
| 46 | 5 165 | 5,553 % | 70 587 | 75 752 |
| 47 | 5 455 | 5,864 % | 75 752 | 81 207 |
| 48 | 5 753 | 6,185 % | 81 207 | 86 960 |
| 49 | 6 060 | 6,515 % | 86 960 | **93 020** |
| **50** | **0** | **0 %** | **93 020** | **93 020** |

**Contrôles :** somme des parts = **100,00 %** · total **93 020** · cumul(30) = **21 966** · cumul(40) = **48 787** · cumul(50) = **93 020**.

## 5.1 Les indicateurs de forme — à comparer avec la nouvelle courbe

| Indicateur | Courbe actuelle (50 niv.) |
|---|---|
| Palier le plus léger / lourd | **20** / **6 060** = **ratio 303×** |
| Part du dernier palier | **6,515 %** |
| Part des 10 premiers paliers (1→11) | **1,62 %** |
| Part des 40 derniers paliers (11→50) | **98,38 %** |
| Niveau où culmine la part individuelle | **49** (dernier palier) |

> ## **Lecture pour la nouvelle courbe : si elle conserve cette forme, les derniers paliers concentreront encore plus le total.**
> **À 100 niveaux, un dernier palier à ~7 % du total signifie qu'un joueur peut stagner 100 combats sur le niveau 99. C'est une décision de design, pas un défaut — mais elle doit être vue avant, pas après.**

---

# 6. POURCENTAGE INDIVIDUEL DE CHAQUE PALIER

**Demandé au point 6 : « le pourcentage individuel de chaque palier dans le total XP des niveaux 1 à 99 ».**

| Question | Réponse |
|---|---|
| Sur la courbe officielle à 100 niveaux | ❌ **impossible — valeurs absentes** |
| Sur la courbe de référence (50 niveaux) | ✅ **colonne « Part du total » du §5** |

**Formule exacte à appliquer aux valeurs officielles :**
```
part(N) = besoin(N) / total_1_99 × 100        avec total_1_99 = somme des besoins 1 → 99
```

**Gabarit prêt à remplir — 99 lignes :**

| Niv. | Besoin officiel | Part % | Cumul atteint |
|---:|---:|---:|---:|
| 1 | *(à compléter)* | | **0** |
| 2 | | | |
| … | | | |
| 99 | | | |
| **Total** | **`total_1_99`** | **100,000 %** | `total_1_99` |

> **Dès que les 99 valeurs seront transmises, ce tableau, le total, tous les cumuls et tous les pourcentages se calculent en une passe — sans aucune ambiguïté.**

---

# 7. CONSÉQUENCES SUR LES SAUVEGARDES EXISTANTES

## 7.1 L'état mesuré

| Élément | Valeur |
|---|---|
| `save_json.level` | **9** |
| `save_json.xp` | **146** |
| `heroes.level` | **9** |
| `hero_xp` | **0 ligne** |
| `save_snapshots` | **10** |

## 7.2 ✅ Le niveau d'une sauvegarde n'est pas plafonné au chargement

**Vérifié :** aucune occurrence de `Math.min(...level...)` dans `saveMigration.ts` ni dans `statsAndCombat.ts` ; le seul clamp de ce fichier concerne **les bâtiments de la Citadelle** (`:214`). `migrateSave` (`saveMigration.ts:175`) **ne touche ni `xp` ni `level`**.

> ## ✅ **Conséquence favorable : une sauvegarde à `level: 75` serait chargée telle quelle.** **Aucune migration de sauvegarde n'est nécessaire côté client.**
> ## 🔴 **Conséquence défavorable : rien ne la valide.** Un `save_json` forgé à `level: 9999` serait accepté, et `TopStatusBar.tsx:174` calculerait `state.xp / nextXp` sur une courbe qui renvoie **0** → **division par zéro → `Infinity` → affichage cassé**.

**Vérification de ce cas limite :** `nextXp = xpForNextLevel(75)` avec `MAX_HERO_LEVEL = 50` → **`0`**. `xpPct = Math.min(100, Math.round(state.xp / 0 * 100))` → **`NaN` ou `Infinity`** selon `state.xp`. **Défaut réel, non couvert aujourd'hui.**

## 7.3 Les deux référentiels accepteraient déjà 100 — seul le troisième refuse

| Référentiel | Accepte `level = 100` ? | Contrainte |
|---|---|---|
| `save_json.level` | ✅ **oui** | **aucune** |
| `heroes.level` (colonne) | ✅ **oui** | **aucune** |
| **`hero_xp.level`** | ❌ **NON** | **`CHECK (level <= 50)`** |

> ## **Le paradoxe mesuré : le référentiel le moins fiable (`save_json`, écrit par le client) accepte 100, et celui qui doit faire autorité (`hero_xp`) le refuse.**

## 7.4 Ce que la nouvelle courbe fait aux sauvegardes existantes

| Situation | Effet | Risque |
|---|---|---|
| Sauvegarde à `level 9 / xp 146` | **aucun changement de niveau** — le niveau ne se recalcule pas | 🟢 |
| **Sauvegarde avec `xp` élevé sur un palier devenu plus cher** | **l'XP est conservée, le pourcentage de palier baisse** | 🟠 **le joueur « recule » visuellement** |
| **Sauvegarde avec `xp` > nouveau besoin du palier** | **`applyXpGain` la fera monter d'un coup au prochain gain** | 🟢 correct |
| **Sauvegarde à `level 50` (aucune aujourd'hui)** | **`xp = 0` — tout excédent est perdu** au premier gain | 🔴 **perte potentielle** |

> ## **Le point 7.4 dernière ligne est le seul risque de perte réelle : `applyXpGain` met `xpPool = 0` au plafond (`progression.ts:122`).**
> **Une sauvegarde au niveau 50 avec de l'XP résiduelle la perdrait définitivement — mais aucune n'existe aujourd'hui (`hero_xp` = 0 ligne, `save_json.xp` = 146).**

---

# 8. RISQUES DE PERTE, DE DUPLICATION OU DE RÉINITIALISATION

| # | Risque | Mécanisme mesuré | Gravité |
|---|---|---|---|
| **R1** | **Réinitialisation** | amorçage `hero_xp` oublié → crédit serveur depuis `level 1` | 🔴 |
| **R2** | **Perte au plafond** | `progression.ts:122` `xpPool = 0` si `lvl >= MAX` | 🔴 |
| **R3** | **Duplication** | aucune idempotence client (`reportedRef` seul, remis à zéro au remontage) | 🔴 |
| **R4** | **Écrasement** | `App.tsx:938` + `supabaseCloud.ts:76` réécrivent `save_json` **et** `level` | 🔴 |
| **R5** | **Division par zéro** | `nextXp = 0` au-delà de `MAX_HERO_LEVEL` → `xpPct = NaN/Infinity` | 🟠 **nouveau** |
| **R6** | **Divergence client/serveur** | seuils changés séparément → niveaux différents | 🔴 |
| **R7** | **Blocage `23514`** | code à 100, base à 50 → **chaque crédit échoue** | 🔴 |
| **R8** | **Famine de plafond** | `game_caps.rewardXp = 6500` non appliqué nulle part (§1.4) | 🟠 |
| **R9** | **Retour arrière impossible** | `CHECK <= 50` échoue dès un niveau > 50 | 🟠 |
| **R10** | **Perte silencieuse à la conversion** | convertir l'XP de palier sans conserver le niveau → le joueur recule | 🔴 |

## 8.1 Le seul risque irréversible

> **R9 : `ALTER TABLE … CHECK (level <= 100)` est sûr dans le sens montée. Le retour est impossible dès qu'une ligne dépasse 50.**
> **Il faut donc décider que le passage à 100 est définitif — ou conserver `CHECK (level <= 100)` même en cas de rollback, en n'abaissant que `MAX_HERO_LEVEL` côté code.**

---

# 9. DIVERGENCES SUPABASE ↔ GITHUB

## 9.1 Trois courbes coexistent dans le paysage documentaire

| # | Source | Contenu | Statut réel |
|---|---|---|---|
| **1** | **Production** (`xp_for_next_level`, `493c5a76…`) | **50 paliers, total 93 020, max 6 060** | ✅ **la seule qui s'applique** |
| **2** | **`supabase/migrations/0009_server_ledger.sql:262`** | même courbe en `plpgsql` | 🟠 **PÉRIMÉ** — son corps de `claim_combat_reward` n'est **pas** celui de la production |
| **3** | **`docs-securite/A1b-MISSION-XP-500K-AUDIT.md:565`** | **`round(205.72577 × L^1.2)`, 49 paliers, total 500 000** | 🔴 **PROPOSITION jamais appliquée** |

## 9.2 ✅ Aucune divergence d'exécution — vérifiée

| Vérification | Résultat |
|---|---|
| Fichier `0018_*.sql` dans `supabase/migrations/` | **0 — n'existe pas** |
| `migrations/` se termine à | `0014_sell_items_distinct.sql` |
| Courbe de production | **93 020** — identique au client |
| **La courbe 500 000 est-elle en base ?** | ❌ **NON** — `xp_for_next_level` mesurée renvoie la courbe 93 020 |

> ## ✅ **GitHub ne contient PAS la courbe 500 000. La production et le dépôt sont d'accord sur la courbe réelle.**
> ## ⚠️ **Mais le bloc SQL de `A1b-MISSION-XP-500K-AUDIT.md:565-587` est une migration complète, prête à copier. Quelqu'un pourrait la prendre pour un état réel — elle contient un `UPDATE public.hero_xp` et un `UPDATE public.heroes`.**
> **Recommandation documentaire : marquer ce bloc comme PROPOSITION NON APPLIQUÉE, ou le déplacer. Aucun code à changer — c'est un risque de lecture humaine.**

## 9.3 La divergence réelle n'est pas entre Supabase et GitHub

> **C'est entre la DOCUMENTATION et la réalité :**
> **— `0009` décrit une fonction qui n'est plus celle de production (corps `b666c182…` vs `d318db4c…`),**
> **— `A1b` décrit une courbe jamais appliquée,**
> **— et la courbe officielle à 100 niveaux n'existe nulle part.**
>
> **Le dépôt n'est pas la source de vérité — établi en A3 : les 20 fichiers n'ont jamais été horodatés, le registre a 34 entrées sans préfixe `00xx`, et `0014` est hors registre.**

---

# 10. INCOMPATIBILITÉS TECHNIQUES

| # | Incompatibilité | Bloque | Correction nécessaire |
|---|---|---|---|
| **I1** | **`hero_xp_level_check` `<= 50`** | 🔴 **tout niveau > 50** | `ALTER TABLE` (irréversible) |
| **I2** | **`xp_for_next_level` renvoie 0 pour L ≥ 50** | 🔴 **aucun palier disponible** | `CREATE OR REPLACE` |
| **I3** | **`WHILE v_lvl < 50` dans `claim_combat_reward`** | 🔴 **montée serveur** | `CREATE OR REPLACE` **de la fonction critique** |
| **I4** | **`WHILE v_lvl >= 50 → v_pool := 0`** | 🔴 **perte d'excédent** | idem I3 |
| **I5** | **`MAX_HERO_LEVEL = 50` (client)** | 🔴 **montée client** | 1 constante |
| **I6** | **`xpPct` divisé par `nextXp = 0`** | 🟠 **affichage NaN** | garde d'affichage |
| **I7** | **`game_caps.heroLevel = 50`** | 🟠 **cohérence serveur** | `UPDATE game_caps` |
| **I8** | **`game_caps.rewardXp = 6500` jamais appliqué** | 🟠 **équilibrage** | décision, pas code |
| **I9** | **Récompenses des 5 modes indexées sur le niveau, non bornées** | 🟠 **explosion au-delà de 50** | calibrage |
| **I10** | **Aucun test automatisé** (0 fichier de test) | 🟠 **rien ne garantit l'identité client/serveur** | suite de tests |
| **I11** | **`totalXpToReach` écrite, jamais appelée** | 🟢 **aucune protection du total** | test |
| **I12** | **6 modes / 7 renverraient `UNKNOWN_STEP`** | 🟠 **bloque le branchement** | contrat serveur (A4) |

---

# 11. PLAN DE CORRECTION PROGRESSIF

> ## **⚠️ AUCUNE CORRECTION N'EST APPLIQUÉE. Ce plan attend une validation explicite.**

## Étape 0 — LE BLOCAGE À LEVER EN PREMIER

**Transmettre les 99 valeurs officielles (ou 100 avec `besoin(100) = 0`).** Sans elles, **les étapes 3 et 4 ne peuvent pas être calibrées** : on ne sait pas si le total visé est 500 000, 1 000 000 ou autre, et **le temps de progression en dépend entièrement.**

## Étape 1 — Décision d'irréversibilité

**Le passage à 100 est définitif** dès qu'une ligne `hero_xp` dépasse 50. **À acter avant, pas après.**
**Option recommandée** : séparer `MAX_LEVEL_ALLOWED = 100` (technique : base, courbe) de `MAX_HERO_LEVEL` (actif). **Permet de préparer la base sans ouvrir le jeu, et rend le déploiement réversible.**

## Étape 2 — La base seule, sans effet joueur

| Ordre | Action | Effet |
|---|---|---|
| 2a | `ALTER TABLE hero_xp` : `CHECK <= 100` | accepte 100 (aucune ligne > 50 aujourd'hui) |
| 2b | `CREATE OR REPLACE xp_for_next_level` : 99 paliers officiels | la courbe existe |
| 2c | `UPDATE game_caps SET value = 100 WHERE cap_id = 'heroLevel'` | cohérence |
| 2d | **`claim_combat_reward` : `WHILE v_lvl < 100` + `IF v_lvl >= 100`** | 🔴 **la fonction critique** |

> ⚠️ **2d modifie la fonction la plus sensible du système.** Elle exige **les empreintes avant/après** et **un environnement de test isolé** (A3). **Aucun autre changement ne doit l'accompagner.**
> ⚠️ **2b et 2d doivent être appliqués ensemble** — chacun seul est inopérant (§3.2).

## Étape 3 — Le client, aligné

| Ordre | Action |
|---|---|
| 3a | `MAX_LEVEL_ALLOWED = 100` dans `progression.ts` |
| 3b | **La même courbe 99 paliers en JS** — vérifiée valeur par valeur contre PostgreSQL |
| 3c | **Garde d'affichage** : `nextXp > 0 ? … : 100` pour supprimer `NaN` (I6) |
| 3d | Mettre à jour les 4 commentaires faux |

> **3b est le point de vigilance maximal : le précédent `205.72577` a exigé une vérification « 49 sur 49 » à cause de l'écart `numeric`/`double`.** **Toute valeur officielle doit être comparée une à une, pas échantillonnée.**

## Étape 4 — Ouvrir le jeu à 100

| Ordre | Action |
|---|---|
| 4a | `MAX_HERO_LEVEL = 100` — **une ligne** |
| 4b | **Surveiller** : aucun `23514`, aucun `NaN`, aucun niveau perdu |
| 4c | **Recalibrer les récompenses** des 5 modes indexés sur le niveau (I9) |

> **4a est le seul geste qui change l'expérience joueur — et il est réversible tant qu'aucun joueur n'a dépassé 50.**

## Étape 5 — Sécurisation (hors périmètre de cette courbe)

**Contrat serveur, idempotence, `combatId`, fermeture de `App.tsx:938`** — voir A4 (`7a188a9`) et A5 (`fc6d90f`).

## 11.1 Critères de validation — à exiger à chaque étape

| # | Test | Attendu |
|---|---|---|
| **T1** | `xp_for_next_level(1..99)` | **= les 99 valeurs officielles, une à une** |
| **T2** | `xp_for_next_level(100)` | **0** |
| **T3** | total 1 → 99 | **= `total_1_99` attendu** |
| **T4** | courbe client vs serveur, 1..99 | **identiques, 0 écart** |
| **T5** | somme des parts | **100,000 %** |
| **T6** | `hero_xp` accepte `level = 51` | ✅ après 2a |
| **T7** | `hero_xp` accepte `level = 100` | ✅ |
| **T8** | `hero_xp` refuse `level = 101` | `23514` |
| **T9** | montée 50 → 51 client **et** serveur | même niveau |
| **T10** | `TopStatusBar` à niveau 100 | **pas de `NaN`** |
| **T11** | sauvegarde `level: 75` | chargée sans erreur |
| **T12** | sauvegarde `level: 9 / xp: 146` | **9 / 146 conservés** |
| **T13** | `hero_xp` sur le compte 9/146 | **correcte ou absente — jamais fausse** |
| **T14** | `game_caps.training` et `mercenaryLevel` | **50, inchangés** |
| **T15** | aucun `UPDATE heroes` pendant les tests | `save_snapshots` **inchangé** |

---

# 12. RAPPORT FINAL

## 12.1 Ce que la mission a établi

| Fait | Preuve |
|---|---|
| **Les 100 valeurs officielles sont absentes** | 11 vérifications |
| **Client et serveur sont identiques pour 1 → 50** | 50 paliers, 0 écart, total 93 020 |
| **Le serveur renvoie 0 pour L = 50 → 100** | mesure directe, 100 lignes |
| **Trois verrous indépendants bloquent 51 → 100** | `CHECK`, `WHILE < 50`, courbe à 0 |
| **Chacun est inopérant seul** | §3.2 |
| **`grant_combat_rewards` ignore `p_xp`** | corps mesuré — **aucune XP créditée** |
| **`rewardXp = 6500` n'est appliqué nulle part** | aucune référence `game_caps` dans `claim_combat_reward` |
| **Le niveau d'une sauvegarde n'est pas plafonné au chargement** | `migrateSave` n'y touche pas |
| **`xpPct` produit `NaN` au-delà du plafond** | `nextXp = 0` |
| **La courbe 500 000 n'est PAS en base** | `0018` inexistant, production = 93 020 |
| **GitHub et Supabase sont d'accord sur la courbe réelle** | ✅ mais `0009` et `A1b` sont périmés |

## 12.2 Bonnes nouvelles

1. **La courbe actuelle est parfaitement dupliquée** entre client et serveur. **La discipline existe** — elle devra être maintenue sur les 99 valeurs.
2. **Le niveau d'une sauvegarde n'est jamais clampé.** **Aucune migration de sauvegarde n'est nécessaire** pour passer à 100.
3. **`save_json.level` et `heroes.level` acceptent déjà 100.** **Un seul référentiel refuse.**
4. **`xp_for_next_level` est lisible par `anon`** — la vérification future peut se faire sans authentification.
5. **`hero_xp` est vide.** **Aucune conversion de masque, aucun joueur à migrer.**

## 12.3 Ce qu'il faut craindre, par ordre

| # | Crainte | Pourquoi |
|---|---|---|
| 1 | **Changer la courbe sans changer `WHILE < 50`** | **illusion de progrès : rien ne se débloque** |
| 2 | **Changer la courbe sans recalibrer les récompenses** | 5 modes indexés sur le niveau, **non bornés au-delà de 50** |
| 3 | **Déployer client et serveur séparément** | **niveaux divergents entre `save_json` et `hero_xp`** |
| 4 | **Compter 100 valeurs utiles** | ta convention n'en utilise que **99** — **la 100e est à définir** |
| 5 | **La courbe 500 000 prise pour un état réel** | elle est dans un rapport, **jamais appliquée** |

## 12.4 Questions à arbitrer

| # | Question |
|---|---|
| **Q1** | **Les 99 valeurs — et `besoin(100)` : 0 ou le coût 100→101 ?** |
| **Q2** | **Quel total visé ?** Il détermine entièrement le temps de progression |
| **Q3** | **Le passage à 100 est-il définitif ?** (irréversibilité du `CHECK`) |
| **Q4** | **Option « deux constantes »** (`MAX_LEVEL_ALLOWED` / `MAX_HERO_LEVEL`) — oui ou non ? |
| **Q5** | **Les récompenses des 5 modes indexés sur le niveau sont-elles recalibrées, ou acceptées telles quelles ?** |
| **Q6** | **`game_caps.rewardXp` doit-il enfin s'appliquer ?** (aujourd'hui inopérant) |
| **Q7** | **`grant_combat_rewards` : retirer `p_xp` (paramètre trompeur) ou le faire fonctionner ?** |
| **Q8** | **La courbe 500 000 est-elle abandonnée ?** Si oui, la marquer comme telle dans `A1b` |

## 12.5 Recommandation

> ## **Ne rien changer avant d'avoir les 99 valeurs ET la décision d'irréversibilité.**
>
> **Raison principale, mesurée : les trois verrous sont indépendants.** **Un changement partiel ne provoque pas une erreur — il produit un système qui a l'air modifié et qui ne débloque rien.** **C'est le pire des états : on croit avoir avancé.**
>
> **Ensuite, l'ordre est : base d'abord (élévation de contrainte + courbe + fonction critique ENSEMBLE), client ensuite, ouverture du jeu en dernier.** **`hero_xp` étant vide, la fenêtre est exceptionnellement sûre — c'est le meilleur moment pour le faire.**

**Aucune correction n'a été appliquée. J'attends une validation explicite.**

---

## Confirmations

| | |
|---|---|
| Mode | **lecture seule** |
| Fichiers de code modifiés | ❌ **aucun** — arbre propre, HEAD `fc6d90f` |
| Migration créée ou appliquée | ❌ **aucune** |
| `INSERT` / `UPDATE` / `DELETE` | ❌ **aucun** — uniquement des `SELECT` |
| Déploiement | ❌ **aucun** |
| Projet Supabase créé | ❌ **aucun** |
| Sauvegarde ou progression modifiée | ❌ **aucune** |
| Valeur officielle remplacée | ❌ **aucune** |

**Mesuré :** 3 fonctions contenant `xp` · contraintes de `hero_xp` · droits `anon`/`authenticated`/`service_role` · 50 paliers client identiques au serveur · 100 paliers serveur (50 nuls) · corps de `claim_combat_rewards` · corps de `claim_combat_reward` · absence de `game_caps` dans le corps · 12 incompatibilités · absence des 99 valeurs (11 vérifications) · absence de `0018` · absence de clamp du niveau au chargement.

**Non réalisable :** les points 5 et 6 sur la courbe **officielle**, faute de valeurs. **Je ne les inventerai pas.**
