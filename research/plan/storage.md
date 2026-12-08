# Stockage des parties : Arweave ou Nostr ?

État au 2026-12-07. Recherche en lecture seule : aucun upload, aucune clé, aucune transaction.
Les faits numérotés sont vérifiés : lus dans la source ou observés par requête. `déduit` marque mon raisonnement.

## Verdict

Arweave par le service Turbo, avec Nostr en plan B non construit. Confiance `medium`.

Turbo accepte gratuitement un replay de moins de 105 KiB signé par n'importe quelle clé. Une clé éphémère du navigateur suffit. Chaque partie finit dans un bloc Arweave daté par un tiers. Nostr est gratuit lui aussi. Mais le client y choisit l'heure de l'événement. Aucun relais ne promet non plus de garder les données. Je n'ai rien trouvé de mieux sans serveur ni paiement du joueur. Le point faible d'Arweave : la gratuité est une politique commerciale de Turbo. Elle peut changer.

## Faits vérifiés

### Arweave et Turbo

1. Le service de production annonce une limite gratuite de 107 520 octets (105 KiB). Son `freeTier` donne 10 MiB à vie par signataire et 10 MiB par IP. `high`. https://upload.ardrive.io/v1/info
2. Selon la doc, un item de 105 KiB ou moins est gratuit. Il suffit de le signer avec n'importe quelle clé puis de le poster sur `/v1/tx`. `high`. https://docs.ar.io/build/upload/x402-uploading-to-turbo/
3. Le quota gratuit appartient au signataire. Un quota par IP s'y ajoute. Ces chiffres sont une politique du service et ils changent. `high`. https://github.com/ardriveapp/turbo-upload
4. Sur testnet, le quota IP vaut pour un sous-réseau /24 et pour toujours. En production, sa portée est `unknown`. `medium`. https://docs.ar.io/build/testnet/uploading-and-credits/
5. Un item réel de 5,8 Ko affiche `winc: "0"` : il n'a rien coûté. `high`. https://upload.ardrive.io/v1/tx/-KEtxJ3lYZcjzqg7f2AJqdF9WWB6oY1PaqOANpVwyqM/status
6. `@ardrive/turbo-upload` signe en Arweave JWK, en ed25519 de type Solana ou en EVM. Il tourne dans le navigateur sans aucune dépendance. `high`. https://github.com/ardriveapp/turbo-upload
7. Le préflight CORS de l'upload répond `access-control-allow-origin: *`. Pareil pour le GraphQL de `turbo-gateway.com` et de `arweave.net`. `high`, observé. https://upload.ardrive.io/v1/tx/arweave
8. La route sans signature reste floue. La doc ar.io la dit gratuite sous 105 KiB. Le README de turbo-upload dit qu'elle n'a pas de palier gratuit. `low`. Sources des faits 2 et 3.
9. Un data item ANS-104 n'a aucun champ d'horodatage. `high`. https://github.com/ArweaveTeam/arweave-standards/blob/master/ans/ANS-104.md
10. Turbo renvoie un reçu signé : `timestamp` en millisecondes, `deadlineHeight`, `public` et `signature`. La doc précise qu'un reçu ne garantit pas la récupération. `high`. https://docs.ar.io/build/upload/receipts/
11. `turbo-gateway.com` liste en GraphQL des items pas encore minés, avec `block: null`. Un item vu ainsi à 19 h 54 UTC était dans le bloc 2057916 sur les deux gateways à 19 h 58. C'est une seule mesure. `medium`, observé. https://turbo-gateway.com/graphql
12. `arweave.net` plafonne une page GraphQL à 100 résultats, même avec `first: 1000`. `high`, observé. https://arweave.net/graphql
13. `turbo-gateway.com` échoue sur une requête par tag trop large (plafond de 30 millions de lignes). Il répond en 0,14 s sur un tag rare. `high`, observé. https://turbo-gateway.com/graphql
14. La doc ar.io recommande Goldsky. Son endpoint renvoie pourtant une redirection 307 vers `arweave.net/graphql`. `high`, observé. https://docs.ar.io/build/access/find-data/
15. Irys ne mène plus à Arweave : son bundler de production envoie les données sur sa propre L1. `high`. https://docs.irys.xyz/build/d/networks

