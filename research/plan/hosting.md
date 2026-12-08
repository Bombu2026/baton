# Hébergement du site statique : IPFS ou Arweave

État au 2026-12-07. Chaque fait porte une source [Sx] et un niveau de confiance. « Vérifié » veut dire lu dans la source ou observé par une requête. « Déduit » veut dire raisonné à partir des faits.

## Verdict

Arweave avec un nom ArNS est l'option la plus solide aujourd'hui (`medium`). L'infrastructure publique d'IPFS s'est effondrée en 2026. Fleek, Storacha et Infura ont fermé leurs services IPFS. L'équipe qui maintenait les passerelles publiques a arrêté le 30 septembre 2026. Sur Arweave, un déploiement complet coûte moins d'un dollar. Une action GitHub maintenue existe. Ses clés de nom sont des clés Solana. GitHub Pages sert de miroir gratuit, pas de source de confiance.

## IPFS (faits)

Passerelles publiques :
- ipfs.io et dweb.link redirigent les navigateurs vers la passerelle service worker inbrowser.link. Le débit des liens directs et des usages backend est limité. Vérifié, `high` [S1].
- La doc officielle les déconseille en production. Vérifié, `high` [S2].
- Un sous-domaine `<cid>.ipfs.dweb.link` répond 429 avec l'en-tête `Sunset: 21 Sep 2026`. Le corps annonce « service worker gateway only ». Vérifié par curl, `medium` [S33].
- inbrowser.link répond 200. trustless-gateway.link répond 521. cf-ipfs.com et 4everland.io ne répondent pas. Vérifié par curl, `medium` [S33].
- Cloudflare a fermé sa passerelle publique en août 2024. Vérifié, `high` [S5].
- Shipyard a cessé de maintenir IPFS le 30 septembre 2026. Des services annexes sont tombés en octobre. Vérifié, `medium` [S3][S4].

Épinglage :
- Fleek a fermé son hébergement IPFS le 31 janvier 2026. Vérifié, `high` [S6].
- Storacha a arrêté sa passerelle le 31 mai 2026. Source communautaire, `medium` [S7].
- Infura a fermé son service IPFS le 15 août 2026. Titre d'un billet Filecoin, page non lue, `medium` [S34].
- Pinata gratuit : 1 Go et 500 fichiers. Le trafic plafonne à 10 Go par mois. Vérifié, `high` [S8].
- Filebase gratuit : 5 Go et 500 fichiers épinglés. Il inclut un nom IPNS mais aucun domaine personnalisé. Vérifié, `high` [S9].
- 4EVERLAND : aucune page de prix officielle trouvée. `unknown`.

Adresse stable et déploiement :
- `ipshipyard/dnslink-action` met à jour le DNSLink chez Cloudflare, DNSimple ou Gandi. La CI détient alors un jeton DNS. Vérifié, `high` [S32].
- eth.limo sert les sites ENS et reste actif. Vérifié, `high` [S12][S33].
- sol.site sert les noms `.sol` par un CNAME vers une passerelle IPFS. Vérifié, `medium` [S13].
- `ipshipyard/ipfs-deploy-action` v3 calcule le CID et produit un CAR. Son README dit qu'il n'a plus de mainteneur. Vérifié, `high` [S3].
- `@helia/verified-fetch` vérifie chaque octet contre le CID dans le navigateur. Vérifié, `high` [S11].
- Le service worker capturait le routage par hash des sites. L'issue #1088 est fermée depuis le 29 mai 2026. Vérifié, `high` [S10].
- Uniswap publie encore un CID dans chaque release. Son build et son épinglage ne sont pas publics. Aave liste encore cf-ipfs.com, fermé depuis 2024. Vérifié, `high` [S30].

## Arweave (faits)

Déploiement :
- `ar-io/ar-io-deploy` v2.1.2 envoie le dossier et écrit un manifeste 0.2.0. Il met aussi à jour le nom ArNS. Il existe en CLI et en action GitHub. Vérifié, `high` [S15].
- Le manifeste prend `404.html` comme repli pour les routes inconnues. Vérifié, `high` [S15][S24].
- `--incremental` n'envoie que les fichiers modifiés. `--compress gzip` réduit la taille facturée. Vérifié, `high` [S15].
- `permaweb/permaweb-deploy` ne vise plus ArNS mais « Permaweb Names ». Vérifié, `high` [S23].
- ArDrive sert son application par un nom ArNS dont l'ANT se lit sur Solana. Vérifié par curl, `high` [S33].

