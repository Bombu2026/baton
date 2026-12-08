# Check-list Solana du contrat de cagnotte

Statut au 2026-12-08 au soir. Contrat `programs/baton_pot`, étage 1. Le programme tourne sur devnet, sur le binaire du build Docker vérifiable. Rien n'est déployé sur mainnet.

Une case cochée renvoie à un test qui passe ou à une ligne de code. Une case vide donne sa raison. Les numéros de ligne visent `programs/baton_pot/src/`. Les tests LiteSVM tournent contre le binaire devnet. Ils tournent aussi contre un binaire v3 sans feature, aux constantes du mainnet.

## Ce qui tourne aujourd'hui

- `cargo test` dans `programs/baton_pot` : 163 tests natifs passent, en build par défaut comme avec `--features devnet`. 11 d'entre eux testent `build.sh` et `check-artifact.sh` (`tests/build_scripts.rs`).
- `./build.sh devnet` fait deux builds propres. Ils donnent le même binaire de 26 160 octets, de SHA-256 `3ec98bc87c83aaf342e6d940837c4d8aa29f9753354d0a83d0c77d501cd121eb`. La chaîne est cargo-build-sbf 4.5.0 avec platform-tools v1.57. Le binaire compile avec rustc 1.95.0-dev.
- `./build.sh mainnet` refuse de compiler tant que les clés mainnet sont des substitutions. C'est voulu.
- `tests-svm` tourne sous LiteSVM 0.18.3 et Rust 1.98.1. 79 tests passent sur le binaire devnet avec `--features devnet`. Les 79 passent aussi sur un binaire v3 sans feature.
- LiteSVM tourne avec ses features mainnet. SIMD-0500 n'y est pas activé, sinon LiteSVM refuserait le Token-2022 v0. Le validateur local de `scripts/local/` active SBPF v3 et SIMD-0500, comme devnet.
- La répétition locale passe ses 10 scénarios sur un validateur 4.4.2 (`scripts/local/rehearse.ts`).
- La couverture n'est pas mesurée : `cargo llvm-cov` n'est pas installé.
- clippy `-D warnings` passe sur le crate du contrat. Il manque dans la toolchain 1.98.1 de `tests-svm`.

Pour tout relancer :

```bash
cd programs/baton_pot
cargo test && cargo test --features devnet           # 163 tests natifs, deux fois
PROPTEST_CASES=200000 cargo test --release --test native_sequences   # longue session
./build.sh devnet                                    # deux builds, ELF contrôlé, SHA-256
cd tests-svm
BATON_POT_SO=$PWD/../target/sbf/devnet/baton_pot.so cargo test --locked --features devnet   # 79 tests
BATON_POT_SO=$PWD/../target/sbf/devnet/baton_pot.so cargo test --locked --features devnet \
  --test measures -- --nocapture --test-threads=1    # taille et CU
```

`build.sh` n'accepte que `devnet` ou `mainnet`. L'ancienne commande `./build.sh test-v2 devnet-v3` ne marche plus (POT-03). Le runtime mainnet se teste sur un binaire sans feature, construit hors de `target/deploy` :

```bash
cargo build-sbf --arch v3 --sbf-out-dir <DOSSIER> -- --locked
cd tests-svm && BATON_POT_SO=<DOSSIER>/baton_pot.so cargo test --locked
```

La vérification finale l'a fait dans un dossier jetable. Cette commande exacte n'a pas été relancée. cargo-build-sbf écrit aussi une keypair jetable dans ce dossier : efface-la sans la lire.

Un `cargo test` nu dans `tests-svm` charge `target/deploy/baton_pot.so` avec les constantes mainnet. Après `build.sh devnet`, ce fichier est le binaire devnet : 19 tests échouent. Passe toujours `BATON_POT_SO`.

## Comptes et adresses

