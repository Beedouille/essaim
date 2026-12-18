ESSAIM est une carte qu'on modifie à plusieurs et une app pour se déplacer en groupe sans se perdre : manifs, festivals, conventions, randos, urbex. L'esthétique est underground et nocturne : un fond presque noir, un seul magenta qui signe tout ce qui compte, une ville en 3D filaire qui change d'humeur avec la météo. Le style doit rester lisible en marchant, en plein soleil comme sous la pluie, avec une main.

> Nom de travail. Pas encore de logo : le nom s'écrit en `display` (Chakra Petch), en capitales. Ne dessine pas de logo à sa place.

## Ton et voix

- Tutoie toujours. Phrases courtes, verbe d'abord : « Rejoins le ralliement », « Coupe le partage ».
- Reste calme sous pression. Jamais d'exclamation, jamais d'emoji, jamais d'humour dans une alerte. « Gaz signalé place de la Comédie · 4 min », pas « Attention !! Gaz !! ».
- Étiquettes, onglets et mots de signalement en CAPITALES (`label`). Phrases et messages en casse normale (`body`).
- Chiffres, heures, minuteurs et coordonnées toujours en `data` ou `coord` (mono) : `14:20`, `12 MIN`, `3 CONF.`.
- Dis toujours combien de temps une info vit : « Partage jusqu'à 18:30 », « Expire dans 6 min ». Rien n'est éternel dans ESSAIM, et l'interface le montre.

## Couleur

L'interface est toujours sombre. Il n'y a pas de thème clair.

- Pose les écrans sur `surface-100`, les panneaux HUD sur `surface-200`, les survols et champs sur `surface-300`. `void` est réservé au fond derrière la carte et aux écrans de lancement.
- Texte : `ink` pour tout ce qui se lit, `ink-muted` pour le secondaire. `ink-faint` seulement pour le désactivé.
- `magenta` est rare et veut toujours dire **toi / l'action / le point où aller** : ta position, le bouton principal (un seul par écran), le trajet actif, les ralliements, les grands axes de la carte. Texte posé dessus : `on-magenta`. En petit texte sur fond sombre, utilise `magenta-hot`.
- `cyan` veut toujours dire **les autres** : amis et membres du groupe. Jamais pour une action.
- Les quatre couleurs `signal-*` sont réservées aux signalements. Elles ne servent à rien d'autre, même pas à décorer.
- Le focus clavier est un contour `ink` de 2px qui suit le biseau.

## La carte et la météo

Les six thèmes de ce système sont des **ambiances météo**, pas des thèmes d'interface : seuls les tokens `map-*` changent, l'interface reste identique.

| Météo reçue | Ambiance | Ce qui change |
| --- | --- | --- |
| Ciel dégagé, nuit ou jour | `clear` | étoiles (`map-fx`), arêtes magenta franches |
| Pluie, bruine | `rain` | rues plus claires et bleutées (`map-road`, sol mouillé), traînées de pluie |
| Brouillard, brume | `fog` | tout se rapproche du gris, arêtes atténuées, voile `map-fx` |
| Orage | `storm` | arêtes violettes électriques, éclairs ponctuels |
| Neige | `snow` | toits blancs (`map-roof`), sol plus clair, flocons |
| Canicule (≥ 33 °C) | `heat` | teinte brique, ondulation de chaleur au ras du sol |

- Si plusieurs conditions se cumulent, applique la priorité : `storm` > `snow` > `rain` > `fog` > `heat` > `clear`.
- Passe d'une ambiance à l'autre en fondu de 2 s. Les effets `map-fx` restent discrets : ils ne cachent jamais un marqueur ni un nom de rue.
- Dessine les bâtiments en blocs extrudés : façades `map-block`, toits `map-roof`, arêtes `map-edge` à 40–60 % d'opacité. Ces arêtes filaires sont la signature visuelle de la carte.
- L'eau est violette (`map-water`), jamais bleue. Les parcs sont presque noirs (`map-green`).
- Écris les noms de rues en `coord`, couleur `map-label`, en capitales.
- Ce qu'on ajoute par-dessus garde toujours ses couleurs, quelle que soit l'ambiance : trajets et ralliements en `magenta`, membres en `cyan`, signalements en `signal-*`.

## Formes : qui est qui

La forme dit la nature d'un point avant sa couleur.

- **Rond** (`radius-pill`) = une personne. Rien d'autre n'est rond.
- **Carré biseauté** (`cut-sm`) = un signalement.
- **Losange** = un lieu donné par l'organisateur : ralliement, point de rendez-vous.
- **Ligne épaisse avec chevrons** = un trajet. Ligne fine lumineuse = un grand axe de la carte.

Le reste de l'interface est angulaire : `radius-0` par défaut, coin haut-droit coupé (`cut-sm` sur les boutons, `cut-md` sur les panneaux et les feuilles du bas). `radius-sm` seulement pour les chips.

## Signalements

| Signalement | Couleur | Pictogramme |
| --- | --- | --- |
| GAZ, NE PAS PASSER | `signal-danger` | vagues, losange barré |
| POLICE, HÉLICO | `signal-police` | écusson, rotor |
| CORTÈGE | `signal-crowd` | trois mâts |
| ACCIDENT, NASSE | `signal-alert` | triangle, cercle qui se referme |
| RALLIEMENT | `magenta` | double losange |

- Affiche toujours le pictogramme **et** le mot : la couleur seule ne suffit jamais (daltonisme, plein soleil).
- Affiche sous chaque signalement son âge et ses confirmations en `data` : `4 MIN · 6 CONF.`.
- Dans le dernier quart de sa durée de vie, un signalement passe à 50 % d'opacité.

## Typographie

- `display` (Chakra Petch) pour les titres et les étiquettes : `display` à l'accueil, `title` pour un groupe ou un trajet, `label` pour le HUD.
- `body` et `body-sm` (IBM Plex Sans) pour tout ce qui se lit en phrases.
- `data` et `coord` (JetBrains Mono) pour les chiffres. Utilise toujours des chiffres à chasse fixe pour qu'un minuteur ne tremble pas.

## Espacement et mise en page

- Grille de 4px : `space-1` à `space-8`. La marge d'écran sur mobile est `space-4`.
- Sur la carte, les panneaux flottent (`panel`, `blur-hud`) et ne couvrent jamais plus d'un tiers de l'écran. Tout s'affiche ou se masque par couche.
- Les cibles tactiles font au moins 40px de haut. L'app se manipule en marchant.

## Iconographie

- Pictogrammes au trait, grille de 24, trait de 2px, extrémités carrées et angles vifs, en `currentColor`. Pas d'icônes remplies, pas d'emoji.
- Le jeu de pictogrammes est original. N'emprunte aucun symbole, logo, crâne ou masque issu de jeux vidéo ou de groupes existants.

## Mouvement

- Mouvements courts (150–200 ms), sans rebond.
- Le seul effet « glitch » autorisé est un décalage RGB de 120 ms à l'apparition d'une alerte. Jamais en boucle.
- Les membres en direct ont un halo `cyan-veil` qui pulse toutes les 2 s. Avec la réduction des animations activée, le halo reste fixe.
