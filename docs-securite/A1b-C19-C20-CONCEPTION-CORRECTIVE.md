# S-Gravare — Conception corrective C19 / C20

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `60d68f8`
**Mode :** **audit et conception, lecture seule**
**Référence :** `60d68f8`

> **Aucune modification de code, aucune migration, aucune écriture en base, aucun déploiement.**

---

# SYNTHÈSE

| Objectif | Verdict |
|---|---|
| **C19** — persistance vérifiable | ✅ **résolu** — architecture complète, sans décision à prendre |
| **C20** — versionnement monotone | 🟠 **résolu partiellement** — la partie serveur relève de **V4** |

**Et une conclusion que je dois énoncer d'emblée :**

> **La garantie de `sale_ledger` est conditionnelle.** Sans contrôle serveur des révisions, un client forgé peut réécrire `heroes.save_json` et **ressusciter un objet vendu**. Ce n'est pas une faille de la conception A1b : c'est **exactement ce que V4 doit fermer**. Je ne peux pas le fermer dans A1b sans sortir du périmètre.

---

# 1. MÉCANISMES ACTUELS — fichiers et lignes

| # | Mécanisme | Fichier:ligne | Constat |
|---|---|---|---|
| 1 | `persistSaveToStorage` | `statsAndCombat.ts:673-679` | `try { setItem } catch { /* ignore */ }` — **échec silencieux** |
| 2 | Persistance automatique | `App.tsx:318-321` | `useEffect` sur `[state]` — **asynchrone** |
| 3 | `computeProgressScore` | `cloudSaveService.ts:40-59` | `inventory.length × 500` **ligne 52** |
| 4 | `resolveSaveConflict` | `cloudSaveService.ts:67-81` | score le plus haut gagne |
| 5 | Application de la gagnante | `useCloudSave.ts:76-82` | `winner === 'cloud'` → **écrase le local** |
| 6 | `pushCloudSave` | `cloudSaveService.ts:175-215` | **`upsert` sans aucun contrôle d'ancienneté** (`onConflict: 'user_id'`, ligne 206) |
| 7 | `archive_hero_save` | `0003:125-155` | archive `OLD.save_json` dans `save_snapshots` |
| 8 | `save_snapshots` | `0003:98-121` | **10 dernières versions conservées** |
| 9 | `SAVE_VERSION` | `saveMigration.ts:21` | `= 4` — **version de FORMAT, pas une révision** |
| 10 | `upgradeLegacySave` | `statsAndCombat.ts:576` | `...source` — **préserve les champs inconnus** |
| 11 | `StrictMode` | `main.tsx:11` | actif |
| 12 | RLS `heroes` | mesuré | `authenticated` a **`arwdDxtm`** ; politique UPDATE `auth.uid() = user_id` |
| 13 | `archive_hero_save` | mesuré | **`SECURITY DEFINER`, propriétaire `postgres`** |

---

# 2. DÉFAUTS DÉMONTRÉS

## 2.1 C19 — trois modes d'échec de la persistance

| # | Cause | Exception | Peut-on le détecter aujourd'hui ? |
|---|---|---|---|
| 1 | **Quota dépassé** | `QuotaExceededError` (`DOMException`) | ❌ **non — avalée** |
| 2 | **Stockage désactivé** (cookies bloqués, iframe restreinte) | `SecurityError` | ❌ **non — avalée** |
| 3 | **Sérialisation impossible** (`BigInt`, cycle) | `TypeError` dans `JSON.stringify` | ❌ **non — avalée** |
| 4 | **Relecture divergente** (autre onglet) | aucune | ❌ **non vérifiée** |

**Preuve** : `persistSaveToStorage` ne retourne rien et n'a **aucune branche d'erreur** observable.

## 2.2 C20 — vendre fait baisser le score

```
computeProgressScore = … + inventory.length × 500 + … + silver
```

**Vente d'un objet à 158 :**

```
AVANT : 500 (objet) + 158 (argent) = 658
APRÈS :   0 (vendu) + 316 (argent) = 316
                                  ─────
                              −342  ← baisse
```

