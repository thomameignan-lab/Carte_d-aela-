/* ======================================================================
   14h. VISÉE : LA ROCHE SUR LES PAROIS
   La même roche que dans la vue 3D (372), aux mêmes endroits : mêmes images de roche, mêmes règles, recopiées ici parce que les jumelles dessinent point par point, sans la carte graphique.
   Elle est peinte dans l'image de la vue posée, jamais pendant un mouvement : tourner ou zoomer ne coûte donc rien de plus. Chaque point de roche dépend du lieu et de l'altitude, pas de l'écran : rien ne glisse sur la montagne.
   C'est un habillage : la forme de la paroi et la teinte viennent des données, les fissures et le grain sont imaginés.
   Si 372 change d'aspect, rocheVisee est à changer aussi.
   ====================================================================== */
const ROCHE_VISEE = { images: null, enPanne: false, patience: 1800, soleil: [Math.sin(215 * Math.PI / 180) * Math.cos(40 * Math.PI / 180), Math.cos(215 * Math.PI / 180) * Math.cos(40 * Math.PI / 180), Math.sin(40 * Math.PI / 180)] };
// patience : si l'image rapide (roche calculée un point sur quatre) prend plus de tant de millisecondes, le téléphone peine : on en reste là
/* Les trois images de roche de la 3D, fabriquées une fois par la carte graphique, relues, puis réduites de moitié en moitié pour le lointain. */
function preparerRocheVisee() {
  const S = ROCHE_VISEE; if (S.images || S.enPanne) return S.images; let gl = null; try {
    gl = document.createElement("canvas").getContext("webgl2"); if (!gl) throw new Error("pas de WebGL2"); const cadre = gl.createFramebuffer(), images = FALAISES_fabriquer(gl, { setDirty() {} }); gl.bindFramebuffer(gl.FRAMEBUFFER, cadre);
    S.images = images.map((t, i) => { let n = i === 1 ? FALAISES.taille / 2 : FALAISES.taille, a = new Uint8Array(n * n * 4); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, a); const l = [a];
      while (n > 1) { const m = n >> 1, b = new Uint8Array(m * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 4; c++) { const o = (2 * y * n + 2 * x) * 4 + c; b[(y * m + x) * 4 + c] = (a[o] + a[o + 4] + a[o + n * 4] + a[o + n * 4 + 4] + 2) >> 2; } l.push(b); a = b; n = m; } return l; });
    if (gl.getError()) throw new Error("lecture"); } catch (e) { S.enPanne = true; S.images = null; console.warn("jumelles : roche,", e.message); } finally { gl?.getExtension("WEBGL_lose_context")?.loseContext(); } return S.images;
}
// Force de la roche pour les cartes affichées : 0 sur une carte dessinée (SCAN 25, plan). Rien à calculer : null
function reglerRocheVisee(v) {
  if (!v.carte) return null; const { force, couleurs } = FALAISES_melange(); if (force <= 0 || !preparerRocheVisee()) return null; const c = v.pos, o = carte.project(c, 19);
  return { force, couleurs, neige: melange3D.some(m => m.def.neige && m.fondu > 0) ? 1 : 0, ox: o.x, oy: o.y, m19: mailleSoleil(19, o.y / 256), cris: new Map(), cle: [], img: [] };
}
// Pente (vers l'est, vers le nord) ; en hiver aussi la pente adoucie et le creux en travers, comme fal_points dans 372. Rangées dans PENTE_VISEE.
const PENTE_VISEE = new Float64Array(4);
function penteVisee(b, x, y, z, neige) {
  const P = PENTE_VISEE, e = b.m * 1.2; P[0] = (hauteurEn(b, x + e, y) - hauteurEn(b, x - e, y)) / (2 * e) || 0; P[1] = (hauteurEn(b, x, y + e) - hauteurEn(b, x, y - e)) / (2 * e) || 0; P[2] = P[3] = 0; if (!neige || P[0] * P[0] + P[1] * P[1] < .2) return;
  const l = Math.max(9, b.m * 2), E = hauteurEn(b, x + l, y), O = hauteurEn(b, x - l, y), N = hauteurEn(b, x, y + l), S = hauteurEn(b, x, y - l); let gx = E - O, gy = N - S; if (!(gx === gx && gy === gy)) return; const n = Math.hypot(gx, gy); P[2] = n / (2 * l); gx /= n || 1; gy /= n || 1; P[3] = ((E + O - 2 * z) * gy * gy + (N + S - 2 * z) * gx * gx) / (l * l);
}

