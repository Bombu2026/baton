# Token baton : faits techniques

Collecte faite le 2026-12-07 entre 18:59 et 19:05 UTC. Les prix, volumes et soldes bougent : relis les fichiers de `raw/` pour la valeur exacte au moment de la requête.

Toutes les requêtes sont des GET ou des appels JSON-RPC en lecture. Aucune clé d'API n'a servi. Le user-agent est générique.

## Verdict

Le mint officiel est `Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump`. C'est un token Token-2022 à 6 décimales. Les autorités de mint et de freeze sont révoquées. Le mint n'a que deux extensions : `metadataPointer` et `tokenMetadata`. Il n'a ni transfer fee, ni transfer hook, ni permanent delegate.

La paire principale est un pool PumpSwap baton/PUMP créé le 2026-09-09. Ses LP tokens sont brûlés : on l'a vérifié on-chain.

## 1. Identité et paire (DexScreener)

Source : `raw/dexscreener_pair.json`, `raw/dexscreener_tokens_v1.json`, `raw/dexscreener_token_pairs_v1.json`, `raw/dexscreener_search_baton.json`.

| Champ | Valeur |
|---|---|
| Adresse exacte de la paire | `Cb7ZRgPLhji3Th7htXyKEqbXvNjPpeTvckXuWakBUhXu` |
| Mint (base token) | `Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump` |
| Nom / symbole | `baton` / `baton` (en minuscules) |
| Quote token | PUMP, mint `pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn` |
| DEX | `pumpswap` (AMM de pump.fun) |
| Création de la paire | `pairCreatedAt` 1788985934000, soit 2026-09-09 20:32:14 UTC |
| Âge au 2026-12-07 | environ 89 jours |
| Prix | 0,003423 USD, soit 1,4665 PUMP |
| Liquidité de la paire | 269 417 USD (39 327 161 baton + 57 736 409 PUMP) |
| FDV / market cap | 3 419 065 USD (identiques : supply entièrement en circulation) |
| Volume | 24 h : 38 004 USD. 6 h : 11 881 USD. 1 h : 1 116 USD |
| Transactions 24 h | 173 achats et 153 ventes |
| Variation de prix | 1 h : +0,32 %. 6 h : −6,29 %. 24 h : −4,11 % |

L'URL DexScreener est en minuscules. L'API renvoie la casse exacte ci-dessus. Le site officiel pointe vers cette même paire.

### Toutes les paires du mint

`/token-pairs/v1` liste 30 paires. Dans 14 d'entre elles, baton est le token de base. Total de ces 14 paires :

- liquidité : 421 632 USD ;
- volume 24 h : 106 648 USD ;
- transactions 24 h : 899 achats et 866 ventes.

Les deux paires qui comptent :

| Paire | DEX | Quote | Liquidité | Volume 24 h | Création |
|---|---|---|---|---|---|
| `Cb7ZRgPLhji3Th7htXyKEqbXvNjPpeTvckXuWakBUhXu` | PumpSwap | PUMP | 269 417 USD | 38 004 USD | 2026-09-09 20:32 UTC |
| `bFsVzSMig72r5fBBTzXRpkvpbntKnj9VMrtA7EVwJrU` | Meteora DLMM | SOL | 123 850 USD | 64 427 USD | 2026-09-14 17:53 UTC |

Les autres paires (Meteora, Orca) pèsent moins de 23 000 USD chacune. Les 16 paires restantes sont des tokens tiers cotés contre baton.

### Liens déclarés sur DexScreener

- Site : https://www.baton.meme/
- X : https://x.com/baton_meme
- Telegram : https://t.me/baton_memes
- TikTok : https://www.tiktok.com/@batonarmy
- Instagram : https://www.instagram.com/batonarmy

Les URL TikTok et Instagram de l'API portent des paramètres de suivi. On les a retirés ici. La version brute est dans `raw/dexscreener_pair.json`.

### Images du profil DexScreener

