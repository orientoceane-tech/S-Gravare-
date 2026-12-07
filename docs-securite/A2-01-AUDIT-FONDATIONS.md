# A2-01 — Audit des fondations du système de clan

**Date :** 2026-11-29
**Nature :** lecture seule. **Aucun fichier modifié, aucune migration, aucun commit.**
**Branche :** `arena/562dc403-s-gravare` · HEAD `cf3b28e`

---

## 1. Verdict en une phrase

**Il n'existe aucun système de guilde.** Ce qui s'appelle « clan » dans le jeu est un **champ de sauvegarde personnel**, sans table, sans membres, sans rôles, sans partage — et ce champ accorde un **bonus de puissance illimité, falsifiable dans la sauvegarde locale**.

---

## 2. Ce qui existe réellement

### 2.1 Quatre champs, tous dans `save_json`

`src/types/game.ts:507-510` :

| Champ | Rôle réel | Source |
|---|---|---|
| `clanName` | nom affiché | **sauvegarde locale** |
| `clanTag` | étiquette `[NOIR]` | **sauvegarde locale** |
| `clanLevel` | **bonus de puissance** | **sauvegarde locale** |
| `clanContribution` | points d'offrande | **sauvegarde locale** |

### 2.2 Aucune table serveur

J'ai passé toutes les migrations en revue : **aucune occurrence** de `CREATE TABLE` liée à un clan ou une guilde.

**Une seule colonne existe en base :** `heroes.clan_tag` (`supabase/migrations/0003`), exposée publiquement pour le classement d'Arène. C'est une **étiquette d'affichage**, pas une appartenance.

### 2.3 « Rejoindre un clan » ne rejoint personne

`handleSwitchClan` (`src/App.tsx:2047`), en intégralité :

```js
setState((prev) => ({ ...prev, clanName: name, clanTag: tag }));
```

C'est tout. **Aucune écriture serveur, aucune vérification, aucune adhésion.**

Deux joueurs qui « rejoignent » `[NOIR]` Légion du Soleil Noir n'ont **aucun lien entre eux**. Ils ont simplement tapé la même chaîne de caractères dans leur propre sauvegarde.

Les trois « Grands Ordres » de `PRESET_CLANS` (`content.ts:1333`) affichent `members: 28`, `24`, `30` — des **nombres fixes dans le code source**, identiques pour tout le monde. Le joueur qui « rejoint » ne provoque aucune arrivée.

### 2.4 Rôles : inexistants

Aucun chef, aucun officier, aucun membre. Le mot `role` n'apparaît que pour la modération (`admin` / `moderator`), sans rapport.

### 2.5 Le chat, lui, est réel

C'est le **seul** élément collectif qui fonctionne vraiment :

| Élément | État |
|---|---|
| Table `chat_messages` | ✅ existe (7 colonnes) |
| Envoi | ✅ `postCloudChatMessage` |
| Temps réel | ✅ abonnement `INSERT` |
| Lecture | ✅ `fetchCloudChatMessages` |
| Messages en base | **0** — jamais utilisé en conditions réelles |

**Limites :** le canal « Clan » n'est **pas filtré par clan**. Un message étiqueté `Clan` est visible par tous, quel que soit le clan du joueur — parce qu'aucun clan n'existe pour filtrer.

### 2.6 Pas de plafond sur l'offrande

`handleDonateClan` accepte 300 argent sans limite de fréquence. Un joueur peut enchaîner les offrandes tant qu'il a de l'argent.

---

## 3. ⚠️ La découverte grave : le bonus de clan est falsifiable et sans plafond

### Le mécanisme

`src/engine/statsAndCombat.ts:230` :

```js
const clanPct = state.clanName ? 4 + state.clanLevel * 2 : 0;
```

Puis `clanPct` est ajouté à **trois** multiplicateurs (`:237`, `:243`, `:245`) :

- **Force/Attaque**
- **PV**
- **Armure**

`clanLevel` est lui-même **calculé depuis la contribution locale** (`App.tsx:2035`) :

```js
const nextLvl = 1 + Math.floor(nextContrib / 300);
```

### Ce que ça donne

| Contribution déclarée | Niveau | Bonus Force / PV / Armure |
|---|---|---|
| 100 *(départ)* | 1 | **+6 %** |
| 600 | 3 | **+10 %** |
| 30 000 | 101 | **+206 %** |
| **300 000** | **1 001** | **+2 006 %** |

### Pourquoi c'est exploitable dès aujourd'hui

1. `save_json` est **modifiable par son propriétaire** — c'est la faille **F1**, documentée, non corrigée. La politique RLS `Mise a jour de son propre heros` autorise `auth.uid() = user_id` sans aucune restriction de contenu (vérifié en base).
2. Le joueur écrit `clanContribution: 300000` dans sa sauvegarde.
3. `clanLevel` repasse à 1001 au prochain calcul.
4. Il combat avec **+2 006 %** de Force, PV et Armure.

**Aucune limite serveur, aucun plafond, aucune vérification.**

### Ce que ça implique pour A2

Un Boss de guilde dont les dégâts seraient calculés côté serveur **à partir de ces statistiques** hériterait de la faille : un joueur gonflé infligerait des dégâts absurdes au Boss, et toucherait des récompenses collectives calculées sur ces dégâts.

**C'est exactement ce qu'interdit le critère final du lot :**