**Conséquences :**

| # | Conséquence | Gravité |
|---|---|---|
| 1 | `winner === 'local'` **jamais** après une vente → message « partie locale la plus avancée » **absent** | 🟠 |
| 2 | `winner === 'cloud'` → **la sauvegarde antérieure écrase la vente** | 🔴 |
| 3 | L'objet **revient** localement **et** sur le serveur (au prochain `pushCloudSave`) | 🔴 |

## 2.3 Le défaut le plus profond — `pushCloudSave` n'a aucun contrôle

**`cloudSaveService.ts:206`** — `upsert({...}, { onConflict: 'user_id' })`.

> **Aucune condition, aucune version, aucun verrou.** N'importe quel client écrit `save_json` **en entier**, sans que rien ne lui oppose la version du serveur.

**Et `archive_hero_save` ne peut pas faire la différence** :

**Mesuré** — `archive_hero_save` est `SECURITY DEFINER`, propriétaire `postgres`. Donc `current_user` **vaut `postgres`** aussi bien pour `sell_items` que pour un `upsert` client.

> **Le trigger d'archivage ne peut pas discriminer l'origine d'une écriture.** C'est un fait mesuré, pas une supposition.

---

# 3. OBJECTIF 1 — C19 : PERSISTANCE VÉRIFIABLE

## 3.1 Le principe

> **Une vente n'est appliquée que si une écriture a été prouvée. La preuve est la relecture, pas l'absence d'exception.**

## 3.2 La fonction de persistance

```ts
type PersistResult =
  | 'ok'            // écrit ET relu à l'identique
  | 'serialize'     // JSON.stringify a échoué
  | 'quota'         // QuotaExceededError
  | 'unavailable'   // SecurityError : stockage refusé
  | 'threw'         // toute autre exception
  | 'mismatch';     // écrit, mais la relecture diffère

function persistVerified(next: GameSaveState): { result: PersistResult; reason?: string } {
  // 1. Sérialisation — peut échouer (BigInt, cycle, mémoire).
  let raw: string;
  try {
    raw = JSON.stringify(next);
  } catch (e) {
    return { result: 'serialize', reason: String(e) };
  }

  // 2. Écriture — peut échouer pour trois raisons distinctes.
  try {
    localStorage.setItem(STORAGE_KEY, raw);
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return { result: 'quota', reason: name };
    }
    if (name === 'SecurityError') return { result: 'unavailable', reason: name };
    return { result: 'threw', reason: String(e) };
  }

  // 3. Relecture — la seule preuve que l'écriture a abouti.
  try {
    if (localStorage.getItem(STORAGE_KEY) !== raw) {
      return { result: 'mismatch' };
    }
  } catch (e) {
    return { result: 'unavailable', reason: String(e) };
  }

  return { result: 'ok' };
}
```

**Pourquoi la relecture est nécessaire** : `setItem` peut réussir **sans que la valeur persiste** (stockage éphémère, quota atteint côté navigateur après écriture différée). **La comparaison est la seule preuve.**

**Pourquoi classifier** : `quota` et `unavailable` demandent des messages **différents** au joueur — « libérez de la place » n'est pas « autorisez le stockage ».

## 3.3 Quand une vente peut être considérée comme appliquée

```ts
function applyOnce(lot: PendingLot): boolean {
  const prev = stateRef.current;

  // Idempotence : rejouer ne fait rien.
  if ((prev.appliedSaleIds ?? []).includes(lot.saleId)) return true;

  const next: GameSaveState = {
    ...prev,
    silver: prev.silver + lot.silverDelta,
    soulShards: prev.soulShards + lot.shardsDelta,
    inventory: prev.inventory.filter((i) => !lot.ids.includes(i.id)),
    appliedSaleIds: [...(prev.appliedSaleIds ?? []), lot.saleId].slice(-100),
    saveRev: (prev.saveRev ?? 0) + 1,          // voir §4
  };

  const p = persistVerified(next);             // ← LA SEULE PREUVE

  if (p.result !== 'ok') {
    // Rien n'est écrit : ni solde, ni inventaire, ni appliedSaleIds.
    // Aucun marqueur de confirmation n'est posé.
    mark(lot, 'unknown');
    showPersistError(p);                        // message adapté à la cause
    return false;                               // GEL
  }

  // À partir d'ici seulement, l'écriture est prouvée.
  setState(next);                               // React suit une écriture PROUVÉE
  mark(lot, 'applied');
  return true;
}
```

