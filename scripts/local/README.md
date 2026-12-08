# Répétition locale de la cagnotte

Ces scripts rejouent le système de bout en bout sur un validateur local. Rien ne part sur devnet ni sur mainnet. Le validateur écoute sur 127.0.0.1 et chaque commande nomme ce RPC. La config Solana de la machine pointe vers devnet : aucun script ne la lit.

## Lancer tout

```bash
BATON_LOCAL_DIR=/chemin/de/travail bun scripts/local/rehearse.ts
```

Comptez une minute. Le script remet le ledger à zéro cinq fois. La phase 5 joue j, puis i. Il arrête toujours le validateur à la fin. Il efface aussi les clés jetables du dossier de travail. Les preuves vont dans `$BATON_LOCAL_DIR/evidence/` : `outcomes.json` pour les verdicts, `phases.json` pour les transactions.

Variables :
- `BATON_LOCAL_DIR` : le dossier de travail (ledger, jours, preuves). Par défaut `$TMPDIR/baton-local`.
- `BATON_KEYS_DIR` : les clés devnet. Par défaut `~/.config/solana/baton-devnet`.
- `BATON_POT_SO` et `BATON_POT_SO_SHA256` : un autre binaire de `baton_pot`.

## Les scripts

| Fichier | Rôle |
|---|---|
| `validator.sh start\|stop\|status` | Démarre le validateur 4.x sur un ledger neuf, ou l'arrête. |
| `setup.sh WALLET [JETONS]` | Prépare le validateur comme le sera devnet. |
| `rehearse.ts` | Enchaîne les scénarios et écrit les preuves. |
| `probe.ts` | Lit l'état, lit une transaction ou force un `pay` sans contrôle client. |
| `make-day.ts` | Écrit les parties et les rattachements d'un jour pour le vérificateur. |
| `mint-check.ts` | Compare le mint de test au dump du vrai mint. |

### validator.sh

Le script vérifie le binaire avant de le charger : SHA-256, Machine 0xF7 et Flags 0x3. Il charge Token-2022, l'ATA et MemoSq4 depuis les dumps des tests du contrat, après contrôle de leur hash. Un dump absent se clone depuis devnet.

`baton_pot` se charge par `--upgradeable-program`, avec le deployer comme autorité. C'est l'état qu'aura devnet entre le déploiement et le gel : loader-v3, ProgramData et autorité du deployer. `--bpf-program` aurait donné un programme sans autorité. `solana program show` n'aurait alors rien montré de la vraie situation.

Le jeu de features vient de devnet. `--clone-feature-set` échoue sur cette machine. Le processus du validateur n'ouvre aucune connexion sortante. La CLI, elle, y arrive. Le script lit donc les features de devnet avec la CLI, en lecture seule. Puis il désactive au démarrage chaque feature inactive sur devnet. SBPF v3 et SIMD-0500 sont ainsi actifs. `BATON_CLONE_FEATURE_SET=1` reprend l'option d'origine.

### setup.sh

Le script suit les commandes de `research/plan/launch.md` §7.4, avec le RPC local :
1. airdrops au deployer, à la clé résultat et au gagnant ;
2. mint de test à l'adresse `8NCq…`, avec le nom, le symbole et l'URI du vrai mint ;
3. révocation des autorités de métadonnées, de pointeur et de mint ;
4. comparaison octet par octet avec le dump du vrai mint ;
5. `init` par `scripts/chain/init.ts` ;
6. 0,01 SOL pour `Pot`, puis un don comme le ferait un wallet.

La comparaison masque trois champs : la supply et les deux champs « mint » des extensions, qui pointent vers le compte lui-même. Le script vérifie aussi que ces deux champs pointent bien vers leur compte.

Le don passe par `spl-token transfer --fund-recipient` vers l'adresse de `Pot`. La CLI crée l'ATA de la cagnotte par CreateIdempotent, puis fait un TransferChecked.

## Les scénarios

| Id | Ce qu'on vérifie |
|---|---|
| a | J = aujourd'hui − 2 : `pay.ts` répond `too-late`. Un envoi direct est refusé par le programme avec `TooLate (15)`. |
| b | J = hier sans partie : `pay.ts` répond `no-winner`. Aucune transaction ne part. |
| c | J = hier avec une vraie partie liée au gagnant. Un don tardif arrive. Le gagnant reçoit tout, le mémo on-chain est celui attendu et `last_paid_day` vaut J. |
| d | Relance du même jour : `already-paid`, aucune transaction. |
| e | Deux `pay.ts` en même temps, mêmes octets signés : une seule signature. |
| e2 | Deux `pay.ts` en même temps, prix différents : une seule transaction réussit. |
| f | Rotation en deux signatures hors ligne. L'ancienne clé ne paie plus. La nouvelle paie. |
| g | `watch.ts` sur l'état final : aucune alerte. Avec le rapport d'un autre gagnant : `payment-mismatch`. |
| h | Déploiement puis gel d'un programme jetable, SIMD-0500 actif. |
| i | Un tiers envoie 0,00089088 SOL à l'ATA du gagnant avant le paiement. L'adresse porte alors un compte du System Program sans données. `pay.ts` paie quand même. L'ATA devient un compte Token-2022 et reçoit toute la cagnotte. |
| j | J = hier, avec une partie liée au mint de test, puis une autre liée à l'ID du programme. Les deux adresses sont sur la courbe : le vérificateur les nomme `payable`. `pay.ts` répond `invalid-winner` (exit 1) avant toute signature. `State`, la cagnotte et la clé résultat ne bougent pas (CHAIN-02). |

Le chargement au genesis saute les contrôles du loader. Le scénario h passe donc par `solana program deploy`, puis `set-upgrade-authority --final`.

La partie de c vient du bot du jeu du jour (`packages/games/src/<jeu>/bot.ts`). L'identité invisible naît en mémoire et signe le rattachement. Sa clé privée n'est pas exportable. Le wallet du gagnant naît aussi en mémoire : on ne garde que son adresse.

## Tests

```bash
bun test scripts/local
```

Ils tournent sans réseau ni validateur.
