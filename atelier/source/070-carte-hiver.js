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
  a.set(h); flouCarre(a, 1);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const u = Math.min(253, Math.max(2, i)), v = Math.min(253, Math.max(2, j)); t[j * 256 + i] = Math.atan(Math.sqrt((a[v * 256 + u + 1] - a[v * 256 + u - 1]) ** 2 + (a[(v + 1) * 256 + u] - a[(v - 1) * 256 + u]) ** 2) / (2 * m)) * 180 / Math.PI; }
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
async function champNeige(o, z, x, y, zMax, metres) {                // le champ lissé, prêt à être étiré à n'importe quel zoom
  const Z = Math.min(z, zMax), m = 2 ** (z - Z), u0 = (x % m) / m, v0 = (y % m) / m, b = (Math.ceil(metres / mailleSoleil(Z, Math.floor(y / m))) + 2) / 256, c = await neigeAutour(o, Z, Math.floor(x / m), Math.floor(y / m), [u0 < b, u0 + 1 / m > 1 - b, v0 < b, v0 + 1 / m > 1 - b], metres);
  return (A, nom) => { const T = c[A]; return etirer((i, j) => T[(j + 1) * COTE + i + 1], z - Z, x, y, nom); };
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
const TON_NEIGE = degrade([[0, [126, 137, 156]], [70, [163, 175, 195]], [130, [205, 214, 228]], [TEINTE_PLATE, [240, 245, 252]], [255, [255, 255, 255]]]), TON_ROCHE = degrade([[0, [70, 70, 80]], [90, [101, 98, 102]], [TEINTE_PLATE, [148, 139, 131]], [255, [196, 185, 173]]]), TON_FORET = degrade([[0, [40, 52, 49]], [90, [54, 68, 61]], [TEINTE_PLATE, [78, 94, 81]], [255, [100, 116, 100]]]), TON_SOUSBOIS = degrade([[0, [54, 69, 69]], [90, [74, 91, 88]], [TEINTE_PLATE, [107, 126, 118]], [255, [146, 162, 153]]]);
function flouCarre(A, R) { const L = brouillon("ligne", 257); for (const [pas, saut] of [[1, 256], [256, 1]]) for (let b = 0; b < 256; b++) { const d = b * saut; L[0] = 0; for (let i = 0; i < 256; i++) L[i + 1] = L[i] + A[d + i * pas]; for (let i = 0; i < 256; i++) { const h = Math.min(256, i + R + 1), g = Math.max(0, i - R); A[d + i * pas] = (L[h] - L[g]) / (h - g); } } return A; }
const seulementRelief = (g, M) => { const im = g.createImageData(256, 256), p = im.data; for (let c = 0, i = 0; c < 65536; c++, i += 4) { const k = M[c] * 3; p[i] = TON_NEIGE[k]; p[i + 1] = TON_NEIGE[k + 1]; p[i + 2] = TON_NEIGE[k + 2]; p[i + 3] = 255; } g.putImageData(im, 0, 0); };
/* Parois : au-dessus de SEUIL_PAROI degrés, c'est du rocher. Renvoie 0 à 1 : 0 sous 48°, 0,5 à 60°, 1 à 72°.
   De près (zoom 14 et plus) : pente mesurée sur le LiDAR HD. De loin : pente du relief mondial, qui adoucit les parois, d'où un seuil plus bas (54°, calé sur deux dalles LiDAR HD de Chamonix : même surface de rocher que 60° mesurés de près).
   La carte des pentes de l'IGN sert de garde-fou : pas de paroi là où elle voit moins de 45° (violet). */
const SEUIL_PAROI = 60, ZOOM_PAROI = 14, paroisVues = new Map();
const plein = a => { if (a) for (let i = 0; i < a.length; i++) if (!altitudeOk(a[i])) return false; return !!a; }, garderUn = (m, k, f, max) => { if (m.has(k)) return m.get(k); const p = f().catch(() => null); m.set(k, p); p.then(v => { if (!v) m.delete(k); }); if (m.size > max * partMemoire) m.delete(m.keys().next().value); return p; };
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
  const [h, sol] = await Promise.all([lire(RELIEF_MNS), solFin(Z, X, Y)]); if (!h || !sol) return null; await souffler();
  const t = new Float32Array(65536); for (let c = 0; c < 65536; c++) t[c] = rampe(h[c] - sol[c], 3, 5); const d = flouCarre(Float32Array.from(t), 1); for (let c = 0; c < 65536; c++) t[c] = Math.max(t[c], rampe(d[c], .2, .5)); t.h = new Uint8Array(65536); for (let c = 0; c < 65536; c++) t.h[c] = Math.min(250, Math.max(0, (h[c] - sol[c]) * 4)); return t;      // une forêt serrée se ferme, un arbre isolé reste isolé
}, 60);
async function vegetation(z, x, y) { if (z < ZOOM_LIDAR_MINI) return null; const Z = Math.min(z, ZOOM_PAROI), e = z - Z, l = await autourDe((X, Y) => hauteurVegetation(Z, X, Y), e, x, y, e > 1 ? 1 : 0); return l && (e ? etirer(celluleDe(l), e, x, y) : l[4]); }      // au zoom 15, le bord ne se voit pas : le carré d'à côté est inutile
function pentesFines(Z, X, Y) {
  const k = Z + "/" + X + "/" + Y; if (paroisVues.has(k)) return paroisVues.get(k);
  const p = (async () => {
    const a = await solFin(Z, X, Y); if (!a) return null; await souffler();
    const m = mailleSoleil(Z, Y), d = Math.max(1, Math.round(5 / m)), h = flouCarre(Float32Array.from(a), 1), t = new Float32Array(65536);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const u = Math.min(254 - d, Math.max(d + 1, i)), v = Math.min(254 - d, Math.max(d + 1, j)); t[j * 256 + i] = Math.atan(Math.sqrt((h[v * 256 + u + d] - h[v * 256 + u - d]) ** 2 + (h[(v + d) * 256 + u] - h[(v - d) * 256 + u]) ** 2) / (2 * d * m)) * 180 / Math.PI; }
    return t;
  })().catch(() => null);
  paroisVues.set(k, p); p.then(t => { if (!t) paroisVues.delete(k); }); if (paroisVues.size > 60 * partMemoire) paroisVues.delete(paroisVues.keys().next().value); return p;
}
async function parois(z, x, y, maille) {
  if (z < 10) return null; const Z = Math.min(z, ZOOM_PAROI), e = z - Z;
  const [im, fine] = await Promise.all([morceauImage(COUCHES.pentes.url, 0, COUCHES.pentes.zoomMax, z, x, y, true).catch(() => null), z >= 14 ? autourDe((a, b) => pentesFines(Z, a, b), e, x, y, e > 2 ? 1 : 0) : null]), large = fine ? null : await pentes(z, x, y).catch(() => null);      // la pente du relief mondial ne sert que si le LiDAR manque
  await souffler(); let raide = null; if (im) { const q = pixelsDe(im); raide = new Float32Array(65536); for (let c = 0, i = 0; c < 65536; c++, i += 4) if (q[i + 3] >= 60 && q[i + 2] > q[i + 1] + 18 && q[i + 2] > q[i] - 25) raide[c] = 1; flouCarre(raide, Math.max(1, Math.round(4 / maille))); }
  const p = fine ? e ? etirer(celluleDe(fine), e, x, y) : fine[4] : large?.t; if (!p) return raide && raide.map(v => v * .5);
  const s = fine ? SEUIL_PAROI - 1 : 54, t = new Float32Array(65536); for (let c = 0; c < 65536; c++) t[c] = Math.min(1, Math.max(0, .5 + (p[c] - s) / 24)) * (raide ? rampe(raide[c], .2, .6) : 1); return t;
}
const reliefsLarges = new Map();
async function altitudesAutour(z, x, y) { const Z = Math.min(z, ZOOM_MONDE), m = 2 ** (z - Z), X = Math.floor(x / m), Y = Math.floor(y / m), a = await garderUn(reliefsLarges, [Z, X, Y].join("/"), () => altitudesMonde(Z, X, Y).catch(() => altitudesReserve(Z, X, Y)), 12); return a && ((i, j) => a[Math.floor(((y % m) * 256 + j) / m) * 256 + Math.floor(((x % m) * 256 + i) / m)]); }
/* DE PRÈS : lire un quadrillage large (altitudes, photo vue de loin) à la finesse de l'écran.
   Un carré de zoom 17 tient dans 32 points d'un carré de zoom 14. Agrandi tout seul, il laisserait voir ses points, et une cassure à son bord.
   « autourDe » prend donc aussi le carré d'à côté quand on touche le bord, et « etirer » fait passer une courbe souple par les points. */
