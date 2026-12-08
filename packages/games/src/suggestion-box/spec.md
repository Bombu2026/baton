# Suggestion Box

Fiche du moteur `suggestion-box@2`.

## Principe

Le joueur lance son baton dans la boîte à idées de l'open space. La boîte change de place après chaque lancer. Un souffle de climatisation pousse le baton sur le côté. La vue est de face. Le baton vole en parabole et ne rebondit jamais.

## Rôle du baton

Le baton est le projectile. C'est un tonfa : fût blanc, poignée latérale menthe. Il tourne sur lui-même pendant le vol. Un tir réussi le laisse planté dans la fente de la boîte.

## Geste

Le joueur glisse vers le haut puis relâche. Le décalage horizontal du glisser donne la visée. Sa longueur vers le haut donne la force. Un pixel logique vaut une unité. La visée va de −160 à 160. La force va de 0 à 300. Un glisser de moins de 16 pixels vers le haut ne lance rien.

Le relâcher produit une seule entrée. Son `code` vaut 1. Son `x` porte la visée. Son `y` porte la force. Les règles bornent ces deux valeurs.

Une ligne pointillée montre la direction et la force du lancer en cours. Elle part du point de lâcher. Elle ne montre ni la trajectoire ni le souffle. Au clavier, les flèches règlent la visée et la force. Maj multiplie le pas par cinq. La barre d'espace lance.

## Durée

Une partie compte 12 lancers. Le joueur dispose de 5 secondes par lancer. Passé ce délai, le lancer compte comme raté. Un vol dure 1,8 seconde au plus. Le résultat reste affiché 0,7 seconde. Une partie dure donc 90 secondes au plus. Le robot parfait la finit en 22 secondes.

## Score

Un tir net vaut 3 points. Le baton entre alors à 10 pixels au plus du centre de l'ouverture. Un tir sur le bord vaut 2 points. Le baton entre alors entre 10 et 24 pixels du centre. Plus loin, le tir est raté. Il ne rapporte rien.

À partir du quatrième tir net d'affilée, chaque tir net vaut 6 points. Un bord casse la série. Un raté la casse aussi. Un délai dépassé compte comme un raté.

## Maximum

Le maximum vaut 63. Trois tirs nets rapportent 9 points. Les neuf suivants rapportent 54 points. Un test parcourt les 531 441 suites de résultats possibles. Aucune ne dépasse 63. Un fuzz de 2 000 parties le confirme.

## Ce que la graine tire

Le jeu contient douze couples fixes. Chaque couple donne la place de la boîte et la force du souffle. Le souffle va de −3 à +3 crans. La graine mélange d'abord l'ordre des couples.

La graine tire ensuite un décalage fin par lancer. Il pousse la boîte sur le côté, au 1/256 de pixel près. Il reste entre −24 et +24 pixels. Ces tirages viennent juste après le mélange, dans le même générateur. Les boîtes restent donc entre 40 et 324 pixels. Le joueur voit la boîte à sa vraie place.

Le décalage ne change ni la hauteur, ni le souffle, ni l'ouverture. La difficulté reste la même pour tous. Un test le mesure : il compte les couples (visée, force) qui donnent un tir net. Ce nombre varie de 2 % au plus quand la boîte bouge. Il perd 6 % aux deux extrêmes, là où la visée touche sa borne. Chaque couple garde un tir net à chaque quart de pixel du décalage. Le robot parfait marque donc 63 sur 1 000 graines.

## Physique

Les positions comptent en 1/256 de pixel. Le temps compte en ticks, soixante par seconde. Le baton part du point (180, 580).

- La gravité vaut 96 unités par tick au carré.
- La vitesse verticale de départ vaut −(2 560 + 8 × force).
- La vitesse horizontale de départ vaut 6 × visée.
- Chaque cran de souffle ajoute 2 unités par tick au carré.

À chaque tick, l'accélération s'ajoute à la vitesse. La vitesse s'ajoute ensuite à la position. Après n ticks, la position vaut p0 + n·v0 + a·n(n+1)/2.

## Vérification par événements

Un lancer se résout dès le relâcher. Le jeu cherche le premier tick où le baton repasse sous le haut de la boîte. Une racine carrée entière donne ce tick. Deux comparaisons le confirment. L'écart au centre se lit à ce tick. La durée du vol découle du même calcul.

Un vérificateur n'a donc pas besoin de rejouer chaque tick. Il lui suffit de la graine et des douze entrées. Le calcul tient dans des entiers 32 bits.

## Limites humaines

Le jeu ignore un lancer reçu dans les 0,3 seconde qui suivent le déplacement de la boîte. Il ignore aussi tout lancer pendant le vol et pendant le résultat. Deux entrées sont séparées de 10 ticks au moins. Une partie accepte 200 entrées au plus. Au pire, elles pèsent 1 800 octets.

## Faiblesse face à un robot

Un robot qui lit l'état calcule le lancer parfait en un instant. Il marque 63 à chaque partie. Le jeu ne peut pas l'en empêcher. Un humain doit estimer la visée et la force à l'œil. Il ne voit pas la trajectoire avant de lancer. Il doit aussi compenser le souffle.

Le robot bruité tremble de ±8 en visée et de ±12 en force. Il marque 42 en moyenne sur 300 parties.

## Partie copiée sous une autre clé

La version 1 ne tirait que l'ordre des couples, soit 12! ordres possibles. Deux clés au même ordre se trouvaient en moins de deux secondes. Une partie copiée passait alors sous l'autre clé avec le même score.

Depuis la version 2, l'ordre ne suffit plus. Le tir parfait d'un joueur tombe à moins de 0,2 pixel du centre de sa boîte. Sous la graine d'un autre, la même boîte a bougé de −48 à +48 pixels. Le tir reste net dans 37 % des cas seulement. Pour garder 63, les douze tirs doivent rester nets : une chance sur 130 000. Il faut en plus le même ordre : une chance sur 479 millions. Un voleur doit donc essayer environ 6 × 10¹³ clés pour une seule victime.

Deux tests le vérifient sur 2 000 paires de graines. Une partie parfaite rejouée sous l'autre graine ne garde jamais son score. Le second test force le même ordre pour les deux clés. La partie copiée perd quand même des points à chaque fois. Sous une graine prise au hasard, une partie parfaite copiée marque 1,8 en moyenne.
