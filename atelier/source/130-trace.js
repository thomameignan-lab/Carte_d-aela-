/* ======================================================================
   5b. TRACÉ : poser, déplacer, insérer, supprimer, annuler
   Un point du tracé = [lat, lon, via] ; via = points intermédiaires suivis depuis le point précédent (ligne IGN)
   ====================================================================== */
const versionAvant = memoire.lire("version", ""), tracesPerdues = !Array.isArray(memoire.lire("traces", null)); pliageRetenu = !tracesPerdues && versionAvant !== VERSION; let traces = tracesPerdues ? null : memoire.lire("traces", null);   // [{ id, nom, couleur, visible, points, stats }]
if (!traces) {                                // première ouverture après la version à trace unique : on reprend tout
  traces = memoire.lire("sorties", []).map((t, i) => ({ id: i + 1, nom: t.nom, couleur: COULEURS_TRACES[i % COULEURS_TRACES.length], visible: false, points: t.points }));
  const e = memoire.lire("encours", null);
  if (e && e.points && e.points.length) {
    const nom = (e.nom || "").trim(), meme = traces.find(t => t.nom === nom);
    if (meme) meme.points = e.points; else traces.unshift({ id: traces.length + 1, nom, couleur: COULEURS_TRACES[traces.length % COULEURS_TRACES.length], visible: true, points: e.points });
    memoire.ecrire("active", (meme || traces[0]).id);
  }
}
let dossiers = memoire.lire("dossiers", []);   // [{ id, nom, ouvert }] ; une trace rangée porte le numéro de son dossier
let ouverte = null;         // la trace ouverte : la seule qu'on modifie
let points = [];            // ses points : points posés par l'utilisateur
let historique = [];        // états précédents, pour « Annuler »
let enDessin = false;
let mode = ["suivre", "droit", "libre"].includes(reglages.mode) ? reglages.mode : "suivre";   // suivre les lignes, points en ligne droite, main levée
const autresTraces = L.layerGroup().addTo(carte);
const contour = L.polyline([], { color: "#fff", weight: 9, opacity: .9, interactive: false }).addTo(carte);
const ligne = L.polyline([], { color: "#0a3fd0", weight: 5, interactive: false }).addTo(carte);
const traceColoree = L.layerGroup().addTo(carte);
const poignees = L.layerGroup().addTo(carte);
const geometrie = pts => pts.flatMap((p, i) => { const q = p[3] == null ? [p[0], p[1]] : [p[0], p[1], p[3]]; return i && p[2] ? [...p[2], q] : [q]; });   // tous les sommets de la ligne

function modifier(nouveaux) {           // TOUTE modification du tracé passe par ici
  historique.push(points); if (historique.length > 100) historique.shift();
  points = nouveaux; rafraichir();
}
// relier(points, rangs) recalcule les liaisons : voir 125-accrochage.js
let fileAppuis = Promise.resolve();     // les appuis sont traités dans l'ordre, une fois les itinéraires chargés
function ajouterPoint(pos) {
  fileAppuis = fileAppuis.then(async () => {
    if (enDessin && mode === "suivre") {
      if (carte3D && Object.values(RESEAUX).some(x => x.actif && !x.zones.some(z => z.contains(pos)))) { centreLignes = pos; chargement = chargerItineraires().finally(() => { centreLignes = null; }); }
      await Promise.race([chargement, attendre(8000)]);
    }
    modifier(relier([...points, accrocher(pos)], points.length));
  }).catch(() => {});
}
const PRISE = matchMedia("(pointer:coarse)").matches ? 40 : 28;   // zone de prise plus large au doigt
const pastille = (classe, t) => L.divIcon({ className: "", iconSize: [PRISE, PRISE], html: `<div style="width:${PRISE}px;height:${PRISE}px;display:grid;place-items:center"><div class="${classe}" style="width:${t}px;height:${t}px"></div></div>` });

