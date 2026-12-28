/* ======================================================================
   10b. SOLEIL ET OMBRES : où est le soleil à l'heure choisie, et quel relief le cache
   L'ombre est propagée dans le sens de la lumière, case après case : hauteur d'ombre = max(sol, ombre d'avant) - descente du rayon.
   Deux reliefs : un large (110 m par point, 27 km autour) pour les montagnes lointaines, un fin (LiDAR HD) autour de chaque carré.
   ====================================================================== */
const RAD = Math.PI / 180, ZOOM_LOIN = 10, ZOOM_SOLEIL = 17, ZOOM_ARBRES = 15;      // en vue plus large, un arbre est plus petit qu'un point du relief
let arbresSoleil = reglages.arbresSoleil !== false;
function positionSoleil(date, lat, lon) {              // azimut depuis le nord (sens horaire) et hauteur, en radians
  const d = date / 86400000 - 10957.5, M = RAD * (357.5291 + .98560028 * d), l = M + RAD * (1.9148 * Math.sin(M) + .02 * Math.sin(2 * M) + .0003 * Math.sin(3 * M) + 282.9372), e = RAD * 23.4397;
  const dec = Math.asin(Math.sin(l) * Math.sin(e)), asc = Math.atan2(Math.sin(l) * Math.cos(e), Math.cos(l)), H = RAD * (280.16 + 360.9856235 * d + lon) - asc, f = lat * RAD;
  return { az: Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(f) - Math.tan(dec) * Math.cos(f)) + Math.PI, haut: Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)) };
}
function propagerOmbre(H, n, pas, sol, bord) {         // renvoie, pour chaque case, l'altitude jusqu'où monte l'ombre
  const sx = Math.sin(sol.az), sy = -Math.cos(sol.az), enX = Math.abs(sx) >= Math.abs(sy), P = enX ? sx : sy, Q = enX ? sy : sx, k = Q / Math.abs(P), sens = P > 0 ? -1 : 1;
  const chute = pas * Math.hypot(1, k) * Math.tan(sol.haut), S = new Float32Array(n * n), ou = enX ? (a, b) => b * n + a : (a, b) => a * n + b, pasA = enX ? 1 : n, pasB = enX ? n : 1, dehors = (a, b) => bord ? enX ? bord(a, b) : bord(b, a) : -1e6;
  for (let i = 0, a = sens > 0 ? 0 : n - 1; i < n; i++, a += sens) for (let b = 0; b < n; b++) {
    const v = b + k, b0 = Math.floor(v), c = ou(a, b);
    if (!i || b0 < 0 || b0 + 1 >= n) { S[c] = !i || v < 0 || v > n - 1 ? dehors(a, b) : S[c - sens * pasA]; continue; }
    const p = c - sens * pasA + (b0 - b) * pasB, q = p + pasB, m = v - b0; S[c] = Math.max(H[p], S[p]) * (1 - m) + Math.max(H[q], S[q]) * m - chute;
  }
  return S;
}
const mailleSoleil = (z, y) => { const la = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / 2 ** z))); return 40075016 * Math.cos(la) / 2 ** z / 256; };
// Reliefs : « vite » = relief mondial, tout de suite ; « fin » = LiDAR HD ou IGN, dès qu'il arrive
const demsSoleil = new Map();
function demSoleil(z, x, y) {
  const mns = arbresSoleil && z >= ZOOM_ARBRES, cle = [z, x, y, mns ? "mns" : ""].join("/"); let d = demsSoleil.get(cle); if (d) { demsSoleil.delete(cle); demsSoleil.set(cle, d); return d; }
  const boucher = a => { if (a && !a.every(altitudeOk)) { const ok = a.filter(altitudeOk), m = ok.length ? ok.reduce((p, q) => p + q, 0) / ok.length : 0; a = a.map(v => altitudeOk(v) ? v : m); } return a; };
  const large = altitudesMonde(z, x, y).catch(() => altitudesReserve(z, x, y)).then(a => { if (!a) throw new Error("relief"); return boucher(a); });
  d = { fini: z < ZOOM_LIDAR_MINI, vite: large }; large.catch(() => demsSoleil.delete(cle));
  d.fin = d.fini ? large : (async () => {
    let a = null; const plein = () => a && a.every(altitudeOk), mettre = b => { if (!a) a = b && Float32Array.from(b); else if (b) for (let i = 0; i < a.length; i++) if (!altitudeOk(a[i])) a[i] = b[i]; };
    if (mns) mettre(await altitudesIGN(RELIEF_MNS, z, x, y)); if (!plein() && !navigator.onLine) mettre(await altitudesReserve(z, x, y)); if (!plein()) mettre(await altitudesIGN(RELIEF_LIDAR, z, x, y)); if (!plein()) mettre(await altitudesIGN(RELIEF_IGN, z, x, y)); if (!plein()) mettre(await large.catch(() => null));
    if (!a) throw new Error("relief"); d.alt = boucher(a); d.fini = true; return d.alt;
  })(); d.fin.catch(() => demsSoleil.delete(cle));
  demsSoleil.set(cle, d); if (demsSoleil.size > 110) demsSoleil.delete(demsSoleil.keys().next().value); return d;
}
async function mosaique(z, x0, y0, c, quoi) {           // c x c morceaux assemblés
  const n = 256 * c, H = new Float32Array(n * n), l = await Promise.all(Array.from({ length: c * c }, (_, i) => demSoleil(z, x0 + i % c, y0 + Math.floor(i / c))[quoi].catch(() => null)));
  if (l.every(a => !a)) throw new Error("relief"); l.forEach((a, i) => { for (let j = 0; j < 256; j++) { const ligne = (Math.floor(i / c) * 256 + j) * n + (i % c) * 256; a ? H.set(a.subarray(j * 256, j * 256 + 256), ligne) : H.fill(-1e6, ligne, ligne + 256); } });
  return H;
}
const ombresLoin = new Map();
function ombreLoin(x, y, sol, cle) {                    // grand relief autour du morceau de zoom 10 (x, y)
  const k = x + "/" + y + "/" + cle; if (!ombresLoin.has(k)) { const p = mosaique(ZOOM_LOIN, x - 1, y - 1, 3, "vite").then(H => propagerOmbre(H, 768, mailleSoleil(ZOOM_LOIN, y), sol)); p.catch(() => ombresLoin.delete(k)); ombresLoin.set(k, p); if (ombresLoin.size > 12) ombresLoin.delete(ombresLoin.keys().next().value); }
  return ombresLoin.get(k);
}
const toilesSoleil = new Map();
async function carreSoleil(z, x, y, quoi) {             // image transparente de 256 points : bleu nuit à l'ombre, léger voile chaud au soleil
  const { date, cle } = instantSoleil(), id = [z, x, y, quoi, cle].join("/"); if (toilesSoleil.has(id)) return toilesSoleil.get(id);
  const lon = (x + .5) / 2 ** z * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / 2 ** z))) / RAD, sol = positionSoleil(date, lat, lon);
  const k = document.createElement("canvas"); k.width = k.height = 256; const g = k.getContext("2d"), im = g.createImageData(256, 256), p = im.data;
  if (sol.haut < .5 * RAD) { g.fillStyle = "rgba(20,28,72,.6)"; g.fillRect(0, 0, 256, 256); return k; }
  const e = 2 ** (z - ZOOM_LOIN), X = Math.floor(x / e), Y = Math.floor(y / e), S0 = await ombreLoin(X, Y, sol, cle), sx = Math.sin(sol.az), sy = -Math.cos(sol.az), gx = sx > 0 ? 0 : 1, gy = sy > 0 ? 0 : 1;      // le carré, plus ses voisins du côté du soleil
  const H = await mosaique(z, x - gx, y - gy, 2, quoi), pas = mailleSoleil(z, y), S = propagerOmbre(H, 512, pas, sol, (a, b) => {
    const u = Math.min(766, Math.max(0, ((x - gx + (a + .5) / 256) / e - X + 1) * 256 - .5)), v = Math.min(766, Math.max(0, ((y - gy + (b + .5) / 256) / e - Y + 1) * 256 - .5)), i = Math.floor(u), j = Math.floor(v), du = u - i, dv = v - j, c = j * 768 + i;
    return (S0[c] * (1 - du) + S0[c + 1] * du) * (1 - dv) + (S0[c + 768] * (1 - du) + S0[c + 769] * du) * dv; });
  const sh = Math.sin(sol.haut), ch = Math.cos(sol.haut), brut = new Float32Array(258 * 258), pris = v => Math.min(511, Math.max(0, v));
  for (let j = 0; j < 258; j++) for (let i = 0; i < 258; i++) { const c = pris(j - 1 + gy * 256) * 512 + pris(i - 1 + gx * 256); brut[j * 258 + i] = Math.min(1, Math.max(0, (H[c] - S[c]) / (pas * .04) + .5)); }
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const a = i + gx * 256, b = j + gy * 256, c = b * 512 + a, o = a ? 1 : 0, r2 = a < 511 ? 1 : 0, h = b ? 512 : 0, d = b < 511 ? 512 : 0, px = (H[c + r2] - H[c - o]) / ((o + r2) * pas), py = (H[c + d] - H[c - h]) / ((h + d) / 512 * pas), norme = Math.sqrt(1 + px * px + py * py);
    const m = (j + 1) * 258 + i + 1, clair = (4 * brut[m] + 2 * (brut[m - 1] + brut[m + 1] + brut[m - 258] + brut[m + 258]) + brut[m - 259] + brut[m - 257] + brut[m + 257] + brut[m + 259]) / 16;      // bord d'ombre adouci
    const face = Math.max(0, ((-px * sx - py * sy) * ch + sh) / norme), ciel = Math.max(0, (.75 + (px * sx + py * sy) * .35) / norme);      // à l'ombre, seule la lumière du ciel éclaire : elle vient surtout d'en haut et du côté opposé au soleil
    const f = clair * (.35 + .65 * Math.min(1, face / .6)), n = (.76 - .3 * Math.min(1, ciel)) * (1 - f) ** 1.2, w = .15 * clair * Math.min(1, face / .2), t = n + w - n * w, q = 4 * (j * 256 + i);
    p[q] = (20 * n + 255 * w) / (n + w + 1e-6); p[q + 1] = (28 * n + 214 * w) / (n + w + 1e-6); p[q + 2] = (72 * n + 110 * w) / (n + w + 1e-6); p[q + 3] = 255 * t;
  }
  g.putImageData(im, 0, 0); toilesSoleil.set(id, k); if (toilesSoleil.size > 60) toilesSoleil.delete(toilesSoleil.keys().next().value); return k;
}
/* Réglage de l'heure : une barre sur la carte, déplacée dans la vue 3D quand elle est ouverte */
let jourSoleil = new Date(), minuteSoleil = null, bornesSoleil = [480, 1020];
const barreSoleil = $("barreSoleil"), hm = m => Math.floor(m / 60) + " h " + String(Math.round(m) % 60).padStart(2, "0"), centreSoleil = () => carte3D ? carte3D.getCenter() : carte.getCenter();
const dateA = m => new Date(jourSoleil.getFullYear(), jourSoleil.getMonth(), jourSoleil.getDate(), Math.floor(m / 60), Math.round(m % 60));
function instantSoleil() { const date = dateA(minuteSoleil ?? 720); return { date, cle: date / 60000 + (arbresSoleil ? "a" : "") }; }
function bornerSoleil() {                               // lever et coucher du jour, sans tenir compte du relief
  const c = centreSoleil(); let a = null, b = null; for (let m = 0; m < 1440; m += 1) if (positionSoleil(dateA(m), c.lat, c.lng).haut > -.833 * RAD) { a ??= m; b = m; }
  bornesSoleil = a == null ? [0, 1439] : [a, b]; const h = $("heureSoleil"); h.min = Math.ceil(a / 5) * 5; h.max = Math.floor(b / 5) * 5;
  if (minuteSoleil == null) { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); minuteSoleil = m > a && m < b ? Math.round(m / 5) * 5 : 720; }
  minuteSoleil = Math.min(+h.max, Math.max(+h.min, minuteSoleil)); h.value = minuteSoleil;
}
function ecrireSoleil() {
  const c = centreSoleil(), s0 = positionSoleil(dateA(minuteSoleil), c.lat, c.lng), roses = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"];
  $("quandSoleil").textContent = hm(minuteSoleil); $("ouSoleil").textContent = "Soleil à " + Math.max(0, Math.round(s0.haut / RAD)) + "° de haut, " + roses[Math.round(s0.az / RAD / 45) % 8]; $("bornesSoleil").textContent = "Jour : " + hm(bornesSoleil[0]) + " à " + hm(bornesSoleil[1]);
  $("jourSoleil").value = [jourSoleil.getFullYear(), String(jourSoleil.getMonth() + 1).padStart(2, "0"), String(jourSoleil.getDate()).padStart(2, "0")].join("-");
}
// Heures de soleil au centre de l'écran : on regarde, toutes les 10 minutes, si le relief dépasse le rayon
let numeroCentre = 0, minuterieCentre;
function calculerCentre() { clearTimeout(minuterieCentre); const n = ++numeroCentre; minuterieCentre = setTimeout(async () => {
  const c = centreSoleil(); let t = "";
  try {
    const px = (z) => [(c.lng + 180) / 360 * 2 ** z, (1 - Math.asinh(Math.tan(c.lat * RAD)) / Math.PI) / 2 * 2 ** z], [a, b] = px(14), [u, v] = px(ZOOM_LOIN), X = Math.floor(u) - 1, Y = Math.floor(v) - 1, xa = Math.round(a) - 1, yb = Math.round(b) - 1, [F, G] = await Promise.all([mosaique(14, xa, yb, 2, "fin"), mosaique(ZOOM_LOIN, X, Y, 3, "vite")]); if (n !== numeroCentre) return;
    const lire = (H, m, x, y) => { x = Math.min(m - 1.001, Math.max(0, x - .5)); y = Math.min(m - 1.001, Math.max(0, y - .5)); const i = Math.floor(x), j = Math.floor(y), du = x - i, dv = y - j, k = j * m + i; return (H[k] * (1 - du) + H[k + 1] * du) * (1 - dv) + (H[k + m] * (1 - du) + H[k + m + 1] * du) * dv; };
    const p14 = mailleSoleil(14, b - .5), p10 = mailleSoleil(ZOOM_LOIN, v - .5), h0 = lire(F, 512, (a - xa) * 256, (b - yb) * 256) + 2, creneaux = [];
    for (let m = Math.ceil(bornesSoleil[0] / 10) * 10; m <= bornesSoleil[1]; m += 10) {
      const q = positionSoleil(dateA(m), c.lat, c.lng), tg = Math.tan(q.haut), sx = Math.sin(q.az), sy = -Math.cos(q.az); let libre = q.haut > 0;
      for (let d = 15; libre && d < 27000 && h0 + d * tg < 4900; d += Math.max(10, d * .04)) { const x = (a - xa) * 256 + sx * d / p14, y = (b - yb) * 256 + sy * d / p14, sol = x > 1 && y > 1 && x < 511 && y < 511 ? lire(F, 512, x, y) : lire(G, 768, (u - X) * 256 + sx * d / p10, (v - Y) * 256 + sy * d / p10); if (sol > h0 + d * tg - d * d / 14.6e6) libre = false; }
      if (libre) { const f = creneaux[creneaux.length - 1]; f && m - f[1] <= 10 ? f[1] = m : creneaux.push([m, m]); }
    }
    const l = creneaux.filter(f => f[1] - f[0] >= 10); t = l.length ? "Soleil au centre : " + l.map(f => "de " + hm(f[0]) + " à " + hm(f[1])).join(", puis ") + "." : "Au centre : à l'ombre toute la journée.";
  } catch { if (n !== numeroCentre) return; t = "Relief indisponible au centre."; }
  $("centreSoleil").textContent = t; }, 500); }