- [x] Le mint, Token-2022 et Memo sont gravés. Preuve : `mainnet_mint_is_the_baton_token_2022_mint` et `program_ids_are_the_official_ones_on_every_cluster` dans `tests/constants_derivation.rs`. `tests-svm/tests/constants.rs` refait le calcul par les interfaces SPL.
- [x] `Pot` et `State` sont les PDA canoniques de leurs seeds, sur les deux clusters. Leur bump est gravé. Preuve : `pot_is_the_canonical_pda_of_its_seed_in_each_cluster`, `state_is_the_canonical_pda_of_its_seed_in_each_cluster` et `derived_addresses_are_off_curve`.
- [x] L'adresse de l'ATA de la cagnotte est gravée. C'est l'ATA Token-2022 de `Pot`. Preuve : `pot_token_account_is_the_token_2022_ata_of_pot_in_each_cluster` et `devnet_derived_addresses_match_the_spl_derivation`.
- [ ] La garde de compilation ne lie pas `POT_ADDRESS`, `POT_BUMP`, `STATE_*` et `POT_ATA_ADDRESS` à l'ID du programme (POT-01). Une constante dérivée fausse compilerait en `mainnet`. Elle gèlerait la cagnotte. Seuls les tests de `constants_derivation.rs` l'attrapent. Parade : `build.sh` lance ces tests avant tout build. `cargo test` vert avant tout build (`docs/runbook.md` §3.2).
- [x] `pay` compare six comptes à des constantes. Il compare le signataire à la clé lue dans `State`. Preuve : `processor/pay.rs:61` et `processor/state_account.rs:13`. Test `every_fixed_account_of_every_instruction_rejects_an_impostor`.
- [x] Un faux mint, le Token classique ou un autre programme Memo sont refusés. Preuve : `pay_rejects_a_fake_mint`, `pay_rejects_the_classic_token_program` et `pay_rejects_another_memo_program`.
- [x] `pay` vérifie le propriétaire de `State`, du mint et de l'ATA. Il relit aussi le mint et le détenteur inscrits dans l'ATA. Preuve : `state_account.rs:13`, `pay.rs:88` et `pay.rs:122-132`. Test `pay_rejects_a_pot_account_with_wrong_owner_program_or_fields`.
- [x] Le compte désigné est un compte Token-2022 du mint. Preuve : `pay.rs:104-120`. Test `pay_rejects_a_destination_that_is_not_a_token_account_of_the_mint`.
- [x] Une copie du programme à une autre adresse refuse de tourner. Preuve : `processor/mod.rs:26`. Test `every_instruction_refuses_to_run_under_another_program_id`.
- [x] Chaque instruction exige son nombre exact de comptes. Preuve : `pay.rs:38`, `init.rs:19`, `rotate.rs:15` et `lib.rs:17`. Test `every_instruction_requires_its_exact_account_count`, de 0 à 12 comptes.
- [x] Un compte passé deux fois est refusé. Chaque paire de positions est testée. Preuve : `pay_rejects_every_account_passed_twice`, `init_rejects_every_account_passed_twice` et `rotate_rejects_every_account_passed_twice`.
- [x] Le contrat ne lit aucun compte restant. Preuve : `lib.rs:17`.
- [x] La cagnotte ne peut pas se payer elle-même. Tout compte détenu par `Pot` est refusé (E6). Preuve : `pay.rs:105` et `pay.rs:116`. Tests `pay_rejects_the_pot_as_destination` et `pay_rejects_any_other_token_account_held_by_the_pot`.
- [x] Les adresses fixes sont toutes distinctes. Le devnet ne partage aucune clé avec le mainnet. Preuve : `fixed_addresses_are_distinct_in_each_cluster` et `devnet_shares_no_engraved_key_with_mainnet`.
- [ ] Le contrat ne vérifie pas que le gagnant est sur la courbe. L'architecture (§4) confie ce contrôle au vérificateur. Le client le refait : test « invalid winner: bad base58 or off-curve » de `scripts/chain/test/pay.test.ts`. Le client refuse aussi un mint, un programme ou un compte qui porte des données (CHAIN-02, corrigé côté client). Tests « … at the winner's address is refused before any signature, in plan mode too » et « the cluster's own mint pasted as a wallet is refused ». Le contrat seul laisserait passer.
- [x] Seul le runtime contrôle que l'ATA et le compte désigné sont inscriptibles, au moment de la CPI. Preuve LiteSVM : `read_only_pot_account_or_destination_fails_in_the_runtime`.
- [x] Token-2022, l'ATA et MemoSq4 ont la même adresse et le même ELF sur devnet et sur mainnet. Lecture RPC du 2026-12-08 (`research/plan/launch.md` §2). Les dumps figés le reprennent : `token_2022_hash_is_the_one_research_measured_on_both_clusters` et `dumped_programs_hash_to_the_expected_elves` dans `tests-svm/tests/fixtures.rs`.

