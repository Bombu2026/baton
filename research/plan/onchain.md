# Partie vérifiée on-chain : recherche technique

État au 2026-12-07. Recherche en lecture seule : aucun code, aucune clé, aucune transaction.
« Vérifié » : lu dans la source ou mesuré par le RPC public. « Déduit » : mon raisonnement. Les numéros renvoient aux Sources.

## Verdict

C'est faisable, à quatre conditions. Le rejeu tient dans 1,4 million de CU, soit un million d'instructions SBF environ. La graine vient de `SlotHashes` en deux temps, sans drand ni VRF. Le paiement part au premier appel après la clôture : personne ne garantit la minute. L'égalité ne se joue pas à la vitesse de dépôt. Sinon le robot le plus rapide gagne. (déduit, `high`)

« Immuable » fige notre code. Ça ne fige ni le runtime ni Token-2022.

Deux faits changent les notes précédentes. Alpenglow tourne sur mainnet depuis le 2026-10-21. L'horloge vient désormais de l'horodatage du leader [28]. Les slots durent 200 ms depuis le 2026-10-08 [16][31].

## Budget de calcul et taille

Vérifié :
- Une transaction a 1 400 000 CU au plus. Une instruction en a 200 000 par défaut [1]. `high`
- L'interpréteur SBF compte une CU par instruction exécutée [3]. `high`
- SHA-256 coûte 85 CU, plus la moitié de la longueur par tranche [1][2]. Hacher 64 octets coûte 117 CU. `high`
- À 200 ms, un compte en écriture reçoit 20 millions de CU par slot au plus [6]. `high`
- La transaction V1 de SIMD-0385 monte à 4 096 octets [4]. Elle est active sur mainnet depuis le 2026-09-15 [16]. Legacy et v0 restent à 1 232 octets. Kit gère la V1 depuis sa version 6.6.0 [5]. `high`
- Aucune SIMD ne relève le plafond par transaction. SIMD-0742 propose 8 192 octets, en brouillon [39]. `medium`

Déduit :
- Le coût suit les ticks, pas les taps. Une partie de 90 s à 60 ticks compte 5 400 ticks. À 200 instructions par tick, on atteint 1,08 million de CU. Visez moins de 150. Autre voie : sauter d'un tap au suivant. `medium`
- Trente taps tiennent en moins de 200 octets. Une transaction legacy suffit. Un compte tampon écrit en plusieurs fois ne sert qu'au-delà de 700 octets environ. `medium`
- Le compte du jour reçoit une quinzaine de rejeux par slot, soit 75 par seconde environ. `medium`

## Graine du jour

Vérifié :
- `SlotHashes` garde 512 entrées sur 20 488 octets. Alpenglow la met toujours à jour [16]. À 0,215 s par slot, la fenêtre couvre 110 secondes. `high`
- `Sysvar::get` refuse `SlotHashes`. `PodSlotHashes` passe par `sol_get_sysvar` [9]. Lire une entrée de 40 octets coûte 110 CU [8]. `high`
- Un leader contrôle en grande partie le hachage de son bloc [10]. `high`
- Les syscalls BLS12-381 sont actifs depuis le 2026-06-12 [13][16]. Un appariement coûte 25 445 CU [1]. Aucun syscall ne fait le hash-to-curve. Le coût d'une ronde quicknet reste `unknown`.
- Pour evmnet en BN254, Alea annonce 454 000 CU. Une seule clé le modifie. Il n'existe que sur devnet [11][16]. Le prototype de Randamu est archivé [12]. `high`
- drand a déjà fermé un réseau : fastnet [14]. `high`
- ORAO repose sur des autorités qui signent [15]. Une clé peut modifier ORAO. Une autre peut modifier Switchboard On-Demand [16]. `high`

Déduit :
- On ouvre le jour en deux temps. `open_day` note un slot cible S + K. `fix_seed` lit le hachage de ce slot dans les 110 secondes. L'appelant ne choisit plus la graine. Seul le leader du slot cible peut la biaiser ou sauter son tour. `high`
- La graine du joueur vaut SHA-256(graine du jour, clé). Une clé ne coûte rien. Un robot peut donc chercher la clé au meilleur tirage. Si tous les tirages se valent, ce tri ne rapporte rien. Le biais du leader non plus. `SlotHashes` suffit alors. `high`
- drand intégré marcherait. Mais le programme figé casse le jour où drand ferme son réseau. ORAO et Switchboard ajoutent un tiers modifiable. Les deux contredisent « immuable et sans tiers ». `high`

## Exemples