const autourDe = (lire, e, x, y, pres = 1) => {                      // les 9 carrés larges, de haut en bas ; vide : pas utile ici. pres : nombre de points voisins nécessaires
  const n = 2 ** e, X = x >> e, Y = y >> e, c = 256 / n, a = (x % n) * c, b = (y % n) * c, utile = (v, k) => k === 1 || (e > 0 && (k ? v + c > 256 - pres : v < pres));
  return Promise.all(Array.from({ length: 9 }, (_, i) => utile(a, i % 3) && utile(b, Math.floor(i / 3)) ? lire(X - 1 + i % 3, Y - 1 + Math.floor(i / 3)) : null)).then(l => l[4] && l);
};
const celluleDe = l => (i, j) => {                                   // un point du quadrillage, même un peu dehors
  if (i >= 0 && j >= 0 && i < 256 && j < 256) return l[4][j * 256 + i]; const v = l[(j < 0 ? 0 : j > 255 ? 6 : 3) + (i < 0 ? 0 : i > 255 ? 2 : 1)];
  return v ? v[(j & 255) * 256 + (i & 255)] : l[4][Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))];
};
function etirer(cellule, e, x, y, nom) {                             // nom : tableau de travail à réutiliser tout de suite ; sans nom : un tableau neuf, qu'on peut garder
  const n = 2 ** e, t = nom ? brouillon(nom) : new Float32Array(65536), a = (x % n) * 256 / n, b = (y % n) * 256 / n, h = Math.ceil(256 / n) + 2, T = brouillon("etirer" + h, 256 * h), L = brouillon("rangee" + h, h), P = brouillon("poids", 768), I = brouillon("rang", 256);
  for (let i = 0; i < 256; i++) { const u = (i + .5) / n - .5, r = Math.round(u), d = u - r; I[i] = r; P[3 * i] = .5 * (.5 - d) ** 2; P[3 * i + 1] = .75 - d * d; P[3 * i + 2] = .5 * (.5 + d) ** 2; }
  for (let j = 0; j < h; j++) { for (let k = 0; k < h; k++) L[k] = cellule(a + k - 1, b + j - 1); for (let i = 0; i < 256; i++) { const r = I[i], p = 3 * i; T[j * 256 + i] = L[r] * P[p] + L[r + 1] * P[p + 1] + L[r + 2] * P[p + 2]; } }
  for (let j = 0; j < 256; j++) { const r = I[j] * 256, p0 = P[3 * j], p1 = P[3 * j + 1], p2 = P[3 * j + 2]; for (let i = 0, c = j * 256; i < 256; i++, c++) t[c] = T[r + i] * p0 + T[r + 256 + i] * p1 + T[r + 512 + i] * p2; }
  return t;
}
/* Ce qui est « normal » sur 40 m autour d'un point : la clarté moyenne de la photo, et la part de sol cachée par les arbres (sombre et vert).
   Lu sur la photo de zoom 13 (points de 13 m), la même pour tous les petits carrés : pas de couture entre eux. */
const TROUEES = [.14, .16], TONS_PLAT = [[48, 65, 59], [108, 100, 94], [47, 75, 64]], GRAIN_LOIN = .2, NU_MOYEN = .2, TONS_LOIN = [[88, 97, 92], [124, 138, 142], [124, 119, 113], [182, 180, 181]], ZOOM_LARGE = 13, photosLarges = new Map(), modelesLarges = new Map();
const photoLarge = (X, Y) => garderUn(photosLarges, X + "/" + Y, async () => {
  const im = await morceauImage(COUCHES.photo.url, 0, COUCHES.photo.zoomMax, ZOOM_LARGE, X, Y, true).catch(() => null); if (!im) { setTimeout(() => photosLarges.delete(X + "/" + Y), 60000); return {}; }      // absente : on ne la redemande pas avant une minute
  const q = pixelsDe(im), l = new Float32Array(65536), a = new Float32Array(65536), f = new Float32Array(65536);
  for (let c = 0, i = 0; c < 65536; c++, i += 4) { l[c] = .3 * q[i] + .59 * q[i + 1] + .11 * q[i + 2]; a[c] = (1 - rampe(l[c], 80, 112)) * rampe(q[i + 1] - q[i], -4, 2); f[c] = partNue(l[c], q[i], q[i + 1], q[i + 2]); }
  const v = new Float32Array(65536), haut = await garderUn(reliefsLarges, [ZOOM_MONDE, X, Y].join("/"), () => altitudesMonde(ZOOM_MONDE, X, Y).catch(() => altitudesReserve(ZOOM_MONDE, X, Y)), 12); for (let c = 0; c < 65536; c++) v[c] = f[c] * (haut ? 1 - rampe(haut[c], 850, 1050) : 1);      // v, pour la carte à plat : la photo se trompe souvent d'espèce, donc au-dessus de 1 000 m, conifères sauf avis contraire de l'inventaire
  const bois = (await reserveCimes.fond(X << 3, Y << 3).catch(() => null))?.bois; if (bois) { const g = new Uint8Array(bois), x0 = (X & 1) * 256, y0 = (Y & 1) * 256; for (let c = 0; c < 65536; c++) { const nu = NU_INVENTAIRE[g[(y0 + (c >> 8)) * 512 + x0 + (c & 255)] & 15]; if (nu >= 0) { f[c] = nu; v[c] = nu === .7 ? .5 : nu; } } }      // l'inventaire forestier, plus sûr que la photo
  return { l, a, f, v, sur: !!bois };
}, 24);
async function photoAutour(z, x, y) {                                // renvoie deux lecteurs de points déjà lissés : l (clarté), a (arbres)
  const e = z - ZOOM_LARGE, n = 2 ** e, R = 2, l = await autourDe(photoLarge, e, x, y, R + 1); if (!l?.[4].l) return null;
  const h = 256 / n + 2, a = (x % n) * 256 / n - 1, b = (y % n) * 256 / n - 1, g = h + 2 * R, C = new Float32Array(g * h), lisser = nom => {
    const lu = celluleDe(l.map(v => v && v[nom])), D = new Float32Array(h * h);
    for (let j = 0; j < g; j++) { let s = 0; for (let k = 0; k < 2 * R; k++) s += lu(a + k - R, b + j - R); for (let i = 0; i < h; i++) { s += lu(a + i + R, b + j - R); C[j * h + i] = s; s -= lu(a + i - R, b + j - R); } }
    for (let i = 0; i < h; i++) { let s = 0; for (let k = 0; k < 2 * R; k++) s += C[k * h + i]; for (let j = 0; j < h; j++) { s += C[(j + 2 * R) * h + i]; D[j * h + i] = s / (2 * R + 1) ** 2; s -= C[j * h + i]; } }
    return (i, j) => D[(j - b) * h + i - a];
  };
  return { l: lisser("l"), a: lisser("a"), f: lisser("f"), v: lisser("v"), e, sur: !!l[4].sur };
}
// Teinte moyenne du relief ombré autour d'un point (20 m) : l'écart à cette moyenne montre les bosses et les ressauts. Sans les voisins : c'est une moyenne, le bord ne se voit pas
const modeleAutour = (z, x, y) => autourDe((X, Y) => garderUn(modelesLarges, X + "/" + Y, () => modele(ZOOM_PAROI, X, Y), 24), z - ZOOM_PAROI, x, y, 0).then(l => l && celluleDe(l));

/* LE MOTIF DE LA FORÊT VUE DE LOIN : une petite image de points, dessinée une seule fois par travailleur, puis répétée partout (ses bords se raccordent).
   rang : de 0 à 1, réparti également ; en dessous de la part de trouées, le point est une trouée enneigée, au-dessus c'est un arbre. jour : éclairage de l'arbre, de -1 à 1. */
const motifForet = {
  pret() {
    if (this.rang) return this; const N = 65536, b = new Float32Array(N), q = new Float32Array(N), compte = new Uint32Array(1024); this.rang = new Float32Array(N); this.jour = new Float32Array(N);
    for (let c = 0; c < N; c++) b[c] = grainDuPoint(c & 255, c >> 8);
    for (let c = 0; c < N; c++) { const i = c & 255, j = c & 65280, d = i + 1 & 255, h = c - 256 & 65280, s = c + 256 & 65280; q[c] = .5 * b[c] + .2 * (b[j + d] + b[s + i]) + .1 * b[s + d]; this.jour[c] = Math.min(1, Math.max(-1, 1.5 * (b[c] - .5 * (b[h + i] + b[j + (i + 255 & 255)])))); compte[q[c] * 1023 | 0]++; }
    let n = 0; for (let k = 0; k < 1024; k++) { n += compte[k]; compte[k] = n; } for (let c = 0; c < N; c++) this.rang[c] = compte[q[c] * 1023 | 0] / N; return this;
  },
};
/* NEIGE SOUS LES ARBRES. Au milieu d'une forêt serrée, le satellite ne voit pas le sol : il n'y compte aucune neige, qu'il y en ait ou non, et la forêt se couvrait de taches floues.
   On regarde donc les endroits découverts des environs (clairières, pistes, prés), à 400 m, puis à 2 km s'il y en a peu, en tenant compte de l'altitude : une droite « part de neige selon l'altitude » est ajustée sur ces points.
   Aucun endroit découvert, ou aucun enneigé : pas de neige sous les arbres non plus. */
