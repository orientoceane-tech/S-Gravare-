# A1a — Diff final après corrections

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `ea85e19`
**Nature :** **préparation uniquement** — aucun code modifié, aucune migration
**Statut :** diff présenté, **en attente de ton feu vert**

---

# Les deux corrections

| # | Ta demande | Traitement |
|---|---|---|
| **1** | `ok:true` sans les champs attendus ≠ succès à 0 | **Validation de contrat stricte ajoutée.** Réponse incomplète → `unreachable` → repli. |
| **2** | Documenter le double crédit local, ne pas présenter A1a comme complet | **Limite inscrite dans le code et dans ce document.** |

**Et j'ai trouvé un défaut dans ma liste de codes** — voir §1.3.

---

# 1. Correction 1 — le contrat exact des RPC

## 1.1 Ce que les fonctions renvoient réellement

### `claim_quest_reward` (0011:168)

```
ok, quest, daily, silver, rubies, shards, crystals, wallet
```

**Les six champs de récompense sont toujours présents.** `silver`/`rubies`/`shards` sont des `INT` non nuls issus de `quest_catalog` ; `crystals` est un `jsonb` (possiblement vide) ; `wallet` est un objet.

### `claim_moral_reward` (0012:126)

```
ok, choice, stage, rubies, shards, wallet
```

`rubies` et `shards` sont des `CASE` — **toujours présents**, valant 0 ou le montant.

### Ce que cela implique

**Les RPC n'omettent jamais un champ de récompense.** Une réponse `ok:true` sans `silver` n'est donc **pas un cas légitime** : c'est une réponse **corrompue**.

**Ta correction est fondée.** Ma version renvoyait `0` — c'est-à-dire qu'elle **créditait zéro en silence**, ce qui aurait fait accepter un succès imaginaire.

## 1.2 La règle de validation

```ts
/**
 * Un succès n'est un succès que si TOUS les champs du contrat sont présents
 * et du bon type. Les RPC 0011 et 0012 renvoient toujours ces champs : leur
 * absence signale une réponse tronquée ou corrompue, jamais un gain de zéro.
 */
function isNumberField(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isValidQuestPayload(p: any): p is QuestRewardPayload {
  return (
    p !== null &&
    typeof p === 'object' &&
    isNumberField(p.silver) &&
    isNumberField(p.rubies) &&
    isNumberField(p.shards)
  );
}

function isValidMoralPayload(p: any): p is MoralRewardPayload {
  return (
    p !== null &&
    typeof p === 'object' &&
    isNumberField(p.rubies) &&
    isNumberField(p.shards)
  );
}
```

## 1.3 Et un défaut que j'ai trouvé dans ma propre liste

**`sell_items` émet un code que je n'avais pas répertorié :**

```sql
-- 0010:119
RETURN jsonb_build_object('ok', false, 'error', 'SALE_TOO_LARGE', …);
```

**Ma liste A1a compte 17 codes. `SALE_TOO_LARGE` en est absent.**

| | |
|---|---|
| Conséquence aujourd'hui | code inconnu → `unreachable` → repli conservé |
| **Est-ce dangereux pour A1a ?** | ❌ **non** — A1a ne touche pas aux ventes |
| **Est-ce dangereux pour A1b ?** | ⚠️ **oui** — voir §3 |

**Je le signale plutôt que de le corriger en silence** : l'ajouter à la liste d'A1a n'aurait aucun effet, puisque la liste ne sert qu'aux ventes.

## 1.4 La classification finale — trois issues, contrats séparés