Vérifié :
- `solana-2048` : chaque coup est une transaction. Rien n'est audité [17]. `high`
- `zkube-solana` tient un concours quotidien sur un rollup MagicBlock. Son cœur est un crate `no_std` sans allocation. Un trait branche le syscall SHA-256. Le profil `release` active `overflow-checks`. Des parties de référence sont en JSON [18]. Zéro étoile : `low`.
- `Inside-Job` compile les mêmes fichiers Rust en SBF et en WASM de 75 Ko. Il dépend d'un TEE et d'un rollup [19]. `low`
- `Crypto-of-Thrones/core` rejoue hors chaîne avec des bons signés. Écarté [20].

Déduit : aucun programme L1 trouvé ne rejoue une suite d'entrées en une transaction. Les exemples jouent coup par coup ou sur un rollup. `medium`

## Un crate pour SBF et WASM

Vérifié :
- SBF émule les flottants. Une multiplication `f32` coûte 176 instructions contre 8 en `u64` [21]. `high`
- platform-tools v1.58 du 2026-10-11 embarque Rust 1.95. Elle corrige une erreur de comparaison de flottants [22]. `high`
- Le fork LLVM d'Anza a corrigé l'extension de signe en ALU32 en décembre 2024 [23]. La VM rbpf 0.2.26 calculait mal `sdiv` [24]. `high`
- L'organisation rustwasm est archivée depuis 2025 [25]. `wasm-bindgen` 0.2.130 et `wasm-pack` 0.15.1 sont sortis le 2026-10-30 [26]. `high`

Déduit :
- `usize` fait 64 bits en SBF et 32 en wasm32. Le cœur ne s'en sert que pour indexer. `high`
- `overflow-checks` dépend du profil. Écrivez chaque opération en `checked_*` ou `wrapping_*`. `high`
- Pas de flottant ni d'`alloc`. On garde `#![no_std]` comme zKube. `high`
- Aucune divergence entière n'est documentée pour les outils actuels. Faites quand même tourner les mêmes vecteurs sous LiteSVM et sous Node. `medium`
- La taille du WASM reste `unknown`. Inside-Job donne 75 Ko.

## Paiement à heure fixe

Vérifié :
- Tuk Tuk est un crank sans permission. Une file demande 1 SOL de dépôt [27]. Une clé peut le modifier. Il a été redéployé début décembre [16]. `high`
- Huit transactions Tuk Tuk sur huit venaient du même payeur [16]. `medium` (échantillon)
- Sous Alpenglow, `Clock.unix_timestamp` vient du pied de bloc du leader. Chaque bloc dépasse son parent. Il n'avance pas plus vite que le double du temps écoulé [28]. `high`
- SIMD-0307 dit que ce champ n'est pas encore tiré du consensus [29]. Ce jour-là, `Clock` égalait l'heure réelle [16]. `high`

Déduit :
- Solana n'a pas de minuterie native. Un programme ne tourne que dans une transaction. `high`
- « À la même heure » veut dire : au premier appel après la clôture. `high`
- Le règlement paresseux paie J dans la première instruction de J+1. Trois pièges suivent. Un jour sans joueur ne paie personne. Le premier joueur paie la rente de l'ATA du gagnant. Un paiement qui échoue bloque J+1. `high`
- Recommandation : `settle(jour)` ouvert à tous après la clôture plus une marge. Les dépôts de J+1 n'en dépendent pas. L'Action GitHub l'appelle et Tuk Tuk la double. `medium`

## Ce qu'« immuable » garantit et ne garantit pas

Vérifié :
- `solana program set-upgrade-authority <id> --final` retire l'autorité. On ne peut plus modifier ni fermer le programme [30]. `high`
- Loader v3 reste le chargeur courant. Loader v4 est abandonné [31]. `high`
- OtterSec exige un PDA signé par l'autorité d'upgrade. Après `--final`, il faut lui écrire [32]. `high`
- Token-2022 est modifiable par `AeLmXC…`, détenteur `unknown`. Son dernier déploiement date du 2026-10-23 [16]. `high`
- ATA et Memo v2 sont sous BPF Loader 2, sans upgrade [16]. `high`
- Le programme Token a pourtant changé de code le 2026-05-13 [16]. SIMD-0418 décrit ces migrations par feature gate [33]. SIMD-0567 propose un ATA réécrit [34]. `high`
- En 2026, des feature gates ont changé le runtime [16][31] :
  - SBPF v3 en juin ;
  - rente de 6 960 à 5 080 lamports par octet en septembre ;
  - slots de 400 à 200 ms d'août à octobre ;
  - Alpenglow en octobre.
- SIMD-0525 prévient : un programme qui lit des slots comme du temps doit être corrigé [7]. `high`
- SIMD-0706 renchérit un syscall pour les programmes déjà déployés [35]. `high`

Déduit :
- Les validateurs peuvent encore changer les coûts, la rente et l'horloge. `high`
- Ordre conseillé :
  1. build vérifiable puis déploiement ;
  2. PDA de vérification et contrôle OtterSec ;
  3. rodage puis `--final`.