const vuSousBois = (o, z, X, Y) => {                                 // un carré de zoom 10 : neige vue, part cachée par les arbres (photo), altitude
  const cle = ["vu", z, X, Y].join("|"); if (alentours.has(cle)) return alentours.get(cle);
  const p = (async () => {
    const [t, im, h] = await Promise.all([neigeDuMois(o, z, X, Y), morceauImage(COUCHES.photo.url, 0, COUCHES.photo.zoomMax, z, X, Y, true).catch(() => null), altitudesMonde(z, X, Y).catch(() => altitudesReserve(z, X, Y))]); if (!im || !h) return null; const q = pixelsDe(im), a = new Float32Array(65536);
    for (let c = 0, i = 0; c < 65536; c++, i += 4) a[c] = (1 - rampe(.3 * q[i] + .59 * q[i + 1] + .11 * q[i + 2], 80, 112)) * rampe(q[i + 1] - q[i], -4, 2); return { ...t, a, h };
  })().catch(() => null); alentours.set(cle, p); p.then(v => { if (!v) setTimeout(() => alentours.delete(cle), 60000); }); return p;
};
/* Calculé seulement pour le morceau utile : au plus un carré de zoom 13, soit 32 points de côté. Le résultat en un point ne dépend que des mesures autour, donc pas de couture entre morceaux. */
function neigeSousBois(o, z, x, y) {                                 // z : de 10 à 13. Champ aux points du zoom 10 (110 m), avec 1 point de marge
  const cle = ["bois", z, x, y].join("|"); if (alentours.has(cle)) return alentours.get(cle);
  const p = (async () => {
    const Z = Math.min(z, ZOOM_ALENTOURS), e = z - Z, k = 2 ** e, N = 256 / k, X = x >> e, Y = y >> e, x0 = (x % k) * N, y0 = (y % k) * N, m = mailleSoleil(Z, Y), R = Math.max(2, Math.round(2000 / m)), r = Math.max(1, Math.round(400 / m)), g = R + 1, n = N + 2 * g, utile = (v, q) => q === 0 ? v < g : q === 1 || v + N > 256 - g;
    const l = await Promise.all(Array.from({ length: 9 }, (_, i) => utile(x0, i % 3) && utile(y0, Math.floor(i / 3)) ? vuSousBois(o, Z, X - 1 + i % 3, Y - 1 + Math.floor(i / 3)) : null)); if (!l[4]) throw new Error("absent");
    // sommes sur les points découverts : poids, neige, altitude, et leurs produits (altitudes en km, pour garder des nombres simples)
    const S = Array.from({ length: 5 }, () => new Float32Array(n * n)); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = i - g + x0 + 256, b = j - g + y0 + 256, t = l[(b >> 8) * 3 + (a >> 8)], c = (b & 255) * 256 + (a & 255), q = j * n + i; if (!t || !t.vu[c]) continue; const w = (1 - t.d[c]) * (1 - t.a[c]) ** 2, h = t.h[c] / 1000, s = t.n[c]; S[0][q] = w; S[1][q] = w * s; S[2][q] = w * h; S[3][q] = w * h * h; S[4][q] = w * h * s; }
    const L = new Float32Array(n + 1), flou = (A, r) => { const B = Float32Array.from(A); for (const [pas, saut] of [[1, n], [n, 1]]) for (let b = 0; b < n; b++) { const d = b * saut; for (let a = 0; a < n; a++) L[a + 1] = L[a] + B[d + a * pas]; for (let a = 0; a < n; a++) B[d + a * pas] = (L[Math.min(n, a + r + 1)] - L[Math.max(0, a - r)]) / (2 * r + 1); } return B; };
    const P = S.map(A => flou(A, r)), G = S.map(A => flou(A, R)), C = N + 2, F = new Float32Array(C * C), borner = v => Math.min(255, Math.max(0, v));
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      const c = (j + g - 1) * n + i + g - 1, h = l[4].h[borner(y0 + j - 1) * 256 + borner(x0 + i - 1)] / 1000, [w, s, a, aa, as] = P.map((A, q) => A[c] + .12 * G[q][c]); if (w < .002) continue;
      const M = a / w, moy = s / w, V = aa / w - M * M, pente = Math.min(5, Math.max(0, (as / w - M * moy) / (V + .002)));      // pente : part de neige gagnée par km d'altitude, jamais négative
      F[j * C + i] = Math.min(1, Math.max(0, moy + pente * (h - M))) * rampe(moy, .02, .1);
    }
    return { F, C, x0, y0 };
  })(); p.catch(() => alentours.delete(cle)); alentours.set(cle, p); if (alentours.size > 60 * partMemoire) alentours.delete(alentours.keys().next().value); return p;
}
async function champSousBois(o, z, x, y) { const z2 = Math.min(z, 13), Z = Math.min(z, ZOOM_ALENTOURS), { F, C, x0, y0 } = await neigeSousBois(o, z2, x >> z - z2, y >> z - z2); return nom => etirer((i, j) => F[(j - y0 + 1) * C + i - x0 + 1], z - Z, x, y, nom); }

