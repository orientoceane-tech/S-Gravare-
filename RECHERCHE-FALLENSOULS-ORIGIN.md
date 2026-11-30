# RECHERCHE — FALLENSOULS / FALLENSOULS: ORIGINS (mobile, 2015)
### Rapport de référence pour S-GRAVARE — « recréer ce jeu, mais différemment »

> ⚠️ Note de méthode : ce rapport décrit un jeu **tiers appartenant à d'autres**. Il sert uniquement de **document de veille** pour comprendre les mécaniques et éviter les erreurs de conception. Conformément à la règle du projet, **aucun nom de jeu, de studio ou de créature tiers n'apparaîtra dans S-GRAVARE** (interface, code, README, fiches). Ce fichier est un document interne de recherche : je peux le supprimer du dépôt si tu préfères qu'il ne reste pas dans le projet.

---

## 1. Fiche d'identité (sources publiques)

| Élément | Information |
|---|---|
| Titre d'origine | FallenSouls (puis renommé *Fallensouls: Origins*) |
| Développeur / éditeur | Teebik Games (aussi listé comme TBG LIMITED) |
| Genre | MMORPG mobile free-to-play, 2D isométrique, fantasy |
| Sortie | Android : **15 février 2015** — iOS : 8 juin 2015 — Windows Phone : 24 décembre 2015 (donc **2015**, pas 2014) |
| Plateformes | Android, iOS, Windows Phone |
| Modèle économique | Freemium avec **VIP 1 à 10+**, diamants, recharge intégrée |
| État actuel | Serveurs très dégradés ; vagues d'avis signalant l'app non fonctionnelle (2021-2022) |

