# Mission XP — progression à 500 000 XP et sécurisation serveur

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `bb792ad`
**Mode :** **AUDIT ET CONCEPTION — aucune modification**
**Project ref :** `mpihbxbyzbfwvoprbuph` (PostgreSQL 17)

---

# SYNTHÈSE

| # | Question | Réponse |
|---|---|---|
| **Qui fait autorité pour l'XP ?** | **Personne.** Trois référentiels divergents, et c'est **le client** qui gagne en pratique |
| **Pourquoi `hero_xp` est vide ?** | `claim_combat_reward` n'a **jamais été appelée** (`0009:287` : « aucune n'est encore appelée en V2 ») |
| **Qui modifie le niveau ?** | **Le client seul** (`level: state.level`), aucun `CHECK`, aucun trigger |
| **Client et serveur, même formule ?** | ✅ **OUI**, vérifié ligne à ligne |
| **Le total actuel ?** | **93 020 XP** — pas 500 000 |
| **Nouvelle courbe exacte à 500 000 ?** | ✅ **trouvée et prouvée** — 49 valeurs identiques en JS et en PostgreSQL |

> ## ⚠️ **Le point le plus grave n'est pas la formule : c'est le passage de 93 020 à 500 000.**
>
> **La difficulté est multipliée par 5,37. Un joueur niveau 9 avec 146 XP tomberait au niveau 3 s'il gardait son XP brute.**
> **La courbe ne peut pas changer sans une conversion qui préserve les niveaux.**

---

# 1. OÙ EST LA RACINE

## 1.1 Trois référentiels, trois propriétaires

| Référentiel | Valeur mesurée | Écrit par | Autorité |
|---|---|---|---|
| **`hero_xp`** | **0 ligne** | `claim_combat_reward` — **jamais appelée** | **de droit** — mais vide |
| **`save_json.xp` / `.level`** | **146 / 9** | **le client** (`save_json: state`) | **de fait** |
| **`heroes.level`** | **9** | **le client** (`level: state.level`) | affichage / `hero_public` |

## 1.2 La chaîne causale complète

```
0009  crée hero_xp + claim_combat_reward
      └─ 0009:287 — « Aucune n'est encore appelée en V2 »
      └─ le branchement n'a JAMAIS eu lieu

      → les combats créditent LOCALEMENT
        App.tsx:827  applyXpGain(prev.level, prev.xp, combatCtx.rewards.xp)
        progression.ts:104-125

      → syncHeroToCloud pousse save_json ENTIER
        supabaseCloud.ts:81  save_json: state

      → save_json devient l'autorité DE FAIT
      → hero_xp reste vide

0009:730-737  claim_combat_reward initialise à (0, 1)
              └─ v_pool := v_xp_row.xp + v_xp   ← lit hero_xp, jamais save_json

0009:757-763  écrit to_jsonb(v_pool) ABSOLU dans save_json
              └─ brancher = écraser 146 XP et le niveau 9 par (0 + récompense)
```

## 1.3 La source d'autorité réelle

> **C'est `save_json`, écrit par le client, qui fait autorité.** Le serveur n'est **pas** l'autorité — il est contourné.

## 1.4 Ce qui peut écraser ou réinitialiser l'XP

| # | Mécanisme | Effet |
|---|---|---|
| **1** | `syncHeroToCloud` (`:81`) | `save_json` **entier** — écrase tout gain serveur |
| **2** | `pushCloudSave` (`:187`) | idem |
| **3** | `computeProgressScore` (`:52`) — **500 pts par objet** | une vieille sauvegarde « riche en objets » **gagne l'arbitrage** |
| **4** | `claim_combat_reward` **sans amorce** | `save_json.xp` ← `v_pool` calculé depuis `(0,1)` |
| **5** | `handleResetSave` (`App.tsx:2247`) | remise à zéro volontaire |
| **6** | `upgradeLegacySave` (`...source`) | conserve l'existant — **pas un risque** |

## 1.5 Des fonctions serveur utilisent-elles des valeurs XP obsolètes ? — **OUI, une seule**

| Fonction | Lit `save_json` avant d'écrire ? | Verdict |
|---|---|---|
| `sell_items` | ✅ `0014:329` `FOR UPDATE` | ✅ sain |
| `claim_quest_reward` | ✅ `0011:517` | ✅ sain |
| `claim_moral_reward` | ✅ `0012:628` | ✅ sain |
| **`claim_combat_reward`** | ❌ **jamais** | 🔴 **valeur obsolète** |

