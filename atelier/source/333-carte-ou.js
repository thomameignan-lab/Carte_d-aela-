/* ======================================================================
   18 bis. CARTE « NEIGE ET VENT » : choisir où aller skier
   Une vue à part. Le fond devient gris et pâle ; par-dessus : la neige en cinq bleus gris, une étiquette par massif (neige et vent),
   des lignes de vent qu'on peut cacher, les balises qui mesurent le vent, et les sorties récentes. Rien n'est changé dans les couches choisies : la vue pose la classe « carteOu » sur la page, et l'enlève en sortant.
   Les valeurs viennent de 331 (modèle Météo-France, par Open-Meteo), les balises de 332, les sorties de la liste 336 et de 300. On montre ce qu'ils disent, sans avis.
   ====================================================================== */
const CARTE_OU = {
  PAS: [.025, .05, .1, .2, .4, .8], POINTS: 48,       // écart entre deux points de la grille, en degrés ; le plus fin (2,5 km) est la maille du modèle ; on prend le plus fin qui tienne en 48 points (chaque point compte chez Open-Meteo)
  VOILE: { 10: .72, 11: .52, 12: .38 },         // force de la couleur selon le zoom : .9 jusqu'à 9, puis plus légère, presque un voile à 12 et au-delà
  LIGNES: { ecart: 17, ecarts: { 11: 25, 12: 31 }, pas: 3, moitie: 22, mini: 9, maille: 20, proche: 30, autour: 45, accord: .85 },      // lignes de vent. En points d'écran : écart entre deux lignes (plus grand au zoom 11, puis à 12 et au-delà), pas du tracé, nombre de pas de chaque côté, longueur mini (en pas), maille du calcul. Puis : point calculé le plus proche à 30 km au plus, entouré à 45 km au plus ; accord des directions (1 = toutes pareilles, .85 = environ 30° d'écart)
  JOURS: 7,                                     // sorties montrées : 7 jours au plus, comme la liste (336)
  BALISE: 3 * 3600000, HISTORIQUES: 8, ZOOM_BALISES: 10,      // balises à partir de ce zoom ; mesure récente : moins de 3 h, sinon le rond est gris ; historiques OpenWindMap demandés pour une vue, au plus
};
// Cinq classes, du clair au foncé : l'ordre se lit même sans voir les couleurs. La couleur est posée comme une encre (voir 028) : le relief et les noms restent lisibles dessous. Neige en bleu, précipitations en vert, pour ne pas les confondre. bord : trait fin entre deux classes
const ECHELLES_OU = {
  neige: { unite: "cm", paliers: [5, 10, 20, 30, 50], couleurs: ["#dbe8f5", "#bfd5ec", "#a1bfdf", "#83a6cf", "#668bbb"], bord: [52, 82, 124] },
  eau: { unite: "mm", paliers: [5, 10, 20, 40, 60], couleurs: ["#d8ebe2", "#badaca", "#99c5b2", "#78ae99", "#5a9580"], bord: [38, 92, 78] },
};
const parZoomOu = (table, defaut) => table[Math.min(12, carte.getZoom())] ?? defaut;
// La couleur telle qu'on la voit à ce zoom : mêlée de blanc. Sert à la carte, à l'échelle de la barre et à la légende
const teintesOu = e => { const f = parZoomOu(CARTE_OU.VOILE, .9); return e.couleurs.map(c => [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(c.slice(i, i + 2), 16)) * f))); };
const DUREES_OU = { "-168": "7 derniers jours", "-72": "3 derniers jours", "-24": "24 dernières heures", "+24": "dans les 24 h", "+48": "dans les 48 h" };
// Âge d'une sortie : la forme change autant que la couleur (plein, moitié)
const AGES_OU = [{ max: 2, nom: "2 j", couleur: "#0f7a3a", forme: "plein" }, { max: 7, nom: "7 j", couleur: "#c77700", forme: "moitie" }];
INFOS.carteOu = ["Neige et vent", "Neige et vent sont estimés par le modèle de Météo-France (par Open-Meteo) : ce n'est pas une mesure. Étiquette : à gauche la neige, à droite le plus fort vent moyen de la période, en km/h, à l'altitude choisie, avec sa direction (la flèche montre où il va). Ce sont les valeurs du milieu des points calculés dans le massif ; touche l'étiquette pour voir l'écart entre ses secteurs et les rafales. Rond : direction variable. « – » : pas de donnée. Entre les points, la couleur est déduite ; hachures : pas de donnée. Lignes de vent : plus foncées et plus épaisses où il souffle fort. Elles relient des points calculés distants de 45 km au plus et dont les directions s'accordent ; ailleurs, ou sous le terrain, il n'y a pas de ligne. « Vent de vallée » : le massif dépasse l'altitude choisie, le vent est lu au-dessus de villages voisins. Petite étiquette à partir du zoom 10 : plus forte rafale mesurée par une balise sur la période (72 h au plus) ; grise si ses mesures s'arrêtent depuis plus de 3 h, « ? » si elle est à vérifier. Neige : fraîche, sans le vent, le tassement ni la fonte. Pluie : pluie et neige, en eau. Points de couleur : sorties de 2 ou 7 jours au plus, de Camptocamp, et de Skitour avec ta clé. Zoome pour voir plus de massifs, ou touche la carte pour un endroit précis."];

const carteOu = { ouverte: false, quoi: "neige", numero: 0, attente: null, grille: null, massifs: [], champ: null, souci: "", quand: 0, cours: false, sorties: new Map(), sortiesLues: false, balises: [], tourBalises: 0, sousSol: false, sansVent: "", vallee: false, mesures: null, auRetour: null };
const couleurOu = L.layerGroup(), sortiesCarteOu = L.layerGroup(), chiffresOu = L.layerGroup(), balisesOu = L.layerGroup(), COUCHES_OU = [couleurOu, balisesOu, sortiesCarteOu, chiffresOu];
for (const [nom, z] of [["couleurOu", 385], ["ventOu", 397], ["balisesOu", 605], ["sortiesOu", 610], ["chiffresOu", 615]]) carte.createPane(nom).style.cssText += "z-index:" + z + ";pointer-events:none";

