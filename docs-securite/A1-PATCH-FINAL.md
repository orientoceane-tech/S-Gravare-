# A1 — Vérification technique finale et patch définitif

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `0d01e76`
**Nature :** **lecture seule** — aucune modification de code
**Statut :** patch présenté, **en attente de ton feu vert**

---

# Résumé

| Ta question | Verdict |
|---|---|
| **1.** Ne pas classer `error !== null` en refus métier | **Tu as raison. Ma proposition était fausse.** Les RPC ne lèvent aucune exception : `error !== null` est **toujours** technique. Classification corrigée. |
| **2.** Réponse perdue après validation serveur | **Le risque existe, et A1 ne peut pas le supprimer seul.** Il exige une panne induite volontairement. Je l'explique sans le minimiser. |
| **3.** Pas de changement hors de la distinction prévue | **Une régression réelle trouvée.** Les quêtes **quotidiennes** seraient bloquées 3 heures par jour. Patch corrigé en conséquence. |
| **4.** Tests des quatre catégories | **10 cas définis**, dont les 4 demandés. |

**Ta question 3 a évité une régression qui aurait touché chaque joueur malgache, chaque nuit.**

---

# 1. Question 1 : `error !== null` n'est jamais un refus métier

## Ta remarque est juste, et la vérification est catégorique

```bash
grep -c "RAISE EXCEPTION" 0010_sell_items_shards.sql      → 0
grep -c "RAISE EXCEPTION" 0011_quest_reward_hardening.sql → 0
grep -c "RAISE EXCEPTION" 0012_moral_reward_hardening.sql → 0
```

**Les trois RPC ne lèvent jamais d'exception.** Elles renvoient **toujours** un jsonb.

Les **17 refus métier** existants, tous via `ok: false` :

```
ALREADY_CLAIMED · ALREADY_DECIDED · AUTH_REQUIRED · BAD_CHOICE · BAD_MODE
ITEM_EQUIPPED · ITEM_NOT_FOUND · NOT_A_BOSS_STAGE · NOT_RECYCLABLE
NO_ITEMS · NO_VALIDATION_RULE · QUEST_NOT_IN_SAVE · SAVE_NOT_FOUND
STAGE_NOT_CLEARED · TOO_MANY_ITEMS · UNKNOWN_QUEST · UNKNOWN_STAGE
```

## Ce que cela implique

| Ce que j'avais écrit | Correction |
|---|---|
| `error !== null` → **refused** | `error !== null` → **`unreachable`** |
| `ok:false` + n'importe quel code → refused | `ok:false` + **code connu** → refused |
| — | `ok:false` + **code inconnu** → **`unreachable`** (on ne bloque rien) |

**Raison :** une erreur PostgREST, un `42501`, un `57014` (timeout) ou un `XX000` signalent que **la fonction n'a pas abouti**. Bloquer un crédit sur cette base serait une perte.

## La règle devient

> **Un refus n'est un refus que si le serveur a répondu `ok: false` avec un code de la liste connue. Tout le reste est incertain, donc toléré.**

C'est **exactement** l'inversion que tu demandes.

---

# 2. Question 2 : la réponse perdue — je ne peux pas la neutraliser

## Le scénario

1. le joueur valide une quête ;
2. **la RPC s'exécute** ; le serveur crédite et inscrit `claim_ledger` ;
3. **la réponse se perd** (réseau, timeout côté client) ;
4. le client reçoit une erreur de transport → **`unreachable`** ;
5. **le repli local crédite à nouveau.**

**Double crédit : une fois en base, une fois dans la sauvegarde.**

## Pourquoi A1 ne peut pas le résoudre

Le client **ne peut pas distinguer** :

| Situation | Ce que le client voit |
|---|---|
| Le serveur a refusé et répondu vite | erreur… non, il verrait `ok:false` |
| Le serveur a refusé mais la réponse s'est perdue | **identique** |
| Le serveur a crédité mais la réponse s'est perdue | **identique** |

Dans les deux derniers cas, il voit une **absence de réponse**. **Sans second appel de vérification, la distinction est impossible.**

Et ce deuxième appel aurait le même défaut : lui aussi peut se perdre.

