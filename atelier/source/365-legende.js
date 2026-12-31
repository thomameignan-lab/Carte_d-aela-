/* ======================================================================
   20. LÉGENDE DE LA CARTE
   Un petit bouton, en haut à gauche de la carte, ouvre et referme la légende. Le choix est retenu ; ⚙ Réglages, Affichage enlève aussi le bouton.
   Règle : elle ne montre que ce qui se voit en ce moment. Couleurs, dates et noms sont lus dans le code de chaque couche, jamais recopiés ici :
   changer une couleur ailleurs change aussi la légende. Des faits et leur source, aucun avis.
   ====================================================================== */
const LEGENDE = { traces: 6, rythme: 700, hauteurMini: 150 };        // traces nommées au plus ; relecture de la carte (ms) quand elle est ouverte ; en dessous de cette place (points), elle s'efface
const legende = { ouverte: false, eteintes: new Map(), dessin: "", cartes: "", battement: 0, tour: 0, ici: [], point: null, point3D: null };      // eteintes : lignes grisées, gardées jusqu'à la fermeture pour pouvoir les rallumer
const panneauLegende = el("div"), boutonLegende = el("button"), iciLegende = el("p"), listeLegende = el("div");
{ panneauLegende.id = "legendeCarte"; panneauLegende.hidden = true; panneauLegende.setAttribute("role", "group"); panneauLegende.setAttribute("aria-label", "Légende de la carte"); iciLegende.id = "iciLegende"; iciLegende.setAttribute("role", "status"); listeLegende.id = "listeLegende";
  boutonLegende.id = "bLegende"; panneauLegende.append(el("b", "Légende"), iciLegende, listeLegende); $("zoneCarte").append(panneauLegende, boutonLegende); }
const ICONE_LEGENDE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" aria-hidden="true"><path d="M11 6h9M11 12h9M11 18h9"/><path d="M4 6h2.500M4 12h2.500M4 18h2.500" stroke-width="4.500" stroke-linecap="butt"/></svg>';

/* --- Ce qui se voit en ce moment. Une ligne = { cle, rang, titre, reperes, texte, basculer }
   reperes : [forme, couleur, texte] ; formes : carre, trait, tirets, rond, etiquette (la couleur est alors suivie du signe écrit dedans) --- */