```ts
type CallOutcome<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; code: string }
  | { status: 'unreachable' };

function classifyRpc<T>(
  error: unknown,
  payload: unknown,
  isValidSuccess: (p: any) => p is T
): CallOutcome<T> {
  // 1. Erreur de transport, PostgreSQL ou interne : la fonction n'a pas abouti.
  if (error) return { status: 'unreachable' };

  if (!payload || typeof payload !== 'object') return { status: 'unreachable' };
  const p = payload as { ok?: unknown; error?: unknown };

  // 2. Refus explicite : uniquement si le code est connu.
  if (p.ok === false) {
    if (typeof p.error === 'string' && BUSINESS_REFUSALS.has(p.error)) {
      return { status: 'refused', code: p.error };
    }
    // Code inconnu : on ne bloque rien.
    return { status: 'unreachable' };
  }

  // 3. Succès : le contrat doit être intégralement satisfait.
  if (p.ok === true) {
    return isValidSuccess(p)
      ? { status: 'ok', data: p as T }
      : { status: 'unreachable' }; // réponse incomplète -> repli
  }

  // `ok` ni vrai ni faux : réponse mal formée.
  return { status: 'unreachable' };
}
```

## 1.5 Pourquoi `unreachable` et non un abandon

Sur une réponse tronquée, **on ne sait pas** si le serveur a crédité.

| Choix | Effet |
|---|---|
| Créditer 0 | ❌ **perte** — le joueur a peut-être tout reçu |
| Bloquer | ❌ **perte** — si le serveur n'a rien donné |
| **Repli local** | ⚠️ peut **sur-créditer** si le serveur avait crédité |

**Ta règle prime : aucune perte.** On choisit la sur-créditation possible plutôt que la perte certaine. Et le §2 documente ce que cela implique.

---

# 2. Correction 2 — le risque de double crédit local, documenté

## 2.1 Ce qu'A1a ne protège pas

**Texte inscrit dans le code**, en tête du bloc :

```
 * LIMITE ASSUMÉE D'A1a — À LIRE AVANT TOUTE CONCLUSION
 *
 * A1a ne protège PAS contre la réponse perdue. Si le serveur valide une
 * récompense et que la réponse ne parvient pas au client, l'appel tombe en
 * `unreachable` et le repli local crédite à nouveau.
 *
 * Résultat possible : un crédit en base ET un crédit dans la sauvegarde.
 * Le serveur, lui, reste idempotent (claim_ledger, clé primaire) : il ne
 * créditera jamais deux fois. Seule la copie locale peut doubler.
 *
 * A1a RÉDUIT la surface d'abus. Il ne ferme pas cette porte. C'est la
 * conception d'A2 — serveur seul à écrire les soldes — qui la ferme.
```

## 2.2 Le scénario, explicitement

| Étape | Ce qui se passe |
|---|---|
| 1 | Le joueur réclame une quête permanente |
| 2 | La RPC **s'exécute** : crédit en base, `claim_ledger` inscrit |
| 3 | **La réponse se perd** (réseau, timeout, onglet fermé) |
| 4 | Le client reçoit une erreur de transport → **`unreachable`** |
| 5 | **Le repli local crédite** |
| 6 | Résultat : **crédit serveur + crédit local** |

**Condition pratique** : une panne **pile entre l'exécution et la réception**. Elle ne peut pas être déclenchée sciemment — il faudrait couper le réseau à la milliseconde près.

## 2.3 Ce qui limite déjà les dégâts

| Mécanisme | Effet |
|---|---|
| `claim_ledger` (clé primaire) | **le serveur ne crédite jamais deux fois** |
| `claimed: true` posé après | un **second clic** est bloqué par la garde du handler |
| `resolveSaveConflict` | la valeur la plus haute est conservée au rechargement |

## 2.4 Ce qu'A1a protège réellement

| Cas | Avant A1a | Après A1a |
|---|---|---|
| Serveur refuse, réponse **reçue** | **crédit local à tort** | ✅ **bloqué** |
| Serveur refuse, réponse perdue | crédit local à tort | ⚠️ inchangé |
| Réponse tronquée | crédit local à 0 ou montant local | ⚠️ repli (sur-crédit possible) |

**A1a ferme le premier cas — le plus courant. Il ne ferme pas les deux autres.**

---

# 3. Le plan `sell_items` — préparé, non appliqué

## 3.1 Le défaut principal : `array_agg` sans `DISTINCT`

