# Démonstration de la faille du bonus de clan

**Date :** 2026-11-29
**Nature :** démonstration technique. **Aucune ligne de code modifiée, aucune migration, aucun commit de code.**
**Branche :** `arena/562dc403-s-gravare` · HEAD `f39a71c`

---

## Résumé en une ligne

Un joueur écrit **trois nombres** dans sa sauvegarde et multiplie sa puissance de combat par **13,5** et ses **PV par 17,8** — sans que le serveur ne bronche.

---

## Preuve 1 — Le serveur accepte la falsification

Exécuté en base, rôle `authenticated`, JWT du compte de test, **transaction annulée** :

```sql
update public.heroes
   set save_json = jsonb_set(save_json, '{clanContribution}', '300000'::jsonb, true)
 where user_id = auth.uid();
```

**Résultat : `UPDATE 1`.** La valeur est écrite.

**Pourquoi c'est possible :** la politique RLS `Mise a jour de son propre heros` autorise `auth.uid() = user_id` — **sans aucune restriction sur le contenu du JSON**. C'est la faille **F1**, connue, non corrigée.

### Les déclencheurs en base

J'ai listé tous les déclencheurs de la table `heroes` :

| Déclencheur | Rôle |
|---|---|
| `trg_archive_hero_save` | **archiver l'ancienne version** |

**Un seul, et il ne valide rien.** Aucun ne recalcule, ne plafonne, ne vérifie `clanContribution`. Le serveur enregistre ce que le client lui envoie.

---

## Preuve 2 — Le moteur transforme cette valeur en puissance

`src/engine/statsAndCombat.ts:230` :

```js
const clanPct = state.clanName ? 4 + state.clanLevel * 2 : 0;
```

Et `clanLevel` dérive de la contribution (`App.tsx:2035`) :

```js
const nextLvl = 1 + Math.floor(nextContrib / 300);
```

`clanPct` est ensuite ajouté à **trois** multiplicateurs — `:237` (Force), `:243` (PV), `:245` (Armure).

**Aucun plafond** : `grep` sur `clanLevel` ne trouve aucune occurrence de `min`, `max`, `cap` ou `clamp`.

### Courbe mesurée

| Contribution | Niveau | ATQ | PV | PR | ×PR |
|---|---|---|---|---|---|
| 100 *(départ)* | 1 | 167 | 1 168 | 1 470 | ×1,0 |
| 1 500 | 6 | 181 | 1 262 | 1 562 | ×1,1 |
| 30 000 | 101 | 445 | 3 051 | 3 339 | ×2,3 |
| **300 000** | **1 001** | **2 946** | **20 000** | **20 179** | **×13,7** |
| 3 000 000 | 10 001 | 27 959 | 189 488 | 188 568 | ×128,3 |

**La progression est linéaire et sans fin.** Rien n'arrête le joueur.

---

## Preuve 3 — L'effet sur **ta** sauvegarde réelle

J'ai extrait ta sauvegarde de la base (9 605 octets, niveau 9, clan `[PACT]` niveau 1) et l'ai passée dans le moteur de calcul **sans la modifier autrement**.

### Statistiques actuelles

| | Valeur |
|---|---|
| Attaque | **381** |
| PV | **2 361** |
| Armure | **274** |
| Puissance | **3 502** |

*(La base enregistre 407 / 2 492 / 3 677 — l'écart vient des mercenaires déployés et de l'arrondi de sauvegarde. Même ordre de grandeur.)*

### Après avoir mis `clanContribution: 300000`

| | Valeur | × |
|---|---|---|
| Attaque | **5 830** | **×15,3** |
| PV | **42 045** | **×17,8** |
| Armure | **4 872** | **×17,8** |
| Puissance | **47 180** | **×13,5** |

### Et concrètement, en combat

Formule réelle de `CombatScreen.tsx:196-200`, cible de défense 60, sans coup critique :

| | Dégâts par coup |
|---|---|
| Maintenant | **247** |
| Après falsification | **3 786** (×15,3) |

**Sur un boss à 9 000 PV :** 84 coups nécessaires aujourd'hui, **5 coups** après. Un joueur gonflé abat un boss d'acte en une poignée de frappes.

---

