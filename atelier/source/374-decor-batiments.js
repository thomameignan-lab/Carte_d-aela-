/* ======================================================================
   DÉCOR : BÂTIMENTS. Emprises, hauteurs, étages et matériaux viennent de la BD TOPO de l'IGN ; le sol vient du LiDAR HD.
   L'habillage (planches, fenêtres, volets, balcons, cheminées) est imaginé, mais toujours le même pour un même bâtiment.
   Chaîne : 1. lire et alléger les données   2. choisir l'allure   3. fabriquer murs, toits, détails   4. peindre les matières   5. dessiner
   ====================================================================== */

/* --- Réglages utiles --- */
const BATI_VERSION = 5;               // à augmenter si le format gardé dans le téléphone change
const BATI_PRES = 420;                // m : en dessous, balcons, cheminées, dessous de toit
const BATI_MOYEN = 1000;              // m : au-delà, les petites annexes disparaissent
const BATI_BLOCS = 6;                 // une case est partagée en 6 x 6 blocs (environ 145 m) pour ne détailler que le proche
const BATI_MAX_DETAIL = 750;          // au-delà de ce nombre de bâtiments par case (ville), les détails coûteux sont retirés
const BATI_FIN = 560;                 // m : en dessous, le toit est mesuré sur le LiDAR (4 morceaux de relief à télécharger par case) ; plus loin, les hauteurs de l'IGN suffisent
const BATI_MARGE = 140;               // m : les détails sont fabriqués un peu au-delà de BATI_PRES, pour ne pas recommencer à chaque pas
const BATI_NEIGE = .5;                // m de neige sur les toits en hiver

/* --- Matières (numéro de couche de l'image) et couleurs (numéro dans la palette) --- */
const BATI_M = { planV: 0, planH: 1, pierre: 2, crepi: 3, beton: 4, tuile: 5, ardoise: 6, bac: 7, gravier: 8, poutre: 9, fenVolet: 10, fenSimple: 11, baie: 12, vitrine: 13, porte: 14, portail: 15, abatson: 16, serre: 17, garde: 18 };
const BATI_C = { blanc: 0, creme: 1, ocre: 2, gris: 3, miel: 4, brun: 5, fonce: 6, grise: 7, pierre: 8, tuile: 9, tuileBrune: 10, ardoise: 11, zinc: 12, bacBrun: 13, beton: 14, neutre: 15 };
const BATI_PALETTE = [[.80, .78, .73], [.78, .71, .59], [.70, .60, .46], [.66, .65, .62], [.53, .39, .26], [.40, .285, .195], [.28, .205, .15], [.47, .425, .37], [.53, .51, .47], [.50, .295, .215], [.375, .265, .215], [.285, .30, .325], [.50, .52, .535], [.32, .275, .245], [.60, .59, .565], [.75, .75, .75]];
// façons de peindre une face, lues par le programme graphique
const BATI_S = { nu: 0, volet: 1, simple: 2, baie: 3, vitrine: 4, balcons: 5, toit: 10, bandeau: 11, image: 12, garde: 13, ombre: 14, congere: 15, relevable: 16 };

/* ---------- Petite géométrie du plan ---------- */
const batiAire = r => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function batiDedans(r, x, y) { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) d = !d; } return d; }
// retire les points doublés ou alignés à 4 cm près : l'emprise ne bouge pas
function batiNettoyer(r) {
  let l = r.filter((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .05; });
  for (let i = 0; i < l.length && l.length > 3;) { const a = l[(i + l.length - 1) % l.length], b = l[i], c = l[(i + 1) % l.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; if (Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L < .04) l.splice(i, 1); else i++; }
  return l;
}
// contour décalé de d mètres vers l'extérieur (négatif : vers l'intérieur) ; les trous, tournés à l'envers, se décalent dans le bon sens
function batiDecaler(r, d) {
  const n = r.length; return r.map((p, i) => { const a = r[(i + n - 1) % n], c = r[(i + 1) % n]; let ux = p[0] - a[0], uy = p[1] - a[1], vx = c[0] - p[0], vy = c[1] - p[1]; const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1; ux /= lu; uy /= lu; vx /= lv; vy /= lv; let mx = uy + vy, my = -ux - vx; const m = mx * mx + my * my; if (m < .05) return [p[0] + uy * d, p[1] - ux * d]; const k = Math.min(2 / m, 3) * d; return [p[0] + mx * k, p[1] + my * k]; });
}
// découpe en triangles d'une emprise quelconque, creuse ou trouée : rend [points, indices]
function batiTrianguler(anneaux) {
  let l = anneaux[0].slice(); const trous = anneaux.slice(1).sort((a, b) => Math.max(...b.map(p => p[0])) - Math.max(...a.map(p => p[0])));
  const coupe = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9; };
  for (let k = 0; k < trous.length; k++) { const t = trous[k]; let bi = -1, bj = 0, bd = 1e9;                       // un pont relie chaque trou au contour, sans rien traverser
    for (let j = 0; j < t.length; j++) for (let i = 0; i < l.length; i++) { const d = Math.hypot(l[i][0] - t[j][0], l[i][1] - t[j][1]); if (d >= bd) continue; let libre = true; for (const r of [l, ...trous.slice(k)]) { for (let q = 0; q < r.length && libre; q++) if (coupe(l[i], t[j], r[q], r[(q + 1) % r.length])) libre = false; } if (libre) { bd = d; bi = i; bj = j; } }
    if (bi < 0) continue; l = [...l.slice(0, bi + 1), ...t.slice(bj), ...t.slice(0, bj + 1), ...l.slice(bi)]; }
  const idx = [], v = l.map((_, i) => i), x = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let garde = v.length * 3;
  while (v.length > 3 && garde-- > 0) { let fait = false;
    for (let i = 0; i < v.length; i++) { const ia = v[(i + v.length - 1) % v.length], ib = v[i], ic = v[(i + 1) % v.length], a = l[ia], b = l[ib], c = l[ic], s = x(a, b, c); if (s < -1e-7) continue; let ok = true;
      if (s > 1e-7) for (const q of v) { const p = l[q]; if (p === a || p === b || p === c || (p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue; if (x(a, b, p) >= 0 && x(b, c, p) >= 0 && x(c, a, p) >= 0) { ok = false; break; } }
      if (ok) { if (s > 1e-7) idx.push(ia, ib, ic); v.splice(i, 1); fait = true; break; } }
    if (!fait) break; }
  if (v.length === 3) idx.push(v[0], v[1], v[2]); return [l, idx];
}
// plus petit rectangle englobant : { c (centre), a (axe du grand côté), l, w, plein (part occupée) }
function batiRectangle(r) {
  let m = null; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < .5) continue; const x = (q[0] - p[0]) / L, y = (q[1] - p[1]) / L; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const k of r) { const s = k[0] * x + k[1] * y, t = -k[0] * y + k[1] * x; if (s < a) a = s; if (s > b) b = s; if (t < c) c = t; if (t > d) d = t; } const S = (b - a) * (d - c); if (!m || S < m.S - .01) m = { S, x, y, a, b, c, d }; }
  if (!m) return null; const s = (m.a + m.b) / 2, t = (m.c + m.d) / 2; let l = m.b - m.a, w = m.d - m.c, ax = [m.x, m.y]; const c = [s * m.x - t * m.y, s * m.y + t * m.x]; if (w > l) { [l, w] = [w, l]; ax = [-m.y, m.x]; } return { c, a: ax, l, w, plein: Math.abs(batiAire(r)) / m.S };
}
/* Emprise en L, T ou U : la découper en rectangles, le plus grand d'abord. null si elle n'est pas faite d'angles droits. */
function batiMorceaux(r, R, trous = []) {
  const [ax, ay] = R.a, loc = r => r.map(p => [(p[0] - R.c[0]) * ax + (p[1] - R.c[1]) * ay, -(p[0] - R.c[0]) * ay + (p[1] - R.c[1]) * ax]), q = loc(r), cours = trous.map(loc);
  for (const q of [loc(r), ...cours]) for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], x = Math.abs(a[0] - b[0]), y = Math.abs(a[1] - b[1]); if (Math.min(x, y) > .8 && Math.min(x, y) / Math.max(x, y) > .2) return null; }
  const lignes = k => { const l = [...q, ...cours.flat()].map(p => p[k]).sort((a, b) => a - b), o = [l[0]]; for (const v of l) if (v - o[o.length - 1] > .7) o.push(v); return o; }, X = lignes(0), Y = lignes(1), nx = X.length - 1, ny = Y.length - 1; if (nx < 1 || ny < 1 || nx * ny > 120) return null;
  const g = new Uint8Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (X[i] + X[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2; g[j * nx + i] = batiDedans(q, x, y) && !cours.some(t => batiDedans(t, x, y)) ? 1 : 0; }
  const l = []; while (l.length < 5) { let b = null; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let J = j; J < ny; J++) for (let I = i; I < nx; I++) { let ok = true; for (let v = j; v <= J && ok; v++) for (let u = i; u <= I; u++) if (!g[v * nx + u]) { ok = false; break; } if (!ok) break; const S = (X[I + 1] - X[i]) * (Y[J + 1] - Y[j]); if (!b || S > b.S) b = { S, i, j, I, J }; }
    if (!b) break; for (let v = b.j; v <= b.J; v++) for (let u = b.i; u <= b.I; u++) g[v * nx + u] = 0; const m = { x0: X[b.i], x1: X[b.I + 1], y0: Y[b.j], y1: Y[b.J + 1] }; if (Math.min(m.x1 - m.x0, m.y1 - m.y0) > 1.6) l.push(m); }
  return l.length ? l : null;
}

/* ---------- 1. Lecture : une liste courte, en mètres depuis le centre de la case ---------- */
// Bâtiments bruts de l'IGN touchant un carré [ouest, sud, est, nord]. wfsDecor (socle) regroupe les demandes : arbres, remontées et bâtiments partagent la même réponse.
async function batimentsBruts(b, signal) { for (let essai = 0; ; essai++) try { return await wfsDecor("BDTOPO_V3:batiment", b, signal); } catch (e) { if (essai || signal?.aborted || !navigator.onLine) throw e; await new Promise(r => setTimeout(r, 1500)); } }
// dessus des toits (LiDAR HD, 1,7 m) et photo aérienne d'été, assemblés en carrés de 512 x 512 sur la case ; null s'il en manque
async function batiDessus(c) { const l = await Promise.all([0, 1, 2, 3].map(k => dessusDecor(16, c.x * 2 + k % 2, c.y * 2 + (k >> 1)).catch(() => null))); if (l.every(a => !a)) return null; const t = new Float32Array(262144).fill(-9999); l.forEach((a, k) => { if (a) for (let j = 0; j < 256; j++) t.set(a.subarray(j * 256, j * 256 + 256), (j + (k >> 1) * 256) * 512 + k % 2 * 256); }); return t; }
async function batiPhoto(c, fin = true) { try { const k = document.createElement("canvas"); k.width = k.height = 512; const g = k.getContext("2d", { willReadFrequently: true }); const n = fin ? 2 : 1, t = 512 / n; await Promise.all(Array.from({ length: n * n }, async (_, i) => { const x = i % n, y = i / n | 0, im = await createImageBitmap(await (await fetch(await chercherImage(L.Util.template(COUCHES.photo.url, { z: 14 + n, x: c.x * n + x, y: c.y * n + y }), undefined, false))).blob()); g.drawImage(im, x * t, y * t, t, t); im.close?.(); })); return g.getImageData(0, 0, 512, 512).data; } catch { return null; } }

/* Le vrai toit vu par le LiDAR. On essaie quatre formes sur 81 points (faîtage en long, en travers, quatre pans, pan unique ou plat) et on garde celle qui colle le mieux ; le faîtage est cherché jusqu'à 2 m du milieu, car les relevés de l'IGN sont parfois décalés d'autant.
   Rend { f : "l" | "t" | "c" | "m" | "p", p : pente, z : altitude de l'égout, x, y : sens de la montée d'un pan unique } ou null si rien ne colle (arbre au-dessus, chantier...). */
