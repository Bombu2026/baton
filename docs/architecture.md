# Architecture de baton

Statut : révision du 2026-12-07 au soir, produite par `ecc:architect` puis arbitrée par la session principale (§14). Elle suit trois décisions que Sébastien a prises à la lecture de la première version. Pas de multisig. Un jeu nouveau chaque jour. Un départ peu coûteux, puis une mise à jour « 100 % transparent ». Elle remplace la version du matin. Aucun code n'existe. Chaque fait renvoie à sa note de `research/plan/`. « Déduit » marque un raisonnement. `unknown` marque une preuve manquante.

## 0. Verdict

**OK en deux étages.** L'étage 1 engage environ 0,2 SOL (déduit, §8). Un petit contrat figé garde la cagnotte. Une clé « résultat », tenue par l'automate, désigne le gagnant. Les jeux restent hors chaîne. Un nouveau sort chaque jour sans coût on-chain. La clé peut tricher. Sa triche devient visible par tous dans l'heure. L'étage 2 retire cette clé : la chaîne recompte les points. Ce sera un nouveau contrat avec une nouvelle adresse de cagnotte.

### Ce qui change depuis le matin

| Version du matin | Étage 1 |
|---|---|
| Inscription ouverte avec caution | Clé résultat gravée dans le contrat |
| Gardiens Squads et veto | Aucun |
| Multisig d'upgrade puis gel | Contrat figé dès le déploiement |
| Cinq instructions en Anchor | Deux instructions en Pinocchio |
| Graine drand | Graine déterministe. Le moteur du jour fait la surprise. |
| Un seul jeu | Un moteur neuf chaque jour |
| Paiement vers 14 h 41 UTC | Paiement dès 02:00 UTC |

Ce qui reste du matin : le moteur en entiers, le format de partie et la graine liée à la clé. Arweave par Turbo, l'horodatage par bloc et la preuve de travail restent aussi. Le vérificateur reste ouvert. Le classement se rejoue dans le navigateur. Le mémo précède toujours le transfert. L'adresse de don reste un PDA sans données.

### Conflits à arbitrer par Sébastien

| # | Décision figée | Tension à l'étage 1 |
|---|---|---|
| C1 | N'importe qui peut déclencher le paiement | Seule la clé résultat paie. |
| C2 | « Même moi, je ne peux pas détourner » | Faux. La clé paie qui elle veut, une fois par jour. |
| C3 | Contrat immuable | Clé perdue : cagnotte gelée pour toujours. Clé volée : aucune révocation possible. |
| C4 | Paiement à la même heure | L'heure d'ouverture est fixe. GitHub peut retarder le paiement de plusieurs heures (`actions.md`). |
| C5 | Le plus haut score gagne | Le gagnant est celui que calcule l'automate. Une gateway qui cache une partie fausse le calcul. |
| C6 | Un jeu neuf chaque jour, puis 100 % transparent | À l'étage 2, un jeu neuf chaque jour exige une clé éditeur ou un nouveau contrat par jeu. |
| C7 | Robots acceptés | Un robot au maximum dès 00:00 gagne l'égalité. |

## 1. Modèle de confiance

| Rôle | Peut | Ne peut pas |
|---|---|---|
| Joueur | Jouer sous sa clé publique. Publier sa partie sur Arweave. | Être obligé de signer ou de payer |
| Clé résultat (automate) | Payer tout le solde à un compte de son choix, une fois par jour, après l'heure fixe | Payer deux fois un jour. Payer avant l'heure. Sortir un autre jeton. Fermer l'ATA. |
| Toi | Publier les moteurs, le site et le calendrier. Tenir la copie de la clé. | Modifier le contrat. Sortir les fonds autrement que par la clé. |
| Vérificateur (code public) | Recalculer le gagnant | Agir on-chain |
| Donateur | Envoyer du $BATON à `Pot` | Reprendre son don |

**Ce que la clé résultat peut faire de pire.** Elle se désigne elle-même chaque jour. Elle prend alors tout le solde du jour. Le contrat ne sait pas distinguer un gagnant d'une autre adresse. La perte par jour vaut le solde du moment. Le paiement quotidien de tout le solde le garde petit.

