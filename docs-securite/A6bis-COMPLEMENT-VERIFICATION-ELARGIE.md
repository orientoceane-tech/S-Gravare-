# A6 bis — Complément d'audit : vérification élargie de la disponibilité des 100 valeurs

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · base `170c39c`
**NATURE :** **LECTURE SEULE ABSOLUE.** Aucun code modifié, aucune migration, aucun `INSERT`/`UPDATE`/`DELETE`, aucun déploiement, aucune sauvegarde touchée.

**Rapport principal :** `A6-AUDIT-COMPATIBILITE-XP-100-NIVEAUX.md` (commit `170c39c`) — **676 lignes, inchangé.**

---

# POURQUOI CE COMPLÉMENT

**La mission A6 a été transmise deux fois à l'identique. Le rapport a été livré la première fois ; il n'est pas reproduit ici.**

**Ce complément documente uniquement ce qui est nouveau : l'extension de la recherche aux applications connectées (Google Drive et Notion sont désormais activées), la re-vérification de l'état de production, et la confirmation que le rapport principal reste exact.**

---

# 1. RECHERCHE ÉLARGIE AUX APPLICATIONS CONNECTÉES

## 1.1 Google Drive — 10 fichiers, base entière inspectée

| Recherche | Résultat |
|---|---|
| `name contains 'XP'` / `'xp'` / `'courbe'` / `'niveau'` | **0 fichier** |
| Liste complète du compte (`order_by = modifiedTime desc`) | **10 fichiers** |

**Contenu des 10 fichiers — tous antérieurs au 2 décembre 2026 :**

| # | Nom | Type | Modifié |
|---|---|---|---|
| 1 | `applet_access_history.json` | JSON | 2026-12-02 |
| 2 | `Dossier sans titre` | **dossier vide** | 2026-11-28 |
| 3-8 | 6 × `file_000000000adc…png` | image | 2026-10-29 |
| 9 | `Meta_AI_…webp` | image | 2026-10-29 |
| 10 | `b_Create_a_high-energy.mp4` | vidéo | 2026-10-29 |

> **Aucun tableau, aucun CSV, aucun document contenant une courbe. Le dossier le plus récent est vide.**

## 1.2 Notion — espace quasi vierge

| Recherche | Résultat |
|---|---|
| `query = "XP"` | **0 résultat** |
| Liste complète, triée par dernière modification | **2 objets** |

| Objet | Nature | Modifié |
|---|---|---|
| `People` (data source) | **base système par défaut de Notion** | 2026-11-28 |
| `Oceane orient` (page) | **page d'accueil par défaut** — propriétaire `orientoce30@gmail.com` | 2026-11-28 |

> **Aucune page de conception, aucun tableau XP. L'espace n'a jamais servi à documenter le jeu.**

## 1.3 Synthèse des 13 vérifications cumulées

| # | Source inspectée | Résultat |
|---|---|---|
| 1 | Espace de travail du dépôt | ❌ rien |
| 2 | `/home/user`, `/tmp`, `/mnt`, `/var/tmp` | ❌ rien |
| 3 | Fichiers modifiés ≤ 48 h | ❌ que mes rapports |
| 4 | Branches locales et distantes | ❌ rien |
| 5 | `git ls-remote origin` | ❌ rien de neuf |
| 6 | PR n° 1 (100 fichiers) | ❌ rien |
| 7 | 98 commits de l'historique | ❌ rien |
| 8-10 | Trois rapports antérieurs (A1b ×2, A5) | ❌ concluent à l'absence |
| 11 | Production Supabase | ❌ courbe à 50 paliers |
| 12 | **Google Drive (10 fichiers)** | ❌ **rien** |
| 13 | **Notion (2 objets système)** | ❌ **rien** |

---

# 2. RE-VÉRIFICATION DE L'ÉTAT DE PRODUCTION

**Mesuré à l'instant, en lecture seule :**

| Élément | Valeur | Conclusion |
|---|---|---|
| `xp_for_next_level(1)` | **20** | courbe actuelle |
| `xp_for_next_level(49)` | **6 060** | dernier palier non nul |
| `xp_for_next_level(50)` | **0** | plafond |
| `xp_for_next_level(99)` | **0** | 🔴 aucune valeur |
| `xp_for_next_level(100)` | **0** | 🔴 aucune valeur |
| `hero_xp` | **0 ligne** | ✅ fenêtre d'intervention toujours ouverte |
| `hero_xp_level_check` | **`CHECK (level >= 1 AND level <= 50)`** | 🔴 verrou en place |
| `heroes` | **1 ligne** | inchangé |
| `save_snapshots` | **10 lignes** | **inchangé — aucune écriture** |