- Icône : `https://cdn.dexscreener.com/cms/images/9nrLv-ulY69PhjgY?width=800&height=800&quality=95&format=auto`
- Header : `https://cdn.dexscreener.com/cms/images/Aw2XDiH6QDwgfweT?width=1500&height=500&quality=95&format=auto`
- openGraph : `https://cdn.dexscreener.com/token-images/og/solana/Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump?timestamp=1796669700000`

### Homonymes

La recherche « baton » renvoie au moins sept autres mints nommés BATON ou Baton sur Solana. Ils ont tous moins de 20 000 USD de capitalisation. Exemples : `6Hebn672FvMSq61mo4HYq86QgLHgBUm6y8A9bXGppump`, `b3n9jABeycp6WqzZSQoinnbKDvK2n3AtJjkUUhxpump`, `63e4jyzshgk9h7x9E3TZwfzRDFQQYmGmeHZqsFQvpump`, `3ZaTieuhk4LmWUEJpp9xUyhEmhaAGojmGurLLiURH6PS`. Un token BTN existe aussi sur TON.

## 2. Compte du mint (RPC Solana)

Source : `https://api.mainnet-beta.solana.com`. Fichiers `raw/rpc_getAccountInfo_mint.json` et `raw/rpc_getTokenSupply.json`, slot 478697140.

| Champ | Valeur |
|---|---|
| Programme propriétaire | `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` (Token-2022) |
| Décimales | 6 |
| Supply | 998 687 097,849817 (brut : `998687097849817`) |
| Mint authority | `null` : révoquée |
| Freeze authority | `null` : révoquée |
| Taille du compte | 364 octets |
| Solde du compte mint | 11 604 026 452 lamports, soit 11,6 SOL |

### Extensions Token-2022

| Extension | État |
|---|---|
| `metadataPointer` | authority `null`, pointe vers le mint lui-même |
| `tokenMetadata` | updateAuthority `null`, name `baton`, symbol `baton`, uri `https://m.rapidlaunch.io/m/LRzt7gxgX` |

Aucune autre extension n'est présente. RugCheck le confirme dans `raw/rugcheck_report.json`. Ces champs y valent `null` ou `false` :

- `transferFeeConfig` et `transferHook` ;
- `permanentDelegate` et `defaultAccountState` ;
- `nonTransferable` et `mintCloseAuthority` ;
- `confidentialTransferMint`.

Le standard pump.fun émet 1 000 000 000 de tokens. La supply actuelle est inférieure de 1 312 902 tokens. Ça indique un burn d'environ 0,13 % (confiance `medium` : la supply initiale n'a pas été lue on-chain).

Les 11,6 SOL du compte mint dépassent de loin la rente d'un compte de 364 octets. L'origine de ces lamports est `unknown`. Ce sont peut-être des SOL envoyés par erreur à l'adresse du contrat.

## 3. Métadonnées

Les métadonnées sont dans l'extension `tokenMetadata`. Il n'y a pas de compte Metaplex. Elles sont immuables : `updateAuthority` vaut `null`.

Le JSON pointé par l'URI est dans `raw/metadata_uri_rapidlaunch.json` :

| Champ | Valeur |
|---|---|
| name / symbol | `baton` / `baton` |
| description | `Created on https://rapidlaunch.io` |
| image | `https://axiomtrading.sfo3.cdn.digitaloceanspaces.com/41UrTGwAokUi5y9qXvHtG82fYsHgCnQE7oFtLhYRwYMP.webp` |
| twitter | `https://x.com/connortrenches/status/2097774013242052853` |
| website | même URL que twitter |
| createdOn | `https://rapidlaunch.io` |

Les liens on-chain ne mènent ni à baton.meme ni à @baton_meme. Ils pointent vers un post X d'un tiers. Comme les métadonnées sont figées, ils ne changeront plus.

## 4. Pool PumpSwap et liquidité verrouillée

Source : RPC, `raw/rpc_getAccountInfo_pumpswap_pool.json` décodé dans `raw/pumpswap_pool_decoded.json` par `/private/tmp/claude-501/s/491097278555/scratchpad/token-scripts/decode_pool.py`.

