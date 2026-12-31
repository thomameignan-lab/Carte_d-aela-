/* ======================================================================
   14e. VISÉE : ZOOMER ET DÉCOUVRIR PLUS DE SOMMETS
   Zoom : boutons + et −, deux doigts, double appui, molette. Une fois zoomé, un doigt déplace la vue sans bouger le téléphone.
   Noms : les grands d'abord, puis d'autres à chaque cran de zoom. Un sommet caché par une crête est dessiné autrement, et l'on sait de combien il est caché.
   Toucher un nom ouvre sa fiche.
   ====================================================================== */

/* ---------- 1. QUELS NOMS, À QUEL ZOOM ----------
   Un cran de zoom = une ligne. jusqua : [importance donnée par l'IGN (1 = majeur, 6 = secondaire), nommé jusqu'à tant de km]. */
const CRANS_ZOOM = [
  { zoom: 1,   jusqua: [[2, 60], [3, 25], [4, 9], [6, 3]] },
  { zoom: 1.5, jusqua: [[2, 60], [3, 40], [4, 18], [6, 7]] },
  { zoom: 2.5, jusqua: [[3, 60], [4, 30], [6, 14]] },
  { zoom: 4,   jusqua: [[4, 60], [6, 25]] },
  { zoom: 7,   jusqua: [[6, 60]] },
  { zoom: 12,  jusqua: [[6, 60]] }];
const NOMS_MINI = 10;                                                // moins de noms que ça sur tout le tour d'horizon : on prend la ligne suivante, pour ne pas laisser un écran vide
// Caché : tolerance (degrés) en dessous de laquelle le sommet compte comme visible ; au-delà de tant de degrés ou de tant de mètres, il est trop loin derrière pour être montré.
// charge : à x1, « Cachés » ne s'allume tout seul que s'il ajoute au plus ce nombre de noms sur tout le tour. cran : à partir de ce cran il s'allume tout seul.
const CACHE = { tolerance: .12, degres: 3, metres: 400, charge: -1, cran: 2 };
const zoomMaxi = v => v?.photo ? 10 : 12, zoomMini = v => v?.fixe && v.photo ? Math.max(1, v.zoomCam || 1) : 1;      // image figée : pas plus large que ce que l'appareil montrait

// Altitude à x, y mètres de l'œil : le relief proche au LiDAR s'il est là, sinon l'anneau de cette distance (lui-même affiné sous les crêtes visées)
function hauteurVue(v, d, x, y) { const p = v.proche; if (p && d < p.max) { const z = hauteurEn(p, x, y); if (z > -500) return z; } return hauteurEn(anneau(v.relief, d), x, y); }
/* Ligne de vue vers un sommet : on avance sur le relief entre l'œil et lui, et on garde la crête la plus haute. x, y : mètres vers l'est et le nord ; z : altitude.
   Rend l'angle du sommet (t) et, s'il est caché, la distance de la crête qui le cache et la hauteur qui manque pour le voir. Rien s'il est trop caché. */
function ligneDeVue(v, x, y, z, zVrai) {
  const d = Math.hypot(x, y), R = Math.PI / 180, angle = (h, q) => Math.atan2(h - courbure(q) - v.oeil, q) / R, t = angle(z, d), vrai = Math.max(t, angle(zVrai, d)), fin = d - Math.max(120, d * .012); let haut = -90, crete = 0;
  for (let q = 40; q < fin; q += Math.max(12, q * .005)) { const a = angle(hauteurVue(v, q, x / d * q, y / d * q), q); if (a > haut) { haut = a; crete = q; if (a > vrai + CACHE.degres) return null; } }
  if (!(haut > vrai + CACHE.tolerance)) return { t, cache: null };
  const metres = d * (Math.tan(haut * R) - Math.tan(vrai * R)); return metres > CACHE.metres ? null : { t, cache: { metres, crete, degres: haut - vrai } };
}
/* Place chaque nom sur le point le plus haut du relief autour de lui, puis regarde s'il est caché.
   Appelée à chaque lot de noms reçu : un sommet déjà calculé avec le même relief n'est pas refait. */