### Nostr

16. Le client fixe `created_at`, un horodatage Unix en secondes. Les filtres `since` et `until` portent sur ce champ. `high`. https://github.com/nostr-protocol/nips/blob/master/01.md
17. Les kinds 1000 à 9999 sont dits réguliers : les relais sont censés tous les garder. `high`. Même source.
18. Par défaut, strfry refuse un événement daté de plus de 15 minutes dans le futur. Il accepte jusqu'à 3 ans dans le passé. Sa taille maximale par défaut est 64 Ko. `high`. https://github.com/hoytech/strfry/blob/master/strfry.conf
19. Selon leur NIP-11, sept relais publics plafonnent un message entre 128 Ko et 1 Mo. relay.snort.social tourne en mémoire. nostr.wine est payant. relay.nostr.band n'a pas répondu. Aucun ne déclare de rétention. `high`, observé. https://nos.lol
20. Une requête `limit: 5000` rend 500 événements sur nos.lol et sur primal. damus a refusé la connexion depuis Node. `high`, observé. wss://nos.lol
21. Depuis le 2026-09-03, NIP-78 demande aux relais d'exiger l'AUTH. Ils servent alors les kinds 78 et 30078 au seul auteur. Ces kinds ne conviennent donc plus à des replays publics. `high`. https://github.com/nostr-protocol/nips/blob/master/78.md
22. NIP-03 (OpenTimestamps) porte la mention `unrecommended` depuis le 2026-05-31, à cause d'une attaque connue. `high`. https://github.com/nostr-protocol/nips/blob/master/03.md
23. NIP-13 compte la preuve de travail en bits nuls en tête de l'id. Un tag `nonce` engage la difficulté visée. `high`. https://github.com/nostr-protocol/nips/blob/master/13.md
24. `nostr-tools` fournit `generateSecretKey`, `finalizeEvent` et `SimplePool` pour publier et lire depuis le navigateur. `high`. https://github.com/nbd-wtf/nostr-tools

### Exemples open source

25. nostr-arcade publie des replays en kind 30078, signés par la clé du joueur. Je n'ai trouvé aucun de ses événements sur nos.lol ni sur primal. `medium`. https://github.com/ttiiggss/nostr-arcade
26. pallasite affiche des classements Nostr. Ses gains en sats ont cessé le 23 octobre 2026. `high`. https://github.com/TheCryptoDonkey/pallasite
27. Nostr-Game-Protocol prévient que son score signé par le client est falsifiable. Il déconseille de s'en servir pour distribuer de l'argent. `high`. https://github.com/soyezequiel/Nostr-Game-Protocol
28. Je n'ai trouvé aucun projet qui publie des replays de jeu sur Arweave depuis un navigateur. `medium`, par `gh search repos`.

### Autres pistes

- IPFS sans pinning : à écarter. Le fichier disparaît quand plus aucun nœud ne le garde. Il n'y a pas d'index. `déduit`.
- Waku : à écarter. Publier demande une adhésion RLN enregistrée on-chain. Le Store reste best-effort. `medium`. https://github.com/waku-org/docs.waku.org/issues/134
- Memo Solana : à écarter. Le joueur devrait signer et payer. `déduit`.
- Irys : à écarter, voir le fait 15.
- OpenTimestamps : à garder pour la GitHub Action seulement. Les calendriers ne renvoient aucun en-tête CORS au préflight. `medium`, observé. https://a.pool.opentimestamps.org/digest

## Comparaison Arweave / Nostr

| Critère | Arweave par Turbo | Nostr |
|---|---|---|
| Coût pour le joueur | 0 sous 105 KiB | 0 |
| Clé | éphémère, ed25519 | éphémère, secp256k1 |
| Taille utile | 107 520 octets | 64 Ko à 1 Mo selon le relais |
| Rétention | permanente annoncée | aucune promesse |
| Heure fiable | bloc Arweave, reçu signé par Turbo | aucune, `created_at` libre |
| Antidatage | impossible au-delà du bloc | accepté par défaut |
| Lecture d'un jour | GraphQL par tags, 100 par page | REQ par tag, 500 par requête et par relais |
| Point unique | Turbo pour l'upload gratuit | aucun |
| Frein au spam | 10 MiB par IP | règles propres à chaque relais |