/* --- 1. La barre du bas : ce qu'on regarde, altitude, période, échelle, légende --- */
// En temps normal : titre, bouton « Lignes de vent », croix, altitudes, périodes, échelle. Toucher le titre déplie le reste (pluie ou neige, légende, source)
const barreOu = el("div"), titreOu = el("div"), detailsOu = el("div"), echelleOu = el("div"), legendeOu = el("div"), sourceOu = el("p"), avisOu = el("div"), altitudesOu = el("div", null, "rangOu"), periodesOu = el("div", null, "rangOu"), quoiOu = el("div", null, "rangOu"), boutonLignesOu = el("button", "Lignes de vent"), lignesVoulues = () => reglages.lignesVentOu !== false;
{ for (const [e, id] of [[barreOu, "barreOu"], [titreOu, "titreOu"], [detailsOu, "detailsOu"], [echelleOu, "echelleOu"], [legendeOu, "legendeOu"], [sourceOu, "sourceOu"], [avisOu, "avisOu"], [altitudesOu, "altitudesOu"], [periodesOu, "periodesOu"], [quoiOu, "quoiOu"], [boutonLignesOu, "bLignesOu"]]) e.id = id; barreOu.hidden = true; avisOu.setAttribute("role", "status");
  for (const [z, t] of [[barreOu, "Neige et vent"], [altitudesOu, "Altitude"], [periodesOu, "Période"], [quoiOu, "Neige ou pluie"]]) { z.setAttribute("role", "group"); z.setAttribute("aria-label", t); }
  const t = el("button", null, "replier"), fermer = el("button", "×"), tete = el("div", null, "teteOu"); t.append(el("b")); t.onclick = () => deplierBarreOu(detailsOu.hidden); fermer.id = "bFermerOu"; fermer.setAttribute("aria-label", "Fermer la carte neige et vent"); fermer.onclick = () => retourCarteOu(); boutonLignesOu.onclick = () => { garderReglage("lignesVentOu", !lignesVoulues()); dessinerCarteOu(); }; titreOu.append(t, boutonLignesOu, fermer);
  for (const [id, nom] of [["neige", "Neige"], ["eau", "Pluie et neige (mm)"]]) { const b = el("button", nom); b.dataset.quoi = id; b.onclick = () => { carteOu.quoi = id; dessinerCarteOu(); }; quoiOu.append(b); }
  for (const m of ALTITUDES_OU) { const b = el("button", metres(m)); b.dataset.altitude = m; b.onclick = () => choisirAltitudeOu(m); altitudesOu.append(b); }
  for (const p of PERIODES_OU) { const b = el("button", p.nom); b.dataset.periode = p.id; b.setAttribute("aria-label", DUREES_OU[p.id] || p.nom); b.onclick = () => choisirPeriodeOu(p.id); periodesOu.append(b); }
  tete.append(el("small"), boutonInfo("carteOu")); detailsOu.append(tete, quoiOu, legendeOu, sourceOu); barreOu.append(avisOu, titreOu, detailsOu, altitudesOu, periodesOu, echelleOu); $("zoneCarte").append(barreOu); }
function deplierBarreOu(oui) { detailsOu.hidden = !oui; titreOu.firstChild.setAttribute("aria-expanded", oui); dessinerCarteOu(); }
const aVenirOu = () => String(periodeOu()).startsWith("+"), nomOu = () => (carteOu.quoi === "eau" ? "Pluie et neige " : "Neige ") + (aVenirOu() ? "à venir" : carteOu.quoi === "eau" ? "tombées" : "tombée"), chiffreMassifOu = v => v > 0 && v < 1 ? "< 1" : String(Math.round(v));
const pointSortie = (a, taille) => { const c = taille / 2, r = c - 1.5; return '<svg width="' + taille + '" height="' + taille + '" aria-hidden="true"><circle cx="' + c + '" cy="' + c + '" r="' + (c - .5) + '" fill="#fff"/><circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="' + (a.forme === "plein" ? a.couleur : "none") + '" stroke="' + a.couleur + '" stroke-width="1.500"/>' + (a.forme === "plein" ? "" : '<path d="M' + c + " " + (c - r) + "A" + r + " " + r + " 0 0 0 " + c + " " + (c + r) + 'Z" fill="' + a.couleur + '"/>') + "</svg>"; };      // rond plein ou à moitié plein
const signeVentOu = (vers, t = 14) => '<svg class="ventOu" width="' + t + '" height="' + t + '" viewBox="-7 -7 14 14" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (vers == null ? '<circle r="3.500"/>' : '<path d="M0 6V-6M-3.500 -2.200 0 -6 3.500 -2.200" transform="rotate(' + vers + ')"/>') + "</svg>";      // sans direction dominante : un rond
function ecrireBarreOu() {
  const c = carteOu, e = ECHELLES_OU[c.quoi], per = periodeOu(); for (const [z, cle, v] of [[altitudesOu, "altitude", altitudeOu()], [periodesOu, "periode", per], [quoiOu, "quoi", c.quoi]]) for (const b of z.children) b.setAttribute("aria-pressed", b.dataset[cle] === String(v));
  titreOu.querySelector("b").textContent = c.quoi === "eau" ? "Pluie et vent" : "Neige et vent"; boutonLignesOu.setAttribute("aria-pressed", lignesVoulues()); detailsOu.querySelector("small").textContent = nomOu() + ", " + (DUREES_OU[per] || "") + ". Vent à " + metres(altitudeOu()) + ".";
  const teintes = teintesOu(e); echelleOu.replaceChildren(...e.paliers.map((p, k) => { const i = el("i", p + (k ? k === 4 ? "+" : "" : " " + e.unite)); i.style.borderColor = "rgb(" + teintes[k] + ")"; return i; }));
  const g = (html, t) => { const s = el("span"); s.innerHTML = html; s.append(t); return s; }; legendeOu.replaceChildren(g(signeVentOu(135), " vent moyen maxi, km/h"), ...AGES_OU.map((a, k) => g((k ? "" : "Sorties ") + pointSortie(a, 11), a.nom)));
  sourceOu.textContent = "Modèle Météo-France (Open-Meteo)" + (c.quand ? ", relevé " + heureDite(c.quand) : "") + "." + modeleVentOu() + (c.mesures?.size ? " Mesuré : " + [...c.mesures.keys()].join(", ") + "." : "") + (soucisSortiesListeOu.length ? " Sorties, " + soucisSortiesListeOu.join(", ") + "." : "");
  // Au-dessus de la barre, seulement quand il le faut : un souci, ou la mention obligatoire d'OpenWindMap (licence), avec son lien
  const avis = c.souci || (c.cours ? "Chargement…" : c.sansVent ? c.sansVent : c.champ?.trous ? "Hachures : pas de donnée" : c.vallee ? "Vent de vallée : massifs plus hauts que " + metres(altitudeOu()) : c.sousSol ? "Peu de vent affiché : terrain plus haut que " + metres(altitudeOu()) : ""), l = []; if (avis) l.push(el("span", avis)); const lien = c.mesures?.get("OpenWindMap"); if (lien) { const p = el("span", "Vent mesuré : "), a = el("a", "contributeurs OpenWindMap"); a.href = lien; a.target = "_blank"; a.rel = "noopener"; p.append(a); l.push(p); } if (avisOu.textContent !== l.map(x => x.textContent).join("")) avisOu.replaceChildren(...l);
}

