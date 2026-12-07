# Audit complémentaire V4 — synchronisation unique et absence de perte

**Date :** 2026-12-07
**Branche :** `arena/562dc403-s-gravare` · HEAD `8e55ec3`
**Mode :** **lecture seule stricte** — aucun fichier modifié, aucune migration, aucune écriture en base, aucun déploiement
**Référence :** `8e55ec3`

---

# SYNTHÈSE — ce que l'audit a trouvé

| Découverte | Portée |
|---|---|
| **5 fonctions serveur** écrivent `heroes`, pas 1 | §1 |
| **`claim_combat_reward` existe, est idempotente, et n'a aucun appelant** | §3 — **c'est la brique manquante** |
| `syncHeroToCloud` écrit **en entier**, `save_json` compris, **sans contrôle** | §2 |
| Elle est appelée **dans un updater** (`App.tsx:938`) | §2 — double `upsert` sous `StrictMode` |
| `computeProgressScore` compte l'inventaire → **vendre fait baisser le score** | §4 |
| `save_snapshots` archivent `OLD.save_json` → **un snapshot antérieur ressuscite l'objet** | §4 |

---

# 1. LES CHEMINS D'ÉCRITURE RÉELLEMENT TROUVÉS

## 1.1 Côté serveur — cinq fonctions

```bash
for f in supabase/migrations/*.sql; do
  grep -qiE "(UPDATE|INSERT INTO) public\.heroes" "$f" && echo "$f"
done
```

| # | Fonction | Fichier:ligne de l'écriture | **Ce qu'elle écrit dans `save_json`** | Idempotence |
|---|---|---|---|---|
| 1 | **`sell_items`** | `0014:152` | `{inventory}` **uniquement** | ❌ aucune |
| 2 | **`claim_quest_reward`** | `0011:154` | `{quests}` (`claimed`), **rien d'autre** | ✅ `claim_ledger` |
| 3 | **`claim_moral_reward`** | `0012:109` | `{decidedBossShards}` | ✅ `claim_ledger` |
| 4 | **`claim_combat_reward`** | `0009:757` | **`{xp}`, `{level}` — `to_jsonb(v_pool)`** | ✅ `claim_ledger` |
| 5 | `archive_hero_save` | `0003:135` | *(trigger `BEFORE UPDATE`)* archive `OLD.save_json` | — |

**Fait mesuré** : `harvest_reserve` (`0009:408`) **n'écrit pas** `heroes` — elle ne touche que `player_reserves` et `player_resources`.

**Fait remarquable** : les quatre fonctions qui écrivent `save_json` **écrivent dans des clés disjointes** :

| Fonction | Clé touchée |
|---|---|
| `sell_items` | `inventory` |
| `claim_quest_reward` | `quests` |
| `claim_moral_reward` | `decidedBossShards` |
| `claim_combat_reward` | `xp`, `level` |

> **Elles ne se marchent jamais dessus. C'est la propriété qui rend la fusion inutile côté serveur.**

## 1.2 Côté client — deux chemins

| # | Fonction | Fichier:ligne | Ce qu'elle envoie | Contrôle |
|---|---|---|---|---|
| **A** | `pushCloudSave` | `cloudSaveService.ts:187` | **`save_json: save` — la sauvegarde entière** | ❌ aucun |
| **B** | `syncHeroToCloud` | `supabaseCloud.ts:66` | **`save_json: state` — la sauvegarde entière** | ❌ **aucun** |

## 1.3 Appelants et déclencheurs

### `pushCloudSave` — 4 appelants, tous dans `useCloudSave.ts`

| Ligne | Déclencheur | Contexte |
|---|---|---|
| `:164` | **autosave après `AUTOSAVE_DELAY_MS = 4000`** | `useEffect` sur `[save]` |
| `:190` | **`syncNow`** | bouton de synchronisation manuelle |
| `:213` | **`importSave`** | import d'une sauvegarde |
| `:88` | résolution de conflit `winner === 'local'` | hydratation initiale |

### `syncHeroToCloud` — 3 appelants

| Fichier:ligne | Déclencheur | Effet de bord |
|---|---|---|
| **`App.tsx:938`** | **victoire de combat, à chaque fin** | **écriture silencieuse, `save_json` entier** |
| `CloudAccountModal.tsx:98` | après connexion | écriture entière |
| `CloudAccountModal.tsx:122` | bouton « sauvegarder » | écriture entière |