```sql
-- 0010:76
SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items);
```

**`p_items` vient du client. Aucune déduplication.**

## 3.2 La cohérence que tu me demandes de vérifier

Tu as raison de la soulever : **la boucle de prix et le retrait ne comptent pas le même ensemble.**

| Étape | Code | Ensemble traité |
|---|---|---|
| Prix | `FOR v_id IN SELECT unnest(v_ids)` | **avec doublons** → 200 itérations |
| Retrait | `WHERE NOT (it->>'id' = ANY (v_ids))` | **sans doublon** → 1 objet retiré |
| Éclats | `v_count = v_ids.length` | **avec doublons** → 2 par doublon en mode `bulk` |

**L'incohérence est exacte et c'est elle qui produit le gain.**

## 3.3 L'exploit mesuré

| | |
|---|---|
| Entrée | `["item_A" × 200]`, mode `single` |
| Prix compté | `200 × 158 = 31 600` |
| Plafond `salvage` | **5 000 argent par appel** |
| Objets réellement retirés | **1** |
| **Gain** | **5 000 argent pour 1 objet** |
| Ratio | **× 33** |

**Aucune panne réseau nécessaire. Exploitable aujourd'hui.**

## 3.4 La correction proposée — non appliquée

```diff
-  SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;
+  -- Chaque identifiant ne compte qu'une fois : le client ne peut pas faire
+  -- compter plusieurs fois un objet qu'il ne possède qu'en un exemplaire.
+  SELECT array_agg(DISTINCT value) INTO v_ids
+    FROM jsonb_array_elements_text(p_items) AS value;
```

**Une ligne.** Le reste de la fonction devient immédiatement cohérent, puisque `v_ids` est la seule source du prix, du retrait et du décompte d'Éclats.

## 3.5 Deux points supplémentaires à traiter dans le même lot

| # | Point | Détail |
|---|---|---|
| **A** | `SALE_TOO_LARGE` manque dans la liste des refus | Si A1b applique la neutralisation, ce refus passerait en `unreachable` et **un repli créditerait une vente refusée par plafond** |
| **B** | `v_count` compte `v_ids.length` | Après `DISTINCT`, `v_count` devient le **nombre réel d'objets distincts** — cohérent avec le retrait |

**Le point A est un risque réel d'A1b**, pas d'A1a. Il doit être corrigé dans le même lot que le `DISTINCT`.

## 3.6 Ce qui n'est pas proposé

| | |
|---|---|
| Ajouter `claim_ledger` pour les ventes | ❌ inutile : le retrait de l'objet **est** la clé d'idempotence |
| Modifier la vérification de propriété | ❌ elle est correcte (`FOR UPDATE` + `ITEMS_NOT_FOUND`) |
| Toucher aux prix | ❌ lus sur l'objet réel, jamais sur un montant envoyé |
| **Appliquer quoi que ce soit** | ❌ **aucune migration lancée** |

## 3.7 Le vrai risque des ventes, pour A1b

| Risque | Verdict |
|---|---|
| Double crédit **serveur** | ❌ impossible — `ITEM_NOT_FOUND` au second appel |
| Duplication d'objet | ❌ impossible — le serveur a retiré l'original |
| **Double crédit local** (serveur + repli) | ⚠️ **possible**, même mécanique que les quêtes |
| **Comptage multiple d'un objet** | 🔴 **ouvert — §3.1** |

---

# 4. Le diff final d'A1a

## 4.1 Fichier

| | |
|---|---|
| Fichier modifié | **`src/App.tsx` uniquement** |
| Volume estimé | **≈ +118 / −28** |
| Migrations | **aucune** |

## 4.2 Bloc ajouté (après les imports, vers `:110`)