## Ce qui existe déjà, et qui limite les dégâts

| Protection | Effet |
|---|---|
| `claim_ledger` (clé primaire) | **le serveur ne créditera jamais deux fois** |
| `claimed: true` posé **après** la confirmation | un **second clic** est bloqué par la garde en tête de handler |
| `resolveSaveConflict` | au rechargement, la valeur la plus haute est conservée — l'état ne redevient pas incohérent |

**Donc :** le serveur est idempotent. Seule la copie locale peut recevoir un second crédit.

## La condition pratique

Pour provoquer ce cas, il faut **une panne pile entre l'exécution serveur et la réception de la réponse**. Un joueur ne peut pas la déclencher sciemment — il faudrait couper le réseau à la milliseconde près.

## Et la solution définitive

**Ce n'est pas A1.** C'est la conception d'A2 : le serveur devient la référence unique, le client **n'écrit plus de solde localement**, et une réconciliation au chargement corrige l'écart.

**Je le déclare comme limite connue d'A1, pas comme garantie.** Si tu préfères, je peux **exclure du repli les quêtes permanentes** — mais ce serait une perte en cas de vraie panne, contraire à ta règle « aucune perte ».

---

# 3. Question 3 : une régression réelle, que j'ai trouvée en vérifiant

## Le problème

**Le client et le serveur ne calculent pas le jour de la même façon.**

| | Source | Calcul |
|---|---|---|
| **Client** (`content.ts:1544`) | `new Date()` → `getFullYear/getMonth/getDate` | **heure locale** |
| **Serveur** (`0011:126`) | `now() AT TIME ZONE 'UTC'` | **UTC** |

Antananarivo est à **UTC+3**.

## Le cas concret

| Heure locale (Madagascar) | Heure UTC | Jour client | Jour serveur |
|---|---|---|---|
| 7 déc. 23:00 | 7 déc. 20:00 | `2026-12-07` | `2026-12-07` ✅ |
| **8 déc. 00:30** | **7 déc. 21:30** | **`2026-12-08`** | **`2026-12-07`** ❌ |

## La régression qu'A1 aurait créée

1. **00:30 local.** Le client détecte un nouveau jour et remet les quotidiennes à zéro (`statsAndCombat.ts:593`).
2. Le joueur voit `qd_camp` **disponible** et la réclame.
3. Le serveur calcule `2026-12-07` — or le joueur l'a **déjà réclamée** à 23:00 local.
4. **Le serveur répond `ALREADY_CLAIMED`.**
5. **Avec `refused` → aucun crédit.**
6. **La quotidienne reste affichée comme disponible et refuse systématiquement pendant 2 à 3 heures.**

## Pourquoi c'est inacceptable

- Touche **chaque joueur malgache**, chaque nuit ;
- exactement aux heures où il joue le plus ;
- **sans explication compréhensible** : l'interface dit « disponible », le serveur dit « déjà réclamée » ;
- c'est une **régression fonctionnelle**, pas une faille de sécurité.

## La correction retenue

> **Les quêtes quotidiennes (`qd_*`) sont exclues de la neutralisation du repli.**

Elles conservent **exactement** le comportement actuel : repli local si le serveur refuse.

**Portée du renoncement :** 1 350 argent/jour au total (`qd_camp` 250, `qd_arena` 250, `qd_forge` 200, `qd_citadel` 250, `qd_boss` 400) plus quelques cristaux.

**Ce que A1 sécurise en échange :** les **quêtes permanentes** — 2 200 argent, 95 rubis, 70 Éclats. **Le gros du gisement.**

**Le défaut de fuseau horaire est un bug préexistant**, indépendant d'A1. Je le consigne pour A3 : harmoniser client et serveur sur UTC, ou aligner le serveur sur l'heure locale. **Pas dans A1**, qui ne doit pas changer les règles du jeu.

---

# 4. Question 4 et 3 : comportement hors distinction

## 4.1 Ce qui change, opération par opération

