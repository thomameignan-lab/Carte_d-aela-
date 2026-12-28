/* ======================================================================
   6. ALTITUDES (service altimétrique de l'IGN) ET CALCULS
   ====================================================================== */
let profil = [];                 // [{lat, lon, d (m), z (m)}]
const altitudesConnues = new Map();
const cleAlt = p => p.lon.toFixed(5) + "," + p.lat.toFixed(5);

function echantillonner(pts) {   // un point tous les PAS_PROFIL mètres
  const longueurs = pts.slice(1).map((p, i) => carte.distance(pts[i], p)), total = longueurs.reduce((a, b) => a + b, 0);
  const pas = Math.max(PAS_PROFIL, total / 2000), sortie = [{ lat: pts[0][0], lon: pts[0][1], d: 0 }];
  let cumul = 0;
  longueurs.forEach((L0, i) => {
    const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(L0 / pas));
    for (let k = 1; k <= n; k++) sortie.push({ lat: a[0] + (b[0] - a[0]) * k / n, lon: a[1] + (b[1] - a[1]) * k / n, d: cumul + L0 * k / n });
    cumul += L0;
  });
  return sortie;
}
// Altitudes fines : lues dans le MNT LiDAR HD, morceau par morceau (points tous les 3,5 m environ). Là où il manque, le service RGE ALTI complète.
const ZOOM_PROFIL = 15, MAX_MORCEAUX_PROFIL = 60, morceauxLidar = new Map(); let sourceAltitudes = "";
async function altitudesFines(ech, perime) {
  const n = 2 ** ZOOM_PROFIL, groupes = new Map();
  for (const p of ech) { const x = (p.lon + 180) / 360 * n, la = p.lat * Math.PI / 180, y = (1 - Math.asinh(Math.tan(la)) / Math.PI) / 2 * n, k = Math.floor(x) + "/" + Math.floor(y); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push([p, (x % 1) * 256 - .5, (y % 1) * 256 - .5]); }
  if (groupes.size > MAX_MORCEAUX_PROFIL) return;                    // trace très longue : trop de données pour un gain invisible
  await reservePrete;
  await Promise.all([...groupes].map(async ([k, pts]) => {
    const c = k.split("/").map(Number); let alt = morceauxLidar.get(k);
    if (!alt) { if (perime()) return; if (navigator.onLine) alt = await altitudesIGN(RELIEF_LIDAR, ZOOM_PROFIL, ...c); alt ||= await altitudesReserve(ZOOM_PROFIL, ...c); if (!alt) return; if (!alt.lidar) morceauxLidar.set(k, alt); if (morceauxLidar.size > 80) morceauxLidar.delete(morceauxLidar.keys().next().value); }
    for (const [p, u, v] of pts) {
      const i = Math.min(254, Math.max(0, Math.floor(u))), j = Math.min(254, Math.max(0, Math.floor(v))), a = alt[j * 256 + i], b = alt[j * 256 + i + 1], c = alt[(j + 1) * 256 + i], d = alt[(j + 1) * 256 + i + 1], du = Math.min(1, Math.max(0, u - i)), dv = Math.min(1, Math.max(0, v - j));
      if ([a, b, c, d].every(altitudeOk)) (alt.lidar ? altitudesReserveConnues : altitudesFinesConnues).set(cleAlt(p), (a * (1 - du) + b * du) * (1 - dv) + (c * (1 - du) + d * du) * dv), alt.lidar && !alt.lidar(i, j) ? horsLidar.add(cleAlt(p)) : horsLidar.delete(cleAlt(p));
    }
  }));
}
const altitudesFinesConnues = new Map(), altitudesReserveConnues = new Map(), horsLidar = new Set();   // LiDAR HD en direct ; relief téléchargé ; points téléchargés qui ne viennent pas du LiDAR HD
async function chercherAltitudes(ech, perime) {
  const manquants = [...new Map(ech.filter(p => !altitudesConnues.has(cleAlt(p))).map(p => [cleAlt(p), p])).values()];
  for (let i = 0; i < manquants.length; i += 100) {
    if (perime()) return;
    const lot = manquants.slice(i, i + 100);
    const r = await fetch(IGN + "altimetrie/1.0/calcul/alti/rest/elevation.json?resource=ign_rge_alti_wld&zonly=true&delimiter=%7C&lon=" +
      lot.map(p => p.lon.toFixed(5)).join("%7C") + "&lat=" + lot.map(p => p.lat.toFixed(5)).join("%7C"));
    if (!r.ok) throw new Error(r.status);
    const alt = (await r.json()).elevations;
    if (!Array.isArray(alt) || alt.length !== lot.length) throw new Error("réponse inattendue");
    lot.forEach((p, j) => { const z = typeof alt[j] === "object" ? alt[j].z : alt[j]; altitudesConnues.set(cleAlt(p), z > -1000 ? z : null); });
    if (i + 100 < manquants.length) await attendre(250);      // le service accepte 5 demandes par seconde
  }
}
function denivele(pr, seuil = SEUIL_DENIVELE) {
  // On ne compte un changement d'altitude que s'il dépasse le seuil : cela évite de gonfler le D+ avec le bruit du terrain
  let plus = 0, moins = 0, ref = pr[0].z;
  for (const p of pr) { const e = p.z - ref; if (e >= seuil) { plus += e; ref = p.z; } else if (e <= -seuil) { moins -= e; ref = p.z; } }
  const reste = pr[pr.length - 1].z - ref; if (reste > 0) plus += reste; else moins -= reste;
  return { plus, moins };
}
/* Sortie enregistrée : t.sortie garde les vrais points [lat, lon, altitude GPS, heure]. Entre deux points espacés d'une minute, la ligne droite passe
   par des bosses et des creux où l'on n'est jamais allé : le D+ se compte donc seulement sur les vrais points. Si la trace est modifiée, elle redevient une trace ordinaire. */