**Et c'est la seule dont l'écriture soit *absolue* (`to_jsonb(v_pool)`) au lieu d'être *dérivée de l'existant*.**

## 1.6 Client et serveur : même formule ? — **OUI, vérifié**

| Client — `progression.ts:82-88` | Serveur — `0009:262-277` |
|---|---|
| `Math.round(20 * Math.pow(level, 1.29))` | `round(20 * power(p_level, 1.29))` |
| `level >= 30 ? 1 + (level-29)*0.05 : 1` | `CASE WHEN p_level >= 30 THEN 1 + (p_level-29)*0.05 ELSE 1 END` |
| `Math.round(base * lateGame)` | `round(base * tard)::int` |

**Identiques.** Comparaison des boucles de montée (`applyXpGain` `progression.ts:104-125` vs `0009:739-749`) : **également identiques**, y compris le plafond 50 et la remise à zéro de l'excédent.

> **La formule n'est pas le problème. Le total l'est.**

---

# 2. LE TOTAL ACTUEL ET LE PROBLÈME DE CALIBRAGE

## 2.1 Mesuré

```
Total XP niveau 1 → 50 (courbe actuelle)  : 93 020
Niveau 10 :  1 511      Niveau 30 : 20 277      Niveau 40 : 45 172
Part des niveaux 40-49 : 51 234  soit 55,1 % du total
```

## 2.2 Les sources de gain réelles — **mesurées**

| Source | Formule | XP par victoire |
|---|---|---|
| **Campagne** (15 étapes, `campaign_stages`) | `reward_xp` | **75 → 6 500** |
| **Total campagne entier** | — | **23 850** |
| Arène | `65 + rival.level * 18` | ~100 → 950 |
| Revanche | `110 + state.level * 25` | 135 → 1 360 |
| Trône | `200 + state.level * 30` | 230 → 1 700 |
| Boss mondial | `220 + state.level * 35` | 255 → 1 970 |
| **Puits** (étages infinis) | `120 + fl * 40` | **illimité** |
| Raid | `140 + state.level * 25` | 165 → 1 390 |

> **La campagne entière (23 850 XP) ne représente que 4,8 % du total visé.**
> **Les 500 000 XP reposent donc sur les modes répétables — et surtout sur le Puits, infini.**

## 2.3 Ce que cela implique

| Réalité | Conséquence |
|---|---|
| Campagne = 1 seule passe | ne peut pas financer 500 000 |
| Arène / Revanche / Trône / Boss / Raid = répétables | **c'est le farm** |
| Puits = étages infinis | **source principale, non bornée** |

> **Fixer 500 000 sans toucher aux récompenses rend le niveau 50 très lointain.** Ce n'est pas une erreur — c'est un choix de design. **Je le signale pour que tu le décides en connaissance de cause.**

---

# 3. LA NOUVELLE COURBE — 500 000 EXACTEMENT

## 3.1 La formule retenue

```
besoin(L) = 0                                    si L >= 50
besoin(L) = round(205.72577 × L^1.2)             sinon
```

**Une seule formule. Aucune branche conditionnelle. Monotone strictement croissante.**

## 3.2 Pourquoi `p = 1.2` et pas `1.29`

| Forme | Total | Derniers 10 % | Ratio fin / début | Verdict |
|---|---|---|---|---|
| **Actuelle** `1.29` + late ×0.05 | 93 020 | 55,1 % | — | fin **écrasante** |
| **`1.2`, pas de late-bonus** | **500 000** | **39,1 %** | **11,9×** | ✅ **équilibré** |
| `1.2` + late ×0.01 | 500 000 | 42,0 % | 13,7× | fin trop lourde |
| `1.29` + late ×0.05 | 500 000 | 51,4 % | 25,2× | ✅ écarté |

> **La courbe actuelle concentre 55 % de l'effort dans les 10 derniers niveaux — un mur.**
> **`p = 1.2` répartit sur 39 %, avec une accélération régulière.** Le jeu reste « de plus en plus exigeant » sans devenir un palier infranchissable.

## 3.3 Le tableau complet — 50 niveaux

