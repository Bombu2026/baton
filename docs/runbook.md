# Runbook de la cagnotte

État au 2026-12-08, 14 h 30. Le programme tourne sur devnet depuis 14 h 09. Le deployer garde l'autorité de mise à jour. Les étapes 2.3, 2.4, 2.6, 2.7 et 2.8 sont faites. Leurs preuves sont au §2.13. Rien n'est parti sur mainnet.

Ce document dit quoi lancer et dans quel ordre. Il dit aussi quoi faire quand ça casse. Les commandes viennent de `research/plan/launch.md` §7, de `scripts/chain/`, de `scripts/local/` et de `programs/baton_pot/`.

## 0. Règles

- Une commande marquée **(tx)** envoie une transaction. Elle attend l'accord de Sébastien.
- Une clé se charge toujours par son chemin. Ne passe jamais une clé en valeur à `--key` : elle s'afficherait en clair (CHAIN-03).
- N'affiche jamais une keypair. Pas de `cat` sur un fichier de clé.
- N'utilise jamais `programs/baton_pot/target/deploy/baton_pot-keypair.json`. cargo-build-sbf l'a tirée au hasard. Elle vaut `5AruMAyB…`, pas l'ID gravé.
- Les commandes partent de la racine du dépôt, sauf mention contraire.

Variables du devnet, tirées de `programs/baton_pot/abi.json` :

```bash
D=~/.config/solana/baton-devnet
MINT=8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ
PROGRAM=BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo
DEPLOYER=AwiNqyEHaAM6yPzT2stqxEia6UcF7ynfi4uWmumBCrWo
POT=AzAi7oP8tnC1Yi3WKDk4XRb3HMttkjYEPh7tAQsmELSB
POT_ATA=9U3Uuf6u3MZqPNVqrCLJiVAFcTxqpujh56HSr6zc9CH3
STATE=2YeJncXJoRcoVbZNADYq73n5GeBQeJxj3Q5yKQ9oC54n
READELF=~/.cache/solana/v1.57/platform-tools/llvm/bin/llvm-readelf
```

### Outils

| Outil | Version | État |
|---|---|---|
| solana-cli, solana-test-validator | 4.4.2 | installés |
| cargo-build-sbf | 4.5.0, platform-tools v1.57 | installé. `build.sh` refuse toute autre version. |
| spl-token | 5.4.0 | installé |
| rustc | stable 1.90 pour le natif, 1.98.1 pour `tests-svm` | installés. `tests-svm/rust-toolchain.toml` choisit la 1.98.1. |
| Bun | 1.4 | installé. Les workflows prennent la 1.4.2 au SHA-256 épinglé. |
| solana-verify | 0.6.1 | absent. `cargo install solana-verify --version 0.6.1 --locked` |
| Docker | 29.6.1 | démon arrêté. solana-verify en a besoin. |
| gh-actions-lock | — | absent. Voir §2.12. |

## 1. Les clés

### 1.1 Devnet

Les cinq clés devnet existent depuis le 2026-12-08. Sébastien a donné son accord pour les créer, pour le devnet seulement. Elles vivent dans `~/.config/solana/baton-devnet/`. On ne les recrée jamais : leurs adresses sont gravées dans `constants.rs` et dans `abi.json`.

| Fichier | Adresse | Rôle |
|---|---|---|
| `deployer.json` | `AwiNqyEH…` | Paie les frais et la rente. Autorité du buffer et d'upgrade jusqu'au gel. |
| `program.json` | `BiQHRvzP…` | Adresse du programme. Sert une fois, au premier déploiement. |
| `result.json` | `4dDydmEY…` | Clé résultat initiale. Signe `pay`. |
| `cold.json` | `D8S2NzBw…` | Clé froide. Signe `rotate`, rien d'autre. |
| `mint.json` | `8NCqRPB2…` | Adresse du mint de test. Sert une fois, à sa création. |

La clé éditeur n'existe pas encore. Elle relève aussi de la porte P6.

### 1.2 Garde

- **Clé froide.** Elle reste hors ligne. Elle ne touche jamais GitHub ni une machine qui fait tourner les automates. Elle ne sert qu'à `rotate`. Garde deux copies dans deux lieux distincts. Le support reste à choisir : papier, clé matérielle ou coffre (plan §14, question 6).
- **Clé résultat.** L'automate la lit dans un secret GitHub, en base58 sur 64 octets. Garde aussi une copie hors ligne. Elle sert au paiement manuel (§4). Elle survit à une perte du secret.
- **Deployer et autorité temporaire.** Ce sont des clés chaudes. Sur mainnet, l'autorité ne compte que jusqu'au gel. Après le gel, elle ne peut plus rien sur le programme.
- **Clé du programme.** Elle ne sert qu'au premier déploiement. Garde-la jusqu'au gel.

