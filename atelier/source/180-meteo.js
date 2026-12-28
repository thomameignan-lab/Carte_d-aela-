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
  } catch { etatRadar("ne répond pas", true); }
  minuterieRadar = setTimeout(chargerRadar, 300000);        // nouvelle image toutes les 10 minutes environ
}
function coucheRadar(n) {                                   // images de 512 px : le zoom 8 de la carte correspond au zoom 7 du radar, son maximum
  return couchesRadar[n] ??= L.tileLayer(imagesRadar[n].url + "/512/{z}/{x}/{y}/2/1_1.png", { tileSize: 512, zoomOffset: -1, maxNativeZoom: 8, maxZoom: ZOOM_RADAR_MAX, opacity: 0, zIndex: 50, attribution: "Radar RainViewer" })
    .on("tileerror", () => etatRadar("ne répond pas", true));
}
function montrerRadar() {
  if (!imagesRadar.length) return; const n = +$("instantRadar").value, im = imagesRadar[n];
  coucheRadar(n).addTo(carte); couchesRadar.forEach((c, k) => c && c.setOpacity(k === n ? .65 : 0));
  $("heureRadar").textContent = heure(im.date); dirigerRadar();
}
function dirigerRadar() {
  if (!$("cRadar").checked || !imagesRadar.length) return;
  const min = Math.round((Date.now() - imagesRadar[$("instantRadar").value].date) / 60000);
  etatRadar(carte.getZoom() > ZOOM_RADAR_MAX ? "dézoome pour le voir" : "il y a " + (min < 60 ? min + " min" : Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0")));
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
  if (oui) { etatRadar("chargement…"); chargerRadar(); } else { clearTimeout(minuterieRadar); couchesRadar.forEach(c => c && c.remove()); couchesRadar = []; imagesRadar = []; etatRadar(""); }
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
function amenerSousMire(pos) { const d = carte.latLngToContainerPoint(pos).subtract(pointMire()); if (Math.hypot(d.x, d.y) > 2) carte.panBy(d, { animate: true, duration: .25 }); }
function suivreMire(delai = 450) {
  if (!bande.ouverte) return; clearTimeout(bande.attente); bande.attente = setTimeout(() => { if (!bande.ouverte) return; const p = carte.containerPointToLatLng(pointMire()); if (bande.demande && carte.distance(bande.demande, p) < 150) return; bande.demande = p; prevoir(p); nommerLieu(p); }, delai);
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
async function prevoir(pos) {
  const n = ++numeroMeteo; lieuMeteo = pos; epingle.setLatLng(pos); if (!bande.ouverte) epingle.addTo(carte);
  degagerPoint(); nommerBera();
  $("lieuPrev").textContent = "Chargement de la prévision…"; attente(true);
  let z = null; const p = { lat: pos.lat, lon: pos.lng };
  try { await chercherAltitudes([p], () => false); z = altitudesConnues.get(cleAlt(p)) ?? null; } catch { /* sans l'altitude IGN, le service prend la sienne */ }
  if (n !== numeroMeteo) return;
  try {
    const rep = await fetch(PREVISION + "?latitude=" + pos.lat.toFixed(4) + "&longitude=" + pos.lng.toFixed(4) + (z != null ? "&elevation=" + Math.round(z) : "") +
      "&hourly=temperature_2m,precipitation,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,freezing_level_height,is_day&models=meteofrance_seamless,best_match&timezone=Europe%2FParis&forecast_days=6");
    if (!rep.ok) throw new Error(rep.status); const j = await rep.json(); if (n !== numeroMeteo) return;
    const h = j.hourly, lire = (nom, i) => h[nom + "_meteofrance_seamless"]?.[i] ?? h[nom + "_best_match"]?.[i] ?? h[nom]?.[i] ?? null;   // Météo-France d'abord, sinon l'autre modèle
    const debut = Date.now() - 3600000;
    const heures = h.time.map((t, i) => ({ t, date: new Date(t), temp: lire("temperature_2m", i), eau: lire("precipitation", i), neige: lire("snowfall", i), code: lire("weather_code", i), vent: lire("wind_speed_10m", i), raf: lire("wind_gusts_10m", i), dir: lire("wind_direction_10m", i), iso: lire("freezing_level_height", i), jour: lire("is_day", i) }))
      .filter(x => x.temp != null && x.date.getTime() > debut).slice(0, 120);
    if (!heures.length) throw new Error("vide");
    const alt = z ?? j.elevation; $("lieuPrev").textContent = "Point orange" + (alt != null ? " à " + metres(alt) : "") + ". Touche la carte pour changer."; $("notePrev").hidden = false;
    memoire.ecrire("prevision", { pos: [pos.lat, pos.lng], alt, quand: Date.now(), heures }); altPrevision = alt;
    dessinerPrevision(heures); attente(false); degagerPoint();

  } catch {
    if (n !== numeroMeteo) return; const vieille = memoire.lire("prevision", null), restent = vieille ? vieille.heures.map(x => ({ ...x, date: new Date(x.date) })).filter(x => x.date.getTime() > Date.now() - 3600000) : [];
    if (restent.length && carte.distance(vieille.pos, pos) < 5000) {              // sans réseau : on remontre la dernière prévision reçue pour ce secteur
      $("lieuPrev").textContent = "Sans réseau : prévision reçue " + new Date(vieille.quand).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" }) + ", à " + metres(vieille.alt) + "."; altPrevision = vieille.alt;
      dessinerPrevision(restent); $("bandeNote").textContent = "Sans réseau : prévision reçue " + new Date(vieille.quand).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" }) + "."; $("bandeNote").hidden = false; attente(false); degagerPoint(); return;
    }
    $("joursPrev").replaceChildren(); $("heuresPrev").replaceChildren(); $("notePrev").hidden = true; attente(false); $("lieuPrev").textContent = "La prévision ne répond pas. "; const b = el("button", "Réessayer"); b.onclick = () => prevoir(pos); $("lieuPrev").append(b); $("bandeJours").replaceChildren(); altPrevision = null; titrerBande(); { const c = el("button", "Réessayer"); c.onclick = () => prevoir(pos); $("bandeNote").replaceChildren(navigator.onLine ? "La prévision ne répond pas. " : "Pas de réseau, et pas de prévision gardée ici. ", c); $("bandeNote").hidden = false; }
  }
}
let altPrevision = null;
function dessinerPrevision(heures) {
  const jours = [...new Set(heures.map(x => x.t.slice(0, 10)))].slice(0, 3), somme = (l, k) => l.reduce((s, x) => s + (x[k] || 0), 0), chiffre = v => v < 1 ? v.toFixed(1).replace(".", ",") : String(Math.round(v));
  heures = heures.filter(x => jours.includes(x.t.slice(0, 10)));
  const premieres = {}; heures.forEach((x, i) => premieres[x.t.slice(0, 10)] ??= i);
  // tableau : une colonne par heure
  const table = el("table"), lignes = [
    ["", x => el("td", x.t.slice(11, 13) + " h")],
    ["Ciel", x => { const td = el("td"), brut = ciel(x.code, x.neige), c = brut === "soleil" && x.jour === 0 ? "lune" : brut; td.innerHTML = `<svg viewBox="0 0 24 24" fill="none" role="img" aria-label="${NOMS_CIEL[c]}">${CIEL[c]}</svg>`; return td; }],
    ["Temp. °C", x => el("td", Math.round(x.temp) + "°")],
    ["Vent km/h", x => el("td", x.vent == null ? "–" : vientDe(x.dir || 0) + " " + Math.round(x.vent))],
    ["Rafales", x => el("td", x.raf == null ? "–" : String(Math.round(x.raf)), x.raf >= RAFALE_TRES_FORTE ? "tresfort" : x.raf >= RAFALE_FORTE ? "fort" : "")],
    ["Neige / pluie", x => x.neige > 0 ? el("td", chiffre(x.neige) + " cm", "neige") : x.eau > 0 ? el("td", chiffre(x.eau) + " mm", "pluie") : el("td", "")],
    ["Iso 0 °C", x => el("td", x.iso == null ? "–" : String(Math.round(x.iso / 50) * 50))],
  ];
  const corps = el("tbody"), tete = el("thead");
  lignes.forEach(([nom, f], k) => {
    const tr = el("tr"), th = el("th", nom); th.scope = "row"; tr.append(th);
    heures.forEach((x, i) => { const td = f(x); if (x.jour === 0) td.classList.add("nuit"); if (i && premieres[x.t.slice(0, 10)] === i) td.classList.add("jour"); tr.append(td); });
    (k ? corps : tete).append(tr);
  });
  table.append(tete, corps); $("heuresPrev").replaceChildren(table); remplirBande(heures);
  // résumé par jour ; un appui fait défiler jusqu'à ce jour
  $("joursPrev").replaceChildren(...jours.map(j => {
    const l = heures.filter(x => x.t.startsWith(j)), t = l.map(x => x.temp), neige = somme(l, "neige"), eau = somme(l, "eau"), raf = Math.max(...l.map(x => x.raf || 0)), b = el("button");
b.append(el("b", new Date(j + "T12:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })), " " + Math.round(Math.min(...t)) + "/" + Math.round(Math.max(...t)) + "°", el("br"), (neige > 0 ? "neige " + chiffre(neige) + " cm" : eau > 0 ? "pluie " + chiffre(eau) + " mm" : "sec") + ", " + Math.round(raf) + " km/h");
    b.onclick = () => { $("heureParHeure").open = true; const td = tete.rows[0].cells[premieres[j] + 1], th = tete.rows[0].cells[0]; $("heuresPrev").scrollTo({ left: td.offsetLeft - th.offsetWidth, behavior: "smooth" }); };
    return b;
  }));
}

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

