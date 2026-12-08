# S-Gravare — Validation finale de la courbe XP à 500 000

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `f176f46`
**Mode :** **LECTURE SEULE ABSOLUE** — aucune migration, aucun fichier de code modifié, aucun SQL d'écriture, aucun déploiement
**Project ref :** `mpihbxbyzbfwvoprbuph` (PostgreSQL 17)

---

# SYNTHÈSE — trois résultats qui changent le plan

| # | Résultat | Portée |
|---|---|---|
| **1** | **La conversion préserve le niveau même dans tous les cas limites** — y compris XP supérieure au seuil et incohérences | §A |
| **2** | **500 000 XP ≈ 420 combats** — pas 5× plus qu'avant. Le ratio réel est **4,5× à 5,2×**, mais les récompenses croissent avec le niveau | §B |
| **3** | **Le Puits n'a pas besoin d'un plafond arbitraire : il s'auto-limite à l'étage 12 (niv. 9) et 20 (niv. 50)** | §C — **la prémisse de ta demande C est fausse** |

> ## ⚠️ **Le vrai goulot n'est pas l'XP. C'est l'ÉNERGIE.**
> **Et l'énergie implémentée n'est pas celle validée : `maxEnergy = 60` mesuré, `+1/5 s` = 12/min, plein en 5 minutes.**

---

# A. VÉRIFICATION DE LA CONVERSION

## A.1 La formule, formalisée

Pour un joueur de niveau `L` et d'XP `x` :

```
si L ≥ 50          → (L, 0)                                [plafond, déjà le cas]
si besoin_ancien(L) ≤ 0 → (L, 0)                            [cas dégénéré]
sinon :
    r = clamp(x / besoin_ancien(L), 0, 1)
    nouveau_x = round(r × besoin_nouveau(L))
    nouveau_L = L                                            [INVARIANT]
```

**`besoin_ancien(L)` doit être figé en dur dans la migration**, car `xp_for_next_level` aura déjà changé au moment de la conversion :

```sql
round(20 * power(L::numeric, 1.29)) * (CASE WHEN L >= 30 THEN 1 + (L-29)*0.05 ELSE 1 END)
```

## A.2 Les cas limites — **simulés, valeurs exactes**

| Cas | Avant | Après | Vérification |
|---|---|---|---|
| **Niveau 1, xp 0** | 1 / 0 | **1 / 0** | ✅ niveau conservé |
| **Niveau 1, xp 19** | 1 / 19 | **1 / 196** | ✅ `19/20 = 95 %` → `95 % × 206` |
| **Niveau 9, xp 0** | 9 / 0 | **9 / 0** | ✅ |
| **Niveau 9, xp 146** *(cas réel)* | 9 / 146 | **9 / 1 234** | ✅ `42,9 %` → `42,9 %` |
| **Niveau 9, xp 339** | 9 / 339 | **9 / 2 865** | ✅ juste avant le seuil |
| **Niveau 9, xp 340** *(= seuil)* | 9 / 340 | **9 / 2 873** | ✅ **100 %, pas de montée** |
| **Niveau 9, xp 1000** *(> seuil, incohérent)* | 9 / 1000 | **9 / 2 873** | ✅ **plafonné, niveau inchangé** |
| **Niveau 30, xp 0** | 30 / 0 | **30 / 0** | ✅ |
| **Niveau 49, xp 0** | 49 / 0 | **49 / 0** | ✅ |
| **Niveau 49, xp 99 999** *(absurde)* | 49 / 99999 | **49 / 21 955** | ✅ **plafonné** |
| **Niveau 50, xp 0** | 50 / 0 | **50 / 0** | ✅ |
| **Niveau 50, xp 500** *(incohérent)* | 50 / 500 | **50 / 0** | ✅ **normalisé** |

## A.3 « Aucun joueur ne perd de niveau » — démonstration

> **`nouveau_L := L`, sans aucune instruction qui modifie `L`.**

Ce n'est pas une garantie statistique : c'est une **affectation inconditionnelle**. La seule façon de perdre un niveau serait que `L` soit réécrit ailleurs — **c'est pourquoi le trigger `guard_hero` (§D) est nécessaire** : il rend la régression **impossible par construction**, pas seulement improbable.

## A.4 Le rollback exact

**Sans journal, le rollback est impossible.** La conversion est **non inversible** : `round()` et `clamp()` détruisent l'information.

