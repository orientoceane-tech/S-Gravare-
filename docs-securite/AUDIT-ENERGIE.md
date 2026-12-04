# Audit technique — système d'énergie S-Gravare

**Date :** 2026-11-29
**Nature :** **lecture seule**. Aucun fichier modifié, aucun commit, aucune migration, aucun déploiement.
**Branche :** `arena/562dc403-s-gravare` · HEAD `72d5cfe`

> Légende : **[FAIT]** = vérifié dans le code · **[DÉDUCTION]** = raisonnement technique · **[RECO]** = recommandation

---

## 1. État actuel du système

### 1.1 Où l'énergie est stockée

**[FAIT]** Deux champs, tous deux dans `save_json` (`src/types/game.ts:436-437`) :

| Champ | Rôle |
|---|---|
| `energy: number` | les points courants |
| `maxEnergy: number` | le plafond |
| `lastEnergyTick: number` | horodatage — **voir §1.3** |

**[FAIT]** `maxEnergy` est fixé à **60** à la création (`statsAndCombat.ts:335`). Aucun endroit du code ne l'augmente : `grep "maxEnergy:"` ne renvoie qu'une seule occurrence, celle de l'initialisation.

**[FAIT]** La valeur est **verrouillée à 60 pour toute la vie du héros**, quel que soit son niveau.

### 1.2 Comment la recharge fonctionne

**[FAIT]** `src/App.tsx:211-234` — un `setInterval` de **5 secondes** :

```js
const nextEnergy = Math.min(prev.maxEnergy, prev.energy + 1);
```

**Un point d'énergie toutes les 5 secondes**, plafonné à `maxEnergy`. Avec 60 points, un joueur plein à zéro est rechargé en **5 minutes**.

**[FAIT]** Ce minuteur vit dans le composant React. Il ne tourne que tant que la page est ouverte.

### 1.3 `lastEnergyTick` : déclaré, jamais lu

**[FAIT]** C'est la découverte la plus importante de cet audit.

| Où | Usage |
|---|---|
| `types/game.ts:437` | déclaration |
| `statsAndCombat.ts:336` | initialisation à `now` |
| **partout ailleurs** | **aucune lecture** |

`grep -rn "lastEnergyTick" src/` renvoie **exactement deux lignes** : la déclaration et l'initialisation.

**Le champ existe, il est écrit, et il n'est jamais consulté.** Il n'y a donc **aucune recharge hors ligne**.

### 1.4 Côté client ou côté serveur ?

**[FAIT]** **Entièrement côté client.** `grep "energy"` dans `supabase/migrations/*.sql` ne renvoie **aucune ligne**.

L'énergie n'existe que dans `save_json`, écrit par le client (`cloudSaveService.ts:203`, `supabaseCloud.ts:82`).

### 1.5 Mécanismes concurrents de regain

**[FAIT]** **Trois**, en plus du minuteur :

| # | Source | Ligne | Effet | Condition |
|---|---|---|---|---|
| 1 | **Grâce du Sanctuaire** | `App.tsx:286-292` | **+30 énergie gratuite** | `energy < 10` |
| 2 | **Élixir d'Obsidienne** | `App.tsx:296-300` | **+35 énergie** | coûte **10 rubis** |
| 3 | **Passage de niveau** | `App.tsx:701` | **remise à plein** | à chaque `leveled` |

**[FAIT]** Le mécanisme n°1 est **sans limite de fréquence ni cooldown**. Un joueur qui descend sous 10 énergie peut réclamer +30 indéfiniment, tant qu'il dépense entre deux.

**[DÉDUCTION]** Combiné, cela signifie qu'un joueur actif peut **supprimer la contrainte d'énergie** : il utilise 10 points, réclame 30 gratuits, recommence. Le coût réel de chaque combat devient **négatif**.

---

## 2. Fichiers et fonctions concernés