const sortieDe = t => t?.sortie?.length > 1 && t.sortie.length === t.points.length && t.points.every((p, i) => p[0] === t.sortie[i][0] && p[1] === t.sortie[i][1]) ? t.sortie : null;
function vraisPoints(pr, sortie) { const l = []; let k = 0; for (const p of pr) if (k < sortie.length && Math.abs(p.lat - sortie[k][0]) < 1e-9 && Math.abs(p.lon - sortie[k][1]) < 1e-9) { l.push({ ...p, t: sortie[k][3] }); k++; } return l.length === sortie.length ? l : null; }
/* Points manifestement décalés : un aller-retour trop rapide pour un humain, ou une altitude GPS qui ne colle pas du tout au terrain sous le point.
   Prudent : au plus un point sur dix, jamais le premier ni le dernier. sol : altitude du terrain de chaque point, ou null. */
function ecarterDecales(pts, sol) {
  const d = (a, b) => carte.distance([a.lat, a.lon], [b.lat, b.lon]), med = l => [...l].sort((a, b) => a - b)[l.length >> 1], e = pts.map((p, i) => sol?.[i] != null && Number.isFinite(p.z) && p.z ? p.z - sol[i] : null), bons = e.filter(x => x != null), m = bons.length > 7 ? med(bons) : null, large = m == null ? 0 : Math.max(15, 4 * med(bons.map(x => Math.abs(x - m))));
  const notes = pts.map((p, i) => { if (!i || i === pts.length - 1) return 0; const a = pts[i - 1], b = pts[i + 1], u = d(a, p), w = d(p, b), v1 = u / Math.max(1, (p.t - a.t) / 1000), v2 = w / Math.max(1, (b.t - p.t) / 1000); if (v1 > 12 && v2 > 12 && d(a, b) < .5 * Math.min(u, w)) return 1000; return m != null && e[i] != null && Math.abs(e[i] - m) > large ? Math.abs(e[i] - m) : 0; });
  const max = Math.floor(pts.length / 10), pires = notes.map((n, i) => [n, i]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).slice(0, max).map(([, i]) => i); return pts.filter((_, i) => !pires.includes(i));
}
const dureeHumaine = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); };
/* Sortie enregistrée : mesures réelles, minute par minute. Altitude : le terrain sous chaque point GPS, plus précis que l'altitude du GPS.
   Pause : moins de 10 m par minute pendant au moins 90 s. Montée et descente : altitude lissée sur 5 points, pour effacer les à-coups. */
