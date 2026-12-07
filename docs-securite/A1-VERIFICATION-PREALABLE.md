# A1 — Vérification préalable et plan d'application

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · HEAD `14f334d`
**Nature :** **vérification et planification uniquement** — aucun code modifié
**Statut :** en attente de validation avant application

---

## Avertissement — je corrige une imprécision de mon propre rapport

Dans `14f334d`, j'ai présenté le trigger `trg_archive_hero_save` comme la garantie de récupération de la voie A.

**C'était incomplet, et ta remarque est juste.**

Ce trigger archive `OLD.save_json` à chaque `UPDATE` sur `heroes`. **Il ne peut archiver que ce qui a déjà atteint le serveur.** Une progression produite hors ligne, ou dans la fenêtre de 4 secondes avant la poussée, **n'existe dans aucun snapshot**. Si elle est écrasée, elle est perdue — et le trigger aura fidèlement archivé l'état d'avant, qui ne la contenait pas.

**Conséquence sur le plan :** les snapshots protègent contre une **bascule ratée côté serveur**, pas contre la **perte d'une progression jamais envoyée**. Ce sont deux risques distincts, et le second est réel.

C'est précisément pour cela qu'A1 doit être conçu autrement que je l'avais résumé. Le plan ci-dessous en tient compte.

---

# 1. Des progressions locales légitimement supérieures à la base ?

## Réponse : **oui, et c'est le cas normal.**

## 1.1 Deux chemins de persistance, aux rythmes très différents

| | Sauvegarde locale | Sauvegarde cloud |
|---|---|---|
| **Mécanisme** | `persistSaveToStorage` (`App.tsx:189`) | `useCloudSave` autosave (`:139`) |
| **Déclencheur** | **chaque** changement d'état | chaque changement d'état |
| **Délai** | **immédiat** (synchrone) | **4 000 ms** de debounce (`AUTOSAVE_DELAY_MS`) |
| **Condition** | aucune | **session authentifiée requise** |
| **Si échec** | ignoré silencieusement | statut `error`, aucune reprise |

**Le local est toujours au moins aussi récent que le cloud, et souvent plus.**

## 1.2 Quatre sources de décalage

| # | Situation | Effet |
|---|---|---|
| 1 | Action suivie d'un **rechargement sous 4 s** | le debounce n'a pas eu le temps de partir |
| 2 | **Session expirée ou hors ligne** | l'autosave sort immédiatement (`status: 'offline'`) |
| 3 | **Poussée cloud en échec** | statut `error`, **aucune nouvelle tentative automatique** |
| 4 | **Poussée « fire-and-forget »** des combats (`App.tsx:807`) | `.catch(() => {})` — **l'échec est avalé sans trace** |

La quatrième est la plus insidieuse : c'est le chemin des gains de combat, donc **la source de progression la plus fréquente**.

## 1.3 Le local gagne déjà, et c'est voulu

À la connexion, `resolveSaveConflict` (`cloudSaveService.ts:67`) compare une **note de progression** :

```
(level × 1 000 000) + (xp × 10) + (étapes × 25 000) + (honneur × 40) + …
```

Si le local est plus avancé, **c'est lui qui est poussé** vers le cloud, avec le message *« Partie locale la plus avancée : elle a été envoyée sur votre compte »*.

**Le déséquilibre local > base n'est donc pas une anomalie : c'est le fonctionnement prévu.**

---

# 2. Ces progressions sont-elles toutes synchronisées ?

## Réponse : **non.**

**Trois catégories de progression non synchronisée :**

| Catégorie | Cause | Existe en base ? |
|---|---|---|
| **A. Fenêtre de 4 s** | rechargement ou fermeture pendant le debounce | ❌ non |
| **B. Session absente** | jeu hors ligne, session expirée | ❌ non |
| **C. Poussée échouée** | réseau, erreur serveur | ❌ non |

**Dans ces trois cas, `localStorage` détient la seule copie existante de cette progression.**

> C'est la réponse la plus importante de ce document : **il existe une catégorie de données dont le seul exemplaire est sur l'appareil du joueur.** Toute opération qui écrase le stockage local détruit cette progression sans recours — snapshots compris.

---

# 3. Comment préserver les progressions non synchronisées

## 3.1 Le principe qui rend A1 sûr

**A1 ne supprime aucune progression. Il change la façon de créditer quatre gains.**

C'est une nuance décisive :

| | Effet sur les données |
|---|---|
| Supprimer le repli de combat | **détruirait** la progression hors ligne |
| Supprimer le repli de 4 RPC | **empêche un gain**, n'efface rien |

Les quatre replis concernés ne contiennent **aucune progression à préserver** : ils accordent une **nouvelle** récompense au moment de l'action. Refuser cette action ne retire rien au joueur — elle n'a pas encore eu lieu.