| Fichier | Ligne(s) | Rôle |
|---|---|---|
| `src/types/game.ts` | 436-437 | `energy`, `maxEnergy`, `lastEnergyTick` |
| `src/engine/statsAndCombat.ts` | 335-336 | valeurs initiales (60) |
| `src/App.tsx` | 211-234 | minuteur 5 s |
| `src/App.tsx` | 280-302 | `handleRefillEnergy` (grâce + élixir) |
| `src/App.tsx` | 304-313 | `spendEnergy` |
| `src/App.tsx` | 701 | remise à plein au niveau supérieur |
| `src/data/content.ts` | 15 étages | `energyCost` par étape |
| `src/components/TopStatusBar.tsx` | — | affichage + bouton de recharge |
| `src/components/CombatScreen.tsx` | — | consommation réelle |

---

## 3. Coûts énergétiques exacts

### 3.1 Campagne — variable, croissant

**[FAIT]** Relevé dans `content.ts`, du premier au dernier étage :

| Acte | Étape | Coût |
|---|---|---|
| I | 1-1 | **5** |
| I | 1-2 | 6 |
| I | 1-3 *(boss)* | **8** |
| II | 2-1 | 7 |
| II | 2-2 | 8 |
| II | 2-3 *(boss)* | **10** |
| III | 3-1 | 9 |
| III | 3-2 | 10 |
| III | 3-3 *(boss)* | **12** |
| IV | 4-1 | 12 |
| IV | 4-2 | 12 |
| IV | 4-3 *(boss)* | **14** |
| V | 5-1 | 14 |
| V | 5-2 | 15 |
| V | 5-3 *(boss)* | **16** |

**Total du parcours complet : 168 points d'énergie.**

### 3.2 Autres modes — coûts fixes

**[FAIT]** Relevés sur les appels à `spendEnergy()` :