function mesuresReelles() {
  const q = sortieDe(ouverte), v = q && profil.length && vraisPoints(profil, q); if (!v || v.length < 3) return null;
  const z = v.map((p, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(v.length - 1, i + 2); k++) { const w = 3 - Math.abs(k - i); s += v[k].z * w; n += w; } return s / n; }), l = []; let marche = 0, haut = 0, tHaut = 0, bas = 0, tBas = 0, vMax = 0;
  for (let i = 1; i < v.length; i++) { const dt = (v[i].t - v[i - 1].t) / 1000, d = v[i].d - v[i - 1].d, dz = z[i] - z[i - 1], pause = dt >= 90 && d / dt < 10 / 60; if (dt <= 0) continue; const mh = pause ? 0 : dz / dt * 3600; if (!pause) { marche += dt; if (dt >= 40) vMax = Math.max(vMax, d / dt * 3.6); if (mh > 60) { haut += dz; tHaut += dt; } else if (mh < -60) { bas -= dz; tBas += dt; } } l.push({ i, t: v[i].t, dt, d, mh, kmh: pause ? 0 : d / dt * 3.6, pause }); }
  const lisse = k => l.map((_, i) => { let s = 0, n = 0; for (let a = Math.max(0, i - 2); a <= Math.min(l.length - 1, i + 2); a++) { s += l[a][k] * l[a].dt; n += l[a].dt; } return s / n; }), mh = lisse("mh"), kmh = lisse("kmh"); l.forEach((p, i) => { p.montee = mh[i]; p.vitesse = kmh[i]; });
  const total = v[v.length - 1].t - v[0].t, dist = v[v.length - 1].d; return { points: v, l, total, marche: marche * 1000, pause: Math.max(0, total - marche * 1000), moyenne: marche ? dist / marche * 3.6 : 0, montee: tHaut > 120 ? haut / tHaut * 3600 : null, descente: tBas > 120 ? bas / tBas * 3600 : null, vMax, debut: v[0].t, fin: v[v.length - 1].t };
}
let vueProfil = "alti";
const nb1 = v => v.toFixed(1).replace(".", ","), parHeure = v => (Math.round(v / 10) * 10).toLocaleString("fr-FR") + " m/h", heureMin = t => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
function montrerReel(m) {
  const rec = enregistree(ouverte), d = $("reel"); $("sports").hidden = $("titreVitesses").parentElement.hidden = rec; $("vuesProfil").hidden = !m; if (!m) vueProfil = "alti"; d.hidden = !rec; for (const b of $("vuesProfil").children) b.setAttribute("aria-pressed", b.dataset.vue === vueProfil); if (!rec) return;
  if (!m) return d.replaceChildren(el("p", sortieDe(ouverte) ? "" : "Sortie enregistrée sans les heures : la vitesse et le taux de montée ne sont pas connus.", "note"));
  const c = (v, n) => { const x = el("div"); x.append(el("b", v), el("span", n)); return x; }, g = el("div", null, "mesures"); g.append(c(m.montee == null ? "–" : parHeure(m.montee), "montée moyenne"), c(m.descente == null ? "–" : parHeure(m.descente), "descente moyenne"), c(nb1(m.moyenne) + " km/h", "vitesse sans les pauses"), c(nb1(m.vMax) + " km/h", "maximum sur une minute"), c(dureeHumaine(m.marche), "en mouvement"), c(dureeHumaine(m.pause), "en pause"));
  d.replaceChildren(g, el("p", "De " + heureMin(m.debut) + " à " + heureMin(m.fin) + ". Mesuré avec un point GPS par minute.", "note"));
}
for (const b of $("vuesProfil").children) b.onclick = () => { vueProfil = b.dataset.vue; afficher(); };
// Courbe du taux de montée ou de la vitesse, minute par minute, selon l'heure
function dessinerCourbe(m) {
  const l = svg.clientWidth, h = 150; if (l < 80) return; const creer = (nom, attrs, texte) => { const e = document.createElementNS("http://www.w3.org/2000/svg", nom); for (const k in attrs) e.setAttribute(k, attrs[k]); if (texte != null) e.textContent = texte; svg.append(e); return e; }, mont = vueProfil === "montee", cle = vueProfil, V = m.l.map(p => p[cle]);
  const brutH = Math.max(...V, mont ? 100 : 2), brutB = Math.min(0, ...V), pas = (mont ? [100, 200, 500, 1000, 2000, 5000] : [1, 2, 5, 10, 20, 50]).find(p => (brutH - brutB) / p <= 4) || 100, haut = Math.ceil(brutH / pas) * pas, bas = Math.floor(brutB / pas) * pas, X = t => G + (t - m.debut) / Math.max(1, m.total) * (l - G - D), Y = v => h - B - (v - bas) / (haut - bas) * (h - H - B);
  for (let v = bas; v <= haut; v += pas) { creer("line", { x1: G, x2: l - D, y1: Y(v), y2: Y(v), stroke: v ? "#dbe3eb" : "#8a97a5" }); creer("text", { x: G - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 12, fill: "#506072" }, v); }
  const suite = m.l.map((p, i) => [X(i ? p.t - p.dt * 500 : m.debut), Y(p[cle])]), ligne = suite.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join("");
  creer("path", { d: ligne + "L" + suite[suite.length - 1][0].toFixed(1) + " " + Y(0) + "L" + suite[0][0].toFixed(1) + " " + Y(0) + "Z", fill: "#0a3fd0", "fill-opacity": .14 }); creer("path", { d: ligne, fill: "none", stroke: "#0a3fd0", "stroke-width": 2.5, "stroke-linejoin": "round" });
  creer("text", { x: G, y: h - 5, "font-size": 12, fill: "#506072" }, heureMin(m.debut)); creer("text", { x: l - D, y: h - 5, "text-anchor": "end", "font-size": 12, fill: "#506072" }, heureMin(m.fin)); creer("text", { x: G + 4, y: H + 10, "font-size": 12, fill: "#506072" }, mont ? "m/h" : "km/h");
  const trait = creer("line", { y1: H, y2: h - B, stroke: "#c0182b", "stroke-width": 1.5, visibility: "hidden" }); $("lecture").textContent = "Glisse sur la courbe pour voir l'heure et l'endroit.";
  svg.onpointermove = svg.onpointerdown = e => { const x = e.clientX - svg.getBoundingClientRect().left, t = m.debut + Math.max(0, Math.min(1, (x - G) / (l - G - D))) * m.total, p = m.l.reduce((a, b) => Math.abs(b.t - b.dt * 500 - t) < Math.abs(a.t - a.dt * 500 - t) ? b : a), q = m.points[p.i], px = X(p.t - p.dt * 500); trait.setAttribute("x1", px); trait.setAttribute("x2", px); trait.setAttribute("visibility", "visible"); $("lecture").textContent = heureMin(p.t) + ", " + (p.pause ? "pause" : mont ? (p.montee >= 0 ? "montée " : "descente ") + parHeure(Math.abs(p.montee)) : nb1(p.vitesse) + " km/h") + ", altitude " + metres(q.z); curseurCarte.setLatLng([q.lat, q.lon]).addTo(carte); };
  svg.onpointerleave = () => { trait.setAttribute("visibility", "hidden"); curseurCarte.remove(); };
}
function calculer(pr) {
  const sortie = pr === profil && sortieDe(ouverte), { plus, moins } = denivele(sortie && vraisPoints(pr, sortie) || pr);
  let dMontee = 0, tDescente = 0, penteMax = 0, j = 0, k = 0;
  const plat = Math.max(1, +$("vPlat").value || SPORTS[sportDe()].vPlat);
  for (let i = 1; i < pr.length; i++) {
    if (pr[i].d - pr[k].d >= 100 || i === pr.length - 1) {       // par tronçons de 100 m environ
      const d = pr[i].d - pr[k].d, dz = pr[i].z - pr[k].z; k = i;
      if (dz >= 0) dMontee += d;
      else {                                                     // descente : limitée par la distance si c'est plat, par le dénivelé si c'est raide
        const pente = Math.atan(-dz / d) * 180 / Math.PI, glisse = SPORTS[sportDe()].glisse, v = plat + (Math.max(plat, glisse) - plat) * Math.min(1, pente / PENTE_GLISSE), th = d / 1000 / v, tv = -dz / vitesse("vDescente");
        tDescente += Math.max(th, tv) + (glisse ? 0 : Math.min(th, tv) / 2);      // à pied, la règle de la montée sert aussi à la descente
      }
    }
    while (pr[i].d - pr[j + 1].d >= 100) j++;
    const dd = pr[i].d - pr[j].d;
    if (dd >= 100) penteMax = Math.max(penteMax, Math.abs(pr[i].z - pr[j].z) / dd);
  }
  // Montée : le plus long des deux temps (vertical, horizontal) + la moitié de l'autre
  const v = plus / vitesse("vMontee"), h = dMontee / 1000 / plat;
  const heures = (plus > 0 ? Math.max(v, h) + Math.min(v, h) / 2 : h) + tDescente;
  const zs = pr.map(p => p.z);
  return { plus, moins, heures, penteMax: Math.atan(penteMax) * 180 / Math.PI, zMin: Math.min(...zs), zMax: Math.max(...zs) };
}
const sportDe = (t = ouverte) => SPORTS[t?.sport] ? t.sport : "ski";                // une trace d'avant ce réglage reste en ski de rando
const vitesse = id => Math.max(100, +$(id).value || SPORTS[sportDe()][id]), CHAMPS_VITESSE = ["vMontee", "vDescente", "vPlat"];
if (!reglages.vitesses) { const v = {}; for (const id of CHAMPS_VITESSE) if (reglages[id]) v[id] = reglages[id]; reglages.vitesses = { ski: v }; }      // vitesses déjà réglées : gardées pour le ski de rando
function montrerSport() {                                            // vitesses et boutons de la trace ouverte
  const k = sportDe(), v = reglages.vitesses[k] || {}; for (const id of CHAMPS_VITESSE) $(id).value = v[id] ?? SPORTS[k][id]; $("titreVitesses").textContent = "Calcul du temps, " + SPORTS[k].nom; for (const b of $("sports").children) b.setAttribute("aria-pressed", b.dataset.sport === k);
}
function changerSport(k) { ouverte.sport = k; garderReglage("sport", k); montrerSport(); garderTraces(); afficher(); listerTraces(); }      // les prochaines traces commenceront avec ce sport
for (const b of $("sports").children) b.onclick = () => changerSport(b.dataset.sport);
for (const id of CHAMPS_VITESSE) $(id).oninput = () => { const k = sportDe(); garderReglage("vitesses", { ...reglages.vitesses, [k]: { ...reglages.vitesses[k], [id]: +$(id).value || undefined } }); afficher(); };
$("bVitesses").onclick = () => { garderReglage("vitesses", { ...reglages.vitesses, [sportDe()]: {} }); montrerSport(); afficher(); };