function dessinerLigne(pts) { const g = geometrie(pts); contour.setLatLngs(g); ligne.setLatLngs(g); ligne.setStyle({ opacity: 1 }); traceColoree.clearLayers(); peindreTraces3D(pts); }
function rafraichirPoignees() {
  const points = pointsTirables();      // trace longue : 300 poignées au plus (voir 165)
  poignees.clearLayers(); if (carte3D) return poserPoignees3D();
  if (enDessin && mode === "libre") for (const [p, c] of [[points[0], "#12924a"], [points.length > 1 && points[points.length - 1], "#c0182b"]])
    if (p) L.circleMarker([p[0], p[1]], { radius: 7, color: "#0a3fd0", weight: 3, fillColor: c, fillOpacity: 1, interactive: false }).addTo(poignees);
  if (enDessin && mode !== "libre") points.forEach((p, i) => {
    const bout = i === 0 ? " debut" : i === points.length - 1 ? " fin" : "";
    const m = L.marker([p[0], p[1]], { draggable: true, autoPanOnFocus: false, icon: pastille("pt" + bout, 18), zIndexOffset: 500 }).addTo(poignees);
    const remplacer = c => points.map((q, j) => j === i ? c : j === i + 1 ? [q[0], q[1]] : q);
    m.on("drag", () => { const l = m.getLatLng(); dessinerLigne(remplacer([l.lat, l.lng])); });
    m.on("dragend", () => modifier(relier(remplacer(accrocher(m.getLatLng())), i, i + 1)));
    m.bindPopup(() => { const b = el("button", "Supprimer ce point"); b.style.margin = 0; b.onclick = () => { carte.closePopup(); modifier(relier(points.filter((_, j) => j !== i), i)); }; return b; });
    if (i > 0 && carte.latLngToContainerPoint([p[0], p[1]]).distanceTo(carte.latLngToContainerPoint([points[i - 1][0], points[i - 1][1]])) > 60) {   // petit rond au milieu : le tirer insère un point
      const g = geometrie([points[i - 1], p]), k = g.length >> 1;
      const n = L.marker([(g[k - 1][0] + g[k][0]) / 2, (g[k - 1][1] + g[k][1]) / 2], { draggable: true, autoPanOnFocus: false, icon: pastille("mi", 12) }).addTo(poignees);
      const inserer = c => [...points.slice(0, i), c, [p[0], p[1]], ...points.slice(i + 1)];
      n.on("drag", () => { const l = n.getLatLng(); dessinerLigne(inserer([l.lat, l.lng])); });
      n.on("dragend", () => modifier(relier(inserer(accrocher(n.getLatLng())), i, i + 1)));
    }
  });
}
function rafraichir() {
  dessinerLigne(points); rafraichirPoignees();
  $("bAnnuler").disabled = !historique.length;
  for (const id of ["bInverser", "bRetour", "bExport"]) $(id).disabled = points.length < 2;
  $("bEffacer").disabled = !points.length;
  if (ouverte.points !== points) { ouverte.points = points; ouverte.stats = null; }
  garderTraces(); listerTraces();
  programmerCalcul();
}
carte.on("click", e => { if (enDessin && mode !== "libre") ajouterPoint(e.latlng); });

