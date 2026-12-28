/* Photo d'hiver reconstituée : la photo aérienne d'été de l'IGN, blanchie là où Sentinel-2 a vu de la neige pendant PERIODE_NEIGE (toujours la même).
   Neige = claire dans le vert (B03), sombre dans l'infrarouge moyen (B11). Les forêts restent foncées, comme en vrai quand la neige est tombée des arbres. */
const rampe = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// Une seule toile sert à lire les pixels de toutes les images, et quelques tableaux de travail resservent d'un carré à l'autre : moins de mémoire à nettoyer, donc moins d'à-coups
const lecteurHiver = {}, brouillonsHiver = {};
function pixelsDe(p) {
  let g = lecteurHiver.g; if (!g) { const k = document.createElement("canvas"); k.width = k.height = 256; g = lecteurHiver.g = k.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; }
  g.clearRect(0, 0, 256, 256); g.drawImage(p.img, p.sx, p.sy, p.s, p.s, 0, 0, 256, 256); p.img.close?.(); return g.getImageData(0, 0, 256, 256).data;
}
const brouillon = (nom, n = 65536) => brouillonsHiver[nom]?.length === n ? brouillonsHiver[nom] : brouillonsHiver[nom] = new Float32Array(n);      // garde les valeurs d'avant : à remplir en entier
const lirePixelsNeige = async (o, z, x, y) => {            // image satellite en 256 points : bandes brutes, sinon l'image en vraies couleurs
  let p, parBandes = true; const lire = u => u ? morceauImage(u, 9, 14, z, x, y) : Promise.reject(new Error("absent"));
  try { p = await lire(o.bandes); } catch { parBandes = false; p = await lire(o.visuel); }
  return { q: pixelsDe(p), parBandes };
};
// Renvoie [part de neige, doute] : dans une ombre profonde ou sous un nuage (clair partout), le satellite ne sait pas trancher
function neigeVue(q, i, parBandes) {
  if (parBandes) {
    const ir = q[i] / 255, vert = q[i + 1] / 255, pir = q[i + 2] / 255, indice = rampe((vert - ir) / Math.max(.01, vert + ir), .25, .5), ombre = (1 - rampe(vert, .04, .09)) * (1 - rampe(ir, .05, .1)), nuage = rampe(vert, .3, .42) * rampe(ir, .15, .25) * (1 - indice);
    return [indice * rampe(vert, .03, .07) * rampe(pir, .02, .05), Math.max(ombre, nuage)];
  }
  const mini = Math.min(q[i], q[i + 1], q[i + 2]), maxi = Math.max(q[i], q[i + 1], q[i + 2]); return [rampe(mini, 120, 180) * rampe(maxi - mini, 60, 25), 1 - rampe(maxi, 25, 55)];      // secours : blanc et sans couleur
}
/* Neige du mois, réunie de plusieurs passages du satellite : un point est enneigé s'il l'a été sur l'un d'eux, donc un nuage un jour donné ne laisse pas de trou.
   Renvoie n : part de neige, d : doute (ombre ou nuage à tous les passages), vu : point couvert. */