// Découpe le profil en morceaux de même couleur. La pente est mesurée sur 80 m autour de chaque point, pour lisser le bruit.
function morceauxColores(pr) {
  const classes = []; let a = 0, b = 0;
  for (let i = 1; i < pr.length; i++) {
    const m = (pr[i].d + pr[i - 1].d) / 2; while (pr[a + 1].d < m - 40) a++; while (b < pr.length - 1 && pr[b].d < m + 40) b++;
    const g = i0 => Math.min(i0, i - 1), h = Math.max(b, i), dd = pr[h].d - pr[g(a)].d, p = dd > 0 ? Math.atan((pr[h].z - pr[g(a)].z) / dd) * 180 / Math.PI : 0;
    classes.push(COULEURS_TRACE.find(c => p >= c.mini));
  }
  const sortie = [];
  classes.forEach((c, i) => { const d = sortie[sortie.length - 1]; if (d && d.c === c) d.pts.push(pr[i + 1]); else sortie.push({ c, pts: [pr[i], pr[i + 1]] }); });
  return sortie;
}
const colorer = () => $("cColorer").checked;
function colorerTrace() {
  traceColoree.clearLayers(); const oui = colorer() && profil.length > 1; ligne.setStyle({ opacity: oui ? 0 : 1, color: ouverte.couleur }); $("legendeTrace").hidden = !colorer();
  if (oui) for (const m of morceauxColores(profil)) L.polyline(m.pts.map(p => [p.lat, p.lon]), { color: m.c.couleur, weight: 5, interactive: false }).addTo(traceColoree);
  peindreTraces3D();
}
$("cColorer").checked = reglages.colorer !== false;
$("cColorer").onchange = () => { garderReglage("colorer", colorer()); afficher(); };
for (const c of COULEURS_TRACE) { const d = el("span"), i = el("i"); i.style.background = c.couleur; d.append(i, c.nom); $("legendeTrace").append(d); }

