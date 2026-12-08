# ECC : inventaire pour baton

Inventaire fait le 2026-12-07 en lecture seule. Rien n'a été activé ni modifié. Ni `ecc-toggle.sh on|off` ni `ecc-verify.ts` n'ont tourné. Seul `ecc-toggle.sh status` a été lancé : il répond `plugin=off rules=off`.

Niveaux de confiance : `high` quand le fichier a été lu, `medium` pour une déduction, `low` pour une hypothèse. `unknown` quand la preuve manque.

## 0. Verdict

ECC couvre bien le processus de travail, de la recherche au commit. Il couvre aussi les langages du projet : `rust`, `typescript` et `web` existent dans `rules/`. Il n'a rien de spécifique à Solana ni à Anchor. Pas de rule, pas d'agent, pas de skill d'audit de programme on-chain. Les hooks de qualité ignorent Rust. Le seul contenu Solana utile est la section 9 du skill `security-review`. Ses exemples de code sont fragiles (voir §7).

Trois points demandent une décision du propriétaire avant toute activation (voir §11) :
- la politique de modèles d'ECC (Sonnet et Haiku) contredit la règle Opus de `~/.claude/CLAUDE.md` hors cantu ;
- les commits de checkpoint du TDD contredisent la règle « pas de commit sans demande » ;
- plusieurs rules web supposent un serveur (nonce CSP par requête, en-têtes HTTP, rate limiting). Un site statique sur IPFS ne peut pas les tenir à la lettre.

## 1. Version et état local

