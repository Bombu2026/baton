# Site : entrée en jeu et choix de la refonte du 2026-12-08

## Principes des jeux instantanés du web

Relevé de mémoire sur des jeux connus : le dinosaure de Chrome, Flappy Bird et 2048. Aussi Wordle, slither.io et les bornes d'arcade. Je ne l'ai pas revérifié en ligne.

1. Le jeu est déjà là quand la page s'ouvre. On le voit avant de le lancer.
2. Le premier tap ou la barre d'espace lance la partie. Il n'y a pas de bouton à chercher.
3. Aucun compte et aucun champ ne se dressent avant la première partie.
4. Le score s'affiche en grand sur l'image du jeu, là où le regard se trouve déjà.
5. On rejoue d'un tap n'importe où. Un court délai évite de relancer par erreur.
6. Le nom ou l'adresse se demande à la fin. Il sert seulement à entrer au classement.
7. Ce champ reste facultatif. Un joueur qui l'ignore rejoue comme avant.
8. L'adresse donnée une fois est gardée dans le navigateur. Les parties suivantes comptent seules.
9. Le joueur voit tout de suite la place que son score prend ou prendrait.
10. Sur téléphone, le jeu remplit l'écran. Le reste vient en dessous.

## Ce que la page applique

- Arrivée : la première image du jeu du jour est peinte dans le cadre. Elle est floutée sous la pilule menthe de l'entrée de baton.meme. Un tap, un clic ou Espace lance la partie : un seul geste.
- Le son se déverrouille au premier geste par `sharedAudioBus().unlock()`.
- Fin de partie : le score, la place au classement et un seul champ pour coller l'adresse. Un tap ailleurs relance après 700 ms.
- Une ligne invitée du joueur dit qu'elle ne peut pas gagner et ouvre le champ.
- Un navigateur sans signature Ed25519 joue quand même. L'écran dit que l'enregistrement n'y est pas disponible.

## Écarts avec la décision du 2026-12-08 de `DESIGN.md`

Le propriétaire veut maintenant « le même site » que baton.meme. Trois écarts suivent :

- La capsule de navigation en verre revient, avec les liens de baton.meme.
- Le bandeau menthe défile comme sur le site officiel. Il s'arrête avec `prefers-reduced-motion`.
- Les images officielles remplacent l'affiche dessinée. Le propriétaire les autorise depuis le 2026-12-08.

## Images officielles utilisées

Toutes sont dans `apps/site/public/img/`, en WebP.

| Fichier | Source | Usage |
|---|---|---|
| `hq-1200.webp`, `hq-2400.webp` | `art/headquarters-team.jpg`, tiers haut : la tour sans l'enseigne ni les personnages | fond du premier écran |
| `vault.webp` | `art/baton-vault.jpg`, rognée à gauche de la file de pilules | tirage sous la cagnotte |
| `dog.webp` | `icons/icon.png` | Baton dans la place libre du classement |
| `logo.webp` | `legacy/baton-icon.png`, tête et baton | logo rond de la navigation et du pied de page |
| `paws.webp` | X, `post-paper-paws-diamond-paws.jpg` | section du bas |
| `dojo.webp` | `art/baton-dojo.jpg` | section du bas |
| `unbothered.webp` | X, `post-security-status-unbothered.jpg` | section du bas |