/* --- 2. Ouvrir et fermer --- */
function ouvrirCarteOu(quoi, auRetour) {                             // quoi : "neige" ou "eau" ; auRetour : ce qu'il faut rouvrir quand on ferme (par exemple la liste)
  if (enDessin) { dire("Termine d'abord le tracé."); return false; } if (cadrage) { dire("Termine d'abord la zone hors ligne."); return false; } if (dessinSorties) annulerZoneSorties();
  if (ECHELLES_OU[quoi]) carteOu.quoi = quoi; carteOu.auRetour = typeof auRetour === "function" ? auRetour : null; aPlat(); quitterCarteSorties(); finFicheCarte(); carte.closePopup(); if (MOBILE.matches) fermerFeuille();
  if (!carteOu.ouverte) { carteOu.ouverte = true; document.body.classList.add("carteOu"); barreOu.hidden = false; for (const id in cartes) palirOu(cartes[id].couche); couchesRadar.forEach(palirOu); for (const g of COUCHES_OU) g.addTo(carte); classesAvantOu = classesVuesOu(); troisDOu = false; deplierBarreOu(false); }
  toutChargerOu(); actualiserLegende(); return true;
}
function toutChargerOu() { chargerCarteOu(); chargerSortiesOu(); chargerBalisesOu(); }
function fermerCarteOu() {
  if (!carteOu.ouverte) return false; carteOu.ouverte = false; carteOu.numero++; clearTimeout(carteOu.attente); document.body.classList.remove("carteOu", "ouSombre"); barreOu.hidden = true; Object.assign(carteOu, { auRetour: null, cours: false, champ: null, balises: [] }); carte.closePopup();
  cacherLignesOu(); for (const g of COUCHES_OU) { g.clearLayers(); g.remove(); } for (const e of document.querySelectorAll(".ouPale,.ouCache")) e.classList.remove("ouPale", "ouCache"); actualiserLegende(); return true;
}
// Donnée aux fiches : leur flèche « ‹ » et la touche « Retour » ramènent à la carte, telle qu'elle était
const revenirCarteOu = () => { const f = carteOu.auRetour, q = carteOu.quoi; return () => { MOBILE.matches ? fermerFeuille() : fermerMassifOu(); if (!carteOu.ouverte) ouvrirCarteOu(q, f); }; };
function retourCarteOu() {                                           // la croix et la touche « Retour » du téléphone ; en 3D, « Retour » ferme d'abord la 3D
  if (!carteOu.ouverte || en3D()) return false; const f = carteOu.auRetour; fermerCarteOu(); f?.(); return true;
}
// Les couches qui gênent : on marque leur dessin, sans toucher à leurs réglages. Une couche rallumée pendant la vue est marquée aussi
const EFFET_OU = { ski: "ouPale", pentes: "ouPale", cign: "ouPale", cosm: "ouPale", soleil: "ouCache", reseau: "ouCache" };
function palirOu(c) { const effet = c && (EFFET_OU[Object.keys(EFFET_OU).find(k => cartes[k]?.couche === c)] || couchesRadar.includes(c) && "ouCache"); if (effet) c.getContainer?.()?.classList.add(effet); }
carte.on("layeradd", e => { if (carteOu.ouverte) palirOu(e.layer); });
// Un autre outil est ouvert pendant la vue (tracé, zone, soleil, neige récente…) : c'est lui qu'on veut voir, la vue se ferme
const AUTRES_OUTILS_OU = ["dessine", "cadrage", "contour", "surSorties", "soleil", "neigeRecente"], classesVuesOu = () => AUTRES_OUTILS_OU.filter(c => document.body.classList.contains(c)); let classesAvantOu = [], troisDOu = false;
new MutationObserver(() => {
  if (!carteOu.ouverte) return; const l = classesVuesOu(), neuve = l.some(c => !classesAvantOu.includes(c)); classesAvantOu = l; if (neuve) return fermerCarteOu();
  const oui = document.body.classList.contains("en3D"); if (oui === troisDOu) return; troisDOu = oui; if (oui) dire("Neige et vent : seulement sur la carte à plat. Touche 2D pour y revenir."); else setTimeout(toutChargerOu);
}).observe(document.body, { attributes: true, attributeFilter: ["class"] });

/* --- 3. Les points à demander : une grille fixe (revenir au même endroit ne redemande rien) et les points des massifs --- */
const contourOu = c => { const l = []; for (let i = 0; i < c.length; i += 2) l.push([c[i + 1], c[i]]); return l; };
const massifsOu = MASSIFS.map(([id, nom, contours]) => { const l = contours.map(contourOu); return Object.assign([id, nom, contours], { id, nom, contours, dedans: true, lignes: l, milieu: milieuMassif(contours), cadre: L.latLngBounds(l.flat()) }); });      // se lit comme MASSIFS ([0], [1], [2]) et comme ouvrirBra (id, nom)
function grilleOu() {
  const b = carte.getBounds(); let g; for (const pas of CARTE_OU.PAS) { const px = pas * 1.4; g = { pas, px, i0: Math.floor(b.getWest() / px), i1: Math.ceil(b.getEast() / px), j0: Math.floor(b.getSouth() / pas), j1: Math.ceil(b.getNorth() / pas) }; g.nx = g.i1 - g.i0 + 1; g.ny = g.j1 - g.j0 + 1; if (g.nx * g.ny <= CARTE_OU.POINTS) break; }
  if (g.nx * g.ny > 2 * CARTE_OU.POINTS) return null; g.points = []; for (let j = g.j0; j <= g.j1; j++) for (let i = g.i0; i <= g.i1; i++) g.points.push({ lat: +(j * g.pas).toFixed(3), lon: +(i * g.px).toFixed(3) }); return g;
}
async function chargerCarteOu() {
  if (!carteOu.ouverte || en3D()) return; clearTimeout(carteOu.attente); const n = ++carteOu.numero, g = carteOu.grille = grilleOu(), vue = carte.getBounds(); carteOu.souci = "";
  if (!g) { carteOu.cours = false; carteOu.souci = "Zone trop grande : zoome"; return dessinerCarteOu(); }
  carteOu.massifs = massifsOu.filter(m => m.cadre.intersects(vue)); const points = [...g.points, ...carteOu.massifs.flatMap(m => pointsMassif(m))]; carteOu.cours = true; dessinerCarteOu();
  if (pointsCumul.size > 600) pointsCumul.clear();                  // 331 garde déjà ses relevés à part
  let etat; try { etat = await releveOu(points); } catch (x) { etat = { souci: "Open-Meteo : " + (x instanceof TypeError ? souciReseau() : x.message) }; }
  if (n !== carteOu.numero) return; releveBasOu(carteOu.massifs); carteOu.cours = false; carteOu.souci = [etat?.souci, etat?.enAttente ? "la suite arrive seule" + (etat.attente ? " dans " + etat.attente + " s" : "") : ""].filter(Boolean).join(", ").replace(/^l/, "L"); dessinerCarteOu();
}

