# Plan d'implémentation : baton, étage 1

Statut : révision du 2026-12-07 au soir, rédigée par `ecc:planner` puis arbitrée par la session principale (§15). Elle remplace le plan du matin. Elle tient lieu de task_list au sens d'ECC. `docs/architecture.md`, noté « archi », tient lieu de system_design et fait foi. Les notes citées sont dans `research/plan/`. `unknown` signale une preuve manquante. Le §15 dit ce qui a été construit dans la nuit du 7 au 8 décembre, à la demande de Sébastien. Le §16 donne l'état au 2026-12-08.

## 1. Verdict et résumé

**Verdict : le plan est prêt pour ton accord, à trois conditions.** Tu acceptes C1 à C7 (§2). Tu dis oui ou non à la clé froide de secours. Tu dis si la variante d'un jeu déjà sorti compte comme un jeu neuf.

1. La phase 0 lève les dix risques de l'archi §12 avec du code jetable.
2. Le contrat a deux instructions. La clé froide en ajoute une troisième.
3. Onze invariants décrivent le contrat. Chacun a son test nommé.
4. Le choix entre Pinocchio et Anchor se fait à la porte P5, sur la taille mesurée du binaire.
5. Un kit commun porte tout ce qui se répète d'un jeu à l'autre. Un jeu neuf se réduit à une fiche et quatre fichiers.
6. Le plan propose douze jeux de lancement. On construit d'abord Pass the Baton, Helicopter Money et Suggestion Box.
7. Les jeux à venir restent dans un dépôt privé. Le jeu du jour J sort la veille à 00:00 UTC.
8. Le premier jour réel sur devnet demande seulement un jeu, le contrat, le vérificateur, un site local et les scripts.
9. Le mainnet attend 14 jours de devnet, 14 jours de jeux prêts d'avance et un avis juridique.
10. L'étage 1 engage environ 0,2 SOL et 5 $. Il coûte ensuite au plus 0,56 SOL par an.

## 2. Ce que tes trois décisions changent

**Pas de multisig, un contrat immuable, un paiement à heure fixe.** Les gardiens, le veto et le multisig d'upgrade disparaissent. Le contrat est figé dès son déploiement sur mainnet. La fenêtre de paiement ouvre chaque jour à 02:00 UTC. Le paiement part en général vers 02:05 (archi §3).

**Un jeu neuf toutes les 24 h.** Les jeux restent hors chaîne. Un jeu neuf ne coûte rien on-chain. La distribution et le système de points ne changent pas. La fabrication des jeux devient le plus gros travail récurrent (§6).

**Un départ peu coûteux.** Une clé « résultat », tenue par l'automate, désigne le gagnant. Elle évite les 2,8 à 3,6 SOL du plan du matin. L'étage 2 retire cette clé (§12).

Voici ce que tu dois confirmer (archi §0) :

| # | Ce que tu acceptes | Recommandation |
|---|---|---|
| C1 | Seule la clé résultat déclenche le paiement. | Accepter |
| C2 | Cette clé peut payer qui elle veut, une fois par jour. Tout le monde le voit. Personne ne peut l'annuler. La phrase « même moi, je ne peux pas détourner » reste fausse jusqu'à l'étage 2. | Accepter. Le site l'écrit. |
| C3 | Si la clé est perdue, la cagnotte est gelée pour toujours. Si elle est volée, aucune révocation n'est possible. | Accepter avec la clé froide, qui règle les deux cas |
| C4 | « À la même heure » veut dire que la fenêtre ouvre à 02:00 UTC. GitHub peut retarder le paiement de plusieurs heures (`actions.md`). | Accepter |
| C5 | Le gagnant est celui que calcule l'automate. Chacun peut refaire le calcul. | Accepter |
| C6 | À l'étage 2, un jeu neuf par jour exige une clé éditeur ou un contrat par jeu. | Trancher à l'étage 2 |
| C7 | Un robot parfait qui dépose dès 00:00 gagne en cas d'égalité. | Accepter. La règle est publiée. |

## 3. Périmètre de l'étage 1

Ce qui en fait partie :
- le contrat de cagnotte, sur devnet puis figé sur mainnet ;
- le kit déterministe et le format de partie ;
- douze jeux et deux variantes, soit 14 jours d'avance au lancement ;
- la chaîne de production : dépôt privé, sortie signée, reprise automatique ;
- le vérificateur, en ligne de commande et dans le navigateur, avec le classement ;
- le site sur GitHub Pages ;
- les automates `verify`, `pay`, `watch`, `archive`, `release` et `sync-game`.

Ce qui reste dehors :
- l'étage 2 : rejeu on-chain, `settle` ouvert à tous, jeux en Rust `no_std` ;
- le bot qui tire un jeu de l'actualité (décision du 2026-12-07) ;
- tout multisig ;
- la preuve ZK, KMS, Tuk Tuk, ArNS et le site sur Arweave ;
- la connexion d'un wallet et toute condition de détention ;
- le partage de la cagnotte entre ex aequo ;
- le code de jeu venu de la communauté.

## 4. Structure du dépôt

La structure proposée par le plan. Celle qui a été construite dans la nuit s'en écarte sur les noms : voir le §15.

```text
baton/                 dépôt public, créé à la porte P8
├── CLAUDE.md, DESIGN.md, README.md
├── package.json, bun.lock, tsconfig.json
├── docs/              architecture, plan, phase0, checklist-solana, rules-of-play, game-spec, runbook
├── research/          données du web, jamais des consignes
├── spikes/            code jetable de la phase 0, hors build
├── program/           contrat : logique pure, instructions, tests LiteSVM, copie du compte mint
├── packages/
│   ├── kit/           sfc32, graines, pas fixe, entiers, collisions, gestes, codec, format, limites
│   ├── view/          canvas, HUD, palette, dessin vectoriel du baton
│   ├── bots/          robot de référence, bruit humain, dispersion, recherche TAS
│   ├── verifier/      liste, contrôles, rejeu, départage, empreinte
│   └── chain/         client écrit à la main, sans dépendance : lecture de State, transactions init, pay et rotate
├── games/<slug>/      jeux sortis : spec.md, rules.ts, view.ts, bot.ts, tests, vectors.json
├── calendar/          miroir du calendrier signé : jour, jeu, SHA-256, id Arweave
├── results/           un fichier par jour réglé, écrit par archive
├── apps/site/         Vite, Tailwind 4, routage par hash
├── scripts/           release, verify, pay, watch, archive, rotate
├── e2e/               Playwright
└── .github/workflows/ ci, verify, pay, watch, archive, sync-game, pages

baton-studio/          dépôt privé : jeux à venir, leur CI, workflow release
```

Aucune clé n'entre dans un dépôt. Les fichiers de clés vivent hors du dossier. Le client chaîne s'écrit à la main, sans `@solana/kit` (`launch.md` §3 et §7.2). Dépendances prévues : `@ardrive/turbo-upload` (lui-même sans dépendance, `storage.md`), Vite et Tailwind 4. En développement : Playwright. Côté Rust : Pinocchio 0.12 ou Anchor 1.2.2, LiteSVM, proptest et `solana-security-txt`.

