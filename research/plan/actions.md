# GitHub Actions comme automate quotidien

État au 2026-12-07. Les numéros renvoient aux Sources. « Vérifié » : lu dans la source. « Déduit » : raisonné.

## Verdict

GitHub Actions peut lancer le travail du jour. Il ne garantit ni l'heure ni la sûreté de la cagnotte. Le programme doit porter le délai, l'idempotence et le paiement ouvert à tous. Le workflow ne devrait tenir qu'une clé de frais. (déduit, `high`)

## Fiabilité du cron

**Vérifié**
- Le cron tourne en UTC ou dans un fuseau IANA donné par `timezone` [2]. `high`
- L'intervalle minimal est de cinq minutes. Le run part de la branche par défaut [1]. `high`
- En forte charge, GitHub retarde les runs. Le début de chaque heure est chargé. Des jobs peuvent être abandonnés [1]. `high`
- Sur un dépôt public, le cron s'arrête après 60 jours sans activité [4]. `high`
- Un utilisateur rapporte en juillet 2026 des retards de 8 à 14 heures [5]. `medium`
- Le 20 janvier 2026, 23 % des runs ont pris 11 minutes de retard en moyenne [6]. `high`

**Déduit**
- Aucune heure n'est garantie. Le programme accepte donc un appel tardif. `high`
- Parades : trois créneaux hors de la minute :00 et un groupe `concurrency` par jour. Le script sort si l'état on-chain est à jour. `high`
- Un run sauté n'envoie aucune alerte. Il faut une sonde extérieure. `medium`

## Qui peut déclencher

**Vérifié**
- `workflow_dispatch` exige un accès en écriture [3]. Un inconnu ne peut pas le lancer. `high`
- Un run venu d'un fork ne reçoit pas les secrets du dépôt [1][8]. `high`
- Depuis le 2 décembre 2026, une politique par défaut bloque `pull_request_target` sur les dépôts publics [10]. `high`

**Déduit**
- « N'importe qui peut déclencher » doit vivre on-chain. `high`
- Trois voies restent ouvertes à tous. Le script en local, un fork avec ses propres secrets ou la CLI. Chacun paie ses frais. `high`
- `issue_comment` tourne sur la branche par défaut [1]. Tout compte peut commenter. Ce déclencheur ne touche jamais la clé. `medium`

## Secrets et durcissement

**Vérifié**
- Le masquage des logs n'est pas garanti. Les données structurées peuvent y échapper [7]. `high`
- Un environnement peut exiger un relecteur avant d'ouvrir ses secrets. Il limite aussi les branches [9]. `high`
- Ces options sont gratuites sur un dépôt public. Un administrateur peut les contourner, sauf réglage contraire [9]. `high`
- GitHub recommande un `GITHUB_TOKEN` en lecture seule et des `permissions:` par job [7]. `high`
- Le lockfile `actions.lock` est ouvert au plan Free depuis le 28 octobre 2026. Il fige les actions et leurs dépendances transitives. GitHub le juge plus fort que l'épinglage par SHA [7][11][12]. `high`
- `harden-runner` surveille le réseau du runner. Il est gratuit sur dépôt public [14]. `medium`
- OIDC remplace un secret durable par un jeton court [7]. `high`
- Mars 2025 : des tags réécrits de `tj-actions/changed-files` versent les secrets dans les logs [15]. `high`
- Mars 2026 : 75 tags sur 76 de `trivy-action` lisent la mémoire du runner [16]. `high`
- Décembre 2024 : `@solana/web3.js` 1.95.6 et 1.95.7 volent les clés privées [17]. `high`

**Déduit**
- Une clé en tableau JSON est une donnée structurée. Réimprimée autrement, elle peut passer le masquage. `medium`
- Le rejeu tourne sans secret. La signature tourne dans un autre job, limité à `main`, sans action tierce ni cache. `high`

## Limites et conditions d'utilisation

**Vérifié**
- Les runners standards sont gratuits sur un dépôt public [19]. `high`
- Un job dure six heures au plus. Un run dure 35 jours au plus [18]. `high`
- Les conditions d'Actions interdisent le minage [20]. `high`
- Les runners de GitHub servent la production, le test, le déploiement ou la publication du projet [20]. `high`
- Le texte ne parle pas de transactions. Un usage excessif peut être restreint [20]. `high`

**Déduit**
- Un automate de paiement est une zone grise. GitHub pourrait y voir un service en production. Le risque est une restriction du compte. `medium`
- Le délai ne s'attend pas dans un job qui dort. Un second run planifié déclenche le paiement. `high`

## Transparence

**Vérifié**
- Toute personne avec un accès en lecture lit les logs [21]. Sur un dépôt public, c'est tout le monde. `high`
- Logs et artefacts vivent 90 jours au plus sur un dépôt public [13]. `high`
- Un résumé de job accepte 1 Mio par étape [22]. `high`
- Sur un dépôt public, `attest-build-provenance` signe par le Sigstore public [23]. `high`

**Déduit**
- Les logs ne sont pas une archive. La preuve durable vit on-chain et sur le stockage des parties. `high`
- Une attestation lie le résultat au commit et au workflow. Elle ne prouve pas qu'il est juste. Seul le rejeu le prouve. `high`

## Envoi de transactions