**Clé perdue.** Plus aucun paiement n'est possible. Le contrat n'a aucune autre sortie. La cagnotte reste gelée pour toujours. Parade : une copie hors ligne en plus du secret GitHub.

**Clé volée.** Le voleur paie son adresse dès l'heure d'ouverture. Il devance l'automate chaque jour. Personne ne peut le révoquer. La seule réponse : annoncer, arrêter les dons, ouvrir une nouvelle cagnotte. Les vols connus de secrets GitHub montrent que le risque est réel (`actions.md`). Option : signer par AWS KMS en Ed25519 (`actions.md`). Son coût est `unknown`. Voir aussi la clé froide de secours proposée au §14.

**Ce qui rend la triche visible.**
- Chaque paiement est on-chain. Son mémo porte le jour, le gagnant, le score et l'empreinte de la liste.
- Chaque partie est publique sur Arweave. Chaque moteur est public avec son hash.
- Le vérificateur est open source. N'importe qui recalcule le gagnant et l'empreinte.
- Le site rejoue les meilleures parties. Il affiche « concordant » ou « divergent » à côté du paiement.

Visible ne veut pas dire réparable. Aucune instruction ne reprend un paiement.

**« Même moi, je ne peux pas détourner » à l'étage 1.** C'est faux. Tu peux détourner une cagnotte par jour au plus. Tu ne peux pas le faire avant l'heure. Tu ne peux pas le faire en cachette. La phrase redevient vraie à l'étage 2.

Hors de ton contrôle : Token-2022, modifiable par une clé tierce (`onchain.md`). Le runtime et l'horloge changent par feature gate. GitHub, Turbo et les gateways restent des tiers. Les wallets face à un PDA aussi (`wallets.md`). Les robots et le cadre juridique également.

## 2. Vue d'ensemble

| Composant | Rôle |
|---|---|
| Contrat | Pinocchio, deux instructions, figé au déploiement |
| Moteurs | TypeScript en entiers. Un fichier immuable par jour, publié sur Arweave. |
| Calendrier | Jour, hash du moteur, id Arweave |
| Parties | Arweave par Turbo, clé éphémère, preuve de travail |
| Vérificateur | Script Bun public. Le même code tourne dans le navigateur. |
| Automate | GitHub Actions. Il calcule puis paie avec la clé résultat. |
| Site | GitHub Pages au départ. Arweave et ArNS plus tard. |

```mermaid
flowchart LR
  T[Toi] -->|moteur du jour + calendrier| AR[(Arweave)]
  S[Site, GitHub Pages] -->|partie + preuve de travail| AR
  AR -->|GraphQL, deux gateways| V[Vérificateur public]
  V --> B[Automate GitHub, clé résultat]
  B -->|pay : mémo + transfer_checked| P[Contrat figé]
  DON[Donateurs] --> C[(ATA de la cagnotte)]
  C --- P
  P --> W[ATA du gagnant]
  V -.->|recalcul par tous| S
```

## 3. La journée type (UTC)

J va de J 00:00 à J+1 00:00. C désigne la clôture de J. La date de dépôt vient du bloc Arweave (§5).

| Heure | Événement |
|---|---|
| J 00:00 | Le moteur de J est en ligne. Le jour s'ouvre. |
| J 00:00 à 23:45 | Le site accepte des parties. Il s'arrête 15 min avant C. |
| C = J+1 00:00 | Seules comptent les parties dans un bloc daté de [J 00:00, C). |
| C+1 h 30 | `verify` calcule le gagnant. Il publie la liste et son empreinte. |
| C+2 h = 02:00 | La fenêtre de paiement de J s'ouvre. |
| 02:03, 02:17, 02:41, 03:29, puis six créneaux | Crons `pay`. Paiement typique vers 02:05. |
| J+2 02:00 | La fenêtre de J se ferme. Un jour non payé laisse sa cagnotte au suivant. |

