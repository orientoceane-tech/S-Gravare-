# A1 — Procédure de sauvegarde et patch préparé

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · HEAD `58a5683`
**Nature :** **préparation uniquement** — aucun code modifié
**Statut :** en attente de ta confirmation finale après comparaison des soldes

---

# PARTIE 1 — Exporter la sauvegarde sur Android, sans console

## 1.1 Bonne nouvelle : le jeu a déjà un export intégré

**Tu n'as pas besoin de la console.** En cherchant, j'ai trouvé une fonction d'export que j'avais manquée : le **« Code de transfert »** (`encodeTransferCode`, `saveMigration.ts:230`).

```ts
export function encodeTransferCode(save: VersionedSave): string {
  const payload = { ...save, saveVersion, saveUpdatedAt };
  return btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
}
```

**Ce que cela signifie :** `...save` encode **la sauvegarde complète**, tous les champs, y compris les monnaies, l'équipement, la progression. Ce n'est pas un identifiant — c'est la copie de tes données.

**C'est un meilleur outil qu'une commande de console**, pour trois raisons :

| | Console `localStorage` | Code de transfert |
|---|---|---|
| Fonctionne sur Android | ❌ souvent non | ✅ oui |
| Passe par le code du jeu | non | ✅ oui |
| Risque de fausse manœuvre | élevé | nul |

## 1.2 Procédure — « Copier mon Code Héros »

**Étape 1.** Ouvre le jeu : **https://s-gravare.vercel.app**

**Étape 2.** Ouvre le panneau **Compte Cloud** :
- sur mobile : le bouton ☁️ **Cloud** de la barre supérieure, ou **« Compte Cloud »** dans le menu de statut ;
- sur ordinateur : le bouton ☁️ **« Cloud »** en haut à droite.

**Étape 3.** Section **« 1. Transfert Rapide Mobile ↔ PC »** → bouton **« Copier mon Code Héros »**.

**Étape 4.** Colle ce code dans un endroit sûr : une note, un message à toi-même, un fichier. **C'est long** (plusieurs milliers de caractères) — c'est normal.

**Étape 5.** Conserve aussi le **texte du bouton après le clic** : il doit afficher **« Code Copié ! »**.

## 1.3 ⚠️ Un défaut à connaître, et comment le contourner

```ts
// CloudAccountModal.tsx:147
navigator.clipboard?.writeText(encoded);
setCopiedCode(true);
```

**Le `?.` masque l'échec.** Sur Android, `navigator.clipboard` peut être absent ou refusé hors HTTPS certain. Dans ce cas :

- **rien n'est copié** ;
- **le bouton affiche quand même « Code Copié ! »**.

**Tu croirais avoir un export, et tu n'aurais rien.**

### La parade, sans modifier le jeu

L'application web **Whisper Board transcription n'est pas nécessaire** — voici la méthode fiable :

1. clique sur **« Copier mon Code Héros »** ;
2. ouvre un champ de texte **quelconque** sur ton téléphone — un brouillon de message, une note, la barre d'adresse ;
3. fais un **appui long → Coller**.

| Résultat | Conclusion |
|---|---|
| Le code apparaît | ✅ **l'export est valide**, conserve-le |
| Rien ne colle (champ vide) | ❌ **la copie a échoué** → utilise la méthode 1.4 |

**C'est ce test qui prouve l'export, pas le message du bouton.**

## 1.4 Méthode de secours — si le presse-papiers échoue

**L'historique de sauvegarde** est le second filet.

Dans le même panneau, section **« Historique de sauvegarde »** → **« Voir »**. Tu obtiendras la liste des 10 dernières versions côté serveur, avec leur date, et un bouton de restauration.

**Ce n'est pas équivalent** à l'export : l'historique ne contient que ce qui **a atteint le serveur**. Mais couplé au bouton de synchronisation, il couvre le cas où l'export échoue.