/* LE DESSIN, point par point. Dans l'ordre : le sol sans neige, la neige, le rocher, la forêt. */
async function composerNeige(o, z, x, y, utile, regles = { combler: reglages.comblerNeige !== false, dessin: "cimes" }) {      // regles.dessin : cimes, nouveau ou ancien ; regles.pied : voir piedDesArbres (072) ; regles.doux : posé sur le relief sans arbres, cimes adoucies car vues de biais ; regles.fines : on peut télécharger les hauteurs fines des arbres
  const cimes = regles.dessin === "cimes", plat = cimes && !regles.doux, pied = cimes && regles.pied || 0, une = cimes && z >= ZOOM_CIMES, casier = z - ZOOM_CIMES, pres = z >= ZOOM_PAROI, [boisee, abrupt, haut, photo, M, S, fin, large, autour, autourM, hautes, liste, bois10] = await Promise.all([vegetation(z, x, y), parois(z, x, y, mailleSoleil(z, y)), altitudesAutour(z, x, y), morceauImage(COUCHES.photo.url, 0, COUCHES.photo.zoomMax, z, x, y, true), modele(z, x, y), z >= (plat ? 15 : 13) ? modele(z, x, y, true) : null, champNeige(o, z, x, y, ZOOM_MASQUE, 45), champNeige(o, z, x, y, ZOOM_ALENTOURS, 400).catch(() => null), pres || cimes && z >= ZOOM_LARGE ? photoAutour(z, x, y).catch(() => null) : null, z > ZOOM_PAROI ? modeleAutour(z, x, y).catch(() => null) : null, une ? autourDe((X, Y) => hauteurVegetation(ZOOM_PAROI, X, Y), z - ZOOM_PAROI, x, y, 2).catch(() => null) : null, z >= ZOOM_CIMES_FINES && une ? cimesDe(x >> casier, y >> casier, regles.fines && !pied) : null, cimes ? champSousBois(o, z, x, y).catch(() => null) : null]);
  if (utile && !utile()) throw new Error("abandon"); await souffler(true); if (utile && !utile()) throw new Error("abandon");      // un carré à la fois, pour que la carte reste fluide
  const { k, g } = uneToile(photo), im = g.getImageData(0, 0, 256, 256), p = im.data, maille = mailleSoleil(z, y);
  // Sans mesure des arbres par le LiDAR : l'écart entre les deux reliefs ombrés, sinon les taches vertes et sombres de la photo
  let ecarts = null, vert = null; if (!boisee) { if (S && M && !cimes) { ecarts = brouillon("ecarts"); for (let c = 0; c < 65536; c++) ecarts[c] = Math.abs(S[c] - M[c]); flouCarre(ecarts, Math.max(1, Math.round(5 / maille))); } else vert = arbresVus(p, Math.max(2, Math.round(14 / maille))).a; }
  // Clarté de la photo : « douce » (moyenne de 3 points, sans grain) et « clarte » (moyenne sur 40 m). « moyen » : la même chose pour le relief ombré
  const douce = brouillon("douce"); for (let c = 0, i = 0; c < 65536; c++, i += 4) douce[c] = .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2];
  let clarte; if (autour) clarte = etirer(autour.l, autour.e, x, y, "clarte"); else { clarte = brouillon("clarte"); clarte.set(douce); flouCarre(clarte, Math.max(3, Math.round(40 / maille))); } if (z > 14) flouCarre(douce, 1);
  let moyen = null; if (M) { if (autourM) moyen = etirer(autourM, z - ZOOM_PAROI, x, y, "moyen"); else { moyen = brouillon("moyen"); moyen.set(M); flouCarre(moyen, Math.max(2, Math.round(12 / maille))); } }
  const cache = autour && (boisee || cimes) ? etirer(autour.a, autour.e, x, y, "cache") : null, F1 = fin("F", "neige1"), SUR = fin("D", "neige2"), PENTE = fin("S", "neige3"), F0 = large ? large("F", "neige4") : F1;
  const SOUS = bois10 && bois10("sousbois");
  const NUE = cimes && autour ? etirer(plat ? autour.v : autour.f, autour.e, x, y, "nue") : null, nueEn = (u, v) => NUE ? NUE[Math.min(255, Math.max(0, v | 0)) * 256 + Math.min(255, Math.max(0, u | 0))] : 0;
  const lireHaut = hautes && celluleDe(hautes.map(v => v && v.h)), n14 = 2 ** (z - 14), MOTIF = plat ? motifForet.pret() : null, G = cimes ? brouillon("grain") : null, bois = une && !hautes && autour ? etirer(autour.a, autour.e, x, y, "bois") : null;
  const selonPhoto = (i, j) => { const e = z - 14, u = (i + .5) * n14 - (x % n14) * 256, v = (j + .5) * n14 - (y % n14) * 256, gx = (x >> e) * 256 + i, gy = (y >> e) * 256 + j; return bois[Math.min(255, Math.max(0, v | 0)) * 256 + Math.min(255, Math.max(0, u | 0))] > .15 + .5 * arbresHasard(gx, gy, 6) ? 9 + 9 * arbresHasard(gx, gy, 7) : 0; };      // sans LiDAR : un semis plausible, là où la photo montre des arbres
  if (G && !(plat && z < ZOOM_CIMES)) for (let j = 0, c = 0; j < 256; j++) for (let i = 0; i < 256; i++, c++) G[c] = grainDuPoint(x * 256 + i, y * 256 + j);
  const P = une && (hautes || bois) ? peindreCimes(z, x, y, hautes ? (i, j) => lireHaut(i, j) / 4 : selonPhoto, liste, nueEn, pied > 0, G, cache) : null;
  const detailArbres = [.4, .36, .32, .28, .24, .2][Math.min(5, Math.max(0, z - 13))];      // relief des cimes : discret, et de plus en plus de près
  for (let i = 0, c = 0; c < 65536; i += 4, c++) {
    const lum = .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2], net = douce[c], mur = abrupt ? abrupt[c] : rampe(PENTE[c], 47, 53), pente = Math.max(PENTE[c], mur * SEUIL_PAROI), f0 = F0[c], f1 = F1[c], alt = haut ? haut(c & 255, c >> 8) : 0;
    const bosse = moyen ? (M[c] - moyen[c]) / (moyen[c] + 35) : 0, ecart = (lum - clarte[c]) / Math.max(40, clarte[c]), ecartNet = (net - clarte[c]) / Math.max(40, clarte[c]);
    // eau : bleue et plate
    const bleu = p[i + 2] - p[i], eau = bleu <= 14 ? 0 : rampe(bleu, 14, 32) * rampe(bleu / Math.max(30, lum), .22, .36) * (1 - rampe(pente, 4, 10)) * (1 - rampe(lum, 130, 170)) * (boisee ? 1 - boisee[c] : ecarts ? 1 - rampe(ecarts[c], 7, 17) : 1);
    /* forêt : le LiDAR voit quelque chose de haut. Il le sait à 7 m près ; de près, la photo place la lisière : un point plus sombre que ses voisins est un arbre, un point clair est le sol.
       Haut mais clair et pas vert : un toit. Il prend la neige, avec la forme mesurée par le LiDAR. */
    let foret, toit = 0, semis = 0;
    if (boisee) {
      const b = boisee[c], lisiere = pres ? b + 2.4 * b * (1 - b) * Math.min(1, Math.max(-1, -2.2 * ecartNet)) : b, clair = pres ? rampe(net, 110, 150) * (1 - .6 * rampe(p[i + 1] - p[i], 4, 10)) : rampe(lum, 130, 170);
      foret = rampe(lisiere, .3, .7); toit = foret * clair; foret -= toit; if (P) semis = rampe(lisiere, .06, .3) * (1 - clair);
    } else foret = ecarts ? rampe(ecarts[c], 7, 17) * (1 - rampe(lum, 120, 160)) : rampe(vert[c], .25, .6);
    if (cimes && !boisee && cache) foret = (1 - rampe(net, 76, 104)) * rampe(cache[c], .12, .35);      // sans LiDAR : sombre sur la photo, dans un secteur boisé. La couleur seule, trop comprimée, dessinait des carrés
    if (P && !boisee) semis = 1 - rampe(net, 110, 150);
    foret *= (1 - eau) * (1 - rampe(mur, .45, .7)) * (haut ? 1 - rampe(alt, 2150, 2350) : 1);
    if (semis) semis *= (1 - eau) * (1 - rampe(mur, .45, .7)) * (haut ? 1 - rampe(alt, 2150, 2350) : 1);
    const m = M ? S ? M[c] + (S[c] - M[c]) * toit : M[c] : TEINTE_PLATE, t = (m | 0) * 3;
    // neige déjà visible sur la photo d'été (névé, glacier, couloir) : blanche au soleil, bleutée à l'ombre, alors que le rocher tire sur le brun. Réglé sur deux orthophotos de Chamonix
    const neve = alt <= 1900 ? 0 : Math.max(rampe(bleu, 9, 19) * rampe(lum, 105, 130), rampe(lum, 233, 243)) * (1 - eau) * rampe(alt, 1900, 2200);
    /* neige vue par le satellite. Au bord d'une forêt, il voit en partie le dessus des arbres, qui est sombre : la part de neige est donc comptée sur le seul sol qu'il peut voir.
       S'il n'y a vu aucune neige, il n'y en a toujours pas. */
    const vue = cache && regles.dessin !== "ancien" ? Math.min(1, f1 / (1 - Math.min(.6, cache[c]))) : f1;
    let q = Math.max(vue * SUR[c] + f0 * (1 - SUR[c]), neve); if (regles.combler && f0 > .42) q = Math.max(q, rampe(f0, .42, .62) * (1 - eau) * (1 - rampe(pente, 38, 50))); q = Math.max(q, f0 * foret);
    if (pres && q > .2 && q < .72) q += (q - .2) * (.72 - q) * 1.6 * Math.min(1, Math.max(-1, 2 * bosse + 1.5 * ecartNet));      // limite de la neige : elle suit les creux et les touffes, au lieu d'un dégradé flou
    const neige = rampe(q, .36, .56);
    // sol sans neige : photo ternie, modelée par le relief
    const om = .72 + .28 * m / TEINTE_PLATE, gris = lum * .45 + 62; const vif = cimes ? .2 : .4; let R = (gris * 1.03 + (p[i] - lum) * .45) * om, V = (gris + (p[i + 1] - lum) * vif) * om, B = (gris * .95 + (p[i + 2] - lum) * .45) * om;
    if (eau) { R += (92 - R) * eau; V += (122 - V) * eau; B += (146 - B) * eau; }
    const trace = pres ? 1 + .07 * Math.min(.7, Math.max(-.7, ecartNet)) * (1 - toit) : 1;      // sous la neige, on devine à peine les chemins, les talus et les blocs de la photo
    R += (Math.min(255, TON_NEIGE[t] * trace) - R) * neige; V += (Math.min(255, TON_NEIGE[t + 1] * trace) - V) * neige; B += (Math.min(255, TON_NEIGE[t + 2] * trace) - B) * neige;
    // rocher : tout ce qui dépasse SEUIL_PAROI, sauf un peu de neige sur les vires bien éclairées. Sa couleur et ses détails viennent de la vraie photo, refroidie et éclaircie dans les ombres
    // Entre 50 et 60°, seules les fissures et dalles sombres percent la neige. Le bord suit le terrain : une bosse éclairée garde la neige, une fissure sombre ou un ressaut la perd
    const perce = mur > .02 ? rampe(mur - .7 * bosse - .85 * ecart, .4, .56) : 0, vire = rampe(bosse, .14, .34) * neige, roche = perce * (1 - .8 * vire) * (1 - neve);
    if (roche) {                                                      // surtout la vraie photo, contraste renforcé : fissures, dalles, teinte de la roche
      const f = Math.min(1.5, Math.max(.62, 1 + 1.2 * ecart)), base = 74 + .46 * clarte[c], om2 = .72 + .28 * Math.min(1.25, m / TEINTE_PLATE), gl = base * f * om2, tr = 1.05 * om2;
      R += (gl * .72 + TON_ROCHE[t] * f * .28 + (p[i] - lum) * tr * .5 - R) * roche; V += (gl * .72 + TON_ROCHE[t + 1] * f * .28 + (p[i + 1] - lum) * tr * .5 - V) * roche; B += (gl * .73 + TON_ROCHE[t + 2] * f * .28 + (p[i + 2] - lum) * tr * .35 - B) * roche;
    }
    /* forêt : un sous-bois calme, sur lequel les arbres 3D se posent. La forme du terrain d'abord, les cimes à peine, et le grain de la photo.
       Enneigé : gris-vert givré. Sans neige : vert sombre éteint. Sous les arbres le satellite ne voit pas le sol : la teinte suit la neige vue à 400 m à la ronde, donc sans liseré autour des clairières. */
    if (cimes) {
      if (foret || semis) {
        // le sol de la forêt : neige à l'ombre légère des arbres, là où le satellite en voit alentour ; sinon la photo, assombrie et sans son vert d'été
        const hasard = plat ? .5 + .5 * MOTIF.jour[c] : G[c], ref = Math.min(80, clarte[c]), tache = Math.min(.5, Math.max(-.5, (net - ref) / ref)), couvert = cache ? cache[c] : foret, e = P ? P.A[c] ? P.E[c] : NUE ? NUE[c] : NU_MOYEN : NUE && autour.sur ? NU_MOYEN + (NUE[c] - NU_MOYEN) * .35 : NU_MOYEN;      // de loin, espèce peu sûre : un ton intermédiaire ; inventaire forestier : écart de ton réduit
        let n = Math.max(SOUS ? rampe(SOUS[c], .12, .5) : rampe(f0 / (1 - Math.min(.6, couvert)), .06, .55), neige * (1 - rampe(couvert, .15, .6)));      // comme pour les clairières : la neige est comptée sur le seul sol visible du satellite
        n = Math.min(1, Math.max(0, n + 3 * n * (1 - n) * (tache + 1.6 * bosse + (hasard - .5) * .7)));      // neige partielle : des plaques qui suivent le terrain, pas un voile gris
        const s = (gris * .9 - 6) * om, brun = .01 + .02 * e, ombre = 1 - .12 * couvert * foret;
        const rs = s * (1 + brun) + (TON_NEIGE[t] * (ombre - .03) - s * (1 + brun)) * n, vs = s + (TON_NEIGE[t + 1] * (ombre - .01) - s) * n, bs = s * (.98 - brun) + (TON_NEIGE[t + 2] * ombre - s * (.98 - brun)) * n; R += (rs - R) * foret; V += (vs - V) * foret; B += (bs - B) * foret;
        let a, l, o;
        if (P) { a = P.A[c] * semis; l = P.T[c]; o = P.O[c] * semis; if (!pied) { const reste = foret * (1 - rampe(net, 78, 118)) * (plat ? .93 * Math.min(1, Math.max(0, (MOTIF.rang[c] - .2) * 4)) : .42 + .32 * hasard) * (1 - .5 * e); if (reste > a) { const relief = S && M && boisee ? (S[c] - M[c]) / 255 * 2.6 : 0; l = l * a / reste + Math.min(1, Math.max(-1, relief + (hasard - .5) * .6)) * (1 - a / reste); a = reste; } } }      // entre deux cimes trouvées, la photo montre encore du feuillage : petits arbres et branches basses, éclairés selon le relief mesuré des cimes
        else if (plat) { const u = MOTIF.rang[c], trouee = Math.min(.9, Math.max(.02, TROUEES[0] + TROUEES[1] * e + 1.1 * Math.max(-.12, tache) + .5 * Math.max(0, .75 - couvert) + .35 * Math.max(0, .85 - foret))); a = foret * Math.min(1, Math.max(0, (u - trouee) * (z < 15 ? 2.6 : 3.6) + .5)); l = MOTIF.jour[c] * .5 + Math.min(.6, Math.max(-.6, bosse * 1.2)); o = foret * .25; }      // de loin : des points d'arbres et des trouées claires, plus nombreuses là où la photo montre une forêt moins serrée
        else {                                                       // de loin, en 3D : ton moyen des cimes, de la neige entre elles et des ombres, avec un grain fin. Le relief des cimes (gaufré, et absent là où le LiDAR manque) ne sert pas
          const v = 1 + .22 * Math.min(.3, Math.max(-.3, tache)) + (hasard - .5) * GRAIN_LOIN + .3 * Math.min(.35, Math.max(-.35, bosse)), w = foret * (1 - .75 * pied), versant = .71 + .29 * Math.min(1.12, m / TEINTE_PLATE), f = v * versant;
          const [c0, c1, c2, c3] = TONS_LOIN, rl = c0[0] + (c1[0] - c0[0]) * n + (c2[0] - c0[0] + (c3[0] - c1[0] - c2[0] + c0[0]) * n) * e, vl = c0[1] + (c1[1] - c0[1]) * n + (c2[1] - c0[1] + (c3[1] - c1[1] - c2[1] + c0[1]) * n) * e, bl = c0[2] + (c1[2] - c0[2]) * n + (c2[2] - c0[2] + (c3[2] - c1[2] - c2[2] + c0[2]) * n) * e;
          R += (rl * f - R) * w; V += (vl * f - V) * w; B += (bl * f - B) * w; a = 0; o = foret * pied * .3;
        }
        if (o) { const w = o * (pied ? .5 : .34); R *= 1 - w; V *= 1 - w * .88; B *= 1 - w * .66; }
        if (a) {                                                      // conifère : gris-vert très sombre, un peu de neige du côté éclairé. Arbre nu : brun-gris léger, on voit le sol au travers
          if (plat) {                                                // carte à plat : vert sombre bleuté, assombri dans les versants à l'ombre ; la neige se lit entre les arbres et sur le côté éclairé
            const k = l > 0 ? l * (.3 + .9 * n) : l * .5, v = (.56 + .44 * Math.min(1.2, m / TEINTE_PLATE)) * (1 + .5 * Math.min(.4, tache)), cc = TONS_PLAT[P ? 0 : 2], cn = TONS_PLAT[1]; a *= 1 - .22 * e; R += ((cc[0] + k * 84 + (cn[0] - cc[0] - k * 40) * e) * v - R) * a; V += ((cc[1] + k * 84 + (cn[1] - cc[1] - k * 46) * e) * v - V) * a; B += ((cc[2] + k * 86 + (cn[2] - cc[2] - k * 52) * e) * v - B) * a;
          } else { const k = l > 0 ? l * (.35 + 1.05 * n) : l * .45, rc = 70 + k * 104, vc = 79 + k * 105, bc = 79 + k * 110, rn = 141 + l * 24, vn = 134 + l * 24, bn = 129 + l * 24; if (regles.doux && P) a *= .72; R += (rc + (rn - rc) * e - R) * a; V += (vc + (vn - vc) * e - V) * a; B += (bc + (bn - bc) * e - B) * a; }
        }
      }
    } else if (foret) {
      const h = Math.min(255, Math.max(0, TEINTE_PLATE + ((M ? M[c] : TEINTE_PLATE) - TEINTE_PLATE) * .62 + (S && M ? (S[c] - M[c]) * detailArbres : 0))), w = (h | 0) * 3, ref = Math.min(80, clarte[c]), f = 1 + .3 * Math.min(.7, Math.max(-.55, (net - ref) / ref)), n = rampe(f0, .08, .5);
      R += ((TON_FORET[w] + (TON_SOUSBOIS[w] - TON_FORET[w]) * n) * f - R) * foret; V += ((TON_FORET[w + 1] + (TON_SOUSBOIS[w + 1] - TON_FORET[w + 1]) * n) * f - V) * foret; B += ((TON_FORET[w + 2] + (TON_SOUSBOIS[w + 2] - TON_FORET[w + 2]) * n) * f - B) * foret;
    }
    p[i] = R; p[i + 1] = V; p[i + 2] = B; p[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); k.complet = !!(M && fin && large && (z < ZOOM_LIDAR_MINI || (boisee && abrupt)) && !(liste?.absente && regles.fines && z >= ZOOM_CIMES_FINES && !pied)); return k;
}
/* LA FORÊT D'HIVER, CIME PAR CIME (dessin « cimes dessinées »)
   De près (zoom 16 et plus), chaque arbre est une petite tache ronde et irrégulière, éclairée d'un côté, avec une ombre courte. Entre les arbres : le sol.
   D'où viennent les arbres : au zoom 18, de la liste du décor 3D si le téléphone l'a déjà, sinon de la même recherche de cimes (arbresCimes, fichier 375) sur les hauteurs fines du LiDAR HD ;
   aux zooms 16 et 17, et toujours en économie de données : un arbre par point boisé du LiDAR large (6,7 m), déjà reçu pour la forêt. Sa place dans le point est tirée au sort, toujours la même.
   Plus loin (zoom 15 et moins), une cime ferait moins de 2 points : on peint la teinte moyenne que donneraient ces mêmes arbres. */
