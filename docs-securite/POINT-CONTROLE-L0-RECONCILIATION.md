# Point de contrôle — Rattrapage du portefeuille (V3 / L0)

**Date :** 2026-11-29
**Version :** V3 / lot L0 — préalable à L5
**Statut :** appliqué en base · **non déployé**

---

## 1. Le problème, en une ligne

Le serveur croyait que tu avais **5 524** d'argent. Ta partie en avait **7 809**. Le prochain gain raccordé serait parti du mauvais chiffre.

---

## 2. Ce que j'ai trouvé en creusant

| Source | Argent | Diamants | Éclats | Honneur |
|---|---|---|---|---|
| Serveur (`player_resources`) | 5 524 | 128 | 111 | 148 |
| Ta partie (`save_json`) | **7 809** | **201** | 107 | 148 |

Horodatage serveur : **07:32:55**. Sauvegarde du héros : **08:21:41**.

**Un seul héros en base.** J'ai vérifié avant d'agir : ton compte de test est le seul concerné. Aucun autre joueur ne peut être affecté.

**Diagnostic confirmé.** `claim_initial_resources` reprend le stock une seule fois, à la création. Depuis, tes gains sont ajoutés localement et **jamais transmis** — comportement attendu tant que les gains ne passent pas par le serveur. Le serveur n'a aucune raison de bouger, il n'est pas au courant.

---

## 3. Ce que fait la réconciliation

`reconcile_resource_wallet()`, appelée **une fois**, aligne le serveur sur la sauvegarde, ressource par ressource.

**Cinq garde-fous :**

| # | Garantie |
|---|---|
| 1 | **Vers le haut uniquement.** Une valeur serveur supérieure n'est jamais abaissée. |
| 2 | **Une seule fois par compte**, via `claim_ledger`. |
| 3 | **Plafonnée** par les limites d'amorçage déjà en production. |
| 4 | **Tracée** : un snapshot d'archive est créé avant modification. |
| 5 | **Hors de portée du client** (voir §5). |

---

## 4. Résultat sur ton compte

| Ressource | Avant (serveur) | Après | |
|---|---|---|---|
| Argent | 5 524 | **7 809** | ✅ rattrapé |
| Diamants | 128 | **201** | ✅ rattrapé |
| Éclats | 111 | **111** | inchangé — la valeur serveur était la plus haute |
| Honneur | 148 | **148** | inchangé |

Les Éclats sont le cas intéressant : ta partie en a **107**, le serveur **111**. La règle « jamais vers le bas » a conservé **111**. Tu n'as rien perdu — c'est même le contraire.

**Ton portefeuille serveur est désormais cohérent avec ta partie.** Aucune ressource n'a été perdue, à aucun moment.

---

## 5. ⚠️ Un défaut que j'ai commis et corrigé dans le même lot

Je dois te le dire franchement.

**Ma première version accordait l'exécution de la réconciliation à tous les joueurs connectés.** C'était une faille grave :

> Un joueur dépense 5 000 argent (le serveur descend à 2 809). Sa sauvegarde, elle, écrit la dépense trop tard. Il relance la réconciliation → le serveur remonte à 7 809. **Il vient de dupliquer 5 000 argent.** Répétable autant de fois qu'il veut.

En vérifiant les droits, je l'ai vue. **Correction immédiate** : la fonction est maintenant refusée à `anon` **et** à `authenticated`. Seul `service_role` l'obtient — donc **personne côté navigateur**.

Vérifié : un joueur connecté reçoit `42501 permission denied for function`.

**Pourquoi c'est sûr maintenant :** la réconciliation est un outil d'administrateur, pas un bouton de jeu. Elle s'exécute une fois, depuis la console, et se verrouille elle-même ensuite.

---

## 6. Tests : 6 réussis, 0 échoué

| Test | Résultat |
|---|---|
| `anon` ne peut pas exécuter | `anon_can = false` ✅ |
| `authenticated` ne peut pas exécuter | **`42501`** ✅ |
| `service_role` peut exécuter | `service_can = true` ✅ |
| Réconciliation réelle | 5524→7809, 128→201, Éclats **inchangés** ✅ |
| Second appel | `already: true`, registre à **1 seule marque** ✅ |
| `save_json` truqué à **99 999 999 999** | plafonné à **2 000 000 / 100 000** ✅ |

Le dernier test est celui qui protège l'économie : même avec une sauvegarde falsifiée, l'injection est bornée par les plafonds.

---

## 7. Risques de compatibilité

| # | Risque | Gravité | État |
|---|---|---|---|
| R24 | Le client ne connaît pas cette fonction → aucune régression | nul | — |
| R25 | Si le joueur modifie sa partie **hors ligne** puis rappelle la réconciliation | **fermé** | `42501` |
| R26 | Écart Éclats 107 (partie) vs 111 (serveur) | très faible | serveur plus haut, joueur avantagé |
| R27 | Cet écart signale que le client n'a **pas** transmis une baisse | à traiter | voir §8 |

---

## 8. Ce que ce lot révèle pour la suite

L'écart Éclats (107 côté partie, 111 côté serveur) prouve la même chose que l'argent : **les dépenses ne remontent pas non plus**. Le client écrit sa sauvegarde, le serveur garde son chiffre.

Tant que les **19 dépenses ne sont pas raccordées**, le serveur reconstituera un portefeuille trop haut — ce qui est le sens favorable au joueur, donc sans danger immédiat. Mais dès qu'on raccordera une dépense, la divergence s'inversera.

**C'est précisément pourquoi L2 (réserves) doit venir après les dépenses, pas avant.**

---

## 9. État des sauvegardes

- **1 snapshot d'archive** créé : `v3_l0_reconciliation_wallet`.
- Copies V0 intactes, archives précédentes intactes.
- Aucune ligne supprimée nulle part.

---

## 10. Retour arrière

`0013_down.sql` supprime la fonction et l'entrée de journal. **Les soldes corrigés restent en place** — les remettre à 5 524 appauvrirait le joueur.

Pour restaurer l'état exact d'avant, le snapshot est disponible :

```sql
select save_json from public.save_snapshots
 where reason = 'v3_l0_reconciliation_wallet' and user_id = '<uid>';
```

---

## 11. Déploiement : aucune action

Production inchangée : `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n`.

---

## 12. Où on en est

| Lot | État |
|---|---|
| L1 vente | ✅ |
| L3 quêtes | ✅ |
| L4 choix moral | ✅ |
| **L0 rattrapage** | ✅ **ce lot** |
| L6 gemmes/fragments | à faire |
| L2 réserves | à faire, en dernier |

**Gains raccordés : 4 sur 12.** Dépenses : **0 sur 19.**

Le portefeuille serveur est maintenant fiable comme point de départ. **L5 (récompenses de combat) peut avancer sans figer d'écart.**

Prochaine étape selon l'ordre convenu : **L6**, qui demande deux tables serveur pour les gemmes et fragments.