function batiFormeToit(R, lire, sol) {
  const P = []; for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { const s = (i / 8 - .5) * .84 * R.l, t = (j / 8 - .5) * .84 * R.w, z = lire(R.c[0] + R.a[0] * s - R.a[1] * t, R.c[1] + R.a[1] * s + R.a[0] * t); if (z > -500) P.push([s, t, z]); } if (P.length < 60) return null; const tri = P.map(p => p[2]).sort((a, b) => a - b); if (tri[P.length >> 1] < sol + 1.4) return null;
  const mediane = v => v.slice().sort((a, b) => a - b)[v.length >> 1];
  const droite = g => { let l = P, a = 0, b = 0, e = 0; for (let k = 0; k < 4; k++) { let sx = 0, sy = 0, xx = 0, xy = 0; for (const p of l) { const x = g(p); sx += x; sy += p[2]; xx += x * x; xy += x * p[2]; } const n = l.length, D = n * xx - sx * sx; b = D > 1e-6 ? (n * xy - sx * sy) / D : 0; a = (sy - b * sx) / n; const E = P.map(p => Math.abs(p[2] - a - b * g(p))); e = mediane(E); const lim = Math.max(.3, 2.2 * e); l = P.filter((p, i) => E[i] < lim); } return { a, b, e, n: l.length }; };
  const plan = () => { let l = P, a = 0, b = 0, c = 0, e = 0; for (let k = 0; k < 4; k++) { let ms = 0, mt = 0, mz = 0; for (const p of l) { ms += p[0]; mt += p[1]; mz += p[2]; } const n = l.length; ms /= n; mt /= n; mz /= n; let ss = 0, tt = 0, st = 0, sz = 0, tz = 0; for (const p of l) { const s = p[0] - ms, t = p[1] - mt, z = p[2] - mz; ss += s * s; tt += t * t; st += s * t; sz += s * z; tz += t * z; } const D = ss * tt - st * st; if (D < 1e-6) break; a = (sz * tt - tz * st) / D; b = (tz * ss - sz * st) / D; c = mz - a * ms - b * mt; const E = P.map(p => Math.abs(p[2] - a * p[0] - b * p[1] - c)); e = mediane(E); const lim = Math.max(.3, 2.2 * e); l = P.filter((p, i) => E[i] < lim); } return { a, b, c, e, n: l.length }; };
  const w = R.w / 2, l = R.l / 2, mieux = g => [0, -1, 1, -2, 2].map(d => droite(g(d))).reduce((a, b) => b.e < a.e * .92 && b.b > 0 ? b : a), A = [["l", mieux(d => p => w - Math.abs(p[1] - d))], ["t", mieux(d => p => l - Math.abs(p[0] - d))], ["c", droite(p => Math.min(w - Math.abs(p[1]), l - Math.abs(p[0])))]].filter(([, d]) => d.b > .1 && d.b < 1.6 && d.n > P.length * .55), F = plan(), m = Math.hypot(F.a, F.b); let G = null; for (const k of A) { const e = k[1].e * (k[0] === "c" ? 1.2 : 1); if (!G || e < G.e) G = { f: k[0], p: k[1].b, z: k[1].a, e }; }
  if (F.n > P.length * .6 && F.e < .4 && (!G || (F.e < .3 && F.e <= G.e * .7) || (m < .085 && F.e <= G.e))) return m < .085 ? { f: "p", p: 0, z: F.c } : m < .8 ? { f: "m", p: m, z: F.c - (Math.abs(F.a) * R.l + Math.abs(F.b) * R.w) / 2, x: (R.a[0] * F.a - R.a[1] * F.b) / m, y: (R.a[1] * F.a + R.a[0] * F.b) / m } : null;
  return G && G.e < .5 ? { f: G.f, p: G.p, z: G.z } : null;
}
// couleur du toit sur la photo : la moitié éclairée, sans les arbres qui débordent ; 1,55 retire la lumière du soleil déjà présente dans la photo, 1,25 ravive un peu ses teintes
function batiCouleurToit(R, contour, photo, cote) {
  const v = []; for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) { const s = (i / 10 - .5) * .8 * R.l, t = (j / 10 - .5) * .8 * R.w, x = R.c[0] + R.a[0] * s - R.a[1] * t, y = R.c[1] + R.a[1] * s + R.a[0] * t; if (R.plein < .85 && !batiDedans(contour, x, y)) continue; const X = Math.floor((.5 + x / cote) * 512), Y = Math.floor((.5 - y / cote) * 512); if (X < 0 || Y < 0 || X > 511 || Y > 511) continue; const k = (Y * 512 + X) * 4, r = photo[k], g = photo[k + 1], b = photo[k + 2]; if (g > r * 1.05 && g > b * 1.05) continue; v.push([r + g + b, r, g, b]); }
  if (v.length < 25) return null; v.sort((a, b) => a[0] - b[0]); let r = 0, g = 0, b = 0, n = 0; for (let i = v.length * .4 | 0; i < v.length * .88; i++) { r += v[i][1]; g += v[i][2]; b += v[i][3]; n++; } const m = (r + g + b) / 3, k = 1 / n / 1.55, f = q => Math.round(Math.max(20, Math.min(165, (m + (q - m) * 1.25) * k))); return [f(r), f(g), f(b)];
}

// fin : avec le LiDAR et la photo détaillée (près) ; sinon une lecture légère, refaite quand on s'approche
async function batiLire(c, fin = true) {
  const cle = "bati" + BATI_VERSION + "-" + c.x + "-" + c.y, garde = await gardeDecor.lire(cle); if (garde?.l && (garde.complet || !fin || !navigator.onLine)) return garde;
  const N = 2 ** c.z, stop = () => { if (c.arret.signal.aborted) throw new Error("arrêt"); }; let objets; try { objets = await batimentsBruts(bornesCase(c.z, c.x, c.y), c.arret.signal); } catch (e) { if (garde?.l) return garde; throw e; } stop(); 
  // les capots de télésiège sont aussi des « bâtiments » pour l'IGN : la partie remontées les dessine déjà
  let gares = [], cables = true; if (objets.length && typeof garesRemontees === "function") try { if (typeof remCablesBruts === "function") await remCablesBruts(13, c.x >> 2, c.y >> 2); gares = await garesRemontees(c.z, c.x, c.y); } catch { cables = false; } stop(); if (gares.length) objets = objets.filter(f => { try { return !batimentDeGare(f, gares); } catch { return true; } });
  if (!objets.length) { const r = { u: decor.u, l: [], complet: cables }; if (!cables) return r; gardeDecor.ecrire(cle, r); return r; }      // rien ici : aucun relief à demander
  const [sol, dessus, photo] = await Promise.all([(fin ? solDecor(c.z, c.x, c.y) : solDecor(14, c.x >> 1, c.y >> 1)).catch(() => null), fin ? batiDessus(c) : null, batiPhoto(c, fin)]); stop(); if (fin) await decor.calme();
  const u = decor.u, demi = c.cote / 2, W = maplibregl.MercatorCoordinate, l = [], alt = (x, y) => { if (!sol) return null; const X = .5 + x / c.cote, Y = .5 - y / c.cote, a = fin ? lireAltitude(sol, X, Y) : lireAltitude(sol, ((c.x & 1) + X) / 2, ((c.y & 1) + Y) / 2); return altitudeOk(a) ? a : null; }, nb = v => v === null || v === undefined || v === "" || !isFinite(+v) ? null : +v, dm = v => Math.round(v * 100) / 100;
  const surface = (x, y) => { const X = Math.max(0, Math.min(510.99, (.5 + x / c.cote) * 512 - .5)), Y = Math.max(0, Math.min(510.99, (.5 - y / c.cote) * 512 - .5)), i = X | 0, j = Y | 0, k = j * 512 + i, s = X - i, t = Y - j, a = dessus[k], b = dessus[k + 1], d = dessus[k + 512], e = dessus[k + 513]; return Math.min(a, b, d, e) < -500 ? -9999 : (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + e * s) * t; };
  let t = performance.now();
  for (const f of objets) {
    if (performance.now() - t > 8) { await new Promise(r => setTimeout(r, 0)); await decor.calme(); stop(); t = performance.now(); }
    const p = f.properties, G = f.geometry; if (/projet|construction/i.test(p.etat_de_l_objet || "")) continue; const polys = G.type === "MultiPolygon" ? G.coordinates : G.type === "Polygon" ? [G.coordinates] : [];
    for (const poly of polys) {
      let zg = null; const an = []; poly.forEach((r, k) => { let q = r.map(([lon, lat, z]) => { if (k === 0 && z > -100 && z < 4900 && z !== 0) zg = zg === null ? z : Math.min(zg, z); const w = W.fromLngLat([lon, lat], 0); return [(w.x - (c.x + .5) / N) / u, ((c.y + .5) / N - w.y) / u]; }); q = batiNettoyer(q); if (q.length < 3) return; if (batiAire(q) > 0 !== (k === 0)) q.reverse(); if (k === 0 || Math.abs(batiAire(q)) > 2) an.push(q); });
      if (!an.length || batiAire(an[0]) < 3) continue; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of an[0]) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; if (mx < -demi || mx >= demi || my < -demi || my >= demi) continue;      // à cheval sur deux cases : dessiné par celle qui contient son centre
      const solMin = nb(p.altitude_minimale_sol), h = nb(p.hauteur), tMin = nb(p.altitude_minimale_toit), tMax = nb(p.altitude_maximale_toit), S = an.map(r => r.map(q => alt(q[0], q[1]) ?? solMin ?? (zg !== null ? zg - (h || 5) : null))); if (S[0][0] === null) continue;
      const bas = Math.min(...S[0]), haut = Math.max(...S[0]), R = batiRectangle(an[0]); if (!R) continue; const leger = p.construction_legere === true, eglise = /eglise|église|chapelle/i.test(p.nature || ""), possible = v => v !== null && v > bas + 1.2 && v < haut + 90; let mo = null, zd = null, ecart = null, pointe = null;
      if (dessus) { mo = R.plein > .8 ? batiFormeToit(R, surface, (bas + haut) / 2) : null; const v = []; for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { const s = (i / 8 - .5) * .88 * R.l, t = (j / 8 - .5) * .88 * R.w, x = R.c[0] + R.a[0] * s - R.a[1] * t, y = R.c[1] + R.a[1] * s + R.a[0] * t; if (R.plein < .87 && !batiDedans(an[0], x, y)) continue; const z = surface(x, y); if (z > -500) v.push([z, x, y]); } if (v.length > 12) { v.sort((a, b) => a[0] - b[0]); zd = v[v.length >> 1][0]; ecart = v[v.length * .92 | 0][0] - v[v.length * .12 | 0][0]; if (eglise) pointe = v[v.length - 1]; } }
      // gouttière : l'altitude de l'IGN d'abord ; à défaut celle du LiDAR ; et le LiDAR corrige un toit annoncé bien trop haut
      let g = [tMin, zg, h && (solMin ?? bas) + h].find(possible) ?? null; const lidar = mo ? mo.z : zd !== null && zd > (bas + haut) / 2 + 1.4 ? zd - .5 : null; if (lidar !== null && lidar > bas + 1.5 && lidar < bas + 90 && (g === null || (!eglise && lidar < g - 2.2))) g = lidar; if (g === null) g = haut + (h && h < 60 ? h : leger || p.usage_1 === "Annexe" ? 2.7 : 5.6); g = Math.max(g, (bas + haut) / 2 + 1.6, haut + .4);
      const code = v => String(v ?? "").replace(/[^1-9]/g, "");                                                              // « 60 » : bois ; « 36 » : béton puis bois ; 0 : inconnu
      let id = 7; for (const k of String(p.cleabs || mx)) id = Math.imul(id, 31) + k.charCodeAt(0) | 0; if (mo) for (const k of ["p", "z", "x", "y"]) if (mo[k] !== undefined) mo[k] = dm(mo[k]);
      l.push({ a: an.map(r => r.map(q => [dm(q[0]), dm(q[1])])), s: S.map(r => r.map(dm)), g: dm(g), f: tMax !== null && tMax > g && tMax < g + 40 ? dm(tMax) : null, connu: tMax !== null && tMin !== null, mo, ec: ecart === null ? null : dm(ecart), zd: zd === null ? null : dm(zd), po: pointe && pointe.map(dm), c: photo ? batiCouleurToit(R, an[0], photo, c.cote) : null, e: nb(p.nombre_d_etages), m: code(p.materiaux_des_murs), t: code(p.materiaux_de_la_toiture), us: p.usage_1 || "", na: p.nature || "", leger, ruine: /ruine/i.test(p.etat_de_l_objet || ""), id });
    }
  }
  const r = { u, l, simple: !fin, complet: !!(sol && dessus && photo && cables) }; if (sol) gardeDecor.ecrire(cle, r); return r;
}

