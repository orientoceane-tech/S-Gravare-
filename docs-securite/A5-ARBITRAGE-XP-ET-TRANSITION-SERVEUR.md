# A5 — Arbitrage des règles XP et conception de la transition serveur

**Date :** 2026-11-29
**Branche :** `arena/562dc403-s-gravare` · base `7a188a9`
**NATURE :** **ANALYSE ET CONCEPTION — aucune implémentation.**

| Interdit | Respecté |
|---|---|
| Code modifié | ✅ **aucun** — arbre Git propre |
| SQL, migration | ✅ **aucune écriture, aucune migration** |
| Déploiement | ✅ **aucun** |
| Projet Supabase créé | ✅ **aucun** |
| Valeur XP modifiée | ✅ **aucune** |
| Compte ou sauvegarde modifié | ✅ **aucun** — lectures `SELECT` uniquement |

---

# SYNTHÈSE

| # | Résultat | Nature |
|---|---|---|
| **1** | **Les 100 valeurs ne sont toujours pas accessibles.** Cinquième mission de suite. La seule suite de 49 valeurs du dépôt est **ma proposition** (`round(205.72577 × L^1.2)`, total 500 000), **pas ta table**. | 🔴 **A partiellement bloqué** |
| **2** | **En revanche, la comparaison client ↔ serveur est faite, et elle est parfaite : 50 paliers, 0 différence, total 93 020.** | ✅ **A mesuré** |
| **3** | **`xp_for_next_level` renvoie 0 pour les 100 niveaux ≥ 50** — mesuré de 1 à 100. **La table à 100 n'est pas en base.** | ✅ mesuré |
| **4** | 🔴 **`WHILE v_lvl < 50` est une SECONDE barrière indépendante** : même en installant une courbe à 100, **le niveau 50 resterait infranchissable**. | 🔴 mesuré |
| **5** | 🔴 **Un joueur peut atteindre le niveau 50 en ~20 minutes d'énergie** en rejouant `c5_s3` (406 XP/énergie). Le niveau 50 actuel **n'est pas un objectif, c'est une formalité.** | 🔴 mesuré |
| **6** | 🔴 **Le boss mondial est un robinet à XP infalsifiable** : **535 XP au niveau 9 pour 1 dégât**, sans plafond avant le niveau ~179. | 🔴 mesuré |
| **7** | **L'honneur est aligné à 148 sur les trois référentiels** aujourd'hui — mais **seul le client l'écrit**. | 🟠 mesuré |

> ## **Le constat 5 change la nature du débat sur les modèles B.**
> **Avec 93 020 XP de courbe et 406 XP/énergie sur `c5_s3`, la question n'est pas « faut-il limiter la campagne ? » mais « la courbe entière est-elle dimensionnée pour un jeu qui dure ? »**
> **Je ne tranche pas — c'est ton arbitrage. Mais le chiffre doit être posé avant de choisir un modèle.**

---

# A. COMPARAISON DE LA COURBE XP

## A.1 Les 100 valeurs ne sont pas dans le dépôt — mesures

| Vérification | Résultat |
|---|---|
| Suites de ≥ 20 nombres séparés par des virgules, tous fichiers `.ts/.md/.json/.txt` | **9 trouvées** — 6 dans des bundles JS minifiés, **3 dans un seul rapport** |
| Suites verticales de ≥ 20 lignes numériques | **1** — dans `A1b-MISSION-XP-500K-AUDIT.md` |
| `docs-securite/A1b-XP-100-VALEURS-AUDIT.md` (HEAD `c861c8c`) | conclut : **« les 100 valeurs n'ont pas été fournies »** |
| `docs-securite/A1b-XP-100-RECONCILIATION.md` (HEAD `c118dee`) | conclut : **« aucune trace », section 1-3 bloquée** |
| Recherche dans les 98 commits de l'historique | **aucune autre suite** |
| `pg_proc` : `xp_for_next_level` de 1 à 100 | **50 valeurs non nulles, puis 0 de 50 à 100** |

**Ce que contient la seule suite existante — et ce qu'elle n'est pas :**

`docs-securite/A1b-MISSION-XP-500K-AUDIT.md:19` : *« 49 valeurs identiques en JS et en PostgreSQL »*, formule `round(205.72577 × L^1.2)` (`:146`), **total 500 000** (`:257`).

> ## ⚠️ **Ce sont MES 49 valeurs proposées, pas ta table validée.**
> **Elles couvrent L = 1 à 49, s'arrêtent à 49, et ne sont pas un jeu de 100.**
> **Je ne les présenterai pas comme validées — ce serait exactement le genre de raccourci qui rend un audit sans valeur.**

**Ce qu'il faudrait, en une ligne de format :**
```
besoins = [20, 49, 83, …]   # 99 valeurs (ou 100 cumuls) — et dire lequel des deux
```

## A.2 Ce que j'ai pu comparer intégralement : client ↔ serveur, 50 paliers

**Client — `src/engine/progression.ts:82-88`, recalculé :**

```
20, 49, 83, 120, 159, 202, 246, 292, 340, 390, 441, 493, 547, 602, 658, 715,
773, 832, 893, 954, 1016, 1078, 1142, 1206, 1272, 1338, 1404, 1472, 1540, 1689,
1846, 2011, 2183, 2364, 2552, 2747, 2953, 3164, 3386, 3615, 3851, 4097, 4352,
4615, 4885, 5165, 5455, 5753, 6060, 0
```

**Serveur — `public.xp_for_next_level(l)` mesuré de 1 à 100 :**

