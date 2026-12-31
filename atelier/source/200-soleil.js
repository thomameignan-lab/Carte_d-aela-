/* ======================================================================
   10b. SOLEIL ET OMBRES : où est le soleil à l'heure choisie, et quel relief le cache
   L'ombre est propagée dans le sens de la lumière, case après case : hauteur d'ombre = max(sol, ombre d'avant) - descente du rayon.
   Les reliefs se relaient, du plus large au plus fin : 110 m par point pour les montagnes lointaines (27 km autour), 27 m, puis 7 m de près, et le LiDAR HD
   pour le carré dessiné. Chaque étage reçoit l'ombre de l'étage plus large : une crête à 1 km porte la même ombre à tous les zooms, sans couture entre carrés.
   Deux allures : « vif » pendant qu'on glisse le curseur ou que la journée défile (dessin léger), « net » dès que ça s'arrête.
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
  d = { fini: z <= ZOOM_LIDAR_MINI, vite: large };      // au zoom 12 et au-delà vers le large, un point vaut 27 m ou plus : le LiDAR HD n'apporte rien, et il est lourd
  large.catch(() => demsSoleil.delete(cle));      // relief non reçu : il sera redemandé
  d.fin = d.fini ? large : (async () => {
    let a = null; const plein = () => a && a.every(altitudeOk), mettre = b => { if (!a) a = b && Float32Array.from(b); else if (b) for (let i = 0; i < a.length; i++) if (!altitudeOk(a[i])) a[i] = b[i]; };
    if (mns) mettre(await altitudesIGN(RELIEF_MNS, z, x, y)); if (!plein() && !navigator.onLine) mettre(await altitudesReserve(z, x, y)); if (!plein()) mettre(await altitudesIGN(RELIEF_LIDAR, z, x, y)); if (!plein()) mettre(await altitudesIGN(RELIEF_IGN, z, x, y)); if (!plein()) mettre(await large.catch(() => null));
    if (!a) throw new Error("relief"); d.alt = boucher(a); d.fini = true; return d.alt;
  })(); d.fin.catch(() => demsSoleil.delete(cle));
  demsSoleil.set(cle, d); if (demsSoleil.size > 110) demsSoleil.delete(demsSoleil.keys().next().value); return d;
}
async function mosaique(z, x0, y0, c, quoi, saut = 1, utile) { // c x c morceaux assemblés ; quoi : « vite », « fin » ou « pret » (le meilleur déjà reçu) ; saut 2 : un point sur deux
  const t = 256 / saut, n = t * c, H = new Float32Array(n * n), l = await Promise.all(Array.from({ length: c * c }, (_, i) => { if (utile && !utile(i % c, Math.floor(i / c))) return null; const d = demSoleil(z, x0 + i % c, y0 + Math.floor(i / c)); return (quoi === "pret" ? d.alt || d.vite : d[quoi]).catch?.(() => null) ?? d.alt; }));
  if (l.every(a => !a)) throw new Error("relief"); l.forEach((a, i) => { for (let j = 0; j < t; j++) { const ligne = (Math.floor(i / c) * t + j) * n + (i % c) * t; if (!a) H.fill(-1e6, ligne, ligne + t); else if (saut === 1) H.set(a.subarray(j * 256, j * 256 + 256), ligne); else for (let k = 0; k < t; k++) H[ligne + k] = a[(j * 256 + k) * saut]; } });
  return H;
}
/* Étages d'ombre. Un étage renvoie une fonction : l'altitude jusqu'où monte l'ombre à un endroit du monde (u et v, de 0 à 1). */
const etageDessus = z => z > 14 ? 14 : z > 12 ? 12 : ZOOM_LOIN, etagesOmbre = new Map();
const ombreVers = sol => { const sx = Math.sin(sol.az), sy = -Math.cos(sol.az); return { sx, sy, gx: sx > 0 ? 0 : 1, gy: sy > 0 ? 0 : 1 }; };      // gx, gy : le carré voisin utile est à l'ouest, au nord ?
const centreCarre = (z, x, y) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / 2 ** z))) / RAD, (x + .5) / 2 ** z * 360 - 180];
function liseurOmbre(S, n, x0, y0, c, z) { const e = 2 ** z; return (u, v) => { const a = Math.min(n - 1.001, Math.max(0, (u * e - x0) / c * n - .5)), b = Math.min(n - 1.001, Math.max(0, (v * e - y0) / c * n - .5)), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, k = j * n + i; return (S[k] * (1 - p) + S[k + 1] * p) * (1 - q) + (S[k + n] * (1 - p) + S[k + n + 1] * p) * q; }; }
function ombreEtage(z, x, y, date, cle, quoi) {
  const k = [z, x, y, cle, z > 12 ? quoi : ""].join("/"); if (etagesOmbre.has(k)) return etagesOmbre.get(k);
  const p = (async () => {
    const sol = positionSoleil(date, ...centreCarre(z, x, y)), pas = mailleSoleil(z, y), { gx, gy } = ombreVers(sol); if (z <= ZOOM_LOIN) return liseurOmbre(propagerOmbre(await mosaique(z, x - 1, y - 1, 3, "vite", 1, (i, j) => (i === 1 || i !== (gx ? 2 : 0)) && (j === 1 || j !== (gy ? 2 : 0))), 768, pas, sol), 768, x - 1, y - 1, 3, z);
    const d = z - etageDessus(z), [haut, H] = await Promise.all([ombreEtage(z - d, x >> d, y >> d, date, cle, quoi), mosaique(z, x - gx, y - gy, 2, z > 12 ? quoi : "vite").catch(() => null)]); if (!H) return haut; const e = 2 ** z;
    return liseurOmbre(propagerOmbre(H, 512, pas, sol, (a, b) => haut((x - gx + (a + .5) / 256) / e, (y - gy + (b + .5) / 256) / e)), 512, x - gx, y - gy, 2, z);
  })(); p.catch(() => etagesOmbre.delete(k)); etagesOmbre.set(k, p); if (etagesOmbre.size > 24) etagesOmbre.delete(etagesOmbre.keys().next().value); return p;
}
const toilesSoleil = new Map(); let allureSoleil = "net";
async function carreSoleil(z, x, y, quoi, allure = allureSoleil) {      // image transparente : bleu nuit à l'ombre, léger voile chaud au soleil. 512 points au repos, 128 en mouvement
  const { date, cle } = instantSoleil(), id = [z, x, y, quoi, cle, allure].join("/"); if (toilesSoleil.has(id)) { const k = toilesSoleil.get(id); toilesSoleil.delete(id); toilesSoleil.set(id, k); return k; }
  const sol = positionSoleil(date, ...centreCarre(z, x, y)), vif = allure === "vif", N = vif ? 128 : 256, T = vif ? 128 : 512, M = 2 * N, k = document.createElement("canvas"); k.width = k.height = T; const g = k.getContext("2d");
  if (sol.haut < .5 * RAD) { g.fillStyle = "rgba(20,28,72,.6)"; g.fillRect(0, 0, T, T); return k; }
  const d = z - etageDessus(z), { sx, sy, gx, gy } = ombreVers(sol), pas = mailleSoleil(z, y) * 256 / N, e = 2 ** z, [haut, H] = await Promise.all([d > 0 ? ombreEtage(z - d, x >> d, y >> d, date, cle, quoi) : ombreEtage(ZOOM_LOIN, x >> z - ZOOM_LOIN, y >> z - ZOOM_LOIN, date, cle, quoi), mosaique(z, x - gx, y - gy, 2, quoi, 256 / N)]);      // le carré, plus ses voisins du côté du soleil
  const S = propagerOmbre(H, M, pas, sol, (a, b) => haut((x - gx + (a + .5) / N) / e, (y - gy + (b + .5) / N) / e)), sh = Math.sin(sol.haut), ch = Math.cos(sol.haut), B = N + 2, seuil = pas * Math.min(.25, .45 * Math.tan(sol.haut)), brut = new Float32Array(B * B), eclat = new Float32Array(B * B), ciel = new Float32Array(B * B), pris = v => Math.min(M - 1, Math.max(0, v));
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {          // grandeurs calculées point par point, avec un point de marge
    const a = pris(i - 1 + gx * N), b = pris(j - 1 + gy * N), c = b * M + a, o = a ? 1 : 0, r2 = a < M - 1 ? 1 : 0, h = b ? M : 0, q = b < M - 1 ? M : 0, m = j * B + i, px = (H[c + r2] - H[c - o]) / ((o + r2) * pas), py = (H[c + q] - H[c - h]) / ((h + q) / M * pas), norme = Math.sqrt(1 + px * px + py * py);
    brut[m] = Math.min(1.5, Math.max(-.5, (H[c] - S[c]) / seuil + .5)); eclat[m] = Math.max(0, ((-px * sx - py * sy) * ch + sh) / norme); ciel[m] = Math.max(0, (.75 + (px * sx + py * sy) * .35) / norme);      // à l'ombre, seule la lumière du ciel éclaire : elle vient surtout d'en haut et du côté opposé au soleil
  }
  const doux = new Float32Array(B * B); for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const m = j * B + i, o = i ? 1 : 0, r2 = i < B - 1 ? 1 : 0, h = j ? B : 0, q = j < B - 1 ? B : 0; doux[m] = (4 * brut[m] + 2 * (brut[m - o] + brut[m + r2] + brut[m - h] + brut[m + q]) + brut[m - h - o] + brut[m - h + r2] + brut[m + q - o] + brut[m + q + r2]) / 16; }
  const im = g.createImageData(T, T), p = im.data, ech = N / T;
  for (let j = 0; j < T; j++) { const v = (j + .5) * ech + .5, J = Math.floor(v), dv = v - J; for (let i = 0; i < T; i++) {      // puis lues entre les points : le bord d'une ombre reste une ligne, pas un escalier
    const u = (i + .5) * ech + .5, I = Math.floor(u), du = u - I, m = J * B + I, a = (1 - du) * (1 - dv), b = du * (1 - dv), c = (1 - du) * dv, w4 = du * dv, lire = t => t[m] * a + t[m + 1] * b + t[m + B] * c + t[m + B + 1] * w4;
    const l = Math.min(1, Math.max(0, (lire(doux) - .5) * 1.6 + .5)), clair = l * l * (3 - 2 * l), face = lire(eclat), f = clair * (.35 + .65 * Math.min(1, face / .6)), n = (.76 - .3 * Math.min(1, lire(ciel))) * (1 - f) ** 1.2, w = .15 * clair * Math.min(1, face / .2), q = 4 * (j * T + i);
    p[q] = (20 * n + 255 * w) / (n + w + 1e-6); p[q + 1] = (28 * n + 214 * w) / (n + w + 1e-6); p[q + 2] = (72 * n + 110 * w) / (n + w + 1e-6); p[q + 3] = 255 * (n + w - n * w);
  } }
  g.putImageData(im, 0, 0); if (quoi !== "pret" || vif) toilesSoleil.set(id, k); if (toilesSoleil.size > 40) toilesSoleil.delete(toilesSoleil.keys().next().value); return k;
}
/* Réglage de l'heure : une barre sur la carte, déplacée dans la vue 3D quand elle est ouverte.
   Le point visé est le milieu de la carte, ou l'endroit touché (pointSoleil) ; le toucher de nouveau, ou le faire sortir de l'écran, revient au milieu. */
