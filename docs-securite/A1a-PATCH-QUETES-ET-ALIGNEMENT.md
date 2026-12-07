# A1a — Patch quêtes permanentes et alignement moral

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `b8e01b3`
**Nature :** **préparation uniquement** — aucun code modifié
**Statut :** diff présenté, **en attente de ton feu vert**

---

# Résumé

| | |
|---|---|
| Périmètre | **2 handlers** : `handleClaimQuest` (permanentes) et `handleChooseMoralAlignment` |
| Fichier | **`src/App.tsx` uniquement** |
| Ventes | **non touchées** — voir §1, la vérification que tu as demandée |
| Quotidiennes | **exclues** |
| Migrations | **aucune** |

**Et une découverte grave du côté des ventes**, qui change la priorité d'A1b.

---

# 1. Les ventes — ce que tu m'as demandé de vérifier

## 1.1 `claim_ledger` ne protège pas `sell_items` — tu avais raison

```bash
grep -c "claim_ledger" 0010_sell_items_shards.sql   →  0
```

**Aucune occurrence.** Mon rapport précédent affirmait le contraire : *« sell_items — anti-doublon ✅ via dismantled_items »*. **C'était faux**, et je n'aurais pas dû l'écrire sans vérifier.

## 1.2 La vraie clé d'idempotence : l'état lui-même

`sell_items` ne s'appuie pas sur un registre. Elle s'appuie sur **le retrait réel de l'objet** :

```sql
SELECT save_json INTO v_save FROM public.heroes WHERE user_id = me FOR UPDATE;

-- Tous les objets doivent exister au sac.
IF EXISTS (SELECT 1 FROM unnest(v_ids) AS wanted(id)
            WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_inv) AS it
                               WHERE it->>'id' = wanted.id)) THEN
  RETURN jsonb_build_object('ok', false, 'error', 'ITEM_NOT_FOUND');
END IF;
...
UPDATE public.heroes
   SET save_json = jsonb_set(save_json, '{inventory}', v_kept, true)
 WHERE user_id = me;
```

**Le serveur relit son propre inventaire, sous verrou `FOR UPDATE`, retire les objets, et crédite.**

## 1.3 Le risque de double crédit — réponse directe

| Étape | Ce qui se passe |
|---|---|
| 1 | Le client envoie `[item_A]` |
| 2 | Le serveur **verrouille**, trouve l'objet, le **retire**, crédite |
| 3 | **La réponse se perd** |
| 4 | Le client fait le repli local : crédite `sellValue`, retire l'objet **localement** |
| 5 | Plus tard, une synchronisation renvoie l'état local |

**Résultat : le serveur a crédité une fois, le local une fois.**

Mais au rechargement suivant, `sell_items` **ne peut plus** créditer une seconde fois : l'objet n'est plus dans l'inventaire serveur → `ITEM_NOT_FOUND`.

### La distinction décisive

| Risque | Verdict |
|---|---|
| **Double crédit serveur** | ❌ **impossible** — `ITEM_NOT_FOUND` au second appel |
| **Double crédit local** (serveur + repli) | ⚠️ **possible**, comme pour les quêtes |
| **Duplication d'objet** | ❌ **impossible** — le serveur a retiré l'original |

**Donc : les ventes sont mieux protégées que les quêtes sur un point** — le serveur ne peut pas double-créditer, parce que le retrait de l'objet est la garde.

**Et pareillement exposées sur l'autre** — le repli local peut créditer en plus.

## 1.4 Mais j'ai trouvé une faille bien plus grave, sans aucun besoin de réponse perdue

### `array_agg` sans `DISTINCT`

```sql
-- 0010, ligne 76
SELECT array_agg(value) INTO v_ids FROM jsonb_array_elements_text(p_items) AS value;
```

**Aucun `DISTINCT`.** Et `p_items` **vient du client**.

### L'exploit, en trois lignes

```json
{ "p_items": ["item_A","item_A","item_A", … jusqu'à 200 fois], "p_mode": "single" }
```

Déroulé dans la boucle de la fonction :

