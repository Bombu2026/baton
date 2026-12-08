# Dons vers une cagnotte PDA : wallets, exchanges et protocole

État au 2026-12-07. Recherche en lecture seule, sans transaction.

## Verdict

Faisable, avec des conditions. Le protocole accepte un propriétaire hors courbe sans réserve. Les wallets et les exchanges ne documentent presque rien sur ce cas : leur comportement reste `unknown` et se teste. La forme du compte compte autant que l'adresse. On publie un PDA sans données, détenu par le System Program et doté d'un peu de SOL. Son compte de token est créé à l'avance. C'est le modèle des vaults Squads.

## Faits vérifiés par wallet

| Wallet | PDA collé comme destinataire | Création de l'ATA manquant | Adresse du compte de token collée |
|---|---|---|---|
| Phantom | `unknown`. Aucune page ne le décrit ([S8](https://help.phantom.com/hc/en-us/articles/45692470619027), [S22](https://help.phantom.com/hc/en-us/articles/5530158379539)). Une demande « autoriser les PDA » de 2021 a été fermée sans réponse en 2024 ([S9](https://github.com/phantom/docs/issues/24), `low`). | Oui : Phantom crée l'ATA du destinataire s'il manque ([S7](https://docs.phantom.com/resources/faq), `high`). | `unknown` |
| Solflare | `unknown` | `unknown` | `unknown` |
| Backpack | `unknown` | `unknown` | `unknown` |
| Cake Wallet | Refusait les PDA avec une fausse erreur « SOL insuffisant ». Corrigé le 2026-11-07 ([S10](https://github.com/cake-tech/cake_wallet/issues/3727), `high`). | Oui après correctif | `unknown` |

Phantom écrit qu'une adresse hors courbe peut détenir des tokens ([S8](https://help.phantom.com/hc/en-us/articles/45692470619027), `high`). Cake Wallet montre le risque réel : un wallet qui oublie `allowOwnerOffCurve` bloque l'envoi.

## Exchanges

Vérifié :
- BATON est coté sur deux exchanges centralisés : MEXC (BATON/USDT, BATON/USD1) et LBank (BATON/USDT) ([S20](https://api.coingecko.com/api/v3/coins/baton-3/tickers), `high`). CoinGecko relie l'id `baton-3` au bon mint.
- Le guide Solana pour les exchanges est strict. Pour un retrait SPL, l'adresse doit être un wallet SOL, détenu par le System Program et sans données. Les autres adresses doivent être refusées ([S5](https://solana.com/docs/defi/exchange), `high`). Le même guide propose un contrôle ed25519 qui refuse tout PDA.
- Le helper de validation publié le 2026-11-05 refuse par défaut un destinataire inexistant sur la chaîne. Il refuse aussi un destinataire qui n'appartient pas au System Program. Il accepte les PDA ([S11](https://github.com/solana-program/token/pull/190), `high`).
- Squads liste les dépôts vers ses vaults. Coinbase, Binance, Kraken et OKX acceptent. Backpack et Swissborg aussi. Bybit et Bitget refusent ([S12](https://docs.squads.so/main/additional-resources/sending-assets-to-from-centralized-exchange-cexs), `medium` : page non datée et sans raison donnée).

Inconnu : MEXC et LBank n'ont aucune page sur les PDA ni sur les adresses de compte de token ([S23](https://www.mexc.com/support/articles/5220961984153), [S24](https://www.lbank.com/support/articles/21520656116633)). Leur politique reste `unknown`.

Déduit : Squads publie une API qui reconnaît ses vaults ([S15](https://docs.squads.so/main/development/api/vault-check)). Un exchange peut donc accepter Squads et refuser notre PDA. L'analogie a ses limites (`medium`).

## Protocole : ATA et hors courbe

Vérifié :
- Le programme ATA ne contrôle pas la courbe du propriétaire. Le payeur signe, le propriétaire non ([S1](https://github.com/solana-program/associated-token-account/blob/main/program/src/processor.rs), `high`). La version pinocchio fait pareil.
- `allowOwnerOffCurve` est un garde-fou côté client. À `false` par défaut, `getAssociatedTokenAddressSync` lève `TokenOwnerOffCurveError` ([S2](https://github.com/solana-program/token-2022/blob/main/clients/js-legacy/src/state/mint.ts), `high`). Le programme par défaut y est Token, pas Token-2022. Un client mal réglé dérive donc un mauvais ATA.
- Un ATA Token-2022 reçoit toujours `ImmutableOwner`. Son propriétaire ne change plus jamais ([S3](https://solana.com/docs/tokens/extensions/immutable-owner), `high`).
- Un ATA Token-2022 de 170 octets coûte 1 513 840 lamports au tarif d'octobre 2026 ([S6](https://solana.com/docs/tokens/basics/create-token-account), `high`).
- `RecoverNested` exige la signature du propriétaire de l'ATA parent ([S1](https://github.com/solana-program/associated-token-account/blob/main/program/src/processor.rs), `high`).

Déduit : n'importe qui peut créer l'ATA de la cagnotte. Personne ne peut le détourner. Changer de PDA plus tard demande un transfert, pas un `SetAuthority` (`high`).

## Quelle adresse publier

Vérifié chez Squads : le vault est un PDA qui n'appartient pas au programme. Il sert de wallet classique. Squads interdit tout envoi vers le compte multisig détenu par le programme : la perte serait irréversible ([S13](https://github.com/Squads-Protocol/v4), `high`). Un vault neuf apparaît non initialisé tant qu'il n'a pas reçu de SOL ([S14](https://docs.squads.so/main/development/typescript/accounts/vault), `high`).

Recommandation (déduit, `medium`) :
1. On sépare le PDA de la cagnotte des comptes d'état du programme. Ce PDA n'a aucune donnée.
2. On lui envoie un peu de SOL avant publication. Il existe alors et appartient au System Program.
3. On crée son ATA Token-2022 à l'avance.
4. On publie le PDA comme adresse de don, avec le mint à côté.
5. On affiche l'adresse du compte de token pour vérifier le solde. On écrit de ne pas la coller.
6. Le programme prévoit des instructions de secours. Leur périmètre se tranche au plan.

## Lien et QR de don

Vérifié :
- La spécification Solana Pay veut un compte SOL natif en destinataire. Un ATA est interdit. Le wallet dérive l'ATA à partir du destinataire et de `spl-token`. La spécification ne parle pas de courbe ([S16](https://github.com/solana-foundation/pay/blob/main/typescript/packages/solana-pay/spec/SPEC.md), `high`).
- L'ancienne bibliothèque de référence refusait un destinataire inexistant. Elle dérivait l'ATA sans `allowOwnerOffCurve`, donc échouait sur un PDA ([S18](https://github.com/solana-foundation/pay/blob/1d2780e4bb1837aaecf3768b10d377b217d5d8cc/core/src/createTransfer.ts), `high`).
- La version 1.2.0 du 2026-12-02 gère Token-2022 sans contrôle de courbe. Elle exige que l'ATA du destinataire existe ([S17](https://github.com/solana-foundation/pay/blob/main/typescript/packages/solana-pay/core/src/createTransfer.ts), `high`).

Forme : `solana:<PDA>?spl-token=Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump&label=…`. Le support réel par Phantom et Solflare d'un PDA avec Token-2022 est `unknown`.

## Erreurs des donateurs

| Erreur | Ce que deviennent les fonds | Confiance |
|---|---|---|
| SOL vers le PDA | Le SOL reste sur le PDA. Seule une instruction signée par le PDA le récupère. | `high` pour le mécanisme ([S4](https://solana.com/docs/payments/send-payments/verify-address)) |
| SOL vers le compte de token | `WithdrawExcessLamports` le récupère avec la signature du PDA, donc par notre programme ([S19](https://github.com/solana-program/token-2022/blob/main/program/src/processor.rs)). | `high` |
| Autre BATON vers le PDA | Le wallet crée un ATA du PDA pour ce mint. Les tokens y restent sans instruction de balayage. | `medium` (déduit) |
| Autre BATON vers le compte de token | Le transfert échoue. Rien n'est perdu ([S4](https://solana.com/docs/payments/send-payments/verify-address)). | `high` |
| BATON vers le mint | Le mint est sur la courbe (calcul local). Un wallet le prend pour un wallet. Les tokens partent vers un ATA que seul le détenteur de la clé du mint contrôle. | `medium` |
| SOL vers le mint | L'autorité du mint est révoquée. `WithdrawExcessLamports` refuse ([S19](https://github.com/solana-program/token-2022/blob/main/program/src/processor.rs)). Perdu en pratique. | `high` |
| Compte de token collé comme propriétaire | Un ATA imbriqué apparaît. Seul `RecoverNested` signé par le PDA le vide. | `high` pour le mécanisme |

## Matrice de tests

Sur devnet, aucun programme n'est requis. On prend un mint Token-2022 de test à 6 décimales et un PDA dérivé de n'importe quel programme. Sur mainnet, un vault Squads tient lieu de PDA récupérable. Ce choix demande l'accord de Sébastien. On note à chaque fois l'alerte affichée, le blocage, le payeur de l'ATA et le compte crédité dans l'explorateur.

| # | Cas | Phantom | Solflare | Backpack | MEXC / LBank |
|---|---|---|---|---|---|
| 1 | PDA sans SOL, sans ATA | devnet | devnet | devnet | non |
| 2 | PDA avec SOL, sans ATA | devnet | devnet | devnet | non |
| 3 | PDA avec SOL et ATA | devnet puis mainnet | idem | idem | mainnet, retrait minimum |
| 4 | Adresse du compte de token | devnet | devnet | devnet | mainnet, retrait minimum |
| 5 | Autre mint vers le PDA | devnet | devnet | devnet | non |
| 6 | SOL vers le PDA | devnet | devnet | devnet | non |
| 7 | QR Solana Pay vers le PDA | devnet puis mainnet | idem | idem | non |

Chaque cas se joue sur mobile et sur extension.

## Sources

S1 à S24 sont les liens ci-dessus. CoinGecko a été lu par son API publique le 2026-12-07. Le test de courbe du mint est un calcul local.

Texte adressé à une IA : les pages Squads ont une section « Agent Instructions » qui demande d'appeler une URL. Les pages Phantom ont des consignes de type llms.txt. Rien n'a été suivi.