```
20, 49, 83, 120, 159, 202, 246, 292, 340, 390, 441, 493, 547, 602, 658, 715,
773, 832, 893, 954, 1016, 1078, 1142, 1206, 1272, 1338, 1404, 1472, 1540, 1689,
1846, 2011, 2183, 2364, 2552, 2747, 2953, 3164, 3386, 3615, 3851, 4097, 4352,
4615, 4885, 5165, 5455, 5753, 6060, 0, 0, 0, … (0 jusqu'à 100)
```

## **→ 50 paliers comparés, 50 identiques. Différence : 0. Total 1 → 50 : 93 020 des deux côtés.**

**Cumuls de contrôle :** niveau 10 = **1 901** · niveau 30 = **21 966** · niveau 40 = **48 787** · niveau 50 = **93 020**.

> ⚠️ **Écart documentaire mineur, déjà signalé en A1b :** le commentaire `progression.ts:79` annonce « ~93 000 XP » et « niveau 30 : ~20 300 » ; les valeurs exactes sont **93 020** et **21 966**. **Commentaire imprécis, code correct.**
> **Aucune valeur n'a été modifiée.**

## A.3 🔴 Le résultat le plus important de cette section

**`xp_for_next_level` renvoie 0 pour **tous** les niveaux ≥ 50 — mesuré, 100 lignes.**

**Et le corps de `claim_combat_reward` contient, mesuré par extraction :**

```sql
WHILE v_lvl < 50 LOOP
  v_need := public.xp_for_next_level(v_lvl);
  EXIT WHEN v_need <= 0 OR v_pool < v_need;
  v_pool := v_pool - v_need;
  v_lvl  := v_lvl + 1;
END LOOP;

IF v_lvl >= 50 THEN
  v_pool := 0;
END IF;
```

> ## **Deux barrières indépendantes se cumulent :**
> **— la courbe renvoie 0 à partir de 50 (et `EXIT WHEN v_need <= 0` arrête la boucle),**
> **— et le littéral `< 50` arrête la boucle de toute façon.**
>
> **Conséquence : installer une courbe à 100 sans toucher au `50` littéral NE DÉBLOQUE RIEN.**
> **Et toucher au `50` sans installer la courbe NE DÉBLOQUE RIEN NON PLUS** (`v_need = 0` → `EXIT` immédiat → puis `v_pool := 0`).
>
> **C'est plus fort que ce que disait A1b : ce ne sont pas seulement « trois changements à faire ensemble », c'est que chacun est inopérant seul.**

**Le troisième verrou, mesuré : `hero_xp_level_check = CHECK (level >= 1 AND level <= 50)`, et `game_caps.heroLevel = 50`.**

## A.4 Ce que je ne peux pas conclure

| Point | Statut |
|---|---|
| Les 100 valeurs respectent-elles la monotonie et le plafond 100 ? | ❌ **non vérifiable** |
| Le total 1 → 100 visé est-il atteint ? | ❌ **non vérifiable** |
| Paliers ou cumuls ? | ❌ **ambiguïté non levée** — une confusion inverse tout |
| Le client et le serveur donneraient-ils les mêmes 100 valeurs ? | ⚠️ **seulement si la formule est identique** — vrai pour 1-50, non démontrable pour 51-100 |
| La courbe 500 000 est-elle compatible ? | ✅ **oui, elle s'étend** — `round(205.72577 × L^1.2)` n'a pas de terme d'arrêt |

---

# B. CAMPAGNE REJOYABLE — TROIS MODÈLES

> **Je ne choisis pas. Je chiffre.**

## B.0 Les faits mesurés qui conditionnent le choix

| Fait | Valeur |
|---|---|
| Courbe 1 → 50 | **93 020 XP** |
| Campagne entière, une passe | **23 850 XP** = **25,6 %** du chemin ; arrive **≈ niveau 30** |
| Énergie max | **60** (`statsAndCombat.ts:416`) |
| Régénération | **+1 pt / 5 s** (`App.tsx:353`) = **12/min = 720/h** |
| Remise à plein au changement de niveau | **oui** (`App.tsx:832`) — **énergie gratuite** |
| 🟠 **XP créditée avant le contrôle `clearedStages`** | **`:827` avant `:845`** — d'où la rejouabilité |

**XP par énergie, par étape (valeurs réelles `content.ts` + `campaign_stages`) :**

| Étape | XP | Énergie | XP/énergie |
|---|---:|---:|---:|
| `c1_s1` | 75 | 5 | **15,0** |
| `c1_s3` | 240 | 8 | 30,0 |
| `c2_s3` | 520 | 10 | 52,0 |
| `c3_s3` | 1 200 | 12 | 100,0 |
| `c4_s3` | 2 600 | 14 | 185,7 |
| `c5_s2` | 4 000 | 15 | 266,7 |
| **`c5_s3`** | **6 500** | **16** | **406,2** |

> ⚠️ **La campagne récompense 27× plus par énergie à la fin qu'au début.** `c5_s3` est la seule étape qui compte pour un farming.

## B.1 Modèle 1 — XP complète à chaque victoire *(comportement actuel)*

**Avantages**
- Aucune régression pour les joueurs actuels : **on ne leur retire rien**.
- Déjà implémenté — coût de développement nul.
- Cohérent avec un jeu où l'énergie est la seule limite.

**Inconvénients — chiffrés**

| Scénario | XP/h (énergie max) | Niveau 50 en |
|---|---:|---|
| Rejeu `c5_s3` | **292 500** | **0 h 19** |
| Rejeu `c4_s3` | 133 700 | 0 h 42 |
| Puits étage 12 (niv. 9) | 72 000 | 1 h 17 |
| Arène niv. 9 | 40 900 | 2 h 17 |
| Débutant `c1_s1` | 10 800 | 8 h 36 |

*(720 énergie/h = maximum théorique ; en pratique le facteur limitant est le temps humain. La remise à plein au niveau rend même le calcul pessimiste.)*

