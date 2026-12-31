# L'atelier de Carte d'Aëla

Toute l'appli est dans le dossier **source**, un fichier par thème. GitHub les colle dans l'ordre des numéros pour fabriquer une seule page.

## Où trouver quoi

| Fichier | Ce qu'il contient |
|---|---|
| `010-page-debut.html` | Début de la page et emplacement des bibliothèques |
| `019-balises.css` | Vent mesuré par les balises : apparence |
| `020-apparence.css` | Couleurs, tailles, disposition des écrans |
| `021-couper-coller.css` | Couper, coller une trace : apparence |
| `022-ou-liste.css` | Où skier, liste des massifs : apparence |
| `023-sorties.css` | Où aller : apparence |
| `024-finitions.css` | Finitions : repère de recherche, attente du GPS, soleil, radar, téléphone couché |
| `025-nuit-nouveaux-ecrans.css` | Thème sombre des nouveaux écrans (la base est à la fin de `020`) |
| `026-visee-apparence.css` | Visée : apparence de tout l’écran |
| `027-legende.css` | Légende de la carte : apparence |
| `028-carte-ou.css` | Où skier, carte neige et vent : apparence |
| `028-fiche-massif.css` | Où skier, fiche d’un massif ou d’un endroit : apparence |
| `029-neige-soleil.css` | Neige récente, soleil et ombres : apparence |
| `030-ecrans.html` | Les écrans, boutons et menus |
| `040-reglages.js` | Réglages : adresses, couches, version, texte des nouveautés |
| `050-outils.js` | Petits outils utilisés partout |
| `055-traces-pliees.js` | Écriture courte des longues traces dans la mémoire |
| `060-cartes.js` | Fonds de carte et chargement des images |
| `065-cartes-nettes.js` | Cartes plus lisibles : pentes posées comme une encre, courbes sur la photo, SCAN 25 plus fin |
| `070-carte-hiver.js` | Carte d'hiver : neige vue par satellite, dessinée sur le relief |
| `072-essai-neige-foret.js` | Version d’essai : ancien ou nouveau calcul de la neige près des arbres |
| `080-couches-speciales.js` | Sentiers, soleil, satellite et réseau mobile dessinés comme des cartes |
| `082-neige-recente.js` | Neige récente : date, passages du satellite, nuages, neige tombée depuis |
| `090-configurations.js` | Liste des couches affichées et configurations |
| `100-refuges.js` | Refuges |
| `110-sommets.js` | Noms des sommets et des villages |
| `120-lignes-a-suivre.js` | Lignes qu’on peut suivre en traçant (IGN, OpenStreetMap) |
| `125-accrochage.js` | Coller le doigt aux sentiers et trouver le chemin |
| `130-trace.js` | Tracé : poser, déplacer, supprimer, annuler |
| `140-altitudes.js` | Altitudes, dénivelés et temps |
| `145-bilan-sortie.js` | Bilan d’une sortie : arrêts, montées, descentes |
| `150-profil.js` | Profil altimétrique |
| `160-gpx.js` | Fichiers GPX |
| `165-import-gpx.js` | Import GPX fidèle, longues traces, altitudes du fichier |
| `170-mes-traces-recherche.js` | Mes traces, recherche, onglets |
| `172-recherche-fautes.js` | Recherche qui pardonne les fautes |
| `174-recherche-resultats.js` | Résultats de la recherche : refuges, parkings, stations, traces |
| `175-couper-coller.js` | Inverser, couper, coller une trace |
| `180-meteo.js` | Météo |
| `185-meteo-heures.js` | Météo heure par heure, neige tombée et à venir |
| `190-vue-3d.js` | Vue 3D |
| `195-menus-3d.js` | Vue 3D : repères, bulles, zones et profil de la carte, montrés aussi sur le relief |
| `200-soleil.js` | Soleil et ombres |
| `210-hors-ligne.js` | Hors ligne : réglages |
| `220-surprises.js` | Surprises du logo |
| `230-hors-ligne-zones.js` | Zones hors ligne : choisir, télécharger, peser, supprimer |
| `240-menus-telephone.js` | Barre du bas et feuilles qui montent |
| `245-hors-ligne-suite.js` | Zones hors ligne : sur la carte, fiche, mise à jour, décor 3D |
| `250-relais-radio.js` | Relais radio de secours |
| `260-position.js` | Ma position (GPS) |
| `270-appareil-photo.js` | Appareil photo : nom des sommets |
| `271-photo-et-noms.js` | Visée : filtre de la boussole, étiquettes, calage, image plus fine |
| `272-cretes.js` | Visée : contour des crêtes et contraste des plans |
| `273-visee-zoom.js` | Visée : zoom, choix des noms, sommets cachés, fiche d’un sommet |
| `274-visee-disposition.js` | Visée : disposition des boutons, panneau « Options » |
| `275-visee-figer.js` | Visée : « Figer » et « Reprendre » |
| `276-visee-roche.js` | Visée : roche des parois, la même qu'en 3D (372) |
| `280-enregistrement.js` | Enregistrement de la sortie |
| `285-rythme-batterie.js` | Rythme de l’enregistrement et mesure de la batterie |
| `290-avalanche.js` | Bulletin avalanche |
| `300-ou-aller.js` | Où aller : sorties Skitour et Camptocamp |
| `301-sorties-tri-carte.js` | Où aller : tri, filtres, carte des sorties, sorties gardées |
| `310-fond-et-stations.js` | Ski de fond |
| `320-stations.js` | Stations de ski et remontées mécaniques, à plat et en 3D (ancien dessin des câbles) |
| `325-etat-stations.js` | Stations de ski alpin : remontées et pistes ouvertes, lues dans les bulletins publics |
| `330-neige-tombee.js` | Limite gratuite d’Open-Meteo et mémoire des demandes |
| `331-vent-et-neige.js` | Où skier : neige et vent à quatre altitudes, bilans par endroit et par massif, points de vallée pour le vent à 1 500 et 2 000 m, modèle de secours pour le vent |
| `332-balises.js` | Vent mesuré par les balises (Météo-France par GitHub, OpenWindMap en direct) |
| `333-carte-ou.js` | Où skier : carte neige et vent |
| `334-fiche-massif.js` | Où skier : fiche d’un massif ou d’un endroit |
| `336-ou-liste.js` | Où skier : liste des massifs (onglet « Massifs ») |
| `340-logos-avalanche.js` | Logos du risque avalanche sur la carte, d’après le bulletin |
| `350-surprises-copains.js` | Les surprises des copains |
| `360-retour-mises-a-jour.js` | Bouton « Retour » du téléphone et mises à jour |
| `365-legende.js` | Légende de la carte et valeur à l’endroit touché |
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
- **ski_de_fond.js** : relève l'état des domaines de ski de fond et des stations de ski alpin en journée, avec les mêmes fonctions que l'appli. Il relève ensuite le vent mesuré par les balises de Météo-France, dans un programme à part : s’il échoue, les pistes sont quand même gardées. Le résultat est `fond.json`, à la racine : ne le modifie pas à la main.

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