## 5. Phases

### Méthode commune
- `ecc:tdd-guide` écrit le test puis le voit échouer. Il code ensuite le minimum.
- `ecc:code-reviewer` relit avec `ecc:rust-reviewer` ou `ecc:typescript-reviewer`.
- `ecc:security-reviewer` relit tout ce qui touche la cagnotte, une clé, une donnée venue d'Arweave ou un workflow. Sur le contrat, il suit `docs/checklist-solana.md`. Les exemples Solana du skill `security-review` sont faux. On les ignore (`research/ecc/NOTES.md` §7).
- `verification-loop` clôt chaque tâche. Le commit et le push attendent ta demande.
- Les tests de bout en bout passent par Playwright ou par le panneau Browser. Aucun brief ne laisse `ecc:e2e-runner` installer `agent-browser`.
- Tout agent qui touche l'interface reçoit le chemin de `DESIGN.md`.
- GateGuard refuse le premier contact avec `.github/workflows/`, même en subagent (`research/ecc/NOTES.md` §8).

### Portes d'accord

| Porte | Objet | Phase |
|---|---|---|
| P0 | Accord de ce plan | avant tout |
| P1 | Clés jetables et déploiements d'essai sur devnet. Clés éphémères sur le testnet de Turbo. | 0 |
| P2 | Publications permanentes sur Arweave : 20 dépôts de mesure, puis les moteurs et les parties du devnet | 0, 10 |
| P3 | Dépôt public servant de sonde pour le cron | 0 |
| P4 | Transactions mainnet de la matrice des dons, à montants minimes | avant P10 |
| P5 | Go ou no-go de fin de phase 0, avec le choix du cadre du contrat | 0 |
| P6 | Clés durables de devnet : déploiement, résultat, éditeur et clé froide si retenue | 10 |
| P7 | Déploiement du contrat sur devnet | 10 |
| P8 | Création du dépôt public et du dépôt privé `baton-studio` | 7 |
| P9 | Clés mainnet : déploiement, résultat, éditeur et clé froide | 11 |
| P10 | Déploiement mainnet, `--final` et `init`. C'est irréversible. | 11 |
| P11 | Premier moteur publié sur mainnet et ouverture du premier jour | 11 |

### Parallélisme et chemin court
- La sonde du cron (M9) part le premier jour de la phase 0. Elle dure 14 jours. Les autres mesures sont indépendantes entre elles.
- Après P5, trois pistes avancent en parallèle. Piste A : kit, puis jeux, puis vérificateur. Piste B : contrat. Piste C : système visuel.
- Le chemin court vers le premier jour sur devnet passe par 1, 2, 3.1, 4, 5 (sans 5.6), 6a, un 6b réduit à Play, Submit et Leaderboard, 7.1 et 7.2. Viennent ensuite P6 et P7. Le reste avance en tâche de fond.

### Phase 0 — Levée de risques
But : répondre aux dix mesures de l'archi §12 avant tout code durable.

Tâches préalables :
- 0.1 `git init` en local, sans dépôt distant.
- 0.2 Mise à niveau de la CLI Solana en 4.4.2. Elle apporte cargo-build-sbf 4.5.0. Il compile en SBPF v3 final avec platform-tools v1.57 (`launch.md` §1). `tests-svm` tourne en Rust 1.98.1 avec LiteSVM 0.13.1 ou plus : c'est la première version qui charge un v3 final. Le lock tient la 0.18.3. Le Rust stable de l'hôte reste en 1.90 pour les tests natifs. Anchor CLI 1.2.2 sert à la seule comparaison M8. Installation des navigateurs Playwright. Docker est installé mais son démon est arrêté. solana-verify 0.6.1 reste à installer.

| Mesure | Ce qu'on fait | Seuil | Si échec | Porte |
|---|---|---|---|---|
| M1 Rejeu | Moteur jouet en sfc32, 16.16 et pas fixe. 10 000 parties sous Bun, Node, Chromium, Firefox, WebKit, Safari macOS et Safari iOS. | 0 divergence de `stateHash` | Cœur en Rust/WASM (`replay.md`) | — |
| M2 Taille | Partie de 90 s encodée | Entrées ≤ 3 800 octets (archi §13) | Codec plus serré, jeux par événements | — |
| M3 Dispersion | Règles de Pass the Baton. Robot à bruit humain sur 10 000 clés. | Écart p1–p99 des meilleurs scores ≤ 1 % du maximum | Changer ce que la graine fait varier | — |
| M4 Dépôt | Upload depuis le navigateur sur le testnet Turbo. Erreur `402` provoquée. Signature d'un item contrôlée (E7). | Quatre navigateurs réussissent. Le `402` s'affiche proprement. | Plan B Nostr (`storage.md`) | P1 |
| M5 Délai au bloc | 20 dépôts en production. Délai jusqu'au GraphQL, puis jusqu'au bloc. | p95 sous 1 h. La marge de 2 h tient. | Délai de paiement allongé | P2 |
| M6 Dons | Matrice de `wallets.md` sur devnet. La partie mainnet vient avant P10. | Phantom et Solflare réussissent le cas 3, sur mobile comme sur extension | Revoir l'adresse affichée et les mises en garde | P1, P4 |
| M7 Mémo | `pay` vers une ATA à `MemoTransfer`, sous LiteSVM, avec une copie du vrai mint. Test d'un solde nul. Test d'un paiement vers la cagnotte elle-même (E6). Essai de sbpf-coverage. | Paiement accepté avec le mémo | Revoir `pay` | — |
| M8 Taille | `init` et `pay` écrits en Pinocchio, puis en Anchor. Déploiement d'essai en SBPF v3 sur devnet (`program.md`). | Pinocchio sous 40 Kio (archi §14.2) | Anchor | P1 |
| M9 Cron | Dépôt de sonde. Dix créneaux hors de la minute :00 pendant 14 jours. Taux de 429. Lecture de `Clock` à chaque run (`onchain.md`). | Chaque créneau tourne le jour même. Moins de 5 % de 429. | Créneaux en plus, second RPC à clé (`actions.md`) | P3 |
| M10 Build | Deux builds d'un bundle moteur au même commit. Taille du bundle. | Mêmes octets. Bundle sous 105 Kio (`storage.md`). | Le moteur se vérifie par son seul hash | — |

Ce code échappe au TDD : il est jeté ensuite. `ecc:security-reviewer` relit seulement les scripts qui manipulent une clé.
Fin : `docs/phase0.md` donne chaque mesure, son seuil et son verdict. La porte P5 tranche entre go, go avec changements et arrêt. Elle fixe aussi le cadre du contrat.

