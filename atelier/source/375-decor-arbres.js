/* ======================================================================
   DÉCOR 3D, PARTIE ARBRES : les vrais arbres, à leur place et à leur hauteur.
   Hauteur de la végétation = dessus mesuré (MNS LiDAR HD) moins sol mesuré (MNT LiDAR HD), toits retirés.
   Deux anneaux :
   - « arbres » : cases de zoom 16 (1,7 m par point), chaque cime est cherchée une par une ;
   - « arbres-loin » : cases de zoom 14 (6,7 m par point), un arbre par point boisé. Là où une case proche est chargée, l'arbre lointain s'efface : jamais deux fois le même arbre.
   Trois dessins : un volume tout près (branches), puis une image de l'arbre toujours tournée vers nous (2 triangles), tirée des mêmes volumes au démarrage.
   L'hiver, feuillus et mélèzes sont nus : tronc, branches et ramure à jour (arbresNu), en volume comme en image. Leurs images sont fondues avec le décor, après tous les arbres pleins : la neige se voit au travers, sans pointillé.
   Chaque case est rangée en 64 carrés : seuls les arbres des carrés visibles sont envoyés, en un seul appel par anneau. Tout le budget va donc à ce qu'on voit.
   Rien ne bouge : pas de vent, aucune image demandée en continu.
   Un arbre tient sur 12 octets : x, y (place dans la case), z (sol, au décimètre), puis hauteur, houppier, espèce, graine, voisinage, rang (ordre d'effacement quand il faut éclaircir).
   ====================================================================== */
const ARBRES = {
  VERSION: 8,                 // à augmenter si le calcul change : les anciens résultats gardés dans le téléphone sont alors ignorés
  RAYON_PRES: 700, RAYON_LOIN: 3500,
  ECO_PRES: 320, ECO_LOIN: 1900,      // les mêmes sur données mobiles : on ne télécharge que les environs
  FIN_PRES: 950,              // au-delà, même une case proche est dessinée par l'anneau lointain
  VOLUME: 180,                // distance (m) jusqu'où un arbre est un vrai volume, si le téléphone suit
  FIN_DETAIL: 90,
  FIN_FEUILLU: 110,           // feuillus et pins : l'image est plus belle que le volume, qui ne sert que tout près            // en deçà, volume détaillé
  BUDGET: 190000,             // triangles accordés à tous les arbres, à pleine qualité ; moins si bâtiments et remontées en prennent beaucoup (decor.resteTriangles)
  BUDGET_MINI: 62000,         // et ce que la forêt garde toujours à petite qualité, même au milieu d'une ville
  BUDGET_VOLUME: 85000,       // dont, au plus, pour les volumes
  MINI: 2.5, MAXI: 52,        // hauteurs crédibles d'un arbre (m)
  LIMITE_BOIS: 2450,          // plus haut, ce qui dépasse du sol est un bloc
  PLUS_PAR_CASE: 26000,       // plafond d'arbres d'une case lointaine
  BLOCS: 8,                   // une case est rangée en 8 x 8 carrés
  TETE: 288,                  // octets d'en-tête d'un résultat
  TRONCS: 350,                // jusqu'à cette distance (m), le tronc d'un arbre nu cache vraiment ce qui est derrière lui
  EPICEA: 0, PIN: 1, MELEZE: 2, FEUILLU: 3,
  fonds: new Map(), sols: new Map(),
};

/* ---------- 1. OUTILS ---------- */
// Laisse respirer le téléphone : rend la main toutes les 8 ms
function arbresSouffle(c) { let t = performance.now(); return async () => { if (performance.now() - t < 8) return; await new Promise(r => setTimeout(r, 0)); await decor.calme(); if (c?.etat === "jetee") throw new Error("arrêt"); t = performance.now(); }; }
// Hasard attaché à un lieu : le même point donne toujours le même nombre, de 0 à 1
function arbresHasard(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 16, 2246822519); return ((h ^ h >>> 15) >>> 0) / 4294967296; }
// Garde les résultats comprimés (3 à 5 fois plus petits) si le téléphone sait le faire
async function arbresGarder(cle, tampon) { let v = { brut: tampon }; if (typeof CompressionStream !== "undefined") try { v = { plie: await new Response(new Blob([tampon]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer() }; } catch {} return gardeDecor.ecrire(cle, v); }
async function arbresRelire(cle) { const v = await gardeDecor.lire(cle); if (!v) return null; if (v.brut) return v.brut; try { return await new Response(new Blob([v.plie]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer(); } catch { return null; } }
// Une seule demande pour plusieurs cases voisines : la réponse est partagée, les plus anciennes sont oubliées
function arbresPartage(boite, cle, max, f) { let p = boite.get(cle); if (p) { boite.delete(cle); boite.set(cle, p); return p; } p = f(); boite.set(cle, p); p.then(v => { if (!v) boite.delete(cle); }, () => boite.delete(cle)); if (boite.size > max) boite.delete(boite.keys().next().value); return p; }
// Altitude au point (i, j) d'une grille, prolongée tout droit au-delà des bords (sinon un faux talus apparaît entre deux cases)
function arbresSol(a, i, j) { const x = Math.min(254, Math.max(0, Math.floor(i))), y = Math.min(254, Math.max(0, Math.floor(j))), s = i - x, t = j - y, k = y * 256 + x; return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + 256] * (1 - s) + a[k + 257] * s) * t; }
// Remplit un polygone (trous compris) dans une grille n x n
function arbresRemplir(geometrie, [o, s, e, n], cote, mettre) {
  if (!geometrie) return; const l = geometrie.type === "MultiPolygon" ? geometrie.coordinates : geometrie.type === "Polygon" ? [geometrie.coordinates] : [], kx = cote / (e - o), ky = cote / (n - s);
  for (const p of l) { const lignes = new Map(); for (const a of p) for (let i = 1; i < a.length; i++) { const x1 = (a[i - 1][0] - o) * kx, y1 = (n - a[i - 1][1]) * ky, x2 = (a[i][0] - o) * kx, y2 = (n - a[i][1]) * ky; if (y1 === y2) continue;
      const j0 = Math.max(0, Math.ceil(Math.min(y1, y2) - .5)), j1 = Math.min(cote, Math.ceil(Math.max(y1, y2) - .5)); for (let j = j0; j < j1; j++) { const x = x1 + (j + .5 - y1) / (y2 - y1) * (x2 - x1); let q = lignes.get(j); if (!q) lignes.set(j, q = []); q.push(x); } }
    for (const [j, q] of lignes) { q.sort((a, b) => a - b); for (let i = 0; i + 1 < q.length; i += 2) { const f = Math.min(cote, Math.ceil(q[i + 1] - .5)); for (let x = Math.max(0, Math.ceil(q[i] - .5)); x < f; x++) mettre(j * cote + x); } } }
}

/* ---------- 2. FOND : peuplements et toits, demandés par grands carrés, partagés par toutes les cases et gardés ----------
   Un polygone de forêt pèse lourd (jusqu'à 1 Mo) et revient entier dans chaque demande qui le touche : une seule demande par carré de 7 km (zoom 12). Bâtiments : 3,5 km (zoom 13). */
// Objets bruts de l'IGN d'une grande case ; la réponse reste 60 s en mémoire. Les autres parties peuvent s'en servir : decor.objetsLarges("BDTOPO_V3:batiment", 13, x, y).
decor.objetsLarges = (couche, z, x, y) => {
  const boite = decor.larges ||= new Map(), cle = [couche, z, x, y].join("/"); let p = boite.get(cle); if (p) return p;
  const demander = () => { const a = new AbortController(), m = setTimeout(() => a.abort(), 30000); return wfsDecor(couche, bornesCase(z, x, y), a.signal).finally(() => clearTimeout(m)); };
  p = demander().catch(async e => { if (!navigator.onLine || e.name === "AbortError") throw e; await pause(1500); return demander(); });      // le serveur a parfois un raté passager
  boite.set(cle, p); const oublier = () => { if (boite.get(cle) === p) boite.delete(cle); }; p.then(() => setTimeout(oublier, 60000), oublier); return p;
};
// Peuplement : 1 feuillus, 2 épicéa ou sapin, 3 pins, 4 mélèze, 5 mélange de feuillus surtout, 6 mélange de conifères surtout, 7 lande, 8 bois sans précision ; + 16 si la forêt est ouverte
function arbresPeuplement(q) {
  const c = q.code_tfv || "", t = ((q.essence || "") + " " + (q.tfv || "") + " " + (q.nature || "")).toLowerCase(), ouvert = /^FO/.test(c) || /ouverte/.test(t) ? 16 : 0;
  if (/^LA/.test(c) || /lande/.test(t)) return /^LA6/.test(c) || /herbac/.test(t) ? 0 : 7;
  if (/vigne|canne|bananeraie/.test(t)) return 0;
  if (/^F[FO]31/.test(c)) return 5 + ouvert; if (/^F[FO]32/.test(c)) return 6 + ouvert; if (/^F[FO]3|mixte/.test(c + t)) return 6 + ouvert;
  if (/^F[FO]2|conif/.test(c + t)) return (/m[ée]l[èe]ze/.test(t) ? 4 : /\bpins?\b/.test(t) && !/sapin|autre que pin/.test(t) ? 3 : 2) + ouvert;
  if (/^F[FOP]1?|feuillu|peupleraie|haie|verger/.test(c + t) && !/^F[FO]0/.test(c)) return 1 + ouvert;
  return 8 + ouvert;
}
// Une grille gardée (comprimée) dans le téléphone ; null si le serveur n'a pas répondu
function arbresGrille(genre, z, x, y, octets, remplir) {
  const cle = "arbres-" + genre + "-" + ARBRES.VERSION + "-" + x + "-" + y;
  return arbresPartage(ARBRES.fonds, cle, 12, async () => { const garde = await arbresRelire(cle); if (garde) return new Uint8Array(garde); const t = new Uint8Array(octets); try { if (!await remplir(t, bornesCase(z, x, y))) return null; } catch { return null; } arbresGarder(cle, t.buffer); return t; });
}
const arbresBois = (x, y) => arbresGrille("bois", 12, x, y, 262144, async (t, b) => {       // 512 x 512 carrés de 13,5 m
  let l = await decor.objetsLarges("LANDCOVER.FORESTINVENTORY.V2:formation_vegetale", 12, x, y).catch(() => null); if (!l?.length) l = await decor.objetsLarges("BDTOPO_V3:zone_de_vegetation", 12, x, y);
  const souffle = arbresSouffle(); for (const f of l) { const v = arbresPeuplement(f.properties || {}); if (v) arbresRemplir(f.geometry, b, 512, k => { t[k] = v; }); await souffle(); } return true; });
const arbresToits = (x, y) => arbresGrille("toits", 13, x, y, 524288, async (t, b) => {     // 2048 x 2048 carrés de 1,7 m, un bit chacun ; toits élargis d'un carré tout autour
  const l = await decor.objetsLarges("BDTOPO_V3:batiment", 13, x, y), souffle = arbresSouffle(); for (const f of l) { arbresRemplir(f.geometry, b, 2048, k => { const X = k & 2047, Y = k >> 11; for (let j = Math.max(0, Y - 1); j <= Math.min(2047, Y + 1); j++) for (let i = Math.max(0, X - 1); i <= Math.min(2047, X + 1); i++) { const q = j * 2048 + i; t[q >> 3] |= 1 << (q & 7); } }); await souffle(); } return true; });
// X, Y : case de zoom 14
async function arbresFond(X, Y) { const [bois, toits] = await Promise.all([arbresBois(X >> 2, Y >> 2), arbresToits(X >> 1, Y >> 1)]); return { bois: bois || new Uint8Array(262144), toits: toits || new Uint8Array(524288), sur: !!(bois && toits) }; }
// x, y : points de zoom 16 (1,7 m) comptés depuis le bord de la carte du monde
const arbresToit = (f, x, y) => { const k = (y & 2047) * 2048 + (x & 2047); return f.toits[k >> 3] >> (k & 7) & 1; }, arbresPeuple = (f, x, y) => f.bois[(y >> 3 & 511) * 512 + (x >> 3 & 511)];

// Espèce : l'inventaire forestier d'abord, sinon l'altitude, la silhouette mesurée et un hasard répétable. « tache » varie lentement : les mélanges se font par bouquets.
function arbresEspece(peuplement, alt, elance, h, tache) {
  const { EPICEA, PIN, MELEZE, FEUILLU } = ARBRES, m = tache * .45 + h * .55, haut = alt > 1850 ? (tache > .72 ? PIN : tache < .2 ? MELEZE : EPICEA) : EPICEA;
  switch (peuplement & 15) {
    case 1: return h < .03 ? EPICEA : FEUILLU; case 2: return h < .02 && alt < 1400 ? FEUILLU : alt > 2050 && h > .8 ? PIN : EPICEA; case 3: return PIN; case 4: return h < .08 ? EPICEA : MELEZE;
    case 5: return m < .34 ? EPICEA : FEUILLU; case 6: return m < .68 ? haut : FEUILLU;
  }
  const p = Math.min(.985, Math.max(.08, (alt - 750) / 900) + (elance < .27 ? .2 : elance > .5 && alt < 1400 ? -.2 : 0)); return m < p ? haut : FEUILLU;
}

/* ---------- 3. RÉSULTAT COMPACT ---------- */
// Les arbres sont mélangés au hasard dans chaque bloc : n'en dessiner que les premiers éclaircit la forêt partout pareil.
class ArbresListe {
  constructor(max) { this.n = 0; this.max = max; this.f = new Float32Array(max * 5); this.o = new Uint8Array(max * 4); }
  // u, v : place dans la case (0 à 1, v vers le sud) ; z : sol ; h : hauteur ; d : houppier
  poser(u, v, z, h, d, espece, graine, voisins) { if (this.n >= this.max) return; const k = this.n * 5, q = this.n++ * 4; this.f[k] = u; this.f[k + 1] = v; this.f[k + 2] = z; this.f[k + 3] = h; this.f[k + 4] = d; this.o[q] = espece; this.o[q + 1] = graine * 255; this.o[q + 2] = voisins * 15; this.o[q + 2] *= 17; }
  // Forme de garde : une colonne par grandeur, écarts d'un arbre au suivant ; environ 6 octets par arbre une fois comprimé
  plier() { const { n, f, o } = this, t = new Uint8Array(4 + n * 10); new Uint32Array(t.buffer, 0, 1)[0] = n; let ax = 0, ay = 0, az = 0; for (let i = 0; i < n; i++) { const k = i * 5, x = f[k] * 4095 | 0, y = f[k + 1] * 4095 | 0, z = Math.round(f[k + 2] * 10), c = [x - ax, y - ay, z - az]; ax = x; ay = y; az = z; for (let q = 0; q < 3; q++) { t[4 + q * 2 * n + i] = c[q] & 255; t[4 + (q * 2 + 1) * n + i] = c[q] >> 8 & 255; } t[4 + 6 * n + i] = f[k + 3] * 4; t[4 + 7 * n + i] = f[k + 4] * 10; t[4 + 8 * n + i] = o[i * 4]; t[4 + 9 * n + i] = o[i * 4 + 2]; } return t.buffer; }
  static deplier(b) { const n = new Uint32Array(b, 0, 1)[0], t = new Uint8Array(b, 4), l = new ArbresListe(n), a = [0, 0, 0]; for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) a[q] += (t[q * 2 * n + i] | t[(q * 2 + 1) * n + i] << 8) << 16 >> 16; l.poser((a[0] + .5) / 4096, (a[1] + .5) / 4096, a[2] / 10, (t[6 * n + i] + .1) / 4, (t[7 * n + i] + .1) / 10, t[8 * n + i], arbresHasard(a[0], a[1], 4), t[9 * n + i] / 255 + .001); } return l; }
  ranger(blocs, germe) {
    const { n, f, o } = this, tirer = decor.hasard(germe), ordre = new Uint32Array(n), nb = blocs * blocs, compte = new Array(nb).fill(0); let zMin = 1e9, zMax = -1e9;
    for (let i = 0; i < n; i++) { ordre[i] = i; const z = f[i * 5 + 2]; if (z < zMin) zMin = z; if (z > zMax) zMax = z; } for (let i = n - 1; i > 0; i--) { const j = tirer() * (i + 1) | 0, t = ordre[i]; ordre[i] = ordre[j]; ordre[j] = t; }
    if (!n) zMin = zMax = 0; const bloc = i => Math.min(blocs - 1, f[i * 5 + 1] * blocs | 0) * blocs + Math.min(blocs - 1, f[i * 5] * blocs | 0); for (let i = 0; i < n; i++) compte[bloc(i)]++; const place = []; compte.reduce((a, c, i) => (place[i] = a, a + c), 0);
    const T = ARBRES.TETE, tampon = new ArrayBuffer(T + n * 12), tete = new Float32Array(tampon, 0, T / 4), c16 = new Uint16Array(tampon, T), c8 = new Uint8Array(tampon, T); tete[0] = n; tete[1] = zMin; tete[2] = zMax; tete[3] = blocs; compte.forEach((c, i) => { tete[4 + i] = c; });
    for (let r = 0; r < n; r++) { const i = ordre[r], p = place[bloc(i)]++, k = i * 5, q = i * 4; c16[p * 6] = f[k] * 65535; c16[p * 6 + 1] = f[k + 1] * 65535; c16[p * 6 + 2] = (f[k + 2] - zMin) * 10; const b = p * 12 + 6; c8[b] = Math.min(255, f[k + 3] * 4); c8[b + 1] = Math.min(255, f[k + 4] * 10); c8[b + 2] = o[q]; c8[b + 3] = o[q + 1]; c8[b + 4] = o[q + 2]; }
    let d = 0; for (const c of compte) { for (let i = 0; i < c; i++) c8[(d + i) * 12 + 11] = (i + .5) / c * 255; d += c; }      // rang dans son carré, de 0 à 1
    return tampon;
  }
}