| Clé perdue | Effet | Parade |
|---|---|---|
| résultat | plus aucun paiement | `rotate` par la clé froide (§2.9) |
| froide | plus aucune rotation | aucune. La clé résultat continue de payer. |
| résultat et froide | cagnotte gelée pour toujours | aucune |

### 1.3 Le secret GitHub

Le workflow `pay` lit le secret `BATON_RESULT_KEY_DEVNET`. Cette commande convertit la keypair en base58. Elle la passe à `gh` par un tube. Rien ne s'affiche et rien ne s'écrit sur le disque.

```bash
bun -e 'import { base58Encode } from "@baton/engine"; const bytes = Uint8Array.from(JSON.parse(await Bun.stdin.text())); if (bytes.length !== 64) process.exit(2); process.stdout.write(base58Encode(bytes));' \
  < "$D/result.json" | gh secret set BATON_RESULT_KEY_DEVNET --repo Bombu2026/baton
```

Lance-la depuis la racine du dépôt : Bun y trouve l'alias `@baton/engine`. La conversion a été testée sur des octets factices. L'appel à `gh` n'a pas tourné, car le dépôt n'existe pas encore.

Tant que le dépôt est privé au forfait Free, il n'a pas d'environnement. La clé devnet y vit donc en secret de dépôt (WF-03). La clé résultat mainnet n'y entre jamais. Elle ne vivra que dans l'environnement `pay` du dépôt public, limité à `main` (§3.1).

## 2. Devnet

L'ordre suit les sections :
1. token de test ;
2. build, buffer et déploiement ;
3. vérification OtterSec ;
4. `init`, dotation et premier paiement ;
5. rotation, répétition du gel et fermeture des buffers.

La porte P7 couvre le déploiement. La porte P8 couvre la création du dépôt public. La vérification OtterSec en a besoin.

### 2.1 Token de test (tx)

Le mint de test n'existe pas encore sur devnet. Les commandes viennent de `launch.md` §7.4. `scripts/local/setup.sh` les a rejouées sur le validateur local. La copie y est identique au vrai mint sur 364 octets. Seuls la supply et les deux pointeurs vers le mint diffèrent.

```bash
# 1. Mint Token-2022, 6 décimales, MetadataPointer vers lui-même
spl-token create-token --program-2022 --decimals 6 --enable-metadata \
  --mint-authority "$DEPLOYER" --fee-payer "$D/deployer.json" "$D/mint.json" -u devnet
# 2. Métadonnées du vrai mint
spl-token initialize-metadata "$MINT" baton baton https://m.rapidlaunch.io/m/LRzt7gxgX \
  --program-2022 --mint-authority "$D/deployer.json" --update-authority "$DEPLOYER" \
  --fee-payer "$D/deployer.json" -u devnet
# 3. ATA du deployer, puis 1e9 jetons
spl-token create-account "$MINT" --owner "$DEPLOYER" --fee-payer "$D/deployer.json" -u devnet
spl-token mint "$MINT" 1000000000 --mint-authority "$D/deployer.json" --fee-payer "$D/deployer.json" -u devnet
# 4. Révocations, dans cet ordre
for authority in metadata metadata-pointer mint; do
  spl-token authorize "$MINT" "$authority" --disable --authority "$D/deployer.json" \
    --fee-payer "$D/deployer.json" -u devnet
done
```

Contrôle, en lecture seule :

```bash
solana account "$MINT" -u devnet --output json --output-file "$TMPDIR/mint-devnet.json"
bun scripts/local/mint-check.ts --real programs/baton_pot/tests-svm/fixtures/baton-mint.json \
  --copy "$TMPDIR/mint-devnet.json"
spl-token display "$MINT" -u devnet --output json
```

`mint-check.ts` doit sortir en 0 avec `"equal": true` et `"size": 364`. Les autorités de mint, de gel, de métadonnées et de pointeur doivent être nulles.

Le nom, le symbole et l'URI restent à trancher (`launch.md` §5). Les mêmes que le vrai mint donnent une copie fidèle à l'octet. Les explorateurs devnet montreront alors un « baton » de plus.

### 2.2 Build

On travaille dans `programs/baton_pot/`. L'ordre compte : `build.sh` efface `target/deploy/*.so`.