/* --- 4. La couleur --- */
// Valeur en un endroit : la grille, adoucie, puis corrigée par les points des massifs tout proches. Rend null s'il manque un point voisin
function champOu(g, valeurs, autres) {
  const borne = (x, a, b) => Math.max(a, Math.min(b, x)), v = (i, j) => valeurs[borne(j, 0, g.ny - 1) * g.nx + borne(i, 0, g.nx - 1)], courbe = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const base = (lat, lng) => {
    const x = lng / g.px - g.i0, y = lat / g.pas - g.j0, i = borne(Math.floor(x), 0, g.nx - 2), j = borne(Math.floor(y), 0, g.ny - 2), q = [v(i, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1)]; if (q.some(k => k == null)) return null;
    const l = [-1, 0, 1, 2].map(b => courbe(...[-1, 0, 1, 2].map(a => v(i + a, j + b) ?? v(i + borne(a, 0, 1), j + borne(b, 0, 1))), x - i)); return borne(courbe(...l, y - j), Math.min(...q), Math.max(...q));      // jamais plus haut ni plus bas que les quatre points voisins
  };
  const ecarts = autres.map(p => { const b = base(p.lat, p.lon); return b == null ? null : { x: p.lon / g.px, y: p.lat / g.pas, e: p.v - b }; }).filter(Boolean);
  return (lat, lng) => { const b = base(lat, lng); if (b == null) return null; let s = 0, w = .35; const x = lng / g.px, y = lat / g.pas; for (const p of ecarts) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d > 1.5) continue; const k = Math.exp(-d / .16); s += k * p.e; w += k; } return Math.max(0, b + s / w); };
}
function dessinerCouleurOu(f, e) {                                   // rend le nombre de points sans donnée
  const t = carte.getSize(), marge = 40, maille = 6, nx = Math.ceil((t.x + 2 * marge) / maille) + 1, ny = Math.ceil((t.y + 2 * marge) / maille) + 1, V = new Float32Array(nx * ny); let trous = 0;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const p = carte.containerPointToLatLng([x * maille - marge, y * maille - marge]), q = f(p.lat, p.lng); V[y * nx + x] = q ?? NaN; if (q == null) trous++; }
  const k = document.createElement("canvas"), z = Math.min(2, devicePixelRatio || 1), l = k.width = Math.round((nx - 1) * maille * z), h = k.height = Math.round((ny - 1) * maille * z), g = k.getContext("2d"), im = g.createImageData(l, h), d = im.data, rgb = teintesOu(e), P = e.paliers, pas = 1 / (maille * z), trait = .45 * z, B = e.bord, rayure = Math.round(9 * z);
  for (let y = 0; y < h; y++) { const fy = (y + .5) * pas, j = Math.min(ny - 2, Math.floor(fy)), v = fy - j;
    for (let x = 0; x < l; x++) {
      const fx = (x + .5) * pas, i = Math.min(nx - 2, Math.floor(fx)), u = fx - i, o = j * nx + i, a = V[o], b = V[o + 1], c = V[o + nx], w = V[o + nx + 1], q = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + w * u) * v, m = 4 * (y * l + x);
      if (q !== q) { if ((x + y) % rayure < 1.5 * z) { d[m] = d[m + 1] = d[m + 2] = 90; d[m + 3] = 150; } continue; }      // pas de donnée : hachures grises, jamais « 0 »
      let r = -1; while (r < 4 && q >= P[r + 1]) r++; const pente = Math.hypot((b - a) * (1 - v) + (w - c) * v, (c - a) * (1 - u) + (w - b) * u) * pas, bord = Math.min(r >= 0 ? q - P[r] : 1e9, r < 4 ? P[r + 1] - q : 1e9) / (pente + 1e-6), fonce = .75 * Math.max(0, Math.min(1, trait - bord + .5));      // distance au changement de classe, en points d'écran : le trait garde la même finesse partout
      if (r < 0) { if (fonce) { d[m] = B[0]; d[m + 1] = B[1]; d[m + 2] = B[2]; d[m + 3] = 255 * fonce; } continue; } const C = rgb[r]; for (let n = 0; n < 3; n++) d[m + n] = C[n] + (B[n] - C[n]) * fonce; d[m + 3] = 255;
    } }
  g.putImageData(im, 0, 0); couleurOu.clearLayers(); L.imageOverlay(k.toDataURL(), [carte.containerPointToLatLng([-marge, (ny - 1) * maille - marge]), carte.containerPointToLatLng([(nx - 1) * maille - marge, -marge])], { pane: "couleurOu", attribution: "Open-Meteo" }).addTo(couleurOu); return trous;
}
function valeurCarteOu(pos) {                                        // pour « Ici » de la légende : la même valeur que la couleur dessinée
  const v = carteOu.ouverte ? carteOu.champ?.f(pos.lat, pos.lng) : null; return v == null ? "" : nomOu().toLowerCase() + " " + chiffreMassifOu(v) + " " + ECHELLES_OU[carteOu.quoi].unite;
}

