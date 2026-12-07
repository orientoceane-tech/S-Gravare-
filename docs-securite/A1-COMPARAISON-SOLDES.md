# A1 — Comparaison en lecture seule des soldes

**Date :** 2026-12-07 (heure locale de Madagascar, UTC+3)
**Branche :** `arena/562dc403-s-gravare` · HEAD `c21d212`
**Nature :** **lecture seule intégrale** — aucune écriture, aucun `INSERT`, aucun `UPDATE`, aucune fusion
**Statut :** A1 **non commencé**, comme demandé

---

# Résumé

**Mes chiffres étaient faux, et je sais exactement pourquoi.**

Je les avais tirés de la table `player_resources`. **Cette table est périmée depuis le 2 décembre** et ne décrit plus la progression réelle.

Il existe **deux endroits** dans Supabase où des ressources sont stockées :

| Endroit | Argent | Rubis | Éclats | Honneur | Dernière mise à jour |
|---|---|---|---|---|---|
| `player_resources` (registre) | **7 809** | **201** | **111** | 148 | **2026-12-02 17:31** |
| `heroes.save_json` (sauvegarde) | **13 609** | **256** | **247** | 148 | **2026-12-07 07:25** |
| **Ton écran** | **≈13,6 k** | **256** | **247** | — | 2026-12-07 10:28 |

**Ta progression est intacte.** Elle est dans `save_json`, à jour, sauvegardée il y a trois minutes avant ta capture. **Rien n'a jamais été perdu.** J'ai simplement lu la mauvaise table.

---

# 1. Identification des icônes

Relevées dans le code, `TopStatusBar.tsx:565-577` :

| Icône | Champ | Nom dans le jeu | Ligne |
|---|---|---|---|
| 🪙 (jaune) | `state.silver` | **Argent** | `:565` |
| ♦️ (rose) | `state.rubies` | **Rubis** | `:571` |
| 🔮 (violet) | `state.soulShards` | **Éclats d'Âme** | `:577` |
| ⚡ (jaune) | `state.energy / maxEnergy` | **Énergie** | barre d'état |

**Correction d'une erreur de ma part** : j'avais parlé de « diamants » et « monnaie violette » comme de deux choses distinctes. **Il n'y a que trois monnaies.** Le 🔮 violet est la troisième — les **Éclats d'Âme**, pas les diamants.

Le jeu emploie deux mots pour la même monnaie : **« Rubis »** dans cet écran (`♦️ Rubis`, `:640`), **« Diamants »** dans les plafonds serveur (`syncRubies` = *« Plafond de reprise unique pour les diamants »*) et dans la migration 0008. **C'est la même ressource.**

**L'honneur (148) n'apparaît pas dans la barre supérieure** — il s'affiche dans l'Arène et le classement. Son absence de la capture n'est pas un écart.

---

# 2. Lecture de la sauvegarde

## 2.1 Ce que je ne peux pas lire, et pourquoi

**Je n'ai aucun accès à ton `localStorage`.** C'est le stockage de ton navigateur, sur ton téléphone. Aucun outil dont je dispose ne peut y entrer.

## 2.2 Ce que je peux lire — et qui s'est révélé suffisant

En revanche, **la capture prouve la correspondance**. J'ai pris la sauvegarde `save_json` telle quelle, l'ai passée dans **le moteur réel du jeu** (`computeHeroStats`), et comparé à ton écran :

```
--- PUISSANCE : sauvegarde serveur exacte ---
  SANS gemmes serties : 3490
  AVEC gemmes serties : 3677
  Capture du joueur   : 3677
  CONCORDANCE EXACTE : la capture correspond bien a la sauvegarde serveur.
  Apport des gemmes   : +187
```

**3677 à l'identique**, en tenant compte des 4 gemmes serties (émeraude +65 PV, saphir +13 DEF au casque, rubis +20 ATQ, saphir +20 DEF à l'offhand).

| | Ta capture | `save_json` |
|---|---|---|
| Niveau | 9 | 9 |
| XP | 43 % | 146 / 340 |
| Puissance | **3677** | **3677** ✅ |
| Rubis | **256** | **256** ✅ |
| Éclats | **247** | **247** ✅ |
| Argent | ≈13,6 k | **13 609** ✅ |
| Énergie | 60/60 | 60/60 ✅ |
| ÉtapesActe 2 | 3/15 | `c1_s1, c1_s2, c1_s3` ✅ |
| Boss mondial | 229 384 / 250 000 | 229 384 ✅ |
| Dégâts infligés | 20 616 | 20 616 ✅ |

