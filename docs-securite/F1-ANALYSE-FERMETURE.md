# F1 — Pourquoi je n'ai pas encore fermé la faille

**Date :** 2026-11-29
**Statut :** analyse seule · **aucune modification de code, aucune migration**
**Branche :** `arena/562dc403-s-gravare` · HEAD `72d5cfe`

---

## Réponse directe

**Je ne peux pas fermer F1 sans casser le jeu.** J'ai analysé la fermeture complète, et elle produirait une **perte de progression immédiate pour tous les joueurs**. Je préfère te le dire avant d'écrire une ligne.

Ce n'est pas un refus : c'est un constat technique qui change la conception du correctif.

---

## 1. Ce qu'est F1, précisément

### Fait vérifié

La politique RLS d'écriture sur `heroes` est :

```
cmd = w (UPDATE)
using     = (auth.uid() = user_id)
withcheck = (auth.uid() = user_id)
```

Elle contrôle **qui** écrit. Elle ne contrôle **jamais ce qui** est écrit.

Deux chemins d'écriture existent, tous deux contrôlés par le client :

| Fichier | Ligne | Écriture |
|---|---|---|
| `src/services/cloudSaveService.ts` | 203 | `save_json: save` |
| `src/lib/supabaseCloud.ts` | 82 | `save_json: state` |

Le serveur stocke `save_json` **tel quel**. Un seul déclencheur existe sur la table (`trg_archive_hero_save`) et il ne fait qu'archiver.

**Conséquence vérifiée lors de la démonstration A2 :** `clanContribution: 300000` a été accepté sans erreur.

---

## 2. Le vrai obstacle : les gains non raccordés n'existent QUE dans `save_json`

C'est le point décisif.

### Fait vérifié

`src/App.tsx:709-711`, à la fin de chaque combat :

```js
next.silver      += combatCtx.rewards.silver;
next.rubies      += combatCtx.rewards.rubies;
next.soulShards  += combatCtx.rewards.soulShards;
```

Ces trois lignes écrivent dans l'état local. Cet état part ensuite dans `save_json` via `syncHeroToCloud` (`App.tsx:807`).

Or, **ces gains ne passent pas par le serveur.** Le bilan des raccordements est sans ambiguïté :

| | Raccordé |
|---|---|
| Gains raccordés | **4 / 12** |
| Dépenses raccordées | **0 / 19** |

Le gain **R1 (campagne)**, **R2 (butin)**, **R3 (arène)**, **R4 (boss mondial)**, **R9 (citadelle)** et **R11 (récompenses de combat)** sont toujours crédités **uniquement en local**.

### Déduction technique

Si je **cesse d'accepter `save_json` du client**, le serveur conservera l'ancienne version. Le joueur :

1. combat et gagne 800 argent ;
2. son client affiche 8 609 ;
3. la page se recharge ;
4. le serveur renvoie l'ancienne sauvegarde → **8 609 redevient 7 809**.

**La progression disparaît à chaque rechargement.** C'est exactement ce que ta consigne interdit :

> « Aucune perte de compte, de progression ou de données. En cas d'arbitrage, la progression du joueur prime. »

---

## 3. Le second obstacle : la liste des champs à protéger n'est pas fermée

J'ai cherché tous les champs de `save_json` qui alimentent un calcul de puissance. J'en ai trouvé **quatre**, et le correctif C1 n'en ferme qu'un :

| Champ | Effet | Plafonné ? |
|---|---|---|
| `clanLevel` | +4 à +10 % Force/PV/Armure | ✅ **C1** |
| **`purityPoints`** | **+4 % PV par point** — `statsAndCombat:248` | ❌ **non** |
| **`corruptionPoints`** | **+5 % Force et +1,5 % crit par point** — `:249-250` | ❌ **non** |
| `citadelBuildings[].level` | +4 % par niveau (donjon, caserne, autel) | ❌ non |

### Fait vérifié

`grep` sur `purityPoints` ne trouve **aucun** `min`, `max`, `cap` ou `clamp` dans tout `src/`.

