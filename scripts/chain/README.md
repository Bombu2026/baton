# Scripts de la cagnotte

Ces scripts parlent au programme `baton_pot` à travers `@baton/chain`. Ils n'ajoutent aucune dépendance npm. Chacun écrit un JSON sur stdout. Une clé se charge toujours par son chemin. Aucun script ne l'affiche.

Les options de clé ne ressortent jamais, même en erreur. Ce sont `--key`, `--payer`, `--cold-key` et `--new-key`. `runEntry` les remplace par `[redacted]` sur stdout et sur stderr. Il prend le mot qui suit l'option tel qu'il est tapé. Un fichier de clé illisible donne `KeyFileError: key file unreadable`, sans le chemin ni le message du système (CHAIN-03).

## Les quatre scripts

| Commande | Rôle |
|---|---|
| `bun run chain:pay` | Paie le gagnant du jour J, ou dit pourquoi pas. |
| `bun run chain:watch` | Lit l'état. Sort en 1 sur une alerte. |
| `bun run chain:init` | Crée `State`, une seule fois. Le deployer paie. |
| `bun run chain:rotate` | Remplace la clé résultat en deux signatures hors ligne. |

Codes de sortie :
- 0 : tout va bien, ou il n'y a rien à faire ;
- 1 : un refus ou un échec ;
- 2 : un argument faux.

### pay

```bash
bun scripts/chain/pay.ts --cluster devnet --day 20794 --result result.json --key ~/.config/solana/baton-devnet/result.json
```

- `--result` prend la sortie du vérificateur pour J.
- `--key` prend le chemin d'un fichier qui contient la clé. Ce fichier tient un tableau JSON de la CLI Solana ou les 64 octets en base58. Le base58 est la forme d'un secret GitHub. Ne donne jamais la clé elle-même à la place du chemin.
- `--plan` vérifie tout sans clé. Il répond `ready` ou donne la raison.
- `--dry-run` simule le paiement. Il n'envoie rien.
- `--allow-file-report` accepte sur devnet un rapport fait avec `--links`. Il est refusé sur mainnet.

Le script contrôle d'abord le rapport. Il refuse un rapport d'un autre jour avec `report-mismatch` (exit 1). Il refuse aussi :
- sur devnet et mainnet, un rapport qui nomme un autre réseau (CHAIN-05) ;
- sur mainnet, tout rapport sans `network` ou sans `source`. Le rapport doit venir de `--arweave` (V8) ;
- sur devnet, le même rapport sans `--allow-file-report`.

Sur `local`, tout rapport passe. Un rapport `--links` n'a ni `network` ni `source`.

Le script lit ensuite `State`. Si J est déjà payé, il sort en 0 avec `already-paid`. Hors de la fenêtre de J, il sort en 0 avec `too-early` ou `too-late`. Sans gagnant, il sort en 0 avec `no-winner` : la cagnotte passe au lendemain.

Il contrôle ensuite le gagnant : base58 canonique et clé sur la courbe. Il lit aussi le compte à cette adresse. Un compte absent passe. Un compte du System Program sans données passe aussi : c'est un wallet qui a des SOL. Tout autre compte donne `invalid-winner` avant la moindre signature (CHAIN-02) :
- un compte exécutable ;
- un compte dont l'owner n'est pas le System Program ;
- un compte qui porte des données. Un mint ou un programme collé comme wallet ne reçoit donc jamais la cagnotte. `--plan` fait le même contrôle.

Il simule deux fois. La première simulation donne les CU. La seconde porte la limite finale, à 20 % au-dessus. Le script vérifie les comptes simulés : l'ATA du gagnant, `State` à J et la cagnotte vide. Avant la simulation, une ATA absente compte pour zéro jeton. Une ATA pré-financée en SOL par un tiers aussi. C'est un compte du System Program sans données, que CreateIdempotent transforme en ATA. Puis il envoie avec `maxRetries: 0`. Si le blockhash expire, il relit `State` et reconstruit la transaction. Le prix des CU double à chaque reconstruction.

Deux runs peuvent se croiser. Le script trouve alors J payé en cours de route. Il lit l'historique de `State` pour y chercher le `pay` de J (CHAIN-04) :
- c'est une de ses transactions expirées, passée quand même : il répond `paid` avec sa signature ;
- c'est un autre run : il répond `already-paid` avec la signature du vrai paiement ;
- l'historique ne le montre pas ou ne répond pas : `already-paid`, sans signature, avec la raison dans `detail`.