/* ---------- 4. CIMES : une case proche ---------- */
async function arbresCimes(c, fond, sol, dessus) {
  const souffle = arbresSouffle(c), N = 256, pas = c.cote / N, H = new Float32Array(65536), trou = new Uint8Array(65536), ox = (c.x & 1) * 128 - .5, oy = (c.y & 1) * 128 - .5, bx = c.x * 256, by = c.y * 256, S = (i, j) => arbresSol(sol, ox + (i + .5) / 2, oy + (j + .5) / 2);
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const k = j * N + i, d = dessus ? dessus[k] : -9999; if (!altitudeOk(d)) { trou[k] = 1; continue; } const h = d - S(i, j); H[k] = h > ARBRES.MAXI || h < 0 || arbresToit(fond, bx + i, by + j) ? 0 : h; } await souffle(); }
  // câbles et lignes : très hauts, mais presque rien autour
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i, h = H[k]; if (h < 6) continue; let v = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && H[k + b * N + a] > h * .25) v++; if (v <= 3) H[k] = 0; }
  await souffle();
  // adoucissement léger : une branche ne fait pas une cime
  const A = new Float32Array(65536); for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const k = j * N + i, g = i ? -1 : 0, d = i < N - 1 ? 1 : 0, u = j ? -N : 0, b = j < N - 1 ? N : 0; A[k] = H[k] * .4 + (H[k + g] + H[k + d] + H[k + u] + H[k + b]) * .11 + (H[k + u + g] + H[k + u + d] + H[k + b + g] + H[k + b + d]) * .04; } await souffle(); }
  const liste = new ArbresListe(9000), couvert = new Uint8Array(65536), X0 = c.x * 256, Y0 = c.y * 256, peuple = (i, j) => arbresPeuple(fond, bx + i, by + j);
  const voisins = (i, j, h) => { let v = 0; for (let q = 0; q < 8; q++) { const a = Math.round(i + Math.cos(q * .785) * 4.5), b = Math.round(j + Math.sin(q * .785) * 4.5); v += a < 0 || b < 0 || a > 255 || b > 255 ? .5 : Math.min(1, H[b * N + a] / h); } return v / 8; };
  const planter = (i, j, h, r, force) => {
    const p = peuple(i, j), z = S(i, j), gx = S(i + 1.5, j) - S(i - 1.5, j), gy = S(i, j + 1.5) - S(i, j - 1.5), pente = Math.hypot(gx, gy) / (3 * pas); if (z > ARBRES.LIMITE_BOIS || z > 2200 && !p || pente > 2.2) return;
    // bord de paroi : le « dessus » n'est que le haut de la falaise, vu depuis son pied. Un vrai arbre dépasse nettement le terrain voisin.
    if (pente > .8 || h > 30) { let haut = z, raide = 0; for (let q = 0; q < 16; q++) { const l = q < 8 ? 2.4 : 4.8, v = S(i + Math.cos(q * .785) * l, j + Math.sin(q * .785) * l); if (v > haut) haut = v; raide = Math.max(raide, Math.abs(v - z) / l / pas); } if (raide > 1.9 && haut > z + h * .5 || h > 42 && raide > 1.4 || h < 7 && raide > 1.7 && !(p & 15)) return; }
    const x = X0 + i, y = Y0 + j, tache = arbresHasard(x >> 4, y >> 4, 7) * .6 + arbresHasard(x >> 5, y >> 5, 8) * .4, e = force ?? arbresEspece(p, z, 2 * r / h, arbresHasard(x, y, 1), tache), feuillu = e === ARBRES.FEUILLU;
    const d = Math.min(h * (feuillu ? .85 : .46), Math.max(h * (feuillu ? .42 : .2), 2 * r * (feuillu ? 1.05 : 1.35))) * (.86 + .3 * arbresHasard(x, y, 6)), jx = arbresHasard(x, y, 2) - .5, jy = arbresHasard(x, y, 3) - .5;
    liste.poser((i + .5 + jx * .6) / N, (j + .5 + jy * .6) / N, z - .35 - Math.min(1.5, pente * d * .15), h, d, e, arbresHasard(x, y, 4), voisins(i, j, h));
    const R = Math.max(1, r * .95 / pas), m = Math.ceil(R); for (let b = Math.max(0, j - m); b <= Math.min(255, j + m); b++) for (let a = Math.max(0, i - m); a <= Math.min(255, i + m); a++) if ((a - i) ** 2 + (b - j) ** 2 <= R * R) couvert[b * N + a] = 1;
  };
  for (let j = 1; j < N - 1; j++) { for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, a = A[k]; if (H[k] < ARBRES.MINI || a < 1.4) continue; const p = peuple(i, j) & 15, large = p === 1 || p === 5 ? 1.35 : 1, F = (1.6 + .07 * H[k]) * large / pas, m = Math.floor(F); let cime = true;
      for (let y = -m; y <= m && cime; y++) for (let x = -m; x <= m; x++) { if (!x && !y || x * x + y * y > F * F) continue; const I = i + x, J = j + y; if (I < 0 || J < 0 || I > 255 || J > 255) continue; const v = A[J * N + I]; if (v > a || v === a && (y < 0 || !y && x < 0)) { cime = false; break; } }
      if (!cime) continue; let h = H[k]; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) h = Math.max(h, H[k + y * N + x]);
      // un toit oublié par la carte, une dalle : trop plat pour un arbre
      if (h < 15 && i > 1 && j > 1 && i < 254 && j < 254) { let s = 0; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) s += Math.abs(H[k + y * N + x] + H[k - y * N - x] - 2 * H[k]); if (s / 24 < .3) continue; }
      // houppier : on s'éloigne de la cime jusqu'à ce que ça tombe, ou que ça remonte sur le voisin
      let r = 0; for (let q = 0; q < 8; q++) { const dx = Math.cos(q * .785), dy = Math.sin(q * .785); let avant = a, l = 1; for (; l < 6; l++) { const I = Math.round(i + dx * l), J = Math.round(j + dy * l); if (I < 0 || J < 0 || I > 255 || J > 255) break; const v = A[J * N + I]; if (v < a * .4 || v > avant + .4) break; avant = v; } r += l - .4; }
      planter(i, j, h, r / 8 * pas * 1.08);
    } await souffle(); }
  // grands houppiers étalés : le couvert encore vide reçoit les arbres qui manquent
  for (let j = 1; j < N - 1; j++) { for (let i = 1; i < N - 1; i++) { const k = j * N + i; if (couvert[k] || H[k] < 5 || arbresHasard(X0 + i, Y0 + j, 5) > .3) continue; planter(i, j, H[k], 1.5 + .05 * H[k]); } await souffle(); }
  // pas de LiDAR HD ici : des arbres plausibles, dans les bois de la carte forestière
  for (let j = 1; j < N - 1; j += 4) { for (let i = 1; i < N - 1; i += 4) { const a = i + (arbresHasard(X0 + i, Y0 + j, 10) * 3.9 | 0), b = j + (arbresHasard(X0 + i, Y0 + j, 11) * 3.9 | 0), k = Math.min(254, b) * N + Math.min(254, a); if (!trou[k] || arbresToit(fond, bx + a, by + b)) continue; const f = arbresSansLidar(peuple(i, j), S(i, j), X0 + i, Y0 + j); if (f) planter(Math.min(254, a), Math.min(254, b), f, f * .15 + .6); } await souffle(); }
  return liste.plier();
}
// Hauteur plausible là où rien n'est mesuré ; 0 = pas d'arbre
function arbresSansLidar(p, z, x, y) { const s = p & 15; if (!s || z > 2300) return 0; const h = arbresHasard(x, y, 12), dense = s === 7 ? .06 : p & 16 ? .35 : .88; if (h > dense) return 0; const t = arbresHasard(x >> 5, y >> 5, 13); return (s === 7 ? 3 : 11 + 9 * t + 7 * arbresHasard(x, y, 14)) * Math.min(1, Math.max(.35, (2350 - z) / 700)); }