/* --- 5. Tout dessiner --- */
const versOu = dir => { const d = typeof dir === "number" ? dir : SECTEURS_OU.indexOf(dir) * 45; return dir == null || d < 0 ? null : d + 180; };      // on reçoit d'où vient le vent ; la flèche montre où il va
const seTouchentOu = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0, cadreOu = (x, y, l, h) => ({ x0: x - l / 2, x1: x + l / 2, y0: y - h / 2, y1: y + h / 2 });
let dessinOu = {};
function dessinerCarteOu(encore) {
  if (!carteOu.ouverte || en3D()) return; const c = carteOu, g = c.grille, e = ECHELLES_OU[c.quoi], per = periodeOu(); c.quand = 0; chiffresOu.clearLayers(); c.champ = null;
  if (!g) { couleurOu.clearLayers(); cacherLignesOu(); dessinerBalisesOu([]); dessinerSortiesOu([]); return ecrireBarreOu(); }
  const lire = p => { const r = lireOu(p.lat, p.lon); if (!r) return { ...p, b: null }; const q = +r.quand < 1e12 ? r.quand * 1000 : +r.quand; c.quand = c.quand ? Math.min(c.quand, q) : q; return { ...p, b: bilanOu(r, per) }; };      // l'heure écrite est celle du plus vieux relevé affiché
  const grille = g.points.map(lire), sommets = c.massifs.flatMap(m => pointsMassif(m).map(lire)), valeur = p => p.b?.[c.quoi] ?? null;
  if (grille.some(p => valeur(p) != null)) {
    const v = grille.map(valeur), autres = sommets.filter(p => valeur(p) != null).map(p => ({ ...p, v: valeur(p) })), cle = [c.quoi, carte.getZoom(), carte.getBounds().toBBoxString(), carte.getSize(), v, autres.map(p => p.v)].join("|");
    if (dessinOu.cle !== cle || !couleurOu.getLayers().length) { const f = champOu(g, v, autres); dessinOu = { cle, f, trous: dessinerCouleurOu(f, e) }; } c.champ = dessinOu;      // la couleur est longue à calculer : refaite seulement si la carte ou les valeurs ont changé
  } else couleurOu.clearLayers();
  document.body.classList.toggle("ouSombre", CARTES_SOMBRES.some(id => active(id) && carte.hasLayer(cartes[id].couche)));      // photo en fond : éclaircie davantage
  const vallees = c.massifs.flatMap(m => ventValleeOu(m)).map(x => ({ lat: x.lat, lon: x.lon, b: bilanOu(x.r, per) })), vents = [...sommets, ...grille, ...vallees]; c.vallee = vallees.length > 0; c.sansVent = ventManqueDitOu(vents, [altitudeOu()]); c.sousSol = vents.filter(p => p.b?.sousSol).length > vents.length / 3;
  ecrireBarreOu(); const pris = dessinerEtiquettesOu(e, per); lignesVoulues() ? dessinerLignesOu(vents) : cacherLignesOu(); dessinerBalisesOu(pris); dessinerSortiesOu(pris); const place = avisOu.offsetWidth + "/" + avisOu.offsetHeight; ecrireBarreOu(); if (avisOu.offsetWidth + "/" + avisOu.offsetHeight !== place && !encore) return dessinerCarteOu(true); actualiserLegende();      // la mention vient d'apparaître ou de partir : les étiquettes lui laissent la place
}
// La partie de la carte que rien ne couvre, en points d'écran
function placeLibreOu() { const t = carte.getSize(), z = $("carte").getBoundingClientRect(), b = barreOu.getBoundingClientRect(), couche = innerHeight <= 500; return { x0: couche && b.width ? b.right - z.left + 4 : 4, x1: t.x - 50, y0: 62, y1: b.height && !couche ? b.top - z.top - 4 : t.y - 20 }; }
const dansMassifOu = (m, p) => m.cadre.contains(p) && m.lignes.some(l => dansContour(p, l));
function dessinerEtiquettesOu(e, per) {                              // une étiquette par massif, dans ce qu'on en voit. S'il n'y a pas la place, ce sont les massifs les plus loin du centre qui s'effacent ; ils reviennent en zoomant
  const libre = placeLibreOu(), z = $("carte").getBoundingClientRect(), pris = [], l = [], cx = (libre.x0 + libre.x1) / 2, cy = (libre.y0 + libre.y1) / 2, grille = []; for (const b of [boutonLegende, avisOu, $("groupeTerrain"), $("b3D")]) { const q = b.getBoundingClientRect(); if (q.width && b.textContent + b.innerHTML) pris.push(cadreOu(q.left - z.left + q.width / 2, q.top - z.top + q.height / 2, q.width + 12, q.height + 16)); }      // 6 à 8 points d'air autour
  for (let y = libre.y0 + 24; y <= libre.y1 - 24; y += 14) for (let x = libre.x0 + 44; x <= libre.x1 - 44; x += 14) grille.push({ x, y, p: carte.containerPointToLatLng([x, y]) });
  for (const m of carteOu.massifs) { const c = carte.latLngToContainerPoint(m.milieu), places = grille.filter(q => dansMassifOu(m, q.p)).map(q => ({ x: q.x, y: q.y, d: Math.hypot(q.x - c.x, q.y - c.y) })).sort((a, b) => a.d - b.d); if (places.length) l.push({ m, places, loin: Math.hypot(places[0].x - cx, places[0].y - cy) }); }
  for (const q of l.sort((a, b) => a.loin - b.loin)) {
    const b = bilanMassif(q.m, per); if (!b && carteOu.cours) continue; const v = b?.[carteOu.quoi], vent = b?.ventMediane, nom = q.m.nom, L0 = Math.max(98, Math.round(nom.length * 7.6 + 16)), ou = q.places.find(p => { const k = cadreOu(p.x, p.y, L0 + 4, 48); return k.x0 >= libre.x0 && k.x1 <= libre.x1 && k.y0 >= libre.y0 && k.y1 <= libre.y1 && !pris.some(o => seTouchentOu(o, k)); }); if (!ou) continue; pris.push(cadreOu(ou.x, ou.y, L0, 44));
    const d = el("div", null, "etiquetteOu " + carteOu.quoi), n = el("span", v == null ? "–" : chiffreMassifOu(v), "n"), w = el("span", null, "v"); if (v != null) n.append(el("small", e.unite)); if (vent == null) w.textContent = "–"; else { w.innerHTML = signeVentOu(/^variable/.test(b.dirTexte || "") ? null : versOu(b.dirDeg ?? b.dir)); w.append(String(Math.round(vent))); } d.append(el("b", nom), n, w);
    L.marker(carte.containerPointToLatLng([ou.x, ou.y]), { pane: "chiffresOu", autoPanOnFocus: false, title: nom + " : " + nomOu().toLowerCase() + " " + (v == null ? "sans donnée" : chiffreMassifOu(v) + " " + e.unite) + ", vent " + (vent == null ? "sans donnée" : Math.round(vent) + " km/h, " + (b.dirTexte || "")), icon: L.divIcon({ className: "chiffreOu", iconSize: [L0, 44], html: d }) }).on("click", () => ouvrirMassifOu(q.m, revenirCarteOu())).addTo(chiffresOu);
  }
  return pris;
}
/* Lignes de vent, régulièrement espacées : chacune suit la direction dominante, et s'arrête près d'une autre. Dessinées sur une toile, une fois la carte posée.
   Jamais de ligne inventée : il faut un point calculé tout près, d'autres autour, et des directions qui s'accordent. Là où le vent a trop tourné, sous le terrain ou sans donnée : rien. */