```bash
cd programs/baton_pot
cargo test && cargo test --features devnet          # 163 tests natifs, deux fois
./build.sh devnet                                   # deux builds, même SHA-256, ELF contrôlé
(cd tests-svm && BATON_POT_SO=$PWD/../target/sbf/devnet/baton_pot.so cargo test --locked --features devnet)
solana-verify build --library-name baton_pot --arch v3 -- --features devnet
./check-artifact.sh devnet target/deploy/baton_pot.so
```

Ce qu'on attend :
- `build.sh` affiche `devnet: 26160 bytes, EM_BPF, SBPF v3, two identical builds`. Le SHA-256 vaut `3ec98bc87c83aaf342e6d940837c4d8aa29f9753354d0a83d0c77d501cd121eb`.
- `tests-svm` passe ses 79 tests.
- `check-artifact.sh` finit par `devnet: deployable, tested and identical to …` et sort en 0. Tout écart le fait sortir en 1. Le déploiement s'arrête là.

Trois pièges :
- Un `cargo test` nu dans `tests-svm` charge `target/deploy/baton_pot.so` avec les constantes mainnet. Après `build.sh devnet`, ce fichier est le binaire devnet : 19 tests échouent. Passe toujours `BATON_POT_SO`.
- `solana-verify build` n'a jamais tourné ici. Il compile dans Docker en linux/amd64, avec cargo-build-sbf 4.3.0. Le Mac est en arm64. Si ses octets diffèrent du build local, `check-artifact.sh` refuse. La session principale tranche alors.
- On ignore si `solana-verify build` efface `target/sbf/`. S'il manque la référence, relance `./build.sh devnet`.

Puis les contrôles de `launch.md` §7.5, étape 5 :

```bash
"$READELF" -h -l target/deploy/baton_pot.so     # EM_BPF et Flags 0x3
solana-verify get-executable-hash target/deploy/baton_pot.so
grep -c "BEGIN SECURITY.TXT" target/deploy/baton_pot.so    # 1
solana rent $((45 + 26160)) -u devnet
solana rent 36 -u devnet
```

`llvm-readelf` doit montrer le premier `LOAD` en lecture à 0. Le second, exécutable, est à 0x100000000.

### 2.3 Buffer (tx)

```bash
solana program write-buffer target/deploy/baton_pot.so \
  --buffer-authority "$D/deployer.json" -k "$D/deployer.json" -u devnet --max-sign-attempts 50
solana-verify get-buffer-hash -u devnet <BUFFER>
```

Note l'adresse du buffer. Son hash doit égaler celui de `get-executable-hash`. Sinon, ferme le buffer (§2.11) et recommence.

En cas d'échec, la CLI affiche une phrase de 12 mots. Avec elle, tu reprends le buffer par `solana-keygen recover`. Note-la hors du terminal et ne la colle nulle part.

### 2.4 Déploiement (tx, porte P7)

```bash
solana program deploy --buffer <BUFFER> --program-id "$D/program.json" \
  --upgrade-authority "$D/deployer.json" -k "$D/deployer.json" -u devnet
solana program show "$PROGRAM" -u devnet
solana-verify get-program-hash -u devnet "$PROGRAM"
```

Ne déploie jamais sans `--program-id`. N'utilise ni `--max-len` ni `--final`. Le hash du programme doit égaler celui du buffer. Attends la confirmation avant `init`.

### 2.5 Vérification OtterSec (tx)

Elle demande le dépôt public `Bombu2026/baton` et le commit du build déjà poussé (porte P8). `<SHA>` désigne ce commit.

```bash
solana-verify verify-from-repo -u devnet --program-id "$PROGRAM" https://github.com/Bombu2026/baton \
  --commit-hash <SHA> --mount-path programs/baton_pot --library-name baton_pot --arch v3 \
  -k "$D/deployer.json" -- --features devnet
solana-verify remote submit-job -u devnet --program-id "$PROGRAM" --uploader "$DEPLOYER"
solana-verify remote get-job --job-id <JOB>
```

Réponds oui pour écrire la PDA. Elle coûte environ 0,002 SOL. Chaque upgrade refait les étapes 2.2 à 2.5.

### 2.6 `init` (tx)

```bash
bun scripts/chain/init.ts --cluster devnet --payer "$D/deployer.json" --dry-run
bun scripts/chain/init.ts --cluster devnet --payer "$D/deployer.json"
```

On attend `initialized`. Une relance répond `already-initialized` et sort en 0.

### 2.7 Dotation (tx)

Ces commandes viennent de `scripts/local/setup.sh`. Elles ont tourné sur le validateur local.