function scenesDe(o, z, x, y) {                                     // les passages qui couvrent ce morceau, les plus dégagés d'abord
  const lon = v => v / 2 ** z * 360 - 180, lat = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / 2 ** z))) * 180 / Math.PI, [w, e, s, n] = [lon(x), lon(x + 1), lat(y + 1), lat(y)];
  return o.scenes().filter(f => f.bbox[0] < e && f.bbox[2] > w && f.bbox[1] < n && f.bbox[3] > s).sort((a, b) => a.score - b.score).slice(0, 6);
}
const ZOOM_MASQUE = 13, ZOOM_ALENTOURS = 10, MAX_MASQUES = 1500, masques = new Map(); let ordreMasques = null, minuterieMasques;
async function pentes(z, x, y) {                                     // pente du terrain en degrés, sur le relief mondial : il est lisse. Vu de loin, le service d'altitudes de l'IGN répète des lignes et des colonnes, ce qui créait de fausses falaises
  if (z < 11) return null; const h = await altitudesMonde(z, x, y).catch(() => null); if (!h) return null; await souffler(); const m = mailleSoleil(z, y), a = brouillon("pentes"), t = new Float32Array(65536);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { let q = 0, n = 0; for (let v = Math.max(0, j - 1); v <= Math.min(255, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(255, i + 1); u++) { q += h[v * 256 + u]; n++; } a[j * 256 + i] = q / n; }
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const u = Math.min(253, Math.max(2, i)), v = Math.min(253, Math.max(2, j)); t[j * 256 + i] = Math.atan(Math.hypot(a[v * 256 + u + 1] - a[v * 256 + u - 1], a[(v + 1) * 256 + u] - a[(v - 1) * 256 + u]) / (2 * m)) * 180 / Math.PI; }
  return { t, fin: true };
}
// Image du masque : rouge = neige, vert = doute, bleu = pente x 2 (255 : hors de l'image satellite)
function masqueNeige(o, z, x, y) {
  const sc = scenesDe(o, z, x, y), cle = "masque3-" + [z, x, y].join("/") + "-" + sc.map(f => (f.carre || "") + f.jour).join("+"); if (masques.has(cle)) { const p = masques.get(cle); masques.delete(cle); masques.set(cle, p); return p; }
  const p = (async () => {
    const garde = await reserve.lire("fichiers", cle).catch(() => null); if (garde) { try { const im = await createImageBitmap(garde); return uneToile({ img: im, sx: 0, sy: 0, s: 256 }).k; } catch { /* on refait */ } }
    if (!sc.length) throw new Error("absent"); const pente = pentes(z, x, y).catch(() => null), l = await Promise.all(sc.map(f => lirePixelsNeige(f, z, x, y).catch(() => null))); if (!l.some(Boolean)) throw new Error("absent");
    const P = await pente; await souffler(); const k = document.createElement("canvas"); k.width = k.height = 256; const g = k.getContext("2d", { willReadFrequently: true }), im = g.createImageData(256, 256), q = im.data;
    for (let i = 0; i < 65536; i++) { let n = 0, d = 1, vu = false; for (const t of l) { if (!t || t.q[4 * i + 3] < 128) continue; const [v, u] = neigeVue(t.q, 4 * i, t.parBandes); vu = true; n = Math.max(n, v * (1 - u)); d = Math.min(d, u); } q[4 * i] = n * 255; q[4 * i + 1] = d * 255; q[4 * i + 2] = vu ? P ? Math.min(180, P.t[i] * 2) : 0 : 255; q[4 * i + 3] = 255; }
    g.putImageData(im, 0, 0); if (l.every(Boolean) && (z < 11 || P?.fin)) enOctets(k, "image/png").then(b => { if (b) garderMasque(cle, b); }, () => {}); return k;
  })(); p.catch(() => masques.delete(cle)); masques.set(cle, p); if (masques.size > 80 * partMemoire) masques.delete(masques.keys().next().value); return p;
}
reserve.lire("fichiers", "masques-ordre").then(async l => { const vieux = (l || []).filter(c => c.startsWith("masque-")); if (!vieux.length) return; for (const c of vieux) await reserve.faire("fichiers", "readwrite", q => { q.delete(c); }); await reserve.ecrire("fichiers", "masques-ordre", l.filter(c => !c.startsWith("masque-"))); }).catch(() => {});      // masques de la version 1.0, aux pentes fausses
async function garderMasque(cle, b) {                                // les plus anciens laissent la place
  try { ordreMasques ??= reserve.lire("fichiers", "masques-ordre").then(l => l || []); const l = await ordreMasques; await reserve.ecrire("fichiers", cle, b); l.push(cle); while (l.length > MAX_MASQUES) await reserve.faire("fichiers", "readwrite", q => { q.delete(l.shift()); }); clearTimeout(minuterieMasques); minuterieMasques = setTimeout(() => reserve.ecrire("fichiers", "masques-ordre", l).catch(() => {}), 1500); } catch { /* mémoire pleine : on s'en passe */ }
}
async function neigeDuMois(o, z, x, y, zMax = ZOOM_MASQUE) {         // n : part de neige, d : doute, p : pente, vu : point couvert
  const e = Math.max(0, z - zMax), m = 2 ** e, k = await masqueNeige(o, z - e, x >> e, y >> e); await souffler();
  const q = pixelsDe({ img: k, sx: (x % m) * 256 / m, sy: (y % m) * 256 / m, s: 256 / m }), n = new Float32Array(65536), d = new Float32Array(65536), p = new Float32Array(65536), vu = new Uint8Array(65536); for (let i = 0; i < 65536; i++) { n[i] = q[4 * i] / 255; d[i] = q[4 * i + 1] / 255; vu[i] = q[4 * i + 2] < 218; p[i] = q[4 * i + 2] / 2; } return { n, d, p, vu };
}
/* Enneigement des alentours (moyenne sur 400 m environ), pour combler les ombres et les parois dégagées entourées de neige */
const alentours = new Map(), COTE = 258;
function neigeAutour(o, z, x, y, bords, metres) {                    // neige et pente moyennes dans un rayon donné, avec 1 point de marge pour ne pas voir de couture ; bords : [gauche, droite, haut, bas] proches, donc voisins utiles
  const cle = [z, x, y, bords.map(Number).join(""), metres].join("|"), utile = (a, b) => (a === 1 || bords[a ? 1 : 0]) && (b === 1 || bords[b ? 3 : 2]); if (alentours.has(cle)) return alentours.get(cle);
  const p = (async () => {
    const R = Math.max(1, Math.round(metres / mailleSoleil(z, y))), g = R + 1, n = 256 + 2 * g;
    const l = await Promise.all(Array.from({ length: 9 }, (_, i) => utile(i % 3, Math.floor(i / 3)) ? neigeDuMois(o, z, x - 1 + i % 3, y - 1 + Math.floor(i / 3)).catch(() => null) : null)); if (!l[4]) throw new Error("absent"); await souffler();
    const [V, P, Q, W] = ["V", "P", "Q", "W"].map(c => brouillon(c, n * n).fill(0)), L = new Float32Array(n + 1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = i - g + 256, b = j - g + 256, t = l[(b >> 8) * 3 + (a >> 8)], c = (b & 255) * 256 + (a & 255), k = j * n + i; if (!t || !t.vu[c]) continue; P[k] = 1 - t.d[c]; V[k] = t.n[c] * P[k]; Q[k] = t.p[c]; W[k] = 1; }
    const flou = (A, r) => { for (const [pas, saut] of [[1, n], [n, 1]]) for (let b = 0; b < n; b++) { const d = b * saut; for (let a = 0; a < n; a++) L[a + 1] = L[a] + A[d + a * pas]; for (let a = 0; a < n; a++) A[d + a * pas] = (L[Math.min(n, a + r + 1)] - L[Math.max(0, a - r)]) / (2 * r + 1); } };
    flou(V, R); flou(P, R); flou(Q, 1); flou(W, 1); const F = new Float32Array(COTE * COTE), D = new Float32Array(COTE * COTE), S = new Float32Array(COTE * COTE);
    for (let j = 0; j < COTE; j++) for (let i = 0; i < COTE; i++) { const c = (j + g - 1) * n + i + g - 1, k = j * COTE + i; F[k] = P[c] > .02 ? V[c] / P[c] : 0; D[k] = Math.min(1, P[c]); S[k] = W[c] > .02 ? Q[c] / W[c] : 0; } return { F, D, S };      // F : neige, D : confiance, S : pente
  })(); p.catch(() => alentours.delete(cle)); alentours.set(cle, p); if (alentours.size > 60 * partMemoire) alentours.delete(alentours.keys().next().value); return p;
}
async function champNeige(o, z, x, y, zMax, metres) {                // le champ lissé, prêt à être lu point par point à n'importe quel zoom
  const Z = Math.min(z, zMax), m = 2 ** (z - Z), u0 = (x % m) / m, v0 = (y % m) / m, b = (Math.ceil(metres / mailleSoleil(Z, Math.floor(y / m))) + 2) / 256, c = await neigeAutour(o, Z, Math.floor(x / m), Math.floor(y / m), [u0 < b, u0 + 1 / m > 1 - b, v0 < b, v0 + 1 / m > 1 - b], metres);
  return (A, i, j) => { const u = ((x % m) * 256 + i + .5) / m + .5, v = ((y % m) * 256 + j + .5) / m + .5, a = Math.floor(u), e = Math.floor(v), du = u - a, dv = v - e, k = e * COTE + a, T = c[A]; return (T[k] * (1 - du) + T[k + 1] * du) * (1 - dv) + (T[k + COTE] * (1 - du) + T[k + COTE + 1] * du) * dv; };
}
// Relief ombré du même morceau (LiDAR HD, sinon IGN) : il redonne du modelé à la neige, sinon toute blanche
async function modele(z, x, y, arbres) {
  for (const id of arbres ? ["mnshd"] : ["mnthd", "mnt"]) try { const p = await morceauImage(COUCHES[id].url, COUCHES[id].zoomMin || 0, COUCHES[id].zoomMax, z, x, y, true); if (!p) continue; await souffler(); const q = pixelsDe(p), m = new Uint8Array(65536); let plein = 0; for (let i = 0; i < 65536; i++) { const a = q[4 * i + 3] / 255; m[i] = q[4 * i] * a + 255 * (1 - a); plein += a > .5; } if (plein > 60000) return m; } catch { }
  return null;
}
/* Arbres de la photo d'été : sombres et verts. Une tache sombre mais grise est un rocher ou une ombre : elle prend la neige.
   Un arbre isolé est atténué (un petit pin est en partie sous la neige) ; une forêt reste foncée. */
function arbresVus(p, R) {
  const a = brouillon("arbres"), t = brouillon("dense"), L = brouillon("ligne", 257); for (let i = 0, c = 0; c < 65536; i += 4, c++) { const l = .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2]; a[c] = Math.max((1 - rampe(l, 85, 115)) * rampe(p[i + 1] - p[i], 1, 7), .5 * (1 - rampe(l, 22, 45))); }
  t.set(a); for (const [pas, saut] of [[1, 256], [256, 1]]) for (let b = 0; b < 256; b++) { const d = b * saut; L[0] = 0; for (let i = 0; i < 256; i++) L[i + 1] = L[i] + t[d + i * pas]; for (let i = 0; i < 256; i++) { const h = Math.min(256, i + R + 1), g = Math.max(0, i - R); t[d + i * pas] = (L[h] - L[g]) / (h - g); } }
  for (let c = 0; c < 65536; c++) a[c] *= .35 + .65 * rampe(t[c], .15, .5); return { a, dense: t };
}
/* Carte d'hiver : dessinée sur le relief LiDAR HD, elle ne blanchit plus la photo d'été.
   Neige : blanche au soleil, bleutée à l'ombre. Rocher : gris, là où c'est trop raide. Forêt : vert sombre, avec la forme des arbres (écart entre la surface et le sol du LiDAR).
   Sous la limite de la neige : la photo aérienne, ternie. La limite vient du satellite, lissée. */