**A1 ne touche ni aux soldes, ni à la persistance, ni au chargement, ni aux combats.** Le cœur de progression reste intact.

## 3.2 La règle de sécurité à inscrire dans le code

**Un échec réseau ne doit jamais être confondu avec un refus métier.**

| Situation | Comportement A1 |
|---|---|
| Serveur répond `ok: false` (déjà réclamé, objectif non atteint, hors barème) | **refus** — pas de crédit local |
| Serveur injoignable, réseau coupé, `catch` | **tolérance** — repli local conservé |

C'est ce qui empêche A1 de punir un joueur hors ligne.

**Or aujourd'hui, le code ne distingue pas les deux.** Les quatre `call*` renvoient `null` dans les deux cas :

```ts
if (error) return null;   // refus métier
...
} catch {
  return null;            // panne réseau
}
```

**Le premier travail d'A1 est de renvoyer la distinction, pas de supprimer le repli.** Sans cela, la neutralisation transformerait une coupure réseau en perte de récompense légitime.

## 3.3 Un cas où le refus est certainement juste

`claim_quest_reward` (migration 0011) **recalcule l'objectif depuis les compteurs réels** :

> *« `current` est IGNORÉ : c'est un champ que le client réécrit. »*

Le serveur s'appuie sur `clearedStages` et les compteurs en base. **Il en sait plus que le client.**

Un refus de cette RPC n'est donc pas un aléa : c'est le signe que la condition n'est pas remplie. **Le repli local accorde alors une récompense non due.**

---

# 4. Sauvegarde de sécurité avant A1

## 4.1 Ce que les snapshots ne protègent pas

| Risque | Snapshots | `localStorage` |
|---|---|---|
| Bascule serveur ratée | ✅ protégé | ✅ protégé |
| **Progression hors ligne jamais envoyée** | ❌ **aucun recours** | ✅ seule copie |
| Écrasement du stockage local | ❌ aucun recours | ❌ détruit |

**Les deux supports sont complémentaires. Aucun n'est suffisant seul.**

## 4.2 Procédure proposée — un export avant tout

**Avant d'appliquer A1**, produire un export de sauvegarde vérifiable :

**Étape 1 — Export local, à faire par toi, dans le navigateur**

Console du jeu, sur `https://s-gravare.vercel.app` :

```js
copy(localStorage.getItem('couronne_obsidienne_s_gravare_v1'))
```

Conserver le contenu dans un fichier. **C'est la seule copie des données jamais synchronisées.**

**Étape 2 — Relever le solde serveur, pour comparaison**

```sql
select user_id, resource_id, amount, updated_at
  from public.player_resources
 order by user_id, resource_id;
```

**Étape 3 — Confirmer une synchronisation récente**

Dans le jeu : bouton **« Sauvegarder maintenant »** (`syncNow`, `useCloudSave.ts:180`). Il force une poussée immédiate et affiche le résultat.

**Étape 4 — Vérifier la cohérence**

| | |
|---|---|
| Solde local | 7 809 argent · 201 diamants · 111 Éclats · 148 honneur |
| Solde base | à comparer |
| **Écart attendu** | **aucun**, puisque nous n'avons pas joué depuis |

Si un écart apparaît, **il faut le comprendre avant A1** — c'est exactement le genre de divergence qu'A1 rendra visible.

## 4.3 Ce que je ne ferai pas

| | |
|---|---|
| Migration Supabase | ❌ aucune |
| Écriture en base | ❌ aucune |
| Modification de `save_json` | ❌ aucune |
| Verrouillage de `save_json` | ❌ non |

**A1 est un lot purement client.** Quatre handlers, un fichier.

---

# 5. Plan A1 détaillé

## 5.1 Objectif

Quand le serveur **refuse explicitement** une réclamation, le client **cesse de créditer localement**.

## 5.2 Fichier concerné

| Fichier | Nature |
|---|---|
| `src/App.tsx` | **seul fichier modifié** |

Aucun autre fichier. Aucune migration. Aucun composant.

## 5.3 Les quatre replis à traiter

| Handler | Ligne | Repli actuel | Montant accordé à tort |
|---|---|---|---|
| `handleClaimQuest` | `:1996-1999` | `server ? server.silver : q.rewardSilver` | **jusqu'à 8 900 argent, 55 diamants, 68 Éclats** |
| `handleChooseMoralAlignment` | `:861-862` | `server ? … : choice === 'purity' ? 25 : 0` | **25 diamants ou 20 Éclats** |
| `handleSellItem` | `:1244-1252` | `if (server) {…} else {repli}` | **`target.sellValue`** |
| `handleSellAllCommonRare` | `:1264-1283` | idem, en masse | **total de l'inventaire** |

## 5.4 Modification prévue — la mécanique

**Étape 1 : les `call*` distinguent refus et panne.**