```bash
solana transfer "$POT" 0.01 --allow-unfunded-recipient --from "$D/deployer.json" \
  --fee-payer "$D/deployer.json" -u devnet
spl-token transfer "$MINT" <JETONS> "$POT" --fund-recipient --owner "$D/deployer.json" \
  --fee-payer "$D/deployer.json" -u devnet
spl-token balance --address "$POT_ATA" -u devnet
```

La première donne un peu de SOL à `Pot`. La seconde fait comme un wallet : CreateIdempotent de l'ATA de la cagnotte, puis TransferChecked. L'ATA créée doit être `9U3Uuf6u…`.

### 2.8 Premier paiement (tx)

Le jour J se paie de J+1 02:00 à J+2 02:00 UTC. Le vérificateur lit les parties sur Arweave. Il faut donc des parties devnet déposées (porte P2).

```bash
J=$(bun scripts/chain/day.ts payable)
R="$TMPDIR/result-$J.json"
bun packages/verifier/src/cli.ts --arweave devnet --day "$J" > "$R"
jq '{day, network, complete, payable: .payable.wallet, digest}' "$R"
bun scripts/chain/pay.ts --plan --cluster devnet --day "$J" --result "$R"
bun scripts/chain/pay.ts --cluster devnet --day "$J" --result "$R" --key "$D/result.json" --dry-run
bun scripts/chain/pay.ts --cluster devnet --day "$J" --result "$R" --key "$D/result.json"
bun scripts/chain/watch.ts --cluster devnet --day "$J" --result "$R"
```

`--plan` doit répondre `ready`. `--dry-run` donne les CU. Le paiement répond `paid` avec le montant. `watch` répond `ok`.

Avant de payer, fais trois contrôles à la main. Les scripts ne les font pas encore :
- `network` vaut `devnet`. Un rapport sans ce champ passe sur n'importe quel cluster (CHAIN-05).
- Le rapport vient de `--arweave`, jamais de `--links`. `pay` accepte un rapport `--links` sans contrôle Arweave (V8).
- Le gagnant est un wallet. `solana account <WALLET> -u devnet` dit que le compte n'existe pas, ou montre un compte du System Program non exécutable. Un mint ou un programme en gagnant perdrait la cagnotte (CHAIN-02).

| Réponse de `pay.ts` | Code | Sens |
|---|---|---|
| `paid` | 0 | payé |
| `already-paid` | 0 | J est déjà payé |
| `too-early`, `too-late` | 0 | hors de la fenêtre de J |
| `no-winner` | 0 | aucune partie payable. La cagnotte passe au lendemain. |
| `empty-pot` | 0 | cagnotte vide. J reste payable. |
| `ready`, `dry-run` | 0 | plan ou simulation |
| refus ou échec | 1 | rapport incomplet, gagnant invalide, simulation fausse ou trois blockhash expirés |
| argument faux | 2 | rien n'a été lu ni envoyé |

Défaut connu : deux runs peuvent se croiser. Le perdant répond alors `already-paid` sans sa signature (CHAIN-04). Sa transaction a échoué en `DayAlreadyPaid (12)`. Il a quand même payé les frais. Le vrai paiement est le seul `pay` réussi sur `State`.

Coût mesuré sur le validateur local : 76 247 à 82 247 CU pour la transaction entière, avec un mémo de 143 octets. MemoSq4 en prend 52 034. Le script simule, puis fixe la limite 20 % au-dessus.

### 2.9 Rotation (tx)

La rotation remplace la clé résultat. La clé froide signe d'abord. La nouvelle clé vérifie le message, puis signe à son tour. Un blockhash vit environ 60 s : les quatre étapes doivent se suivre vite. Personne n'a mesuré ce délai avec une clé froide vraiment hors ligne.

Créer la nouvelle clé demande l'accord de Sébastien. Elle paie les frais par défaut : alimente-la d'abord.

```bash
bun scripts/chain/rotate.ts blockhash --cluster devnet                               # en ligne
bun scripts/chain/rotate.ts sign-cold --cluster devnet --new-result <NOUVELLE_ADRESSE> \
  --cold-key "$D/cold.json" --blockhash <HASH>                                       # hors ligne
bun scripts/chain/rotate.ts sign-new --cluster devnet --new-key <NOUVEAU_FICHIER> --tx <BASE64>   # hors ligne
bun scripts/chain/rotate.ts send --cluster devnet --tx <BASE64>                      # en ligne
```

Avec `--fee-payer coldKey`, la clé froide paie les frais. On attend `rotated`. Puis :
1. remplace le secret `BATON_RESULT_KEY_DEVNET` (§1.3) ;
2. lance `pay.ts --dry-run` avec l'ancienne clé : elle doit être refusée ;
3. mets à jour la copie hors ligne.