| Niv. | **XP pour le suivant** | **XP cumulées depuis le niv. 1** | **XP restantes avant 50** |
|---:|---:|---:|---:|
| 1 | 206 | 206 | 499 794 |
| 2 | 473 | 679 | 499 321 |
| 3 | 769 | 1 448 | 498 552 |
| 4 | 1 086 | 2 534 | 497 466 |
| 5 | 1 419 | 3 953 | 496 047 |
| 6 | 1 766 | 5 719 | 494 281 |
| 7 | 2 125 | 7 844 | 492 156 |
| 8 | 2 495 | 10 339 | 489 661 |
| 9 | **2 873** | **13 212** | 486 788 |
| 10 | 3 261 | 16 473 | 483 527 |
| 11 | 3 656 | 20 129 | 479 871 |
| 12 | 4 058 | 24 187 | 475 813 |
| 13 | 4 467 | 28 654 | 471 346 |
| 14 | 4 883 | 33 537 | 466 463 |
| 15 | 5 304 | 38 841 | 461 159 |
| 16 | 5 731 | 44 572 | 455 428 |
| 17 | 6 164 | 50 736 | 449 264 |
| 18 | 6 601 | 57 337 | 442 663 |
| 19 | 7 044 | 64 381 | 435 619 |
| 20 | 7 491 | 71 872 | 428 128 |
| 21 | 7 942 | 79 814 | 420 186 |
| 22 | 8 398 | 88 212 | 411 788 |
| 23 | 8 859 | 97 071 | 402 929 |
| 24 | 9 323 | 106 394 | 393 606 |
| 25 | 9 791 | 116 185 | 383 815 |
| 26 | 10 263 | 126 448 | 373 552 |
| 27 | 10 738 | 137 186 | 362 814 |
| 28 | 11 217 | 148 403 | 351 597 |
| 29 | 11 699 | 160 102 | 339 898 |
| 30 | 12 185 | 172 287 | 327 713 |
| 31 | 12 674 | 184 961 | 315 039 |
| 32 | 13 166 | 198 127 | 301 873 |
| 33 | 13 662 | 211 789 | 288 211 |
| 34 | 14 160 | 225 949 | 274 051 |
| 35 | 14 661 | 240 610 | 259 390 |
| 36 | 15 165 | 255 775 | 244 225 |
| 37 | 15 672 | 271 447 | 228 553 |
| 38 | 16 182 | 287 629 | 212 371 |
| 39 | 16 694 | 304 323 | 195 677 |
| 40 | 17 209 | 321 532 | 178 468 |
| 41 | 17 727 | 339 259 | 160 741 |
| 42 | 18 247 | 357 506 | 142 494 |
| 43 | 18 769 | 376 275 | 123 725 |
| 44 | 19 294 | 395 569 | 104 431 |
| 45 | 19 822 | 415 391 | 84 609 |
| 46 | 20 352 | 435 743 | 64 257 |
| 47 | 20 884 | 456 627 | 43 373 |
| 48 | 21 418 | 478 045 | 21 955 |
| 49 | 21 955 | **500 000** | **0** |
| **50** | **0** | **500 000** | **0** |

## 3.4 Les propriétés, vérifiées

| Propriété | Vérification |
|---|---|
| **Total exactement 500 000** | ✅ **mesuré** — JS **et** PostgreSQL |
| **Monotone strictement croissante** | ✅ 206 < 473 < … < 21 955, contrôlé sur 48 paires |
| **Niveau 50 inatteignable au-delà** | ✅ `besoin(50) = 0` et la boucle s'arrête à `lvl < 50` |
| **Premiers niveaux accessibles** | ✅ 206 XP = ~1 combat de campagne (`c1_s1` = 75, `c1_s3` = 240) |
| **Difficulté croissante** | ✅ 206 → 21 955, **ratio 106×** |
| **Client = serveur** | ✅ **prouvé ci-dessous** |

## 3.5 La preuve d'identité client/serveur — **mesurée**

**Requête exécutée :**

```sql
select string_agg(v::text, ',' order by lvl) as pg_values, sum(v) as pg_total
  from (select lvl, round(205.72577::numeric * power(lvl::numeric, 1.2::numeric))::int as v
          from generate_series(1,49) as lvl) t;
```

**Résultat PostgreSQL :**

```
206,473,769,1086,1419,1766,2125,2495,2873,3261,3656,4058,4467,4883,5304,5731,
6164,6601,7044,7491,7942,8398,8859,9323,9791,10263,10738,11217,11699,12185,
12674,13166,13662,14160,14661,15165,15672,16182,16694,17209,17727,18247,18769,
19294,19822,20352,20884,21418,21955
```

