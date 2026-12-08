# Runbook de la cagnotte

État au 2026-12-08 au soir. Le programme tourne sur devnet depuis 14 h 09. Il tourne depuis sur le binaire du build Docker vérifiable. Le deployer garde l'autorité de mise à jour. Les étapes 2.3 à 2.8, 2.10 et 2.12 sont faites. La vérification OtterSec (2.5) attend un serveur qui réponde. Les preuves sont au §2.13. Rien n'est parti sur mainnet.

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
| solana-verify | 0.6.1 | sur le Mac. Il a écrit la PDA `verify-from-repo` le 2026-12-08 (§2.13). |
| Docker | 29.6.1 | sur le Mac. `solana-verify build` en a besoin. |
| gh-actions-lock | v0.5.1 | épinglé par son SHA-256 dans `ci.yml`. Voir §2.12. |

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

Le job `sign` de `pay.yml` lit le secret `BATON_RESULT_KEY_DEVNET`. Il le lit dans l'environnement `pay`, limité à `main` (§2.12). Cette commande convertit la keypair en base58. Elle la passe à `gh` par un tube. Rien ne s'affiche. Rien ne s'écrit sur le disque.

```bash
bun -e 'import { base58Encode } from "@baton/engine"; const bytes = Uint8Array.from(JSON.parse(await Bun.stdin.text())); if (bytes.length !== 64) process.exit(2); process.stdout.write(base58Encode(bytes));' \
  < "$D/result.json" | gh secret set BATON_RESULT_KEY_DEVNET --env pay --repo Bombu2026/baton
```

Lance-la depuis la racine du dépôt : Bun y trouve l'alias `@baton/engine`. N'oublie jamais `--env pay`. Un secret d'environnement prime sur un secret de dépôt du même nom. Une rotation posée au niveau du dépôt n'atteindrait jamais `sign` : il signerait avec l'ancienne clé. `State` la refuserait (CI-01). La copie de dépôt doit donc disparaître :

```bash
gh secret list --env pay --repo Bombu2026/baton      # BATON_RESULT_KEY_DEVNET doit y être
gh secret delete BATON_RESULT_KEY_DEVNET --repo Bombu2026/baton
```