function nommerPanorama() {
  const v = viseur; if (!v?.relief) return; if (v.calculs?.relief !== v.relief) v.calculs = { relief: v.relief, faits: new Map() }; const faits = v.calculs.faits, tous = [];
  for (const p of listeNoms()) {
    const cle = p.lat + "/" + p.lon; let n = faits.get(p);
    if (!n || n.cle !== cle) {
      n = { cle, nom: p.nom, i: p.i, p, km: carte.distance(v.pos, [p.lat, p.lon]) / 1000, vu: false }; faits.set(p, n); n.az = (Math.atan2((p.lon - v.pos.lng) * Math.cos(v.pos.lat * Math.PI / 180), p.lat - v.pos.lat) * 180 / Math.PI + 360) % 360; if (n.km < .15 || n.km > PANO.portee / 1000) continue;
      const X = (p.lon - v.pos.lng) * 111320 * Math.cos((p.lat + v.pos.lat) / 2 * Math.PI / 180), Y = (p.lat - v.pos.lat) * 110574, f = n.km * 1000 / (Math.hypot(X, Y) || 1), b = anneau(v.relief, n.km * 1050), e = b.m * .8; let m = null;
      for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) { const x = X * f + a * e, y = Y * f + c * e, z = hauteurVue(v, n.km * 1050, x, y); if (z > (m?.z ?? -1e9)) m = { x, y, z }; } if (!m) continue;
      // L'altitude de l'IGN, plus juste que notre relief au loin, sert à décider s'il dépasse ; sauf si elle est trop différente pour être le même sommet
      const l = ligneDeVue(v, m.x, m.y, m.z, p.z > m.z && p.z < m.z + 150 ? p.z : m.z); if (l) Object.assign(n, l, { vu: true, zRelief: m.z, az: (Math.atan2(m.x, m.y) * 180 / Math.PI + 360) % 360 });
    }
    n.z = p.z || 0; if (n.vu) tous.push(n);
  }
  v.tousNoms = tous.sort((a, b) => !!a.cache - !!b.cache || a.i - b.i || a.km - b.km);      // les visibles choisissent leur place avant les cachés
  if (v.prof) { const P = v.profil = new Float32Array(v.l); for (let x = 0; x < v.l; x++) { let a = 0, b = v.h; while (a < b) { const m = a + b >> 1; v.prof[m * v.l + x] ? b = m : a = m + 1; } P[x] = PANO.haut - a * PANO.pas; } }      // hauteur de la crête dans chaque direction : petit repère, bouton +, et place des noms cachés
  choisirNoms(v, true); if (v.fiche) { const n = tous.find(n => n.p === v.fiche.p); if (n) ouvrirFicheSommet(v, n); }
}
// Du relief plus fin vient d'arriver vers la direction c : les sommets de ce côté sont reposés dessus, les autres ne bougent pas
function reposerNoms(v, c, demi) {
  (v.aReposer ||= []).push([c, demi]); clearTimeout(v.minuterieReposer); v.minuterieReposer = setTimeout(() => { if (viseur !== v || !v.calculs) return; for (const [p, n] of v.calculs.faits) if (v.aReposer.some(([c, demi]) => Math.abs(ecartAngle(n.az - c)) < demi)) v.calculs.faits.delete(p); v.aReposer = []; nommerPanorama(); }, 250);
}
const creteVers = (v, az) => { const i = ((Math.round(az / PANO.pas) % v.l) + v.l) % v.l, x = v.crete?.[i]; return x > -90 ? x : v.profil[i]; };      // la crête tracée si on l'a, sinon celle du panorama
const nommeA = (n, c) => CRANS_ZOOM[c].jusqua.some(([i, km]) => n.i <= i && n.km <= km);
// Noms à montrer maintenant. Le cran monte dès que le zoom l'atteint et ne redescend qu'un peu plus bas : au bord d'un cran, rien ne clignote.
function choisirNoms(v, force) {
  if (!v?.tousNoms) return; const z = v.zoom || 1; let c = v.cranNoms || 0; while (c < CRANS_ZOOM.length - 1 && z >= CRANS_ZOOM[c + 1].zoom * .98) c++; while (c > 0 && z < CRANS_ZOOM[c].zoom * .92) c--; if (c === v.cranNoms && !force) return; v.cranNoms = c;
  let ligne = c; while (ligne < CRANS_ZOOM.length - 1 && v.tousNoms.filter(n => !n.cache && nommeA(n, ligne)).length < NOMS_MINI) ligne++;
  const l = v.tousNoms.filter(n => nommeA(n, ligne)), choix = reglages.sommetsCaches; v.cachesMontres = typeof choix === "boolean" ? choix : c >= CACHE.cran || l.filter(n => n.cache).length <= CACHE.charge;
  v.noms = v.cachesMontres ? l : l.filter(n => !n.cache); $("bCaches").setAttribute("aria-pressed", v.cachesMontres); tournerViseur();
}
/* Noms de l'IGN autour de soi, par cases de 0,1 degré gardées dans le téléphone. Jusqu'à 15 km : toutes. Plus loin : seulement celles où le relief dépasse les crêtes, ou presque.
   Celles du côté où l'on regarde passent d'abord. */