**Résultat JavaScript (`Math.round(205.72577 * Math.pow(L, 1.2))`) :**

```
206,473,769,1086,1419,1766,2125,2495,2873,3261,3656,4058,4467,4883,5304,5731,
6164,6601,7044,7491,7942,8398,8859,9323,9791,10263,10738,11217,11699,12185,
12674,13166,13662,14160,14661,15165,15672,16182,16694,17209,17727,18247,18769,
19294,19822,20352,20884,21418,21955
```

> **49 valeurs identiques sur 49. Total 500 000 dans les deux moteurs.**
>
> **C'est la preuve demandée : « même résultat côté client et côté serveur ».**

**Précaution** : le coefficient `205.72577` est **décimal exact**. En PostgreSQL il est casté en `numeric` (calcul exact) ; en JS il est un `double`. **L'identité a été vérifiée empiriquement sur les 49 valeurs** — c'est cette vérification qui fait foi, pas un raisonnement théorique.

---

# 4. RÉCUPÉRATION DES DONNÉES

## 4.1 L'état mesuré

```sql
select (select count(*) from auth.users) as comptes,
       (select count(*) from public.heroes) as sauvegardes,
       (select count(*) from public.hero_xp) as hero_xp,
       (select count(*) from public.heroes where ... ) as lignes_invalides;
```

| Comptes | Sauvegardes | `hero_xp` | **Lignes invalides** |
|---|---|---|---|
| **1** | **1** | **0** | **0** |

> **Aucune donnée absente, incohérente ou invalide.** Un seul compte : le compte de test/admin (T1c).

## 4.2 L'amorçage — **n'écrase rien**

```sql
-- PROPOSITION — non créée
INSERT INTO public.hero_xp (user_id, xp, level)
SELECT h.user_id,
       coalesce((h.save_json->>'xp')::int,    0),
       coalesce((h.save_json->>'level')::int, 1)
  FROM public.heroes h
 WHERE h.save_json ? 'level'
ON CONFLICT (user_id) DO NOTHING;      -- ← ne remplace JAMAIS une ligne existante
```

| Garantie | Mécanisme |
|---|---|
| Ne remplace jamais une progression | **`ON CONFLICT DO NOTHING`** |
| Ne met jamais à zéro | `coalesce(…, 0)` **seulement si la clé est absente** |
| Ne copie jamais les lignes invalides | filtre `? 'level'` + `CHECK (level BETWEEN 1 AND 50)` |
| Idempotente | rejouable sans effet |

## 4.3 ⚠️ Le refus explicite que tu as demandé

> **« Ne jamais remplacer automatiquement une progression existante par zéro. »**

**L'amorçage respecte cette règle.** Mais il y a un cas à **refuser, pas à deviner** :

| Cas | Comportement proposé |
|---|---|
| `save_json.level` **absent** | **NE PAS créer de ligne** — marquer pour inspection |
| `save_json.level` **hors 1-50** | **NE PAS créer** — marquer pour inspection |
| `save_json.xp` **négatif** | **NE PAS créer** — marquer pour inspection |
| `hero_xp` **déjà présente** | **`DO NOTHING`** — intouchée |

**Aujourd'hui : 0 ligne concernée.** Mais le filtre doit exister **avant** d'appliquer, pour que le cas ne se produise jamais.

## 4.4 La vérification de cohérence

```sql
-- PROPOSITION — non créée
-- Divergence attendue : ZÉRO après 0016
select h.user_id, h.level, (h.save_json->>'level')::int as sj_level,
       x.level as hx_level, (h.save_json->>'xp')::int as sj_xp, x.xp as hx_xp
  from public.heroes h full join public.hero_xp x on x.user_id = h.user_id
 where h.user_id is null or x.user_id is null
    or (h.save_json->>'level')::int <> x.level
    or (h.save_json->>'xp')::int   <> x.xp;
```

> **Cette requête doit renvoyer 0 ligne. C'est le critère d'acceptation de `0016`.**

---

# 5. LA CONVERSION — le point que personne n'a encore traité

## 5.1 Le problème

**Le total passe de 93 020 à 500 000 : × 5,37.** Champion, le joueur actuel :

| | Valeur |
|---|---|
| Niveau | **9** |
| XP dans le palier | **146** |
| Besoin actuel 9→10 | **340** |
| **Progression dans le palier** | **42,9 %** |

## 5.2 Ce qui se passerait **sans** conversion

