# Helicopter Money

Identifiant : `helicopter-money@1`. Genre : vol à battements, vu de côté.

## Principe

Le PDG shiba traverse les gaines d'aération du siège. Le conduit défile de droite à gauche à vitesse constante. Des cloisons barrent la gaine. Chaque cloison laisse un passage. Le joueur fait passer le PDG par chaque passage.

## Rôle du baton

Le PDG tient son baton au-dessus de sa tête. Ce baton est un tonfa au fût blanc. Le PDG le tient par sa poignée vert menthe. Le fût tourne à plat comme un rotor. Chaque tour de rotor soulève le PDG.

## Geste

Le joueur tape l'écran pour lancer un tour de rotor. La barre d'espace fait la même chose au clavier. Un tap fixe la vitesse du PDG vers le haut. La gravité le ramène ensuite vers le sol. Le jeu accepte dix taps par seconde au plus. Une touche maintenue ne compte qu'une fois.

## Durée

La partie attend le premier tap pendant 3 secondes au plus. Le vol part ensuite tout seul. Le vol dure 90 secondes. Ses 3,7 premières secondes sont sans obstacle. Le premier choc contre une cloison, le plafond ou le sol arrête la partie.

## Score

Le joueur gagne 10 points par passage franchi. Le PDG rapporte 5 points de plus s'il passe près du centre. Il doit alors se trouver à 12 pixels du centre au plus. Le jeu mesure cet écart quand le PDG atteint le milieu de la cloison. Les points tombent quand le PDG a dégagé la cloison.

## Maximum

La gaine compte 48 cloisons. Le vol de 90 secondes laisse le temps de toutes les franchir. Une 49e cloison n'aurait pas le temps d'arriver. Le maximum vaut 48 fois 15 points. Il atteint donc 720 points. Le robot de référence fait 720 sur 1 000 graines sur 1 000.

## Ce que la graine permute

Le jeu compte six manches de huit cloisons. Chaque manche reprend les mêmes huit hauteurs de passage. La graine change seulement leur ordre dans chaque manche. Tous les joueurs voient ainsi les mêmes passages. L'ouverture se resserre de 176 à 136 pixels au fil des manches. Ce resserrement ne dépend pas de la graine. Les hauteurs tiennent dans une bande de 224 pixels. Deux passages voisins restent donc à 224 pixels l'un de l'autre au plus. Le robot franchit même une suite où les deux extrêmes alternent à chaque cloison.

## Réglages

Les positions sont en 1/256 de pixel. Toutes les règles tiennent en entiers. La gravité vaut 80 unités par tick au carré. Un tap fixe la vitesse à 1 536 unités par tick vers le haut. Un tap fait monter le PDG d'environ 60 pixels. La chute plafonne à 2 560 unités par tick. Le décor défile de 2 pixels par tick. Les cloisons font 52 pixels de large. Elles se suivent tous les 216 pixels. La boîte de collision du PDG mesure 28 pixels de côté. Un contact bord à bord ne compte pas comme un choc.

## Faiblesse face à un robot

Le jeu est un pur problème de timing. Un robot qui lit l'état planifie chaque tap. Il fait 720 à chaque partie. Un humain y arrive rarement. Le score ne départage donc pas deux robots. La règle publiée sur les robots règle ce cas.

La graine protège contre le vol d'une partie. Les entrées d'un autre joueur ne collent pas aux hauteurs de sa graine. Une partie volée s'écrase en général à la première cloison. Sur 200 essais, elle n'a jamais dépassé 70 points.

## Chiffres mesurés

- Robot de référence : 720 sur 1 000 graines sur 1 000, sans crash.
- Robot bruité à ±2 ticks : 683 en moyenne sur 200 graines, 470 au 1er centile.
- Entrées encodées : 4 octets par tap, 3 720 octets au pire, 640 au plus pour une partie du robot.