let numeroCalcul = 0, minuterieCalcul;
function programmerCalcul() { const n = ++numeroCalcul; profil = []; afficher(); clearTimeout(minuterieCalcul); if (points.length > 1) minuterieCalcul = setTimeout(() => recalculer(n), 500); }
async function remplirAltitudes(ech, perime) {      // pose une altitude z sur chaque point : LiDAR HD d'abord, sinon RGE ALTI
  if (ech.some(p => !altitudesFinesConnues.has(cleAlt(p)))) await altitudesFines(ech, perime);
  if (perime()) return;
  const fine = p => altitudesFinesConnues.get(cleAlt(p)) ?? altitudesReserveConnues.get(cleAlt(p)), reste = ech.filter(p => fine(p) == null);
  if (reste.length) await chercherAltitudes(reste, perime);
  if (perime()) return;
  ech.forEach(p => p.z = fine(p) ?? altitudesConnues.get(cleAlt(p)));
}
async function recalculer(n) {
  $("lecture").textContent = "Calcul des altitudes…";
  const ech = echantillonner(geometrie(points));
  try {
    const perime = () => n !== numeroCalcul;
    await remplirAltitudes(ech, perime);
    if (perime()) return;
    const secours = ech.filter(p => altitudesFinesConnues.get(cleAlt(p)) == null && (altitudesReserveConnues.get(cleAlt(p)) == null || horsLidar.has(cleAlt(p)))).length, part = secours ? Math.min(99, Math.floor(100 * (ech.length - secours) / ech.length)) : 100;
    sourceAltitudes = (part === 100 ? "LiDAR HD sur 100 % du tracé" : part ? "LiDAR HD sur " + part + " % du tracé, RGE ALTI ou relief mondial ailleurs" : "Sans LiDAR HD : RGE ALTI ou relief mondial") + (ech.some(p => altitudesFinesConnues.get(cleAlt(p)) == null && altitudesReserveConnues.has(cleAlt(p))) ? " (relief téléchargé)" : "");
    if (ech.some(p => p.z == null)) { $("lecture").textContent = "Altitude inconnue sur une partie du tracé : pas de dénivelé affiché."; return; }
    profil = ech; afficher();
  } catch {
    if (n !== numeroCalcul) return;
    $("lecture").textContent = "Le service d'altitude ne répond pas. "; 
    if (points.length > 1) $("miniChiffres").textContent = $("sDist").textContent + ", altitudes indisponibles";
    const b = el("button", "Réessayer"); b.onclick = programmerCalcul; $("lecture").append(b);
  }
}
const metres = v => Math.round(v).toLocaleString("fr-FR") + " m";
const duree = h => { const m = Math.round(h * 12) * 5; return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); };
// En haut du profil : le nom de la trace en cours
function titrer() { const n = ouverte?.nom || "Trace sans nom"; $("nomProfil").textContent = n; if (!$("pTrace").hidden && MOBILE.matches) $("titre").textContent = n; }
function afficher() {
  titrer(); 
  const g = geometrie(points), total = g.slice(1).reduce((s, p, i) => s + carte.distance(g[i], p), 0);
  $("sDist").textContent = points.length > 1 ? (total / 1000).toFixed(1).replace(".", ",") + " km" : "–";
  const c = profil.length ? calculer(profil) : null;
  if (c) { const avant = JSON.stringify(ouverte.stats); ouverte.stats = { d: total, plus: c.plus, heures: c.heures }; if (JSON.stringify(ouverte.stats) !== avant) { garderTraces(); listerTraces(); } }
  $("sPlus").textContent = c ? metres(c.plus) : "–"; $("sMoins").textContent = c ? metres(c.moins) : "–";
  const reel = c && mesuresReelles(); $("nomTemps").textContent = sortieDe(ouverte) ? "durée réelle" : "temps estimé"; $("sTemps").textContent = sortieDe(ouverte) ? dureeHumaine(ouverte.sortie[ouverte.sortie.length - 1][3] - ouverte.sortie[0][3]) : c ? enregistree(ouverte) ? "–" : duree(c.heures) : "–"; montrerReel(reel);
  $("sAlt").textContent = c ? metres(c.zMin) + " / " + metres(c.zMax) : "–";
  $("sPente").textContent = c && c.penteMax ? Math.round(c.penteMax) + "°" : "–";
  $("miniChiffres").textContent = points.length > 1 ? $("sDist").textContent + (c ? ", D+ " + metres(c.plus) + ", D- " + metres(c.moins) : ", calcul…") : points.length ? "Pose le point suivant" : "Pose le point de départ";
  $("sSource").textContent = c ? sourceAltitudes : "–"; $("ligneSource").hidden = !c;
  if (c) $("lecture").textContent = "Glisse sur le profil pour situer un point sur la carte.";
  else if (points.length < 2) $("lecture").textContent = "Appuie sur « Tracer », puis touche la carte pour poser des points.";
  colorerTrace(); if (reel && vueProfil !== "alti") { svg.replaceChildren(); curseurCarte.remove(); dessinerCourbe(reel); } else dessinerProfil(c);
}

