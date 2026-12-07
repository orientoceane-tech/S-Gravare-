# Point de contrôle — LOT A1 (réorganisation des combats)

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare`
**Commits :** `27061c1` · `65ba1c0` · `5b5d81b` · `e1ef399`
**Statut :** livré sur la branche · **non déployé** · production toujours `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n`

---

## 1. Ce qui a été livré

Une page centrale **Combats** avec **quatre activités réelles**, et une navigation réduite.

| Étape | Commit | Contenu |
|---|---|---|
| 01 | `27061c1` | Page centrale, `NavTab`, navigation 3/6 |
| 02 | `65ba1c0` | Arène : PvE / PvP séparés, honnêtement nommés |
| 03 | `5b5d81b` | Fosse et Boss mondial scindés, `ColiseumView` supprimé |
| 04 | `e1ef399` | Vengeance retirée, Trône intact |

### Navigation

| Avant | Après |
|---|---|
| **5 entrées** principales<br>Sanctuaire · Chroniques · Arène · Titans · Héros | **3 entrées**<br>Sanctuaire · **Combats** · Héros |
| **9 onglets** sur ordinateur | **6 onglets** |

Campagne, Arène, Fosse et Boss mondial restent des **destinations à part entière**. Elles quittent la barre, mais gardent leur identifiant — le bouton « Continuer l'Histoire » du Sanctuaire continue d'ouvrir directement la Campagne, sans clic supplémentaire.

---

## 2. Deux corrections que le lot a rendues nécessaires

### 2.1 — Le badge du Trône serait devenu invisible

En retirant l'Arène de la barre, la pastille du **Tribut du Trône** — posée sur l'onglet `arena` — ne se serait **jamais affichée**. Un joueur occupant le Trône aurait accumulé des rubis (plafond 200) et jusqu'à 400 honneur **sans aucun rappel visuel**.

**Correction :** l'alerte est remontée sur l'onglet `combats`, seul chemin encore visible. **Le Trône lui-même n'a pas été modifié.**

### 2.2 — « Joueur En Ligne » était trompeur

L'ancienne étiquette affichait `🌐 Joueur En Ligne` pour un adversaire qui n'était qu'un **instantané de sauvegarde**. C'est exactement le mensonge que ta consigne demandait d'éliminer.

**Correction :** remplacée par `🌐 Joueur du royaume`, et la section porte la mention explicite :

> ⚠️ **Combat asynchrone** : vous affrontez la sauvegarde d'un joueur, pas sa présence en direct.

---

## 3. Fichiers

### Créés

| Fichier | Rôle |
|---|---|
| `src/components/CombatHub.tsx` | page centrale, 4 cartes, lecture seule |
| `src/components/PitView.tsx` | la Fosse, extraite du Colisée |
| `src/components/WorldBossView.tsx` | le Boss mondial, extrait du Colisée |

### Modifiés

| Fichier | Nature |
|---|---|
| `src/types/game.ts` | `NavTab` : `+combats +pit +worldboss −coliseum` |
| `src/App.tsx` | routage seul |
| `src/components/TopStatusBar.tsx` | nav 3/6, badge, libellés de destination |
| `src/components/SanctuaryHub.tsx` | 1 lien recâblé |
| `src/components/ArenaView.tsx` | sections PvE/PvP, `RivalCard`, retrait Vengeance |

### Supprimé

`src/components/ColiseumView.tsx` — remplacé par les deux vues dédiées.

### Intacts — vérifié par diff

`engine/statsAndCombat.ts` (dont `thronePct:222`) · `engine/progression.ts` · `data/content.ts` · `CampaignView.tsx` · `CitadelView.tsx` · `ClanTavernView.tsx` · **toutes les migrations** · zones L1/L3/L4 de `App.tsx`.

---

## 4. Tests : 26 vérifications, 26 réussies

### Page centrale (étape 01)

| Test | Résultat |
|---|---|
| Exactement **4 cartes** | ✅ |
| Campagne · Arène · Fosse · Boss mondial présentes | ✅ |
| Chaque carte porte la bonne destination | ✅ |
| Aucune formulation « en direct » | ✅ |
| Barre : **3 entrées** (`sanctuary, combats, hero`) | ✅ |
| Barre ordinateur : **6 entrées** | ✅ |
| `coliseum` absent de `src/` | ✅ |
| Campagne et Arène hors barre | ✅ |
| Barre de contexte affiche « Combats » | ✅ |

### Arène (étape 02)

| Test | Résultat |
|---|---|
| Section **Duels d'entraînement** présente | ✅ |
| Section **Challenges de royaume** présente | ✅ |
| Mention « Combat asynchrone » | ✅ |
| Dit « sauvegarde d'un joueur » | ✅ |
| **Plus de « Joueur En Ligne »** | ✅ |
| Série / total victoires conservés | ✅ |
| Bouton « Nouveaux Rivaux » | ✅ |
| Bouton « Attaquer », coût 4 énergie | ✅ |
| Section vide gérée par un message | ✅ |

### Fosse / Boss mondial (étape 03)

Testé sur un état **volontairement éloigné** des valeurs par défaut : étage 17, PV 4321/9000, dégâts 7654.

| Test | Résultat |
|---|---|
| Étages conservés (17) | ✅ |
| Seuil de puissance recalculé à l'identique | ✅ |
| Argent `180+17×95 = 1795` | ✅ |
| Éclats `10+17×4 = 78` | ✅ |
| Rubis `8+17×2 = 42` | ✅ |
| Fosse sans Boss mondial | ✅ |
| PV `4321 / 9000 (48%)` | ✅ |
| Dégâts cumulés `7654` | ✅ |
| Boss sans Fosse | ✅ |

### Vengeance et Trône (étape 04)

| Test | Résultat |
|---|---|
| Onglet Vengeance absent | ✅ |
| **Mécanique conservée** : `handleRevengeLog`, `mode:'revenge'`, `revenged` | ✅ |
| Badge : état neutre → **0** pastille | ✅ |
| Badge : attaque non vengée seule → **0** pastille | ✅ |
| Badge : tribut 12 rubis → **1** pastille | ✅ |
| Badge : tribut 4 → **0** pastille (seuil 5) | ✅ |
| Badge : énergie 10 → **1** pastille | ✅ |
| **Trône intact : 7/7** — sous-onglet, +10 % Force/PV, Récolter Tribut, Usurper le Trône, 2 handlers, bannière | ✅ |

### Transversal

| Test | Résultat |
|---|---|
| `tsc` sans erreur | ✅ |
| `npm run build` | ✅ |
| Bundle contient `claim_moral_reward`, `claim_quest_reward`, `sell_items`, `claim_initial_crystals`, `reconcile` | ✅ |
| Bundle contient les nouvelles vues | ✅ |
| **Aucune ligne L1/L3/L4 touchée** (diff) | ✅ |
| **Aucune migration modifiée** | ✅ |

`0 échec.`

---

## 5. Compatibilité des sauvegardes

**Aucune version de schéma modifiée. Aucune migration.**

Les champs lus par A1 (`pitFloor`, `worldBossHp`, `worldBossMaxHp`, `worldBossTotalDmgDealt`, `clearedStages`, `honor`, `throneStoredRubies`, `defenseLogs`) sont **lus, jamais écrits**. Tous les handlers de progression (`handleEnterPitFloor`, `handleAttackWorldBoss`, `handleFightArenaRival`, `handleClaimThroneRubies`) sont inchangés.

Une sauvegarde existante se charge à l'identique.

---

## 6. Ce qui n'a pas été fait — et pourquoi

| Élément | Raison |
|---|---|
| Boss de guilde | Hors A1 (décision 6). Aucun support dans le code : 0 occurrence de `guilde`. |
| Retrait du Trône | Reporté (décision 7). Bonus **+10 % Force/PV** à traiter |
| Modification des récompenses | Interdit. Aucune touchée. |
| `mode: 'revenge'` supprimé | Conservé pour la compatibilité (décision 5). |
| Boss mondial serveur-authoritative | Hors périmètre. Signalé en commentaire dans `WorldBossView`. |

---

## 7. Risques résiduels

| # | Risque | Gravité | État |
|---|---|---|---|
| R1 | Badge du Trône invisible | **fermé** | remonté sur `combats` |
| R2 | Mention « Joueur En Ligne » mensongère | **fermé** | remplacée + mention asynchrone |
| R3 | Code mort `hasBadgeForTab('arena')` | mineur | conservé, commenté |
| R4 | Le Trône reste dans l'Arène | **assumé** | lot séparé, voir §8 |
| R5 | `handleRevengeLog` sans bouton | mineur | conservé volontairement |
| R6 | Boss mondial local à chaque joueur | moyen | hors périmètre, documenté |

---

## 8. Étude à prévoir : retrait du Trône

Le Trône a **trois** effets qui doivent être traités ensemble, pas seulement son accès :

1. **Production** — 0,5 rubis / 5 s, plafond **200**
2. **Conversion** — **2 honneur par rubis** au retrait
3. **Bonus de puissance** — **+10 % Force/PV** (`statsAndCombat.ts:222`), appliqué à **tous** les combats

Retirer son accès sans traiter le point 3 modifierait une statistique de combat pour tout occupant actuel — interdit. Le lot devra donc :

- verser le solde accumulé (rubis + honneur) avant fermeture ;
- décider du sort de `isThroneKing` et de `thronePct` ;
- prévoir une migration de `save_json` pour les occupants.

**C'est un lot économique, avec migration. Il ne peut pas être un lot d'interface.**

---

## 9. Retour arrière

Chaque commit est indépendant :

```bash
git revert e1ef399   # retirer la Vengeance seulement
git revert 19162c4..HEAD --no-commit   # annuler tout A1
```

`5b5d81b` supprime un fichier — `git revert` le restaure intégralement.
**Aucune donnée de joueur n'est en jeu.** Un retour arrière ne coûte rien.

---

## 10. Déploiement : aucune action

Production figée sur `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n` (commit `0201d46`).
Les 4 commits A1 sont sur la branche, en **preview Vercel uniquement**.

⚠️ **Ne jamais pousser sur `main`** : Vercel y est branché en `productionBranch` et déploierait automatiquement.

---

## 11. Où en est le chantier sécurité

| Lot | État |
|---|---|
| L1 · L3 · L4 · L0 | ✅ livrés, non déployés |
| **L6 gemmes/fragments** | ⏸️ en attente |
| **L2 réserves** | ⏸️ en attente, après les dépenses |
| Gains raccordés | **4 / 12** |
| Dépenses raccordées | **0 / 19** |

**A1 n'a touché aucune de ces zones** — vérifié par diff.