## Signatures

- [x] Seule la clé résultat courante déclenche `pay`. Elle est lue dans `State`, jamais dans une constante. Preuve : `pay.rs:94-102`. Tests `pay_rejects_another_signer`, `pay_rejects_result_key_without_signature` et `pay_follows_the_key_stored_in_state_not_the_initial_constant`.
- [x] Après `rotate`, l'ancienne clé échoue. La nouvelle paie. Preuve : `after_rotation_the_old_key_fails_and_the_new_key_pays`. Le test LiteSVM `inv02_after_rotation_the_old_key_fails_and_the_new_key_pays` le confirme. Le scénario f de la répétition locale aussi : l'ancienne clé reçoit `NotResultKey (2)`.
- [x] Aucune instruction ne demande la signature du gagnant. Preuve : test `pay_does_not_need_the_winner_signature`. Le test LiteSVM `inv11_winner_never_signs` le confirme.
- [x] `init` ne demande que la signature de celui qui paie la rente. Preuve : `init.rs:28`. Test `init_requires_a_signing_payer`.
- [x] Le build `mainnet` refuse de compiler avec une valeur de substitution. Preuve : `constants.rs:181` et `constants.rs:191`. `./build.sh mainnet` échoue avec un message clair. La même garde couvre `devnet` (`constants.rs:186`). Les deux features ensemble échouent (`constants.rs:171`).
- [x] Les clés publiques du devnet sont gravées : programme, clé résultat initiale, clé froide et mint de test. Preuve : `devnet_cluster_holds_the_published_devnet_keys`. Leurs keypairs restent hors du dépôt.
- [ ] Les vraies clés du mainnet manquent : clé résultat, clé froide et adresse du programme. Leur création attend la porte P9.

## Clé froide (`rotate`, invariant 12)

- [x] Seule la clé froide signe `rotate`. Preuve : `rotate.rs:18-23`. Tests `rotate_rejects_any_other_signer` et `rotate_requires_the_cold_key_signature`.
- [x] La clé froide ne peut pas payer. Preuve : test `pay_rejects_the_cold_key`. Le build refuse une clé froide égale à la clé résultat initiale. Il refuse aussi une clé nulle (`constants.rs:174`).
- [x] `rotate` refuse la clé nulle, la clé froide et la clé courante. Le retour à une ancienne clé reste permis. Preuve : `logic.rs:58`. Tests `rotate_rejects_the_null_key`, `rotate_refuses_to_make_the_cold_key_a_result_key`, `rotate_rejects_an_unchanged_key` et `rotate_can_return_to_a_former_key`.
- [x] `rotate` ne change que les octets 9 à 40 de `State`. Aucun solde ne bouge. Preuve : `rotate_touches_only_the_result_key_bytes_and_no_balance`. Le test LiteSVM `inv12_rotate_moves_no_balance_and_only_the_key_bytes` le confirme.
- [x] `rotate` refuse les données tronquées ou en trop. Il refuse un compte manquant ou en trop. Il refuse un `State` substitué, corrompu, en lecture seule ou absent. Preuve : `rotate_rejects_truncated_or_extra_data`, `rotate_rejects_missing_or_extra_accounts`, `rotate_rejects_a_substituted_or_corrupt_state`, `rotate_rejects_a_read_only_state` et `rotate_before_init_is_rejected`.
- [x] La nouvelle clé résultat co-signe `rotate`. La clé des données doit égaler ce compte. Preuve : `rotate.rs:27-32`. Tests `rotate_requires_the_new_result_key_signature`, `rotate_rejects_a_key_that_differs_from_the_co_signer` et `rotate_ignores_a_co_signer_whose_key_is_not_in_the_data`.
- [ ] Un `rotate` pré-signé avec un nonce durable reste valide après une rotation plus récente (POT-02). Le contrat ne lie pas `rotate` à la clé courante. Parade de procédure : jamais de nonce durable (`docs/runbook.md` §2.9). Les scripts ne prennent qu'un blockhash récent.