Ne garde jamais un `rotate` signé. N'utilise jamais de nonce durable pour `rotate` : la transaction resterait valide après une rotation plus récente (POT-02). Les scripts ne prennent qu'un blockhash récent.

### 2.10 Répétition du gel

Le plan l'exige avant le mainnet (§9). Elle se fait sur un second programme jetable. Il faut une clé de programme en plus, donc l'accord de Sébastien. Refais 2.2 à 2.5 sur cet ID2, puis :

```bash
solana program set-upgrade-authority <ID2> --final --upgrade-authority "$D/deployer.json" \
  -k "$D/deployer.json" -u devnet
solana program show <ID2> -u devnet --output json      # "authority": "none"
```

Le scénario h de `scripts/local/rehearse.ts` a déjà fait ce gel sur le validateur local. SIMD-0500 y était actif. Il a lu `authority=none`.

### 2.11 Fermeture des buffers (tx)

Un buffer garde sa rente tant qu'il existe. Le deployer en est l'autorité : il faut le nommer. Sans lui, la CLI cherche les buffers de `~/.config/solana/id.json`. Les commandes de `launch.md` §7.5 l'oublient.

```bash
solana program show --buffers --buffer-authority "$DEPLOYER" -u devnet
solana program close --buffers --authority "$D/deployer.json" --recipient "$DEPLOYER" -u devnet
```

### 2.12 Automates devnet

Quatre workflows : `verify`, `pay`, `watch` et `archive`. Aucun n'a encore tourné sur GitHub.

1. Variable de dépôt `BATON_CLUSTER` à `devnet`. Sans elle, les workflows prennent devnet.
2. Secret `BATON_RESULT_KEY_DEVNET` (§1.3).
3. Lockfile des actions, jamais écrit à la main (WF-06) :

```bash
gh extension install github/gh-actions-lock
gh actions-lock            # écrit .github/workflows/actions.lock
gh actions-lock --verify   # contrôle
```

Aucun workflow ne lance encore `--verify`.

| Workflow | Créneaux UTC |
|---|---|
| `verify` | 02:07, 03:43 et 06:19 |
| `pay` | dix créneaux de 02:03 à 19:31, listés dans `pay.yml` |
| `archive` | 02:53, 06:27 et 12:13 |
| `watch` | toutes les 6 h à partir de 03:23 |

Sur un dépôt public, GitHub coupe les crons après 60 jours sans activité. Le job `keepalive` d'`archive` les réactive chaque jour (WF-05). On ignore si cet appel remet le compteur à zéro. Un workflow coupé à la main reste coupé.

### 2.13 Journal du devnet

Premier passage le 2026-12-08, de 14 h 05 à 14 h 15. `solana-verify` n'a pas servi : Docker est arrêté et le dépôt est privé. On a donc comparé les octets à chaque étape.

| Étape | Résultat | Preuve |
|---|---|---|
| Artefact | `./check-artifact.sh devnet` vert, 26 160 octets, `e_machine` 0xF7, flags 0x3 | SHA-256 `3ec98bc8…21eb` |
| 2.3 Buffer | `1373mS1x…`, contenu identique au binaire testé | octets 37 et suivants du compte comparés au fichier |
| 2.4 Déploiement | `BiQHRvzP…`, autorité `AwiNqyEH…`, slot 530 832 799 | `solana program dump` identique par `cmp` |
| 2.6 `init` | `State` créé, 41 octets | signature `5KuqCQAB…` |
| 2.7 Dotation | don de 250 000 jetons de test par `spl-token transfer --fund-recipient` | l'ATA créée est `9U3Uuf…`, celle d'`abi.json` |
| 2.7 Clé résultat | 0,2 SOL depuis le deployer | signature `5wuXrqEc…` |
| 2.8 Paiement | jour 20794, partie du bot sur Helicopter Money (720 points), gagnant `AwiNqyEH…` | signature `5Y5bLcAK…`, 62 562 CU, cagnotte à 0 |
| 2.8 Mémo | 143 octets, `list=` égal au SHA-256 du rapport | `solana confirm -v` |
| 2.8 Relance | `already-paid` | `State` porte `last_paid_day` = 20794 |
| `watch` | `ok`, aucune alerte | sortie en 0 |

Premiers runs GitHub, lancés à la main sur le dépôt privé vers 14 h 25 :