| Élément | Valeur | Source |
|---|---|---|
| Version | 2.2.3 (publiée le 2026-10-01 selon `CHANGELOG.md`) | `VERSION`, `plugin.json` |
| Commit local | `b38be6a7f6350964d59328b52f0624e1d1d552d1` du 2026-10-29 (merge PR #3809) | `git log -1` |
| Dépôt | `https://github.com/affaan-m/ECC` | `git remote -v` |
| Checkout marketplace | `~/.claude/plugins/marketplaces/ecc` | |
| Cache installé | `~/.claude/plugins/cache/ecc/ecc/2.2.3`, scope `user`, installé le 2026-11-03, même commit | `installed_plugins.json` |
| État global | plugin `"ecc@ecc": false` dans `~/.claude/settings.json`, rules rangées dans `~/.claude/rules-off/ecc/{common,typescript}` | `ecc-toggle.sh status` |
| Options hooks au scope user | `pluginConfigs.ecc@ecc.options` : `hooks_enabled: true`, `hook_profile: "standard"` | `~/.claude/settings.json` |
| Inventaire annoncé | 71 agents, 314 skills, 98 commandes | `AGENTS.md`, `SOUL.md`, `plugin.json` |

Le commit local contient des changements postérieurs à 2.2.3 (section `Unreleased` du changelog).

## 2. Le processus imposé, étape par étape

Le fil vient de `rules/common/development-workflow.md`. Les détails viennent des autres rules et du skill `orch-pipeline`.

| # | Étape | Ce qui est exigé | Rule ou fichier source |
|---|---|---|---|
| 0 | Recherche et réutilisation | Obligatoire avant tout nouveau code. D'abord `gh search repos` et `gh search code`. Puis Context7 ou la doc du fournisseur. Exa seulement si ça ne suffit pas. Fouiller npm, PyPI et crates.io avant d'écrire un utilitaire. Préférer porter une solution éprouvée. | `common/development-workflow.md` §0, `common/patterns.md` (skeleton projects) |
| 0 bis | Taille de la tâche | Classer en trivial, small, standard ou large. Tout ce qui touche la sécurité ou une API publique est au moins standard. | skill `orch-pipeline` (Step 0) |
| 1 | Plan | Agent `planner`. Documents avant le code : PRD, architecture, system_design, tech_doc, task_list. Dépendances, risques et phases. | `common/development-workflow.md` §1, `common/agents.md` |
| 1 bis | Gate 1 | Présenter la task_list. Aucun code avant l'accord de l'utilisateur. `/plan` dit aussi « WAIT for user CONFIRM ». | skill `orch-pipeline`, `commands/plan.md` |
| 2 | TDD | Agent `tdd-guide`. Test d'abord (RED), on le lance et il échoue. Code minimal (GREEN), on relance et il passe. Puis refactor. Puis couverture d'au moins 80 %. | `common/testing.md`, `common/development-workflow.md` §2 |
| 2 bis | Preuves TDD | Un commit de checkpoint par étape (RED, GREEN, refactor) si le dépôt est sous git. Un rapport `*.tdd.md` qui liste ce que chaque test garantit. | skill `tdd-workflow` (Git Checkpoints, Step 8) |
| 3 | Revue de code | Agent `code-reviewer` juste après l'écriture. CRITICAL et HIGH corrigés. MEDIUM si possible. Revue du langage en plus (`rust-reviewer`, `typescript-reviewer`). | `common/code-review.md`, `common/development-workflow.md` §3 |
| 4 | Revue de sécurité | Stop et agent `security-reviewer` sur un code sensible. Sont visés : auth, entrées utilisateur, requêtes, fichiers, API externes, crypto et argent. Check-list obligatoire avant tout commit. | `common/security.md`, `common/code-review.md` (Security Review Triggers) |
| 5 | Vérification | Six phases : build, types, lint, tests avec couverture, recherche de secrets et de `console.log`, revue du diff. Rapport PASS ou FAIL. | skill `verification-loop` (remplace `/verify`) |
| 6 | Commit | Conventional commits. Un commit par changement logique. Gate 2 : diff et messages présentés, pas de commit sans confirmation. | `common/git-workflow.md`, skill `orch-pipeline` |
| 7 | PR | Lire tout l'historique de la branche. `git diff base...HEAD`. Résumé complet avec plan de test. `push -u` pour une nouvelle branche. | `common/git-workflow.md` |
| 8 | Avant la revue humaine | CI verte, conflits résolus, branche à jour. | `common/development-workflow.md` §5, `common/code-review.md` |
| 9 | Savoir | Notes perso en mémoire auto. Savoir d'équipe dans la doc du projet. Demander avant de créer un nouveau fichier racine. | `AGENTS.md` (Development Workflow §4) |

## 3. Les règles impératives

| Règle | Valeur | Source |
|---|---|---|
| Couverture de tests | 80 % minimum. `tdd-guide` exige 80 % en branches, fonctions, lignes et statements. | `common/testing.md`, `agents/tdd-guide.md` |
| Types de tests | Unitaires, intégration et E2E, tous les trois obligatoires | `common/testing.md` |
| TDD | Obligatoire : test d'abord, échec vérifié, code minimal, succès vérifié | `common/testing.md` |
| Test qui échoue | Corriger le code, pas le test, sauf si le test est faux | `common/testing.md` |
| Structure de test | AAA (Arrange, Act, Assert), noms qui décrivent le comportement | `common/testing.md` |
| Immutabilité | CRITICAL : toujours créer un nouvel objet, ne jamais muter | `common/coding-style.md` |
| Taille de fichier | 200 à 400 lignes en général, 800 au plus (plafond souple, exception justifiée permise) | `common/coding-style.md`, `common/code-review.md` |
| Taille de fonction | Moins de 50 lignes | `common/coding-style.md` |
| Imbrication | 4 niveaux au plus, retours anticipés | `common/coding-style.md` |
| Organisation | Par fonctionnalité ou domaine, pas par type | `common/coding-style.md` |
| Principes | KISS, DRY, YAGNI | `common/coding-style.md` |
| Erreurs | Gérées à chaque niveau, jamais avalées | `common/coding-style.md` |
| Entrées | Validées aux frontières, par schéma, échec rapide | `common/coding-style.md` |
| Valeurs en dur | Interdites, constantes nommées | `common/coding-style.md` |
| Debug | Pas de `console.log` en production | `common/code-review.md`, `typescript/coding-style.md` |
| Secrets | Jamais en dur. Variables d'environnement ou gestionnaire de secrets. Vérifiés au démarrage. Rotation si exposés. | `common/security.md` |
| Check-list avant commit | Secrets, entrées validées, injection SQL, XSS, CSRF, authz, rate limiting, messages d'erreur | `common/security.md` |
| Incident de sécurité | Stop, `security-reviewer`, corriger les CRITICAL, rotation, chercher les cas semblables | `common/security.md` |
| Sévérités | CRITICAL bloque le merge. HIGH avertit. MEDIUM informe. LOW est optionnel. | `common/code-review.md` |
| Commits | `<type>: <description>`, types feat, fix, refactor, docs, test, chore, perf, ci | `common/git-workflow.md` |
| Co-Authored-By | Les installs gérés par ECC mettent `includeCoAuthoredBy: false` | `common/git-workflow.md` |
| Agents | Usage proactif sans demande. Exécution parallèle pour les tâches indépendantes. Le parent récupère toujours les résultats des enfants. | `common/agents.md` |
| Permissions | Jamais `--dangerously-skip-permissions`. Utiliser `permissions.allow`. | `common/hooks.md` |
| Suivi | TodoWrite pour les tâches en plusieurs étapes | `common/hooks.md` |
| Contexte | Éviter les derniers 20 % de la fenêtre pour les gros chantiers | `common/performance.md` |
| Modèles | Haiku pour les workers, Sonnet pour le code, Opus pour l'architecture | `common/performance.md` (upstream) |
| Build cassé | `build-error-resolver`, correction pas à pas | `common/performance.md` |
| Patterns | Repository pattern, enveloppe de réponse API (success, data, error, meta) | `common/patterns.md` |
| Hooks git | Interdit de contourner les hooks git (`--no-verify`, `core.hooksPath`) | hook `pre:bash:block-no-verify` |
| Configs de lint | Interdit de modifier une config de lint ou de format existante | hook `pre:config-protection` |

Priorité : une rule de langage l'emporte sur `common` en cas de conflit (`rules/README.md`).

## 4. Les langages couverts par rules/

Il y a 22 dossiers :

```text
angular arkts common cpp csharp dart fsharp golang java kotlin nuxt
perl php python react react-native ruby rust swift typescript vue web
```

Pas de `solana`, `anchor`, `solidity` ni `wasm`.

Le chargement suit le frontmatter `paths:`. Les fichiers de `common/` n'en ont pas : ils sont chargés à chaque session. Les fichiers de langage ne se chargent que sur un fichier qui correspond.

### rules/rust (pertinent, `paths: **/*.rs`, plus `**/Cargo.toml` pour hooks.md)

- `cargo fmt` avant chaque commit. `cargo clippy -- -D warnings`. Ligne de 100 caractères.
- `let` par défaut, `let mut` seulement si besoin. `Cow` quand l'allocation est optionnelle.
- Jamais `unwrap()` en production. `thiserror` pour une bibliothèque, `anyhow` pour une application.
- Emprunter par défaut. Pas de `clone` pour calmer le borrow checker.
- Visibilité privée par défaut, `pub(crate)` pour le partage interne.
- Chaque bloc `unsafe` porte un commentaire `// SAFETY:`.
- `cargo audit`, `cargo deny check`, `cargo tree` pour les dépendances.
- Match exhaustif sans `_` sur les enums métier. Newtypes. Machines à états en enum.
- Tests : `#[cfg(test)]` dans le fichier, intégration dans `tests/`. rstest, proptest, mockall.
- Couverture 80 % avec `cargo llvm-cov --fail-under-lines 80`.
- Hooks recommandés (pas fournis) : `cargo fmt`, `cargo clippy`, `cargo check` après édition.

### rules/typescript (pertinent, `paths: **/*.ts, **/*.tsx, **/*.js, **/*.jsx`)

- Types explicites sur les API publiques. `interface` pour les objets, `type` pour les unions. Unions de littéraux plutôt qu'`enum`.
- Pas de `any`, `unknown` puis rétrécissement.
- Mise à jour immuable par spread et `Readonly`.
- Validation par Zod. Pas de `console.log`.
- Secrets par variable d'environnement avec erreur si absent.
- E2E en Playwright via l'agent `e2e-runner`.
- Hooks attendus : Prettier, `tsc`, alerte `console.log` (fournis par le plugin, voir §8).

### rules/web (utile en partie)

Les `paths:` couvrent `*.css`, `*.scss`, `*.sass`, `*.less`, `*.html`, `*.tsx`, `*.jsx`, `*.vue` et `*.svelte`. Ils ne couvrent pas `*.ts`. Le code de jeu canvas en `.ts` ne reçoit donc que les rules typescript.

- Sécurité : CSP en production avec nonce par requête. Pas de `innerHTML` non assaini. SRI pour les CDN. En-têtes HSTS, `X-Frame-Options` et `Permissions-Policy`.
- Performance : LCP < 2,5 s, INP < 200 ms, CLS < 0,1. Budget JS de 80 à 300 Ko gzip selon la page. Deux polices au plus. Animation sur `transform` et `opacity`.
- Tests : régression visuelle à 320, 768, 1024 et 1440 px. Accessibilité. Lighthouse. Chrome, Firefox et Safari.
- Design : politique anti-template, au moins quatre qualités sur dix par surface.
- Hooks recommandés : format, lint, `tsc --incremental` borné par `timeout 60`, garde de 800 lignes, `build` en Stop.

### Les autres dossiers

`react`, `vue`, `nuxt`, `angular` et `react-native` ne servent que si le front adopte ce framework. Les autres ne concernent pas baton.

### La recommandation d'ECC lui-même

`config/project-stack-mappings.json` associe :
| Stack | Rules | Skills | Permissions |
|---|---|---|---|
| Rust | `common`, `rust` | `rust-patterns`, `rust-testing`, `tdd-workflow`, `verification-loop` | `allow` : `cargo build`, `test`, `clippy`, `fmt`, `run` et `check`. `deny` : `cargo publish`. |
| TypeScript | `common`, `typescript` | `coding-standards`, `tdd-workflow`, `verification-loop` | `npx eslint`, `npx prettier`, `npm test`… |

Il n'y a pas d'entrée `web`, `vite` ni Solana.

## 5. Les agents utiles

Nom à utiliser avec le plugin : `ecc:<nom>` en `subagent_type`. Le modèle vient du frontmatter. Au scope user, `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` force Opus. Dans cantu, l'override est levé (voir §9).

| Agent | Modèle | Outils | Rôle pour baton |
|---|---|---|---|
| `ecc:planner` | opus | Read, Grep, Glob | Plan par phases avant le code (Gate 1) |
| `ecc:architect` | opus | Read, Grep, Glob | Décisions d'architecture : comptes du programme, flux de la cagnotte, hébergement |
| `ecc:code-architect` | sonnet | Read, Grep, Glob, Bash | Plan d'implémentation calqué sur le code existant |
| `ecc:tdd-guide` | sonnet | Read, Write, Edit, Bash, Grep | TDD et 80 % de couverture |
| `ecc:code-reviewer` | sonnet | Read, Grep, Glob, Bash | Revue après chaque écriture (« MUST BE USED ») |
| `ecc:security-reviewer` | sonnet | Read, Grep, Glob, Bash | OWASP, secrets, dépendances npm. Rien sur l'on-chain. |
| `ecc:rust-reviewer` | sonnet | Read, Grep, Glob, Bash | Revue Rust. Lance check, clippy, fmt, test, puis `cargo audit` et `cargo deny` s'ils sont installés. |
| `ecc:rust-build-resolver` | sonnet | Read, Write, Edit, Bash, Grep, Glob | Erreurs cargo et borrow checker |
| `ecc:typescript-reviewer` | sonnet | Read, Grep, Glob, Bash | Revue TS du front et des clients |
| `ecc:build-error-resolver` | sonnet | Read, Write, Edit, Bash, Grep, Glob | Build TS cassé, diff minimal |
| `ecc:e2e-runner` | sonnet | Read, Write, Edit, Bash, Grep, Glob | Parcours E2E. Préfère `agent-browser` (install npm global), Playwright en repli. |
| `ecc:commit-reviewer` | sonnet | Read, Grep, Glob, Bash | Message conventional commit à partir du diff indexé |
| `ecc:silent-failure-hunter` | sonnet | Read, Grep, Glob, Bash | Erreurs avalées et replis silencieux |
| `ecc:type-design-analyzer` | sonnet | Read, Grep, Glob | Invariants portés par les types |
| `ecc:pr-test-analyzer` | sonnet | Read, Grep, Glob, Bash | Qualité de la couverture d'une PR |
| `ecc:performance-optimizer` | sonnet | Read, Write, Edit, Bash, Grep, Glob | Boucle de jeu, taille du bundle, fuites mémoire |
| `ecc:a11y-architect` | sonnet | Read, Write, Edit, Grep, Glob | WCAG 2.2 pour l'interface hors canvas |
| `ecc:code-explorer` | sonnet | Read, Grep, Glob | Cartographie d'un code existant |
| `ecc:refactor-cleaner` | sonnet | Read, Write, Edit, Bash, Grep, Glob | Code mort (knip, depcheck, ts-prune) |
| `ecc:doc-updater` | haiku | Read, Write, Edit, Bash, Grep, Glob | Codemaps et README |
| `ecc:docs-lookup` | haiku | Read, Grep, outils Context7 | Doc à jour. Exige le MCP Context7, absent aujourd'hui. |
| `ecc:opensource-sanitizer` | sonnet | Read, Grep, Glob, Bash | Contrôle avant de publier le dépôt (secrets, données perso) |

Les autres agents ne servent pas ici. Ils visent des langages absents (go, kotlin, java…) ou des domaines absents (santé, réseau, RAG, ML). Restent le marketing et le GAN harness, hors sujet eux aussi.

## 6. Les skills et commandes utiles

Avec le plugin, les skills s'appellent `ecc:<nom>` et les commandes `/ecc:<nom>`. Les commandes `/tdd`, `/e2e` et `/verify` sont retirées : on passe par les skills `tdd-workflow`, `e2e-testing` et `verification-loop`.

### Processus

| Nom | Type | Une ligne |
|---|---|---|
| `search-first` | skill | Chercher paquets, MCP, skills et dépôts GitHub avant d'écrire du code |
| `orch-pipeline` | skill | Le moteur Research, Plan, TDD, Review, Commit avec ses deux gates |
| `orch-build-mvp` | skill et commande | MVP à partir d'une spec, par tranches verticales |
| `orch-add-feature` | skill et commande | Nouvelle fonctionnalité de bout en bout |
| `orch-fix-defect` | skill et commande | Bug reproduit par un test qui échoue, puis corrigé |
| `orch-change-feature`, `orch-refine-code` | commandes | Changer un comportement, ou refactorer sans le changer |
| `orch-review` | commande | Revue multi-agents avec vérification adverse des CRITICAL et HIGH |
| `plan`, `plan-prd`, `prp-prd`, `prp-plan`, `prp-implement` | commandes | PRD puis plan, avec attente de confirmation |
| `feature-dev` | commande | Développement guidé centré sur l'architecture |
| `blueprint` | skill | Plan multi-sessions en étapes de la taille d'une PR |
| `intent-driven-development` | skill | Critères d'acceptation vérifiables avant le code |
| `architecture-decision-records` | skill | ADR numérotés dans `docs/adr/` |
| `tdd-workflow` | skill | TDD, couverture 80 %, checkpoints git, rapport de preuves |
| `verification-loop` | skill | Vérification en six phases et rapport PASS ou FAIL |
| `checkpoint` | commande | Points de contrôle après vérification |
| `quality-gate` | commande | Passe le formateur sur un fichier |
| `git-workflow`, `conventional-commit-review` | skills | Branches et messages de commit |
| `pr`, `prp-commit` | commandes | Commit et PR guidés |

### Sécurité

| Nom | Type | Une ligne |
|---|---|---|
| `security-review` | skill | Check-list générale. Seul contenu Solana : §9 « Blockchain Security (Solana) » sur la signature du wallet et la validation de transaction. |
| `santa-method` / `santa-loop` | skill / commande | Deux relecteurs indépendants doivent valider. Adapté au code de la cagnotte. |
| `gateguard` | skill | Doc du hook GateGuard (§8) |
| `safety-guard` | skill | Modes Careful, Freeze et Guard contre les commandes destructrices. Consultatif. |
| `security-scan` | skill et commande | AgentShield sur `.claude/` (hooks, MCP, permissions) |
| `mcp-dependency-review` | skill | Repère les MCP à version mobile avant de les approuver |
| `defi-amm-security` | skill | Solidity seulement. Les idées se transposent : admin, pause, maths entières, oracle. |
| `llm-trading-agent-security` | skill | Seulement si un agent tient une clé ou signe. Pas le cas prévu. |
| `agent-payment-x402` | skill | Paiements x402 sur Solana via `@solana/kit`. Hors sujet. Note utile : créer l'ATA de façon idempotente. |
| `evm-token-decimals`, `nodejs-keccak256` | skills | EVM seulement. Hors sujet. |

### Rust et tests

| Nom | Type | Une ligne |
|---|---|---|
| `rust-patterns` | skill | Idiomes, ownership, erreurs, traits |
| `rust-testing` | skill | Unitaires, intégration, proptest, couverture `cargo-llvm-cov` |
| `rust-review`, `rust-test`, `rust-build` | commandes | Revue, TDD et réparation de build Rust |
| `build-fix`, `test-coverage`, `refactor-clean` | commandes | Build, trous de couverture, code mort |
| `e2e-testing` | skill | Playwright, Page Object Model, tests instables |
| `browser-qa` | skill | Contrôle UI après déploiement : console, Web Vitals, captures |
| `click-path-audit` | skill | Suit chaque bouton jusqu'à l'état final |
| `ai-regression-testing` | skill | Rattraper les angles morts quand le même modèle écrit et relit |
| `benchmark` | skill | Web Vitals et temps de build avec comparaison avant et après |
| `test-collaboration` | skill | Registre TEST-ID entre exigences, risques et tests |

### Front, jeu et déploiement

| Nom | Type | Une ligne |
|---|---|---|
| `typescript-patterns` | skill | TS strict, unions discriminées, génériques |
| `vite-patterns` | skill | Config Vite, plugins, build |
| `bun-runtime` | skill | Bun comme runtime, bundler et test runner |
| `frontend-design-direction`, `design-system`, `make-interfaces-feel-better` | skills | Direction visuelle, tokens et finitions |
| `accessibility` | skill | WCAG 2.2 AA |
| `frontend-patterns`, `frontend-a11y`, `motion-*` | skills | React et Next seulement. `motion-advanced` exclut lui-même le canvas et WebGL. |
| `deployment-patterns` | skill | CI/CD et Docker. Rien sur IPFS ou Arweave. |
| `canary-watch`, `production-audit` | skills | Surveillance après déploiement, audit de mise en prod |

Il n'existe aucun skill de game dev, de canvas ou de WebGL. Il n'existe rien sur IPFS ni Arweave.

### Contexte et méthode

| Nom | Type | Une ligne |
|---|---|---|
| `agent-sort` | skill | Trie skills, rules et hooks en DAILY ou LIBRARY pour un dépôt donné |
| `context-budget` | skill | Mesure le coût de contexte installé |
| `strategic-compact` | skill | Compacter aux bons moments |
| `configure-ecc`, `ecc-guide`, `project-init` | skill, skill, commande | Réglage, navigation, plan d'onboarding en dry-run |
| `harness-audit` | commande | Score de préparation du dépôt |
| `save-session`, `resume-session`, `learn-eval` | commandes | Sessions et apprentissage |

### À éviter dans baton

- `astra-review`, `multi-*`, `council-multi-model` : ils envoient le code à d'autres fournisseurs (Codex, GPT).
- `model-route` : il route vers Haiku ou Sonnet.
- `gan-build`, `gan-design`, `loop-start` : boucles autonomes sur des agents Sonnet.
- `token-card` : il commite dans le dépôt.
- `auto-update` : il modifie l'installation.

## 7. Ce qui manque pour Solana et Anchor

Constat `high` après recherche par mot sur `agents/`, `skills/`, `rules/` et `commands/` :

- Aucune rule, aucun agent et aucun skill sur Anchor, les PDA ou les CPI.
- Rien sur la validation des comptes : signer, owner, `has_one` et contraintes.
- Rien sur SPL Token ou Token-2022, le rent, les compute units, l'autorité d'upgrade ou le sysvar Clock.
- Rien sur la vérification d'un score off-chain avant un versement on-chain. C'est pourtant le cœur du risque de baton.
- `rust-patterns` et `rust-testing` ne parlent jamais d'overflow ni d'arithmétique `checked_*`.
- `security-reviewer` lance `npm audit` et `eslint --plugin security`. Il ne lance aucun outil Rust.
- Les hooks qualité (`quality-gate`, `stop:format-typecheck`) traitent JS, TS, Go et Python. Rien pour `.rs`.
- `pre:config-protection` ne protège ni `rustfmt.toml`, ni `clippy.toml`, ni `Anchor.toml`.
- Les noms `lib.rs`, `mod.rs` et `main.rs` ont un radical « générique » pour GateGuard. Ils ne profitent jamais du crédit de recherche préalable. En session principale, le premier Edit de chaque session y sera refusé.

Le §9 de `security-review` est faible :
- il décode la clé publique en base64 alors qu'une adresse Solana est en base58 (`high`) ;
- il importe `verify` depuis `@solana/web3.js`, export non vérifié ici (`unknown`) ;
- l'exemple de transaction lit `transaction.to` et `transaction.amount`, qui n'existent pas sur une transaction Solana (`high`). C'est du pseudo-code.

Le §9 vaut surtout pour sa check-list :
- signatures de wallet vérifiées ;
- détails de transaction validés ;
- solde vérifié avant la transaction ;
- aucune signature aveugle.

Pour couvrir ce manque, il faudra une source externe (doc Anchor, guides d'audit Solana) ou une rule maison. Ce choix revient au propriétaire.

Points de friction entre rules web et hébergement statique (`medium`) :
- `web/security.md` exige un nonce CSP par requête. Un site figé sur IPFS ne peut pas en produire. Une CSP par hash dans une balise `meta` est l'alternative probable.
- Les en-têtes HSTS et `X-Frame-Options` dépendent de la passerelle IPFS. Le site ne les contrôle pas.
- `common/security.md` parle d'injection SQL, de CSRF et de rate limiting sur des endpoints. Baton n'a pas de base ni d'API. Ces lignes seront « non applicable » et devront être justifiées.
- Mesurer 80 % de couverture sur un programme compilé en SBF n'est pas direct. `cargo llvm-cov` mesure les tests côté hôte. Le choix de l'outil de test du programme reste à faire.

## 8. Les hooks

### Réglage du profil

| Variable ou réglage | Effet |
|---|---|
| `ECC_HOOKS_ENABLED` (true ou false) | Interrupteur général (défaut true) |
| `ECC_HOOK_PROFILE` (minimal, standard ou strict) | Profil (défaut standard). Valeur invalide → standard. |
| `ECC_DISABLED_HOOKS=id1,id2` | Coupe des hooks précis par leur ID |
| `pluginConfigs.ecc@ecc.options.hook_profile` et `hooks_enabled` | Préférence du plugin, transmise en `CLAUDE_PLUGIN_OPTION_*` |
| `ECC_SESSION_START_MAX_CHARS` (défaut 8000), `ECC_SESSION_START_CONTEXT=off` | Taille du contexte injecté au démarrage |
| `ECC_CONTEXT_MONITOR_COST_WARNINGS=off` | Coupe les estimations de coût (déjà réglé au scope user) |
| `ECC_GOVERNANCE_CAPTURE=1` | Active la capture des événements de gouvernance |
| `ECC_HOOKIFY_ALLOW_TRACKED=1` | Autorise les règles Hookify suivies par git (coupées par défaut) |
| `ECC_HOOK_INPUT_MAX_BYTES`, `ECC_HOOK_INPUT_IDLE_TIMEOUT_MS` | Limites d'entrée des hooks |

Ordre de priorité lu dans `scripts/lib/hook-flags.js` : variable `ECC_*`, puis option du plugin, puis `<racine du plugin>/ecc/setup.json`, puis `standard`.

### Ce qui tourne en profil standard

Lu dans `hooks/hooks.json`, `hooks.metadata.json`, `bash-hook-dispatcher.js` et `posttooluse-dispatcher.js`.

| Moment | ID | Effet |
|---|---|---|
| Avant Bash | `pre:bash:block-no-verify` | Bloque `--no-verify` et `core.hooksPath` (tous profils) |
| Avant Bash | `pre:bash:auto-tmux-dev` | Relance un `dev` (npm, pnpm, yarn, bun) dans une session tmux détachée |
| Avant Bash | `pre:bash:gateguard-fact-force` | GateGuard sur les commandes |
| Avant Write | `pre:write:doc-file-warning` | Avertit sur un `.md` ou `.txt` hors des emplacements standard |
| Avant Edit/Write | `pre:edit-write:suggest-compact` | Propose `/compact` toutes les 50 actions environ |
| Avant tout outil | `pre:observe:continuous-learning` | Journalise l'usage des outils (asynchrone) |
| Avant Edit/Write | `pre:config-protection` | Bloque la modification d'une config de lint ou de format existante. Outils visés : ESLint, Prettier, Biome, Stylelint, markdownlint, Ruff et leurs fichiers ignore. La création reste permise. |
| Avant MCP | `pre:mcp-health-check` | Bloque un appel vers un MCP en panne |
| Avant Edit/Write | `pre:edit-write:gateguard-fact-force` | GateGuard sur les fichiers |
| Avant tout outil, prompt et Stop | `*:hookify-runtime` | Règles Hookify locales du projet (tous profils) |
| PreCompact | `pre:compact` | Sauve l'état avant compaction |
| SessionStart | `session:start`, `plan-canvas-sessions` | Recharge le contexte précédent, détecte le gestionnaire de paquets |
| Après Edit/Write | `post:quality-gate`, `post:edit:design-quality-check`, `post:edit:console-warn`, `post:edit:accumulator` | Format rapide, alerte design générique, alerte `console.log`, liste des fichiers modifiés |
| Après Bash | `post:bash:pr-created`, `post:bash:build-complete`, journaux de commandes | Trace des PR et des builds |
| Après tout outil | `post:session-activity-tracker`, `post:ecc-context-monitor`, `post:ecc-metrics-bridge`, `post:observe` | Suivi d'activité, alertes de contexte, métriques |
| Stop | `stop:format-typecheck` | Biome ou Prettier puis `tsc` sur les fichiers JS/TS modifiés (300 s au plus) |
| Stop | `stop:check-console-log`, `stop:session-end`, `stop:evaluate-session`, `stop:cost-tracker`, `stop:desktop-notify`, `stop:plan-canvas-pending` | Audit `console.log`, sauvegarde de session, extraction de patterns, coûts, notification macOS |
| SessionEnd | `session:end:marker` | Marqueur de fin |

Réservés au profil `strict` : `pre:bash:tmux-reminder`, `pre:bash:git-push-reminder`, `pre:bash:commit-quality`. Le README les présente sans préciser ce profil. Le code fait foi (`high`).

Effets hors du projet, même au scope projet : écritures dans `~/.claude/session-data/`, `~/.claude/metrics/costs.jsonl`, le dossier `homunculus` de l'apprentissage continu et `~/.gateguard/`.

### GateGuard

Un hook PreToolUse qui refuse la première action et exige des faits. Le principe : interroger le modèle sur des faits l'oblige à chercher, alors que l'auto-évaluation ne marche pas.

Ce qu'il exige :

| Cas | Questions |
|---|---|
| Premier Edit d'un fichier de code dans la session | 1. Tous les fichiers qui importent ce fichier (recherche). 2. Les fonctions ou classes publiques touchées. 3. Le schéma des données si le changement en manipule. 4. La consigne de l'utilisateur citée mot pour mot. |
| Edit qui ne touche aucune déclaration publique | Les appels du module qui dépendent du comportement changé, puis la consigne citée |
| Premier Write d'un fichier de code | 1. Les fichiers et lignes qui appelleront ce fichier. 2. La preuve qu'aucun fichier ne fait déjà ce travail (recherche). 3. Le schéma des données si besoin. 4. La consigne citée. |
| Fichier d'instructions (`CLAUDE.md`, `SKILL.md`, `.claude/**`) | Quel outil le lit et quand, ce qui change pour l'agent, aucun doublon |
| Fichier de test | Le comportement testé, les tests existants |
| Prose (`.md`) | Ce qu'il remplace, d'où il sera lié, pourquoi un nouveau fichier |
| Config (`.json`, `.toml`, `.yml`, `.env`) | Quel outil la lit, l'effet du changement, aucun secret en clair |
| Commande destructrice (à chaque fois) | Ce qui sera modifié ou supprimé, un retour arrière en une ligne, la consigne citée |
| Première commande ordinaire de la session | La demande en une phrase, ce que la commande vérifie ou produit. Les commandes en lecture seule passent avant. |

Ce qui passe sans refus :
- une recherche Glob, Grep, `rg` ou `find` qui nomme le radical du fichier dans le tour courant. Elle doit venir d'un message précédent. Read ne compte pas ;
- un changement de commentaire ou d'espaces ;
- un fichier frère créé dans le même tour et le même dossier ;
- un chemin couvert par `GATEGUARD_EXEMPT_GLOBS` ;
- un subagent, sauf sur une cible sensible.

Les cibles sensibles sont toujours refusées au premier contact. Ça vaut aussi dans un subagent. Sont sensibles :
- les fichiers `.env*`, `*.pem`, `*.key`, `id_*`, `credentials*` et `secrets.*` ;
- tout chemin qui contient le segment `auth`, `authn`, `authz`, `security`, `secrets`, `payment`, `payments`, `billing` ou `migrations` ;
- le dossier `.github/workflows/`.

Piège documenté : dans un lot d'Edit parallèles sur un fichier neuf, le premier est refusé mais les autres passent. Il faut envoyer les Edit dépendants l'un après l'autre.

Réglages :

| Variable | Défaut | Effet |
|---|---|---|
| `ECC_GATEGUARD=off` ou `GATEGUARD_DISABLED=1` | | Coupe GateGuard |
| `GATEGUARD_EXEMPT_GLOBS` | aucun | Globs exemptés (tests, `dist`, docs…) |
| `GATEGUARD_BASH_ROUTINE_DISABLED` | gate active | Coupe la gate « première commande ». La gate destructrice reste. |
| `GATEGUARD_FACT_FORCE_FULL_DENIALS` | 3 | Nombre de refus complets avant des refus d'une ligne |
| `GATEGUARD_FACT_FORCE_MAX_DENIALS` | pas de plafond | Plafond de refus par session (hors cibles sensibles) |
| `GATEGUARD_BASH_EXTRA_DESTRUCTIVE` | aucun | Motifs destructeurs en plus |
| `GATEGUARD_STATE_DIR` | `~/.gateguard` | État par session |
| `GATEGUARD_METRICS` | off | Journal `metrics.jsonl` |
| `GATEGUARD_EXTERNAL_CONTRACT_QUESTION` | off | Question sur le format décidé hors du dépôt |

Mesure locale : `~/.claude/docs/ecc.md` note 616 blocages GateGuard en trois jours lors d'un essai précédent.

## 9. L'activation au scope projet : le modèle cantu

### Ce que fait cantu

`~/Desktop/cantu/.claude/settings.json` contient trois clés :

```json
{
  "enabledPlugins": { "ecc@ecc": true },
  "env": {
    "CLAUDE_CODE_SUBAGENT_MODEL_FORCE": "0",
    "CLAUDE_CODE_SUBAGENT_MODEL": ""
  },
  "availableModels": ["opus-5-5", "sonnet-5-5", "haiku-4-5"]
}
```

Arborescence des rules, suivie par git (commit du 2026-11-04) :

```text
cantu/.claude/rules/ecc/
├── common/      agents, code-review, coding-style, development-workflow,
│                git-workflow, hooks, patterns, performance, security, testing (.md)
└── typescript/  coding-style, hooks, patterns, security, testing (.md)
```

Ces fichiers sont la copie upstream exacte. `performance.md` y garde la stratégie Haiku, Sonnet et Opus d'origine. Pas de `settings.local.json`. Les artefacts des commandes PRP sont dans `.claude/PRPs/{plans,prds}`.

Comment ça marche : le plugin reste installé au scope user et désactivé dans `~/.claude/settings.json`. Le `enabledPlugins` du projet le réactive pour ce seul dossier. Les options de hooks viennent du `pluginConfigs` user (standard). Les deux variables `env` lèvent le forçage Opus des subagents. Chaque agent `ecc:*` tourne alors sur le modèle de son frontmatter. `~/.claude/CLAUDE.md` déclare cantu comme exception où ECC upstream prime.

### Reproduire dans baton

1. Créer `baton/.claude/settings.json` avec `"enabledPlugins": { "ecc@ecc": true }`.
2. Copier des dossiers entiers depuis `~/.claude/plugins/marketplaces/ecc/rules/` vers `baton/.claude/rules/ecc/` : `common`, `typescript`, `rust` et `web`. ECC interdit d'aplatir les fichiers : les noms se recoupent et les liens `../common/` casseraient.
3. Choisir la politique de modèles (décision du propriétaire, voir §11) :
   - copie conforme de cantu : les deux variables `env` et `availableModels`, plus une exception baton dans `~/.claude/CLAUDE.md` ;
   - ou règle Opus : pas d'`env`. On prend alors le `performance.md` de `~/.claude/rules-off/ecc/common/`, qui porte l'override Opus.
4. Options possibles dans `env` : `ECC_HOOK_PROFILE`, `GATEGUARD_EXEMPT_GLOBS`.
5. Permissions issues du mapping Rust d'ECC : `allow` sur `cargo build|test|clippy|fmt|check *`, `deny` sur `cargo publish`.
6. Ouvrir une nouvelle session. Le changement ne vaut pas pour la session en cours.
7. Ne pas lancer `install.sh --profile full` en plus. ECC interdit d'empiler deux méthodes d'installation.

### Différences avec ecc-toggle.sh

`~/.claude/scripts/ecc-toggle.sh` fait trois choses :
- `on` : `claude plugin enable ecc@ecc --scope user`, puis déplace `~/.claude/rules-off/ecc` vers `~/.claude/rules/ecc` si la cible n'existe pas ;
- `off` : `claude plugin disable ecc@ecc --scope user`, puis range `~/.claude/rules/ecc` dans `~/.claude/rules-off/ecc` ;
- `status` : lit `"ecc@ecc": true` dans `~/.claude/settings.json` et l'existence de `~/.claude/rules/ecc`.

Les erreurs de `claude plugin` sont ignorées (`|| true`). L'effet vaut à la session suivante.

| | `ecc-toggle.sh on` | Scope projet (cantu) |
|---|---|---|
| Portée | Toutes les sessions, tous les projets | Ce dossier seulement |
| Plugin | Activé au scope user | `enabledPlugins` du projet |
| Rules | `~/.claude/rules/ecc/{common,typescript}` | `<projet>/.claude/rules/ecc/…`, versionnées |
| `performance.md` | Override Opus local | Upstream intact |
| Modèles des agents | Opus forcé (`FORCE=1` global) | Modèle du frontmatter (`FORCE=0` dans le projet) |
| Durée | Repasse à `off` en fin de mission | Permanent, le script n'y touche pas |
| Rules Rust et web | Absentes | À ajouter soi-même |

## 10. Le coût en contexte

### Annoncé ou mesuré

- ECC annonce 71 agents, 314 skills et 98 commandes. Deux fichiers ont dérivé : `common/agents.md` parle de 69 agents, `COMMANDS-QUICK-REF.md` de 94 commandes.
- `~/.claude/docs/ecc.md` note environ 47k tokens chargés en permanence, mesure de `claude plugin details`.
- Mon estimation à partir des seuls noms et descriptions (environ 4 caractères par token, `medium`) :

| Surface | Fichiers | Tokens estimés |
|---|---|---|
| Descriptions des skills | 314 | ~26 000 |
| Descriptions des agents | 71 | ~4 200 |
| Descriptions des commandes | 98 | ~4 000 |
| `rules/common` (toujours chargé) | 10 | ~4 900 |
| `rules/typescript` (sur fichier TS) | 5 | ~1 700 |
| `rules/rust` (sur fichier `.rs`) | 5 | ~4 200 |
| `rules/web` (sur HTML, CSS, TSX) | 7 | ~4 000 |
| Contexte de SessionStart | | ~2 000 au plus (8000 caractères) |

Claude Code tronque la liste des skills selon `skillListingBudgetFraction`. Le coût réel se lit avec `/context` ou `claude plugin details`.

Le plugin ne charge aucun MCP : `plugin.json` déclare `"mcpServers": {}` exprès.

### Les moyens prévus par ECC pour réduire

- Le plugin est tout ou rien. On ne choisit pas ses skills via `enabledPlugins`.
- Installation sélective à la place du plugin : `./install.sh --target claude-project --profile minimal|core`, `--skills tdd-workflow,security-review`, `--no-hooks`. Les agents perdent alors leur préfixe `ecc:`. Les profils sont `minimal`, `core`, `developer`, `security`, `research`, `full`.
- `node scripts/ecc.js consult "<besoin>"` pour trouver les composants.
- Skill `agent-sort` pour trier en DAILY et LIBRARY. Skill `context-budget` pour mesurer.
- Profil de contexte `lean@1` : noyau de trois skills (`configure-ecc`, `context-budget`, `ecc-guide`). Il est marqué « proposed » et n'active rien.
- Hooks : profil `minimal`, `ECC_DISABLED_HOOKS`, `ECC_SESSION_START_CONTEXT=off`, `GATEGUARD_FACT_FORCE_FULL_DENIALS`.
- Skill `strategic-compact`. Moins de 10 MCP actifs et moins de 80 outils.
- « Token Optimization » du README : `model: sonnet`, effort `medium`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=50`, subagents en `haiku`. Le propriétaire a refusé ces réglages.

## 11. Conflits avec ~/.claude/CLAUDE.md

| Sujet | ECC | Règle globale | Qui tranche |
|---|---|---|---|
| Modèles | Haiku et Sonnet pour la plupart des agents (`common/performance.md`, frontmatter, README) | Opus partout. Sonnet interdit hors cantu. | Le propriétaire : exception baton ou override Opus |
| Commits | Un commit par étape TDD. « Commit & Push » dans le workflow. | Pas de commit sans demande | Le propriétaire : carte blanche ou commits à la demande |
| Recherche | `gh search`, Context7 et Exa obligatoires | Context7 désactivé. Exa absent. | Installer les MCP, ou se limiter à `gh` et à la doc officielle |
| E2E | `e2e-runner` installe `agent-browser` en global | Zéro dépendance superflue, Browser pane ou Playwright | Imposer Playwright au brief de l'agent |
| Design | `web/design-quality.md`, `frontend-design-direction` | Skill `design-md`, le `DESIGN.md` fait foi | Compatibles. Le `DESIGN.md` reste la référence. |
| Revues externes | `astra-review`, `multi-*` | Confidentialité | Ne pas les utiliser |

La règle globale dit aussi qu'ECC ne s'active jamais sans demande explicite. Activer baton reste donc une décision du propriétaire.

## 12. Contenus signalés

- Aucune injection trouvée. Les fichiers d'ECC contiennent des consignes pour agents : c'est leur rôle. Je ne les ai pas exécutées.
- Commandes d'installation lues sans les lancer : `npx ecc-universal@2.2.3 install`, `pip install gateguard-ai`, `npm install -g agent-browser`, `./install.sh`.
- Recherche de caractères Unicode invisibles ou bidi dans `rules/`, `agents/`, `commands/`, `hooks/`, les skills clés et `~/.claude/rules-off/ecc` : aucun résultat.
- `~/.claude/rules-off/ecc/common/performance.md` diffère de l'upstream par un override Opus local. Les autres fichiers de `common` et `typescript` sont identiques à l'upstream. La copie de cantu est l'upstream exacte.
- Les exemples Solana du skill `security-review` sont fragiles (§7).

## Fichiers lus

Dans `~/.claude/plugins/marketplaces/ecc/` :
- `CLAUDE.md`, `AGENTS.md`, `SOUL.md`, `COMMANDS-QUICK-REF.md`, `VERSION` ;
- `README.md` (installation, hooks, tokens) et les en-têtes de `CHANGELOG.md` ;
- les trois guides (sections utiles) ;
- `rules/README.md` et `rules/{common,typescript,rust,web}/*` ;
- le frontmatter des 71 agents ;
- des extraits de six agents : `rust-reviewer`, `security-reviewer`, `code-reviewer`, `planner`, `tdd-guide` et `e2e-runner` ;
- les descriptions des 98 commandes et des skills candidats ;
- des extraits des skills `gateguard`, `orch-pipeline`, `tdd-workflow` et `security-review` ;
- `hooks/README.md`, `hooks/hooks.json` et `hooks/hooks.metadata.json` ;
- `scripts/hooks/*dispatcher*.js`, `config-protection.js`, `quality-gate.js` et `scripts/lib/hook-flags.js` ;
- `contexts/*`, `workflows/README.md`, `manifests/*` et `config/project-stack-mappings.json` ;
- `mcp-configs/mcp-servers.json`, `.mcp.json`, `.claude-plugin/plugin.json` et `PLUGIN_SCHEMA_NOTES.md` ;
- `docs/token-optimization.md` et `docs/capability-surface-selection.md`.

Ailleurs :
- `~/.claude/rules-off/ecc/{common,typescript}` et `~/.claude/scripts/ecc-toggle.sh` ;
- `~/.claude/docs/ecc.md` et `~/.claude/plugins/installed_plugins.json` ;
- des extraits non secrets de `~/.claude/settings.json` ;
- `~/Desktop/cantu/.claude/settings.json` et la structure de `~/Desktop/cantu/.claude/`.