**Points de Story relevés :** un royaume prospère partagé par trois races, envahi par une « armée des ténèbres » menée par un **boss mondial** (un Léviathan dans le jeu d'origine), que les joueurs doivent abattre ensemble.

---

## 2. Les piliers de gameplay (le « squelette » du jeu)

### 2.1 Création de personnage
- **3 races** : humain, orc, mort-vivant.
- **3 classes** : guerrier, gardien, mage (certaines fiches mentionnent aussi ranger/archer).
- Les classes diffèrent par l'apparence, les compétences, les capacités et l'équipement autorisé.

### 2.2 Progression
- Campagne PvE par **scènes/missions** avec des « gardiens de porte » qui donnent les objectifs.
- **Énergie** limitée par run (coût croissant : 5 → 10 → 15 par étape), qui devient le vrai mur de progression après le niveau ~30-35.
- Quête principale affichée en permanence, montée en niveau de plus en plus lente (plusieurs jours par niveau à partir du niveau 30).
- Équipement : achat, amélioration, enchantement, personnalisation (« item customization »), raretés.

### 2.3 Combat
- **Tour par tour**, positionnement en rangs (avant / arrière), compétences spéciales débloquées avec le niveau.
- **Très automatisé** : de nombreux joueurs décrivent des combats « simulés » où l'on ne décide pas réellement — critique récurrente.
- Une compétence spéciale par personnage, déclenchée automatiquement en combat.

### 2.4 Mercenaires
- Recrutement de **mercenaires** et de « créatures mythiques » pour accompagner le héros.
- Rôle : soutien passif en combat, apport de puissance, progression propre.

### 2.5 Château / forteresse (le vrai différenciateur)
- Le joueur possède un **château** qu'il améliore, avec une **armée** à recruter pour défendre son territoire.
- **Raids** : on attaque le château d'autres joueurs pour piller des ressources — et on peut se faire piller.
- C'est la source d'honneur et de ressources, et la principale source de frustration (pertes massives d'honneur en une attaque).

### 2.6 Modes PvP et social
- **Arène PvP** avec classements (adversaires pouvant venir d'autres serveurs).
- **Donjons** en équipe avec boss et butin.
- **Guildes** (obligatoires pour progresser réellement).
- **Boss mondial** commun à tous les joueurs.
- **Hôtel des ventes** : commerce entre joueurs de tout ce qui est trouvé en jeu.
- **Guilde + guerres de serveurs**, événements PvP permanents.
- Nouveaux serveurs ouverts très souvent, puis **fusion de serveurs** (nouveaux joueurs écrasés par les anciens).

### 2.7 Monétisation
- **VIP par paliers** (jusqu'à VIP8-10) : plus on recharge, plus on obtient d'avantages (tentatives de boss supplémentaires, bonus de stats, files d'attente…).
- **Diamants** = monnaie premium ; énergie, tentatives de donjon, coffres, accélérations.
- « Goddess Blessing », packs, événements payants.

---

## 3. Ce qui a fait son succès
1. **Lisibilité mobile** : interface simple, une main, tap pour avancer.
2. **Boucle quotidienne claire** : énergie → campagne → équipement → arène → guilde.
3. **Le château** : sentiment de possession et de stratégie, très rare sur mobile à l'époque.
4. **Boss mondial** : événement collectif qui crée du rendez-vous.
5. **Progression visible et rapide au début** (dopamine des 20 premiers niveaux).
6. **Identité visuelle forte** (2D isométrique, ambiance sombre).

## 4. Ce qui l'a fait couler (à NE PAS reproduire)
| Défaut documenté | Conséquence | Contre-mesure pour S-GRAVARE |
|---|---|---|
| Combat trop automatique | Le joueur ne décide rien, sensation de « regarder un film » | Combat **déjà interactif** chez nous (choix des cibles, ordre des compétences) ; les ultimes mythiques doivent rester **déclenchées par le joueur** |
| Mur d'énergie payant | Blocage après le niveau ~30-35 | Énergie généreuse, régénération hors ligne, pas de vente obligatoire |
| VIP qui achète la puissance | Sentiment de « pay-to-win » | Boutique **cosmétique + confort**, jamais de stats exclusives ; VIP → statut honorifique |
| Raids de château punitifs | Perte de centaines de milliers d'honneur sans recours | Raids **plafonnés**, bouclier de protection, pertes limitées, défense active |
| Nouveaux serveurs + fusions | Les vétérans écrasent les débutants | **Serveur unique** avec progression par paliers et ligues |
| Leveling qui s'effondre après 30 | Abandon massif | Courbe de niveaux régulière, plusieurs sources d'XP (campagne, arène, donjons, guilde) |
| Support client muet / bugs | Réputation détruite | Journal des actions, sauvegarde en ligne fiable (déjà en place) |
| Équipement/objets opaques | Frustration | Fiches claires, statistiques affichées, comparaison avant achat |
| Contenu non renouvelé | Jeu « mort » | Saisons, boss mondiaux rotatifs, événements |

---

## 5. Tableau de correspondance : ce que S-GRAVARE a déjà, ce qui manque

| Système d'origine | Équivalent S-GRAVARE | État |
|---|---|---|
| 3 races + 3 classes | **Humain / Démon / Triad** + Exécuteur / Rempart / Oracle | ✅ fait |
| Campagne par scènes | Mode Histoire (Chroniques des Titans) | ✅ fait |
| Combat tour par tour | Combat interactif par rangs | ✅ fait, à enrichir |
| Mercenaires | Pacte des Mercenaires + **catégorie Mythique (verrouillée)** | ✅ fait |
| Équipement / enchantement | Forge du Héros, gemmes, reliques | ✅ fait |
| Château + armée + raids | **Citadelle d'Obsidienne** (bâtiments, récolte, raids) | ✅ fait |
| Arène PvP + classement | Arène + Trône d'Obsidienne | ⚠️ local, à passer en réseau (Jalon 4) |
| Donjons en équipe | — | ❌ à concevoir |
| Guildes / clans | Taverne des Clans (chat + quêtes) | ⚠️ partiel |
| Boss mondial commun | Boss Mondial (Malakor) | ⚠️ local, à passer en commun (Jalon 3) |
| Hôtel des ventes | — | ❌ à concevoir |
| Boutique / diamants | Rubis + boutique d'équipement | ⚠️ à réorganiser |
| VIP | — | ❌ volontairement absent (voir §4) |

---

## 6. Recommandations pour « recréer ce jeu, mais différemment »

**Le principe directeur :** garder l'**architecture de boucle** qui fonctionnait (campagne → puissance → château → PvP → événement collectif) et remplacer tout ce qui frustrait le joueur par du **choix** et de la **transparence**.

1. **Le combat reste le cœur du jeu, pas un film.** Spécialité de S-GRAVARE : les ultimes (héros **et** mythiques) sont déclenchées par le joueur au bon moment. C'est notre avantage n°1 sur l'original.
2. **Pas de VIP, pas de puissance payante.** Les diamants achètent de l'apparence, du confort et des emplacements — jamais de statistiques.
3. **Énergie au service du rythme, pas du blocage.** Régénération hors ligne généreuse, et l'énergie ne bloque jamais l'histoire principale.
4. **Le château doit être un plaisir, pas une punition.** Pertes de raid plafonnées, bouclier, défense récompensée.
5. **Un seul monde, des ligues.** Fini les fusions de serveurs qui écrasent les nouveaux.
6. **Le boss mondial comme rendez-vous social** (déjà dans notre plan, Jalon 3) avec classement de dégâts et récompenses collectives.
7. **La guilde comme accélérateur, jamais comme obligation.**
8. **Transparence totale** : chaque statistique, chaque coût, chaque taux affiché.

---

## 7. Ce que je propose comme suite

**Option A — le rapport de conception (recommandé).** Transformer ce document en *Game Design Document* S-GRAVARE : boucle quotidienne, courbe de niveaux, économie (or / rubis / éclats / énergie), et architecture des systèmes manquants (donjons, hôtel des ventes, ligues).

**Option B — l'implémentation directe** : donjons en équipe, hôtel des ventes, ligues — sans passer par le document.

**Option C — d'abord tes ajustements mythiques**, puis le rapport. (Ce que tu as annoncé : étude demain, rapport ensuite.)

---

## Sources consultées
- gamepressure.com — fiche FallenSouls (dates de sortie, races/classes, mécaniques, modes) : https://www.gamepressure.com/games/fallensouls/zd4a26
- Google Play / APKPure / APKFab — description officielle *Fallensouls: Origins* (arène PvP, donjons, boss mondial, guildes, mercenaires, château, armée)
- Avis Google Play agrégés (similarplay.com, appgrooves.com) — critiques sur VIP, pay-to-win, raids de château, murs de niveau
- Test de blog 2016 (androidmmorpggames.blogspot.com) — boucle de jeu, combat simulé, navigation par scènes
