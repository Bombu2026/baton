# Rejeu déterministe et score vérifiable

Recherche du 2026-12-07, en lecture seule. « Vérifié » : lu dans la source ou mesuré. « Déduit » : mon raisonnement. Les URL sont en notes de bas de page.

## Verdict

C'est faisable. Un score rejouable au bit près tient si le cœur du jeu n'utilise que des opérations exactes. Pour des mini-jeux d'arcade, du TypeScript en entiers suffit. Un seul fichier WASM partout donne la garantie la plus forte. La graine du jour peut venir de drand quicknet, sans serveur ni secret. Un robot qui joue mieux qu'un humain ne peut pas être bloqué. On peut seulement lui coûter plus cher. La preuve ZK vérifiée on-chain viendra plus tard.

## Règles de déterminisme vérifiées

Vérifié dans ECMA-262 :

- `+ - * /` suivent IEEE 754-2019 en double précision, arrondi au plus proche[^num] (`high`).
- `Math.sqrt`, `Math.fround`, `Math.imul` et `Math.round` ont un résultat exact[^math] (`high`). `floor` et `abs` aussi.
- 22 fonctions sont « implementation-approximated »[^math] (`high`). On y trouve la trigonométrie, `exp`, `pow` et `hypot`. La norme recommande fdlibm sans l'imposer.
- L'opérateur `**` est approché lui aussi[^num] (`high`).
- Les opérations bit à bit passent par ToInt32 : entier 32 bits exact[^toint] (`high`).
- `sort` est stable. L'ordre devient libre si le comparateur est incohérent[^sort] (`high`).
- Les clés d'un objet ont un ordre fixé[^keys] (`high`). `Map` suit l'ordre d'insertion[^map] (`high`).

Vérifié dans les moteurs :