Le mémo tient en 143 octets :

```text
baton/pay/v1 day=20794 list=<SHA-256 du fichier du vérificateur, base64url> digest=<empreinte du vérificateur>
```

### watch

```bash
bun scripts/chain/watch.ts --cluster devnet --day 20794 --result result.json
```

Il lève une alerte dans ces cas :
- J n'est pas payé à C+3h alors qu'un gagnant existe ;
- la clé résultat a moins de 0,05 SOL (`--min-lamports` pour changer le seuil) ;
- le paiement on-chain ne va pas à l'ATA du gagnant publié ;
- le mémo on-chain porte une autre empreinte ;
- le rapport vise un autre jour, ou un autre réseau que le cluster.

Pour trouver le paiement, `watch` lit l'historique de `State` par pages de 100, du plus récent au plus ancien (CHAIN-06). Il saute sans les lire les transactions postérieures à la fenêtre de J. Il s'arrête à la première transaction antérieure à son ouverture. Une marge de 10 minutes couvre l'écart entre `blockTime` et l'horloge du programme. Il lit 1 000 signatures au plus. Au-delà, il lève `payment-not-found`. Un tiers qui veut cacher le paiement doit donc envoyer plus de 1 000 transactions sur `State` pendant la fenêtre.

### rotate

Les quatre étapes doivent se suivre vite. Un blockhash vit environ une minute. Il n'y a pas de nonce durable.

```bash
bun scripts/chain/rotate.ts blockhash --cluster devnet
bun scripts/chain/rotate.ts sign-cold --cluster devnet --new-result <ADRESSE> --cold-key <FICHIER> --blockhash <HASH>
bun scripts/chain/rotate.ts sign-new --cluster devnet --new-key <FICHIER> --tx <BASE64>
bun scripts/chain/rotate.ts send --cluster devnet --tx <BASE64>
```

La nouvelle clé vérifie le message avant de signer. Elle refuse une rotation vers une autre clé. Elle refuse aussi un message que la clé froide n'a pas signé.

## Les clusters

- `devnet` prend les clés gravées dans `abi.json`.
- `mainnet` est refusé tant que `abi.json` porte des clés de substitution.
- `local` prend le build devnet. Il ne parle qu'à 127.0.0.1, localhost ou [::1].

## Les workflows

| Fichier | Secret | Rôle |
|---|---|---|
| `verify.yml` | aucun | Calcule la sortie du vérificateur du jour clos. La publie en artefact. |
| `pay.yml` | `BATON_RESULT_KEY_DEVNET`, job `sign` seul | `compute` calcule et planifie sans secret. `sign` relit tout et paie. |
| `watch.yml` | aucun | Échoue sur une alerte. GitHub prévient alors par mail. |

Bun s'installe par `.github/actions/setup-bun`. L'action télécharge la version 1.4.2 et vérifie son SHA-256 avant de l'ouvrir.

Tant que le dépôt est privé, `pay.yml` refuse mainnet. Le job `sign` refuse tout cluster autre que devnet.

### Le secret

Le secret `BATON_RESULT_KEY_DEVNET` contient la clé résultat devnet en base58 (64 octets). Tu le crées toi-même dans les réglages du dépôt. Ne le colle jamais dans un fichier du dépôt.

### Le lockfile des actions

L'extension n'est pas installée sur cette machine. Le fichier `.github/workflows/actions.lock` n'existe donc pas encore. On ne l'écrit jamais à la main. Commandes à lancer à la racine du dépôt :

```bash
gh extension install github/gh-actions-lock
gh actions-lock --no-fix   # rapport, sans rien écrire
gh actions-lock            # écrit .github/workflows/actions.lock
gh actions-lock --verify   # contrôle, à lancer aussi en CI
```

L'action locale `setup-bun` n'appelle aucune action distante. L'extension l'accepte donc telle quelle.

## Tests

```bash
bun test scripts/chain
```

Les tests tournent sans réseau. Un faux nœud JSON-RPC applique les règles du contrat. Il sait aussi porter un mint ou un programme, paginer l'historique et taire les statuts comme un nœud en retard. Les clés naissent en mémoire. `test/workflows.test.ts` lit les YAML et vérifie les règles des workflows.