const CASES_PROCHES = 15, MARGE_CASE = CACHE.metres + 300;           // mètres : un sommet peut dépasser d'environ 300 m les points regardés dans la case
function casesUtiles(v) {
  const p = v.pos, R = Math.PI / 180, km = PANO.portee / 1000, cos = Math.cos(p.lat * R), but = (v.v ? Math.atan2(v.v[0], v.v[1]) : v.depart) / R, table = Array.from({ length: 360 }, (_, a) => {      // pour chaque degré : crête la plus haute avant chaque kilomètre
    const t = new Float32Array(km + 1).fill(-90), sx = Math.sin(a * R), sy = Math.cos(a * R); let haut = -90, k = 1; for (let q = 40; q < km * 1000; q += Math.max(25, q * .015)) { while (k <= km && q > k * 1000) t[k++] = haut; const h = hauteurEn(anneau(v.relief, q), sx * q, sy * q), o = Math.atan2(h - courbure(q) - v.oeil, q) / R; if (o > haut) haut = o; } while (k <= km) t[k++] = haut; return t; });
  const l = []; for (const [i, j] of casesAutour(p.lat, p.lng, km, 1000)) {
    let pres = 1e9, sert = false, ecart = 180; for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10; b++) {
      const x = ((i + a / 10) * PAS_NOMS - p.lng) * 111320 * cos, y = ((j + b / 10) * PAS_NOMS - p.lat) * 110574, d = Math.hypot(x, y), az = (Math.atan2(x, y) / R + 360) % 360; pres = Math.min(pres, d); ecart = Math.min(ecart, Math.abs(ecartAngle(az - but))); if (sert || d < 1000 || d > km * 1000) continue;
      const h = hauteurEn(anneau(v.relief, d), x, y), o = Math.atan2(h + MARGE_CASE - courbure(d) - v.oeil, d) / R, A = Math.floor(az), k = Math.floor(d / 1000); sert = o > Math.min(table[A][k], table[(A + 1) % 360][k]); }
    if (pres < CASES_PROCHES * 1000 || (sert && pres < km * 1000)) l.push({ i, j, rang: (pres / 1000 + 4) * (1 + ecart / 60) }); }
  return l.sort((a, b) => a.rang - b.rang);
}
async function chargerNomsViseur(v) { const l = casesUtiles(v); v.casesNoms = l.length; for (let k = 0; k < l.length; k += 8) { await Promise.allSettled(l.slice(k, k + 8).map(({ i, j }) => chargerCaseNoms(i, j))); if (viseur !== v) return; nommerPanorama(); } }
// Altitudes de l'IGN : demandées seulement pour les noms affichés et leurs voisins, une fois chacun. En attendant, c'est celle de notre relief, écrite avec « ≈ ».
function bientotAltitudesVues(v) {
  if (v.minuterieAltitudes) return; v.minuterieAltitudes = setTimeout(() => {
    v.minuterieAltitudes = 0; if (viseur !== v || !navigator.onLine) return; const vus = v.altitudesDemandees ||= new Set(), sans = n => !n.p.z && !vus.has(n.p); if (!(v.etiquettes || []).some(d => sans(d.n))) return;
    const c = v.regard?.c ?? 0, l = v.noms.filter(sans).sort((a, b) => Math.abs(ecartAngle(a.az - c)) - Math.abs(ecartAngle(b.az - c))).slice(0, 60).map(n => n.p); for (const p of l) vus.add(p); altitudesNoms(l, () => viseur === v && nommerPanorama()); }, 900);
}

/* ---------- 2. DESSIN DES SOMMETS CACHÉS ----------
   Rond vide et trait pointillé jusqu'à l'endroit où ils sont vraiment, derrière la crête ; plaque plus pâle, nom en italique, et le mot « derrière ». */
const altitudeSommet = n => n.z ? n.z.toLocaleString("fr-FR") + " m" : n.zRelief ? "≈ " + (Math.round(n.zRelief / 10) * 10).toLocaleString("fr-FR") + " m" : "";
const distanceSommet = n => (n.km < 10 ? n.km.toFixed(1).replace(".", ",") : Math.round(n.km)) + " km";
const detailNom = n => [n.cache && "derrière", altitudeSommet(n), distanceSommet(n)].filter(Boolean).join(" · ");
/* Vrai si la plaque d'un sommet caché couvrirait la ligne de crête : on lui cherche alors une place plus haut, dans le ciel, ou sous le sommet, sur la pente.
   Pour un sommet visible mais posé devant une crête plus haute, c'est seulement une préférence.
   dx, dy : place de la plaque par rapport au sommet ; L : sa demi-largeur ; k : points d'écran par degré. */