**Exemple** : `niveau 9, xp 340` et `niveau 9, xp 1000` donnent **tous deux** `2 873`. Impossible de les distinguer après coup.

> **C'est pourquoi `xp_curve_migration_log` n'est pas une commodité — c'est une condition de réversibilité.**

```sql
-- PROPOSITION — non créée
CREATE TABLE public.xp_curve_migration_log (
  user_id      uuid        NOT NULL,
  applied_at   timestamptz NOT NULL DEFAULT now(),
  old_level    int         NOT NULL,
  old_xp       bigint      NOT NULL,
  old_need     int         NOT NULL,     -- besoin_ancien figé au moment de la conversion
  new_level    int         NOT NULL,
  new_xp       bigint      NOT NULL,
  new_need     int         NOT NULL,
  saved_save_json jsonb    NOT NULL,     -- la sauvegarde ENTIÈRE avant conversion
  PRIMARY KEY (user_id, applied_at)
);
```

**`saved_save_json` est la clé** : il permet un rollback **octet pour octet**, indépendamment de la formule. **Le niveau et l'XP sont redondants, mais lisibles pour l'audit.**

**Le rollback :**

```sql
-- PROPOSITION — non créée
UPDATE public.heroes h
   SET save_json = l.saved_save_json
  FROM public.xp_curve_migration_log l
 WHERE l.user_id = h.user_id
   AND l.applied_at = (SELECT max(applied_at) FROM public.xp_curve_migration_log
                        WHERE user_id = h.user_id);
-- puis restaurer l'ancienne xp_for_next_level et la table hero_xp
```

**Attention** : le rollback **ne doit se faire qu'immédiatement après** `0018`. Après quelques heures de jeu, des gains se sont ajoutés et `saved_save_json` les effacerait.

---

# B. SIMULATION DE L'ÉCONOMIE XP

## B.1 Les sources, mesurées

| Source | Formule (ligne `App.tsx`) | Coût énergie | Répétable |
|---|---|---|---|
| **Campagne** | `reward_xp` de `campaign_stages` (BDD) | 5 → 10 | ❌ **15 étapes, une passe** |
| **Arène** | `65 + rival.level × 18` (`:512`) | 4 | ✅ |
| **Revanche** | `110 + level × 25` (`:567`) | 4 | ✅ |
| **Trône** | `200 + level × 30` (`:607`) | 6 | ⚠️ Roi seulement |
| **Boss mondial** | `220 + level × 35` (`:662`) | 8 | ⚠️ quota |
| **Puits** | `120 + fl × 40` (`:712`) | 6 | ✅ |
| **Raid** | `140 + level × 25` (`:760`) | 6 | ✅ |
| **Nightmare** | ×1.8 sur la campagne | — | ❌ |

**Total campagne (une passe) : 23 850 XP.** Soit **4,8 %** des 500 000.

## B.2 ⚠️ Une découverte qui contredit mon rapport précédent

**Les récompenses des modes répétables augmentent avec le niveau.** Donc 500 000 XP ne demande **pas 5,37× plus de combats** — mais bien moins :

| Mode | Ancienne courbe | Nouvelle courbe | **Ratio** | Énergie totale |
|---|---|---|---|---|
| **Revanche** | 124 combats | **624** | 5,03× | 2 496 |
| **Raid** | 122 combats | **595** | 4,88× | 3 570 |
| **Arène** | 168 combats | **879** | 5,23× | 3 516 |
| **Boss mondial** | 94 combats | **424** | 4,51× | 3 392 |
| **Puits** | 91 combats | **420** | 4,62× | 2 520 |

> **Le niveau 50 s'atteint en ~420 à 880 combats selon le mode. Ce n'est pas un mur.**

## B.3 Le goulot réel : l'énergie

**Mesuré dans le code :**

| Paramètre | Valeur mesurée | Origine |
|---|---|---|
| `maxEnergy` | **60** | `statsAndCombat.ts:416` |
| Régénération | **+1 toutes les 5 s** = **12/min** | `App.tsx:353`, `:367` |
| **Plein depuis 0** | **5 minutes** | — |

**⚠️ Les règles que tu as validées ne sont PAS implémentées :**