- Sur un même Mac, `Math.tan(7)` donne trois valeurs dans Chrome, Firefox et Safari[^stdlib]. Safari appelle la bibliothèque C de macOS (`medium` : mesure d'un tiers, non refaite).
- V8 a changé trois fois son code pour `sin` depuis 2014. Une version a eu une erreur de 1 063 ULP[^stdlib] (`medium`).

Déduit :

- Le virgule fixe n'est pas obligatoire. Les flottants restent sûrs avec les quatre opérations et `sqrt`. Le danger vient d'un `Math.sin` ou d'un `**` oublié. Des entiers en 16.16, comme Doom, ferment ce risque (`medium`).
- La trigonométrie passe par une table d'entiers versionnée avec le moteur.
- Le cœur n'appelle ni `Math.random` ni `Date`. Le rendu lit l'état sans l'écrire.
- WebKit sous Linux peut différer de Safari.

## Pas fixe et entrées

Vérifié :

- Une boucle à pas fixe avec accumulateur sépare le rendu de la simulation[^gaffer] (`high`).
- Doom enregistre 4 octets par joueur et par tic, à 35 tics par seconde. L'angle de visée tient sur un octet[^doom] (`high`).
- osu! compresse ses trames en LZMA. Chaque trame porte un écart de temps, x, y et les touches. La graine RNG est dans la dernière[^osr] (`high`).

Déduit : on lit les entrées une fois par tick. Le pointeur est quantifié en entiers dans les coordonnées du jeu. On ne code que les changements.

## Générateur pseudo-aléatoire

Vérifié :

- sfc32 et splitmix32 tiennent en opérations 32 bits. La collection de bryc, dans le domaine public, les classe parmi les meilleurs en JS[^bryc] (`high`).
- mulberry32 saute un tiers des valeurs 32 bits selon son auteur[^bryc] (`medium`).
- `pure-rand` (MIT) est actif en décembre 2026[^purerand] (`high`). `seedrandom` (MIT) n'a plus bougé depuis 2019[^seedrandom] (`high`).

Déduit : sfc32 tient en vingt lignes. On le copie avec ses vecteurs de test.

## Moteurs physiques

Vérifié :

- Les paquets `-deterministic` de Rapier en WASM promettent le même résultat partout. Il faut les mêmes valeurs initiales et le même ordre d'ajout[^rapier] (`high`).
- Box2D v3 annonce un déterminisme entre processeurs et compilateurs. L'article ne parle pas de WASM[^box2d] (`high`).

Déduit : un mini-jeu de 90 secondes n'a pas besoin de moteur physique. Des collisions simples en entiers suffisent.

## TypeScript ou Rust/WASM

| Critère | TypeScript en entiers | Rust compilé en WASM |
|---|---|---|
| Garantie | ECMA-262 sans les 22 fonctions ni `**` | WASM : seuls les bits des NaN varient |
| Maths | Table et virgule fixe à écrire | Crate `libm` (MIT) dans le binaire |
| Code exécuté | Même source, trois JIT différents | Mêmes octets partout |
| Vérificateur | Bun lance le moteur tel quel | Bun ou Node chargent le même `.wasm` |
| Outillage | Bun seul | Cible wasm32 et wasm-bindgen |
| Risque | Un appel interdit glissé dans le cœur | Compilateur à figer |

Vérifié :

- WASM n'admet que quatre sources de non-déterminisme[^wasm] (`high`) :
  - les bits et le signe des NaN ;
  - les threads à mémoire partagée ;
  - le relaxed SIMD ;
  - les ressources épuisées.
- Le profil déterministe de WASM rend les NaN canoniques. La norme ne dit pas quel moteur l'applique[^wasmprof] (`high`).
- Rust suit IEEE 754 pour les quatre opérations et `sqrt` sur x86-64 et ARM64. Pas sur i686[^rfc3514] (`high`).
- La précision de `f64::sin` en Rust varie selon la plateforme[^f64] (`high`).

Déduit :

- Le vérificateur ne compile pas Rust en natif. Il charge le `.wasm` du navigateur.
- En TypeScript, on lance le vérificateur sous Bun et sous Node. JavaScriptCore et V8 se contrôlent l'un l'autre.
- Recommandation : TypeScript en entiers et une règle lint sur le cœur. Rust/WASM pour un jeu à flottants ou à physique (`medium`).

Exemples trouvés, aucun populaire :

- netplayjs (ISC, 577 étoiles) fait du rollback en JS. GGRS le fait en Rust, porté au navigateur par Matchbox[^netplayjs][^ggrs] (`medium`).
- Un jeu de course rejoue chaque tour avec le même `sim.wasm` et filtre les TAS[^sttr] (`low` : dépôt sans étoiles).
- botballs-verify tire un résultat d'une ronde drand et d'un Rapier WASM figé[^botballs] (`low`).

## Format de partie enregistrée

Champs proposés (déduit) :

- `format` et `engine` : version du format et SHA-256 du moteur.
- `game`, `day` et `round` : jeu, date UTC et ronde drand.
- `player` : clé publique Solana qui reçoit le gain.
- `tickRate` et `ticks` : fréquence et durée.
- `inputs` : changements d'entrée en varint, puis base64.
- `score` et `stateHash` : score annoncé et hachage de l'état final.
- `checkpoints` : hachage toutes les 10 secondes, pour situer une divergence.

Le joueur ne signe pas. N'importe qui peut recopier une partie et changer la clé. Parade : publier d'abord l'empreinte de la partie et de la clé. À score égal, la plus ancienne empreinte gagne. Il faut alors un horodatage fiable. Dans Nostr, l'auteur écrit lui-même `created_at`[^nip01] (`high`).

## Graine du jour

Vérifié par requêtes le 2026-12-07 :

- quicknet a une période de 3 secondes. Son schéma est `bls-unchained-g1-rfc9380`[^info] (`high`).
- Les relais sont api.drand.sh et drand.cloudflare.com, entre autres. Une API v2 répond aussi[^api] (`high`).
- Les deux relais renvoient `access-control-allow-origin: *` (curl, `high`).
- `randomness` est le SHA-256 de la signature de 48 octets. Contrôlé sur la ronde 34623319 (`high`).
- La ronde d'un instant t vaut ⌊(t − genèse) / 3⌋ + 1 (`high`).
- `drand-client` (Apache-2.0 ou MIT) vérifie la signature dans le navigateur[^client] (`high`). Il s'appuie sur `@noble/curves`, audité par Cure53[^noble] (`high`).
- Le réseau evmnet se vérifie sur Solana par `alt_bn128`. Seul Alea le fait, pour 900 000 CU environ[^alea] (`low`).
- Un leader Solana contrôle en grande partie le blockhash de son bloc[^neodyme] (`high`).

Déduit : graine = SHA-256 d'une étiquette fixe, de la date et de la première ronde après minuit UTC. Personne ne la connaît avant, l'équipe non plus. La confiance repose sur le seuil honnête de la League of Entropy.

## Robots et TAS

Vérifié :

- Les replays Trackmania ne contiennent que les entrées. Un TAS s'y rejoue comme une partie normale[^tasvideos] (`medium`).
- Une enquête Trackmania compte les changements de direction par seconde. Les records signalés vont de 11 à plus de 20. Les meilleurs humains testés plafonnent à 15. Les auteurs disent que ce score ne prouve rien seul[^donadigo] (`medium`).
- Circleguard analyse la régularité des replays osu![^circleguard] (`medium`).
- Tracer (2025) est un cadre manuel d'expertise. Il ne publie aucun taux de détection[^tracer] (`high`).

Ce qu'on ne peut pas empêcher (déduit, `high`) :

- Le moteur et la graine sont publics. Un programme peut chercher la meilleure partie toute la journée.
- Révéler du hasard toutes les 3 secondes ne change rien. Rien ne prouve que les entrées précédaient la ronde suivante.
- Une clé publique ne coûte rien. On ne peut pas limiter les essais.

Ce qui renchérit la triche (déduit, `medium`) :

- Le vérificateur rejette les réactions trop rapides et les entrées trop denses. Un TAS bridé passera, avec moins d'avance.
- On choisit des jeux où un bon humain atteint le plafond. Le robot ne gagne alors qu'une égalité.
- Une fenêtre de jeu courte réduit le temps de calcul. Elle pénalise certains fuseaux.

Avec une cagnotte assez grosse, le gagnant finira par être un programme. Les règles du jeu doivent le dire.

## Voie ZK

Verdict : plus tard. Ni maintenant, ni irréaliste.

Vérifié :

- groth16-solana vérifie une preuve en 78 293 à 108 762 CU. Aucun audit mentionné[^light] (`high`).
- sp1-solana se dit « not audited for production use »[^sp1sol] (`high`).
- risc0-solana a été audité puis archivé. RISC Zero renvoie vers son routeur déployé[^risc0sol] (`high`).
- SP1 en local demande 16 cœurs et 16 Go. L'étape Groth16 prend environ 14 Go[^sp1hw] (`high`).
- RISC Zero exige x86 et Docker pour l'étape SNARK[^risc0] (`high`).
- Un runner GitHub gratuit offre 4 vCPU et 16 Go. Un job dure 6 heures au plus[^runners][^limits] (`high`).

Déduit : le runner gratuit est juste en mémoire et en cœurs. Prouver la seule partie gagnante une fois par jour reste plausible. `unknown` : la durée réelle de preuve. La preuve ZK retire l'arbitre. Elle ne retire pas les robots.

## À tester

1. Un même rejeu donne le même hachage dans Chrome, Firefox et Safari (macOS et iOS). Puis sous Bun et Node.
2. 10 000 parties aléatoires comparées entre Bun et Node.
3. Une règle lint bloque `Math.sin`, `**` et `Math.random` dans le cœur.
4. Taille d'une partie de 90 secondes encodée.
5. Vérification BLS d'une ronde dans le navigateur et sous Bun.
6. Durée de preuve SP1 d'un rejeu sur un runner gratuit.
7. Un TAS maison sur le premier jeu, pour mesurer son avance.

## Sources

Aucun texte adressé à une IA n'a été trouvé dans les pages lues.

[^num]: https://tc39.es/ecma262/#sec-numeric-types-number-add
[^math]: https://tc39.es/ecma262/#sec-function-properties-of-the-math-object
[^toint]: https://tc39.es/ecma262/#sec-toint32
[^sort]: https://tc39.es/ecma262/#sec-sortindexedproperties
[^keys]: https://tc39.es/ecma262/#sec-ordinaryownpropertykeys
[^map]: https://tc39.es/ecma262/#sec-map.prototype.foreach
[^stdlib]: https://dev.to/stdlib/whose-maths-is-it-knc
[^gaffer]: https://gafferongames.com/post/fix_your_timestep/
[^doom]: https://github.com/id-Software/DOOM/blob/master/linuxdoom-1.10/g_game.c
[^osr]: https://github.com/ppy/osu-wiki/blob/master/wiki/Client/File_formats/osr_(file_format)/en.md
[^bryc]: https://github.com/bryc/code/blob/master/jshash/PRNGs.md
[^purerand]: https://github.com/dubzzz/pure-rand
[^seedrandom]: https://github.com/davidbau/seedrandom
[^rapier]: https://rapier.rs/docs/user_guides/templates/determinism/
[^box2d]: https://box2d.org/posts/2024/08/determinism/
[^wasm]: https://github.com/WebAssembly/design/blob/main/Nondeterminism.md
[^wasmprof]: https://webassembly.github.io/spec/core/appendix/profiles.html
[^rfc3514]: https://rust-lang.github.io/rfcs/3514-float-semantics.html
[^f64]: https://doc.rust-lang.org/std/primitive.f64.html
[^netplayjs]: https://github.com/rameshvarun/netplayjs
[^ggrs]: https://github.com/gschup/ggrs
[^sttr]: https://github.com/eric-rolph/serverless-time-trial-racing-game
[^botballs]: https://github.com/DSL4-Digital/botballs-verify
[^nip01]: https://github.com/nostr-protocol/nips/blob/master/01.md
[^info]: https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/info
[^api]: https://docs.drand.love/developer/API-v1/drand-http-api
[^client]: https://github.com/drand/drand-client
[^noble]: https://github.com/paulmillr/noble-curves
[^alea]: https://docs.rs/crate/alea-sdk/0.1.0
[^neodyme]: https://neodyme.io/en/blog/secure-randomness-part-1
[^tasvideos]: https://tasvideos.org/Forum/Topics/22766
[^donadigo]: https://donadigo.com/tmx1
[^circleguard]: https://github.com/circleguard/circleguard
[^tracer]: https://arxiv.org/html/2509.10848v1
[^light]: https://github.com/Lightprotocol/groth16-solana
[^sp1sol]: https://github.com/succinctlabs/sp1-solana
[^risc0sol]: https://github.com/boundless-xyz/risc0-solana
[^sp1hw]: https://docs.succinct.xyz/docs/sp1/getting-started/hardware-requirements
[^risc0]: https://dev.risczero.com/api/generating-proofs/local-proving
[^runners]: https://docs.github.com/en/actions/reference/runners/github-hosted-runners
[^limits]: https://docs.github.com/en/actions/reference/limits
