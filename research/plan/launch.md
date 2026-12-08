# Lancement : build, tests, client, automates et déploiement

État au 2026-12-08. Recherche en lecture seule. Aucune transaction, aucune clé créée, aucune installation.
Chaque fait porte sa confiance (`high`, `medium`, `low`) et sa source. « Réfuté » veut dire qu'un contrôle indépendant a trouvé autre chose : la correction suit. « Contesté » veut dire que deux contrôles divergent ou qu'une preuve manque. « Déduit » veut dire raisonné.

## Verdict

Pas OK en l'état. La chaîne locale ne produit aucun binaire que devnet accepte. Elle sort un SBPF v3 « primitif » que les deux clusters rejettent. Devnet refuse aussi tout ELF v0 à v2 depuis le 2026-12-02. Il faut monter les outils. Puis on construit un seul SBPF v3 final pour devnet et mainnet.

Le reste tient avec des corrections :
- La CPI de `pay` vers Token-2022, l'ATA et Memo est conforme.
- Le client peut s'écrire à la main, sans @solana/kit. C'est un arbitrage à confirmer.
- Un dépôt privé au forfait Free ne peut pas porter le workflow `pay`. Il va dans le dépôt public `baton`.
- Le token de test se crée en neuf commandes avec les clés devnet déjà présentes.
- Le déploiement suit un ordre fixe : buffer, hash, déploiement, vérification OtterSec, puis gel.

Deux faits demandent ton attention. Cinq clés devnet existent depuis ce matin dans `~/.config/solana/baton-devnet/`. Le plan §15 dit pourtant qu'aucune clé n'a été créée. Ensuite, la décision « n'importe qui peut déclencher le paiement » ne tient pas avec `workflow_dispatch` : il exige un accès en écriture.

## 1. Cible SBPF et chaîne de build

### Faits confirmés