## 1.4 L'appel dans un updater — confirmé

**`App.tsx:773`** ouvre `setState((prev) => {`. La ligne **938** s'y trouve :

```ts
      // Opportunistic silent cloud sync if logged in
      syncHeroToCloud(next, computeHeroStats(next)).catch(() => {});
      return next;                                  // 940
    });                                             // 941
```

| Fait | Conséquence |
|---|---|
| `StrictMode` actif (`main.tsx:11`) | React rejoue l'updater **deux fois** en développement |
| `syncHeroToCloud` **async**, appelée **dans** l'updater | **deux `upsert` par victoire** |
| Effet secondaire | deux `save_json` écrits, deux archivages |

---

# 2. LES DÉFAUTS PROUVÉS PAR LE CODE

| # | Défaut | Preuve | Gravité |
|---|---|---|---|
| **D1** | **Deux chemins d'écriture client**, dont un entièrement non contrôlé | `supabaseCloud.ts:66` | 🔴 |
| **D2** | **`syncHeroToCloud` appelée dans un updater** → double écriture sous `StrictMode` | `App.tsx:773` / `:938` | 🟠 |
| **D3** | **Aucun contrôle d'ancienneté** sur `pushCloudSave` | `cloudSaveService.ts:206` — `upsert(..., {onConflict:'user_id'})` | 🔴 |
| **D4** | **`computeProgressScore` compte l'inventaire** → vendre fait baisser le score | `cloudSaveService.ts:52` | 🔴 |
| **D5** | **`resolveSaveConflict` élit par score**, pas par version | `cloudSaveService.ts:76` | 🔴 |
| **D6** | **`save_snapshots` archivé à chaque écriture** → un snapshot antérieur contient l'objet vendu | `0003:135` | 🔴 |
| **D7** | **`claim_combat_reward` sans appelant** — les combats créditent **localement** | `grep -rc` → 0 | 🔴 |
| **D8** | **`syncHeroToCloud` met `save_json: state` entier** — écrase les écritures serveur de `claim_quest_reward`, `claim_moral_reward` | `supabaseCloud.ts:81` | 🔴 |

> **D8 est le plus profond** : un combat qui écrase `save_json` **annule aussi** `{quests: claimed}`, `{decidedBossShards}`, `{inventory}` écrits par le serveur. **Toute fonction serveur qui modifie `save_json` est défaite par la synchro suivante.**

---

# 3. LE SCÉNARIO PRIORITAIRE — A vend, B combat

## 3.1 Ce qui se passe aujourd'hui

```
A (serveur, sell_items)   : inventory -= objet, player_resources.silver += 158
A (client, autosave)      : pushCloudSave → save_json = A_entier
B (client, combat)        : LOCAL xp += 500, puis syncHeroToCloud → save_json = B_entier
                            ↑ B_entier ne contient PAS la vente de A  → vente annulée
```

| Perte | |
|---|---|
| La vente de A | **annulée** dans `save_json` |
| Le gain de B | conservé |
| `player_resources` | **contient toujours +158** → **divergence** entre `save_json` et le portefeuille |

> **Aucune fusion n'aurait suffi : le problème n'est pas la fusion, c'est que `save_json` soit écrit en entier.**

## 3.2 L'architecture correcte — demandée, déjà écrite, non branchée

**`claim_combat_reward` fait exactement ce que tu décris :**

| Ta demande | `claim_combat_reward` |
|---|---|
| Identifiant d'opération unique | **`p_combat_id uuid`** |
| Déduplication des reprises | **`INSERT INTO claim_ledger … EXCEPTION unique_violation → ALREADY_CLAIMED`** |
| Application atomique | **une transaction** |
| Calcul serveur | `campaign_stages.reward_xp × mult` — **le client ne prouve rien** |
| Écrit dans `save_json` **seulement ce qui lui appartient** | **`{xp}`, `{level}` — rien d'autre** |

> **C'est la fusion par clé disjointe : chaque fonction n'écrit que sa clé. Il n'y a donc rien à fusionner.**

## 3.3 La correction, et ce qu'elle exige

