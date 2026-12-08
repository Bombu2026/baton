# baton.meme : notes de collecte

Collecte du 2026-12-07 sur https://www.baton.meme/. Requêtes GET uniquement.

Sources utilisées :

- le site en ligne : `/`, `/memes`, `/generator`, une page de partage `/p/QmpFSwdu`, `/api/holders`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`, la CSS et les chunks JS ;
- l'archive Wayback Machine du site : une version de l'accueil datée du 2026-09-20 et sa CSS ;
- l'API publique Dexscreener, pour la paire liée depuis le site.

Chaque information porte sa source. « Vérifié » veut dire lu dans un fichier collecté. « Déduit » veut dire que c'est mon interprétation.

Arborescence :

- `assets/` : 51 fichiers (images, vidéos, icônes, polices, SVG), décrits dans `assets/manifest.json` ;
- `html/` : HTML brut des pages, CSS principale, manifeste PWA, robots, sitemap, réponse de `/api/holders` ;
- `html/memes.base64-stripped.html` : la page `/memes` sans les images base64, lisible ;
- `html/wayback/` : l'accueil archivé du 2026-09-20 et sa CSS ;
- `html/external-dexscreener-pair.json` : la réponse brute de l'API Dexscreener.

---

## (a) Texte du site, tel quel

Le site est en anglais. Les textes sont recopiés sans retouche. Le symbole ↗ fait partie des libellés.

### Accueil en ligne (`/`)

Métadonnées :

```
<title>Baton Corporation — The meme corporation</title>
description: Welcome to Baton Corporation. Pass the baton. The first PUMP-paired meme. Create your employee PFP and join Baton Corporation.
og:title / twitter:title: Baton Corporation — The meme corporation
```

Écran d'entrée (vidéo plein écran, puis bouton) :

```
[section aria-label] Baton product showcase
[video aria-label] Silent rotating Baton reveal outside Baton Corporation headquarters
[bouton] Pick up your Baton ↗
```

Navigation :

```
[logo] Pump pill
Lore · Meme generator · 𝕏 · Community ↗ · Dexscreener ↗
```

Hero :

```
[image alt] Baton, Tung Tung Sahur, Chillhouse, Cupsey and Troll outside Baton Corporation headquarters

[bandeau défilant] BATON CTO ✦ $PUMP PAIRED ✦ POWERED BY PUMPFUN ✦ WRITTEN BY BATON CORPORATION ✦ PASS THE BATON ✦

Welcome to Baton Corporation.
Pass the baton.

The first $PUMP-paired meme.
A home for the memes of pump.fun.

[bouton] Get your employee PFP ↗
[bouton] Enter the community ↗

[compteur] — holders
[compteur, états prévus dans le JS] Unavailable · As of <date> UTC · Last known count
[infobulle] <source> snapshot: <date>. Checks for updates every minute.
```

Section Lore :

```
Before pump.fun,
there was Baton.

Baton was the original name of pump.fun. The name never really went away — the team still uses it today.

We took the name, gave the dog a baton, and made it a meme. Paired with $PUMP. Run by the community.

Welcome to Baton Corporation.

[image alt] Baton addressing a courtroom full of smiling pump pills

[carte façon tweet, profil @sapijiju]
[image alt] Sapijiju, verified, with pump pill badge — @sapijiju
“Written and Presented by the Baton Corporation for the Pump Foundation”
Read the original newsletter ↗

[image alt] Baton behind the corporation’s bank counter with pump pill customers
```

Galerie entre deux sections :

```
[image alt] Baton training in a green-lit dojo
[image alt] Baton racing a green car past grandstands full of cheering pump pills
```

Section Studio (générateur de PFP) :

```
You’re hired.
Pick your PFP.

Your first day starts here.
Make a Baton PFP. Join the corporation.

Preparing your portrait…
Your employee portrait. Download it or share it with the corporation.
Meet the employees ↗