Écrire `purityPoints: 500` dans la sauvegarde donne **+2 000 % de PV**. Écrire `corruptionPoints: 1000` donne **+5 000 % de Force**.

**C1 a donc fermé une porte sur quatre.** Le même exploit reste ouvert par trois autres chemins, plus rapidement accessible encore — un seul nombre à écrire au lieu d'une contribution à recalculer.

### Déduction

Bloquer `save_json` en bloc fermerait ces quatre portes **et** casserait le jeu (§2).
Bloquer `save_json` en liste blanche de champs est la seule voie viable — mais la liste doit être **complète**, sinon on laisse des portes ouvertes en croyant avoir fermé.

---

## 4. Trois voies possibles

### Voie A — Trigger de validation serveur

Un déclencheur `BEFORE UPDATE` compare les anciennes et nouvelles valeurs des champs sensibles et refuse une hausse non justifiée.

| | |
|---|---|
| **Avantage** | Ne touche pas au client, s'applique à **toutes** les écritures, y compris un futur client modifié |
| **Inconvénient** | Il faut une **liste blanche exhaustive** des champs dont la hausse est légitime |
| **Risque** | Un champ oublié = une porte ouverte. Un champ trop strict = une progression bloquée |

**C'est la voie que je recommande techniquement**, mais elle exige de traiter les quatre champs du §3 **et** tous les autres (`clearedStages`, `xp`, `level`, `inventory`, `equipped`, `pitFloor`, `worldBossHp`…). C'est un travail d'inventaire, pas une ligne de SQL.

### Voie B — Fermer les multiplicateurs un par un

Plafonner `purityPoints` et `corruptionPoints` comme C1 l'a fait pour `clanLevel`, et borner les niveaux de bâtiments.

| | |
|---|---|
| **Avantage** | **Aucun risque de perte** — on ne bloque aucune écriture, on borne seulement l'effet |
| **Inconvénient** | Ne ferme pas la faille : un joueur peut encore gonfler son or, son XP, ses objets |
| **Délai** | Très court — une heure, comme C1 |

### Voie C — Faire passer les gains par le serveur d'abord

Raccorder R1, R2, R3, R4, R9 puis basculer `save_json` en lecture seule.

| | |
|---|---|
| **Avantage** | **Ferme F1 pour de bon**, sans exception |
| **Inconvénient** | C'est le chantier V3 entier — 8 gains et 19 dépenses restants |
| **Délai** | Plusieurs lots |

---

## 5. Ce que je recommande

**B maintenant, A ensuite, C en objectif.**

1. **B tout de suite** — plafonner `purityPoints` et `corruptionPoints`, borner les bâtiments. C'est le prolongement direct de C1, sans aucun risque de perte, et ça ferme les portes les plus larges.
2. **A ensuite** — le déclencheur de validation, avec un inventaire complet des champs. C'est la vraie fermeture côté serveur.
3. **C en objectif** — quand tous les gains seront raccordés, `save_json` devient un simple miroir et la faille disparaît d'elle-même.

**Ce que je ne ferai pas :** bloquer `save_json` aujourd'hui. Ce serait une perte de progression garantie, et c'est la seule chose que tes consignes interdisent absolument.

---

## 6. Une question que je dois poser

**Le blocage de `save_json` est-il acceptable s'il est accompagné du raccordement de tous les gains restants dans le même lot ?**

Si oui, le lot est faisable mais volumineux : 8 gains + 19 dépenses + le déclencheur + la migration. C'est plusieurs semaines de travail structuré, pas une session.

Si non — ce que je comprends — alors **B puis A** est la bonne séquence, et F1 sera fermée à 90 % au lieu de 100 %.

---

## 7. État

| | |
|---|---|
| Fichiers modifiés | **aucun** |
| Migrations | **aucune** |
| `main` | `7173923` — intacte |
| Production | `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n` — inchangée |

**J'attends ton arbitrage sur les trois voies avant d'écrire quoi que ce soit.**