| Champ | Valeur |
|---|---|
| Programme du pool | `pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA` (PumpSwap) |
| base_mint | `Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump` |
| quote_mint | `pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn` |
| creator du pool | `HJg3kPiZjo6LD8aqKMYrV5kSaft7khkEkxpADpoYZzp1` |
| coin_creator | `CZqfz7EdR1bBz8Av6psui1P7Rq7tEQ6Wjos8NJMHCSdr` |
| lp_mint | `7V5KXNa2BCq8CYHDrqtvhFHC86dGhWe94uvqLbyBRbcm` |
| Vault baton | `65w5qCPq6nPMLSzn4ZCK3UYfgtVsXNdZAfUXaD6bT4ci` : 39 470 856 baton |
| Vault PUMP | `7BzRkishU6Y7tRDM8Fk1upRDghD6nuZLAQ7JdKLGnCnv` : 57 523 490 PUMP |
| lp_supply inscrit dans le pool | 24 192 657 081 509 |
| Supply réelle du lp_mint | **0** (`raw/rpc_getTokenSupply_lp_mint.json`) |

La supply du LP mint vaut 0. Tous les LP tokens ont donc été brûlés. Personne ne peut retirer la liquidité de ce pool. RugCheck donne le même résultat : `lpLockedPct` 100.

Les autres pools ne sont pas verrouillés d'après RugCheck (`lpLockedPct` 0). Le DLMM Meteora `bFsV…` porte à lui seul environ 124 000 USD. Ses positions appartiennent à des LP qui peuvent les retirer à tout moment.

Estimations de liquidité totale selon la source :

- DexScreener, 14 paires en base : 421 632 USD ;
- RugCheck `totalMarketLiquidity` : 426 806 USD ;
- Jupiter `liquidity` : 366 067 USD.

Environ 63 % de la liquidité est donc verrouillée (le pool PumpSwap). Le reste peut partir.

## 5. Détenteurs et concentration

`getTokenLargestAccounts` répond `429 Too many requests for a specific RPC call` sur le RPC public. Cinq essais espacés ont échoué. Deux autres RPC publics exigent une clé (publicnode, drpc). Un troisième a aussi répondu 429 (onfinality).

La liste vient donc de RugCheck (`raw/rugcheck_report.json`). On a vérifié les 20 comptes un par un avec `getMultipleAccounts` (`raw/rpc_getMultipleAccounts_rugcheck_top20.json`). Mint, propriétaire et montants concordent. Aucun compte n'est gelé. Rien ne prouve on-chain que ce soient bien les 20 plus gros : confiance `medium`.

| Rang | Propriétaire | Part de la supply |
|---|---|---|
| 1 | Pool PumpSwap `Cb7ZRg…` (vault) | 3,95 % |
| 2 | `4y2T1ghykCTq4EddoXjptZamk4qAsqcZw6eKxS8jdvE1` | 3,03 % |
| 3 | `ACTbvbNm5qTLuofNRPxFPMtHAAtdH1CtzhCZatYHy831` | 2,18 % |
| 4 | `CBKJmhjDp7mxBYGAFWxCaPjD2BSJWpb4nQqnLd7rhSaM` | 2,07 % |
| 5 | `7y4t9NKPcg6dN3uBgyaDmDHsfedEiNhaCEZZ2y7j5Dc5` | 1,91 % |

Cumuls :

- top 10, pool compris : 19,67 % ;
- top 10 sans le pool : environ 15,7 % ;
- top 20, pool compris : 28,4 %.

GeckoTerminal donne une répartition proche dans `raw/geckoterminal_token_info.json` :

| Tranche | Part |
|---|---|
| Top 10 | 19,66 % |
| Rangs 11 à 20 | 8,72 % |
| Rangs 21 à 40 | 11,37 % |
| Reste | 60,25 % |

Nombre de détenteurs :

- Jupiter : 20 456 ;
- GeckoTerminal : 20 468 ;
- RugCheck : 89 622. Ce chiffre compte sans doute aussi les comptes vides (`unknown`).

RugCheck détecte 10 réseaux d'initiés liés par des transferts. Ils regroupent 47 comptes et 17,58 % de la supply. Jupiter classe 1 980 détenteurs comme bots, pour 17,65 % de la supply.