const degrade = pts => { const t = new Uint8Array(768); for (let v = 0; v < 256; v++) { let k = 0; while (k < pts.length - 2 && v > pts[k + 1][0]) k++; const [a, ca] = pts[k], [b, cb] = pts[k + 1], f = Math.min(1, Math.max(0, (v - a) / (b - a))); for (let c = 0; c < 3; c++) t[v * 3 + c] = ca[c] + (cb[c] - ca[c]) * f; } return t; };
const TON_NEIGE = degrade([[0, [126, 137, 156]], [70, [163, 175, 195]], [130, [205, 214, 228]], [TEINTE_PLATE, [240, 245, 252]], [255, [255, 255, 255]]]), TON_ROCHE = degrade([[0, [70, 70, 80]], [90, [101, 98, 102]], [TEINTE_PLATE, [148, 139, 131]], [255, [196, 185, 173]]]), TON_FORET = degrade([[0, [14, 28, 25]], [90, [27, 47, 39]], [TEINTE_PLATE, [54, 80, 62]], [255, [112, 138, 112]]]);
function flouCarre(A, R) { const L = brouillon("ligne", 257); for (const [pas, saut] of [[1, 256], [256, 1]]) for (let b = 0; b < 256; b++) { const d = b * saut; L[0] = 0; for (let i = 0; i < 256; i++) L[i + 1] = L[i] + A[d + i * pas]; for (let i = 0; i < 256; i++) { const h = Math.min(256, i + R + 1), g = Math.max(0, i - R); A[d + i * pas] = (L[h] - L[g]) / (h - g); } } return A; }
const seulementRelief = (g, M) => { const im = g.createImageData(256, 256), p = im.data; for (let c = 0, i = 0; c < 65536; c++, i += 4) { const k = M[c] * 3; p[i] = TON_NEIGE[k]; p[i + 1] = TON_NEIGE[k + 1]; p[i + 2] = TON_NEIGE[k + 2]; p[i + 3] = 255; } g.putImageData(im, 0, 0); };
/* Parois : au-dessus de SEUIL_PAROI degrés, c'est du rocher. Renvoie 0 à 1 : 0 sous 48°, 0,5 à 60°, 1 à 72°.
   De près (zoom 14 et plus) : pente mesurée sur le LiDAR HD. De loin : pente du relief mondial, qui adoucit les parois, d'où un seuil plus bas (54°, calé sur deux dalles LiDAR HD de Chamonix : même surface de rocher que 60° mesurés de près).
   La carte des pentes de l'IGN sert de garde-fou : pas de paroi là où elle voit moins de 45° (violet). */