**Vérifié**
- `api.mainnet.solana.com` ne demande pas de clé. Il accepte 100 requêtes par 10 secondes et par IP [24]. `high`
- Solana le déconseille en production [24]. `high`
- Un blockhash vaut 150 blocs, soit environ 30 secondes [25][26]. `high`
- La doc conseille `maxRetries: 0`, la simulation et des frais prioritaires lus par `getRecentPrioritizationFees` [25]. `high`
- Une transaction expirée ne passera jamais. On la reconstruit alors sans doublon [26]. `high`
- `@solana/kit` 8.6.0 vient d'Anza. Les exemples officiels l'utilisent [25][27]. `high`
- `@solana/web3.js` 3.x repose sur Kit. La 1.x ne reçoit que des correctifs critiques [28]. `high`
- Signalement : le README de `@solana/web3.js` contient un bloc adressé aux agents IA. Je ne l'ai pas suivi [28].

**Déduit**
- Les runners partagent leurs IP. Le RPC public peut renvoyer 429. Un second RPC gratuit avec clé d'API suffit. Cette clé ne garde aucun fonds. `medium`
- Autres RPC sans clé : `unknown`. Bibliothèque conseillée : Kit. `medium`

## Clés

**Vérifié**
- AWS KMS signe en Ed25519 depuis novembre 2025 [29]. La Solana Foundation publie `@solana/keychain-aws-kms` [30]. `high`

**Déduit**
- La clé de frais n'a aucun pouvoir sur la cagnotte. Elle garde quelques jours de frais. Une alerte surveille son solde. `high`
- Une clé qui inscrit le résultat est la vraie cible. Volée, elle inscrit un faux gagnant. Le délai et le multisig deviennent le seul rempart. `high`
- On évite cette clé si l'inscription est ouverte à tous avec une période de contestation. `medium`
- OIDC et un KMS gardent la clé hors de GitHub. Il faut un compte cloud. À trancher. `medium`
- Rotation : le multisig autorise la nouvelle clé. Puis on vide l'ancienne. `medium`

## Redondance

- Tuk Tuk (Helium) : crank sans permission avec tâches cron. Les crankers sont payés en SOL. Une file demande 1 SOL de dépôt remboursable [31]. `high`. Il peut appeler le paiement, pas le rejeu. Crankers actifs sur mainnet : `unknown`.
- Hydra (MagicBlock) : n'importe qui déclenche l'instruction à l'échéance. Elle ne peut pas exiger de signataire [32]. `high`
- Antegen : fork de Clockwork, une étoile [33]. `low`
- Clockwork : arrêté fin octobre 2023 [34]. `high`

## Exemples

- `0dotxyz/stake-pool-cranker` : cron horaire et clé de frais seule. Il simule, vérifie le solde et alerte en cas d'échec [35]. À reprendre.
- `pyth-network/governance` : crank hebdomadaire sur le RPC public avec 50 tentatives [36]. À éviter : tags non épinglés et secret injecté dans `run`.
- `helium/helium-program-library` : environnement dédié, `permissions:` minimales et cron à 14 h 43 [37]. À reprendre.
- `CapturGo/raffle-reward-distribution` : contre-exemple. La clé qui envoie les récompenses est un secret [38].

## À tester

- Retard réel du cron sur deux semaines.
- Taux de 429 du RPC public depuis un runner.
- Effet d'un commit du bot sur les 60 jours.
- Masquage d'une clé JSON réimprimée.
- Tuk Tuk sur devnet.

## Sources

1. https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
2. https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
3. https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow
4. https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows
5. https://github.com/orgs/community/discussions/201738
6. https://www.githubstatus.com/incidents/fw294tth5m8y
7. https://docs.github.com/en/actions/reference/security/secure-use
8. https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets
9. https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments
10. https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target
11. https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles
12. https://github.blog/changelog/2026-10-28-github-actions-workflow-lockfiles-are-generally-available
13. https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository
14. https://github.com/step-security/harden-runner
15. https://nvd.nist.gov/vuln/detail/CVE-2025-30066
16. https://snyk.io/articles/trivy-github-actions-supply-chain-compromise
17. https://nvd.nist.gov/vuln/detail/cve-2024-54134
18. https://docs.github.com/en/actions/reference/limits
19. https://docs.github.com/en/billing/concepts/product-billing/github-actions
20. https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features
21. https://docs.github.com/en/rest/actions/workflow-runs
22. https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands
23. https://github.com/actions/attest-build-provenance
24. https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/references/clusters.mdx
25. https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/tools/transaction-landing.mdx
26. https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/core/transactions/confirmation.mdx
27. https://github.com/anza-xyz/kit
28. https://github.com/solana-foundation/solana-web3.js
29. https://aws.amazon.com/about-aws/whats-new/2025/11/aws-kms-edwards-curve-digital-signature-algorithm
30. https://www.npmjs.com/package/@solana/keychain-aws-kms
31. https://github.com/helium/tuktuk
32. https://github.com/magicblock-labs/hydra
33. https://github.com/wuwei-labs/antegen
34. https://cointelegraph.com/news/solana-based-automation-protocol-clockwork-to-shutter
35. https://github.com/0dotxyz/stake-pool-cranker/blob/main/.github/workflows/crank.yml
36. https://github.com/pyth-network/governance/blob/main/.github/workflows/advance_ois.yml
37. https://github.com/helium/helium-program-library/blob/master/.github/workflows/sweep-deployer-buffers.yaml
38. https://github.com/CapturGo/raffle-reward-distribution/blob/main/.github/workflows/weekly-reward-distribution.yml
