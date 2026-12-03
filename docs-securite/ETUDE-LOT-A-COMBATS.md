# Étude — LOT A : réorganisation des combats

**Date :** 2026-11-29
**Nature :** analyse seule. **Aucune ligne de code modifiée, aucun fichier touché, aucun déploiement.**
**Branche :** `arena/562dc403-s-gravare` · HEAD `dbf2e5c`

---

## 1. Verdict en une phrase

Le lot est réalisable, mais **deux de ses exigences ne correspondent pas au code** : la page Combats promet cinq destinations alors que le jeu n'en possède que **deux**, et **retirer le Trône d'Obsidienne supprimerait un point de gain** que tu as toi-même classé comme devant rester fonctionnel.

---

## 2. Le vrai écart : 5 activités demandées, 2 mécaniques existantes

Le cahier des charges décrit cinq entrées. Voici ce qui existe réellement :

| # | Entrée demandée | Réalité dans le code | Écart |
|---|---|---|---|
| 1 | Campagne / Histoire | ✅ `CampaignView.tsx` — 226 lignes, complète | **rien à faire** |
| 2 | Arène | ⚠️ `ArenaView.tsx` — 403 lignes | **restructurer** |
| 3 | Fosse sans fin | ⚠️ cachée dans `ColiseumView.tsx` (144 lignes, partagée avec le Boss mondial) | **séparer** |
| 4 | **Boss de guilde** | ❌ **n'existe pas** | **créer de zéro** |
| 5 | Boss mondial | ⚠️ même fichier que la Fosse | **séparer** |

**Conséquence directe :** sur cinq entrées, **une seule est prête**. Deux doivent être séparées d'un fichier commun, et une n'a aucun support — ni composant, ni données, ni état, ni serveur.

Une page centrale qui affiche cinq cartes dont une mène à un écran vide, c'est un lot livré incomplet. Je préfère te le dire maintenant.

---

## 3. ⚠️ Le point le plus sérieux : retirer le Trône ne supprime pas son gain

### Ce que le Trône fait aujourd'hui, réellement

J'ai lu `handleClaimThroneRubies` (`src/App.tsx:485`) et la boucle de production (`src/App.tsx:227`) :

| Élément | Valeur réelle |
|---|---|
| Production pour le roi | **+0,5 rubis / 5 s**, plafond **200 rubis accumulés** |
| Conversion | **+2 honneur par rubis** au retrait |
| Bonus de puissance | **+10 % Force / PV** tant qu'on occupe le Trône |
| Destination | `handleClaimThroneRubies` → **12ᵉ point de gain (R5 dans notre nomenclature)** |

Ce n'est **pas** un événement abandonné. C'est une **source de revenus active**, déclenchée toutes les 5 secondes, et le badge clignote dans la barre de statut dès 5 rubis accumulés.

### Pourquoi cela heurte tes propres consignes

Tu as posé comme exigence permanente :

> « Les 12 points de gain et 19 points de dépense doivent rester fonctionnels et ne doivent pas disparaître silencieusement. »

Le Trône **est** l'un de ces 12 points. Le retirer de la navigation, c'est retirer R5 de la carte des gains raccordés — le jour même où on s'apprête à le raccorder au serveur.

Et ce n'est pas un cas théorique : un joueur qui occupe le Trône avec 200 rubis accumulés **perd 200 rubis et 400 honneur** s'il ne trouve plus le bouton de retrait.

### Trois options, à trancher par toi

| Option | Effet | Mon avis |
|---|---|---|
| **A. Garder le Trône dans l'Arène** | Une sous-section de plus dans l'Arène. Rien ne disparaît. | ✅ **recommandé** |
| **B. Retirer l'interface, garder le crédit** | Le joueur n'a plus de bouton de retrait → **il perd le solde accumulé**. | ❌ à éviter |
| **C. Retirer complètement, convertir** | Verser automatiquement le solde accumulé, puis supprimer la production. | acceptable, mais c'est un **lot économique**, pas un lot de navigation |

**Option C est un changement d'économie.** Elle demande un ajustement de `save_json`, donc une migration, donc sortir du hors-périmètre du LOT A (« ne doit pas modifier les ressources ou les monnaies »).

### Même raisonnement pour la Vengeance

`handleRevengeLog` (`src/App.tsx:390`) fonctionne : coût 4 énergie, **butin ×1,5**, basé sur `defenseLogs` réels quand d'autres joueurs t'attaquent. Ce n'est pas un vestige.