Coût :
- L'offre gratuite couvre 105 Kio par fichier. Elle plafonne à 10 Mio sur toute la vie d'un portefeuille. La même limite vaut pour une plage d'IP. Vérifié, `high` [S16].
- Elle ne suffit pas pour un site de 2 à 20 Mo mis à jour chaque jour. Déduit, `high`.
- Le tarif affiché est d'environ 35 $ par Gio. Un site de 2 Mio coûte donc 0,07 $. Un site de 20 Mio coûte entre 0,7 et 1,1 $. Vérifié pour le tarif, `medium` [S17].
- Une recharge par carte perd environ 35 % en frais. Vérifié, `high` [S22].
- Une mise à jour quotidienne incrémentale coûte quelques centimes. Déduit, `medium`.

Nom stable :
- Le registre ArNS vit sur Solana. Chaque nom est un NFT Metaplex Core. Vérifié, `high` [S19][S20].
- On loue un nom de 1 à 5 ans ou on l'achète pour toujours. Vérifié, `high` [S19].
- Pour un nom de 12 lettres, l'API annonce 5 $ par an ou 18 $ à vie. Vérifié, `medium` [S18].
- On paie en ARIO, en crédits Turbo ou par carte. Vérifié, `medium` [S19][S22].
- Un même nom répond sur `nom.ar.io` et `nom.arweave.net`. Vérifié par curl, `high` [S33].
- Wayfinder route les liens `ar://` vers les passerelles et sait vérifier les données. Vérifié, `medium` [S31].

Paiement depuis l'action :
- Il faut une clé d'envoi et une clé Solana qui contrôle le nom. La seconde peut être un simple contrôleur. Vérifié, `high` [S15].
- On recharge par carte l'adresse de son choix. Un portefeuille partage ses crédits avec un plafond et une date d'expiration. Vérifié, `high` [S22].
- Aucun solde minimal n'est documenté. `unknown`.
- Un runner GitHub partage sa plage d'IP. L'offre gratuite peut y être épuisée et renvoyer une erreur 402. Déduit, `medium` [S15].

## Comparaison

| Critère | IPFS | Arweave |
|---|---|---|
| Coût | Gratuit jusqu'à 1 à 5 Go | Moins de 1,1 $ par déploiement complet |
| Adresse stable | DNSLink ou ENS, via un tiers | Nom ArNS, 5 $ par an |
| Permanence | Tant qu'un service épingle | Payée une seule fois |
| Origine web | Une par CID ou par nom | Une par transaction ou par nom et passerelle |
| Action GitHub | Sans mainteneur | Maintenue par ar.io |
| Dépendances | Épinglage et DNS | Turbo et programmes Solana |

## Recommandation

Déployer sur Arweave avec `ar-io/ar-io-deploy`, épinglé par SHA. Activer `--incremental` et `--compress gzip`. Louer un nom ArNS pour un an pendant le rodage. Recharger quelques dollars sur un portefeuille hors CI. Partager ensuite ces crédits avec la clé de la CI, avec un plafond. Donner à la CI une clé contrôleur du nom. Garder la clé propriétaire hors ligne. Configurer Vite avec `base: './'` et un routage par hash [S25]. Mettre la CSP dans une balise `meta`, sans `frame-ancestors` qu'elle ignore [S26]. Avec des scripts externes, `script-src 'self'` suffit. Lister le RPC Solana, la GraphQL Arweave et les relais Nostr dans `connect-src`. Publier le même build sur GitHub Pages comme miroir. Ses conditions excluent une activité commerciale [S28].

## Vérifiabilité

- ar-io-deploy marque le manifeste avec le commit. Chaque fichier porte son SHA-256. Vérifié, `high` [S15].
- Chaque réponse ArNS porte l'en-tête `x-arns-resolved-id`. Le visiteur le compare à l'identifiant publié par l'action. Vérifié par curl, `high` [S33].
- Une attestation GitHub signe le build. En dépôt public, elle part dans le journal Sigstore. On la vérifie avec `gh attestation verify`. Vérifié, `high` [S27].
- Une attestation ne prouve pas que le code est sûr. Vérifié, `high` [S27].
- Un build reproductible permet à chacun de refaire les mêmes octets [S29]. Il faut figer Bun et le lockfile. Déduit, `medium`.
- Chaque partie enregistrée doit citer l'identifiant du moteur qui l'a produite. Arweave garde cette version pour toujours. Déduit, `high`.

## Risques