| Opération | `ok` | `refused` (code connu) | `unreachable` |
|---|---|---|---|
| `handleClaimQuest` **permanente** | inchangé | **aucun crédit + message** | **inchangé** |
| `handleClaimQuest` **quotidienne** | inchangé | **inchangé** (voir §3) | inchangé |
| `handleChooseMoralAlignment` | inchangé | **aucun crédit + message** | inchangé |
| `handleSellItem` | inchangé | **aucun crédit, objet conservé** | inchangé |
| `handleSellAllCommonRare` | inchangé | **aucun crédit, objets conservés** | inchangé |

## 4.2 Ce qui ne change **en aucune** circonstance

| | |
|---|---|
| Montants crédités quand le serveur répond `ok` | **identiques** |
| Calcul des récompenses | **identique** |
| Crédits de combat (`App.tsx:696-711`) | **intact** |
| `applyResourceWallet` | **intact** |
| `player_resources` | **ni lu, ni écrit** |
| Persistance locale et cloud | **intacte** |
| Trône · clan · pureté · corruption · Citadelle | **intacts** |
| Suppression d'objet en cas de refus | **aucune** |

## 4.3 Les cas limites vérifiés

| Cas | Comportement A1 | Sûr ? |
|---|---|---|
| Client Supabase non configuré | `unreachable` → repli | ✅ inchangé |
| Pas de session | `unreachable` → repli | ✅ inchangé |
| Erreur réseau (`catch`) | `unreachable` → repli | ✅ inchangé |
| **Erreur PostgreSQL** (`error !== null`) | **`unreachable`** → repli | ✅ **corrigé** |
| **Code de refus inconnu** | **`unreachable`** → repli | ✅ **corrigé** |
| Réponse perdue | `unreachable` → repli | ⚠️ limite connue (§2) |
| **Quotidienne, fuseau horaire** | **repli conservé** | ✅ **corrigé** (§3) |

---

# 5. Le patch définitif

## 5.1 Fichier et volume

| | |
|---|---|
| Fichier | **`src/App.tsx` uniquement** |
| Ajouts | type `CallOutcome`, liste des refus, fonction `classifyRpc`, libellés |
| Modifications | 3 fonctions `call*`, 4 handlers |
| Migrations | **aucune** |
| Lignes estimées | +85 / −35 |

## 5.2 Le type et la classification

```ts
/* A1 — Résultat typé d'un appel serveur de récompense.
 *
 * Les RPC concernées ne lèvent AUCUNE exception SQL (vérifié : zéro
 * RAISE EXCEPTION dans 0010, 0011, 0012). Un refus métier est donc
 * TOUJOURS un `ok:false` portant un code connu. Tout le reste est
 * incertain et doit rester toléré.
 */
type CallOutcome<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; code: string }
  | { status: 'unreachable' };

const BUSINESS_REFUSALS = new Set<string>([
  'ALREADY_CLAIMED', 'ALREADY_DECIDED', 'AUTH_REQUIRED', 'BAD_CHOICE',
  'BAD_MODE', 'ITEM_EQUIPPED', 'ITEM_NOT_FOUND', 'NOT_A_BOSS_STAGE',
  'NOT_RECYCLABLE', 'NO_ITEMS', 'NO_VALIDATION_RULE', 'QUEST_NOT_IN_SAVE',
  'SAVE_NOT_FOUND', 'STAGE_NOT_CLEARED', 'TOO_MANY_ITEMS', 'UNKNOWN_QUEST',
  'UNKNOWN_STAGE',
]);

function classifyRpc<T>(error: unknown, payload: unknown): CallOutcome<T> {
  // Erreur technique ou interne : la fonction n'a pas abouti.
  if (error) return { status: 'unreachable' };
  if (!payload || typeof payload !== 'object') return { status: 'unreachable' };

  const p = payload as { ok?: boolean; error?: unknown };
  if (p.ok === true) return { status: 'ok', data: payload as T };

  // Refus explicite : uniquement si le code est connu.
  if (typeof p.error === 'string' && BUSINESS_REFUSALS.has(p.error)) {
    return { status: 'refused', code: p.error };
  }

  // Code inconnu : on ne bloque rien.
  return { status: 'unreachable' };
}
```

## 5.3 L'effet dans les handlers