/* Main levée : on enregistre le passage du doigt, puis on allège le trait. Un second doigt annule le trait et déplace la carte. */
let trait = null; const doigts = new Set(), boiteCarte = $("carte");
const traitVisible = L.polyline([], { color: "#0a3fd0", weight: 5, opacity: .7, interactive: false });
const positionDoigt = e => carte.mouseEventToContainerPoint(e);
boiteCarte.addEventListener("pointerdown", e => {
  if (!enDessin || mode !== "libre" || e.button || e.target.closest(".leaflet-popup,.leaflet-control,.refuge")) return;
  doigts.add(e.pointerId);
  if (doigts.size > 1) { trait = null; traitVisible.remove(); return; }
  trait = [positionDoigt(e)]; traitVisible.setLatLngs([]).addTo(carte);
});
addEventListener("pointermove", e => {
  if (!trait || !doigts.has(e.pointerId)) return;
  const p = positionDoigt(e); if (p.distanceTo(trait[trait.length - 1]) < 3) return;
  trait.push(p); traitVisible.setLatLngs(trait.map(q => carte.containerPointToLatLng(q)));
});
for (const fin of ["pointerup", "pointercancel"]) addEventListener(fin, e => {
  if (!doigts.delete(e.pointerId) || !trait) return;
  const brut = trait; trait = null; traitVisible.remove(); if (fin === "pointercancel") return;
  const pts = L.LineUtil.simplify(brut, 3).map(q => { const l = carte.containerPointToLatLng(q); return [l.lat, l.lng]; });
  modifier([...points, ...pts]);          // tout le trait compte pour une seule action : « Annuler » le retire d'un coup
});
function changerMode(m) {
  mode = m; garderReglage("mode", m); for (const b of $("modes").children) b.setAttribute("aria-pressed", b.dataset.mode === m);
  document.body.classList.toggle("libre", enDessin && m === "libre"); document.body.classList.toggle("suivi", m === "suivre");
  enDessin && m === "libre" ? carte.dragging.disable() : carte.dragging.enable(); reglerDessin3D();
  chargerItineraires(); rafraichir();
}
for (const b of $("modes").children) b.onclick = () => changerMode(b.dataset.mode);
function basculerDessin(oui) {
  enDessin = oui; document.body.classList.toggle("dessine", oui); if (oui) fermerFeuille();
  fermerChoixTracer(); $("bTracer").textContent = oui ? "Terminer" : "Tracer"; $("bTracer").classList.toggle("actif", oui);
  oui ? carte.doubleClickZoom.disable() : carte.doubleClickZoom.enable();
  changerMode(mode);
}
/* Bouton « Tracer » : si une trace est ouverte, on choisit entre la modifier et en commencer une autre. Sinon on dessine tout de suite. */
function fermerChoixTracer() { $("choixTracer").hidden = true; }
function demanderTracer(bouton) {
  if (!$("choixTracer").hidden) return fermerChoixTracer(); if (!points.length) return basculerDessin(true);
  const c = $("choixTracer"), nom = (ouverte.nom || "").trim(); $("nomAModifier").textContent = nom || "la trace ouverte"; c.hidden = false;
  const b = document.body.getBoundingClientRect(), q = bouton.getBoundingClientRect(), l = c.offsetWidth;
  c.style.left = Math.max(10, Math.min(b.width - l - 10, q.right - b.left - l)) + "px"; c.style.top = Math.max(10, q.top - b.top - c.offsetHeight - 8) + "px";
}
$("bModifierTrace").onclick = () => basculerDessin(true); $("bAutreTrace").onclick = () => { fermerChoixTracer(); nouvelleTrace(); };
addEventListener("pointerdown", e => { if (!$("choixTracer").hidden && !e.target.closest("#choixTracer,#bTracer,#bTracerMobile,#bTracer3D")) fermerChoixTracer(); }, true); addEventListener("resize", fermerChoixTracer);
$("bTracer").onclick = () => {
  if (!enDessin) return demanderTracer($("bTracer"));
  const fini = enDessin; basculerDessin(!enDessin);
  if (fini && points.length > 1 && MOBILE.matches) { ouvrirFeuille("pTrace"); const t = ouverte; setTimeout(() => ouverte === t && cadrerSous(t), 300); }      // la trace entière, au-dessus de sa fiche
};
for (const id of ["bTracerMobile", "bTracer3D"]) $(id).onclick = () => demanderTracer($(id));
function annuler() { if (historique.length) { points = historique.pop(); rafraichir(); } }
$("bAnnuler").onclick = annuler;
addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "z" && e.target.tagName !== "INPUT") { e.preventDefault(); annuler(); } });
const inverse = pts => pts.map((_, j) => { const i = pts.length - 1 - j, p = pts[i], via = j && pts[i + 1][2]; return avecAltitude(p, via && [...via].reverse()); });
// « Inverser », « Couper » et « Coller » : voir 175-couper-coller.js
$("bRetour").onclick = () => modifier([...points, ...inverse(points).slice(1)]);
/* Effacer : deux appuis, comme « Supprimer ». Juste avant, la trace est rangée dans les copies de sécurité : elle se retrouve même après avoir fermé l'appli. */
function effacerTrace() {
  const t = ouverte, avant = points; copierTraces(VERSION, false, true); modifier([]); basculerDessin(false); fermerFeuille(); const vide = points;
  ouvrirVolet({ genre: "fait", trace: t, points: vide }, el("p", "Tracé de « " + (t.nom || "Sans nom") + " » effacé. Une copie reste dans ⚙ Réglages, « Copies de sécurité »."), rangBoutons(bouton("Annuler", () => { fermerOutilTrace(); if (ouverte === t && points === vide) annuler(); else if (!traces.includes(t) || !t.points.length) { t.points = avant; if (!traces.includes(t)) traces.unshift(t); activerTrace(t); } dire("Annulé."); }), boutonFort("OK", fermerOutilTrace)));
}
{ const b = $("bEffacer"); let sur = 0; b.onclick = () => { clearTimeout(sur); if (b.classList.toggle("danger")) { b.textContent = "Confirmer"; sur = setTimeout(() => { b.classList.remove("danger"); b.textContent = "Effacer"; }, 3000); return; } b.textContent = "Effacer"; effacerTrace(); }; }