```
XP totale actuelle = cumul(1→9) + 146 = 1 171 + 146 = 1 317
Sous la nouvelle courbe : 1 317 XP → niveau 3 (638 XP restants)
```

> ## ❌ **Niveau 9 → niveau 3. Une perte de 6 niveaux.**

## 5.3 Ce qui se passerait **avec** une conversion naïve par le total

| Méthode | Résultat | Verdict |
|---|---|---|
| `xp × 5,37` | 1 317 × 5,37 = 7 072 → **niveau 6** | ❌ **perte de 3 niveaux** |
| Garder le niveau, recalculer le palier | niveau 9, `146/340 → 42,9 %` de 2 873 = **1 234** | ✅ **aucune perte** |
| Donner tout le cumul du niveau | niveau 9, `cumul(9) = 13 212` | ⚠️ **cadeau de 42,9 %** |

## 5.4 La règle recommandée — **préserver le niveau, convertir le palier**

> **Le niveau acquis est un fait. Il ne recule jamais.**
> **Seule la position *dans* le palier est convertie, proportionnellement.**

```
nouveau.xp = round( (ancien.xp / ancien.besoin(ancien.level)) × nouveau.besoin(ancien.level) )
nouveau.level = ancien.level                       -- JAMAIS modifié
```

**Application au joueur actuel :**

| | Ancien | Nouveau |
|---|---|---|
| Niveau | 9 | **9** ✅ |
| Besoin du palier | 340 | **2 873** |
| XP dans le palier | 146 | **1 234** |
| Progression | 42,9 % | **42,9 %** ✅ |

> **Aucun niveau perdu. Aucune progression perdue. Aucun cadeau.**

## 5.5 Le cas du niveau 50

| Situation | Traitement |
|---|---|
| Ancien niveau **50** | **reste 50**, `xp = 0` (déjà le cas) |
| Ancien niveau **49** | conservé, palier converti |
| Ancien `xp` > besoin du palier (incohérence) | **plafonner** au besoin, journaliser |

## 5.6 Ce que la conversion ne peut pas faire

| Limite | Explication |
|---|---|
| **Le niveau 50 devient 5,37× plus long à atteindre** | mathématiquement inévitable |
| **Aucune compensation de temps de jeu passé** | hors périmètre |
| **La campagne ne finance plus le niveau 50** | 23 850 / 500 000 = 4,8 % |

> **Ce n'est pas une perte de progression : c'est un changement de rythme.** **Mais je dois le dire clairement.**

---

# 6. SÉCURISATION SERVEUR

## 6.1 Les quatre mesures

| # | Mesure | Ferme |
|---|---|---|
| **1** | **Trigger `guard_hero`** sur `heroes`, calqué sur `guard_profile` | un client ne peut plus faire **baisser** niveau ni XP |
| **2** | **`REVOKE UPDATE ON heroes FROM anon, authenticated`** | plus d'écriture directe |
| **3** | **`push_profile` en liste blanche** (5 clés serveur) | `inventory`, `xp`, `level`, `quests`, `decidedBossShards` intouchables |
| **4** | **`claim_combat_reward` lit `save_json`** au lieu de `VALUES (0, 1)` | plus de départ à zéro |

## 6.2 Le trigger — et le précédent qui existe déjà

**`profiles` possède déjà exactement ce mécanisme :**

```sql
create or replace function public.guard_profile()
...
  if coalesce(current_setting('sgrav.authorized', true), '') = 'on' then
    return new;                       -- ← contournement pour les fonctions autorisées
  end if;
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Seul un administrateur peut modifier les roles.';
  end if;
```

**`heroes` n'a aucun équivalent.** `trg_archive_hero_save` **archive**, il ne protège pas.

**Proposition, sur le même modèle :**

```sql
-- PROPOSITION — non créée
CREATE OR REPLACE FUNCTION public.guard_hero()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  IF coalesce(current_setting('sgrav.authorized', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

  -- La progression ne recule jamais.
  IF NEW.level < OLD.level THEN
    RAISE EXCEPTION 'PROGRESSION_REGRESSION: niveau % -> %', OLD.level, NEW.level;
  END IF;

  IF coalesce((NEW.save_json->>'level')::int, 1) < coalesce((OLD.save_json->>'level')::int, 1) THEN
    RAISE EXCEPTION 'PROGRESSION_REGRESSION: niveau save_json';
  END IF;

  -- Les clés serveur sont réimposées depuis l'ancienne valeur.
  NEW.save_json := NEW.save_json || jsonb_build_object(
    'inventory',         OLD.save_json->'inventory',
    'decidedBossShards', OLD.save_json->'decidedBossShards');

  RETURN NEW;
END;
$fn$;

CREATE TRIGGER trg_guard_hero BEFORE UPDATE ON public.heroes
  FOR EACH ROW EXECUTE FUNCTION public.guard_hero();
```