/* ---------- 5. UNE CASE LOINTAINE : un arbre par point boisé ---------- */
// D'abord les mesures, en une forme légère qui sera gardée : une hauteur sur 8 bits par point, et le sol un point sur deux. Les arbres en sont retirés à chaque ouverture, toujours les mêmes.
async function arbresMesures(c, fond, sol, dessus) {
  // Hauteurs lues un cran moins fin (zoom 13, 13 m par point) : quatre fois moins à télécharger ; sol et dessus au même pas, sinon la pente fausserait la hauteur. Un hasard répétable rend à chaque arbre sa taille propre.
  const [fin, dx, dy] = [dessus?.sol, (c.x & 1) * 128, (c.y & 1) * 128], lue = (i, j) => { const q = (dy + (j >> 1)) * 256 + dx + (i >> 1), d = dessus.haut[q], z = fin[q]; return altitudeOk(d) && altitudeOk(z) ? (d - z) * (.86 + .28 * arbresHasard(c.x * 256 + i, c.y * 256 + j, 21)) : NaN; };
  const souffle = arbresSouffle(c), N = 256, b = new ArrayBuffer(65536 + 32768 + 8), H = new Uint8Array(b, 0, 65536), Z = new Int16Array(b, 65536, 16384), base = new Float32Array(b, 98304, 1), GX = c.x * 1024, GY = c.y * 1024; base[0] = Math.round(sol[32896]);
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const k = j * N + i; let h = dessus ? lue(i, j) : NaN; if (h !== h) h = arbresSansLidar(arbresPeuple(fond, GX + i * 4 + 2, GY + j * 4 + 2), sol[k], c.x * 256 + i, c.y * 256 + j); else { if (h > ARBRES.MAXI || h < ARBRES.MINI || arbresToit(fond, GX + i * 4 + 1, GY + j * 4 + 1) || arbresToit(fond, GX + i * 4 + 2, GY + j * 4 + 2)) h = 0; } if (!h) continue;
      const z = sol[k], p = arbresPeuple(fond, GX + i * 4 + 2, GY + j * 4 + 2); if (z > ARBRES.LIMITE_BOIS || z > 2200 && !p) continue; const l = Math.max(0, i - 1), r = Math.min(255, i + 1), u = Math.max(0, j - 1), q = Math.min(255, j + 1); if (Math.hypot((sol[j * N + r] - sol[j * N + l]) / (r - l), (sol[q * N + i] - sol[u * N + i]) / (q - u)) / 6.76 > 2.2) continue;
      const monte = Math.max(sol[u * N + i], sol[q * N + i], sol[j * N + l], sol[j * N + r]) - z; if (monte > 12 && monte > h * .7) continue; H[k] = h * 4; } await souffle(); }
  let avant = 0; for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const k = j * 512 + i * 2, z = Math.round(((sol[k] + sol[k + 1] + sol[k + 256] + sol[k + 257]) / 4 - base[0]) * 5); Z[j * 128 + i] = z - avant; avant = z; } return b;
}
async function arbresLointains(c, fond, mesures) {
  const souffle = arbresSouffle(c), N = 256, H8 = new Uint8Array(mesures, 0, 65536), D = new Int16Array(mesures, 65536, 16384), base = new Float32Array(mesures, 98304, 1)[0], Z = new Float32Array(16384), H = Float32Array.from(H8, v => v / 4), GX = c.x * 1024, GY = c.y * 1024; let boises = 0, z0 = 0; for (let i = 0; i < 16384; i++) { z0 += D[i]; Z[i] = base + z0 / 5; } for (const v of H8) if (v) boises++;
  const sol = (i, j) => { const x = Math.min(126, Math.max(0, Math.floor(i))), y = Math.min(126, Math.max(0, Math.floor(j))), s = i - x, t = j - y, k = y * 128 + x; return (Z[k] * (1 - s) + Z[k + 1] * s) * (1 - t) + (Z[k + 128] * (1 - s) + Z[k + 129] * s) * t; };
  const garder = Math.min(1, ARBRES.PLUS_PAR_CASE / Math.max(1, boises)), liste = new ArbresListe(Math.min(65536, boises + 1)), elargir = 1 / Math.sqrt(garder);
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const k = j * N + i, x = c.x * 256 + i, y = c.y * 256 + j; let h = H[k]; if (!h || arbresHasard(x, y, 20) > garder) continue; let v = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const I = i + a, J = j + b; if (!a && !b || I < 0 || J < 0 || I > 255 || J > 255) continue; n++; v += H[J * N + I]; } v /= n || 1;
      const jx = arbresHasard(x, y, 2) - .5, jy = arbresHasard(x, y, 3) - .5, p = arbresPeuple(fond, GX + i * 4 + 2, GY + j * 4 + 2), z = sol((i + jx * .8 - .5) / 2, (j + jy * .8 - .5) / 2);
      // le point mesuré tombe rarement sur la cime : la hauteur de l'arbre est relevée vers celle de ses voisins
      h = Math.min(ARBRES.MAXI, Math.max(h * 1.06, v * .95)); const tache = arbresHasard(x >> 2, y >> 2, 7) * .6 + arbresHasard(x >> 3, y >> 3, 8) * .4, e = arbresEspece(p, z, .35, arbresHasard(x, y, 1), tache), feuillu = e === ARBRES.FEUILLU;
      liste.poser(Math.min(.9999, Math.max(0, (i + .5 + jx * .8) / N)), Math.min(.9999, Math.max(0, (j + .5 + jy * .8) / N)), z - 1.2, h, Math.min(20, (feuillu ? Math.min(h, Math.max(h * .5, 7)) : Math.min(h * .5, Math.max(h * .3, 5.2))) * Math.min(1.5, elargir)), e, arbresHasard(x, y, 4), Math.min(1, v / h)); } await souffle(); }
  return liste.ranger(ARBRES.BLOCS, c.x * 31 + c.y);
}
// Charge une case, proche ou lointaine. Le sol des cases proches vient du zoom 15 (3,4 m par point) : une demande pour quatre cases.
async function arbresCharger(c, loin) {
  const cle = "arbres-" + ARBRES.VERSION + "-" + c.z + "-" + c.x + "-" + c.y, e = c.z - 14, zs = loin ? 14 : 15, xs = c.x >> c.z - zs, ys = c.y >> c.z - zs; let garde = await arbresRelire(cle); if (garde && !loin) return ArbresListe.deplier(garde).ranger(ARBRES.BLOCS, c.x * 31 + c.y);
  const fond = await arbresFond(c.x >> e, c.y >> e); if (garde) return arbresLointains(c, fond, garde);
  // bloc de 4 : les cases voisines partent en une demande, et le relief brut n'est pas gardé dans le téléphone (131 Ko par case), seulement les arbres
  const mns = (z, x, y, bloc) => altitudesIGN(RELIEF_MNS, z, x, y, bloc).catch(() => null), large = async () => { const [haut, bas] = await Promise.all([mns(13, c.x >> 1, c.y >> 1, 2), sol13()]); return haut && bas ? { haut, sol: bas } : null; }, sol13 = () => arbresPartage(ARBRES.sols, "13/" + (c.x >> 1) + "/" + (c.y >> 1), 6, () => solDecor(13, c.x >> 1, c.y >> 1));
  const [sol, dessus] = await Promise.all([loin ? sol13().then(a => a && agrandirAltitudes(a, 1, c.x, c.y)) : arbresPartage(ARBRES.sols, zs + "/" + xs + "/" + ys, 6, () => solDecor(zs, xs, ys)), loin ? large() : mns(c.z, c.x, c.y, 4)]);
  if (c.etat === "jetee" || !sol) return null; garde = await (loin ? arbresMesures : arbresCimes)(c, fond, sol, dessus);
  if (dessus && fond.sur) arbresGarder(cle, garde);                        // gardé seulement si toutes les sources ont répondu
  return loin ? arbresLointains(c, fond, garde) : ArbresListe.deplier(garde).ranger(ARBRES.BLOCS, c.x * 31 + c.y);
}