| Activité | Coût | Ligne |
|---|---|---|
| **Arène — duel PvE/PvP** | **4** | `App.tsx:354` |
| **Vengeance** *(retirée d'A1, mécanique présente)* | 4 | `:393` |
| **Trône d'Obsidienne** | **6** | `:448` |
| **Boss mondial** | **8** | `:504` |
| **Fosse sans fin** | **6** | `:542` |
| **Raid de forteresse** | **6** | `:595` |
| Campagne | 5 → 16 | `:317` |
| **Boss de guilde** | — | **n'existe pas** |

**[FAIT]** Capacités spéciales de mercenaires mythiques : `energyCost: 100` dans `mythicMercenaries.ts` (5 occurrences). Ce n'est pas de l'énergie de héros — c'est une ressource de combat interne.

### 3.3 Quand l'énergie est-elle débitée ?

**[FAIT]** **À l'entrée du combat**, avant le moteur :

```js
if (!spendEnergy(4)) return;   // App.tsx:354
```

Le débit précède immédiatement `setCombatCtx`. Aucune vérification de résultat.

### 3.4 Remboursement ?

**[FAIT]** **Aucun.** `grep` sur les remboursements ne trouve rien. Ni défaite, ni abandon, ni erreur, ni interruption.

**[FAIT]** Sauf un cas : **passage de niveau** → `next.energy = Math.max(next.energy, next.maxEnergy)` (`:701`). Une défaite donnant assez d'XP pour monter d'un niveau rend donc l'énergie **pleine**.

**[DÉDUCTION]** Un joueur qui perd un combat de justesse près du niveau suivant peut « farmer » la défaite : il paie 4-16 points, remonte de niveau, et repart à plein.

---

## 4. Problèmes et failles identifiés

### F-1 — Aucune recharge hors ligne *(le plus lourd)*

**[FAIT]** `lastEnergyTick` n'est jamais lu. **[DÉDUCTION]** Fermer le jeu arrête la recharge **définitivement**. Un joueur qui revient après 3 jours trouve **exactement** l'énergie qu'il avait en partant.

**[DÉDUCTION]** C'est le contraire de la règle envisagée. Le système actuel ne « rattrape » rien.

### F-2 — La grâce gratuite est infinie

**[FAIT]** `+30` gratuits sous 10 énergie, sans cooldown. **[DÉDUCTION]** Contrainte d'énergie annulée pour tout joueur qui alterne dépense et grâce.

### F-3 — Le plafond est figé à 60

**[FAIT]** `maxEnergy: 60` unique occurrence. **[DÉDUCTION]** La proposition à 120 **double la capacité** sans qu'aucun mécanisme actuel ne le prévoie.

### F-4 — La recharge est liée à l'onglet actif

**[FAIT]** `setInterval` dans un `useEffect` de `App`. **[DÉDUCTION]** Les navigateurs suspendent les minuteurs d'un onglet en arrière-plan. Le joueur qui laisse l'onglet en veille recharge **plus lentement** que celui qui le regarde — comportement non déterministe, et invisible.

### F-5 — L'énergie est entièrement falsifiable

**[FAIT]** Elle vit dans `save_json`, dont la politique RLS autorise l'écriture par le propriétaire **sans contrainte de contenu**.

**[FAIT vérifié en base]** `update heroes set save_json = jsonb_set(...)` par un joueur sur son propre héros : **accepté**.

**[DÉDUCTION]** Un joueur écrit `energy: 999999` et n'a plus jamais de contrainte. **Aucune vérification serveur, aucun déclencheur de validation.**

### F-6 — L'horloge de l'appareil n'est pas utilisée aujourd'hui

**[FAIT]** Aucun calcul de temps écoulé n'existe. **[DÉDUCTION]** F-6 est donc **latent** : il apparaîtra dès qu'on implémentera la recharge hors ligne, et il faudra le traiter **dès la conception**.

---

## 5. Avantages et inconvénients de la nouvelle règle

### Paramètres validés

| Paramètre | Valeur |
|---|---|
| Énergie maximale | **120** |
| Recharge | **1 point / 2 min** |
| Recharge complète | **4 h** |
| Hors ligne | **oui, crédit au retour** |
| Cadeau quotidien | **supprimé** |
| Achats de diamants | **supprimés** |

### Avantages

**[DÉDUCTION]** **1. Le rythme est cohérent.** 120 points à 4 h, c'est 30 points par heure. Un joueur qui joue deux fois par jour dispose de ~120 à 180 points quotidiens selon sa régularité.

**[DÉDUCTION]** **2. Le plafond à 120 absorbe le parcours de campagne.** 168 points pour les 15 étapes : deux sessions suffisent, sans mur infranchissable.

**[DÉDUCTION]** **3. La recharge hors ligne supprime la punition de l'absence.** C'est la correction de F-1, et le principal gain de la règle.

**[DÉDUCTION]** **4. La suppression des achats en diamants simplifie l'économie.** Aujourd'hui l'élixir crée un puits de rubis (10 rubis → 35 points). Le retirer **assèche un puits de dépense** — voir §8.

### Inconvénients et points de vigilance

**[DÉDUCTION]** **1. Ralentissement global.** Aujourd'hui : 1 point / 5 s = **720 points/heure**. Demain : **30 points/heure**. C'est une division par **24** de l'énergie disponible.

Pour un joueur actif, c'est un changement de nature du jeu : on passe d'un jeu sans contrainte à un jeu à sessions.

**[FAIT]** Chiffrage sur les modes existants, à 120 points pleins :

| Activité | Cost | Combats par plein | Durée de recharge complète |
|---|---|---|---|
| Arène | 4 | **30** | 4 h |
| Fosse / Trône / Forteresse | 6 | **20** | 4 h |
| Boss mondial | 8 | **15** | 4 h |
| Campagne (moyenne ~10) | 10 | **12** | 4 h |

**[DÉDUCTION]** **2. Le cadeau gratuit de +30 sous 10 points doit disparaître en même temps**, sinon il annule la règle : +30 gratuits valent **1 heure de recharge**.

**[DÉDUCTION]** **3. La remise à plein au passage de niveau** (`:701`) devient très généreuse : un niveau = 4 h d'énergie. À plafonner ou à supprimer.

**[DÉDUCTION]** **4. Le bonus de rang d'Arène et les niveaux de Citadelle n'augmentent pas `maxEnergy`.** Passer de 60 à 120 est donc une **hausse sèche** que rien ne module par progression. C'est cohérent avec la règle, mais ça retire un levier d'évolution futur.

### Équilibre occasionnels / actifs

**[DÉDUCTION]** La règle **favorise les joueurs occasionnels** : le plafond de 120 et la recharge hors ligne les protègent. Elle **pénalise les joueurs très actifs**, qui étaient à 720 points/heure. C'est un choix assumé, pas un défaut.

**[DÉDUCTION]** Point d'attention : **rien ne récompense la régularité**. Un joueur qui revient toutes les 4 h et un joueur qui revient une fois par jour obtiennent le même total plafonné. Si le futur système d'XP de clans veut récompenser l'assiduité, il faudra un mécanisme séparé.

### Base pour l'XP des clans

**[DÉDUCTION]** Favorable. Une énergie **bornée et prévisible** (30/h) est une unité de mesure saine pour valoriser la participation d'un clan : on peut calculer une contribution attendue, ce qui est impossible avec un système à 720/h où tout le monde est toujours à plein.

---

## 6. Architecture recommandée

### Principe directeur

**Le serveur doit être seul à décider de l'énergie.** Le client ne fait que demander.

### Modèle proposé

Une table dédiée plutôt qu'un champ JSON :

```sql
player_energy (
  user_id        uuid primary key references auth.users(id),
  amount         int  not null default 120 check (amount between 0 and 120),
  updated_at     timestamptz not null default now()
)
```

**[DÉDUCTION]** Le calcul devient :

```
energy = min(120, amount + floor((now() - updated_at) / interval '2 minutes'))
```

**La clé :** le client n'envoie **jamais** un montant. Il appelle `spend_energy(cost)`, le serveur vérifie, débite, ou refuse.

### Trois fonctions

| Fonction | Rôle |
|---|---|
| `energy_get()` | lit et **recalcule** l'énergie (crédit hors ligne inclus) |
| `energy_spend(p_amount)` | débit atomique avec `SELECT … FOR UPDATE` |
| `energy_status()` | lecture seule pour l'affichage |

### Réponses aux cinq questions posées

| Question | Réponse |
|---|---|
| **Calculer le temps écoulé** | `now()` du **serveur**, jamais l'horloge du client |
| **Éviter les doubles crédits** | recalcul à partir de `updated_at`, en **remplaçant** — pas en ajoutant. Une seule source de vérité |
| **Abus d'horloge d'appareil** | **structurellement impossible** : le client ne fournit aucun temps |
| **Déconnexion prolongée** | plafonné à 120 par la contrainte `check`. Une absence d'un mois ne donne pas 21 600 points |
| **Fuseaux / redémarrages** | `timestamptz` en UTC. Aucun calcul local, donc aucun impact |

**[RECO]** C'est aussi la réponse à **F5**. Tant que l'énergie reste dans `save_json`, aucune règle de recharge ne sera fiable : le joueur peut écrire 999999.

### Migration sans perte

**[RECO]** Amorçage unique, comme `0013_wallet_reconciliation` :

1. lire `save_json.energy` ;
2. plafonner à 120 ;
3. insérer dans `player_energy` ;
4. le client bascule sur la table, `save_json.energy` devenant un **miroir en lecture seule**.

**[DÉDUCTION]** Aucun joueur ne perd d'énergie si le plafond est appliqué **à la hausse** (60 → 120).

---

## 7. Risques pour les sauvegardes existantes

| Champ | Risque | Parade |
|---|---|---|
| `maxEnergy: 60` | **[FAIT]** une seule occurrence, figée. Passer à 120 demande de traiter les sauvegardes existantes | migration : `>= 60` conservé, plafond porté à 120 |
| `energy` | valeur supérieure à 120 chez un joueur gonflé | **plafonner à 120** à l'amorçage |
| `lastEnergyTick` | **jamais lu** aujourd'hui | peut servir de point de départ au premier calcul |
| `saveVersion: 4` | une migration de schéma demanderait une version 5 | prévoir la montée de version et le repli |
| **Sauvegardes hors ligne** | un joueur qui n'a pas ouvert le jeu depuis des mois | l'amorçage doit être **idempotent** |

**[DÉDUCTION]** Aucun risque de **perte de données** : tous les champs restent, on ajoute une source serveur qui fait autorité. C'est un ajout, pas un remplacement destructif.

---

## 8. Recommandations pour l'intégration future

### Ordre proposé

**[RECO] Étape 1 — Table et fonctions serveur, en parallèle de l'existant.**
On installe `player_energy` et les trois fonctions. Le jeu continue de lire `save_json`. Aucune règle ne change.

**[RECO] Étape 2 — Bascule de la lecture.**
Le client lit `energy_status()`. Si l'appel échoue, repli sur `save_json`. Vérification que le jeu se comporte à l'identique.

**[RECO] Étape 3 — Bascule de l'écriture, combat par combat.**
`spend_energy` remplace `spendEnergy`, **un mode à la fois** : Arène d'abord (4 points, le plus simple), puis Fosse, puis Boss, puis Campagne.

**[RECO] Étape 4 — Le nouveau rythme.**
C'est **seulement maintenant** qu'on passe à 120 / 2 min. Le changement de rythme est ainsi isolé de la migration technique, donc réversible séparément.

**[RECO] Étape 5 — Retraits.**
Suppression de la grâce gratuite, de l'élixir, et de la remise à plein au niveau. **Le plus tard possible**, pour que le jeu reste jouable pendant toute la transition.

### Point d'économie à arbitrer

**[FAIT]** L'élixir consomme **10 rubis** par utilisation. C'est l'un des **19 points de dépense** recensés.

**[DÉDUCTION]** Le supprimer **retire un puits de rubis** dans une économie déjà surveillée. Il faut soit accepter cet afflux de rubis, soit prévoir un autre puits avant de le retirer.

**[RECO]** Ne pas supprimer l'élixir avant que le puits de remplacement soit décidé.

### Deux décisions qui manquent à l'audit

Ces points ne figurent pas dans les paramètres validés, et ils bloqueront l'implémentation :

1. **Que devient la remise à plein au passage de niveau ?** La garder donne 4 h d'énergie par niveau. La supprimer retire une récompense perçue.
2. **Que se passe-t-il si un combat est interrompu ?** Aujourd'hui l'énergie est perdue. La nouvelle règle ne dit rien du remboursement.

---

## 9. Conclusion technique

### Le système actuel

**[FAIT]** L'énergie est **un champ JSON local, rechargé par un minuteur de navigateur, sans aucune vérification serveur**. Elle n'est jamais créditée hors ligne (`lastEnergyTick` n'est jamais lu), et trois mécanismes gratuits annulent sa contrainte.

**[DÉDUCTION]** Ce n'est pas un système d'énergie, c'est un **délai d'affichage**. Un joueur qui ferme le jeu est puni ; un joueur qui reste connecté est récompensé ; un joueur qui modifie son fichier est libre.

### La nouvelle règle

**[DÉDUCTION]** Elle est **techniquement saine et bien calibrée pour un jeu à sessions**. 120 points / 4 h est un rythme classique et lisible. La recharge hors ligne corrige la faille la plus visible.

**Mais elle ne fonctionnera pas correctement si elle reste côté client.** La règle « le jeu calcule le temps réellement écoulé » est **inapplicable** tant que le calcul se fait dans le navigateur : l'horloge est modifiable et `save_json` est falsifiable.

### Ce qu'il faut retenir

| | |
|---|---|
| **Fait** | Le rythme actuel est de 720 points/heure ; le nouveau serait de 30/h — **÷ 24** |
| **Fait** | `lastEnergyTick` existe et n'est jamais lu : la recharge hors ligne **n'existe pas** |
| **Fait** | L'énergie est **entièrement falsifiable** (F5, confirmé en base) |
| **Déduction** | Deux mécanismes gratuits rendent la contrainte actuelle inopérante |
| **Recommandation** | Serveur autoritaire **avant** le changement de rythme, pas en même temps |
| **Recommandation** | Supprimer les mécanismes gratuits **en dernier**, pour garder le jeu jouable pendant la transition |

**Aucune modification n'a été effectuée.** Ce rapport est destiné à être croisé avec ton analyse indépendante.