**Note importante** : le trigger **ne protège pas `xp`** de la même façon. Un gain légitime d'XP **doit** passer — seul le **niveau** est monotone. **Protéger `xp` en valeur absolue casserait tous les combats.** D'où la règle : **`level` monotone, `xp` libre mais uniquement via les fonctions autorisées.**

## 6.3 Les verrous — l'ordre est incohérent

| Fonction | Ordre mesuré | Ligne |
|---|---|---|
| **`sell_items`** | **`heroes` en 1ᵉʳ** → `player_resources` | `0014:329` → `385` |
| **`claim_combat_reward`** | `claim_ledger` → `player_resources` → `hero_xp` → **`heroes` en dernier** | `712` → `724` → `734` → `757` |
| `claim_quest_reward` | `claim_ledger` → **`heroes`** → `player_resources` | `511` → `517` → `536` |

> ⚠️ **`sell_items` et `claim_combat_reward` prennent `heroes` dans des ordres opposés.**
> **Sur le scénario « vente A + victoire B simultanées » — celui que tu as demandé de préserver — un deadlock est possible.**

**Règle recommandée** : **`heroes` TOUJOURS en premier**, dans toutes les fonctions. C'est un ordre total simple et sans cycle.

## 6.4 Les droits mesurés

| Table | ACL | Verdict |
|---|---|---|
| **`heroes`** | **`anon=arwdDxtm`** | 🔴 **seule table où `anon` écrit** |
| `hero_xp` | `anon=rxtm`, `authenticated=rxtm` | ✅ lecture seule |
| `player_resources` | `rxtm` | ✅ |
| `claim_ledger` | `rxtm` | ✅ |

**`heroes.level` n'a aucun `CHECK`**, alors que `hero_xp.level` est borné **1-50**.

---

# 7. COMPATIBILITÉ ET NON-RÉGRESSION

## 7.1 L'impact de la nouvelle courbe, système par système

| Système | Impact | Verdict |
|---|---|---|
| **Récompenses de combat** | **aucun** — montants inchangés | ✅ |
| **Multiplicateurs de difficulté** | **aucun** — `rewardMult` inchangé | ✅ |
| **Nightmare** (×1.8) | **aucun** | ✅ |
| **Sauvegardes existantes** | niveau préservé, palier converti | ⚠️ **conversion requise** |
| **Synchronisation cloud** | `save_json` poussé entier — **écrase les gains serveur** | 🔴 **à corriger** |
| **Ventes d'objets** | `sell_items` n'écrit que `{inventory}` | ✅ **indépendant de l'XP** |
| **Quêtes** | `claim_quest_reward` n'écrit que `{quests}`, **ne donne pas d'XP** | ✅ |
| **Alignement moral** | `{decidedBossShards}` | ✅ |
| **TopStatusBar** (`:172`) | **lit** `xpForNextLevel` — **s'adapte automatiquement** | ✅ |
| **`totalXpToReach`** | **jamais appelée** hors de `progression.ts` | ✅ aucun consommateur |
| **Raffinage** (`refineCapForLevel`) | dépend du **niveau**, pas de l'XP | ✅ |

> **La courbe est un point unique : `progression.ts:82` côté client, `0009:262` côté serveur. Rien d'autre ne la consomme.**

## 7.2 La divergence `0014` — mesurée

| Constat | Détail |
|---|---|
| **34 migrations enregistrées** | `base_multiplayer_schema` → `v3_l0_wallet_reconciliation` |
| **`0014` ABSENTE** du registre | mais **`sell_items` porte `DISTINCT`** (vérifié par `pg_get_functiondef`) |
| `0015`, `push_profile`, `restore_snapshot` | absentes — conforme |

> **`0014` a été appliquée sans écrire dans `schema_migrations`. Un `supabase db push` futur la rejouerait.** `DISTINCT` la rend idempotente, **mais la trace manque.**
>
> **À tracer avant toute nouvelle migration.** `0014` **n'est pas touchée.**

---

# 8. PLAN D'IMPLÉTATION