/* ---------- 6. FEUILLAGES : petites images grises dessinées au démarrage (rameaux, touffes, brindilles). La couleur vient ensuite, selon l'espèce et la saison. ---------- */
function arbresFeuillages() {
  const k = document.createElement("canvas"); k.width = 512; k.height = 256; const g = k.getContext("2d"), al = decor.hasard(11), gris = (a, b) => { const v = a + (b - a) * al() | 0; return "rgb(" + v + "," + v + "," + v + ")"; }; g.lineCap = "round";
  const dans = (n, f) => { g.save(); g.translate(n % 4 * 128, (n >> 2) * 128); g.beginPath(); g.rect(1, 1, 126, 126); g.clip(); f(); g.restore(); }, trait = (x, y, X, Y, l) => { g.lineWidth = l; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); };
  // rameau vu de dessus, attaché en bas : un axe, des rameaux de côté, des aiguilles
  const rameau = (serre, long, clair) => () => { for (let p = 0; p < 2; p++) for (let i = 0; i < serre; i++) { const s = (i + al() * .7) / serre, y = 124 - s * 112, L = long * Math.pow(1 - s, .55) * (.72 + .36 * al()) * (s < .12 ? .6 : 1) + 5; for (const c of [-1, 1]) { const X = 64 + c * L, Y = y - L * (.38 + .25 * al()); g.strokeStyle = gris(p ? clair - 45 : 95, p ? 255 : clair - 20); trait(64, y, X, Y, p ? 2.2 : 5); for (let q = .15; q < 1; q += .11) { const x = 64 + (X - 64) * q, yy = y + (Y - y) * q, l = 4 + 5 * (1 - q); g.strokeStyle = gris(p ? clair - 50 : 90, p ? 255 : clair); trait(x, yy, x + c * l * .5, yy - l, 1.7); trait(x, yy, x + c * l * .9, yy + l * .45, 1.7); } } } };
  dans(0, rameau(15, 50, 190)); dans(5, rameau(9, 40, 200));
  const feuilles = (n, t, creux) => () => { for (let i = 0; i < n; i++) { const a = al() * 6.283, bord = 50 + 9 * Math.sin(a * 3 + n) + 6 * Math.sin(a * 5), r = Math.sqrt(al()) * bord, v = i / n; g.fillStyle = gris(85 + 90 * v, 150 + 105 * v); g.beginPath(); g.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, t * (.7 + .6 * al()), t * creux, al() * 3.14, 0, 6.283); g.fill(); } };
  dans(1, feuilles(620, 3.6, .62)); dans(6, feuilles(430, 4.2, .55));
  dans(2, () => { for (let i = 0; i < 85; i++) { const a = al() * 6.283, r = Math.sqrt(al()) * 44, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, v = i / 85; for (let q = 0; q < 17; q++) { const b = al() * 6.283, l = 8 + 7 * al(); g.strokeStyle = gris(80 + 80 * v, 140 + 115 * v); trait(x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, 1.6); } } });
  // ramure d'hiver : un rameau attaché en bas, des brins de côté de plus en plus courts, beaucoup de vide entre eux
  const ramure = (paires, long, monte) => () => { const brin = (x, y, a, l, e, n) => { let X = x, Y = y; const pas = 5; for (let i = 0; i < pas; i++) { a += (al() - .5) * .22; const x1 = X + Math.sin(a) * l / pas, y1 = Y - Math.cos(a) * l / pas; g.strokeStyle = gris(165, 235); trait(X, Y, x1, y1, Math.max(1.3, e * (1 - i / pas * .5))); X = x1; Y = y1; if (n && i) brin(X, Y, a + (i % 2 ? 1 : -1) * (.6 + .3 * al()), l * (.5 - .06 * i), e * .6, n - 1); } };
    brin(64, 126, 0, 116, 3.4, 0); for (let i = 0; i < paires; i++) { const t = (i + .6) / paires; brin(64 + (al() - .5) * 3, 122 - 100 * t, (i % 2 ? 1 : -1) * (monte + .3 * al()), long * (1 - .62 * t) * (.8 + .4 * al()), 2.4, 1); } };
  dans(3, ramure(7, 56, .62)); dans(7, ramure(9, 48, .85));
  dans(4, () => { g.fillStyle = "#b0b0b0"; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 160; i++) { g.strokeStyle = gris(110, 235); const x = al() * 128, y = al() * 128; trait(x, y, x + al() * 4 - 2, y + 10 + 22 * al(), 2.5); } });
  return k;
}

/* ---------- 7. MODÈLES : hauteur 1, houppier de largeur 1. « riche » : 0 volume simple, 1 volume détaillé, 2 modèle fourni qui sert à tirer les images. ---------- */
// 9 nombres par sommet : place, normale (direction générale du feuillage, pour un éclairage doux), image, ton (clair au bout, sombre au coeur)
class ArbresModele {
  constructor(germe) { this.v = []; this.al = decor.hasard(germe); }
  carre(n, coins, normales, tons) { const x = n % 4 * .25, y = (n >> 2) * .5, m = .008, U = [x + m, x + .25 - m, x + .25 - m, x + m], V = [y + .5 - 2 * m, y + .5 - 2 * m, y + 2 * m, y + 2 * m]; for (const i of [0, 1, 2, 0, 2, 3]) this.v.push(...coins[i], ...normales[i], U[i], V[i], tons[i]); }
  // tronc ou branche : prisme effilé
  bois(a, b, ra, rb, cotes, ton, aplat = 1) { const p = (c, r, q) => { const t = q / cotes * 6.283; return [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r, c[2] + (aplat - 1) * Math.sin(t) * r]; }, n = q => { const t = q / cotes * 6.283; return [Math.cos(t), Math.sin(t), .1]; }; for (let q = 0; q < cotes; q++) this.carre(4, [p(a, ra, q), p(a, ra, q + 1), p(b, rb, q + 1), p(b, rb, q)], [n(q), n(q + 1), n(q + 1), n(q)], [ton, ton, ton, ton]); }
  // coeur sombre du houppier : empêche de voir le ciel au travers
  coeur(profil, cotes, ton) { for (let i = 1; i < profil.length; i++) for (let q = 0; q < cotes; q++) { const f = (k, w) => { const t = w / cotes * 6.283 + i % 2 * 0; return [Math.cos(t) * profil[k][0], Math.sin(t) * profil[k][0], profil[k][1]]; }, n = w => { const t = w / cotes * 6.283; return [Math.cos(t) * .85, Math.sin(t) * .85, .5]; }; this.carre(4, [f(i - 1, q), f(i - 1, q + 1), f(i, q + 1), f(i, q)], [n(q), n(q + 1), n(q + 1), n(q)], [ton, ton, ton, ton]); } }
}
// Épicéa, sapin, mélèze : étages de branches qui tombent, du tronc vers le bout
// forme : [bas du houppier, pointe (petit = colonne, grand = cône), part de branches cassées, penchant]
function arbresConifere(germe, riche, meleze, forme = [.05, .88, .07, 0]) {
  const m = new ArbresModele(germe), al = m.al, asp = meleze ? .36 : .3, etages = [9, 15, 25][riche] - (meleze ? 1 : 0), par = [5, 6, 8][riche], bas = meleze ? .13 : forme[0], image = meleze ? 5 : 0, profil = t => .5 * Math.pow(1 - t, meleze ? .8 : forme[1]) * (.8 + .2 * Math.min(1, t * 7)) + .018;
  m.bois([0, 0, -.06], [0, 0, .5], .055, .028, riche ? 6 : 4, .4); m.bois([0, 0, .5], [0, 0, .985], .028, .004, 3, .4); m.coeur([[profil(0) * .3, bas + .04], [profil(.45) * .32, .47], [.008, .93]], riche ? 6 : 4, meleze ? .34 : .3);
  let tour = al() * 6; for (let e = 0; e < etages; e++) { const t = Math.pow((e + .15) / etages, .92), z0 = bas + (1 - bas) * t; tour += 2.4;
    for (let b = 0; b < par; b++) {
      const R0 = profil(t) * (.78 + .36 * al()) * (al() < forme[2] ? .5 : 1), a = tour + (b + (al() - .5) * .6) / par * 6.283, c = Math.cos(a), s = Math.sin(a), R = R0 * (1 + forme[3] * c), z = z0 + (al() - .5) * .8 / etages, tombe = (meleze ? .22 : .5 + .25 * (1 - t)) * (.8 + .4 * al()), l = Math.max(.02, R * (6.283 / par) * (meleze ? .44 : .62)) * (.85 + .3 * al()), ton = .8 + .2 * t + (al() - .5) * .24;
      const pt = (r, u, creux) => [c * r - s * u, s * r + c * u, z - (r * tombe - r * r * tombe * .45 / R) * asp - creux * asp], nn = (u, h) => { const x = c * .62 - s * u, y = s * .62 + c * u, q = Math.hypot(x, y, h); return [x / q, y / q, h / q]; }, A = nn(-.35, .62), B = nn(.35, .62), O = nn(0, .8), T0 = .34 * ton, T1 = ton, creux = l * .42;
      // rameaux qui pendent sous la branche : c'est eux qu'on voit de côté
      { const chute = (1 - bas) / etages * (1.25 + .5 * al()), N = [c * .84, s * .84, .42], g = l * (meleze ? .8 : 1.05), ra = R * .5, rb = R * (.74 + .16 * al()), za = z - ra * tombe * asp * .8, f = (r, u, h) => [c * r - s * u, s * r + c * u, h]; m.carre(image, [f(ra, -g, za), f(ra, g, za), f(rb, g * .85, za - chute), f(rb, -g * .85, za - chute)], [N, N, N, N], [.5 * ton, .5 * ton, .85 * ton, .85 * ton]); }
      if (riche === 0) m.carre(image, [pt(0, -l, 0), pt(0, l, 0), pt(R, l, .02), pt(R, -l, .02)], [A, B, B, A], [T0, T0, T1, T1]);
      else { const M = R * .55, d = (n, r0, r1, t0, t1, v0, v1) => { const deb = m.v.length; m.carre(image, [pt(r0, -l, creux), pt(r0, 0, 0), pt(r1, 0, 0), pt(r1, -l, creux)], [A, O, O, A], [t0, t0, t1, t1]); m.carre(image, [pt(r0, 0, 0), pt(r0, l, creux), pt(r1, l, creux), pt(r1, 0, 0)], [O, B, B, O], [t0, t0, t1, t1]); const x0 = image % 4 * .25, y0 = (image >> 2) * .5; for (let i = deb; i < m.v.length; i += 9) { const moitie = i - deb >= 54 ? .5 : 0; m.v[i + 6] = x0 + ((m.v[i + 6] - x0) * .5 + moitie * .25); const w = 1 - (m.v[i + 7] - y0) / .5; m.v[i + 7] = y0 + .5 * (1 - (v0 + (v1 - v0) * w)); } }; d(0, 0, M, T0, (T0 + T1) * .5, .02, .55); d(0, M, R, (T0 + T1) * .5, T1, .55, .98); }
    } }
  for (const a of [0, 1.57]) { const c = Math.cos(a) * .035, s = Math.sin(a) * .035, n = [0, -.5, .85]; m.carre(image, [[-c, -s, .93], [c, s, .93], [c * .3, s * .3, 1.0], [-c * .3, -s * .3, 1.0]], [n, n, n, n], [.8, .8, 1, 1]); }
  return m.v;
}
// Feuillu et pin : un houppier fait de grosses bosses, couvertes de touffes
function arbresHouppier(germe, riche, pin) {
  const m = new ArbresModele(germe), al = m.al, asp = pin ? .45 : .62, base = pin ? .36 : .16, milieu = (1 + base) / 2, haut = (1 - base) / 2, bosses = [[0, 0, milieu + haut * .42, pin ? .34 : .27, .55]], nb = pin ? 7 : 9;
  for (let i = 0; i < nb; i++) { const a = i * 2.4 + al() * .8, t = (i + .5) / nb, z = base + (1 - base) * (.2 + .58 * t), r = Math.sqrt(Math.max(.05, 1 - ((z - milieu) / haut) ** 2)) * (pin ? .27 : .25), R = (pin ? .2 : .2) * (.7 + .65 * al()); bosses.push([Math.cos(a) * r, Math.sin(a) * r, z, R, R / asp / haut * .85 * asp]); }
  m.bois([0, 0, -.06], [0, 0, pin ? .62 : .42], pin ? .036 : .045, pin ? .02 : .026, riche ? 6 : 4, .55); for (let i = 1; i < (riche ? 7 : 4); i++) { const b = bosses[i]; m.bois([0, 0, base + .02 + (b[2] - base) * .35], [b[0] * .8, b[1] * .8, b[2]], .017, .006, 3, .42); }
  const total = [190, 470, 1400][riche], taille = [.115, .08, .062][riche] * (pin ? 1.05 : 1); m.coeur([[.05, base + .2 * haut], [.22, milieu - haut * .3], [.23, milieu + haut * .1], [.03, milieu + haut * .5]], riche ? 7 : 5, .36);
  for (let i = 0; i < total; i++) { const b = bosses[i % bosses.length], c = al() * 2 - .75, k = Math.min(1, c), z = Math.max(-.75, k), q = Math.sqrt(1 - Math.min(1, z * z)), a = al() * 6.283, d = [Math.cos(a) * q, Math.sin(a) * q, z], rz = b[3] * .62 / asp * .8, f = .82 + .25 * al(), p = [b[0] + d[0] * b[3] * f, b[1] + d[1] * b[3] * f, Math.min(.985, b[2] + d[2] * rz * f)];
    const R = Math.hypot(p[0], p[1]); if (R > .5) { p[0] *= .5 / R; p[1] *= .5 / R; } const g = [p[0] * 1.6, p[1] * 1.6, (p[2] - milieu + .08) / haut * .9]; let n = [d[0] * .6 + g[0] * .6, d[1] * .6 + g[1] * .6, d[2] * .6 + g[2] * .6 + .12]; const L = Math.hypot(...n) || 1; n = n.map(x => x / L);
    // touffe presque couchée sur la bosse, penchée au hasard
    let w = [d[0] + (al() - .5) * .9, d[1] + (al() - .5) * .9, d[2] + (al() - .5) * .9 + .25]; const W = Math.hypot(...w) || 1; w = w.map(x => x / W); let U = Math.abs(w[2]) > .95 ? [1, 0, 0] : [-w[1], w[0], 0]; const l = Math.hypot(...U); U = U.map(x => x / l); const V = [w[1] * U[2] - w[2] * U[1], w[2] * U[0] - w[0] * U[2], w[0] * U[1] - w[1] * U[0]], r = taille * (.75 + .5 * al()), t = al() * 6.283, co = Math.cos(t) * r, si = Math.sin(t) * r, coin = (x, y) => [p[0] + (U[0] * x + V[0] * y), p[1] + (U[1] * x + V[1] * y), p[2] + (U[2] * x + V[2] * y) * asp];
    const dehors = Math.min(1, Math.hypot(p[0] / .5, p[1] / .5, (p[2] - milieu) / haut)), ton = Math.min(1, (.34 + .42 * dehors) * (.72 + .28 * (p[2] - base) / (1 - base)) + .16 * (d[2] * .5 + .5) + (al() - .5) * [.12, .12, .3][riche]);
    m.carre(pin ? 2 : i % 3 ? 1 : 6, [coin(-co + si, -si - co), coin(co + si, si - co), coin(co - si, si + co), coin(-co - si, -si + co)], [n, n, n, n], [ton, ton, ton, ton]); }
  return m.v;
}
// Arbre sans feuilles : un tronc, des branches maîtresses qui montent en se courbant, des branches secondaires, puis la ramure (petites images à jour).
// Calculé en vraies proportions (1 = la hauteur de l'arbre), ramené à la fin au houppier de largeur 1. De la neige seulement sur le dessus des grosses branches peu inclinées.
function arbresNu(germe, riche, meleze) {
  const m = new ArbresModele(germe), al = m.al, asp = meleze ? .36 : .62, unir = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], plus = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const placer = p => { const x = p[0] / asp, y = p[1] / asp, r = Math.max(1, Math.hypot(x, y) / .5); return [x / r, y / r, Math.min(1, p[2])]; }, cote = d => Math.abs(d[2]) > .97 ? [1, 0, 0] : unir([-d[1], d[0], 0]);
  // un tronçon de bois : prisme effilé
  const troncon = (a, b, ra, rb, n, ton, neige) => {
    const d = unir(plus(b, a, -1)), U = cote(d), V = croix(d, U), tour = q => { const t = q / n * 6.283 + .5; return plus([U[0] * Math.cos(t), U[1] * Math.cos(t), U[2] * Math.cos(t)], V, Math.sin(t)); };
    for (let q = 0; q < n; q++) { const p = tour(q), s = tour(q + 1); m.carre(4, [placer(plus(a, p, ra)), placer(plus(a, s, ra)), placer(plus(b, s, rb)), placer(plus(b, p, rb))], [p, s, s, p], [ton, ton, ton, ton]); }
    if (neige && d[2] < .8) { const W = V[2] < 0 ? V.map(x => -x) : V, f = (p, r, c) => placer(plus(plus(p, W, r * 1.2), U, c * r * 1.1)); m.carre(4, [f(a, ra, -1), f(a, ra, 1), f(b, rb, 1), f(b, rb, -1)], [W, W, W, W], [1.35, 1.35, 1.35, 1.35]); }
  };
  // ramure : une image plate qui prolonge la branche, tournée au hasard autour d'elle
  const ramure = (p, d, l) => { const t = al() * 6.283, U = cote(d), V = croix(d, U), S = plus([U[0] * Math.cos(t), U[1] * Math.cos(t), U[2] * Math.cos(t)], V, Math.sin(t)), g = l * .46, n = unir([d[0] * .5, d[1] * .5, .75]), a = .26 + .26 * al(), b = a + .12, h = plus(p, d, l); m.carre(al() < .6 ? 3 : 7, [placer(plus(p, S, -g)), placer(plus(p, S, g)), placer(plus(h, S, g)), placer(plus(h, S, -g))], [n, n, n, n], [a, a, b, b]); };
  const profond = [1, 2, 3][riche], brin = (meleze ? [.15, .105, .085] : [.21, .16, .12])[riche];
  // une branche avance par tronçons, se redresse un peu, et porte des branches plus petites de part et d'autre
  const pousser = (p, d, l, r, n) => {
    const pas = n === 1 ? [1, 2, 4][riche] : riche === 2 ? 2 : 1, monte = meleze ? .1 : .2; let cap = al() < .5 ? 1 : -1;
    for (let i = 0; i < pas; i++) { const b = plus(p, d, l / pas), ra = r * (1 - i / pas * .7), rb = r * (1 - (i + 1) / pas * .7); troncon(p, b, ra, rb, n === 1 && riche ? 4 : 3, .3, n === 1 || n === 2 && riche === 2 && !meleze); p = b; const fin = i === pas - 1;
      for (let k = 0; k < (n === 1 && !meleze && riche < 2 ? 2 : fin ? (n === 2 && riche === 1 ? 2 : 0) : 1); k++) { cap = -cap; const U = cote(d), V = croix(d, U), t = .55 + .35 * al(), e = plus(plus([d[0] * Math.cos(t), d[1] * Math.cos(t), d[2] * Math.cos(t)], U, cap * Math.sin(t)), V, (al() - .5) * .9), dir = unir([e[0], e[1], e[2] + .12]); if (n < profond && !(meleze && n > 1)) pousser(p, dir, l * (.52 - .1 * i / pas) * (.8 + .4 * al()), rb * .62, n + 1); else ramure(p, dir, brin * (.8 + .4 * al())); }
      d = unir([d[0] + (al() - .5) * .28, d[1] + (al() - .5) * .28, d[2] + monte + (al() - .5) * .2]); }
    ramure(p, d, brin * (.9 + .3 * al()));
  };
  // tronc, un peu tortueux chez le feuillu
  const axe = [[0, 0, -.06]], N = meleze ? 3 : [3, 4, 6][riche], tete = meleze ? .97 : .84, gros = meleze ? .011 : .0165; for (let i = 1; i <= N; i++) { const t = i / N, k = meleze ? .004 : .02; axe.push([(al() - .5) * k * 2 * t, (al() - .5) * k * 2 * t, tete * t]); troncon(axe[i - 1], axe[i], gros * (1.12 - .98 * (i - 1) / N), gros * (1.12 - .98 * t), riche ? 6 : 4, .28); }
  const sur = z => { const q = Math.min(N - .001, z / tete * N), i = q | 0; return plus(axe[i], plus(axe[i + 1], axe[i], -1), q - i); };
  const nb = (meleze ? [16, 28, 34] : [7, 9, 12])[riche]; for (let i = 0; i < nb; i++) { const t = (i + .3 * al()) / nb, a = i * 2.4 + al() * .7;
    if (meleze) { const z = .14 + .8 * t, pente = -.1 + .35 * t; pousser(sur(z), unir([Math.cos(a), Math.sin(a), pente]), (.17 * Math.pow(1 - t, .8) + .012) * (.75 + .4 * al()), .0042 * (1 - .6 * t), 1); }
    else { const z = .2 + .5 * t, pente = .4 + 1.05 * t; pousser(sur(z), unir([Math.cos(a), Math.sin(a), pente]), (.31 - .1 * t) * (.8 + .35 * al()), .0092 * (1 - .5 * t), 1); } }
  ramure(axe[N], [0, 0, 1], meleze ? .04 : .12); if (!meleze && riche < 2) { const b = axe[N]; for (let i = 0; i < 3; i++) ramure(b, unir([Math.cos(i * 2.1), Math.sin(i * 2.1), 1.3]), .14); }
  return m.v;
}