> **Rien n'a bougé depuis le rapport principal. Aucune valeur officielle n'a été installée en base.**

---

# 3. CE QUI RESTE VALIDE DANS LE RAPPORT PRINCIPAL

**Les neuf points de la mission ont été traités à l'exception de ce qui dépend des valeurs :**

| Point | Statut |
|---|---|
| 1. Fonctions et tables XP | ✅ traité — `progression.ts`, `TopStatusBar.tsx`, `App.tsx:827`, `xp_for_next_level`, `hero_xp`, `claim_combat_reward`, `claim_moral_reward`, `grant_combat_rewards` |
| 2. Comparaison client/serveur | ✅ traité — **50 paliers, 0 écart, total 93 020** |
| 3. Plafonds à 50 | ✅ traité — **5 verrous, 3 indépendants, chacun inopérant seul** |
| 4. Sept modes | ✅ traité — aucun ne dépend de la courbe ; cinq indexés sur le niveau, non bornés |
| 5. **Total XP par niveau** | 🟠 **sur la courbe de référence uniquement** (93 020) — officielle : bloqué |
| 6. **Pourcentage par palier** | 🟠 **sur la courbe de référence uniquement** — officielle : bloqué |
| 7. Sauvegardes | ✅ traité — niveau non plafonné au chargement ; `NaN` au-delà du plafond |
| 8. Risques | ✅ traité — 10 risques, 1 seul irréversible |
| 9. Divergence Supabase/GitHub | ✅ traité — **aucune en exécution** ; la 500 000 n'a jamais été appliquée |

**Découvertes du rapport principal, toujours valides :**

- **`grant_combat_rewards` borne `p_xp` puis ne l'utilise jamais** — la fonction ne crédite aucune XP.
- **`game_caps.rewardXp = 6500` n'est appliqué nulle part** — `claim_combat_reward` ne lit pas `game_caps`.
- **`xp_for_next_level` et `WHILE v_lvl < 50` sont deux barrières indépendantes** — changer l'une seule ne débloque rien.

---

# 4. CE QU'IL FAUT POUR TERMINER

**Trois informations, et le rapport se complète sans nouvelle mission :**

| # | Information attendue | Pourquoi |
|---|---|---|
| 1 | **Les 99 valeurs** (paliers 1→2 … 99→100) | l'audit des points 5 et 6 |
| 2 | **La 100e valeur : 0, ou le coût 100→101 ?** | ta convention l'exclut du total, mais elle reste une ligne de la table |
| 3 | **Le plafond est-il définitif à 100 ?** | décide si le `CHECK` doit être irréversible |

**Format minimal accepté — une seule ligne suffit :**
```
20, 49, 83, …, <99 valeurs>
```

**Dès réception, je produis en une passe :** la courbe complète, le cumul par niveau (1 → 100), le pourcentage individuel des 99 paliers, le total `total_1_99`, la comparaison valeur par valeur contre `xp_for_next_level`, et le tableau des écarts.

---

# 5. RAPPEL — CE QUI EMPÊCHE DE PROGRESSER N'EST PAS TECHNIQUE

> **Le code n'attend rien. La base n'attend rien. `hero_xp` est vide, ce qui est la meilleure configuration possible pour un changement de courbe.**
>
> **La seule chose qui manque est un fichier de 99 nombres.**

**Aucune correction n'a été appliquée. J'attends une validation explicite.**

---

## Confirmations

| | |
|---|---|
| Mode | **lecture seule** |
| Fichiers de code modifiés | ❌ **aucun** — arbre propre, HEAD `170c39c` |
| Migration créée ou appliquée | ❌ **aucune** |
| `INSERT` / `UPDATE` / `DELETE` | ❌ **aucun** |
| Déploiement | ❌ **aucun** |
| Projet Supabase créé | ❌ **aucun** |
| Sauvegarde ou progression modifiée | ❌ **aucune** |
| Valeur officielle remplacée | ❌ **aucune** |

**Nouvellement mesuré :** 10 fichiers Google Drive (aucun tableau) · 2 objets Notion (système par défaut) · production inchangée (`xp_for_next_level(99) = 0`, `hero_xp` 0 ligne, `CHECK <= 50`, 10 snapshots).