/* ---------- Lire les images ---------- */
const doucePente = (a, b, x) => { const t = (x - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }, entre01 = (x, a, b) => x < a ? a : x > b ? b : x;
// Une image de roche au point (x, y), en mètres, répétée f fois sur 16 384 m. pix : taille d'un point d'écran, en mètres. Trop fine pour l'écran, elle s'efface en un ton uni : pas de moiré.
function lireRoche(image, n, x, y, f, pix, s) {
  const k = f / 16384, m = pix * k; if (m > .4) { s[0] = s[1] = s[2] = s[3] = .5; return; } let niv = 0; for (let g = m * n; g > 1.42; g *= .5) niv++; const a = image[niv], t = n >> niv, q = t - 1; let u = x * k, w = y * k; u = (u - Math.floor(u)) * t - .5; w = (w - Math.floor(w)) * t - .5;
  const i = Math.floor(u), j = Math.floor(w), p = u - i, r = w - j, j0 = (j & q) * t, j1 = (j + 1 & q) * t, i0 = i & q, i1 = i + 1 & q, A = (j0 + i0) * 4, B = (j0 + i1) * 4, C = (j1 + i0) * 4, D = (j1 + i1) * 4, b = p * (1 - r) / 255, c = (1 - p) * r / 255, d = p * r / 255, e = (1 - p) * (1 - r) / 255;
  s[0] = a[A] * e + a[B] * b + a[C] * c + a[D] * d; s[1] = a[A + 1] * e + a[B + 1] * b + a[C + 1] * c + a[D + 1] * d; s[2] = a[A + 2] * e + a[B + 2] * b + a[C + 2] * c + a[D + 2] * d; s[3] = a[A + 3] * e + a[B + 3] * b + a[C + 3] * c + a[D + 3] * d;
}
// La carte au point (X, Y), en points du zoom 19, lue au zoom z ; sinon plus large, sinon plus fin. Faux si rien n'est chargé.
const TEINTE = new Float64Array(3), ECHELLE19 = Array.from({ length: 20 }, (_, z) => 2 ** (z - 19));
function lireCarteVisee(S, images, z, X, Y) {
  for (let k = 0, q = z; k < 14; k++) { const f = ECHELLE19[q], x = X * f, y = Y * f, tx = Math.floor(x / 256), ty = Math.floor(y / 256), cle = (q * 1048576 + tx) * 1048576 + ty; if (S.cle[q] !== cle) { S.cle[q] = cle; S.img[q] = images.get(cle) || null; } const im = S.img[q];
    if (im) { const u = Math.max(0, Math.min(254.999, x - tx * 256 - .5)), w = Math.max(0, Math.min(254.999, y - ty * 256 - .5)), i = u | 0, j = w | 0, p = u - i, r = w - j, o = j * 256 + i, a = im[o], b = im[o + 1], c = im[o + 256], d = im[o + 257]; if (a === CARTE_VIDE) return false; const e = (1 - p) * (1 - r) / 255, g = p * (1 - r) / 255, h = (1 - p) * r / 255, l = p * r / 255;
      TEINTE[0] = (a & 255) * e + (b & 255) * g + (c & 255) * h + (d & 255) * l; TEINTE[1] = (a >> 8 & 255) * e + (b >> 8 & 255) * g + (c >> 8 & 255) * h + (d >> 8 & 255) * l; TEINTE[2] = (a >> 16 & 255) * e + (b >> 16 & 255) * g + (c >> 16 & 255) * h + (d >> 16 & 255) * l; return true; }
    q = q <= z ? (q > 10 ? q - 1 : z + 1) : q + 1; if (q > 19) return false; }
  return false;
}

/* ---------- Une façade verticale vue de face (fal_facade dans 372) ----------
   FACADE cumule : bosses gx, gy des deux façades, creux, zone, taches, coulures, puis de combien décaler la lecture de la photo. */
const FACADE = new Float64Array(9), lu1 = new Float64Array(4), lu2 = new Float64Array(4), lu3 = new Float64Array(4), lu4 = new Float64Array(4), lu5 = new Float64Array(4), lu6 = new Float64Array(4);
function facadeVisee(x, y, massif, pix, cris, p, ou) {              // p : part de cette façade ; ou : 0 est-ouest, 1 nord-sud
  const I = ROCHE_VISEE.images, grain = I[1], F = FACADE, e = lu1, b = lu2, c = lu3, d = lu4, a = lu5, a2 = lu6; lireRoche(grain, 256, x, y, 32, pix, e); const zone = e[3]; lireRoche(grain, 256, x + 333, y + 333, 80, pix, e); lireRoche(grain, 256, x + 40 * zone, y + 40 * zone, 240, pix, b); lireRoche(grain, 256, x, y, 1008, pix, c); lireRoche(grain, 256, x, y, 4000, pix, d);
  const qx = cris ? x : x + (b[3] - .5) * 6, qy = cris ? y : y + (e[3] - .5) * 10 + (b[3] - .5) * 3 + (c[3] - .5) * .8, choix = doucePente(.47, .53, massif), net = cris ? .35 + .75 * doucePente(.34, .62, zone) : .45 + .55 * doucePente(.36, .6, e[3]), im = cris ? I[2] : I[0];
  if (choix < 1) lireRoche(im, 512, qx, qy, cris ? 72 : 64, pix, a); if (choix > 0) { lireRoche(im, 512, qx + 911, qy + 57, cris ? 104 : 96, pix, a2); if (choix >= 1) a.set(a2); else for (let i = 0; i < 4; i++) a[i] += (a2[i] - a[i]) * choix; }
  const casse = .1 + .75 * doucePente(.42, .7, b[3] * .35 + e[3] * .65) * (cris ? .5 : 1), A0 = a[0] - .5, A1 = a[1] - .5;
  F[ou] += p * (A0 * 1.15 * net + ((b[0] - .5) * .9 + (c[0] - .5) * .8) * casse + (d[0] - .5) * .35); F[2] += p * (A1 * 1.15 * net + ((b[1] - .5) * .9 + (c[1] - .5) * .8) * casse + (d[1] - .5) * .35);
  F[3] += p * ((a[2] - .5) * net + ((b[2] - .5) * .9 + (c[2] - .5) * .8) * (.25 + casse) + (d[2] - .5) * .4); F[4] += p * zone; F[5] += p * (b[3] * .55 + c[3] * .45); F[6] += p * a[3];
  F[7] += p * (cris ? A0 * 46 + (c[0] - .5) * 9 : (b[3] - .5) * 13 + (c[3] - .5) * 7); F[8] += p * (cris ? A1 * 34 + (c[1] - .5) * 9 : (e[3] - .5) * 9 + (c[3] - b[3]) * 4 + (d[3] - .5) * 1.5);
}
/* ---------- Couleur d'un point (fal_peindre dans 372) ----------
   c : couleur de la carte ; X, Y : place en points du zoom 19 ; alt : altitude ; px, py : pente ; large, creux : voir penteVisee ; pix : taille d'un point d'écran en mètres, le long de la paroi. */
function rocheVisee(S, images, c, X, Y, alt, px, py, large, creux, pix) {
  const raide = Math.hypot(px, py), neige = S.neige; if (Math.max(raide, large) < .62) return c; const pr = (c & 255) / 255, pv = (c >> 8 & 255) / 255, pb = (c >> 16 & 255) / 255, soleil = ROCHE_VISEE.soleil, lp = .3 * pr + .59 * pv + .11 * pb;
  const long = Math.sqrt(raide * raide + 1), Nx = -px / long, Ny = -py / long, Nz = 1 / long, ax = px / raide, ay = py / raide, T = FALAISES.tourTerre / 134217728, P = FALAISES.periode, lx = X * T % P, ly = P - Y * T % P;      // 134217728 : largeur du monde en points, au zoom 19. Même repère que la 3D
  const cle = (X >> 11) * 65536 + (Y >> 11); let cris = S.cris.get(cle); if (cris === undefined) { const q = carte.unproject([X, Y], 19); S.cris.set(cle, cris = FALAISES_cristallin(q.lat, q.lng) > .5); }
  const F = FACADE.fill(0); lireRoche(ROCHE_VISEE.images[1], 256, lx, ly, 16, 60, lu1); const massif = lu1[3], z = alt + (massif - .5) * 26 + lx * .0625 - ly * .125, wx = doucePente(.4, .6, Nx * Nx / (Nx * Nx + Ny * Ny)); if (wx > 0) facadeVisee(ly, z, massif, pix, cris, wx, 1); if (wx < 1) facadeVisee(lx, z, massif, pix, cris, 1 - wx, 0);
  const creuxRoche = F[3], zone = F[4], tache = F[5], coulure = F[6];
  // teinte : la photo lue large, et décalée par la roche, pour qu'aucune colonne de couleur ne file du haut en bas
  const etire = doucePente(1, 2.6, raide), r = Math.max(7 + 10 * etire, pix * 1.5) / S.m19, dec = (1 + .7 * etire) / S.m19, xi = X + (-ay * F[7] + ax * F[8]) * dec, yi = Y - (ax * F[7] + ay * F[8]) * dec, zm = Math.max(10, Math.min(14, 14 - Math.round(etire + Math.max(0, Math.log2(pix / 6))))); let mr = 0, mv = 0, mb = 0, n = 0, froid = 0;
  for (let i = -1; i <= 1; i += 2) if (lireCarteVisee(S, images, zm, xi - i * ay * r * 1.4, yi - i * ax * r * 1.4)) { const R = TEINTE[0], V = TEINTE[1], B = TEINTE[2]; mr += R; mv += V; mb += B; n++; froid = Math.max(froid, doucePente(-.01, .03, B - R) * doucePente(.42, .56, .3 * R + .59 * V + .11 * B)); } if (!n) { mr = pr; mv = pv; mb = pb; n = 1; } mr /= n; mv /= n; mb /= n;
  let R = pr, V = pv, B = pb; if (lireCarteVisee(S, images, Math.max(zm, Math.min(16, 19 - Math.ceil(Math.max(0, Math.log2(pix / S.m19))))), xi, yi)) { R = TEINTE[0]; V = TEINTE[1]; B = TEINTE[2]; }
  const vert = doucePente(.03, .15, (mv - Math.max(mr, mb)) / Math.max(.05, mv)), km = Math.max(.3 + .55 * etire, doucePente(.3, .42, Math.max(R, V, B) - Math.min(R, V, B))); R += (mr - R) * km; V += (mv - V) * km; B += (mb - B) * km;
  let Gx = F[0], Gy = F[1], Gz = F[2]; const gn = Gx * Nx + Gy * Ny + Gz * Nz, franc = .3 + .7 * doucePente(1.1, 2, raide), kg = FALAISES.relief * 1.6 * franc; Gx = Nx - (Gx - Nx * gn) * kg; Gy = Ny - (Gy - Ny * gn) * kg; Gz = Nz - (Gz - Nz * gn) * kg; const gl = Math.sqrt(Gx * Gx + Gy * Gy + Gz * Gz), nz = Gz / gl, saillie = nz - Nz;
  const herbe = doucePente(.04, .14, (V - Math.max(R, B)) / Math.max(.05, V)); let paroi;
  if (neige) paroi = doucePente(1.2, 1.4, Math.max(large, raide * .9) + (zone - .5) * .7 + (tache - .5) * 1.7 - saillie * (cris ? .5 : 1.4) - entre01(creux, -.4, .7) * 1.3 * (1 - doucePente(1.6, 2.4, Math.max(raide, large))) - creuxRoche * .3) * doucePente(.95, 1.2, large + (tache - .5) * .5);
  else paroi = doucePente(.92, 1.5, raide - saillie * .8 + (tache - .5) * .9 - creuxRoche * .25 - vert * .75);
  const sat = Math.max(pr, pv, pb) - Math.min(pr, pv, pb), trait = S.couleurs ? doucePente(.45, .6, sat) : doucePente(.34, .48, sat); paroi *= S.force * (1 - trait); const leveSol = Math.max(0, .3 - lp) * .4 * doucePente(.62, 1.1, raide) * (1 - vert) * (1 - trait) * S.force;
  let r0 = 0, v0 = 0, b0 = 0; if (paroi > 0) {
    const lv = .3 * R + .59 * V + .11 * B, leve = Math.max(0, .3 - lv) * .4 * (1 - herbe) * (1 - vert), blanche = neige * doucePente(-.015, .03, B - R) * doucePente(.4, .55, lv), gris = cris ? .42 : .56; let clair = lv + (gris - lv) * .14 * (1 - herbe); clair += ((cris ? .42 : .55) * (.75 + .4 * lv) - clair) * blanche;
    const kb = Math.max(.25 * (1 - herbe), leve * 3.5, blanche), hiver = neige * .8, br = (cris ? 1.06 : 1.03) * (1 - hiver) + hiver, bb = (cris ? .91 : .95) * (1 - hiver) + 1.01 * hiver, il = 1 / Math.max(.04, lv), kc = (clair + leve) * (1 + (tache - .5) * .24 + (zone - .5) * .14);
    r0 = (R * il * (1 - kb) + br * kb) * kc; v0 = (V * il * (1 - kb) + kb) * kc; b0 = (B * il * (1 - kb) + bb * kb) * kc;
    const noir = .6 * entre01(.5 - coulure, 0, .5) * 2 * (1 - doucePente(.5, .7, zone)) * (cris ? .4 : 1) * (1 - herbe), ocre = .45 * doucePente(.66, .82, coulure + (tache - .5) * .4) * doucePente(cris ? -.03 : .02, cris ? .05 : .1, mr - mb) * doucePente(.5, .6, zone) * (1 - herbe);
    r0 += (clair * 1.13 - r0) * ocre; v0 += (clair * .97 - v0) * ocre; b0 += (clair * .79 - b0) * ocre;
    const l0 = .7 + .3 * (Nx * soleil[0] + Ny * soleil[1] + Nz * soleil[2]), l1 = .7 + .3 * (Gx * soleil[0] + Gy * soleil[1] + Gz * soleil[2]) / gl, k = entre01(1 + creuxRoche * franc * (1.2 - .6 * herbe), .55, 1.25) * entre01(1 + (l1 / l0 - 1) * (cris ? 2.6 : 1.5), cris ? .42 : .5, cris ? 1.38 : 1.24) * (1 + (entre01(.4 + .84 * l0, .6, 1.18) - 1) * .9 * franc);
    r0 *= k * (1 - .34 * noir); v0 *= k * (1 - .32 * noir); b0 *= k * (1 - .29 * noir);
    if (!neige) { const vire = doucePente(.1, .26, saillie + (tache - .5) * .12) * (1 - doucePente(1.1, 2.6, raide)) * .25 * (cris ? .7 : 1); r0 += (mr * .4 + .48 * clair - r0) * vire; v0 += (mv * .4 + .516 * clair - v0) * vire; b0 += (mb * .4 + .324 * clair - b0) * vire; }
    else { const fort = Math.max(raide, large), tient = .92 * froid * (1 - herbe) * doucePente(1, 1.3, large) * doucePente(.45, .7, raide / fort) * doucePente(cris ? .055 : 0, cris ? .15 : .065, saillie * (cris ? .55 : 1) + (tache - .5) * (cris ? .05 : .14) + (zone - .5) * (cris ? .16 : 0) + Math.max(0, 1.7 - fort) * .12 + entre01(creux, -.1, .4) * .25 * (1 - doucePente(1.6, 2.3, fort))) * (1 - doucePente(2, 8, raide)), kn = entre01(.72 + .32 * l1, 0, 1); r0 += (.86 * kn - r0) * tient; v0 += (.89 * kn - v0) * tient; b0 += (.94 * kn - b0) * tient; }
    if (S.couleurs) { const q = entre01((.3 * r0 + .59 * v0 + .11 * b0) / Math.max(.04, lp), .5, 2.2) - 1; r0 += (pr + pr * q - r0) * S.couleurs; v0 += (pv + pv * q - v0) * S.couleurs; b0 += (pb + pb * q - b0) * S.couleurs; }      // pentes : leurs teintes restent
  }
  const f = (a, p) => { a += (p - a) * paroi; return a <= 0 ? 0 : a >= 1 ? 255 : a * 255 + .5 | 0; }; return 0xff000000 | f(pb + leveSol * 1.04, b0) << 16 | f(pv + leveSol, v0) << 8 | f(pr + leveSol, r0);
}
/* Taille d'un point d'écran sur la paroi : lat = sa largeur à cette distance ; il s'allonge quand la paroi est vue de biais. sx, sy : direction du regard. */
const tailleVisee = (lat, px, py, sx, sy, te) => { const face = Math.abs(px * sx + py * sy - te) / Math.sqrt((px * px + py * py + 1) * (1 + te * te)), l = lat / Math.max(.06, face); return (Math.sqrt(lat * l) + l) / 2; };
// Images du tour d'horizon, rangées comme celles de la vue détaillée
function imagesTour(tex) { const m = new Map(); for (const t of tex || []) for (const [q, b] of t.carres) { const [x, y] = q.split("/").map(Number); m.set((t.z * 1048576 + x) * 1048576 + y, b); } return m; }
