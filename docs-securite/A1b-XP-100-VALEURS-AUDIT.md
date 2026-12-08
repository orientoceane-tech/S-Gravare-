# Audit économique — courbe XP à 100 valeurs

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `c861c8c`
**Mode :** **LECTURE SEULE ABSOLUE** — aucun fichier modifié, aucune migration, aucun SQL d'écriture, aucun déploiement

---

# 🔴 BLOCAGE — LES 100 VALEURS N'ONT PAS ÉTÉ FOURNIES

> **La mission repose sur « les 100 valeurs fournies par le propriétaire du projet ». Ces valeurs ne sont arrivées ni dans le message, ni dans l'espace de travail.**

## Preuve de l'absence

| Vérification | Résultat |
|---|---|
| Fichiers non suivis par Git | **aucun** |
| Fichiers créés depuis le 8 décembre (hors `docs/`) | **3** — mes propres rapports |
| Suites de 20+ nombres séparés par des virgules (`*.md`, `*.txt`, `*.json`, `*.ts`) | **0** |
| Suites verticales de 20+ lignes numériques | **0** |
| Occurrences de « 100 valeurs », « courbe xp », « niveau 100 » | **0 hors mes rapports** |
| Fichiers modifiés dans les 10 derniers commits | **10** — tous mes rapports |

**Je ne peux donc pas :**

- vérifier les 100 valeurs (§A)
- calculer les cumuls exacts (§A)
- vérifier les transitions 49→50, 50→51, 84→85, 99→100 (§A)
- juger si les récompenses sont adaptées à cette courbe (§C)
- garantir l'identité JS/PostgreSQL sur ces valeurs (§D)

> **Inventer 100 valeurs serait le pire service à te rendre** — elles seraient fausses et l'audit qui suivrait n'aurait aucune valeur.

---

# ⚠️ ANOMALIE MAJEURE — 100 NIVEAUX CONTREDIT L'ARCHITECTURE

**Ta mission mentionne les transitions `50 → 51`, `84 → 85` et `99 → 100`. Cela implique un plafond de niveau 100, pas 50.**

**Or le plafond 50 est écrit en dur à SEPT endroits, dont un en base de données :**

| # | Emplacement | Contenu |
|---|---|---|
| **1** | **`public.hero_xp` — contrainte** | **`CHECK (level >= 1 AND level <= 50)`** ← **mesuré en base** |
| 2 | `progression.ts:8` | `export const MAX_HERO_LEVEL = 50;` |
| 3 | `progression.ts:83` | `if (level >= MAX_HERO_LEVEL) return 0;` |
| 4 | `progression.ts:113` | `while (lvl < MAX_HERO_LEVEL)` |
| 5 | `progression.ts:122` | `if (lvl >= MAX_HERO_LEVEL) xpPool = 0;` |
| 6 | `0009:271` (serveur) | `IF p_level >= 50 OR p_level < 1 THEN RETURN 0;` |
| 7 | `0009:740`, `0009:748` | `WHILE v_lvl < 50 LOOP` · `IF v_lvl >= 50 THEN` |
| 8 | `TopStatusBar.tsx:172`, `:385` | `atMaxLevel`, `NIV. ${MAX_HERO_LEVEL} MAX` |

> ## **Passer à 100 niveaux n'est pas un changement de formule. C'est une migration de schéma, une modification de deux algorithmes, et une levée de contrainte en base.**

**La contrainte #1 est la plus contraignante** : même si le code autorisait le niveau 51, **PostgreSQL le rejetterait** (`23514 check constraint violation`).

---

# CE QUI A ÉTÉ MESURÉ MALGRÉ TOUT

Ces mesures ne dépendent pas des 100 valeurs et restent valables quelle que soit la courbe choisie.

## 1. Le plafond actuel

| Élément | Valeur mesurée |
|---|---|
| Plafond de niveau | **50** |
| XP totale niveau 1 → 50 (courbe actuelle) | **93 020** |
| Contrainte base | `CHECK (level <= 50)` — **mesurée** |
| XP totale visée (mission précédente) | **500 000** |
| Facteur | **× 5,37** |

## 2. Les sources d'XP — mesurées