| # | Mesure | Effet |
|---|---|---|
| **1** | **Brancher `claim_combat_reward`** | le combat devient une **opération serveur idempotente**, comme la vente |
| **2** | **Supprimer `syncHeroToCloud`** | ferme D1, D2, D8 |
| **3** | **`pushCloudSave` n'envoie plus `save_json`** | voir §5 — c'est la clé de tout |

## 3.4 ⚠️ Correction de `claim_combat_reward` avant branchement

**`0009:759`** — `jsonb_set(save_json, '{xp}', to_jsonb(v_pool), true)` — écrit une valeur **ABSOLUE** lue dans `hero_xp`.

| Situation | Effet |
|---|---|
| Client et serveur d'accord | correct |
| **Client a un `xp` local plus récent** | **le serveur l'écrase** |
| Deux combats rapprochés | le second écrase le premier **si `hero_xp` n'a pas suivi** |

**Ce n'est pas un bug du serveur — c'est `hero_xp` qui fait foi. Mais il faut le vérifier avant branchement** : si `hero_xp` est **désynchronisé** du local, brancher `claim_combat_reward` **écraserait** la progression affichée.

**Contrôle obligatoire (T63)** : comparer `hero_xp.xp` à `save_json.xp` **avant** de brancher.

---

# 4. CE QUI NE PEUT PAS ÊTRE UNE SOLUTION

| Proposition | Pourquoi elle est rejetée |
|---|---|
| **`Math.max` sur les soldes** | **double-compte** si le serveur a déjà crédité. Ne dit rien de l'**origine** du gain |
| **Union des inventaires** | **ressuscite les objets vendus** — exactement l'interdit n°4 |
| **`STALE_SAVE` seul** | transforme une perte silencieuse en **perte signalée** — mais la perte demeure |
| **Comparer `saveRev` côté client** | un client forgé l'ignore |
| **`computeProgressScore` enrichi** | utilise le score comme mécanisme de sécurité — interdit |

> **Aucune de ces cinq approches ne satisfait tes cinq exigences simultanément.**

---

# 5. L'ARCHITECTURE RECOMMANDÉE

## 5.1 Le principe

> **`save_json` n'est plus jamais écrit en entier par le client.**
> **Chaque opération a une fonction serveur idempotente qui n'écrit QUE ses propres clés.**

## 5.2 La table des écritures, après V4

| Clé de `save_json` | Écrite par | Idempotence |
|---|---|---|
| `inventory` | **`sell_items_idem`** *(A1b)* | `sale_ledger` |
| `xp`, `level` | **`claim_combat_reward`** *(brancher)* | `claim_ledger` |
| `quests` | **`claim_quest_reward`** *(existant)* | `claim_ledger` |
| `decidedBossShards` | **`claim_moral_reward`** *(existant)* | `claim_ledger` |
| **Tout le reste** (nom, clan, montures, chat…) | **`push_profile`** — *ne touche pas aux clés ci-dessus* | `save_rev` |
| `silver`, `rubies`, `soulShards` (dans `save_json`) | **le serveur**, dérivé de `player_resources` | — |

## 5.3 `push_profile` — remplacer `pushCloudSave` et `syncHeroToCloud`

