# Programme de la cagnotte : recherche technique

État au 2026-12-07. Recherche en lecture seule : aucun code, aucune clé, aucune transaction.
Chaque fait porte sa confiance (`high`, `medium`, `low`) et sa source. « Vérifié » veut dire lu ou mesuré. « Déduit » veut dire raisonné.

## Verdict

Anchor 1.2.2 convient. C'est la version stable du 2026-10-28. Les outils locaux sont en retard : anchor-cli 0.32.1, solana-cli 3.0.13 et Rust 1.90. Mets-les à jour avant le premier build. Deux pièges ressortent. Un gagnant peut exiger un mémo et bloquer son paiement. Une clé hors courbe ferait perdre la cagnotte. Le programme peut parer les deux.

## Anchor ou natif

Vérifié :
- Anchor 1.0.0 date du 2026-04-02. La 1.2.2 est la dernière stable. La 2.0 n'existe qu'en release candidate (`high` · [S1][s1] · [S3][s3]).
- `solana-foundation/anchor` redirige vers `otter-sec/anchor`. OtterSec maintient Anchor (`high` · [S3][s3]).
- Anchor 1.0 vise les crates Solana 3.x (`high` · [S2][s2]). La 1.2.2 recommande la CLI 4.1.2 et SBPF v3 (`high` · [S1][s1]).
- Anchor 0.32 recommandait Solana 2.3.0 (`high` · [S4][s4]). Les validateurs sont invités à passer en Agave 4.4.2 (`high` · [S5][s5]).
- Pinocchio en est à la 0.12.0 (`high` · [S6][s6]).

| | Anchor 1.2.2 | Natif | Pinocchio 0.12 |
|---|---|---|---|
| Validation des comptes | Contraintes déclarées | À la main | À la main avec `unsafe` |
| Comptes mutables en double | Refusés depuis 1.0 ([S27][s27]) | À coder | À coder |
| Revue | Grille connue des auditeurs | Long mais explicite | Court |
| Tests | Gabarit LiteSVM et `anchor fuzz` | Génériques | Génériques |
| Taille et CU | Les plus hautes | Moyennes | Les plus basses |

Déduit : le programme a cinq instructions et une seule CPI. Les CU ne comptent pas ici (`high`). Le vrai risque est un contrôle oublié. Anchor en écarte la plupart (`high`). Pinocchio ne vaut que pour un binaire minuscule (`medium`).

## Token-2022 et compte de la cagnotte