/* ---------- 8. PROGRAMMES GRAPHIQUES ---------- */
// Couleurs calées sur la photo aérienne de l'IGN (moyennes sous les arbres de plus de 8 m à Crolles, Chamrousse et Chamonix : conifères 66,71,69 ; feuillus 66,78,74 sur 255), du coeur sombre au bout des branches.
// Saison : été, automne (la date choisie dans « Soleil »), et uNeige pour l'hiver.
const ARBRES_COULEURS = `
void teintes(float e, float g, float automne, out vec3 sombre, out vec3 clair){
  float a = fract(g * 7.31), b = fract(g * 13.7), k = fract(g * 41.3);
  if (e < .5) { sombre = vec3(.085,.1,.08); clair = mix(vec3(.2,.245,.175), vec3(.275,.3,.2), a); clair = mix(clair, vec3(.225,.27,.215), step(.82, k)); clair = mix(clair, vec3(.285,.285,.205), step(.975, k)); }
  else if (e < 1.5) { sombre = vec3(.1,.11,.085); clair = mix(vec3(.245,.29,.21), vec3(.29,.315,.22), a); }
  else if (e < 2.5) { sombre = mix(vec3(.12,.14,.09), vec3(.25,.16,.07), automne); clair = mix(mix(vec3(.29,.345,.215), vec3(.335,.375,.235), a), mix(vec3(.68,.5,.18), vec3(.74,.57,.25), a), automne); if (uNeige > .5) { sombre = vec3(.12,.095,.075); clair = vec3(.335,.285,.24); } }
  else { sombre = mix(vec3(.1,.12,.09), vec3(.2,.13,.06), automne); clair = mix(mix(vec3(.225,.27,.195), vec3(.285,.32,.215), a), mix(vec3(.58,.42,.17), vec3(.52,.3,.13), b), automne); if (uNeige > .5) { sombre = vec3(.105,.092,.082); clair = mix(vec3(.35,.31,.27), vec3(.38,.33,.28), a); } }
  clair *= .84 + .32 * b;
}`;
// haut : 0 au pied, 1 à la cime. Le pied, serré entre les voisins, reçoit moins de ciel et de soleil.
const ARBRES_PEINTURE = `
vec3 peindre(vec3 n, float ton, float haut, float serre, vec3 sombre, vec3 clair, vec3 p, float nu){
  // arbre nu : bois jusqu'à .62, neige posée au-dessus
  if (nu > .5) { vec3 b = mix(mix(sombre, clair, clamp(ton / .62, 0., 1.)), vec3(.84,.87,.92), clamp((ton - .62) / .38, 0., 1.)); return eclairer(b * mix(1., smoothstep(-.35, .5, haut), .4), normalize(n + vec3(0., 0., .2)), p); }
  vec3 c = mix(sombre, clair, smoothstep(.12, .95, ton)) * vec3(1., .97, 1.06); float pose = smoothstep(.34, .82, n.z * .8 + (ton - .55) * .7) * uNeige;
  c = mix(c, vec3(.84,.87,.92), pose * .8);
  float pied = mix(1., smoothstep(-.15, .7, haut), .3 + .5 * serre) * (.55 + .45 * smoothstep(.0, .75, ton));
  return eclairer(c * pied * 1.36, normalize(n + vec3(0., 0., .15)), p);
}
float trame(vec2 q){ return fract(52.9829189 * fract(dot(floor(q), vec2(.06711056, .00583715)))); }`;
const ARBRES_IMAGES = { colonnes: 16, lignes: 4, l: 128, h: 256, pas: .4712389 };           // une ligne tous les 27 degrés de plongée : 0, 27, 54, 81