## 3.4 Les trois garanties, énoncées

| Garantie | Mécanisme |
|---|---|
| **Solde + inventaire + preuve dans la même sauvegarde** | une **seule** sérialisation, une **seule** clé |
| **Écriture prouvée avant tout marqueur** | `mark(lot,'applied')` **après** `p.result === 'ok'` |
| **Aucun crédit en cas d'échec** | `return false` **avant** `setState` |
| **Aucun double crédit** | `appliedSaleIds`, présent **si et seulement si** l'écriture a réussi |

> **Il n'existe plus de chemin où un marqueur est écrit sans que la sauvegarde le soit.** Les deux vivent dans le **même objet**, écrit par le **même appel**.

## 3.5 Le cas du stockage saturé — analyse fine

| Taille | Clé `pending` | Sauvegarde complète |
|---|---|---|
| Ordre de grandeur | ~300 octets | ~50 Ko |

**Le risque** : `pending` tient, la sauvegarde ne tient pas → vente envoyée, crédit impossible.

**Correction — contrôle préalable proportionné :**

```ts
// Avant l'envoi : peut-on écrire une charge de la taille de la sauvegarde ?
function canPersistRoughly(save: GameSaveState): boolean {
  const probe = '_sgv_probe';
  try {
    localStorage.setItem(probe, 'x'.repeat(JSON.stringify(save).length));
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}
```

**Si le test échoue : la vente n'est pas envoyée.** L'utilisateur voit « Stockage local insuffisant — vente annulée », et **rien n'a bougé**.

**Limite honnête** : c'est une **approximation** (le quota peut changer entre le test et l'écriture). Mais elle élimine le cas courant, et `persistVerified` couvre le reste par le **gel**.

## 3.6 Interactions React, `StrictMode`, `pushCloudSave`

| Élément | Risque | Neutralisation |
|---|---|---|
| `useEffect` sur `[state]` | persistance **asynchrone**, inutilisable comme preuve | `persistVerified` **avant** `setState` |
| `StrictMode` | updater double-invoqué → **crédit doublé** | calcul **hors updater** via `stateRef` ; `applyOnce` gardé par `appliedSaleIds` |
| Double écriture | `persistVerified` puis le `useEffect` | **idempotent** — même valeur |
| `pushCloudSave` | pousse un état **périmé** | voir §4 |

**Point clé** : `applyOnce` est **idempotent par `appliedSaleIds`**. Le rejouer sous `StrictMode` produit **exactement** le même résultat.

---

# 4. OBJECTIF 2 — C20 : VERSIONNEMENT MONOTONE

## 4.1 Ce que tu demandes, et ce que je dois dire d'emblée

> *« Ne pas utiliser le score de progression comme mécanisme de sécurité. »*

**Entièrement d'accord.** Le score est **un indicateur de progression**, il mélange allègrement niveau, quêtes, inventaire et argent. **Ce n'est pas une version**, et je ne dois pas le détourner.

> *« Ne pas modifier `computeProgressScore` sans validation. »*

**Je ne le modifie pas.** Les options ci-dessous sont évaluées **sans y toucher**.

## 4.2 Les trois architectures possibles

### Option 1 — Enrichir le score *(rejetée)*

Ajouter `appliedSaleIds.length × K` au score.

| Avantage | Inconvénient |
|---|---|
| aucun changement de schéma | **utilise le score comme mécanisme de sécurité** |
| | ne corrige pas la cause : d'autres opérations font aussi baisser le score |
| | **contredit ta consigne** |

