# L'atelier de Carte d'Aëla

- **source.html** : toute l'appli (écrans, cartes, boutons, 3D). C'est presque toujours ce fichier qu'on modifie.
- **android/** : la partie propre à Android (appareil photo, enregistrement écran éteint, téléchargement en arrière-plan). Le code est dans `android/src`.

## Faire une modification

1. Repars toujours de la dernière version de ce dossier.
2. Pour essayer sur un ordinateur : télécharge tout le dépôt (bouton « Code », puis « Download ZIP »), modifie `atelier/source.html`, lance `python3 atelier/fabriquer.py`, puis ouvre `atelier/essai.html` dans Chrome.
3. Dans `source.html`, change la phrase `NOUVEAUTES` : c'est elle que l'appli montre quand elle propose la nouvelle version.
4. Dépose le fichier modifié **au même endroit dans ce dossier** : « Add file », « Upload files », « Commit changes ».
5. GitHub fait le reste en quelques minutes : il vérifie que la page démarre, lui donne le numéro suivant, la signe et la met en ligne. Suivi dans l'onglet « Actions » : coche verte, c'est parti ; croix rouge, rien n'a été publié.

**Attention : chaque dépôt est proposé directement à tout le monde.** Chacun choisit « Installer » ou « Plus tard ».

## À savoir

- Une modification de `source.html` est proposée toute seule sur les téléphones. Une modification de `android/` refait l'APK : il faut le retélécharger sur le site et le réinstaller par-dessus.
- Ne touche pas à `index.html`, `Preparation_ski_rando.html`, `version.json` ni à l'APK, à la racine : GitHub les refabrique.
- Ne change pas `CODE_VERSION` ni `SITE_MAJ` : GitHub s'occupe du numéro.
- Laisse les repères `/*LEAFLET_JS*/`, `/*MAPLIBRE_JS*/`, `/*PDF_JS*/` et les autres à leur place.
- `ski_de_fond.js` relève l'état des domaines de ski de fond en journée, avec les mêmes fonctions que l'appli. Le résultat est `fond.json`, à la racine : ne le modifie pas à la main.