function couvreCrete(v, n, dx, dy, L, k) {
  if (!v?.profil) return false; const bas = n.t + (dy - 6) / k, haut = n.t + (dy + ETIQUETTE.haut + 6) / k, pas = Math.max(PANO.pas, 4 / k); let mini = 90, maxi = -90;
  for (let a = (dx - L - 3) / k; a <= (dx + L + 3) / k; a += pas) { const c = creteVers(v, n.az + a); if (c < mini) mini = c; if (c > maxi) maxi = c; } return maxi > bas && mini < haut;
}
function dessinerTraitCache(g, x, y, X, bas, sombre) {
  const a = sombre ? "#fff" : "#142033", b = sombre ? "rgba(8,16,28,.55)" : "rgba(255,255,255,.8)", H = Math.max(X[0], Math.min(X[1], x)); g.lineCap = "butt";
  for (const [c, l, motif] of [[b, 3.6, []], [a, 1.5, [4, 4]]]) { g.setLineDash(motif); g.strokeStyle = c; g.lineWidth = l; g.beginPath(); bas > y ? (g.moveTo(x, y + 5), g.lineTo(H, bas - ETIQUETTE.haut + 2)) : (g.moveTo(H, bas), g.lineTo(x, y - 5)); g.stroke(); } g.setLineDash([]);
  for (const [c, l] of [[b, 4.5], [a, 1.8]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.stroke(); }
}
function dessinerPlaqueCache(g, n, X, bas, L, sombre) {
  const h = ETIQUETTE.haut - 2, x = X - L, y = bas - h; g.beginPath(); g.roundRect ? g.roundRect(x + .5, y + .5, 2 * L - 1, h - 1, 7) : g.rect(x, y, 2 * L, h); g.fillStyle = sombre ? "rgba(58,70,90,.62)" : "rgba(226,232,240,.9)"; g.fill(); g.setLineDash([4, 3]); g.lineWidth = 1; g.strokeStyle = sombre ? "rgba(255,255,255,.75)" : "rgba(20,32,51,.6)"; g.stroke(); g.setLineDash([]);
  g.textAlign = "center"; g.fillStyle = sombre ? "#e6ecf5" : "#3c4a60"; g.font = "italic " + POLICE_NOM.replace("700", "600"); g.fillText(n.nom, X, y + 15); g.font = "italic " + POLICE_DETAIL; g.fillText(detailNom(n), X, y + 28.5);
}

/* ---------- 3. LA LOUPE : zoom et déplacement ----------
   v.zoom : grossissement. v.loupe : de combien la vue est décalée de la direction du téléphone. Dessin et cartes : en degrés. Appareil photo : en points d'écran à x1.
   Ce décalage ne touche pas au calage de la boussole, et disparaît en revenant à x1. */
const loupeDegres = v => v.photo || !v.loupe ? [0, 0] : [v.loupe.x, v.loupe.y], loupeEcran = v => v.photo && v.loupe ? [v.loupe.x * v.zoom, v.loupe.y * v.zoom] : [0, 0];
function limiterLoupe(v) {                                           // appareil photo : on ne sort pas de l'image. Dessin : on reste dans la hauteur du panorama
  const o = v.loupe, k = $("panorama"); if (!o) return; if (!v.photo) { const a = (v.v?.[2] || 0) + v.dh; o.y = Math.max(PANO.bas - a, Math.min(PANO.haut - 6 - a, o.y)); o.x = ecartAngle(o.x); return; }
  // o.voulu : endroit demandé, gardé en attendant que l'appareil desserre son vrai zoom et montre une image assez large
  if (o.voulu) { o.x = o.voulu.x; o.y = o.voulu.y; } if (v.fixe) { const [mx, my] = bornesFigees(v); o.x = Math.max(-mx, Math.min(mx, o.x)); o.y = Math.max(-my, Math.min(my, o.y)); return; } const part = Math.max(0, 1 / (v.zoomCam || 1) - 1 / v.zoom) / 2, mx = k.clientWidth * part, my = k.clientHeight * part; o.x = Math.max(-mx, Math.min(mx, o.x)); o.y = Math.max(-my, Math.min(my, o.y));
}
// Vrai zoom de l'appareil photo possible sans perdre l'endroit regardé : plus on s'écarte du milieu, moins il peut serrer
const zoomOptiqueMaxi = v => { const o = v.loupe?.voulu || v.loupe, k = $("panorama"); return v.glisseLoupe ? 1 : !o ? 99 : 1 / Math.max(1 / v.zoom + 2 * Math.max(Math.abs(o.x) / k.clientWidth, Math.abs(o.y) / k.clientHeight), .01); };
function montrerZoom(v) {                                            // boutons, noms et image de la caméra suivent le zoom
  const z = v?.zoom || 1, b = $("bZoomViseur"); if (v && z === 1 && !v.fixe) v.loupe = null; if (!v) fermerFicheSommet(); b.hidden = $("repereLoupe").hidden = z < zoomMini(v) * 1.01; $("bZoomPlus").disabled = z >= zoomMaxi(v) * .99; $("bZoomMoins").disabled = z < zoomMini(v) * 1.01;
  if (v) { limiterLoupe(v); choisirNoms(v); } const [x, y] = v ? loupeEcran(v) : [0, 0]; $("camera").style.transform = v?.photo ? "translate(" + x + "px," + y + "px) scale(" + z / (v.zoomCam || 1) + ")" : ""; if (v?.fixe?.image) placerImageFigee(v, x, y);
}
function zoomerVers(v, z, X, Y) {                                    // le point (X, Y) de l'écran reste sous le doigt. Entre x2 et x1, la vue revient en douceur dans la direction du téléphone
  const k = $("panorama"), w = k.clientWidth, h = k.clientHeight, z1 = v.zoom || 1; zoomer(v, z); const z2 = v.zoom; if (z2 === 1) return tournerViseur(); const o = v.loupe ||= { x: 0, y: 0 }, r = 1 / z2 - 1 / z1; delete o.voulu; if (Math.abs(X - w / 2) > 1) o.main = true;
  if (v.photo) { o.x += (X - w / 2) * r; o.y += (Y - h / 2) * r; } else { const e = CHAMP_VISEUR / h; o.x -= (X - w / 2) * r * e; o.y += (Y - h * .45) * r * e; }
  if (z2 < z1 && !v.fixe) { const g = Math.min(1, z2 - 1) / Math.min(1, z1 - 1); o.x *= g; o.y *= g; } montrerZoom(v); tournerViseur();
}
let tourLoupe = 0;
function animerLoupe(v, z, but) {                                    // but : décalage voulu à l'arrivée, sinon on reste au même endroit
  const n = ++tourLoupe, z1 = v.zoom || 1, debut = performance.now(), depart = { ...(v.loupe || { x: 0, y: 0 }) }, k = $("panorama"), pas = () => {
    if (viseur !== v || n !== tourLoupe) return; const q = Math.min(1, (performance.now() - debut) / 240), e = q * (2 - q), zi = q < 1 ? z1 * (z / z1) ** e : z;
    if (but) { v.loupe = { ...but, x: depart.x + (but.x - depart.x) * e, y: depart.y + (but.y - depart.y) * e }; zoomer(v, zi); tournerViseur(); } else zoomerVers(v, zi, k.clientWidth / 2, k.clientHeight * (v.photo ? .5 : .45));
    if (q < 1) requestAnimationFrame(pas); else if (v.photo) finir(); };
  const finir = () => { if (but) v.loupe = { ...but, voulu: { x: but.x, y: but.y } }; zoomOptique(v); }; pas();
}
/* Le téléphone vise souvent plus bas que les sommets : en agrandissant tout droit, on perdrait la crête. Le bouton + la garde donc à l'écran, sauf si l'utilisateur a choisi lui-même l'endroit. */
function garderCrete(v, z2) {
  const s = v.regard, k = $("panorama"), h = k.clientHeight, z1 = v.zoom || 1; if (!s || !v.profil || v.loupe?.main) return null; const o = v.loupe || { x: 0, y: 0 }, C = h * (v.photo ? .5 : .45), e = h / champVu(v); let t = -90; const demi = champVu(v) * k.clientWidth / h / 2 * z1 / z2; for (let a = -demi; a <= demi; a += .5) t = Math.max(t, creteVers(v, s.c + a)); if (t < -80) return null;
  const pente = v.photo ? v.f * (Math.tan((t - s.a0) * Math.PI / 180) - Math.tan((s.a - s.a0) * Math.PI / 180)) : (t - s.a) * e, Y = C - pente * z2 / z1, d = Math.max(h * .32, Math.min(h * .42, Y)) - Y; return { x: o.x, y: o.y + (v.photo ? d / z2 : d / (e * z2 / z1)) };
}
function changerCran(sens) {                                         // boutons + et − : un cran de plus ou de moins
  const v = viseur; if (!v?.pret) return; const z = v.zoom || 1, l = CRANS_ZOOM.map(c => Math.min(c.zoom, zoomMaxi(v))), but = sens > 0 ? l.find(q => q > z * 1.05) : l.reverse().find(q => q < z / 1.05); if (but) animerLoupe(v, but, sens > 0 && garderCrete(v, but));
}
function zoomerSur(v, X, Y) {                                        // double appui : l'endroit touché vient au milieu, agrandi
  const k = $("panorama"), z = v.zoom || 1, o = v.loupe || { x: 0, y: 0 }, e = CHAMP_VISEUR / z / k.clientHeight, but = v.photo ? { x: o.x - (X - k.clientWidth / 2) / z, y: o.y - (Y - k.clientHeight / 2) / z } : { x: o.x + (X - k.clientWidth / 2) * e, y: o.y - (Y - k.clientHeight * .45) * e };
  animerLoupe(v, Math.min(zoomMaxi(v), Math.max(2.5, z * 1.6)), { ...but, main: true });
}
function glisserLoupe(v, dx, dy) {                                   // un doigt, une fois zoomé. Rend faux à x1 : le doigt y corrige la boussole, comme avant
  if (!((v.zoom || 1) > 1) && !v.fixe) return false; tourLoupe++; const o = v.loupe ||= { x: 0, y: 0 }; o.main = true; v.touche = performance.now();
  if (v.photo) { if (!v.glisseLoupe) { v.glisseLoupe = true; zoomOptique(v); } const q = o.voulu ||= { x: o.x, y: o.y }, k = $("panorama"), part = (1 - 1 / v.zoom) / 2, [mx, my] = v.fixe ? bornesFigees(v) : [k.clientWidth * part, k.clientHeight * part], borne = (n, m) => Math.max(-m, Math.min(m, n)); q.x = borne(q.x + dx / (v.zoom || 1), mx); q.y = borne(q.y + dy / (v.zoom || 1), my); } else { const e = champVu(v) / $("panorama").clientHeight; o.x -= dx * e; o.y += dy * e; } montrerZoom(v); tournerViseur(); return true;
}
// Direction regardée avec l'appareil photo quand la vue est décalée : on cherche, en deux pas, celle qui tombe au milieu de l'écran
function capRegarde(v, rep, f) {
  const [x, y] = loupeEcran(v), R = Math.PI / 180; let c = rep.cap, a = v.axes ? Math.asin(Math.max(-1, Math.min(1, axesPour(v)[2] / (Math.hypot(...axesPour(v).slice(0, 3)) || 1)))) / R + v.dh : v.dh; const a0 = a;
  if (x || y) for (let n = 0; n < 3; n++) { const p = rep.projeter(c, a), q = rep.projeter(c + .5, a), s = rep.projeter(c, a + .5); if (!p || !q || !s) break; const A = (q[0] - p[0]) * 2, B = (s[0] - p[0]) * 2, C = (q[1] - p[1]) * 2, D = (s[1] - p[1]) * 2, det = A * D - B * C, u = -x / f - p[0], w = -y / f - p[1]; if (Math.abs(det) < 1e-9) break; c += (u * D - w * B) / det; a += (w * A - u * C) / det; }
  c = (c + 360) % 360; v.regard = { c, a, c0: rep.cap, a0 }; return c;
}
/* Petit repère : la crête sur 90 degrés autour de la direction du téléphone, et un cadre jaune à l'endroit regardé. */
function dessinerRepereLoupe(v, w, h, f) {
  bientotAltitudesVues(v); accorderBoutons(v); if (!v.photo) { const [x, y] = loupeDegres(v); v.regard = { c: v.vue.c, a: v.vue.a, c0: v.vue.c - x, a0: v.vue.a - y }; } if (!((v.zoom || 1) > 1) || !v.profil || !v.regard) return;
  const k = $("repereLoupe"), D = Math.min(2.5, devicePixelRatio || 1), W = 120, H = 50, R = Math.PI / 180, { c, a, c0 } = v.regard, dl = Math.atan(w / 2 / f) / R, dh = Math.atan(h / 2 / f) / R, e = W / 90; if (k.width !== Math.round(W * D) || k.height !== Math.round(H * D)) { k.width = Math.round(W * D); k.height = Math.round(H * D); }
  let m = c0; const d = ecartAngle(c - c0), libre = Math.max(0, 43 - dl); if (Math.abs(d) > libre) m = c - Math.sign(d) * libre; let haut = -90; const P = x => creteVers(v, m - 45 + x / e); for (let x = 0; x <= W; x += 3) haut = Math.max(haut, P(x)); haut = Math.max(haut + 5, a + Math.min(dh, 8) + 1); const Y = t => (haut - t) * e;
  const g = k.getContext("2d"); g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = "#dce8f5"; g.fillRect(0, 0, W, H); const ligne = new Path2D(); for (let x = 0; x <= W; x += 1.5) ligne.lineTo(x, Math.min(H, Y(P(x)))); const sol = new Path2D(ligne); sol.lineTo(W, H); sol.lineTo(0, H); g.fillStyle = "#93a6bf"; g.fill(sol); g.strokeStyle = "#142033"; g.lineWidth = 1.4; g.stroke(ligne);
  g.fillStyle = "#142033"; g.font = "700 10px Inter,Roboto,sans-serif"; g.textAlign = "center"; ["N", "NE", "E", "SE", "S", "SO", "O", "NO"].forEach((t, i) => { const x = W / 2 + ecartAngle(i * 45 - m) * e; if (x > 42 && x < W - 6) g.fillText(t, x, H - 4); });
  const lx = Math.max(8, 2 * dl * e), ly = Math.max(8, 2 * dh * e), x = W / 2 + ecartAngle(c - m) * e - lx / 2, y = Math.max(1.5, Math.min(H - ly - 1.5, Y(a) - ly / 2)); for (const [t, l] of [["#142033", 4], ["#ffd23f", 2]]) { g.strokeStyle = t; g.lineWidth = l; g.strokeRect(x, y, lx, ly); }
  g.font = "700 13px Inter,Roboto,sans-serif"; g.textAlign = "left"; g.fillStyle = "#142033"; g.fillText("×" + v.zoom.toFixed(1).replace(".", ","), 5, H - 5);
}

/* ---------- 4. APPUIS ----------
   Un appui bref sur un nom ouvre sa fiche ; deux appuis ailleurs zooment à cet endroit. Sous 8 points de mouvement, le doigt n'a pas bougé : avec des gants, il tremble toujours un peu. */
const placeDoigt = e => { const q = $("panorama").getBoundingClientRect(); return [e.clientX - q.left, e.clientY - q.top]; };
function appuiDebut(v, e, seul) { tourLoupe++; v.appui = seul ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; }
const appuiSurPlace = (v, e) => { const a = v.appui; if (!a) return false; if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 8) return true; v.appui = null; return false; };
function appuiFin(v, e) {
  if (v.glisseLoupe) { v.glisseLoupe = false; zoomOptique(v); } const a = v.appui; v.appui = null; if (!a || e.type === "pointercancel" || performance.now() - a.t > 500) return; if (boutonsMasques()) return masquerBoutons(false); if (optionsOuvertes()) return ouvrirOptions(false); const [x, y] = placeDoigt(e), avant = v.appuiAvant; v.appuiAvant = null;
  const d = (v.etiquettes || []).filter(d => Math.abs(x - d.X) < Math.max(24, d.L + 4) && Math.abs(y - (d.bas - 17)) < 24).sort((a, b) => Math.hypot(x - a.X, y - a.bas + 17) - Math.hypot(x - b.X, y - b.bas + 17))[0]; if (d) return ouvrirFicheSommet(v, d.n);
  if (avant && performance.now() - avant.t < 400 && Math.hypot(x - avant.x, y - avant.y) < 45) return zoomerSur(v, x, y); v.appuiAvant = { x, y, t: performance.now() }; fermerFicheSommet();
}