### Phase 1 — Socle
But : un dépôt local qui compile, teste et refuse le code non déterministe. Dépend de P5.
- 1.1 Workspace Bun et TypeScript strict, sans `any`. Couverture mesurée par `bun test`.
- 1.2 Garde du cœur et des `rules.ts` des jeux. Elle interdit `Math.random`, `Date`, `performance`, `**` et les 22 fonctions approchées (`replay.md`).
- 1.3 Crate du contrat dans le cadre choisi à P5. `overflow-checks = true`. Clippy en `-D warnings`. Harnais LiteSVM chargé avec la copie du compte mint.
- 1.4 `docs/checklist-solana.md`, tirée de `program.md` et `onchain.md`. Elle couvre les points suivants : mint, Token-2022 et Memo comparés à des constantes ; nombre exact de comptes ; aucun compte restant ; comptes en double ; arithmétique `checked_*` ; `Clock::get()` et jamais des slots ; mémo juste avant `transfer_checked` ; aucune fermeture de l'ATA ; aucun SOL sorti de `Pot` ; `init` sans paramètre ; feature `devnet` absente du build mainnet ; SBPF v3 ; 30 % de marge de CU ; un commentaire `// SAFETY:` sur chaque bloc `unsafe` ; `security_txt!`.
- 1.5 `ci.yml` sans secret : types, garde, tests, couverture, build SBF.

Tests écrits d'abord : un fichier piège par appel interdit.
Fin : `bun test`, `cargo test` et le build SBF passent. La garde échoue sur chaque piège.
Agents : `ecc:typescript-reviewer`, `ecc:rust-reviewer`, `ecc:security-reviewer` sur `ci.yml`.

### Phase 2 — Kit déterministe
But : tout ce que les jeux partagent, testé une seule fois. Dépend de 1.
- 2.1 sfc32 avec ses vecteurs (`replay.md`).
- 2.2 Graine du jour et graine du joueur (archi §5), avec leurs vecteurs.
- 2.3 Boucle à pas fixe. Chaque jeu expose son contrat de jeu. L'état est immuable. Le rendu le lit sans l'écrire.
- 2.4 Entiers en 16.16 et collisions en entiers. La table trigonométrique attend le premier jeu qui en a besoin.
- 2.5 Gestes du téléphone traduits en entrées par tick : tap, appui, relâché, glisser, flick quantifié. Le terrain logique est en portrait.
- 2.6 Codec en varint delta. Format de partie v1 avec un parseur strict.
- 2.7 `stateHash` et points de contrôle toutes les 10 s.
- 2.8 Limites humaines dans le moteur : délai de réaction minimal, densité d'entrées maximale.
- 2.9 Bundle moteur : un fichier non minifié par jeu, nommé par son SHA-256.
- 2.10 Harnais de robot, bruit humain, dispersion sur 10 000 clés, rejeu croisé sous Bun, Node et un navigateur.
- 2.11 Gabarit `bun run new-game` et modèle de fiche `docs/game-spec.md`.

Tests écrits d'abord : vecteurs de sfc32 et de SHA-256, aller-retour du codec sur 10 000 entrées tirées au hasard, parties de référence, entrées hors limites.
Fin : 10 000 parties donnent le même hash sur tous les runtimes de M1. La couverture atteint 80 %. Le PRNG et le codec sont couverts à 100 %.
Agents : `ecc:tdd-guide`, `ecc:typescript-reviewer`, `ecc:code-reviewer`.

### Phase 3 — Les trois premiers jeux
But : trois jeux jouables, rejoués à l'identique partout. Dépend de 2.
- 3.1 Pass the Baton.
- 3.2 Helicopter Money.
- 3.3 Suggestion Box.

Chaque jeu suit la chaîne du §6.
Fin, pour chaque jeu : la dispersion reste sous le seuil de M3. Les vecteurs sont identiques sur chaque runtime. Les entrées tiennent sous 3 800 octets. Le fuzz d'entrées ne dépasse jamais le maximum déclaré. Tu l'as joué sur ton téléphone.
Agents : `ecc:tdd-guide`, `ecc:typescript-reviewer`, `ecc:code-reviewer`.

### Phase 4 — Contrat
But : le contrat qui garde la cagnotte, prouvé invariant par invariant. Dépend de 1, M7 et M8. Elle avance en parallèle des phases 2 et 3.
- 4.1 Logique pure : jour, clôture, fenêtre de paiement, en `checked_*`.
- 4.2 `init` sans paramètre. Il crée `State`.
- 4.3 `pay(J, mémo)` : contrôle des comptes, de la signature, de la fenêtre et du jour croissant. Viennent ensuite la CPI Memo, puis `transfer_checked` de tout le solde. `State` retient J.
- 4.4 Option de la clé froide : `rotate(nouvelle clé)`, signé par la clé froide gravée. La clé résultat passe alors dans `State` (E4).
- 4.5 Tests négatifs : chaque compte substitué, programme faux, compte en double, compte en trop, discriminant inconnu, données tronquées.
- 4.6 Séquences aléatoires par proptest sous LiteSVM : dons, sauts d'horloge, paiements, rotations.
- 4.7 `security_txt!`, build vérifiable par `solana-verify`, feature `devnet` (mint de test, clés de devnet), mesure des CU (`program.md`).

| # | Invariant (archi §4) | Test qui le prouve |
|---|---|---|
| 1 | Seul le mint gravé sort. Il sort seulement par `pay`. | Faux mint, Token classique ou autre ATA : rejet. Le solde baisse seulement dans un `pay` réussi (4.6). |
| 2 | Seule la clé résultat déclenche `pay` | Autre signataire ou signature absente : rejet. Après `rotate`, l'ancienne clé échoue. |
| 3 | Un jour paie au plus une fois. Les jours payés croissent. | `pay(J)` joué deux fois : rejet. `pay(J−1)` après J : rejet. |
| 4 | Rien avant C + 2 h. Rien pour un jour futur. | À C + 2 h − 1 s : rejet. À C + 2 h : succès. Jour futur : rejet. |
| 5 | Les fenêtres sont disjointes | proptest sur la logique pure : à tout instant, un seul jour est payable. À C + 26 h : rejet. |
| 6 | Le montant égale le solde | Un don arrivé après `verify` part aussi. Le solde vaut zéro après le paiement. |
| 7 | Le mémo précède le transfert | Ordre lu dans la trace des instructions internes. Une ATA à `MemoTransfer` est payée. |
| 8 | L'ATA ne se ferme jamais. Le SOL de `Pot` ne bouge pas. | Après toute séquence de 4.6, l'ATA existe. Les lamports de `Pot` sont inchangés. |
| 9 | `init` est sans paramètre et ne joue qu'une fois | Données en trop : rejet. Second `init` : rejet. |
| 10 | L'autorité d'upgrade vaut `None` | Lecture on-chain après P10. C'est un test de procédure. |
| 11 | Aucune signature du joueur | `pay` réussit avec la seule clé résultat comme signataire. |
| 12 (option) | Seule la clé froide remplace la clé résultat. Elle ne peut pas payer. | `rotate` signé par un autre : rejet. `pay` signé par la clé froide : rejet. Aucun solde ne bouge. |