| Règle validée | Implémenté |
|---|---|
| max **120** | **60** |
| 1 pt / 2 min | **1 pt / 5 s** (24× plus rapide) |
| 0 → 120 en **4 h** | 0 → 60 en **5 min** |

**Et la remise à plein au niveau (`App.tsx:832`) n'a pas été supprimée.**

> **Conséquence sur les 500 000 XP :** avec 12/min, **3 570 d'énergie = 5 h de régénération**.
> Avec les règles validées (0,5/min), ce serait **119 h, soit 5 jours**.
> **La cible de 500 000 XP est raisonnable dans le premier cas, très longue dans le second.**

## B.4 Les trois profils — temps estimé

**Avec le Raid (595 combats, 3 570 énergie), contrainte d'énergie en premier plan :**

| Profil | Combats/jour joués | **Limité par l'énergie (12/min)** | **Limité par l'énergie (0,5/min)** | **Limité par son temps** |
|---|---|---|---|---|
| **Occasionnel** | 20 | **3 jours** | **119 jours** | **30 jours** |
| **Régulier** | 80 | **3 jours** | **119 jours** | **7,4 jours** |
| **Intensif** | 300 | **3 jours** | **119 jours** | **2 jours** |

> **Le profil « occasionnel » n'existe pas en pratique : le jeu est plafonné par l'énergie, pas par le joueur.**
> **Avec 12/min, tout le monde atteint 50 en 3 jours. Avec 0,5/min, tout le monde en 119 jours.**

**C'est là que se situe la vraie décision de design — pas dans la courbe XP.**

---

# C. PLAFONNEMENT DU PUITS

## C.1 Le Puits s'auto-limite — **mesuré**

**Puissance du joueur : linéaire.** `lvlFactor = 1 + (level-1) × 0.19` (`statsAndCombat.ts:226`)
**Ennemi du Puits : exponentiel.** `scale = 1.2^(fl-1)` (`App.tsx:675`)

**Avec les vraies formules de dégâts** (`CombatScreen.tsx:191`, `:341`) — multiplicatives, pas soustractives :

```
dégâts héros → ennemi = atk × mult × 100/(100 + def×0.9)
dégâts ennemi → héros = atk × 100/(100 + def×0.95)
```

## C.2 Le résultat — **étage par étage**

**Joueur réel mesuré** : atk **407**, def **283**, pv **2 492**, crit **47,2** (niveau 9)

| Étage | PV ennemi | ATK ennemi | Coups pour tuer | Coups pour mourir | **Verdict** |
|---:|---:|---:|---:|---:|---|
| 1 | 420 | 42 | 1 | 208 | ✅ |
| 5 | 871 | 87 | 3 | 100 | ✅ |
| 10 | 2 167 | 217 | 8 | 40 | ✅ |
| **12** | 3 121 | 312 | **13** | **28** | ✅ **dernier gagnable** |
| 15 | 5 392 | 539 | 32 | 17 | ❌ |
| 20 | 13 418 | 1 342 | 157 | 7 | ❌ |
| 30 | 83 082 | 8 308 | 5 193 | 2 | ❌ |

**Au niveau 50** (atk projeté 1 665) : **dernier étage gagnable = 20**.

## C.3 La conclusion

> ## **Le Puits n'a pas besoin d'un plafond. Il est déjà borné par les mathématiques.**
>
> **Étage 12 au niveau 9 → XP max 600 par combat.**
> **Étage 20 au niveau 50 → XP max 920 par combat.**

| Plafond envisagé | Effet réel |
|---|---|
| **Aucun** | XP max **920** (étage 20, niveau 50) |
| **50** | XP max 2 120 — **n'est jamais atteint** |
| **100** | XP max 4 120 — **n'est jamais atteint** |
| **20** | **= le plafond naturel.** Aucun changement de comportement, mais une borne explicite |

## C.4 La recommandation

> **Plafonner à l'étage 20, pour une raison différente de celle que tu envisageais :**
> **non pas pour limiter les gains — ils le sont déjà — mais pour rendre la borne LISIBLE et la retirer de la dépendance aux formules de dégâts.**

| Avantage | Explication |
|---|---|
| **Défensif** | si un futur équilibrage augmente la puissance du joueur, le Puits ne devient pas une ferme |
| **Lisible** | « le Puits s'arrête à l'étage 20 » se comprend ; « le Puits s'équilibre vers 20 » ne se comprend pas |
| **Sans effet aujourd'hui** | l'étage 20 est déjà inatteignable au niveau 9 |
| **Ne pénalise personne** | puisque le plafond naturel est ≤ 20 |