/* ---------- 3a. Le carnet de faces : tout y est écrit en 32 octets par point ---------- */
class BatiCarnet {
  // quoi : « corps » (murs et toits, pour toute la case) ou « detail » (balcons, cheminées, dessous de toit, ombres : seulement les blocs proches). manteau : bord arrondi de la neige sur les toits
  constructor(base, pas, quoi, manteau) { this.base = base; this.pas = pas; this.detail = quoi === "detail"; this.manteau = manteau; this.muet = false; this.cap = 4096; this.n = 0; this.b = new ArrayBuffer(this.cap * 32); this.i16 = new Int16Array(this.b); this.i8 = new Int8Array(this.b); this.u8 = new Uint8Array(this.b); this.listes = {}; this.ou = null; this.p = new Uint8Array(12); }
  vers(nom) { this.muet = this.detail !== (nom[0] === "d" || nom[0] === "o"); this.ou = this.listes[nom] ||= []; return this; }
  // matière en cours : haut, bas, hauteur de séparation, façon, colonnes de fenêtres, étages, hasard, couleurs, largeur de colonne, hauteur d'étage, premier rang, colonne de la porte
  matiere(o) { const p = this.p; p[0] = o.haut ?? 0; p[1] = (o.bas ?? p[0]) | (o.bois ?? 0) << 5; p[2] = Math.max(0, Math.min(255, Math.round((o.sep ?? -99) * 4) + 24)); p[3] = o.facon ?? 0; p[4] = o.col ?? 0; p[5] = o.etages ?? 0; p[6] = o.graine ?? 0; p[7] = (o.ch ?? 15) | (o.cb ?? o.ch ?? 15) << 4; p[8] = Math.round((o.lc ?? 3) * 20); p[9] = Math.round((o.he ?? 2.9) * 50); p[10] = (o.premier ?? 0) + 8; p[11] = o.porte ?? 255; if (o.facon === BATI_S.toit) { p[11] = o.photo ? 1 : 0; if (o.photo) { p[8] = o.photo[0]; p[9] = o.photo[1]; p[10] = o.photo[2]; } } return this; }
  // un point : x, y, altitude, hauteur au-dessus du sol, u, v (m), distance sous le toit, relevé de neige (ou débord du toit au-dessus d'un mur)
  point(q, N) {
    if (this.n === this.cap) { this.cap *= 2; const b = new ArrayBuffer(this.cap * 32); new Uint8Array(b).set(this.u8); this.b = b; this.i16 = new Int16Array(b); this.i8 = new Int8Array(b); this.u8 = new Uint8Array(b); }
    const k = this.n++, s = k * 16, o = k * 32, c = v => Math.max(-32767, Math.min(32767, Math.round(v))), I = this.i16; I[s] = c(q[0] * 50); I[s + 1] = c(q[1] * 50); I[s + 2] = c((q[2] - this.base) / this.pas); I[s + 3] = c(q[3] * 100); I[s + 4] = c(q[4] * 100); I[s + 5] = c(q[5] * 100); I[s + 6] = c((q[6] || 0) * 100);
    this.i8[o + 16] = Math.round(N[0] * 127); this.i8[o + 17] = Math.round(N[1] * 127); this.i8[o + 18] = Math.round(N[2] * 127); this.i8[o + 19] = Math.min(127, Math.round((q[7] || 0) * 50)); this.u8.set(this.p, o + 20); return k;
  }
  // face plane et convexe
  face(pts, N) { if (this.muet) return; if (!N) { const [a, b] = pts, c = pts[pts.length - 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const m = Math.hypot(...N) || 1; N = N.map(v => v / m); } const k = pts.map(p => this.point(p, N)); for (let i = 2; i < k.length; i++) this.ou.push(k[0], k[i - 1], k[i]); }
  // boîte orientée : centre, axe, demi-longueurs, bas, haut ; sol : altitude du terrain
  boite(cx, cy, ax, ay, dl, dw, z0, z1, sol, dessous = false, releve = 0) {
    const P = (s, t) => [cx + ax * s - ay * t, cy + ay * s + ax * t], c = [P(-dl, -dw), P(dl, -dw), P(dl, dw), P(-dl, dw)];
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], L = i % 2 ? dw * 2 : dl * 2; this.face([[...a, z0, z0 - sol, 0, 0, 9, 0], [...b, z0, z0 - sol, L, 0, 9, 0], [...b, z1, z1 - sol, L, z1 - z0, 9, releve], [...a, z1, z1 - sol, 0, z1 - z0, 9, releve]]); }
    this.face(c.map((p, i) => [...p, z1, z1 - sol, i % 3 ? dl * 2 : 0, i > 1 ? dw * 2 : 0, 9, releve]), [0, 0, 1]); if (dessous) this.face(c.map((p, i) => [...p, z0, z0 - sol, i % 3 ? dl * 2 : 0, i > 1 ? dw * 2 : 0, 9, 0]), [0, 0, -1]);
  }
}

/* ---------- 2. L'allure d'un bâtiment, d'après ses données ---------- */
function batiAllure(b, R, aire) {
  const h = decor.hasard(b.id), M = BATI_M, C = BATI_C, S = BATI_S, mur = b.m[0] || "", toit = b.t[0] || "", dz = b.f !== null ? b.f - b.g : null, solMax = Math.max(...b.s[0]), solMin = Math.min(...b.s[0]), q = { h, graine: h() * 255 | 0, solMax, solMin }, choix = l => l[h() * l.length | 0];
  const eglise = /eglise|église|chapelle/i.test(b.na) || b.us === "Religieux", chapelle = /chapelle/i.test(b.na) || (eglise && aire < 90), serre = /serre/i.test(b.na), chateau = /ch[âa]teau/i.test(b.na), tour = /tour|donjon/i.test(b.na), silo = /silo/i.test(b.na), metier = /industriel|agricole/i.test(b.na) || /agricole|industriel/i.test(b.us), annexe = b.us === "Annexe" || (aire < 28 && !eglise && !tour), hangar = !annexe && metier && (aire > 130 || b.leger);
  Object.assign(q, { eglise, chapelle, serre, chateau, tour, silo, annexe, hangar });
  // étages : le nombre de l'IGN s'il donne une hauteur d'étage possible, sinon hauteur / 2,9
  const H = Math.max(2.1, b.g - (solMax * .6 + solMin * .4)); let n = b.e > 0 && H / b.e > 2.3 && H / b.e < 4.2 ? b.e : Math.max(1, Math.round(H / 2.9)); if (eglise || hangar || serre) n = 1; q.n = n; q.he = Math.min(5, H / n); q.v0 = b.g - q.he * n;
  const collectif = n >= 4 || (n >= 3 && aire > 320); q.collectif = collectif && !eglise && !chateau && !tour;
  // forme du toit
  q.forme = "pente"; const mo = b.mo; if (mo) { if (mo.f === "p") q.forme = "plat"; } else if (toit === "4" || (b.ec !== null && b.ec < .75 && aire > 60) || (b.ec === null && b.connu && (dz ?? 0) < .8 && aire > 110) || (R.w > 27 && !hangar) || (aire > 900 && !(dz > 2.5) && !hangar) || /donjon/i.test(b.na) || silo) q.forme = "plat"; if (mo && !hangar && (R.w > 34 || aire > 2500)) q.forme = "plat"; if (eglise || serre) q.forme = "pente"; if (hangar && R.w > 60) q.forme = "plat"; if (b.ruine) q.forme = "ruine";
  let p = mo && mo.p > .05 ? Math.min(1.3, mo.p) : b.ec !== null && b.ec > .75 && b.zd !== null && !eglise && !hangar ? Math.max(.25, Math.min(1.1, b.ec * 1.25 / (R.w / 2))) : dz !== null && dz > .5 ? dz / (R.w / 2) : null; const mesure = (mo && mo.p > .05) || (b.ec > .75 && !eglise && !hangar); if (mesure) { /* pente du LiDAR : on n'y touche pas */ } else if (p !== null && b.connu) p = Math.max(annexe || hangar ? .1 : .38, Math.min(1.25, p)); else p = annexe ? .42 : toit === "2" ? .75 : .5 + h() * .14; if (hangar && !mesure) p = dz === null ? .2 : Math.min(p, .3); if (serre && !mesure) p = .45; if (eglise) { if (!mesure) p = .95; const z = Math.max(b.po ? b.po[0] : 0, b.f ?? 0); q.fleche = z > b.g + p * R.w / 2 + 3 ? z : null; } if (chateau && !mesure) p = Math.max(p, .9); if (tour && !mesure) p = .8; q.pente = p; q.mono = mo?.f === "m" && !eglise;
  // murs
  const boisDefaut = !mur && !collectif && !eglise && !chateau && !tour, bois = b.m.includes("6") || (boisDefaut && (annexe || b.leger || h() < .55)), teinteBois = choix([C.miel, C.brun, C.brun, C.fonce, C.grise]), enduit = choix([C.blanc, C.blanc, C.creme, C.creme, C.ocre, C.gris]), planches = h() < .6 ? M.planV : M.planH;
  let m = { haut: M.crepi, bas: M.crepi, sep: -5, ch: enduit, cb: enduit }; const gout = q.he * n;
  if (eglise || chateau || tour) m = mur === "1" || chateau || tour ? { haut: M.pierre, bas: M.pierre, sep: -5, ch: C.pierre, cb: C.pierre } : { haut: M.crepi, bas: M.pierre, sep: .8, ch: choix([C.blanc, C.creme]), cb: C.pierre };
  else if (serre) m = { haut: M.serre, bas: M.serre, sep: -5, ch: C.neutre, cb: C.neutre };
  else if (silo) m = { haut: M.bac, bas: M.bac, sep: -5, ch: C.zinc, cb: C.zinc };
  else if (hangar) m = bois || (!mur && h() < .5) ? { haut: M.planV, bas: M.beton, sep: 1, ch: C.grise, cb: C.beton } : { haut: M.bac, bas: M.beton, sep: 1, ch: choix([C.zinc, C.bacBrun, C.creme]), cb: C.beton };
  else if (bois) { const pierreBas = b.m.includes("1") || h() < .35; m = { haut: planches, bas: pierreBas ? M.pierre : M.crepi, sep: annexe ? -5 : n >= 2 && !(mur === "6" && h() < .3) ? q.he : .75, ch: teinteBois, cb: pierreBas ? C.pierre : choix([C.blanc, C.creme, C.gris]) }; if (collectif) m.sep = q.he; }
  else if (mur === "1" || mur === "2") m = { haut: M.pierre, bas: M.pierre, sep: -5, ch: C.pierre, cb: C.pierre };
  else if (annexe && h() < .4) m = { haut: M.planV, bas: M.planV, sep: -5, ch: teinteBois, cb: teinteBois };
  if (!bois && !hangar && !eglise && !annexe && !serre && !silo && !chateau && !tour && mur !== "2" && q.forme === "pente" && h() < .55) { m.haut = planches; m.ch = teinteBois; m.sep = gout + .1; }      // pignon en planches au-dessus de la maçonnerie, usage courant en montagne
  else if (m.haut === M.crepi && m.bas === M.crepi && h() < .5) { m.bas = M.pierre; m.cb = C.pierre; m.sep = .7; }
  if (b.ruine) m = { haut: M.pierre, bas: M.pierre, sep: -5, ch: C.pierre, cb: C.pierre };
  q.mur = m; q.bois = bois; q.teinteBois = m.haut <= M.planH ? m.ch : teinteBois;
  // couverture
  // code de l'IGN d'abord, sinon l'aspect sur la photo : rouge = tuile, clair = métal, gris sombre = ardoise ou métal
  const k = b.c, rouge = k && k[0] > k[2] * 1.28 && k[0] > 60, clair = k && k[0] + k[1] + k[2] > 300;
  q.toit = toit === "1" ? [M.tuile, choix([C.tuile, C.tuile, C.tuileBrune])] : toit === "2" ? [M.ardoise, C.ardoise] : toit === "3" ? [M.bac, choix([C.zinc, C.bacBrun, C.bacBrun])] : serre ? [M.serre, C.neutre] : hangar || b.leger ? [M.bac, choix([C.zinc, C.zinc, C.bacBrun])] : eglise || chateau || tour ? [M.ardoise, C.ardoise] : rouge ? [M.tuile, C.tuileBrune] : clair ? [M.bac, C.zinc] : choix([[M.tuile, C.tuileBrune], [M.ardoise, C.ardoise], [M.bac, C.bacBrun]]); if (k && !rouge && !toit && q.toit[0] === M.tuile) q.toit = [M.ardoise, C.ardoise]; q.photo = serre ? null : k;
  if (q.forme === "plat") q.toit = [silo ? M.bac : M.gravier, silo ? C.zinc : C.beton];
  // débords : généreux sur les chalets
  q.debord = q.forme !== "pente" || serre ? 0 : q.mono ? .3 : annexe ? .4 : hangar ? .35 : eglise || chateau || tour ? .35 : bois ? 1.05 : .75; q.debordPignon = q.debord * (bois && !annexe ? 1.15 : .85);
  q.fen = eglise || hangar || serre || silo || b.ruine || annexe ? S.nu : q.collectif ? S.baie : chateau || tour || (mur === "1" && !bois && h() < .5) || h() < .12 ? S.simple : S.volet; q.pas = q.collectif ? 3.3 + h() * .4 : 2.9 + h() * .8; if (annexe && aire > 20) q.fen = S.simple; q.commerce = /commercial/i.test(b.us) && !hangar && !annexe;
  return q;
}

/* Bâtiments accolés. Les constructions légères étroites et hautes de l'IGN sont des cages de balcons ou d'escalier contre une façade : elles prennent les murs du voisin.
   Une église découpée en plusieurs morceaux ne reçoit qu'un clocher, sur le morceau le plus haut. */
function batiVoisins(l) {
  const B = l.map(b => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of b.a[0]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return [x0, y0, x1, y1]; }), touche = (a, b) => a[0] < b[2] + 1.5 && b[0] < a[2] + 1.5 && a[1] < b[3] + 1.5 && b[1] < a[3] + 1.5, eg = b => /eglise|église|chapelle/i.test(b.na), v = l.map(() => ({ mince: false, voisin: null, sansClocher: false, clocherSeul: false }));
  l.forEach((b, i) => { const A = B[i], R = batiRectangle(b.a[0]);
    if (eg(b)) { const z = b => b.po?.[0] ?? b.g; for (let j = 0; j < l.length; j++) if (j !== i && eg(l[j]) && touche(A, B[j]) && (z(l[j]) > z(b) || (z(l[j]) === z(b) && j < i))) v[i].sansClocher = true; if (!v[i].sansClocher && Math.abs(batiAire(b.a[0])) < 110 && R && R.l / R.w < 1.7) v[i].clocherSeul = l.some((o, j) => j !== i && eg(o) && touche(A, B[j])); return; }
    if (!R || R.w > 4.8 || b.g - Math.max(...b.s[0]) < 4.4 || R.l * R.w > 60 || /tour|donjon|silo|ch[âa]teau/i.test(b.na)) return; v[i].mince = true; let S = R.l * R.w * 1.3; for (let j = 0; j < l.length; j++) if (j !== i && touche(A, B[j])) { const a = Math.abs(batiAire(l[j].a[0])); if (a > S) { S = a; v[i].voisin = l[j]; } } });
  return v;
}