```ts
/* ------------------------------------------------------------------ */
/* A1a — RÉSULTAT TYPÉ D'UN APPEL SERVEUR DE RÉCOMPENSE                */
/*                                                                    */
/* Les RPC 0011 et 0012 ne lèvent AUCUNE exception SQL : vérifié, zéro */
/* RAISE EXCEPTION. Un refus métier est TOUJOURS un `ok:false` portant */
/* un code connu. Tout le reste est INCERTAIN — on ne bloque jamais un */
/* crédit sur une incertitude.                                        */
/*                                                                    */
/* LIMITE ASSUMÉE D'A1a — À LIRE AVANT TOUTE CONCLUSION               */
/*                                                                    */
/* A1a ne protège PAS contre la réponse perdue. Si le serveur valide   */
/* une récompense et que la réponse ne parvient pas au client, l'appel */
/* tombe en `unreachable` et le repli local crédite à nouveau.         */
/*                                                                    */
/* Résultat possible : un crédit en base ET un crédit dans la          */
/* sauvegarde. Le serveur reste idempotent (claim_ledger, clé          */
/* primaire) : il ne créditera jamais deux fois. Seule la copie locale */
/* peut doubler.                                                      */
/*                                                                    */
/* A1a RÉDUIT la surface d'abus. Il ne ferme pas cette porte. C'est la */
/* conception d'A2 — serveur seul à écrire les soldes — qui la ferme.  */
/* ------------------------------------------------------------------ */
type CallOutcome<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; code: string }
  | { status: 'unreachable' };

type QuestRewardPayload = {
  silver: number;
  rubies: number;
  shards: number;
  crystals: Record<string, number>;
  wallet?: ResourceWalletRow;
};

type MoralRewardPayload = { rubies: number; shards: number; wallet?: ResourceWalletRow };

/** Codes de refus métier émis par 0010, 0011 et 0012. */
const BUSINESS_REFUSALS = new Set<string>([
  'ALREADY_CLAIMED', 'ALREADY_DECIDED', 'AUTH_REQUIRED', 'BAD_CHOICE',
  'BAD_MODE', 'ITEM_EQUIPPED', 'ITEM_NOT_FOUND', 'NOT_A_BOSS_STAGE',
  'NOT_RECYCLABLE', 'NO_ITEMS', 'NO_VALIDATION_RULE', 'QUEST_NOT_IN_SAVE',
  'SAVE_NOT_FOUND', 'STAGE_NOT_CLEARED', 'TOO_MANY_ITEMS', 'UNKNOWN_QUEST',
  'UNKNOWN_STAGE', 'SALE_TOO_LARGE',
]);

const REFUSAL_LABELS: Record<string, string> = {
  ALREADY_CLAIMED: 'Récompense déjà réclamée.',
  ALREADY_DECIDED: 'Ce choix a déjà été fait pour cette étape.',
  STAGE_NOT_CLEARED: 'Cette étape n’est pas encore terminée.',
  QUEST_NOT_IN_SAVE: 'Quête introuvable sur ce compte.',
  NO_VALIDATION_RULE: 'Quête non validable par le serveur.',
  UNKNOWN_QUEST: 'Quête inconnue du serveur.',
  NOT_A_BOSS_STAGE: 'Cette étape n’accorde pas d’Éclat moral.',
};

const isNumberField = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

/** RPC 0011 : silver, rubies et shards sont toujours présents et numériques. */
const isValidQuestPayload = (p: any): p is QuestRewardPayload =>
  p !== null && typeof p === 'object' &&
  isNumberField(p.silver) && isNumberField(p.rubies) && isNumberField(p.shards);

/** RPC 0012 : rubies et shards sont toujours présents (CASE, jamais omis). */
const isValidMoralPayload = (p: any): p is MoralRewardPayload =>
  p !== null && typeof p === 'object' &&
  isNumberField(p.rubies) && isNumberField(p.shards);

function classifyRpc<T>(
  error: unknown,
  payload: unknown,
  isValidSuccess: (p: any) => p is T
): CallOutcome<T> {
  if (error) return { status: 'unreachable' };
  if (!payload || typeof payload !== 'object') return { status: 'unreachable' };

  const p = payload as { ok?: unknown; error?: unknown };

  if (p.ok === false) {
    return typeof p.error === 'string' && BUSINESS_REFUSALS.has(p.error)
      ? { status: 'refused', code: p.error }
      : { status: 'unreachable' };
  }

  if (p.ok === true) {
    // Réponse incomplète : jamais un succès à zéro.
    return isValidSuccess(p) ? { status: 'ok', data: p } : { status: 'unreachable' };
  }

  return { status: 'unreachable' };
}
```