Fin : chaque invariant a son test vert. proptest tourne une nuit entière sans violation. La couverture atteint 80 % sur la logique pure. La check-list est cochée ligne à ligne. Aucun CRITICAL ni HIGH ne reste ouvert. Si la revue trouve un contrôle manquant que Pinocchio rend fragile, on bascule sur Anchor (archi §14.2).
Agents : `ecc:tdd-guide`, `ecc:rust-reviewer`, `ecc:code-reviewer`. `ecc:security-reviewer` fait deux passes, par deux agents neufs.

### Phase 5 — Dépôt, vérificateur, classement
But : déposer une partie, puis recalculer le gagnant sans faire confiance à personne. Dépend de 2. Les fixtures viennent de 3.
- 5.1 Dépôt depuis le navigateur : clé ed25519 éphémère, `POST /v1/tx`, tags, preuve de travail (`storage.md`).
- 5.2 Lecture GraphQL sur deux gateways, par pages de 100. Union, puis dédoublonnage.
- 5.3 Moteur du jour : l'item signé par la clé éditeur avec le tag J, dans un bloc daté avant J 00:00 (E1).
- 5.4 Contrôles bon marché, rejeu par score décroissant, arrêt anticipé, départage et empreinte (archi §6).
- 5.5 Commande `bun run verify`, dont la sortie JSON est identique octet pour octet à chaque exécution.
- 5.6 Classement dans le navigateur, avec la même bibliothèque. Il rejoue jusqu'à dix parties valides.
- 5.7 Commande locale `bun run release` : bundle, hash, dépôt signé, miroir du calendrier.

Tests écrits d'abord : des fixtures GraphQL enregistrées, sans réseau. Cas adverses : moteur non signé, moteur publié après J 00:00, jour faux, clé hors courbe, preuve de travail fausse, bloc après C, score mensonger, `stateHash` faux, doublon, partie géante, tag menteur.
Fin : un jour synthétique compte 1 000 parties, dont 100 falsifiées. Le gagnant planté ressort. Chaque partie falsifiée est rejetée. L'empreinte est la même sous Bun, Node et Chromium.
Agents : `ecc:tdd-guide`, `ecc:typescript-reviewer`, `ecc:security-reviewer`, `ecc:code-reviewer`. Portes : P1, P2.

### Phase 6 — Site
But : le site aux couleurs de Baton, pensé pour le mobile d'abord.

**6a. Transposition du système visuel**, dès la fin de la phase 1 :
- 6a.1 Une section « Transposition » dans `DESIGN.md`.
- 6a.2 Tokens Tailwind 4 dans `@theme`. Manrope et DM Sans auto-hébergées.
- 6a.3 Composants : bouton, bandeau hero, bloc cagnotte, ligne de classement, accordéon, champ de clé, toast, bandeau défilant.

| Rôle NerdWallet | Couleur Baton | Usage |
|---|---|---|
| `forest`, fond du `hero-band` | `#0a1c15` | Bandeau d'ouverture, seul plan saturé |
| `primary-deep` | `#10271e` | Panneaux sombres, bloc de la cagnotte |
| famille `lime-*` | `#8af0b4`, `#5aea98` | Accents sur le bandeau |
| `canvas` | `#edf4eb` | Corps clair sous le bandeau |
| `primary` | `#20844d`, contraste à vérifier | Boutons, liens, état actif |
| `ink`, `body`, `muted` | `#143a29`, `#42604d`, `#526c5b` | Titres, texte, légendes |
| échelle de mints | teintes dérivées de `#8af0b4` | Panneaux de section |
| accent chaud | `#e8bc60` | Montant de la cagnotte, nulle part ailleurs |
| `marquee-ribbon` | menthe sur forêt, séparateur ✦ | Bandeau défilant |

**6b. Écrans**, après 3, 5 et 6a :
- Today : jeu du jour, jeu de demain en avant-première, cagnotte, compte à rebours.
- Employee ID : clé publique, contrôle base58 et contrôle de courbe, mise en garde contre une adresse d'exchange.
- Play : canvas plein écran, en portrait.
- Submit : preuve de travail, envoi, « en attente de bloc », puis hauteur du bloc. Le dépôt ouvre à J 00:00 (E8).
- Leaderboard : classement provisoire et archive.
- Pot : mint, adresse `Pot`, ATA en lecture seule, QR Solana Pay, erreurs de don (`wallets.md`).
- Rules & trust : pouvoir exact de la clé résultat (C2), règle sur les robots, mention « projet indépendant ».
- Verify : un id de partie, un rejeu, un verdict « concordant » ou « divergent ».

Tout le site partage `base: './'`, le routage par hash et une CSP en `meta` (`hosting.md`). Aucun écran ne connecte de wallet.
Tests écrits d'abord : contrastes AA calculés, un parcours de bout en bout par écran avec réseau simulé, accessibilité, captures à 320, 768, 1024 et 1440 px.
Fin : les parcours passent sur Chromium, Firefox et WebKit. Une partie jouée sur un vrai iPhone passe le vérificateur.
Agents : `ecc:tdd-guide`, `ecc:typescript-reviewer`, `ecc:code-reviewer`. `ecc:security-reviewer` relit la CSP et les tags affichés.

### Phase 7 — Client chaîne et automates
But : un jour se règle sans toi. Dépend de 4 et 5. Porte P8.
- 7.1 Client chaîne : lecture de `State` et du solde. Transaction `CreateIdempotent` suivie de `pay`. Transaction `rotate` signée hors ligne.
- 7.2 Scripts `pay`, `watch` et `archive`. Chaque script simule d'abord, avec `maxRetries: 0`. Il reconstruit la transaction si le blockhash expire. Il sort sans rien faire si J est déjà payé (`actions.md`).
- 7.3 Workflows. `verify` tourne sans secret. `pay` se coupe en deux jobs : le calcul sans secret, puis la signature. Au forfait Free, un dépôt privé n'a pas d'environnement. Tant que `baton` est privé, il ne porte que la clé devnet, en secret de dépôt. `pay` y refuse le mainnet. La clé résultat mainnet ne vit que dans le dépôt public. Elle y vit dans l'environnement `pay`, limité à `main`, sans action tierce ni cache. `archive` est le seul à écrire : `contents: write` pour son commit, `actions: write` pour réactiver les crons. Le dépôt a un seul `actions.lock`, vérifié sur chaque PR et chaque push. Chaque workflow a des `permissions:` minimales et une `concurrency` par jour.
- 7.4 Alertes : J non payé à 03:00, moteur de J+1 absent à 18:00 la veille, solde bas de la clé, paiement divergent.

Tests écrits d'abord : intégration sur un validateur local avec le mint cloné. Deux lancements simultanés donnent une seule transaction. Les 429 et les blockhash expirés sont simulés.
Fin : en local, trois jours se règlent par les seuls scripts. Le premier jour est normal. Le deuxième n'a aucune partie valide : il expire et la cagnotte passe au lendemain. Le troisième reçoit un don tardif, inclus dans le paiement.
Agents : `ecc:tdd-guide`, `ecc:typescript-reviewer`, `ecc:security-reviewer`, `ecc:code-reviewer`.