> « Aucune récompense collective ne doit être distribuée sur la seule base d'une donnée locale non vérifiée. »

Le bonus de clan **est** une donnée locale non vérifiée, et il est **au cœur du calcul de dégâts**.

---

## 4. Ce que A2 doit construire (et que rien ne prépare)

| Élément demandé par A2 | Existe ? |
|---|---|
| Table des guildes | ❌ |
| Table des membres | ❌ |
| Rôles (chef / officier / membre) | ❌ |
| Boss actif partagé | ❌ |
| État de progression collectif | ❌ |
| Historique des attaques | ❌ |
| Dégâts attribués par joueur | ❌ |
| Historique des réclamations | ❌ |

**Tout est à créer.** A2 n'est pas une extension d'un système existant : c'est une fondation neuve.

---

## 5. Trois décisions à prendre avant A2-02

### Décision 1 — Le bonus de clan : plafonné, neutralisé, ou laissé tel quel ?

C'est **la** question bloquante. Trois issues :

| | Option | Effet | Risque |
|---|---|---|---|
| **A** | **Plafonner** le bonus (ex. niveau 10 max → +24 %) | Ferme l'exploit | Un joueur gonflé perd son bonus excessif — **baisse de puissance ressentie** |
| **B** | **Neutraliser** pour le Boss de guilde : dégâts calculés sans `clanPct` | Ferme l'exploit **sur le Boss seulement** | Incohérence : le joueur frappe fort en campagne, normal au Boss |
| **C** | Laisser tel quel, accepter l'exploit | Aucun travail | ❌ **réciproquement incompatible** avec le critère final |

**Je recommande A**, avec un plafond choisi par toi. C'est la seule qui respecte le critère final, et la seule qui protège aussi les combats existants.

Mais **A touche une statistique de combat** — ce que le lot interdit sans « nécessité démontrée ». La nécessité est ici démontrée : sans plafond, aucune récompense collective n'est fiable.

### Décision 2 — Le vrai clan remplace-t-il le faux, ou coexiste-t-il ?

Aujourd'hui, `clanName` / `clanTag` sont locaux et libres. Un vrai système de guilde les remplacera.

| | Option | Effet |
|---|---|---|
| **A** | **Remplacer** : l'appartenance vient de la base, plus de la sauvegarde | Le clan devient réel, mais **les joueurs perdent leur clan actuel** |
| **B** | Coexister : le local reste un affichage, le serveur fait autorité pour le Boss | Migration douce, mais **deux sources de vérité** |

**Je recommande A**, avec une reprise : au premier chargement, le clan local est proposé comme nom de guilde à créer ou à rejoindre s'il existe.

### Décision 3 — Le périmètre de A2-01 s'arrête-t-il là ?

Tu as demandé un audit. **Il est fait, et il révèle plus que prévu.** La suite (A2-02 : architecture fonctionnelle) demande de choisir des **règles de jeu** : PV du Boss, tentatives, durée, récompenses.

Or tu as écrit : *« Aucune règle économique ou récompense ne sera inventée avant validation. »*

**Je m'arrête donc ici.** A2-02 exige tes arbitrages, pas mon imagination.

---

## 6. Points à trancher pour A2-02

Ces choix sont **tous** des décisions de conception, pas des constats techniques :

| # | Question | Mon avis |
|---|---|---|
| 1 | **PV du Boss** — proportionnels au nombre de membres, ou fixes ? | Proportionnels, sinon un Boss calé sur 1 joueur tombe en 1 attaque à 20 |
| 2 | **Tentatives par joueur** — 3 / 5 / illimitées ? | **3 par jour**, comme les quêtes journalières déjà en place |
| 3 | **Durée d'un affrontement** — 24 h / 48 h / 7 jours ? | **48 h**, assez pour que tous les fuseaux participent |
| 4 | **Accès** — guilde obligatoire ? niveau minimum ? | Guilde obligatoire, niveau 5 minimum : évite les guildes jetables |
| 5 | **Renouvellement** — automatique ou manuel par le chef ? | Automatique, mais annoncé aux membres |
| 6 | **Récompenses** — proportionnelles aux dégâts, ou paliers ? | **Paliers** : la proportion pure récompense le plus fort, pas le collectif |
| 7 | **Création de guilde** — coût ? | Un coût, sinon 10 000 guildes d'un seul joueur |
| 8 | **Taille maximale** | 30 membres : cohérent avec les chiffres affichés |

---

## 7. Ce que je peux faire sans nouvelle décision

Deux choses sont **prêtes à être écrites** et ne dépendent d'aucun arbitrage :

1. **Le modèle de données** (A2-03) — tables, clés, index, RLS. Les noms et contraintes découlent des faits, pas des règles de jeu.
2. **Le plafond du bonus de clan** (Décision 1, option A) — si tu la valides.

Une chose **peut être testée immédiatement** : prouver l'exploit en conditions réelles, comme pour L1/L3/L4. Je peux le faire sur ton compte de test, en transaction annulée.

---

## 8. État du dépôt

| | |
|---|---|
| Branche | `cf3b28e`, arbre propre |
| Fichiers modifiés par cet audit | **aucun** |
| `main` | `7173923` — intacte |
| Production | `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n` — inchangée |
| Chantier sécurité L6 / L2 | en attente |

**Aucune ligne de code écrite, aucune migration, aucun commit.**