## 4.3 `callClaimQuest`

```diff
   const callClaimQuest = async (questId: string) => {
     const sb = getSupabaseClient();
-    if (!sb) return null;
+    if (!sb) return { status: 'unreachable' } as const;
     try {
       const { data: userData } = await sb.auth.getUser();
-      if (!userData.user) return null;
+      if (!userData.user) return { status: 'unreachable' } as const;
       const { data, error } = await sb.rpc('claim_quest_reward', {
         p_quest_id: questId,
       });
-      if (error) return null;
-      …cast, if (!payload?.ok) return null, mapping…
-      return { silver: …, rubies: …, shards: …, crystals: …, wallet: … };
+      const outcome = classifyRpc<QuestRewardPayload>(error, data, isValidQuestPayload);
+      if (outcome.status !== 'ok') return outcome;
+      const r = outcome.data;
+      return {
+        status: 'ok',
+        data: {
+          silver: r.silver,
+          rubies: r.rubies,
+          shards: r.shards,
+          crystals: (r.crystals as any) ?? {},
+          wallet: r.wallet,
+        },
+      } as const;
     } catch {
-      return null;
+      return { status: 'unreachable' } as const;
     }
   };
```

**Note :** `Number(r.silver) || 0` disparaît. La validation garantit déjà un nombre fini ; `|| 0` transformait un `0` légitime en `0` et masquait un `undefined`.

## 4.4 `handleClaimQuest`

```diff
     void (async () => {
-      const server = await callClaimQuest(questId);
+      const outcome = await callClaimQuest(questId);
       playSfx('victory', state.soundEnabled);
 
+      // A1a — refus explicite sur une quête PERMANENTE : aucun crédit local.
+      // Les quotidiennes sont exclues : le jour du client est local, celui du
+      // serveur est UTC. À Antananarivo (UTC+3), un refus y serait un faux
+      // positif pendant 2 à 3 heures chaque nuit.
+      if (outcome.status === 'refused' && !q.daily) {
+        showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Récompense refusée.'}`);
+        return;
+      }
+
+      const server = outcome.status === 'ok' ? outcome.data : null;
+
       const rewardSilver = server ? server.silver : q.rewardSilver;
       …suite strictement inchangée…