/* ---------- 5. FICHE D'UN SOMMET ---------- dans la barre du bas, à la place de ses textes */
function ouvrirFicheSommet(v, n) {
  v.fiche = n; const f = $("ficheSommet"), b = $("barreViseur"), arrondi = m => (m < 100 ? Math.max(5, Math.round(m / 5) * 5) : Math.round(m / 10) * 10) + " m", loin = m => m < 1000 ? arrondi(m) : (m / 1000).toFixed(1).replace(".", ",") + " km", carteDe = el("button", "Voir sur la carte", "fort"), fermer = el("button", "Fermer"), rang = el("div", null, "rang");
  carteDe.onclick = () => voirSommetSurCarte(n); fermer.onclick = fermerFicheSommet; rang.append(fermer, carteDe);
  f.replaceChildren(el("b", n.nom), el("p", [altitudeSommet(n), "à " + distanceSommet(n), "vers " + nomCap(n.az) + " (" + Math.round(n.az) % 360 + "°)"].filter(Boolean).join(" · ")),
    el("p", n.cache ? "Caché " + (n.cache.crete < 300 ? "par le terrain tout près, à " : "derrière une crête à ") + loin(n.cache.crete) + ". Il manque environ " + arrondi(n.cache.metres) + " pour le voir." : "Visible d'ici, d'après le relief.", n.cache ? "etat cache" : "etat"), rang); f.hidden = false; b.classList.add("fiche");
}
function fermerFicheSommet() { if (viseur) viseur.fiche = null; $("ficheSommet").hidden = true; $("barreViseur").classList.remove("fiche"); }
function voirSommetSurCarte(n) {                                     // on quitte la visée, et la carte se centre sur le sommet ; elle ne revient pas toute seule sur la position
  const p = L.latLng(n.p.lat, n.p.lon), infos = [(n.z ? "Sommet : " : "Sommet, d'après le relief : ") + altitudeSommet(n), "À " + distanceSommet(n) + " de toi, vers " + nomCap(n.az)]; quitterViseur(); aPlat(); fermerFeuille(); gps.suivre = false; montrerGps(); carte.setView(p, Math.max(14, carte.getZoom()), { animate: false });
  L.popup({ minWidth: 230, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [70, 84] }).setLatLng(p).setContent(fichePoint(p, n.nom, infos)).openOn(carte);
}
// Les boutons, au bord du pouce, au-dessus de la barre
{ const b = $("barreViseur"), colonne = el("div"), bouton = (id, texte, dit, faire) => { const q = el("button", texte); q.id = id; q.setAttribute("aria-label", dit); q.onclick = faire; return q; }, retour = $("bZoomViseur"), repere = el("canvas"), fiche = el("div"); colonne.id = "colonneZoom"; repere.id = "repereLoupe"; repere.hidden = true; repere.setAttribute("aria-hidden", "true"); fiche.id = "ficheSommet"; fiche.hidden = true;
  retour.setAttribute("aria-label", "Revenir à la vue entière"); retour.replaceChildren(el("b", "Revenir"), el("small", "à ×1")); retour.onclick = () => { if (viseur) animerLoupe(viseur, 1); };
  const caches = bouton("bCaches", "Cachés", "Montrer les sommets cachés derrière une crête", () => { const v = viseur; if (!v) return; garderReglage("sommetsCaches", !v.cachesMontres); choisirNoms(v, true); if (v.cachesMontres) dire(v.noms.some(n => n.cache) ? "Sommets cachés : en italique, trait pointillé." : "Aucun sommet caché tout près d'une crête, à ce zoom."); });
  colonne.append(retour, caches, bouton("bZoomPlus", "+", "Zoomer", () => changerCran(1)), bouton("bZoomMoins", "−", "Dézoomer", () => changerCran(-1))); b.append(fiche, colonne, repere); $("bZoomMoins").disabled = true;
  $("panorama").addEventListener("wheel", e => { if (!viseur?.pret) return; e.preventDefault(); const [x, y] = placeDoigt(e); zoomerVers(viseur, (viseur.zoom || 1) * Math.exp(-e.deltaY * .0015), x, y); clearTimeout(viseur.minuterieMolette); const v = viseur; v.minuterieMolette = setTimeout(() => { if (viseur === v && v.photo) zoomOptique(v); }, 300); }, { passive: false }); }