**Rejetée.**

### Option 2 — Révision côté client seule *(mitigation)*

`saveRev` dans `save_json`, incrémenté par le client ; `pushCloudSave` compare à la valeur distante avant de pousser.

| Avantage | Inconvénient |
|---|---|
| **aucun changement serveur** | **aucune garantie de sécurité** : un client forgé ignore la comparaison |
| corrige l'écrasement **accidentel** | ne départage pas deux appareils ayant la même révision |
| n'utilise pas le score | |

**Utile, insuffisante.** C'est un **garde-fou**, pas une **preuve**.

### Option 3 — Révision monotone **serveur** *(recommandée)*

| Avantage | Inconvénient |
|---|---|
| **le serveur arbitre** — un client ne peut pas contourner | touche `heroes` et `pushCloudSave` |
| ne dépend d'aucun score | **relève de V4** |
| départage les appareils **déterministe** | |

**Recommandée — mais en deux temps.**

## 4.3 L'architecture recommandée, en deux temps

### Temps 1 — dans A1b : la révision naît côté serveur, à la vente

**Fait décisif** : `sell_items_idem` **construit lui-même** le nouveau `save_json`. Il peut donc y inscrire la révision **sans toucher au trigger**.

```sql
UPDATE public.heroes
   SET save_json = jsonb_set(
         jsonb_set(save_json, '{inventory}', v_kept, true),
         '{saveRev}',
         to_jsonb(coalesce((save_json->>'saveRev')::bigint, 0) + 1),
         true
       ),
       updated_at = now()
 WHERE user_id = me;
```

**Effet** : après chaque vente, `save_json.saveRev` **augmente de 1**, côté serveur, dans la transaction.

### Temps 1 bis — le client porte la révision

```ts
// src/types/game.ts — champ OPTIONNEL, additif
saveRev?: number;
```

```ts
// upgradeLegacySave : les sauvegardes anciennes démarrent à 0, sans perte.
saveRev: typeof source.saveRev === 'number' ? source.saveRev : 0,
```

**Migration sans perte** : `saveRev` absent ⇒ `0`. Aucune donnée existante n'est interprétée différemment.

### Temps 1 ter — `pushCloudSave` refuse de pousser une sauvegarde périmée

```ts
export async function pushCloudSave(save, stats) {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };
  if (!save.created) return { ok: true };

  const user = await getSessionUser();
  if (!user) return { ok: false, message: 'Aucun compte connecté.' };

  // ---- Garde de fraîcheur ----
  const remote = await fetchCloudSave();
  const remoteRev = (remote.save?.saveRev as number | undefined) ?? 0;
  const localRev = save.saveRev ?? 0;

  if (localRev < remoteRev) {
    // Le serveur est plus avancé : on NE pousse PAS.
    return { ok: false, stale: true, message: 'Sauvegarde locale périmée.' };
  }

  // … upsert inchangé …
}
```

**Ce que cela corrige** : l'appareil qui détient une sauvegarde **antérieure à une vente** ne peut plus l'écraser. Il reçoit `stale: true`, et `useCloudSave` **adopte** la version distante.

**Ce que cela ne corrige pas** : un client **forgé** appelle directement `PATCH /heroes` et ignore la garde. **Il faut Temps 2.**

### Temps 2 — V4 : le serveur impose la monotonie

> **Hors périmètre A1b, et je ne l'implémente pas.**

| Élément | Nature |
|---|---|
| `heroes.save_rev bigint NOT NULL DEFAULT 0` | colonne additive |
| **`push_save(p_base_rev bigint, p_save jsonb)`** `SECURITY DEFINER` | rejette si `p_base_rev <> save_rev` |
| **`REVOKE UPDATE ON heroes FROM authenticated`** | ferme l'écriture directe |
| `pushCloudSave` appelle `push_save` au lieu de l'`upsert` | |

**C'est là que la garantie devient structurelle.** D'ici là, elle ne l'est pas.