Le délai de 2 h couvre l'entrée des bundles en bloc. Une seule mesure donne 4 min (`storage.md`). Une mesure sur 20 dépôts fixera ce délai avant le déploiement.

## 4. Contrat de cagnotte

Choix : Pinocchio (`program.md`). Le code tourne sur la 0.10.2. La 0.12 demande Rust 1.89, plus récent que celui des platform-tools. Tous les comptes sauf un ont une adresse fixe. La validation se réduit donc à comparer des clés à des constantes. Le binaire reste petit. Le format exact des instructions et de `State` est dans `programs/baton_pot/abi.json`. Un test échoue si ce fichier s'écarte du code.

### Comptes

| Compte | Seeds | Contenu |
|---|---|---|
| `Pot` | `["pot"]` | aucune donnée, un peu de SOL, propriété du System Program |
| ATA de la cagnotte | ATA(`Pot`, mint, Token-2022) | solde $BATON, `ImmutableOwner` |
| `State` | `["state"]` | 41 octets : tag, dernier jour payé, clé résultat courante |

Constantes gravées : clé résultat initiale, clé froide, mint, Token-2022, Memo, heure de clôture, délai de 2 h, fenêtre de 24 h. La clé résultat courante vit dans `State`. `init` l'y écrit depuis la constante. La feature `devnet` grave un mint de test et des clés propres au devnet. Un build `mainnet` ou `devnet` refuse de compiler tant qu'une valeur de substitution reste.

### Instructions

| Instruction | Signataire | Conditions | Effet |
|---|---|---|---|
| `init()` | n'importe qui | `State` absent. Aucun paramètre. | Crée `State` au jour 0 avec la clé résultat initiale. |
| `pay(J, mémo)` | clé résultat courante, lue dans `State` | C(J) + 2 h ≤ Clock < C(J) + 26 h. J > dernier jour payé. Solde non nul. Mémo de 1 à 256 octets. | CPI Memo puis `transfer_checked` de tout le solde vers le compte désigné. `State` retient J. |
| `rotate(clé)` | clé froide et nouvelle clé résultat | Nouvelle clé ni nulle, ni égale à la clé froide, ni égale à la clé courante. La clé des données égale le compte co-signataire. | Remplace la clé résultat dans `State`. Aucun solde ne bouge. |

Le mémo de l'automate tient en 130 octets environ : jour, id Arweave de la liste, empreinte SHA-256. Le plafond de 256 octets garde `pay` sous 100 000 CU, avec `MemoTransfer` compris. Le compte désigné doit être un compte Token-2022 du mint. Le contrat refuse tout compte détenu par `Pot`, l'ATA de la cagnotte comprise. `transfer_checked` refait le contrôle du mint. Une cagnotte vide est refusée. Le jour reste alors payable (E6). Le contrat ne contrôle pas la courbe du gagnant. Le vérificateur le fait. Ce choix permet aussi la migration vers l'étage 2 (§13). L'automate crée l'ATA du gagnant par `CreateIdempotent` dans la même transaction.

La clé froide reste hors ligne. Elle ne sert qu'à `rotate`. Elle ne peut jamais devenir la clé résultat. Une clé résultat volée ou perdue se remplace donc sans toucher au contrat. La nouvelle clé co-signe `rotate`. Une clé mal recopiée ne peut donc pas bloquer `pay`. Le retour à une ancienne clé reste permis.

### Machine à états d'un jour

```mermaid
stateDiagram-v2
  [*] --> Ouvert: Clock ≥ J 00:00
  Ouvert --> Clos: Clock ≥ C
  Clos --> Payable: Clock ≥ C + 2 h
  Payable --> Payé: pay par la clé résultat
  Payable --> Expiré: Clock ≥ C + 26 h
  Payé --> [*]
  Expiré --> [*]
```

`Expiré` arrive par le temps seul. La cagnotte reste pour le jour suivant.

### Invariants