**Contournement** : aucun identifié — le Puits ne peut pas être forcé au-delà de ce que le joueur peut tuer.

**Conséquence sur les profils** : **nulle**. Le plafond naturel est déjà atteint.

---

# D. SÉCURITÉ ET MIGRATIONS

## D.1 Privilèges effectifs — **mesurés**

| Table | ACL | Verdict |
|---|---|---|
| **`heroes`** | **`anon=arwdDxtm`** | 🔴 **la SEULE table où `anon` écrit** |
| | `authenticated=arwdDxtm` | ⚠️ écriture directe possible |
| `hero_xp` | `anon=rxtm`, `authenticated=rxtm` | ✅ |
| `player_resources` | `rxtm` | ✅ |
| `claim_ledger` | `rxtm` | ✅ |

**Politiques RLS de `heroes`** : insertion (a), mise à jour (w, `auth.uid() = user_id`), lecture (r).

> **`anon` est bloqué en pratique** (`auth.uid()` = NULL), **mais c'est une protection par accident.** Les quatre autres tables sont correctement en `rxtm`.

**`hero_xp.level` est borné 1-50 ; `heroes.level` n'a aucun `CHECK`.**

## D.2 Le registre de migrations — **identifié**

**C'est `supabase_migrations.schema_migrations`.**

**Structure mesurée :**

| Colonne | Type |
|---|---|
| `version` | text |
| `name` | text |
| `statements` | ARRAY |
| `rollback` | ARRAY |
| `created_by` | text |
| `idempotency_key` | text |

**34 lignes enregistrées**, de `20261130130638` à `20261202173118`.

## D.3 L'état réel de `0014` — **et comment éviter son rejeu**

| Constat | Preuve |
|---|---|
| `0014` **n'est pas** dans `schema_migrations` | 34 lignes, aucune ne correspond |
| **Mais `sell_items` porte `DISTINCT`** | `position('DISTINCT' in pg_get_functiondef)` = `true` |
| **La divergence est donc certaine** | effet présent, trace absente |

**Pourquoi le rejeu est possible** : Supabase CLI compare les **fichiers** du répertoire `supabase/migrations/` au registre `schema_migrations`. Un fichier absent du registre est **considéré comme non appliqué**.

**⚠️ Aggravant** : les noms enregistrés (`v3_l1_sell_items_shards`) **ne correspondent pas** aux noms de fichiers (`0014_sell_items_distinct`). **La correspondance fichier ↔ registre est déjà rompue** — ce n'est pas le seul écart.

**Comment éviter le rejeu — trois options :**

| Option | Procédure | Risque |
|---|---|---|
| **A** | `supabase migration repair --status applied 20261202131231` (et versions intermédiaires) | ✅ **recommandée** — outil prévu pour cela |
| **B** | `INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES (…)` | ⚠️ écriture directe, contourne l'outil |
| **C** | Ne jamais utiliser `db push` — tout passer par le connecteur | ⚠️ fragile, ne protège pas un futur développeur |

> **Recommandation A.** Mais **`0014` est un fichier dont la version n'a jamais été enregistrée** : il faut d'abord **déterminer quelle version lui attribuer**, sinon `repair` ne saura pas quoi marquer.
>
> **Avant toute nouvelle migration, un inventaire fichier ↔ registre doit être établi.** **Je ne l'ai pas fait ligne à ligne** — c'est un chantier à part.

## D.4 Les dépendances entre les migrations XP proposées

```
0016  régulariser le registre (marker, aucun SQL)
   └─ sans cela, 0017+ ne sont pas traçables
0017  backfill hero_xp depuis save_json
   └─ lit save_json : DOIT précéder 0018 (sinon on convertit du vide)
0018  nouvelle courbe + conversion des paliers + JOURNAL
   └─ crée xp_curve_migration_log, y écrit avant de convertir
0019  claim_combat_reward : lit save_json, ordre des verrous normalisé
   └─ après 0018 : la fonction doit lire un hero_xp déjà converti
0020  guard_hero (trigger) + CHECK level + REVOKE anon
   └─ APRÈS 0019, sinon il rejette les écritures de la fonction corrigée
0021  push_profile (liste blanche) + REVOKE UPDATE
   └─ EN DERNIER : doit poser sgrav.authorized pour passer 0020
```