Vérifié :
- La doc Anchor crée l'ATA avec `associated_token::mint`, `::authority` et `::token_program` (`high` · [S7][s7]).
- Le transfert passe par `token_interface::transfer_checked`. Un PDA signe avec `.with_signer(signer_seeds)` (`high` · [S8][s8]).
- Depuis 1.0, `CpiContext::new` prend l'ID du programme (`high` · [S2][s2]).
- Le programme ATA ne vérifie pas la courbe du propriétaire. Il ajoute `ImmutableOwner` (`high` · [S12][s12]).
- Ce compte fait 170 octets. Sa rente vaut 1 513 840 lamports sur mainnet (`high` · [S14][s14]).
- SIMD-0437 baisse la rente en cinq étapes. Les étapes 1 et 2 sont actives sur mainnet. Les trois autres sont annoncées avec Agave 4.4 (`high` sur l'état · `medium` sur la date · [S13][s13]).

Déduit :
- Épingle `Program<'info, Token2022>` et `address = MINT`. Une `Interface` accepterait le Token classique (`high`).
- N'importe qui peut créer l'ATA d'un PDA. Un `init` simple échouerait alors. Crée l'ATA de la cagnotte avec `init_if_needed` (`high`).
- Lis la rente avec `Rent::get()`. Elle change en 2026 (`high`).

## Paiement et compte du gagnant

Vérifié :
- `init_if_needed` exige la feature `init-if-needed`. La doc met en garde contre la réinitialisation (`high` · [S10][s10]).
- Sur une ATA existante, Anchor vérifie le mint et le propriétaire. Il vérifie aussi le token program et l'adresse (`high` · [S11][s11]).
- Le propriétaire d'un compte peut activer `MemoTransfer`. Un transfert entrant exige alors un mémo juste avant (`high` · [S15][s15]).
- En CPI, Token-2022 regarde l'instruction sœur précédente (`high` · [S16][s16]). `anchor_spl::memo::build_memo` existe (`high` · [S17][s17]).
- Le CPI Guard ne vise que les sorties signées par le propriétaire (`medium` · [S18][s18]).
- Le client JS refuse un propriétaire hors courbe sans `allowOwnerOffCurve` (`high` · [S19][s19]).
- `Address::is_on_curve()` existe on-chain avec la feature `syscalls` (`medium` · [S20][s20]).

Déduit :
- Celui qui déclenche le paiement paie la rente de l'ATA. Ce sera l'automate avec une petite clé chaude (`high`).
- Émets un mémo juste avant `transfer_checked`. Sinon un gagnant bloque son propre paiement (`high`).
- Refuse les clés hors courbe à l'inscription du résultat. Sinon les jetons partent vers une ATA sans maître (`high`). Un vault Squads ne pourra donc pas gagner (`medium`).
- Prévois une sortie datée. Après plusieurs échecs, la cagnotte passe au lendemain (`medium`).

## Check-list de sécurité

Guides : sealevel-attacks [S21][s21] · cours Solana [S22][s22] · Neodyme [S23][s23] et [S24][s24] · Helius [S25][s25] · OtterSec [S26][s26] · Sec3 [S28][s28].

- Substitution de mint ou de programme : `address = MINT`, `Program<Token2022>` et ATA vérifiée.
- PDA non canonique : `seeds` et `bump` d'Anchor. Stocke le bump (`high` · [S22][s22]).
- Initialisation volée : aucun paramètre libre dans `initialize`. Sinon contrôle `upgrade_authority_address` (`high` · [S29][s29]).
- Réinitialisation : un compte par jour, PDA `["day", jour]`, créé par `init`.
- Arithmétique : `overflow-checks = true` et `checked_*` sur des `u64`.
- Comptes restants : n'en lis aucun.
- Comptes en double : garde le contrôle d'Anchor (`high` · [S27][s27]). Refuse un gagnant égal au PDA de la cagnotte.
- Horloge : `Clock::get()`. `unix_timestamp` est une médiane pondérée par le stake. Son écart reste borné à 25 % d'avance et 150 % de retard (`high` · [S30][s30]). Garde une marge.
- États sans issue : chaque état a une sortie datée. Le veto ne fait que reporter.
- Fermeture : aucune instruction ne ferme l'ATA de la cagnotte.
- Neodyme décrit un mint fermé puis recréé avec des frais [S24][s24]. Ce mint n'a ni `mintCloseAuthority` ni autorité. Risque écarté (`high` · `research/token/NOTES.md`).

## Tests et couverture

Vérifié :
- Bankrun est déprécié au profit de LiteSVM (`high` · [S31][s31]).
- Anchor 1.0 génère un gabarit LiteSVM. `anchor test` tourne sur Surfpool (`high` · [S2][s2]).
- LiteSVM avance l'horloge avec `set_sysvar::<Clock>()` ou `warp_to_slot`. Il écrit un compte à toute adresse (`high` · [S32][s32]).
- LiteSVM embarque Token-2022 11.0.0. Sa version 0.18 demande Rust 1.97.1 (`high` · [S33][s33]). Le gabarit Anchor 1.2.2 prend LiteSVM 0.15.0 (`high` · [S1][s1]).
- Mollusk teste une instruction seule et mesure les CU (`high` · [S34][s34]).
- `anchor fuzz` repose sur Crucible. Il vérifie des invariants et sort du LCOV (`high` · [S35][s35]).
- Trident n'a plus de stable depuis la 0.12.0 du 2025-11-27 (`high` · [S36][s36]).
- sbpf-coverage lit les traces de LiteSVM ou Mollusk et sort du LCOV. Il faut un build debug (`high` · [S37][s37]). Le projet a 4 étoiles (`low` sur sa maturité).

Déduit : prends LiteSVM en Rust. Charge une copie du vrai mint à son adresse mainnet. Teste la logique pure avec `proptest` et `cargo llvm-cov`. Mesure les 80 % avec sbpf-coverage. Confie à Crucible l'invariant « aucun jeton ne sort hors du gagnant » (`medium`).

## Modifiable ou figé

Vérifié :
- Le programme coûte la rente de sa taille plus 45 octets. La CLI alloue la taille exacte (`high` · [S38][s38] · [S39][s39]).
- Le déploiement vide le buffer et rend ses lamports (`high` · [S39][s39]).
- `--final` met l'autorité à `None`. C'est irréversible (`high` · [S38][s38]).
- `solana-verify` 0.6.1 build en Docker. L'API OtterSec vérifie à distance. Avec Squads, on exporte la transaction de vérification (`high` · [S40][s40] · [S41][s41]).
- `security_txt!` s'inscrit dans le binaire (`high` · [S42][s42]). Anchor 1.2.2 publie aussi un `security.json` (`high` · [S27][s27]).
- Squads v4 est figé sur mainnet. prize-escrow de make.fun reste modifiable par une seule clé (`high` · RPC · [S47][s47]).

Déduit :
- Au tarif du jour, 150 Kio coûtent 0,78 SOL. 300 Kio coûtent 1,56 SOL. Après l'étape 5 : 0,11 et 0,21 SOL (`high` sur le calcul).
- Prévois le double le temps du buffer (`medium`). La taille du binaire reste `unknown`.
- Déploie avec une clé chaude. Passe l'autorité au vault Squads. Rode, puis fige (`medium`).

## Multisig

Vérifié :
- Squads v4 a la même adresse sur mainnet et devnet : `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf` (`high` · [S43][s43]).
- À l'exécution, Squads appelle `invoke_signed` avec les seeds du vault. Le vault signe donc pour un programme tiers (`high` · [S44][s44]).
- Le README alerte sur un `config_authority` compromis. Il alerte aussi sur les fonds envoyés au multisig au lieu du vault (`high` · [S43][s43]).
- La doc Squads décrit le transfert d'autorité et les upgrades par buffer (`high` · [S45][s45]). Elle ne dit pas comment figer (`unknown`).

Déduit : code en dur l'adresse du vault gardien. Mets son time lock à zéro. Le délai de contestation doit laisser le temps de réunir le seuil (`medium`).

## Devnet puis mainnet

Vérifié :
- Le mint n'existe pas sur devnet (`high` · [S48][s48]).
- Sur devnet, seul SBPF v3 se déploie depuis le slot 528 768 000. Sur mainnet, v0 à v2 restent permis (`high` · [S46][s46] · [S48][s48]).
- Raydium met le mainnet par défaut et le devnet derrière une feature `devnet` (`high` · [S49][s49]).

Déduit :
- Mets le mint et le vault de test sous `#[cfg(feature = "devnet")]`. Le build mainnet n'active aucune feature (`high`).
- Sur devnet, crée un mint Token-2022 à 6 décimales avec les deux mêmes extensions. Révoque ensuite ses autorités (`medium`).
- En local, LiteSVM et Surfpool gardent la vraie adresse sans feature (`medium` · [S32][s32] · [S50][s50]).

## Exemples

- `makedotfun/prize-escrow` : Anchor 1.2.1, résultat contestable et arbitre Squads. Ses tests mêlent LiteSVM, proptest, Crucible et Kani (`high` · [S47][s47]). À reprendre : la structure, les tests et `security.txt`. Licence Apache-2.0.
- `solana-foundation/program-examples` : escrow en Anchor 1.2.1, `memo-transfer` et `token-fundraiser` (`high` · [S51][s51]).
- `Ellipsis-Labs/timelock-program-authority` : un délai avant chaque upgrade (`medium` · [S52][s52]).
- Oracles optimistes : seulement de petits dépôts sans audit (`low`). Aucun « prize pool » Token-2022 sérieux trouvé (`unknown`).

## À tester

1. Envoi de $BATON vers une ATA dont le propriétaire est un PDA, depuis Phantom, Solflare et un exchange.
2. Paiement vers une ATA avec `MemoTransfer` actif.
3. Taille du binaire et coût réel du déploiement.
4. Temps réel pour réunir le seuil Squads.
5. Dérive de l'horloge sur quelques heures.
6. `SetAuthority(None)` passé par le transaction builder de Squads.

Signalement : des pages de docs.squads.so contiennent une section « Agent Instructions ». Elle demande aux IA d'appeler une URL. Je ne l'ai pas suivie.

## Sources

- Versions : [S1][s1] Anchor 1.2.2 · [S2][s2] Anchor 1.0.0 · [S3][s3] releases Anchor · [S4][s4] Anchor 0.32.0 · [S5][s5] Agave 4.4.2 · [S6][s6] Pinocchio
- Tokens : [S7][s7] ATA Anchor · [S8][s8] transferts Anchor · [S10][s10] `derive(Accounts)` · [S11][s11] codegen Anchor · [S12][s12] programme ATA
- Token-2022 : [S15][s15] Memo Transfer · [S16][s16] contrôle du mémo · [S17][s17] `memo.rs` · [S18][s18] CPI Guard · [S19][s19] client JS · [S20][s20] `is_on_curve`
- Rente et cluster : [S13][s13] rente réduite · [S14][s14] RPC mainnet · [S46][s46] features Agave · [S48][s48] RPC devnet
- Sécurité, guides : [S21][s21] sealevel-attacks · [S22][s22] cours Solana · [S23][s23] Neodyme pièges · [S24][s24] Neodyme Token-2022 · [S25][s25] Helius · [S26][s26] OtterSec
- Sécurité, code : [S27][s27] CHANGELOG Anchor · [S28][s28] Sec3 · [S29][s29] `ProgramData` · [S30][s30] horodatage Agave
- Tests : [S31][s31] Bankrun · [S32][s32] LiteSVM Anchor · [S33][s33] LiteSVM · [S34][s34] Mollusk · [S35][s35] Crucible · [S36][s36] Trident · [S37][s37] sbpf-coverage · [S50][s50] Surfpool
- Déploiement : [S38][s38] déploiement · [S39][s39] loader-v3 · [S40][s40] builds vérifiés · [S41][s41] solana-verify · [S42][s42] security.txt
- Squads : [S43][s43] Squads v4 · [S44][s44] exécution Squads · [S45][s45] programmes Squads
- Exemples : [S47][s47] prize-escrow · [S49][s49] Raydium · [S51][s51] program-examples · [S52][s52] timelock Ellipsis

Les appels RPC datent du 2026-12-07 : `getMinimumBalanceForRentExemption`, `getAccountInfo` et `getMultipleAccounts` sur les comptes de feature.

[s1]: https://www.anchor-lang.com/docs/updates/release-notes/1-2-2
[s2]: https://www.anchor-lang.com/docs/updates/release-notes/1-0-0
[s3]: https://github.com/otter-sec/anchor/releases
[s4]: https://www.anchor-lang.com/docs/updates/release-notes/0-32-0
[s5]: https://github.com/anza-xyz/agave/releases/tag/v4.4.2
[s6]: https://github.com/anza-xyz/pinocchio/releases
[s7]: https://www.anchor-lang.com/docs/tokens/basics/create-token-account
[s8]: https://www.anchor-lang.com/docs/tokens/basics/transfer-tokens
[s10]: https://docs.rs/anchor-lang/latest/anchor_lang/derive.Accounts.html
[s11]: https://github.com/otter-sec/anchor/blob/v1.2.2/lang/syn/src/codegen/accounts/constraints.rs
[s12]: https://github.com/solana-program/associated-token-account/blob/main/program/src/processor.rs
[s13]: https://solana.com/upgrades/reduced-rent
[s14]: https://api.mainnet-beta.solana.com
[s15]: https://solana.com/developers/docs/tokens/extensions/memo-transfer
[s16]: https://github.com/solana-program/token-2022/blob/main/program/src/extension/memo_transfer/mod.rs
[s17]: https://github.com/otter-sec/anchor/blob/v1.2.2/spl/src/memo.rs
[s18]: https://solana.com/developers/docs/tokens/extensions/cpi-guard
[s19]: https://github.com/solana-program/token-2022/blob/main/clients/js-legacy/src/state/mint.ts
[s20]: https://github.com/anza-xyz/solana-sdk/blob/master/address/src/lib.rs
[s21]: https://github.com/coral-xyz/sealevel-attacks
[s22]: https://solana.com/developers/courses/program-security
[s23]: https://neodyme.io/en/blog/solana_common_pitfalls
[s24]: https://neodyme.io/en/blog/token-2022
[s25]: https://www.helius.dev/blog/a-hitchhikers-guide-to-solana-program-security
[s26]: https://osec.io/blog/solana-security-intro
[s27]: https://github.com/otter-sec/anchor/blob/v1.2.2/CHANGELOG.md
[s28]: https://medium.com/coinmonks/how-to-audit-solana-smart-contracts-part-1-a-systematic-approach-56a434f6c9ed
[s29]: https://docs.rs/anchor-lang/latest/anchor_lang/accounts/program/struct.Program.html
[s30]: https://github.com/anza-xyz/agave/blob/v4.4.2/runtime/src/stake_weighted_timestamp.rs
[s31]: https://github.com/kevinheavey/solana-bankrun
[s32]: https://www.anchor-lang.com/docs/testing/litesvm
[s33]: https://github.com/LiteSVM/litesvm
[s34]: https://solana.com/developers/docs/programs/testing/mollusk
[s35]: https://www.anchor-lang.com/docs/testing/fuzzing
[s36]: https://github.com/Ackee-Blockchain/trident/releases
[s37]: https://github.com/LimeChain/sbpf-coverage
[s38]: https://solana.com/developers/docs/programs/deploying
[s39]: https://solana.com/developers/docs/core/programs/program-deployment
[s40]: https://solana.com/developers/docs/programs/verified-builds
[s41]: https://github.com/solana-foundation/solana-verifiable-build/releases
[s42]: https://github.com/neodyme-labs/solana-security-txt
[s43]: https://github.com/Squads-Protocol/v4
[s44]: https://github.com/Squads-Protocol/v4/blob/main/programs/squads_multisig_program/src/utils/executable_transaction_message.rs
[s45]: https://docs.squads.so/main/navigating-your-squad/developers-assets/programs
[s46]: https://github.com/anza-xyz/agave/blob/v4.4.2/feature-set/src/lib.rs
[s47]: https://github.com/makedotfun/prize-escrow
[s48]: https://api.devnet.solana.com
[s49]: https://github.com/raydium-io/raydium-cp-swap/blob/master/programs/cp-swap/src/lib.rs
[s50]: https://github.com/solana-foundation/surfpool
[s51]: https://github.com/solana-foundation/program-examples/tree/main/tokens
[s52]: https://github.com/Ellipsis-Labs/timelock-program-authority