1. Seul le mint gravé sort de l'ATA de la cagnotte. Il ne sort que par `pay`.
2. Seule la clé résultat courante, lue dans `State`, déclenche `pay`.
3. Un jour paie au plus une fois. Les jours payés croissent strictement.
4. Aucun paiement avant C + 2 h. Aucun paiement d'un jour futur.
5. Les fenêtres de paiement sont disjointes.
6. Le montant égale le solde au moment du paiement.
7. Le mémo précède le transfert.
8. Aucune instruction ne ferme l'ATA de la cagnotte. Aucune ne déplace le SOL de `Pot`.
9. `init` ne prend aucun paramètre. Une seconde initialisation échoue.
10. L'autorité d'upgrade vaut `None`.
11. Aucune instruction n'exige la signature du joueur ou du gagnant.
12. Seule la clé froide remplace la clé résultat. Elle ne peut pas payer. `rotate` ne déplace aucun solde.

Deux de ces garanties ne tiennent que sous condition. Une clé résultat perdue se remplace par la clé froide. Perdre les deux gèle tout (invariants 2 et 12). Un changement de Token-2022 peut casser `pay` (`onchain.md`).

## 5. Jeux hors chaîne

### Moteur

Repris du matin (`replay.md`) :
- TypeScript en entiers ou en virgule fixe 16.16 ;
- règle lint contre `Math.random`, `Date`, `**` et les 22 fonctions approchées ;
- pas fixe, entrées lues une fois par tick, rendu en lecture seule ;
- PRNG sfc32 avec ses vecteurs ;
- un fichier immuable par jour, nommé par son SHA-256, inscrit au calendrier ;
- limites humaines dans le moteur : délai de réaction et densité d'entrées.

Un moteur ne se corrige jamais en cours de journée. Chaque moteur sépare ses règles de son rendu. Chaque moteur publie ses vecteurs de test. Ces deux règles préparent l'étage 2.

### Format de partie

Champs : `format`, `engine`, `game`, `day`, `player`, `tickRate`, `ticks`, `inputs`, `score`, `stateHash`. Les entrées se codent en varint delta. Le joueur ne signe pas.

### Graines

- graine du jour = SHA-256(« baton/day/v1 », id du contrat, J) ;
- graine du joueur = SHA-256(« baton/player/v1 », graine du jour, clé publique).

drand sort. La surprise vient du moteur du jour. La même formule servira à l'étage 2. La graine du joueur empêche toujours de republier la partie d'un autre sous sa propre identité.

### Identité invisible et rattachement

À la première visite, le navigateur crée une paire de clés Ed25519 par Web Crypto. Elle reste dans le stockage local du site. Le joueur ne la voit jamais. Sa clé publique sert d'identité. Elle remplit le champ `player` de la partie. La graine du joueur en dérive comme avant. Le joueur joue donc sans donner d'adresse.

Pour viser la cagnotte, le joueur donne l'adresse de son wallet. Le navigateur signe alors un rattachement avec la clé privée de l'identité. Le rattachement contient `format`, `guest`, `wallet`, `day` et `signature`. La signature couvre l'étiquette `baton/link/v1`, l'id du contrat, le jour, l'identité et le wallet. Le wallet ne signe rien. Un rattachement vaut pour toutes les parties du jour de cette identité. La partie déjà jouée compte aussi. Le navigateur garde l'adresse. Chaque jour suivant, il signe seul le rattachement du jour.

Le vérificateur classe toujours par identité. Il contrôle ensuite chaque rattachement : format strict, clés sur la courbe, signature par Web Crypto. Le premier rattachement valide d'une identité gagne. L'ordre suit la hauteur de bloc, puis l'id. Un second rattachement vers une autre adresse est ignoré et signalé. Une partie sans rattachement apparaît au classement comme « guest ». La cagnotte paie la meilleure partie valide dont l'identité a un rattachement valide. Le vérificateur rejoue plus loin que la limite tant qu'il n'a pas trouvé cette partie. La CLI lit les rattachements avec `--links` et sort `payable` avec son adresse.

Ce que le modèle garantit :
- seul le détenteur de l'identité peut rattacher ses parties ;
- personne ne peut s'attribuer la partie d'un autre ;
- un rattachement ne vaut que pour un jour et un déploiement ;
- la clé privée ne quitte pas le navigateur et n'entre dans aucune partie.