/* ---------- 3b. Fabrication d'un bâtiment ---------- */
function batiFabriquer(K, b, bloc, riche, { mince, voisin, sansClocher, clocherSeul }) {
  const ext = b.a[0], aire = batiAire(ext) + b.a.slice(1).reduce((s, r) => s + batiAire(r), 0), R = batiRectangle(ext); if (!R) return; const q = batiAllure(b, R, aire); if (mince) { q.annexe = q.hangar = false; q.fen = BATI_S.nu; q.debord = q.debordPignon = 0; q.forme = "plat"; q.toit = [BATI_M.gravier, BATI_C.beton]; const V = voisin && batiRectangle(voisin.a[0]), v = V && batiAllure(voisin, V, Math.abs(batiAire(voisin.a[0]))); if (v) { q.mur = v.mur; q.teinteBois = v.teinteBois; q.collectif = v.collectif; q.commerce = false; if (!v.eglise && !v.hangar) q.fen = v.fen; } }
  if (clocherSeul) { q.chapelle = false; q.forme = "clocher"; }                                                                          // l'IGN a dessiné le clocher à part : toute l'emprise monte
  const { h, he, v0, n, graine } = q, M = BATI_M, C = BATI_C, S = BATI_S, gros = q.annexe && aire < 45 ? "annexe" : "corps", detail = "d" + bloc, solMoy = b.s[0].reduce((s, v) => s + v, 0) / b.s[0].length, pied = q.solMin - 2.5;
  const solEn = (x, y) => { let s = 0, w = 0; for (let i = 0; i < ext.length; i++) { const k = 1 / ((ext[i][0] - x) ** 2 + (ext[i][1] - y) ** 2 + .5); s += b.s[0][i] * k; w += k; } return s / w; };

  /* Pans de toit : chaque morceau est un rectangle { c, a (axe du faîtage), l, w, p (pente), croupe } */
  const pans = []; let libre = false;                                                                                         // libre : contour irrégulier, le toit suit l'emprise
  if (q.forme === "pente") {
    // sens du faîtage : celui que montre le LiDAR ; à défaut le grand côté, et un chalet presque carré tourne son pignon vers la vallée
    const tourner = () => { R.a = [-R.a[1], R.a[0]]; [R.l, R.w] = [R.w, R.l]; }; if (b.mo) { if (b.mo.f === "t" || (q.mono && Math.abs(b.mo.x * R.a[0] + b.mo.y * R.a[1]) > .72)) tourner(); }
    else if (R.l / R.w < 1.15 && !q.eglise) { let gx = 0, gy = 0; ext.forEach((p, i) => { gx += (p[0] - R.c[0]) * (b.s[0][i] - solMoy); gy += (p[1] - R.c[1]) * (b.s[0][i] - solMoy); }); if (Math.abs(gx * R.a[0] + gy * R.a[1]) < Math.abs(-gx * R.a[1] + gy * R.a[0])) tourner(); }
    const croupe = b.mo && !q.eglise ? b.mo.f === "c" : (q.tour && R.plein > .8) || q.chateau || (!q.bois && !q.eglise && !q.hangar && !q.serre && !q.annexe && R.l / R.w > 1.2 && (R.l * R.w > 260 || h() < .12)), cour = b.a.length > 1, morceaux = (R.plein > .87 && !cour) || (q.mono && !cour) ? null : batiMorceaux(ext, R, b.a.slice(1));
    if (!morceaux) { if ((R.plein > .87 || q.mono) && !cour) pans.push({ c: R.c, a: R.a, l: R.l, w: R.w, p: q.pente, croupe, mono: q.mono ? Math.sign(-b.mo.x * R.a[1] + b.mo.y * R.a[0]) || 1 : 0 }); else if (R.plein > .55 && aire < 700) { pans.push({ c: R.c, a: R.a, l: R.l, w: R.w, p: q.pente }); libre = true; } else q.forme = "plat"; }
    else { const [ax, ay] = R.a, place = (m, long) => { const s = (m.x0 + m.x1) / 2, t = (m.y0 + m.y1) / 2, c = [R.c[0] + ax * s - ay * t, R.c[1] + ay * s + ax * t]; return long ? { c, a: [ax, ay], l: m.x1 - m.x0, w: m.y1 - m.y0 } : { c, a: [-ay, ax], l: m.y1 - m.y0, w: m.x1 - m.x0 }; }, A = morceaux[0], longA = A.x1 - A.x0 >= A.y1 - A.y0, P = { ...place(A, longA), p: q.pente }; if (b.ec > .75) P.p = Math.max(.25, Math.min(1.1, b.ec * 1.25 / (P.w / 2))); pans.push(P); const faite = P.p * P.w / 2;
      for (const m of morceaux.slice(1)) { let enX = null, base = A;                                                                     // l'aile rejoint le faîtage du corps voisin, qui la recouvre
        for (const v of morceaux) { if (v === m) break; const cx = Math.min(v.y1, m.y1) - Math.max(v.y0, m.y0) > .5, cy = Math.min(v.x1, m.x1) - Math.max(v.x0, m.x0) > .5; if (cx && (Math.abs(m.x0 - v.x1) < .8 || Math.abs(m.x1 - v.x0) < .8)) { enX = true; base = v; break; } if (cy && (Math.abs(m.y0 - v.y1) < .8 || Math.abs(m.y1 - v.y0) < .8)) { enX = false; base = v; break; } }
        const e = { ...m }; if (enX === true) { const k = (base.x0 + base.x1) / 2; if (m.x0 > k) e.x0 = k; else e.x1 = k; } else if (enX === false) { const k = (base.y0 + base.y1) / 2; if (m.y0 > k) e.y0 = k; else e.y1 = k; } const Q = place(e, enX ?? (m.x1 - m.x0 >= m.y1 - m.y0)); Q.p = Math.min(P.p, faite * .96 / (Q.w / 2)); pans.push(Q); } }
  }
  const pente = q.forme === "pente", ep = q.annexe ? .16 : .26, hautPan = (P, x, y) => { const s = (x - P.c[0]) * P.a[0] + (y - P.c[1]) * P.a[1], t = -(x - P.c[0]) * P.a[1] + (y - P.c[1]) * P.a[0]; let z = P.p * (P.w / 2 - (P.mono ? -P.mono * t : Math.abs(t))); if (P.croupe) z = Math.min(z, P.p * 1.15 * (P.l / 2 - Math.abs(s))); return z; };
  // hauteur du toit au-dessus d'un point du mur, (mx, my) disant dans quel morceau on se trouve
  const hautMur = (x, y, mx, my) => { if (!pente) return b.g; let z = null; for (const P of pans) { const s = Math.abs((mx - P.c[0]) * P.a[0] + (my - P.c[1]) * P.a[1]), t = Math.abs(-(mx - P.c[0]) * P.a[1] + (my - P.c[1]) * P.a[0]); if (s < P.l / 2 + .6 && t < P.w / 2 + .6) { const k = hautPan(P, x, y); if (z === null || k > z) z = k; } } return b.g + Math.max(-.6, z ?? 0) - (pente && !q.serre ? .04 : 0); };

  /* Murs : emprise exacte, du sous-sol au toit */
  let porteFaite = false, facade = null, meilleur = -1e9; const cotes = [];
  b.a.forEach((r, k) => r.forEach((p, i) => { const j = (i + 1) % r.length, o = r[j], L = Math.hypot(o[0] - p[0], o[1] - p[1]); if (L < .05) return; const d = [(o[0] - p[0]) / L, (o[1] - p[1]) / L], N = [d[1], -d[0], 0], sa = b.s[k][i], sb = b.s[k][j], P = pans[0], pignon = P ? Math.abs(N[0] * P.a[0] + N[1] * P.a[1]) > .8 : false; cotes.push({ p, o, L, d, N, sa, sb, pignon, trou: k > 0, anneau: k }); }));
  // contreforts et petits décrochements (moins de 1,3 m) : éclairés comme la façade qui les porte, sinon chaque flanc tourné vers le soleil dessine une fente claire
  b.a.forEach((r, k) => { const l = cotes.filter(c => c.anneau === k), n = l.length; l.forEach((c, i) => { c.jour = c.N; if (c.L >= 1.3) return; let x = 0, y = 0; for (const s of [-1, 1]) for (let j = 1; j < Math.min(n, 5); j++) { const v = l[(i + s * j + n * 5) % n]; if (v.L >= 1.3) { x += v.N[0]; y += v.N[1]; break; } } const m = Math.hypot(x, y); if (m > .5) c.jour = [x / m, y / m, 0]; }); });
  // la porte : côté dont le sol est le plus proche du rez-de-chaussée ; la façade à balcon : pignon côté aval
  for (const c of cotes) { if (c.trou || c.L < 3) continue; const note = -Math.abs((c.sa + c.sb) / 2 - v0) * 2 + Math.min(c.L, 9) * .25 + (c.pignon ? .4 : 0); if (note > meilleur) { meilleur = note; facade = c; } }
  const aval = cotes.filter(c => !c.trou && c.L > 4.5 && (c.pignon || q.collectif)).sort((a, c) => a.sa + a.sb - c.sa - c.sb || c.L - a.L)[0], decale = (pignon, serre) => serre ? 0 : pignon ? q.debordPignon : q.debord;
  for (const c of cotes) {
    let col = 0, lc = 3; const facon = c.L < 2.7 ? S.nu : c.L < 3.1 && q.fen === S.volet ? S.simple : q.fen; if (facon) { col = Math.max(1, Math.min(60, Math.floor((c.L - .7) / q.pas))); lc = Math.floor(Math.min(q.pas * 1.4, (c.L - .5) / col) * 20) / 20; if (lc < 2.2) { col = 0; } } const u0 = (c.L - col * lc) / 2, premier = Math.max(-7, Math.ceil((Math.max(c.sa, c.sb) - v0 - .55) / he)); c.col = col; c.lc = lc; c.u0 = u0; c.premier = premier; c.balcons = q.collectif && !q.commerce && !c.trou && c.L > 12 && col > 2;
    c.porte = 255; if (c === facade && !b.ruine && !q.serre && !q.silo && !(q.annexe && aire < 9)) { c.porte = col ? col >> 1 : 0; porteFaite = true; }
    K.vers(gros).matiere({ ...q.mur, bois: Math.max(0, Math.min(3, q.teinteBois - C.miel)), facon: c.balcons ? S.balcons : col ? (q.commerce && facon !== S.nu ? S.vitrine : facon) : S.nu, col, etages: n, graine, lc, he, premier, porte: c.porte });
    const ts = [0, 1]; if (pente) for (const P of pans) { const t = p => -(p[0] - P.c[0]) * P.a[1] + (p[1] - P.c[1]) * P.a[0], s = p => (p[0] - P.c[0]) * P.a[0] + (p[1] - P.c[1]) * P.a[1], ta = t(c.p), tb = t(c.o), coupe = (a, b, v) => { if ((a - v) * (b - v) < -1e-4) ts.push((v - a) / (b - a)); }; coupe(ta, tb, 0); if (pans.length > 1) { coupe(ta, tb, P.w / 2); coupe(ta, tb, -P.w / 2); const sa = s(c.p), sb = s(c.o); coupe(sa, sb, P.l / 2); coupe(sa, sb, -P.l / 2); } } ts.sort((a, b) => a - b);
    const mur = t => [c.p[0] + (c.o[0] - c.p[0]) * t, c.p[1] + (c.o[1] - c.p[1]) * t], ov = decale(c.pignon, q.serre);
    for (let k = 1; k < ts.length; k++) { const a = ts[k - 1], z = ts[k]; if ((z - a) * c.L < .02) continue; const A = mur(a), B = mur(z), X = mur((a + z) / 2), za = b.ruine ? solMoy + 1.2 + h() * 1.6 : hautMur(A[0], A[1], X[0], X[1]), zb = b.ruine ? solMoy + 1.2 + h() * 1.6 : hautMur(B[0], B[1], X[0], X[1]), gA = c.sa + (c.sb - c.sa) * a, gB = c.sa + (c.sb - c.sa) * z, ua = a * c.L - u0, ub = z * c.L - u0, bas = Math.min(pied, gA - 2, gB - 2);
      K.face([[...A, bas, bas - gA, ua, bas - v0, za - bas, ov], [...B, bas, bas - gB, ub, bas - v0, zb - bas, ov], [...B, zb, zb - gB, ub, zb - v0, 0, ov], [...A, za, za - gA, ua, za - v0, 0, ov]], c.jour); }
  }
  // emprise en plusieurs morceaux : le pignon du corps principal reste fermé au-dessus du toit plus bas de son aile
  if (pans.length > 1) { const P = pans[0]; if (!P.croupe) for (const s of [-1, 1]) { const X = t => [P.c[0] + P.a[0] * s * (P.l / 2 - .06) - P.a[1] * t, P.c[1] + P.a[1] * s * (P.l / 2 - .06) + P.a[0] * t], w = P.w / 2, f = P.p * w; K.vers(gros).matiere({ ...q.mur, facon: S.nu, graine }); K.face([[-w, 0], [w, 0], [0, f]].map(([t, z]) => [...X(t), b.g + z - .06, b.g + z - solMoy, t, b.g + z - v0, f - z, .3]), [P.a[0] * s, P.a[1] * s, 0]); } }
  // une image posée sur un mur (porte, lucarne de pignon) : u le long du mur, z en bas, avancée de quelques centimètres
  const poser = (c, u, z, l, H, image, couleur, dt = 9, ou = detail) => { const P = v => [c.p[0] + c.d[0] * v + c.N[0] * .07, c.p[1] + c.d[1] * v + c.N[1] * .07], g = c.sa + (c.sb - c.sa) * u / c.L, a = P(u - l / 2), e = P(u + l / 2); K.vers(ou).matiere({ haut: image, facon: S.image, graine, ch: couleur }); K.face([[...a, z, z - g, 0, 0, dt + H, 0], [...e, z, z - g, 1, 0, dt + H, 0], [...e, z + H, z + H - g, 1, 1, dt, 0], [...a, z + H, z + H - g, 0, 1, dt, 0]], c.N); };
  if (porteFaite) { const c = facade, u = c.col ? c.u0 + (c.porte + .5) * c.lc : c.L / 2, sol = c.sa + (c.sb - c.sa) * u / c.L; if (q.hangar) { const l = Math.min(4.2, c.L * .5), H = Math.min(4, b.g - sol - .4); if (H > 2) poser(c, c.L / 2, sol, l, H, M.portail, C.grise); } else { const l = q.eglise ? Math.min(1.8, c.L * .4) : q.annexe ? .95 : 1.1, H = Math.min(q.eglise ? 2.7 : 2.15, b.g - sol - .15); if (H > 1.5) poser(c, u, sol + .05, l, H, M.porte, q.eglise ? C.fonce : q.teinteBois); } }
  if (q.eglise) for (const c of cotes) if (!c.pignon && c.L > 7) for (let k = 0, m = Math.floor(c.L / 4.2); k < m; k++) poser(c, c.L * (k + .5) / m, Math.max(c.sa, c.sb) + (b.g - Math.max(c.sa, c.sb)) * .38, .95, Math.min(2.6, (b.g - Math.max(c.sa, c.sb)) * .45), M.vitrine, C.neutre);
  // petite fenêtre sous le faîtage
  if (pente && !libre && (q.fen === S.volet || q.fen === S.simple || q.fen === S.baie) && !q.annexe) for (const c of cotes) { if (!c.pignon || c.L < 5.5) continue; for (const P of pans) { const s = t => -(c.p[0] + c.d[0] * t - P.c[0]) * P.a[1] + (c.p[1] + c.d[1] * t - P.c[1]) * P.a[0], a = s(0), e = s(c.L); if (a * e >= 0 || P.croupe || P.mono) continue; const u = c.L * a / (a - e), haut = P.p * P.w / 2, cx = c.p[0] + c.d[0] * u, cy = c.p[1] + c.d[1] * u; if (haut < 1.9 || Math.abs(Math.abs((cx - P.c[0]) * P.a[0] + (cy - P.c[1]) * P.a[1]) - P.l / 2) > .7) continue; poser(c, u, b.g + .3, 1.3, Math.min(1.25, haut * .5), M.fenSimple, C.neutre, haut * .35); break; } }

  /* Toits */
  const mt = { haut: q.toit[0], bas: q.toit[0], ch: q.toit[1], cb: q.teinteBois, facon: S.toit, graine, photo: q.photo }, bandeau = q.hangar || q.silo ? C.zinc : q.eglise ? C.fonce : q.teinteBois, Z = (P, x, y) => b.g + hautPan(P, x, y);
  // un pan : contour convexe en plan, bords[i] = vrai si l'arête i est un bord libre (elle reçoit bandeau et arrondi de neige) ; l'arête 0 est l'égout
  const pan = (pts, bords, z, epais = ep, ou = gros) => {
    const N = pts.length, dir = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]], ld = Math.hypot(...dir) || 1; dir[0] /= ld; dir[1] /= ld; const P3 = pts.map(p => [p[0], p[1], z(p[0], p[1])]); let nz = null; { const [a, e, c] = P3, d = P3[N - 1], w = N > 3 ? c : d, u = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], v = [w[0] - a[0], w[1] - a[1], w[2] - a[2]]; nz = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const m = Math.hypot(...nz) || 1; nz = nz.map(k => k / m * (nz[2] < 0 ? -1 : 1)); } const cosi = Math.max(.2, nz[2]);
    const pt = (p, rel, dz = 0) => { const x = p[0] - pts[0][0], y = p[1] - pts[0][1], zz = z(p[0], p[1]) + dz; return [p[0], p[1], zz, zz - solMoy, x * dir[0] + y * dir[1], (-x * dir[1] + y * dir[0]) / cosi, 0, rel]; };
    // contour intérieur : les bords libres reculent de 45 cm, la neige y monte doucement
    const D = .45, lignes = pts.map((p, i) => { const o = pts[(i + 1) % N], L = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1, nx = -(o[1] - p[1]) / L, ny = (o[0] - p[0]) / L, d = bords[i] ? D : 0; return [nx, ny, nx * p[0] + ny * p[1] + d]; }), dedans = pts.map((p, i) => { const a = lignes[(i + N - 1) % N], e = lignes[i], k = a[0] * e[1] - a[1] * e[0]; return Math.abs(k) < .05 ? p : [(a[2] * e[1] - e[2] * a[1]) / k, (a[0] * e[2] - e[0] * a[2]) / k]; });
    K.vers(ou).matiere(mt); const petit = q.annexe; if (petit || !K.manteau) K.face(pts.map(p => pt(p, q.serre ? 0 : BATI_NEIGE * .7)), nz); else { const nv = q.serre ? 0 : 1; K.face(dedans.map(p => pt(p, BATI_NEIGE * nv)), nz); for (let i = 0; i < N; i++) if (bords[i]) { const j = (i + 1) % N; K.face([pt(pts[i], .26 * nv), pt(pts[j], .26 * nv), pt(dedans[j], BATI_NEIGE * nv), pt(dedans[i], BATI_NEIGE * nv)], nz); } }
    if (q.serre || epais <= 0) return; K.vers(detail); for (let i = 0; i < N; i++) if (bords[i]) { const j = (i + 1) % N, a = pt(pts[i], 0, -epais), e = pt(pts[j], 0, -epais), L = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]), H = pt(pts[j], petit ? BATI_NEIGE * .7 : .26), G = pt(pts[i], petit ? BATI_NEIGE * .7 : .26); a[4] = G[4] = 0; e[4] = H[4] = L; a[5] = e[5] = 0; G[5] = H[5] = 1; K.matiere({ haut: q.hangar ? M.bac : M.poutre, facon: S.bandeau, ch: bandeau, graine }); K.face([a, e, H, G], [(pts[j][1] - pts[i][1]) / L, -(pts[j][0] - pts[i][0]) / L, 0]); }
    K.matiere({ haut: q.hangar ? M.bac : M.planH, facon: S.nu, ch: bandeau, graine }); K.face(pts.map(p => pt(p, 0, -epais)), nz.map(v => -v));
  };
  if (pente && !libre) for (const P of pans) {
    const [ax, ay] = P.a, X = (s, t) => [P.c[0] + ax * s - ay * t, P.c[1] + ay * s + ax * t], e = q.debord, g = P.croupe ? e : q.debordPignon, l = P.l / 2 + g, w = P.w / 2 + e, z = (x, y) => Z(P, x, y) + ep * .8;
    if (P.croupe) { const r = Math.max(0, P.l / 2 - P.w / 2 / 1.15); if (r < .3) { const o = X(0, 0), zz = P.p * P.w / 2, zc = (x, y) => { const s = Math.abs((x - P.c[0]) * ax + (y - P.c[1]) * ay) / l, t = Math.abs(-(x - P.c[0]) * ay + (y - P.c[1]) * ax) / w; return b.g + ep * .8 + zz - (zz + P.p * e) * Math.max(s, t); }; const c = [X(-l, -w), X(l, -w), X(l, w), X(-l, w)]; for (let i = 0; i < 4; i++) pan([c[i], c[(i + 1) % 4], o], [true, false, false], zc); }
      else { const A = X(-r, 0), B = X(r, 0), c = [X(-l, -w), X(l, -w), X(l, w), X(-l, w)], f = P.p * P.w / 2, k = f + P.p * e, zc = (x, y) => { const s = Math.abs((x - P.c[0]) * ax + (y - P.c[1]) * ay), t = Math.abs(-(x - P.c[0]) * ay + (y - P.c[1]) * ax); return b.g + ep * .8 + f - k * Math.max(t / w, (s - r) / (l - r), 0); }; pan([c[0], c[1], B, A], [true, false, false, false], zc); pan([c[1], c[2], B], [true, false, false], zc); pan([c[2], c[3], A, B], [true, false, false, false], zc); pan([c[3], c[0], A], [true, false, false], zc); } }
    else if (P.mono) pan(P.mono > 0 ? [X(-l, -w), X(l, -w), X(l, w), X(-l, w)] : [X(l, w), X(-l, w), X(-l, -w), X(l, -w)], [true, true, true, true], z);
    else { pan([X(-l, -w), X(l, -w), X(l, 0), X(-l, 0)], [true, true, false, true], z); pan([X(l, w), X(-l, w), X(-l, 0), X(l, 0)], [true, true, false, true], z);
      // pannes : les bouts de poutre qui portent le débord des pignons de bois
      if (riche && q.bois && !q.annexe && !q.hangar) { K.vers(detail).matiere({ haut: M.poutre, facon: S.nu, ch: bandeau, graine }); for (const s of [-1, 1]) for (const t of [-P.w / 2 + .15, 0, P.w / 2 - .15]) { const c = X(s * (P.l / 2 + g * .42), t), zt = Z(P, ...X(0, t)) - ep * .3; K.boite(c[0], c[1], ax, ay, g * .42, .11, zt - .3, zt, solMoy, true); } } }
  } else if (pente) {                                                                                                          // contour irrégulier : l'emprise élargie, coupée en deux par le faîtage
    const P = pans[0], [pts, idx] = batiTrianguler([batiDecaler(ext, q.debord), ...b.a.slice(1)]), t = p => -(p[0] - P.c[0]) * P.a[1] + (p[1] - P.c[1]) * P.a[0], z = (x, y) => Z(P, x, y) + ep * .8, couper = (l, s) => { const o = []; l.forEach((p, i) => { const r = l[(i + 1) % l.length], a = t(p) * s, e = t(r) * s; if (a >= 0) o.push(p); if (a * e < -1e-9) { const k = a / (a - e); o.push([p[0] + (r[0] - p[0]) * k, p[1] + (r[1] - p[1]) * k]); } }); return o; };
    for (const s of [-1, 1]) { const m = Math.hypot(P.p, 1), N = [-P.a[1] * s * P.p / m, P.a[0] * s * P.p / m, 1 / m], pt = (p, dz, rel) => { const x = p[0] - P.c[0], y = p[1] - P.c[1], zz = z(p[0], p[1]) + dz; return [p[0], p[1], zz, zz - solMoy, (x * P.a[0] + y * P.a[1]) * -s, (P.w - Math.abs(t(p))) * m, 0, rel]; }; for (let i = 0; i < idx.length; i += 3) { const l = couper([pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]], s); if (l.length < 3) continue; K.vers(gros).matiere(mt); K.face(l.map(p => pt(p, 0, BATI_NEIGE * .8)), N); K.vers(detail).matiere({ haut: M.planH, facon: S.nu, ch: bandeau, graine }); K.face(l.map(p => pt(p, -ep, 0)), N.map(v => -v)); } }
    const r = batiDecaler(ext, q.debord); K.vers(detail).matiere({ haut: M.poutre, facon: S.bandeau, ch: bandeau, graine }); r.forEach((p, i) => { const o = r[(i + 1) % r.length], L = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1, T = [[p, 0]], a = t(p), e = t(o); if (a * e < 0) { const k = a / (a - e); T.push([[p[0] + (o[0] - p[0]) * k, p[1] + (o[1] - p[1]) * k], k * L]); } T.push([o, L]); for (let k = 1; k < T.length; k++) { const [A, ua] = T[k - 1], [B, ub] = T[k], za = z(...A), zb = z(...B); K.face([[...A, za - ep, za - ep - solMoy, ua, 0, 0, 0], [...B, zb - ep, zb - ep - solMoy, ub, 0, 0, 0], [...B, zb, zb - solMoy, ub, 1, 0, BATI_NEIGE * .8], [...A, za, za - solMoy, ua, 1, 0, BATI_NEIGE * .8]], [(o[1] - p[1]) / L, -(o[0] - p[0]) / L, 0]); } });
  } else if (q.forme === "plat") {                                                                                            // toit plat : le haut du mur est l'acrotère, l'étanchéité est 45 cm plus bas
    const [pts, idx] = batiTrianguler(b.a), z = b.g - .45, debut = K.n; K.vers(gros).matiere(mt); if (!K.muet) { for (const p of pts) K.point([p[0], p[1], z, z - solMoy, p[0], p[1], 0, .4], [0, 0, 1]); for (const i of idx) K.ou.push(debut + i); }
    K.vers(detail).matiere({ haut: M.beton, facon: S.relevable, ch: q.silo ? C.zinc : C.beton, graine }); for (const r of b.a) { const i2 = batiDecaler(r, -.3); r.forEach((p, i) => { const j = (i + 1) % r.length, o = r[j], a = i2[i], e = i2[j], L = Math.hypot(o[0] - p[0], o[1] - p[1]), H = b.g + .03, s = H - solMoy; K.face([[...p, H, s, 0, 0, 0, .14], [...o, H, s, L, 0, 0, .14], [...e, H, s, L, .3, 0, .2], [...a, H, s, 0, .3, 0, .2]], [0, 0, 1]); K.face([[...a, z, z - solMoy, 0, 0, 0, 0], [...e, z, z - solMoy, L, 0, 0, 0], [...e, H, s, L, .5, 0, .2], [...a, H, s, 0, .5, 0, .2]], [-(o[1] - p[1]) / L, (o[0] - p[0]) / L, 0]); }); }
  }

  /* Clocher */
  if (q.eglise && (pans[0] || clocherSeul) && !sansClocher) {
    const P = clocherSeul ? { c: R.c, a: R.a, l: R.l, w: R.w, p: 0 } : pans[0], [ax, ay] = P.a, bout = b.po && q.fleche ? ((b.po[1] - P.c[0]) * ax + (b.po[2] - P.c[1]) * ay < 0 ? -1 : 1) : facade?.pignon && ((facade.p[0] - P.c[0]) * ax + (facade.p[1] - P.c[1]) * ay) < 0 ? -1 : 1, faite = b.g + P.p * P.w / 2, c = clocherSeul ? R.w : q.chapelle ? Math.min(1.5, P.w * .3) : Math.max(3, Math.min(5.5, P.w * .46)), s = clocherSeul ? 0 : bout * (P.l / 2 - c / 2 - (q.chapelle ? .3 : -.12)), x = P.c[0] + ax * s, y = P.c[1] + ay * s, sol = solEn(x, y); let haut = faite + (q.chapelle ? 1.5 : c * 1.15), pointe = haut + (q.chapelle ? 1.7 : c * 1.7); if (q.fleche && !q.chapelle) { pointe = q.fleche; haut = Math.max(faite + 1, faite + (pointe - faite) * .45); }
    if (clocherSeul) { haut = b.g; pointe = Math.max(b.po ? b.po[0] : 0, haut + c * .8); }                                     // les murs exacts montent déjà à la gouttière : il ne manque que la flèche
    const cl = clocherSeul ? R.l / R.w : 1, bas = q.chapelle ? b.g : pied; const cs = (d, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + ax * i * d - ay * j * d, y + ay * i * d + ax * j * d, z]), A = cs(c / 2, bas), B = cs(c / 2, haut);
    if (clocherSeul) { for (const f of cotes) if (f.L > 2.3) { const H = Math.min(f.L * .55, 2.6); poser(f, f.L / 2, haut - H - .5, Math.min(f.L * .45, 2), H, M.abatson, C.fonce, 1, "corps"); } }
    else for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; K.vers("corps").matiere({ ...q.mur, facon: S.nu, graine }); K.face([[...A[i], bas - sol, 0, bas - v0, haut - bas, .3], [...A[j], bas - sol, c, bas - v0, haut - bas, .3], [...B[j], haut - sol, c, haut - v0, 0, .3], [...B[i], haut - sol, 0, haut - v0, 0, .3]]); const L = c, d = [(B[j][0] - B[i][0]) / L, (B[j][1] - B[i][1]) / L], face = { p: B[i], d, N: [d[1], -d[0], 0], L, sa: sol, sb: sol }; const H = q.chapelle ? .95 : c * .5; poser(face, L / 2, haut - H - c * .12, c * .42, H, M.abatson, C.fonce, 1, "corps"); }
    // flèche à quatre pans, ou bulbe savoyard fait d'anneaux
    const bulbe = !q.chapelle && !q.fleche && h() < .35, profil = bulbe ? [[.6, 0], [.58, .1], [.62, .24], [.52, .42], [.3, .56], [.2, .64], [.2, .76], [.26, .82], [.12, .92], [0, 1]] : [[.6, 0], [.42, .16], [0, 1]], cotesT = bulbe ? 8 : 4, dh = pointe - haut; K.vers("corps").matiere({ haut: bulbe ? M.bac : M.ardoise, facon: S.toit, ch: bulbe ? C.zinc : C.ardoise, graine });
    for (let k = 1; k < profil.length; k++) for (let i = 0; i < cotesT; i++) { const pt = (m, i) => { const [r, z] = profil[m], a = (i + .5) / cotesT * 2 * Math.PI, f = cotesT === 4 ? Math.SQRT2 : 1.12, X = Math.cos(a) * r * c * f * cl, Y = Math.sin(a) * r * c * f, zz = haut + dh * z; return [x + ax * X - ay * Y, y + ay * X + ax * Y, zz, zz - sol, (i % 2) * r * c * 2, dh * z, 0, z < 1 ? .12 : 0]; }, l = [pt(k - 1, i), pt(k - 1, i + 1), pt(k, i + 1)]; if (profil[k][0] > 0) l.push(pt(k, i)); K.face(l); }
    K.vers(detail).matiere({ haut: M.poutre, facon: S.nu, ch: C.fonce, graine }); K.boite(x, y, ax, ay, .04, .04, pointe - .1, pointe + 1.1, sol); K.boite(x, y, ax, ay, .04, .3, pointe + .68, pointe + .77, sol, true);
  }

  if (!riche) { batiPied(K, b, detail); return; }

  /* Balcons : un vrai plancher et son garde-corps, au pignon aval des chalets, sur les longues façades des immeubles */
  const balcon = (c, u0, u1, z, prof, plein) => {
    const g = c.sa + (c.sb - c.sa) * (u0 + u1) / 2 / c.L, P = (u, d) => [c.p[0] + c.d[0] * u + c.N[0] * d, c.p[1] + c.d[1] * u + c.N[1] * d], L = u1 - u0, m = P((u0 + u1) / 2, prof / 2); K.vers(detail).matiere({ haut: plein ? M.beton : M.poutre, facon: S.nu, ch: plein ? C.gris : q.teinteBois, graine }); K.boite(m[0], m[1], c.d[0], c.d[1], L / 2, prof / 2, z - .18, z, g, true);
    K.matiere({ haut: plein ? M.planH : M.garde, facon: plein ? S.nu : S.garde, ch: q.teinteBois, graine }); const T = [[P(u0, .02), P(u0, prof), prof, [-c.d[0], -c.d[1], 0]], [P(u0, prof), P(u1, prof), L, c.N], [P(u1, prof), P(u1, .02), prof, [c.d[0], c.d[1], 0]]]; for (const [A, B, l, N] of T) K.face([[...A, z, z - g, 0, 0, 9, 0], [...B, z, z - g, l, 0, 9, 0], [...B, z + .98, z + .98 - g, l, 1, 9, 0], [...A, z + .98, z + .98 - g, 0, 1, 9, 0]], N);
    K.matiere({ haut: M.poutre, facon: S.relevable, ch: q.teinteBois, graine }); const r = P((u0 + u1) / 2, prof); K.boite(r[0], r[1], c.d[0], c.d[1], L / 2 + .05, .06, z + .96, z + 1.04, g, false, .1);
  };
  if (q.collectif) { for (const c of cotes) if (c.balcons) for (let k = Math.max(1, c.premier + 1); k < n; k++) { const z = v0 + k * he + .02; if (z > Math.max(c.sa, c.sb) + 2.2) balcon(c, c.u0 + .15, c.L - c.u0 - .15, z, 1.35, true); } }
  else if (aval && !q.annexe && !q.hangar && !q.serre && !q.eglise && !q.chateau && !q.tour && !q.silo && n >= 2 && /R[ée]sidentiel|Indiff|Commerc|^$/i.test(b.us) && (q.bois || h() < .6)) for (let k = 0; k < n; k++) { const z = v0 + k * he + .02; if (z > Math.max(aval.sa, aval.sb) + 2.1 && (k > 0 || z > Math.max(aval.sa, aval.sb) + 2.3)) balcon(aval, .35, aval.L - .35, z, Math.min(1.15, Math.max(.8, q.debordPignon)), false); }

  /* Cheminée */
  if (pente && !q.annexe && !q.hangar && !q.serre && !q.eglise && !q.tour && !q.silo && /R[ée]sidentiel|Indiff|Commerc|^$/i.test(b.us)) { const P = pans[0], m = P.l > 15 ? 2 : 1; for (let k = 0; k < m; k++) { const s = ((k + .35 + h() * .3) / m - .5) * P.l * .8, t = (h() < .5 ? -1 : 1) * P.w * (.08 + h() * .1), x = P.c[0] + P.a[0] * s - P.a[1] * t, y = P.c[1] + P.a[1] * s + P.a[0] * t; if (libre && !batiDedans(ext, x, y)) continue; const z = Z(P, x, y), top = Math.max(z + .6, b.g + P.p * P.w / 2 + .75), pi = q.mur.bas === M.pierre; K.vers(detail).matiere({ haut: pi ? M.pierre : M.crepi, facon: S.nu, ch: pi ? C.pierre : C.creme, graine }); K.boite(x, y, P.a[0], P.a[1], .42, .32, z - .4, top, solMoy); K.matiere({ haut: M.beton, facon: S.relevable, ch: C.gris, graine }); K.boite(x, y, P.a[0], P.a[1], .5, .4, top + .12, top + .2, solMoy, true, .22); } }
  batiPied(K, b, detail);
}
// au pied des murs : l'assombrissement du contact avec le sol, et en hiver un petit talus de neige
function batiPied(K, b, detail) {
  const r = b.a[0], s = b.s[0], e1 = batiDecaler(r, 1), e2 = batiDecaler(r, 1.7); r.forEach((p, i) => { const j = (i + 1) % r.length, o = r[j]; if (Math.hypot(p[0] - o[0], p[1] - o[1]) < .3) return;
    K.vers("o" + detail.slice(1)).matiere({ facon: BATI_S.ombre }); K.face([[...p, s[i] + .25, .25, 0, 0, 0, 0], [...o, s[j] + .25, .25, 1, 0, 0, 0], [...e2[j], s[j] + .2, .2, 1, 1, 0, 0], [...e2[i], s[i] + .2, .2, 0, 1, 0, 0]], [0, 0, 1]);
    K.vers(detail).matiere({ haut: BATI_M.crepi, facon: BATI_S.congere, ch: 0 }); K.face([[...p, s[i] + .55, .55, 0, 0, 0, 0], [...o, s[j] + .55, .55, 1, 0, 0, 0], [...e1[j], s[j] - .4, -.4, 1, 1, 0, 0], [...e1[i], s[i] - .4, -.4, 0, 1, 0, 0]]); });
}