| Source | Formule | Ligne | Énergie | Répétable |
|---|---|---|---|---|
| **Campagne** | `reward_xp` (BDD, 15 étapes) | — | 5 → 10 | ❌ une passe |
| **Total campagne** | — | — | — | **23 850** |
| **Arène** | `65 + rival.level × 18` | `App.tsx:512` | 4 | ✅ |
| **Revanche** | `110 + level × 25` | `:567` | 4 | ✅ |
| **Trône** | `200 + level × 30` | `:607` | 6 | ⚠️ Roi |
| **Boss mondial** | `220 + level × 35` | `:662` | 8 | ⚠️ quota |
| **Puits** | `120 + fl × 40` | `:712` | 6 | ✅ |
| **Raid** | `140 + level × 25` | `:760` | 6 | ✅ |
| **Nightmare** | ×1.8 | — | — | ❌ |

## 3. L'énergie réellement implémentée — mesurée

| Paramètre | Validé | **Implémenté** | Facteur |
|---|---|---|---|
| `maxEnergy` | 120 | **60** (`statsAndCombat.ts:416`) | ÷2 |
| Régénération | 1 pt / 2 min | **1 pt / 5 s** (`App.tsx:353`, `:367`) | **×24** |
| Plein depuis 0 | 4 h | **5 min** | ÷48 |
| Remise à plein au niveau | à supprimer | **présente** (`App.tsx:832`) | — |

## 4. Le Puits — plafond naturel mesuré

**Joueur réel** : atk 407, def 283, pv 2 492, crit 47,2 (niveau 9)
**Puissance du joueur** : linéaire (`1 + (L-1) × 0.19`)
**Ennemi du Puits** : exponentiel (`1.2^(fl-1)`)

| Étage | Coups pour tuer | Coups pour mourir | Verdict |
|---:|---:|---:|---|
| 10 | 8 | 40 | ✅ |
| **12** | **13** | **28** | ✅ **dernier gagnable (niv. 9)** |
| 15 | 32 | 17 | ❌ |

**Au niveau 50 : étage 20.** XP max par combat : **920**.

> **Ces chiffres restent valables pour une courbe à 100 niveaux — mais un plafond de niveau à 100 changerait la projection de puissance du joueur, donc le plafond naturel du Puits. À recalculer.**

---

# CE QUE LA MISSION A RÉVÉLÉ MALGRÉ L'ABSENCE DES VALEURS

## Anomalie 1 — Le plafond de 50 est verrouillé en base 🔴

**`hero_xp.level CHECK (level <= 50)`** : c'est un **verrou de schéma**. Passer à 100 niveaux exige une migration `ALTER TABLE … DROP CONSTRAINT` + `ADD CONSTRAINT … <= 100`. **Ce n'est pas réversible sans perte si des niveaux > 50 existent déjà.**

## Anomalie 2 — Le plafond de 50 est dupliqué dans deux algorithmes distincts 🟠

`progression.ts:113` (client) et `0009:740` (serveur) contiennent **deux boucles indépendantes** avec le littéral `50`. **Les deux doivent changer ensemble**, sinon client et serveur divergent.

## Anomalie 3 — `totalXpToReach` est écrite mais jamais appelée 🟢

`progression.ts:95` — aucun consommateur hors du fichier. **Aucun risque de régression**, mais aussi **aucune protection** : le total n'est vérifié nulle part dans le code.

## Anomalie 4 — La courbe n'est vérifiée par aucun test 🟠

**Aucun fichier de test dans le dépôt** (`find . -name "*.test.ts*"` → 0). Le total, la monotonie et l'identité client/serveur **reposent sur des mesures ponctuelles**, pas sur une suite automatisée.

## Anomalie 5 — L'énergie contourne la courbe 🟠

Avec `+1 pt / 5 s`, **le nombre de combats n'est pas limité par l'énergie mais par le temps humain**. Une courbe à 500 000 ou 1 000 000 XP ne change presque rien : **le facteur limitant est le clic, pas l'XP**.

---

# CE QU'IL ME FAUT POUR CONTINUER

## Option A — Fournir les valeurs (recommandée)

**Format attendu** : 100 valeurs, **une par ligne**, indexées.

```
1: <xp nécessaire pour passer du niveau 1 au niveau 2>
2: <xp nécessaire pour passer du niveau 2 au niveau 3>
...
99: <xp nécessaire pour passer du niveau 99 au niveau 100>
```

**Ou** : 100 valeurs d'XP **cumulées**.

**Préciser laquelle des deux** — c'est déterminant : une confusion inverse tout l'audit.

**Question jointe indispensable** : **le plafond est-il 50 ou 100 ?**

| Si | Alors |
|---|---|
| **100 niveaux** | migration de schéma + 2 algorithmes + levée de contrainte |
| **50 niveaux** | les « 100 valeurs » sont peut-être 50 paliers + 50 cumuls — à clarifier |