## Initialisation

- [x] `init` ne prend aucun paramètre. Preuve : `instruction::tests::rejects_init_with_any_parameter` et le test LiteSVM `inv09_init_rejects_any_parameter`.
- [x] Une seconde initialisation échoue. Preuve : `init.rs:31`. Tests `init_rejects_a_second_initialization`, `invariants_hold_after_any_sequence` et `inv09_second_init_fails_and_keeps_the_last_paid_day`.
- [x] `State` démarre au jour 0 avec la clé résultat initiale. Le jour 0 tombe en 1970 : il n'est jamais payable. Preuve : `init_starts_at_day_zero_with_the_engraved_result_key` et `logic::tests::day_zero_is_never_payable_since_state_starts_at_zero`.
- [x] La rente vient de `Rent::get()`. Preuve : `processor/mod.rs:31`.
- [ ] `Rent::try_minimum_balance` compile du flottant logiciel dans le binaire SBF (RUST-SBF-02). `launch.md` §1 disait le contraire. `init` passe quand même, en 1 561 CU (`init_compute_units`). Gravité faible.
- [x] Des lamports envoyés à l'adresse de `State` ne bloquent pas `init`. Le code passe alors par Transfer, Allocate et Assign (`init.rs:75-91`). Preuve LiteSVM : `inv09_lamports_sent_to_the_state_address_do_not_block_init`.

## Horloge et fenêtres

- [x] Le contrat lit `Clock::get()`. Il ne compte jamais en slots. Preuve : `processor/mod.rs:35`.
- [x] La fenêtre de J va de C(J) + 2 h à C(J) + 26 h, à la seconde près. Preuve : `payable_exactly_at_window_open`, `rejected_one_second_before_window_open`, `payable_one_second_before_window_end` et `rejected_exactly_at_window_end`. La proptest `matches_i128_model_around_both_window_edges` couvre les deux bords.
- [x] Un jour futur est refusé. Preuve : `future_day_is_too_early`, `pay_rejects_a_future_day` et le test LiteSVM `inv04_future_day_is_rejected`.
- [x] Les fenêtres ne se chevauchent pas. Une seule est ouverte à chaque seconde. Preuve : proptests `windows_never_overlap` et `exactly_one_day_is_payable_once_windows_start`.
- [x] Un jour paie au plus une fois. Les jours payés croissent strictement. Preuve : `pay_rejects_the_same_day_twice`, `pay_rejects_a_day_before_the_last_paid_one`, la proptest `accepted_days_strictly_increase_and_never_repeat` et `invariants_hold_after_any_sequence`. Sur le validateur local, le second `pay` du même jour échoue en `DayAlreadyPaid (12)` (scénario e2).
- [x] Chaque jour a une sortie datée. Après C + 26 h, la cagnotte reste au jour suivant. Preuve : `pay_rejects_once_the_window_has_closed` et le test LiteSVM `inv05_rejected_at_window_end_and_the_pot_rolls_over`. Sur le validateur local, J−2 échoue en `TooLate (15)` (scénario a).
- [ ] La marge de 2 h couvre la dérive de l'horloge. Personne ne l'a mesurée sur mainnet (`research/plan/onchain.md`, « À tester », point 4).

## Arithmétique