/* ---------- 4. Les matières, peintes une fois au démarrage (19 images de 256 x 256, soit 2,4 m de côté) ---------- */
function batiPeindre() {
  const T = 256, toile = document.createElement("canvas"); toile.width = toile.height = T; const x = toile.getContext("2d", { willReadFrequently: true }), nb = Object.keys(BATI_M).length, tout = new Uint8Array(T * T * 4 * nb), h = decor.hasard(77), g = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
  const rect = (c, X, Y, l, H) => { x.fillStyle = c; for (const dx of [0, -T]) for (const dy of [0, -T]) x.fillRect(X + dx, Y + dy, l, H); };                    // répété aux bords : l'image se raccorde
  const grain = (n, a, b, l, H, al) => { for (let i = 0; i < n; i++) rect(g(a + h() * (b - a), al * (.4 + h() * .6)), h() * T, h() * T, l * (.4 + h()), H * (.4 + h())); };
  const bois = (vertical, larg, base = 190) => { x.save(); if (vertical) x.setTransform(0, 1, 1, 0, 0, 0); for (let y = 0; y < T; y += larg) { const v = base + (h() - .5) * 44; rect(g(v), 0, y, T, larg); for (let i = 0; i < larg * 1.6; i++) rect(g(v - 34 + h() * 52, .32), h() * T, y + h() * larg, 40 + h() * 130, .7 + h()); if (h() < .5) { x.fillStyle = g(90, .5); x.beginPath(); x.ellipse(h() * T, y + larg / 2, 3, 1.8, 0, 0, 7); x.fill(); } rect(g(70, .85), 0, y, T, 1.4); rect(g(225, .3), 0, y + 1.4, T, 1); } x.restore(); };
  const vitre = (X, Y, l, H) => { const d = x.createLinearGradient(X, Y, X + l * .4, Y + H); d.addColorStop(0, "rgb(66,76,88)"); d.addColorStop(1, "rgb(43,50,59)"); x.fillStyle = d; x.fillRect(X, Y, l, H); }, cadre = (X, Y, l, H, c, e = 6) => { x.strokeStyle = c; x.lineWidth = e; x.strokeRect(X, Y, l, H); };
  const P = [];
  P[BATI_M.planV] = () => bois(true, 16); P[BATI_M.planH] = () => bois(false, 21.34); P[BATI_M.poutre] = () => bois(false, 64, 185);
  P[BATI_M.pierre] = () => { x.fillStyle = g(150); x.fillRect(0, 0, T, T); grain(900, 120, 175, 5, 5, .5); let y = 0; while (y < T) { const H = Math.min(T - y, 15 + h() * 15), HH = T - y - H < 12 ? T - y : H; let X = h() * 30, fin = X + T; while (X < fin - 3) { const l = Math.min(fin - X, 22 + h() * 40), v = 162 + h() * 66, r = v + h() * 12, b = v - h() * 14; for (const d of [0, -T]) { x.fillStyle = `rgb(${r | 0},${v | 0},${b | 0})`; x.beginPath(); x.roundRect(X + d + 1.4, y + 1.4, l - 2.8, HH - 2.8, 4); x.fill(); x.fillStyle = g(255, .16); x.fillRect(X + d + 4, y + 2, l - 8, 2); x.fillStyle = g(40, .2); x.fillRect(X + d + 4, y + HH - 4.5, l - 8, 2.5); } X += l; } y += HH; } grain(1500, 90, 235, 3, 3, .16); };
  P[BATI_M.crepi] = () => { x.fillStyle = g(192); x.fillRect(0, 0, T, T); grain(5000, 150, 225, 2.4, 2.4, .3); grain(50, 175, 205, 60, 40, .12); };
  P[BATI_M.beton] = () => { x.fillStyle = g(190); x.fillRect(0, 0, T, T); grain(2600, 150, 220, 3, 3, .22); grain(40, 165, 205, 80, 30, .13); rect(g(120, .4), 0, 0, T, 1.5); rect(g(120, .3), 0, 128, T, 1.2); };
  P[BATI_M.tuile] = () => { for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) { const X = i * T / 12, Y = j * 32, l = T / 12, v = 172 + h() * 56, d = x.createLinearGradient(X, 0, X + l, 0); d.addColorStop(0, g(v * .62)); d.addColorStop(.35, g(v * 1.08)); d.addColorStop(.75, g(v)); d.addColorStop(1, g(v * .6)); x.fillStyle = d; x.fillRect(X, Y, l + .5, 32); x.fillStyle = g(30, .45); x.fillRect(X, Y + 28.5, l + .5, 3.5); x.fillStyle = g(255, .14); x.fillRect(X, Y + 25, l, 3); } grain(500, 90, 210, 5, 4, .16); };
  P[BATI_M.ardoise] = () => { x.fillStyle = g(150); x.fillRect(0, 0, T, T); for (let j = 0; j < 16; j++) for (let i = 0; i < 10; i++) { const l = T / 10, v = 165 + h() * 62; rect(g(v), i * l + (j % 2) * l / 2, j * 16, l - 1, 16); rect(g(50, .5), i * l + (j % 2) * l / 2, j * 16 + 14, l, 2); rect(g(70, .5), i * l + (j % 2) * l / 2 + l - 1, j * 16, 1, 16); } grain(600, 120, 225, 8, 3, .13); };
  P[BATI_M.bac] = () => { x.fillStyle = g(196); x.fillRect(0, 0, T, T); for (let i = 0; i < 8; i++) { rect(g(232, .8), i * 32, 0, 3, T); rect(g(110, .65), i * 32 + 3, 0, 3, T); rect(g(165, .35), i * 32 + 6, 0, 6, T); } grain(120, 165, 215, 4, 70, .18); };
  P[BATI_M.gravier] = () => { x.fillStyle = g(185); x.fillRect(0, 0, T, T); grain(7000, 125, 235, 3, 3, .5); };
  // ouvertures : le fond reste transparent, le mur se voit autour
  P[BATI_M.fenVolet] = () => { for (const X of [34, 176]) { for (let i = 0; i < 4; i++) { x.fillStyle = `rgb(${104 + h() * 16 | 0},${72 + h() * 10 | 0},48)`; x.fillRect(X + i * 11.5, 62, 11.5, 132); x.fillStyle = "rgba(40,25,15,.6)"; x.fillRect(X + i * 11.5, 62, 1.2, 132); } x.fillStyle = "rgb(84,57,38)"; x.fillRect(X + 2, 82, 42, 8); x.fillRect(X + 2, 164, 42, 8); } vitre(80, 62, 96, 132); cadre(83, 65, 90, 126, "rgb(188,178,160)", 7); x.fillStyle = "rgb(188,178,160)"; x.fillRect(125, 62, 6, 132); x.fillRect(80, 112, 96, 4); x.fillStyle = "rgba(20,20,25,.45)"; x.fillRect(80, 62, 96, 5); x.fillStyle = "rgb(150,142,130)"; x.fillRect(74, 194, 108, 8); };
  P[BATI_M.fenSimple] = () => { x.fillStyle = "rgb(150,142,130)"; x.fillRect(70, 52, 116, 152); vitre(80, 62, 96, 134); cadre(83, 65, 90, 128, "rgb(196,190,178)", 7); x.fillStyle = "rgb(196,190,178)"; x.fillRect(125, 62, 6, 134); x.fillStyle = "rgba(20,20,25,.45)"; x.fillRect(80, 62, 96, 6); };
  P[BATI_M.baie] = () => { vitre(26, 40, 204, 214); cadre(29, 43, 198, 210, "rgb(120,112,102)", 8); x.fillStyle = "rgb(120,112,102)"; x.fillRect(124, 40, 8, 214); x.fillStyle = "rgba(205,200,190,.5)"; x.fillRect(34, 48, 26, 200); x.fillRect(198, 48, 24, 200); x.fillStyle = "rgba(15,18,22,.5)"; x.fillRect(26, 40, 204, 12); };
  P[BATI_M.vitrine] = () => { vitre(12, 30, 232, 210); cadre(15, 33, 226, 204, "rgb(92,84,76)", 9); x.fillStyle = "rgb(92,84,76)"; x.fillRect(125, 30, 6, 210); x.fillRect(12, 84, 232, 6); };
  P[BATI_M.porte] = () => { bois(true, 32, 178); cadre(6, 6, 244, 250, g(120), 14); for (const [a, b] of [[40, 130], [40, 24]]) { x.strokeStyle = g(95, .8); x.lineWidth = 5; x.strokeRect(a, b, 176, 88); } vitre(70, 40, 116, 56); x.fillStyle = "rgb(50,48,46)"; x.fillRect(208, 128, 14, 12); };
  P[BATI_M.portail] = () => { bois(true, 21.34, 182); x.fillStyle = g(60, .8); x.fillRect(126, 0, 4, T); x.fillStyle = g(120, .8); for (const y of [30, 210]) x.fillRect(6, y, 244, 12); cadre(3, 3, 250, 253, g(110), 7); };
  P[BATI_M.abatson] = () => { x.fillStyle = "rgb(150,142,130)"; x.beginPath(); x.moveTo(0, T); x.lineTo(0, 110); x.arc(128, 124, 128, Math.PI, 0); x.lineTo(T, T); x.fill(); x.fillStyle = "rgb(34,31,29)"; x.beginPath(); x.moveTo(26, T - 14); x.lineTo(26, 126); x.arc(128, 126, 102, Math.PI, 0); x.lineTo(230, T - 14); x.fill(); x.fillStyle = "rgb(92,74,58)"; for (let y = 60; y < 236; y += 24) x.fillRect(30, y, 196, 11); };
  P[BATI_M.serre] = () => { x.fillStyle = "rgb(150,168,170)"; x.fillRect(0, 0, T, T); grain(60, 150, 200, 60, 60, .1); for (let i = 0; i < 4; i++) rect("rgb(214,218,216)", i * 64, 0, 5, T); for (let j = 0; j < 2; j++) rect("rgb(214,218,216)", 0, j * 128, T, 4); };
  P[BATI_M.garde] = () => { bois(true, 21.34, 190); for (let i = 0; i < 12; i++) { const X = i * 21.34; x.clearRect(X - 2.2, 26, 4.4, 204); x.clearRect(X - 2.2 + T, 26, 4.4, 204); x.save(); x.globalCompositeOperation = "destination-out"; for (const k of [0, T]) { x.beginPath(); x.ellipse(X + k, 128, 6, 15, 0, 0, 7); x.fill(); } x.restore(); } };
  for (let k = 0; k < nb; k++) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, T, T); P[k](); const d = x.getImageData(0, 0, T, T).data; for (let y = 0; y < T; y++) tout.set(d.subarray((T - 1 - y) * T * 4, (T - y) * T * 4), (k * T + y) * T * 4);
    // sous le transparent, la couleur moyenne : pas de liseré noir quand l'image rétrécit
    const o = k * T * T * 4; let r = 0, v = 0, b = 0, n = 0; for (let i = o; i < o + T * T * 4; i += 4) if (tout[i + 3] > 128) { r += tout[i]; v += tout[i + 1]; b += tout[i + 2]; n++; } if (n < T * T) for (let i = o; i < o + T * T * 4; i += 4) if (tout[i + 3] < 8) { tout[i] = r / n; tout[i + 1] = v / n; tout[i + 2] = b / n; } }
  return { T, nb, tout };
}