const toileLignesOu = el("canvas"); toileLignesOu.id = "lignesOu"; toileLignesOu.hidden = true; carte.getPane("ventOu").append(toileLignesOu); let lignesOu = { cle: "", n: 0 };
function cacherLignesOu() { toileLignesOu.hidden = true; lignesOu.cle = ""; }
function champVentOu(points, l, h, marge) {                          // sur une maille d'écran : direction (vx, vy, vers où il va) et force ; NaN où l'on ne trace pas
  const R = CARTE_OU.LIGNES, m = R.maille, nx = Math.ceil(l / m) + 1, ny = Math.ceil(h / m) + 1, vx = new Float32Array(nx * ny).fill(NaN), vy = new Float32Array(nx * ny), force = new Float32Array(nx * ny), c = carte.getSize().divideBy(2), km = carte.containerPointToLatLng(c).distanceTo(carte.containerPointToLatLng(c.add([100, 0]))) / 100000;      // km par point d'écran
  const P = points.map(({ lat, lon, b }) => { const q = carte.latLngToContainerPoint([lat, lon]), bon = b?.ventMax != null && b.dirDeg != null && !/^variable/.test(b.dirTexte || ""), a = bon ? b.dirDeg * Math.PI / 180 : 0; return { x: q.x + marge, y: q.y + marge, bon, u: -Math.sin(a), v: Math.cos(a), f: bon ? b.ventMax : 0 }; }), proche = (R.proche / km) ** 2, autour = (R.autour / km) ** 2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = i * m, y = j * m; let pres = null, dMin = proche; for (const p of P) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < dMin) { dMin = d; pres = p; } } if (!pres?.bon) continue;      // le point le plus proche commande : s'il est muet ou s'il a tourné, pas de ligne ici
    const large = Math.max(4 * dMin, 900); let su = 0, sv = 0, sf = 0, sw = 0, cotes = 0; for (const p of P) { const dx = p.x - x, dy = p.y - y, d = dx * dx + dy * dy; if (!p.bon || d > autour) continue; cotes |= 1 << (dx < 0 ? 0 : 1) + (dy < 0 ? 0 : 2); const w = Math.exp(-d / large); su += w * p.u; sv += w * p.v; sf += w * p.f; sw += w; }
    const n = Math.hypot(su, sv); if (cotes !== 15 && cotes !== 7 && cotes !== 11 && cotes !== 13 && cotes !== 14 || n < R.accord * sw) continue; vx[j * nx + i] = su / n; vy[j * nx + i] = sv / n; force[j * nx + i] = sf / sw;      // entouré sur trois côtés au moins
  }
  return (x, y) => { const a = x / m, b = y / m, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return null; const u = a - i, v = b - j, o = j * nx + i, q = t => (t[o] * (1 - u) + t[o + 1] * u) * (1 - v) + (t[o + nx] * (1 - u) + t[o + nx + 1] * u) * v, X = q(vx), Y = q(vy), n = Math.hypot(X, Y); return n > .5 ? [X / n, Y / n, q(force)] : null; };
}
function dessinerLignesOu(points) {
  const R = CARTE_OU.LIGNES, t = carte.getSize(), marge = 30, l = t.x + 2 * marge, h = t.y + 2 * marge, cle = [carte.getZoom(), carte.getBounds().toBBoxString(), t, points.map(p => p.b ? Math.round(p.b.ventMax ?? -1) + "/" + (p.b.dirDeg ?? "") + "/" + (p.b.dirAccord ?? "") : "")].join("|"); if (lignesOu.cle === cle && !toileLignesOu.hidden) return;
  const vent = champVentOu(points, l, h, marge), z = Math.min(2, devicePixelRatio || 1), k = toileLignesOu, g = k.getContext("2d"), loin = parZoomOu(R.ecarts, 0), D = loin || R.ecart, D2 = (D * .8) ** 2, nx = Math.ceil(l / D) + 3, ny = Math.ceil(h / D) + 3, cases = new Array(nx * ny), traits = [];
  const libre = (x, y) => { const i = Math.floor(x / D) + 1, j = Math.floor(y / D) + 1; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const c = cases[(j + b) * nx + i + a]; if (c) for (let q = 0; q < c.length; q += 2) if ((c[q] - x) ** 2 + (c[q + 1] - y) ** 2 < D2) return false; } return true; };
  for (let s = 1, n = Math.ceil(l * h / (D * D * .6)); s <= n; s++) {          // départs bien répartis (suite de Roberts), toujours les mêmes pour une même vue
    const x0 = (s * .7548776662 % 1) * l, y0 = (s * .5698402910 % 1) * h; if (!libre(x0, y0)) continue; const o = vent(x0, y0); if (!o) continue; const avant = [], apres = [];
    for (const [sens, liste] of [[1, apres], [-1, avant]]) { let x = x0, y = y0, v = o; for (let q = 0; q < R.moitie; q++) { x += sens * R.pas * v[0]; y += sens * R.pas * v[1]; if (x < 1 || y < 1 || x > l - 1 || y > h - 1 || !libre(x, y) || !(v = vent(x, y))) break; liste.push([x, y]); } }
    const L1 = [...avant.reverse(), [x0, y0], ...apres]; if (L1.length < R.mini) continue; for (const [x, y] of L1) (cases[(Math.floor(y / D) + 1) * nx + Math.floor(x / D) + 1] ||= []).push(x, y); const m = L1[L1.length >> 1]; traits.push({ L: L1, f: vent(m[0], m[1])?.[2] ?? o[2] });
  }
  k.width = l * z; k.height = h * z; k.style.width = l + "px"; k.style.height = h + "px"; g.scale(z, z); g.lineCap = g.lineJoin = "round";
  for (const { L: q, f } of traits) {
    g.beginPath(); g.moveTo(...q[0]); for (let i = 1; i < q.length; i++) g.lineTo(...q[i]); const [x, y] = q[q.length - 1], [xa, ya] = q[q.length - 3], a = Math.atan2(y - ya, x - xa), c = Math.cos(a), s = Math.sin(a), T = 4.5, E = 2.7; g.moveTo(x - T * c + E * s, y - T * s - E * c); g.lineTo(x, y); g.lineTo(x - T * c - E * s, y - T * s + E * c);
    const large = Math.min(loin ? 1.7 : 2.3, .7 + f / (loin ? 55 : 40)), fort = Math.min(loin ? .82 : 1, (loin ? .5 : .74) + f / 130); g.strokeStyle = "rgba(255,255,255," + (fort * .4).toFixed(2) + ")"; g.lineWidth = large + 1.6; g.stroke(); g.strokeStyle = "rgba(10,20,40," + fort.toFixed(2) + ")"; g.lineWidth = large; g.stroke();      // un voile blanc très léger, pour rester lisible sur le bleu foncé
  }
  L.DomUtil.setPosition(k, carte.containerPointToLayerPoint([-marge, -marge])); k.hidden = false; lignesOu = { cle, n: traits.length };
}
function ecarterOu(p, taille, pris) {                                // la place libre la plus proche, à 40 points d'écran au plus ; sinon null : il faut zoomer pour le voir
  for (const d of [0, 12, 20, 28, 40]) for (let a = 0; a < (d ? 12 : 1); a++) { const q = L.point(p.x + d * Math.sin(a * Math.PI / 6), p.y + d * Math.cos(a * Math.PI / 6)), z = cadreOu(q.x, q.y, taille, taille); if (!pris.some(b => seTouchentOu(b, z))) { pris.push(z); return q; } } return null;
}

