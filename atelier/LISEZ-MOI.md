# L'atelier de Carte d'Aëla

Toute l'appli est dans le dossier **source**, un fichier par thème. GitHub les colle dans l'ordre des numéros pour fabriquer une seule page.

## Où trouver quoi

| Fichier | Ce qu'il contient |
|---|---|
| `010-page-debut.html` | Début de la page et emplacement des bibliothèques |
| `020-apparence.css` | Couleurs, tailles, disposition des écrans |
| `030-ecrans.html` | Les écrans, boutons et menus |
| `040-reglages.js` | Réglages : adresses, couches, version, texte des nouveautés |
| `050-outils.js` | Petits outils utilisés partout |
| `060-cartes.js` | Fonds de carte et chargement des images |
| `070-carte-hiver.js` | Carte d'hiver : neige vue par satellite, dessinée sur le relief |
| `080-couches-speciales.js` | Sentiers, soleil, satellite et réseau mobile dessinés comme des cartes |
| `090-configurations.js` | Liste des couches affichées et configurations |
| `100-refuges.js` | Refuges |
| `110-sommets.js` | Noms des sommets et des villages |
| `120-lignes-a-suivre.js` | Lignes qu’on peut suivre en traçant (IGN, OpenStreetMap) |
| `130-trace.js` | Tracé : poser, déplacer, supprimer, annuler |
| `140-altitudes.js` | Altitudes, dénivelés et temps |
| `150-profil.js` | Profil altimétrique |
| `160-gpx.js` | Fichiers GPX |
| `170-mes-traces-recherche.js` | Mes traces, recherche, onglets |
| `180-meteo.js` | Météo |
| `190-vue-3d.js` | Vue 3D |
| `200-soleil.js` | Soleil et ombres |
| `210-hors-ligne.js` | Hors ligne : réglages |
| `220-surprises.js` | Surprises du logo |
| `230-hors-ligne-zones.js` | Zones hors ligne : choisir, télécharger, peser, supprimer |
| `240-menus-telephone.js` | Barre du bas et feuilles qui montent |
| `250-relais-radio.js` | Relais radio de secours |
| `260-position.js` | Ma position (GPS) |
| `270-appareil-photo.js` | Appareil photo : nom des sommets |
| `280-enregistrement.js` | Enregistrement de la sortie |
| `290-avalanche.js` | Bulletin avalanche |
| `300-ou-aller.js` | Où aller : sorties Skitour et Camptocamp |
| `310-fond-et-stations.js` | Ski de fond |
| `320-stations.js` | Stations de ski et remontées mécaniques, à plat et en 3D (ancien dessin des câbles) |
| `330-neige-tombee.js` | Neige et pluie tombées |
| `340-logos-avalanche.js` | Logos du risque avalanche sur la carte, d’après le bulletin |
| `350-surprises-copains.js` | Les surprises des copains |
| `360-retour-mises-a-jour.js` | Bouton « Retour » du téléphone et mises à jour |
| `370-copies-de-securite.js` | Copies de sécurité des traces |
| `371-decor-socle.js` | Décor 3D : la base commune (chargement, mémoire, lumière) |
| `372-decor-falaises.js` | Décor 3D : roche des parois |
| `373-decor-lacs.js` | Décor 3D : lacs et ciel |
| `374-decor-batiments.js` | Décor 3D : bâtiments |
| `375-decor-arbres.js` | Décor 3D : arbres |
| `376-decor-remontees.js` | Décor 3D : remontées et lignes électriques |
| `377-decor-fluidite.js` | Décor 3D : qualité adaptée au téléphone, mesures |
| `378-decor-relief.js` | Décor 3D : maille du relief |
| `379-decor-boutons.js` | Décor 3D : boutons « Décor » et « Mesures » (essais : `ESSAI_3D` dans 040) |
| `380-demarrage.js` | Ce qui se passe à l’ouverture |
| `390-page-fin.html` | Fin de la page |

- **android/** : la partie propre à Android (appareil photo, enregistrement écran éteint, téléchargement en arrière-plan). Le code est dans `android/src`.
- **ski_de_fond.js** : relève l'état des domaines de ski de fond en journée, avec les mêmes fonctions que l'appli. Le résultat est `fond.json`, à la racine : ne le modifie pas à la main.

## Faire une modification

1. Repars toujours de la dernière version de ce dossier.
2. Ouvre le fichier du thème qui t'intéresse et modifie-le.
3. Pour essayer sur un ordinateur : télécharge tout le dépôt (bouton « Code », puis « Download ZIP »), fais ta modification, lance `python3 atelier/fabriquer.py`, puis ouvre `atelier/essai.html` dans Chrome.
4. Dans `040-reglages.js`, change le texte `NOUVEAUTES` : les points modifiés, courts, séparés par « | ». L'appli en fait une liste quand elle propose la nouvelle version.
5. Dépose les fichiers modifiés **au même endroit**, dans `atelier/source` : « Add file », « Upload files », « Commit changes ». Dépose-les tous en une seule fois.
6. GitHub fait le reste en quelques minutes : il vérifie que la page démarre, lui donne le numéro suivant, la signe et la met en ligne. Suivi dans l'onglet « Actions » : coche verte, c'est parti ; croix rouge, rien n'a été publié.

**Attention : chaque dépôt est proposé directement à tout le monde.** Chacun choisit « Installer » ou « Plus tard ».

## À savoir

- Garde le numéro au début des noms de fichiers : il donne l'ordre. Une fonction peut servir dans un autre fichier, tout est collé ensemble.
- Une modification de `source/` est proposée toute seule sur les téléphones. Une modification de `android/` refait l'APK : il faut le retélécharger sur le site et le réinstaller par-dessus.
- Ne touche pas à `index.html`, `Preparation_ski_rando.html`, `version.json` ni à l'APK, à la racine : GitHub les refabrique.
- Ne change pas `CODE_VERSION` ni `SITE_MAJ` : GitHub s'occupe du numéro.
- Laisse les repères `/*LEAFLET_JS*/`, `/*MAPLIBRE_JS*/`, `/*PDF_JS*/` et les autres à leur place.