/* ---------- 5. Programme graphique ---------- */
const BATI_VS = `
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aUV; layout(location=2) in vec4 aN; layout(location=3) in uvec4 aA; layout(location=4) in uvec4 aB; layout(location=5) in uvec4 aC;
uniform vec3 uBase; uniform vec2 uEch; uniform float uR; out vec3 vP; out vec4 vU; flat out vec3 vN; flat out float vRel; flat out uvec4 vA, vB, vC;
void main(){ uint f = aA.w; float rel = aN.w * 2.54; vec3 q = vec3(uBase.xy + aPos.xy * .02 * uEch.x, uBase.z + aPos.z * uEch.y);
  if (f == 10u || f == 11u || f == 16u) q.z += rel * uNeige;          // toits et rebords : la neige soulève la surface
  if (f == 15u) q.z -= 5. * (1. - uNeige);                             // talus de neige : caché sous terre en été
  q.z *= uR; vP = q; vU = vec4(aUV.xyz, aPos.w) * .01; vN = normalize(vec3(aN.xy, aN.z / uR)); vRel = rel; vA = aA; vB = aB; vC = aC; gl_Position = uM * vec4(q, 1.); }`;
const BATI_FS = `
precision highp sampler2DArray; uniform sampler2DArray uT; uniform vec3 uPal[16]; uniform float uR; in vec3 vP; in vec4 vU; flat in vec3 vN; flat in float vRel; flat in uvec4 vA, vB, vC; out vec4 f;
float hasard(uvec3 k){ uint h = k.x * 374761393u + k.y * 668265263u + k.z * 2246822519u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; return float(h & 65535u) / 65535.; }
void main(){
  uint facon = vA.w; vec2 uv = vU.xy, dx = dFdx(uv), dy = dFdy(uv);
  if (facon == 14u) { float k = 1. - clamp(uv.y, 0., 1.); f = vec4(0., 0., 0., 1. - .42 * k * k * (1. - uNeige * .6)); return; }
  vec3 n = vN, V = uCamera - vP; if (facon >= 10u && facon <= 13u && dot(n, V) < 0.) n = -n;           // toit ou garde-corps vu de derrière : on retourne la normale (un mur, lui, ne se voit que de dehors)
  vec3 c; float neige = 0.; float soleil = 1., occ = 1.;
  if (facon == 12u) { vec4 t = textureGrad(uT, vec3(uv, float(vA.x)), dx, dy); if (t.a < .5) discard; uint ch = vB.w & 15u; c = t.rgb; if (ch != 15u) c *= uPal[ch] * 1.36; }
  else if (facon == 13u) { vec2 g = vec2(uv.x / 2.4, uv.y), gx = vec2(dx.x / 2.4, dx.y), gy = vec2(dy.x / 2.4, dy.y); vec4 t = textureGrad(uT, vec3(g, float(vA.x)), gx, gy); if (t.a < .5) discard; c = t.rgb * uPal[vB.w & 15u] * 1.36; }
  else {
    bool haut = vA.z == 0u || uv.y > (float(vA.z) - 24.) * .25; uint m = haut ? vA.x : vA.y & 31u, ch = haut ? vB.w & 15u : vB.w >> 4;
    vec3 teinte = uPal[ch]; if (facon == 10u) { if (n.z < -.1) { m = 1u; teinte = uPal[vB.w >> 4]; } else if (vC.w == 1u) teinte = vec3(vC.xyz) / 255.; }          // toit : couleur relevée sur la photo ; vu par-dessous, des planches
    vec2 e = uv / 2.4; c = textureGrad(uT, vec3(e, float(m)), dx / 2.4, dy / 2.4).rgb * teinte * 1.34;
    c *= .86 + .19 * textureGrad(uT, vec3(e / 7.3 + float(vB.z) * .037, 3.), dx / 17.5, dy / 17.5).r;                                          // salissures larges : casse la répétition
    if (facon != 10u) c *= .93 + .14 * float(vB.z) / 255.;
    if (facon >= 1u && facon <= 5u) {                                    // fenêtres : une grille par façade, une ligne par étage
      float lc = float(vC.x) * .05, he = float(vC.y) * .02; vec2 k = vec2(floor(uv.x / lc), floor(uv.y / he)), p = uv - (k + .5) * vec2(lc, he); int rang = int(k.y), prem = int(vC.z) - 8; bool rez = rang == max(prem, 0);
      if (k.x >= 0. && k.x < float(vB.x) && rang >= prem && rang < int(vB.y) && !(rez && uint(k.x) == vC.w)) {
        float s = hasard(uvec3(uint(k.x) + 7u, uint(rang + 9), uint(vB.z) + uint(vB.x) * 256u)); uint im = facon == 1u ? 10u : facon == 2u ? 11u : facon == 3u || facon == 5u ? 12u : rez ? 13u : 10u; vec2 t = vec2(2.4); if (im >= 12u) t = vec2(lc, he * .96); else p.y += he * .5 - 1.42;
        if (im >= 12u || s > .13) { vec2 g = p / t + .5; if (all(greaterThan(g, vec2(0.))) && all(lessThan(g, vec2(1.)))) { vec4 w = textureGrad(uT, vec3(g, float(im)), dx / t, dy / t); c = mix(c, w.rgb * (.9 + .2 * s), w.a); if (im == 10u || im == 11u) neige = uNeige * step(abs(g.y - .222), .02) * w.a; } }
        if (facon == 5u) {                                               // balcon : bandeau de bois (relayé de près par le vrai volume) et ombre sur l'étage du dessous
          float y = uv.y - k.y * he; if (rang > max(prem, 0) && y < 1.) c = textureGrad(uT, vec3(e, 1.), dx / 2.4, dy / 2.4).rgb * uPal[4u + (vA.y >> 5)] * 1.34;
          else if (rang < int(vB.y) - 1) { float d = dot(normalize(n.xy + 1e-5), uSoleil.xy), h = he - y; if (d > .02) soleil = smoothstep(-.05, .1, h - 1.35 * uSoleil.z / d); occ *= 1. - .35 * exp(-h * 1.1); } }
      } }
    if (facon <= 5u && vRel > 0.) {                                      // ombre portée du débord de toit sur le mur
      float d = dot(normalize(n.xy + 1e-5), uSoleil.xy); if (d > .02) { float l = vRel * uSoleil.z / d; soleil *= smoothstep(l - .04, l + .1, vU.z * uR + .2); } occ *= 1. - .3 * exp(-vU.z * 1.5); }
    if (facon == 11u && uNeige > .5) neige = smoothstep(.44, .5, uv.y);  // tranche de neige au bord du toit
    if (facon == 15u) neige = 1.;
  }
  if (uNeige > .5) {
    if (n.z > .3 && !(facon == 10u && vA.x == 17u)) neige = 1.; if (facon == 15u) n = vec3(0., 0., 1.);
    if (facon == 10u && n.z > 0. && length(V) < 700.) { vec3 r = cross(dFdx(vP), dFdy(vP)); if (dot(r, r) > 1e-14) { r = normalize(r); if (dot(r, V) < 0.) r = -r; if (r.z > .1) n = r; } }      // bord arrondi du manteau
    float g = textureGrad(uT, vec3(vP.xy / 6., 3.), dFdx(vP.xy) / 6., dFdy(vP.xy) / 6.).r; c = mix(c, vec3(.735, .755, .79) * (.93 + .1 * g), neige);
  }
  occ *= 1. - .38 * exp(-max(vU.w, 0.) * 1.1) * (1. - neige);           // pied des murs plus sombre
  vec3 l = eclairer(c, n, vP) - c * uLumiere * max(dot(n, uSoleil), 0.) * (1. - soleil); if (uNeige > .5) l = mix(l, vec3(.86, .885, .93), neige * .38);      // la neige diffuse beaucoup : ses ombres restent claires, comme sur la carte
  f = vec4(l * occ, 1.); }`;