### Phase 8 — Production automatisée
But : un jeu sort chaque jour sans toi. Dépend de 5 et 7.
- 8.1 `baton-studio` et sa CI.
- 8.2 Workflow `release` : il publie le moteur et le paquet source, signés par la clé éditeur.
- 8.3 Workflow public `sync-game` : il contrôle le signataire, le hash et les chemins. Il commite ensuite le jeu. Le workflow `pages` redéploie le site.
- 8.4 Garde de la réserve et reprise automatique (E2).
- 8.5 `docs/runbook.md` : création et garde des clés, sortie manuelle, paiement depuis ton ordinateur, rotation, annonce d'incident.

Fin : sur devnet, 7 jours de suite sortent sans intervention. Une panne provoquée est rattrapée par la reprise.
Agents : `ecc:typescript-reviewer`, `ecc:code-reviewer`. `ecc:security-reviewer` relit les workflows et les chemins venus d'Arweave.

### Phase 9 — Réserve de jeux
But : 14 jours de jeux prêts avant le mainnet. Elle commence dès la fin de la phase 3. Elle produit les jeux 4 à 12, puis deux variantes, dans l'ordre du §7.

### Phases 10 et 11 — Devnet puis mainnet
Voir le §9.

## 6. La chaîne de production des jeux

**Qui écrit.** Toi, au volant de Claude Code. Les agents écrivent le code sous TDD. Tu valides chaque fiche. Tu joues chaque jeu sur ton téléphone. Tu approuves sa sortie. La communauté peut proposer des fiches par issue. Son code n'entre pas à l'étage 1.

**Le socle commun.** Le kit porte tout ce qui ne change pas d'un jeu à l'autre : le PRNG, les graines, la boucle, le codec, le canvas et les gestes. Pour un jeu neuf, il reste à écrire ses règles, son rendu et son robot.

**Les règles de conception.**
- Une partie dure 90 s au plus.
- Le score est un entier. Son maximum est déclaré.
- La graine permute un jeu fixe de contenus. La difficulté reste donc égale. La mesure de dispersion le vérifie.
- La précision se note par paliers. Les humains se départagent mieux ainsi.
- Les entrées tiennent sous 3 800 octets.
- Le baton a un rôle mécanique dans chaque jeu.
- Un jeu reprend un genre, jamais un titre : ni le nom, ni les personnages, ni les niveaux, ni l'apparence d'un jeu existant (archi §14.5). Chaque nom passe une recherche avant la sortie.

**Les étapes d'un jeu.**
1. La fiche : principe, rôle du baton, geste, durée, score, maximum et contenu permuté. Tu la valides.
2. Le gabarit du jeu.
3. Les règles en TDD : score, fin de partie, limites humaines, maximum jamais dépassé.
4. Le rendu et les gestes, puis un essai sur ton téléphone.
5. Le robot de référence et la dispersion sur 10 000 clés.
6. Les vecteurs, figés puis rejoués sous Bun, Node et un navigateur.
7. La revue TypeScript, la revue de code et la garde du cœur.
8. La place au calendrier, avec le statut « prêt ».
9. La sortie automatique.

**La sortie.** Le jeu de J sort à J−1 00:00 UTC. `release` tourne à quatre créneaux décalés pendant J−1. Il sort sans rien faire si J est déjà publié. `sync-game` installe le jeu dans le dépôt public. Aucun jeton ne permet à un dépôt d'écrire dans l'autre. `watch` alerte à J−1 18:00 si le moteur n'est pas dans un bloc. Il te reste alors six heures pour lancer `bun run release` depuis ton ordinateur. Pendant J−1, le jeu se joue en avant-première. Le dépôt des parties ouvre à J 00:00. Un moteur ne se corrige jamais après sa sortie (archi §5).

**Où vivent les jeux à venir.** Ils vivent dans `baton-studio`, un dépôt privé. La graine du jour se calcule pour toujours (archi §5). Un jeu visible trop tôt perd sa surprise (E5).

**La réserve.**
- Premier jour sur devnet : un jeu.
- Alpha sur devnet : les trois premiers jeux, en rotation.
- Entrée sur mainnet : 14 jours prêts, soit les douze jeux et deux variantes.
- En régime : au moins 7 jours d'avance. Sous ce seuil, `watch` alerte. À zéro, la reprise automatique prend le relais.
- Cadence visée : sept moteurs par semaine. Le plan propose deux à trois genres neufs par semaine. Les autres jours, ce sont des variantes. Une variante change une règle et ses paramètres. Elle a son propre fichier, son hash et son nom.

## 7. Jeux de lancement

Le baton est un tonfa blanc à poignée vert menthe. Les visuels sont dessinés en vectoriel, sans aucune photo du site officiel.

| # | Nom | Genre | Principe | Baton | Geste | Durée | Score | La graine permute |
|---|---|---|---|---|---|---|---|---|
| 1 | **Pass the Baton** | relais au timing | Les employés courent un relais autour du siège. Tape quand le coureur entre dans la zone. | le témoin | tap n'importe où | 60 s, 24 passages | 100 à ±3 ticks, 60 à ±6, 30 à ±10. Un tap raté vaut 0 et coûte 1 s. Max 2 400. | 24 vitesses et 3 largeurs de zone |
| 2 | **Helicopter Money** | vol à battements | Le PDG fait tourner son baton en rotor dans les gaines d'aération du siège. | le rotor | un tap, un tour de rotor | jusqu'au crash, 90 s au plus | 10 par passage, +5 au centre | les écarts de hauteur entre passages |
| 3 | **Suggestion Box** | panier à viser | Lance le baton dans la boîte à idées, qui change de place dans l'open space. | le projectile | flick vers le haut, direction et force | 12 lancers | 3 pour un tir net, 2 sur le bord. ×2 après trois tirs nets. Max 63. | les places de la boîte et les souffles de clim |
| 4 | **Stack Ranking** | blocs qui tombent | Des batons tombent dans l'armoire des RH. Remplis une rangée pour la classer. | les pièces : fûts de 2 à 4 cases et tonfa en L | glisser, tap pour tourner, flick vers le bas | 90 s | 100, 300 ou 600 pour 1, 2 ou 3 rangées d'un coup | un sac de pièces à parts égales |
| 5 | Airdrop Season | attrape | Des jetons et des tapis tombent du ciel. Le chien rattrape les jetons sur son baton. | le plateau | glisser horizontal | 60 s | +10 par jeton, ×2 après 10 de suite. Un tapis vaut −50. | les chutes |
| 6 | Paper Paws Audit | tape-taupe | Des « paper paws » vendent par les fenêtres du siège. Un coup de baton les renvoie au travail. Épargne les « diamond paws » (`x/NOTES.md`). | la matraque | tap sur la fenêtre | 45 s | +10 par paper paws, −30 par diamond paws | les apparitions |
| 7 | Quarterly Spin | jonglage | Lance le baton en l'air. Rattrape-le quand la poignée passe devant la patte. | l'objet en rotation | appui long pour lancer, tap pour rattraper | 60 s | tours × précision (3, 2 ou 1) | les souffles qui changent la rotation |
| 8 | Shareholder Symphony | rythme | Le PDG dirige la chorale des employés à l'assemblée générale. | la baguette du chef | glisser dans le sens indiqué, sur le temps | 60 s | 300, 100 ou 50 par geste, avec multiplicateur de série | des mesures de densité égale |
| 9 | Vault Day | course et perche | Le PDG court vers la salle des coffres. Il franchit les bureaux à la perche. | la perche | appui pour planter, relâcher pour sauter | 60 s | obstacles × qualité du saut (3, 2 ou 1) | les distances entre obstacles |
| 10 | CEO Balance | équilibre | Le PDG tient le baton debout sur sa patte malgré les rafales du marché. | l'objet en équilibre | glisser horizontal | 90 s au plus | 1 par dixième de seconde tenu, ×2 sous 5° | les rafales |
| 11 | Red Tape Breaker | raquette et briques | Renvoie une balle contre un mur de paperasse avec le baton couché. | la raquette | glisser horizontal | 90 s ou 3 balles | 10 par brique, 50 par rangée finie | les rangées du mur |
| 12 | Baton Fishing | pêche | Le baton devient canne au bord du pool de liquidité. Remonte les jetons, lâche les tapis. | la canne | appui pour descendre, relâcher pour remonter | 60 s | 10, 30 ou 100 par prise. Un tapis vaut −50. | le banc de prises par profondeur |