```ts
// Avant
if (error) return null;
...
} catch { return null; }

// Après
type CallOutcome<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; reason: string }   // le serveur a dit non
  | { status: 'unreachable' };              // on ne sait pas
```

**Étape 2 : le handler décide selon le cas.**

| Cas | Comportement |
|---|---|
| `ok` | crédit avec **les montants du serveur** (inchangé) |
| `refused` | **aucun crédit local**, message explicite au joueur |
| `unreachable` | **repli local conservé** (comportement actuel) — hors ligne préservé |

**Étape 3 : le message est explicite, pas silencieux.**

Un refus doit se voir : *« Récompense déjà réclamée »*, *« Objectif non atteint »*. Un refus silencieux ressemblerait à un bug.

## 5.5 Ce que le plan n'inclut pas

| | |
|---|---|
| Les combats (7 gains) | ❌ **intacts** — c'est A2 |
| Les 19 dépenses | ❌ **intactes** — c'est A3 |
| `applyResourceWallet` | ❌ **intact** — c'est A5 |
| La persistance locale | ❌ intacte |
| La logique de sauvegarde | ❌ intacte |
| Le Trône, le clan, la pureté, la corruption, la Citadelle | ❌ **intacts** |

**Le chemin de progression le plus fréquent — les combats — n'est pas touché.**

---

# 6. Tests de non-régression prévus

| # | Test | Critère |
|---|---|---|
| 1 | `npx tsc -b --noEmit` | 0 erreur |
| 2 | `npm run build` | succès |
| 3 | Quête **valide**, serveur joignable | crédit identique à aujourd'hui |
| 4 | Quête **déjà réclamée** | refus, **aucun crédit local**, message clair |
| 5 | Quête, **serveur simulé injoignable** | **repli local conservé** (hors ligne intact) |
| 6 | Vente d'objet, serveur joignable | crédit identique |
| 7 | Vente d'un objet **absent de la base** (refus) | refus, aucun crédit |
| 8 | Alignement moral, déjà choisi | refus, aucun crédit |
| 9 | **Sauvegarde réelle** : soldes et statistiques | **strictement identiques** |
| 10 | Chargement/rechargement après A1 | progression intacte |

**Le test 5 est le plus important** : il prouve qu'A1 ne punit pas un joueur hors ligne.

---

# 7. Risques et parade

| Risque | Gravité | Parade |
|---|---|---|
| Un refus métier mal identifié bloque un gain légitime | 🟠 moyen | test 5 obligatoire ; distinction explicite dans le type |
| Un `catch` trop large classe une panne en refus | 🟠 moyen | revue des sept chemins d'erreur des `call*` |
| Régression silencieuse du hors ligne | 🔴 élevé | test 5 + comparaison avant/après |
| Découverte d'un écart local/base | 🟠 moyen | **c'est une information utile**, à traiter avant A2 |

## Retour arrière

`git revert <sha>` — un seul fichier, aucune migration, aucune donnée modifiée. **Réversible intégralement.**

---

# 8. Étendre A1 aux combats ? Non.

J'ai envisagé de neutraliser aussi le repli des combats, puisque c'est la voie des 7 gains. **Je ne le recommande pas, et voici pourquoi.**

| | Repli RPC (4) | Repli combat (7) |
|---|---|---|
| Nature | **nouvelle** récompense, déclenchée par l'action | récompense **déjà gagnée** par le combat |
| Refuser | n'enlève rien | **annule un combat joué** |
| Hors ligne | rare, l'action est rare | **fréquent** — 6 modes |
| Résultat d'un refus | pas de gain | **progression perdue ou bloquée** |

**Supprimer le repli de combat sans avoir A2 en place, c'est faire jouer un joueur pour rien.** C'est exactement le risque que ta consigne interdit.

Le combattre sans le supprimer demanderait une file d'attente de crédits différés — un mécanisme nouveau. **Hors périmètre d'A1.**

---

# 9. Résumé

| Question | Réponse |
|---|---|
| Des progressions locales supérieures à la base ? | **Oui — c'est le cas normal** |
| Toutes synchronisées ? | **Non — 3 catégories de non-synchronisé** |
| Où est la seule copie ? | **`localStorage`** |
| Les snapshots suffisent-ils ? | **Non — ils ne voient que le serveur** |
| A1 détruit-il des données ? | **Non — il empêche un gain, il n'efface rien** |
| A1 touche-t-il les combats ? | **Non** |

---

## Confirmations

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration Supabase | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `save_json` verrouillé | ❌ **non** |
| Trône · clan · pureté · corruption · Citadelle | ❌ **non touchés** |
| `main` | ❌ intacte — `7173923` |
| Arbre de travail | ✅ propre, HEAD `14f334d` |

**En attente de ta validation pour appliquer A1.**