decor.ajouter({
  nom: "batiments", maille: 15, rayon: 2200, rayonEco: 1300, garderDonnees: false,

  /* Chaque case a deux tampons : le CORPS (murs, toits), gardé tant que la case est là, et le DÉTAIL, fabriqué seulement pour les blocs proches et refait quand on se déplace.
     Les détails pèsent trois fois plus que le corps : les garder partout coûtait 30 Mo à Chamonix. */
  async charger(c) { const fin = c.distance < this.fin(); c.brut = await batiLire(c, fin); if (!c.brut.l.length) return null; const d = await this.construire(c, null, this.hiver()); d.simple = c.brut.simple; return d; },
  fin: () => decor.econome() ? 280 : BATI_FIN, hiver: () => !!decor.scene?.neige,

  // masque : null pour le corps, sinon la liste (0 ou 1) des blocs à détailler
  async construire(c, masque, manteau) {
    const { u, l } = c.brut, arret = c.arret; let bas = 1e9, haut = -1e9; for (const b of l) { bas = Math.min(bas, ...b.s[0]); haut = Math.max(haut, b.f ?? b.g, b.g); } bas -= 5; haut += 25;
    const base = (bas + haut) / 2, pas = Math.max(.02, (haut - bas) / 64000), K = new BatiCarnet(base, pas, masque ? "detail" : "corps", manteau), riche = l.length <= BATI_MAX_DETAIL, voisins = batiVoisins(l); let rang = 0; let t = performance.now();
    for (const b of l) {
      if (performance.now() - t > 8) { await new Promise(r => setTimeout(r, 0)); await decor.calme(); if (arret.signal.aborted || !c.brut) throw new Error("arrêt"); t = performance.now(); }
      const p = b.a[0][0], q = v => Math.max(0, Math.min(BATI_BLOCS - 1, Math.floor((v / c.cote + .5) * BATI_BLOCS))), bloc = q(p[1]) * BATI_BLOCS + q(p[0]), v = voisins[rang++]; if (masque && !masque[bloc]) continue; try { batiFabriquer(K, b, bloc, riche, v); } catch (e) { console.warn("décor : bâtiment", b.id, e.message); }
    }
    // ordre des triangles : volumes puis annexes ; ou détails puis ombres, bloc par bloc
    const L = K.listes, noms = masque ? [] : ["corps", "annexe"]; if (masque) for (const s of "do") for (let i = 0; i < BATI_BLOCS ** 2; i++) noms.push(s + i); let n = 0; for (const k of noms) n += L[k]?.length || 0; const ix = K.n > 65535 ? new Uint32Array(n) : new Uint16Array(n), bornes = new Uint32Array(noms.length + 1); n = 0; noms.forEach((k, i) => { bornes[i] = n; if (L[k]) { ix.set(L[k], n); n += L[k].length; } }); bornes[noms.length] = n;
    return { v: K.b.slice(0, K.n * 32), ix, bornes, base, pas, u, bas, haut, masque, manteau };
  },

  preparer(gl) {
    this.prog = decor.programme(gl, BATI_VS, BATI_FS); this.multi = gl.getExtension("WEBGL_multi_draw"); this.nb = new Int32Array(80); this.ou = new Int32Array(80); this.pal = new Float32Array(BATI_PALETTE.flat()); this.pl = new Float32Array(16);
    const { T, nb, tout } = batiPeindre(), a = gl.getExtension("EXT_texture_filter_anisotropic"); this.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, T, T, nb); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, T, T, nb, gl.RGBA, gl.UNSIGNED_BYTE, tout); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (a) gl.texParameterf(gl.TEXTURE_2D_ARRAY, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  },

  // un tampon prêt à dessiner : { vao, vb, ib, bornes, type, oi }
  tampon(gl, d) {
    const t = { vao: gl.createVertexArray(), vb: gl.createBuffer(), ib: gl.createBuffer(), bornes: d.bornes, oi: d.ix.BYTES_PER_ELEMENT, type: d.ix.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, octets: d.v.byteLength + d.ix.byteLength, masque: d.masque, manteau: d.manteau }; gl.bindVertexArray(t.vao); gl.bindBuffer(gl.ARRAY_BUFFER, t.vb); gl.bufferData(gl.ARRAY_BUFFER, d.v, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, t.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.ix, gl.STATIC_DRAW); for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 0); }
    gl.vertexAttribPointer(0, 4, gl.SHORT, false, 32, 0); gl.vertexAttribPointer(1, 4, gl.SHORT, false, 32, 8); gl.vertexAttribPointer(2, 4, gl.BYTE, true, 32, 16); for (let i = 0; i < 3; i++) gl.vertexAttribIPointer(3 + i, 4, gl.UNSIGNED_BYTE, 32, 20 + 4 * i); gl.bindVertexArray(null); return t;
  },
  rendre(gl, t) { if (t) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.vb); gl.deleteBuffer(t.ib); } },
  televerser(gl, c) { const d = c.donnees; c.corps = this.tampon(gl, d); c.base = d.base; c.pas = d.pas; c.u0 = d.u; c.zMin = d.bas * relief; c.zMax = d.haut * relief; c.simple = d.simple; },
  // remplace le corps ou le détail d'une case, l'ancien restant affiché jusque-là
  remplacer(gl, c, d) { if (d.masque) { this.rendre(gl, c.detail); c.detail = this.tampon(gl, d); } else { this.rendre(gl, c.corps); c.donnees = d; this.televerser(gl, c); c.donnees = null; } c.poids = c.corps.octets + (c.detail?.octets || 0); decor.dernierEnvoi = performance.now(); },

  /* Au repos seulement : ce qui manque aux cases proches, un travail à la fois, la plus proche d'abord. */
  entretenir(gl, s, cases, pres) {
    if (this.pret2) { const { c, d } = this.pret2; this.pret2 = null; if (c.monte) this.remplacer(gl, c, d); } if (this.travaille) return; const B2 = BATI_BLOCS ** 2, hiver = this.hiver();
    const lancer = (c, f) => { this.travaille = true; f().then(d => { if (d && c.monte) { this.pret2 = { c, d }; decor.redessiner(); } }, () => { c.rate = (c.rate || 0) + 1; }).finally(() => { this.travaille = false; }); };
    for (const c of cases) { if (c.distance > BATI_FIN || c.rate > 3) break;
      if (c.simple && c.distance < this.fin()) return lancer(c, async () => { const b = await batiLire(c, true); if (!c.monte) return null; b.simple = false; c.brut = b; if (c.detail) c.detail.perime = true; return this.construire(c, null, hiver); });
      if (hiver && !c.corps.manteau && c.distance < BATI_FIN * .7) return lancer(c, () => this.construire(c, null, true));
      if (c.distance > pres) continue; let manque = !c.detail || c.detail.perime; if (!manque) for (let i = 0; i < B2; i++) if (!c.detail.masque[i] && this.distanceBloc(s, c, i) < pres) { manque = true; break; } if (!manque) continue;
      const masque = new Uint8Array(B2); for (let i = 0; i < B2; i++) masque[i] = this.distanceBloc(s, c, i) < pres + BATI_MARGE ? 1 : 0; return lancer(c, () => this.construire(c, masque, false)); }
    for (const c of decor.cases.values()) if (c.partie === this && c.detail && c.distance > pres * 2) { this.rendre(gl, c.detail); c.detail = null; c.poids = c.corps.octets; }
  },

  // envoie k morceaux préparés dans this.nb / this.ou : un seul appel si le téléphone sait les grouper
  envoyer(gl, s, t, k) { if (!k) return; for (let i = 0; i < k; i++) s.triangles += this.nb[i] / 3; if (this.multi && k > 1) { this.multi.multiDrawElementsWEBGL(gl.TRIANGLES, this.nb, 0, t.type, this.ou, 0, k); s.appels++; } else for (let i = 0; i < k; i++) { gl.drawElements(gl.TRIANGLES, this.nb[i], t.type, this.ou[i]); s.appels++; } },
  ajouter(t, k, a, b) { const n = t.bornes[b] - t.bornes[a], o = t.bornes[a] * t.oi; if (!n) return k; if (k && this.ou[k - 1] + this.nb[k - 1] * t.oi === o) { this.nb[k - 1] += n; return k; } this.nb[k] = n; this.ou[k] = o; return k + 1; },
  distanceBloc(s, c, i) { const t = c.cote / BATI_BLOCS, x = c.centre[0] - c.cote / 2 + (i % BATI_BLOCS + .5) * t, y = c.centre[1] - c.cote / 2 + (Math.floor(i / BATI_BLOCS) + .5) * t; return Math.max(0, Math.hypot(x - s.camera[0], y - s.camera[1], Math.max(0, s.camera[2] - c.zMax)) - t * .7); },
  // un bloc est-il devant la caméra, et à quelle distance ? (-1 : hors de l'image)
  blocVu(s, c, i) { const t = c.cote / BATI_BLOCS, x = c.centre[0] - c.cote / 2 + (i % BATI_BLOCS + .5) * t, y = c.centre[1] - c.cote / 2 + (Math.floor(i / BATI_BLOCS) + .5) * t, z = (c.zMin + c.zMax) / 2, r = t * .75 + 25 + (c.zMax - c.zMin) / 2, m = s.m; for (let k = 0; k < 2; k++) for (let g = -1; g < 2; g += 2) { const a = m[3] + g * m[k], b = m[7] + g * m[4 + k], e = m[11] + g * m[8 + k], f = m[15] + g * m[12 + k]; if (a * x + b * y + e * z + f < -r * Math.sqrt(a * a + b * b + e * e)) return -1; } return this.distanceBloc(s, c, i); },

  dessiner(gl, s, cases) {
    if (!cases.length) return; const p = this.prog, pres = BATI_PRES * (.45 + .55 * s.qualite), moyen = BATI_MOYEN * (.4 + .6 * s.qualite), B2 = BATI_BLOCS ** 2; decor.utiliser(gl, p); gl.uniform1f(p.u("uR"), relief); gl.uniform3fv(p.u("uPal"), this.pal); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.uniform1i(p.u("uT"), 0);
    if (!decor.bouge()) this.entretenir(gl, s, cases, pres);
    const placer = (c, t) => { gl.bindVertexArray(t.vao); gl.uniform3f(p.u("uBase"), c.centre[0], c.centre[1], c.base); gl.uniform2f(p.u("uEch"), c.u0 / decor.u, c.pas); };
    for (const c of cases) { placer(c, c.corps); this.envoyer(gl, s, c.corps, this.ajouter(c.corps, 0, 0, c.distance < moyen ? 2 : 1)); if (c.distance >= pres || !c.detail) continue; let k = 0; for (let i = 0; i < B2; i++) { const d = this.blocVu(s, c, i); if (d >= 0 && d < pres) k = this.ajouter(c.detail, k, i, i + 1); } if (k) { gl.bindVertexArray(c.detail.vao); this.envoyer(gl, s, c.detail, k); } }
    // assombrissement du sol au pied des murs : multiplié par-dessus le terrain, tout près seulement
    if (s.qualite > .5) { let ouvert = false; for (const c of cases) { if (c.distance >= pres * .7) break; if (!c.detail) continue; let k = 0; for (let i = 0; i < B2; i++) { const d = this.blocVu(s, c, i); if (d >= 0 && d < pres * .7) k = this.ajouter(c.detail, k, B2 + i, B2 + i + 1); } if (!k) continue; if (!ouvert) { ouvert = true; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -8); } placer(c, c.detail); this.envoyer(gl, s, c.detail, k); }
      if (ouvert) { gl.disable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); gl.disable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(0, 0); } }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  },

  oublier(gl, c) { this.rendre(gl, c.corps); this.rendre(gl, c.detail); c.corps = c.detail = c.brut = null; },
  vider(gl) { if (this.prog) gl.deleteProgram(this.prog.p); if (this.tex) gl.deleteTexture(this.tex); this.prog = this.tex = null; },
});