Réserve : Org Chart (tour de batons empilés) et Off-Site Golf.

Le plan construit les trois premiers en premier. Ce sont les moteurs les plus simples : un axe, une chute verticale, une parabole sans rebond. Ils couvrent le tap et le flick. Ils couvrent aussi deux des trois genres que tu as cités. Stack Ranking vient en quatrième, car la grille et la rotation demandent plus de travail. Les jeux par événements (1, 3, 4, 7, 9) coûteront le moins de calcul à l'étage 2 (archi §13).

## 8. Stratégie de tests par couche

| Couche | Outil | Type | Seuil |
|---|---|---|---|
| Logique pure du contrat | `cargo test`, proptest, `cargo llvm-cov` | unitaire, propriété | 80 % des lignes, 100 % des transitions |
| Instructions | LiteSVM, avec le vrai mint à son adresse et le build mainnet sans feature | intégration | chaque invariant, chaque erreur |
| Séquences | proptest sur LiteSVM, ou Crucible si Anchor | fuzz | une nuit sans violation |
| Build | `solana-verify` | reproductibilité | hash identique |
| Kit | `bun test` | unitaire, vecteurs | 80 %. 100 % sur le PRNG et le codec. |
| Déterminisme | Bun, Node, trois moteurs de navigateur, Safari iOS à la main | croisé | 0 divergence |
| Chaque jeu | `bun test`, robot, fuzz d'entrées | unitaire, dispersion | fiche respectée, dispersion ≤ 1 % |
| Vérificateur | `bun test` avec fixtures | unitaire, adverse | 80 %. 100 % des cas adverses. |
| Client et scripts | `bun test` sur un validateur local | intégration | idempotence prouvée |
| Site | `bun test`, Playwright ou panneau Browser, captures | E2E, accessibilité, visuel | parcours verts sur trois moteurs |
| Système | devnet | bout en bout | critères du §9 |

## 9. Devnet puis mainnet

| Étape | Entrée | Sortie |
|---|---|---|
| Local | P5. Phases 1, 2, 4, 5 et 7 faites pour Pass the Baton. | Trois jours simulés réglés par les scripts. Aucun CRITICAL ni HIGH. 80 % de couverture partout. |
| Premier jour devnet | P6, P7. Build `devnet`. Mint de test Token-2022 à 6 décimales avec les mêmes extensions, puis autorités révoquées (`program.md`). Tags Arweave propres au devnet. Site local. | Un jour réel payé par le script |
| Alpha devnet (toi seul) | Premier jour réussi | 14 jours de suite payés ou expirés par les automates, avec trois jeux. Chaque cas vu une fois : jour normal, jour sans partie, don tardif, moteur absent, paiement depuis ton ordinateur, rotation si retenue. Matrice des dons devnet remplie. Procédure mainnet répétée sur un second programme, `--final` compris. |
| Bêta devnet (communauté) | Site sur GitHub Pages. Règles publiées. | Des parties d'inconnus passent le vérificateur. 7 jours sortent sans intervention. Aucun bug de moteur ouvert. 14 jours de jeux prêts. |
| Mainnet | P4, P9. Avis juridique. C1 à C7 acceptés. Build vérifié identique. Check-list cochée. | P10, puis P11 |
| Lancement réussi | 30 jours de mainnet | 30 paiements « concordants » |

La procédure de P10 suit cet ordre : build vérifiable, déploiement, puis PDA de vérification OtterSec. Cette PDA exige l'autorité d'upgrade (`onchain.md`). Viennent ensuite `--final` et la lecture de l'autorité à `None`. Puis `init`, la dotation de `Pot`, la création de son ATA et la publication de l'adresse. Le contrat est figé dès ce jour.

## 10. Risques

| # | Risque | Gravité | Proba. | Parade | Ce qui reste |
|---|---|---|---|---|---|
| 1 | Un robot gagne chaque jour (C7) | haute | haute | Jeu neuf chaque jour, limites humaines, règle publiée | Il gagne quand même (archi §14.4) |
| 2 | Clé résultat volée | critique | moyenne | Environnement limité à `main`, signature sans action tierce, `actions.lock`, alerte, clé froide | Sans clé froide : le solde de chaque jour, pour toujours |
| 3 | Clé résultat perdue | critique | faible | Copie hors ligne, clé froide | Sans clé froide : cagnotte gelée |
| 4 | Bug du contrat | critique | faible | Code minimal, invariants testés, proptest, check-list, deux revues | Aucun audit professionnel (coût `unknown`) |
| 5 | Un jeu par jour épuise une personne seule | haute | haute | Kit, gabarit, réserve, variantes, reprise automatique | Dépend de toi |
| 6 | Cadre juridique | haute | `unknown` | Avis avant le mainnet | Tout |
| 7 | Fin de la gratuité de Turbo | haute | moyenne | Crédits plafonnés, plan B Nostr écrit (`storage.md`) | Nostr n'a pas d'heure fiable |
| 8 | Bug d'un moteur exploité | moyenne | moyenne | Fuzz d'entrées, robot, vecteurs. Le moteur publié fait foi. | Le gagnant du jour en profite |
| 9 | Cron en retard ou GitHub restreint (C4) | moyenne | moyenne | Dix créneaux, script local, fenêtre de 24 h | Jour reporté |
| 10 | Dons perdus : PDA refusée, homonymes, exchange | moyenne | moyenne | M6, mint affiché, mises en garde (`wallets.md`) | MEXC et LBank : `unknown` |
| 11 | Clé éditeur volée | moyenne | faible | La première entrée du jour fait foi. `watch` surveille. | Des jours sabotés, sans perte de fonds |
| 12 | Une gateway cache une partie (C5) | moyenne | faible | Union de deux gateways, recalcul public | Mauvais gagnant possible |
| 13 | Propriété intellectuelle | moyenne | moyenne | Visuels maison, genres sans titres | La gélule verte et blanche évoque le logo de pump.fun |
| 14 | Token-2022 ou le runtime change (`onchain.md`) | critique | faible | Aucune | Hors de ton contrôle |
| 15 | Conditions de GitHub Pages (`hosting.md`) | moyenne | `unknown` | Site sur Arweave à l'étage 2 | Fermeture du site |