| Workflow | Conclusion | Sortie |
|---|---|---|
| `verify` jour 20794 | succès | `complete: true`, aucun gagnant payable sur Arweave |
| `pay` sans jour | succès | `already-paid`, job `sign` sauté, le secret n'est pas lu |
| `watch` sans jour | échec voulu | `paid-without-winner` : 20794 a été payé depuis le mode fichiers, Arweave ne publie aucun gagnant |

Les crons `watch` de 15:23 et 21:23 UTC lèvent la même alerte le 8 décembre. Elle cesse à 02:00 UTC, quand la fenêtre passe au jour 20795.

Le gagnant est le deployer : on n'a pas créé de clé de plus. Le rapport vient du mode fichiers (`make-day.ts` puis `--links`), pas d'Arweave. Il reste les étapes 2.5, 2.9 à 2.12, puis un jour payé depuis des dépôts Arweave.

## 3. Mainnet

Rien ne démarre sans la porte P9. Le déploiement et le gel forment la porte P10 : ils sont irréversibles. L'ouverture du premier jour est la porte P11.

### 3.1 Avant la porte P9

Le plan §9 demande 14 jours d'alpha devnet et la répétition du gel. Il demande aussi la check-list cochée, l'avis juridique, l'accord sur C1 à C7 et la porte P4. Les défauts du §6 doivent être fermés.

Le workflow `pay` doit aussi changer :
- le dépôt `baton` devient public ;
- il reçoit un environnement `pay` limité à `main`, sans contournement admin, avec `deployment: false` ;
- le secret mainnet vit dans cet environnement, jamais en secret de dépôt ;
- le job `sign` accepte mainnet. Aujourd'hui, il refuse tout sauf devnet.

### 3.2 Clés et constantes (porte P9)

1. Crée les cinq clés du mainnet. Ce sont la clé du programme, la clé résultat et la clé froide. S'y ajoutent l'autorité temporaire et la clé éditeur. La clé froide naît et reste hors ligne.
2. Grave leurs adresses dans `MAINNET`, dans `programs/baton_pot/src/constants.rs`.
3. `cargo test --test constants_derivation` affiche les adresses et les bumps de `Pot`, de `State` et de l'ATA. Reporte-les dans `constants.rs`.
4. Remplis `security_txt!` dans `src/lib.rs`. Prends des contacts durables, sans `expiry` ni `default_env!`. Le texte ne changera plus après le gel.
5. `cargo test --test abi_parity` affiche le `abi.json` attendu. Reporte-le.
6. `cargo test` doit passer en entier. C'est la seule preuve que les constantes dérivées collent au programme. La garde de compilation ne les lie pas (POT-01). Une constante fausse compilerait et gèlerait la cagnotte.
7. Commit, tag, puis push sur `baton`.

### 3.3 Build et contrôles

Token-2022 ne doit pas avoir changé :

```bash
solana program dump TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb "$TMPDIR/token-2022.so" -um
head -c 611056 "$TMPDIR/token-2022.so" | shasum -a 256
```

Le hash doit valoir `3dde54d202caa2d10514fd58a154df5f26f07643f9f5fd0402ff08084f0cb954`. Sinon, on retourne aux tests.

```bash
cd programs/baton_pot
cargo test && cargo test --features devnet
./build.sh mainnet
(cd tests-svm && BATON_POT_SO=$PWD/../target/sbf/mainnet/baton_pot.so cargo test --locked)
solana-verify build --library-name baton_pot --arch v3 -- --features mainnet
./check-artifact.sh mainnet target/deploy/baton_pot.so
"$READELF" -h -l target/deploy/baton_pot.so
solana-verify get-executable-hash target/deploy/baton_pot.so
solana rent $((45 + <TAILLE>)) -um
solana rent 36 -um
```

`tests-svm` n'a pas de feature `mainnet` : ses constantes par défaut sont celles du mainnet. Un second build indépendant doit donner le même hash, par exemple sur un runner x86. Alimente l'autorité avec la rente, plus 0,01 SOL environ.

### 3.4 Buffer (tx)

```bash
solana program write-buffer target/deploy/baton_pot.so -um -k <CLE_CHAUDE> \
  --with-compute-unit-price <MICROLAMPORTS> --max-sign-attempts 50
solana-verify get-buffer-hash -um <BUFFER>
```

Le hash du buffer doit égaler celui du §3.3. Si l'autorité est un Ledger, écris le buffer avec une clé chaude. Chaque Write demanderait sinon une confirmation. Passe ensuite le buffer au Ledger :

```bash
solana program set-buffer-authority <BUFFER> --new-buffer-authority <AUTORITE> -um
```

### 3.5 Déploiement (tx, porte P10)

