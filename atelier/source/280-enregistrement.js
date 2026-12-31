/* ======================================================================
   14c. ENREGISTRER SA SORTIE : la coquille Android note les points, même écran éteint (Trace.java, rythme dans Rythme.java)
   La page ne fait que relire ses points quand elle est à l'écran. Rien ne passe par le réseau.
   ====================================================================== */
const SUIVI = { couleur: "#d6246e", points: [], debut: 0, ligne: L.polyline([], { color: "#d6246e", weight: 5, opacity: .95, interactive: false }), bord: L.polyline([], { color: "#fff", weight: 9, opacity: .9, interactive: false }) }; let minuterieSuivi;
const suiviPossible = () => !!window.Android?.traceTexte, suiviActif = () => suiviPossible() && Android.traceActive();
const lireSuivi = () => Android.traceTexte().split("\n").map(l => l.split(",").map(Number)).filter(p => p.length === 4 && p.every(Number.isFinite)).map(([lat, lon, z, t]) => ({ lat, lon, z, t }));
// Le bout de la ligne rejoint le point bleu, mais seulement s'il est plus récent que le dernier point noté. Au réveil de l'écran, le point bleu date d'avant : la ligne revenait en arrière.
function tracerSuivi() {
  const pts = SUIVI.points, l = pts.map(p => [p.lat, p.lon]); if (l.length && gps.pos && suiviActif() && gps.quand > pts[pts.length - 1].t && gps.precision < 60) l.push([gps.pos.lat, gps.pos.lng]);
  SUIVI.bord.setLatLngs(l); SUIVI.ligne.setLatLngs(l); if (l.length > 1) { SUIVI.bord.addTo(carte); SUIVI.ligne.addTo(carte); } else { SUIVI.bord.remove(); SUIVI.ligne.remove(); }
}
const longueurSuivi = () => SUIVI.points.reduce((s, p, i, l) => i ? s + carte.distance([l[i - 1].lat, l[i - 1].lon], [p.lat, p.lon]) : 0, 0);
function suivreTrace() {                                             // appelée aussi par la coquille, dès que l'enregistrement a commencé
  if (!suiviPossible()) return; const oui = suiviActif(), avant = SUIVI.points.length; clearTimeout(minuterieSuivi); SUIVI.points = lireSuivi(); const pts = SUIVI.points; tracerSuivi();
  $("blocSuivi").classList.toggle("actif", oui || pts.length > 0); const km = (longueurSuivi() / 1000).toFixed(1).replace(".", ",") + " km", depuis = pts[0] ? new Date(pts[0].t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "";
  const bil = bilanSuivi(), kmBil = bil ? nb1(bil.distance / 1000) + " km" : km; montrerSuivi(bil);
  $("bTraceVite").classList.toggle("actif", oui || pts.length > 0); $("bTraceVite").setAttribute("aria-label", oui || pts.length ? "Terminer et garder la trace" : "Enregistrer ma sortie");
  $("bSuivi").lastChild.textContent = oui || pts.length ? "Terminer et garder la trace" : "Enregistrer ma sortie";
  $("etatSuivi").textContent = oui ? pts.length ? "En cours depuis " + depuis + " : " + kmBil + ", " + pts.length + (pts.length > 1 ? " points." : " point.") + silenceSuivi(bil) : "En attente du premier point GPS. Dehors, compte une à deux minutes." : pts.length ? "Enregistrement arrêté par le téléphone : " + km + " gardés." : phraseRythme();
  direCoupure(oui); $("pastilleSuivi").hidden = !oui; $("pastilleSuivi").lastChild.textContent = pts.length ? kmBil + (bil?.altitudes ? ", D+ " + metres(bil.plus) : "") : "Trace"; if (carte3D && pts.length !== avant) poserSuivi3D();
  if (oui && !document.hidden) minuterieSuivi = setTimeout(suivreTrace, 20000);
}
const traitSuivi = () => ({ type: "FeatureCollection", features: SUIVI.points.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: SUIVI.points.map(p => [p.lon, p.lat]) } }] : [] }), poserSuivi3D = () => carte3D.getSource("suivi")?.setData(traitSuivi());
function traceRefusee(t) { dire(t); suivreTrace(); }
let finEnCours = false;
async function terminerSuivi() {
  if (finEnCours) return; finEnCours = true;
  try {
    if (suiviActif()) Android.tracer(false); let pts = lireSuivi(); const brut = pts.length;
    if (brut > 1) {
      let sol = null; if (brut > 9) { const l = pts.map(p => ({ lat: p.lat, lon: p.lon })); let trop = false; await Promise.race([remplirAltitudes(l, () => trop).catch(() => {}), pause(5000)]); trop = true; if (l.some(p => p.z != null)) sol = l.map(p => p.z ?? null); }
      pts = ecarterDecales(pts, sol); const n = brut - pts.length; pts = allegerSortie(pts); const t = creerTrace("Sortie du " + new Date(pts[0].t).toLocaleDateString("fr-FR"), pts.map(p => [p.lat, p.lon])); t.couleur = SUIVI.couleur; t.enregistree = true; t.sortie = pts.map(p => [p.lat, p.lon, Math.round(p.z), p.t]); dessinerAutres(); garderTraces(); listerTraces(); if (!enDessin && !viseur && !cadrage) ouvrirTrace(t);      // le bilan de la sortie s'ouvre tout de suite
      dire("Trace gardée dans Mes traces." + (n ? n > 1 ? " " + n + " points décalés écartés." : " Un point décalé écarté." : ""));
    } else dire("Aucune trace à garder : pas assez de points.");
  } finally { finEnCours = false; setTimeout(() => { Android.traceEffacer(); suivreTrace(); }, 600); }
}
let confirmeSuivi = 0;
$("bSuivi").onclick = () => { if (!suiviActif() && !SUIVI.points.length) { Android.tracer(true); return; } if (Date.now() - confirmeSuivi > 4000) { confirmeSuivi = Date.now(); $("bSuivi").lastChild.textContent = "Touche encore pour terminer"; setTimeout(suivreTrace, 4000); return; } confirmeSuivi = 0; terminerSuivi(); };
// Bouton rond de la carte : un appui commence, deux appuis terminent (un seul, dans la poche, n'arrête rien)
$("bTraceVite").onclick = () => {
  if (!suiviPossible()) return dire("Pour enregistrer, réinstalle l'appli une fois avec le fichier Carte_d_Aela.apk. Tes traces sont gardées."); const b = $("bTraceVite");
  if (!suiviActif() && !SUIVI.points.length) { Android.tracer(true); setTimeout(() => suiviActif() && dire("J'enregistre ta sortie. Premier point d'ici une à deux minutes."), 900); return; }
  if (!b.classList.contains("sur")) { b.classList.add("sur"); dire("Touche encore pour terminer et garder la trace."); setTimeout(() => b.classList.remove("sur"), 4000); return; } b.classList.remove("sur"); terminerSuivi();
};
if (window.Android) $("bTraceVite").hidden = false;
$("pastilleSuivi").onclick = () => ouvrirFeuille("pListe");
if (suiviPossible()) { $("blocSuivi").hidden = false; setTimeout(suivreTrace, 800); document.addEventListener("visibilitychange", () => { if (!document.hidden) suivreTrace(); }); }
else if (window.Android) { $("blocSuivi").hidden = false; $("bSuivi").disabled = true; $("etatSuivi").textContent = "Pour enregistrer écran éteint, réinstalle l'appli une fois avec le fichier Carte_d_Aela.apk. Tes traces sont gardées."; }