- [x] Les calculs de date passent par `checked_*`. Preuve : `logic.rs:24-31`.
- [x] Aucune entrée ne fait paniquer la logique. Preuve : proptest `matches_i128_model_on_any_input`, 20 000 cas sur tout `u64` et tout `i64`.
- [x] Le profil release garde `overflow-checks = true`. Preuve : `programs/baton_pot/Cargo.toml:41`.

## Jetons

- [x] Seul un `transfer_checked` de Token-2022 sort des jetons. Il porte 6 décimales et `Pot` le signe. Preuve : `pay.rs:143-169`.
- [x] Le montant est tout le solde lu au moment du paiement. `pay` renvoie ce montant. Preuve : `pay.rs:49` puis `pay.rs:57`. Tests `pay_sends_exactly_the_balance_read_at_payment_time` et `invariants_hold_after_any_sequence`.
- [x] Les dons arrivés dans la fenêtre partent aussi. Preuve LiteSVM : `inv06_pays_the_whole_balance_including_donations_made_in_the_window`. Sur le validateur local, un don tardif part avec le reste : 1 234 500 000 unités (scénario c).
- [x] Une cagnotte vide est refusée. Le jour reste alors payable. Aucun compte ne change (E6). Preuve : `pay.rs:50`. Tests `pay_refuses_an_empty_pot_and_keeps_the_day_open` et `inv06_empty_pot_is_refused_and_the_day_stays_payable`.
- [x] Aucune instruction n'écrit dans l'ATA ni dans `Pot`. Seul `State` change, quelle que soit la séquence. Preuve : `check_only_state_may_change` dans `invariants_hold_after_any_sequence`. `pay` n'appelle que Memo et `transfer_checked` (`pay.rs:134-169`). `init` n'agit que sur `State` (`init.rs:52-92`). `rotate` ne fait aucune CPI.
- [x] Les invariants 1, 2, 3, 6, 8 et 12 tiennent après toute séquence aléatoire. Une séquence mêle des dons et des sauts d'horloge. Elle mêle aussi des paiements, des rotations et des seconds `init`. Le harnais natif modélise Token-2022. Preuve : `invariants_hold_after_any_sequence`, 1 000 séquences de 1 à 79 pas par défaut. `random_sequences_reach_payments_and_rotations` vérifie que les séquences atteignent des paiements et des rotations réussis.
- [x] Les mêmes séquences tournent sous LiteSVM avec le vrai Token-2022. Preuve : `invariants_hold_under_litesvm`, 32 séquences de 1 à 29 pas par défaut. `PROPTEST_CASES=5000` lance une longue session.
- [ ] La nuit entière de proptest demandée par le plan n'a pas tourné.
- [x] L'ATA et le SOL de `Pot` survivent à une longue séquence sous LiteSVM. Preuve : `inv08_pot_account_and_pot_sol_survive_a_full_sequence`, `inv08_pot_sol_stays_even_when_pot_is_passed_writable` et `invariants_hold_under_litesvm`.
- [x] Le mint n'a ni autorité de mint ni autorité de gel. Il n'a aucune extension qui taxe ou bloque un transfert. Preuve : `mint_has_no_extension_that_could_block_or_tax_a_transfer` dans `tests-svm/tests/mint_fixture.rs`. Le mint y vient du dump du 2026-12-08 (`tests-svm/fixtures/baton-mint.json`). Preuves : `rebuilt_mint_is_byte_identical_to_the_mainnet_dump` et `mint_fixture_is_the_real_baton_mint`.
- [x] Le vrai Token-2022 refuse aussi un faux mint, le Token classique et une autre source. Preuve LiteSVM : `inv01_fake_mint_is_rejected`, `inv01_classic_token_program_is_rejected` et `inv01_another_source_account_is_rejected_even_if_pot_owns_it`.
- [x] Le mint devnet est le vrai mint déplacé à son adresse. Son pointeur et ses métadonnées le désignent. Ses autorités sont révoquées. Preuve : `devnet_mint_is_the_real_mint_pointing_to_its_own_address`. Sur le validateur local, la copie créée par `spl-token` égale le dump sur 364 octets : `{"equal":true,"size":364,"diffs":[]}`.
- [x] Le mint de test existe sur devnet depuis le 2026-12-08. La cagnotte devnet en a reçu 250 000 et en a payé un jour (`docs/runbook.md` §2.13).

