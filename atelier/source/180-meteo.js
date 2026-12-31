/* ======================================================================
   10. MÉTÉO : radar et prévision au point touché
   ====================================================================== */
/* --- Radar --- */
let imagesRadar = [], couchesRadar = [], lecture = null, minuterieRadar;
const etatRadar = (t, ko) => { $("etatRadar").textContent = t; $("etatRadar").classList.toggle("ko", !!ko); };
const heure = d => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
async function chargerRadar() {
  clearTimeout(minuterieRadar); if (!$("cRadar").checked) return;
  try {
    const rep = await fetch(RADAR, { cache: "no-store" }); if (!rep.ok) throw new Error(rep.status); const j = await rep.json();
    if (!$("cRadar").checked) return;
    const i = $("instantRadar"), auBout = !imagesRadar.length || +i.value === imagesRadar.length - 1;
    couchesRadar.forEach(c => c && c.remove()); couchesRadar = []; imagesRadar = j.radar.past.map(p => ({ url: j.host + p.path, date: new Date(p.time * 1000) }));
    i.max = imagesRadar.length - 1; if (auBout) i.value = i.max; montrerRadar();
  } catch { etatRadar(navigator.onLine ? "Le radar ne répond pas. Je réessaie dans 5 minutes." : "Pas de réseau : radar indisponible.", true); }
  minuterieRadar = setTimeout(chargerRadar, 300000);        // nouvelle image toutes les 10 minutes environ
}
function coucheRadar(n) {                                   // images de 512 px : le zoom 8 de la carte correspond au zoom 7 du radar, son maximum
  return couchesRadar[n] ??= L.tileLayer(imagesRadar[n].url + "/512/{z}/{x}/{y}/2/1_1.png", { tileSize: 512, zoomOffset: -1, maxNativeZoom: 8, maxZoom: ZOOM_RADAR_MAX, opacity: 0, zIndex: 50, attribution: "Radar RainViewer" })
    .on("tileerror", () => etatRadar(navigator.onLine ? "Le radar ne répond pas." : "Pas de réseau : radar indisponible.", true));
}
function montrerRadar() {
  if (!imagesRadar.length) return; const n = +$("instantRadar").value, im = imagesRadar[n];
  coucheRadar(n).addTo(carte); couchesRadar.forEach((c, k) => c && c.setOpacity(k === n ? .65 : 0));
  $("heureRadar").textContent = heure(im.date); dirigerRadar();
}
function dirigerRadar() {
  if (!$("cRadar").checked || !imagesRadar.length) return;
  const min = Math.round((Date.now() - imagesRadar[$("instantRadar").value].date) / 60000);
  etatRadar(carte.getZoom() > ZOOM_RADAR_MAX ? "Dézoome pour voir le radar." : "Image d'il y a " + (min < 60 ? min + " min" : Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0")));
}
carte.on("zoomend", dirigerRadar);
function arreterLecture() { clearInterval(lecture); lecture = null; $("bLecture").textContent = "▶"; $("bLecture").setAttribute("aria-label", "Lire l'animation"); }
$("bLecture").onclick = () => {
  if (lecture) return arreterLecture(); if (!imagesRadar.length) return;
  imagesRadar.forEach((_, n) => coucheRadar(n).addTo(carte)); $("bLecture").textContent = "❚❚"; $("bLecture").setAttribute("aria-label", "Arrêter l'animation");
  lecture = setInterval(() => { const i = $("instantRadar"); i.value = +i.value >= +i.max ? 0 : +i.value + 1; montrerRadar(); }, 500);
};
$("instantRadar").oninput = () => { arreterLecture(); montrerRadar(); };
function basculerRadar() {
  const oui = $("cRadar").checked; garderReglage("radar", oui); $("reglagesRadar").hidden = !oui; arreterLecture();
  if (oui) { etatRadar("Chargement…"); chargerRadar(); } else { clearTimeout(minuterieRadar); couchesRadar.forEach(c => c && c.remove()); couchesRadar = []; imagesRadar = []; etatRadar(""); }
}
$("cRadar").checked = !!reglages.radar; $("cRadar").onchange = basculerRadar;
if (reglages.radar) basculerRadar();
document.addEventListener("visibilitychange", () => { if (document.hidden) arreterLecture(); else chargerRadar(); });   // au retour dans l'appli, on rafraîchit

/* --- Prévision --- */
let lieuMeteo = null, numeroMeteo = 0;
const epingle = L.marker([0, 0], { interactive: false, keyboard: false, icon: L.divIcon({ className: "epingle", iconSize: [18, 18] }) });
const meteoOuverte = () => bande.ouverte || !$("pMeteo").hidden && (!MOBILE.matches || $("panneau").classList.contains("ouvert"));
const CIEL = {   // dessins du ciel
  soleil: '<circle cx="12" cy="12" r="5" fill="#f2a900"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" stroke="#f2a900" stroke-width="2"/>',
  lune: '<path d="M19 14.5A8 8 0 0 1 9.5 5 8 8 0 1 0 19 14.5z" fill="#7d8cc4"/>',
  voile: '<circle cx="9" cy="9" r="5" fill="#f2a900"/><path d="M8 19h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.5 1A3 3 0 0 0 8 19z" fill="#a9b6c4"/>',
  nuage: '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z" fill="#8b9aab"/>',
  brume: '<path d="M4 8h16M4 12h16M4 16h16" stroke="#8b9aab" stroke-width="2.5"/>',
  pluie: '<path d="M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 5.5 4.3 4.3 0 0 0 7 14z" fill="#8b9aab"/><path d="M8 17l-1 4M13 17l-1 4M18 17l-1 4" stroke="#1f78d1" stroke-width="2"/>',
  neige: '<path d="M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 5.5 4.3 4.3 0 0 0 7 14z" fill="#8b9aab"/><g fill="#1f78d1"><circle cx="7" cy="18" r="1.6"/><circle cx="12" cy="20.5" r="1.6"/><circle cx="17" cy="18" r="1.6"/></g>',
  orage: '<path d="M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 5.5 4.3 4.3 0 0 0 7 14z" fill="#5b6b7a"/><path d="M13 13l-4 6h3l-1 4 5-6h-3l2-4z" fill="#f2a900"/>',
};
const NOMS_CIEL = { soleil: "dégagé", lune: "nuit dégagée", voile: "partiellement nuageux", nuage: "couvert", brume: "brouillard", pluie: "pluie", neige: "neige", orage: "orage" };
const ciel = (c, neige) => c >= 95 ? "orage" : neige > 0 || (c >= 71 && c <= 77) || c === 85 || c === 86 ? "neige" : c >= 51 ? "pluie" : c >= 45 ? "brume" : c === 3 ? "nuage" : c === 2 ? "voile" : "soleil";
const vientDe = d => ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(d / 45) % 8];

/* Météo sur téléphone : une cible fixe et un petit bandeau. On déplace la carte sous la cible ; la prévision suit quand la carte s'arrête. */
const bande = { ouverte: false, vue: null, attente: 0, demande: null, retour: false };
const pointMire = () => { const h = carte.getSize().y; if (h < 420) return L.point(Math.round((376 + carte.getSize().x - 100) / 2), Math.round(h / 2) + 30); const haut = 60, bas = h - $("bandeMeteo").offsetHeight - 8; return L.point(carte.getSize().x / 2, Math.round((haut + bas) / 2) + 10); };
function placerMire() { const p = pointMire(); $("mire").style.top = p.y + "px"; $("mire").style.left = p.x + "px"; }
function ouvrirBande(pos) {
  fermerFeuille(); bande.ouverte = true; bande.demande = null; document.body.classList.add("meteoOuverte"); $("mire").hidden = $("bandeMeteo").hidden = false; $("bandeJours").classList.add("attente"); if (!$("bandeJours").children.length) $("bandeLieu").textContent = "Météo"; document.querySelector("[data-feuille=pMeteo]").setAttribute("aria-pressed", true); placerMire();
  if (pos) amenerSousMire(pos); suivreMire(0);
}
function fermerBande() { if (!bande.ouverte) return; bande.ouverte = false; clearTimeout(bande.attente); document.body.classList.remove("meteoOuverte"); $("mire").hidden = $("bandeMeteo").hidden = true; document.querySelector("[data-feuille=pMeteo]").setAttribute("aria-pressed", false); }
function amenerSousMire(pos) { if (en3D()) { const m = pointMire(), t = carte.getSize(); carte3D.easeTo({ center: [pos.lng, pos.lat], offset: [m.x - t.x / 2, m.y - t.y / 2], duration: 400 }); return; } const d = carte.latLngToContainerPoint(pos).subtract(pointMire()); if (Math.hypot(d.x, d.y) > 2) carte.panBy(d, { animate: true, duration: .25 }); }
function suivreMire(delai = 450) {
  if (!bande.ouverte) return; clearTimeout(bande.attente); bande.attente = setTimeout(() => { if (!bande.ouverte) return; const m = pointMire(), p = en3D() ? toucher3D(m.x, m.y) || carte.getCenter() : carte.containerPointToLatLng(m); if (bande.demande && carte.distance(bande.demande, p) < 150) return; bande.demande = p; prevoir(p); nommerLieu(p); }, delai);
}
carte.on("movestart", () => { if (bande.ouverte) $("mireTexte").textContent = "Météo ici"; }); carte.on("moveend", () => suivreMire()); carte.on("resize", () => { if (bande.ouverte) placerMire(); });
let lieuBande = "";
async function nommerLieu(p) {                                       // le sommet, col ou lieu-dit connu le plus proche, sinon le massif
  lieuBande = ""; titrerBande(); await Promise.allSettled(casesAutour(p.lat, p.lng, 2, 4).map(([i, j]) => chargerCaseNoms(i, j))); if (bande.demande !== p) return; let m = null; for (const n of listeNoms()) { const d = carte.distance(p, [n.lat, n.lon]); if (d < 1500 && d < (m?.d ?? 1e9)) m = { d, n }; }
  lieuBande = m ? (m.d < 120 ? "" : "Près de : ") + m.n.nom : massifA(p)?.nom || "Point visé"; titrerBande();
}
function titrerBande(alt = altPrevision) { const b = $("bandeLieu"); b.replaceChildren(lieuBande || "Météo", " "); if (alt != null && !$("bandeJours").classList.contains("attente")) { b.append(el("small", metres(alt))); $("mireTexte").textContent = "Météo ici, " + metres(alt); } else $("mireTexte").textContent = "Météo ici"; }
function remplirBande(heures) {                                      // trois jours : le ciel de la journée, les températures, puis la neige, la pluie ou le vent
  const jours = [...new Set(heures.map(x => x.t.slice(0, 10)))].slice(0, 3); $("bandeJours").classList.remove("attente"); $("bandeNote").hidden = true;
  $("bandeJours").replaceChildren(...jours.map((j, i) => { const l = heures.filter(x => x.t.startsWith(j)), clair = l.filter(x => { const h = +x.t.slice(11, 13); return h >= 8 && h <= 17; }), jour = clair.length ? clair : l, somme = k => l.reduce((s, x) => s + (x[k] || 0), 0), neige = somme("neige"), eau = somme("eau"), t = l.map(x => x.temp), n = {}; for (const x of jour) { const c = ciel(x.code, x.neige); n[c] = (n[c] || 0) + (["neige", "pluie", "orage"].includes(c) ? 2.5 : 1); } let c = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]; if (c === "soleil" && !clair.length) c = "lune"; const raf = Math.max(...l.map(x => x.raf || 0)), b = el("button"), s = el("span"), nb = v => v < 1 ? v.toFixed(1).replace(".", ",") : Math.round(v); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" role="img" aria-label="${NOMS_CIEL[c]}">${CIEL[c]}</svg>`; s.append(Math.round(Math.min(...t)) + " / " + Math.round(Math.max(...t)) + "°"); b.append(el("b", i || new Date(j + "T12:00").toDateString() !== new Date().toDateString() ? new Date(j + "T12:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" }) : "Aujourd'hui"), s, neige > .05 ? "Neige " + nb(neige) + " cm" : eau > .05 ? "Pluie " + nb(eau) + " mm" : "Rafales " + Math.round(raf)); b.onclick = () => detailMeteo("heures", i); return b; }));
  placerMire(); titrerBande();
}
function detailMeteo(vue, jour) { bande.retour = true; ouvrirFeuille("pMeteo", true); $("pMeteo").classList.toggle("heures", vue === "heures"); $("pMeteo").classList.toggle("carte", vue === "carte"); $("titre").textContent = vue === "heures" ? "Météo par heure" : "Radar et neige"; if (vue === "heures") { $("heureParHeure").open = true; if (jour) $("joursPrev").children[jour]?.click(); } }
for (const b of document.querySelectorAll("#bandeMeteo [data-vue]")) b.onclick = () => detailMeteo(b.dataset.vue);
$("bFermerMeteo").onclick = fermerBande; $("bBraBande").onclick = () => { const m = lieuMeteo && massifA(lieuMeteo); if (!m) return dire("Pas de bulletin avalanche suivi ici."); bande.retour = true; ouvrirBra(m); };
const attente = oui => { $("bandeJours").classList.toggle("attente", oui); for (const id of ["joursPrev", "heuresPrev"]) $(id).classList.toggle("attente", oui); };
function degagerPoint() {                                   // sur téléphone, déplace la carte si le point passe sous le panneau ou sous la recherche
  if (MOBILE.matches && !bande.ouverte) requestAnimationFrame(() => { if (!lieuMeteo || !meteoOuverte()) return;
    const y = carte.latLngToContainerPoint(lieuMeteo).y, bas = $("panneau").getBoundingClientRect().top; if (y > bas - 24 || y < 70) carte.panBy([0, y - (70 + bas) / 2]); });
}
/* La demande, le graphique et les cumuls : voir 185-meteo-heures.js */

/* Appui long sur la carte : prévision à cet endroit */
let appuiLong, departAppui, avaler = false;
addEventListener("pointerdown", () => { avaler = false; }, true);
addEventListener("click", e => { if (avaler) { avaler = false; e.stopPropagation(); e.preventDefault(); } }, true);
boiteCarte.addEventListener("pointerdown", e => {
  clearTimeout(appuiLong); if (enDessin || cadrage || dessinSorties || !e.isPrimary || e.button || e.target.closest(".leaflet-marker-icon,.leaflet-popup,.leaflet-control")) return;
  departAppui = [e.clientX, e.clientY]; const pos = carte.mouseEventToLatLng(e);
  appuiLong = setTimeout(() => { avaler = true; navigator.vibrate?.(20); if (MOBILE.matches) return ouvrirBande(pos); lieuMeteo = pos; montrer("pMeteo"); prevoir(pos); }, 600);
});
addEventListener("pointermove", e => { if (departAppui && Math.hypot(e.clientX - departAppui[0], e.clientY - departAppui[1]) > 10) clearTimeout(appuiLong); });
for (const f of ["pointerup", "pointercancel"]) addEventListener(f, () => clearTimeout(appuiLong));
boiteCarte.addEventListener("pointerdown", e => { if (!e.isPrimary) clearTimeout(appuiLong); });