const SEUIL_PAROI = 60, ZOOM_PAROI = 14, paroisVues = new Map();
const plein = a => a && Array.prototype.every.call(a, altitudeOk), garderUn = (m, k, f, max) => { if (m.has(k)) return m.get(k); const p = f().catch(() => null); m.set(k, p); p.then(v => { if (!v) m.delete(k); }); if (m.size > max * partMemoire) m.delete(m.keys().next().value); return p; };
const solsFins = new Map(), hauteurs = new Map();
// Sol mesuré par le LiDAR HD. On attend vraiment la mesure : un carré mesuré à côté d'un carré estimé laisse voir la jointure
const solFin = (Z, X, Y) => garderUn(solsFins, [Z, X, Y].join("/"), async () => {
  if (Z <= ZOOM_RELIEF_RESERVE) { const a = await altitudesReserve(Z, X, Y); if (plein(a)) return a; }
  for (let n = 0; n < 2 && navigator.onLine; n++) { if (n) await pause(1500); const a = await altitudesIGN(RELIEF_LIDAR, Z, X, Y); if (plein(a)) return a; if (a) break; }
  const a = await altitudesReserve(Z, X, Y); return plein(a) ? a : null;
}, 60);
/* Forêt, de 0 à 1, d'après la hauteur de la végétation : dessus des arbres (MNS) moins le sol (MNT), tous deux du LiDAR HD. L'herbe et les buissons, sous la neige en hiver, ne comptent pas comme une forêt. */
const hauteurVegetation = (Z, X, Y) => garderUn(hauteurs, [Z, X, Y].join("/"), async () => {
  const lire = async couche => { for (let n = 0; n < 2 && navigator.onLine; n++) { if (n) await pause(1500); const a = await altitudesIGN(couche, Z, X, Y); if (a) return plein(a) ? a : null; } return null; };
  const [h, sol] = await Promise.all([lire(RELIEF_MNS), lire(RELIEF_LIDAR)]); if (!h || !sol) return null; await souffler();
  const t = new Float32Array(65536); for (let c = 0; c < 65536; c++) t[c] = rampe(h[c] - sol[c], 3, 5); const d = flouCarre(Float32Array.from(t), 1); for (let c = 0; c < 65536; c++) t[c] = Math.max(t[c], rampe(d[c], .2, .5)); return t;      // une forêt serrée se ferme, un arbre isolé reste isolé
}, 60);
async function vegetation(z, x, y) { if (z < ZOOM_LIDAR_MINI) return null; const Z = Math.min(z, ZOOM_PAROI), e = z - Z, t = await hauteurVegetation(Z, x >> e, y >> e); return t && (e ? agrandirAltitudes(t, e, x, y) : t); }
function pentesFines(Z, X, Y) {
  const k = Z + "/" + X + "/" + Y; if (paroisVues.has(k)) return paroisVues.get(k);
  const p = (async () => {
    const a = await solFin(Z, X, Y); if (!a) return null; await souffler();
    const m = mailleSoleil(Z, Y), d = Math.max(1, Math.round(5 / m)), h = flouCarre(Float32Array.from(a), 1), t = new Float32Array(65536);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const u = Math.min(254 - d, Math.max(d + 1, i)), v = Math.min(254 - d, Math.max(d + 1, j)); t[j * 256 + i] = Math.atan(Math.hypot(h[v * 256 + u + d] - h[v * 256 + u - d], h[(v + d) * 256 + u] - h[(v - d) * 256 + u]) / (2 * d * m)) * 180 / Math.PI; }
    return t;
  })().catch(() => null);
  paroisVues.set(k, p); p.then(t => { if (!t) paroisVues.delete(k); }); if (paroisVues.size > 60 * partMemoire) paroisVues.delete(paroisVues.keys().next().value); return p;
}
async function parois(z, x, y, maille) {
  if (z < 10) return null; const Z = Math.min(z, ZOOM_PAROI), e = z - Z, X = x >> e, Y = y >> e;
  const [im, fine, large] = await Promise.all([morceauImage(COUCHES.pentes.url, 0, COUCHES.pentes.zoomMax, z, x, y, true).catch(() => null), z >= 14 ? pentesFines(Z, X, Y) : null, pentes(z, x, y).catch(() => null)]);
  await souffler(); let raide = null; if (im) { const q = pixelsDe(im); raide = new Float32Array(65536); for (let c = 0, i = 0; c < 65536; c++, i += 4) if (q[i + 3] >= 60 && q[i + 2] > q[i + 1] + 18 && q[i + 2] > q[i] - 25) raide[c] = 1; flouCarre(raide, Math.max(1, Math.round(4 / maille))); }
  const p = fine ? e ? agrandirAltitudes(fine, e, x, y) : fine : large?.t; if (!p) return raide && raide.map(v => v * .5);
  const s = fine ? SEUIL_PAROI - 1 : 54, t = new Float32Array(65536); for (let c = 0; c < 65536; c++) t[c] = Math.min(1, Math.max(0, .5 + (p[c] - s) / 24)) * (raide ? rampe(raide[c], .2, .6) : 1); return t;
}
const reliefsLarges = new Map();
async function altitudesAutour(z, x, y) { const Z = Math.min(z, ZOOM_MONDE), m = 2 ** (z - Z), X = Math.floor(x / m), Y = Math.floor(y / m), a = await garderUn(reliefsLarges, [Z, X, Y].join("/"), () => altitudesMonde(Z, X, Y).catch(() => altitudesReserve(Z, X, Y)), 12); return a && ((i, j) => a[Math.floor(((y % m) * 256 + j) / m) * 256 + Math.floor(((x % m) * 256 + i) / m)]); }
async function composerNeige(o, z, x, y, utile, comblerTout = reglages.comblerNeige !== false) {
  const [boisee, abrupt, haut, photo, M, S, fin, large] = await Promise.all([vegetation(z, x, y), parois(z, x, y, mailleSoleil(z, y)), altitudesAutour(z, x, y), morceauImage(COUCHES.photo.url, 0, COUCHES.photo.zoomMax, z, x, y, true), modele(z, x, y), z >= 13 ? modele(z, x, y, true) : null, champNeige(o, z, x, y, ZOOM_MASQUE, 45), champNeige(o, z, x, y, ZOOM_ALENTOURS, 400).catch(() => null)]);
  if (utile && !utile()) throw new Error("abandon"); await souffler(true); if (utile && !utile()) throw new Error("abandon");      // un carré à la fois, pour que la carte reste fluide
  const { k, g } = uneToile(photo), im = g.getImageData(0, 0, 256, 256), p = im.data, maille = mailleSoleil(z, y), { a: vert } = arbresVus(p, Math.max(2, Math.round(14 / maille)));
  let arbres = null; if (S && M) { arbres = brouillon("ecarts"); for (let c = 0; c < 65536; c++) arbres[c] = Math.abs(S[c] - M[c]); flouCarre(arbres, Math.max(1, Math.round(5 / maille))); }
  const moyen = M ? brouillon("moyen") : null, clarte = brouillon("clarte"); if (moyen) { moyen.set(M); flouCarre(moyen, Math.max(2, Math.round(12 / maille))); } for (let c = 0, i = 0; c < 65536; c++, i += 4) clarte[c] = .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2]; flouCarre(clarte, Math.max(3, Math.round(40 / maille)));      // clarté moyenne de la photo : l'écart à cette moyenne donne le grain du rocher
  for (let i = 0, c = 0; c < 65536; i += 4, c++) {
    const u = c & 255, v = c >> 8, m = M ? M[c] : TEINTE_PLATE, lum = .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2], sur = fin("D", u, v), douce = fin("S", u, v), mur = abrupt ? abrupt[c] : rampe(douce, 47, 53), pente = Math.max(douce, mur * SEUIL_PAROI), f0 = large ? large("F", u, v) : fin("F", u, v), f1 = fin("F", u, v);
    // arbre : le LiDAR voit quelque chose au-dessus du sol, et la photo n'y montre pas un toit clair ; sans LiDAR, une tache sombre et verte
    const bleu = p[i + 2] - p[i], eau = rampe(bleu, 14, 32) * rampe(bleu / Math.max(30, lum), .22, .36) * (1 - rampe(pente, 4, 10)) * (1 - rampe(lum, 130, 170)) * (boisee ? 1 - boisee[c] : arbres ? 1 - rampe(arbres[c], 7, 17) : 1), foret = (boisee ? rampe(boisee[c], .3, .7) * (1 - rampe(lum, 130, 170)) : arbres ? rampe(arbres[c], 7, 17) * (1 - rampe(lum, 120, 160)) : rampe(vert[c], .25, .6)) * (1 - eau) * (1 - rampe(mur, .45, .7)) * (haut ? 1 - rampe(haut(u, v), 2150, 2350) : 1);
    // neige déjà visible sur la photo d'été (névé, glacier, couloir) : blanche au soleil, bleutée à l'ombre, alors que le rocher tire sur le brun. Réglé sur deux orthophotos de Chamonix
    const neve = Math.max(rampe(bleu, 9, 19) * rampe(lum, 105, 130), rampe(lum, 233, 243)) * (1 - eau) * rampe(haut ? haut(u, v) : 0, 1900, 2200);
    let q = Math.max(f1 * sur + f0 * (1 - sur), neve); if (comblerTout) q = Math.max(q, rampe(f0, .42, .62) * (1 - eau) * (1 - rampe(pente, 38, 50))); q = Math.max(q, f0 * foret); const neige = rampe(q, .36, .56);
    // sol sans neige : photo ternie, modelée par le relief
    const om = .72 + .28 * m / TEINTE_PLATE, gris = lum * .45 + 62, t = (m | 0) * 3; let R = (gris * 1.03 + (p[i] - lum) * .45) * om, V = (gris + (p[i + 1] - lum) * .4) * om, B = (gris * .95 + (p[i + 2] - lum) * .45) * om;
    if (eau) { R += (92 - R) * eau; V += (122 - V) * eau; B += (146 - B) * eau; }
    R += (TON_NEIGE[t] - R) * neige; V += (TON_NEIGE[t + 1] - V) * neige; B += (TON_NEIGE[t + 2] - B) * neige;
    // rocher : tout ce qui dépasse SEUIL_PAROI, sauf un peu de neige sur les vires bien éclairées. Sa couleur et ses détails viennent de la vraie photo, refroidie et éclaircie dans les ombres
    // Entre 50 et 60°, seules les fissures et dalles sombres percent la neige. Le bord suit le terrain : une bosse éclairée garde la neige, une fissure sombre ou un ressaut la perd
    const bosse = moyen ? (m - moyen[c]) / (moyen[c] + 35) : 0, ecart = (lum - clarte[c]) / Math.max(40, clarte[c]), net = mur > .02 ? rampe(mur - .7 * bosse - .85 * ecart, .4, .56) : 0;
    const vire = rampe(bosse, .14, .34) * neige, roche = net * (1 - .8 * vire) * (1 - neve);
    if (roche) {                                                      // surtout la vraie photo, contraste renforcé : fissures, dalles, teinte de la roche
      const f = Math.min(1.5, Math.max(.62, 1 + 1.2 * ecart)), base = 74 + .46 * clarte[c], om2 = .72 + .28 * Math.min(1.25, m / TEINTE_PLATE), gl = base * f * om2, tr = 1.05 * om2;
      R += (gl * .72 + TON_ROCHE[t] * f * .28 + (p[i] - lum) * tr * .5 - R) * roche; V += (gl * .72 + TON_ROCHE[t + 1] * f * .28 + (p[i + 1] - lum) * tr * .5 - V) * roche; B += (gl * .73 + TON_ROCHE[t + 2] * f * .28 + (p[i + 2] - lum) * tr * .35 - B) * roche;
    }
    if (foret) { const h = S ? S[c] : m, w = (h | 0) * 3, givre = neige * rampe(h, 185, 250) * .45; R += (TON_FORET[w] + (225 - TON_FORET[w]) * givre - R) * foret; V += (TON_FORET[w + 1] + (233 - TON_FORET[w + 1]) * givre - V) * foret; B += (TON_FORET[w + 2] + (243 - TON_FORET[w + 2]) * givre - B) * foret; }
    p[i] = R; p[i + 1] = V; p[i + 2] = B; p[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); k.complet = !!(M && fin && large && (z < ZOOM_LIDAR_MINI || (boisee && abrupt))); return k;
}
const cleHiver = (z, x, y) => "hiver/" + z + "/" + x + "/" + y;
/* Carrés déjà dessinés : gardés en mémoire et dans le téléphone, donc affichés tout de suite la fois d'après */
/* CALCUL À CÔTÉ : un carré d'hiver demande beaucoup de calcul. Il est fait par un ou deux « travailleurs » (Web Workers), qui tournent à côté de l'affichage : la carte reste fluide sous le doigt.
   - Les fonctions de calcul ci-dessus n'existent qu'ici : leur texte est envoyé tel quel au travailleur. Pour changer le dessin, il n'y a donc qu'un endroit à modifier. Une fonction nouvelle, ou une constante, est à ajouter dans « codeOuvrier ».
   - Le travailleur n'a accès ni à internet ni à la réserve : il demande à la page les images et les altitudes (outilsOuvrier d'un côté, « servir » de l'autre).
   - Un téléphone qui ne sait pas faire, ou un travailleur en panne ou muet : le même calcul se fait dans la page, un morceau à la fois, et jamais pendant un geste en 3D. */