```sql
-- PROPOSITION — non créée
CREATE OR REPLACE FUNCTION public.push_profile(
  p_base_rev bigint,
  p_profile  jsonb,        -- le save SANS les clés serveur
  p_hero     jsonb         -- colonnes publiques (nom, clan, niveau, stats)
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  me    uuid := auth.uid();
  v_rev bigint;
  v_cur jsonb;
  v_new jsonb;
BEGIN
  IF me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
  END IF;

  SELECT save_rev, save_json INTO v_rev, v_cur
    FROM public.heroes WHERE user_id = me FOR UPDATE;

  IF v_rev IS NOT NULL AND p_base_rev <> v_rev THEN
    RETURN jsonb_build_object('ok', false, 'error', 'STALE_SAVE', 'save_rev', v_rev);
  END IF;

  -- Les clés serveur sont REJOUÉES depuis l'état courant :
  -- le client ne peut ni les écraser, ni les falsifier.
  v_new := v_cur
           - 'inventory' - 'xp' - 'level' - 'quests' - 'decidedBossShards'
           - 'silver' - 'rubies' - 'soulShards' - 'honor'
           || p_profile;                    -- ses propres champs seulement

  -- Puis on réinjecte les clés serveur, intactes.
  v_new := v_new || jsonb_build_object(
    'inventory',        coalesce(v_cur->'inventory', '[]'::jsonb),
    'xp',               coalesce(v_cur->'xp', '0'::jsonb),
    'level',            coalesce(v_cur->'level', '1'::jsonb),
    'quests',           coalesce(v_cur->'quests', '[]'::jsonb),
    'decidedBossShards',coalesce(v_cur->'decidedBossShards', '[]'::jsonb)
  );

  UPDATE public.heroes
     SET save_json = v_new,
         save_rev  = coalesce(v_rev, 0) + 1,
         updated_at = now()
   WHERE user_id = me;

  RETURN jsonb_build_object('ok', true, 'save_rev', coalesce(v_rev, 0) + 1);
END;
$fn$;

REVOKE ALL ON FUNCTION public.push_profile(bigint, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_profile(bigint, jsonb, jsonb) TO authenticated;

-- LA mesure qui rend tout effectif :
REVOKE INSERT, UPDATE, DELETE ON public.heroes FROM anon, authenticated;
```

## 5.4 Pourquoi cette architecture satisfait les cinq exigences

| Exigence | Mécanisme |
|---|---|
| **1. Aucune sauvegarde récente n'en écrase une plus récente** | `p_base_rev <> save_rev` ⇒ **refus** |
| **2. Aucun gain de combat perdu quand un autre appareil vend** | le combat passe par `claim_combat_reward` (**clé `xp`**), la vente par `sell_items_idem` (**clé `inventory`**) — **clés disjointes** ; `push_profile` **ne touche ni l'une ni l'autre** |
| **3. Aucun gain crédité deux fois** | `claim_ledger` + `sale_ledger` |
| **4. Aucun objet vendu ressuscité** | `inventory` **n'est jamais** dans `p_profile` ; il est **réinjecté depuis `v_cur`** |
| **5. Aucun chemin client ne contourne** | `REVOKE UPDATE ON heroes` — **seul `push_profile` écrit** |

> **L'exigence 4 est structurellement garantie** : le client **ne peut pas** envoyer `inventory`. Ce n'est pas un filtre, c'est une **absence de champ**.

## 5.5 `StrictMode` — démonstration

| Chemin | Safe ? |
|---|---|
| `claim_combat_reward` dans un updater | ❌ **non** — excepté : `claim_ledger` **déduplique** le second appel |
| `sell_items_idem` dans un updater | ❌ **non** — excepté : `sale_ledger` **déduplique** |
| `push_profile` dans un updater | ❌ **non** — excepté : le second appel porte **la même `p_base_rev`** ⇒ `STALE_SAVE` (pas de double écriture) |

**Mais la correction propre est ailleurs :**

> **Aucune opération d'écriture ne doit être déclenchée depuis un updater.** Les fonctions ci-dessus **survivent** à un double appel, mais par **chance** — la déduplication est une coïncidence heureuse, pas un contrat.

**Règle d'implémentation :** les effets de bord vont dans un **`useEffect` sur `[state]`**, jamais dans l'updater. `App.tsx:938` **doit être déplacé**, et `syncHeroToCloud` **supprimé**.

**Test T60** : compter les requêtes HTTP sous `StrictMode` — **1 attendu par action**.

---

# 6. OBJETS VENDUS ET RESTAURATION

## 6.1 L'audit de `purgeSoldItems`

**5 chemins à couvrir :**

| # | Chemin | Fonction | `purgeSoldItems` nécessaire ? |
|---|---|---|---|
| 1 | **Import de sauvegarde** | `importSave` (`useCloudSave.ts:213`) | ✅ **oui** — mais **inutile après V4** : `inventory` n'est plus client |
| 2 | **Conflit `STALE_SAVE`** | `onApplyCloudSave` | ✅ oui — idem |
| 3 | **Restauration de snapshot** | `listSaveSnapshots` → adoption | ✅ **oui — critique** |
| 4 | **Synchronisation entre appareils** | `push_profile` | ❌ **non** — `inventory` réinjecté du serveur |
| 5 | **Reprise après déconnexion** | `resumeLots` | ✅ déjà couvert par `appliedSaleIds` |