Ce qu'il ne garantit pas :
- un navigateur sans Ed25519 en Web Crypto passe en mode simple. Il joue sous l'adresse saisie, sans rattachement. Le vérificateur ne paie pas encore ces parties (point ouvert) ;
- vider le stockage du site perd l'identité. Les parties déjà jouées ne peuvent plus être rattachées ;
- un script injecté dans le site pourrait lire la clé privée.

### Heure de dépôt et boîte aux lettres

L'ordre on-chain ne fait pas foi à cet étage. Il faut une heure tierce que tout le monde relit.

| Source | Pour | Contre |
|---|---|---|
| Bloc Arweave par Turbo | Heure tierce. Antidatage impossible. Relu par tous. | Délai jusqu'au bloc. Précision `unknown` (`storage.md`). |
| `created_at` de Nostr | Gratuit, immédiat | Le client choisit l'heure (`storage.md`) |
| Reçu signé de Turbo | Précis à la milliseconde | Seul le navigateur du joueur le reçoit (`storage.md`) |
| Première vue par l'automate | Simple | Personne ne peut la recalculer |

Choix : le bloc Arweave. La boîte aux lettres est donc Arweave par Turbo. Le dépôt est gratuit sous 105 Kio (`storage.md`). Une clé ed25519 éphémère signe dans l'onglet. Le site affiche « en attente de bloc », puis la hauteur du bloc. Plan B si Turbo devient payant : des crédits plafonnés pour le projet. Sa sûreté dans un site public est `unknown`.

## 6. Vérificateur, égalité et classement

Algorithme :
1. lister les parties du jour sur `turbo-gateway.com` et `arweave.net`, puis faire l'union ;
2. garder les blocs datés de [J 00:00, C) ;
3. contrôles bon marché : tags, taille, hash du moteur, clé sur la courbe, preuve de travail ;
4. trier par score annoncé ;
5. rejouer dans cet ordre. Une partie vaut si le score et `stateHash` concordent ;
6. s'arrêter sous le meilleur score validé ;
7. départager par la hauteur de bloc, puis par l'id Arweave ;
8. publier la liste triée et son empreinte.

L'égalité va au bloc le plus ancien. Un robot qui dépose à 00:00 gagne donc l'égalité. L'ordre dans un même bloc se manipule par l'id. Le classement rejoue jusqu'à dix parties valides dans le navigateur.

## 7. Site et automates

Site : build Vite statique, routage par hash, CSP en `meta` (`hosting.md`). Il vit d'abord sur GitHub Pages, gratuit. Ses conditions excluent une activité commerciale (`hosting.md`). Leur application à baton est `unknown`. Arweave et ArNS viennent avec l'étage 2. Le site ne connecte aucun wallet.

| Job | Déclencheur | Secret | Rôle |
|---|---|---|---|
| `verify` | C+1 h 30, puis chaque heure | aucun | calcule et publie la liste |
| `pay` | dix crons dès 02:03 | clé résultat, environnement limité à `main` | crée l'ATA puis paie. Sort si J est déjà payé. |
| `watch` | chaque heure | `GITHUB_TOKEN` | compare le paiement au calcul. Alerte si J n'est pas payé à 03:00. |
| `archive` | après `pay` | `contents: write`, job dédié | commite le résultat. Le commit garde le cron en vie (`actions.md`). |

Le rejeu tourne sans secret. La signature tourne dans un job séparé, sans action tierce (`actions.md`). Avec la copie hors ligne de la clé, tu peux lancer `bun run pay` hors de GitHub.

## 8. Coût

### Anchor ou Pinocchio

| Option | Taille | Rente au tarif du jour | Risque |
|---|---|---|---|
| Anchor 1.2.2 | 150 à 300 Kio (`program.md`) | 0,78 à 1,56 SOL | Contrôles déclarés |
| Pinocchio 0.12 | `unknown`, sans doute quelques dizaines de Kio | ~0,10 à 0,21 SOL pour 20 à 40 Kio | Contrôles à la main, `unsafe` |