- Parades : SBPF v3, `Clock` plutôt que des slots et `Rent::get()`. Gardez 30 % de marge de CU. `medium`

## Ordre des dépôts et robots

Vérifié :
- Le planificateur classe par récompense / coût [36]. `high`
- Le protocole n'a pas de mempool. Jito a fermé le sien en 2024 et garde les bundles [37]. Son client suit Agave 4.4.2 [38]. `high`

Déduit :
- Dans un slot, le leader choisit l'ordre. Un tip Jito ou des frais prioritaires achètent la première place. `high`
- Copier une partie pour une autre clé ne marche pas : la graine change. `high`
- Un robot dépose une partie parfaite dès le premier slot. « Premier dépôt gagne l'égalité » lui donne la victoire. Départagez par SHA-256(slot après clôture, clé). `high`
- Un robot peut saturer le compte du jour. Chaque rejeu lui coûte 5 000 lamports plus ses frais prioritaires. `medium`

## Condition de détention on-chain

Déduit :
- C'est faisable. Anchor vérifie le compte de token du joueur. Le programme lit `amount` pour quelques milliers de CU. `medium`
- Un robot reçoit des jetons, dépose sa partie et les renvoie dans la même transaction. Un seul stock sert à toutes ses clés. Pas besoin de prêt éclair. `high`
- La condition écarte les non-détenteurs, pas les robots. Elle conforte la décision prise. `high`

## À tester

1. Coût du rejeu du premier jeu sous Mollusk, au pire cas.
2. Mêmes vecteurs sous LiteSVM et en wasm32.
3. Lecture d'une entrée de `SlotHashes` en Anchor 1.2.2.
4. Écart de `Clock` à la clôture sur deux semaines.
5. Vingt dépôts dans le même slot.
6. Délai d'une tâche cron Tuk Tuk sur devnet.
7. Envoi d'une transaction V1 par Kit.

Aucun texte adressé à une IA n'a été trouvé dans les pages lues.

## Sources

Le RPC public a été interrogé le 2026-12-07.

1. https://github.com/anza-xyz/agave/blob/v4.4.2/program-runtime/src/execution_budget.rs
2. https://github.com/anza-xyz/agave/blob/v4.4.2/syscalls/src/lib.rs
3. https://github.com/anza-xyz/sbpf/blob/main/src/interpreter.rs
4. https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0385-transaction-v1.md
5. https://github.com/anza-xyz/kit/releases
6. https://github.com/anza-xyz/agave/blob/v4.4.2/runtime/src/slot_params.rs
7. https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0525-reduce-slot-times.md
8. https://github.com/anza-xyz/agave/blob/v4.4.2/syscalls/src/sysvar.rs
9. https://docs.rs/solana-sysvar/latest/solana_sysvar/slot_hashes/struct.PodSlotHashes.html
10. https://neodyme.io/en/blog/secure-randomness-part-1
11. https://github.com/alea-drand/alea
12. https://github.com/randa-mu/bls-solana
13. https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0388-bls12-381-syscalls.md
14. https://docs.drand.love/blog/2023/07/03/fastnet-sunset-quicknet-new
15. https://github.com/orao-network/solana-vrf
16. https://api.mainnet-beta.solana.com
17. https://github.com/solana-developers/solana-2048
18. https://github.com/z-korp/zkube-solana
19. https://github.com/avishrakshe/Inside-Job
20. https://github.com/Crypto-of-Thrones/core
21. https://solana.com/docs/programs/limitations
22. https://github.com/anza-xyz/platform-tools/releases/tag/v1.58
23. https://github.com/anza-xyz/llvm-project/pull/116
24. https://advisories.gitlab.com/pkg/cargo/solana_rbpf/CVE-2022-31264/
25. https://blog.rust-lang.org/inside-rust/2025/07/21/sunsetting-the-rustwasm-github-org/
26. https://github.com/wasm-bindgen/wasm-bindgen et https://github.com/wasm-bindgen/wasm-pack
27. https://github.com/helium/tuktuk
28. https://github.com/anza-xyz/agave/blob/v4.4.2/runtime/src/block_component_processor.rs
29. https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0307-add-block-footer.md
30. https://solana.com/docs/programs/deploying
31. https://github.com/anza-xyz/agave/blob/v4.4.2/feature-set/src/lib.rs
32. https://solana.com/docs/programs/verified-builds
33. https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0418-enable-loader-v2-to-v3-program-migrations.md
34. https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0567-cu-optimized-ata-program.md
35. https://github.com/solana-foundation/solana-improvement-documents/pull/706
36. https://solana.com/docs/core/fees/fee-structure
37. https://www.coindesk.com/business/2024/03/08/solana-client-developer-jito-announces-end-of-mempool-function
38. https://github.com/jito-foundation/jito-solana/releases
39. https://github.com/solana-foundation/solana-improvement-documents/tree/main/proposals