La clé résultat mainnet n'entre jamais dans un secret de dépôt. Elle ne vivra que dans l'environnement `pay` (§3.1).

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
- `solana-verify build` compile dans Docker en linux/amd64, avec cargo-build-sbf 4.3.0. Le Mac est en arm64. Depuis le 2026-12-08, le binaire de référence pour déployer est ce build Docker vérifiable. Lui seul donne le hash que la vérification OtterSec recalcule. Lance `tests-svm` sur lui avant `write-buffer` : `BATON_POT_SO=$PWD/../target/deploy/baton_pot.so`.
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
jq '{day, network, complete: (.complete and (.source == null or .source.complete)), blocked, payable: .payable.wallet, digest}' "$R"
bun scripts/chain/pay.ts --plan --cluster devnet --day "$J" --result "$R"
bun scripts/chain/pay.ts --cluster devnet --day "$J" --result "$R" --key "$D/result.json" --dry-run
bun scripts/chain/pay.ts --cluster devnet --day "$J" --result "$R" --key "$D/result.json"
bun scripts/chain/watch.ts --cluster devnet --day "$J" --result "$R"
```

`--plan` doit répondre `ready`. `--dry-run` donne les CU. Le paiement répond `paid` avec le montant. `watch` répond `ok`.

`pay.ts` fait lui-même trois contrôles avant toute signature :
- `network` vaut le cluster payé (CHAIN-05).
- Le rapport vient de `--arweave`. Sur devnet, un rapport `--links` ne passe qu'avec `--allow-file-report`. Sur mainnet, jamais (V8).
- Le gagnant est un wallet : un compte absent, ou un compte du System Program non exécutable et sans données. Un mint ou un programme est refusé (CHAIN-02).

| Réponse de `pay.ts` | Code | Sens |
|---|---|---|
| `paid` | 0 | payé |
| `already-paid` | 0 | J est déjà payé |
| `too-early`, `too-late` | 0 | hors de la fenêtre de J |
| `no-winner` | 0 | aucune partie payable. La cagnotte passe au lendemain. |
| `saturated` | 0 | plus de 10 000 items dans le jour. Personne n'est payé. La cagnotte passe au lendemain (§5.5). |
| `empty-pot` | 0 | cagnotte vide. J reste payable. |
| `ready`, `dry-run` | 0 | plan ou simulation |
| refus ou échec | 1 | rapport incomplet, gagnant invalide, simulation fausse ou trois blockhash expirés |
| argument faux | 2 | rien n'a été lu ni envoyé |

Deux runs peuvent se croiser. Le perdant relit `State`. Il répond `already-paid` avec la signature du paiement gagnant, détail `paid by another run`.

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

Le dépôt `Bombu2026/baton` est public. Six workflows y tournent. Quatre règlent le jour : `verify`, `pay`, `watch` et `archive`. `ci` contrôle le code. `pages` publie le site.

1. Variable de dépôt `BATON_CLUSTER` à `devnet`. Sans elle, les workflows prennent devnet.
2. Repasse sur les réglages ci-dessous après chaque changement de workflow.
3. Environnement `pay`, limité à la branche `main`. Le job `sign` y entre seul, avec `deployment: false`. Le secret `BATON_RESULT_KEY_DEVNET` y vit (§1.3).
4. Aucun secret de dépôt `BATON_RESULT_KEY_DEVNET`. S'il existe, supprime-le (§1.3, CI-01).
5. Environnement `github-pages`, limité à `main`, avec l'approbation de Sébastien. Chaque push sur `main` construit le site devnet. Le job `deploy` attend cette approbation. Le site vit sous `https://bombu2026.github.io/baton/`. Vite construit avec `base: './'` : chaque fichier se lie par un chemin relatif.
6. Aucune règle de `main` n'exige un check ni une pull request. `archive` commite sur `main` avec le jeton du job. Ce commit ne lance aucun workflow, donc aucun check. Une telle règle le refuserait (CI-03). Le job `archive` le dit alors dans son erreur.

`ci.yml` contrôle chaque push sur `main` et chaque pull request. Il ne lit aucun secret. Il n'entre dans aucun environnement. Ses droits sont en lecture seule. Deux jobs :
- `lockfile` installe gh-actions-lock v0.5.1. Il contrôle son SHA-256, puis lance `gh actions-lock --verify` (WF-06).
- `test` installe Bun 1.4.2 au SHA-256 épinglé. Il lance `bun install --frozen-lockfile`, puis `tsc`, puis `bun test` (WF-07).

Les workflows du jour lancent Bun avec `--no-install` : aucun job ne télécharge de paquet.

Le lockfile des actions ne s'écrit jamais à la main. Regénère-le après tout changement d'action :

```bash
gh extension install github/gh-actions-lock --pin v0.5.1
gh actions-lock            # écrit .github/workflows/actions.lock
gh actions-lock --verify   # le contrôle de ci.yml
```

| Workflow | Déclencheur UTC |
|---|---|
| `verify` | 02:07, 03:43 et 06:19 |
| `pay` | dix créneaux de 02:03 à 19:31, listés dans `pay.yml` |
| `archive` | 02:53, 06:27 et 12:13. Le créneau de 02:53 commite souvent sur `main` : fais `git pull --rebase` avant de pousser. |
| `watch` | toutes les 6 h à partir de 03:23 |
| `ci` | chaque push sur `main`, chaque pull request |
| `pages` | chaque push sur `main`, puis l'approbation |

Sur un dépôt public, GitHub coupe les crons après 60 jours sans activité. Le job `keepalive` d'`archive` les réactive chaque jour (WF-05). On ignore si cet appel remet le compteur à zéro. Un workflow coupé à la main reste coupé.

### 2.13 Journal du devnet