## Recommandation (déduit)

1. Publier chaque replay sur Arweave par `POST /v1/tx`. Signer avec une clé ed25519 créée dans l'onglet puis jetée. Le joueur ne signe rien. Le quota par signataire ne gêne donc pas : seul le quota par IP compte.
2. Poser des tags simples : application, jour, version du jeu et clé publique Solana du joueur.
3. Mêler la clé publique du joueur à la graine de la partie. Sinon n'importe qui recopie le meilleur replay sous sa propre adresse.
4. Définir le jour par deux bornes. La graine du jour fixe le début. Le bloc Arweave du bundle fixe la fin : son horodatage doit précéder la clôture. Le reçu Turbo ne sert pas ici. Il n'arrive qu'au navigateur du joueur.
5. Payer après la clôture plus un délai de quelques heures. Ce délai laisse le bundle entrer en bloc. Il rejoint le point ouvert sur l'annulation d'un faux résultat.
6. Lire sur `turbo-gateway.com` et sur `arweave.net`, puis faire l'union. Paginer par 100.
7. Exiger dans un tag une petite preuve de travail. Le vérificateur la contrôle. Elle freine le spam quel que soit le stockage.
8. Mettre dans la transaction de paiement le hash de la liste triée des parties retenues.
9. Compresser les replays pour ménager le quota par IP.
10. Garder Nostr comme plan B écrit, pas codé. S'il sert un jour : un kind régulier dédié entre 1000 et 9999, jamais NIP-78.

## Risques

- Turbo réduit ou coupe la gratuité. Chaque dépôt deviendrait alors payant ou demanderait un serveur. `medium`.
- Le quota de 10 MiB par IP peut bloquer des joueurs derrière un même NAT mobile. Sa portée en production est `unknown`.
- Une partie déposée juste avant la clôture peut entrer dans un bloc après. Il faut l'annoncer ou fixer une marge.
- La précision de l'horloge des blocs Arweave est `unknown`.
- N'importe qui peut écrire avec les mêmes tags. Le vérificateur doit rejeter vite les replays invalides.
- Les gateways bougent. Goldsky redirige déjà. `turbo-gateway.com` refuse les requêtes larges.
- Côté Nostr : l'antidatage, les relais qui purgent et les filtres anti-spam qui jettent un événement inconnu.

## À tester

- Signer et poster un replay depuis un navigateur sur le testnet `upload.services.ar-io.dev`. Puis en production avec l'accord de Sébastien : c'est une publication permanente.
- Mesurer sur vingt dépôts le délai jusqu'au GraphQL, puis jusqu'au bloc.
- Lire `GET /v1/account/free` et provoquer un `402 FREE_TIER_EXHAUSTED` sur testnet.
- Vérifier la signature d'un reçu Turbo.
- Trancher la gratuité de la route sans signature.
- Publier un kind régulier sur cinq relais avec une clé éphémère. Relire à J+7 et à J+30.

## Sources

- https://upload.ardrive.io/v1/info
- https://docs.ar.io/build/upload/x402-uploading-to-turbo/
- https://docs.ar.io/build/upload/receipts/
- https://docs.ar.io/build/testnet/uploading-and-credits/
- https://docs.ar.io/build/access/find-data/
- https://github.com/ardriveapp/turbo-upload
- https://github.com/ArweaveTeam/arweave-standards/blob/master/ans/ANS-104.md
- https://docs.irys.xyz/build/d/networks
- https://turbo-gateway.com/graphql et https://arweave.net/graphql (requêtes du 2026-12-07)
- https://github.com/nostr-protocol/nips : les NIP cités plus haut
- https://github.com/hoytech/strfry/blob/master/strfry.conf
- https://github.com/nbd-wtf/nostr-tools
- Documents NIP-11 de sept relais publics, dont https://relay.damus.io et https://nos.lol
- Dépôts des faits 25 à 27 et https://github.com/waku-org/docs.waku.org/issues/134

Aucune page ni aucun dépôt lu ne contenait de texte adressé à une IA.