## Preuve 4 — L'exploit est gratuit et répétable

`handleDonateClan` (`App.tsx:2031`) ne vérifie qu'une chose : `state.silver >= 300`. **Aucune limite de fréquence, aucun plafond.**

Mais le joueur n'a même pas besoin de payer. Il écrit directement la valeur finale. Le coût de l'exploit est **zéro**.

---

## Ce que ça casse aujourd'hui

| Domaine | Effet |
|---|---|
| **Campagne** | Tous les actes franchis sans effort |
| **Fosse sans fin** | Étages infinis — la difficulté ×1,22 par étage est écrasée par ×17 de statistiques |
| **Arène** | Un adversaire à 47 000 PR au lieu de 3 677 |
| **Classement** | `heroes.power` est calculé depuis ces statistiques et **exposé publiquement** (`hero_public`). Le tricheur apparaît premier |
| **Boss mondial** | Dégâts cumulés absurdes, donc butin disproportionné |
| **Trône** | Occupant quasi invincible |

---

## Ce que ça casserait avec un Boss de guilde

C'est le point qui justifie cette démonstration.

Un Boss de guilde dont les dégâts seraient calculés côté serveur **à partir de ces statistiques** hériterait de la faille :

1. Le joueur gonflé attaque le Boss ;
2. Le serveur calcule ses dégâts depuis `save_json` → **×15** ;
3. Le Boss tombe en quelques attaques ;
4. Les récompenses collectives sont distribuées **sur la base de dégâts falsifiés**.

C'est précisément ce qu'interdit le critère final de A2 :

> « Aucune récompense collective ne doit être distribuée sur la seule base d'une donnée locale non vérifiée. »

**Le bonus de clan est cette donnée locale non vérifiée.** Tant qu'il n'est pas borné, aucun Boss de guilde ne peut être sûr.

---

## Trois façons de fermer la faille

| | Méthode | Effet | Contrepartie |
|---|---|---|---|
| **A** | **Plafonner** `clanPct` (ex. niveau 10 max → +24 %) | Ferme partout, immédiatement | Un joueur gonflé **perd** sa puissance : ressenti comme une baisse |
| **B** | **Recalculer `clanLevel` côté serveur** depuis une table de guildes | Ferme à la source, compatible avec A2 | Demande la table des guildes (A2-03) — donc plus lourd |
| **C** | Plafonner **et** recalculer | Défense en profondeur | Deux chantiers |

**Ma recommandation : A immédiatement, puis B avec A2-03.**

Raison : A est une **dizaine de lignes**, testable en une heure, et ferme l'exploit avant même que le Boss de guilde existe. B devient la bonne réponse quand les guildes seront réelles — mais B seule laisse la faille ouverte tant que la table n'existe pas.

### Ce que A coûte aux joueurs honnêtes

Vérifions sur ta sauvegarde : `clanContribution = 100` → niveau 1 → **+6 %**. Avec un plafond à niveau 10 (+24 %), **tu ne perds rien du tout**. Il faudrait 2 700 points de contribution pour atteindre le plafond — soit 27 offrandes de 300 argent.

**Le plafond ne pénalise que les tricheurs.**

---

## État après la démonstration

| | |
|---|---|
| Fichiers modifiés | **aucun** (tests hors dépôt, supprimés) |
| Migrations | **aucune** |
| Sauvegarde de test | **intacte** — toutes les écritures en transaction annulée |
| `main` | `7173923` — intacte |
| Production | `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n` — inchangée |
| Portefeuille serveur | 7 809 / 201 / 111 / 148 — inchangé |

---

## Ce que j'attends

**La faille est démontrée. Elle n'est pas corrigée** — je n'ai pas reçu l'autorisation de toucher au code.

Deux questions :

1. **Tu valides l'option A** (plafonner `clanPct`) comme correctif immédiat ?
2. **Quel plafond ?** Je propose **niveau 10 → +24 %**. C'est le double du maximum actuel honnête (niveau 1, +6 %) avec une marge large, et ça demande 2 700 points pour l'atteindre.

Une fois validé, le correctif est un lot court : `clanLevel` borné, test de non-régression sur les combats, et vérification que ta puissance actuelle **ne change pas d'un point**.