/* Grand cercle affiché : on fait la moyenne du soleil sur tout ce qu'il entoure (partsIci : part de la zone au soleil, une valeur toutes les 5 minutes).
   Une paroi couvre peu de place vue de dessus : chaque point compte donc pour sa surface réelle, pente comprise. Une face qui tourne le dos au soleil est à l'ombre.
   Cercle caché, ou « Le point » choisi : les heures exactes de l'endroit visé, comme avant. */
const cercleSoleil = () => reglages.cercleSoleil !== false, zoneSoleil = () => cercleSoleil() && reglages.zoneSoleil !== false; let partsIci = null, rayonCercle = 90, tailleCercle = Math.max(20, Math.min(100, +reglages.tailleCercle || 80));      // tailleCercle : en % du plus grand cercle qui tient à l'écran
const POINTS_ZONE = [[0, 0]]; for (const [r, n] of [[.2, 6], [.4, 12], [.6, 18], [.78, 24], [.94, 30]]) for (let i = 0; i < n; i++) POINTS_ZONE.push([r * Math.cos((i + r) / n * 2 * Math.PI), r * Math.sin((i + r) / n * 2 * Math.PI)]);
const partA = m => partsIci ? partsIci.l[Math.max(0, Math.min(partsIci.l.length - 1, Math.round((m - partsIci.debut) / 5)))] : 0;
let jourSoleil = new Date(), minuteSoleil = null, bornesSoleil = [480, 1020], midiSoleil = 750, pointSoleil = null, heuresIci = null;      // heuresIci : [[début, fin], …] au soleil, null pendant le calcul
const barreSoleil = $("barreSoleil"), hm = m => Math.floor(m / 60) + " h " + String(Math.round(m) % 60).padStart(2, "0"), centreSoleil = () => pointSoleil || (carte3D ? carte3D.getCenter() : carte.getCenter());
const dateA = m => new Date(jourSoleil.getFullYear(), jourSoleil.getMonth(), jourSoleil.getDate(), Math.floor(m / 60), Math.round(m % 60));
function instantSoleil() { const date = dateA(minuteSoleil ?? 720); return { date, cle: date / 60000 + (arbresSoleil ? "a" : "") }; }
function bornerSoleil() {                               // lever et coucher du jour, sans tenir compte du relief
  const c = centreSoleil(); let a = null, b = null, plus = -9; for (let m = 0; m < 1440; m += 1) { const h = positionSoleil(dateA(m), c.lat, c.lng).haut; if (h > plus) { plus = h; midiSoleil = m; } if (h > -.833 * RAD) { a ??= m; b = m; } }
  bornesSoleil = a == null ? [0, 1439] : [a, b]; const h = $("heureSoleil"); h.min = Math.ceil(a / 5) * 5; h.max = Math.floor(b / 5) * 5;
  if (minuteSoleil == null) { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); minuteSoleil = m > a && m < b ? Math.round(m / 5) * 5 : 720; }
  minuteSoleil = Math.min(+h.max, Math.max(+h.min, minuteSoleil)); h.value = minuteSoleil;
  const [lever, midi, coucher] = $("reperesSoleil").children, mot = (b, t, m) => b.replaceChildren(el("small", t + " "), hm(m)); mot(lever, "lever", bornesSoleil[0]); mot(midi, "midi", midiSoleil); mot(coucher, "coucher", bornesSoleil[1]);
}
const placeHeure = m => { const h = $("heureSoleil"), t = (m - h.min) / (h.max - h.min); return `calc(17px + ${t.toFixed(4)} * (100% - 34px))`; };      // 17 px : demi-largeur du curseur
function ecrireSoleil() {
  const c = centreSoleil(), s0 = positionSoleil(dateA(minuteSoleil), c.lat, c.lng), roses = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"];
  $("quandSoleil").textContent = hm(minuteSoleil); $("ouSoleil").textContent = roses[Math.round(s0.az / RAD / 45) % 8] + ", " + Math.max(0, Math.round(s0.haut / RAD)) + "°";
  $("jourSoleil").value = [jourSoleil.getFullYear(), String(jourSoleil.getMonth() + 1).padStart(2, "0"), String(jourSoleil.getDate()).padStart(2, "0")].join("-"); ecrireZone(); dessinerArc();
}
// Heures de soleil au point visé : on regarde, toutes les 5 minutes, si le relief dépasse le rayon
let numeroCentre = 0, minuterieCentre;
function calculerCentre() { clearTimeout(minuterieCentre); const n = ++numeroCentre; partsIci = null; if (heuresIci) { heuresIci = null; peindrePiste(); dessinerArc(); } $("centreSoleil").textContent = "soleil ici : calcul…"; minuterieCentre = setTimeout(async () => {
  const c = centreSoleil(), azimut = m => positionSoleil(dateA(m), c.lat, c.lng).az, sansNord = azimut(bornesSoleil[0]) > 95 * RAD && azimut(bornesSoleil[1]) < 265 * RAD; let t = "", l = null;      // P : le relief déjà chargé pour dessiner les ombres ; l'hiver, le soleil ne passe jamais au nord : inutile d'y chercher des montagnes
  try {
    const px = (z) => [(c.lng + 180) / 360 * 2 ** z, (1 - Math.asinh(Math.tan(c.lat * RAD)) / Math.PI) / 2 * 2 ** z], P = (carte3D ? carte3D.getZoom() : carte.getZoom() - 1) >= 14.5 ? 14 : 13, [a, b] = px(P), [u, v] = px(ZOOM_LOIN), zone = zoneSoleil(), rayon = zone ? rayonCercle * 40075016 * Math.cos(c.lat * RAD) / 2 ** (carte3D ? carte3D.getZoom() + 1 : carte.getZoom()) / 256 : 0, X = Math.floor(u) - 1, Y = Math.floor(v) - 1, xa = Math.round(a) - 1, yb = Math.round(b) - 1, [ae, be] = px(16), xe = Math.round(ae) - 1, ye = Math.round(be) - 1, p16 = mailleSoleil(16, be - .5), [F, G, E] = await Promise.all([mosaique(P, xa, yb, 2, "fin"), mosaique(ZOOM_LOIN, X, Y, 3, "vite", 1, sansNord ? (i, j) => j > 0 : null), P === 14 ? mosaique(16, xe, ye, 2, "fin").catch(() => null) : null]); if (n !== numeroCentre) return;
    const lire = (H, m, x, y) => { x = Math.min(m - 1.001, Math.max(0, x - .5)); y = Math.min(m - 1.001, Math.max(0, y - .5)); const i = Math.floor(x), j = Math.floor(y), du = x - i, dv = y - j, k = j * m + i; return (H[k] * (1 - du) + H[k + 1] * du) * (1 - dv) + (H[k + m] * (1 - du) + H[k + m + 1] * du) * dv; };
    const p14 = mailleSoleil(P, b - .5), p10 = mailleSoleil(ZOOM_LOIN, v - .5), creneaux = [], debut = Math.ceil(bornesSoleil[0] / 5) * 5, parts = [];
    let depuis = performance.now(); const pres = (x, y) => x > 1 && y > 1 && x < 511 && y < 511;
    // sol à x, y mètres du point visé : relief à 1,7 m par point tout près (E), puis à 7 ou 13 m (F), puis à 110 m pour les montagnes lointaines (G)
    const sol = (x, y) => { let i = (ae - xe) * 256 + x / p16, j = (be - ye) * 256 + y / p16; if (E && pres(i, j)) return lire(E, 512, i, j); i = (a - xa) * 256 + x / p14; j = (b - yb) * 256 + y / p14; return pres(i, j) ? lire(F, 512, i, j) : lire(G, 768, (u - X) * 256 + x / p10, (v - Y) * 256 + y / p10); };
    const fine = E && rayon < 400, e = fine ? 3 : p14 * 1.2, points = (zone ? POINTS_ZONE : [[0, 0]]).map(([x, y]) => { x *= rayon; y *= rayon; const gx = (sol(x + e, y) - sol(x - e, y)) / (2 * e), gy = (sol(x, y + e) - sol(x, y - e)) / (2 * e); return { x, y, gx, gy, h: sol(x, y) + (fine ? 1 : rayon < 2000 ? 2 : 12), poids: Math.min(8, Math.hypot(gx, gy, 1)) }; }), poidsTotal = points.reduce((s, p) => s + p.poids, 0);
    for (let m = debut; m <= bornesSoleil[1]; m += 5) {
      const q = positionSoleil(dateA(m), c.lat, c.lng), tg = Math.tan(q.haut), sx = Math.sin(q.az), sy = -Math.cos(q.az); let clairs = 0; if (performance.now() - depuis > 14) { await pause(0); if (n !== numeroCentre) return; depuis = performance.now(); }
      if (q.haut > 0) for (const { x: x0, y: y0, h: h0, gx, gy, poids } of points) { let libre = tg - gx * sx - gy * sy > 0;
      for (let d = fine ? 4 : 15; libre && d < 27000 && h0 + d * tg < 4900; d += Math.max(fine ? 2.5 : 10, d * .04)) { if (sol(x0 + sx * d, y0 + sy * d) > h0 + d * tg - d * d / 14.6e6) libre = false; } if (libre) clairs += poids; }
      const part = clairs / poidsTotal; parts.push(part); if (part >= .5) { const f = creneaux[creneaux.length - 1]; f && m - f[1] <= 5 ? f[1] = m : creneaux.push([m, m]); }
    }
    l = creneaux.filter(f => f[1] - f[0] >= 10); if (zone) partsIci = { debut, l: parts, total: parts.reduce((s, p) => s + p * 5, 0) }; else t = l.length ? "soleil ici " + l.map(f => "de " + hm(f[0]) + " à " + hm(f[1])).join(", puis ") : "à l'ombre toute la journée";
  } catch { if (n !== numeroCentre) return; t = "relief indisponible ici"; }
  heuresIci = l; if (partsIci) ecrireZone(); else $("centreSoleil").textContent = t; peindrePiste(); dessinerArc(); }, 400); }