Make it yours.            Reset ↺
[mode] Customize Baton · Upload PFP
Name            [placeholder] e.g. TRENCHER
Top caption     [valeur par défaut] BATON
Bottom caption  [valeur par défaut] GANG
⤨   Random caption · No text
Text size 60
Portrait border : None · White · Black · Baton
Width 6% · Depth 0px
AI accessories  FLUX
What should Baton wear?   [placeholder] A tiny corporate tie and sunglasses
Generate look ↗
Download PFP ↓ · Save & share ↗
```

Textes du générateur visibles seulement dans le JS (états et erreurs) :

```
COMING SOON
AI accessories are coming soon. Captions, borders, downloads, and sharing are ready now.
Creating your look…
Upload your PFP · Upload your PFP to begin.
Baton X · Baton Y (curseurs de position du bâton en mode Upload, avec taille et rotation)
Your employee portrait is ready
Reset to the Baton photo to use AI accessories.
The preview could not load. Please reset and try again.
Generation failed. Please try again.
Failed to save your PFP. Please try again.
Something went wrong saving your PFP.
Could not copy the link. Select and copy the link below.
```

Listes de légendes aléatoires (bouton « Random caption ») :

```
Haut : NO THOUGHTS · JUST BATON · GM · WAGMI · LFG · HODL · DIAMOND PAWS · SEND IT · BATON GANG · NOT FINANCIAL ADVICE
Bas  : ONLY · VIBES · FREN · SEASON · MODE · ENERGY · SUPREME · CHECK · GANG · PROTOCOL
```

Configuration de marque cachée dans le JS (non affichée sur l'accueil) :

```
name: Baton
heroAlt: Baton the dog holding a baton
tagline: Drop captions on the Baton base, style it your way, and share a link.
description: Create and share custom Baton profile pictures. Add captions, style it your way, download and share.
footerNote: Baton PFPs are made for fun and community. Nothing on this site is financial advice, and no image grants any rights or value.
```

Pied de page (commun à toutes les pages) :

```
The meme corporation. $BATON × $PUMP.
Independent community project. Not affiliated with pump.fun.
© 2026 BATON CORPORATION
PASS THE BATON.
```

### Page `/memes`

```
<title>Memes · Baton Corporation</title>
Baton Memes
Portraits shared by the community. Meet your fellow employees.
[recherche] Search by name or caption · Search
```

La grille affiche 24 PFP de la communauté. Le détail par fichier est dans `assets/manifest.json`. Les légendes visibles :

- BATON · GANG (la plus fréquente)
- WEN · LAMBO
- GAME · OVER TIME
- HUESOSINA · GANG
- BATON FISHING · GANG
- BATON · AFFILIATION
- JUST BATON · GANG

### Page `/generator`

```
<title>Generator · Baton Corporation</title>
PFP Generator
Put your captions on the Baton base, style it, then download or save a shareable link.
```

Le reste reprend le studio de l'accueil.

### Page de partage `/p/<id>`

```
<title>Geomi · BATON · GANG · Baton Corporation</title>
description: A custom Baton profile picture. Make your own and share it.
Download · Copy link
Make your own Baton PFP
```

### Manifeste PWA

```
name: Baton Corporation · short_name: Baton
description: Create and share custom Baton profile pictures. Add captions, style it your way, download and share.
background_color / theme_color: #0a1c15
```

### Ancienne version de l'accueil (archive Wayback du 2026-09-20)

C'est la seule version qui contient des tokenomics et l'adresse du token en clair. Le site actuel ne reprend pas ces chiffres.

```
<title>$BATON — Before it was Pump, it was Baton</title>
description: $BATON: the original name of PumpFun, immortalized onchain as a dog. Zero utility, 100% dog.

Nav : $BATON · Lore · Tokenomics · Token

Before it was Pump, it was Baton.
And now it's immortalized onchain as a dog. $BATON is here to stay.
[boutons] Buy Now · Read The Lore