/* ---------- 6. UN DESSIN PLUS RAPIDE ----------
   Le tour d'horizon fait 6 000 points de large. D'un seul tenant, il obligeait le téléphone à tout ressortir à chaque image, et à en refaire une copie entière dès qu'une tranche changeait.
   Il est donc rangé en dix morceaux côte à côte : on ne touche qu'à un ou deux à la fois. Et quand la vue fine couvre déjà tout l'écran, rien n'est dessiné dessous. */
const LARGEUR_MORCEAU = 600;                                         // un multiple de la largeur des tranches de parTranches (40)
function toileEnMorceaux(width, height) {
  const l = Array.from({ length: Math.ceil(width / LARGEUR_MORCEAU) }, () => { const k = document.createElement("canvas"); k.width = LARGEUR_MORCEAU; k.height = height; return k; }), g = l.map(k => k.getContext("2d"));
  return { width, height, morceaux: l, getContext: () => ({ createImageData: (a, b) => g[0].createImageData(a, b), putImageData: (im, x, y) => { const n = Math.floor(x / LARGEUR_MORCEAU); g[n].putImageData(im, x - n * LARGEUR_MORCEAU, y); } }) };
}
function dessinerFond(v, g, w, h, c, horizon, e, ciel) {              // c : direction ; horizon : sa hauteur à l'écran ; e : points d'écran par degré
  const { pas, bas, haut } = PANO, vues = (v.details || []).map(d => ({ d, x: w / 2 + (ecartAngle(d.c - c) - d.L * d.s / 2) * e, y: horizon - d.el0 * e, lx: d.L * d.s * e, ly: d.H * d.s * e })).filter(o => o.x < w && o.x + o.lx > 0 && o.y < h && o.y + o.ly > 0).sort((a, b) => b.d.s - a.d.s);
  let premier = -1; vues.forEach((o, i) => { if (o.x <= 0 && o.y <= 0 && o.x + o.lx >= w && o.y + o.ly >= h) premier = i; }); g.fillStyle = ciel; g.fillRect(0, 0, w, h);
  if (premier < 0) {
    const L = v.toile.width, M = LARGEUR_MORCEAU, x0 = (c - w / 2 / e) / pas, y = horizon - haut * e, hh = (haut - bas) * e; for (let n = Math.floor(x0 / M); n * M < x0 + w / e / pas; n++) { const X = Math.floor((n * M - x0) * pas * e), X1 = Math.floor(((n + 1) * M - x0) * pas * e), k = v.toile.morceaux[((n % (L / M)) + L / M) % (L / M)], a = Math.max(0, X), b = Math.min(w, X1); if (b > a) g.drawImage(k, (a - X) / (X1 - X) * M, 0, (b - a) / (X1 - X) * M, k.height, a, y, b - a, hh); }
    if (y + hh < h) { g.fillStyle = "#8f9a7c"; g.fillRect(0, y + hh - 1, w, h); }
  }
  for (const { d, x, y, lx, ly } of vues.slice(Math.max(0, premier))) { if (premier < 0 || d !== vues[premier].d) { g.save(); g.beginPath(); g.rect(x, y, lx, ly); g.clip(); g.fillStyle = ciel; g.fillRect(0, 0, w, h); g.restore(); } g.drawImage(d.toile, x, y, lx, ly); }
}