function ecrireZone() { if (partsIci) $("centreSoleil").textContent = Math.round(partA(minuteSoleil) * 100) + " % au soleil\nmoyenne : " + hm(Math.round(partsIci.total / 5) * 5); }
// La piste du curseur montre la journée au point visé : jaune au soleil, bleue à l'ombre
const auSoleilIci = m => !!heuresIci?.some(f => m >= f[0] - 2.5 && m <= f[1] + 2.5);
function peindrePiste() { const h = $("heureSoleil"); if (!heuresIci) return h.style.removeProperty("--pisteSoleil"); if (partsIci) { const m = (a, b, p) => Math.round(a + (b - a) * p), t = partsIci.l.map((p, i) => i % 3 && i < partsIci.l.length - 1 ? "" : `rgb(${m(91, 247, p)},${m(104, 197, p)},${m(144, 69, p)}) ${placeHeure(partsIci.debut + i * 5)}`).filter(Boolean); return h.style.setProperty("--pisteSoleil", `linear-gradient(90deg,${t.join(",")})`); }      // zone : du bleu au jaune selon la part au soleil
  const l = ["#5b6890 0"]; for (const [a, b] of heuresIci) l.push(`#5b6890 ${placeHeure(a)}`, `#f7c545 ${placeHeure(a)}`, `#f7c545 ${placeHeure(b)}`, `#5b6890 ${placeHeure(b)}`); h.style.setProperty("--pisteSoleil", `linear-gradient(90deg,${l.join(",")},#5b6890 100%)`); }