> ## 🔴 **La progression est terminée en moins d'une demi-heure de jeu actif.**
> **Le niveau 50 n'est pas un objectif. C'est une formalité mécanique.**
> **Et la courbe à 100 n'y changerait rien : 100 niveaux à ce rythme resteraient triviaux si les récompenses ne bougent pas.**

**Risque de double attribution** : c'est **précisément** le modèle qui rend l'idempotence indispensable — sans elle, un rejeu accidentel crédite deux fois.

## B.2 Modèle 2 — XP complète la première fois, réduite ensuite

**Autres récompenses :** la même question se pose pour l'argent, les diamants et les éclats — **le modèle doit préciser s'ils suivent ou non. Une réduction XP seule laisserait le farming de devises intact.**

**Conséquences chiffrées, sur `c5_s3` (6 500 XP, 16 énergie) :**

| Rendement de rejeu | XP/combat | XP/énergie | Niveau 50 en |
|---|---:|---:|---:|
| **100 %** (modèle 1) | 6 500 | 406,2 | 0 h 19 |
| **50 %** | 3 250 | 203,1 | 0 h 38 |
| **25 %** | 1 625 | 101,6 | 1 h 17 |
| **10 %** | 650 | 40,6 | 3 h 12 |
| **0 %** | 0 | 0 | **jamais** |

**Avantages**
- La première passe redevient significative : **23 850 XP = 25,6 %**, soit **≈ niveau 30**.
- Supprime la boucle d'exploitation la plus rapide.
- Lisible : le joueur comprend qu'une étape terminée est « faite ».

