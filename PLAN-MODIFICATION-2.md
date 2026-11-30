# S-GRAVARE — PLAN DE LA MODIFICATION N° 2
### « Le Royaume en ligne » — faire vivre les comptes créés en Modification n° 1

---

## 0. Point de départ (vérifié en production)

| Élément | État |
|---|---|
| Page d'accueil (Créer un compte / Se connecter / Lancer le jeu) | ✅ En ligne et validée |
| Comptes réels (e-mail + mot de passe) | ✅ Actifs — inscription et connexion fonctionnelles |
| Ton compte Administrateur | ✅ Reconnu (compte `orientoceane39@gmail.com`, héros « Selena ») |
| Rôles Administrateur / Modérateur / Joueur | ✅ Appliqués et protégés par le serveur |
| Espace Administration (6 onglets) | ✅ En ligne |
| Sauvegarde de la progression | ⚠️ Encore locale à l'appareil (le cloud existe mais n'est pas chargé au démarrage) |
| Chat du royaume / Annonces visibles en jeu | ⚠️ Enregistrés en base mais pas encore affichés dans le jeu |
| Boss Mondial / Arène | ⚠️ Simulés localement (pas encore partagés entre joueurs) |

**Objectif de la Modification n° 2 :** que le fait d'avoir un compte change réellement le jeu — partie sauvegardée en ligne, royaume vivant (chat + annonces), et monde partagé (Boss Mondial, classement).

---

## 1. Les 5 modules proposés

### MODULE A — Sauvegarde en ligne & reprise de partie  ★ priorité recommandée n°1
**Le problème :** aujourd'hui, la progression reste dans le navigateur. Un joueur qui change de téléphone ou vide son cache peut perdre son héros.
**Ce qui sera fait :**
- À la connexion, S-GRAVARE récupère automatiquement la sauvegarde du compte (plus besoin de passer par « Compte Cloud »).
- Sauvegarde automatique discrète après chaque action importante (combat, équipement, montée de niveau, or dépensé).
- Gestion du conflit : si l'appareil a une partie locale et le compte une partie en ligne, la **plus avancée** est conservée (niveau, or, progression) — et le joueur est informé.
- Indicateur visible : « Sauvegardé il y a 2 min ☁️ ».
- Aucune modification du contenu du jeu : combat, classes, équipement, mercenaires et statistiques **inchangés**.
**Fichiers :** `src/lib/supabaseCloud.ts`, `src/App.tsx`, `src/components/CloudAccountModal.tsx` (+ nouvel écran discret « Synchronisation »).

### MODULE B — Royaume vivant : chat + annonces en jeu  ★ priorité recommandée n°2
**Ce qui sera fait :**
- Affichage des **annonces officielles** publiées depuis ton espace admin : bandeau doré sur le Sanctuaire et sur la page d'accueil (« Maintenance ce soir », etc.).
- **Chat du royaume** réellement partagé : messages reçus en direct (Supabase Realtime), pas seulement les messages locaux.
- Badges automatiques dans le chat : 👑 [ADMIN], 🛡️ [MOD], ⚔️ [Niv.X].
- Un joueur **muté** ne peut plus écrire (blocage réel côté serveur, pas seulement visuel) ; un compte **suspendu** est bloqué à la connexion avec le motif affiché.
**Fichiers :** `src/components/ClanTavernView.tsx` (chat), `src/components/SanctuaryHub.tsx` (bandeau annonces), `src/lib/supabaseCloud.ts`, `src/components/TitleScreen.tsx` (suspension).

### MODULE C — Boss Mondial partagé  ★ priorité recommandée n°3
**Le problème :** chaque joueur affronte aujourd'hui « son » boss, les dégâts ne s'additionnent pas.
**Ce qui sera fait :**
- Points de vie du Boss Mondial **communs à tous les joueurs**, avec dégâts cumulés en temps réel.
- Classement des participants par dégâts infligés, récompenses distribuées à la mort du boss.
- Toi, depuis l'espace admin : **invoquer un nouveau Boss**, choisir son nom, ses PV et sa récompense, ou **réinitialiser** le raid.
**Fichiers :** nouvelle table `world_boss` + `world_boss_damage`, `src/App.tsx` (`handleAttackWorldBoss`), `src/components/ColiseumView.tsx`, onglet admin « Boss Mondial ».

### MODULE D — Arène & classement réels
**Ce qui sera fait :**
- Les adversaires de l'Arène sont de **vrais joueurs** inscrits (déjà préparé dans `heroes`), avec leur niveau, puissance et clan.
- Classement par honneur avec ton rang, et rapports de défense réels (« X vous a attaqué »).
**Fichiers :** `src/components/ArenaView.tsx`, `src/lib/supabaseCloud.ts`.

### MODULE E — Fignolage & confiance
- Écran « Mon compte » : pseudo, e-mail, rôle, déconnexion, suppression de compte.
- Mot de passe oublié (lien de réinitialisation par e-mail).
- Bandeau « Nouvelle version disponible » après un déploiement.
- **Google (OAuth)** : activation guidée (nécessite que tu crées un identifiant Google Cloud — 5 minutes, je te donne le pas-à-pas).

---

## 2. Ordre d'exécution conseillé (chaque étape = validation de ta part avant la suivante)

| Jalon | Contenu | Ce que tu testes |
|---|---|---|
| **J1** | Module A — sauvegarde en ligne | Tu joues sur PC, tu te connectes sur téléphone : ton héros est là |
| **J2** | Module B — annonces + chat réel | Tu publies une annonce depuis ton espace admin, elle apparaît en jeu |
| **J3** | Module C — Boss Mondial partagé | Deux comptes attaquent le même boss, les PV baissent ensemble |
| **J4** | Module D — Arène réelle + Module E | Tu vois les autres joueurs dans l'Arène et le classement |

**Après chaque jalon :** je ne déploie en production qu'après ton accord, comme pour la Modification n° 1.

---

## 3. Ce qui ne sera PAS touché (garanti)

- Le style dark fantasy noir & or, la typographie Cinzel + Inter, les bordures et effets existants.
- Les combats, les 3 races (Humain / Démon / Triad), Homme/Femme, les classes, l'équipement, les gemmes, les mercenaires, les montures, la Citadelle, les statistiques.
- Aucune donnée de progression existante ne sera effacée.
- Aucun nom de jeu ou de créateur tiers.

---

## 4. Points à trancher avant de commencer

1. **Priorité** : on démarre par le Module A (recommandé) ou un autre ?
2. **Conflit de sauvegarde** : garder la plus avancée automatiquement, ou demander au joueur ?
3. **Google** : activer maintenant (guidé) ou plus tard ?
4. **Rythme** : un jalon à la fois avec validation, ou J1 + J2 d'un coup pour aller plus vite ?