const jourLong = j => new Date(j + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
function joursEnTexte(l) {                                           // ["2026-01-13", "2026-02-22", "2026-02-27"] -> « 13 janv., 22 et 27 févr. 2026 »
  const mois = new Map(); for (const j of [...new Set(l)].sort()) { const m = j.slice(0, 7); if (!mois.has(m)) mois.set(m, []); mois.get(m).push(+j.slice(8)); }
  return [...mois].map(([m, q], i, t) => (q.length > 1 ? q.slice(0, -1).join(", ") + " et " : "") + q[q.length - 1] + " " + new Date(m + "-15T12:00").toLocaleDateString("fr-FR", { month: "short", ...(t[i + 1]?.[0].slice(0, 4) === m.slice(0, 4) ? {} : { year: "numeric" }) })).join(", ");
}
const vueLegende = () => en3D() ? carte.getBounds().pad(.5) : carte.getBounds();      // inclinée, la 3D montre plus loin que la carte à plat
const uniques = (l, f) => [...new Map(l.map(x => [f(x), x])).values()];
const bornesLignes = new WeakMap(), lignesVues = (points, vue) => { let b = bornesLignes.get(points); if (!b) bornesLignes.set(points, b = L.latLngBounds(points.map(p => [p[0], p[1]]))); return b.intersects(vue); };      // calculées une fois par ligne

// Cartes de couleur, dans l'ordre où elles sont empilées
const COUCHES_LEGENDE = {
  pentes: () => ({ titre: "Pentes", reperes: LEGENDE_PENTES.map(([c, t]) => ["carre", c, t.replace("> ", "Plus de ")]), texte: "IGN, sur le terrain sans neige" }),
  hiver: c => c.date && c.getLayers().length && carte.getZoom() >= 9 && ({ titre: "Neige récente", texte: "Photo satellite du " + jourLong(c.date) + ". Copernicus Sentinel-2" }),
  photohiver(c) {
    if (!c.image || !c.hasLayer(c.image) || carte.getZoom() < 9) return null; const v = vueLegende(), jours = Object.values(c.carres).flat().filter(f => v.intersects([[f.bbox[1], f.bbox[0]], [f.bbox[3], f.bbox[2]]])).map(f => f.jour); if (!jours.length) return null;
    const k = TEINTE_PLATE * 3; return { titre: "Carte d'hiver", reperes: [["carre", `rgb(${TON_NEIGE.slice(k, k + 3)})`, "Neige du " + joursEnTexte(jours)]],
      texte: ["Réel : neige vue par Sentinel-2, relief et hauteur des arbres (LiDAR HD), photo IGN", "Dessiné : couleurs, ombres, forme des arbres", "Déduit des alentours : neige à l'ombre, sous un nuage, en forêt" + (reglages.comblerNeige !== false ? ", et dans les petits trous" : "")] };
  },
  reseau: c => c.image && ({ titre: "Réseau mobile 4G", reperes: NIVEAUX_RESEAU.map(([n, c]) => ["carre", `rgb(${c})`, n]), texte: [$("operateur").selectedOptions[0]?.text, "simulation Arcep"].filter(Boolean).join(", ") }),
};
function lignesCarteOu() {                                            // carte neige et vent (333) : à plat seulement. Les autres couches y sont grises, leurs couleurs ne se lisent plus : on ne montre qu'elle
  const e = ECHELLES_OU[carteOu.quoi], c = teintesOu(e); return { titre: nomOu() + " (" + e.unite + ")", echelle: e.paliers.map((p, i) => ["rgb(" + c[i] + ")", p + (i === e.paliers.length - 1 ? "+" : "")]),
    texte: [DUREES_OU[periodeOu()] + ". Estimation du modèle de Météo-France, par Open-Meteo", "Étiquettes : à droite, le plus fort vent moyen à " + metres(altitudeOu()) + ", en km/h ; la flèche montre où il va", ...(toileLignesOu.hidden ? [] : ["Lignes : direction du vent, plus foncées où il souffle fort"]), ...(balisesOu.getLayers().length ? ["Petit chiffre à point : plus forte rafale mesurée par une balise, en km/h. Gris : mesures arrêtées depuis plus de 3 h"] : []), ...(sortiesCarteOu.getLayers().length ? ["Sorties : rond plein, 2 jours au plus ; à moitié, 7 jours"] : [])] };
}
function lignesRefuges(vue) {
  if (!carte.hasLayer(groupeRefuges)) return null; const l = groupeRefuges.getLayers().filter(m => vue.contains(m.getLatLng())); if (!l.length) return null;
  const reperes = en3D() ? [["rond", "#7a4a1e", "Touche pour le nom"]] : Object.entries(TYPES_REFUGE).filter(([id]) => l.some(m => m.options.typeRefuge === +id)).map(([, t]) => ["etiquette angles", t.couleur, t.nom, t.lettre]);      // en 3D, tous ont le même rond brun (voir « refuges » dans 190)
  return { titre: "Refuges et cabanes", reperes, texte: "refuges.info" };
}
function lignesSorties(vue) {
  if (!carte.hasLayer(groupeSorties)) return null; const l = groupeSorties.getLayers().filter(m => m.options.icon && vue.contains(m.getLatLng())); if (!l.length) return null;
  if (enTopos()) return { titre: "Topos", reperes: [["etiquette angles", "#6b35a0", "Un topo", "T"], ["etiquette angles", "#6b35a0", "Plusieurs topos", "3"]], texte: "Skitour" };
  const vues = grouperSorties(sortiesSurCarte.filter(x => x.pos), carte.getZoom()).filter(g => vue.contains(g.l.length > 1 ? carte.unproject([g.x, g.y], carte.getZoom()) : g.l[0].pos)), seules = vues.filter(g => g.l.length === 1).map(g => g.l[0]); if (!vues.length) return null;
  return { titre: "Sorties", reperes: [...uniques(seules.map(noteDe), n => n[0]).sort((a, b) => TOUTES_NOTES.indexOf(a) - TOUTES_NOTES.indexOf(b)).map(([n, c]) => ["rond", c, n === SANS_NOTE[0] ? n : "Note : " + n.toLowerCase()]), ...(seules.length < vues.length ? [["etiquette", "#14202e", "Plusieurs sorties", "3"]] : [])], texte: (seules.length ? "Couleur : note donnée par l'auteur. " : "") + [...new Set(sortiesSurCarte.map(x => x.site))].join(", ") };
}
const TOUTES_NOTES = [5, 4, 3, 2, 1].map(n => NOTES[n]).concat([SANS_NOTE]);
// Étiquettes des stations et des domaines de fond : on lit celles qui sont à l'écran, pour ne dire que les couleurs présentes
function etiquettesEnVue(groupe, vue, forme) {
  if (!carte.hasLayer(groupe)) return []; const fonds = new Set(groupe.getLayers().filter(m => vue.contains(m.getLatLng())).map(m => m.getElement()?.querySelector(".domaineFond")?.style.background).filter(Boolean)), gris = fonds.delete("rgb(107, 119, 133)"), bleu = fonds.delete("rgb(27, 94, 140)");
  return [...(fonds.size ? [[forme, palierFond(.99), "Ouvertes sur le total", "9/9"], [forme, palierFond(0), "De rouge (0) à vert (tout)", "0/9"]] : []), ...(bleu ? [[forme, "#1b5e8c", "Ouvert, nombre non donné", "Ouvert"]] : []), ...(gris ? [[forme, "#6b7785", "Pas d'info, ou ancienne", "?"]] : [])];
}
let pistesEnVue = { cle: "", l: [] };
function lignesStations(vue) {
  if (!carte.hasLayer(stationsAlpin)) return null; const cle = vusAlpin.size + vue.toBBoxString(); if (pistesEnVue.cle !== cle) pistesEnVue = { cle, l: [...vusAlpin.values()].filter(t => !t.double && lignesVues(t.g, vue)) };      // des centaines de lignes : relues seulement si la carte a bougé
  const l = pistesEnVue.l, etiquettes = etiquettesEnVue(etiquettesStations, vue, "etiquette angles"), niveaux = new Set(l.filter(t => !t.r).map(t => (COULEURS_PISTES[t.n] || []).join())); if (!l.length && !etiquettes.length) return null;
  return { titre: "Stations", reperes: [...uniques(Object.values(COULEURS_PISTES), c => c.join()).filter(c => niveaux.has(c.join())).map(([c, n]) => ["trait", c, n === "hors-piste balisé" ? "Hors-piste balisé" : "Piste " + n]), ...(niveaux.has("") ? [["trait", "#6b7785", "Piste sans niveau"]] : []), ...(l.some(t => t.r) ? [["trait", "#2b2f36", "Remontée"]] : []), ...etiquettes], texte: [l.length && "IGN et OpenStreetMap", etiquettes.length && "Bulletins des stations"].filter(Boolean).join(". ") };
}
function lignesFond(vue) {
  const etiquettes = etiquettesEnVue(groupeFond, vue, "etiquette"), noms = [["#1d8a3c", "verte"], ["#1b63d1", "bleue"], ["#c9202c", "rouge"], ["#111", "noire"], ["#5b3fa0", "sans niveau"]];
  const couleurs = en3D() || !carte.hasLayer(pistesFond) ? new Set() : new Set(traitsFond.filter(([x, role]) => role === "piste" && vue.intersects(x.getBounds())).map(([x]) => x.options.color)); if (!etiquettes.length && !couleurs.size) return null;      // en 3D, seules les étiquettes sont montrées
  return { titre: "Ski de fond", reperes: [...noms.filter(([c]) => couleurs.has(c)).map(([c, n]) => ["tirets", c, "Piste " + n]), ...etiquettes], texte: [etiquettes.length && "Nordic France", couleurs.size && "OpenStreetMap"].filter(Boolean).join(". ") };
}
function lignesAntennes(vue) {
  const points = carte.hasLayer(groupeRelais) && groupeRelais.getLayers().some(m => vue.contains(m.getLatLng())), zone = carte.hasLayer(coucheVue); if (!points && !zone) return null;
  return { titre: "Relais radio de secours", reperes: [...(points ? [["rond", "#00727d", "Relais"]] : []), ...(zone ? [["carre", "#008aa0", "Zone en vue, calculée"]] : [])], texte: "Réseau Radio Sécurité Dauphiné" };
}
function lignesTraces(vue) {                                         // une ligne par trace, chacune s'allume et s'éteint
  const l = traces.map((t, i) => [t, i]).filter(([t]) => { const p = t === ouverte ? points : t.points; return t.visible && p.length > 1 && lignesVues(p, vue); }), montrees = l.slice(0, LEGENDE.traces);
  return [...montrees.map(([t, i]) => { const montee = t === ouverte && colorer() && profil.length > 1; return { cle: "trace" + t.id, rang: 200 + i, titre: couperMilieu(t.nom || "Sans nom", 40), trace: montee ? "" : t.couleur, reperes: montee ? COULEURS_TRACE.map(c => ["trait", c.couleur, c.nom]) : [], basculer: oui => basculerTraceLegende(t, oui) }; }),
    ...(l.length > montrees.length ? [{ cle: "autres", rang: 1e6, texte: "et " + (l.length - montrees.length) + (l.length - montrees.length > 1 ? " autres traces" : " autre trace") }] : [])];
}
let traceOuverteAvant = null;                                        // éteindre la trace ouverte en ouvre une autre (voir montrerTrace) : la rallumer la rouvre
function basculerTraceLegende(t, oui) {
  if (!traces.includes(t)) return; if (t === ouverte && !oui) { if (enDessin) { dire("Termine d'abord le tracé."); return false; } traceOuverteAvant = t; }
  if (oui && traceOuverteAvant === t && !enDessin) { traceOuverteAvant = null; activerTrace(t); garderTraces(); listerTraces(); } else montrerTrace(t, oui);
}
function lignesLegende() {
  const vue = vueLegende(), l = [], poser = (cle, rang, x, basculer) => x && l.push({ cle, rang, basculer, ...x }), coche = q => oui => { if (q.checked !== oui) q.click(); };
  if (carteOu.ouverte && !en3D()) { poser("carteOu", 100, lignesCarteOu(), oui => { oui ? ouvrirCarteOu() : fermerCarteOu(); }); return [...l, ...lignesTraces(vue)]; }
  ordre.forEach((id, i) => { const c = cartes[id].couche; if (COUCHES_LEGENDE[id] && active(id) && carte.hasLayer(c)) poser(id, i, COUCHES_LEGENDE[id](c), oui => { garderReglage(id, oui); garderOrdre(); }); });
  if (!en3D()) {                                                     // ces deux-là ne sont pas dessinées sur le relief
    const im = $("cRadar").checked && carte.getZoom() <= ZOOM_RADAR_MAX && imagesRadar[$("instantRadar").value]; if (im) poser("radar", 101, { titre: "Radar", texte: "En couleur : pluie ou neige vue par le radar à " + heure(im.date) + ". RainViewer" }, coche($("cRadar")));
    poser("relais", 106, lignesAntennes(vue), coche(rRelais.coche));
  }
  poser("refuges", 102, lignesRefuges(vue), coche(rRefuges.coche)); poser("sorties", 103, lignesSorties(vue), coche(rSorties.coche)); poser("alpin", 104, lignesStations(vue), coche(rAlpin.coche)); poser("fond", 105, lignesFond(vue), coche(rFond.coche));
  return [...l, ...lignesTraces(vue)];
}

/* --- Dessin --- */
function repereLegende([forme, couleur, texte, signe]) { const d = el("span", null, "repereLegende"), m = el("i", signe || null, forme); m.style.setProperty("--c", couleur); d.append(m, el("span", texte)); return d; }
function ligneEnBouton(x) {
  const eteinte = legende.eteintes.get(x.cle)?.grise, b = el(x.basculer ? "button" : "div", null, "ligneLegende" + (eteinte ? " eteinte" : "")), t = el("b", x.titre); if (x.trace) { const m = el("i", null, "trait"); m.style.setProperty("--c", x.trace); t.prepend(m); }
  if (x.titre) b.append(t); b.append(...(x.reperes || []).map(repereLegende)); if (x.echelle) { const e = el("span", null, "echelleLegende"); for (const [c, n] of x.echelle) { const i = el("i", n); i.style.borderColor = c; e.append(i); } b.append(e); }
  for (const s of [x.texte || []].flat()) b.append(el("small", s)); if (!x.basculer) return b;
  b.setAttribute("aria-pressed", !eteinte); b.onclick = () => { if (x.basculer(!!eteinte) === false) return; legende.eteintes.set(x.cle, { x, grise: !eteinte }); actualiserLegende(); }; return b;
}
function actualiserLegende() {                                       // relit la carte ; ne redessine que si quelque chose a changé
  if (!legende.ouverte) return; const l = lignesLegende();
  for (const x of l) if (legende.eteintes.has(x.cle)) legende.eteintes.delete(x.cle);      // de nouveau visible
  const vues = l.map(x => x.cle).filter(c => COUCHES_LEGENDE[c] || c === "carteOu").join(); if (vues !== legende.cartes) { legende.cartes = vues; oublierIci(); }      // une carte allumée ou éteinte : la valeur lue avant ne vaut plus
  const tout = [...l, ...[...legende.eteintes.values()].map(q => q.x)].sort((a, b) => a.rang - b.rang), dessin = JSON.stringify([tout, tout.map(x => legende.eteintes.get(x.cle)?.grise)]);
  if (dessin !== legende.dessin) { legende.dessin = dessin; const y = panneauLegende.scrollTop; listeLegende.replaceChildren(...(tout.length ? tout.map(ligneEnBouton) : [el("p", "Rien à expliquer ici pour l'instant.", "note")])); panneauLegende.scrollTop = y; }
  placerLegende();
}
/* La légende s'arrête au-dessus de ce qui occupe le bas de la carte (volets, échelle, sources…). S'il ne reste pas assez de place, ou si une fiche s'ouvre à cet endroit, elle s'efface, puis revient. */
const VOISINS_LEGENDE = "#panneau.ouvert,#bandeMeteo,#barreOu,#avisOu,#barreNeige,#barreSoleil,#mireSoleil,#barreSorties,#attenteGps,#barreZone,#voletTrace,#outils,#bTracerMobile,#manque,#manque3D,#message,#etat3D,#carte .leaflet-control-scale,#carte .leaflet-control-attribution,#vue3D .maplibregl-ctrl-attrib,.leaflet-popup,.maplibregl-popup";
function placerLegende() {
  if (!legende.ouverte) return; const z = $("zoneCarte").getBoundingClientRect(), g = z.left + panneauLegende.offsetLeft, d = g + panneauLegende.offsetWidth, haut = z.top + panneauLegende.offsetTop; let bas = z.bottom - 8;
  for (const v of document.querySelectorAll(VOISINS_LEGENDE)) { const r = v.getBoundingClientRect(); if (r.width && r.height && r.left < d + 4 && r.right > g - 4 && r.bottom > haut) bas = Math.min(bas, r.top - 8); }
  panneauLegende.style.maxHeight = Math.max(LEGENDE.hauteurMini, Math.floor(bas - haut)) + "px"; panneauLegende.classList.toggle("effacee", bas - haut < LEGENDE.hauteurMini);
}
const legendeVisible = () => legende.ouverte && !panneauLegende.classList.contains("effacee") && getComputedStyle(panneauLegende).display !== "none";
function basculerLegende(oui, retenir = true) {
  if (oui && legende.ouverte && !legendeVisible()) { fermerFeuille(); carte.closePopup(); return setTimeout(() => { placerLegende(); if (!legendeVisible()) dire("Pas assez de place pour la légende ici."); }); }      // ouverte mais effacée derrière une feuille ou une fiche : on lui rend la place
  legende.ouverte = oui; if (retenir) garderReglage("legende", oui); panneauLegende.hidden = !oui; document.body.classList.toggle("legendeOuverte", oui); boutonLegende.innerHTML = oui ? "×" : ICONE_LEGENDE; boutonLegende.setAttribute("aria-label", oui ? "Fermer la légende" : "Ouvrir la légende"); boutonLegende.setAttribute("aria-expanded", oui);
  clearInterval(legende.battement); if (!oui) { legende.eteintes.clear(); legende.dessin = ""; return oublierIci(); }
  oublierIci(); actualiserLegende(); legende.battement = setInterval(() => document.hidden || actualiserLegende(), LEGENDE.rythme);
}
boutonLegende.onclick = () => basculerLegende(!legende.ouverte || !legendeVisible());
carte.on("popupopen", () => { placerLegende(); setTimeout(placerLegende, 350); }); carte.on("popupclose", () => setTimeout(placerLegende));      // 350 ms : la carte glisse pour montrer toute la fiche

/* --- Valeur ici : toucher la carte, légende ouverte. Le toucher garde son effet habituel ; on lit seulement les données des couches affichées --- */
function oublierIci() { legende.tour++; legende.point?.remove(); legende.point3D?.remove(); legende.point = legende.point3D = null; iciLegende.textContent = "Touche la carte : valeur ici."; }
async function pixelLegende(url, zMin, zMax, pos, secours) {         // couleur [r, v, b, alpha] de l'image affichée, à l'endroit touché
  const z = Math.max(zMin, Math.min(zMax, Math.round(carte.getZoom()))), p = carte.project(pos, z), x = Math.floor(p.x / 256), y = Math.floor(p.y / 256), m = await morceauImage(url, zMin, zMax, z, x, y, secours, secours); return m && [...uneToile(m).g.getImageData(Math.floor(p.x - x * 256), Math.floor(p.y - y * 256), 1, 1).data];
}
async function penteIci(pos) {                                       // la classe est lue dans la couleur de la carte des pentes : la même chose que ce que l'on voit
  const q = await pixelLegende(COUCHES.pentes.url, 0, COUCHES.pentes.zoomMax, pos, true).catch(() => null); if (!q) return "pente non chargée"; if (q[3] < 40 || Math.min(q[0], q[1], q[2]) > 235) return "pente sans couleur (moins de 30° ou hors carte)";
  const [e, t] = LEGENDE_PENTES.map(([c, t]) => [Math.hypot(...[1, 3, 5].map((k, i) => parseInt(c.slice(k, k + 2), 16) - q[i])), t]).sort((a, b) => a[0] - b[0])[0]; return e < 70 ? "pente " + t.replace("> ", "de plus de ") : "pente : couleur non reconnue";
}
async function imageIci(pos) { for (const c of cartes.hiver.couche.getLayers()) { const q = await pixelLegende(c._url, 9, 14, pos).catch(() => null); if (q?.[3] > 127) return "image du " + joursEnTexte([cartes.hiver.couche.date]); } return "pas d'image chargée ici"; }
async function neigeIci(pos) {                                       // les passages du satellite qui ont vraiment vu ce point
  const c = cartes.photohiver.couche, z = 13, p = carte.project(pos, z), l = await Promise.all(scenesDe(c.image.options, z, Math.floor(p.x / 256), Math.floor(p.y / 256)).map(async f => { const q = await pixelLegende(f.bandes, 9, 14, pos).catch(() => null); return q?.[3] > 127 && f.jour; })), jours = l.filter(Boolean); return jours.length ? "neige vue le " + joursEnTexte(jours) : "";
}
async function lireIci(pos) {
  oublierIci(); const n = legende.tour, affiche = id => !(carteOu.ouverte && !en3D()) && active(id) && carte.hasLayer(cartes[id].couche) && COUCHES_LEGENDE[id](cartes[id].couche), t = ["altitude…"], montrer = (k, v) => { if (n !== legende.tour) return; t[k] = v; iciLegende.textContent = "Ici : " + t.filter(Boolean).join(" · "); }; montrer(0, t[0]);
  if (!enDessin) { const rond = () => el("div", null, "pointIci"); if (en3D()) legende.point3D = new maplibregl.Marker({ element: rond(), anchor: "center" }).setLngLat([pos.lng, pos.lat]).addTo(carte3D); else legende.point = L.marker(pos, { interactive: false, keyboard: false, icon: L.divIcon({ className: "", iconSize: [18, 18], html: rond() }) }).addTo(carte); }
  if (!en3D() && carteOu.ouverte) montrer(2, valeurCarteOu(pos)); altitudeIci(pos).then(z => montrer(0, z == null ? "altitude inconnue" : metres(z)), () => montrer(0, "altitude inconnue"));
  if (affiche("pentes")) penteIci(pos).then(v => montrer(1, v)); if (affiche("hiver")) imageIci(pos).then(v => montrer(3, v)); if (affiche("photohiver")) neigeIci(pos).then(v => montrer(4, v));
}
carte.on("click", e => { if (legendeVisible() && e.latlng && !cadrage && !dessinSorties) lireIci(e.latlng); });

/* --- Réglage, aide des boutons, état retenu --- */
new ResizeObserver(() => { const m = $("mini"); if (m.offsetHeight) document.body.style.setProperty("--sousMini", m.offsetTop + m.offsetHeight + 8 + "px"); }).observe($("mini"));      // en traçant, le bouton se met sous la bande du haut, qui fait une à trois lignes
function reglerBoutonLegende() { boutonLegende.hidden = reglages.boutonLegende === false; $("cLegende").checked = !boutonLegende.hidden; }
$("cLegende").onchange = () => { garderReglage("boutonLegende", $("cLegende").checked); reglerBoutonLegende(); if (boutonLegende.hidden && legende.ouverte) basculerLegende(false); };
{ const l = el("div"), a = el("span"); a.innerHTML = ICONE_LEGENDE; l.append(a, el("span", "La légende : ce que veulent dire les couleurs affichées. Touche une ligne pour l'éteindre ou la rallumer.")); $("aideBoutons").append(l); }
reglerBoutonLegende(); basculerLegende(reglages.legende === true && !boutonLegende.hidden, false);