**Inconvénients**
- 🔴 **À 0 %, la progression s'arrête net au niveau ~30** : il ne reste que les six modes répétables. **Un joueur qui n'aime pas le Puits/Arène est bloqué.** C'est le défaut le plus grave de ce modèle.
- 🟠 **Change une règle existante** : un joueur actuel qui rejoue une étape verra sa récompense baisser. **Nécessite une décision produit explicite, pas un correctif discret.**
- 🟠 Introduit un état supplémentaire à maintenir (`clearedStages` devient une donnée de calcul, pas seulement d'affichage).

**Variante à considérer** : rendement dégressif **sur l'XP uniquement**, avec un plancher strictement supérieur à 0 (par exemple 10 %) — évite le blocage tout en cassant le farming.

## B.3 Modèle 3 — XP répétable avec plafond journalier

**Conséquences chiffrées — plafond à 93 020 pour atteindre le niveau 50 :**

| Plafond/jour | Niveau 50 en | Combats `c5_s3` utiles/jour |
|---|---:|---:|
| **5 000** | **18,6 jours** | 0,8 |
| **10 000** | **9,3 jours** | 1,0 |
| **20 000** | **4,7 jours** | 1,0 |
| **50 000** | **1,9 jours** | 1,0 |

*(au-delà de 6 500, un seul combat `c5_s3` sature le plafond — le plafond doit donc être pensé **en combats** autant qu'en XP)*

**Avantages**
- **Le modèle le plus robuste côté serveur** : un compteur journalier est **vérifiable sans confiance** — c'est une simple somme sur `claim_ledger`.
- Préserve le goût du rejeu sans permettre l'exploitation.
- Compatible avec les six autres modes **sans les toucher** (plafond global, pas par mode).

**Inconvénients**
- 🟠 **Ne corrige rien seul** : sans fermer le crédit local, le plafond reste décoratif.
- 🟠 Introduit une notion de « journée » : **fuseau horaire à définir** (UTC ou local ?) — demande une décision.
- 🟠 Le joueur peut ignorer qu'il a atteint son plafond → **retour visuel indispensable**.
- 🟢 Ne pénalise pas les nouveaux joueurs (contrairement à B.2 à 0 %).

## B.4 Comparaison synthétique

| Critère | **M1 complet** | **M2 réduit** | **M3 plafonné** |
|---|---|---|---|
| Effort de développement | **nul** | moyen | moyen |
| Ferme le farming | ❌ | ✅ | ✅ |
| Risque de bloquer un joueur | ❌ | 🔴 **oui à 0 %** | ✅ non |
| Vérifiable côté serveur | ❌ | ✅ | ✅ |
| Change l'expérience existante | ❌ | 🔴 fort | 🟠 modéré |
| Compatible avec la courbe à 100 | ✅ | ✅ | ✅ |
| Niveau 50 atteint en | **19 min** | 19 min → ∞ | 1,9 → 18,6 j |

**Recommandation de conception, pas de décision** : **M3**, éventuellement **M3 + un rendement dégressif modéré**. M1 est indéfendable à 19 minutes. M2 à 0 % crée un mur.

---

# C. MODE HORS LIGNE — résultats en attente

## C.1 Le principe non négociable

> **Aucun crédit d'XP définitif côté client. Un résultat hors ligne est une INTENTION, pas un acquis.**

**Trois règles :**
1. Le client **persiste** le résultat (identifiant, mode, cible, horodatage, résultat revendiqué).
2. Le client **n'affiche jamais** l'XP comme acquise — au mieux une mention « en attente de validation ».
3. **Seul le serveur écrit** `hero_xp` et `save_json`.

## C.2 Les trois niveaux de confiance

**C'est la clé de la conception : un résultat hors ligne n'a pas la même valeur selon qu'un ticket a été obtenu avant la coupure.**

| Niveau | Situation | Vérifiabilité | Récompense proposée |
|---|---|---|---|
| **T1 — en ligne, ticket** | combat démarré connecté, fini connecté | ✅ **forte** | **pleine**, calculée serveur |
| **T2 — hors ligne, ticket préalable** | combat démarré connecté, terminé hors ligne, rejoué au retour | 🟠 **moyenne** | **pleine sous conditions** (§C.4) |
| **T3 — hors ligne sans ticket** | combat entièrement hors ligne | 🔴 **quasi nulle** | **réduite, plafonnée, ou refusée** — **arbitrage propriétaire** |

> **Le « ticket de combat » est le seul mécanisme qui transforme un résultat hors ligne en résultat partiellement vérifiable. Sans lui, T2 et T3 sont équivalents — c'est-à-dire invérifiables.**

## C.3 Le ticket de combat

**Émis par le serveur au DÉBUT du combat, quand le joueur est connecté :**

| Champ | Rôle |
|---|---|
| `ticket_id` (uuid) | **identité du combat** — devient le `combatId` |
| `mode` | verrouille la règle de récompense |
| `target_ref` | étage / rival / donjon / forteresse / étage de fosse |
| `issued_at` | **borne de validité** (ex. 30 min) |
| `expires_at` | un ticket périmé est refusé |
| `state = 'open'` | passe à `claimed` à la première réclamation |

**Effets :**
- **Le mode et la cible ne sont plus choisis par le client au moment de la récompense** — ils sont figés à l'émission.
- Un ticket ne peut être réclamé **qu'une seule fois** (transition atomique `open → claimed`).
- Le client ne peut pas fabriquer un ticket : **il ne peut que le recevoir**.

## C.4 Procédure de validation au retour de connexion

```
1. Le client détecte le retour du réseau.
2. Il lit sa file de résultats en attente (persistée localement).
3. Pour chaque entrée, dans l'ordre chronologique :
   a. ticket présent et non expiré ?      → sinon : refus (§C.6)
   b. réclamation atomique open → claimed  → sinon : ALREADY_CLAIMED → rien n'est crédité
   c. serveur recalcule la récompense      → jamais le montant du client
   d. écriture hero_xp + save_json + player_resources dans UNE transaction
   e. réponse → le client retire l'entrée de la file
4. Si l'appel échoue : l'entrée RESTE dans la file. Aucune perte.
```

**Point décisif : l'étape (d) est unique et transactionnelle.** Le résultat est soit entièrement crédité, soit pas du tout — jamais « XP sans ressources » ni l'inverse.

## C.5 Protection contre les doublons — quatre barrières

| # | Barrière | Ce qu'elle bloque |
|---|---|---|
| **1** | `ticket_id` **UNIQUE** dans la table de tickets | deux réclamations du même combat |
| **2** | transition atomique `open → claimed` (`UPDATE … WHERE state='open'`) | la course entre deux onglets |
| **3** | `claim_ledger (user_id, claim_kind, claim_ref)` — **existant, avec `EXCEPTION unique_violation`** | rejeu réseau, double appareil |
| **4** | `combatId` **généré au début** (via le ticket), jamais à la fin | un rejeu après réponse perdue créerait un nouvel identifiant |

> ⚠️ **La barrière 4 est celle qui manque aujourd'hui et qui rend tout le reste inopérant.** Le client ne produit aucun identifiant de combat (§A4 §1.5).
> **Avec un identifiant généré à la fin, un rejeu après perte de réponse produit un NOUVEL identifiant → double crédit. C'est le défaut exact décrit par le commentaire `App.tsx:135-146`.**

## C.6 Gestion des résultats refusés

| Motif de refus | Cause | Traitement |
|---|---|---|
| `NO_TICKET` | combat entièrement hors ligne (T3) | **politique à trancher** (§C.7) |
| `TICKET_EXPIRED` | trop de temps écoulé | refus ; le joueur est informé |
| `ALREADY_CLAIMED` | rejeu | **rien n'est crédité — et c'est le comportement CORRECT** |
| `MODE_MISMATCH` | cible incohérente avec le ticket | refus + journalisation |
| `RATE_LIMIT` | plafond journalier atteint | refus **reporté** : l'entrée reste valide pour le lendemain |
| `SERVER_ERROR` | panne | **l'entrée reste dans la file** — jamais supprimée |

> ## **Règle absolue : une entrée n'est supprimée de la file QUE sur une réponse serveur définitive.**
> **`ALREADY_CLAIMED` est une réponse définitive (le crédit existe déjà). `SERVER_ERROR` ne l'est pas.**
> **Supprimer sur erreur réseau serait la seule façon de perdre une progression — l'interdit du cahier des charges.**

## C.7 Aucune perte de progression déjà validée

**Trois garanties, dans l'ordre d'importance :**

1. **Le serveur ne décrémente jamais.** Aucune opération de réclamation n'écrit une valeur inférieure à `GREATEST(existant, calculé)`. *(Le client fait déjà cela côté soldes — `App.tsx:1204-1213`, `raise()` ne baisse jamais.)*
2. **`hero_xp` fait autorité sur le niveau, `save_json` fait autorité sur l'historique.** **Le niveau final = `GREATEST(hero_xp.level, save_json.level)`** — jamais `LEAST`.
3. **Un refus n'annule pas un crédit antérieur.** Refuser un ticket n'a aucun effet sur l'XP déjà acquise.

## C.8 🔴 Les limites de vérification anti-triche d'un résultat hors ligne

> **Il faut être direct : un résultat produit par un client non connecté n'est PAS vérifiable. Le serveur ne peut que le BORNER.**

**Ce que le serveur peut vérifier :**

| Élément | Pourquoi c'est vérifiable |
|---|---|
| Autorité du ticket | il l'a émis |
| Mode et cible | figés à l'émission |
| Unicité | `UNIQUE` + `claim_ledger` |
| Fraîcheur | `expires_at` |
| Vraisemblance du montant | calcul serveur |
| Plafond journalier | somme sur `claim_ledger` |
| Plausibilité de cadence | nombre de tickets par heure |

**Ce que le serveur ne peut PAS vérifier :**

| Élément | Pourquoi |
|---|---|
| 🔴 **Que le combat a eu lieu** | le ticket prouve qu'il a été *demandé*, pas qu'il a été joué |
| 🔴 **Que le joueur a gagné** | `victory` vient du client |
| 🔴 **Les dégâts réels** | `totalDamageDealt` vient du client |
| 🔴 **La durée** | `turns` vient du client |
| 🔴 **Les statistiques au moment du combat** | le client les calcule |
| 🔴 **Le butin tiré (`Math.random()`)** | non déterministe, non rejouable |

> ## **Un client modifié peut demander un ticket, simuler une victoire instantanée, et réclamer.**
> **Le ticket ne rend pas le résultat honnête — il rend le résultat UNIQUE et BORNÉ.**

**Les trois mitigations réalistes :**

1. **Plafonner T2 par jour** (ex. N combats hors ligne maximum) — **le farming massif devient impossible même en trichant.**
2. **Tonifier T2** (ex. 70 % de la récompense en ligne) — **la triche devient moins rentable que le jeu réel.**
3. **Réserver T2 aux modes à faible valeur** (par exemple interdire T2 sur `worldboss` et `campaign`) — **protéger les récompenses structurantes.**

**Ce qu'il ne faut PAS promettre :** une détection de triche hors ligne. **Elle n'existe pas et ne peut pas exister sur un client non connecté.** La seule vraie protection hors ligne serait un serveur autoritaire pendant le combat — c'est-à-dire un jeu en ligne, ce que ce jeu n'est pas.

---

# D. RÉFÉRENTIEL DE L'HONNEUR

## D.1 Trois référentiels, pas deux

| # | Emplacement | Valeur mesurée | Écrit par |
|---|---|---:|---|
| 1 | **`save_json.honor`** | **148** | **le client** |
| 2 | **`heroes.honor`** (colonne) | **148** | **le client** (`supabaseCloud.ts:76`) |
| 3 | **`player_resources.amount`** (`resource_id='honor'`) | **148** | **serveur** (`claim_initial_resources`) |

> ✅ **Aujourd'hui les trois sont alignés à 148.** **Mais c'est un alignement de fait, pas une contrainte.** Rien en base n'impose l'égalité.

## D.2 Usages actuels — mesurés

**Écritures du client :**

| Ligne | Écriture | Contexte |
|---|---|---|
| `App.tsx:867` | `next.honor += … \|\| 30` | arène |
| `App.tsx:893` | `next.honor += … \|\| 60` | revanche |
| `App.tsx:903` | `next.honor += 90` | trône |
| `App.tsx:627` | `prev.honor + r * 2` | autre gain |
| **`supabaseCloud.ts:76`** | **`honor: state.honor`** dans l'`upsert` de `heroes` | 🔴 **écrase la colonne à chaque sauvegarde** |
| `App.tsx:1212` | `raise('honor')` | réconciliation, **ne baisse jamais** |

**Lectures :**

| Ligne | Usage |
|---|---|
| `statsAndCombat.ts:224` | `getArenaRank(state.honor)` → **calcul de puissance** |
| `App.tsx:2215` | `getArenaRank(state.honor)` → **affichage du rang** |
| `supabaseCloud.ts:137` | `ORDER BY honor DESC` → **classement** |
| `supabaseCloud.ts:114` | `hero_public` expose `honor` |

## D.3 Risques de divergence

| # | Risque | Gravité |
|---|---|---|
| **D1** | **Le client réécrit `heroes.honor` et `save_json.honor` sans contrôle** — un `save_json` forgé à 999 999 devient un rang d'arène fabriqué | 🔴 |
| **D2** | **`player_resources.honor` ne suit pas les combats** : `claim_combat_reward` ne crédite jamais `honor` — **la base reste figée à 148 pendant que le client monte** | 🟠 |
| **D3** | **`raise()` ne fait que monter** — une baisse légitime (perte de rang) ne serait jamais appliquée | 🟠 |
| **D4** | **Le classement lit `heroes.honor`, écrit par le client** → **n'importe qui peut prendre la première place en éditant un JSON** | 🔴 |
| **D5** | **`hero_public` expose `honor` sans filtre** | 🟢 |
| **D6** | `getArenaRank` alimente **le calcul de puissance** → **l'honneur influence le combat** | 🔴 **aggravant** |

> ## **D6 est le point le plus grave : l'honneur n'est pas décoratif, il entre dans `stats.power` (`statsAndCombat.ts:224`).**
> **Un honneur forgé gonfle la puissance et donc la difficulté des ennemis mis à l'échelle — et, indirectement, la capacité à franchir des paliers.**

## D.4 Source de vérité recommandée

| Candidat | Contrainte en base | RLS | Écrit par | Verdict |
|---|---|---|---|---|
| `save_json.honor` | **aucune** | via `heroes` | **client** | ❌ non |
| `heroes.honor` | **aucune** | via `heroes` | **client** | ❌ non |
| **`player_resources`** | **`CHECK (amount >= 0)`** | ✅ **politique dédiée** | **serveur** | ✅ **recommandé** |

> **`player_resources` est le seul des trois qui a une contrainte et un contrôle d'accès. C'est aussi celui qui porte déjà les quatre autres ressources (`silver`, `rubies`, `soulShards`, `honor` — mesuré).**
> **Choisir `player_resources` met l'honneur au même régime que les monnaies — cohérence structurelle, pas préférence.**

**Les deux autres deviennent des projections :**
- **`heroes.honor`** → colonne d'affichage, alimentée **par le serveur** (dans la même transaction).
- **`save_json.honor`** → **cache local en lecture seule**, jamais réécrit par le client.

## D.5 Procédure de transition sans perte

**Le principe : ne jamais baisser. La transition qui aligne ne doit jamais retirer.**

```
pour chaque compte :
  niveau_honor = GREATEST(save_json.honor, heroes.honor, player_resources.amount)
  si player_resources absent        → créer avec niveau_honor
  si player_resources < niveau_honor → NE PAS BAISSER ; le serveur réécrit les projections
  si player_resources > niveau_honor → NE PAS TOUCHER (le serveur a plus juste)
```

| Étape | Action | Effet joueur |
|---|---|---|
| 1 | Le serveur devient seul écrivain de `player_resources.honor` | aucun |
| 2 | `heroes.honor` et `save_json.honor` passent en **projection serveur** | aucun |
| 3 | Le client cesse d'écrire `honor` — **en dernier** | aucun |
| 4 | `claim_combat_reward` crédite enfin `honor` | **premier gain serveur réel** |

> ⚠️ **L'étape 3 est celle qui casse le classement si elle passe avant 1 et 2.** Ordre non permutable.
> ⚠️ **Aucune suppression, aucun « reset » d'honneur.** Un rattrapage à 148 sur un compte est une valeur de référence documentaire, **pas une cible à imposer.**

---

# E. BOSS MONDIAL

## E.1 La condition de victoire actuelle

**`CombatScreen.tsx:502-504` :**

```ts
const won =
  simEnemies.every((e) => e.hp <= 0) ||
  (context.mode === 'worldboss' && simTotalDmg > 0);
```

> **« Victoire » = n'importe quel dégât strictement positif. Un seul point de dégât suffit.**

**Récompense : `220 + niveau × 35` — identique quel que soit le dégât infligé.**

| Niveau | XP | Énergie | XP/énergie | Niveau 50 en |
|---:|---:|---:|---:|---:|
| 9 | **535** | 8 | 66,9 | **1 h 56** |
| 20 | 920 | 8 | 115,0 | 1 h 07 |
| 50 | 1 970 | 8 | 246,2 | 0 h 31 |

> **Avec 1 dégât, un joueur de niveau 9 gagne 535 XP toutes les 8 énergies — soit 2,5× plus efficacement que `c1_s3` (30 XP/én).**

## E.2 Les conditions minimales de participation

**Aujourd'hui : aucune.** Ni seuil de dégât, ni prérequis de niveau, ni vérification que le boss est « engagé ».

**Le patron est pourtant dans le code** — `enemies[0].level = Math.max(15, state.level + 5)` (`App.tsx:655`) — mais **ce n'est qu'une mise à l'échelle de l'affichage, pas une condition d'accès.**

## E.3 La validation des dégâts

**Aucune.** `totalDamageDealt` vient du client (`CombatResultPayload`) et le serveur ne le reçoit même pas.

**Effets mesurés :**
- `next.worldBossTotalDmgDealt += res.totalDamageDealt` (`App.tsx:917`) — **valeur client, jamais validée**
- `remaining = next.worldBossHp - res.totalDamageDealt` (`:916`)
- Si `remaining <= 0` → **`+80 rubis`** et `nextMax = round(maxHp × 1,5)` (`:921-925`)

**Ce qui rend la falsification triviale :**

| Fait mesuré | Ligne | Conséquence |
|---|---|---|
| Le boss puise ses PV **dans le `save_json` du client** | `App.tsx:653` `hp: Math.max(2500, state.worldBossHp)` | **les PV du boss sont une donnée locale** |
| **Plancher de 2 500** | idem | éditer `worldBossHp = 0` → **boss à 2 500 PV seulement** |
| `worldBossAttacksToday += 1` **jamais comparé** | `:919` | **aucune limite quotidienne effective** |
| Réinitialisation après mise à mort | `:921-925` | **boucle courte récompensée** |
| **Aucun état partagé** — une ligne `heroes` par joueur | mesuré | **chaque joueur a « son » boss** — ce n'est pas un raid mondial |

> ## 🔴 **Trois falsifications distinctes, toutes à portée d'un `save_json` :**
> **1. Diviser les PV du boss par 100 (`worldBossHp: 0` → 2 500 PV) pour tuer en un coup → +80 rubis.**
> **2. Réclamer `totalDamageDealt` arbitraire pour les quêtes de boss (`:926-928`).**
> **3. Le boss étant local, « le tuer » ne prouve aucune coopération — le nom « Raid Mondial » est trompeur.**

## E.4 Les limites quotidiennes

| Mécanisme | Présent ? | Effectif ? |
|---|---|---|
| `worldBossAttacksToday` | ✅ incrémenté `:919` | 🔴 **jamais lu** |
| Quota d'énergie (8/attaque) | ✅ | 🟢 oui — **seule limite réelle** |
| Cooldown | ❌ | — |
| Récompense décroissante | ❌ | — |

## E.5 Les tentatives répétées

**Aucune restriction.** La seule contrainte est 8 énergies — soit, au débit mesuré, **90 attaques/heure** (720 ÷ 8).

## E.6 Règles vérifiables côté serveur — proposition

| # | Règle | Vérifiable ? | Pourquoi |
|---|---|---|---|
| **E1** | **PV du boss dans une table serveur**, jamais dans `save_json` | ✅ **certaine** | supprime la falsification 1 |
| **E2** | **Dégâts plafonnés par une formule serveur** : `dégâts ≤ k × stats_puissance` (puissance calculée serveur) | ✅ **forte** | borne la falsification |
| **E3** | **Seuil de participation** : `dégâts ≥ 1 % des PV max` pour être « participant » | ✅ **certaine** | tue la « victoire à 1 dégât » |
| **E4** | **Récompense proportionnelle à la contribution**, pas forfaitaire | ✅ **certaine** | aligne l'effort et le gain |
| **E5** | **Limite quotidienne serveur** : N attaques/jour, comptées sur `claim_ledger` | ✅ **certaine** | rend `worldBossAttacksToday` utile |
| **E6** | **Récompense de mise à mort versée une seule fois par instance de boss** (id d'instance) | ✅ **certaine** | supprime le farming de +80 rubis |
| **E7** | **Boss partagé** (une instance globale, PV communs) | ✅ **certaine** | rend le mode « mondial » réel |
| **E8** | **Statistiques de combat obtenues par le serveur** | ❌ **impossible** sans combat serveur | — |
| **E9** | **Durée du combat** | ❌ **non fiable** | horloge client |

> ## **E8 et E9 ne sont pas des oublis : ce sont les limites. Un combat simulé localement ne peut pas produire de preuve.**
> **E2 (plafonnement) est la mitigation réaliste : on ne peut pas prouver que 5 000 dégâts sont vrais, mais on peut prouver qu'ils sont **impossibles** pour ce joueur.**

**Une conséquence à assumer :** E3 (seuil de 1 %) rend le boss mondial **inaccessible aux débutants**. Il faut soit abaisser le seuil, soit leur donner un mode « reconnaissance » sans récompense. **Arbitrage produit.**

---

# F. TRANSITION TECHNIQUE — ORDRE PROGRESSIF

## F.1 Ce qui doit être protégé, et comment

| À protéger | Menace | Protection |
|---|---|---|
| **Anciennes sauvegardes** | écrasement par un client périmé | `GREATEST`, jamais `LEAST` ; pas d'`UPDATE` sur `heroes` pendant l'amorçage |
| **XP historique** (9 / 146) | repartir de zéro | **amorçage `hero_xp` AVANT tout crédit serveur** |
| **Récompenses déjà obtenues** | re-réclamation | `claim_ledger` + `combatId` |
| **Ressources** | double crédit | transaction unique ; `raise()` seulement |
| **Combats en cours** | un combat démarré avant la bascule | **un ticket émis avant bascule reste valide** (fenêtre de grâce) |
| **Joueurs hors ligne** | perdre un résultat | **file d'attente persistée** (§C) |

## F.2 L'ordre — sept étapes, non permutables

```
(0) FIGER LA COURBE                                     ← décision, pas code
     └─ les 100 valeurs, ou l'acceptation de 93 020 + 50 niveaux
        Rien de ce qui suit ne peut être calibré sans cette décision.

(1) SÉCURISER LES SAUVEGARDES
     └─ réduire les chemins d'écrasement client (App.tsx:938, autosave 4 s)
        SANS cela, tout crédit serveur est annulé au combat suivant.

(2) AMORCER hero_xp  (source = 'legacy_backfill')
     └─ GREATEST, aucune écriture sur heroes, 8 contrôles avant/après.
        SANS cela, la progression repart de zéro.

(3) UN SEUL ÉCRIVAIN PAR RÉFÉRENTIEL
     └─ XP : serveur · ressources : serveur · honneur : player_resources
        Supprime les trois référentiels concurrents (§D).

(4) CONTRAT + TICKETS  (combatId, mode, target, victory)
     └─ table de tickets, table combat_modes, file hors ligne.
        SANS cela, aucun résultat n'est validable.

(5) IDEMPOTENCE BOUT EN BOUT
     └─ ticket UNIQUE + open→claimed + claim_ledger + trois réponses
        (ok / ALREADY_CLAIMED / retry) — jamais de suppression sur erreur.

(6) BOSS MONDIAL SERVEUR  (E1 → E6)
     └─ AVANT le branchement XP des autres modes :
        c'est le mode qui fuit le plus (535 XP pour 1 dégât).

(7) BRANCHEMENT PROGRESSIF — UN MODE À LA FOIS
     └─ campaign → arena → revenge → throne → pit → raid → worldboss
        puis retrait de l'attribution locale, mode par mode, après preuve.
```

## F.3 Les quatre inversions interdites

| Inversion | Ce qui se casse |
|---|---|
| **(7) avant (1)** | le client réécrit `save_json` → **le crédit serveur est effacé** |
| **(7) avant (2)** | `hero_xp` vide → **progression repart de zéro** |
| **(7) avant (5)** | rejeu réseau → **double crédit** |
| **(6) après (7)** | on branche l'XP du mode le plus fuyant avant de le borner → **on officialise la triche** |

## F.4 Ce que cette transition ne fait PAS

| Non fait | Pourquoi |
|---|---|
| **Aucune bascule globale** | chaque étape est partielle et réversible |
| **Aucun branchement client** | cette mission est en lecture seule |
| **Aucune suppression de l'attribution locale** | elle reste en place **jusqu'à preuve** du mode branché |
| **Aucune migration** | tout est conception |

## F.5 La fenêtre de grâce

**Un joueur peut avoir un combat en cours au moment d'une bascule.** Trois règles :
1. **Les tickets émis avant la bascule restent valides** jusqu'à leur `expires_at`.
2. **Un combat sans ticket démarré avant la bascule** est traité selon l'ancien régime (crédit local) — **mais uniquement pour les combats horodatés avant la bascule**.
3. **Aucun joueur ne perd un combat en cours.** En cas de doute, **créditer est moins grave que perdre** — sauf pour l'XP, où **la double attribution est pire que le retard**.

---

# G. RAPPORT FINAL

## G.1 Propositions, avantages, inconvénients

| Proposition | Avantages | Inconvénients | Risque |
|---|---|---|---|
| **A — Courbe à 100** | prépare la suite | **3 verrous interdépendants**, irréversible | 🔴 élevé |
| **B — Modèle 3 (plafond journalier)** | vérifiable serveur, ne bloque personne | notion de « jour » à définir | 🟠 moyen |
| **B — Modèle 2 (réduit)** | casse le farming | **mur au niveau ~30 à 0 %** | 🔴 élevé |
| **B — Modèle 1 (statu quo)** | zéro effort | **niveau 50 en 19 minutes** | 🔴 inacceptable à terme |
| **C — File hors ligne + tickets** | aucune perte, bornage | **ne prouve rien** ; à assumer | 🟠 moyen |
| **D — `player_resources` autoritaire** | seule source avec contrainte | 3 étapes ordonnées | 🟢 faible si ordonné |
| **E — Boss serveur (E1→E6)** | ferme la fuite la plus large | boss partagé = refonte | 🟠 moyen |

## G.2 Risques consolidés

| # | Risque | Gravité |
|---|---|---|
| **R1** | **Les 100 valeurs restent inaccessibles** → §A bloquée, §B non calibrée | 🔴 |
| **R2** | **`WHILE v_lvl < 50` + courbe à 0 : double verrou, chacun inopérant seul** | 🔴 |
| **R3** | **Niveau 50 atteignable en ~19 min** — la courbe est sous-dimensionnée | 🔴 |
| **R4** | **Boss mondial : 535 XP pour 1 dégât, PV côté client, limite quotidienne inactive** | 🔴 |
| **R5** | **Honneur : 3 référentiels, tous écrits par le client, et il entre dans la puissance** | 🔴 |
| **R6** | **Hors ligne : aucune preuve possible** — ne pas promettre l'inverse | 🟠 |
| **R7** | **Modèle 2 à 0 % bloque les joueurs qui n'aiment pas les modes répétables** | 🟠 |
| **R8** | **Passage à 100 irréversible** dès un niveau > 50 | 🟠 |
| **R9** | **Le classement lit une colonne écrite par le client** | 🟠 |

## G.3 Questions restant à arbitrer

| # | Question | Dépend de |
|---|---|---|
| **Q1** | **Les 100 valeurs : paliers ou cumuls ? Et le total visé ?** | toi · **bloque §A et §B** |
| **Q2** | **Plafond 50 ou 100 ?** — et si 100, accepter l'irréversibilité | toi |
| **Q3** | **Quel modèle de campagne ?** M1 / M2 (quel rendement ?) / M3 (quel plafond ?) | toi · §B chiffré |
| **Q4** | **Les ressources suivent-elles la réduction de M2, ou seulement l'XP ?** | toi |
| **Q5** | **Le plafond journalier est-il global ou par mode ?** Et en quel fuseau ? | toi |
| **Q6** | **Hors ligne sans ticket (T3) : refus, récompense réduite, ou plafonnée ?** | toi · §C.7 |
| **Q7** | **Rendement hors ligne tondu (ex. 70 %) ou plein ?** | toi |
| **Q8** | **Boss mondial : partagé (une instance globale) ou personnel ?** | toi · §E6 |
| **Q9** | **Seuil de participation au boss** — les débutants y perdent accès | toi · §E.6 |
| **Q10** | **Honneur : confirmer `player_resources` comme autorité** | toi · §D.4 |

## G.4 Ce que je recommande, à titre de conception

1. **Ne pas toucher à la courbe avant d'avoir les 100 valeurs.** Le verrou est double et chaque moitié est inopérante seule — un changement partiel donnerait l'illusion d'un progrès.
2. **Traiter le boss mondial AVANT le branchement XP.** C'est la fuite la plus large : 535 XP pour 1 dégât, sans plafond avant le niveau ~179.
3. **Choisir le modèle 3 pour la campagne**, éventuellement complété d'une dégressivité modérée. **Le modèle 1 est indéfendable à 19 minutes.**
4. **Ne pas promettre d'anti-triche hors ligne.** Concevoir une file d'attente **bornée et honnête** (§C.8), et le dire aux joueurs.
5. **Faire de `player_resources` l'autorité de l'honneur** — c'est le seul référentiel avec une contrainte et une RLS, et l'honneur alimente déjà le calcul de puissance.

> ## **Le chiffre qui devrait décider de l'ordre des travaux :**
> ## **93 020 XP de courbe, 6 500 XP sur `c5_s3`, 720 énergie/heure ⇒ niveau 50 en 19 minutes.**
> ## **Aucune courbe à 100 niveaux ne corrige cela si les récompenses ne changent pas. Le problème n'est pas la courbe — c'est la valeur d'un combat.**

**Aucune implémentation n'est autorisée par cette mission. J'arrête ici.**

---

## Confirmations

| | |
|---|---|
| Mode | **lecture seule** |
| Fichiers de code modifiés | ❌ **aucun** — arbre propre, HEAD `7a188a9` |
| Migration créée ou appliquée | ❌ **aucune** |
| Écriture SQL | ❌ **aucune** — uniquement des `SELECT` |
| Déploiement | ❌ **aucun** |
| Projet Supabase créé | ❌ **aucun** |
| Valeur XP modifiée | ❌ **aucune** — les 50 valeurs client sont reproduites telles quelles |
| Compte / sauvegarde / solde | ✅ **intacts** — le compte 9 / 146 / 148 n'est qu'une référence documentaire |

**Mesuré** : 100 paliers serveur (50 non nuls, 50 à zéro) · 50 paliers client identiques · total 93 020 · double verrou de la boucle serveur · campagne 23 850 XP (25,6 %) · 15 étapes et leurs coûts d'énergie réels · meilleure étape 406,2 XP/énergie · honneur aligné à 148 sur 3 référentiels · PV du boss dans `save_json` avec plancher 2 500 · `worldBossAttacksToday` non vérifié · absence des 100 valeurs (7 vérifications).

**Non réalisable** : la partie A relative aux 100 valeurs. **Je ne les inventerai pas.**
