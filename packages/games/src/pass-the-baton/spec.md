# Pass the Baton

`id: pass-the-baton`, version 1.

## Principe

Des employés de Baton Corporation courent un relais devant le siège. Le coureur porte le baton vers une zone de passage. Le suivant l'attend dans cette zone. Le joueur tape quand le baton franchit la ligne blanche.

## Rôle du baton

Le baton est le témoin du relais. C'est un tonfa à fût blanc avec une poignée latérale menthe. Un passage réussi le fait changer de main. Un passage raté le fait tomber sur la piste.

## Geste

Un seul geste suffit : un tap n'importe où sur l'écran. La barre d'espace fait la même chose sur ordinateur. Toutes les entrées portent le code 1. La position du tap est enregistrée. Elle ne compte pas dans le score.

## Durée

La partie compte 24 passages. Le jeu tourne à 60 ticks par seconde. Une seconde d'attente précède le premier départ. Une pause de 0,4 seconde sépare deux passages. Une partie parfaite dure 58 secondes.

L'horloge part de 62 secondes. La partie s'arrête après le 24e passage. Elle s'arrête aussi quand l'horloge tombe à zéro.

## Les passages

Chaque passage a une vitesse d'approche et une largeur de zone. La piste a une longueur fixe. La vitesse se lit donc en durée. Le baton atteint la ligne 84 à 153 ticks après le départ du coureur. Cela fait 1,4 à 2,55 secondes.

La zone couvre 5, 7 ou 10 ticks de chaque côté de la ligne. Cela fait 83, 117 ou 167 ms. Le nom de la zone s'affiche sous la piste.

## Score

Le tick idéal est celui où le baton passe la ligne blanche. Un tap sur ce tick vaut 100 points. Chaque tick d'écart retire 7 points.

| Écart en ticks | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Points | 100 | 93 | 86 | 79 | 72 | 65 | 58 | 51 | 44 | 37 | 30 |

Le plancher vaut 30 points au bord de la zone large. Le bord de la zone moyenne vaut 51 points. Le bord de la zone étroite vaut 65 points.

Un tap avant la zone fait tomber le baton. Un coureur qui dépasse la zone sans tap le fait tomber aussi. Le passage vaut alors 0. L'horloge perd une seconde. Un tap pendant une pause ne compte pas. Il ne coûte rien.

La largeur décide seulement si le passage compte. Dans la zone, les points ne dépendent que de l'écart. Le même écart vaut donc le même nombre de points sur toutes les graines. Ce choix réduit l'effet de la graine sur le score.

Le retour visuel suit l'écart :

- `PERFECT` à 1 tick au plus ;
- `GOOD` à 3 ticks au plus ;
- `EARLY` ou `LATE` plus loin dans la zone ;
- `DROPPED` hors de la zone, avec `TOO EARLY` ou `TOO LATE`.

La série compte les `PERFECT` et les `GOOD` consécutifs. Elle s'affiche à l'écran. Elle ne change pas le score.

## Maximum

24 passages à 100 points font 2 400. C'est le maximum exact. Le robot parfait l'atteint sur 200 graines. 2 000 parties aléatoires ne le dépassent jamais.

## Ce que la graine permute

La graine mélange 24 durées d'approche fixes. Elle mélange aussi 8 zones de chaque largeur. Rien d'autre ne change. Tous les joueurs reçoivent les mêmes passages dans un ordre différent. La durée parfaite reste 58 secondes pour tous.

Le robot parfait fait 2 400 sur 1 000 graines de joueurs. Un robot dont les erreurs restent sous 5 ticks fait le même score sur ces 1 000 graines. Au-delà de 5 ticks, la graine décide quelles erreurs tombent sur une zone étroite. Le robot bruité par défaut va de 1 899 à 2 015 points selon la graine.

## Vérification par événements

La position du baton se calcule en forme close à partir du tick. Elle vaut le départ plus l'écoulé fois la piste divisé par la durée. Le tick idéal vaut le départ du coureur plus la durée d'approche. Un vérificateur peut donc sauter d'un tap au suivant.

`rules-events.ts` rejoue ainsi une partie en 24 étapes au plus. Le fuzz vérifie qu'il donne le même résultat que le rejeu tick par tick. Un contrat pourra reprendre ce calcul à faible coût.

## Partie volée

Les taps d'une partie parfaite ne valent rien sur une autre graine. Ils tombent à côté des zones. Les pénalités raccourcissent la partie. Les derniers taps arrivent alors après la fin. Le vérificateur rejette la partie dans 1 000 cas sur 1 000. Tronquée, elle vaut 252 points en moyenne et 781 au plus.

## Faiblesse face à un robot

La graine du joueur est publique. Un robot calcule la partie parfaite en quelques millisecondes. Il fait 2 400 à chaque fois. Le jeu ne le distingue pas d'un humain parfait.

Un humain tient rarement le tick exact 24 fois de suite. Un score de 2 400 est un fort indice de robot. Ce n'est pas une preuve. Les égalités à 2 400 se départagent hors du jeu, par le bloc le plus ancien.

## Limites déclarées

| Champ | Valeur |
|---|---|
| `tickRate` | 60 |
| `maxTicks` | 3 720 |
| `maxScore` | 2 400 |
| `minEventGapTicks` | 5, soit 12 taps par seconde au plus |
| `maxEvents` | 240, soit 10 taps par passage |

Une partie parfaite pèse 161 octets d'entrées. Le pire cas légal pèse 2 160 octets au plus.

## Robots de référence

`perfectBot(seed)` tape une fois par passage, sur le tick idéal. `noisyBot(seed, { spread, noiseSeed })` ajoute une erreur par passage. Cette erreur suit une loi triangulaire sur ±6 ticks par défaut, soit 41 ms d'écart type. Le PRNG du bruit a une graine fixe. Il ne voit jamais la graine du joueur.