Premier passage le 2026-12-08, de 14 h 05 à 14 h 15. On a comparé les octets à chaque étape.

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

Premiers runs GitHub, lancés à la main vers 14 h 25, quand le dépôt était encore privé :

| Workflow | Conclusion | Sortie |
|---|---|---|
| `verify` jour 20794 | succès | `complete: true`, aucun gagnant payable sur Arweave |
| `pay` sans jour | succès | `already-paid`, job `sign` sauté, le secret n'est pas lu |
| `watch` sans jour | échec voulu | `paid-without-winner` : 20794 a été payé depuis le mode fichiers, Arweave ne publie aucun gagnant |

Les crons `watch` de 15:23 et 21:23 UTC lèvent la même alerte le 8 décembre. Elle cesse à 02:00 UTC, quand la fenêtre passe au jour 20795.

Le gagnant est le deployer : on n'a pas créé de clé de plus. Le rapport vient du mode fichiers (`make-day.ts` puis `--links`), pas d'Arweave.

Suite du 2026-12-08, sur le Mac :

| Étape | Résultat |
|---|---|
| 2.2 Build Docker | `solana-verify build` a produit le binaire vérifiable. Il devient le binaire de référence pour déployer. |
| Upgrade | Le programme devnet tourne sur ce binaire. Son hash exécutable est `3799f167…`. |
| 2.5 PDA | `verify-from-repo` a écrit la PDA de vérification `5aswp5D5…`. |
| 2.5 Jobs OtterSec | Chaque `remote submit-job` a échoué côté serveur : 504, puis 503. Aucun log n'est revenu. La vérification publique reste à faire. |
| 2.10 Gel | Gel répété sur le programme jetable `G1Fs52uh…`. `solana program show` lit `authority: none`. |
| 2.12 Automates | Le dépôt est public. Les six workflows tournent. L'environnement `pay` porte le secret. `pages` attend l'approbation de Sébastien. |

Il reste :
1. Relancer `remote submit-job` quand le serveur d'OtterSec répond, puis lire le job.
2. Supprimer le secret de dépôt `BATON_RESULT_KEY_DEVNET` (§1.3).
3. Fermer les buffers (2.11).
4. Payer un jour depuis des dépôts Arweave.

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
| `pay.ts` ou `watch` : `saturated` | plus de 10 000 items dans le jour | §5.5. Personne n'est payé. |
| `watch` : `unpaid` | cron en retard, coupé ou en échec | Lire le run `pay`, puis paiement manuel (§4). |
| `watch` : `incomplete` | gateway en retard ou listing tronqué. Sur un jour payé, `watch` ne compare alors pas le paiement. | Relancer `verify` plus tard. Sinon, §5.5. |
| `watch` : `low-balance` | clé résultat sous 0,05 SOL | (tx) `solana transfer <CLE_RESULTAT> 0.05 --from "$D/deployer.json" -u devnet` |
| `watch` : `payment-not-found` | paiement hors des 1 000 dernières transactions de `State` | `solana transaction-history "$STATE" -u devnet --limit 2000` |
| `watch` : `report-mismatch` | rapport d'un autre jour | Relancer avec le bon jour. |
| crons arrêtés | règle des 60 jours | `gh workflow enable pay.yml --repo Bombu2026/baton`. Pareil pour les trois autres. |

Personne ne peut payer J après J+2 02:00. La cagnotte reste alors au jour suivant.

### 5.5 Déni de service du listing

Le vérificateur lit les parties du jour sur deux gateways. Un attaquant peut gonfler ce listing.

Ce qui est corrigé :
- La liste ne demande plus que les blocs du jour (V1, WF-01). Les dépôts postés après la clôture ne comptent plus. Ceux en attente ou faits d'avance non plus.
- Une gateway en retard répond `behind`.
- Des parties au score impossible ne bloquent plus le rejeu (V2). Le budget couvre toutes les parties restées en lice.