/* --- 6. Les balises : la plus forte rafale MESURÉE sur la période passée choisie. Une petite étiquette grise avec son chiffre, pour ne pas le prendre pour le modèle. Rien pour les heures à venir --- */
async function chargerBalisesOu() {
  if (carte.getZoom() < CARTE_OU.ZOOM_BALISES) { carteOu.tourBalises++; carteOu.balises = []; return; }      // de loin, elles chargeraient la carte : on ne les demande pas
  const c = carte.getCenter(), n = ++carteOu.tourBalises, vue = carte.getBounds(), garder = l => { if (!carteOu.ouverte || n !== carteOu.tourBalises) return false; carteOu.balises = l; dessinerCarteOu(); return true; };
  try {
    const l = (await balisesProches(c.lat, c.lng, Math.min(150, Math.ceil(c.distanceTo(vue.getNorthEast()) / 1000)))).filter(b => vue.contains([b.lat, b.lon])); if (!garder(l)) return;
    const sans = l.filter(b => b.genre === "owm" && !b.serie).slice(0, CARTE_OU.HISTORIQUES); if (!sans.length) return; await Promise.all(sans.map(b => serieOwm(b.id))); for (const b of sans) b.serie = deplierOwm(b.id); garder(l);      // sans historique, on ne connaît pas la plus forte rafale : la balise n'est pas montrée
  } catch { /* pas de balise : la carte marche sans */ }
}
function rafaleMesureeOu(b) {                                        // { raf, dir, quand } sur la période choisie, ou null
  const d = +periodeOu(), s = b.serie; if (d > 0 || !s) return null; const debut = Date.now() / 1000 + d * 3600; let k = -1; s.temps.forEach((t, i) => { if (t > debut && s.raf[i] != null && (k < 0 || s.raf[i] > s.raf[k])) k = i; }); return k < 0 ? null : { raf: s.raf[k], dir: s.dir[k], quand: s.temps[k] * 1000 };
}
function dessinerBalisesOu(pris) {
  balisesOu.clearLayers(); const libre = placeLibreOu(), sources = new Map();
  for (const b of carte.getZoom() < CARTE_OU.ZOOM_BALISES ? [] : carteOu.balises) {
    const m = rafaleMesureeOu(b); if (!m) continue; const vrai = carte.latLngToContainerPoint([b.lat, b.lon]); if (vrai.x < 14 || vrai.x > libre.x1 || vrai.y < libre.y0 || vrai.y > libre.y1 - 12) continue;
    const c = ecarterOu(vrai, 36, pris); if (!c) continue; const recente = Date.now() - b.quand < CARTE_OU.BALISE, d = el("div", null, "mesureOu" + (recente ? "" : " ancienne")); d.append(el("i"), Math.round(m.raf) + (b.aVerifier ? " ?" : "")); sources.set(b.source, b.lien);
    L.marker(carte.containerPointToLatLng(c), { pane: "balisesOu", autoPanOnFocus: false, title: b.nom + ", mesuré : rafale maxi " + Math.round(m.raf) + " km/h " + heureDite(m.quand) + ". Dernière mesure " + heureDite(b.quand) + " (" + b.source + ")" + (b.aVerifier ? ". " + b.aVerifier : ""), icon: L.divIcon({ className: "baliseOu", iconSize: [44, 44], html: d }) }).on("click", () => ouvrirLieuOu({ lat: b.lat, lng: b.lon }, b.nom, revenirCarteOu())).addTo(balisesOu);
  }
  carteOu.mesures = sources;                                         // la barre écrit d'où viennent les mesures
}

/* --- 7. Les sorties récentes ---
   La carte ne demande rien elle-même : c'est la liste (336) qui charge, une fois par heure au plus, et elle ne garde que les dates.
   Les endroits sont notés au passage dans 300 (noterSortiesOu), quel que soit l'écran qui a demandé, puis gardés dans le téléphone. */