## 6. Lancement et équipe (sources tierces)

Sources : `raw/jupiter_asset_search.json`, `raw/geckoterminal_token_info.json`, `raw/rugcheck_report.json`, `raw/site_baton_meme_index.html`.

- Launchpad : pump.fun. Outil de déploiement : RapidLaunch (`deployPlatform` RugCheck et description des métadonnées).
- Création : 2026-09-09 20:32:11 UTC. Graduation vers PumpSwap : 20:32:14 UTC (Jupiter, GeckoTerminal). La bonding curve s'est remplie en trois secondes.
- Bundles d'après Jupiter : 4 773 bundles. Ils ont détenu jusqu'à 11,77 % de la supply et en détiennent 0,53 % aujourd'hui.
- Wallet « dev » selon Jupiter et GeckoTerminal : `Fzz2amRoCCpEvxtwdurs8qLVLSdrd3dcraJVpNjE4rp4`. Jupiter lui compte 2 359 tokens créés et 100 migrations. GeckoTerminal lui donne 0,0 % de la supply.
- Créateur selon RugCheck et le champ `coin_creator` du pool : `CZqfz7EdR1bBz8Av6psui1P7Rq7tEQ6Wjos8NJMHCSdr`. Solde nul. Pourquoi les deux adresses diffèrent : `unknown`.
- Community takeover : Jupiter indique `cto: true`. Le bandeau du site affiche « BATON CTO ». Le site précise aussi qu'il n'est pas affilié à pump.fun.
- Profil DexScreener payé le 2026-09-09 à 20:45 UTC, d'après Jupiter (`dexPaidAt`).
- Jupiter marque l'icône comme réutilisée (`iconReused: true`). Son score organique vaut 63,7, classé « medium ».

### Liens annoncés selon la source

| Source | X / Twitter | Site ou autre |
|---|---|---|
| DexScreener | @baton_meme | baton.meme, t.me/baton_memes, TikTok et Instagram @batonarmy |
| Site baton.meme | @baton_meme, communauté X `2030383272841154708` | lien vers la paire DexScreener |
| Métadonnées on-chain | post de @connortrenches | même post |
| Jupiter | @batonpumpcto (420 abonnés) | baton.meme |
| GeckoTerminal | @batononpumpfun | communauté X `2016604775677047117`, id CoinGecko `baton-3` |

Le site et DexScreener concordent sur baton.meme et @baton_meme. On les retient comme liens officiels (confiance `medium`). Le site n'affiche pas le mint dans son HTML. Il renvoie vers la paire DexScreener, qui donne ce mint.

## 7. Images téléchargées

Dossier : `assets/`. Le type réel vient de `file`, pas de l'en-tête HTTP.

| Fichier | URL source | Format | SHA-256 |
|---|---|---|---|
| `dexscreener_icon.jpg` | `https://cdn.dexscreener.com/cms/images/9nrLv-ulY69PhjgY?width=800&height=800&quality=95&format=auto` | JPEG 400×400 | `4687529e84a93790fb104389a137ee1b1757f87ed30d7d8b6e17d9cf6fe4cc10` |
| `dexscreener_header.gif` | `https://cdn.dexscreener.com/cms/images/Aw2XDiH6QDwgfweT?width=1500&height=500&quality=95&format=auto` | GIF animé 900×300, 4,4 Mo | `2db5203c88ad3961307956cfa66a929bdc63d397b068e6b8c6019ad5502f5122` |
| `dexscreener_opengraph.png` | `https://cdn.dexscreener.com/token-images/og/solana/Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump?timestamp=1796669700000` | PNG 1200×630 (servi comme `image/jpeg`) | `23101267d909ec1585511a6ae5f162177987bc42a3d2d93f4001192cfa985c1a` |
| `metadata_image.webp` | `https://axiomtrading.sfo3.cdn.digitaloceanspaces.com/41UrTGwAokUi5y9qXvHtG82fYsHgCnQE7oFtLhYRwYMP.webp` | WebP 200×200 | `45d46d18d4a65c0765cde6732043d7a9457c8550fc347de90a07088c2ace674d` |