## 8.1 Ordre des migrations — **contraignant**

| # | Migration | Contenu | Dépend de |
|---|---|---|---|
| **1** | `0016_noop_marker.sql` | **régulariser le registre de `0014`** (aucun effet SQL) | — |
| **2** | `0017_hero_xp_backfill.sql` | amorçage `hero_xp` depuis `save_json` + **requête de contrôle** | `0014` tracée |
| **3** | `0018_xp_curve_500k.sql` | **nouvelle courbe** serveur (`xp_for_next_level`) + **conversion des paliers** | `0017` |
| **4** | `0019_combat_reward_alignment.sql` | `claim_combat_reward` lit `save_json` + **ordre des verrous normalisé** | `0018` |
| **5** | `0020_hero_guard.sql` | `guard_hero`, `CHECK level`, `REVOKE` sur `anon` | `0019` |
| **6** | `0021_push_profile.sql` | `save_rev`, `push_profile` **liste blanche**, `REVOKE UPDATE` | `0020` |

**Chaque migration avec son `_down`.**

## 8.2 Pourquoi cet ordre

```
0016  → sans cela, 0017+ ne sont pas traçables
0017  → amorcer AVANT de changer la courbe (sinon on convertit du vide)
0018  → changer la courbe ET convertir les paliers dans la MÊME migration
        (sinon un joueur entre les deux se retrouve incohérent)
0019  → après la courbe, la fonction doit lire un hero_xp correct
0020  → le trigger APRÈS 0021 ? NON : après 0019, avant 0021
0021  → push_profile en dernier, quand plus rien n'écrit heroes directement
```

**⚠️ Corrigé** : le trigger (`0020`) **avant** `push_profile` (`0021`), **mais** `push_profile` doit poser `sgrav.authorized` pour passer. **Sinon le trigger rejette les écritures légitimes.**

## 8.3 La migration `0018` — la plus délicate

```sql
-- PROPOSITION — non créée
BEGIN;

-- 1. Nouvelle courbe côté serveur.
CREATE OR REPLACE FUNCTION public.xp_for_next_level(p_level int)
RETURNS int LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE
    WHEN p_level >= 50 OR p_level < 1 THEN 0
    ELSE round(205.72577::numeric * power(p_level::numeric, 1.2::numeric))::int
  END;
$fn$;

-- 2. Conversion des paliers — le niveau ne bouge JAMAIS.
UPDATE public.hero_xp x
   SET xp = CASE
              WHEN x.level >= 50 THEN 0
              ELSE least(
                     round((x.xp::numeric / nullif(ancien_besoin(x.level), 0))
                            * public.xp_for_next_level(x.level))::int,
                     public.xp_for_next_level(x.level))
            END,
       updated_at = now()
 WHERE x.xp > 0;

-- 3. Alignement de save_json sur hero_xp, pas l'inverse.
UPDATE public.heroes h
   SET save_json = h.save_json
                   || jsonb_build_object('level', x.level, 'xp', x.xp)
  FROM public.hero_xp x
 WHERE x.user_id = h.user_id;

COMMIT;
```

**⚠️ `ancien_besoin` doit être figé AVANT** — en inline, car `xp_for_next_level` aura déjà changé :

```sql
-- L'ancien besoin, écrit en dur dans la migration :
round(20 * power(lvl::numeric, 1.29))
  * (CASE WHEN lvl >= 30 THEN 1 + (lvl - 29) * 0.05 ELSE 1 END)
```

## 8.4 La procédure de rollback

| Migration | `_down` |
|---|---|
| `0016` | rien (marqueur) |
| `0017` | `DELETE FROM hero_xp` — **⚠️ supprime ce qui vient d'être créé, jamais ce qui préexistait** |
| **`0018`** | **restaure `xp_for_next_level` ancienne** + **reconvertit les paliers dans l'autre sens** |
| `0019` | `CREATE OR REPLACE` version `0009` |
| `0020` | `DROP TRIGGER`, `DROP FUNCTION`, ré-`GRANT` |
| `0021` | `DROP FUNCTION`, ré-`GRANT UPDATE` |

> **`0018_down` est le plus risqué** : il faut **reconnaître que la conversion a eu lieu**. D'où une **table de journal** (`xp_curve_migration_log`) qui enregistre `(user_id, ancien_level, ancien_xp, nouveau_xp, at)` — **indispensable pour un retour arrière exact.**