- Une partie listée par une seule gateway ne compte que si un rejeu l'a trouvée valide (STORAGE-VERIFIER-01 et 02). Un faux jamais rejoué ne bloque plus le paiement.
- Un nœud qu'aucune gateway ne sait lire rend le jour incomplet et se nomme `unreadable` dans `source.rejected` (STORAGE-VERIFIER-03).

Ce qui reste ouvert :
- 10 001 dépôts faits pendant le jour saturent le listing. Le rapport sort avec `blocked: "saturated"` et un digest fixe. Personne n'est payé. `pay.ts` répond `saturated` en sortie 0. `watch` lève l'alerte `saturated`. `archive` garde le rapport.
- Une gateway peut encore bloquer un jour quand l'écart entre gateways peut changer le payé (V3). Le jour reste incomplet et n'est pas payé.

Que faire :
1. Lis `complete`, `blocked` et les désaccords entre gateways dans le rapport.
2. Si une gateway est en retard, relance `verify` une heure plus tard.
3. Si le listing est saturé, aucune parade manuelle n'existe. Personne ne tranche à la place du vérificateur. Le jour expire et la cagnotte passe au lendemain.
4. Annonce l'incident avec le nombre de dépôts et leurs blocs.

Ne contourne jamais `pay.ts` pour payer un jour incomplet.

### 5.6 Annonce

Le canal n'est pas encore fixé. Une annonce donne le jour, la cause, les signatures et ce qui change ensuite.

## 6. Défauts ouverts

État au 2026-12-08 au soir. Seuls les défauts encore ouverts figurent ici. Le code et ses tests portent les corrections. Le journal git les date.

| Id | Gravité | Défaut | Parade d'ici là |
|---|---|---|---|
| V1, WF-01 | CRITICAL, HIGH | 10 001 dépôts dans le jour saturent le listing. Personne n'est payé ce jour-là. La cagnotte passe au lendemain. | §5.5. La parade de fond attend la décision de Sébastien : une voie pour les joueurs connus, ou des dépôts payants. |
| V3 (résidu) | MEDIUM | Une seule gateway peut bloquer un jour quand l'écart entre gateways peut changer le payé. Le jour reste incomplet et n'est pas payé. | relancer `verify`, puis annoncer (§5.4) |
| CI-01, WF-03 | LOW | Le secret de dépôt `BATON_RESULT_KEY_DEVNET` existe encore. Une rotation posée au niveau du dépôt n'atteindrait pas `sign`. | le supprimer depuis le Mac (§1.3). Le proxy de la session cloud refuse l'API des secrets. |
| CI-02 | LOW | Aucune règle ne protège `main`. Qui peut pousser sur `main` peut lancer `sign`, donc la clé résultat devnet. | Sébastien seul a l'écriture. Une règle casserait `archive` (CI-03, §2.12). Pour le mainnet, la clé résultat sort de GitHub ou `archive` commite ailleurs. |
| P1 | LOW | `bombu2026.github.io` est une seule origine pour tous les sites du compte. La clé invitée du site devnet est dans `localStorage`. Un autre site du compte pourrait la lire. | aucun autre site du compte ne lance de script. Le mainnet aura sa propre origine. |
| SITE-02 | LOW | Le trafic honnête d'un jour chargé peut approcher le seuil de 10 000 dépôts. | suivre le nombre d'items listés par `verify` |
| POT-01 | LOW | La garde de compilation ne lie pas les constantes dérivées au programme. | `build.sh` lance `constants_derivation.rs` avant tout build. `cargo test` vert avant tout build (§3.2). |
| POT-02 | LOW | un `rotate` à nonce durable reste valide | jamais de nonce durable |
| RUST-SBF-02 | LOW | `Rent::try_minimum_balance` compile du flottant logiciel | `init` passe en 1 561 CU |
| Sel du site | LOW | les parties jouées avant le changement de sel ne se rejouent plus et disparaissent du classement local | vider le stockage du site dans le navigateur de test |

SITE-03, SITE-04 et SITE-05 ne sont définis nulle part dans le dépôt. Personne ne les a contrôlés.