| Étape | Effet |
|---|---|
| Vérification « objet équipé » | passe — `item_A` n'est pas équipé |
| Vérification « objet au sac » | passe — `item_A` **existe bien une fois** |
| Boucle de prix | **200 itérations**, chacune trouve `item_A` → `v_total = 200 × sellValue` |
| Retrait | `NOT (id = ANY(v_ids))` retire **une seule** occurrence |
| Crédit | **200 × sellValue argent** |

**Le contrôle `salvage` plafonne à 5 000 argent par vente.** L'exploit rapporte donc **5 000 argent par appel**, avec **un seul objet**, et **sans aucune panne réseau**.

### Ordre de grandeur

| Élément | Valeur |
|---|---|
| Gain par appel | **5 000 argent** |
| Coût réel | **1 objet**, écoulé **une fois** |
| Ratio | **× 33** sur un objet vert à 158 |

**C'est une faille exploitable directement, aujourd'hui, sans condition.** Elle est plus grave que le double crédit sur réponse perdue que tu me demandais de vérifier.

### Ce que cela change pour A1b

| | |
|---|---|
| A1b tel que prévu | ne corrige **pas** cette faille |
| A1b protégerait | le double crédit local sur réponse perdue |
| **Il faut d'abord** | un `DISTINCT` côté serveur — **migration** |

**Je recommande donc de reporter A1b.** Corriger le repli local d'une vente pendant que la faille d'`array_agg` reste ouverte revient à verrouiller une porte à côté d'une fenêtre brisée.

**Je ne touche à aucune vente, comme demandé.** Je consigne pour arbitrage.

---

# 2. Le diff A1a prévu

## 2.1 Bloc ajouté — après les imports, vers `App.tsx:110`

```ts
/* ------------------------------------------------------------------ */
/* A1a — RÉSULTAT TYPÉ D'UN APPEL SERVEUR DE RÉCOMPENSE                */
/*                                                                    */
/* Les RPC concernées ne lèvent AUCUNE exception SQL : vérifié, zéro   */
/* RAISE EXCEPTION dans 0010, 0011 et 0012. Un refus métier est donc   */
/* TOUJOURS un `ok:false` portant un code de la liste ci-dessous.      */
/*                                                                    */
/* Tout le reste — erreur PostgreSQL, erreur interne, code inconnu,    */
/* absence de réponse — est INCERTAIN. On ne bloque jamais un crédit   */
/* sur une incertitude : c'est la règle « aucune perte ».              */
/* ------------------------------------------------------------------ */
type CallOutcome<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; code: string }
  | { status: 'unreachable' };

/** Codes de refus métier émis par 0010, 0011 et 0012. Liste exhaustive. */
const BUSINESS_REFUSALS = new Set<string>([
  'ALREADY_CLAIMED', 'ALREADY_DECIDED', 'AUTH_REQUIRED', 'BAD_CHOICE',
  'BAD_MODE', 'ITEM_EQUIPPED', 'ITEM_NOT_FOUND', 'NOT_A_BOSS_STAGE',
  'NOT_RECYCLABLE', 'NO_ITEMS', 'NO_VALIDATION_RULE', 'QUEST_NOT_IN_SAVE',
  'SAVE_NOT_FOUND', 'STAGE_NOT_CLEARED', 'TOO_MANY_ITEMS', 'UNKNOWN_QUEST',
  'UNKNOWN_STAGE',
]);

/** Messages affichés au joueur en cas de refus explicite. */
const REFUSAL_LABELS: Record<string, string> = {
  ALREADY_CLAIMED: 'Récompense déjà réclamée.',
  ALREADY_DECIDED: 'Ce choix a déjà été fait pour cette étape.',
  STAGE_NOT_CLEARED: 'Cette étape n’est pas encore terminée.',
  QUEST_NOT_IN_SAVE: 'Quête introuvable sur ce compte.',
  NO_VALIDATION_RULE: 'Quête non validable par le serveur.',
  UNKNOWN_QUEST: 'Quête inconnue du serveur.',
  NOT_A_BOSS_STAGE: 'Cette étape n’accorde pas d’Éclat moral.',
};

/**
 * Classe une réponse RPC en trois issues.
 * @param error   valeur d'erreur de PostgREST (null si la fonction a abouti)
 * @param payload corps renvoyé par la fonction
 */
function classifyRpc<T>(error: unknown, payload: unknown): CallOutcome<T> {
  // Erreur de transport, PostgreSQL ou interne : la fonction n'a pas abouti.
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

## 2.2 `callClaimQuest` — signature modifiée

```diff
   const callClaimQuest = async (
     questId: string
-  ): Promise<{
-    silver: number;
-    rubies: number;
-    shards: number;
-    crystals: Record<string, number>;
-    wallet?: ResourceWalletRow;
-  } | null> => {
+  ): Promise<CallOutcome<QuestRewardPayload>> => {
     const sb = getSupabaseClient();
-    if (!sb) return null;
+    if (!sb) return { status: 'unreachable' };
     try {
       const { data: userData } = await sb.auth.getUser();
-      if (!userData.user) return null;
+      if (!userData.user) return { status: 'unreachable' };
       const { data, error } = await sb.rpc('claim_quest_reward', {
         p_quest_id: questId,
       });
-      if (error) return null;
-      const payload = data as {
-        ok?: boolean; silver?: number; rubies?: number; shards?: number;
-        crystals?: Record<string, number>; wallet?: ResourceWalletRow;
-      } | null;
-      if (!payload?.ok) return null;
-      return {
-        silver: Number(payload.silver) || 0,
-        rubies: Number(payload.rubies) || 0,
-        shards: Number(payload.shards) || 0,
-        crystals: payload.crystals || {},
-        wallet: payload.wallet,
-      };
+      const outcome = classifyRpc<QuestRewardPayload>(error, data);
+      if (outcome.status !== 'ok') return outcome;
+      const r = outcome.data;
+      return {
+        status: 'ok',
+        data: {
+          silver: Number(r.silver) || 0,
+          rubies: Number(r.rubies) || 0,
+          shards: Number(r.shards) || 0,
+          crystals: r.crystals || {},
+          wallet: r.wallet,
+        },
+      };
     } catch {
-      return null;
+      return { status: 'unreachable' };
     }
   };