Le tarif vaut environ 0,0052 SOL par Kio (déduit de `program.md`). Il tombera vers 0,0007 après l'étape 5 de SIMD-0437 (`program.md`). Le buffer immobilise le double le temps du déploiement. Il revient ensuite (`program.md`). Après `--final`, la rente du programme reste bloquée à vie.

### Budget de l'étage 1

| Poste | Coût | Source |
|---|---|---|
| Programme figé, Pinocchio | ~0,10 à 0,21 SOL bloqués (taille `unknown`) | déduit de `program.md` |
| Buffer de déploiement | autant, rendu après | `program.md` |
| `State`, dotation de `Pot`, ATA de la cagnotte | ~0,003 SOL | déduit de `onchain.md`, `wallets.md` |
| Fonds de roulement de la clé | ~0,05 SOL | déduit : 5 000 lamports par transaction (`onchain.md`) |
| ATA des nouveaux gagnants | 0,0015 SOL chacune, 0,55 SOL par an au plus | `wallets.md` |
| Site sur GitHub Pages | 0 | `hosting.md` |
| Parties des joueurs | 0 | `storage.md` |
| Moteurs et listes sur Arweave | 0 sous quota, 5 $ de réserve | `storage.md` |
| GitHub Actions, RPC public | 0 | `actions.md` |
| Avis juridique | `unknown` | — |

Total engagé : environ 0,15 à 0,3 SOL et 5 $. La même version en Anchor coûterait 0,8 à 1,6 SOL.

## 9. Contrat ou simple wallet

| Critère | Contrat figé + clé résultat | Wallet tenu par l'automate |
|---|---|---|
| Coût de départ | ~0,15 à 0,3 SOL | ~0,002 SOL |
| Sortie des fonds | Une fois par jour, après l'heure fixe, vers un seul compte | À tout moment, en totalité |
| Clé volée | Le solde du jour, chaque jour | Tout, tout de suite |
| Clé perdue | Cagnotte gelée pour toujours | Cagnotte perdue pour toujours |
| Règles lisibles on-chain | Oui | Non |
| Garde des fonds par toi | Indirecte, par la clé | Directe |
| Dons depuis les wallets | PDA : comportement `unknown` (`wallets.md`) | Wallet classique : accepté partout |
| Risque juridique | `unknown` | `unknown`, sans doute plus exposé : tu détiens les dons |
| Passage à l'étage 2 | Dernier paiement vers la nouvelle cagnotte | Simple transfert |

Recommandation : le contrat. Il coûte environ 0,2 SOL de plus. Il limite le vol à un jour. Il montre des règles que tu ne peux plus changer. Confiance `medium`.

## 10. Décisions

| Choix | Options | Recommandation | Confiance |
|---|---|---|---|
| Qui désigne le gagnant | Clé résultat, inscription ouverte avec caution, chaîne | Clé résultat, pour un départ peu coûteux | `high` |
| Cadre du contrat | Anchor, Pinocchio, natif | Pinocchio, après mesure de taille | `medium` |
| Heure de dépôt | Bloc Arweave, Nostr, reçu Turbo | Bloc Arweave | `medium` |
| Graine | drand, déterministe | Déterministe, compatible étage 2 | `medium` |
| Égalité | Bloc le plus ancien, tirage, partage | Bloc le plus ancien | `medium` |
| Fenêtre de paiement | Curseur, 24 h | 24 h, aucun curseur | `medium` |
| Garde de la clé | Secret GitHub et copie hors ligne, KMS | Secret GitHub et copie hors ligne | `low` |
| Site | GitHub Pages, Arweave | GitHub Pages au départ | `medium` |

## 11. Modèle de menace