## 4.4 Les huit points que tu as listés

| # | Question | Réponse |
|---|---|---|
| **1** | **Comment une révision est créée** | `+1` **par le serveur**, dans `sell_items_idem` (temps 1) ; par `push_save` (temps 2) |
| **2** | **Persistée localement** | dans `save_json.saveRev`, **même écriture** que le solde |
| **3** | **Transmise au cloud** | avec `save_json` — elle voyage **dans** la sauvegarde |
| **4** | **Comment le serveur détecte une sauvegarde ancienne** | temps 1 : il **ne peut pas** ; temps 2 : `push_save` compare `p_base_rev` à `save_rev` |
| **5** | **Deux appareils concurrents** | révision la plus haute gagne ; **égalité** ⇒ `saveDevice` (identifiant d'installation) départage, de façon **déterministe** |
| **6** | **Empêcher une sauvegarde ancienne d'écraser une vente** | temps 1 : garde cliente (accidents) ; temps 2 : **rejet serveur** (toute origine) |
| **7** | **Migration sans perte** | `saveRev` absent ⇒ `0` ; `...source` préserve le champ ; aucune réinterprétation |
| **8** | **Réinitialisation et import** | voir §4.5 |

## 4.5 Réinitialisation et import

| Cas | Traitement |
|---|---|
| **Réinitialisation** | nouvelle sauvegarde avec `saveRev = remoteRev + 1` — **jamais `0`**, sinon elle perdrait toujours. Et purge de `PENDING_SALE_KEY`. |
| **Import** | adoption **intégrale** du distant, `saveRev` compris ; purge de `PENDING_SALE_KEY`. |
| **Import d'une sauvegarde plus ancienne** | refusé si `saveRev` inférieure — c'est le sens même du versionnement |

## 4.6 Comparaison finale

| Critère | Score enrichi | Révision cliente | **Révision serveur** |
|---|---|---|---|
| N'utilise pas le score | ❌ | ✅ | ✅ |
| Corrige l'écrasement accidentel | partiellement | ✅ | ✅ |
| **Résiste à un client forgé** | ❌ | ❌ | ✅ **oui** |
| Départage déterministe | ❌ | ⚠️ | ✅ |
| Migration sans perte | ✅ | ✅ | ✅ |
| Coût | faible | faible | **moyen** (V4) |

> **Recommandation : Option 3, en deux temps.** Le temps 1 entre dans A1b. Le temps 2 est **V4**, et c'est lui qui apporte la garantie.

---

# 5. HONNÊTETÉ SUR LA PORTÉE

| Affirmation | Statut |
|---|---|
| « `sale_ledger` empêche le double crédit » | ✅ **vrai** contre les rejeux et les appels simultanés |
| « `sale_ledger` empêche la revente d'un objet réapparu » | ❌ **faux** tant que V4 n'est pas fait |
| « `appliedSaleIds` est une preuve durable » | ✅ **vrai**, une fois C19 appliqué |
| « La garde de fraîcheur est une barrière de sécurité » | ❌ **non — c'est un garde-fou** |

> **Je préfère écrire ces quatre lignes que de laisser croire que le problème est fermé.**

---

# 6. TESTS DE CONCEPTION

## 6.1 Vente suivie d'une fermeture brutale

| # | Moment de la fermeture | État écrit | Au redémarrage | Double crédit ? | Perte ? |
|---|---|---|---|---|---|
| 1 | avant `writePendingSync` | rien | vente inexistante | ❌ | ❌ |
| 2 | après `writePendingSync`, avant RPC | `pending` | registre vide → **rejouer même id** | ❌ | ❌ |
| 3 | pendant le RPC | `sending` | registre `done` → appliquer | ❌ | ❌ |
| 4 | **après `persistVerified` ok, avant `mark(applied)`** | `save` **contient** `appliedSaleIds` | `appliedSaleIds` présent → **sauter** | ❌ | ❌ |
| 5 | **avant `persistVerified`** | `save` **sans** `appliedSaleIds` | `done` → **appliquer** | ❌ | ❌ |
| 6 | **pendant `setItem`** | **ancienne ou nouvelle, jamais partielle** | au pire cas 4 ou 5 | ❌ | ❌ |

**Cas 4 et 5 sont les deux seuls ambigus** — et **`appliedSaleIds` les distingue sans ambiguïté**, parce qu'il est écrit **dans la même opération** que le crédit.

## 6.2 Stockage saturé

| # | Moment | `persistVerified` | Marqueur | Résultat |
|---|---|---|---|---|
| 1 | test préalable | — | aucun envoi | **vente annulée, rien ne bouge** |
| 2 | après envoi | `quota` | `unknown` | **gel** · serveur a vendu · `sale_ledger` `done` |
| 3 | après envoi, `mark` échoue aussi | `quota` | reste `sending` | reprise → `done` → `applyOnce` → `quota` → **gel** |

**Aucun cas ne crédite. Aucun cas ne perd.** Le joueur est informé, et la reprise aboutit quand l'espace est libéré.

## 6.3 Synchronisation cloud retardée

`pushCloudSave` part 4 s après le dernier changement.

| # | Situation | Résultat |
|---|---|---|
| 1 | vente appliquée, synchro en attente | `saveRev` **déjà incrémenté localement** ; la garde compare à distance |
| 2 | fermeture avant synchro | au redémarrage, `saveRev` local > distant → **pousse** |

## 6.4 Deux appareils simultanés

| # | Situation | Résultat |
|---|---|---|
| 1 | deux ventes, `sale_id` distincts | 2 lignes `sale_ledger`, 2 crédits **légitimes** |
| 2 | même `sale_id` | **1 crédit** — contrôle après verrou |
| 3 | A vend, B a une sauvegarde antérieure | B a `saveRev` inférieure → **`stale`, ne pousse pas** |
| 4 | **B forgé ignore la garde** | ⚠️ **B écrase** → **V4 requis** |

## 6.5 Sauvegarde cloud antérieure à une vente

| # | Situation | Résultat |
|---|---|---|
| 1 | client honnête | `stale` → adoption du distant → **vente préservée** |
| 2 | client forgé | **écrase** → **V4** |

**`sale_ledger` reste cohérent** : il contient la vente, mais l'inventaire serveur ne la reflète plus. **Divergence, pas double crédit.** Le joueur pourrait revendre — **c'est la faille que V4 ferme.**

## 6.6 Réinitialisation

`saveRev = remoteRev + 1`, `PENDING_SALE_KEY` purgée.

| Vérification | Résultat |
|---|---|
| crédit sur la partie neuve | ❌ impossible (`appliedSaleIds` neuf, objets absents) |
| la réinitialisation écrase-t-elle une vente ? | non — `saveRev` supérieure, c'est **volontaire** |

## 6.7 Import

Adoption intégrale + purge. `appliedSaleIds` du distant adopté.

| Vérification | Résultat |
|---|---|
| crédit sur une partie qui n'a pas vendu | ❌ impossible — `allIdsPresent` |
| régression de `saveRev` | ❌ impossible — l'import adopte **la valeur distante** |

## 6.8 Perte de connexion pendant la synchronisation

| # | Situation | Résultat |
|---|---|---|
| 1 | `pushCloudSave` échoue | `ok: false` → `status: 'error'` → **nouvelle tentative** |
| 2 | échec après écriture serveur, réponse perdue | au prochain cycle, `saveRev` distant == local → **pas de double poussée** |
| 3 | perte pendant une **vente** | `unreachable` → **gel**, jamais de crédit local |

---

# 7. RISQUES RÉSIDUELS

| # | Risque | Gravité | Statut |
|---|---|---|---|
| **R11** | **Client forgé réécrit `save_json`** — `pushCloudSave` sans garde serveur | 🔴 | **V4** · documenté, non fermé par A1b |
| **R12** | Garde de fraîcheur contournable | 🟠 | idem — **garde-fou, pas barrière** |
| R13 | `saveRev` identique sur deux appareils | 🟢 | `saveDevice` départage |
| R14 | Test préalable approximatif | 🟢 | `persistVerified` couvre par le gel |
| R15 | `archive_hero_save` ne distingue pas l'origine | 🟢 | **sans conséquence** : on ne touche pas au trigger |
| R16 | `appliedSaleIds` borné à 100 | 🟢 | suffisant ; au-delà, le registre serveur tranche |

---

# 8. TESTS NÉCESSAIRES

## 8.1 Non exécutés — total : **41**

| Groupe | # | Ajouts par rapport à `60d68f8` |
|---|---|---|
| Persistance C19 | **T36-T39** | quota, stockage indisponible, sérialisation, relecture divergente |
| Révision C20 | **T40-T43** | `saveRev` incrémenté par vente · garde `stale` · réinitialisation `remoteRev+1` · import |
| R11 | **T44** | client forgé → **échec documenté** (à exécuter en V4) |
| Existants | T1-T35 | inchangés |

## 8.2 Ce que chaque test doit prouver

| # | Test | Critère |
|---|---|---|
| **T36** | quota plein au moment de l'écriture | `persistVerified` → `'quota'` · **aucun crédit** · lot `unknown` |
| **T37** | `localStorage` en `SecurityError` | → `'unavailable'` · **vente non envoyée** |
| **T38** | sérialisation impossible | → `'serialize'` · **rien écrit** |
| **T39** | relecture divergente (simulée) | → `'mismatch'` · **aucun marqueur** |
| **T40** | vente | `saveRev` **+1** côté serveur, vérifié en base |
| **T41** | `pushCloudSave` avec `saveRev` inférieure | **`stale: true`**, **aucun upsert** |
| **T42** | réinitialisation | `saveRev = remoteRev + 1` |
| **T43** | import | `saveRev` distante adoptée, pas de régression |
| **T44** | `PATCH /heroes` forgé | ⚠️ **doit ÉCHOUER après V4** — échoue aujourd'hui, documenté |

---

# 9. ORDRE D'IMPLÉMENTATION

| Étape | Action | Périmètre | Arrêt |
|---|---|---|---|
| **1** | `persistVerified` + `applyOnce` vérifié | A1b client | ✅ |
| **2** | contrôle préalable `canPersistRoughly` | A1b client | |
| **3** | `saveRev` : type, migration `0`, incrément serveur dans `sell_items_idem` | A1b | ✅ |
| **4** | garde `stale` dans `pushCloudSave` | A1b client | ✅ |
| **5** | tests T36-T44 | | ✅ **arrêt** |
| **6** | **`save_rev`, `push_save`, `REVOKE UPDATE`** | **V4 — hors A1b** | ✅ **autorisation distincte** |

---

# 10. CE QUI CHANGE PAR RAPPORT À `290cbbd`

| Élément | `290cbbd` | **Aujourd'hui** |
|---|---|---|
| Persistance | `persistSaveToStorage` (échec silencieux) | **`persistVerified`** + relecture + 6 états |
| Marqueur `applied` | posé après une écriture non prouvée | **après preuve seulement** |
| Versionnement | score de progression | **`saveRev` monotone** |
| Décision C20 | à prendre | **tranchée : Option 3 en deux temps** |
| Garantie `sale_ledger` | présentée comme complète | **conditionnelle à V4 — déclaré** |

---

## Confirmations

| | |
|---|---|
| Mode | **lecture seule** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée / appliquée | ❌ **aucune** |
| Écriture en base | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `0014`, `claim_ledger`, A1a, quêtes, combats, récompenses, soldes | ✅ **intacts** |
| `computeProgressScore` | ✅ **non modifié** |
| Arbre | ✅ HEAD `60d68f8` |

**Aucun des 41 tests n'a été exécuté.** Les constats des §1 et §2 sont **mesurés** ; le reste est **conception**.

---

**J'attends ton autorisation explicite avant toute implémentation.**
