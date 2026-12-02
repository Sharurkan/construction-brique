# Crédits

Ce jeu est fait uniquement avec des éléments libres. Merci aux créateurs qui
partagent leur travail ! Les images, sons et la police sont dans le dossier
`assets/` du jeu. Les fichiers ont été renommés, mais leur contenu n'a pas été
modifié. Le nom d'origine de chaque fichier est indiqué ci-dessous
(« fichier du jeu ← fichier d'origine »).

## Graphismes et sons : Kenney (CC0)

Auteur : **Kenney Vleugels — Kenney** (https://www.kenney.nl)
Licence : **Creative Commons Zero (CC0 1.0), domaine public** —
https://creativecommons.org/publicdomain/zero/1.0/
Citer l'auteur n'est pas obligatoire, mais nous le faisons avec plaisir.
(Licence vérifiée dans le fichier `License.txt` de chaque archive officielle.)

### Voxel Pack — textures des blocs et pioche

Source : https://kenney.nl/assets/voxel-pack

Dossier `textures/` (images de 128 × 128 pixels, depuis `PNG/Tiles/`) :

| Fichier du jeu | Fichier Kenney |
| --- | --- |
| grass_top.png | grass_top.png |
| grass_side.png | dirt_grass.png |
| dirt.png | dirt.png |
| stone.png | stone.png |
| cobblestone.png | gravel_stone.png |
| log_top.png | trunk_top.png |
| log_side.png | trunk_side.png |
| planks.png | wood.png |
| leaves.png | leaves_transparent.png |
| brick.png | brick_red.png |
| glass.png | glass.png |
| sand.png | sand.png |
| ore_diamond.png | stone_diamond.png |
| ore_gold.png | stone_gold.png |
| ore_emerald.png | redstone_emerald.png |
| ore_ruby.png | greystone_ruby.png |
| ore_coal.png | stone_coal.png |
| ore_iron.png | stone_iron.png |
| ore_silver.png | stone_silver.png |
| wool.png | cotton_tan.png |
| bedrock.png | greystone.png |
| glass_frame.png | glass_frame.png |
| water.png | water.png |
| lava.png | lava.png |

Dossier `icons/` : btn_break.png ← `PNG/Items/pick_diamond.png`.

Pendant le jeu, les textures sont réduites à 64 × 64 pixels. La texture
`wool.png` (cotton_tan) est recolorée en 9 couleurs de laine vives (blanc,
rouge, orange, jaune, vert, bleu, violet, rose, noir).

Blocs pleins d'or, d'émeraude et de diamant : le Voxel Pack n'en contient pas. Ils sont
obtenus en **recolorant** la texture `glass_frame.png` (cadre biseauté) au
chargement du jeu, en jaune or, en vert émeraude et en bleu diamant (simple changement de
couleur, rien n'est dessiné en plus). C'est une œuvre dérivée d'un fichier
CC0, donc CC0 elle aussi. Le fichier `glass_frame.png` est livré tel quel.

Eau : la texture `water.png` est livrée telle quelle ; pendant le jeu elle est
teintée en bleu, rendue semi-transparente et animée (défilement) par le moteur.

Lave : la texture `lava.png` est livrée telle quelle ; pendant le jeu elle est rendue sans
ombre, un peu plus lumineuse, et animée (défilement et pulsation) par le moteur.

Les petits cubes de la palette sont dessinés avec ces mêmes textures.

Le ciel (nuages, soleil, montgolfières, arc-en-ciel, oiseaux et dragon) est construit
**uniquement avec des cubes** texturés par ces mêmes tuiles du Voxel Pack : la laine
(`wool.png`, teintée en couleurs) et les planches (`planks.png`). Les formes sont
assemblées par le code du jeu (`src/game/sky/`) ; aucune image n'a été ajoutée pour le ciel.

Les meubles et les portes (lits, armoire, table, chaises, bibliothèque, canapés, lampe,
coffre, plante en pot, tapis, porte en bois, porte vitrée, trappe, portillon et barrière)
sont eux aussi construits **uniquement avec des pavés** texturés par ces mêmes tuiles du
Voxel Pack (planches, rondins, laine teintée, verre, feuilles, sable, terre, blocs d'or,
d'émeraude et de diamant recolorés). Les formes sont assemblées par le code du jeu
(`src/game/furniture/`) ; aucun modèle 3D ni aucune image n'a été ajouté (CC0, comme les
tuiles). Leurs petites images de la palette sont dessinées avec ces mêmes pavés.

Les monstres du mode « monstres » (Gloup et ses amis, squelette, zombie, fantôme, momie…),
l'épée de diamant tenue en main et les étoiles sont construits de la même façon,
**uniquement avec des pavés** texturés par ces mêmes tuiles, assemblés par
le code du jeu (`src/game/monsters/`) ; aucun modèle 3D ni aucune image n'a été ajouté. Les
deux vignettes de choix du mode (fleur et Gloup) sont dessinées avec ces mêmes pavés.

Icône de l'application (`icons/icon-*.png`, `icons/apple-touch-icon-180.png`,
`favicon.png`) : un cube dessiné avec `grass_top.png` et `grass_side.png` du
Voxel Pack, sur fond bleu ciel (œuvre dérivée, CC0 elle aussi).

### Mobile Controls — joystick et icônes de boutons

Source : https://kenney.nl/assets/mobile-controls

Dossier `icons/` (dessins SVG, depuis `Vector/`) :

| Fichier du jeu | Fichier Kenney |
| --- | --- |
| joystick_base.svg | Style H/joystick_circle_pad_a.svg |
| joystick_knob.svg | Style H/joystick_circle_nub_a.svg |
| btn_place.svg | Icons/icon_hand.svg |
| btn_jump.svg | Icons/icon_jump.svg |
| btn_fullscreen.svg | Icons/icon_size_larger.svg |
| btn_fullscreen_exit.svg | Icons/icon_size_smaller.svg |
| btn_sound_on.svg | Icons/icon_sound.svg |
| btn_sound_off.svg | Icons/icon_sound_disabled.svg |
| btn_sword.svg | Icons/icon_sword.svg |

### Game Icons — autres icônes

Source : https://kenney.nl/assets/game-icons

Dossier `icons/` (images de 100 × 100 pixels, depuis `PNG/White/2x/`) :

| Fichier du jeu | Fichier Kenney |
| --- | --- |
| btn_new_world.png | home.png |
| btn_credits.png | information.png |
| btn_fly.png | arrowUp.png |
| btn_fly_down.png | arrowDown.png |

### Impact Sounds — casser, poser, marcher

Source : https://kenney.nl/assets/impact-sounds

Dossier `sounds/` (sons OGG, depuis `Audio/`) :

| Fichier du jeu | Fichier Kenney |
| --- | --- |
| break_wood_1..3.ogg | impactPlank_medium_000..002.ogg |
| break_stone_1..3.ogg | impactMining_000..002.ogg |
| break_glass_1..2.ogg | impactGlass_light_000..001.ogg |
| break_soft_1..3.ogg | impactSoft_medium_000..002.ogg |
| place_1..3.ogg | impactGeneric_light_000..002.ogg |
| step_grass_1..3.ogg | footstep_grass_000..002.ogg |
| step_wood_1..2.ogg | footstep_wood_000..001.ogg |
| step_stone_1..2.ogg | footstep_concrete_000..001.ogg |

### Interface Sounds — saut, sélection, « plouf », ouvrir et fermer

Source : https://kenney.nl/assets/interface-sounds

Dossier `sounds/` :

| Fichier du jeu | Fichier Kenney |
| --- | --- |
| jump_1.ogg | maximize_001.ogg |
| select_1.ogg | select_001.ogg |
| splash_1.ogg | drop_002.ogg |
| open_1.ogg | open_001.ogg |
| close_1.ogg | close_001.ogg |

(`open_1.ogg` et `close_1.ogg` : ouvrir et fermer une porte, une trappe, un portillon, une
armoire ou un coffre.)

### UI Audio — clic

Source : https://kenney.nl/assets/ui-audio

Dossier `sounds/` :

| Fichier du jeu | Fichier Kenney |
| --- | --- |
| click_1.ogg | click1.ogg |

### Music Jingles — musique « nouveau monde »

Source : https://kenney.nl/assets/music-jingles

Dossier `sounds/` :

| Fichier du jeu | Fichier Kenney |
| --- | --- |
| new_world_1.ogg | Pizzicato jingles/jingles_PIZZI00.ogg |

## Police : Andika (SIL)

- Fichiers : `fonts/Andika-Regular.woff2` et `fonts/Andika-Bold.woff2`
  (version 7.000, dossier `web/` de la publication officielle).
- Source : https://github.com/silnrsi/font-andika/releases (Andika-7.000.zip)
  — page du projet : https://software.sil.org/andika/
- Copyright (c) 2004-2025 SIL Global (https://www.sil.org/), avec les noms de
  police réservés « Andika » et « SIL ».
- Licence : **SIL Open Font License 1.1** — texte complet dans
  `assets/fonts/OFL.txt` et sur https://openfontlicense.org
- La police est utilisée telle quelle. Une version modifiée (par exemple avec
  moins de caractères) n'aurait pas le droit de s'appeler « Andika » ni « SIL ».

## Bibliothèques (code)

Le jeu contient le code de ces bibliothèques libres. Le texte complet de
chaque licence est livré avec le jeu, dans le dossier `licenses/`.

- **Three.js** (moteur 3D, version 0.187) — https://threejs.org
  Auteur : © 2010-2026 three.js authors.
  Licence : **MIT** — texte : `licenses/three-LICENSE.txt`
- **Workbox** (fonctionnement hors ligne : `sw.js`, `workbox-*.js`,
  workbox-window, version 7.4) — https://developer.chrome.com/docs/workbox
  Auteur : © 2018 Google LLC.
  Licence : **MIT** — texte : `licenses/workbox-LICENSE.txt`
- **vite-plugin-pwa** (installation de l'application, version 2.0) —
  https://vite-pwa-org.netlify.app
  Auteur : © 2020 Anthony Fu.
  Licence : **MIT** — texte : `licenses/vite-plugin-pwa-LICENSE.txt`
- **Vite** (outil de construction du jeu, dont un petit morceau de code est
  inclus, version 8.3) — https://vite.dev
  Auteur : © 2019 VoidZero Inc. et les contributeurs de Vite.
  Licence : **MIT** — texte : `licenses/vite-LICENSE.txt`