La **supprimer de l'interface est sans danger** — pas de solde accumulé, pas de ressource bloquée. Elle est aussi redondante avec les duels PvP, ce qui est un bon argument. **Celle-là, je suis d'accord pour la retirer.**

La différence avec le Trône : **la Vengeance n'a pas de réserve en attente. Le Trône en a une.**

---

## 4. Le test « la Fosse conserve son étage maximal » ne peut pas passer

`state.pitFloor` est un compteur d'étages. **Il n'existe aucun plafond** dans le code — la Fosse est infinie par construction, la difficulté monte en ×1,22 par étage.

Ce que le test peut vouloir dire, et ce que chacun donne :

| Interprétation | Ce qu'on vérifie | Faisable |
|---|---|---|
| L'étage atteint est conservé | `pitFloor` identique avant/après navigation | ✅ |
| Il existe un étage maximum | **aucun n'existe** | ❌ |

Je propose la première. Sinon le test échouera par construction, pas par défaut.

---

## 5. L'Arène : le « PvP » n'en est pas vraiment

`ArenaView.tsx:42` construit les adversaires ainsi :

```
const generated = generateArenaRivals(...)   ← générés localement
if (onlinePlayers.length > 0) return [...onlinePlayers.slice(0, 2), generated[1]]
```

**Un maximum de 2 adversaires sur 3 sont de vrais joueurs**, et uniquement s'ils sont connectés à Supabase. Le combat lui-même est toujours **simulé localement** — l'adversaire est un instantané de sauvegarde, pas un joueur qui joue.

Séparer « adversaires du jeu » et « PvP » dans l'interface est donc **utile et honnête**, à une condition : **ne pas laisser croire que le PvP est synchrone**. Je propose de nommer les deux sections :

- **Duels d'entraînement** — adversaires générés
- **Challenges de royaume** — instantanés de joueurs réels

---

## 6. Boss de guilde : rien à préparer, tout à construire

Recherche exhaustive dans `src/` :