> **Avec V4 complet, `purgeSoldItems` devient inutile sur les chemins 1, 2 et 4** : `inventory` n'est **jamais** fourni par le client. Il ne reste que la **restauration de snapshot** (3).

## 6.2 La restauration de snapshot — le seul chemin restant

**`save_snapshots` archive `OLD.save_json`** (`0003:135`). Un snapshot antérieur contient l'objet.

```sql
-- PROPOSITION — non créée
CREATE OR REPLACE FUNCTION public.restore_snapshot(p_snapshot_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  me      uuid := auth.uid();
  v_snap  jsonb;
  v_sold  text[];
BEGIN
  IF me IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED'); END IF;

  SELECT s.save_json INTO v_snap
    FROM public.save_snapshots s
   WHERE s.id = p_snapshot_id AND s.user_id = me;     -- ← contrôle d'identité

  IF v_snap IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SNAPSHOT_NOT_FOUND');
  END IF;

  -- Aucun objet vendu ne revient, même depuis une archive.
  SELECT coalesce(array_agg(x), '{}')
    INTO v_sold
    FROM public.sale_ledger l, unnest(l.item_ids) AS x
   WHERE l.user_id = me AND l.status = 'done';

  UPDATE public.heroes
     SET save_json = jsonb_set(
           v_snap, '{inventory}',
           coalesce((SELECT jsonb_agg(it) FROM jsonb_array_elements(v_snap->'inventory') AS it
                      WHERE NOT (it->>'id' = ANY (v_sold))), '[]'::jsonb),
           true),
         save_rev = coalesce(save_rev, 0) + 1,
         updated_at = now()
   WHERE user_id = me;

  RETURN jsonb_build_object('ok', true);
END;
$fn$;
```

**Trois protections dans cette fonction :**

| Protection | Mécanisme |
|---|---|
| **Identité** | `AND s.user_id = me` — un joueur ne restaure **que** ses archives |
| **Objets vendus** | filtre par `sale_ledger.item_ids` |
| **Révision** | `save_rev + 1` — **une restauration ne fait jamais régresser la révision** |

## 6.3 Les ventes antérieures à `sale_ledger` — je ne prétends rien

> **Le registre ne peut pas prouver des ventes qu'il ne contient pas.**

| Période | Objets vendus | Couvert ? |
|---|---|---|
| **Après `0015`** | tracés dans `sale_ledger` | ✅ **prouvables** |
| **Avant `0015`** | **aucune trace** | ❌ **non prouvables** |

**Stratégie pour l'antérieur — trois options :**

| Option | Effet | Risque |
|---|---|---|
| **A. Ne rien faire** | un snapshot pré-`0015` peut ressusciter un objet vendu avant | 🟠 assumé |
| **B. Figer les snapshots antérieurs** (`created_at < date de 0015` non restaurables) | ferme le trou | **perd une possibilité de récupération** — contraire à « aucune perte » |
| **C. Restauration avec avertissement explicite** | le joueur est **informé** que des objets vendus avant la migration pourraient réapparaître | ✅ **recommandée** |

**Recommandation : C.** On ne peut pas prouver, **donc on ne prétend pas** — on **informe**.

## 6.4 Ce qui doit être validé côté serveur — obligatoirement

| # | Validation | Pourquoi serveur |
|---|---|---|
| 1 | **Propriété du registre** (`user_id = auth.uid()`) | le client ne doit pas lire les ventes d'autrui |
| 2 | **Filtre des objets vendus** à la restauration | un client ne doit pas **décider** quels objets reviennent |
| 3 | **`save_rev`** — lecture et incrément | le client ne doit pas **imposer** une révision |
| 4 | **Contenu des clés serveur** (`inventory`, `xp`, `quests`) | le client ne doit **jamais** les fournir |
| 5 | **Calcul des récompenses** (`claim_*`) | déjà le cas — le client envoie un **identifiant**, pas un montant |

---

# 7. RÉVISION SERVEUR — vérifications