## Mémo

- [x] Le mémo part juste avant le transfert. Preuve : `pay.rs:56-57`.
- [x] Le mémo fait de 1 à 256 octets. Preuve : `memo_is_capped_at_256_bytes`, `accepts_memo_at_max_length_and_rejects_one_more` et `rejects_pay_without_memo`.
- [x] L'ordre des CPI est lu dans la trace des instructions internes. Preuve LiteSVM : `inv07_memo_cpi_comes_right_before_the_transfer_cpi`.
- [x] Une ATA avec `MemoTransfer` reçoit bien son paiement. Preuve LiteSVM : `inv07_destination_requiring_memos_receives_the_payment`.
- [x] Un mémo hors UTF-8 annule tout le paiement. Le programme Memo fait ce contrôle. Preuve LiteSVM : `inv07_invalid_utf8_memo_reverts_everything`.
- [x] Le mémo de l'automate arrive on-chain tel qu'attendu. Sur le validateur local, il fait 143 octets (scénario c).

## Interface

- [x] `programs/baton_pot/abi.json` décrit les deux clusters, les graines, les discriminants et le format des données. Il donne l'ordre et le rôle des comptes, le layout de `State` et les codes d'erreur. Preuve : `abi_json_matches_the_rust_code`. Les tests `pay_table_matches_the_processor`, `rotate_table_matches_the_processor` et `init_table_matches_the_processor` lient ses tables au comportement des processeurs.
- [x] La liste des erreurs ne peut pas oublier une variante. Preuve : la macro `pot_errors!` de `error.rs` et le test `all_lists_every_code_once_in_order`.

## Build et déploiement