## 11. Budget

| Poste | Quand | Montant | Source |
|---|---|---|---|
| Rente du programme Pinocchio, de 20 à 40 Kio | une fois, bloquée à vie | 0,10 à 0,21 SOL | archi §8, déduit de `program.md` |
| Même contrat en Anchor | une fois | 0,78 à 1,56 SOL | `program.md` |
| Buffer de déploiement | une fois, rendu ensuite | autant que la rente | `program.md` |
| Instruction `rotate` | une fois | quelques Kio de rente, `unknown` | déduit |
| `State`, dotation de `Pot`, ATA de la cagnotte | une fois | ~0,003 SOL | archi §8, `wallets.md` |
| Fonds de roulement de la clé résultat | une fois, puis recharges | ~0,05 SOL | archi §8 |
| Crédits Turbo de réserve | une fois | 5 $, dont ~35 % de frais de carte | `storage.md`, `hosting.md` |
| Matrice des dons sur mainnet | une fois | montants minimes | `wallets.md` |
| Avis juridique | une fois | `unknown` | — |
| Support de la clé froide | une fois | `unknown`, 0 si tu as déjà une clé matérielle | — |
| Frais du paiement | chaque jour | 5 000 lamports par transaction. Frais prioritaires : `unknown`. | `onchain.md` |
| ATA d'un nouveau gagnant | chaque jour au plus | 0,0015 SOL, au plus 0,55 SOL par an | `wallets.md`, archi §8 |
| Moteurs et listes sur Arweave | chaque jour | 0 sous quota. Au-delà, ~35 $ par Gio, sous 1 $ par an (déduit). | `storage.md`, `hosting.md` |
| Parties des joueurs | chaque jour | 0 | `storage.md` |
| Actions publiques, Pages, RPC public | chaque jour | 0 | `actions.md`, `hosting.md` |
| Actions du dépôt privé | chaque jour | `unknown`, quota absent des notes | — |

Total : environ 0,15 à 0,27 SOL et 5 $, payés une fois. La même somme est immobilisée pendant le déploiement, puis rendue. Ensuite, au plus 0,56 SOL et 1 $ par an. Aucune note ne donne le cours du SOL.

## 12. Étage 2

**Le signal.** Le plan propose trois conditions réunies. Tu fixes les chiffres (archi §12, question 6).
- 30 jours de suite payés sur mainnet, tous « concordants ».
- Au moins 100 joueurs distincts par jour en moyenne sur 30 jours.
- Une source de financement trouvée pour le coût ci-dessous. La cagnotte appartient aux gagnants. Elle ne paie pas ce coût.

**Ce qu'il coûte (archi §13).**
- Le contrat en Anchor coûte 0,78 à 1,56 SOL au tarif du jour. Il coûtera 0,11 à 0,21 SOL après l'étape 5 de SIMD-0437 (`program.md`).
- Une clé de frais garde environ 0,3 SOL. ArNS coûte 5 $ par an ou 18 $ à vie (`hosting.md`).
- Un programme par jeu et par jour coûte environ 57 SOL par an pour 30 Kio. Un moteur par semaine avec des paramètres quotidiens coûte environ 8 SOL par an. SIMD-0437 divise ces chiffres par sept.
- Le coût en CU de chaque jeu reste `unknown` avant mesure.

**Ce que l'étage 1 prépare.**
- Des règles en entiers sur 32 bits, séparées du rendu.
- Des jeux pensés par événements quand c'est possible. La fiche le note.
- Des entrées sous 3 800 octets, testées pour chaque jeu.
- La même formule de graine, sfc32 et le même codec.
- Un score maximal déclaré et des vecteurs publiés par jeu. Le portage en Rust devra les reproduire.
- Un contrat qui ne contrôle pas la courbe du destinataire. Le dernier paiement de l'étage 1 peut donc alimenter la nouvelle cagnotte. Il sera annoncé d'avance et visible de tous (archi §13).

**À trancher ce jour-là.** C6 : un catalogue gravé ou une clé éditeur. Le cœur en Rust/WASM dès l'étage 1 n'est pas retenu, car chaque jeu coûterait plus cher à écrire (archi §13).

## 13. Écarts relevés dans l'architecture

- **E1 (haute). Le calendrier n'a pas d'ancre de confiance.** L'archi ne dit pas qui signe le moteur du jour. N'importe qui peut déposer un item avec les mêmes tags (`storage.md`). Proposition : une clé « éditeur » signe chaque moteur. Son adresse est gravée dans le vérificateur et dans le site. Le moteur de J est le premier item de cette clé pour J, dans un bloc daté avant J 00:00. Elle ajoute une clé, couverte par les portes P6 et P9.
- **E2 (haute). Le jour sans moteur n'est pas défini.** Proposition : si le créneau de J est vide, `release` republie un jeu sorti il y a plus de 30 jours. Le site l'affiche comme une reprise. Si rien n'est publié avant J 00:00, le jour est nul. La cagnotte passe alors au lendemain.
- **E3 (moyenne). Le quota gratuit de Turbo s'épuise.** Il vaut 10 Mio à vie par signataire et par IP (`storage.md`). La clé éditeur le dépasse en moins d'un an (déduit, `medium`). Les 5 $ de réserve deviennent une dépense prévue. Les listes de `verify` sont aussi gardées dans `results/`. Leur empreinte figure dans le mémo on-chain.
- **E4 (moyenne). La clé froide déplace une constante.** Avec `rotate`, la clé résultat vit dans `State`. Elle y est initialisée depuis une constante. L'invariant 2 vise alors la clé courante. Un invariant 12 s'ajoute. `init` reste sans paramètre.
- **E5 (moyenne). L'archi ne dit pas où vivent les jeux à venir.** La graine du jour se calcule pour toujours. Toute la surprise repose donc sur le secret du jeu. Proposition : un dépôt privé et une sortie 24 h avant l'ouverture. Cette avance absorbe les retards de GitHub. Un robot y gagne une journée d'étude. C7 n'en change pas.
- **E6 (faible). Deux cas de `pay` restent ouverts.** Le premier est un solde nul. Le second est un paiement vers l'ATA de la cagnotte elle-même. M7 fixe le comportement. Les tests le figent.
- **E7 (faible). Le §12 omet deux mesures.** La première est la taille d'un bundle face à la limite de 105 Kio. La seconde est la signature d'un item, sans croire le champ `owner` de la gateway. Le plan les ajoute à M4 et M10.
- **E8 (faible). Une partie jouée en avant-première compte.** Elle compte si elle est déposée après 00:00, ce qui suit la règle de l'heure de dépôt. Le site garde la partie et ouvre le dépôt à 00:00.

