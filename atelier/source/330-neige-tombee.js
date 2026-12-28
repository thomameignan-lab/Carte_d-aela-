/* ======================================================================
   18. NEIGE ET PLUIE TOMBÉES (ou à venir) : on demande au modèle les valeurs heure par heure sur une grille de points, puis on les additionne
   ====================================================================== */
const PAS_CUMUL = [.025, .05, .1, .2, .4, .8], MAX_POINTS_CUMUL = 80, POINTS_PAR_DEMANDE = 40, POINTS_PAR_MINUTE = 400, DUREE_CUMUL = 3 * 3600000;      // Open-Meteo compte chaque point comme une demande : 600 par minute et 5 000 par heure au plus ; degrés ; 0,025 = maille du modèle AROME (2,5 km)
const ECHELLES = { neige: { nom: "Neige", unite: "cm", paliers: [1, 5, 10, 20, 30, 50, 80], couleurs: ["#cfe8ff", "#93c9f8", "#4f9fe8", "#2468c4", "#5a3fb0", "#9a2fae", "#d6257f"] }, eau: { nom: "Précipitations", unite: "mm", paliers: [1, 5, 10, 20, 40, 60, 100], couleurs: ["#d5f0d0", "#9ddc9a", "#4db870", "#1f8a7a", "#1f5fa8", "#5a3fb0", "#b0279a"] } };
const pointsCumul = new Map(), groupeCumul = L.layerGroup(); let numeroCumul = 0, minuterieCumul;           // valeurs gardées 3 h, même appli fermée : changer de période ou revenir au même endroit ne redemande rien
carte.createPane("cumul").style.cssText += "z-index:385;pointer-events:none"; carte.createPane("chiffresCumul").style.cssText += "z-index:395;pointer-events:none";      // les chiffres toujours au-dessus de la couleur
const legendeCumul = L.control({ position: "bottomleft" }); legendeCumul.onAdd = () => { const d = el("div", null, "legendeCumul"); d.id = "legendeCumul"; return d; };
function grilleCumul() {
  const b = carte.getBounds(); for (const pas of PAS_CUMUL) { const px = pas * 1.4, j0 = Math.floor(b.getSouth() / pas), j1 = Math.ceil(b.getNorth() / pas), i0 = Math.floor(b.getWest() / px), i1 = Math.ceil(b.getEast() / px); if ((i1 - i0 + 1) * (j1 - j0 + 1) <= MAX_POINTS_CUMUL) return { pas, px, i0, i1, j0, j1 }; } return null;
}
const memoireCumul = reserve.lire("fichiers", "cumul").then(l => { for (const [k, v] of l || []) if (Date.now() - v.quand < DUREE_CUMUL) pointsCumul.set(k, v); }).catch(() => {}); let minuterieGarde, pauseCumul = 0; const envois = [];       // [heure, nombre de points] de la dernière minute
// Secondes à attendre avant de pouvoir demander n points sans dépasser la limite gratuite
function attenteCumul(n) { const m = Date.now(); while (envois.length && m - envois[0][0] > 60000) envois.shift(); let reste = envois.reduce((a, e) => a + e[1], 0) + n - POINTS_PAR_MINUTE, fin = m; for (const [q, k] of envois) { if (reste <= 0) break; reste -= k; fin = q + 60000; } return Math.ceil(Math.max(fin - m, pauseCumul - m, 0) / 1000); }
async function chargerCumul(manquants) {
  envois.push([Date.now(), manquants.length]);
  const lots = []; for (let k = 0; k < manquants.length; k += POINTS_PAR_DEMANDE) lots.push(manquants.slice(k, k + POINTS_PAR_DEMANDE));
  await Promise.all(lots.map(async lot => {
    const rep = await fetch(PREVISION + "?latitude=" + lot.map(p => p.lat).join(",") + "&longitude=" + lot.map(p => p.lon).join(",") + "&hourly=snowfall,precipitation&past_days=7&forecast_days=3&models=meteofrance_seamless,best_match&timeformat=unixtime&timezone=UTC");
    if (rep.status === 429) { const t = await rep.text().catch(() => ""), long = /hour|day/i.test(t); pauseCumul = Date.now() + (long ? 3600000 : 65000); throw Object.assign(new Error(/day/i.test(t) ? "limite gratuite du jour atteinte" : long ? "limite gratuite de l'heure atteinte" : "limite"), { long }); } if (!rep.ok) throw new Error("ne répond pas"); const j = await rep.json(), liste = Array.isArray(j) ? j : [j]; if (liste.length !== lot.length) throw new Error("réponse incomplète");
    liste.forEach((x, k) => { const h = x.hourly, lire = nom => h.time.map((_, i) => h[nom + "_meteofrance_seamless"]?.[i] ?? h[nom + "_best_match"]?.[i] ?? h[nom]?.[i] ?? null); pointsCumul.set(lot[k].cle, { quand: Date.now(), temps: h.time, neige: lire("snowfall"), eau: lire("precipitation") }); });
  })); clearTimeout(minuterieGarde); minuterieGarde = setTimeout(() => reserve.ecrire("fichiers", "cumul", [...pointsCumul].slice(-1500)).catch(() => {}), 2000);
}
// Chaque valeur horaire est la quantité tombée pendant l'heure qui précède
function additionner(p, quoi, duree) { const t = Date.now() / 1000, a = duree > 0 ? t - duree * 3600 : t, b = duree > 0 ? t : t - duree * 3600; let s = 0, n = 0, trous = 0; p.temps.forEach((h, i) => { if (h > a && h <= b) { n++; p[quoi][i] == null ? trous++ : s += p[quoi][i]; } }); return n && trous <= n / 10 ? s : null; }
async function montrerCumul() {
  await memoireCumul; clearTimeout(minuterieCumul);
  const quoi = $("quoiCumul").value, duree = +$("dureeCumul").value, n = ++numeroCumul, dire2 = t => { $("etatCumul").hidden = !t; $("etatCumul").textContent = t; }; if (!quoi) { groupeCumul.clearLayers(); groupeCumul.remove(); legendeCumul.remove(); return dire2(""); }
  const g = grilleCumul(), e = ECHELLES[quoi]; if (!g) { groupeCumul.clearLayers(); return dire2("Zone trop grande : zoome."); }
  const cles = [], manquants = []; for (let j = g.j0; j <= g.j1; j++) for (let i = g.i0; i <= g.i1; i++) { const lat = +(j * g.pas).toFixed(3), lon = +(i * g.px).toFixed(3), cle = lat + "," + lon, p = pointsCumul.get(cle); cles.push({ cle, lat, lon }); if (!p || Date.now() - p.quand > DUREE_CUMUL) manquants.push({ cle, lat, lon }); }
  let souci = ""; if (manquants.length) {                           // s'il faut attendre, on montre déjà ce qu'on a, puis on reprend tout seul
    const plusTard = sec => { minuterieCumul = setTimeout(montrerCumul, sec * 1000 + 500); return "Limite gratuite atteinte : la suite dans " + sec + " s"; }, sec = navigator.onLine ? attenteCumul(manquants.length) : 0;
    if (!navigator.onLine) souci = "Il faut du réseau"; else if (sec > 120) souci = "Open-Meteo : limite gratuite atteinte, réessaie dans " + Math.ceil(sec / 60) + " min"; else if (sec) souci = plusTard(sec);
    else { dire2("Chargement…"); try { await chargerCumul(manquants); } catch (x) { if (n !== numeroCumul) return; souci = x.message === "limite" ? plusTard(65) : "Open-Meteo : " + (x instanceof TypeError ? "ne répond pas" : x.message); } }
  }
  if (n !== numeroCumul) return; if (pointsCumul.size > 3000) for (const k of [...pointsCumul.keys()].slice(0, 1000)) pointsCumul.delete(k);
  const nx = g.i1 - g.i0 + 1, ny = g.j1 - g.j0 + 1, v = cles.map(c => { const p = pointsCumul.get(c.cle); return p ? additionner(p, quoi, duree) : null; }), rang = x => { let k = -1; while (k + 1 < e.paliers.length && x >= e.paliers[k + 1]) k++; return k; };
  // image colorée : valeurs adoucies entre les points de la grille
  const M = L.CRS.EPSG3857, so = M.project(L.latLng(g.j0 * g.pas, g.i0 * g.px)), ne = M.project(L.latLng(g.j1 * g.pas, g.i1 * g.px)), l = (nx - 1) * 24, h = (ny - 1) * 24, k = document.createElement("canvas"); k.width = l; k.height = h; const c = k.getContext("2d"), d = c.createImageData(l, h), rgb = e.couleurs.map(q => [1, 3, 5].map(z => parseInt(q.slice(z, z + 2), 16)));
  for (let y = 0; y < h; y++) { const fj = M.unproject(L.point(so.x, ne.y - (y + .5) / h * (ne.y - so.y))).lat / g.pas - g.j0, j = Math.min(ny - 2, Math.max(0, Math.floor(fj))), dv = Math.min(1, Math.max(0, fj - j));
    for (let x = 0; x < l; x++) { const fi = (x + .5) / 24, i = Math.floor(fi), du = fi - i, a = v[j * nx + i], b = v[j * nx + i + 1], a2 = v[(j + 1) * nx + i], b2 = v[(j + 1) * nx + i + 1]; if (a == null || b == null || a2 == null || b2 == null) continue; const q = rang((a * (1 - du) + b * du) * (1 - dv) + (a2 * (1 - du) + b2 * du) * dv); if (q >= 0) d.data.set([...rgb[q], 255], 4 * (y * l + x)); } }
  c.putImageData(d, 0, 0); groupeCumul.clearLayers(); L.imageOverlay(k.toDataURL(), [[g.j0 * g.pas, g.i0 * g.px], [g.j1 * g.pas, g.i1 * g.px]], { pane: "cumul", opacity: .55, attribution: "Open-Meteo" }).addTo(groupeCumul);
  // chiffres, espacés d'au moins 60 points d'écran
  const ecart = carte.latLngToContainerPoint([g.j0 * g.pas, (g.i0 + 1) * g.px]).x - carte.latLngToContainerPoint([g.j0 * g.pas, g.i0 * g.px]).x, saut = Math.max(1, Math.ceil(60 / ecart)); cles.forEach((q, z) => { const i = g.i0 + z % nx, j = g.j0 + Math.floor(z / nx); if (i % saut || j % saut || v[z] == null) return; L.marker([q.lat, q.lon], { pane: "chiffresCumul", interactive: false, keyboard: false, icon: L.divIcon({ className: "valeurCumul", iconSize: [40, 16], html: v[z] < 10 && v[z] >= .05 ? v[z].toFixed(1).replace(".", ",") : String(Math.round(v[z])) }) }).addTo(groupeCumul); });
  groupeCumul.addTo(carte); legendeCumul.addTo(carte); $("legendeCumul").replaceChildren(el("b", e.nom + ", " + $("dureeCumul").selectedOptions[0].text.toLowerCase() + " (" + e.unite + ")"), (() => { const t = el("div"); e.paliers.forEach((p, z) => { const i = el("i", p + (z === e.paliers.length - 1 ? "+" : "")); i.style.borderColor = e.couleurs[z]; t.append(i); }); return t; })(), ...(souci ? [el("small", souci + ".")] : []));
  const connus = v.filter(x => x != null); dire2((souci ? souci + ". " : "") + (connus.length ? "Maximum estimé à l'écran : " + Math.round(Math.max(...connus)) + " " + e.unite + ". Un point tous les " + String(+(g.pas * 111).toFixed(0)) + " km environ." : "Pas de valeur ici."));
}
$("dureeCumul").value = reglages.dureeCumul || "72"; $("dureeCumul").onchange = () => { garderReglage("dureeCumul", $("dureeCumul").value); montrerCumul(); }; $("quoiCumul").onchange = montrerCumul;
carte.on("moveend", () => { if ($("quoiCumul").value) { clearTimeout(minuterieCumul); minuterieCumul = setTimeout(montrerCumul, 1000); } });