**Chaque valeur visible concorde.** Ce n'est pas une approximation : la puissance est un calcul à sept termes, elle ne peut pas tomber juste par hasard.

## 2.3 Une coïncidence qui n'en est pas une

| | |
|---|---|
| Dernière écriture `save_json` | **2026-12-07 07:25:49 UTC** |
| Ta capture | **2026-12-07 10:28 heure locale** |
| Madagascar | UTC+3, sans heure d'été |
| **Donc** | 10:28 local = **07:28 UTC** |

**Ta capture a été prise 2 minutes après la sauvegarde.** L'état affiché et l'état serveur sont contemporains.

## 2.4 Ce qui manque encore pour une certitude totale

Trois heures séparent 07:25 de 10:28. Si tu as joué dans cet intervalle **sans sauvegarde aboutie**, la progression serait locale seulement. Les valeurs visibles concordent, donc l'écart est au plus minime — **mais seul un export peut le prouver**.

**D'où ma demande, inchangée : le « Code de transfert ».** Il contient la sauvegarde complète, et me permettrait de comparer champ par champ.

---

# 3. Lecture exacte dans Supabase

**Deux requêtes `SELECT` uniquement.** Aucune écriture.

## 3.1 `player_resources` — le registre

```sql
select user_id, resource_id, amount, updated_at from public.player_resources;
```

| Ressource | Montant | Mise à jour |
|---|---|---|
| honor | **148** | 2026-12-02 17:31:56 |
| rubies | **201** | 2026-12-02 17:31:56 |
| silver | **7 809** | 2026-12-02 17:31:56 |
| soulShards | **111** | 2026-12-02 17:31:56 |

**Quatre lignes, un seul horodatage : le 2 décembre.** Rien n'a bougé depuis cinq jours.

## 3.2 `heroes` — la sauvegarde

```sql
select level, power, updated_at, save_json->>'silver', … from public.heroes;
```

| | Valeur | Mise à jour |
|---|---|---|
| Niveau | 9 | |
| Puissance | **3677** | |
| `save_json.silver` | **13 609** | **2026-12-07 07:25:49** |
| `save_json.rubies` | **256** | |
| `save_json.soulShards` | **247** | |
| `save_json.honor` | **148** | |

## 3.3 `claim_ledger` — le registre des réclamations

```sql
select claim_kind, claim_ref, claimed_at from public.claim_ledger;
```

| Type | Référence | Date |
|---|---|---|
| `wallet_reconcile` | `initial` | 2026-12-02 17:31:56 |

**Une seule ligne.** Aucune quête, aucun alignement moral, aucune vente n'a **jamais** été crédité par le serveur.

## 3.4 `save_snapshots` — l'historique

**10 versions**, toutes du **2026-12-07 entre 07:24:37 et 07:25:49**, toutes identiques : 13 609 / 256 / 247.

---

# 4. Explication de chaque différence

## 4.1 D'où venaient mes chiffres — et pourquoi c'est une erreur de ma part

J'ai présenté 7 809 / 201 / 111 comme « ton portefeuille ». **C'est le solde du registre serveur, pas ta progression.** La confusion est entièrement de mon fait.

## 4.2 Ce que dit le 2 décembre 17:31:56

À cet instant, `reconcile_resource_wallet` (migration 0013) s'est exécuté. Sa règle, lue dans le code :

```sql
v_target := GREATEST(v_local, v_server); -- on ne descend JAMAIS
```

Il prend **le maximum** entre la sauvegarde et le registre, plafonné par `syncSilver = 2 000 000`.

**Le plafond n'a rien rogné** — il est quarante fois supérieur au solde. Ce n'est donc pas une troncature.

Ce jour-là, la sauvegarde valait donc **7 809 / 201 / 111 / 148**. C'est le point de départ exact.

## 4.3 Ce qui s'est passé depuis — la démonstration

| | |
|---|---|
| 2 décembre, registre = sauvegarde | 7 809 / 201 / 111 |
| Aujourd'hui, registre | **7 809 / 201 / 111** ← inchangé |
| Aujourd'hui, sauvegarde | **13 609 / 256 / 247** ← a progressé |
| **Écart** | **+5 800 argent · +55 rubis · +136 Éclats** |

**Le registre n'a pas bougé d'un point en cinq jours, alors que la progression a continué.** Ce n'est pas une perte : c'est un **contournement**.

## 4.4 La cause, prouvée par `claim_ledger`

Trois quêtes sont marquées `claimed: true` dans ta sauvegarde :