let tourCalcul = Promise.resolve(), partMemoire = 1;               // partMemoire : avec deux travailleurs, chacun garde deux fois moins de choses
const souffler = () => tourCalcul = tourCalcul.then(async () => { do await pause(3); while (carte3D && decor.bouge?.()); });      // dans la page, avant chaque gros calcul : un seul à la fois
const enOctets = (k, genre, q) => k.convertToBlob ? k.convertToBlob({ type: genre, quality: q }) : new Promise(r => k.toBlob(r, genre, q));
const dessinerRelief = async (z, x, y) => { const M = await modele(z, x, y); if (!M) return null; const k = document.createElement("canvas"); k.width = k.height = 256; seulementRelief(k.getContext("2d", { willReadFrequently: true }), M); return k; };      // en attendant le carré complet : le relief seul

// Côté travailleur : mêmes noms que dans la page, mais chaque demande passe par un message
function outilsOuvrier() {
  let n = 0; const attendus = new Map(), etat = { onLine: true, reserve: true }, demander = (quoi, ...a) => new Promise((ok, non) => { attendus.set(++n, { ok, non }); postMessage({ r: "demande", n, quoi, a }); });
  return {
    etat, navigator: etat, repondre(m) { const q = attendus.get(m.n); attendus.delete(m.n); if (!q) return; if (m.erreur === undefined) q.ok(m.v); else q.non(new Error(m.erreur)); },
    document: { createElement: () => new OffscreenCanvas(256, 256) }, L: { Util: { template: (t, d) => t.replace(/\{ *(\w+) *\}/g, (_, c) => d[c]) } },
    chercherBlob: (url, _, insister) => demander("image", url, insister), imagesEnMemoire: { has: () => true },
    reserve: { lire: (boite, cle) => demander("lire", boite, cle) }, clesHorsLigne: { has: () => etat.reserve }, altitudesIGN: (...a) => demander("altitudes", ...a), garderMasque: (cle, b) => postMessage({ r: "masque", cle, b }),
    souffler: async fin => { if (fin) await new Promise(r => setTimeout(r, 0)); },      // le temps de lire les messages « abandonne ce carré »
  };
}
function ouvrierHiver() {
  const enCours = new Map();
  const faire = async (m, scenes) => {
    enCours.set(m.id, 1);
    try {
      const k = m.genre === "relief" ? await dessinerRelief(m.z, m.x, m.y) : await composerNeige({ scenes: () => scenes }, m.z, m.x, m.y, () => enCours.has(m.id), m.combler), octets = k?.complet ? await enOctets(k, "image/webp", .86) : null, image = k && k.transferToImageBitmap();
      postMessage({ r: "fait", id: m.id, image, octets, complet: !!k?.complet }, image ? [image] : []);
    } catch (e) { postMessage({ r: "rate", id: m.id, nom: e?.name, erreur: String(e?.message ?? e) }); } finally { enCours.delete(m.id); }
  };
  onmessage = ({ data: m }) => {
    if (m.enLigne !== undefined) { etat.onLine = m.enLigne; etat.reserve = m.reserve; }
    if (m.t === "reponse") repondre(m); else if (m.t === "abandon") enCours.delete(m.id); else if (m.t === "oublier") alentours.clear(); else if (m.t === "la") postMessage({ r: "la" }); else for (const t of m.l) faire(t, m.scenes);
  };
  try { const g = new OffscreenCanvas(2, 2).getContext("2d", { willReadFrequently: true }); g.fillStyle = "#123456"; g.fillRect(0, 0, 2, 2); postMessage({ r: g.getImageData(1, 1, 1, 1).data[1] === 0x34 ? "la" : "inapte" }); } catch { postMessage({ r: "inapte" }); }
}
function codeOuvrier(part) {
  const couches = {}; for (const id of ["photo", "mnthd", "mnshd", "mnt", "pentes"]) { const { url, zoomMin, zoomMax } = COUCHES[id]; couches[id] = { url, zoomMin, zoomMax }; }
  const constantes = { COUCHES: couches, RELIEF_LIDAR, RELIEF_MNS, RELIEF_MONDE, ZOOM_LIDAR_MINI, ZOOM_MONDE, ZOOM_RELIEF_RESERVE, TEINTE_PLATE, ZOOM_MASQUE, ZOOM_ALENTOURS, COTE, SEUIL_PAROI, ZOOM_PAROI, partMemoire: part, lecteurHiver: {}, brouillonsHiver: {} };
  const fonctions = { rampe, pixelsDe, brouillon, lirePixelsNeige, neigeVue, scenesDe, pentes, masqueNeige, neigeDuMois, neigeAutour, champNeige, modele, arbresVus, flouCarre, seulementRelief, plein, garderUn, solFin, hauteurVegetation, vegetation, pentesFines, parois, altitudesAutour, composerNeige, enOctets, dessinerRelief,
    pause, uneToile, toileVide, imageDuDessus, morceauImage, lire3D, convertir, altitudeOk, agrandirAltitudes, cleRelief, altitudesReserve, altitudesMonde, mailleSoleil };
  return "(() => {\nconst { etat, repondre, navigator, document, L, chercherBlob, imagesEnMemoire, reserve, clesHorsLigne, altitudesIGN, garderMasque, souffler } = (" + outilsOuvrier + ")();\n"
    + Object.entries(constantes).map(([n, v]) => "const " + n + " = " + JSON.stringify(v) + ";\n").join("") + Object.entries({ TON_NEIGE, TON_ROCHE, TON_FORET }).map(([n, v]) => "const " + n + " = new Uint8Array([" + v + "]);\n").join("")
    + ["masques", "alentours", "paroisVues", "solsFins", "hauteurs", "reliefsLarges"].map(n => "const " + n + " = new Map();\n").join("") + Object.entries(fonctions).map(([n, f]) => "const " + n + " = " + f + ";\n").join("") + "(" + ouvrierHiver + ")();\n})();";
}