let soleilEnCours = false, soleilEncore = false;
async function rafraichirSoleil() {                     // pendant qu'on glisse le curseur : un calcul à la fois, toujours sur la dernière heure
  if (soleilEnCours) { soleilEncore = true; return; } soleilEnCours = true;
  try { do { soleilEncore = false; if (carte3D) { carte3D.getSource("soleil")?.setTiles(adresseSoleil()); await pause(250); } else await cartes.soleil.couche.repeindre(); } while (soleilEncore); } finally { soleilEnCours = false; }
}
$("heureSoleil").oninput = () => { minuteSoleil = +$("heureSoleil").value; ecrireSoleil(); rafraichirSoleil(); };
$("jourSoleil").onchange = () => { const v = $("jourSoleil").value.split("-").map(Number); if (v.length !== 3 || !v[0]) return ecrireSoleil(); jourSoleil = new Date(v[0], v[1] - 1, v[2], 12); bornerSoleil(); ecrireSoleil(); calculerCentre(); rafraichirSoleil(); };
$("arbresSoleil").checked = arbresSoleil; $("arbresSoleil").onchange = () => { arbresSoleil = $("arbresSoleil").checked; garderReglage("arbresSoleil", arbresSoleil); calculerCentre(); rafraichirSoleil(); };
function montrerBarreSoleil(oui) { document.body.classList.toggle("soleil", oui); if (oui) { bornerSoleil(); ecrireSoleil(); calculerCentre(); } }
const adresseSoleil = () => ["soleil://" + instantSoleil().cle + "/{z}/{x}/{y}"];
const soleil3D = async (z, x, y) => createImageBitmap(await carreSoleil(z, x, y, "fin"));      // en attendant, le morceau plus large reste affiché
function habillerSoleil3D() {                           // ajoute ou retire le soleil dans la vue 3D, sous les traces
  if (!carte3D) return; const oui = active("soleil"), la = carte3D.getLayer("soleil"); $("bSoleil3D").setAttribute("aria-pressed", oui);
  if (oui && !la) { carte3D.addSource("soleil", { type: "raster", tiles: adresseSoleil(), tileSize: 512, minzoom: ZOOM_LOIN, maxzoom: ZOOM_SOLEIL }); carte3D.addLayer({ id: "soleil", type: "raster", source: "soleil", paint: { "raster-fade-duration": 0, "raster-opacity": cartes.soleil.curseur.value / 100 } }, "blancs"); }
  if (!oui && la) { carte3D.removeLayer("soleil"); carte3D.removeSource("soleil"); }
}
let soleilDepuis3D = false;                             // allumé dans la vue 3D : on l'éteint en la quittant
$("bSoleil3D").onclick = () => { activer("soleil", !active("soleil")); soleilDepuis3D = active("soleil"); habillerSoleil3D(); rhabiller3D(); };
$("bFermerSoleil").onclick = () => { if (carte3D) $("bSoleil3D").click(); else activer("soleil", false); };
carte.on("moveend", () => { if (active("soleil") && !carte3D) { ecrireSoleil(); calculerCentre(); } });

$("bNord").onclick = () => carte3D && carte3D.easeTo({ bearing: 0, pitch: 55 });
$("bRelief").onclick = () => { relief = relief === 1 ? 1.5 : 1; $("bRelief").textContent = "Relief x" + String(relief).replace(".", ","); if (carte3D) { lacherCamera(); carte3D.setTerrain({ source: "relief", exaggeration: relief }); } };