const ZOOM_CIMES = 16, ZOOM_CIMES_FINES = 18, cimesVues = new Map(), fondsCimes = new Map();
// Ce que la page garde dans le téléphone. Le travailleur passe par des messages (« servir »)
const reserveCimes = {
  lire: async (X, Y) => { const b = await arbresRelire("arbres-" + ARBRES.VERSION + "-16-" + X + "-" + Y); return b ? { b, decor: true } : { b: await arbresRelire("cimes-" + ARBRES.VERSION + "-16-" + X + "-" + Y) }; },
  fond: async (X, Y) => { const [bois, toits] = await Promise.all([arbresRelire("arbres-bois-" + ARBRES.VERSION + "-" + (X >> 4) + "-" + (Y >> 4)), arbresRelire("arbres-toits-" + ARBRES.VERSION + "-" + (X >> 3) + "-" + (Y >> 3))]); return { bois, toits }; },
  garder: (X, Y, b) => { arbresGarder("cimes-" + ARBRES.VERSION + "-16-" + X + "-" + Y, b); },
};
const cimesDe = (X, Y, fines) => garderUn(cimesVues, X + "/" + Y + (fines ? "" : "-"), async () => {      // les arbres d'une case de zoom 16 ; fines : on a le droit de télécharger
  const lu = await reserveCimes.lire(X, Y).catch(() => null); let b = lu?.b;
  if (!b && fines) {
    const [dessus, sol, fond] = await Promise.all([altitudesIGN(RELIEF_MNS, 16, X, Y, 4).catch(() => null), solFin(14, X >> 2, Y >> 2), garderUn(fondsCimes, (X >> 3) + "/" + (Y >> 3), () => reserveCimes.fond(X, Y), 2)]);
    if (dessus && sol) { await souffler(); b = await arbresCimes({ x: X, y: Y, cote: 256 * mailleSoleil(16, Y) }, { bois: new Uint8Array(fond?.bois || 262144), toits: new Uint8Array(fond?.toits || 524288) }, agrandirAltitudes(sol, 1, X >> 1, Y >> 1), dessus); reserveCimes.garder(X, Y, b); }
  }
  if (!b) { setTimeout(() => cimesVues.delete(X + "/" + Y + (fines ? "" : "-")), 60000); return { n: 0, absente: true }; } const l = ArbresListe.deplier(b); return { n: l.n, f: l.f, o: l.o, decor: !!lu?.decor };
}, 24);
const grainDuPoint = (x, y) => { const h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663); return (Math.imul(h ^ h >>> 13, 1274126177) >>> 8 & 255) / 255; };      // hasard rapide attaché à un point de la carte, de 0 à 1
// Feuillus et mélèzes, nus l'hiver : vert vif sur la photo d'été. Les conifères y sont vert sombre, presque gris
const partNue = (l, r, v, b) => rampe(((v - b) + .5 * (v - r) - 7.5) * 9 / Math.max(45, l) + (l - 69) / 14, -.45, .55);      // calé sur l'inventaire forestier à Chamrousse et Crolles : plus clairs et plus jaunes que les conifères
const NU_INVENTAIRE = [-1, 1, 0, 0, 1, .7, .3];      // part d'arbres nus selon le peuplement de l'inventaire forestier (arbresPeuplement, 375), quand le téléphone l'a déjà
/* Peint tous les arbres d'un carré dans des tableaux : A, part cachée par les cimes ; T, leur éclairage (-1 à 1) ; E, part d'arbres nus ; O, ombre au sol.
   G : hasard de chaque point ; serre : part de sol cachée alentour.
   sol : pour la vue 3D, seulement une ombre douce au pied de chaque arbre, sans cime : les arbres sont apportés par le décor. */