// Côté page : la file des carrés à dessiner. Le centre de la vue passe en premier ; un carré sorti de l'écran est retiré.
const equipeHiver = {
  file: new Set(), ouvriers: [], ici: { travaux: new Map() }, enPanne: false, numero: 0, ratees: 0, A_LA_FOIS: 14, SILENCE: 6,
  // A_LA_FOIS : carrés commencés en même temps par chacun. Plus : le centre arrive plus tard ; moins : on attend internet sans rien faire
  // voulus : liste de fonctions qui disent si le carré sert encore (vide ou absente : toujours, mais sans urgence)
  commander(genre, z, x, y, voulus, combler, o) { return new Promise((ok, non) => { this.file.add({ id: ++this.numero, genre, z, x, y, voulus, combler, o, ok, non }); this.bientot(); }); },
  bientot() { this.prevu ||= setTimeout(() => { this.prevu = 0; this.distribuer(); }, 0); },      // regroupe les demandes d'un même instant, pour bien les classer
  oublier() { for (const w of this.ouvriers) w.fil.postMessage({ t: "oublier" }); },
  recruter() {
    if (this.enPanne || this.ouvriers.length) return; let u;
    try {
      if (typeof Worker !== "function" || typeof OffscreenCanvas !== "function" || !OffscreenCanvas.prototype.transferToImageBitmap || !OffscreenCanvas.prototype.convertToBlob) throw new Error("ce navigateur ne sait pas faire");
      const n = navigator.hardwareConcurrency >= 6 && !(navigator.deviceMemory < 4) ? 2 : 1; this.A_LA_FOIS = n > 1 ? 8 : 14; u = URL.createObjectURL(new Blob([codeOuvrier(1 / n)], { type: "text/javascript" }));
      for (let i = 0; i < n; i++) { const w = { fil: new Worker(u), travaux: new Map(), silence: 0, pret: false }; this.ouvriers.push(w); w.fil.onmessage = e => { w.silence = 0; w.pret = true; this.ecouter(w, e.data); }; w.fil.onerror = e => { e.preventDefault?.(); this.panne(e.message || "erreur"); }; w.fil.onmessageerror = () => this.panne("message illisible"); }
    } catch (e) { this.panne(e.message); } finally { if (u) setTimeout(() => URL.revokeObjectURL(u), 20000); }
  },
  // Panne : on ne réessaie pas avant la prochaine ouverture ; les carrés commencés reviennent dans la file et se font dans la page
  panne(pourquoi) { if (this.enPanne) return; this.enPanne = true; this.A_LA_FOIS = 6; console.info("Carte d'hiver calculée dans la page : " + pourquoi); for (const w of this.ouvriers) { w.fil.terminate(); for (const t of w.travaux.values()) this.file.add(t); } this.ouvriers = []; this.bientot(); },
  surveiller() {                                                     // toutes les 2 s tant qu'il y a du travail : un travailleur muet pendant 12 s (6 s au démarrage) est remplacé. Après 90 s sans travail, il est renvoyé : sa mémoire est rendue au téléphone
    const actif = this.file.size || this.ici.travaux.size || this.ouvriers.some(w => w.travaux.size); this.repos = actif ? 0 : (this.repos || 0) + 1;
    for (const w of this.ouvriers) if (w.travaux.size) { if (++w.silence > (w.pret ? this.SILENCE : 3)) return this.panne("le travailleur ne répond plus"); w.fil.postMessage({ t: "la" }); } else w.silence = 0;
    if (this.repos > 45) { for (const w of this.ouvriers) w.fil.terminate(); this.ouvriers = []; } if (!actif && !this.ouvriers.length) { clearInterval(this.ronde); this.ronde = 0; } else this.bientot();
  },
  distribuer() {
    const inutile = t => t.voulus?.length && t.voulus.every(f => f && !f()), renvoyer = t => t.non(new Error("abandon"));
    for (const t of this.file) if (inutile(t)) { this.file.delete(t); renvoyer(t); }
    for (const w of [...this.ouvriers, this.ici]) for (const t of w.travaux.values()) if (inutile(t)) { w.travaux.delete(t.id); w.fil?.postMessage({ t: "abandon", id: t.id }); renvoyer(t); }
    if (!this.file.size) return; this.repos = 0; this.recruter(); this.ronde ||= setInterval(() => this.surveiller(), 2000); const l = this.enPanne ? [this.ici] : this.ouvriers;
    const c = (carte3D || carte).getCenter(), s = Math.sin(c.lat * Math.PI / 180), X = c.lng / 360 + .5, Y = .5 - Math.log((1 + s) / (1 - s)) / 4 / Math.PI, ecart = (v, a, n) => Math.max(0, Math.abs(v - (a + .5) / n) - .5 / n);
    // Rangés par blocs de 2 x 2 carrés, qui partent ensemble : leurs altitudes tiennent alors en une seule demande à l'IGN (altitudesIGN)
    for (const t of this.file) t.rang = Math.hypot(ecart(X, t.x >> 1, 2 ** (t.z - 1)), ecart(Y, t.y >> 1, 2 ** (t.z - 1))) + (t.genre === "relief" ? 0 : 1) + (t.voulus?.some(Boolean) ? 0 : 2);      // le relief d'attente, puis les carrés du centre vers les bords, puis le travail de fond (zones à télécharger)
    const m = performance.now(), charge = w => { let n = 0; for (const t of w.travaux.values()) if (m - t.debut < 4000) n++; return n; };      // un carré qui attend internet depuis 4 s ne bloque plus sa place
    for (const t of [...this.file].sort((a, b) => a.rang - b.rang)) {
      if (!this.file.has(t)) continue; const e = Math.max(1, t.z - ZOOM_MASQUE), pref = l[((t.x >> e) + (t.y >> e)) % l.length], poids = w => charge(w) + (w === pref ? 0 : 2), w = l.reduce((a, b) => poids(b) < poids(a) ? b : a); if (charge(w) >= this.A_LA_FOIS) break;      // des carrés voisins au même travailleur : il a déjà la neige du coin
      this.lancer(w, [...this.file].filter(q => q.genre === t.genre && q.z === t.z && q.x >> 1 === t.x >> 1 && q.y >> 1 === t.y >> 1));
    }
  },
  lancer(w, l) {
    for (const t of l) { this.file.delete(t); t.debut = performance.now(); w.travaux.set(t.id, t); } if (w === this.ici) return l.forEach(t => this.faireIci(t));
    w.fil.postMessage({ t: "faire", l: l.map(({ id, genre, z, x, y, combler }) => ({ id, genre, z, x, y, combler })), scenes: l[0].o?.scenes(), enLigne: navigator.onLine, reserve: clesHorsLigne.size > 0 || !navigator.onLine });
  },
  faireIci(t) { const w = this.ici, fini = f => v => { if (w.travaux.delete(t.id)) f(v); this.bientot(); }; (t.genre === "relief" ? dessinerRelief(t.z, t.x, t.y) : composerNeige(t.o, t.z, t.x, t.y, () => w.travaux.has(t.id), t.combler)).then(fini(t.ok), fini(t.non)); },
  ecouter(w, m) {
    if (m.r === "la") return; if (m.r === "inapte") return this.panne("ce navigateur ne sait pas faire"); if (m.r === "demande") return this.servir(w, m); if (m.r === "masque") return garderMasque(m.cle, m.b);
    const t = w.travaux.get(m.id); if (!t) return m.image?.close(); w.travaux.delete(m.id); this.bientot();
    if (m.r === "fait") { if (m.image) { if (t.genre === "carte") m.image.complet = m.complet; if (m.octets) m.image.octets = m.octets; } return t.ok(m.image); }
    if (m.nom === "Error") return t.non(new Error(m.erreur));        // image absente, carré abandonné : comme dans la page
    if (/^(Type|Reference|Range)Error$/.test(m.nom) && ++this.ratees > 2) this.panne(m.erreur); this.ici.travaux.set(t.id, t); this.faireIci(t);      // erreur inattendue : ce carré est refait dans la page
  },
  async servir(w, { n, quoi, a }) {                                  // ce que le travailleur ne peut pas aller chercher lui-même
    try {
      await reservePrete; let v; if (quoi === "image") v = await chercherBlob(a[0], undefined, a[1]);
      else if (quoi === "altitudes") { v = await altitudesIGN(...a); v = v && v.slice(); }      // une copie part, sans retour : l'original peut servir ailleurs
      else if (a[0] === "fichiers" || clesHorsLigne.has(a[1])) v = await reserve.lire(...a);
      const q = v?.buffer || v; w.fil.postMessage({ t: "reponse", n, v, enLigne: navigator.onLine, reserve: clesHorsLigne.size > 0 || !navigator.onLine }, q instanceof ArrayBuffer ? [q] : []);
    } catch (e) { w.fil.postMessage({ t: "reponse", n, erreur: String(e?.message ?? e) }); }
  },
};
let ordreHiver = null, minuterieHiver; const RENDU_HIVER = "hiver4", MAX_HIVER = 1200, carresHiver = new Map(), finisHiver = new Map();
function carreHiver(o, z, x, y, utile) {
  const combler = reglages.comblerNeige !== false, cle = [RENDU_HIVER, combler ? 1 : 0, z, x, y].join("/") + "-" + scenesDe(o, z, x, y).map(f => (f.carre || "") + f.jour).join("+");
  const zone = cleHiver(z, x, y); if (reglages.comblerNeige !== false && (clesHorsLigne.has(zone) || !navigator.onLine)) {      // d'abord ce qui a été téléchargé avec une zone ; plus près que le dernier zoom gardé : on agrandit
    for (let e = 0; e <= 5 && z - e >= 10; e++) { const c = cleHiver(z - e, x >> e, y >> e); if (!clesHorsLigne.has(c)) { if (navigator.onLine) break; continue; } const m = 2 ** e, t = 256 / m; return (async () => { const im = await createImageBitmap(await reserve.lire("images", c)), k = uneToile({ img: im, sx: (x % m) * t, sy: (y % m) * t, s: t }).k; k.complet = true; finisHiver.set([z, x, y].join("/"), k); if (finisHiver.size > 120) finisHiver.delete(finisHiver.keys().next().value); return k; })(); }
  }
  if (carresHiver.has(cle)) { const p = carresHiver.get(cle); carresHiver.delete(cle); carresHiver.set(cle, p); p.voulus.push(utile); return p.catch(e => { if (e.message !== "abandon") throw e; return carreHiver(o, z, x, y, utile); }); }      // abandonné par la vue d'avant, mais utile ici
  const voulus = [utile], p = (async () => {
    const garde = await reserve.lire("fichiers", cle).catch(() => null); if (garde) try { const im = await createImageBitmap(garde); im.octets = garde; return im; } catch { /* on refait */ }
    const k = await equipeHiver.commander("carte", z, x, y, voulus, combler, o); if (k.complet) garderHiver(cle, k); return k;
  })();
  p.voulus = voulus; carresHiver.set(cle, p); if (carresHiver.size > 120) carresHiver.delete(carresHiver.keys().next().value);
  p.then(k => { const c = z + "/" + x + "/" + y; finisHiver.delete(c); finisHiver.set(c, k); if (finisHiver.size > 120) finisHiver.delete(finisHiver.keys().next().value); if (!k.complet && k.complet !== undefined) carresHiver.delete(cle); }, () => carresHiver.delete(cle)); return p;
}
const octetsHiver = async k => k.octets || enOctets(k.getContext ? k : uneToile({ img: k, sx: 0, sy: 0, s: 256 }).k, "image/webp", .86);      // l'image à ranger : souvent déjà prête, faite par le travailleur
async function garderHiver(cle, k) {
  try { const b = await octetsHiver(k); if (!b) return; ordreHiver ??= reserve.lire("fichiers", "hiver-ordre").then(l => l || []); const l = await ordreHiver; await reserve.ecrire("fichiers", cle, b); l.push(cle);
    while (l.length > MAX_HIVER) { const v = l.shift(); await reserve.faire("fichiers", "readwrite", q => { q.delete(v); }); } clearTimeout(minuterieHiver); minuterieHiver = setTimeout(() => reserve.ecrire("fichiers", "hiver-ordre", l).catch(() => {}), 1500); } catch { /* mémoire pleine : on s'en passe */ }
}
// En attendant le carré net : le même endroit déjà dessiné à un autre zoom, agrandi ou réduit
function apercuHiver(g, z, x, y) {
  for (let e = 1; e <= 5; e++) { const k = finisHiver.get([z - e, x >> e, y >> e].join("/")); if (k) { const n = 2 ** e, t = 256 / n; g.drawImage(k, (x % n) * t, (y % n) * t, t, t, 0, 0, 256, 256); return true; } }
  const f = [0, 1, 2, 3].map(i => finisHiver.get([z + 1, 2 * x + (i & 1), 2 * y + (i >> 1)].join("/"))); if (!f.every(Boolean)) return false; f.forEach((k, i) => g.drawImage(k, (i & 1) * 128, (i >> 1) * 128, 128, 128)); return true;
}
const CoucheNeige = L.GridLayer.extend({
  createTile({ x, y, z }, fini) {
    const t = document.createElement("canvas"); t.width = t.height = 256;
    let rendu = false; const montrer1 = e => { if (!rendu) { rendu = true; fini(e, t); } }, vue = apercuHiver(t.getContext("2d"), z, x, y), carre = [z, x, y].join(":"); (this.vifs ||= new Set()).add(carre);
    if (!this.ecoute) { this.ecoute = true; this.on("tileunload", e => { this.vifs.delete([e.coords.z, e.coords.x, e.coords.y].join(":")); equipeHiver.bientot(); }); }
    if (vue) setTimeout(montrer1, 0); const utile = () => this.vifs.has(carre), tout = carreHiver(this.options, z, x, y, utile);
    if (!vue) equipeHiver.commander("relief", z, x, y, [() => !rendu && utile()]).then(k => { if (rendu || !k) return; t.getContext("2d").drawImage(k, 0, 0); montrer1(null); }).catch(() => {});
    this.enCours = (this.enCours || 0) + 1; tout.then(k => { t.getContext("2d").drawImage(k, 0, 0); montrer1(null); }, e => montrer1(vue ? null : e)).finally(() => { if (!--this.enCours) this.fire("neigefinie"); }); return t;
  },
});