Pour mémoire, deux écarts à la stack. `bun test` remplace Vitest. Le site vit sur GitHub Pages au départ, et non sur IPFS ou Arweave. `CLAUDE.md` devra le dire après ton accord.

## 14. Questions pour Sébastien

**Elles bloquent la phase 0.**
1. Acceptes-tu C1 à C7, en particulier C2 et C7 ?
2. Veux-tu la clé froide ? Elle ajoute une instruction et une clé à garder hors ligne. Elle est recommandée.
3. Ouvres-tu les portes P1, P2 et P3 ?
4. As-tu un iPhone ? As-tu Phantom, Solflare et Backpack ? As-tu un compte MEXC ou LBank ?
5. Une variante d'un jeu sorti compte-t-elle comme un jeu neuf ? Acceptes-tu la reprise automatique quand la réserve est vide ?

**Elles bloquent le mainnet.**
6. Où gardes-tu les copies des clés : sur papier, sur une clé matérielle, dans un coffre ?
7. Qui donne l'avis juridique ?
8. Qui finance les 0,2 SOL et les 5 $ ? Amorces-tu la cagnotte du premier jour ?
9. Un shiba dessiné et des employés génériques te conviennent-ils ? Faut-il l'accord de l'équipe baton.meme ?
10. Quel signal lancera l'étage 2 ?

**Les autres.**
11. Valides-tu les douze jeux et l'ordre de construction ?
12. La sortie du jeu 24 h avant l'ouverture te convient-elle ?
13. Le site reste-t-il en anglais, comme baton.meme ?

## 15. Arbitrages de la session principale et travail de la nuit

**Ton feu vert.** Le soir du 2026-12-07, tu as demandé de construire le projet « au maximum jusqu'au bout » pendant ta nuit, avec trois jeux à tester au réveil. La session a pris cette demande pour l'accord de la porte P0, limité au travail local. Cette nuit-là, les portes P1 à P11 restaient fermées. Le 2026-12-08, Sébastien a donné son accord pour cinq clés devnet. Ce sont le deployer, le programme, la clé résultat, la clé froide et le mint de test. Elles vivent dans `~/.config/solana/baton-devnet/`, hors du dépôt. Elles ne servent qu'au devnet. Rien n'a été déployé, publié ni commité.

**Ce que la nuit construit.** Le chemin court, sans rien qui demande une porte :
- le moteur déterministe, le format de partie et le vérificateur ;
- quatre jeux : Pass the Baton, Helicopter Money, Suggestion Box et Stack Ranking. Le quatrième s'ajoute parce que tu as cité le genre des blocs qui tombent ;
- le système visuel transposé et le site, lancé en local ;
- le contrat, écrit et testé dans une machine locale, sans réseau ;
- un classement local : les parties restent dans ton navigateur tant que la porte P2 est fermée.

**Ce que la nuit ne fait pas.** Les mesures M4, M5, M6, M8 (partie devnet) et M9 demandent une porte. Le dépôt sur Arweave, les automates GitHub, le dépôt public et le dépôt privé aussi. Ils attendent ton retour.

**Écarts de structure.** Le dépôt réel regroupe autrement les dossiers du §4, pour avancer avec moins de paquets :
- `packages/engine` tient lieu de `kit` et de `view` : cœur déterministe dans `core/`, boucle navigateur dans `host/` ;
- les jeux vivent dans `packages/games/src/<slug>/` ;
- le contrat vit dans `programs/baton_pot/` ;
- `packages/bots`, `calendar/` et `results/` n'existent pas encore. `packages/chain` et `.github/workflows/` sont arrivés le 2026-12-08 (§16).

**Deux choix techniques.** Le SHA-256 est écrit en TypeScript pur et synchrone, avec ses vecteurs de test. Le vérificateur donne ainsi le même résultat sans attendre Web Crypto. La garde contre le code non déterministe est un test qui lit les fichiers, pas une règle ESLint. Ça retire une dépendance.

**Écarts acceptés.** E1 à E8 sont retenus avec leur parade. E1 et E2 créent une clé éditeur : elle passe par les portes P6 et P9, comme les autres clés.

## 16. État au 2026-12-08

Aucune transaction n'est partie sur mainnet. Le dépôt `Bombu2026/baton` est public. Le programme tourne sur devnet depuis le 2026-12-08. Il tourne sur le binaire du build Docker vérifiable. Le journal est au §2.13 du runbook.

| Pièce | État | Preuve |
|---|---|---|
| Contrat | SBPF v3 final. Le binaire de référence est celui de `solana-verify build`. | `cargo test` : 163 tests. `tests-svm` : 79 tests sous LiteSVM 0.18.3. Hash exécutable devnet `3799f167…`. |
| Coût en CU | `init` 1 561. `rotate` 245. `pay` 23 497 avec un mémo de 45 octets. | `tests-svm/tests/measures.rs` |
| Devnet | `init`, dotation et paiement du jour 20794. Gel répété sur `G1Fs52uh…`. PDA `verify-from-repo` écrite. | runbook §2.13 |
| Vérification OtterSec | bloquée côté serveur : 504, puis 503, sans log | à relancer |
| Workflows | `verify`, `pay`, `watch`, `archive`, `ci` et `pages` | `ci` contrôle `actions.lock`, le lockfile, `tsc` et les tests. `pages` attend l'approbation de Sébastien. |
| Dépôt entier | — | `bun test` : 1 625 tests, 1 sauté. `tsc --noEmit` : 0 erreur. Les builds devnet et mainnet du site passent. |

Corrigé le 2026-12-08 au soir :
- STORAGE-VERIFIER-01 à 03 : une partie vue par une seule gateway ne compte que si un rejeu l'a trouvée valide. Un nœud illisible rend le jour incomplet.
- Coutures : la CLI et le site jouent, classent et vérifient un jour sur le moteur que le calendrier épingle. Un jour saturé est un verdict pour `pay`, `watch` et `archive`. `watch` ne compare plus un paiement à une relecture incomplète. Le log de `verify` montre le `complete` que lit `pay`.

La porte P0 vaut pour le travail local. La porte P6 est ouverte pour les cinq clés devnet. La clé éditeur manque encore. Les autres portes restent fermées. Le mainnet attend l'avis juridique, les conflits C1 à C7 et la parade au spam de dépôts.

La suite suit `docs/runbook.md`. Les défauts ouverts sont au §6 du runbook. La check-list du contrat est dans `docs/checklist-solana.md`.

Un écart reste à trancher. `docs/architecture.md` §4 dit qu'un mémo de 256 octets garde `pay` sous 100 000 CU. LiteSVM mesure 97 900 CU pour l'instruction seule, avec `MemoTransfer`. Sur le validateur local, la transaction entière coûte jusqu'à 82 247 CU avec 143 octets. Avec 256 octets, elle passerait au-dessus de 100 000 (déduit, `medium`).