The Lore
The full story: how Baton became Pump.Fun
Before PumpFun made Solana memecoins mainstream, it was Baton — an NFT staking protocol turned memecoin launchpad.
Then they rebranded to the pill we all know. They made it Fun to Pump coins, and created the bonding curve launchpad that started the entire meta.
$BATON is more than a meme. It's a piece of history from the biggest launchpad ever. And he's here to stay, as a dog, immortalized on the blockchain.
Hold $BATON and you'll earn $PUMP as holder rewards — the dog gives back the baton.

[image alt] Baton the dog bonk meme
Mess with the dog, you get the baton.
Baton isn't a tech coin. Baton isn't a news coin. He just stands there, menacing but cute, with his baton.
✅ Zero utility
✅ 100% dog
✅ Deep lore
✅ Native to the PumpFun Ecosystem

Tokenomics
1B — Total supply — One billion dogs. One billion batons.
~1% — Trading fee — PumpFun AMM uses a dynamic fee structure.
100% — In pool — The entire supply is in the pool. LP burnt.

[image alt] Baton dog with crown
Baton is the first coin paired with $PUMP through pump.fun.
Last cycle we had WIF, this cycle we have baton.

$BATON
Baton, the original name of PumpFun, now immortalized as a dog meme.
[image alt] $BATON token icon
Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump   [bouton] Copy

In Pumpfun aka Baton Corporation we trust!
```

### Ce qui n'existe pas sur le site

Aucune roadmap, aucune FAQ et aucun whitepaper. Ni dans la version en ligne, ni dans l'archive de septembre.

---

## (b) Adresse du token et liens sortants

### Mint

`Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump` (vérifié, deux sources concordantes)

- L'archive du 2026-09-20 l'affiche en clair. Elle le met aussi dans ses liens pump.fun et Dexscreener.
- L'API Dexscreener le donne comme `baseToken` de la paire liée par le site actuel : nom « baton », symbole « baton ».
- Le site actuel ne l'affiche plus. Il ne donne que l'adresse du pool.

Autres données de chaîne (vérifiées, valeurs du 2026-12-07) :

| Donnée | Valeur | Source |
|---|---|---|
| Pool PumpSwap baton/PUMP | `Cb7ZRgPLhji3Th7htXyKEqbXvNjPpeTvckXuWakBUhXu` | lien Dexscreener du site et `/api/holders` |
| Token de cotation | PUMP, `pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn` | API Dexscreener |
| Création de la paire | 2026-09-09 20:32 UTC | API Dexscreener (`pairCreatedAt`) |
| Détenteurs | 20 468, relevé de 18:59 UTC | `/api/holders`, source GeckoTerminal |
| Supply annoncée | 1 milliard, LP brûlée | archive de septembre seulement |

### Liens présents sur le site en ligne

| Lien | Où |
|---|---|
| https://x.com/baton_meme | nav, icône 𝕏 |
| https://x.com/i/communities/2030383272841154708 | nav « Community » et bouton « Enter the community » |
| https://dexscreener.com/solana/cb7zrgplhji3th7htxykeqbxvnjppetvckxuwakbuhxu | nav « Dexscreener » |
| https://x.com/sapijiju | carte de la section Lore |
| https://x.com/sapijiju/status/2096987429878002109 | « Read the original newsletter ↗ » |
| https://www.geckoterminal.com/solana/pools/Cb7ZRgPLhji3Th7htXyKEqbXvNjPpeTvckXuWakBUhXu | lien ↗ du compteur de détenteurs, fourni par `/api/holders` |

### Liens de l'ancienne version (archive)

- https://pump.fun/coin/Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump (« Buy Now » et icône Pump.Fun)
- https://dexscreener.com/solana/Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump
- https://x.com/i/communities/2030383272841154708

### Liens déclarés sur Dexscreener, absents du site

J'ai retiré les paramètres de suivi des URL.

- Telegram : https://t.me/baton_memes
- TikTok : https://www.tiktok.com/@batonarmy
- Instagram : https://www.instagram.com/batonarmy

Pas de Discord, ni sur le site, ni sur Dexscreener.

### Routes internes du site

| Route | Rôle | Appelée ? |
|---|---|---|
| `GET /api/holders` | nombre de détenteurs, rafraîchi chaque minute | oui |
| `GET /api/pfps/<id>/image` | image d'un PFP partagé | oui, une fois pour contrôle |
| `POST /api/pfps` | enregistre un PFP (nom, légendes, image) | non |
| `POST /api/generate` | accessoires IA via FLUX (prompt et image) | non |
| `/p/<id>` | page de partage d'un PFP | oui, un exemple |

---

## (c) Système visuel

### Palette relevée dans la CSS en ligne

La balise `<html>` porte la classe `dark`. Le site tourne donc sur la palette sombre.

Fonds et surfaces :

| Hex | Rôle |
|---|---|
| `#0a1c15` | fond général `--bg`, couleur du thème PWA (vert forêt très sombre) |
| `#10271e` | panneaux `--panel`, section studio, cartes |
| `#0b1e16` | fond de l'éditeur de PFP et des boutons d'option |
| `#091c13` | champs de saisie |
| `#17372c` | fond de l'écran d'entrée vidéo |
| `#080e0b` | carte façon tweet de la section Lore |