- [x] Le binaire est un SBPF v3 final. Machine EM_BPF (0xF7), Flags 0x3, rodata en lecture à 0 et bytecode exécutable à 0x100000000. Preuve : `binary_targets_em_bpf_not_the_primitive_em_sbf`, `binary_declares_sbpf_v3` et `binary_maps_rodata_at_zero_and_bytecode_at_four_gib` dans `tests-svm/tests/elf.rs`. `build.sh` refait ce contrôle avec `llvm-readelf`.
- [x] Deux builds propres donnent le même SHA-256. Preuve : `build.sh` compare les deux et s'arrête sur un écart.
- [x] `build.sh` refuse tout autre cargo-build-sbf que la 4.5.0. Preuve : `build_sh_refuses_a_cargo_build_sbf_other_than_the_pinned_one`, `build_sh_refuses_when_cargo_build_sbf_is_missing` et `build_sh_accepts_the_pinned_version_despite_the_cli_warning`.
- [x] Le binaire déployé doit égaler le binaire testé (RUST-SBF-01). `check-artifact.sh` compare les fichiers entiers par `cmp`, zéros de fin compris. Puis il lance `tests-svm` sur l'artefact lui-même. Preuve : `check_artifact_stops_when_the_artifact_is_not_the_tested_binary`, `check_artifact_compares_whole_files_trailing_zeros_included`, `check_artifact_runs_tests_svm_on_the_devnet_artifact_itself` et `check_artifact_runs_tests_svm_without_feature_for_mainnet`.
- [ ] Le build vérifiable vient de Docker en linux/amd64. Depuis le 2026-12-08, c'est le binaire de référence pour déployer. Le programme devnet tourne dessus : hash exécutable `3799f167…`. Ce journal ne dit pas si `check-artifact.sh` l'a comparé au binaire de `tests-svm`. Lance `tests-svm` sur cet artefact avant chaque `write-buffer` (`docs/runbook.md` §2.2).
- [x] Le manifeste nomme l'image de solana-verify : `[workspace.metadata.cli] solana = "4.3.0"`. Preuve : `manifest_names_the_solana_verify_image`.
- [x] Le `.so` pèse moins de 40 Kio (architecture §14.2) : 26 160 octets. Preuve : `binary_stays_under_40_kib`.
- [x] Coût en CU : `init` 1 561, `rotate` 245 et `pay` 23 497 avec un mémo de 45 octets. Preuve : `init_compute_units`, `rotate_compute_units` et `pay_compute_units`.
- [x] Le pire cas de `pay` garde la marge de 30 %. Avec un mémo de 256 octets et `MemoTransfer`, il coûte 97 900 CU, sous 140 000. Preuve : `pay_compute_units_worst_case` et `pay_compute_units_by_memo_length`. Sur le validateur local, la transaction entière coûte de 76 247 à 82 247 CU avec 143 octets. MemoSq4 en prend 52 034.
- [ ] Build vérifiable par `solana-verify`, puis autorité d'upgrade à `None` par `--final` (invariant 10). Sur devnet, la PDA `verify-from-repo` est écrite : `5aswp5D5…`. Les jobs OtterSec ont échoué côté serveur, 504 puis 503, sans log. Le gel a été répété sur le validateur local avec SIMD-0500 actif (scénario h). Il a été répété sur devnet, sur le programme jetable `G1Fs52uh…` : `authority: none`. Le mainnet reste à faire.
- [x] `security_txt!` est en place (`lib.rs:24` pour devnet, `lib.rs:37` sinon). Le crate `solana-security-txt` est figé en 1.1.3. Il n'a aucune dépendance. Preuve : `security_txt_has_the_markers_and_the_required_fields`.
- [x] Le build `devnet` pointe vers le dépôt public. Preuve : `devnet_build_points_to_the_public_repository`.
- [ ] Les champs du build `mainnet` sont des valeurs de substitution. Ce build refuse de compiler tant qu'ils le restent.
- [x] La chaîne security.txt est dans le binaire v3 final, une seule fois, entre ses marqueurs. Preuve : `security_txt_is_embedded_in_the_binary`.
- [ ] Le binaire n'a pas de section ELF `.security.txt`. La macro ne la crée que pour `target_arch = "bpf"`. Le standard la dit facultative. La chaîne vit dans `.rodata`.
- [ ] Token-2022 reste modifiable par une clé tierce. Le runtime change par feature gate. Ces deux risques sont hors de notre contrôle (`research/plan/onchain.md`).
- [ ] Le contrat tourne sur Pinocchio 0.10.2, pas 0.12. platform-tools v1.57 embarque rustc 1.95 : la 0.12 devient possible. La montée n'est pas faite. Elle changerait le binaire testé.
- [ ] `crate-type = ["cdylib", "lib"]` empêche le LTO fat que demande le profil release. cargo-build-sbf l'avertit. Gravité faible.
- [ ] Les anciens binaires v3 primitifs et v2 restent dans `target/sbf/{v2,v3,test-v2,devnet-v3}`. Les clusters les refusent. Il faut les purger. On ne déploie que l'artefact contrôlé par `check-artifact.sh`.

## Avant le déploiement

La procédure complète est dans `docs/runbook.md` : §2 pour le devnet, §3 pour le mainnet. Pour le mainnet, en bref :

1. Créer les clés du mainnet à la porte P9. Le devnet a déjà les siennes.
2. Remplacer les valeurs de `MAINNET` dans `programs/baton_pot/src/constants.rs`.
3. Lancer `cargo test --test constants_derivation`. Le test affiche les nouvelles adresses et les nouveaux bumps de `Pot`, de `State` et de l'ATA. Les reporter dans `constants.rs`.
4. Remplir les champs de `security_txt!` dans `programs/baton_pot/src/lib.rs`.
5. Lancer `cargo test --test abi_parity`. Le test affiche le contenu attendu de `abi.json`. Le reporter dans le fichier.
6. Lancer `cargo test` en entier. Seul ce test lie les constantes dérivées au programme (POT-01).
7. Construire par `./build.sh mainnet`, puis `solana-verify build --library-name baton_pot --arch v3 -- --features mainnet`. Puis `./check-artifact.sh mainnet target/deploy/baton_pot.so` avant `write-buffer`.