| # | À vérifier | État actuel | **Après V4** |
|---|---|---|---|
| 1 | `save_rev` **exclusivement** contrôlé par le serveur | ❌ n'existe pas | ✅ **incrémenté uniquement dans `push_profile` et `restore_snapshot`** |
| 2 | Aucun client n'impose une révision | ❌ | ✅ `p_base_rev` n'est qu'une **précondition**, jamais une valeur écrite |
| 3 | Tous les chemins utilisent le contrôle | ❌ **2 chemins, 0 contrôle** | ✅ **1 chemin, `REVOKE UPDATE`** |
| 4 | Conflits détectés **sans supprimer la progression** | ❌ `STALE_SAVE` perd | ✅ **clés disjointes** : rien à perdre |
| 5 | Restaurations ne font pas régresser la révision | ❌ | ✅ `save_rev + 1` |

> **Le point 4 est le gain principal** : avec des **clés disjointes**, il n'y a **plus de conflit à arbitrer**. Le combat écrit `xp`, la vente écrit `inventory`, `push_profile` écrit le reste. **Aucune fusion n'est nécessaire parce qu'aucune clé n'est partagée.**

---

# 8. MIGRATIONS NÉCESSAIRES — **sans les créer**

| # | Migration | Contenu | Bloquant |
|---|---|---|---|
| **1** | `0016_combat_reward_wiring.sql` | `claim_combat_reward` : **vérification `hero_xp`/`save_json`** avant usage | ✅ |
| **2** | `0017_push_profile.sql` | `save_rev` (colonne), `push_profile`, **`REVOKE UPDATE ON heroes`** | ✅ |
| **3** | `0018_restore_snapshot.sql` | `restore_snapshot` avec filtre `sale_ledger` | ✅ |

**Chacune avec son `_down`.** Aucune n'est créée.

**Dépendance** : `0017` exige `0015` (`sale_ledger`) pour `0018`. **Les trois doivent être pensées ensemble.**

---

# 9. TESTS — 22 nouveaux (77 au total)

## 9.1 Concurrence

| # | Préconditions | Opérations | Attendu | **Preuve observable** |
|---|---|---|---|---|
| **T59** | A: 1 objet · B: 1 combat | **simultanés** | vente créditée · combat crédité | `player_resources.silver` +158 **et** `hero_xp.xp` +500 |
| **T60** | idem | sous **`StrictMode`** | **1 requête par action** | compteur réseau du navigateur |
| **T61** | deux combats | simultanés | 2 gains, **2 lignes** `claim_ledger` | `select count(*) from claim_ledger where claim_kind='combat'` |
| **T62** | deux ventes | simultanées | 2 crédits, 2 lignes `sale_ledger` | `select count(*) from sale_ledger` |
| **T63** | `hero_xp.xp ≠ save_json.xp` | lecture | **écart détecté** | comparaison avant branchement |
| **T64** | réponse perdue après validation | rejeu même id | **1 crédit** | `claim_ledger` : **1 ligne** |
| **T65** | même `p_combat_id` rejoué | 2 appels | **`ALREADY_CLAIMED`** | `hero_xp.xp` inchangé |
| **T66** | même `sale_id` rejoué | 2 appels | payload identique | `sale_ledger` : **1 ligne** |

## 9.2 Restauration

| # | Préconditions | Opérations | Attendu | **Preuve** |
|---|---|---|---|---|
| **T67** | objet vendu après `0015` | restauration d'un snapshot antérieur | objet **absent** | `save_json.inventory` sans l'id |
| **T68** | idem | `restore_snapshot(id d'un autre joueur)` | **`SNAPSHOT_NOT_FOUND`** | `save_json` **inchangé** |
| **T69** | objet vendu **avant** `0015` | restauration | **avertissement affiché**, objet peut revenir | journal, **limite déclarée** |
| **T70** | import de sauvegarde | `push_profile` avec `inventory` dans `p_profile` | **`inventory` ignoré** | `save_json.inventory` **identique** au serveur |

## 9.3 Hors ligne / reconnexion