| Attaque | Parade | Risque résiduel |
|---|---|---|
| Clé résultat volée | Environnement GitHub, job sans action tierce, alerte | Le solde de chaque jour, sans recours |
| Clé résultat perdue | Copie hors ligne | Cagnotte gelée pour toujours |
| Faux gagnant désigné par toi | Rejeu public, mémo, `watch` | Visible, irréparable |
| Bug du vérificateur | Tests, cas adverses, rejeu dans le navigateur | Mauvais gagnant payé |
| Gateway qui cache une partie | Union de deux gateways | Mauvais gagnant |
| Partie sans bloc avant C | Clôture du site à 23:45, statut affiché | Partie perdue |
| Copie d'une partie | Graine liée à la clé | Aucun connu |
| Robot parfait | Règle annoncée | Il gagne |
| Spam du stockage | Preuve de travail, contrôles bon marché | Quota par IP `unknown` |
| Fin de la gratuité Turbo | Crédits plafonnés | Coût par partie |
| Bug d'un moteur du jour | Moteur immuable, vecteurs | Exploit de ce jour |
| Gagnant qui bloque son paiement | Mémo, ATA créée par l'automate, mint sans gel | Aucun connu |
| Bug du contrat | Code minimal, LiteSVM, build vérifiable | Fonds gelés |
| Changement de Token-2022 | Aucune | Hors contrôle |
| Site falsifié | Adresse publiée ailleurs, attestation | Compte GitHub volé |
| Homonymes du token | Mint gravé | Dons perdus |
| GitHub restreint | Script local, copie de la clé | Jour expiré si rien en 24 h |

## 12. Avant le code

Mesures :
1. Rejeu identique dans Chrome, Firefox, Safari et iOS, puis sous Bun et Node (`replay.md`).
2. Taille d'une partie de 90 s.
3. Dispersion des scores selon la clé sur un moteur.
4. Upload Turbo depuis le navigateur et `402` provoqué (`storage.md`).
5. Délai jusqu'au bloc sur 20 dépôts. Le p95 fixe le délai de paiement.
6. Matrice des dons vers le PDA (`wallets.md`).
7. `pay` vers une ATA à `MemoTransfer`, sous LiteSVM avec une copie du vrai mint (`program.md`).
8. Taille du binaire Pinocchio, donc sa rente.
9. Retard des crons et taux de 429 sur deux semaines (`actions.md`).
10. Deux builds identiques d'un moteur au même commit.

Questions pour Sébastien :
1. Acceptes-tu C1 à C7 ?
2. Contrat ou simple wallet ?
3. Clôture à 00:00 UTC et paiement dès 02:00 ?
4. Où gardes-tu la copie de la clé ? Veux-tu KMS ?
5. Qui écrit un moteur neuf chaque jour ?
6. Quel signe dira que « ça marche » pour lancer l'étage 2 ?
7. Qui donne l'avis juridique ?

## 13. Étage 2 : la mise à jour « 100 % transparent »

La chaîne recompte les points. La clé résultat disparaît. Le design est prêt dans ses grandes lignes :
- `submit` rejoue la partie on-chain. Le contrat garde le meilleur score du jour ;
- un relais public inscrit les parties. Le joueur ne signe toujours rien ;
- `settle` paie le meneur. N'importe qui l'appelle, dans une fenêtre de 24 h ;
- à score égal, le premier dépôt on-chain gagne. L'ordre on-chain remplace le bloc Arweave ;
- la boîte aux lettres peut passer sur Nostr. L'heure du client ne compte plus ;
- chaque jeu devient un crate Rust `no_std`. Il compile en SBF et en WASM.

Deux formes pour un jeu neuf chaque jour :
- un catalogue gravé en rotation : zéro clé. Un jeu neuf demande alors un nouveau contrat ;
- un programme par jeu, appelé par CPI et inscrit N jours avant par une clé éditeur. Cette clé peut publier un jeu truqué, visible N jours avant.

Détail déjà étudié pour la seconde forme :
- le contrat exige que le programme d'un jeu soit lui-même figé. Il l'appelle avec la graine du joueur, des paramètres et les entrées. Il lit le score en retour ;
- le jeu d'un jour se fige N jours avant (3 proposés). Le code est public depuis son inscription ;
- un jeu de secours gravé sert les jours sans inscription. Le système tourne donc sans personne ;
- l'éditeur peut renoncer à sa clé. Le contrat devient alors un catalogue gravé ;
- un programme par jour coûte environ 57 SOL par an pour 30 Kio au tarif du jour. Il coûte 285 SOL par an pour 150 Kio. Un moteur par semaine avec des paramètres quotidiens tombe à environ 8 SOL par an. La rente annoncée par SIMD-0437 divise ces chiffres par sept (déduit de `program.md`).