```ts
// handleClaimQuest
const outcome = await callClaimQuest(questId);
const server = outcome.status === 'ok' ? outcome.data : null;

// A1 : refus certain sur une quête PERMANENTE -> aucun crédit local.
// Les quotidiennes sont exclues : le jour du client (local) et celui du
// serveur (UTC) peuvent différer de quelques heures, et un refus y serait
// un faux positif (voir rapport A1, §3).
if (outcome.status === 'refused' && !q.daily) {
  showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Récompense refusée.'}`);
  return;
}
// suite inchangée : server ? montants serveur : repli local
```

**Les trois autres handlers suivent le même schéma** : `refused` → message et arrêt ; `unreachable` → repli actuel.

## 5.4 Les messages au joueur

| Code | Message |
|---|---|
| `ALREADY_CLAIMED` | Récompense déjà réclamée. |
| `STAGE_NOT_CLEARED` | Cette étape n'est pas encore terminée. |
| `ITEM_NOT_FOUND` | Cet objet n'existe plus sur votre compte. |
| `ITEM_EQUIPPED` | Déséquipez cet objet avant de le vendre. |
| *autre* | Récompense refusée par le serveur. |

**Un refus doit se voir.** Silencieux, il ressemblerait à un bug.

---

# 6. Les 10 tests

## 6.1 Les quatre catégories que tu demandes

| # | Catégorie | Simulation | Attendu |
|---|---|---|---|
| **1** | **Refus métier** | Quête permanente déjà réclamée → `ALREADY_CLAIMED` | **aucun crédit**, message |
| **2** | **Refus métier** | Étape non terminée → `STAGE_NOT_CLEARED` | **aucun crédit**, message |
| **3** | **Panne réseau** | Client non configuré / session absente / `catch` | **repli conservé** |
| **4** | **Erreur interne** | `error` non nul (simule un `XX000`) | **repli conservé** |
| **5** | **Réponse perdue** | RPC exécutée, réponse non reçue | **repli conservé** — **limite déclarée**, pas de double crédit serveur |

## 6.2 Les cas ajoutés

| # | Test | Attendu |
|---|---|---|
| **6** | Code de refus **inconnu** | repli conservé |
| **7** | **Quête quotidienne** refusée | **repli conservé** (pas de régression fuseau) |
| **8** | Succès `ok` | crédit **identique** à aujourd'hui |
| **9** | Non-régression sauvegarde | 13 609 · 256 · 247 · 148 · ATQ 381 · PV 2 361 · PR 3 502 |
| **10** | `tsc` + `build` + diff | 0 erreur, aucune ligne de combat touchée |

## 6.3 Comment je simule

| Catégorie | Méthode |
|---|---|
| Refus métier | appeler `classifyRpc` avec `{ok:false, error:'ALREADY_CLAIMED'}` |
| Code inconnu | `{ok:false, error:'XX000'}` |
| Erreur technique | `classifyRpc(new Error('boom'), null)` |
| Réponse perdue | `classifyRpc(null, null)` |
| Panne réseau | client non configuré |

**Tests unitaires sur `classifyRpc`, sans réseau, sans écriture, sans donnée réelle.**

---

# 7. Ce que je te demande de valider

| # | Point | Ma recommandation |
|---|---|---|
| **1** | `error !== null` → `unreachable` | ✅ **appliqué** |
| **2** | Code de refus inconnu → `unreachable` | ✅ **appliqué** |
| **3** | Quotidiennes exclues d'A1 | ✅ **recommandé** — évite une régression nocturne |
| **4** | Réponse perdue non résolue | ⚠️ **limite assumée**, traitée par A2 |
| **5** | Défaut de fuseau horaire | 📋 **consigné pour A3**, hors A1 |

**Le point 3 est le seul qui restreint la portée.** Sans lui, A1 bloque les quotidiennes de 21 h à minuit UTC — c'est-à-dire toute la soirée à Madagascar.

---

## Confirmations

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `player_resources` | ❌ **ni lu, ni écrit** |
| Arbre de travail | ✅ propre, HEAD `0d01e76` |
| `main` | ✅ intacte — `7173923` |

---

**J'attends ton feu vert pour appliquer. Rien ne sera modifié avant.**