/* Couche satellite d'hiver : cherche les dates dégagées pour la zone affichée, puis affiche celle qui est choisie */
const CoucheHiver = L.LayerGroup.extend({
  initialize(options, etat, choix) {
    L.LayerGroup.prototype.initialize.call(this); this.o = options; this.etat = etat; this.choix = choix; this.scenes = []; this.zone = null; this.numero = 0;
    choix.onchange = () => { this.date = choix.value; this.choisie = true; this.afficher(); };
  },
  onAdd(c) { L.LayerGroup.prototype.onAdd.call(this, c); c.on("moveend", this.verifier, this); this.verifier(); },
  onRemove(c) { c.off("moveend", this.verifier, this); this.numero++; L.LayerGroup.prototype.onRemove.call(this, c); },
  setOpacity(v) { this.o.opacity = v; this.eachLayer(l => l.setOpacity(v)); },
  setZIndex(v) { this.o.zIndex = v; this.eachLayer(l => l.setZIndex(v)); },
  dire(t, ko) { this.etat.textContent = t; this.etat.classList.toggle("ko", !!ko); },
  async verifier() {
    if (carte.getZoom() < 9) return this.dire("zoome pour charger");
    if (this.zone && this.zone.contains(carte.getBounds())) return this.dire("");
    const n = ++this.numero, z = carte.getBounds().pad(.5), auj = new Date(), an = auj.getFullYear() - (auj.getMonth() < 11 ? 1 : 0);
    const bbox = [z.getWest(), z.getSouth(), z.getEast(), z.getNorth()].map(v => v.toFixed(3)).join(",");
    this.dire("recherche…");
    try {
      // cet hiver et le précédent ; les scènes arrivent de la moins à la plus nuageuse
      const lots = await Promise.all([an, an - 1].map(a => fetch(PC + "stac/v1/search?collections=sentinel-2-l2a&limit=100&sortby=eo:cloud_cover&fields=id,bbox,properties.datetime,properties.eo:cloud_cover&bbox=" + bbox + "&datetime=" + a + "-12-01/" + (a + 1) + "-04-30")
        .then(rep => { if (!rep.ok) throw new Error(rep.status); return rep.json(); })));
      if (n !== this.numero) return;
      this.scenes = lots.flatMap(l => l.features).map(f => ({ id: f.id, date: f.properties.datetime.slice(0, 10), nuages: f.properties["eo:cloud_cover"], bbox: f.bbox }))
        .filter(f => f.nuages <= NUAGES_MAX && MOIS_HIVER.includes(+f.date.slice(5, 7)));
      this.zone = z; this.proposer(); await this.afficher();
    } catch { if (n === this.numero) this.dire("ne répond pas", true); }
  },
  proposer() {
    const c = carte.getCenter(), dates = new Map();
    for (const f of this.scenes) { const [o, s, e, no] = f.bbox; if (c.lng >= o && c.lng <= e && c.lat >= s && c.lat <= no) dates.set(f.date, Math.min(f.nuages, dates.get(f.date) ?? 100)); }
    // Par défaut : la date la plus récente sans nuage ; à défaut, la plus récente presque dégagée, puis la moins nuageuse
    if (!this.choisie || !dates.has(this.date)) { const tri = [...dates].sort((a, b) => b[0].localeCompare(a[0])); this.date = (tri.find(d => Math.round(d[1]) === 0) || tri.find(d => d[1] <= 5) || tri.sort((a, b) => a[1] - b[1])[0] || [])[0]; this.choisie = false; }
    this.choix.replaceChildren(...[...dates].sort((a, b) => b[0].localeCompare(a[0])).map(([d, n]) => {
      const o = el("option", new Date(d + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) + ", nuages " + Math.round(n) + " %" + (n > 25 ? " (partiel)" : "")); o.value = d; return o;
    }));
    if (this.date) this.choix.value = this.date; this.choix.disabled = !dates.size;
  },
  async afficher() {
    const n = ++this.numero; if (!this.date) { this.clearLayers(); return this.dire("aucune image dégagée"); }
    this.dire("chargement…");
    const scenes = this.scenes.filter(f => f.date === this.date);
    const demander = (f, rendu) => fetch(PC + "data/v1/item/tilejson.json?collection=sentinel-2-l2a&item=" + f.id + rendu + "&nodata=0&format=png").then(rep => rep.ok ? rep.json() : null).catch(() => null), VRAIES = "&assets=visual&asset_bidx=visual%7C1%2C2%2C3";
    const modeles = await Promise.all(scenes.map(f => demander(f, VRAIES)));
    if (n !== this.numero) return; this.clearLayers();
    let bonnes = 0, ratees = 0;
    modeles.forEach((m, i) => { if (!m) return; const [o, s, e, no] = scenes[i].bbox;
      const t = new CoucheRapide(m.tiles[0], { sansAvance: true, minZoom: 9, maxZoom: 18, maxNativeZoom: 14, bounds: [[s, o], [no, e]], opacity: this.o.opacity, zIndex: this.o.zIndex, attribution: "Copernicus Sentinel-2, Microsoft Planetary Computer" });
      t.on("tileload", () => bonnes++).on("tileerror", () => ratees++).on("load", () => this.dire(ratees && !bonnes ? "ne répond pas" : "", ratees && !bonnes));
      this.addLayer(t); });
    if (!modeles.some(Boolean)) this.dire("ne répond pas", true);
  },
});

