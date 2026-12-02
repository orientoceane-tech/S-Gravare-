# V0 + V1 — Rapport de livraison

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare`
**Commits :** `ec94205` (V0 + V1 serveur) · `1d7ab14` (correctif client)
**Déploiement :** `dpl_2sYfE5JfNrcbYoty4YTvhZrroU3n` — **PROMOTED en production** le 2026-11-29, commit `0201d46`.
**Point de retour :** `dpl_AhVoFEPzqwtdHeSj8saXMkYjLPek` (commit `3fd3d0a`), marqué « rollback candidate » par Vercel.

---

## 1. Ce qui a été livré

### V0 — Sauvegarde de sûreté

Quatre copies **figées** (`AS SELECT`) de l'état réel, plus un repère relisible :

| Copie | Contenu |
|---|---|
| `sgv_backup_2026_11` | 1 héros, `save_json` complet |
| `sgv_backup_resources_2026_11` | 4 lignes de ressources |
| `sgv_backup_crystals_2026_11` | 2 lignes de cristaux |
| `sgv_backup_snapshots_2026_11` | 10 archives de sauvegarde |
| `sgv_reference_state` | l'état de contrôle attendu |

Accès joueur fermé **deux fois** : `REVOKE ALL` pour `anon` et `authenticated`,
plus RLS active **sans aucune règle**. Vérifié en base :
`has_table_privilege('authenticated', …) = false`.

### V1 — Verrou des trois RPC

| Faille | Avant | Après |
|---|---|---|
| **A1/A2** gain d'argent | `apply_resource_op('silver', 10000, 'grant')` créditait librement | la **source est obligatoire**, plafonnée par `resource_sources` → `BAD_SOURCE` |
| **B1** cristaux ex nihilo | `dismantle` + rareté, en boucle | identifiant d'un objet **réellement au sac**, sinon `ITEM_NOT_FOUND` |
| **B2** cristaux gratuits | `grant` + 50 par appel | opération **supprimée** → `UNKNOWN_OP` |
| **C1/C2** combats non joués | `grant_combat_rewards` créditait | **exécution retirée** à tous les rôles |

Quatre tables ajoutées, toutes additives :
`dismantled_items` · `initial_crystal_claims` · `resource_sources` · (+ `claim_initial_crystals`)

---

## 2. Les 8 tests obligatoires

| # | Test demandé | Résultat |
|---|---|---|
| 1 | Impossible d'augmenter ses propres devises | ✅ `BAD_SOURCE`, `UNKNOWN_SOURCE`, `SOURCE_AMOUNT_EXCEEDED`, `FORBIDDEN` |
| 2 | Impossible de modifier les ressources d'autrui | ✅ lecture 0 ligne, écriture `42501` |
| 3 | Récompense non réclamable plusieurs fois | ✅ `ALREADY_DISMANTLED`, reprise cristaux unique |
| 4 | Équipement inexistant non démantelable | ✅ `ITEM_NOT_FOUND` |
| 5 | Équipement équipé non démantelable | ✅ `ITEM_EQUIPPED` — **aucun déséquipement automatique** |
| 6 | Gains et dépenses légitimes fonctionnels | ✅ gain quête 2 000, démantèlement réel, dépense 150 |
| 7 | XP correctement attribuée | ⏸️ **non traité** — voir §5 |
| 8 | Sauvegardes existantes conservées | ✅ état identique au repère avant/après |

**19 contrôles au total, tous verts.** Le détail est consigné en fin de
`supabase/migrations/0008_resource_rpc_hardening.sql`.

---

## 3. État des données — avant / après

| | Avant V0 | Après V1 |
|---|---|---|
| Argent | 5 524 | **5 524** |
| Diamants | 128 | **128** |
| Éclats d'Âme | 111 | **111** |
| Honneur | 148 | **148** |
| Niveau / XP | 3 / 228 | **3 / 228** |
| Équipés | 8 | **8** |
| Au sac | 0 | **0** |
| Cristaux | fer 6, acier 2 | **inchangés** |

Aucune donnée supprimée, aucune progression réinitialisée, aucun solde modifié.
Tous les tests d'attaque ont tourné dans des transactions **annulées** — vérifié
après coup, les registres `dismantled_items` et `initial_crystal_claims` sont vides.

---

## 4. Point de vigilance R1 — traité

`syncCrystalWallet` (`src/lib/supabaseCloud.ts`) appelait encore
`apply_crystal_op('grant')` en boucle. Supprimer `grant` sans corriger
l'appelant aurait cassé la reprise initiale d'un joueur arrivant avec un
portefeuille local — exactement la non-régression interdite.

**Corrigé dans le même lot** : l'appel passe désormais par
`claim_initial_crystals`, atomique et unique par compte. Repli inchangé en cas
d'échec (`applyWallet(null)` ne touche à rien, le portefeuille local reste
affiché). `npx tsc -b` et `npm run build` passent.

---

## 5. Ce qui n'est PAS fait — et ne l'est pas volontairement

- **L'XP n'est pas encore autoritaire (test 7).** `applyXpGain` reste côté
  client. L'XP est dans `save_json`, donc falsifiable par son propriétaire.
  C'est le périmètre de **V4**, pas de V1.
- **`heroes.save_json` reste modifiable par son propriétaire.** La faille F1
  est intacte : elle est la condition préalable du client avant de toucher aux
  trois RPC, et son traitement est planifié en **V4** (`guard_save_json`).
  La V1 ferme les portes *d'écriture de devises*, pas celle du JSON.
- **`grant_combat_rewards` est hors service** et sera réintroduite en **V2**
  avec calcul serveur et registre anti-rejeu.
- **Les 24 points de gain/dépense du client ne sont pas câblés** : ils
  fonctionnent comme avant. C'est voulu — le câblage est **V3**.

---

## 6. Retour arrière

`supabase/migrations/0008_down.sql` restaure les signatures précédentes.
Il **ne peut pas** annuler les démantèlements déjà enregistrés (les cristaux ont
été crédités pour de bon) : il les conserve, volontairement, pour ne pas créer
un déséquilibre inverse. Aucun solde de joueur n'y est modifié.

La procédure de restauration depuis les copies V0 est documentée en fin de
`supabase/migrations/0007_pre_securisation_backup.sql`.

---

## 7. Décision attendue de ta part

**V2** (5 RPC additives : `sell_items`, `harvest_reserve`, `claim_quest_reward`,
`claim_moral_reward`, `claim_combat_reward` + tables de jetons) ou **V4**
(`guard_save_json`, qui ferme F1 et permettrait ensuite de rendre l'XP
autoritaire) ?

Mon avis : **V2 d'abord**. Sans elle, `grant_combat_rewards` reste hors service
et les récompenses de combat demeurent client — donc falsifiables. Mais V4 est
ce qui répond le plus directement à ta préoccupation sur `save_json`.

---

## 8. Lien du jeu

**https://s-gravare.vercel.app**

La production tourne désormais sur `0201d46`. Vérifié en ligne : le bundle
`index-Dcscprf-.js` contient `claim_initial_crystals` et plus aucun appel à
`p_op:'grant'`.

**Piège évité à la promotion.** Le projet Vercel est en `skip-build` avec
`outputDirectory = docs` : il publie le contenu de `docs/` **tel que commité**,
il ne recompile rien. Promouvoir le commit `8f353da` seul aurait publié le
nouveau serveur mais laissé l'**ancien client** en production — un client
appelant encore `grant`, désormais refusé. `docs/` a donc été reconstruit et
publié (`0201d46`) avant la promotion.