```bash
solana program deploy --buffer <BUFFER> --program-id <program.json> \
  --upgrade-authority <AUTORITE> -k <AUTORITE> -um
solana program show <ID> -um
solana-verify get-program-hash -um <ID>
```

### 3.6 Vérification OtterSec (tx)

Elle passe avant le gel. La même clé paie la vérification et le gel.

```bash
solana-verify verify-from-repo -um --program-id <ID> https://github.com/Bombu2026/baton \
  --commit-hash <SHA> --mount-path programs/baton_pot --library-name baton_pot --arch v3 \
  -k <AUTORITE> -- --features mainnet
solana-verify remote submit-job -um --program-id <ID> --uploader <AUTORITE>
```

Attends `is_verified: true` sur `https://verify.osec.io/status/<ID>`.

### 3.7 Gel (tx, porte P10, irréversible)

```bash
solana program set-upgrade-authority <ID> --final --upgrade-authority <AUTORITE> -k <AUTORITE> -um
solana program show <ID> -um --output json          # "authority": "none"
```

En brut, les octets 0 à 3 du ProgramData valent `03 00 00 00`. L'octet 12 vaut `00`. Revérifie ensuite le statut OtterSec. Ferme les buffers restants avec les commandes du §2.11 et `-um`.

Après le gel, le code ne change plus. Le security.txt et la rente bloquée non plus. Budget mesuré le 2026-12-08 : 0,106 à 0,210 SOL bloqués à vie. La PDA OtterSec coûte 0,002 SOL de plus. Relance `solana rent` le jour même : SIMD-0437 peut encore baisser la rente.

### 3.8 Ouverture (porte P11)

Seulement après le gel : `init`, dotation de `Pot` et création de son ATA. Puis on publie l'adresse. Les commandes sont celles des §2.6 et §2.7, avec `--cluster mainnet` et `-um`. `pay.ts` refuse mainnet tant que `abi.json` porte des clés de substitution. Le premier moteur publié sur mainnet ouvre le premier jour.

## 4. Paiement manuel depuis l'ordinateur de Sébastien

On s'en sert quand `watch` lève `unpaid`, quand les crons sont coupés ou quand GitHub est en panne. La fenêtre de J ferme à J+2 02:00 UTC. Après, la cagnotte passe au lendemain.

1. `pay.ts --plan` dit si J est déjà payé : il répond alors `already-paid`.
2. Calcule le rapport du jour (§2.8). Le vérificateur sort en 0 seulement si une partie est payable et si chaque gateway a listé jusqu'au bout.
3. Fais les trois contrôles manuels du §2.8.
4. Branche le support de la copie hors ligne de la clé résultat. Passe son chemin à `--key`. Débranche-le après.
5. Lance `--dry-run`, puis le paiement, puis `watch`.

Un run GitHub lancé en même temps ne paie pas deux fois. Le contrat refuse le second `pay` du même jour (`DayAlreadyPaid`). Le perdant ne paie que ses frais.

Sur mainnet, passe `--cluster mainnet`. Si le RPC public répond trop souvent 429, ajoute `--rpc <URL>`. Ce RPC doit être en https.

## 5. Incidents

### 5.1 Clé résultat volée

Le voleur peut payer qui il veut, une fois par jour. Personne ne peut annuler un paiement (C2). `watch` le signale par `payment-mismatch` ou `paid-without-winner`.

1. Fais la rotation tout de suite (§2.9). Chaque jour d'attente expose la cagnotte du jour.
2. Supprime l'ancien secret, puis pose le nouveau.
3. Vérifie que l'ancienne clé est refusée.
4. Annonce l'incident avec les signatures des paiements détournés.

### 5.2 Clé résultat perdue

On fait la même rotation. Rien n'est perdu entre-temps : un jour non payé laisse sa cagnotte au suivant.

### 5.3 Clé froide volée

Le voleur peut faire une rotation vers une clé à lui. Il tient les deux signatures. Il peut ensuite payer qui il veut. Aucune parade n'existe, car le contrat est immuable. Annonce l'incident tout de suite. C'est pour ça que la clé froide ne touche jamais une machine en ligne.

### 5.4 Jour non payé