**Une inversion casse le système.** En particulier : **`0021` avant `0020` ferait rejeter toutes les écritures légitimes.**

## D.5 Le journal `xp_curve_migration_log` — **nécessaire**

| Question | Réponse |
|---|---|
| **Est-il nécessaire ?** | ✅ **OUI** — la conversion est non inversible (§A.4) |
| **Doit-il exister avant `0018` ?** | ✅ **créé par `0018` elle-même**, dans la même transaction |
| **Faut-il le purger ?** | ⚠️ **NON avant validation en production.** Après : rétention à définir |
| **Contient-il des données sensibles ?** | ⚠️ `save_json` contient tout — **accès `postgres` seulement, aucun `GRANT`** |

## D.6 Rollback — procédure

| Migration | `_down` |
|---|---|
| `0016` | rien (marqueur de registre) |
| `0017` | `DELETE FROM hero_xp WHERE (user_id) NOT IN (…)` — **ne supprime que ce qui vient d'être créé** |
| **`0018`** | **restaure `saved_save_json` depuis le journal**, puis l'ancienne `xp_for_next_level`, puis `hero_xp` |
| `0019` | `CREATE OR REPLACE` version `0009` |
| `0020` | `DROP TRIGGER`, `DROP FUNCTION`, `GRANT` restaurés |
| `0021` | `DROP FUNCTION`, `GRANT UPDATE` restauré |

**`0018_down` est le seul risqué** — et **il n'est exact que si le rollback a lieu avant toute nouvelle partie jouée.**

---

# E. RISQUES ENCORE PRÉSENTS

| # | Risque | Gravité | Statut |
|---|---|---|---|
| **R38** | **L'énergie implémentée (60, 12/min) n'est pas celle validée (120, 0,5/min)** | 🔴 | **non traité — hors périmètre de cette mission** |
| **R39** | La remise à plein au niveau (`App.tsx:832`) n'a pas été supprimée | 🟠 | idem |
| **R40** | `anon` peut écrire dans `heroes` | 🔴 | `0020` |
| **R41** | `0014` hors registre + noms de fichiers ≠ noms enregistrés | 🟠 | `0016` — **inventaire complet requis** |
| **R42** | Rollback de `0018` impossible sans journal | 🔴 | **journal dans `0018`** |
| **R43** | `guard_hero` peut rejeter une écriture légitime | 🟠 | `sgrav.authorized` + tests |
| **R44** | Ordre des verrous inversé (`sell_items` vs `claim_combat_reward`) | 🟠 | `0019` |
| **R45** | La campagne ne finance que 4,8 % du total | 🟢 | **choix assumé** |
| **R46** | `computeProgressScore` : 500 pts/objet | 🔴 | `0021` |

---

# F. LES MIGRATIONS, DANS L'ORDRE EXACT

| # | Nom proposé | Contenu | Bloquant pour |
|---|---|---|---|
| **1** | `0016_migration_registry_marker.sql` | régularisation du registre. **Aucun SQL métier.** | tout le reste |
| **2** | `0017_hero_xp_backfill.sql` | `INSERT … ON CONFLICT DO NOTHING` + requête de contrôle | `0018` |
| **3** | `0018_xp_curve_500k.sql` | nouvelle courbe + `xp_curve_migration_log` + conversion | `0019` |
| **4** | `0019_combat_reward_alignment.sql` | `claim_combat_reward` lit `save_json`, verrous normalisés | `0020` |
| **5** | `0020_hero_guard.sql` | `guard_hero`, `CHECK level`, `REVOKE anon` | `0021` |
| **6** | `0021_push_profile.sql` | `save_rev`, `push_profile` liste blanche, `REVOKE UPDATE` | — |
| **(7)** | **(hors XP)** `0022_pit_cap.sql` | plafond Puits à l'étage 20 | — |

**Chacune avec son `_down`. Aucune n'est créée.**

---

# G. TESTS NÉCESSAIRES