/* Course du soleil autour du point visé, vue de dessus : le bord du cercle est l'horizon, le centre est la verticale. Jaune : le soleil éclaire le point.
   Gris : il est derrière le relief. Le disque est le soleil à l'heure choisie, le trait sa lumière. En 3D, le dessin est couché sur le sol et tourne avec la vue.
   Le bouton rond de la barre cache le grand cercle : il reste le point, la lumière et le soleil. */
function dessinerArc() {
  const m = $("mireSoleil"), complet = cercleSoleil(); if (!document.body.classList.contains("soleil")) return; const c = centreSoleil(), z = $("zoneCarte").getBoundingClientRect(), b = barreSoleil.getBoundingClientRect();
  const aCote = b.width && b.right < z.left + z.width / 2, R = Math.max(26, tailleCercle / 100 * Math.min( (b.height && !aCote ? b.top + $("plusSoleil").offsetHeight - z.top : z.height) - z.height / 2 - 34, z.width / 2 - (aCote ? b.right - z.left + 32 : 46))), ou = (az, haut, r = Math.cos(Math.max(0, haut)) * R) => [Math.sin(az) * r, -Math.cos(az) * r], trait = (rayonCercle = R, l => "M" + l.map(q => q.map(v => v.toFixed(1)).join(" ")).join("L")), pos = t => { const s = positionSoleil(dateA(t), c.lat, c.lng); return ou(s.az, s.haut); };
  const lots = []; for (let t = bornesSoleil[0]; t <= bornesSoleil[1]; t += 5) { const oui = !heuresIci || auSoleilIci(t), q = pos(t), d = lots[lots.length - 1]; if (d && d.oui === oui) d.l.push(q); else { if (d) d.l.push(q); lots.push({ oui, l: [q] }); } }
  const [X, Y] = pos(minuteSoleil), eclaire = !heuresIci || auSoleilIci(minuteSoleil), pasH = bornesSoleil[1] - bornesSoleil[0] > 780 ? 4 : bornesSoleil[1] - bornesSoleil[0] > 600 ? 3 : 2, heures = []; for (let h = Math.ceil(bornesSoleil[0] / 60); h * 60 <= bornesSoleil[1]; h++) { const s = positionSoleil(dateA(h * 60), c.lat, c.lng), [x, y] = ou(s.az, s.haut), [u, v] = ou(s.az, 0, R + 15); heures.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#14202e" stroke="#fff" stroke-width="1.500"/>`); if (h % pasH === 0 && R > 54) heures.push(`<text x="${u.toFixed(1)}" y="${v.toFixed(1)}">${h} h</text>`); }
  const lignes = lots.map(q => `<path d="${trait(q.l)}" stroke="#14202e" stroke-width="9" opacity=".75"/>`).join("") + lots.map(q => `<path d="${trait(q.l)}" stroke="${q.oui ? "#ffc933" : "#8d99b4"}" stroke-width="6"/>`).join("");
  m.innerHTML = `<svg width="${2 * R + 60}" height="${2 * R + 60}" viewBox="${-R - 30} ${-R - 30} ${2 * R + 60} ${2 * R + 60}" fill="none" aria-hidden="true">${complet ? `<circle r="${R}" stroke="#fff" stroke-width="4" opacity=".8" ${zoneSoleil() ? 'fill="#ffd34d" fill-opacity=".14"' : ""}/><circle r="${R}" stroke="#14202e" stroke-width="1.500"/><text y="${-R - 15}">N</text>${lignes}` : ""}<path d="M${X.toFixed(1)} ${Y.toFixed(1)}L0 0" stroke="#fff" stroke-width="6"/><path d="M${X.toFixed(1)} ${Y.toFixed(1)}L0 0" stroke="${eclaire ? "#c98500" : "#55617c"}" stroke-width="3" ${eclaire ? "" : 'stroke-dasharray="5 5"'}/>${complet ? heures.join("") : ""}<circle r="9" stroke="#14202e" stroke-width="5"/><circle r="9" stroke="#fff" stroke-width="2.500"/><circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="11" fill="${eclaire ? "#f2a900" : "#8d99b4"}" stroke="#14202e" stroke-width="5"/><circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="11" fill="${eclaire ? "#f2a900" : "#8d99b4"}" stroke="#fff" stroke-width="2.500"/></svg>`; $("valeurTaille").textContent = largeurCercle(); placerArc();
}
function placerArc() {                                  // suit la carte ; couché sur le sol en 3D
  const m = $("mireSoleil"), z = $("zoneCarte"); if (!document.body.classList.contains("soleil")) return; let x = z.clientWidth / 2, y = z.clientHeight / 2;
  if (pointSoleil) { const p = carte3D ? carte3D.project([pointSoleil.lng, pointSoleil.lat]) : carte.latLngToContainerPoint(pointSoleil); if (p.x < 0 || p.y < 40 || p.x > z.clientWidth || p.y > z.clientHeight - (MOBILE.matches && innerHeight > 500 ? barreSoleil.offsetHeight + 40 : 0)) { if (!carte3D?.isMoving()) return viserSoleil(null); } x = p.x; y = p.y; }
  m.style.left = x + "px"; m.style.top = y + "px"; m.style.transform = carte3D ? `perspective(900px) rotateX(${carte3D.getPitch().toFixed(1)}deg) rotateZ(${(-carte3D.getBearing()).toFixed(1)}deg)` : "";
}
function viserSoleil(pos) { pointSoleil = pos && L.latLng(pos.lat, pos.lng); bornerSoleil(); ecrireSoleil(); calculerCentre(); }
carte.on("click", e => {
  if (!active("soleil") || !e.latlng || enDessin || cadrage || dessinSorties || outilTrace || bande.ouverte) return; const p = pointSoleil && (carte3D ? carte3D.project([pointSoleil.lng, pointSoleil.lat]) : carte.latLngToContainerPoint(pointSoleil)), q = carte3D ? carte3D.project([e.latlng.lng, e.latlng.lat]) : carte.latLngToContainerPoint(e.latlng);
  viserSoleil(p && Math.hypot(p.x - q.x, p.y - q.y) < 26 ? null : e.latlng);
});
carte.on("move", placerArc); carte.on("zoomstart", () => pointSoleil && $("mireSoleil").classList.add("bouge")); carte.on("zoomend moveend", () => { $("mireSoleil").classList.remove("bouge"); placerArc(); });
new ResizeObserver(() => dessinerArc()).observe(barreSoleil);

let soleilEnCours = null, soleilEncore = false, reposSoleil;
function rafraichirSoleil(bouge) {                      // un calcul à la fois, toujours sur la dernière heure ; bouge : dessin léger, puis net une fois le doigt arrêté
  clearTimeout(reposSoleil); allureSoleil = bouge ? "vif" : "net"; if (bouge && !lectureSoleil) reposSoleil = setTimeout(() => rafraichirSoleil(), 350);
  if (soleilEnCours) { soleilEncore = true; return soleilEnCours; }
  return soleilEnCours = (async () => { try { do { soleilEncore = false; if (carte3D) { carte3D.getSource("soleil")?.setTiles(adresseSoleil()); const t = performance.now(); do await pause(60); while (carte3D && active("soleil") && !carte3D.isSourceLoaded("soleil") && performance.now() - t < 1200); } else await cartes.soleil.couche.repeindre(); } while (soleilEncore); } catch { /* la 3D s'est fermée entre-temps */ } finally { soleilEnCours = null; } })();
}
const mettreHeure = m => { minuteSoleil = m; $("heureSoleil").value = m; ecrireSoleil(); };
$("heureSoleil").oninput = () => { arreterSoleil(); minuteSoleil = +$("heureSoleil").value; ecrireSoleil(); rafraichirSoleil(true); };
[...$("reperesSoleil").children].forEach((b, i) => { b.onclick = () => { arreterSoleil(); const h = $("heureSoleil"); mettreHeure(Math.min(+h.max, Math.max(+h.min, Math.round([bornesSoleil[0] + 15, midiSoleil, bornesSoleil[1] - 15][i] / 5) * 5))); rafraichirSoleil(); }; });      // 15 min après le lever et avant le coucher : au ras de l'horizon, tout est à l'ombre
/* Lecture : la journée défile du matin au soir. Chaque image attend la précédente : un téléphone lent en montre moins, il ne prend pas de retard. */
let lectureSoleil = 0;
const ICONES_LECTURE = ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4.500v16H6zM13.500 4H18v16h-4.500z"/></svg>'];
function montrerLecture() { const b = $("bLireSoleil"); b.innerHTML = ICONES_LECTURE[lectureSoleil ? 1 : 0]; b.setAttribute("aria-label", lectureSoleil ? "Arrêter" : "Faire défiler la journée"); }
function arreterSoleil() { if (!lectureSoleil) return; lectureSoleil = 0; montrerLecture(); if (active("soleil")) rafraichirSoleil(); }
async function lireSoleil() {
  if (lectureSoleil) return arreterSoleil(); const n = lectureSoleil = Date.now(), h = $("heureSoleil"); montrerLecture(); if (minuteSoleil >= +h.max - 10) mettreHeure(+h.min);
  while (n === lectureSoleil) { const t = performance.now(); if (document.hidden || !active("soleil") || minuteSoleil >= +h.max) return arreterSoleil(); mettreHeure(Math.min(+h.max, minuteSoleil + 10)); await rafraichirSoleil(true); await pause(Math.max(30, 140 - (performance.now() - t))); }
}
$("bLireSoleil").onclick = lireSoleil; montrerLecture();
// Toucher l'heure ouvre les détails : point ou zone, lever, midi, coucher, jour, arbres
$("bPlusSoleil").onclick = () => { const p = $("plusSoleil"); p.hidden = !p.hidden; $("bPlusSoleil").setAttribute("aria-expanded", !p.hidden); dessinerArc(); };
function montrerZoneSoleil() { $("bCercleSoleil").setAttribute("aria-pressed", cercleSoleil()); $("zoneSoleil").hidden = $("ligneTaille").hidden = !cercleSoleil(); [...$("zoneSoleil").children].forEach((b, i) => b.setAttribute("aria-pressed", !!i === zoneSoleil())); }
$("bCercleSoleil").onclick = () => { garderReglage("cercleSoleil", !cercleSoleil()); montrerZoneSoleil(); calculerCentre(); };
[...$("zoneSoleil").children].forEach((b, i) => { b.onclick = () => { garderReglage("zoneSoleil", !!i); montrerZoneSoleil(); calculerCentre(); }; }); montrerZoneSoleil();
// Taille du cercle : on la règle au doigt, le calcul suit quand on lâche
const largeurCercle = () => { const m = 2 * rayonCercle * 40075016 * Math.cos(centreSoleil().lat * RAD) / 2 ** (carte3D ? carte3D.getZoom() + 1 : carte.getZoom()) / 256; return m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km"; };
$("tailleCercle").value = tailleCercle; $("tailleCercle").oninput = () => { tailleCercle = +$("tailleCercle").value; dessinerArc(); }; $("tailleCercle").onchange = () => { garderReglage("tailleCercle", tailleCercle); calculerCentre(); };
$("tailleCercle").onpointerdown = () => barreSoleil.classList.add("regleTaille"); for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => barreSoleil.classList.remove("regleTaille"));      // pendant le réglage, le reste de la barre s'efface pour laisser voir le cercle
$("jourSoleil").onchange = () => { arreterSoleil(); const v = $("jourSoleil").value.split("-").map(Number); if (v.length !== 3 || !v[0]) return ecrireSoleil(); jourSoleil = new Date(v[0], v[1] - 1, v[2], 12); bornerSoleil(); ecrireSoleil(); calculerCentre(); rafraichirSoleil(); };
$("arbresSoleil").checked = arbresSoleil; $("arbresSoleil").onchange = () => { arbresSoleil = $("arbresSoleil").checked; garderReglage("arbresSoleil", arbresSoleil); rafraichirSoleil(); };
function montrerBarreSoleil(oui) { document.body.classList.toggle("soleil", oui); if (!oui) { arreterSoleil(); pointSoleil = null; return; } bornerSoleil(); ecrireSoleil(); calculerCentre(); }
const adresseSoleil = () => ["soleil://" + instantSoleil().cle + allureSoleil + "/{z}/{x}/{y}"];
const soleil3D = async (z, x, y) => createImageBitmap(await carreSoleil(z, x, y, allureSoleil === "vif" ? "pret" : "fin"));      // en attendant, le morceau plus large reste affiché
function habillerSoleil3D() {                           // ajoute ou retire le soleil dans la vue 3D, sous les traces
  if (!carte3D) return; const oui = active("soleil"), la = carte3D.getLayer("soleil"); $("bSoleil3D").setAttribute("aria-pressed", oui);
  if (oui && !la) { carte3D.addSource("soleil", { type: "raster", tiles: adresseSoleil(), tileSize: 512, minzoom: ZOOM_LOIN, maxzoom: ZOOM_SOLEIL }); carte3D.addLayer({ id: "soleil", type: "raster", source: "soleil", paint: { "raster-fade-duration": 0, "raster-opacity": cartes.soleil.curseur.value / 100 } }, "blancs"); }
  if (!oui && la) { carte3D.removeLayer("soleil"); carte3D.removeSource("soleil"); }
}
let soleilDepuis3D = false;                             // allumé dans la vue 3D : on l'éteint en la quittant
$("bSoleil3D").onclick = () => { activer("soleil", !active("soleil")); soleilDepuis3D = active("soleil"); habillerSoleil3D(); rhabiller3D(); };
$("bFermerSoleil").onclick = () => { if (carte3D) $("bSoleil3D").click(); else activer("soleil", false); };
carte.on("moveend", () => { if (active("soleil") && !carte3D) { ecrireSoleil(); if (!pointSoleil || zoneSoleil()) calculerCentre(); } }); carte.on("dragstart", arreterSoleil);
function suivreSoleil3D(m) { m.on("move", placerArc); m.on("moveend", () => { if (m !== carte3D || !active("soleil")) return; ecrireSoleil(); if (!pointSoleil || zoneSoleil()) calculerCentre(); }); }      // branchée à l'ouverture de la 3D (190)

$("bNord").onclick = () => carte3D && carte3D.easeTo({ bearing: 0, pitch: 55 });
$("bRelief").onclick = () => { relief = relief === 1 ? 1.5 : 1; $("bRelief").textContent = "Relief x" + String(relief).replace(".", ","); if (carte3D) { lacherCamera(); carte3D.setTerrain({ source: "relief", exaggeration: relief }); } };