| # | Préconditions | Opérations | Attendu | **Preuve** |
|---|---|---|---|---|
| **T71** | A et B hors ligne, **chacun** vend | reconnexion | 2 ventes | 2 lignes `sale_ledger` |
| **T72** | A hors ligne : vente | reconnexion | `claim_*` replay, **aucune perte** | `sale_ledger` + `player_resources` |
| **T73** | B hors ligne : combat | reconnexion | `claim_combat_reward` appelé | `claim_ledger` |
| **T74** | `p_base_rev` périmée | `push_profile` | **`STALE_SAVE`** | `save_json` **inchangé** |
| **T75** | `save_rev` régression tentée | `restore_snapshot` | `save_rev + 1` | `select save_rev` |
| **T76** | `authenticated` | `PATCH /heroes` | **`42501`** | `REVOKE` effectif |
| **T77** | `syncHeroToCloud` supprimée | `grep -rn` | **0 occurrence** | preuve de code |

## 9.4 Déclaration

> **Aucun de ces 77 tests n'a été exécuté.** `push_profile`, `save_rev`, `restore_snapshot` et `sale_ledger` **n'existent pas**. Tout résultat est une **prédiction**.

---

# 10. LIMITES QUI RESTENT OUVERTES

| # | Limite | Statut |
|---|---|---|
| **L1** | **Ventes antérieures à `0015` non prouvables** | 🟠 **structurel** — option C : avertissement |
| **L2** | `claim_combat_reward` écrit `xp` en **absolu** depuis `hero_xp` | 🟠 **à vérifier avant branchement (T63)** |
| **L3** | `syncHeroToCloud` reste présente tant que non supprimée | 🔴 **condition M1** |
| **L4** | `archive_hero_save` ne discrimine pas l'origine | 🟢 sans conséquence |
| **L5** | `pick_*` — pas de limite haute de niveau | 🟢 hors périmètre |
| **L6** | `push_profile` doit énumérer les clés serveur — **une clé oubliée = une faille** | 🟠 **test T70 par clé** |

**L6 mérite d'être dit** : la liste des clés serveur (`inventory`, `xp`, `level`, `quests`, `decidedBossShards`, `silver`, `rubies`, `soulShards`, `honor`) doit être **exhaustive**. **Une clé oubliée redevient écrivable par le client.** D'où un test **par clé**.

---

# 11. CONCLUSION

> ## 🟠 **ARCHITECTURE VIABLE — 3 conditions bloquantes avant implémentation**

| # | Condition | Raison |
|---|---|---|
| **1** | **Supprimer `syncHeroToCloud`** et rediriger ses **3 appelants** | sinon **deux chemins**, et toutes les protections sont contournées |
| **2** | **Brancher `claim_combat_reward`**, après vérification `hero_xp` (T63) | sinon les combats restent **locaux**, donc perdus à chaque synchro |
| **3** | **`push_profile` ne reçoit jamais `inventory`** — la liste de clés doit être exhaustive | sinon un objet vendu peut revenir |

**Ce que cette architecture apporte, et que rien d'autre n'apportait :**

| Ta contrainte | Mécanisme |
|---|---|
| Aucun gain de combat perdu | **clés disjointes** — la vente n'écrit pas `xp` |
| Aucun objet ressuscité | **`inventory` absent de `p_profile`** — ce n'est pas un filtre, c'est une **absence** |
| Aucun double crédit | `claim_ledger` + `sale_ledger` |
| Aucun chemin non protégé | **`REVOKE UPDATE ON heroes`** |
| `StrictMode` | **1 requête par action** — et les effets sortent des updaters |

**Et une découverte qui simplifie tout :**

> **Les quatre fonctions serveur écrivent déjà dans des clés disjointes.** **Il n'y a pas de fusion à inventer : il suffit d'empêcher le client d'écrire.**

---

## Confirmations

| | |
|---|---|
| Mode | **lecture seule stricte** |
| Fichiers modifiés | ❌ **aucun** |
| Migration créée / appliquée | ❌ **aucune** |
| Écriture en base | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `0014`, `claim_ledger`, A1a, quêtes, combats, récompenses, soldes | ✅ **intacts** |
| `syncHeroToCloud` | ✅ **non supprimée** — l'audit la documente, aucune modification |
| Arbre | ✅ HEAD `8e55ec3` |

**Aucun des 77 tests n'a été exécuté.** Les recensements et défauts (§1, §2, §3, §6.1) sont **mesurés** ; l'architecture est une **proposition**.

---

**J'attends ton autorisation explicite avant toute implémentation.**