- Avec la clé de la CI, un voleur repointe le nom vers un faux site. Ce site peut afficher une fausse adresse de cagnotte. Déduit, `high`.
- Sur une passerelle à chemin, tous les sites partagent un `localStorage`. Un autre site peut remplacer la clé publique du joueur. Uniswap met en garde contre ce point [S30]. Déduit, `high`.
- Un déploiement visité par son identifiant a sa propre origine. La clé mémorisée y est absente. Vérifié, `high` [S21][S33].
- Turbo, les passerelles et ArNS dépendent surtout d'ar.io. Déduit, `medium`.
- ArNS et Permaweb Names divergent dans l'écosystème. Déduit, `medium` [S23].
- Un fichier publié sur Arweave ne s'efface jamais. ar-io-deploy refuse les clés qu'il reconnaît [S15].
- Les passerelles ar.io n'envoient ni CSP ni `X-Frame-Options`. Vérifié par curl, `medium` [S33].

## À tester

- Le routage par hash et le `localStorage` sur deux passerelles et dans les navigateurs de Phantom et Solflare.
- Deux builds du même commit donnent-ils les mêmes octets ?
- Un runner GitHub reçoit-il une erreur 402 ? Ce test demande une clé, donc l'accord de Sébastien.
- La CSP en `meta` avec les vraies URL de RPC, de GraphQL et de relais.
- Un domaine `.com` par CNAME et TXT `arweavetx` vers une passerelle ar.io [S21]. Le certificat TLS reste `unknown`.
- Le tarif de la passerelle DNSLink de Cloudflare, ouverte au plan Free [S14]. `unknown`.

## Sources

- S1 https://blog.ipfs.tech/2026-08-beyond-sponsored-gateways/
- S2 https://docs.ipfs.tech/concepts/public-utilities/
- S3 https://github.com/ipshipyard/ipfs-deploy-action
- S4 https://discuss.ipfs.tech/t/what-happens-to-ipfs-maintenance-and-public-infrastructure-after-september-30/20324
- S5 https://blog.cloudflare.com/cloudflares-public-ipfs-gateways-and-supporting-interplanetary-shipyard/
- S6 https://blog.ipfs.tech/2026-fleek-migration/
- S7 https://discuss.ipfs.tech/t/recovering-a-directory-cid-no-longer-served-files-referenced-on-chain-gateways-return-504-loadblockfailederror/20271
- S8 https://pinata.cloud/pricing
- S9 https://filebase.com/pricing
- S10 https://github.com/ipfs/service-worker-gateway/issues/1088
- S11 https://docs.ipfs.tech/how-to/replace-public-gateways-with-self-hosted-ipfs/
- S12 https://discuss.ens.domains/t/eth-limo-q1-2026-update/22082
- S13 https://docs.sns.id/collection/sns-v2/sol.site/website-configuration
- S14 https://developers.cloudflare.com/web3/ipfs-gateway/
- S15 https://github.com/ar-io/ar-io-deploy
- S16 https://upload.ardrive.io/
- S17 https://payment.ardrive.io/v1/rates
- S18 https://turbo.ardrive.io/v1/arns/price/buy-record/{nom}?type=lease&years=1&currency=usd
- S19 https://docs.ar.io/learn/arns/
- S20 https://ar.io/solana-migration/
- S21 https://docs.ar.io/build/advanced/sandboxing/
- S22 https://docs.ar.io/build/upload/turbo-credits/
- S23 https://github.com/permaweb/permaweb-deploy
- S24 https://docs.ar.io/build/upload/manifests/
- S25 https://vite.dev/guide/build.html
- S26 https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors
- S27 https://docs.github.com/en/actions/concepts/security/artifact-attestations
- S28 https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- S29 https://reproducible-builds.org/docs/definition/
- S30 https://github.com/Uniswap/interface/releases et https://github.com/aave/interface/releases
- S31 https://github.com/ar-io/wayfinder
- S32 https://github.com/ipshipyard/dnslink-action
- S34 https://filecoin.io/blog/Infuras-IPFS-Service-is-Shutting-Down-August-15-2026
- S33 Requêtes curl en lecture seule du 2026-12-07 sur dweb.link, inbrowser.link, ardrive.ar.io, arweave.net et eth.limo.

Textes adressés à une IA : le README d'ar-io-deploy propose de télécharger un skill Claude Code par `curl` [S15]. Les pages de Cloudflare contiennent un bloc `agent` [S14]. Je n'ai suivi ni l'un ni l'autre.