## Option B — Faire certifier ce que j'ai déjà mesuré

Si tu valides les mesures §1-§4, je peux produire **immédiatement** un audit partiel solide sur l'économie réelle et l'équilibrage du Puits, **sans les 100 valeurs**.

---

# TESTS DÉJÀ NÉCESSAIRES — quelle que soit la courbe

| # | Test | Attendu | Statut |
|---|---|---|---|
| **T1** | `max(xp_for_next_level(1..N))` et total | conforme à la table fournie | ⬜ bloqué |
| **T2** | les N valeurs serveur = les N valeurs client | identiques une à une | ⬜ bloqué |
| **T3** | transition 49 → 50 | niveau 50 atteint, XP excédentaire = 0 | ⬜ bloqué |
| **T4** | transition **50 → 51** | **impossible aujourd'hui** (`CHECK < 50`) | ⬜ **bloqué par le schéma** |
| **T5** | niveau 100 atteint, XP excédentaire | non conservée | ⬜ bloqué |
| **T6** | conversion sauvegarde niveau 9 | **9 conservé**, palier converti | ⬜ à exécuter |
| **T7** | un joueur ne perd jamais de niveau | invariant | ⬜ à exécuter |
| **T8** | `CHECK` base accepte le niveau 51 | après migration | ⬜ bloqué |

> **T4 est d'ores et déjà impossible** : `hero_xp.level <= 50` en base. **Ce n'est pas une prédiction, c'est une contrainte mesurée.**

---

# RISQUES TECHNIQUES

| # | Risque | Gravité | Origine |
|---|---|---|---|
| **R47** | **Les 100 valeurs sont inconnues** | 🔴 | **mission bloquée** |
| **R48** | **Plafond 50 en dur dans le schéma** | 🔴 | `hero_xp_level_check` |
| **R49** | Plafond dupliqué client + serveur | 🟠 | `progression.ts:113`, `0009:740` |
| **R50** | Aucune suite de tests sur la courbe | 🟠 | 0 fichier de test |
| **R51** | L'énergie implémentée diffère de la validée (×24) | 🔴 | `App.tsx:353` |
| **R52** | Ambiguïté « valeurs par palier » vs « valeurs cumulées » | 🔴 | **à trancher avant tout calcul** |
| **R53** | Le Puits auto-limité dépend du plafond de niveau | 🟠 | à recalculer si 100 niveaux |

---

# CONCLUSION

> ## 🔴 **AUDIT NON RÉALISABLE EN L'ÉTAT**

**Ce que je ne peux pas faire** : vérifier les 100 valeurs, calculer les cumuls, vérifier les transitions, juger l'adéquation des récompenses.

**Ce que j'ai mesuré** :

| Fait | Preuve |
|---|---|
| **Plafond 50 verrouillé en base** | `CHECK (level >= 1 AND level <= 50)` — mesuré |
| Plafond 50 dans 7 autres endroits | inventaire §Anomalie 2 |
| Campagne entière : **23 850 XP** | 15 étapes, somme mesurée |
| Énergie : **60 max, 12/min** | code + base |
| Puits auto-limité : **étage 12 (niv. 9), 20 (niv. 50)** | formules de dégâts réelles |
| XP actuelle 1 → 50 : **93 020** | calcul |
| **Aucun test automatisé** | 0 fichier |

> ## **Le point le plus important : la mission suppose 100 niveaux, mais le projet est verrouillé à 50 — y compris en base de données.**
> **Aucune courbe, même parfaite, ne fonctionnera au-delà du niveau 50 sans lever cette contrainte.**

---

## Confirmations

| | |
|---|---|
| Mode | **LECTURE SEULE ABSOLUE** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée ou appliquée | ❌ **aucune** |
| SQL d'écriture | ❌ **aucun** — uniquement des `select` |
| Déploiement | ❌ **aucun** |
| Récompenses | ✅ **inchangées** |
| `main`, combats, quêtes, inventaires, soldes, sauvegardes | ✅ **intacts** |
| Arbre | ✅ propre, HEAD `c861c8c` |

**Mesuré** : absence des valeurs (5 vérifications), plafond 50 en base et dans le code, contrainte `CHECK`, sources d'XP, énergie, plafond naturel du Puits, absence de tests.

**Non réalisable** : tout ce qui dépend des 100 valeurs. **Je ne les inventerai pas.**

---

**Envoie-moi les 100 valeurs — et précise s'il s'agit de paliers ou de cumuls, ainsi que le plafond (50 ou 100). J'attends ton autorisation explicite.**
