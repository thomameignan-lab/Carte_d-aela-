/* ======================================================================
   12. HORS LIGNE : télécharger une zone (cartes affichées, relief, itinéraires, refuges)
   ====================================================================== */
const ZOOM_ZONE_MINI = 10, ZOOM_ZONE_MAXI = 16, IMAGES_A_LA_FOIS = 24, IMAGES_PAR_SECONDE = 40, POIDS_MOYEN = 24;    // 40 demandes par seconde : limite publiée par l'IGN pour son service WMS, reprise ici par prudence ; poids moyen d'une image, en Ko, pour l'estimation
let zones = [], cadrage = false, telechargement = null, choixZone = "ecran", formeZone = null, contourZone = null; const lignesInjectees = new Set();
const cadresZones = L.layerGroup().addTo(carte), bornesDe = z => L.latLngBounds([z.bornes[1], z.bornes[0]], [z.bornes[3], z.bornes[2]]);
$("sources2").append(...SOURCES_INFOS.flatMap(([a, b]) => [el("dt", a), el("dd", b)]));
{ const dessin = id => $(id).querySelector("svg,i").outerHTML; for (const [d, t] of [["<b style='color:var(--trace);font-size:14px'>3D</b>", "Voir la carte en relief, ou incline-la avec deux doigts. Les menus restent les mêmes. Touche 2D pour revenir à plat."], [dessin("bGps"), "Ta position. Bleu : la carte te suit."], [dessin("bViser"), "Les jumelles : le nom des sommets, avec l'appareil photo."], [dessin("bTraceVite"), "Enregistrer ta sortie, même écran éteint. Deux appuis pour terminer."], ["…", "Appui long sur la carte : les coordonnées de l'endroit, à copier ou à envoyer."]]) { const l = el("div"), a = el("span"); a.innerHTML = d; l.append(a, el("span", t)); $("aideBoutons").append(l); } }
$("numVersion").textContent = "Version " + VERSION;