```

## 4.5 `callMoralReward` et `handleChooseMoralAlignment`

```diff
     void (async () => {
-      const server = await callMoralReward(stageId, choice);
+      const outcome = await callMoralReward(stageId, choice);
+
+      // A1a — refus explicite : aucun crédit, aucun point d'alignement.
+      // Aucune exclusion ici : le choix moral n'a pas de composante
+      // quotidienne, donc aucun risque de faux positif de fuseau.
+      if (outcome.status === 'refused') {
+        showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Choix refusé.'}`);
+        setPendingMoralStageId(null);
+        return;
+      }
+
+      const server = outcome.status === 'ok' ? outcome.data : null;
       if (server) applyResourceWallet(server.wallet || null);
       …suite strictement inchangée…
```

---

# 5. Tests

## 5.1 Les quatre catégories

| # | Catégorie | Entrée | Attendu |
|---|---|---|---|
| 1 | **Refus métier** | `(null, {ok:false, error:'ALREADY_CLAIMED'})` | `refused` → **aucun crédit**, message |
| 2 | **Panne réseau** | client absent · session absente · `catch` | `unreachable` → **repli** |
| 3 | **Erreur interne** | `(new Error('XX000'), null)` | `unreachable` → **repli** |
| 4 | **Réponse perdue** | `(null, null)` | `unreachable` → repli — **double crédit local possible, documenté** |

## 5.2 Contrat de réponse — la correction 1

| # | Entrée | Attendu |
|---|---|---|
| 5 | `{ok:true}` **sans** `silver` | ❌ pas `ok` → **`unreachable`** |
| 6 | `{ok:true, silver:'800'}` (chaîne) | ❌ pas `ok` → **`unreachable`** |
| 7 | `{ok:true, silver:800, rubies:35}` sans `shards` | ❌ pas `ok` → **`unreachable`** |
| 8 | `{ok:true, silver:NaN, …}` | ❌ pas `ok` → **`unreachable`** |
| 9 | `{ok:true, silver:0, rubies:0, shards:0}` | ✅ **`ok`** — zéro légitime accepté |
| 10 | `{ok:true, silver:800, rubies:35, shards:25}` | ✅ **`ok`** |
| 11 | `{}` (ni `ok` vrai ni faux) | **`unreachable`** |
| 12 | `{ok:false, error:'XX000'}` code inconnu | **`unreachable`** |
| 13 | `{ok:false, error:'SALE_TOO_LARGE'}` | **`refused`** — code désormais listé |

**Le test 9 est décisif** : il prouve qu'un gain réellement nul reste accepté, et que la validation ne confond pas `0` et « absent ».

## 5.3 Comportement des handlers

| # | Test | Attendu |
|---|---|---|
| 14 | Quête **quotidienne** refusée | **repli conservé** (exclusion) |
| 15 | Choix moral refusé | aucun crédit, **aucun point d'alignement** |
| 16 | Succès `ok` | crédit **identique** à aujourd'hui |

## 5.4 Non-régression

| # | Test | Critère |
|---|---|---|
| 17 | `npx tsc -b --noEmit` | 0 erreur |
| 18 | `npm run build` | succès |
| 19 | `git diff` — ventes | **aucune ligne** de `handleSellItem`, `handleSellAllCommonRare`, `callSellItems` |
| 20 | `git diff` — combat | **aucune ligne** de `:696-711` |
| 21 | `git diff` — wallet | **aucune ligne** de `applyResourceWallet` |
| 22 | Statistiques | ATQ 381 · PV 2 361 · DEF 274 · PR 3 502 |
| 23 | Soldes | 13 609 · 256 · 247 · 148 **inchangés** |

## 5.5 Méthode

Tests unitaires sur `classifyRpc` — **fonction pure**, sans réseau, sans écriture, sans donnée réelle. Puis vérifications par `diff` et par le moteur du jeu.

---

# 6. Fichiers concernés

| Fichier | A1a | `sell_items` |
|---|---|---|
| `src/App.tsx` | ✅ **seul fichier modifié** | — |
| `supabase/migrations/00XX_sell_items_dedup.sql` | — | 📋 **à créer, non lancée** |
| `supabase/migrations/00XX_sell_items_dedup_down.sql` | — | 📋 retour arrière |

**Aucune migration n'est lancée. Aucun déploiement.**

---

# 7. Points pour ton arbitrage

| # | Point | Recommandation |
|---|---|---|
| 1 | `SALE_TOO_LARGE` ajouté à la liste | ✅ sans effet en A1a, **indispensable en A1b** |
| 2 | `DISTINCT` sur `array_agg` | 🔴 **faille ouverte**, migration séparée |
| 3 | A1b après la migration | Oui — sinon on protège une porte à côté d'une fenêtre brisée |
| 4 | Double crédit local | ⚠️ **limite assumée**, fermée par A2 |

---

## Confirmations

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration lancée | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Ventes | ❌ **non touchées** |
| Requêtes | **2 `SELECT`** en lecture seule |
| Arbre de travail | ✅ propre, HEAD `ea85e19` |
| `main` | ✅ intacte — `7173923` |

---

**J'attends ton feu vert pour appliquer A1a. Rien ne sera modifié avant.**