const CLE_SORTIES_CARTE = "ou-sorties-carte", ageSortieOu = x => { const a = new Date(x.date), b = new Date(); a.setHours(12, 0, 0, 0); b.setHours(12, 0, 0, 0); return Math.round((b - a) / 86400000); }, classeAgeOu = x => AGES_OU.find(a => ageSortieOu(x) <= a.max); let ecritureSortiesOu = 0;
function noterSortiesOu(l) {                                         // l : sorties telles que 300 les rend ; sans position ou trop vieilles, on les laisse
  for (const x of l) if (x.pos && x.date && !isNaN(x.date) && ageSortieOu(x) <= CARTE_OU.JOURS) carteOu.sorties.set(x.site + x.id, { ...carteOu.sorties.get(x.site + x.id), ...x, pos: L.latLng(x.pos) }); clearTimeout(ecritureSortiesOu);
  ecritureSortiesOu = setTimeout(async () => { await lireSortiesCarteOu(); for (const [k, x] of carteOu.sorties) if (ageSortieOu(x) > CARTE_OU.JOURS) carteOu.sorties.delete(k); reserve.ecrire("fichiers", CLE_SORTIES_CARTE, [...carteOu.sorties.values()].map(x => ({ ...x, pos: [x.pos.lat, x.pos.lng] }))).catch(() => {}); }, 1500);
}
// Une sortie de Skitour telle que le site la donne, mise à la même forme que dans sortiesSkitour (300)
const noterSkitourOu = l => noterSortiesOu(l.map(o => ({ site: "Skitour", lettre: "S", id: o.id, lien: "https://skitour.fr/sorties/" + (+o.id), titre: o.titre || "Sortie", date: dateSkitour(o), auteur: o.auteur?.pseudo, plus: parseInt(o.denivele) || 0, ski: niveauSki(o.dif_ski), pos: sommetsDe(o).map(positionSkitour).find(Boolean) || null, ...(+o.skiabilite ? { note: +o.skiabilite } : {}) })));
async function lireSortiesCarteOu() { if (carteOu.sortiesLues) return; carteOu.sortiesLues = true; const l = await reserve.lire("fichiers", CLE_SORTIES_CARTE).catch(() => null); for (const x of l || []) if (!carteOu.sorties.has(x.site + x.id)) carteOu.sorties.set(x.site + x.id, { ...x, pos: L.latLng(x.pos) }); }
async function chargerSortiesOu() {
  const vue = carte.getBounds(); await lireSortiesCarteOu(); const deja = await lireSortiesListeOu(); if (!carteOu.ouverte) return;
  // les massifs à l'écran, plus ceux que la liste a déjà : redemander moins large les lui ferait perdre
  const voulus = new Set([...massifsOu.filter(m => m.cadre.intersects(vue)).map(m => m.id), ...ordreListeOu.map(x => x.m.id), ...Object.entries(deja).filter(([nom, s]) => nom !== "Skitour" && siteFraisListeOu(s)).flatMap(([, s]) => s.ids)]);
  await chargerSortiesListeOu(LISTE_OU_LISTE_MASSIFS.filter(x => voulus.has(x.m.id))); if (carteOu.ouverte) dessinerCarteOu();
}
function dessinerSortiesOu(pris) {
  if (bulleSorties()) return; sortiesCarteOu.clearLayers(); const z = carte.getZoom(), vue = carte.getBounds(), l = [...carteOu.sorties.values()].filter(x => vue.contains(x.pos) && ageSortieOu(x) >= 0 && classeAgeOu(x));
  for (const g of grouperSorties(l, z, 34)) {
    const recente = [...g.l].sort(recentes)[0], n = g.l.length, taille = n > 1 ? 11 : 9, p = ecarterOu(carte.latLngToContainerPoint(n > 1 ? carte.unproject([g.x, g.y], z) : recente.pos), 12, pris); if (!p) continue;      // jamais sous une étiquette ; un peu plus gros s'il y en a plusieurs
    const ici = carte.containerPointToLatLng(p); L.marker(ici, { pane: "sortiesOu", autoPanOnFocus: false, title: n > 1 ? n + " sorties, la plus récente il y a " + ageSortieOu(recente) + " j" : recente.titre, icon: L.divIcon({ className: "sortieOu", iconSize: [44, 44], html: pointSortie(classeAgeOu(recente), taille) }) }).addTo(sortiesCarteOu)
      .on("click", () => { if (n > 1 && ecarterSorties(g.l)) return; L.popup({ minWidth: 230, maxWidth: Math.min(300, innerWidth - 100), maxHeight: 220, autoPanPaddingTopLeft: [8, 64], autoPanPaddingBottomRight: [52, barreOu.offsetHeight + 50] }).setLatLng(ici).setContent(bulleDe(g.l)).openOn(carte); });
  }
}

/* --- 8. Ce qui fait redessiner, et le toucher --- */
document.addEventListener("ou:change", () => { if (carteOu.ouverte) chargerCarteOu(); });      // les quatre altitudes sont déjà là : le dessin change aussitôt
let dessinPrevuOu = 0; document.addEventListener("ou:donnees", () => { clearTimeout(dessinPrevuOu); dessinPrevuOu = setTimeout(() => dessinerCarteOu(), 150); });      // plusieurs lots arrivent à la suite : un seul dessin
carte.on("zoomstart", () => { if (!carteOu.ouverte) return; cacherLignesOu(); for (const c of [chiffresOu, balisesOu]) c.clearLayers(); });      // leur place dépend du zoom
carte.on("moveend", () => { if (!carteOu.ouverte) return; clearTimeout(carteOu.attente); carteOu.attente = setTimeout(toutChargerOu, 600); }); carte.on("popupclose", () => setTimeout(() => { if (!bulleSorties()) dessinerCarteOu(); }));
document.addEventListener("visibilitychange", () => { if (!document.hidden && carteOu.ouverte) toutChargerOu(); });
// Toucher la carte hors d'un chiffre ou d'un point : la fiche de cet endroit. Le toucher ne sert alors à rien d'autre. Un appui long, un glissement ou la légende ouverte gardent leur effet habituel
let appuiOu = null;
boiteCarte.addEventListener("pointerdown", e => { appuiOu = { x: e.clientX, y: e.clientY, t: Date.now(), pris: bande.ouverte || MOBILE.matches && $("panneau").classList.contains("ouvert") || !!document.querySelector("#carte .leaflet-popup") }; }, true);      // une feuille ou une bulle ouverte : le toucher la ferme, sans en ouvrir une autre
boiteCarte.addEventListener("click", e => {
  if (!carteOu.ouverte || en3D() || choixPoint || !appuiOu || appuiOu.pris || legendeVisible() || e.target.closest(".leaflet-marker-icon,.leaflet-interactive,.leaflet-popup,.leaflet-control") || Math.hypot(e.clientX - appuiOu.x, e.clientY - appuiOu.y) > 10 || Date.now() - appuiOu.t > 500) return;
  e.stopPropagation(); e.preventDefault(); const p = carte.mouseEventToLatLng(e); ouvrirLieuOu({ lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) }, undefined, revenirCarteOu());
}, true);
$("bCarteOu").onclick = () => ouvrirCarteOu();