**C'est une exigence de conception que j'ajoute** : **sans journal, le rollback de `0018` est impossible sans perte.**

## 8.5 Tests de validation avant production

| # | Test | Attendu | Preuve |
|---|---|---|---|
| **T1** | `sum(xp_for_next_level(1..49))` | **500 000** | requête — **déjà mesuré** |
| **T2** | les 49 valeurs serveur | **identiques au client** | comparaison — **déjà mesuré** |
| **T3** | `hero_xp` après `0017` | niveau 9, xp 146 | `select` |
| **T4** | `hero_xp` après `0018` | niveau **9**, xp **1 234** | `select` |
| **T5** | `save_json.level` après `0018` | **9** — jamais moins | comparaison |
| **T6** | joueur niveau 50 | reste 50, xp 0 | `select` |
| **T7** | `claim_combat_reward` sur joueur absent de `hero_xp` | niveau **≥ 9** | jamais 4 |
| **T8** | rejeu même `p_combat_id` | `ALREADY_CLAIMED` | `claim_ledger` |
| **T9** | `sell_items` ‖ `claim_combat_reward` × 50 | `deadlocks = 0` | `pg_stat_database` |
| **T10** | client : `PATCH heroes {level: 1}` | **refusé** | exception |
| **T11** | `anon` : `PATCH heroes` | **refusé** | `42501` |
| **T12** | `push_profile` avec `{xp: 999999}` | **ignoré** | `save_json.xp` inchangé |
| **T13** | `_down` de chaque migration | restaure l'état exact | comparaison |
| **T14** | `totalXpToReach(50)` | **500 000** | fonction |
| **T15** | build + `tsc` | **0 erreur** | `npm run build` |

> **T1, T2 et le tableau sont mesurés. T3-T15 sont des prédictions.**

## 8.6 Risques résiduels

| # | Risque | Gravité | Mitigation |
|---|---|---|---|
| **R30** | **Conversion `0018` irréversible sans journal** | 🔴 | **table `xp_curve_migration_log`** |
| **R31** | Le niveau 50 devient 5,37× plus long | 🟠 | **choix de design assumé** |
| **R32** | `guard_hero` rejette une écriture légitime | 🟠 | `sgrav.authorized` + tests T10-T11 |
| **R33** | Deadlock `sell_items` ⟷ `claim_combat_reward` | 🟠 | ordre normalisé (`0019`) |
| **R34** | `0014` non tracée | 🟠 | `0016` marqueur |
| **R35** | `205.72577` en `double` JS vs `numeric` PG | 🟢 | **49/49 identiques, mesuré** |
| **R36** | Un joueur a un `save_json` corrompu | 🟢 | filtre + `CHECK 1-50` |
| **R37** | La campagne ne finance que 4,8 % du total | 🟠 | **à arbitrer** |

## 8.7 Les trois décisions qui t'appartiennent

| # | Décision | Options |
|---|---|---|
| **1** | **Conversion des paliers** | (a) préserver le niveau *(recommandé)* · (b) convertir par le total *(perd 3 niveaux)* · (c) ne rien convertir *(perd 6 niveaux)* |
| **2** | **Récompenses d'XP** | (a) inchangées *(500 000 = long)* · (b) augmentées *(chantier séparé)* |
| **3** | **Le Puits** | (a) laissé infini *(farm)* · (b) plafonné *(design)* |

---

## Confirmations

| | |
|---|---|
| Mode | **AUDIT ET CONCEPTION** |
| Fichiers de code modifiés | ❌ **aucun** |
| Migration créée | ❌ **aucune** |
| Écriture en base | ❌ **aucune** — uniquement des `select` |
| Déploiement | ❌ **aucun** |
| `0014`, `claim_ledger`, A1a, quêtes, combats, soldes | ✅ **intacts** |
| `main` | ✅ **non touchée** |
| Arbre | ✅ propre, HEAD `bb792ad` |

**Mesuré** : total actuel (93 020), 49 valeurs de la nouvelle courbe en JS **et** en PostgreSQL, total 500 000, récompenses de campagne, `hero_xp` vide, 1 compte, 0 ligne invalide, ACL, ordre des verrous, 34 migrations sans `0014`.

**Déduit** : la perte de 6 niveaux sans conversion, les risques de deadlock, l'effet de `guard_hero`.

**À tester** : T3-T15. **Aucun test n'a été exécuté.**

---

**J'attends ton autorisation explicite. Aucune implémentation n'a été commencée.**