| Mot-clé | Occurrences |
|---|---|
| `guilde`, `Guild` | **0** |
| `donjon` | **0** |
| `alliance`, `Alliance` | **1** (nom d'objet légendaire, sans rapport) |

Il n'existe **aucune notion de guilde dans le code**. Pas de table, pas de modèle, pas de rattachement de joueur.

Le cahier des charges demande de « préparer la future fusion des anciens donjons et des bêtes spéciales ». **Ces anciens donjons n'existent pas non plus** — la seule mention est le titre `ColiseumView.tsx:101`, qui est le nom d'affichage de la Fosse.

**Ta propre consigne protège ce cas :**

> « Ne pas simuler un combat collectif fonctionnel tant que son moteur n'existe pas. »

Donc la carte ouvrira sur un **écran de préparation honnête** — pas un faux bouton d'attaque. C'est faisable en un lot, mais c'est du **contenu neuf**, pas de la réorganisation.

---

## 7. Ce qui est déjà conforme (bonne nouvelle)

Sur la liste des éléments à retirer de la navigation, **la majorité est déjà absente** :

| Élément à retirer | État réel |
|---|---|
| Vengeance | ⚠️ existe (onglet Arène) |
| Trône d'Obsidienne | ⚠️ existe (onglet Arène) |
| Sièges de forteresses indépendants | ✅ pas une activité — c'est un bouton **dans** la Citadelle |
| Donjons indépendants | ✅ **n'existe pas** |
| Bêtes spéciales indépendantes | ✅ **n'existe pas** |
| Mini-événements autonomes | ✅ **n'existe pas** |
| Entrées coopération / alliance | ✅ **n'existe pas** |

**La navigation actuelle compte déjà 8 onglets** (5 principaux + 3 secondaires). Il n'y a pas de « pages inutiles » à retirer — juste deux sous-onglets d'Arène et une réorganisation.

---

## 8. Deux références du cahier des charges introuvables

| Mention | Recherche | Résultat |
|---|---|---|
| « plafond de 500 000 BR » | `500000`, `BR`, `Bravoure` dans tout `src/` | **aucune occurrence.** La notion de BR n'existe pas dans ce jeu |
| « progression XP » à ne pas toucher | confirmé, `engine/progression.ts` (140 lignes) | ✅ **hors de portée sans risque** |

Je ne peux pas garantir de « ne pas modifier le plafond BR » pour la simple raison qu'il n'y a rien à modifier. Peut-être s'agit-il d'un autre projet, ou d'un ancien nom pour l'honneur ? À clarifier, mais **cela ne bloque pas le lot**.

---

## 9. Découpage que je recommande

Le lot tel que rédigé mélange **réorganisation** (sans risque) et **création de contenu** (avec risque). Je propose de le scinder :

### **A1 — Réorganisation seule** *(recommandé en premier)*
- Page centrale « Combats » à **4 entrées réelles** : Campagne, Arène, Fosse, Boss mondial
- Retrait de la **Vengeance** (sans réserve en attente)
- Séparation Fosse / Boss mondial — **leurs états ne bougent pas**
- Arène scindée en deux sections nommées honnêtement
- **Le Trône reste** (option A) sauf décision contraire de ta part
- Zéro modification d'économie, de XP, de récompense

**Risque : faible.** Tout est du déplacement d'écrans existants.

### **A2 — Boss de guilde (écran de préparation)**
- Nouvelle entrée, écran honnête, aucun faux combat
- Aucune table, aucune migration

**Risque : faible**, mais c'est du **contenu neuf**.

### **A3 — Décision sur le Trône**
- Soit intégration dans l'Arène (A1 la couvre déjà)
- Soit conversion du solde accumulé — **lot économique séparé**, avec migration

---

## 10. Fichiers réellement concernés par A1

| Fichier | Lignes | Nature de la modification |
|---|---|---|
| `src/types/game.ts` | 512 | `NavTab` : retirer `'coliseum'`, ajouter `'combats'` |
| `src/App.tsx` | **2 374** | câblage de l'onglet + routage des 4 vues |
| `src/components/TopStatusBar.tsx` | ~900 | entrées de navigation principale |
| `src/components/SanctuaryHub.tsx` | 181 | 2 liens directs à recâbler |
| `src/components/ArenaView.tsx` | 403 | retrait de l'onglet Vengeance |
| `src/components/ColiseumView.tsx` | 144 | **scindé en deux** |
| `src/components/CombatHub.tsx` | — | **nouveau**, ~250 lignes |
| `src/components/PitView.tsx` | — | **nouveau**, extrait de Coliseum |
| `src/components/WorldBossView.tsx` | — | **nouveau**, extrait de Coliseum |

Les quatre fichiers listés dans ton cahier des charges mais **non concernés** : `CampaignView.tsx` (aucune modification), `CitadelView.tsx`, `ClanTavernView.tsx` (aucune modification), `content.ts`, `progression.ts`, `statsAndCombat.ts` (aucune modification).

**C'est la bonne nouvelle du lot :** aucune règle de combat, aucun calcul, aucune sauvegarde n'a besoin d'être touché. Tout est de la navigation.

---

## 11. Compatibilité des sauvegardes : assurée

Les champs `throneStoredRubies`, `pitFloor`, `worldBossHp`, `defenseLogs` restent dans `GameSaveState` et sont déjà relus avec repli (`|| 0`, `|| []`). Retirer un écran ne touche pas la sauvegarde.

**Aucune migration. Aucun accès Supabase modifié. `save_json` intact.**

---

## 12. Ce que j'attends avant de coder

Quatre décisions. Les trois premières bloquent A1.

**1. Le Trône d'Obsidienne — laquelle des trois options ?**
　A) il reste dans l'Arène ・ B) on retire l'interface et on perd le solde ・ C) on convertit le solde (lot économique séparé)

**2. A1 avec 4 entrées, puis A2 avec le Boss de guilde — ou tout en un seul lot ?**
　Je recommande **4 entrées d'abord**, pour livrer quelque chose de complet et testable rapidement.

**3. La Fosse : je vérifie « l'étage conservé » (pas de plafond) ?**
　Sinon ce test sera rouge par construction.

**4. Le « plafond 500 000 BR » — tu le confirmes comme n'existant pas dans ce jeu ?**
　Ce n'est pas bloquant, mais je préfère lever l'ambiguïté.

---

## 13. État du chantier sécurité

**En pause, comme demandé.** Rien n'a été perdu :

| Lot | État |
|---|---|
| L1 vente · L3 quêtes · L4 moral · L0 rattrapage | ✅ livrés |
| **L6 gemmes/fragments** | en attente |
| **L2 réserves** | en attente, après les dépenses |
| Gains raccordés | **4 / 12** |
| Dépenses raccordées | **0 / 19** |

**Aucun déploiement.** Production toujours sur `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n`.
