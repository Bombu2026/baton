# Stack Ranking

Fiche du jeu `stack-ranking@1`.

## Principe

Des batons tombent dans l'armoire de classement des RH de Baton Corporation. L'armoire fait 8 colonnes sur 14 rangées. Le joueur pose chaque baton au fond de l'armoire. Une rangée pleine est classée. Elle disparaît. La pile du dessus descend d'autant.

## Rôle du baton

Le baton est la pièce qui tombe. Il prend sept formes.

- Trois fûts droits de 2, 3 et 4 cases.
- Le tonfa court : un fût de 3 cases avec une poignée sur le côté, au bout du fût.
- Le tonfa long : un fût de 4 cases avec une poignée sur le côté, à la deuxième case.
- Le miroir de chaque tonfa.

Le fût est blanc. La poignée est vert menthe. Une pièce posée garde son dessin de baton.

## Geste

- Glisser à l'horizontale déplace la pièce d'une colonne par cran.
- Un tap tourne la pièce d'un quart de tour dans le sens horaire.
- Un coup rapide vers le bas lâche la pièce. Elle tombe d'un bloc et se pose.
- Au clavier, les flèches gauche et droite déplacent. La flèche haut tourne. Espace ou flèche bas lâche.

Une rotation bloquée par un mur ou une pièce est refusée. Le jeu ne pousse jamais la pièce pour la faire entrer.

Chaque action est une entrée. Les codes sont 1 pour gauche, 2 pour droite, 3 pour tourner et 4 pour lâcher. Les autres codes sont ignorés. Les coordonnées sont enregistrées à 0.

## Durée et vitesse

La partie dure 90 secondes au plus. Cela fait 5 400 ticks à 60 ticks par seconde. Elle finit plus tôt si une nouvelle pièce ne peut plus entrer. Elle finit aussi si une pièce se pose au-dessus de l'armoire.

La pièce descend d'une rangée à intervalle fixe. L'intervalle se resserre à chaque trimestre de 22,5 secondes.

| Trimestre | Ticks | Intervalle |
|---|---|---|
| Q1 | 0 à 1 349 | 40 ticks |
| Q2 | 1 350 à 2 699 | 30 ticks |
| Q3 | 2 700 à 4 049 | 22 ticks |
| Q4 | 4 050 à 5 399 | 15 ticks |

Le score ne change pas la vitesse. Une pièce posée sur la pile se verrouille au tick de chute suivant. Le joueur peut encore la glisser d'ici là.

## Score

| Rangées classées d'un coup | Points |
|---|---|
| 1 | 100 |
| 2 | 300 |
| 3 | 600 |
| 4 | 1 000 |

Un dépôt sans rangée classée ne rapporte rien. Une pièce couvre quatre rangées au plus. Quatre rangées est donc le maximum d'un coup.

## Maximum

`maxScore` vaut 97 500. La preuve tient en quatre étapes.

1. Seul un lâcher ou un tick de chute verrouille une pièce. Les lâchers sont bornés par les 450 entrées.
2. Deux verrouillages par la chute sont séparés de 15 ticks au moins. Cela donne 360 verrouillages au plus.
3. 810 pièces forment 115 sacs pleins et 5 pièces de plus. Elles couvrent 3 127 cases au plus.
4. Une rangée classée consomme 8 cases. Les 390 rangées possibles valent 250 points chacune au mieux.

`limits.test.ts` recalcule cette borne. Le fuzz de 2 000 parties contrôle chaque étape.

## Limites humaines

- Deux entrées sont séparées de 3 ticks au moins. Cela fait 20 entrées par seconde au plus.
- Une partie compte 450 entrées au plus. Cela fait 5 entrées par seconde en moyenne.
- Le pire cas encodé pèse 3 632 octets. Une partie honnête de 450 entrées pèse 1 800 octets.

## Ce que la graine permute

Les pièces sortent par sacs de sept. Chaque sac contient une pièce de chaque forme. La graine mélange seulement l'ordre dans chaque sac. Deux joueurs reçoivent donc les mêmes pièces au même rythme. La pièce suivante reste affichée.

## Faiblesse face à un robot

Le jeu ne cache rien au robot. La graine est publique. Un robot peut donc calculer l'ordre complet des sacs avant de jouer. Il peut ensuite chercher hors ligne la suite de poses qui vise les quadruples.

Le budget de 450 entrées le freine un peu. Le robot de référence pose une pièce à la fois avec une heuristique simple. Il tient les 90 secondes sur les 200 graines de test. Il marque 4 550 points en moyenne. Un robot de recherche ferait nettement mieux.

Une partie volée garde les entrées d'un autre joueur. Sur une autre graine, elle tombe à environ 1 % du score d'origine.