```

## 2.3 `handleClaimQuest` — le cœur d'A1a

```diff
   const handleClaimQuest = (questId: string) => {
     const q = state.quests.find((item) => item.id === questId);
     if (!q || q.claimed || q.current < q.target) return;
 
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
       // Montants et cristaux : ceux du SERVEUR s'il a répondu.
       const rewardSilver = server ? server.silver : q.rewardSilver;
       …suite inchangée…
```

## 2.4 `callMoralReward` et `handleChooseMoralAlignment`

```diff
-  const callMoralReward = async (stageId, choice):
-    Promise<{ rubies: number; shards: number; wallet?: ResourceWalletRow } | null> => {
+  const callMoralReward = async (stageId, choice):
+    Promise<CallOutcome<MoralRewardPayload>> => {
     const sb = getSupabaseClient();
-    if (!sb) return null;
+    if (!sb) return { status: 'unreachable' };
     …même schéma que callClaimQuest…
   };

   const handleChooseMoralAlignment = (stageId, choice) => {
     void (async () => {
-      const server = await callMoralReward(stageId, choice);
+      const outcome = await callMoralReward(stageId, choice);
+
+      // A1a — refus explicite : aucun crédit, aucun point d'alignement.
+      // Ici AUCUNE exclusion : le choix moral n'a pas de composante
+      // quotidienne, donc aucun risque de faux positif lié au fuseau.
+      if (outcome.status === 'refused') {
+        showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Choix refusé.'}`);
+        setPendingMoralStageId(null);
+        return;
+      }
+
+      const server = outcome.status === 'ok' ? outcome.data : null;
       if (server) applyResourceWallet(server.wallet || null);
       …suite inchangée…
```

## 2.5 Volume exact

| Élément | Lignes |
|---|---|
| Bloc `CallOutcome` + `classifyRpc` + libellés | +62 |
| `callClaimQuest` | ≈ +6 / −14 |
| `handleClaimQuest` | ≈ +9 / −1 |
| `callMoralReward` | ≈ +6 / −12 |
| `handleChooseMoralAlignment` | ≈ +10 / −1 |
| **Total estimé** | **≈ +93 / −28** |

**Fichier unique. Aucun autre fichier touché.**

---

# 3. Tests

## 3.1 Les quatre catégories demandées

| # | Catégorie | Simulation | Attendu |
|---|---|---|---|
| **1** | **Refus métier** | `classifyRpc(null, {ok:false, error:'ALREADY_CLAIMED'})` | **`refused`** → aucun crédit, message |
| **2** | **Panne réseau** | client non configuré · session absente · `catch` | **`unreachable`** → repli |
| **3** | **Erreur interne** | `classifyRpc(new Error('XX000'), null)` | **`unreachable`** → **repli** |
| **4** | **Réponse perdue** | `classifyRpc(null, null)` | **`unreachable`** → repli — **limite déclarée** |

## 3.2 Les cas de robustesse

| # | Test | Attendu |
|---|---|---|
| 5 | Code de refus **inconnu** `{ok:false, error:'XX000'}` | **`unreachable`** → repli |
| 6 | `payload` = `null` brut | `unreachable` → repli |
| 7 | **Quête quotidienne** refusée | **repli conservé** (exclusion §2.3) |
| 8 | **Choix moral** refusé (`ALREADY_DECIDED`) | **aucun crédit, aucun point** |
| 9 | Succès `ok` | crédit **identique** à aujourd'hui |
| 10 | `ok:true` avec `silver` absent | traité comme **0**, pas comme erreur |

## 3.3 Non-régression

| # | Test | Critère |
|---|---|---|
| 11 | `npx tsc -b --noEmit` | 0 erreur |
| 12 | `npm run build` | succès |
| 13 | `git diff` | **aucune ligne** de `handleSellItem`, `handleSellAllCommonRare`, `callSellItems` |
| 14 | `git diff` | **aucune ligne** des crédits de combat (`:696-711`) |
| 15 | `git diff` | **aucune ligne** de `applyResourceWallet` |
| 16 | Statistiques de ta sauvegarde | ATQ 381 · PV 2 361 · DEF 274 · PR 3 502 |
| 17 | Soldes | 13 609 · 256 · 247 · 148 **inchangés** |

## 3.4 Méthode

**Tests unitaires sur `classifyRpc`** — fonction pure, sans réseau, sans écriture, sans donnée réelle. Puis vérifications par `diff` et par le moteur du jeu sur ta sauvegarde.

---

# 4. Ce que je ne fais pas dans A1a

| | |
|---|---|
| Ventes (`handleSellItem`, `handleSellAllCommonRare`) | ❌ **non touchées** |
| `callSellItems` | ❌ **non modifié** |
| Quêtes quotidiennes | ❌ **exclues** |
| Crédits de combat | ❌ intacts |
| `applyResourceWallet` | ❌ intact |
| `player_resources` | ❌ **ni lu, ni écrit** |
| Migration sur `array_agg` | ❌ **hors périmètre** — consignée |
| Migration quelconque | ❌ aucune |
| Déploiement | ❌ aucun |

---

# 5. Points soumis à ton arbitrage

| # | Point | Ma recommandation |
|---|---|---|
| **1** | Le `DISTINCT` manquant sur `array_agg` | **Faille exploitable aujourd'hui.** À traiter avant A1b. Migration séparée. |
| **2** | A1b reporté | Oui — protéger le repli d'une vente pendant que la faille `array_agg` reste ouverte n'apporte presque rien. |
| **3** | Réponse perdue, quêtes et ventes | Limite assumée ; traitée par la conception d'A2. |
| **4** | Fuseau horaire | Consigné pour A3. |

---

## Confirmations

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Ventes | ❌ **non touchées** |
| Requête exécutée | **1 `SELECT`** (`resource_sources`) |
| Arbre de travail | ✅ propre, HEAD `b8e01b3` |
| `main` | ✅ intacte — `7173923` |

---

**J'attends ton feu vert pour appliquer A1a. Rien ne sera modifié avant.**