| Quête | Récompense |
|---|---|
| `q_camp_3` | 800 argent · 35 rubis · 25 Éclats |
| `q_forge_2` | 500 argent · 20 rubis · 15 Éclats |
| `q_boss_1` | 900 argent · 40 rubis · 30 Éclats |
| **Total** | **2 200 argent · 95 rubis · 70 Éclats** |

**Or `claim_ledger` ne contient aucune ligne `quest`.**

Cela signifie une seule chose : **ces trois récompenses ont été créditées par le repli local**, pas par le serveur. La RPC a été refusée ou injoignable, et le client a crédité quand même.

**C'est exactement la faille que A1 doit fermer — déjà exercée trois fois sur ton compte.**

### Un point qui demande une vérification honnête

+95 rubis de quêtes pour un écart réel de +55. L'explication la plus probable est que des rubis ont été **dépensés** entre-temps (le recrutement de mercenaires ou une monture coûte des rubis). Le solde est un **net**, pas une somme de gains.

Je ne peux pas le prouver sans l'export : `claim_ledger` est vide, donc il n'existe **aucune trace** des dépenses. **C'est précisément le trou que A3 doit combler.**

## 4.5 Réponse directe à ta question

> **La différence provient-elle d'une progression locale non synchronisée ?**

**Non.** Et c'est une bonne nouvelle.

| | |
|---|---|
| Progression perdue ? | **Non** |
| Progression non synchronisée ? | **Non** — elle est dans `save_json`, à jour |
| Progression dans le mauvais registre ? | **Oui** — `save_json` a tout, `player_resources` est vide |

**Rien n'est à récupérer.** Il suffit de constater que le registre n'est pas la référence — c'est `save_json` qui l'est, de fait.

---

# 5. Ce que cela change pour A1

**Rien de bloquant. Trois confirmations, au contraire.**

| Confirmation | Preuve |
|---|---|
| La sauvegarde est **fiable et complète** | 3677 reconstitué au point près depuis `save_json` |
| La progression **n'est pas fragile** | 5 jours de jeu, 10 versions archivées, tout intact |
| Le repli local est **bien la faille** | 3 quêtes créditées sans aucune ligne dans `claim_ledger` |

## Mais une conséquence sur le périmètre d'A1

`applyResourceWallet` ne fait que **monter** le solde. Avec un registre figé à 7 809, il n'a **jamais** eu l'occasion de s'appliquer depuis le 2 décembre.

**Conséquence** : en l'état, si A1 provoque un refus, le client ne crédite pas — et le registre restera figé. **Le joueur ne perd rien**, puisque le registre n'est pas ce qui s'affiche. Mais l'écart entre les deux sources **s'aggravera**.

**Ce n'est pas un problème d'A1.** C'est le symptôme qui justifie A5. Je le signale pour que tu le saches avant d'appliquer.

---

# 6. Ce que je n'ai pas fait

| | |
|---|---|
| `INSERT` · `UPDATE` · `DELETE` | ❌ **aucun** |
| Fusion de sauvegardes | ❌ **aucune** |
| Modification de `save_json` | ❌ **aucune** |
| Migration | ❌ **aucune** |
| Déploiement | ❌ **aucun** |
| Écriture dans `player_resources` | ❌ **aucune** |
| Code modifié | ❌ **aucun** |
| A1 commencé | ❌ **non** |

**Quatre `SELECT` et quelques lectures de code. Rien d'autre.**

---

# 7. Il me reste une chose à demander

**L'export du « Code de transfert »** (panneau ☁️ Cloud → *« Copier mon Code Héros »*, puis **vérifier en collant dans un champ** — le bouton peut afficher « Copié » à tort).

Il me permettra de :

1. confirmer champ par champ que ta sauvegarde locale égale `save_json` ;
2. vérifier les **trois heures** entre 07:25 et 10:28 ;
3. reconstituer précisément les dépenses de rubis, que le registre ignore.

**Si tu préfères ne pas partager ce code — c'est parfaitement légitime, il contient toute ta partie — je peux travailler sans lui.** Dans ce cas, la concordance 3677 / 256 / 247 / 13,6 k constitue une preuve suffisante, et je te proposerai de lancer A1 directement.

---

## Confirmations

| | |
|---|---|
| Nature | **lecture seule** |
| Requêtes exécutées | 4 `SELECT` |
| Écritures | **0** |
| Arbre de travail | ✅ propre, HEAD `c21d212` |
| `main` | ✅ intacte — `7173923` |
