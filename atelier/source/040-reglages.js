"use strict";
/* ======================================================================
   1. RÉGLAGES : c'est ici qu'on change une adresse, une couche, un seuil
   ====================================================================== */
const IGN = "https://data.geopf.fr/";
const CLE_SCAN25 = "ign_scan_ws";     // clé partagée transitoire de l'IGN. Si le SCAN 25 ne s'affiche plus, c'est elle qui a changé.

const tuiles = (couche, format, grille = "PM", prive = false) =>
  IGN + (prive ? "private/wmts?apikey=" + CLE_SCAN25 + "&" : "wmts?") +
  "SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal&LAYER=" + couche +
  "&FORMAT=" + format + "&TILEMATRIXSET=" + grille + "&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";

// Toutes les couches se superposent. L'ordre ci-dessous est l'ordre de départ : la première est au-dessus.
// fond : carte complète. plein : à 100 %, elle cache tout ce qui est dessous (on évite alors de le charger).
// opacite : fondu de départ en %. visible : affichée au premier lancement. ombrage : assombrit les cartes du dessous au lieu de les voiler.
const VERSION = "1.12", CODE_VERSION = 85;                // les deux sont écrits par fabrique.sh
const SITE_MAJ = "https://thomameignan-lab.github.io/Carte_d-aela-/";                                        // adresse du site des mises à jour, avec / à la fin. Vide : pas de mise à jour automatique
const ESSAI_3D = false;      // version d'essai : montre le bouton « Mesures » de la vue 3D (fluidité, mémoire, téléchargement). À mettre à false avant de publier.
const NOUVEAUTES = "Où skier : massifs comparés, neige tombée, vent à quatre altitudes, prévision 48 h. | Jumelles : crêtes, zoom, noms des sommets, et « Figer » pour regarder tranquillement. | Parois en roche dessinée, en 3D et aux jumelles, à la place des photos étirées. | Carte d'hiver : forêts enneigées, plus de fond vert. | Neige récente avec sa date et ses nuages. Soleil : heure par heure, sur un point ou une zone. | Traces : coupe, colle, inverse. Montées et descentes séparées. | Légende, pentes plus lisibles, zoom plus fort. Recherche qui pardonne les fautes. | Sorties à trier et à voir sur la carte. Météo par heure. Zones hors ligne à jour.";      // montré quand l'appli propose cette version. Quelques points courts, séparés par « | ». À changer à chaque version : resté le même, il n'est pas montré.
const COUCHES = {
  reseau: { nom: "Réseau mobile", reseau: true, opacite: 45 },
  soleil: { nom: "Soleil et ombres", soleil: true, opacite: 100 },
  toponymes: { nom: "Noms des lieux", url: tuiles("GEOGRAPHICALNAMES.NAMES", "image/png", "PM_6_18"), zoomMin: 6, zoomMax: 18, opacite: 100 },      // images transparentes, à poser sur une photo ; leur contour est déjà dedans. En 3D, ces textes s'étaleraient sur les falaises : les étiquettes droites les remplacent
  routes: { nom: "Routes", url: tuiles("TRANSPORTNETWORKS.ROADS", "image/png", "PM_6_18"), zoomMin: 6, zoomMax: 18, opacite: 70 },
  cign:   { nom: "Sentiers IGN", sentiers: "chemins", opacite: 90 },
  cosm:   { nom: "Sentiers OSM", sentiers: "osm", opacite: 90 },
  courbes: { nom: "Courbes de niveau", url: tuiles("ELEVATION.CONTOUR.LINE", "image/png", "PM_6_18"), zoomMin: 15, zoomMax: 18, opacite: 75, retouche: "courbes", dePres: true },      // pour la photo ; cachées de loin, où elles la couvriraient
  ski:    { nom: "Traces de ski", url: tuiles("TRACES.RANDO.HIVERNALE", "image/png", "PM_6_16"), zoomMin: 6, zoomMax: 16, opacite: 90, visible: true, teintable: true },
  pentes: { nom: "Pentes > 30°",  url: tuiles("GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN", "image/png"), zoomMax: 17, opacite: 85, visible: true, verifierVide: true, retouche: "pentes" },
  mnthd:  { nom: "Relief LiDAR HD",     url: tuiles("IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW", "image/png"), zoomMax: 18, opacite: 60, ombrage: true },
  mnshd:  { nom: "Surface LiDAR HD",    url: tuiles("IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW", "image/png"), zoomMax: 18, opacite: 60, ombrage: true },     // MNS : avec les arbres et les bâtiments
  mnt:    { nom: "Relief IGN",          url: tuiles("IGNF_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW", "image/png", "PM_6_17"), zoomMin: 6, zoomMax: 17, opacite: 60, ombrage: true },
  scan25: { nom: "SCAN 25",                url: tuiles("GEOGRAPHICALGRIDSYSTEMS.MAPS", "image/jpeg", "PM", true), zoomMax: 16, opacite: 100, visible: true, fond: true, plein: true, zoomFin: 16, suite: "plan", details: { 0: "Dessin : automatique", 15: "Garder le 1:25 000 en dézoomant", 16: "Garder le 1:25 000, plus fin" } },
  plan:   { nom: "Plan IGN",               url: tuiles("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "image/png"), zoomMax: 18, opacite: 100, fond: true, plein: true },
  topo:   { nom: "OpenTopoMap",   url: "https://tile.opentopomap.org/{z}/{x}/{y}.png", zoomMax: 17, opacite: 100, fond: true, plein: true, osm: true },
  osm:    { nom: "OpenStreetMap", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", zoomMax: 18, opacite: 100, fond: true, plein: true, osm: true },
  hiver:  { nom: "Copernicus", satellite: true, fond: true, opacite: 100 },
  photohiver: { nom: "Carte d'hiver", satellite: true, neige: true, fond: true, opacite: 100 },      // carte dessinée sur le relief, avec la neige de PERIODE_NEIGE
  photo:  { nom: "Photo d'été", url: tuiles("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg"), zoomMax: 19, opacite: 100, fond: true, plein: true },
};
// Réseau mobile 4G (Arcep) : couleur de chaque niveau. L'absence de réseau est colorée elle aussi, car c'est elle qui compte en montagne.
const NIVEAUX_RESEAU = [["Aucun", [178, 24, 43]], ["Limité", [253, 200, 90]], ["Bon", [127, 191, 123]], ["Très bon", [27, 120, 55]]];
// D'où vient chaque carte : affiché sous son nom
const SOURCES_CARTES = {
  toponymes: "IGN, BD TOPO : villages, sommets, cols, rivières", routes: "IGN, BD TOPO",
  soleil: "calculé sur le relief IGN et LiDAR HD, sans les nuages", photohiver: "carte dessinée : relief et arbres LiDAR HD, neige de janvier et février 2026 vue par Sentinel-2 (20 m), photo IGN sous la neige", reseau: "Arcep, simulation des opérateurs", cign: "IGN, BD TOPO", cosm: "Contributeurs OpenStreetMap", ski: "IGN", pentes: "IGN, calculé sur le relief sans neige", courbes: "IGN, dessinées en clair pour la photo, à partir du zoom 15", mnthd: "IGN, MNT LiDAR HD (sol nu)", mnshd: "IGN, MNS LiDAR HD (avec arbres et bâtiments)", mnt: "IGN", scan25: "IGN, carte 1:25 000", plan: "IGN",
  topo: "OpenTopoMap, données OpenStreetMap et SRTM", osm: "Contributeurs OpenStreetMap", hiver: "Copernicus Sentinel-2, 10 m, via Microsoft", photo: "IGN, photos aériennes",
};
const SOURCES_INFOS = [
  ["Dénivelé et profil", "IGN : LiDAR HD, complété par le RGE ALTI"], ["Relief 3D", "IGN : LiDAR HD, puis RGE ALTI ; relief mondial Terrain Tiles en attendant"], ["Sentiers et lignes à suivre", "IGN (ski de rando, BD TOPO) et OpenStreetMap"],
  ["Bulletin avalanche", "Météo-France, archive publique data.gouv.fr"], ["Sorties récentes", "Camptocamp et Skitour"], ["Refuges", "refuges.info"], ["Recherche de lieux", "IGN"], ["Radar", "RainViewer"], ["Prévision", "Open-Meteo : Météo-France, puis autres modèles"], ["Neige et pluie tombées", "Open-Meteo : modèles de Météo-France, puis autres modèles"], ["Relais radio", "Réseau Radio Sécurité Dauphiné ; zone calculée par l'appli"],
];
// Mélanges tout prêts : couche -> fondu en %, du dessus vers le dessous. Proposés dans « Ajouter une configuration » ; les 5 premiers sont déjà dans « Mes configurations » au départ (partie 9)
const MELANGES = {
  "Ski de rando": { mnthd: 50, ski: 100, pentes: 85, scan25: 100 },
  "Carte IGN": { ski: 90, mnthd: 60, scan25: 100 },
  "Neige récente": { ski: 100, hiver: 85, mnthd: 75 },
  "Photo d'été": { toponymes: 100, routes: 70, photo: 100 },
  "Carte d'hiver": { toponymes: 100, routes: 70, ski: 90, photohiver: 100 },
  "Randonnée d'été": { cign: 90, mnthd: 60, scan25: 100 },
  "Photo et courbes": { toponymes: 100, cign: 90, courbes: 75, photo: 100 },
  "Soleil et ombres": { soleil: 100, scan25: 100 },
  "Réseau mobile": { reseau: 45, scan25: 100 },
};
// Photos satellite Sentinel-2 (10 m par pixel), servies gratuitement par Microsoft Planetary Computer
const PC = "https://planetarycomputer.microsoft.com/api/";
const PERIODE_NEIGE = ["2026-01-09", "2026-02-28"], TEXTE_NEIGE = "janvier et février 2026", PASSAGES_NEIGE = 3;      // photo hiver : période où l'on prend la neige, quand elle est descendue le plus bas (13 janvier, 22 et 27 février autour de Belledonne)
const NUAGES_MAX = 70;                // on ne propose pas les dates plus nuageuses que cela (en %, sur tout le carré de 110 km : ici, il peut faire beau)
const MOIS_HIVER = [12, 1, 2, 3, 4];  // mois proposés
// Météo : radar RainViewer (images des 2 dernières heures) et prévisions Open-Meteo (AROME puis ARPEGE de Météo-France, complétés par d'autres modèles)
const RADAR = "https://api.rainviewer.com/public/weather-maps.json";
const PREVISION = "https://api.open-meteo.com/v1/forecast";
const ZOOM_RADAR_MAX = 13;            // le radar est trop grossier (environ 1 km) pour être montré de plus près
const LEGENDE_PENTES = [["#f4e70f", "30-35°"], ["#f59b1c", "35-40°"], ["#e5352b", "40-45°"], ["#b48ac4", "> 45°"]];
const TYPES_REFUGE = {                // numéros de type définis par refuges.info
  10: { nom: "Refuge gardé",       lettre: "R", couleur: "#a3122a" },
  7:  { nom: "Cabane non gardée",  lettre: "C", couleur: "#7a4a1e" },
  9:  { nom: "Gîte d'étape",       lettre: "G", couleur: "#1d6b4f" },
};
const COUCHE_ITINERAIRES = "TRACES.RANDO.HIVERNALE:traces_rando_hivernale";   // les mêmes traces, en lignes (service WFS)
/* Chemins OpenStreetMap. Le serveur principal refuse les applis qui ne donnent pas leur nom (depuis avril 2026) : c'est la coquille Android qui le donne.
   Sur PC, la page ne peut pas le faire : on commence par l'autre serveur. */
const SERVEURS_OSM = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]; if (!window.Android) SERVEURS_OSM.reverse();
const RELAIS_OSM = 5000, DELAI_OSM = 30000;                    // après 5 s sans réponse, on demande aussi à l'autre serveur
const MAX_TRONCONS     = 5000;   // limite d'une réponse du service
const ACCROCHE_PIXELS  = 30, ACCROCHE_METRES = 200;   // distance maxi entre le doigt et la ligne à suivre
const ZOOM_REFUGES   = 10;   // en dessous de ce zoom, les refuges ne sont pas chargés
const PAS_PROFIL     = 25;   // une altitude tous les 25 m le long du tracé
const SEUIL_DENIVELE = 5;    // les ondulations de moins de 5 m ne comptent pas dans le D+
// Couleur de la trace selon sa propre pente (pas celle du versant). Montée en positif, descente en négatif, en degrés.
const COULEURS_TRACE = [
  { mini: 15,  couleur: "#a50f15", nom: "Montée > 15°" },
  { mini: 8,   couleur: "#f07818", nom: "Montée 8-15°" },
  { mini: 2,   couleur: "#1a9641", nom: "Montée 2-8°" },
  { mini: -2,  couleur: "#5b6b7a", nom: "Plat" },
  { mini: -90, couleur: "#1f78d1", nom: "Descente" },
];
const COULEURS_TRACES = ["#d6249f", "#0097a7", "#6a3fd1", "#7a4a1e", "#222222", "#7c8a00"];   // une couleur par trace, à tour de rôle
const COULEURS_CHOIX = [...COULEURS_TRACES, "#0a3fd0", "#c0182b", "#e07000", "#12924a"];      // proposées dans les réglages, en plus de la couleur libre
const PENTE_GLISSE = 6;   // à ski, en descente : de la vitesse à plat (0°) à la vitesse « glisse » (6° et plus)
// Vitesses de départ de chaque sport : montée et descente en m de dénivelé par heure, plat et glisse en km/h (glisse 0 : on ne glisse pas)
const SPORTS = {
  marche: { nom: "marche", vMontee: 300, vDescente: 500, vPlat: 4, glisse: 0 },
  course: { nom: "course", vMontee: 700, vDescente: 1400, vPlat: 9, glisse: 0 },
  ski: { nom: "ski de rando", vMontee: 400, vDescente: 1500, vPlat: 4, glisse: 15 },
  fond: { nom: "ski de fond", vMontee: 500, vDescente: 2500, vPlat: 10, glisse: 20 },
};
// Import GPX : réglages dans 165-import-gpx.js

const MOBILE = matchMedia("(max-width:760px),(max-height:500px)");   // même condition que dans les styles