État des clusters :
- Agave 4.5.0-rc.1 nomme SBPF v3 `5cC3foj77CWun58pC51ebHFUWavHWKarWyR5UUik7dnC`. Cette feature couvre SIMD-0178, 0189 et 0377. SIMD-0500 coupe le déploiement de v0 à v2. Il porte `B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g` (`high` · [feature-set 4.5.0-rc.1](https://github.com/anza-xyz/agave/blob/v4.5.0-rc.1/feature-set/src/lib.rs) l.1198-1212 et 2390-2405).
- Devnet : SBPF v3 est actif depuis le slot 461 808 000. SIMD-0500 l'est depuis le slot 528 768 000, soit le 2026-12-02 à 19:22 UTC (`high` · RPC getAccountInfo sur api.devnet.solana.com, 2026-12-08).
- Mainnet : SBPF v3 est actif depuis le slot 428 976 000, le 2026-06-26. SIMD-0500 ne l'est pas (`high` · RPC api.mainnet-beta.solana.com, slot 478 934 169).
- Les deux RPC publics répondent `solana-core 4.5.0-rc.1` à getVersion (`high`).
- Agave 4.5.0-rc.1 exécute v0 à v3. Quand SIMD-0500 est actif, il ne déploie que v3 (`high` · [syscalls/src/lib.rs](https://github.com/anza-xyz/agave/blob/v4.5.0-rc.1/syscalls/src/lib.rs) l.331-349 · [deploy.rs](https://github.com/anza-xyz/agave/blob/v4.5.0-rc.1/program-runtime/src/deploy.rs) l.26-33).
- Aucune coupure de l'exécution v0 n'est programmée. Ses deux features portent des clés factices (`high` · feature-set 4.5.0-rc.1 l.1190-1196).
- Déployable aujourd'hui : v3 seul sur devnet. Sur mainnet : v0, v1, v2 et v3. v4 nulle part (`high`, déduit des points précédents).
- Avec SIMD-0500 actif, le loader refuse trois opérations sur un ELF v0 à v2. Ce sont `DeployWithMaxDataLen`, `Upgrade` et le gel par `SetAuthority` sans nouvelle autorité. Le gel renvoie « finalizing requires SBPF V3 or newer » (`high` · [SIMD-0500](https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0500-disable-deployment-of-sbpf-v0-v1-v2.md) · [bpf_loader](https://github.com/anza-xyz/agave/blob/v4.5.0-rc.1/programs/bpf_loader/src/lib.rs) l.678-693).
- SIMD-0500 garde l'exécution de v0 à v2 « for now ». Il prépare sa dépréciation (`high` · SIMD-0500, Motivation).

Format du v3 final :
- solana-sbpf 0.27.0 tourne sur les clusters. Il exige `e_machine` EM_BPF (0xF7). L'en-tête 0 porte la rodata en PF_R à l'adresse 0. L'en-tête 1 porte le bytecode en PF_X à `1<<32` (`high` · [sbpf elf.rs](https://github.com/anza-xyz/sbpf/blob/v0.27.0/src/elf.rs) l.505-560).
- Les syscalls deviennent statiques : `call` avec src=0 et le murmur32 du nom. Les sections `.dynamic`, `.dynsym`, `.dynstr` et `.rel.dyn` disparaissent (`high` · [SIMD-0178](https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0178-static-syscalls.md)).
- Un symbole non résolu devient `call -1`. Il finit en CallDepthExceeded. cargo-build-sbf 4.x ajoute `-z defs` pour en faire une erreur de lien. La 3.0.13 ne le fait pas (`high` · [build_sbf.rs 4.6.0](https://github.com/anza-xyz/cargo-build-sbf/blob/cargo-build-sbf@v4.6.0/cargo-build-sbf/src/bin/build_sbf.rs) l.105-109 · [post_processing.rs 3.0.13](https://github.com/anza-xyz/agave/blob/v3.0.13/platform-tools-sdk/cargo-build-sbf/src/post_processing.rs) l.142-145).
- Pile v3 : frames fixes de 4 KiB. La profondeur d'appel s'arrête à 64 (`high` · [interpreter.rs](https://github.com/anza-xyz/sbpf/blob/v0.27.0/src/interpreter.rs) l.163-189).
- SBPF n'a aucune instruction flottante. `baton_pot` n'utilise ni `f32` ni `f64` (`medium` · [platform-tools v1.58](https://github.com/anza-xyz/platform-tools/releases/tag/v1.58) · grep sur `programs/baton_pot/src`).
- `sol_alloc_free_` n'existe pas au déploiement. `baton_pot` pose `pinocchio::no_allocator!()` (`high` · deploy.rs l.39 · `programs/baton_pot/src/lib.rs` l.19-21).

Outils :
- Minimums officiels pour SBPFv3 : platform-tools v1.53, v1.56 recommandée. Puis cargo-build-sbf 4.2.0, Solana CLI 4.0.0, define-syscall 2.3.0 et Pinocchio 0.10. Le README annonce SIMD-0500 pour Agave 4.3 (`high` · [README cargo-build-sbf 4.6.0](https://github.com/anza-xyz/cargo-build-sbf/blob/cargo-build-sbf@v4.6.0/README.md), section « SBFPv3 migration »).
- Le lock du contrat tient pinocchio 0.10.2 avec solana-define-syscall 4.0.1 et 5.4.0. Les deux ont un chemin `static-syscalls` (`high` · `programs/baton_pot/Cargo.lock` l.182-190 et 386-409).
- platform-tools v1.51 date du 2025-08-06. Elle précède SIMD-0377 et la version finale de SIMD-0189 et 0178 (`high` · [v1.51](https://github.com/anza-xyz/platform-tools/releases/tag/v1.51)).
- `--arch v3` avec v1.51 produit un v3 primitif. Il porte EM_SBF (0x107) et `.text` à 0. Il lui manque les correctifs LLVM #174, #175, #180 et #188. Les clusters le rejettent au parsing (`high` · [rust v1.51…v1.51.1](https://github.com/anza-xyz/rust/compare/solana-tools-v1.51...solana-tools-v1.51.1) · [llvm-project](https://github.com/anza-xyz/llvm-project/compare/0c30adaa95a6c007f6210d41735371f25c4c91ed...a51b9449e2635a5019f7750f18147df88b51ca62)).
- Preuve directe : une autre session a compilé `programs/baton_pot/target/deploy/baton_pot.so` ce matin. Il fait 29 616 octets. Son en-tête porte `e_machine` 0x107, Flags 0x3, `.text` à 0 et `.rodata` à 0x100000000. C'est le v3 primitif (`high` · lecture de l'en-tête ELF).
- platform-tools v1.51.1 est sortie le 2026-09-15. C'est un patch de compatibilité SBPFv3. Elle garde Rust 1.84.1 et LLVM 19. Elle existe en osx-aarch64 (`high` · [v1.51.1](https://github.com/anza-xyz/platform-tools/releases/tag/v1.51.1) · [PR #122](https://github.com/anza-xyz/platform-tools/pull/122)). Elle manque au tableau des minimums du README (`medium`).
- cargo-build-sbf 4.4 et plus refuse `--arch v3` avec v1.51. Il accepte v1.53 et plus, ou une version de patch non nulle comme v1.51.1 (`high` · [toolchain.rs](https://github.com/anza-xyz/cargo-build-sbf/blob/cargo-build-sbf@v4.6.0/cargo-build-sbf/src/toolchain.rs) l.556-569).
- cargo-build-sbf vit désormais à part. La 4.1.0 prend v0 et v1.54. La 4.6.0 prend v1.58 et ajoute un vérificateur local (sbpf 0.26). Son `cargo install` exige Rust 1.95 (`high` · [dépôt cargo-build-sbf](https://github.com/anza-xyz/cargo-build-sbf), tags 4.1.0 à 4.6.0).
- Agave 4.4.2 est la dernière stable, du 2026-11-27. Son installation embarque cargo-build-sbf 4.5.0 (`medium` · [cargo-build-sbf-version.sh](https://github.com/anza-xyz/agave/blob/v4.4.2/scripts/cargo-build-sbf-version.sh)).
- Le vérificateur de la 4.6.0 n'émet que des `warn!`. Il ne bloque pas le build (`high` · post_processing.rs 4.6.0 l.363-372).
- cargo-build-sbf 4.x lit la version de platform-tools dans `[package.metadata.solana] tools-version`. On peut donc la figer dans le dépôt (`high` · toolchain.rs 4.6.0 l.524-552).

CLI, validateur et LiteSVM :
- La CLI 3.0.13 contrôle l'ELF en local avec solana-sbpf 0.12.2. Elle rejette un v3 final, même avec `--skip-feature-verify`. Il faut une CLI 4.0 ou plus (`high` · [cli/src/program.rs 3.0.13](https://github.com/anza-xyz/agave/blob/v3.0.13/cli/src/program.rs) l.1397-1401 et 3071-3092).
- La CLI 3.0.13 nomme SBPF v3 `BUwGLeF3Lxyfv1J1wY8biFHBB2hrk2QhbNftQf3VV3cC`. Ce compte n'existe sur aucun cluster. Son `feature status --display-all` affiche donc SBPF v3 « inactive » à tort (`high` · [feature-set 3.0.13](https://github.com/anza-xyz/agave/blob/v3.0.13/feature-set/src/lib.rs) l.1013-1014).
- solana-test-validator 3.0.13 suit le v3 primitif. Il accepterait le binaire de v1.51. Il rejetterait le v3 final (`medium` · [sbpf 0.12.2 elf.rs](https://github.com/anza-xyz/sbpf/blob/v0.12.2/src/elf.rs) l.430-460).
- solana-test-validator 4.5.0-rc.1 propose `--clone-feature-set` avec `--url` et `--deactivate-feature`. Il reproduit ainsi les features d'un cluster (`high` · [solana-test-validator.rs](https://github.com/anza-xyz/agave/blob/v4.5.0-rc.1/validator/src/bin/solana-test-validator.rs) l.308, 388 et 575-586).
- LiteSVM 0.12.0 est verrouillé dans `tests-svm`. Il suit le v3 primitif. Son `LiteSVM::new()` n'active pas SBPF v3. Le harnais actuel ne charge donc aucun binaire v3 (`medium` · [features.rs 0.12.0](https://github.com/LiteSVM/litesvm/blob/v0.12.0/crates/litesvm/src/features.rs) l.192-193 · `tests-svm/src/lib.rs` l.159-160).
- LiteSVM 0.13.1 est la première version qui charge un v3 final par défaut (`medium` · [features.rs 0.13.1](https://github.com/LiteSVM/litesvm/blob/v0.13.1/crates/litesvm/src/features.rs) l.197).
- MSRV : LiteSVM 0.18 exige Rust 1.97.1. La 0.17 tire solana-program-runtime ^4.3.0, de MSRV 1.97.1. La 0.16 peut résoudre vers Agave 4.4.x, qui déclare 1.98.1. L'hôte est en Rust 1.90 (`high` · [crates.io litesvm](https://crates.io/api/v1/crates/litesvm/versions) · `rustc --version`).

### Faits contestés ou réfutés

- F15, contesté. Personne n'avait prouvé que `baton_pot` compile avec v1.51 en `--arch v3`. Une autre session l'a fait depuis : le binaire existe. La question n'a plus d'enjeu, car ce binaire est un v3 primitif (`high`).
- La note de `tests-svm/Cargo.toml` n'est pas vérifiée. Elle parle d'un échec `wincode` en 0.13 à 0.15 et de Rust 1.93 pour 0.16 et 0.17. « LiteSVM 0.16 ou plus en pratique » n'a pas de source. La 0.13.1 suffit pour charger un v3 (`medium`).
- Le risque mainnet d'un build v0 était mal posé. On peut encore geler un v0 tant que SIMD-0500 reste inactif. Le vrai risque est la dépréciation future de l'exécution de v0 à v2 (`medium`).

### Recommandation retenue

Cible unique : SBPF v3 final pour devnet et mainnet. On garde un seul toolchain, une seule arch et un seul profil. Les features `devnet` et `mainnet` ne changent que les constantes.

Voie A, retenue. On installe la CLI Agave 4.4.2, qui apporte cargo-build-sbf 4.5.0. Il compile en v3 par défaut avec platform-tools v1.57. On fige `tools-version = "v1.57"` dans `programs/baton_pot/Cargo.toml`. La 4.6.0 apporte v1.58 et le vérificateur. Elle attend une montée du Rust hôte en 1.95. Si on la prend, la CI échoue sur chaque avertissement du vérificateur.

Voie B, de repli. On compile avec platform-tools v1.51.1 en `--arch v3`, piloté par cargo-build-sbf 4.4 ou plus. On garde Rust 1.84.1. Il lui manque les correctifs LLVM #214 et #216 de v1.58. Leur effet ici semble nul : pas de flottant, pas d'allocateur (`low`). Un déploiement d'essai sur devnet doit valider cette voie. On ne la pilote jamais avec cargo-build-sbf 3.0.13, qui n'applique pas `-z defs`.

Pas de build v0 ou v2 pour mainnet. Ce binaire ne serait pas celui testé sur devnet. Le codegen, les bugs de toolchain et les CU diffèrent. L'exécution de v0 à v2 est aussi vouée à la dépréciation. Pour un contrat immuable qui garde la cagnotte, ce serait un risque de gel définitif.

Contrôles :
- Avant chaque déploiement, `llvm-readelf -h -l` lit l'ELF. Il est livré dans platform-tools. On attend Machine 0xF7, Flags 0x3, rodata à 0 et text à 0x100000000. Un 0x107 se rejette.
- Un validateur local 4.x avec `--clone-feature-set --url devnet` sert de contrôle indépendant. SIMD-0500 y est actif.
- Les tests passent à LiteSVM 0.13.1 ou plus, avec un lock commité. Il faut monter le Rust de l'hôte : 1.98.1 couvre toutes les résolutions de 0.16 à 0.18. On réécrit `tests-svm/Cargo.toml`, dont le commentaire fige 0.12.
- Le commentaire `rust-version = "1.84"` de `Cargo.toml` devient faux avec v1.57. On relit la version de rustc au premier build.

### Inconnues

- Date d'activation de SIMD-0500 sur mainnet. Le README dit seulement « Agave v4.3 ».
- Équivalence de v1.51.1 avec v1.56 ou plus pour ce contrat.
- Taille, CU et comportement du binaire v3 final : aucun build v3 final n'existe encore.
- Calendrier de dépréciation de l'exécution v0 à v2.
- MSRV réel de LiteSVM 0.13 à 0.17 avec Agave 4.0 à 4.3.
- Version de rustc embarquée par platform-tools v1.57.

## 2. CPI de `pay` : Token-2022, ATA et Memo

### Faits confirmés

- TransferChecked a le discriminant 12. Ses données font 10 octets : `[12, amount u64 LE, decimals]`. Comptes : source (w), mint, destination (w), autorité (signer) (`high` · `spl-token-2022-interface-4.0.0/src/instruction.rs` l.320-339 et 848-852 · [token-2022 7fd1ce6](https://github.com/solana-program/token-2022/blob/7fd1ce6cfe53269b00715e6a7f384f8e230ec1d2/interface/src/instruction.rs)).
- Token-2022 vérifie l'owner du mint, `source.mint` et `decimals`. Une PDA du System Program signe par `invoke_signed` (`high` · [processor.rs](https://github.com/solana-program/token-2022/blob/7fd1ce6cfe53269b00715e6a7f384f8e230ec1d2/program/src/processor.rs#L2111-L2122)).
- Quand la source égale la destination, Token-2022 rend Ok sans rien déplacer. `pay` refuse donc `destination == POT_ATA_ADDRESS`. L'écart E6 est fondé (`high` · [processor.rs](https://github.com/solana-program/token-2022/blob/7fd1ce6cfe53269b00715e6a7f384f8e230ec1d2/program/src/processor.rs#L535-L542)).
- `token.rs` et `pay.rs` encodent TransferChecked comme Token-2022 l'attend. L'ordre des comptes, `MINT_DECIMALS = 6` et les graines `["pot", [POT_BUMP]]` sont conformes. Le mint mainnet a 6 décimales (`high` · `programs/baton_pot/src/token.rs` · `pay.rs`, `transfer_whole_pot`).
- `invoke_signed` de pinocchio 0.10.2 vient de solana-instruction-view 1.0.0. Il exige les comptes dans l'ordre de l'instruction. `emit_memo` passe zéro compte, ce que l'API accepte (`high` · `solana-instruction-view-1.0.0/src/cpi.rs` l.226-231 et 318-380).
- Layout du compte token : mint 0..32, owner 32..64, amount 64..72, base de 165 octets, AccountType à 165. ImmutableOwner vaut 7, MemoTransfer 8. Les constantes de `token.rs` sont conformes (`high` · `spl-token-2022-interface-4.0.0/src/state.rs` l.149-151).
- MemoTransfer lit le frère précédent de la destination. Il accepte Memo v4, MemoSq4 et v1. Il ne lit que le program_id du frère (`high` · [memo_transfer/mod.rs](https://github.com/solana-program/token-2022/blob/7fd1ce6cfe53269b00715e6a7f384f8e230ec1d2/program/src/extension/memo_transfer/mod.rs#L19-L32)).
- Le frère précédent est la dernière instruction de même hauteur sous le même parent. Un Memo de premier niveau ne compte pas pour un transfert en CPI. La CPI Memo de `pay`, juste avant la CPI de transfert, compte (`high` · `agave-syscalls-3.1.14/src/lib.rs` l.1450-1490).
- Token-2022 reste modifiable. Son autorité d'upgrade vaut `AeLmXCbP…` sur mainnet et `3URRPr96…` sur devnet (`high` · RPC jsonParsed du programdata).
- ATA CreateIdempotent porte les données `[1]`. Comptes : payeur (s, w), ATA (w), wallet, mint, System Program, programme token. L'adresse vient de `[wallet, token_program, mint]` sous `ATokenGP…` (`high` · [ATA processor](https://github.com/solana-program/associated-token-account/blob/3605482c19cc6e054ab8ccc9fcad516560b68951/program/src/processor.rs#L39-L56)).
- En idempotent, une ATA existante au bon owner passe sans frais. Un mauvais owner donne InvalidOwner. Un mauvais mint donne InvalidAccountData (`high` · [processor.rs](https://github.com/solana-program/associated-token-account/blob/3605482c19cc6e054ab8ccc9fcad516560b68951/program/src/processor.rs#L88-L106)).
- Les programmes ATA et MemoSq4 sont identiques octet pour octet sur mainnet, sur devnet et dans LiteSVM 0.12. Ils appartiennent à BPFLoader2, donc sans upgrade (`high` · RPC et `litesvm-0.12.0/src/programs/elf/`).
- Le mint BATON n'exige aucune extension de compte. Une ATA BATON fait 170 octets : 165, plus 1, plus 4 pour ImmutableOwner (`high`).
- La rente d'une ATA de 170 octets vaut 1 513 840 lamports sur mainnet, à 5 080 par octet. Sur devnet, elle vaut 767 350 lamports, à 2 575 par octet (`high` · getMinimumBalanceForRentExemption(170)).
- SIMD-0437 baisse la rente en cinq étapes : 6 333, 5 080, 2 575, 1 322 puis 696 lamports par octet. Mainnet est à l'étape 2. Devnet est à l'étape 3 (`high` · [SIMD-0437](https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0437-incremental-rent-reduction.md)).
- Le « Memo v2 » du plan est `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`. spl-memo-interface le nomme `v3`. Memo v4 (`Memo4c2p…`) reste modifiable. `constants.rs` grave MemoSq4 : c'est conforme (`high` · [memo interface](https://github.com/solana-program/memo/blob/2b7d64706bf13f28637b5fbcf81dff2ee6427924/interface/src/lib.rs)).
- Memo accepte de 0 à N comptes, tous signataires. Ses données sont l'UTF-8 brut. Un UTF-8 invalide annule la transaction (`high` · [memo processor](https://github.com/solana-program/memo/blob/3402c2ca23e28cd0cbb72c1f7ff0cefd35a19a5b/program/src/processor.rs#L9-L33)).
- Piège côté client : `@solana-program/memo` js 0.16.0 fixe `MEMO_PROGRAM_ADDRESS` à v4. Un client qui le prend tel quel fait échouer `pay` en WrongMemoProgram, code 9 (`high` · [memo.ts](https://github.com/solana-program/memo/blob/2b7d64706bf13f28637b5fbcf81dff2ee6427924/clients/js/src/generated/programs/memo.ts#L20-L21) · `programs/baton_pot/src/error.rs` l.38).

### Faits contestés ou réfutés

- M6 et M7, réfutés. Mainnet et devnet exécutent le même ELF Token-2022 : `program@v11.1.0`, 611 056 octets, SHA-256 `3dde54d2…cb954`, SBPF v0. Les chiffres de 1 382 016 et 711 008 octets sont les tailles allouées du programdata (`high` · RPC `DoU57AYuPFu2QU514RktNPG22QhApEjnKxnBcu4BHDTY`, comparaison octet à octet).
- LiteSVM 0.12 embarque un autre binaire, `spl_token_2022-10.0.0.so`. C'est un ELF de 506 896 octets complété de zéros. Il accepte v1 et MemoSq4, pas v4. Les tests LiteSVM n'exécutent donc pas le Token-2022 des clusters (`high`).
- D1, `medium`. `pay` ne vérifie pas lui-même `is_writable` sur la destination et l'ATA. Le runtime refuse toute escalade de privilège en CPI. L'échec reste propre (déduit).
- Le plafond annuel des ATA vaut 0,5526 SOL. Le plan §11 dit 0,55 (`high`).
- Les numéros de ligne de `pay.rs` des notes précédentes sont périmés. Le fichier a changé à 10:06. Cette note cite les fonctions par leur nom.

### Recommandation retenue

- La forme du contrat est bonne : CPI Memo MemoSq4, puis CPI TransferChecked. Rien à changer.
- Le client lit la rente au RPC à chaque fois. Il ne la code jamais en dur.
- Le client et les scripts codent MemoSq4 en dur. `watch` et `archive` filtrent les instructions internes sur MemoSq4.
- Les tests chargent dans LiteSVM l'ELF Token-2022 v11.1.0 de mainnet par `add_program`. Un seul dump suffit pour les deux clusters. On le hache sur ses 611 056 premiers octets. Le dump écrit un fichier : il attend ton accord.
- On teste la transaction réelle : ComputeBudget, CreateIdempotent puis `pay`, vers une ATA à MemoTransfer.
- On lance `measures.rs` pour connaître le coût d'un mémo de 512 octets.
- Les autorités d'upgrade de Token-2022 diffèrent d'un cluster à l'autre. On compare le hash du programdata avant chaque test devnet. On le refait avant le déploiement mainnet. La v12.0.0 est publiée depuis le 2026-10-28 sans être déployée.

### Inconnues

- Coût en CU de `pay` avec un mémo de 512 octets. Coût de CreateIdempotent.
- Dates des étapes 3 à 5 de SIMD-0437 sur mainnet.
- Issue des tests `inv07_*` et `measures.rs` : ils n'ont pas tourné.

## 3. Client TypeScript

### Faits confirmés

Kit :
- @solana/kit 8.6.0 est la dernière stable, du 2026-10-28. Il épingle 27 paquets @solana/* à 8.6.0 (`high` · [registre npm](https://registry.npmjs.org/@solana/kit)).
- Sa fermeture compte 47 paquets, environ 25,9 Mo. Le sous-ensemble minimal pour signer et envoyer en compte 28, environ 14,6 Mo (`medium` · calcul sur le registre).
- Quatre paquets tiers y entrent : chalk 5.6.2 et commander 15.0.0 par la CLI de @solana/errors, ws ^8.21.3 et undici-types. Le README annonce pourtant « no third-party dependencies » (`high` · [README 8.6.0](https://github.com/anza-xyz/kit/blob/v8.6.0/README.md)).
- chalk 5.6.1 était un malware. @solana/errors épingle 5.6.2 depuis sa 3.0.3 (`high` · [GHSA-2v46-p5h4-248w](https://github.com/advisories/GHSA-2v46-p5h4-248w)).
- @solana/web3.js 1.95.6 et 1.95.7 ont exfiltré des clés privées le 2024-12-03 (`high` · [GHSA-jcxm-7wvp-g6p5](https://github.com/advisories/GHSA-jcxm-7wvp-g6p5)).
- ws avant 8.23.0 a un avis de déni de service. ws ne sert qu'aux WebSocket (`high` · [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)).
- Le transport HTTP de Kit ne réessaie jamais (`high` · [http-transport.ts](https://github.com/anza-xyz/kit/blob/v8.6.0/packages/rpc-transport-http/src/http-transport.ts) l.68-74). Son estimateur de CU rend la consommation sans marge (`high` · [resource-limit-estimation.ts](https://github.com/anza-xyz/kit/blob/v8.6.0/packages/kit/src/resource-limit-estimation.ts)).

Runtime :
- Bun 1.4.2 signe en Ed25519 par Web Crypto. Il reproduit le vecteur 1 de RFC 8032 (`high` · test local sans fichier).
- Bun accepte en import une clé hors courbe. Web Crypto ne sert donc pas d'oracle de courbe pour les PDA (`high` · test local).
- L'image ubuntu-24.04 embarque Node 22.23.5 et 24.22.3. Elle n'a pas Bun (`high` · [Ubuntu2404-Readme](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md)).
- Le dépôt a déjà base58, SHA-256, `isOnCurve` et `isSmallOrder`, avec leurs tests (`high` · `packages/engine/src/core/`).

Format et RPC :
- Une transaction legacy contient les signatures, un en-tête de 3 octets, les clés, le blockhash et les instructions. Les longueurs sont en compact-u16. La taille maximale vaut 1 232 octets en legacy et en v0 (`high` · [transaction-structure.mdx](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/core/transactions/transaction-structure.mdx)).
- Les clés suivent quatre groupes. Le payeur est à l'index 0. Une clé en double donne AccountLoadedTwice (`high` · [account_locks.rs](https://github.com/anza-xyz/agave/blob/master/accounts-db/src/account_locks.rs)).
- compact-u16 tient en 3 octets au plus. Agave rejette les encodages alias (`high` · [short-vec](https://github.com/anza-xyz/solana-sdk/blob/master/short-vec/src/lib.rs)).
- Une PDA vaut SHA-256(seeds ‖ bump ‖ program_id ‖ « ProgramDerivedAddress »). Le bump va de 255 à 1. Le test de courbe de Solana réduit y modulo p et ignore le bit de signe (`high` · [address syscalls.rs](https://github.com/anza-xyz/solana-sdk/blob/master/address/src/syscalls.rs) · [edwards.rs](https://github.com/anza-xyz/cryptography/blob/main/curve25519/solana-ed25519/src/edwards.rs) l.289-299).
- `pay` compare chaque compte à une constante, sauf `destination`. Une erreur de sérialisation échoue donc fermée. Seul un mauvais owner de destination détourne la cagnotte (`high` · `pay.rs`, `check_fixed_accounts`).
- La transaction ComputeBudget, CreateIdempotent et `pay` porte 13 clés et 1 signature. Avec un mémo de 512 octets, elle pèse 1 081 octets : le legacy suffit (`high`, calcul).
- Un blockhash vaut 150 blocs, environ 30 s. La mesure du jour donne 148 à 150 blocs sur les deux clusters (`high` · [transaction-landing.mdx](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/tools/transaction-landing.mdx)).
- La doc dit que `confirmed` équivaut désormais à `finalized` (`high` · [confirmation.mdx](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/core/transactions/confirmation.mdx)).
- sendTransaction, simulateTransaction et getAccountInfo encodent en base58 par défaut. getAccountInfo plafonne alors à 128 octets. Une ATA Token-2022 exige donc base64 (`high` · [getaccountinfo.mdx](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/getaccountinfo.mdx)).
- La doc conseille `maxRetries: 0`. Elle conseille `skipPreflight: true` après une simulation. Renvoyer les mêmes octets signés est sûr (`high` · transaction-landing.mdx).
- Les frais prioritaires valent ceil(prix × limite demandée / 10⁶) lamports. Une transaction porte une seule instruction de chaque type ComputeBudget (`high` · [compute-budget.mdx](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/core/fees/compute-budget.mdx)).
- getRecentPrioritizationFees rend des minima par slot. L'échantillon mainnet du jour vaut 0 partout (`high`).
- En transaction v1, ComputeBudget est ignoré (`high` · compute-budget.mdx).
- Limites documentées du RPC public : 100 requêtes par 10 s et par IP, 40 par méthode. Un 429 signale un dépassement (`high` · [clusters.mdx](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/references/clusters.mdx)).
- Ed25519 est déterministe. Resigner le même message donne la même signature (`high` · [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032#section-5.1.6)).
- Une clé de la CLI fait 64 octets : la graine puis la clé publique (`high` · [private-key.ts](https://github.com/anza-xyz/kit/blob/v8.6.0/packages/keys/src/private-key.ts)).

### Faits contestés ou réfutés

- ENV-5, réfuté. Sans champ `trustedDependencies`, Bun exécute les scripts d'une liste de paquets populaires. Pour n'en exécuter aucun, il faut `"trustedDependencies": []`. Le `package.json` du dépôt n'a pas ce champ (`high` · [lifecycle.mdx](https://github.com/oven-sh/bun/blob/main/docs/pm/lifecycle.mdx) l.47 et 58-64).
- KIT-9, réfuté sur le compte. La fermeture tient 43 paquets @solana/*, pas 44. Avec undici-types, 44 paquets sur 47 portent une attestation SLSA. chalk, commander et ws n'en portent pas (`high`).
- KIT-2, contesté. Kit a sorti six majeures entre 2025-08 et 2026-08. Sur les douze derniers mois, il y en a eu trois (`high`).
- Portabilité Node, réfutée. `packages/engine` importe sans extension (`./result`). Sous Node, `pubkey.ts` échoue en ERR_MODULE_NOT_FOUND. Le type stripping exige `import './x.ts'` (`high` · [typescript.md](https://github.com/nodejs/node/blob/main/doc/api/typescript.md) l.135). Le Node local, v23.3.0, est aussi trop vieux : il faut 22.18 ou 23.6.
- Argument WebSocket, affaibli. `sendTransactionWithoutConfirmingFactory` n'exige que `rpc`. Le sous-ensemble minimal de Kit n'apporte pas ws (`medium`).
- Lots JSON-RPC, contesté. Un contrôle les dit acceptés. L'autre a vu le refus d'un lot de plusieurs getAccountInfo. Un seul getMultipleAccounts évite la question.
- Forme du 429, observée par un seul contrôle : HTTP 429 avec `retry-after: 10` et un corps JSON-RPC `{code: 429}`. La limite par méthode varie : 150 pour getVersion, 50 pour getAccountInfo. Ces en-têtes ne concordent pas avec la doc (`medium` · curl du 2026-12-08).
- Écart de `isOnCurve` avec Solana : 26 encodages pour un contrôle, une quarantaine pour l'autre. Il reste négligeable sur un hash.
- Avec `skipPreflight: true`, sendTransaction ne rend pas l'erreur -32002 (`medium`).
- `rotate` porte deux signatures : la clé froide et la nouvelle clé résultat (`high` · `programs/baton_pot/src/processor/rotate.rs` l.5).

### Recommandation retenue

On écrit le client à la main pour `pay`, `rotate` et `init`. On se passe de @solana/kit. Confiance `medium`. C'est un arbitrage. Il change `docs/plan.md` l.77 et l.89, qui prévoient Kit. Tu dois le confirmer.

Pourquoi. Le job de signature tient la clé résultat. Avec Kit, il importerait de 28 à 47 paquets. La transaction est unique et petite. Le dépôt a déjà les briques. Une erreur de sérialisation bloque le paiement du jour sans détourner de fonds. Kit n'épargne pas le code délicat : ses 429 et sa marge de CU restent à écrire.

Comment :
1. Message legacy. `pay` porte une seule signature.
2. Les vecteurs viennent de Rust : solana-address et solana-message sont déjà en dev-dependency. Les PDA gravées dans `constants.rs` servent aussi de vecteurs.
3. Le test de courbe suit la sémantique de Solana. On ne reprend pas tel quel le `isOnCurve` strict du dépôt.
4. L'ATA se dérive avec Token-2022 en graine, pas Tokenkeg.
5. Les u64 s'encodent en little-endian par BigInt. Les montants se lisent dans les octets, jamais par JSON.parse.
6. base64 partout : envoi, simulation et lecture.
7. Le mémo est en UTF-8 et fait 512 octets au plus.
8. La clé de 64 octets s'importe en PKCS#8 non extractible. On contrôle la paire. On ne la journalise jamais.
9. Un seul getMultipleAccounts lit State, la cagnotte et la destination.
10. Avant l'envoi, on simule avec `sigVerify: true` et base64. Le champ `accounts` vise l'ATA destination, State et l'ATA de la cagnotte. On vérifie :
    - `err` est nul ;
    - l'owner de la destination (octets 32 à 63) est le gagnant calculé ;
    - son base58 égale la chaîne publiée par le vérificateur ;
    - la destination reçoit le solde lu ;
    - `last_paid_day` vaut J ;
    - la cagnotte tombe à 0.

Le dernier contrôle de base58 pare un risque oublié. Un décodage faux du gagnant donnerait une adresse cohérente. Elle passerait l'ATA, le programme et la simulation si le même code servait partout.

Cycle d'envoi :
- getLatestBlockhash en `confirmed`. On garde `lastValidBlockHeight`.
- On simule. Puis on envoie avec `maxRetries: 0` et `skipPreflight: true`.
- On renvoie les mêmes octets toutes les 2 s. On sonde getSignatureStatuses avec `searchTransactionHistory` explicite.
- Après l'expiration, on fait une dernière lecture du statut et de State. On reconstruit seulement ensuite.
- CU : on simule à 1 400 000. Puis la limite vaut ceil(unitsConsumed × 1,1 à 1,2).
- Prix des CU : l'échantillon vaut 0 aujourd'hui. On fixe un plancher modeste et un plafond en lamports par tentative. On double le prix à chaque reconstruction (jugement).
- 429 : on lit `Retry-After` dans l'en-tête et le code 429 dans le corps. À défaut, on attend avec un backoff exponentiel à jitter, de 0,5 à 8 s. Sur sendTransaction, on renvoie les mêmes octets, jamais une nouvelle signature.
- 403 : on bascule sur un RPC de secours à clé. Cette clé est un secret du seul job de signature.
- `rotate` signe deux fois hors ligne. Il lui faut un nonce durable ou un aller-retour sous 30 s.

Runtime : Bun, installé en CI par un step vérifié (§4). La voie Node demanderait des imports en `.ts` et `allowImportingTsExtensions`. On ne la retient pas à l'étage 1.

Si tu retiens Kit malgré tout : sous-ensemble minimal, version exacte, `bun ci`, `minimumReleaseAge` et `"trustedDependencies": []`. On écrit un transport qui traite le 429. On ajoute la marge à l'estimateur. On garde la même simulation de contrôle. MemoSq4 reste en dur.

### Inconnues

- Forme exacte de `Retry-After` au-delà du `retry-after: 10` observé.
- Taux de 429 depuis les IP des runners : c'est la mesure M9.
- CU et `loadedAccountsDataSize` de la transaction réelle.
- Taille réelle du client écrit à la main.
- `npm audit signatures` sur un `node_modules` installé par Bun.
- Frais prioritaires à l'heure du paiement : un seul échantillon existe.

## 4. GitHub Actions et dépôt

### Faits confirmés

- Bombu2026 est au forfait Free. Son dépôt privé `cahier` le montre. La protection de branche et les rulesets y renvoient 403 : « Upgrade to GitHub Pro or make this repository public ». Le champ `plan` de l'API est nul, car le jeton n'a pas le scope `user` (`high` sur le 403, forfait déduit).
- En Free, les environnements, leurs secrets et la restriction de branche n'existent que sur un dépôt public (`high` · [manage-environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) · [deployments-and-environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)).
- Même en Pro ou en Team, relecteurs requis, minuteur et interdiction du contournement admin restent réservés au public (`high` · deployments-and-environments).
- En Free, GitHub Pages et la protection de branche exigent un dépôt public (`high` · [githubs-plans](https://docs.github.com/en/get-started/learning-about-github/githubs-plans)).
- `workflow_dispatch` exige un accès en écriture. Il peut viser n'importe quelle branche, avec le fichier de cette branche (`high` · [workflow_dispatch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch)).
- Sans environnement, un secret de dépôt se lit depuis toute branche poussée par un compte en écriture. Une garde `if: github.ref == 'refs/heads/main'` ne protège rien (`high`, déduit).
- Les secrets ne passent ni aux forks ni à Dependabot (`high` · [use-secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)).
- GitHub déconseille un secret structuré. Une clé Solana se stocke en chaîne base58, pas en tableau JSON (`medium` · [secure-use](https://docs.github.com/en/actions/reference/security/secure-use)).
- Free inclut 12 USD de calcul par mois. Linux 2 cœurs coûte 0,006 USD la minute. ubuntu-slim coûte 0,002 USD. Chaque job s'arrondit à la minute (`high` · [billing actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing)).
- Les runners standards sont gratuits sur un dépôt public (`high` · billing actions).
- Le montant inclus se remet à zéro le 1er de chaque mois à 00:00 UTC (`high` · [billing-cycles](https://docs.github.com/en/billing/concepts/billing-cycles)).
- ubuntu-slim tourne dans un conteneur à 1 CPU. Un job y est coupé à 15 minutes (`high` · [single-cpu-runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#single-cpu-runners)).
- `ubuntu-latest` tourne déjà en Ubuntu 26.04 sur ce compte. Exemple : job 145260733956 du 2026-12-04, image ubuntu-26.04 20261129.15.1 (`high`).
- Le cron tourne en UTC ou dans le fuseau `timezone`. L'intervalle minimal est de 5 minutes. Le début d'heure retarde les runs. Des jobs en file peuvent être abandonnés (`high` · [schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)).
- Sur un dépôt public, les crons se désactivent après 60 jours sans activité. La doc ne prévoit pas cette règle pour un dépôt privé (`high` · [disable-and-enable-workflows](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)).
- Free permet 20 jobs simultanés. Un job dure 6 h au plus (`high` · [limits](https://docs.github.com/en/actions/reference/limits)).
- Le lockfile est un fichier unique par dépôt : `.github/workflows/actions.lock`. Le plan §7.3 dit « chaque workflow a son actions.lock » : c'est inexact (`high` · [workflow-dependency-lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles)).
- `gh actions-lock` génère le fichier. `gh actions-lock --verify` le contrôle. On ne l'édite jamais à la main. `--accept-moved` ne sert jamais en automate (`high` · [lock-workflow-dependencies](https://docs.github.com/en/actions/how-tos/secure-your-work/lock-workflow-dependencies)).
- Versions du jour : extension v0.5.1 du 2026-11-19, action `verify/v0.5.1`, actions/checkout v7.0.1 (`high` · gh api releases).
- Le lockfile ne couvre ni les workflows réutilisables, ni les conteneurs, ni les actions locales en `./` (`high`).
- Les lockfiles sont disponibles pour tous depuis le 2026-10-28, forfait Free compris (`high` · [changelog](https://github.blog/changelog/2026-10-28-github-actions-workflow-lockfiles-are-generally-available)).
- Dès qu'une permission est déclarée, les autres passent à `none`. `permissions: {}` coupe tout (`high` · [permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)).
- Au niveau du job, `concurrency` accepte `needs`. `cancel-in-progress` vaut faux par défaut. Un groupe garde un seul run en attente (`high` · [concurrency](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency)).
- Une sortie de job qui semble contenir un secret est retirée (`high` · [jobs.outputs](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idoutputs)).
- `environment: { name: pay, deployment: false }` donne les secrets sans objet de déploiement (`high` · [control-deployments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments#using-environments-without-deployments)).
- oven-sh/setup-bun v2.2.0 ne vérifie aucune somme. Il active le cache par défaut (`high` · src/*.ts de l'action).
- La release bun-v1.4.2 publie le SHA-256 de chaque zip. `bun-linux-x64-baseline.zip` vaut `sha256:c678040f14fe0440eb839d37cbd0ce4c051a32da72806ac97de6a6aab6bf728f`. La release n'est pas immuable. La dernière est bun-v1.4.5 du 2026-11-19 (`high` · gh api releases).
- Le Dockerfile officiel de Bun vérifie `SHASUMS256.txt.asc` par GPG. Il contrôle ensuite le zip par `sha256sum -c`. Il prend x64-baseline sur amd64 (`high` · [Dockerfile](https://github.com/oven-sh/bun/blob/main/dockerhub/debian/Dockerfile) l.37-69).
- Ni `Bombu2026/baton` ni `Bombu2026/baton-studio` n'existent. Le dépôt local n'a ni commit ni remote (`high`).

### Faits contestés ou réfutés

- A15, réfuté. Le cadre des 30 jours glissants est faux, puisque le quota se remet à zéro le 1er. Novembre : 1 834 minutes, soit 11,0 USD, en dernière tentative. Avec les relances, qui sont facturées : 2 019 minutes, soit 12,1 USD. Décembre au 8 : 579 minutes, soit 3,47 USD. Seuls bombu, web et digi consomment. forma et perrimond n'ont que des runs Dependabot, gratuits. Le quota est serré, pas épuisé (`medium` · calcul sur 734 jobs).
- Prix de Pro, contesté. Un contrôle lit 4 USD par mois avec 3 000 minutes sur github.com/pricing (`medium`). L'autre le dit `unknown`.
- Contournement admin, affaibli. Sur un compte personnel, le propriétaire est le seul admin. Il peut de toute façon modifier l'environnement (`medium`).
- Contradiction avec une décision figée. `CLAUDE.md` dit « N'importe qui peut déclencher le paiement ». Or `workflow_dispatch` exige un accès en écriture (`high`). Il faut redire ce que « déclencher » veut dire.

### Recommandation retenue

- Le dépôt public `baton` porte verify, pay, watch et archive. Son environnement `pay` est limité à `main`. Le contournement admin y est désactivé. On pose `deployment: false`. On protège `main`. Les minutes sont gratuites.
- `baton-studio`, privé, garde un secret de dépôt pour la clé éditeur. C'est la seule option en Free. Sa CI reste minimale, sur ubuntu-slim.
- Tant que `baton` est privé, on n'y met aucun collaborateur. Il ne garde qu'une clé devnet sans valeur, en secret de dépôt. La clé résultat mainnet n'y entre jamais. On rend `baton` public dès l'alpha devnet. La vérification OtterSec l'exige aussi (§6).
- Un seul `actions.lock` par dépôt. On le vérifie sur chaque PR et sur chaque push vers `main`, car un développeur seul pousse souvent sans PR.
- `runs-on: ubuntu-24.04`, jamais `ubuntu-latest`.
- `permissions: {}` en tête, puis le minimum par job. `contents: write` pour `archive` seulement. `persist-credentials: false` sur checkout.
- Le job de signature porte `concurrency: pay-${{ needs.compute.outputs.day }}` avec `cancel-in-progress: false`.
- Les crons évitent la minute :00.
- Aucun `pull_request_target` dans un workflow qui touche un secret.
- Le job de signature relit l'état on-chain. Il valide chaque sortie du job de calcul.
- Pas de setup-bun. Un step `run:` télécharge `bun-linux-x64-baseline.zip` de la version figée. Il compare son SHA-256 épinglé dans le workflow. Puis il ajoute le binaire à `$GITHUB_PATH`. La vérification GPG du Dockerfile vient en plus.
- La clé résultat se stocke en chaîne base58.
- Règle des 60 jours : un workflow désactivé ne peut pas se surveiller lui-même. Un cron de `baton-studio` peut lire l'état `disabled_inactivity` par l'API workflows. Le dépôt privé n'a pas cette règle (déduit, `medium`).

### Inconnues

- Forfait lu par l'API : il faut le scope `user`.
- Effet des commits du GITHUB_TOKEN sur la règle des 60 jours.
- Politique « Require lockfile » et application du lockfile sur un dépôt privé Free.
- Retard réel des crons sur ce compte : c'est la mesure M9.
- Support AVX2 sous ubuntu-slim. D'où le zip baseline.

## 5. Token de test

### Faits confirmés

- Outils locaux : spl-token-cli 5.4.0 et solana-cli 3.0.13 (`high`).
- Le vrai mint, lu au slot 478 933 915, appartient à Token-2022. Il fait 364 octets et a 6 décimales. Ses autorités de mint et de gel sont nulles (`high` · RPC et `spl-token display`).
- Ses octets : base Mint de 0 à 82, zéros de 82 à 165, AccountType 1 à l'octet 165. Puis MetadataPointer (TLV 18) de 64 octets à 166 et TokenMetadata (TLV 19) de 126 octets à 234. Fin à 364 (`high`).
- MetadataPointer a une autorité nulle et pointe vers le mint lui-même. TokenMetadata a une autorité nulle. Name « baton », symbol « baton », uri `https://m.rapidlaunch.io/m/LRzt7gxgX` (`high`).
- La supply baisse avec les brûlages. Un test compare au dump figé, jamais à la supply vivante (`high` · `tests-svm/tests/mint_fixture.rs`).
- Le vrai mint n'existe pas sur devnet (`high`).
- `create-token --program-2022 --decimals 6 --enable-metadata <KEYPAIR>` crée le mint à l'adresse de la keypair. MetadataPointer y pointe vers le mint. Son autorité est l'autorité de mint. Sans `--enable-freeze`, il n'y a pas d'autorité de gel (`high` · [command.rs cli@v5.4.0](https://github.com/solana-program/token-2022/blob/cli@v5.4.0/clients/cli/src/command.rs#L375-L385)).
- `--program-2022` est obligatoire sur create-token. Les autres commandes lisent le programme dans l'owner du compte (`high` · [config.rs](https://github.com/solana-program/token-2022/blob/cli@v5.4.0/clients/cli/src/config.rs#L283-L306)).
- `create-token --mint-authority` prend une adresse. `initialize-metadata --mint-authority` et `mint --mint-authority` prennent une keypair. `authorize --authority` aussi (`high` · `--help` de spl-token 5.4.0).
- `initialize-metadata` exige la signature de l'autorité de mint. Il passe donc avant la révocation (`high` · [token_metadata processor](https://github.com/solana-program/token-2022/blob/program@v11.1.0/program/src/extension/token_metadata/processor.rs#L44-L80)).
- `spl-token mint` ne crée pas le compte destinataire (`high`).
- On révoque par `authorize <MINT> metadata --disable`, `metadata-pointer --disable` et `mint --disable` (`high` · command.rs l.1224-1246).
- Avec les mêmes name, symbol et uri, la copie ferait 364 octets. Les TLV viendraient dans l'ordre 18 puis 19 (`medium`, déduit du code).
- Une copie fidèle garde cinq traits (`high`) :
  - l'owner Token-2022 ;
  - 6 décimales ;
  - aucune extension qui change le transfert ;
  - quatre autorités nulles ;
  - une adresse sur la courbe.
- Rente devnet : 364 octets valent 1 266 900 lamports, 234 octets 932 150 (`high` · RPC).
- solana-test-validator 3.0.13 charge Token-2022 v8.0.0 par défaut. Son ATA (`e5e7aed1…`) diffère aussi de celui de mainnet (`6804554e…`) (`high` · [programs.rs 3.0.13](https://github.com/anza-xyz/agave/blob/v3.0.13/program-test/src/programs.rs#L23-L25)).
- Les comptes fournis priment sur les programmes embarqués. `--account` passe avant `--clone`, qui l'écrase pour une même adresse (`high` · [test-validator 3.0.13](https://github.com/anza-xyz/agave/blob/v3.0.13/test-validator/src/lib.rs#L887-L889)).
- Sur un ledger existant, plusieurs options sont ignorées sans message : `--clone`, `--account`, `--bpf-program`, `--clone-upgradeable-program` et `--upgradeable-program`. Il faut `--reset` (`high`).
- `solana account <ADDR> --output json` produit le format que lit `--account ADDRESS FILE` (`high`).
- `--upgradeable-program … none` grave `Some(Pubkey::default())` comme autorité, pas `None`. Ça ne change pas l'exécution (`medium`).
- Le fichier de LiteSVM 0.12 est la release program@v10.0.0 complétée de zéros. On hache l'ELF tronqué à sa taille déclarée (`medium`).

### Faits contestés ou réfutés

- M13, réfuté tel qu'écrit. Une keypair de mint devnet existe déjà : `~/.config/solana/baton-devnet/mint.json`, pubkey `8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ`. Elle date du 2026-12-08 à 10:00. `DEVNET.mint` la grave (`constants.rs` l.90). Le mint n'existe pas encore sur devnet (`high`).
- Le signataire par défaut est `~/.config/solana/id.json`. Il n'a que 0,00092 SOL sur devnet. create-token échouerait. `deployer.json` détient 5 SOL. Il faut passer `--fee-payer`, `--mint-authority`, `--update-authority`, `--authority` et `--owner` (`high`).
- `spl-token display --output json` n'a pas de champ `space`. La taille se lit par `solana account` (`medium`).
- M27, contesté. Une ATA créée au premier lancement local a un solde nul, car personne ne peut minter. Il faut écrire `amount` (octets 64 à 72) dans le JSON. L'autre voie est le mint modifié puis révoqué de M26 (`high`).
- M7 : `DEVNET.mint` n'est plus un placeholder. Après la gravure, il faut recalculer `pot_ata_address`. `tests/constants_derivation.rs` le prouve.

### Recommandation retenue

- Devnet : on réutilise `mint.json` et `deployer.json`. On ne crée pas de seconde clé. L'origine de ces clés reste à confirmer (§7.3).
- On compare la copie au vrai mint octet par octet avec `solana account --output json`. On masque les deux champs « mint » (TLV 18 et 19) et la supply.
- Validateur local : le vrai mint garde sa vraie adresse. On le charge par `--account` depuis un fixture commité. Token-2022 v11.1.0, l'ATA et MemoSq4 viennent de dumps mainnet figés et hachés. Toujours `--reset`. Jamais `--account` et `--clone` sur la même adresse.
- Une seule source pour le mint. LiteSVM lit un jsonParsed du slot 478 697 140. On génère le fixture du validateur depuis le même dump, ou on remplace les deux.
- Jetons en local : on écrit `amount` dans une ATA dumpée, ou on passe par M26.
- Les scripts lisent la rente au RPC.

### Inconnues

- Taille finale de 364 octets : déduite du code, pas observée.
- Name, symbol et uri de la copie devnet. Les mêmes donnent la fidélité à l'octet près. Un « baton » de plus se verrait alors sur les explorateurs devnet. À trancher.
- Signature de `pay` en local : la clé résultat mainnet est un placeholder sans clé privée. Il faut un State injecté ou un build de test.
- Comportement et CU de Token-2022 v11.1.0 dans un runtime local : non testés.

## 6. Déploiement

### Faits confirmés

- Loader-v4 est abandonné. Sa feature vaut `LoaderV4WasAbandoned11111111111111111111111` dans Agave 4.4.2. On reste sur loader-v3 (`high` · [feature-set 4.4.2](https://github.com/anza-xyz/agave/blob/v4.4.2/feature-set/src/lib.rs#L1021) · [commit c31906430](https://github.com/anza-xyz/agave/commit/c31906430)).
- Un premier déploiement exige la keypair du programme. Sans `--program-id`, la CLI prend `target/deploy/<lib>-keypair.json` (`high` · [cli/src/program.rs](https://github.com/anza-xyz/agave/blob/v3.0.13/cli/src/program.rs#L1265-L1284)).
- cargo-build-sbf crée ce fichier au hasard s'il manque. Il existe déjà : `programs/baton_pot/target/deploy/baton_pot-keypair.json` vaut `5AruMAyBiwnbwdDUaDUCoXXnaLXwWAH8Tek6G33JkEBf`. Ce n'est pas l'ID gravé (`high` · [post_processing.rs](https://github.com/anza-xyz/cargo-build-sbf/blob/cargo-build-sbf@v4.6.0/cargo-build-sbf/src/post_processing.rs#L162-L177) · `solana-keygen pubkey`).
- `solana program deploy` crée un buffer. Il envoie des Write d'environ 970 octets, puis une transaction finale (`high` · cli/src/program.rs l.2581-2727).
- Avec `--buffer`, la CLI ne réécrit que les morceaux qui diffèrent. L'autorité du buffer doit égaler l'autorité d'upgrade (`high` · cli/src/program.rs l.1335-1348 et 1545-1598).
- Sans `--buffer`, un échec affiche la phrase de 12 mots du buffer. On reprend avec `solana-keygen recover`. `solana program close <BUFFER>` rend les lamports (`high`).
- Le premier déploiement ne double pas la rente. Le loader vide le buffer vers le payeur, qui finance ensuite le ProgramData. Le pic vaut rente(45 + N) + rente(36) + frais (`high` · [bpf_loader](https://github.com/anza-xyz/agave/blob/v4.5.0-rc.1/programs/bpf_loader/src/lib.rs) l.339-372 et 501-629).
- Rente mainnet pour un ELF de 20 à 40 Kio, compte programme compris : 0,1058 à 0,2098 SOL, bloqués à vie. Devnet : 0,0536 à 0,1063 SOL (`high` · getMinimumBalanceForRentExemption).
- `deploy --final` envoie le gel dans une seconde transaction. Il empêche d'écrire la PDA OtterSec avant le gel (`high` · cli/src/program.rs l.1501-1513).
- Un programme gelé ne se met plus à jour, ne se ferme plus et ne s'étend plus. Sa rente reste bloquée (`high` · [deploying.mdx](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/programs/deploying.mdx)).
- Lecture du gel : `solana program show <ID> --output json` donne `"authority": "none"`. En brut, les octets 0 à 3 du ProgramData valent `03 00 00 00`. L'octet 12 vaut `00` (`high` · [cli_output.rs](https://github.com/anza-xyz/agave/blob/v3.0.13/cli-output/src/cli_output.rs#L2365-L2402)).
- SIMD-0431 impose une extension minimale de 10 240 octets. Il est actif sur les deux clusters. La CLI 3.0.13 échoue sous ce seuil. La 4.4.2 arrondit (`high`).
- SIMD-0433 n'est actif que sur devnet. Un Upgrade y redimensionne le ProgramData à la taille de l'ELF. La réserve de `--max-len` disparaît (`high`).
- Il faut attendre la confirmation du déploiement avant `init` (`medium` · bpf_loader l.552-555).
- Le faucet RPC de devnet est fermé. Les SOL viennent de faucet.solana.com (`high` · deploying.mdx).
- solana-verify 0.6.1 est sorti le 2026-12-03. Il exige Docker. On l'installe par `cargo install solana-verify --locked` (`high` · [v0.6.1](https://github.com/solana-foundation/solana-verifiable-build/releases/tag/v0.6.1)).
- solana-verify choisit son image par `[workspace.metadata.cli] solana = "x.y.z"`, ou par `--base-image`. La dernière image est v4.3.0 : cargo-build-sbf 4.3.0, v1.57, linux/amd64 (`high` · [README 0.6.1](https://github.com/solana-foundation/solana-verifiable-build/blob/v0.6.1/README.md) · [v4.3.0.Dockerfile](https://github.com/solana-foundation/solana-verifiable-build/blob/v0.6.1/docker/v4.3.0.Dockerfile)).
- L'image 4.3.0 compile en v0 par défaut. Il faut `--arch v3` au build et à `verify-from-repo`. L'argument est stocké dans la PDA, puis rejoué par OtterSec (`high` · [main.rs](https://github.com/solana-foundation/solana-verifiable-build/blob/v0.6.1/src/main.rs#L1163-L1166)).
- Docker 29.6.1 est installé. Son démon ne tourne pas. La machine est en arm64 : le build passera par émulation (`high`).
- `verify-from-repo` écrit une PDA `["otter_verify", signer, program_id]`. Puis on lance `remote submit-job`. verify.osec.io sert mainnet, verify-devnet.osec.io sert devnet (`high` · README 0.6.1). La page officielle dit encore « mainnet seulement » : elle est en retard (`medium`).
- Le programme otter-verify ne contrôle pas l'autorité. L'API compte un build comme vérifié si son signataire est l'autorité connue ou sur liste blanche (`medium` · [db.rs](https://github.com/otter-sec/solana-verified-programs-api/blob/master/src/db.rs#L449-L478)).
- La vérification distante clone le dépôt par git. Le commit vérifié doit être public (`high` · [build/mod.rs](https://github.com/otter-sec/solana-verified-programs-api/blob/master/src/build/mod.rs#L100-L110)).
- `solana-verify get-buffer-hash` contrôle un buffer avant le déploiement. Le hash ignore les zéros de fin (`high`).
- La PDA OtterSec fait environ 300 octets, soit environ 0,002 SOL (`medium`).
- solana-security-txt 1.1.3 est `no_std`, sans dépendance. Sa macro ne pose la section `.security.txt` que si `target_arch = "bpf"`. Les cibles SBF déclarent `sbf`. La chaîne reste donc dans `.rodata`, à l'offset 0x6de8 du binaire actuel. `find_and_parse` la retrouve par ses marqueurs (`medium` · [security-txt lib.rs](https://github.com/neodyme-labs/solana-security-txt/blob/master/security-txt/src/lib.rs#L19-L31)).
- Après le gel, le security.txt ne change plus. Il faut des contacts durables, sans `expiry` ni `default_env!` (`medium` · [README security-txt](https://github.com/neodyme-labs/solana-security-txt/blob/master/security-txt/README.md)).

### Faits contestés ou réfutés

- D2, corrigé. Sur mainnet, SIMD-0500 n'est pas « en attente ». Son compte est seulement préfinancé.
- D7, corrigé. cargo-build-sbf compile en v3 par défaut dès la 4.4.0, pas la 4.5.0 (`high` · build_sbf.rs 4.4.0 l.458).
- D18 corrige `research/plan/program.md` l.103 (« prévois le double ») et le plan §11 (« Buffer de déploiement : autant que la rente »).
- D37 dépasse en partie `research/plan/onchain.md`. L'API sait reconstruire l'autorité d'un programme gelé. Elle prend le payeur de la dernière transaction qui touche le ProgramData. Un tiers peut déplacer cette heuristique (`medium`, non testé). On garde donc l'ordre « vérifier, puis geler ».
- Prérequis « security_txt sous `cfg(target_os = "solana")` », réfuté. Il casse `cargo test --features devnet`, car `constants.rs` l.192 lit `crate::SECURITY_TXT`. program-metadata n'utilise aucun cfg (`high`).
- Prérequis « rendre le dépôt public », mal posé. Le plan l.65 met le contrat dans `baton`, qui est public. Il suffit d'y pousser le commit vérifié avant `verify-from-repo`.
- Étapes devnet « créer les clés », périmées. `program.json` (`BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo`) est gravé dans `constants.rs` l.87. `deployer.json` (`AwiNqyEHaAM6yPzT2stqxEia6UcF7ynfi4uWmumBCrWo`) détient 5 SOL. Les recréer casserait les constantes et les tests.
- Ordre mainnet, corrigé. On crée la clé du programme avant de graver l'ID. Puis on recalcule `pot_address`, `state_address`, `pot_ata_address` et leurs bumps. Puis on commite.
- Ledger comme autorité : chaque Write demande une confirmation, soit 22 à 43. On écrit le buffer avec une clé chaude. Puis `set-buffer-authority` le passe à l'autorité avant le déploiement.
- Rodage devnet : chaque upgrade demande un nouveau `verify-from-repo` et un nouveau `submit-job`.

### Recommandation retenue

On déploie le binaire de `solana-verify build`, jamais un build local. On n'utilise ni `--max-len` ni `deploy --final`. On contrôle le hash du buffer avant le déploiement. On fait vérifier le programme par OtterSec avant le gel. La même clé paie la vérification et le gel. L'ordre exact est au §7.5.

### Inconnues

- Taille réelle du binaire v3 final.
- Reproductibilité du build Docker émulé sur arm64 face à un build x86.
- Délais et quotas de verify-devnet.osec.io.
- Lecture du security.txt d'un ELF v3 par les explorateurs et par solana-verify.
- Frais prioritaires le jour du déploiement mainnet.
- Rente le jour J : SIMD-0437 peut encore la baisser. On relance `solana rent` ce jour-là.

## 7. Décisions pour le build

### 7.1 Cible SBPF par cluster

| Cluster | Déployable aujourd'hui | Cible retenue |
|---|---|---|
| devnet | v3 seul (SIMD-0500 actif) | SBPF v3 final |
| mainnet | v0 à v3 | SBPF v3 final, même toolchain que devnet |
| validateur local | selon les features | v3 final, validateur 4.x avec `--clone-feature-set` |
| LiteSVM | 0.12 : aucun v3 | v3 final, LiteSVM 0.13.1 ou plus |

Chaîne retenue :
- CLI Agave 4.4.2. Elle apporte cargo-build-sbf 4.5.0, v3 par défaut, platform-tools v1.57.
- `[package.metadata.solana] tools-version = "v1.57"` dans `programs/baton_pot/Cargo.toml`.
- Build déployable : solana-verify 0.6.1, image v4.3.0 (v1.57), avec `--arch v3`.
- Contrôle de chaque ELF : Machine 0xF7, Flags 0x3, rodata à 0, text à 0x100000000.
- Repli : platform-tools v1.51.1 par cargo-build-sbf 4.4 ou plus, validé sur devnet.
- Rust hôte 1.98.1 ou plus, pour LiteSVM 0.13.1 ou plus.

Corrections au plan : §0.2 passe de la CLI 4.1.2 à la 4.4.2. Le commentaire de `Cargo.toml` sur rustc 1.84.1 sera périmé.

### 7.2 SDK TypeScript

- Client écrit à la main, sans @solana/kit, pour `pay`, `rotate` et `init`. À confirmer par toi : il change `docs/plan.md` l.77 et l.89.
- Message legacy, base64 partout, MemoSq4 en dur, rente lue au RPC.
- Vecteurs générés en Rust. Test de courbe à la sémantique de Solana.
- Simulation de contrôle avant chaque envoi, avec le contrôle base58 du gagnant.
- Runtime Bun, installé par un step au SHA-256 épinglé.
- Repli : Kit 8.6.0, sous-ensemble minimal, avec les gardes du §3.

### 7.3 Parade GitHub pour le dépôt privé

- Le workflow `pay` ne vit jamais dans un dépôt privé Free. Il vit dans `baton`, public, avec l'environnement `pay` limité à `main`.
- `baton-studio` reste privé. Il ne porte que la clé éditeur, en secret de dépôt.
- Tant que `baton` est privé : aucun collaborateur, une seule clé devnet sans valeur, jamais une clé mainnet. On le rend public dès l'alpha devnet.
- Un `actions.lock` par dépôt, vérifié sur PR et sur push. `ubuntu-24.04` figé. `permissions: {}` en tête.
- Un cron de `baton-studio` surveille la désactivation des crons de `baton`.
- À trancher par toi :
  - le sens de « n'importe qui peut déclencher le paiement », puisque `workflow_dispatch` exige l'écriture ;
  - l'origine des cinq clés de `~/.config/solana/baton-devnet/`, créées le 2026-12-08 entre 09:50 et 10:00 alors que le plan §15 dit qu'aucune clé n'existe. Elles relèvent de la porte P6.

### 7.4 Commandes du token de test

Devnet. Elles envoient des transactions : elles attendent ton accord. Elles réutilisent les clés existantes. La syntaxe vient du `--help` de spl-token 5.4.0.

```bash
D=~/.config/solana/baton-devnet
MINT=8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ
PAYER=$(solana-keygen pubkey "$D/deployer.json")   # AwiNqyEH…, 5 SOL

# 1. Mint Token-2022, 6 décimales, MetadataPointer vers lui-même
spl-token create-token --program-2022 --decimals 6 --enable-metadata \
  --mint-authority "$PAYER" --fee-payer "$D/deployer.json" "$D/mint.json" -u devnet
# 2. Métadonnées du vrai mint (choix du texte à trancher, §5)
spl-token initialize-metadata "$MINT" baton baton https://m.rapidlaunch.io/m/LRzt7gxgX \
  --program-2022 --mint-authority "$D/deployer.json" --update-authority "$PAYER" \
  --fee-payer "$D/deployer.json" -u devnet
# 3. ATA du payeur, puis 1e9 jetons, soit 1e15 unités
spl-token create-account "$MINT" --owner "$PAYER" --fee-payer "$D/deployer.json" -u devnet
spl-token mint "$MINT" 1000000000 --mint-authority "$D/deployer.json" \
  --fee-payer "$D/deployer.json" -u devnet
# 4. Révocations, dans cet ordre
spl-token authorize "$MINT" metadata --disable --authority "$D/deployer.json" --fee-payer "$D/deployer.json" -u devnet
spl-token authorize "$MINT" metadata-pointer --disable --authority "$D/deployer.json" --fee-payer "$D/deployer.json" -u devnet
spl-token authorize "$MINT" mint --disable --authority "$D/deployer.json" --fee-payer "$D/deployer.json" -u devnet
# 5. Contrôle : 364 octets, autorités nulles, 6 décimales
solana account "$MINT" -u devnet --output json
spl-token display "$MINT" -u devnet --output json
```

Ensuite : comparaison octet par octet avec le vrai mint, champs « mint » et supply masqués. `cargo test --features devnet` doit rester vert, `tests/constants_derivation.rs` compris.

Validateur local, avec un validateur 4.x. Les dumps écrivent des fichiers : ils attendent ton accord.

```bash
solana account Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump -um --output json -o tests/fixtures/baton-mint.json
solana program dump TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb tests/fixtures/token-2022.so -um
solana program dump ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL tests/fixtures/ata.so -um
solana program dump MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr tests/fixtures/memo.so -um
# SHA-256 de l'ELF Token-2022 tronqué à 611 056 octets : 3dde54d2…cb954

solana-test-validator --reset \
  --account Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump tests/fixtures/baton-mint.json \
  --upgradeable-program TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb tests/fixtures/token-2022.so none \
  --bpf-program ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL tests/fixtures/ata.so \
  --bpf-program MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr tests/fixtures/memo.so \
  --clone-feature-set --url mainnet-beta
```

Le fixture du mint doit venir du même dump que celui de LiteSVM. Les soldes de test s'écrivent dans des ATA dumpées, octets 64 à 72.

### 7.5 Ordre des commandes de déploiement

Prérequis, chacun avec ton accord :
1. Installer la CLI Agave 4.4.2.
2. `cargo install solana-verify --version 0.6.1 --locked`.
3. Démarrer le démon Docker.
4. Monter le Rust hôte en 1.98.1 ou plus.
5. Dans `programs/baton_pot/Cargo.toml` : `[package.metadata.solana] tools-version = "v1.57"` et `[workspace.metadata.cli] solana = "4.3.0"`. La seconde table fait de ce manifeste une racine de workspace (déduit, à contrôler au premier build).
6. Garder `security_txt!` sans cfg. Remplir les contacts mainnet. Pas d'`expiry`, pas de `default_env!`.
7. Ni `--max-len` ni `deploy --final`.

Devnet (porte P7) :
1. Confirmer les cinq clés de `~/.config/solana/baton-devnet/` (porte P6). On ne recrée rien.
2. Créer le token de test (§7.4).
3. Pousser le commit sur `baton`, public.
4. `cd programs/baton_pot && solana-verify build --library-name baton_pot --arch v3 -- --features devnet`
5. `llvm-readelf -h -l target/deploy/baton_pot.so`, puis `solana-verify get-executable-hash target/deploy/baton_pot.so`. Puis `grep -c "BEGIN SECURITY.TXT" target/deploy/baton_pot.so`. Puis `solana rent <45 + taille> -u devnet` et `solana rent 36 -u devnet`.
6. (tx) `solana program write-buffer target/deploy/baton_pot.so --buffer-authority "$D/deployer.json" -k "$D/deployer.json" -u devnet --max-sign-attempts 50`. En cas d'échec, noter la phrase de 12 mots.
7. `solana-verify get-buffer-hash -u devnet <BUFFER>`. Le hash doit égaler celui de l'étape 5.
8. (tx) `solana program deploy --buffer <BUFFER> --program-id "$D/program.json" --upgrade-authority "$D/deployer.json" -k "$D/deployer.json" -u devnet`. Jamais sans `--program-id` : le fichier de `target/deploy/` vaut `5AruMAyB…`.
9. `solana program show BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo -u devnet`, puis `solana-verify get-program-hash -u devnet BiQHRvzP…`. Attendre la confirmation.
10. (tx) `solana-verify verify-from-repo -u devnet --program-id BiQHRvzP… https://github.com/Bombu2026/baton --commit-hash <SHA> --mount-path programs/baton_pot --library-name baton_pot --arch v3 -k "$D/deployer.json" -- --features devnet`. Répondre oui pour écrire la PDA.
11. `solana-verify remote submit-job -u devnet --program-id BiQHRvzP… --uploader AwiNqyEH…`, puis `solana-verify remote get-job --job-id <JOB>`.
12. Puis `init`, dotation de `Pot` et ATA par le client (phase 7).
13. Rodage : chaque upgrade refait les étapes 4 à 11.
14. Répétition du gel sur un second programme, avec une clé de programme en plus (accord). On refait 4 à 11 sur ID2. Puis (tx) `solana program set-upgrade-authority <ID2> --final --upgrade-authority "$D/deployer.json" -k "$D/deployer.json" -u devnet`. Enfin `solana program show <ID2> -u devnet --output json` doit donner `"authority": "none"`.
15. `solana program show --buffers -u devnet`. S'il en reste, (tx) `solana program close --buffers -u devnet`.

Mainnet (portes P9 et P10) :
1. (P9) Créer la clé du programme, la clé résultat, la clé froide et l'autorité temporaire. Graver leurs adresses dans `MAINNET`. Recalculer `pot_address`, `state_address`, `pot_ata_address` et leurs bumps. `cargo test` doit passer. Commit, tag, push sur `baton`.
2. Vérifier que le hash du programdata Token-2022 vaut toujours `3dde54d2…`. Sinon, on retourne aux tests.
3. `solana-verify build --library-name baton_pot --arch v3 -- --features mainnet`. Un second build indépendant donne le même hash, par exemple sur un runner x86.
4. `llvm-readelf`, `get-executable-hash`, puis `solana rent … -um`. Alimenter l'autorité avec la rente plus 0,01 SOL environ.
5. (tx) `solana program write-buffer target/deploy/baton_pot.so -um --with-compute-unit-price <µlamports> --max-sign-attempts 50`, avec une clé chaude. Si l'autorité est un Ledger : `solana program set-buffer-authority <BUFFER> --new-buffer-authority <AUTH> -um`.
6. `solana-verify get-buffer-hash -um <BUFFER>`. Le hash doit égaler celui de l'étape 3.
7. (P10, tx) `solana program deploy --buffer <BUFFER> --program-id <program.json> --upgrade-authority <AUTH> -k <AUTH> -um`.
8. `solana program show <ID> -um`, puis `solana-verify get-program-hash -um <ID>`.
9. (tx) `solana-verify verify-from-repo -um --program-id <ID> https://github.com/Bombu2026/baton --commit-hash <SHA> --mount-path programs/baton_pot --library-name baton_pot --arch v3 -k <AUTH> -- --features mainnet`. Écrire la PDA.
10. `solana-verify remote submit-job -um --program-id <ID> --uploader <AUTH>`. Attendre `is_verified: true` sur `https://verify.osec.io/status/<ID>`.
11. (P10, irréversible) `solana program set-upgrade-authority <ID> --final --upgrade-authority <AUTH> -k <AUTH> -um`.
12. `solana program show <ID> -um --output json` doit donner `"authority": "none"`. En brut, octets 0 à 3 du ProgramData à `03 00 00 00`, octet 12 à `00`.
13. Revérifier le statut OtterSec. `solana program show --buffers -um` doit revenir vide.
14. Seulement ensuite : `init`, dotation de `Pot`, ATA de la cagnotte, publication de l'adresse.

Budget mainnet, mesuré le 2026-12-08 : 0,106 à 0,210 SOL bloqués à vie. La PDA OtterSec coûte environ 0,002 SOL. Les frais restent sous 0,001 SOL hors priorité. Le premier déploiement ne demande pas de double rente.

### 7.6 Corrections à reporter dans le plan

- §0.2 : CLI 4.4.2, Rust hôte 1.98.1 ou plus, LiteSVM 0.13.1 ou plus.
- §7.3 : un seul `actions.lock` par dépôt, vérifié sur PR et sur push.
- §11 : ATA des gagnants à 0,553 SOL par an au plus. Le buffer ne double pas la rente.
- §15 : cinq clés devnet existent.
- l.77 et l.89 : client écrit à la main, si tu le confirmes.
- `research/plan/program.md` l.103 : pas de double rente au premier déploiement.