const parDistanceArbres = (a, b) => a.d - b.d;
decor.arbresGL = {
  preparer(gl) {
    if (this.pret) return; const P = n => gl.getParameter(n), avant = { fb: P(gl.FRAMEBUFFER_BINDING), vp: P(gl.VIEWPORT), cc: P(gl.COLOR_CLEAR_VALUE), pr: P(gl.CURRENT_PROGRAM), va: P(gl.VERTEX_ARRAY_BINDING), ab: P(gl.ARRAY_BUFFER_BINDING), at: P(gl.ACTIVE_TEXTURE), rb: P(gl.RENDERBUFFER_BINDING), pm: P(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), fy: P(gl.UNPACK_FLIP_Y_WEBGL), al: P(gl.UNPACK_ALIGNMENT), dm: P(gl.DEPTH_WRITEMASK), df: P(gl.DEPTH_FUNC), cm: P(gl.COLOR_WRITEMASK) }, drapeaux = [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST].map(d => [d, gl.isEnabled(d)]);
    gl.activeTexture(gl.TEXTURE0); const tex0 = P(gl.TEXTURE_BINDING_2D);
    try {
      // feuillages
      this.feuillage = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.feuillage); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, arbresFeuillages()); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      // volumes dessinés tout près : genre x détail. Genres 0 à 3 : les espèces ; 4 et 5 : mélèze et feuillu sans feuilles
      const genres = [r => arbresConifere(3, r), r => arbresHouppier(5, r, true), r => arbresConifere(9, r, true), r => arbresHouppier(4, r), r => arbresNu(9, r, true), r => arbresNu(6, r)], points = []; this.modeles = []; let debut = 0; for (const f of genres) for (const r of [0, 1]) { const v = f(r), n = v.length / 9; this.modeles.push({ debut, n }); debut += n; points.push(new Float32Array(v)); }
      const tout = new Float32Array(debut * 9); let o = 0; for (const p of points) { tout.set(p, o); o += p.length; } this.sommets = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.sommets); gl.bufferData(gl.ARRAY_BUFFER, tout, gl.STATIC_DRAW);
      this.tirerImages(gl);
      // volumes : 8 nombres par arbre, réécrits quand la vue change ; trois tampons à tour de rôle pour ne pas faire attendre la puce graphique
      this.MAXI = 3000; this.lot = new Float32Array(this.MAXI * 8); this.tampons = [0, 1, 2].map(() => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, this.lot.byteLength, gl.DYNAMIC_DRAW); return b; }); this.tour = 0; this.vaoV = gl.createVertexArray(); this.pres = { n: 0, d: new Float32Array(this.MAXI), g: new Uint8Array(this.MAXI), v: new Float32Array(this.MAXI * 8), compte: new Int32Array(12) }; this.rayon = 0; this.plans = new Float32Array(16); this.histo = new Float32Array(32); this.version = 0;
      // images : deux tampons par anneau, où l'on recopie les arbres des carrés visibles
      this.anneaux = [0, 1].map(() => ({ places: new Array(64).fill(null), lieux: new Float32Array(256), mots: new Uint32Array(ARBRES.BUDGET / 2 * 3), plans: new Float32Array(16), camera: [1e9, 0, 0], blocs: [], n: 0, nus: 0, D: 1e9, tour: 0, etat: -1, budget: 0,
        tampons: [0, 1].map(() => { const b = gl.createBuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, ARBRES.BUDGET / 2 * 12, gl.DYNAMIC_DRAW); [[3, gl.UNSIGNED_SHORT, 0], [4, gl.UNSIGNED_BYTE, 6], [2, gl.UNSIGNED_BYTE, 10]].forEach(([n, t, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); gl.vertexAttribPointer(i, n, t, true, 12, o); }); return { b, vao }; }) }));
      gl.bindVertexArray(this.vaoV); gl.bindBuffer(gl.ARRAY_BUFFER, this.sommets); [[0, 3, 0], [1, 3, 12], [2, 3, 24]].forEach(([i, n, d]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, d); }); gl.enableVertexAttribArray(3); gl.enableVertexAttribArray(4); gl.vertexAttribDivisor(3, 1); gl.vertexAttribDivisor(4, 1);
      this.progV = decor.programme(gl, ARBRES_COULEURS + `
in vec3 aP, aN, aI; in vec4 aLieu, aQui; uniform float uR, uRayon, uAutomne;
out vec3 vN, vP, vI; out float vH, vF; flat out vec3 vS, vC; flat out float vSerre;
void main(){ float a = aQui.z * 43.7, c = cos(a), s = sin(a); mat2 r = mat2(c, s, -s, c); float h = aLieu.w, w = aQui.x; vec3 b = vec3(aLieu.xy, aLieu.z * uR);
  float large = 1. + .16 * sin(aP.z * 7. + aQui.z * 31.) + (fract(aQui.z * 23.1) - .5) * .7 * (aP.z - .35); vec3 q = vec3(r * aP.xy * w * large, aP.z * h); q.xy += vec2(fract(aQui.z * 5.3) - .5, fract(aQui.z * 9.1) - .5) * .07 * q.z; vP = b + q; vN = vec3(r * aN.xy, aN.z); vI = aI; vH = aP.z; vSerre = aQui.w; teintes(aQui.y, aQui.z, uAutomne, vS, vC); float e = aQui.y, R = mod(e + .5, 2.) > 1. ? min(uRayon, ${ARBRES.FIN_FEUILLU}.) : uRayon; vF = smoothstep(R * .93, R, length(b - uCamera)); gl_Position = uM * vec4(vP, 1.); }`, ARBRES_PEINTURE + `
in vec3 vN, vP, vI; in float vH, vF; flat in vec3 vS, vC; flat in float vSerre; uniform sampler2D uImage; uniform float uNu; out vec4 f;
void main(){ vec4 t = texture(uImage, vI.xy, -.8 * uNu); if (t.a < .4 - .03 * uNu || trame(gl_FragCoord.xy) < vF) discard; f = vec4(peindre(normalize(vN), vI.z * (.3 + .8 * t.r / t.a), vH, vSerre, vS, vC, vP, uNu), 1.); }`, ["aP", "aN", "aI", "aLieu", "aQui"]);
      // image tournée vers nous : la hauteur et la largeur à l'écran suivent la plongée, comme le vrai volume
      this.progI = decor.programme(gl, ARBRES_COULEURS + `
in vec3 aLieu; in vec4 aQui; in vec2 aPlus; uniform vec4 uCases[64]; uniform float uCote, uR, uAutomne, uRayon, uFin, uLoin, uBout, uElargir; uniform vec2 uCentre; uniform vec3 uPart;
out vec3 vP; out vec2 vI; out float vH; flat out vec3 vS, vC, vD, vU, vV; flat out vec4 vCase; flat out vec4 vR;
void main(){ gl_Position = vec4(2., 2., 2., 1.); float eq = floor(aQui.z * 255. + .5), e = mod(eq, 4.); vec4 uCase = uCases[int(eq * .25)]; vec2 k = aLieu.xy; vec3 b = vec3(uCase.x + k.x * uCote, uCase.y - k.y * uCote, (uCase.w + aLieu.z * 6553.5) * uR); float h = aQui.x * 63.75, w = aQui.y * 25.5, g = aQui.w, d = length(b - uCamera), va = 1., R = mod(e + .5, 2.) > 1. ? min(uRayon, ${ARBRES.FIN_FEUILLU}.) : uRayon;
  // relais entre les deux anneaux : les arbres se remplacent un par un, jamais tous rapetissés à la fois
  float pres = 1. - clamp((d / uFin - .85) / .15, 0., 1.), ici = clamp((pres * 1.25 - g) * 4., 0., 1.), ailleurs = clamp(((1. - pres) * 1.25 - g) * 4., 0., 1.); if (uLoin > .5) { ivec2 c = min(ivec2(k * 4.), ivec2(3)); va = (int(uCase.z) >> (c.y * 4 + c.x) & 1) == 1 ? ailleurs : 1.; va *= 1. - smoothstep(uBout * .86, uBout, min(length(b.xy - uCamera.xy), length(b.xy - uCentre))); } else va = ici;
  // part des arbres gardés à cette distance (même calcul que « garde » plus bas) ; ceux qui restent s'élargissent pour garder le couvert
  float part = min(pow(clamp(1.2 - d / uPart.x, .3, 1.), 1.4), pow(uPart.y / max(d, 1.), 1.6)); va *= clamp((part * 1.12 - aPlus.y) / (.12 * part), 0., 1.); if (va < .03 || d < R * .93) return; h *= va; w *= va * min(1.8, 1. + (1. / sqrt(part) - 1.) * uElargir);
  vec3 v = normalize(uCamera - b - vec3(0., 0., h * .5)); float l = length(v.xy); vec2 q = l > .02 ? v.xy / l : vec2(0., -1.); vD = vec3(-q.y, q.x, 0.); vU = cross(v, vD); vV = v; float ce = l, se = max(v.z, 0.);
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float demi = (h * ce + w * se) * .52; vP = b + vec3(0., 0., h * .5) + vD * c.x * w * .55 + vU * c.y * demi; vP += vD * (fract(g * 5.3) - .5) * .06 * c.y * h * ce; vH = .5 + c.y * demi * ce / h;
  float g1 = fract(g * 17.3), col = e < .5 ? (g1 < .5 ? floor(g1 * 6.) : floor(g1 * 6.) + 9.) : e < 1.5 ? (g1 < .55 ? 3. : 11.) : e < 2.5 ? (uNeige > .5 ? 8. : 4.) : uNeige > .5 ? (g1 < .34 ? 9. : g1 < .67 ? 10. : 15.) : 5. + floor(g1 * 3.);
  float rg = clamp(atan(se, max(l, .001)) / ${ARBRES_IMAGES.pas}, 0., 2.999), r0 = floor(rg), miroir = fract(g * 29.7) < .5 ? -1. : 1., nu = uNeige * step(1.5, e); vI = vec2(c.x * miroir, c.y) * .5 + .5; vCase = vec4(col, r0, r0 + 1., nu > .5 ? smoothstep(-.06, .06, rg - r0 - .3 - .4 * fract(g * 61.7)) : smoothstep(.2, .8, rg - r0));      // arbre nu : passage bref d'une plongée à l'autre, sinon on verrait deux ramures à la fois
  float px = h * uEcran.y * 1.5 / d; vR = vec4(aPlus.x, miroir, mix(.2, .42, clamp((px - 12.) / 90., 0., 1.)), nu); teintes(e, g, uAutomne, vS, vC); gl_Position = uM * vec4(vP, 1.); }`, ARBRES_PEINTURE + `
in vec3 vP; in vec2 vI; in float vH; flat in vec3 vS, vC, vD, vU, vV; flat in vec4 vCase; flat in vec4 vR; uniform sampler2D uImage; uniform float uPasse; out vec4 f;
void main(){ vec2 t = vec2(1. / ${ARBRES_IMAGES.colonnes}., 1. / ${ARBRES_IMAGES.lignes}.), dx = dFdx(vI) * t, dy = dFdy(vI) * t; vec4 a = textureGrad(uImage, (vI + vCase.xy) * t, dx, dy), b = textureGrad(uImage, (vI + vCase.xz) * t, dx, dy); vec4 c = mix(a, b, vCase.w);
  // Ramure nue. Passage 0 : seulement ce qui est plein (troncs proches), pour cacher ce qui est derrière. Passage 1 : tout, en transparence ; net de près, doux de loin.
  float s = vR.z, opaque = 1.; if (vR.w > .5) { if (uPasse < .5) s = .85; else { vec2 px = vec2(${ARBRES_IMAGES.l}., ${ARBRES_IMAGES.h}.); float n = .5 * log2(max(dot(dFdx(vI) * px, dFdx(vI) * px), dot(dFdy(vI) * px, dFdy(vI) * px))); s = .02; opaque = mix(clamp((c.a - .12) / .5, 0., 1.), min(1., c.a * 1.25), smoothstep(-.6, 1., n)); } } if (c.a < s) discard; c.rgb /= c.a; vec2 n = c.rg * 2. - 1.; vec3 m = vD * n.x * vR.y + vU * n.y + vV * sqrt(max(.04, 1. - dot(n, n)));
  f = vec4(peindre(normalize(m), c.b, vH, vR.x, vS, vC, vP, vR.w) * opaque, opaque); }`, ["aLieu", "aQui", "aPlus"]);
      this.pret = true;
    } finally {
      gl.bindTexture(gl.TEXTURE_2D, tex0); gl.activeTexture(avant.at); gl.bindFramebuffer(gl.FRAMEBUFFER, avant.fb); gl.bindRenderbuffer(gl.RENDERBUFFER, avant.rb); gl.viewport(...avant.vp); gl.clearColor(...avant.cc); gl.useProgram(avant.pr); gl.bindVertexArray(avant.va); gl.bindBuffer(gl.ARRAY_BUFFER, avant.ab); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, avant.pm); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, avant.fy); gl.pixelStorei(gl.UNPACK_ALIGNMENT, avant.al); gl.depthMask(avant.dm); gl.depthFunc(avant.df); gl.colorMask(...avant.cm); for (const [d, oui] of drapeaux) oui ? gl.enable(d) : gl.disable(d);
    }
  },
  /* Tire le portrait de 16 arbres fournis, sous 4 plongées. Chaque point garde la direction du feuillage (rouge, vert), son ton (bleu) et sa présence : l'éclairage et la couleur se font au moment du dessin.
     Dessin 4 fois trop grand, puis réduit deux fois de moitié : bords nets et propres. */
  tirerImages(gl) {
    const { colonnes, lignes, l, h, pas } = ARBRES_IMAGES, W = colonnes * l, H = lignes * h, texture = (x, y, niv) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, niv, gl.RGBA8, x, y); return t; }, cadre = t => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
    this.images = texture(W, H, 6); const fI = cadre(this.images), t4 = texture(l * 4, h * 4, 1), f4 = cadre(t4), prof = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, prof); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, l * 4, h * 4); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, prof); const t2 = texture(l * 2, h * 2, 1), f2 = cadre(t2);
    const pr = decor.programme(gl, `in vec3 aP, aN, aI; uniform vec3 uVue; out vec3 vN, vI; void main(){ float ce = uVue.x, se = uVue.y, w = uVue.z; vec3 q = vec3(aP.xy * w, aP.z - .5), v = vec3(0., -ce, se), u = vec3(0., se, ce); vN = vec3(aN.x, dot(aN, u), dot(aN, v)); vI = aI; gl_Position = vec4(q.x / (w * .55), dot(q, u) / ((ce + w * se) * .52), -dot(q, v) * .6, 1.); }`,
      `in vec3 vN, vI; uniform sampler2D uImage; out vec4 f; void main(){ vec4 t = texture(uImage, vI.xy); if (t.a < .4) discard; vec3 n = normalize(vec3(vN.xy, max(vN.z, .05))); f = vec4(n.xy * .5 + .5, clamp(vI.z * (.3 + .8 * t.r / t.a), 0., 1.), 1.); }`, ["aP", "aN", "aI"]);
    const suite = [[() => arbresConifere(21, 2), .28], [() => arbresConifere(22, 2), .3], [() => arbresConifere(23, 2), .33], [() => arbresHouppier(31, 2, true), .45], [() => arbresConifere(41, 2, true), .36], [() => arbresHouppier(51, 2), .6], [() => arbresHouppier(52, 2), .66], [() => arbresHouppier(53, 2), .7], [() => arbresNu(41, 2, true), .36], [() => arbresNu(61, 2), .62], [() => arbresNu(62, 2), .66], [() => arbresHouppier(32, 2, true), .42], [() => arbresConifere(24, 2, false, [.02, 1.02, .05, .1]), .36], [() => arbresConifere(25, 2, false, [.1, .6, .12, .15]), .22], [() => arbresConifere(26, 2, false, [.2, .75, .24, .28]), .3], [() => arbresNu(63, 2), .56]];
    const va = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, b); [[0, 3, 0], [1, 3, 12], [2, 3, 24]].forEach(([i, n, d]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, d); });
    gl.useProgram(pr.p); gl.uniform1i(pr.u("uImage"), 0); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.bindTexture(gl.TEXTURE_2D, this.feuillage);
    suite.forEach(([f, asp], x) => { const v = new Float32Array(f()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STREAM_DRAW); for (let y = 0; y < lignes; y++) { gl.bindFramebuffer(gl.FRAMEBUFFER, f4); gl.viewport(0, 0, l * 4, h * 4); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform3f(pr.u("uVue"), Math.cos(y * pas), Math.sin(y * pas), asp); gl.drawArrays(gl.TRIANGLES, 0, v.length / 9);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f4); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f2); gl.blitFramebuffer(0, 0, l * 4, h * 4, 0, 0, l * 2, h * 2, gl.COLOR_BUFFER_BIT, gl.LINEAR); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f2); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fI); gl.blitFramebuffer(0, 0, l * 2, h * 2, x * l, y * h, x * l + l, y * h + h, gl.COLOR_BUFFER_BIT, gl.LINEAR); } });
    gl.bindTexture(gl.TEXTURE_2D, this.images); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); [fI, f4, f2].forEach(f => gl.deleteFramebuffer(f)); [t4, t2].forEach(t => gl.deleteTexture(t)); gl.deleteRenderbuffer(prof); gl.deleteBuffer(b); gl.deleteVertexArray(va); gl.deleteProgram(pr.p);
  },
  vider(gl) { if (!this.pret) return; gl.deleteTexture(this.feuillage); gl.deleteTexture(this.images); gl.deleteBuffer(this.sommets); this.tampons.forEach(b => gl.deleteBuffer(b)); for (const a of this.anneaux) for (const t of a.tampons) { gl.deleteBuffer(t.b); gl.deleteVertexArray(t.vao); } gl.deleteVertexArray(this.vaoV); gl.deleteProgram(this.progV.p); gl.deleteProgram(this.progI.p); this.pret = false; ARBRES.fonds.clear(); ARBRES.sols.clear(); },

  // Case prête : ses arbres restent en mémoire ordinaire, rangés par carrés ; les visibles sont recopiés vers la puce graphique au moment du dessin
  televerser(gl, c, loin) {
    const T = ARBRES.TETE, t = new Float32Array(c.donnees, 0, T / 4), nb = t[3], cote = c.cote / nb; c.n = t[0]; c.sol = t[1]; c.zMin = t[1]; c.zMax = t[2] * 1.5 + 60; c.c16 = new Uint16Array(c.donnees, T); c.c8 = new Uint8Array(c.donnees, T); c.mots = new Uint32Array(c.donnees, T); c.place = -1; c.blocs = []; this.version++;
    let debut = 0; for (let j = 0; j < nb; j++) for (let i = 0; i < nb; i++) { const n = t[4 + j * nb + i]; if (!n) continue; let bas = 65535, haut = 0, nus = 0; for (let k = debut; k < debut + n; k++) { const z = c.c16[k * 6 + 2]; if (z < bas) bas = z; if (z > haut) haut = z; if ((c.c8[k * 12 + 8] & 3) > 1) nus++; }
      c.blocs.push({ c, debut, n, nus: nus / n, fils: (j * 4 / nb | 0) * 4 + (i * 4 / nb | 0), x: c.centre[0] - c.cote / 2 + (i + .5) * cote, y: c.centre[1] + c.cote / 2 - (j + .5) * cote, z: c.sol + (bas + haut) / 20, dz: (haut - bas) / 20, r: cote * .71, d: 0 }); debut += n; }
    if (loin) { c.fils = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) c.fils.push("arbres/16/" + (c.x * 4 + i) + "/" + (c.y * 4 + j)); }
  },
  oublier(gl, c) { this.version++; for (const a of this.anneaux || []) if (a.places[c.place] === c) a.places[c.place] = null; c.c8 = c.c16 = c.mots = null; c.blocs = []; },
  // Donne à la case un des 64 numéros connus du programme graphique, et l'écrit dans ses arbres (à côté de l'espèce)
  numeroter(a, c, visibles) {
    if (a.places[c.place] === c) return true; let k = a.places.indexOf(null); if (k < 0) k = a.places.findIndex(q => !visibles.includes(q)); if (k < 0) return false; if (a.places[k]) a.places[k].place = -1; a.places[k] = c; c.place = k; for (let i = 8, f = c.n * 12; i < f; i += 12) c.c8[i] = c.c8[i] & 3 | k << 2; return true;
  },


  // Le carré ou la case touche-t-il l'image ? Quatre plans, sans rien créer en mémoire
  viser(m) { const p = this.plans; for (let k = 0; k < 4; k++) { const l = k >> 1, s = k & 1 ? -1 : 1; for (let i = 0; i < 4; i++) p[k * 4 + i] = m[i * 4 + 3] + s * m[i * 4 + l]; const n = Math.hypot(p[k * 4], p[k * 4 + 1], p[k * 4 + 2]) || 1; for (let i = 0; i < 4; i++) p[k * 4 + i] /= n; } },
  vu(x, y, z, r) { const p = this.plans; for (let k = 0; k < 16; k += 4) if (p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] < -r) return false; return true; },

  // Choisit les arbres dessinés en volume, sans dépasser le budget de triangles
  ramasser(s, cases) {
    const p = this.pres, R = ARBRES.VOLUME * (.4 + .6 * s.qualite), [X, Y, Z] = s.camera, h = this.histo, hiver = s.neige > .5; p.n = 0; h.fill(0); this.fin = Math.min(ARBRES.FIN_DETAIL * s.qualite, R);
    for (const c of cases) { if (c.distance > R) break; const x0 = c.centre[0] - c.cote / 2, y0 = c.centre[1] + c.cote / 2, e = c.cote / 65535;
      for (const B of c.blocs) { if (Math.hypot(B.x - X, B.y - Y, B.z * relief - Z) > R + 75 || !this.vu(B.x, B.y, B.z * relief + 10, 65)) continue;
        for (let i = B.debut, fin = i + B.n; i < fin && p.n < this.MAXI; i++) { const q = i * 6, o = i * 12 + 6, x = x0 + c.c16[q] * e, y = y0 - c.c16[q + 1] * e, z = c.sol + c.c16[q + 2] / 10, d = Math.hypot(x - X, y - Y, z * relief - Z), esp = c.c8[o + 2] & 3; if (d > R || (esp & 1) && d > ARBRES.FIN_FEUILLU || !this.vu(x, y, z * relief + 8, 22)) continue; const n = p.n++, v = n * 8, g = (hiver && esp > 1 ? esp + 2 : esp) * 2 + (d < this.fin ? 1 : 0); p.d[n] = d; p.g[n] = g; h[d / R * 31.99 | 0] += this.modeles[g].n / 3; p.v[v] = x; p.v[v + 1] = y; p.v[v + 2] = z; p.v[v + 3] = c.c8[o] / 4; p.v[v + 4] = c.c8[o + 1] / 10; p.v[v + 5] = esp; p.v[v + 6] = c.c8[o + 3] / 255; p.v[v + 7] = c.c8[o + 4] / 255; } } }
    // petit budget : la forêt d'abord, les volumes ensuite
    let t = 0, k = 0; const max = Math.min(ARBRES.BUDGET_VOLUME * s.qualite, this.part * (.05 + .6 * s.qualite)); while (k < 32 && t + h[k] <= max) t += h[k++]; if (p.n >= this.MAXI) k = Math.min(k, 16); this.rayon = R * k / 32;
  },
  volumes(gl, s, cases, automne) {
    this.ramasser(s, cases); const p = this.pres, co = p.compte, L = this.lot; if (!p.n || !this.rayon) { this.rayon = 0; return; } co.fill(0); for (let i = 0; i < p.n; i++) if (p.d[i] < this.rayon) co[p.g[i]]++; let t = 0; const places = this.places ||= new Int32Array(12); for (let g = 0; g < 12; g++) { places[g] = t; t += co[g]; } if (!t) return;
    for (let i = 0; i < p.n; i++) if (p.d[i] < this.rayon) { const o = places[p.g[i]]++ * 8, v = i * 8; for (let k = 0; k < 8; k++) L[o + k] = p.v[v + k]; }
    const b = this.tampons[this.tour = (this.tour + 1) % 3]; gl.bindVertexArray(this.vaoV); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, L, 0, t * 8); const P = this.progV; decor.utiliser(gl, P); gl.bindTexture(gl.TEXTURE_2D, this.feuillage); gl.uniform1i(P.u("uImage"), 0); gl.uniform1f(P.u("uR"), relief); gl.uniform1f(P.u("uRayon"), this.rayon); gl.uniform1f(P.u("uAutomne"), automne);
    for (let g = 0; g < 12; g++) { if (!co[g]) continue; const o = (places[g] - co[g]) * 32, m = this.modeles[g]; gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, o); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, o + 16); gl.uniform1f(P.u("uNu"), g >= 8 ? 1 : 0); gl.drawArraysInstanced(gl.TRIANGLES, m.debut, m.n, co[g]); s.triangles += m.n / 3 * co[g]; s.appels++; }
  },
  // Triangles accordés à tous les arbres ; « pris » : ceux de l'anneau proche, déjà comptés dans la scène
  accorde(s, pris) { const max = Math.min(ARBRES.BUDGET, 68000 + 122000 * Math.max(0, s.qualite - .3) / .7); return Math.min(max, Math.max(ARBRES.BUDGET_MINI, decor.resteTriangles(s) + pris)); },
  // Part des arbres gardés à la distance d : d'abord l'éclaircie naturelle du lointain, puis celle du budget (tous les arbres jusqu'à D, de moins en moins ensuite)
  garde(d, R, D) { return Math.min(Math.min(1, Math.max(.3, 1.2 - d / R)) ** 1.4, (D / Math.max(d, 1)) ** 1.6); },
  // La vue a-t-elle assez changé pour refaire le choix des carrés ? La marge prise autour de l'image couvre les petits gestes.
  aRefaire(a, s, budget, n) { const [x, y, z] = a.camera, c = s.camera, p = this.plans; if (a.etat !== this.version || a.qualite !== s.qualite || a.relief !== relief || a.neige !== s.neige || a.cases !== n || Math.abs(budget - a.budget) > a.budget * .06 || Math.hypot(c[0] - x, c[1] - y, c[2] - z) > 12) return true; for (let k = 0; k < 16; k++) if ((k & 3) < 3 && Math.abs(p[k] - a.plans[k]) > .025) return true; return false; },
  // Les images : seuls les arbres des carrés visibles, du plus proche au plus lointain, recopiés dans un tampon et dessinés en un seul appel
  dessinerImages(gl, s, cases, loin, automne, budget) {
    const a = this.anneaux[loin ? 1 : 0], [X, Y, Z] = s.camera, q = s.qualite, fin = Math.min(ARBRES.FIN_PRES * (.5 + .5 * q), decor.rayonDe(decor.parties.find(p => p.nom === "arbres")) * 1.3 || 1), bout = (decor.econome() ? ARBRES.ECO_LOIN : ARBRES.RAYON_LOIN) * (.85 + .15 * q), R = (loin ? 4200 : 3400) * (s.neige > .5 ? 2.2 : 1), o = carte3D.getCenter(), [ox, oy] = decor.local(o.lng, o.lat, 0);      // l'hiver, on voit à travers les arbres nus : on en retire moins au loin
    if (loin) for (const c of cases) { c.masque = 0; for (let i = 0; i < 16; i++) if (decor.cases.get(c.fils[i])?.monte) c.masque |= 1 << i; }
    if (this.aRefaire(a, s, budget, cases.length)) {
      const l = a.blocs; l.length = 0; a.etat = this.version; a.qualite = q; a.relief = relief; a.neige = s.neige; a.cases = cases.length; a.budget = budget; for (let i = 0; i < 3; i++) a.camera[i] = s.camera[i]; a.plans.set(this.plans);
      for (const c of cases) { if (!this.numeroter(a, c, cases)) continue; for (const b of c.blocs) { const D = Math.hypot(b.x - X, b.y - Y, b.z * relief - Z), r = Math.hypot(b.r, b.dz * relief) + 15; b.d = Math.max(0, D - r); if ((loin ? Math.min(b.d, Math.hypot(b.x - ox, b.y - oy) - r) > bout : b.d > fin) || !this.vu(b.x, b.y, b.z * relief + 8, r + 12 + D * .04)) continue; if (loin && c.masque >> b.fils & 1 && D + r + 12 < fin * .85) continue; l.push(b); } }      // carré lointain entièrement remplacé par sa case proche : inutile de l'envoyer
      l.sort(parDistanceArbres); const hiver = s.neige > .5, max = Math.min(budget, ARBRES.BUDGET) / 2, compter = D => { let t = 0; for (const b of l) t += Math.min(b.n, Math.ceil(b.n * this.garde(b.d, R, D) * 1.12)) * (hiver && b.d < ARBRES.TRONCS ? 1 + b.nus : 1); return t; };      // un arbre nu proche est dessiné deux fois
      // le plus grand D qui tient dans le budget, cherché par moitiés
      let D = 20000; if (compter(D) > max) { let bas = 0; for (let i = 0; i < 14; i++) { const m = (bas + D) / 2; if (compter(m) > max) D = m; else bas = m; } D = bas; } a.D = D; a.n = 0;
      // d'abord les arbres pleins (et les troncs proches), du proche au lointain ; puis, l'hiver, les arbres nus, du lointain au proche
      const T = a.mots, copier = (b, n, tri) => { const S = b.c.mots, f = (b.debut + n) * 3; for (let q = b.debut * 3; q < f && t < max; q += 3) { if (tri && (S[q + 2] & 3) < 2) { if (tri > 1) continue; } else if (tri === 1) continue; const o = t++ * 3; T[o] = S[q]; T[o + 1] = S[q + 1]; T[o + 2] = S[q + 2]; } }, nombre = b => Math.min(b.n, Math.ceil(b.n * this.garde(b.d, R, D) * 1.12)); let t = 0;
      for (const b of l) copier(b, nombre(b), hiver && b.nus && b.d > ARBRES.TRONCS ? 1 : 0); a.n = t; if (hiver) for (let i = l.length - 1; i >= 0; i--) if (l[i].nus) copier(l[i], nombre(l[i]), 2); a.nus = t - a.n;
      if (t) { a.tour ^= 1; gl.bindBuffer(gl.ARRAY_BUFFER, a.tampons[a.tour].b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, a.mots, 0, t * 3); }
    }
    if (!a.n && !a.nus) return; a.places.forEach((c, i) => { if (!c) return; const o = i * 4; a.lieux[o] = c.centre[0] - c.cote / 2; a.lieux[o + 1] = c.centre[1] + c.cote / 2; a.lieux[o + 2] = c.masque || 0; a.lieux[o + 3] = c.sol; });
    a.vue = { fin, bout, R, cote: cases[0].cote, ox, oy, q }; if (a.n) { this.reglerImages(gl, a, loin, automne, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, a.n); s.triangles += a.n * 2; s.appels++; } a.pretNus = a.nus > 0;
  },
  // Variables du programme des images pour un anneau. passe : 0 arbres pleins, 1 arbres nus en transparence (la suite du même tampon)
  reglerImages(gl, a, loin, automne, passe) {
    const P = this.progI, v = a.vue, t = a.tampons[a.tour]; decor.utiliser(gl, P); gl.bindTexture(gl.TEXTURE_2D, this.images); gl.uniform1i(P.u("uImage"), 0); gl.uniform1f(P.u("uPasse"), passe); gl.uniform1f(P.u("uR"), relief); gl.uniform1f(P.u("uAutomne"), automne); gl.uniform1f(P.u("uRayon"), this.rayon); gl.uniform1f(P.u("uFin"), v.fin); gl.uniform1f(P.u("uLoin"), loin ? 1 : 0); gl.uniform1f(P.u("uBout"), v.bout); gl.uniform1f(P.u("uCote"), v.cote); gl.uniform4fv(P.u("uCases"), a.lieux); gl.uniform3f(P.u("uPart"), v.R, a.D, 0); gl.uniform1f(P.u("uElargir"), .5 + .35 * Math.min(1, (1 - v.q) / .7)); gl.uniform2f(P.u("uCentre"), v.ox, v.oy);
    gl.bindVertexArray(t.vao); gl.bindBuffer(gl.ARRAY_BUFFER, t.b); const o = passe * a.n * 12; [[3, gl.UNSIGNED_SHORT, 0], [4, gl.UNSIGNED_BYTE, 6], [2, gl.UNSIGNED_BYTE, 10]].forEach(([n, g, d], i) => gl.vertexAttribPointer(i, n, g, true, 12, o + d));
  },
  // Arbres nus des deux anneaux, après tous les arbres pleins, le lointain d'abord. La profondeur est lue, pas écrite : les ramures se fondent entre elles et avec la neige.
  dessinerNus(gl, s) {
    const n = this.anneaux; if (!n[0].pretNus && !n[1].pretNus) return; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    for (const k of [1, 0]) { const a = n[k]; if (!a.pretNus) continue; a.pretNus = false; this.reglerImages(gl, a, k === 1, 0, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, a.nus); s.triangles += a.nus * 2; s.appels++; }
    gl.depthMask(true); gl.disable(gl.BLEND);
  },
  // Feuillages dorés seulement si une date d'octobre ou de début novembre est choisie dans « Soleil »
  automne(s) { if (s.neige > .5 || !active("soleil")) return 0; const d = dateA(minuteSoleil), j = d.getMonth() * 31 + d.getDate(); return Math.max(0, Math.min(1, (j - 282) / 14, (332 - j) / 10)); },
};