| # | Test | Attendu | Statut |
|---|---|---|---|
| **T1** | `sum(xp_for_next_level(1..49))` | **500 000** | ✅ **mesuré** |
| **T2** | 49 valeurs serveur = 49 valeurs client | identiques | ✅ **mesuré** |
| **T3** | conversion niveau 9, xp 146 | **9 / 1 234** | ✅ **simulé** |
| **T4** | conversion niveau 9, xp 1000 | **9 / 2 873**, plafonné | ✅ **simulé** |
| **T5** | conversion niveau 50 | **50 / 0** | ✅ **simulé** |
| **T6** | **aucun niveau ne baisse, tous cas** | invariant | ⬜ à exécuter |
| **T7** | journal écrit avant conversion | 1 ligne/compte | ⬜ à exécuter |
| **T8** | rollback restaure `saved_save_json` | identique | ⬜ à exécuter |
| **T9** | `claim_combat_reward` sur joueur absent de `hero_xp` | niveau ≥ 9 | ⬜ à exécuter |
| **T10** | rejeu même `p_combat_id` | `ALREADY_CLAIMED` | ⬜ à exécuter |
| **T11** | `sell_items` ‖ `claim_combat_reward` ×50 | `deadlocks = 0` | ⬜ à exécuter |
| **T12** | client `PATCH heroes {level:1}` | refusé | ⬜ à exécuter |
| **T13** | `anon` `PATCH heroes` | refusé | ⬜ à exécuter |
| **T14** | `push_profile` avec `{xp: 999999}` | ignoré | ⬜ à exécuter |
| **T15** | `_down` de chaque migration | état exact restauré | ⬜ à exécuter |
| **T16** | build + `tsc` | 0 erreur | ⬜ à exécuter |

---

# H. CONDITIONS DE VALIDATION AVANT EXÉCUTION

## H.1 Bloquantes

| # | Condition |
|---|---|
| **1** | **Décider du régime d'énergie** (R38) — il change le temps de progression d'un facteur **24** |
| **2** | **Inventaire fichier ↔ registre de migrations complet** avant `0016` |
| **3** | **Journal `xp_curve_migration_log` dans `0018`**, pas après |
| **4** | **T1 et T2 confirmés par un script versionné** (aujourd'hui : mesures ponctuelles) |
| **5** | **`_down` testé en `BEGIN/ROLLBACK`** pour les 6 migrations |
| **6** | **Sauvegarde complète de `heroes`** avant `0018` |

## H.2 Importantes

| # | Condition |
|---|---|
| **7** | Ordre strict : `0016` → `0017` → `0018` → `0019` → `0020` → `0021` |
| **8** | `0020` **après** `0019`, `0021` **après** `0020` |
| **9** | Aucun test T6-T16 avant `0018` appliquée sur un environnement isolé |

## H.3 Les trois décisions qui t'appartiennent encore

| # | Décision | Ce que la mesure impose |
|---|---|---|
| **1** | **Régime d'énergie** | max 60 / 12 min (mesuré) **ou** max 120 / 0,5 min (validé) → **3 jours ou 119 jours** |
| **2** | **Plafond du Puits** | **aucun plafond naturel à 20** — le cap est **défensif**, pas économique |
| **3** | **Conversion des paliers** | **préserver le niveau** (a) — validée, et **vérifiée sur tous les cas limites** |

---

## Confirmations

| | |
|---|---|
| Mode | **LECTURE SEULE ABSOLUE** |
| Fichiers de code modifiés | ❌ **aucun** |
| Migration créée ou appliquée | ❌ **aucune** |
| SQL d'écriture | ❌ **aucun** — uniquement des `select` |
| Déploiement | ❌ **aucun** |
| `main`, combats, quêtes, inventaires, soldes, sauvegardes | ✅ **intacts** |
| Fichiers temporaires de simulation | ✅ **supprimés** |
| Arbre | ✅ propre, HEAD `f176f46` |

**Mesuré** : les 12 cas limites de conversion (simulés en JS), les 5 modes répétables (ancienne vs nouvelle courbe), le plafond naturel du Puits avec les vraies formules de dégâts (§C.2), `maxEnergy = 60`, `+1/5 s`, ACL, structure de `schema_migrations`, 34 migrations sans `0014`.

**Déduit** : la non-inversibilité de la conversion, la nécessité du journal, le deadlock potentiel.

**Non vérifié** : l'inventaire fichier ↔ registre ligne à ligne (R41). **Je ne l'ai pas fait.**

---

**J'attends ton autorisation explicite. Aucune implémentation n'a été commencée.**