Accent menthe (la couleur signature) :

| Hex | Rôle |
|---|---|
| `#8af0b4` | `--mint` : bouton Dexscreener, bandeau défilant, boutons principaux, texte en `em` |
| `#b1ffce` | survol des boutons menthe |
| `#c5ffdc` | bordure du bouton « Pick up your Baton » |
| `#5aea98` | bordure « Baton » des PFP et fond des PFP par défaut ; vert de « $BATON » sur l'image OG ; couleur principale de l'ancienne version |
| `#123b28`, `#102b1b`, `#103c26`, `#153d26` | texte vert foncé posé sur la menthe |

Texte :

| Hex | Rôle |
|---|---|
| `#f5faf6` | texte principal `--white` |
| `#a6b6ad` | texte secondaire `--muted` |
| `#d3e1d7` | libellés de l'éditeur |
| `#ffffff20` | filets `--line` (blanc à 12 %) |

Bloc hero clair (sous l'image du siège) :

| Hex | Rôle |
|---|---|
| `#edf4eb` | fond |
| `#143a29` | titre |
| `#20844d` | « Pass the baton. » en vert soutenu |
| `#42604d`, `#526c5b` | paragraphes et libellés |

Couleurs ponctuelles :

| Hex | Rôle |
|---|---|
| `#e8bc60` / `#f4d589` / `#3b2b0d` | bouton doré « Enter the community », survol et texte |
| `#a2eab5` sur `#11281a` | surlignage `mark` de « Baton Corporation » dans la citation |
| `#dce8dc` / `#163021` | cadre façon tirage photo autour des mèmes |
| `#257cd8` | coche bleue « verified » |
| `#ffbd9d` sur `#71321d25` | messages d'erreur |

Couleurs mesurées dans les images (échantillons de pixels, valeurs approchées) :

- pilule pump : vert `#52d491` et blanc `#ffffff` ;
- bâton en photo : vert `#2cc483` ;
- bâton en rendu 3D : menthe de `#76b98e` à `#99d9b4` selon l'ombre ;
- image OG : fond `#0d0d0f`, texte `#5aea98`.

Le site est passé d'un noir neutre à un vert forêt. Palette de l'ancienne version (septembre) :

- fond `#0d0d0f`
- cartes `#161618`
- texte `#f8f8f8`
- gris `#a4a4a8`
- accent `#5aea98`
- texte sur accent `#0a140e`

### Polices

| Police | Usage | Fichiers |
|---|---|---|
| Manrope, variable 200-800 | titres `h1` à `h3` et citation de la carte tweet | 6 sous-ensembles woff2 auto-hébergés |
| DM Sans, variable 100-1000 | texte courant | 2 sous-ensembles woff2 auto-hébergés |
| Impact, puis « Arial Black », puis Anton | légendes des PFP, graisse 900, blanc `#ffffff` avec contour noir `#000000` | non hébergées, polices système |

Les titres sont serrés : `letter-spacing` de -4px sur `h1` et de -2px sur `h2`, graisse 500 à 600. Le bandeau défilant est en capitales très grasses (800). Ses lettres sont espacées de +0,08em. L'ancienne version utilisait la pile de polices système.

### Style d'illustration

- La mascotte est une vraie photo de chiot shiba inu détourée. Il se tient debout et serre un bâton contre lui.
- Le bâton est un tonfa : fût blanc, manche et poignée latérale verts. Ce sont les couleurs de la pilule pump.fun.
- Les scènes sont des images générées en rendu photoréaliste. On voit le siège de la corporation, un tribunal, une banque, un dojo et un circuit. Le vert est partout dans les décors.
- Les pilules pump deviennent des personnages : corps vert, tête blanche, yeux en points et sourire. Elles forment la foule, les clients et le public.
- La vidéo d'entrée montre un rendu 3D lisse du bâton seul, en menthe pastel, qui pivote devant le siège.
- Les PFP suivent le format mème classique : texte blanc en capitales Impact avec contour noir, en haut et en bas.

### Personnages

| Personnage | Preuve | Statut |
|---|---|---|
| Baton, le shiba au bâton | « Baton the dog holding a baton » (JS), toutes les images | vérifié |
| Les pilules pump | « smiling pump pills », « pump pill customers » (alt) | vérifié |
| Tung Tung Sahur, Chillhouse, Cupsey, Troll | alt de l'image hero | vérifié pour les noms |
| Cupsey = la pilule verte de l'image hero | ordre des noms dans l'alt comparé à l'image | déduit, confiance medium |
| dogwifhat (WIF), le shiba au bonnet rose | image `legacy/baton-crown.png` et phrase « Last cycle we had WIF » | déduit, confiance high |
| Le chat triste frappé | image `legacy/bonk.png`, mème « crying cat » connu | déduit, confiance medium |

### Motifs récurrents

- Le bâton tenu en diagonale contre la poitrine. C'est la pose de toutes les images.
- La gélule verte et blanche : logo, jetons de la banque, bannières du siège, foule.
- L'univers de l'entreprise : « Corporation », « employee », « You're hired », « Your first day », guichetier « TELLER ».
- L'étoile ✦ qui sépare les mots du bandeau.
- La flèche ↗ à la fin des boutons.
- Les mèmes posés comme des tirages photo légèrement tournés (-3° à +4°) avec une ombre portée.

### Ton de voix

Le ton est celui d'une fausse grande entreprise qui accueille ses nouveaux employés. Les phrases sont très courtes et pince-sans-rire. On y trouve l'argot crypto (GM, WAGMI, LFG, HODL, « DIAMOND PAWS », « NOT FINANCIAL ADVICE »). L'ancienne version était plus frontale : « Zero utility », « 100% dog », « Mess with the dog, you get the baton. » Le pied de page reste prudent : « Independent community project. Not affiliated with pump.fun. »

---

## (d) Ce que « baton » représente dans le lore

### Vérifié dans le texte

1. Baton est l'ancien nom de pump.fun. Citation en ligne : « Baton was the original name of pump.fun. The name never really went away — the team still uses it today. » Citation de l'archive : « it was Baton — an NFT staking protocol turned memecoin launchpad. Then they rebranded to the pill we all know. »
2. Le jeu de mots est littéral. On prend le nom de l'ancienne société et on donne un bâton à un chien. Citation : « We took the name, gave the dog a baton, and made it a meme. »
3. Baton est un personnage, le chien. Citation de l'archive : « He just stands there, menacing but cute, with his baton. »
4. « Baton Corporation » vient d'une formule de l'équipe pump.fun. La carte cite @sapijiju : « Written and Presented by the Baton Corporation for the Pump Foundation ». Le lien pointe vers une newsletter.
5. Le token est appairé à $PUMP. Citations : « The first $PUMP-paired meme. » et « Baton is the first coin paired with $PUMP through pump.fun. »
6. Le projet se dit repris par sa communauté. Citations : « BATON CTO » et « Run by the community. »

### Déduit

- Le bâton est un tonfa aux couleurs de la pilule pump.fun. Le chien porte donc l'ancien nom et les couleurs de la nouvelle marque. Confiance high.
- « Pass the baton » joue sur le relais : on passe le témoin. L'image du couronnement montre WIF qui passe la main à Baton. Le texte de l'archive dit : « Last cycle we had WIF, this cycle we have baton. » Confiance high.
- La reprise communautaire (CTO) se lit aussi comme un passage de témoin. Confiance medium.
- Le bâton sert aussi d'arme comique : « *BONK* » et « Mess with the dog, you get the baton. » Confiance high.
- Les détenteurs sont les « employés » de la corporation. Le PFP sert de badge d'employé. Confiance high.
- @sapijiju porte le badge pilule de l'organisation pump.fun sur X. J'en déduis qu'il fait partie de l'équipe pump.fun. Je n'ai pas vérifié son identité. Confiance medium.

---

## (e) Ce que je n'ai pas pu récupérer

- **La newsletter et les tweets** de @sapijiju et @baton_meme. X demande une connexion. Le contenu de la newsletter reste `unknown`.
- **Les anciens PFP de la communauté.** `/memes` n'affiche que les 24 derniers, sans pagination. J'ai gardé 20 fichiers : 4 étaient des doublons exacts.
- **Les sections disparues.** La CSS en ligne garde des sélecteurs qui n'ont plus de HTML. Une version intermédiaire avait donc ces blocs. Aucune archive ne les montre. Leurs textes et leurs images restent `unknown`. Les sélecteurs : `.ethos`, `.principles`, `.closing` (avec une image de fond), `.archive`, `.stamp`, `.generator-pending` et `.eyebrow`.
- **Les chunks JS de la version de septembre.** Ils ne sont plus servis par le site. Je n'ai récupéré que le HTML et la CSS archivés.
- **Les visuels de la fiche Dexscreener** (icône et bannière). Ils sont hors du domaine. Je ne les ai pas téléchargés. URL : `https://cdn.dexscreener.com/cms/images/9nrLv-ulY69PhjgY` et `https://cdn.dexscreener.com/cms/images/Aw2XDiH6QDwgfweT`.
- **Les appels POST** (`/api/generate`, `/api/pfps`). Ils sont exclus par la consigne. Le rendu FLUX n'a pas été testé.
- **Le comportement en navigateur.** Je n'ai pas ouvert le site dans un navigateur. L'animation d'entrée, le bandeau et le générateur sont décrits d'après le code.
- **Les variantes `/_next/image`.** Je ne les ai pas prises : j'ai les originaux en pleine résolution, comme le headquarters en 5504x3072.

Le site ne sert ni GIF, ni WebP, ni audio. La vidéo n'a pas de piste son.

Bugs relevés : `og:image`, `twitter:image`, `robots.txt` et `sitemap.xml` pointent vers `http://localhost:3000`. J'ai pris l'image OG sur `www.baton.meme`. Le sitemap liste `/`, `/generator` et `/memes`.

---

## Contrôle de sécurité

- Aucun texte ne s'adresse à une IA dans les fichiers collectés. J'ai cherché dans le HTML, la CSS, le JS et le manifeste.
- Le site a un vrai champ de prompt pour l'outil FLUX (« What should Baton wear? »). C'est une interface pour les visiteurs, pas une consigne.
- Un PFP de la communauté porte un nom qui tente une injection HTML : `"><b>rapid110</b>`. Le site l'échappe correctement. Le fichier correspondant est un carré vert uni de 64 px.
- Aucun fichier téléchargé n'a été exécuté. Les images et la vidéo ont seulement été lues ou décodées pour les décrire.