function peindreCimes(z, x, y, points, liste, nue, sol, G, serre) {
  const [A, T, E, O] = ["cimeA", "cimeT", "cimeE", "cimeO"].map(n => brouillon(n).fill(0)), m = mailleSoleil(z, y), e = z - 14, n = 2 ** e, X14 = (x >> e) * 256, Y14 = (y >> e) * 256;
  const planter = (px, py, h, d, nu, g1, g2) => {                    // px, py : place dans le carré, en points
    const r = Math.max(.8, d / 2 / m), ir = 1 / r, vie = (g2 - .5) * .5; let R = sol ? r * 1.9 : r * 1.2 + .5; if (px < -2 * R || py < -2 * R || px > 256 + R || py > 256 + R) return;
    if (sol) { const f = nu ? .5 : .85, i0 = Math.max(0, Math.floor(px - R)), i1 = Math.min(255, Math.ceil(px + R)), j1 = Math.min(255, Math.ceil(py + R)); for (let j = Math.max(0, Math.floor(py - R)); j <= j1; j++) for (let i = i0, k = j * 256 + i0; i <= i1; i++, k++) { const u = (i + .5 - px) * ir, v = (j + .5 - py) * ir, s = 1 - (u * u + v * v) / 3.6; if (s > 0) O[k] += (1 - O[k]) * f * s * s; } return; }
    const bosses = (g1 - .5) * .5, ovale = (g2 - .5) * .36, pente = nu ? -.35 : -.68, creux = nu ? 0 : .3, i0 = Math.max(0, Math.floor(px - R)), i1 = Math.min(255, Math.floor(px + R)), j1 = Math.min(255, Math.floor(py + R));
    for (let j = Math.max(0, Math.floor(py - R)); j <= j1; j++) for (let i = i0, k = j * 256 + i0; i <= i1; i++, k++) {      // la cime. G : hasard du point, pour des bords et des branches sans régularité
      const u = (i + .5 - px) * ir, v = (j + .5 - py) * ir, q = u * u + v * v; if (q > 2) continue; const g = G[k], b = q + bosses * (u * u * u - 3 * u * v * v) + ovale * (u * u - v * v); let s = (1 - (b > 0 ? Math.sqrt(b) : 0) + (g - .5) * .5) * r * .75 + .45; if (s <= 0) continue; if (s > 1) s = 1; s *= nu ? .12 + .56 * g : .92;
      let l = pente * (u + v) - creux * (.6 - q) + (g - .5) * .7; if (l > 1) l = 1; else if (l < -1) l = -1; A[k] += (1 - A[k]) * s; T[k] += (l + vie - T[k]) * s; E[k] += (nu - E[k]) * s;
    }
    const X = Math.min(255, Math.max(0, px | 0)), Y = Math.min(255, Math.max(0, py | 0)); if (serre && serre[Y * 256 + X] > .65) return;      // forêt serrée : les ombres tombent sur les voisins, on ne les verrait pas
    const long = (nu ? .3 : .5) * h / m + r, e = long * .5, qx = px + e * .6, qy = py + e * .6, f = nu ? .35 : .75, il = 1 / (e + .3), iw = 1 / (r * .85 + .2); R = e * .8 + r * .7;      // l'ombre : un ovale couché vers le sud-est, comme l'ombrage du relief
    const a1 = Math.min(255, Math.floor(qx + R)), b1 = Math.min(255, Math.floor(qy + R)), a0 = Math.max(0, Math.floor(qx - R)); for (let j = Math.max(0, Math.floor(qy - R)); j <= b1; j++) for (let i = a0, k = j * 256 + a0; i <= a1; i++, k++) { const u = i + .5 - qx, v = j + .5 - qy, s = (u + v) * .707 * il, w = (u - v) * .707 * iw, t = 1 - s * s - w * w; if (t > 0) { const l = Math.min(1, t * 1.6) * f; if (l > O[k]) O[k] = l; } }
  };
  if (liste && !liste.absente) {                                     // zoom 18 : les cimes trouvées. Un arbre du bord de la case est poussé un peu dedans, pour garder sa cime presque entière
    const cote = 2 ** (z - 16), t16 = 256 * cote, cx = (x % cote) * 256, cy = (y % cote) * 256, rentrer = (v, r) => Math.min(t16 - r, Math.max(r, v));
    for (let i = 0; i < liste.n; i++) {
      const k = i * 5, d = Math.max(liste.f[k + 4], 4.6), u = rentrer(liste.f[k] * t16, d * .2 / m) - cx, v = rentrer(liste.f[k + 1] * t16, d * .2 / m) - cy; if (u < -60 || v < -60 || u > 290 || v > 290) continue;
      const g = liste.o[i * 4 + 1] / 255, q = liste.o[i * 4], nu = liste.decor ? +(q === ARBRES.MELEZE || q === ARBRES.FEUILLU) : nue(u, v) > .2 + .6 * arbresHasard(k, i, 1) ? 1 : 0; planter(u, v, liste.f[k + 3], d, nu, g, arbresHasard(i, g * 255, 5));
    }
  } else {                                                           // un arbre par point boisé, ceux des carrés voisins compris : une cime à cheval sur deux carrés est dessinée pareil des deux côtés
    const c = 256 / n, a0 = (x % n) * c, b0 = (y % n) * c;
    for (let j = b0 - 2; j < b0 + c + 2; j++) for (let i = a0 - 2; i < a0 + c + 2; i++) {
      let h = points(i, j); if (!(h >= 2.5)) continue; const gx = X14 + i, gy = Y14 + j; let t = Math.imul(gx, 374761393) ^ Math.imul(gy, 668265263); t = Math.imul(t ^ t >>> 13, 1274126177); t ^= t >>> 16; const t2 = Math.imul(t, 2246822519) ^ t >>> 7, u = (i + .5 + ((t & 255) / 255 - .5) * .8 - a0) * n, v = (j + .5 + ((t >> 8 & 255) / 255 - .5) * .8 - b0) * n;      // t et t2 : huit petits hasards attachés à ce point du monde
      h *= .86 + .28 * (t >> 16 & 255) / 255; const nu = nue(u, v) > .2 + .6 * (t >> 24 & 255) / 255 ? 1 : 0; planter(u, v, h, nu ? Math.min(h, Math.max(h * .5, 6.6)) : Math.min(h * .56, Math.max(h * .36, 5.3)), nu, (t2 & 255) / 255, (t2 >> 12 & 255) / 255);
    }
  }
  return { A, T, E, O };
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
    reserveCimes: { lire: (X, Y) => demander("cimes", X, Y), fond: (X, Y) => demander("fond", X, Y), garder: (X, Y, b) => postMessage({ r: "arbres", X, Y, b }) }, arbresSouffle: () => async () => {},
    souffler: async fin => { if (fin) await new Promise(r => setTimeout(r, 0)); },      // le temps de lire les messages « abandonne ce carré »
  };
}
function ouvrierHiver() {
  const enCours = new Map();
  const faire = async (m, scenes) => {
    enCours.set(m.id, 1);
    try {
      const k = m.genre === "relief" ? await dessinerRelief(m.z, m.x, m.y) : await composerNeige({ scenes: () => scenes }, m.z, m.x, m.y, () => enCours.has(m.id), m.combler), octets = k?.complet ? await enOctets(k, "image/jpeg", .84) : null, image = k && k.transferToImageBitmap();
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
  const constantes = { COUCHES: couches, RELIEF_LIDAR, RELIEF_MNS, RELIEF_MONDE, ZOOM_LIDAR_MINI, ZOOM_MONDE, ZOOM_RELIEF_RESERVE, TEINTE_PLATE, ZOOM_MASQUE, ZOOM_ALENTOURS, COTE, SEUIL_PAROI, ZOOM_PAROI, ZOOM_LARGE, TROUEES, TONS_PLAT, GRAIN_LOIN, NU_MOYEN, TONS_LOIN, NU_INVENTAIRE, ZOOM_CIMES, ZOOM_CIMES_FINES, ARBRES, partMemoire: part, lecteurHiver: {}, brouillonsHiver: {} };
  const fonctions = { rampe, pixelsDe, brouillon, lirePixelsNeige, neigeVue, scenesDe, pentes, masqueNeige, neigeDuMois, neigeAutour, champNeige, modele, arbresVus, flouCarre, seulementRelief, plein, garderUn, solFin, hauteurVegetation, vegetation, pentesFines, parois, altitudesAutour, autourDe, celluleDe, etirer, photoLarge, photoAutour, modeleAutour, partNue, grainDuPoint, vuSousBois, neigeSousBois, champSousBois, cimesDe, peindreCimes, ArbresListe, arbresCimes, arbresSol, arbresToit, arbresPeuple, arbresHasard, arbresEspece, arbresSansLidar, composerNeige, enOctets, dessinerRelief,
    pause, uneToile, toileVide, imageDuDessus, morceauImage, lire3D, convertir, altitudeOk, agrandirAltitudes, cleRelief, altitudesReserve, altitudesMonde, mailleSoleil };
  return "(() => {\nconst { etat, repondre, navigator, document, L, chercherBlob, imagesEnMemoire, reserve, clesHorsLigne, altitudesIGN, garderMasque, reserveCimes, arbresSouffle, souffler } = (" + outilsOuvrier + ")();\n"
    + Object.entries(constantes).map(([n, v]) => "const " + n + " = " + JSON.stringify(v) + ";\n").join("") + Object.entries({ TON_NEIGE, TON_ROCHE, TON_FORET, TON_SOUSBOIS }).map(([n, v]) => "const " + n + " = new Uint8Array([" + v + "]);\n").join("")
    + "const motifForet = { pret() {" + String(motifForet.pret).replace(/^[^{]*\{/, "") + " };\n" + ["masques", "alentours", "paroisVues", "solsFins", "hauteurs", "reliefsLarges", "photosLarges", "modelesLarges", "cimesVues", "fondsCimes"].map(n => "const " + n + " = new Map();\n").join("") + Object.entries(fonctions).map(([n, f]) => "const " + n + " = " + f + ";\n").join("") + "(" + ouvrierHiver + ")();\n})();";
}

// Côté page : la file des carrés à dessiner. Le centre de la vue passe en premier ; un carré sorti de l'écran est retiré.
const equipeHiver = {
  file: new Set(), ouvriers: [], ici: { travaux: new Map() }, enPanne: false, numero: 0, ratees: 0, A_LA_FOIS: 14, SILENCE: 6,
  // A_LA_FOIS : carrés commencés en même temps par chacun. Plus : le centre arrive plus tard ; moins : on attend internet sans rien faire
  // voulus : liste de fonctions qui disent si le carré sert encore (vide ou absente : toujours, mais sans urgence)
  commander(genre, z, x, y, voulus, combler, o) { if (!voulus?.[0]?.avance) avanceHiver.arreter(); return new Promise((ok, non) => { this.file.add({ id: ++this.numero, genre, z, x, y, voulus, combler, o, ok, non }); this.bientot(); }); },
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
    if (this.repos > 45) { for (const w of this.ouvriers) w.fil.terminate(); this.ouvriers = []; } if (!actif && !this.ouvriers.length) { clearInterval(this.ronde); this.ronde = 0; } else this.bientot(); if (!actif) avanceHiver.regarder();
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
    if (m.r === "la") return; if (m.r === "inapte") return this.panne("ce navigateur ne sait pas faire"); if (m.r === "demande") return this.servir(w, m); if (m.r === "masque") return garderMasque(m.cle, m.b); if (m.r === "arbres") return reserveCimes.garder(m.X, m.Y, m.b);
    const t = w.travaux.get(m.id); if (!t) return m.image?.close(); w.travaux.delete(m.id); this.bientot();
    if (m.r === "fait") { if (m.image) { if (t.genre === "carte") m.image.complet = m.complet; if (m.octets) m.image.octets = m.octets; } return t.ok(m.image); }
    if (m.nom === "Error") return t.non(new Error(m.erreur));        // image absente, carré abandonné : comme dans la page
    if (/^(Type|Reference|Range)Error$/.test(m.nom) && ++this.ratees > 2) this.panne(m.erreur); this.ici.travaux.set(t.id, t); this.faireIci(t);      // erreur inattendue : ce carré est refait dans la page
  },
  async servir(w, { n, quoi, a }) {                                  // ce que le travailleur ne peut pas aller chercher lui-même
    try {
      await reservePrete; let v; if (quoi === "image") v = await chercherBlob(a[0], undefined, a[1]);
      else if (quoi === "altitudes") { v = await altitudesIGN(...a); v = v && v.slice(); }      // une copie part, sans retour : l'original peut servir ailleurs
      else if (quoi === "cimes") v = await reserveCimes.lire(...a); else if (quoi === "fond") v = await reserveCimes.fond(...a);
      else if (a[0] === "fichiers" || clesHorsLigne.has(a[1])) v = await reserve.lire(...a);
      const q = v?.buffer || v; w.fil.postMessage({ t: "reponse", n, v, enLigne: navigator.onLine, reserve: clesHorsLigne.size > 0 || !navigator.onLine }, q instanceof ArrayBuffer ? [q] : []);
    } catch (e) { w.fil.postMessage({ t: "reponse", n, erreur: String(e?.message ?? e) }); }
  },
};
/* PRÉPARER À L'AVANCE : quand la vue s'est arrêtée et que plus rien n'attend, les carrés voisins sont dessinés dans le sens du dernier déplacement, 6 au plus.
   Jamais en économie de données, ni pendant un geste, ni pendant le téléchargement d'une zone, ni si le calcul se fait dans la page. Dès qu'un vrai carré est demandé, l'avance s'arrête.
   C'est la ronde de l'équipe (toutes les 2 s, tant qu'un travailleur est là) qui appelle « regarder ». */
const avanceHiver = {
  A_LA_FOIS: 6, numero: 0, repere: null, vu: null, faits: 0,
  arreter() { this.numero++; },
  tranquille() {
    return navigator.onLine && !document.hidden && !navigator.connection?.saveData && !decor.econome() && !telechargement && !equipeHiver.enPanne && !imagesEnRoute.size && !lotsRelief.size && !enPreparation && !aPreparer.length
      && !(carte3D && (decor.bouge() || decor.enCours || decor.file.length || !carte3D.areTilesLoaded()));
  },
  regarder() {
    const couche = cartes?.photohiver?.couche, m = carte3D || carte; if (!couche?.image || !active("photohiver") || !this.tranquille()) return;
    // à plat, les carrés du zoom affiché ; en 3D, la vue prend un zoom de plus. Les positions sont comptées en carrés
    const z = Math.min(18, carte3D ? Math.round(m.getZoom() + 1) : m.getZoom()), c = m.getCenter(), n = 2 ** z, s = Math.sin(c.lat * Math.PI / 180), X = (c.lng / 360 + .5) * n, Y = (.5 - Math.log((1 + s) / (1 - s)) / 4 / Math.PI) * n, avant = this.vu;
    this.vu = [z, X, Y]; if (!avant || avant.join() !== this.vu.join()) return;      // la vue bouge encore : on attend la prochaine ronde
    const r = this.repere; if (r && r[0] === z && Math.hypot(X - r[1], Y - r[2]) < .3) return; this.repere = this.vu; if (!r || r[0] !== z || z < 12) return;      // pas de déplacement au même zoom : pas de sens à suivre
    const d = Math.hypot(X - r[1], Y - r[2]), dx = (X - r[1]) / d, dy = (Y - r[2]) / d, b = m.getContainer(), L = b.clientWidth / 512, H = carte3D ? L : b.clientHeight / 512, l = [];      // L et H : demi-écran, en carrés
    if (d > 4 * (L + H)) return;                                     // un saut (recherche, trace ouverte), pas un déplacement
    for (let y = Math.floor(Y - H - 1); y <= Y + H + 1; y++) for (let x = Math.floor(X - L - 1); x <= X + L + 1; x++) {
      const u = x + .5 - X, v = y + .5 - Y, devant = u * dx + v * dy; if (devant > 0 && !finisHiver.has([z, x, y].join("/") + (carte3D ? "-3d" : ""))) l.push([Math.hypot(u, v) - .6 * devant, x, y]);      // les plus proches, dans l'axe d'abord
    }
    const no = ++this.numero, utile = () => no === this.numero; utile.avance = true;
    for (const [, x, y] of l.sort((a, q) => a[0] - q[0]).slice(0, this.A_LA_FOIS)) carreHiver(couche.image.options, z, x, y, utile, false, !!carte3D).then(() => { this.faits++; }, () => {});
  },
};
let ordreHiver = null, minuterieHiver; const RENDU_HIVER = "hiver6", MAX_HIVER = 1200, carresHiver = new Map(), finisHiver = new Map();
let pageLue = false; const pageEntiere = Promise.resolve().then(() => { pageLue = true; });      // vrai dès que toute la page est lue : avant, le décor et les téléchargements n'existent pas encore
function carreHiver(o, z, x, y, utile, neuf, vue3D) {               // neuf : redessiner, même si une zone a déjà ce carré ; vue3D : posé sur le relief, sous les arbres du décor
  if (!pageLue) return pageEntiere.then(() => carreHiver(o, z, x, y, utile, neuf, vue3D));      // carte d'hiver restée allumée : elle est demandée pendant l'ouverture
  const regles = { combler: reglages.comblerNeige !== false, dessin: dessinForet(), pied: vue3D && dessinForet() === "cimes" ? piedDesArbres(z) : 0, doux: !!vue3D, fines: !decor.econome() }, cle = [RENDU_HIVER, (regles.combler ? 1 : 0) + regles.dessin[0] + (regles.pied ? "p" : vue3D ? "d" : ""), z, x, y].join("/") + "-" + scenesDe(o, z, x, y).map(f => (f.carre || "") + f.jour).join("+");
  const zone = cleHiver(z, x, y); if (!neuf && regles.combler && !comparaisonForet() && !(regles.pied && navigator.onLine && !decor.econome()) && (clesHorsLigne.has(zone) || !navigator.onLine)) {      // d'abord ce qui a été téléchargé avec une zone ; plus près que le dernier zoom gardé : on agrandit
    for (let e = 0; e <= 5 && z - e >= 10; e++) { const c = cleHiver(z - e, x >> e, y >> e); if (!clesHorsLigne.has(c)) { if (navigator.onLine) break; continue; } const m = 2 ** e, t = 256 / m; return (async () => { const im = await createImageBitmap(await reserve.lire("images", c)), k = uneToile({ img: im, sx: (x % m) * t, sy: (y % m) * t, s: t }).k; k.complet = true; finisHiver.set([z, x, y].join("/"), k); if (finisHiver.size > 120) finisHiver.delete(finisHiver.keys().next().value); return k; })(); }
  }
  if (carresHiver.has(cle)) { const p = carresHiver.get(cle); carresHiver.delete(cle); carresHiver.set(cle, p); p.voulus.push(utile); return p.catch(e => { if (e.message !== "abandon") throw e; return carreHiver(o, z, x, y, utile, neuf, vue3D); }); }      // abandonné par la vue d'avant, mais utile ici
  const voulus = [utile], p = (async () => {
    const garde = await reserve.lire("fichiers", cle).catch(() => null); if (garde) try { const im = await createImageBitmap(garde); im.octets = garde; return im; } catch { /* on refait */ }
    const k = await equipeHiver.commander("carte", z, x, y, voulus, regles, o); if (k.complet) garderHiver(cle, k); return k;
  })();
  p.voulus = voulus; carresHiver.set(cle, p); if (carresHiver.size > 120) carresHiver.delete(carresHiver.keys().next().value);
  p.then(k => { const c = z + "/" + x + "/" + y + (vue3D ? "-3d" : ""); finisHiver.delete(c); finisHiver.set(c, k); if (finisHiver.size > 120) finisHiver.delete(finisHiver.keys().next().value); if (!k.complet && k.complet !== undefined) carresHiver.delete(cle); }, () => carresHiver.delete(cle)); return p;
}
const octetsHiver = async k => k.octets || enOctets(k.getContext ? k : uneToile({ img: k, sx: 0, sy: 0, s: 256 }).k, "image/jpeg", .84);      // l'image à ranger : souvent déjà prête, faite par le travailleur
async function garderHiver(cle, k) {
  try { const b = await octetsHiver(k); if (!b) return; ordreHiver ??= reserve.lire("fichiers", "hiver-ordre").then(l => l || []); const l = await ordreHiver; await reserve.ecrire("fichiers", cle, b); l.push(cle);
    while (l.length > MAX_HIVER) { const v = l.shift(); await reserve.faire("fichiers", "readwrite", q => { q.delete(v); }); } clearTimeout(minuterieHiver); minuterieHiver = setTimeout(() => reserve.ecrire("fichiers", "hiver-ordre", l).catch(() => {}), 1500); } catch { /* mémoire pleine : on s'en passe */ }
}
// En attendant le carré net : le même endroit déjà dessiné à un autre zoom, agrandi ou réduit
function apercuHiver(g, z, x, y) {
  for (let e = 1; e <= 5; e++) { const k = finisHiver.get([z - e, x >> e, y >> e].join("/")); if (k) { const n = 2 ** e, t = 256 / n; g.drawImage(k, (x % n) * t, (y % n) * t, t, t, 0, 0, 256, 256); return true; } }
  const f = [0, 1, 2, 3].map(i => finisHiver.get([z + 1, 2 * x + (i & 1), 2 * y + (i >> 1)].join("/"))); if (!f.every(Boolean)) return false; f.forEach((k, i) => g.drawImage(k, (i & 1) * 128, (i >> 1) * 128, 128, 128)); return true;
}
// Relief d'attente : blanc et gris, il ressemblerait à de la neige. S'il reste, on le raye : les hachures veulent dire « pas encore la vraie carte »
function rayerCarre(t) { const g = t.getContext("2d"); g.save(); g.fillStyle = "rgba(226,231,236,.55)"; g.fillRect(0, 0, 256, 256); g.strokeStyle = "rgba(96,112,132,.6)"; g.lineWidth = 9; g.beginPath(); for (let i = -256; i <= 256; i += 32) { g.moveTo(i - 8, -8); g.lineTo(i + 264, 264); } g.stroke(); g.restore(); }
const CoucheNeige = L.GridLayer.extend({
  createTile({ x, y, z }, fini) {
    const t = document.createElement("canvas"); t.width = t.height = 256;
    let rendu = false; const montrer1 = e => { if (!rendu) { rendu = true; fini(e, t); } }, vue = apercuHiver(t.getContext("2d"), z, x, y), carre = [z, x, y].join(":"); (this.vifs ||= new Set()).add(carre);
    if (!this.ecoute) { this.ecoute = true; this.on("tileunload", e => { this.vifs.delete([e.coords.z, e.coords.x, e.coords.y].join(":")); equipeHiver.bientot(); }); }
    if (vue) setTimeout(montrer1, 0); const utile = () => this.vifs.has(carre), tout = carreHiver(this.options, z, x, y, utile);
    if (!vue) equipeHiver.commander("relief", z, x, y, [() => !rendu && utile()]).then(k => { if (rendu || !k) return; t.getContext("2d").drawImage(k, 0, 0); if (performance.now() - debut > 3000) rayerCarre(t); montrer1(null); }).catch(() => {});
    const debut = performance.now(), attente = vue ? 0 : setTimeout(() => { if (!utile()) return; rayerCarre(t); montrer1(null); t._attend = true; bientotManque(); }, 3000);      // au bout de 3 s, on le dit aussi en bas de la carte
    this.enCours = (this.enCours || 0) + 1; tout.then(k => { clearTimeout(attente); t.getContext("2d").drawImage(k, 0, 0); montrer1(null); if (t._attend) { t._attend = false; bientotManque(); } }, e => {
      clearTimeout(attente); t._attend = false;
      montrer1(vue ? null : e); if (vue || e.message === "abandon") return;      // sans la neige du satellite, le relief gris laissé en attendant ressemblerait à de la neige : on l'enlève
      t.width = 256; t._absent = true; bientotManque();
    }).finally(() => { if (!--this.enCours) this.fire("neigefinie"); }); return t;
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
  dire(t, ko) { this.etat.textContent = ko && !navigator.onLine ? "pas de réseau" : t; this.etat.classList.toggle("ko", !!ko); if (this.panne !== !!ko) { this.panne = !!ko; bientotManque(); } },      // panne : aussi dite sur la carte (voir 190)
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
      const t = new CoucheRapide(m.tiles[0], { sansAvance: true, minZoom: 9, maxZoom: ZOOM_MAXI, maxNativeZoom: 14, bounds: [[s, o], [no, e]], opacity: this.o.opacity, zIndex: this.o.zIndex, attribution: "Copernicus Sentinel-2, Microsoft Planetary Computer" });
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
  preparer() { return this.image ||= new CoucheNeige({ scenes: () => Object.values(this.carres).flat(), minZoom: 9, maxZoom: ZOOM_MAXI, maxNativeZoom: 18, attribution: "Copernicus Sentinel-2, Microsoft Planetary Computer" }).on("loading", () => this.dire("neige…")).on("neigefinie", () => this.dire("")); },
  onAdd(c) { L.LayerGroup.prototype.onAdd.call(this, c); this.preparer(); this.image.setOpacity(this.o.opacity); if (this.o.zIndex != null) this.image.setZIndex(this.o.zIndex); c.on("moveend", this.verifier, this); this.verifier(); },
  onRemove(c) { c.off("moveend", this.verifier, this); this.numero++; this.clearLayers(); L.LayerGroup.prototype.onRemove.call(this, c); },
  setOpacity(v) { this.o.opacity = v; this.image?.setOpacity(v); },
  setZIndex(v) { this.o.zIndex = v; this.image?.setZIndex(v); },
  dire(t, ko) { this.etat.textContent = ko && !navigator.onLine ? "pas de réseau" : t; this.etat.classList.toggle("ko", !!ko); if (this.panne !== !!ko) { this.panne = !!ko; bientotManque(); } },      // panne : aussi dite sur la carte (voir 190)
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