/* ---------- 9. LES DEUX PARTIES ---------- */
decor.ajouter({ nom: "arbres", maille: 16, rayon: ARBRES.RAYON_PRES, rayonEco: ARBRES.ECO_PRES, pres: true, garderDonnees: false,
  charger: c => arbresCharger(c, false), preparer: gl => decor.arbresGL.preparer(gl), vider: gl => decor.arbresGL.vider(gl), televerser: (gl, c) => decor.arbresGL.televerser(gl, c, false), oublier: (gl, c) => decor.arbresGL.oublier(gl, c),
  dessiner(gl, s, l) { const G = decor.arbresGL; G.rayon = G.pris = 0; G.anneaux[0].pretNus = G.anneaux[1].pretNus = false; if (!l.length) return; gl.activeTexture(gl.TEXTURE0); G.viser(s.m); const a = G.automne(s), t = s.triangles; G.part = G.accorde(s, 0); G.volumes(gl, s, l, a); G.dessinerImages(gl, s, l, false, a, Math.max(20000 * s.qualite, G.part * (.6 + .2 * s.qualite) - (s.triangles - t))); G.pris = s.triangles - t; } });
decor.ajouter({ nom: "arbres-loin", maille: 14, rayon: ARBRES.RAYON_LOIN, rayonEco: ARBRES.ECO_LOIN, garderDonnees: false,
  charger: c => arbresCharger(c, true), preparer: gl => decor.arbresGL.preparer(gl), vider: gl => decor.arbresGL.vider(gl), televerser: (gl, c) => decor.arbresGL.televerser(gl, c, true), oublier: (gl, c) => decor.arbresGL.oublier(gl, c),
  dessiner(gl, s, l) { const G = decor.arbresGL; gl.activeTexture(gl.TEXTURE0); if (!l.length) return G.dessinerNus(gl, s); G.viser(s.m); const pris = G.pris || 0; G.pris = 0; G.dessinerImages(gl, s, l, true, G.automne(s), G.accorde(s, pris) - pris); G.dessinerNus(gl, s); } });