**Ordre recommandé dans ce cas :**
1. cliquer **« Sauvegarder maintenant »** dans le badge ☁️ (ou « Réessayer » s'il est en rouge) ;
2. attendre que le badge affiche **« Sauvegardé il y a quelques secondes »** ;
3. alors seulement, l'historique contient ta progression à jour.

## 1.5 Ce que je fais de mon côté

En parallèle, **en lecture seule** (aucune écriture, aucune migration) :

```sql
select user_id, resource_id, amount, updated_at
  from public.player_resources
 order by user_id, resource_id;
```

Puis je te donne le relevé. **Tu compares avec ton écran** :

| Ressource | Attendu |
|---|---|
| Argent | 7 809 |
| Diamants | 201 |
| Éclats | 111 |
| Honneur | 148 |

**Si un écart apparaît, on l'explique avant A1.** Un écart n'est pas bloquant en soi — mais il faut savoir lequel des deux soldes est juste.

---

# PARTIE 2 — Le patch A1, préparé et non appliqué

## 2.1 Portée

| | |
|---|---|
| Fichier modifié | **`src/App.tsx` uniquement** |
| Fonctions touchées | 3 (`callMoralReward`, `callSellItems`, `callClaimQuest`) + 4 handlers |
| Migrations | **aucune** |
| Crédits de combat | **intacts** (`App.tsx:696-711` non touché) |
| `applyResourceWallet` | **intact** |
| Persistance locale / cloud | **intacte** |

## 2.2 Le type de retour

```ts
type CallOutcome<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; reason: string }
  | { status: 'unreachable' };
```

## 2.3 Les trois issues, exactement définies

C'est le point que tu as souligné. Voici la correspondance précise entre chaque situation du code et chaque issue.

### `ok` — le serveur a crédité

`error === null` **et** `payload.ok === true`.

### `refused` — le serveur a dit non, et ce refus est certain

| Situation dans le code | Issue | Raison |
|---|---|---|
| `error !== null` → **erreur PostgreSQL** | `refused` | la RPC existe et s'est exécutée, elle a rejeté |
| `payload?.ok === false` avec `payload.error` | `refused` | refus métier explicite (0011, 0012, 0010) |

### `unreachable` — on ne peut pas savoir

| Situation dans le code | Issue | Raison |
|---|---|---|
| `getSupabaseClient()` → `null` | `unreachable` | pas de configuration, aucun appel |
| `userData.user` → `null` | `unreachable` | pas de session |
| `catch` (réseau, timeout, JSON) | `unreachable` | le serveur n'a pas répondu |

### Pourquoi cette répartition

**Un refus métier des RPC existantes est formel.** `claim_quest_reward` recalcule l'objectif depuis les compteurs de la base — il ne dépend pas de ce que le client affirme. `claim_moral_reward` et `sell_items` refusent un doublon par clé primaire. Un `ok: false` n'est donc **jamais** un aléa.

**Une erreur PostgreSQL est aussi formelle**, pour la même raison : la fonction s'est exécutée.

**Tout le reste est incertain, donc toléré.** C'est ta condition 3.

### Fiabilité technique

`getSupabaseClient()` renvoie `null` quand le client n'est pas configuré — **déterminable localement**, sans réseau. Aucun appel sortant n'a lieu dans ce cas.

## 2.4 Effet sur chaque handler

| Issue | Comportement |
|---|---|
| `ok` | crédit avec **les montants du serveur** — inchangé |
| `refused` | **aucun crédit local** + message clair (`⚠️ Récompense déjà réclamée`, `⚠️ Objectif non atteint`) |
| `unreachable` | **repli actuel conservé à l'identique** — hors ligne préservé |

**Condition 2 satisfaite** : un refus n'accorde rien.
**Condition 3 satisfaite** : une panne conserve le repli.

## 2.5 Une décision que je soumets

Sur `refused` pour une **vente**, l'objet reste dans l'inventaire (aucune suppression). Le joueur peut réessayer.

Cela ne crée **aucune perte** : ni l'objet ni l'argent ne bougent. C'est le comportement actuel du chemin `ok`, transposé au refus.

---

# PARTIE 3 — Tests prévus

## 3.1 Les trois scénarios que tu as demandés

| # | Scénario | Réglage | Attendu |
|---|---|---|---|
| **1** | `ok` | serveur joignable, action valide | crédit identique à aujourd'hui |
| **2** | `refused` | quête déjà réclamée / objet absent | **aucun crédit**, message clair |
| **3** | `unreachable` | client non configuré, ou réseau coupé | **repli local conservé** |

## 3.2 Non-régression

| # | Test | Critère |
|---|---|---|
| 4 | `npx tsc -b --noEmit` | 0 erreur |
| 5 | `npm run build` | succès |
| 6 | Ta sauvegarde réelle | ATQ 381 · PV 2 361 · DEF 274 · PR 3 502, **identiques** |
| 7 | Soldes après A1 | 7 809 · 201 · 111 · 148, **identiques** |
| 8 | Rechargement après A1 | progression intacte |
| 9 | Crédits de combat | **aucune ligne touchée** (vérifié par `diff`) |
| 10 | `localStorage` et cloud | **aucune ligne touchée** (vérifié par `diff`) |

## 3.3 Comment je simule le scénario 3 sans réseau

Le repli se déclenchant sur `unreachable`, je le teste en appelant les handlers avec un client non configuré — état atteignable par construction, sans couper le réseau. **Aucun test ne modifie de données.**

---

# PARTIE 4 — Ce que je ne fais pas

| | |
|---|---|
| Modifier le code maintenant | ❌ **non — j'attends ta confirmation** |
| Passer une migration | ❌ non |
| Écrire en base | ❌ non, aucun `EXECUTE` |
| Déployer | ❌ non |
| Toucher `save_json` | ❌ non |
| Toucher Trône · clan · pureté · corruption · Citadelle | ❌ non |
| Toucher aux crédits de combat | ❌ non |
| Toucher à `src/` hors `App.tsx` | ❌ non |

---

# PARTIE 5 — Ce dont j'ai besoin de toi

| # | Élément |
|---|---|
| **1** | Le **résultat du test de collage** (§1.3) : le code se colle-t-il, oui ou non ? |
| **2** | Ton **accord sur la cartographie des trois issues** (§2.3) — c'est le cœur du patch |
| **3** | Ta **comparaison des soldes** — 7 809 · 201 · 111 · 148, vérifiés à l'écran |

**Dès que j'ai ces trois éléments, j'applique A1 et je présente les tests.**

---

## Confirmations

| | |
|---|---|
| Code modifié | ❌ **aucun** |
| Migration Supabase | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| `save_json` verrouillé | ❌ non |
| Arbre de travail | ✅ propre, HEAD `58a5683` |