| Signe | Cause probable | Action |
|---|---|---|
| `pay.ts` : `no-winner` | aucune partie payable | Rien. La cagnotte passe au lendemain. |
| `watch` : `unpaid` | cron en retard, coupé ou en échec | Lire le run `pay`, puis paiement manuel (§4). |
| `watch` : `incomplete` | gateway en retard ou listing tronqué | Relancer `verify` plus tard. Sinon, §5.5. |
| `watch` : `low-balance` | clé résultat sous 0,05 SOL | (tx) `solana transfer <CLE_RESULTAT> 0.05 --from "$D/deployer.json" -u devnet` |
| `watch` : `payment-not-found` | paiement hors des 10 dernières transactions de `State` | `solana transaction-history "$STATE" -u devnet --limit 50`. Fausse alerte probable (CHAIN-06). |
| `watch` : `report-mismatch` | rapport d'un autre jour | Relancer avec le bon jour. |
| crons arrêtés | règle des 60 jours | `gh workflow enable pay.yml --repo Bombu2026/baton`. Pareil pour les trois autres. |

Personne ne peut payer J après J+2 02:00. La cagnotte reste alors au jour suivant.

### 5.5 Déni de service du listing

Le vérificateur lit les parties du jour sur deux gateways. Un attaquant peut gonfler ce listing.

Ce qui est corrigé :
- La liste ne demande plus que les blocs du jour (V1, WF-01). Les dépôts postés après la clôture ne comptent plus. Ceux en attente ou faits d'avance non plus.
- Une gateway en retard répond `behind`.
- Des parties au score impossible ne bloquent plus le rejeu (V2). Le budget couvre toutes les parties restées en lice.

Ce qui reste ouvert :
- 10 001 dépôts faits pendant le jour bloquent encore le paiement. Le rapport sort avec `complete=false`. `pay.ts` refuse alors de payer.
- Une gateway peut encore écarter ou retarder une partie (V3). La moitié vérificateur de la parade manque.

Que faire :
1. Lis `complete` et les désaccords entre gateways dans le rapport.
2. Si une gateway est en retard, relance `verify` une heure plus tard.
3. Si le listing est saturé, aucune parade manuelle n'existe. Personne ne tranche à la place du vérificateur. Le jour expire et la cagnotte passe au lendemain.
4. Annonce l'incident avec le nombre de dépôts et leurs blocs.

Ne contourne jamais `pay.ts` pour payer un jour incomplet.

### 5.6 Annonce

Le canal n'est pas encore fixé. Une annonce donne le jour, la cause, les signatures et ce qui change ensuite.

## 6. Défauts ouverts

Ils viennent de la revue du 2026-12-08. Les défauts corrigés n'y figurent plus :
- contrat et scripts : RUST-SBF-01 et CHAIN-01 ;
- vérificateur et site : V2, V4 et V6. Le site prend le sel du programme de son réseau (`apps/site/src/services/app-salt.ts`) ;
- workflows : WF-04 et WF-05, avec leurs tests dans `scripts/chain/test/`.

| Id | Gravité | Défaut | Parade d'ici là |
|---|---|---|---|
| V1, WF-01 | CRITICAL, HIGH | 10 001 dépôts faits dans le jour bloquent le paiement | §5.5 |
| V3 | HIGH | une gateway peut écarter une partie | relance, puis annonce |
| V5 | HIGH | `@baton/games` n'exporte pas `calendar` : le jeu suit la rotation | aucun jeu ni règle changé |
| WF-03 | LOW | clé résultat en secret de dépôt, sans environnement | devnet seulement tant que le dépôt est privé |
| WF-06 | LOW | `actions.lock` absent et non vérifié | §2.12 |
| WF-07 | LOW | Bun tourne en CI sans `node_modules` ni `--no-install` | à corriger avant le mainnet |
| CHAIN-02 | LOW | un mint ou un programme peut être payé | contrôle manuel (§2.8) |
| CHAIN-03 | LOW | une clé passée en valeur s'affiche | toujours un chemin |
| CHAIN-04 | LOW | `already-paid` sans signature après une course perdue | lire `State` |
| CHAIN-05 | LOW | rapport sans `network` accepté partout | contrôle manuel (§2.8) |
| CHAIN-06 | LOW | `watch` ne lit que 10 transactions de `State` | `solana transaction-history` |
| V7 | LOW | la sortie `--arweave` varie : le `list=` du mémo est invérifiable | à corriger |
| V8 | LOW | `pay` accepte un rapport `--links` sur devnet et mainnet | `--arweave` seulement |
| POT-01 | LOW | la garde de compilation ignore les constantes dérivées | `cargo test` vert avant tout build |
| POT-02 | LOW | un `rotate` à nonce durable reste valide | jamais de nonce durable |
| RUST-SBF-02 | LOW | `Rent::try_minimum_balance` compile du flottant logiciel | `init` passe en 1 561 CU |
| Sel du site | LOW | les parties jouées avant le changement de sel ne se rejouent plus et disparaissent du classement local | vider le stockage du site dans le navigateur de test |