L'icône DexScreener et l'image des métadonnées montrent le même visuel : un shiba qui tient un bâton blanc et vert.

## 8. Signaux de risque objectifs

Ces constats ne sont pas un avis d'investissement.

- Autorités : mint, freeze, metadata et metadataPointer sont toutes révoquées. Aucun risque d'émission ni de gel.
- Extensions : aucune ne prélève de frais ni n'intercepte les transferts.
- Liquidité : le pool PumpSwap est verrouillé (LP brûlés). Environ 37 % de la liquidité totale ne l'est pas, surtout le DLMM Meteora à 124 000 USD.
- Ratio liquidité / capitalisation : 7,9 % pour le pool principal et environ 12 % au total.
- Paire principale cotée en PUMP, pas en SOL ni en USDC. Sa valeur en dollars suit donc aussi le cours du token PUMP.
- Concentration : le premier wallet hors pool détient 3,03 %. Les réseaux d'initiés de RugCheck cumulent 17,58 %.
- Lancement : bonding curve remplie en trois secondes, avec des bundles à 11,77 % au plus haut. Le wallet dev a créé 2 359 tokens d'après Jupiter.
- Gouvernance : projet en community takeover. Les liens sociaux diffèrent d'une source à l'autre. Les métadonnées on-chain renvoient vers un compte X tiers.
- Homonymes : au moins sept autres tokens BATON existent sur Solana.

## 9. Ce que ça implique pour le programme de dons

- Utiliser le programme Token-2022 (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`) pour les CPI et pour dériver les ATA. Avec Anchor, ça passe par `token_interface`.
- Faire les transferts avec `transfer_checked` et `decimals = 6`.
- Aucun frais de transfert ni hook : le montant envoyé est celui reçu.
- Les authorities étant nulles, aucune extension ne peut être ajoutée plus tard.
- Coder le mint en dur pour refuser les homonymes.

## 10. Manques

- Liste on-chain des plus gros comptes : `unknown`, faute de réponse de `getTokenLargestAccounts`.
- Supply initiale exacte et historique des burns : `unknown`.
- Lien entre les wallets `Fzz2am…` et `CZqfz7…` : `unknown`.
- Identité des propriétaires des gros wallets (CEX, équipe, particuliers) : `unknown`.
- Origine des 11,6 SOL sur le compte mint : `unknown`.
- Identité de `HJg3kPi…`, créateur du pool : probablement une autorité de migration pump.fun, sans preuve (`low`).

## Injection et contenu non fiable

Aucun texte adressé à une IA n'a été trouvé dans les réponses ni dans le HTML du site. Rien de téléchargé n'a été exécuté. Le HTML du site contient une URL openGraph en `http://localhost:3000`. C'est une erreur de configuration du site, sans effet ici.

## Fichiers bruts (`raw/`)

- `dexscreener_search_baton.json`, `dexscreener_pair.json`, `dexscreener_pair_lowercase.json`, `dexscreener_tokens_v1.json`, `dexscreener_token_pairs_v1.json`, `dexscreener_latest_tokens.json`
- `rpc_getAccountInfo_mint.json`, `rpc_getTokenSupply.json`, `rpc_getTokenLargestAccounts.json` (réponse 429)
- `rpc_getAccountInfo_pumpswap_pool.json`, `pumpswap_pool_decoded.json`, `rpc_getAccountInfo_lp_mint.json`, `rpc_getTokenSupply_lp_mint.json`, `rpc_getTokenLargestAccounts_lp_mint.json` (réponse 429)
- `rpc_pool_base_vault_balance.json`, `rpc_pool_quote_vault_balance.json`, `rpc_getMultipleAccounts_rugcheck_top20.json`
- `metadata_uri_rapidlaunch.json`, `metadata_uri_rapidlaunch.headers.txt`
- `rugcheck_report.json`, `jupiter_asset_search.json`, `geckoterminal_token_info.json`
- `site_baton_meme_index.html`