/* Photo hiver : une seule neige, celle de PERIODE_NEIGE. Pour chaque carré du satellite (110 km), le passage le plus dégagé et les 2 qui montrent le plus de surface enneigée ; leurs adresses sont gardées dans le téléphone. */
const CARRES_NEIGE = "neige-" + PERIODE_NEIGE.join("-"); try { localStorage.removeItem("skirando.neige-2026-03"); } catch { }
function choisirPassages(l) {                                        // l : passages d'un même carré ; une seule image par jour
  const jours = new Map(); for (const f of [...l].sort((a, b) => b.neige - a.neige)) if (!jours.has(f.jour)) jours.set(f.jour, f);
  const q = [...jours.values()], clair = q.filter(f => f.vide < 20 && f.neige > 0).sort((a, b) => a.nuages - b.nuages)[0] || q[0]; return [clair, ...q.filter(f => f !== clair)].slice(0, PASSAGES_NEIGE);
}
const CouchePhotoHiver = L.LayerGroup.extend({
  initialize(options, etat) { L.LayerGroup.prototype.initialize.call(this); this.o = options; this.etat = etat; this.numero = 0; this.carres = memoire.lire(CARRES_NEIGE, {}); this.faites = []; },
  preparer() { return this.image ||= new CoucheNeige({ scenes: () => Object.values(this.carres).flat(), minZoom: 9, maxZoom: 18, attribution: "Copernicus Sentinel-2, Microsoft Planetary Computer" }).on("loading", () => this.dire("neige…")).on("neigefinie", () => this.dire("")); },
  onAdd(c) { L.LayerGroup.prototype.onAdd.call(this, c); this.preparer(); this.image.setOpacity(this.o.opacity); if (this.o.zIndex != null) this.image.setZIndex(this.o.zIndex); c.on("moveend", this.verifier, this); this.verifier(); },
  onRemove(c) { c.off("moveend", this.verifier, this); this.numero++; this.clearLayers(); L.LayerGroup.prototype.onRemove.call(this, c); },
  setOpacity(v) { this.o.opacity = v; this.image?.setOpacity(v); },
  setZIndex(v) { this.o.zIndex = v; this.image?.setZIndex(v); },
  dire(t, ko) { this.etat.textContent = t; this.etat.classList.toggle("ko", !!ko); },
  poser() { if (this._map && !this.hasLayer(this.image) && Object.keys(this.carres).length) this.addLayer(this.image); },
  async verifier(e, zone) {                                          // zone : les passages d'une zone à télécharger, sans toucher à la vue
    if (!zone && carte.getZoom() < 9) return this.dire("zoome pour charger"); const vue = zone || carte.getBounds();
    if (this.faites.some(z => z.contains(vue))) { this.poser(); return this.dire(""); }
    this.poser(); const n = ++this.numero, z = vue.pad(.5), bbox = [z.getWest(), z.getSouth(), z.getEast(), z.getNorth()].map(v => v.toFixed(3)).join(",");
    if (!Object.keys(this.carres).length) this.dire("recherche…");
    try {
      const rep = await fetch(PC + "stac/v1/search?collections=sentinel-2-l2a&limit=250&sortby=eo:cloud_cover&fields=id,bbox,properties.datetime,properties.eo:cloud_cover,properties.s2:nodata_pixel_percentage,properties.s2:snow_ice_percentage&bbox=" + bbox + "&datetime=" + PERIODE_NEIGE.join("/")); if (!rep.ok) throw new Error(rep.status);
      const par = new Map(); for (const f of (await rep.json()).features) { const c = (f.id.match(/_T(\d\d[A-Z]{3})_/) || [])[1] || f.bbox.join(), q = f.properties; if (!par.has(c)) par.set(c, []); const vide = q["s2:nodata_pixel_percentage"] || 0; par.get(c).push({ id: f.id, bbox: f.bbox, jour: q.datetime.slice(0, 10), nuages: q["eo:cloud_cover"], vide, neige: (q["s2:snow_ice_percentage"] || 0) * (1 - vide / 100) }); }
      const url = (id, r) => fetch(PC + "data/v1/item/tilejson.json?collection=sentinel-2-l2a&item=" + id + r + "&nodata=0&format=png").then(q => q.ok ? q.json() : null).then(j => j?.tiles[0] || null).catch(() => null); let neuf = false;
      await Promise.all([...par].filter(([c]) => !this.carres[c]).map(async ([c, l]) => { const bons = await Promise.all(choisirPassages(l).map(async (f, rang) => ({ carre: c, bbox: f.bbox, jour: f.jour, score: rang, bandes: await url(f.id, "&assets=B11&assets=B03&assets=B08&rescale=1000%2C11000"), visuel: null }))), ok = bons.filter(f => f.bandes); if (ok.length) { this.carres[c] = ok; neuf = true; } }));
      if (neuf) { memoire.ecrire(CARRES_NEIGE, this.carres); alentours.clear(); equipeHiver.oublier(); } if (!par.size) { if (n === this.numero) this.dire("aucune image", true); return; }
      this.faites.push(z); const deja = this.hasLayer(this.image); this.poser(); if (neuf && deja) this.image.redraw(); if (n === this.numero) this.dire(Object.keys(this.carres).length ? "" : "ne répond pas", !Object.keys(this.carres).length);
    } catch { if (n === this.numero) Object.keys(this.carres).length ? this.dire("") : this.dire("ne répond pas", true); }
  },
});

setTimeout(() => { const c = cartes?.photohiver?.couche; if (c && navigator.onLine && carte.getZoom() >= 9 && !carte.hasLayer(c)) c.verifier(true); }, 6000);      // au repos : la liste des passages est déjà là quand on choisit la couche