Les ordres de grandeur tiennent pour les exemples cités (déduit de `onchain.md`). Un jeu de vol à battements coûte quelques dizaines de milliers de CU. Un jeu de blocs court coûte 0,4 à 0,6 million de CU, avec une décision par pièce. Il demande une transaction de 4 096 octets. Un jeu de panier sans rebond coûte environ 20 000 CU. Tout reste `unknown` avant mesure.

C'est un nouveau contrat avec une nouvelle adresse de cagnotte. Le passage se fait par un dernier paiement de l'étage 1, annoncé d'avance, vers la nouvelle cagnotte. Ce paiement utilise le pouvoir de la clé résultat. Il reste visible par tous.

Coût : le contrat en Anchor coûte 0,78 à 1,56 SOL au tarif du jour (`program.md`). Il coûtera 0,11 à 0,21 SOL après l'étape 5 de SIMD-0437. Une clé de frais garde environ 0,3 SOL. ArNS coûte 5 $ par an ou 18 $ à vie (`hosting.md`).

À préparer dès l'étage 1 :
- des règles en entiers sur 32 bits, séparées du rendu ;
- des jeux pensés par événements ou par décisions, pour tenir dans le budget de calcul ;
- des entrées compactes, sous 3 800 octets ;
- la même formule de graine, liée à la clé ;
- sfc32 et le même codec ;
- un score maximal déclaré par jeu ;
- des vecteurs de test publiés par jeu. Le portage Rust devra les reproduire.

Option : écrire les règles en Rust compilé en WASM dès l'étage 1. Le passage n'exigerait alors aucun portage. Le développement de chaque jeu coûterait plus cher.

## 14. Arbitrages de la session principale

La session principale a relu ce document contre les sept notes de recherche. Elle garde l'étage 1 tel quel. Elle ajoute six précisions.

1. **Une clé froide de secours, à décider.** Une clé volée dans GitHub tue ce contrat : rien ne la révoque. Une seule instruction de plus corrige ça. Une seconde clé, gardée hors ligne par Sébastien, peut remplacer la clé de l'automate. Elle ne peut rien faire d'autre. Elle n'ajoute aucun pouvoir : celui qui tient la clé résultat désigne déjà le gagnant. Elle coûte un peu de code et une clé de plus à garder. La session la recommande. C'est la question 8.
2. **Pinocchio ou Anchor se décide sur mesure.** La phase 0 mesure la taille des deux binaires. Pinocchio l'emporte s'il reste sous 40 Kio et si la revue Rust ne trouve aucun contrôle manquant. Sinon Anchor, plus cher et plus sûr pour un débutant sur Solana.
3. **Le jeu du jour sort avant minuit.** Un cron GitHub peut prendre des heures de retard. Le moteur de J est donc publié avant J 00:00. La fenêtre du jour reste fixée par l'heure des blocs Arweave. Une partie déposée trop tôt ne compte pas.
4. **Un jeu neuf chaque jour gêne un peu les robots.** Il faut réécrire le robot chaque jour. Ça ne les empêche pas : le code du jeu est public et un programme joue mieux qu'un humain. Le risque numéro un reste entier.
5. **Les jeux s'inspirent d'un genre, pas d'un titre.** Un jeu de blocs qui tombent, un jeu de vol à battements, un panier à viser : oui. Le nom, les personnages, les niveaux ou l'apparence d'un jeu existant : non.
6. **Le `CLAUDE.md` du projet doit suivre.** Ses décisions figées disent encore « n'importe qui peut déclencher le paiement ». Son point ouvert parle de vérification par le programme. Les deux relèvent maintenant de l'étage 2. La mise à jour attend l'accord de Sébastien sur C1 à C7.

Limite de ce document : aucune taille, aucun délai et aucun coût n'est mesuré. Les dix mesures du §12 passent avant le premier fichier de code durable.
