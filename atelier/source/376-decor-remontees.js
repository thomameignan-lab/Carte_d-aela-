/* ======================================================================
   DÉCOR 3D : REMONTÉES MÉCANIQUES et LIGNES ÉLECTRIQUES. Rien ne bouge.
   Des données IGN viennent : le tracé, la place de chaque pylône et l'altitude du câble à chaque appui, le type de remontée, la hauteur des pylônes électriques.
   Est supposé, faute de donnée : la forme exacte des pylônes, des gares et des sièges, l'écartement des câbles, l'espacement des véhicules, les couleurs.
   Tout est rangé dans quelques « lots » (un modèle + la liste de ses exemplaires) : un lot = un seul ordre à la carte graphique.
   ====================================================================== */
const REM_TYPES = {      // g : demi-écart des deux câbles (m) ; pas : mètres entre deux véhicules ; hg : hauteur mini du câble en gare ; hp : hauteur mini / habituelle aux pylônes ; fl : flèche = fl x portée² ; marge : place à garder sous le câble ; fut : grosseur du pylône
  siege6: { g: 3, pas: 32, places: 6, modele: "siege", gare: "gareSiege", hg: 4.5, hp: [6, 12], fl: 7e-5, marge: 5, fut: 1.12 },
  siege4: { g: 2.5, pas: 18, places: 4, modele: "siege", gare: "gareFixe", hg: 4.3, hp: [5.5, 10], fl: 7e-5, marge: 4.8, fut: .9 },
  cabine: { g: 3.1, pas: 66, places: 1, modele: "cabineTC", gare: "gareCabine", hg: 4.9, hp: [7, 15], fl: 7e-5, marge: 5.5, fut: 1.25 },
  telepherique: { g: 4.6, places: 1, modele: "grandeCabine", gare: "gareTelepherique", hg: 8.2, hp: [14, 30], fl: 3e-5, marge: 10, fut: 1.5 },
  teleski: { g: .95, pas: 15, places: 1, modele: "perche", gare: "gareTeleski", hg: 3.6, hp: [4.5, 7], fl: 8e-5, marge: 3, fut: .5 },
  pulse: { g: 3.1, pas: 830, groupe: 3, places: 1, modele: "cabineTC", gare: "gareCabine", hg: 4.9, hp: [10, 20], fl: 4e-5, marge: 6, fut: 1.4 },      // télécabine à très longues portées : cabines par groupes de trois
  materiel: { g: 1.2, hg: 2, hp: [4, 8], fl: 3e-5, marge: 2, fut: .6 }, tyrolienne: { g: .8, nu: true, hg: 1, hp: [1, 8], fl: 4e-5, marge: 2, fut: 0 },
  tapis: { auSol: .35 }, funiculaire: { auSol: .5 }, rail: { auSol: .7 },
};
const REM_COULEURS = [[140, 56, 50], [58, 80, 110], [62, 90, 78], [74, 79, 86], [104, 122, 140], [124, 127, 130]];
const REM_GARDE = "rem5-", LIGNES_GARDE = "elec2-", REM_MAILLE = 13, REM_ZOOM_SOL = 14, REM_PRES = { pylone: 420, siege: 240, cabine: 320 }, REM_LOIN = 3500;      // distances en mètres : modèle fin, et disparition des véhicules
const REM = { gl: null, usagers: 0, lignes: new Map(), enCours: new Map(), sols: new Map(), sale: true, image: 0, vues: [], signe: -1, oeil: [1e9, 0, 0] };
const remCode = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };
function remSouffle() { let t = performance.now(); return async () => { if (performance.now() - t > 8) { await new Promise(r => setTimeout(r)); await decor.calme(); t = performance.now(); } }; }      // rend la main au téléphone toutes les 8 ms

/* ---------- Fabrique de modèles ----------
   Un point : [x, y, z, lat, bout]. x : dans l'axe du câble, y : sur le côté, z : vers le haut. « lat » ajoute lat x (demi-écart des câbles) à y.
   « bout » dit à quoi le point est accroché : 0 le sol, 1 le fût, 2 la tête (hauteur du câble), 3 la tête penchée comme le câble, 4 le socle, 5 la poulie, 7 l'échelle, 21 à 26 une place de siège.
   Matières : 0 métal peint ou galvanisé, 1 teinte de la ligne, 2 verre, 4 échelle, 5 sans neige (à l'abri), 6 couche de neige (l'hiver seulement), 7 bois, 8 béton, 9 isolateur. */
function remModele(f) {
  const v = [], m = {
    c: [150, 155, 158], mat: 0, bout: 0,
    encre(c, mat = 0) { m.c = c; m.mat = mat; return m; },
    point(p, n) { v.push(p[0], p[1], p[2], p[3] || 0, n[0], n[1], n[2], p[4] || 0, m.c[0], m.c[1], m.c[2], m.mat); },
    tri(a, b, c, na, nb = na, nc = na) { m.point(a, na); m.point(b, nb); m.point(c, nc); },
    quad(a, b, c, d, n) { m.tri(a, b, c, n); m.tri(a, c, d, n); },
    // boîte : chaque borne est un nombre, ou [nombre, lat] pour y, ou [nombre, bout] pour z
    boite(x0, x1, y0, y1, z0, z1, sansDessous) {
      const Y = [y0, y1].map(q => Array.isArray(q) ? q : [q, 0]), Z = [z0, z1].map(q => Array.isArray(q) ? q : [q, m.bout]), X = [x0, x1], p = (i, j, k) => [X[i], Y[j][0], Z[k][0], Y[j][1], Z[k][1]];
      m.quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1), [1, 0, 0]); m.quad(p(0, 0, 0), p(0, 1, 0), p(0, 1, 1), p(0, 0, 1), [-1, 0, 0]); m.quad(p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1), [0, 1, 0]); m.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), [0, -1, 0]);
      m.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), [0, 0, 1]); if (!sansDessous) m.quad(p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0), [0, 0, -1]); return m;
    },
    // tube entre deux points, n côtés ; « couvert » ferme les bouts
    tube(a, b, r, n = 6, couvert = false) {
      const d = [b[0] - a[0], b[1] - a[1] + ((b[3] || 0) - (a[3] || 0)) * 2.5, b[2] - a[2] + ((a[4] || 0) !== (b[4] || 0) ? 5 : 0)], q = Math.hypot(...d) || 1; d.forEach((_, i) => d[i] /= q); let u = Math.abs(d[2]) > .8 ? [1, 0, 0] : [0, 0, 1]; const s = u[0] * d[0] + u[1] * d[1] + u[2] * d[2]; u = u.map((x, i) => x - s * d[i]); const h = Math.hypot(...u); u = u.map(x => x / h); const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], P = (o, N) => [o[0] + N[0] * r, o[1] + N[1] * r, o[2] + N[2] * r, o[3], o[4]];
      for (let i = 0; i < n; i++) { const [M, N] = [i, i + 1].map(j => { const t = j / n * 2 * Math.PI, c = Math.cos(t), e = Math.sin(t); return u.map((x, z) => x * c + w[z] * e); }); m.tri(P(a, M), P(a, N), P(b, N), M, N, N); m.tri(P(a, M), P(b, N), P(b, M), M, N, M); if (couvert) { m.tri(a, P(a, M), P(a, N), d.map(x => -x)); m.tri(b, P(b, M), P(b, N), d); } } return m;
    },
    // peau tendue sur des contours successifs (même nombre de points) ; peindre(i, j) choisit la couleur
    peau(C, ferme, peindre) {
      const e = q => [q[0], q[1] + (q[3] || 0) * 3, q[2]], nr = (a, b, c) => { const [p, u, w] = [e(a), e(b), e(c)], A = u.map((x, i) => x - p[i]), B = w.map((x, i) => x - p[i]), n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], h = Math.hypot(...n); return h > 1e-9 ? n.map(x => x / h) : null; }, k = C[0].length, N = C.map(l => l.map(() => [0, 0, 0])), faces = [];
      const mil = [0, 0, 0]; let nb = 0; for (const l of C) for (const p of l) { e(p).forEach((x, i) => mil[i] += x); nb++; } mil.forEach((x, i) => mil[i] = x / nb);
      for (let i = 0; i + 1 < C.length; i++) for (let j = 0; j < (ferme ? k : k - 1); j++) { const J = (j + 1) % k; let n = nr(C[i][j], C[i][J], C[i + 1][J]) || nr(C[i][j], C[i + 1][J], C[i + 1][j]); if (!n) continue; const p = e(C[i][j]), q = e(C[i + 1][J]); if (n.reduce((s, x, z) => s + x * ((p[z] + q[z]) / 2 - mil[z]), 0) < 0) n = n.map(x => -x); faces.push([i, j, J]); for (const [a, b] of [[i, j], [i, J], [i + 1, J], [i + 1, j]]) n.forEach((x, z) => N[a][b][z] += x); }      // normales tournées vers l'extérieur
      for (const l of N) for (const n of l) { const h = Math.hypot(...n) || 1; n.forEach((x, z) => n[z] = x / h); } for (const [i, j, J] of faces) { peindre?.(i, j); m.tri(C[i][j], C[i][J], C[i + 1][J], N[i][j], N[i][J], N[i + 1][J]); m.tri(C[i][j], C[i + 1][J], C[i + 1][j], N[i][j], N[i + 1][J], N[i + 1][j]); } return m;
    },
    // fût rond entre les fractions z et Z de la hauteur, e fois plus gros que le fût courant
    fut(n, z, Z, e = 1) { for (let i = 0; i < n; i++) { const [a, b] = [i, i + 1].map(j => [Math.cos(j / n * 6.283185), Math.sin(j / n * 6.283185), 0]), p = (q, h) => [q[0] * e, q[1] * e, h, 0, 1]; m.tri(p(a, z), p(b, z), p(b, Z), a, b, b); m.tri(p(a, z), p(b, Z), p(a, Z), a, b, a); } return m; },
  };
  f(m); const n = v.length / 12, b = new ArrayBuffer(n * 24), F = new Float32Array(b), I = new Int8Array(b), U = new Uint8Array(b);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { F[i * 6 + k] = v[i * 12 + k]; I[i * 24 + 16 + k] = k < 3 ? Math.round(v[i * 12 + 4 + k] * 127) : v[i * 12 + 7]; U[i * 24 + 20 + k] = v[i * 12 + 8 + k]; }
  return { octets: b, n };
}
const remOvale = (n, a, b, z, e = .5) => Array.from({ length: n }, (_, i) => { const t = (i + .5) / n * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** e * a, Math.sign(s) * Math.abs(s) ** e * b, z]; });      // rectangle aux coins arrondis
const REM_ACIER = [150, 156, 160], REM_SOMBRE = [66, 70, 75], REM_CAOUTCHOUC = [40, 40, 43], REM_BETON = [158, 154, 146], REM_BLANC = [186, 189, 191], REM_BOIS = [122, 90, 62], REM_VERRE = [58, 78, 92], REM_TOIT = [104, 111, 118], REM_NEIGE = [216, 220, 228];

const REM_MODELES = {
  // Pylône tubulaire vu de près : massif, fût conique et ses brides, échelle, traverse, balanciers à galets, passerelles, portique d'entretien
  pylone: m => {
    m.encre(REM_BETON, 8).tube([0, 0, -2], [0, 0, .4], 1.15, 8, true); m.encre(REM_SOMBRE).tube([0, 0, .4], [0, 0, .5], .85, 12, true); m.encre(REM_ACIER).fut(14, 0, 1); for (const z of [.36, .7]) m.fut(14, z, z + .012, 1.2);
    m.encre([172, 176, 179], 4).quad([-.16, -.24, 0, 0, 7], [-.16, .24, 0, 0, 7], [-.16, .24, 1, 0, 7], [-.16, -.24, 1, 0, 7], [-1, 0, 0]);
    m.encre(REM_ACIER); m.bout = 2; m.boite(-.24, .24, [-.1, -1], [.1, 1], -1.15, -.68); m.boite(-.34, .34, -.75, .75, -1.35, -.5); m.boite(-.09, .09, [1, -1], [-1, 1], 2.02, 2.2);
    for (const s of [-1, 1]) {
      const y = (a, b) => s > 0 ? [[a, 1], [b, 1]] : [[-b, -1], [-a, -1]]; m.bout = 2; m.encre(REM_ACIER).tube([0, s * -1.05, -.7, s, 2], [0, s * -1.05, 2.1, s, 2], .075, 6);
      m.bout = 3; m.boite(-1.95, 1.95, ...y(-.24, -.12), -.52, -.34); m.boite(-.1, .1, ...y(-.3, .02), -.8, -.4); for (const x of [-1.35, 1.35]) m.boite(x - .55, x + .55, ...y(-.12, -.07), -.4, -.24);
      m.encre([120, 126, 130]).boite(-2.3, 2.3, ...y(-1.02, -.46), -1.02, -.96); m.encre(REM_ACIER); for (const x of [-2.25, 0, 2.25]) m.tube([x, s * -1.02, -.96, s, 3], [x, s * -1.02, .1, s, 3], .03, 4); for (const z of [-.42, .1]) m.tube([-2.25, s * -1.02, z, s, 3], [2.25, s * -1.02, z, s, 3], .025, 4);
      for (let i = 0; i < 8; i++) { const x = -1.96 + i * .56; m.encre(REM_CAOUTCHOUC, 5).tube([x, s * .07 - .14 * s, -.25, s, 3], [x, s * .07, -.25, s, 3], .22, 10, true); m.encre([150, 138, 84], 5).tube([x, s * -.09, -.25, s, 3], [x, s * .09, -.25, s, 3], .1, 6, true); }
    }
  },
  pyloneLoin: m => {
    m.encre(REM_BETON, 8).boite(-.95, .95, -.95, .95, -2, .4, true); m.encre(REM_ACIER).fut(6, 0, 1); m.bout = 2; m.boite(-.26, .26, [-.1, -1], [.1, 1], -1.15, -.66); m.boite(-.09, .09, [1, -1], [-1, 1], 2.02, 2.2, true);
    for (const s of [-1, 1]) { const y = (a, b) => s > 0 ? [[a, 1], [b, 1]] : [[-b, -1], [-a, -1]]; m.bout = 2; m.encre(REM_ACIER).boite(-.08, .08, ...y(-1.13, -.97), -.7, 2.1, true); m.bout = 3; m.encre([74, 78, 82]).boite(-2.1, 2.1, ...y(-.2, .06), -.52, -.06); m.encre(REM_ACIER).boite(-2.3, 2.3, ...y(-1.02, -.46), -1.04, -.94); }
  },
  // Téléski : potence légère en T, deux petits galets de chaque côté
  potence: m => {
    m.encre(REM_BETON, 8).boite(-.45, .45, -.45, .45, -1.5, .25, true); m.encre(REM_ACIER).fut(8, 0, 1); m.bout = 2; m.boite(-.1, .1, [-.12, -1], [.12, 1], -.78, -.58); m.boite(-.16, .16, -.2, .2, -.9, -.4);
    for (const s of [-1, 1]) { const y = s > 0 ? [[-.12, 1], [-.05, 1]] : [[.05, -1], [.12, -1]]; m.encre(REM_ACIER).tube([0, 0, -1.7, 0, 2], [0, 0, -.7, s * .8, 2], .045, 5); m.bout = 3; m.boite(-.55, .55, ...y, -.42, -.3); m.boite(-.05, .05, ...y, -.62, -.3); for (const x of [-.42, .42]) m.encre(REM_CAOUTCHOUC, 5).tube([x, s * -.05, -.19, s, 3], [x, s * .05, -.19, s, 3], .17, 8, true); m.bout = 2; }
  },
  // Téléphérique : massifs du pylône en treillis et sabots où reposent les câbles porteurs
  sabots: m => {
    m.encre(REM_BETON, 8).boite(-3.4, 3.4, -3.4, 3.4, -4, .2, true);
    for (const s of [-1, 1]) { const y = (a, b) => s > 0 ? [[a, 1], [b, 1]] : [[-b, -1], [-a, -1]]; m.bout = 3; m.encre(REM_ACIER).boite(-3.4, 3.4, ...y(-.12, .12), -.6, -.05); m.boite(-2, 2, ...y(-.8, .1), -1.5, -1.38); m.bout = 2; m.boite(-.3, .3, ...y(-.4, .1), -1.9, -.4); m.bout = 3; for (const x of [-2.4, -.8, .8, 2.4]) m.encre(REM_SOMBRE).tube([x, s * -.35, -.75, s, 3], [x, s * .1, -.75, s, 3], .2, 8, true); }
  },
  gareSiege: m => remGareSiege(m, true), gareFixe: m => remGareSiege(m, false),
  // Télécabine : halle vitrée à toit en berceau, grande ouverture du côté de la ligne (x positif)
  gareCabine: m => {
    const L = 4.2, x0 = -11, x1 = 10, T = 1.3, ossature = [84, 88, 92]; m.encre(REM_BETON, 8).boite(x0 - 1.5, x1 + 3, [-L - 1.5, -1], [L + 1.5, 1], [-1, 4], [.02, 0]); m.encre([112, 110, 106], 5).boite(x0, x1, [-L, -1], [L, 1], .02, .16);
    for (const s of [-1, 1]) {      // murs : soubassement béton, vitrage à montants, bardage bois
      const pan = (X, X2, z, Z, d = 0) => m.boite(X, X2, ...(s > 0 ? [[L - .25 - d, 1], [L + d, 1]] : [[-L - d, -1], [-L + .25 + d, -1]]), z, Z); m.encre(REM_BETON, 8); pan(x0, x1, 0, 1.1); m.encre(REM_VERRE, 2); pan(x0, x1, 1.1, [-.9, 2]); m.encre(REM_BOIS, 7); pan(x0, x1, [-.9, 2], [T, 2]); m.encre(ossature, 5); for (let i = 0; i <= 10; i++) { const x = x0 + (x1 - x0) * i / 10; pan(x - .09, x + .09, 0, [T, 2], .07); } pan(x0, x1, [-1, 2], [-.84, 2], .05);
    }
    m.encre(REM_BETON, 8).boite(x0, x0 + .25, [-L, -1], [L, 1], 0, 1.1); m.encre(REM_VERRE, 2).boite(x0, x0 + .2, [-L, -1], [L, 1], 1.1, [T, 2]); m.encre(ossature, 5); for (let i = 0; i <= 6; i++) { const c = i / 3 - 1; m.boite(x0 - .06, x0 + .28, [c * L - .08, c], [c * L + .08, c], 0, [T, 2]); }
    const arc = (x, d, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = Math.PI * i / n, c = -Math.cos(t); return [x, c * (L + .9 + d), T - .25 + Math.sin(t) * 3 + d, c, 2]; }), long = [x0 - 1, x1 + 2.6];
    m.encre(REM_TOIT).peau(long.map(x => arc(x, 0)), false); m.encre([74, 78, 84], 5).peau(long.map(x => arc(x, -.22)), false); for (const x of long) m.encre(REM_BLANC, 1).peau([arc(x, .02), arc(x, -.42)], false);
    m.encre(REM_NEIGE, 6).peau([[x0 - .9, .02], [x0 - .5, .4], [x1 + 2.1, .4], [x1 + 2.5, .02]].map(q => arc(...q)), false);
    for (const x of [x0 + .1, x1 - .4]) for (let i = 0, a = arc(x, -.24); i < 14; i++) m.encre(REM_VERRE, 2).quad([x, a[i][1], T - .3, a[i][3], 2], [x, a[i + 1][1], T - .3, a[i + 1][3], 2], a[i + 1], a[i], [x > 0 ? 1 : -1, 0, 0]);      // tympans vitrés
    m.encre(ossature, 5).boite(x1 - .55, x1 - .2, [-L, -1], [L, 1], [T - .5, 2], [T - .1, 2]); for (const c of [-.5, 0, .5]) m.boite(x1 - .5, x1 - .3, [c * 5 - .07, c], [c * 5 + .07, c], [T - .3, 2], [T + 2.35, 2]);
    remPoulie(m); m.encre(REM_BLANC, 5); for (const x of [-1, 6.5]) m.boite(x - .4, x + .4, -.5, .5, 0, [.7, 2]); m.boite(-3.5, 9.5, [.7, -1], [-.7, 1], [.5, 2], [1.05, 2]);
  },
  // Téléphérique : bloc de béton haut perché, deux quais, toit d'une seule pente relevé vers le vide
  gareTelepherique: m => {
    const L = 3.4, x0 = -13, x1 = 3.5, haut = x => 2.2 + (x - x0) / (x1 - x0) * 3.4; m.encre(REM_BETON, 8).boite(x0 - 1, x1 + .6, [-L - .6, -1], [L + .6, 1], [-1, 4], [.05, 0]);
    for (const s of [-1, 1]) { const y = [s * L, s], z = [s * (L - .5), s], P = (x, q, h, b) => [x, q[0], h, q[1], b], pan = (X, X2, e, d, h, H) => m.boite(X, X2, ...(s > 0 ? [[L - e, 1], [L + d, 1]] : [[-L - d, -1], [-L + e, -1]]), h, H); m.encre(REM_BETON, 8); for (const q of [y, z]) m.quad(P(x0, q, 0, 0), P(x1, q, 0, 0), P(x1, q, haut(x1), 2), P(x0, q, haut(x0), 2), [0, s * (q === y ? 1 : -1), 0]); m.quad(P(x1, y, 0, 0), P(x1, z, 0, 0), P(x1, z, haut(x1), 2), P(x1, y, haut(x1), 2), [1, 0, 0]);
      m.encre(REM_VERRE, 2); for (let i = 0; i < 4; i++) pan(x0 + 1.4 + i * 3.7, x0 + 3.9 + i * 3.7, .1, .05, 1.4, [-.4, 2]); m.encre(REM_BOIS, 7); pan(x0, x1 - .1, .1, .09, [.3, 2], [1.7, 2]); }
    m.encre(REM_BETON, 8).boite(x0, x0 + .5, [-L, -1], [L, 1], 0, [2.2, 2]); m.encre(REM_VERRE, 2).boite(x0 - .06, x0 + .1, [-L + 1.2, -1], [L - 1.2, 1], 1.2, [.6, 2]); m.encre([104, 102, 98], 5).boite(-9, x1 - .2, -1.1, 1.1, 0, 1.4); m.encre(REM_BETON, 8).boite(-8, -6.6, -.8, .8, 0, [3, 2]);
    const X = [x0 - 1, x1 + 2.4], bord = (x, s, d) => [x, s * (L + 1), haut(x) + d, s, 2], toit = d => X.map(x => [bord(x, -1, d), bord(x, 1, d)]); m.encre(REM_TOIT); m.quad(bord(X[0], -1, .42), bord(X[0], 1, .42), bord(X[1], 1, .42), bord(X[1], -1, .42), [-.2, 0, .98]); m.encre([96, 84, 70], 5).quad(...toit(.02)[0], ...toit(.02)[1].reverse(), [0, 0, -1]); m.encre(REM_BLANC, 1); X.forEach((x, i) => m.quad(bord(x, -1, 0), bord(x, 1, 0), bord(x, 1, .44), bord(x, -1, .44), [i ? 1 : -1, 0, 0])); for (const s of [-1, 1]) m.quad(bord(X[0], s, 0), bord(X[1], s, 0), bord(X[1], s, .44), bord(X[0], s, .44), [0, s, 0]);
    m.encre(REM_NEIGE, 6).peau([[X[0] + .1, .43], [X[0] + .5, .9], [X[1] - .5, .9], [X[1] - .1, .43]].map(([x, d]) => [[x, -L - .95, haut(x) + .43, -1, 2], [x, -L - .5, haut(x) + d, -1, 2], [x, L + .5, haut(x) + d, 1, 2], [x, L + .95, haut(x) + .43, 1, 2]]), false);
    for (const s of [-1, 1]) m.encre(REM_SOMBRE, 5).tube([-7.5, -.3, -1.7, s, 2], [-7.5, .3, -1.7, s, 2], 1.7, 18, true).tube([0, 0, 0, s, 2], [-7.5, 0, 0, s, 2], .034, 4).tube([0, 0, -1.1, s, 2], [-6.5, 0, -1.1, s, 2], .02, 4);      // les câbles rentrent jusqu'à leur poulie
  },
  // Téléski : pieds inclinés, petite poulie, moteur, cabane à côté
  gareTeleski: m => {
    m.encre(REM_BETON, 8).boite(-1.2, 1.6, -.9, .9, [-1, 4], [.15, 0]); m.encre(REM_ACIER); for (const s of [-1, 1]) m.tube([1.1, s * .6, .1, 0, 0], [0, s * .2, -.25, 0, 2], .1, 6); m.tube([-1, 0, .1, 0, 0], [0, 0, -.25, 0, 2], .12, 6); remPoulie(m, true); m.encre(REM_BLANC, 1).boite(-.45, .45, -.4, .4, [.12, 2], [.75, 2]); m.encre(REM_NEIGE, 6).boite(-.42, .42, -.37, .37, [.75, 2], [.95, 2]); m.bout = 8; remCabane(m, -1.6, 1.4, 3.4, 6); m.bout = 0;      // seulement en bas, et si l'IGN n'a pas déjà la vraie cabane
  },
  // Siège vide, garde-corps baissé : l'avant est vers x positif, z = 0 sur le câble
  siege: m => {
    m.encre(REM_SOMBRE).boite(-.22, .22, -.09, .09, -.16, .12); m.encre([160, 165, 168]).tube([0, 0, -.1], [-.12, 0, -1.25], .045, 6); m.tube([-.12, 0, -1.25], [-.22, 0, -1.62], .05, 6); const t = (a, b, r = .032) => m.tube(a, b, r, 5); t([-.22, 0, -1.62, -1], [-.22, 0, -1.62, 1], .045);
    for (const s of [-1, 1]) { t([-.22, 0, -1.62, s], [-.3, 0, -2.35, s]); t([-.3, 0, -2.35, s], [-.2, 0, -2.88, s]); t([-.2, 0, -2.88, s], [.34, 0, -2.86, s]); t([-.26, 0, -2.3, s * .97], [.44, 0, -2.42, s * .97], .024); t([.44, 0, -2.42, s * .5], [.5, 0, -3.32, s * .5], .02); } t([.44, 0, -2.42, -.97], [.44, 0, -2.42, .97], .028); t([.5, 0, -3.32, -.9], [.5, 0, -3.32, .9], .024); t([-.2, 0, -2.92, -1], [-.2, 0, -2.92, 1]);
    for (let i = 1; i <= 6; i++) { m.bout = 20 + i; m.encre([52, 56, 63], 5).boite(-.18, .32, -.24, .24, -2.88, -2.79); const p = (x, y, z) => [x, y, z, 0, 20 + i]; m.quad(p(-.15, -.24, -2.78), p(-.15, .24, -2.78), p(-.27, .24, -2.2), p(-.27, -.24, -2.2), [.98, 0, .2]); m.quad(p(-.21, -.24, -2.78), p(-.21, .24, -2.78), p(-.33, .24, -2.2), p(-.33, -.24, -2.2), [-.98, 0, -.2]); m.quad(p(-.27, -.24, -2.2), p(-.27, .24, -2.2), p(-.33, .24, -2.2), p(-.33, -.24, -2.2), [0, 0, 1]); for (const y of [-.24, .24]) m.quad(p(-.15, y, -2.78), p(-.27, y, -2.2), p(-.33, y, -2.2), p(-.21, y, -2.78), [0, Math.sign(y), 0]); } m.bout = 0;
  },
  siegeLoin: m => { m.encre([120, 125, 128]).boite(-.2, -.1, -.06, .06, -1.62, .1, true); m.boite(-.27, -.17, [0, -1], [0, 1], -1.68, -1.58, true); for (const s of [-1, 1]) m.quad([-.22, -.05, -1.62, s], [-.22, .05, -1.62, s], [-.25, .05, -2.86, s], [-.25, -.05, -2.86, s], [1, 0, 0]); m.encre([56, 61, 69], 5).quad([-.2, 0, -2.84, -1], [-.2, 0, -2.84, 1], [-.32, 0, -2.2, 1], [-.32, 0, -2.2, -1], [1, 0, .2]); m.quad([-.2, 0, -2.84, -1], [-.2, 0, -2.84, 1], [.36, 0, -2.84, 1], [.36, 0, -2.84, -1], [0, 0, 1]); },
  cabineTC: m => remCabine(m, 18), cabineLoin: m => remCabine(m, 8),
  grandeCabine: m => {
    m.encre(REM_SOMBRE).boite(-2.2, 2.2, -.2, .2, .1, .42); for (let i = 0; i < 8; i++) m.encre([92, 96, 100]).tube([-1.95 + i * .557, -.14, .16], [-1.95 + i * .557, .14, .16], .19, 8, true); m.encre(REM_ACIER); for (const s of [-1, 1]) { m.tube([s * .5, 0, .2], [s * 1.5, 0, -4.35], .11, 6); m.tube([s * .5, 0, .1], [s * -.95, 0, -2], .05, 5); m.tube([s * .95, 0, -2], [s * -1.45, 0, -4.35], .05, 5); } m.boite(-1.9, 1.9, -.7, .7, -4.45, -4.3);
    const e = .42, R = [[-7.1, .9], [-6.95, 1], [-6.05, 1.02], [-6, 1.02], [-4.95, .99], [-4.9, .99], [-4.55, .9], [-4.42, .7], [-4.41, 0]]; m.peau(R.map(([z, k]) => remOvale(24, 2.7 * k, 1.35 * k, z, e)), true, i => i === 3 ? m.encre(REM_VERRE, 2) : i >= 5 ? m.encre(REM_BLANC) : m.encre(REM_BLANC, 1)); m.peau([remOvale(24, 2.45, 1.2, -7.1, e), remOvale(24, 0, 0, -7.1, e)], true, () => m.encre(REM_SOMBRE, 5)); m.encre(REM_SOMBRE, 5); for (const s of [-1, 1]) for (const x of [-1.5, -.5, .5, 1.5]) m.boite(x - .04, x + .04, s * 1.36 - .03, s * 1.36 + .03, -6.05, -4.92);
    m.encre(REM_NEIGE, 6).peau([remOvale(16, 2.4, 1.2, -4.5, e), remOvale(16, 2.1, .95, -4.22, e), remOvale(16, 0, 0, -4.16, e)], true);
  },
  // Perche de téléski au repos : remontée, pendue au câble avec sa sellette
  perche: m => { m.encre(REM_SOMBRE).boite(-.14, .14, -.1, .1, -.42, .1); m.encre([165, 169, 171]).tube([0, 0, -.3], [-.12, 0, -2.3], .022, 5); m.encre(REM_CAOUTCHOUC, 5).tube([-.12, 0, -2.36], [-.12, 0, -2.3], .16, 8, true); },
  isolateur: m => { m.encre([116, 134, 128], 9).tube([0, 0, 0, 0, 4], [0, 0, -1, 0, 4], .13, 7); m.encre(REM_SOMBRE).tube([-.22, 0, -1, 0, 4], [.22, 0, -1, 0, 4], .05, 4); },
};
// Grande poulie horizontale à rayons, à la hauteur du câble (rayon = demi-écart). lat -99 : point compté depuis le moyeu
function remPoulie(m, petite) {
  const n = petite ? 14 : 28, e = petite ? .1 : .16, R = (i, d, z) => [Math.cos(i / n * 6.283185), Math.sin(i / n * 6.283185), z, d, 5]; for (let i = 0; i < n; i++) { const t = (i + .5) / n * 6.283185, N = [Math.cos(t), Math.sin(t), 0], q = (d, z, D, Z, nn) => m.quad(R(i, d, z), R(i + 1, d, z), R(i + 1, D, Z), R(i, D, Z), nn); m.encre(REM_CAOUTCHOUC, 5); q(.02, -e, .02, e, N); m.encre(REM_ACIER, 5); q(.02, e, -.32, e, [0, 0, 1]); q(.02, -e, -.32, -e, [0, 0, -1]); q(-.32, -e, -.32, e, N.map(x => -x)); }
  for (let i = 0; i < 6; i++) { const t = (i + .5) / 6 * 6.283185, d = .1, c = Math.cos, s = Math.sin; for (const z of [-.07, .07]) m.encre(REM_ACIER, 5).quad([-s(t) * d, c(t) * d, z, -99, 5], [s(t) * d, -c(t) * d, z, -99, 5], [c(t - .05), s(t - .05), z, -.3, 5], [c(t + .05), s(t + .05), z, -.3, 5], [0, 0, Math.sign(z)]); } m.encre(REM_SOMBRE, 5).tube([0, 0, -.35, 0, 2], [0, 0, .35, 0, 2], petite ? .16 : .42, 10, true);
}
// Cabane de conduite : bois, baies vitrées, toit débordant
function remCabane(m, x0, x1, y0, y1, lat = 0) {
  const Y = y => [y, lat], p = (x, y, z) => [x, y, z, lat, m.bout], c = (y0 + y1) / 2, e = .45, toit = (d, r) => [x0 - e + r, x1 + e - r].map(x => [p(x, y0 - e + r, 2.4 + d), p(x, c, 3.1 + d), p(x, y1 + e - r, 2.4 + d)]); m.encre(REM_BETON, 8).boite(x0 - .2, x1 + .2, Y(y0 - .2), Y(y1 + .2), m.bout ? -2.5 : [-1, 4], .12); m.encre(REM_BOIS, 7).boite(x0, x1, Y(y0), Y(y1), .1, 1.05); m.encre(REM_VERRE, 2).boite(x0 + .04, x1 - .04, Y(y0 + .04), Y(y1 - .04), 1.05, 2.05); m.encre(REM_BOIS, 7).boite(x0, x1, Y(y0), Y(y1), 2.05, 2.45); for (const x of [x0, x1 - .12]) for (const y of [y0, y1 - .12]) m.boite(x, x + .12, Y(y), Y(y + .12), 1, 2.1);
  for (const x of [x0, x1]) m.tri(p(x, y0, 2.45), p(x, y1, 2.45), p(x, c, 3.12), [x === x1 ? 1 : -1, 0, 0]); const pente = (t, n) => { const [a, b] = t; m.quad(a[0], b[0], b[1], a[1], [0, -n, .93]); m.quad(a[1], b[1], b[2], a[2], [0, n, .93]); }; m.encre(REM_TOIT); pente(toit(.05, 0), .37); m.encre(REM_NEIGE, 6); pente(toit(.4, .08), .37); const [a, b] = toit(.4, .08), [d, f] = toit(.05, .02); for (const [u, w, s] of [[a, d, -1], [b, f, 1]]) for (const i of [0, 1]) m.quad(u[i], u[i + 1], w[i + 1], w[i], [s, 0, 0]); m.quad(a[0], b[0], f[0], d[0], [0, -1, 0]); m.quad(a[2], b[2], f[2], d[2], [0, 1, 0]);
}
// Télésiège : long capot arrondi sur deux piles si l'appareil est débrayable, poulie à l'air libre sinon ; quai et cabane
function remGareSiege(m, long) {
  const q = long ? 14 : 7; m.encre(REM_BETON, 8).boite(-6.6, q, [-2.6, -1], [2.6, 1], [-1, 4], [.05, 0]); m.encre([88, 90, 91], 8).boite(-5.6, -2.2, [-2.2, -1], [2.2, 1], .05, .1); remPoulie(m); m.encre(REM_BLANC, 5).boite(-.65, .65, -.6, .6, 0, [-.35, 2]); m.encre(REM_ACIER, 5).boite(-1, 1, -1, 1, 0, .5);
  const demi = (x, k, h, e = .55, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = Math.PI * i / n, c = -Math.cos(t), s = Math.max(0, Math.sin(t)), C = Math.sign(c) * Math.abs(c) ** e; return [x, C * 1.35 * k, .42 + s ** e * h, C * k, 2]; });
  if (long) {
    const R = [[-5.3, .3, .5], [-5.05, .62, 1.15], [-4.3, .88, 1.7], [-3, 1, 2], [2, 1, 2.05], [7.5, .98, 1.95], [10, .94, 1.7], [11, .84, 1.35], [11.5, .66, .9]]; m.peau(R.map(r => demi(...r)), false, (i, j) => (j === 1 || j === 12) && i > 1 && i < 6 ? m.encre(REM_VERRE, 2) : m.encre(REM_BLANC, j === 0 || j === 13 ? 1 : 0)); for (const r of [R[0], R[8]]) for (let i = 0, a = demi(...r); i < 14; i++) m.encre(REM_BLANC).tri([r[0], 0, .42, 0, 2], a[i], a[i + 1], [r[0] > 0 ? 1 : -1, 0, 0]);
    m.encre([92, 96, 100], 5).boite(-4.2, 10.8, [-1.05, -1], [1.05, 1], [.36, 2], [.42, 2]); m.encre(REM_NEIGE, 6).peau([[-4.4, .7, 1.5], [-3.6, .8, 2.15], [2, .83, 2.4], [7.6, .81, 2.3], [9.7, .74, 1.95], [10.5, .62, 1.3]].map(r => demi(r[0], r[1], r[2], .7).slice(2, 13)), false);
    m.encre(REM_BLANC, 5).boite(6.6, 7.8, -.55, .55, 0, [.4, 2]); m.encre(REM_ACIER, 5).boite(6.2, 8.2, -.95, .95, 0, .5); for (const s of [-1, 1]) m.tube([-1.5, 0, .2, s, 2], [10.8, 0, .2, s, 2], .07, 5);
  } else {
    m.encre(REM_ACIER); for (const s of [-1, 1]) m.boite(-1.4, 3.4, s * .55 - .14, s * .55 + .14, [.42, 2], [.8, 2]); m.boite(3, 3.4, [.4, -1], [-.4, 1], [.3, 2], [.62, 2]); const a = (x, k, h) => demi(x, 1, h).map(p => [p[0], p[1] * k, p[2] + .35, 0, 2]), R = [[-1.9, .6, .5], [-1.6, .95, 1.1], [1.2, 1, 1.25], [1.9, .8, .7]].map(r => a(...r)); m.peau(R, false, () => m.encre(REM_BLANC, 1)); for (const l of [R[0], R[3]]) for (let i = 0; i < 14; i++) m.tri([l[0][0], 0, .77, 0, 2], l[i], l[i + 1], [Math.sign(l[0][0]), 0, 0]); m.encre(REM_NEIGE, 6).peau([[-1.6, .7, 1], [-1.1, .75, 1.5], [.8, .78, 1.62], [1.5, .7, 1]].map(r => a(...r).slice(2, 13)), false); m.encre(REM_ACIER, 5).boite(3, 3.5, -.3, .3, 0, [.3, 2]);
  }
  remCabane(m, long ? 1.5 : -.5, long ? 4.9 : 2.2, 2.9, 5.5, 1);
}
// Cabine de télécabine : coque arrondie, grand vitrage, suspente, porte-skis
function remCabine(m, n) {
  const a = 1.05, b = .98, z = -1.55, h = 2.15, pres = n > 10, e = .5, Z = k => z - h + h * k; m.encre(REM_SOMBRE).boite(-.3, .3, -.1, .1, -.18, .14, !pres); m.encre(REM_ACIER).tube([0, 0, -.1], [0, 0, z + .02], .055, pres ? 6 : 3); if (pres) { m.boite(-.6, .6, -.07, .07, z - .06, z + .06); for (const s of [-1, 1]) m.tube([s * .55, 0, z], [0, 0, z + .45], .03, 4); }
  const R = pres ? [[0, .84], [.05, .95], [.36, 1], [.38, 1], [.86, .92], [.88, .92], [.96, .8], [1, .5], [1.005, 0]] : [[0, .9], [.37, 1], [.87, .92], [1, .55], [1.005, 0]], v = pres ? 3 : 1; m.peau(R.map(([k, r]) => remOvale(n, a * r, b * r, Z(k), e)), true, i => i === v ? m.encre(REM_VERRE, 2) : i > v ? m.encre(REM_BLANC) : m.encre(REM_BLANC, 1)); if (!pres) return;
  m.peau([remOvale(n, a * .84, b * .84, Z(0), e), remOvale(n, 0, 0, Z(0), e)], true, () => m.encre(REM_SOMBRE, 5)); for (const s of [-1, 1]) { m.encre(REM_SOMBRE, 5); for (const x of [-.03, .47, -.53]) m.boite(x, x + .06, s * .955 - .03, s * .955 + .03, Z(.1), Z(.87)); m.encre([128, 133, 137]).boite(-.45, .45, s * 1.08 - .07, s * 1.08 + .07, Z(.2), Z(.3)); }
}

/* ---------- Programmes de la carte graphique ---------- */
const REM_OBJET = `in vec4 pos, nor, cou, i0, i1, i2; uniform float uR; out vec3 vP, vN, vC, vL; flat out float vMat;
void main(){ int b = int(nor.w + .5), mat = int(cou.w + .5); vMat = cou.w; vec3 n = nor.xyz / 127., p = pos.xyz; float H = i1.x * uR, g = i1.y; bool cache = mat == 6 && uNeige < .5;
  if (b != 5) p.y += pos.w * g;
  if (b == 1) p = vec3(pos.xy * i2.y * mix(.52, .33, pos.z), mix(-1.5, H - .7, pos.z)); else if (b == 7) p = vec3(pos.x - i2.y * mix(.52, .33, pos.z), pos.y, mix(.5, H - .7, pos.z));
  else if (b == 2) p.z += H; else if (b == 3) { float a = atan(i1.z * uR), c = cos(a), s = sin(a); p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c); n.xz = vec2(n.x * c - n.z * s, n.x * s + n.z * c); p.z += H; }
  else if (b == 8) cache = cache || i2.z > .5; else if (b == 4) p.z = pos.z * i1.w * uR; else if (b == 5) { p.xy = pos.w < -50. ? pos.xy : pos.xy * (g + pos.w); p.z = H + pos.z; } else if (b > 20) { float r = float(b - 20); cache = r > i1.w + .5; p.y += (r - .5 - i1.w * .5) * .52; }
  if (b != 5 && abs(p.x) > 3.) p.x = sign(p.x) * (3. + (abs(p.x) - 3.) * (i2.w * 1.25 - .25));      // gare allongée ou raccourcie selon l'emprise réelle, sans déformer la poulie
  vL = p; float c = cos(i0.w), s = sin(i0.w); vP = vec3(i0.x + p.x * c - p.y * s, i0.y + p.x * s + p.y * c, i0.z * uR + p.z); vN = vec3(n.x * c - n.y * s, n.x * s + n.y * c, n.z);
  float t = i2.x; vC = mat == 1 && t >= 0. ? vec3(floor(t / 65536.), floor(mod(t, 65536.) / 256.), mod(t, 256.)) / 255. : cou.rgb / 255.; if (t < 0. && b > 0 && b != 4) vC *= vec3(.86, .62, .46); gl_Position = cache ? vec4(2., 2., 2., 1.) : uM * vec4(vP, 1.); }`;
const REM_FRAGMENT = `in vec3 vP, vN, vC, vL; flat in float vMat; out vec4 f;
void main(){ int mat = int(vMat + .5); vec3 V = normalize(vP - uCamera), n = normalize(vN); bool dos = dot(n, V) > 0.; if (dos) n = -n; vec3 c = vC; float d = length(vP - uCamera);
  if (mat == 4 && abs(vL.y) < .2 && fract(vL.z / .3) > .16) discard;
  if (mat == 7) { float l = vL.z / .19; c *= .88 + .2 * fract(sin(floor(l) * 12.99) * 437.5); if (d < 160. && fract(l) < .1) c *= .65; }
  if (mat == 8) { c *= .97 + .03 * sin(vL.x * .9 + vL.y * .7) * sin(vL.z * 1.3 + vL.y * .4); if (d < 120. && abs(n.z) < .5 && fract(vL.z / 1.25) < .02) c *= .85; }      // traces de coffrage
  if (mat == 9) c *= fract(vL.z / .16) < .45 ? .55 : 1.1;
  if (uNeige > .5 && !dos && (mat == 0 || mat == 1 || mat == 7 || mat == 8)) c = mix(c, vec3(.84, .855, .885), smoothstep(.45, .75, n.z));
  if (mat == 2) { vec3 r = reflect(V, n); c = mix(c * .8, mix(vec3(.30, .34, .33), vec3(.62, .70, .80), smoothstep(-.15, .5, r.z)), .2 + .55 * pow(1. - abs(dot(V, n)), 3.)); }      // le verre reflète un peu le ciel et le sol
  if (dos && mat != 2) c *= .62; if (n.z < -.5) c *= .8; f = vec4(eclairer(c, n, vP), 1.); }`;      // intérieurs et dessous plus sombres
// Câbles : un ruban tourné vers l'œil, jamais plus fin qu'un pixel ; au loin il pâlit au lieu de scintiller
const REM_CABLE_VS = `in vec2 pos; in vec4 a0, a1; uniform float uR, uPix; out float vX, vF, vD, vClair; out vec3 vP;
void main(){ vec3 a = vec3(a0.xy, a0.z * uR), b = vec3(a1.xy, a1.z * uR); vec4 A = uM * vec4(a, 1.), B = uM * vec4(b, 1.); float m = 1e-3; if (A.w < m && B.w < m) { gl_Position = vec4(2., 2., 2., 1.); return; } if (A.w < m) { float t = (m - A.w) / (B.w - A.w); A = mix(A, B, t); a = mix(a, b, t); } if (B.w < m) { float t = (m - B.w) / (A.w - B.w); B = mix(B, A, t); b = mix(b, a, t); }
  vec4 P = pos.x < .5 ? A : B; vP = pos.x < .5 ? a : b; float d = length(vP - uCamera), px = a0.w / (d * uPix), l = max(px, mix(.85, .7, smoothstep(1500., 5000., d))); vD = l; vec2 e = (B.xy / B.w - A.xy / A.w) * uEcran; e = length(e) > 1e-6 ? normalize(e) : vec2(1., 0.); vX = pos.y * (l + 2.); P.xy += vec2(-e.y, e.x) * vX * 2. / uEcran * P.w; vClair = a1.w; vF = mix(.95, clamp(px / .2, .35, .85), smoothstep(1500., 6000., d)); gl_Position = P; }`;
const REM_CABLE_FS = `in float vX, vF, vD, vClair; in vec3 vP; out vec4 f; void main(){
  // un trait foncé bordé d'un liseré clair : il se lit sur la neige comme sur la forêt
  float x = abs(vX), a = clamp(vD + .5 - x, 0., 1.), b = clamp(vD + 1.5 - x, 0., 1.) * mix(.5, .2, vClair); vec3 c = eclairer(mix(vec3(.085, .088, .095), vec3(.24, .245, .255), vClair), vec3(0., 0., 1.), vP);
  float t = (a + b * (1. - a)) * vF; f = vec4((c * a + vec3(.86, .88, .9) * b * (1. - a)) * vF, t); }`;
/* Treillis : chaque face est un trapèze où l'on peint les cornières (montants, croix, traverses) ; vG = (écart à l'axe, distance le long de l'axe, demi-largeur au départ, amincissement par mètre) */
const REM_TREILLIS_VS = `in vec4 pos, nor, cou; uniform float uR; out vec4 vG; out vec3 vP, vN; flat out float vB; void main(){ vP = vec3(pos.xy, pos.z * uR); vG = cou; vN = nor.xyz; vB = nor.w; gl_Position = uM * vec4(vP, 1.); }`;
const REM_TREILLIS_FS = `in vec4 vG; in vec3 vP, vN; flat in float vB; uniform float uPix; out vec4 f; void main(){ float px = length(vP - uCamera) * uPix, w = max(vG.z - vG.w * vG.y, .02), q = abs(vG.w) < 1e-4 ? vG.y / (w * 1.9) : log(w / vG.z) / log(max(1. - vG.w * 1.9, .05)), t = fract(q), b = vB * clamp(w / .9, .4, 1.);
  float montant = w - abs(vG.x) - b, croix = abs(abs(vG.x) / w - abs(2. * t - 1.)) * w * .69 - b * .55, traverse = min(t, 1. - t) * w * 1.9 - b * .5, a = clamp(.5 - min(montant, min(croix, traverse)) / px, 0., 1.); a = max(a, .16 * smoothstep(.12, .6, px / w)); if (a < .02) discard; vec3 n = normalize(vN); if (dot(n, vP - uCamera) > 0.) n = -n; f = vec4(eclairer(mix(vec3(.50, .53, .54), vec3(.42, .45, .46), step(montant, 0.)), normalize(n + vec3(0., 0., .25)), vP) * a, a); }`;
// Bande posée au sol : tapis roulant, voie de funiculaire
const REM_BANDE_VS = "in vec4 pos; in vec3 cou; uniform float uR; out vec3 vP, vC; void main(){ vP = vec3(pos.xy, pos.z * uR); vC = cou * (pos.w > .5 ? .7 : 1.); gl_Position = uM * vec4(vP, 1.); }", REM_BANDE_FS = "in vec3 vP, vC; out vec4 f; void main(){ f = vec4(eclairer(vC, vec3(0., 0., 1.), vP), 1.); }";

/* ---------- Lots : un modèle et ses exemplaires (12 nombres chacun) ---------- */
class RemLot {
  constructor(gl, modele) { this.n = this.k = this.place = 0; this.nb = modele.n; this.T = new Float32Array(12 * 32); this.vao = gl.createVertexArray(); this.m = gl.createBuffer(); this.i = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.m); gl.bufferData(gl.ARRAY_BUFFER, modele.octets, gl.STATIC_DRAW); [[gl.FLOAT, 0], [gl.BYTE, 16], [gl.UNSIGNED_BYTE, 20]].forEach(([t, o], q) => { gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 4, t, false, 24, o); }); gl.bindBuffer(gl.ARRAY_BUFFER, this.i); for (let q = 0; q < 3; q++) { gl.enableVertexAttribArray(3 + q); gl.vertexAttribPointer(3 + q, 4, gl.FLOAT, false, 48, q * 16); gl.vertexAttribDivisor(3 + q, 1); } gl.bindVertexArray(null); }
  poser(T, o = 0) { if ((this.k + 1) * 12 > this.T.length) { const N = new Float32Array(this.T.length * 2); N.set(this.T); this.T = N; } for (let q = 0; q < 12; q++) this.T[this.k * 12 + q] = T[o + q]; this.k++; }
  envoyer(gl) { this.n = this.k; this.k = 0; if (!this.n) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.i); if (this.T.length > this.place) { this.place = this.T.length; gl.bufferData(gl.ARRAY_BUFFER, this.T, gl.DYNAMIC_DRAW); } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.T, 0, this.n * 12); }
  tracer(gl, s) { if (!this.n) return; gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.nb, this.n); s.triangles += this.nb / 3 * this.n; s.appels++; }
  jeter(gl) { gl.deleteVertexArray(this.vao); gl.deleteBuffer(this.m); gl.deleteBuffer(this.i); }
}
// Tampons refaits seulement quand une ligne arrive ou s'en va. formes : [taille de chaque attribut], pas : nombres par élément, ruban : câble (un élément = un bout de câble)
class RemBrut {
  constructor(gl, formes, ruban) { this.n = 0; this.ruban = ruban; this.pas = formes.reduce((a, b) => a + b); this.vao = gl.createVertexArray(); this.b = gl.createBuffer(); gl.bindVertexArray(this.vao); const k = ruban ? 1 : 0; if (ruban) { this.c = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.c); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); } gl.bindBuffer(gl.ARRAY_BUFFER, this.b); let o = 0; formes.forEach((n, q) => { gl.enableVertexAttribArray(q + k); gl.vertexAttribPointer(q + k, n, gl.FLOAT, false, this.pas * 4, o * 4); if (ruban) gl.vertexAttribDivisor(q + k, 1); o += n; }); gl.bindVertexArray(null); }
  remplir(gl, l) { const T = new Float32Array(l.reduce((n, t) => n + t.length, 0)); let o = 0; for (const t of l) { T.set(t, o); o += t.length; } this.n = T.length / this.pas; gl.bindBuffer(gl.ARRAY_BUFFER, this.b); gl.bufferData(gl.ARRAY_BUFFER, T, gl.STATIC_DRAW); }
  tracer(gl, s) { if (!this.n) return; gl.bindVertexArray(this.vao); if (this.ruban) gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.n); else gl.drawArrays(gl.TRIANGLES, 0, this.n); s.triangles += this.ruban ? this.n * 2 : this.n / 3; s.appels++; }
  jeter(gl) { gl.deleteVertexArray(this.vao); gl.deleteBuffer(this.b); if (this.c) gl.deleteBuffer(this.c); }
}
const remCables = gl => new RemBrut(gl, [4, 4], true), remTreillis = gl => new RemBrut(gl, [4, 4, 4]);
// Programmes communs aux deux parties, fabriqués une seule fois
function remPreparer(gl) { if (REM.gl === gl) { REM.usagers++; return; } REM.pObjet = decor.programme(gl, REM_OBJET, REM_FRAGMENT, ["pos", "nor", "cou", "i0", "i1", "i2"]); REM.pCable = decor.programme(gl, REM_CABLE_VS, REM_CABLE_FS, ["pos", "a0", "a1"]); REM.pTreillis = decor.programme(gl, REM_TREILLIS_VS, REM_TREILLIS_FS, ["pos", "nor", "cou"]); REM.gl = gl; REM.usagers = 1; }
function remQuitter(gl) { if (REM.gl !== gl || --REM.usagers > 0) return; for (const p of ["pObjet", "pCable", "pTreillis"]) gl.deleteProgram(REM[p].p); REM.gl = null; }
const remPixel = s => { const m = s.m; return 2 * Math.hypot(m[3], m[7], m[11]) / Math.hypot(m[1], m[5], m[9]) / s.ecran[1]; };      // taille d'un pixel (m) à un mètre de l'œil
function remUtiliser(gl, p, s) { decor.utiliser(gl, p); gl.uniform1f(p.u("uR"), relief); gl.uniform1f(p.u("uPix"), remPixel(s)); }
function remFins(gl, s, treillis, cable) {      // les objets fins, en dernier : bords fondus, sans cacher ce qui les suit
  if (!treillis.n && !cable.n) return; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); if (treillis.n) { remUtiliser(gl, REM.pTreillis, s); treillis.tracer(gl, s); } if (cable.n) { remUtiliser(gl, REM.pCable, s); cable.tracer(gl, s); } gl.depthMask(true); gl.disable(gl.BLEND);
}

/* ---------- Le vrai sol, lu dans les reliefs de l'IGN ---------- */
const remCarre = (lon, lat) => { const n = 2 ** REM_ZOOM_SOL, X = (lon + 180) / 360 * n, Y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n; return [Math.floor(X), Math.floor(Y), X - Math.floor(X), Y - Math.floor(Y)]; };
async function remSols(points, dessus) {
  const cles = new Map(), l = new Map(); for (const [lon, lat] of points) { const [x, y] = remCarre(lon, lat); cles.set((dessus ? "d" : "") + x + "/" + y, [x, y]); }
  await Promise.all([...cles].map(async ([k, [x, y]]) => { let p = REM.sols.get(k); if (!p) { REM.sols.set(k, p = (dessus ? dessusDecor : solDecor)(REM_ZOOM_SOL, x, y).catch(() => null)); p.then(a => { if (!a) REM.sols.delete(k); }); if (REM.sols.size > 16) REM.sols.delete(REM.sols.keys().next().value); } l.set(k, await p); })); clearTimeout(REM.menage); REM.menage = setTimeout(() => REM.sols.clear(), 20000);      // la mémoire est rendue une fois le travail fini
  return (lon, lat) => { const [x, y, u, v] = remCarre(lon, lat), a = l.get((dessus ? "d" : "") + x + "/" + y), h = a ? lireAltitude(a, u, v) : NaN; return h > -500 ? h : NaN; };
}
const remDixieme = v => Math.round(v * 10) / 10;

/* ---------- Remontées : lecture ---------- */
function remType(nature, nom, g) {
  if (/tyrolienne/i.test(nature)) return "tyrolienne"; if (/autre/i.test(nature)) return "autre"; if (/tapis/i.test(nature)) return "tapis"; if (/funiculaire|cr[ée]maill/i.test(nature)) return "funiculaire"; if (/t[ée]l[ée]ski|fil.?neige/i.test(nature)) return "teleski"; if (/transporteur|mine|mat[ée]ri/i.test(nature)) return "materiel"; const L = g.at(-1).s;
  if (/si[èe]ge/i.test(nature)) return L > 1300 || /express|d[ée]brayable|\b6\b/i.test(nom) ? "siege6" : "siege4";
  if (/t[ée]l[ée]cabine|gondole|funitel|t[ée]l[ée]mix|[œo]e?ufs/i.test(nom)) return Math.max(...g.slice(1).map((p, i) => p.s - g[i].s)) > 1200 ? "pulse" : "cabine"; return /t[ée]l[ée]ph[ée]rique/i.test(nom) || L / (g.length - 1) > 330 ? "telepherique" : "cabine";      // l'IGN range télécabines et téléphériques sous un même nom : la portée moyenne les distingue
}
const remMetres = (a, b) => [(b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180) * 111320, (b[1] - a[1]) * 111200];
// Une ligne brute de l'IGN devient : des appuis, et le profil du terrain sous chaque portée
async function remLire(f) {
  const c = f.geometry.type === "MultiLineString" ? f.geometry.coordinates.flat() : f.geometry.coordinates, q = f.properties, g = []; for (const p of c) { const d = g.length ? Math.hypot(...remMetres(g.at(-1).p, p)) : 0; if (!g.length || d >= 6) g.push({ p, z: p[2] > 0 ? p[2] : NaN, s: g.length ? g.at(-1).s + d : 0 }); } if (g.length < 2 || g.at(-1).s < 25) return null;
  if (g.length > 2 && g.at(-1).s - g.at(-2).s < 11) g.splice(-2, 1); if (g.length > 2 && g[1].s < 11) g.splice(1, 1); let type = remType(q.nature || "", q.toponyme || "", g); const pts = []; for (let i = 1; i < g.length; i++) { const a = g[i - 1], b = g[i], n = Math.min(60, Math.max(2, Math.ceil((b.s - a.s) / 14))); pts.push(Array.from({ length: n + 1 }, (_, k) => [a.p[0] + (b.p[0] - a.p[0]) * k / n, a.p[1] + (b.p[1] - a.p[1]) * k / n])); }
  const sol = await remSols([...pts.flat(), ...[g[0].p, g.at(-1).p].flatMap(p => [[p[0] - 2e-4, p[1] - 15e-5], [p[0] + 2e-4, p[1] + 15e-5]])]), prof = pts.map(l => l.map(p => remDixieme(sol(...p)))); if (prof.some(l => l.some(v => !(v > -500)))) throw new Error("sol absent");
  // sol le plus bas et sol presque le plus haut sous chaque gare : de quoi poser le quai et descendre le socle
  const [av, ar, la] = { teleski: [2, 2, 2], telepherique: [4, 14, 8], cabine: [12, 12, 8], pulse: [12, 12, 8], siege6: [13, 7, 5] }[type] || [7, 7, 5], bout = (i, d = 0) => { const a = remMetres(g[i].p, g[i ? i - 1 : 1].p), h = Math.hypot(...a), u = [a[0] / h, a[1] / h], p = g[i].p, k = Math.cos(p[1] * Math.PI / 180) * 111320, l = []; for (let x = 0; x < 5; x++) for (let y = -2; y <= 2; y++) { const X = d - ar + x * (av + ar) / 4, Y = y * la / 2, v = sol(p[0] + (u[0] * X - u[1] * Y) / k, p[1] + (u[1] * X + u[0] * Y) / 111200); if (v > -500) l.push(v); } l.sort((a, b) => a - b); const s = i ? prof.at(-1).at(-1) : prof[0][0], ici = sol(p[0] + u[0] * d / k, p[1] + u[1] * d / 111200); return [remDixieme(l[0] ?? s), remDixieme(l[Math.floor(l.length * .8)] ?? s), remDixieme(ici > -500 ? ici : s)]; };
  const S = g.map((_, i) => i ? prof[i - 1].at(-1) : prof[0][0]); if (type === "autre") { const h = g.reduce((n, p, i) => n + (p.z > 0 ? p.z - S[i] : 0), 0) / g.length; type = h < 4.5 ? "rail" : "materiel"; }      // luge sur rail : posée au sol
  // Altitudes douteuses (câble sous le sol, ou à plus de 40 m) : le modèle de surface, où l'on voit le pylône lui-même, tranche. hp = 0 : simple point du câble, sans pylône
  const T = REM_TYPES[type], pyl = g.map(() => 1); if (T.nu) pyl.fill(0); else if (T.hp) { const doute = g.map((p, i) => i && i < g.length - 1 && p.z > 0 && (p.z - S[i] < T.hp[0] * .6 || p.z - S[i] > 40) ? i : 0).filter(Boolean); if (doute.length) { const autour = p => [-7, 0, 7].flatMap(a => [-7, 0, 7].map(b => [p[0] + a / 78700, p[1] + b / 111200])), d = await remSols(doute.flatMap(i => autour(g[i].p)), true); for (const i of doute) { const h = g[i].z - S[i], v = Math.max(...autour(g[i].p).map(p => d(...p)).filter(v => v > -500), S[i]) - S[i]; if (h > 40) pyl[i] = v > h * .35 ? 1 : 0; else g[i].z = S[i] + Math.min(90, Math.max(T.hp[0], v)); } } }
  return { id: q.cleabs || f.id, type, etat: /ruine/i.test(q.etat_de_l_objet || "") ? 2 : !q.etat_de_l_objet || /^en service/i.test(q.etat_de_l_objet) ? 0 : 1, g: g.map(({ p, z }) => [+p[0].toFixed(7), +p[1].toFixed(7), z > 0 ? remDixieme(z) : 0]), pyl, bat: g.map(() => 0), capot: [null, null], recul: [0, 0], ech: [1, 1], prof, gares: [bout(0), bout(g.length - 1)], bout };
}
/* ---------- Gares et bâtiments de l'IGN ----------
   Une gare de télésiège est souvent dessinée par l'IGN comme un petit bâtiment étroit : c'est le capot lui-même, on montre alors le nôtre.
   Un vrai bâtiment (large, ou au bout d'une télécabine ou d'un téléphérique) existe tel quel : on n'ajoute pas de gare par-dessus, le câble y entre. */
const remEmprise = (f, lon, lat, vers) => {      // le bâtiment f contient-il le point (à 3 m près) ? rend sa largeur, sa longueur, sa hauteur, et avec « vers » (point suivant du câble) son étendue de part et d'autre du bout du câble
  const a = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates[0][0] : f.geometry.coordinates[0], P = a.map(p => remMetres([lon, lat], p)); let dans = false, d = 1e9; for (let i = 1; i < P.length; i++) { const [x, y] = P[i - 1], [X, Y] = P[i]; if (y > 0 !== Y > 0 && x + (X - x) * -y / (Y - y) > 0) dans = !dans; const u = X - x, v = Y - y, t = Math.min(1, Math.max(0, -(x * u + y * v) / (u * u + v * v || 1))); d = Math.min(d, Math.hypot(x + u * t, y + v * t)); } if (!dans && d > 3) return null;
  let m = null; for (let i = 1; i < P.length; i++) { const u = P[i][0] - P[i - 1][0], v = P[i][1] - P[i - 1][1], n = Math.hypot(u, v); if (n < .5) continue; const e = P.map(p => (p[0] * u + p[1] * v) / n), h = P.map(p => (p[1] * u - p[0] * v) / n), L = Math.max(...e) - Math.min(...e), l = Math.max(...h) - Math.min(...h); if (!m || L * l < m.L * m.l) m = { L, l }; } if (!m) return null; let de = 0, a2 = 0; if (vers) { const [u, v] = remMetres([lon, lat], vers), n = Math.hypot(u, v) || 1, e = P.map(p => (p[0] * u + p[1] * v) / n); de = Math.min(...e); a2 = Math.max(...e); } return { largeur: Math.min(m.L, m.l), longueur: Math.max(m.L, m.l), hauteur: +f.properties.hauteur || 6, de, a: a2 };
};
const remCapot = e => e.largeur < 9.8 && e.longueur < 31 && e.longueur > 7;
// Télésièges et télécabines d'une case de zoom 13, demandés une seule fois même si deux parties en ont besoin
const remBruts = new Map(); function remCablesBruts(z, x, y, signal) { const k = z + "/" + x + "/" + y; let p = remBruts.get(k); if (!p) { p = wfsDecor("BDTOPO_V3:transport_par_cable", bornesCase(z, x, y), signal).catch(e => { remBruts.delete(k); throw e; }); remBruts.set(k, p); if (remBruts.size > 40) remBruts.delete(remBruts.keys().next().value); } return p; }
/* Pour la partie « batiments » : const gares = await garesRemontees(c.z, c.x, c.y), puis écarter les bâtiments f pour lesquels batimentDeGare(f, gares) est vrai (capots de télésiège, dessinés ici). */
async function garesRemontees(z, x, y) { const e = Math.max(0, z - REM_MAILLE), l = await remCablesBruts(z - e, x >> e, y >> e).catch(() => []); return l.filter(f => f.geometry?.type === "LineString" && /t[ée]l[ée]si[èe]ge/i.test(f.properties.nature || "") && !/ruine|projet|construction/i.test(f.properties.etat_de_l_objet || "")).flatMap(f => [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)]); }
function batimentDeGare(f, gares) { if (!f.geometry || /r[ée]sidentiel|religieux/i.test(f.properties.usage_1 || "")) return false; for (const p of gares) { const q = f.geometry.coordinates.flat(Infinity); if (Math.abs(q[0] - p[0]) > 7e-4 || Math.abs(q[1] - p[1]) > 5e-4) continue; const e = remEmprise(f, p[0], p[1]); if (e && remCapot(e)) return true; } return false; }
// Bâtiments réels aux gares des lignes l : une demande par groupe de gares voisines. bat = hauteur du bâtiment, 0 s'il n'y en a pas, -1 : petit bâtiment à moins de 15 m d'un téléski (sa cabane)
async function remBatiments(l, signal) {
  const pts = []; for (const b of l) if (REM_TYPES[b.type].gare) b.g.forEach((p, i) => { if (i === 0 || i === b.g.length - 1 || b.type === "telepherique" || b.type === "pulse") pts.push({ b, i, p }); }); const groupes = []; for (const q of pts) { const [x, y] = q.p, g = groupes.find(g => x > g.B[0] - .003 && x < g.B[2] + .003 && y > g.B[1] - .002 && y < g.B[3] + .002 && Math.max(g.B[2], x) - Math.min(g.B[0], x) < .012 && Math.max(g.B[3], y) - Math.min(g.B[1], y) < .008); if (g) { g.l.push(q); g.B = [Math.min(g.B[0], x), Math.min(g.B[1], y), Math.max(g.B[2], x), Math.max(g.B[3], y)]; } else groupes.push({ l: [q], B: [x, y, x, y] }); }
  for (const g of groupes) { const f = (await wfsDecor("BDTOPO_V3:batiment", [g.B[0] - 3e-4, g.B[1] - 2e-4, g.B[2] + 3e-4, g.B[3] + 2e-4], signal)).filter(f => f.geometry); for (const { b, i, p } of g.l) for (const k of f) { const s = b.type === "teleski", bout = i === 0 || i === b.g.length - 1, e = remEmprise(k, p[0], p[1], b.g[i ? i - 1 : 1]); if (s) { if (e || k.geometry.coordinates.flat(2).some(q => Math.hypot(...remMetres(p, q)) < 15)) b.bat[i] = -1; } else if (e && /^siege/.test(b.type) && remCapot(e)) b.capot[i ? 1 : 0] = [e.de, e.a]; else if (e && e.longueur > 7) { b.bat[i] = Math.max(b.bat[i], e.hauteur); if (bout) b.recul[i ? 1 : 0] = Math.min(0, e.a - 4); } } }
  // la longueur du capot dit de quel appareil il s'agit : long = débrayable (six places), court = pinces fixes
  for (const b of l) if (/^siege/.test(b.type)) { const L = b.capot.filter(Boolean).map(c => c[1] - c[0]); if (L.length) b.type = Math.max(...L) >= 17 ? "siege6" : "siege4"; }
}
/* ---------- Remontées : construction en mètres ---------- */
function remBatir(b) {
  const T = REM_TYPES[b.type], h = remCode(b.id), P = b.g.map((p, i) => { const l = decor.local(p[0], p[1], 0), sol = i ? b.prof[i - 1].at(-1) : b.prof[0][0]; return { x: l[0], y: l[1], sol, z: p[2] || sol + (T.hp ? T.hp[1] : 0), pyl: b.pyl[i], bat: b.bat[i] }; }), G = b.gares.slice(), n0 = P.length - 1; let prof = b.prof;
  for (const [i, j, q] of [[0, 1, 0], [n0, n0 - 1, 1]]) { const e = P[i], v = P[j], d = Math.hypot(v.x - e.x, v.y - e.y); e.x += (v.x - e.x) / d * b.recul[q]; e.y += (v.y - e.y) / d * b.recul[q]; e.ech = b.ech[q]; if (T.gare) e.sol = b.gares[q][2]; }
  if (P[0].z > P.at(-1).z) { P.reverse(); G.reverse(); prof = prof.map(l => l.slice().reverse()).reverse(); }      // de l'aval vers l'amont
  const m = P.length - 1, g = T.g, c = REM_COULEURS[h % REM_COULEURS.length], teinte = b.etat === 2 ? -1 : c[0] * 65536 + c[1] * 256 + c[2], L = { id: b.id, o: decor.o, type: b.type, cases: new Set(), pylones: [], gares: [], vehicules: [], cable: new Float32Array(0), treillis: new Float32Array(0), vue: 0 };
  const X = P.map(p => p.x), Y = P.map(p => p.y), Z = P.map(p => p.z), mi = l => (Math.min(...l) + Math.max(...l)) / 2; L.centre = [mi(X), mi(Y), mi(Z)]; L.rayon = Math.max(...P.map(p => Math.hypot(p.x - L.centre[0], p.y - L.centre[1], p.z - L.centre[2]))) + 30;
  if (T.auSol) { const l = []; for (let i = 0; i < m; i++) { const n = prof[i].length - 1; for (let k = i ? 1 : 0; k <= n; k++) l.push([P[i].x + (P[i + 1].x - P[i].x) * k / n, P[i].y + (P[i + 1].y - P[i].y) * k / n, prof[i][k] + T.auSol]); } L.bande = b.type === "tapis" ? remBande(l, .45, [.24, .25, .27]) : b.type === "rail" ? remBande(l, .35, [.5, .52, .53]) : remBande(l, 1.5, [.46, .44, .42]); return L; }
  const cap = (a, c) => Math.atan2(c.y - a.y, c.x - a.x), portee = i => Math.hypot(P[i + 1].x - P[i].x, P[i + 1].y - P[i].y), sol = (i, t) => { const l = prof[i], u = t * (l.length - 1), k = Math.min(l.length - 2, Math.floor(u)); return l[k] + (l[k + 1] - l[k]) * (u - k); };
  P.forEach((p, i) => { const a = i ? cap(P[i - 1], p) : cap(p, P[1]), c = i < m ? cap(p, P[i + 1]) : a, d = Math.atan2(Math.sin(c - a), Math.cos(c - a)); p.az = a + d / 2; p.k = 1 / Math.max(.7, Math.cos(d / 2));
    // hauteur du câble : celle de l'IGN, sauf si elle est trop près du sol pour laisser passer un siège
    if (i === 0 || i === m) { const [bas, haut] = G[i ? 1 : 0]; if (p.bat > 0) { p.z = Math.min(Math.max(p.z, p.sol + Math.min(T.hg, p.bat * .7)), p.sol + Math.max(3, p.bat - 1)); p.H = p.z - p.sol; return; } if (T.nu) { p.H = p.z - p.sol; return; } p.H = Math.min(T.hg + 2.4, Math.max(T.hg, p.z - haut)); p.plancher = Math.min(haut + 1.5, Math.max(haut, p.z - p.H)); p.z = p.plancher + p.H; p.socle = Math.max(1.5, p.plancher - bas + 2.5); } else { p.z = Math.max(p.z, p.sol + T.hp[0]); p.H = p.z - p.sol; } });
  // flèche de chaque portée : en parabole, réduite là où le câble passerait trop près du terrain
  const fleche = prof.map((_, i) => { const l = portee(i), f = Math.min(T.fl * l * l, .05 * l); let r = f; for (let k = 1; k < 12; k++) { const t = k / 12, libre = P[i].z + (P[i + 1].z - P[i].z) * t - sol(i, t) - T.marge; r = Math.min(r, Math.max(f * .12, libre / (4 * t * (1 - t)))); } return r; });
  const cote = (i, s) => { const p = P[i], r = s * g * p.k; return [p.x - Math.sin(p.az) * r, p.y + Math.cos(p.az) * r, p.z]; }, sur = (i, t, s) => { const a = cote(i, s), c = cote(i + 1, s); return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t - 4 * fleche[i] * t * (1 - t)]; }, tour = (p, sens, k, n) => { const a = p.az + sens * Math.PI / 2 + k / n * Math.PI; return [p.x + g * Math.cos(a), p.y + g * Math.sin(a), p.z]; };
  const gros = b.type === "telepherique", rc = gros ? .034 : b.type === "teleski" ? .011 : .025, cable = [], treillis = [], ruban = (a, c, r) => cable.push(a[0], a[1], a[2], r, c[0], c[1], c[2], 0);
  if (b.etat !== 2) { for (let i = 0; i < m; i++) { const n = Math.min(28, Math.max(3, Math.ceil(portee(i) / 14))); for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const t = k / n, u = (k + 1) / n, a = sur(i, t, s), c = sur(i, u, s); ruban(a, c, rc); if (gros) { const d = t => 1.1 + 10 * t * (1 - t); a[2] -= d(t); c[2] -= d(u); ruban(a, c, .017); } } } if (!gros) for (const [p, s] of [[P[m], -1], [P[0], 1]]) for (let k = 0; k < 10; k++) ruban(tour(p, s, k, 10), tour(p, s, k + 1, 10), rc); }
  // exemplaires : [x, y, z, cap | hauteur, demi-écart, pente, socle ou places | teinte, grosseur, options, allongement]
  for (let i = 1; i < m; i++) { const p = P[i]; if (!p.pyl || p.bat > 0) continue; const pente = ((p.z - P[i - 1].z) / portee(i - 1) + (P[i + 1].z - p.z) / portee(i)) / 2; L.pylones.push(new Float32Array([p.x, p.y, p.sol - .15, p.az, p.H + .15, g * p.k, pente, 1.5, teinte, T.fut * Math.min(1.5, .8 + p.H / 50), gros || p.H > 45 ? 1 : 0, 1])); if (gros || p.H > 45) remTourTreillis(treillis, p, g); }
  if (b.etat !== 2 && T.gare) for (const [p, d] of [[P[0], 0], [P[m], Math.PI]]) if (!(p.bat > 0)) L.gares.push(new Float32Array([p.x, p.y, p.plancher, p.az + d, p.H, g, 0, p.socle, teinte, 1, d || p.bat < 0 ? 1 : 0, p.ech || 1]));
  // véhicules immobiles, à espacement régulier le long de la boucle : montée, tour de la poulie, descente
  if (b.etat === 0 && T.modele) { const poser = (p, az) => L.vehicules.push(new Float32Array([p[0], p[1], p[2], az, 0, T.places * .26, 0, T.places, teinte, 1, 0, 1]));
    if (gros) { const arrets = [0, ...P.map((p, i) => i && i < m && p.bat > 0 ? i : 0).filter(Boolean), m]; for (let q = 1; q < arrets.length; q++) for (const s of [-1, 1]) { const a = arrets[q - 1], z = arrets[q]; let t = 0, i = a; for (let k = a; k < z; k++) t += portee(k); t *= .5 + s * .15; while (i < z - 1 && t > portee(i)) t -= portee(i++); poser(sur(i, t / portee(i), s), P[i].az); } }      // deux cabines par tronçon, qui se croisent ; une gare intermédiaire coupe la ligne en deux
    else { const l = []; for (const s of [-1, 1]) { for (let q = 0; q < m; q++) { const i = s < 0 ? q : m - 1 - q, n = Math.max(3, Math.ceil(portee(i) / 8)); for (let k = 0; k < n; k++) l.push(sur(i, s < 0 ? k / n : 1 - k / n, s)); } for (let k = 0; k < 10; k++) l.push(tour(s < 0 ? P[m] : P[0], s, k, 10)); }
      const n = l.length, lon = l.map((a, i) => Math.hypot(...[0, 1, 2].map(q => l[(i + 1) % n][q] - a[q]))), total = lon.reduce((a, b) => a + b, 0), nb = Math.max(2, Math.round(total / T.pas)), pas = total / nb; let reste = pas * .4, rang = 0; for (let i = 0; i < n; i++) { const a = l[i], c = l[(i + 1) % n]; while (reste < lon[i]) { const t = reste / lon[i]; poser(a.map((x, q) => x + (c[q] - x) * t), Math.atan2(c[1] - a[1], c[0] - a[0])); rang++; reste += T.groupe ? rang % T.groupe ? 9 : pas - 9 * (T.groupe - 1) : pas; } reste -= lon[i]; } } }
  L.cable = new Float32Array(cable); L.treillis = new Float32Array(treillis); return L;
}
// Face de treillis : axe de A à B, demi-largeurs a et b dans la direction U
function remFace(T, A, B, U, a, b, n, barre) { const d = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), k = (a - b) / d, p = (C, w, s, v) => T.push(C[0] + U[0] * w * s, C[1] + U[1] * w * s, C[2] + U[2] * w * s, 0, n[0], n[1], n[2], barre, w * s, v, a, k); p(A, a, -1, 0); p(A, a, 1, 0); p(B, b, 1, d); p(A, a, -1, 0); p(B, b, 1, d); p(B, b, -1, d); }
// Fût carré entre deux altitudes, demi-largeurs a (bas) et b (haut)
function remFut(T, x, y, az, z0, z1, a, b, barre) { const c = Math.cos(az), s = Math.sin(az); for (const [u, w] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = [u * c - w * s, u * s + w * c, .06]; remFace(T, [x + n[0] * a, y + n[1] * a, z0], [x + n[0] * b, y + n[1] * b, z1], [-n[1], n[0], 0], a, b, n, barre); } }
// Bras en pointe, du fût (demi-largeur w) jusqu'à y = r, attache à l'altitude z
function remBras(T, x, y, az, z, w, r, haut, barre, pointe = .1) { const c = Math.cos(az), s = Math.sin(az), M = (u, v, h) => [x + u * c - v * s, y + u * s + v * c, h], g = Math.sign(r); remFace(T, M(0, g * w, z), M(0, r, z), [c, s, 0], w, pointe, [0, 0, -1], barre); for (const q of [-1, 1]) remFace(T, M(q * w, g * w, z + haut / 2), M(q * pointe, r, z + pointe), [0, 0, 1], haut / 2, pointe, [q * c, q * s, .1], barre); }
function remTourTreillis(T, p, g) { const h = p.z - 1.9; remFut(T, p.x, p.y, p.az, p.sol - 2, h, Math.min(5.5, 1.6 + p.H * .075), 1.15, .13); for (const s of [-1, 1]) remBras(T, p.x, p.y, p.az, h - .1, 1.15, s * (g * p.k + .5), 1.5, .1, .5); }
function remBande(l, w, c) { const v = [], q = (a, b, e, f, n) => { for (const p of [a, b, e, a, e, f]) v.push(p[0], p[1], p[2], n, ...c); }; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / d * w, (b[0] - a[0]) / d * w], P = (p, s, z) => [p[0] + n[0] * s, p[1] + n[1] * s, p[2] + z]; q(P(a, -1, 0), P(a, 1, 0), P(b, 1, 0), P(b, -1, 0), 0); for (const s of [-1, 1]) q(P(a, s, 0), P(b, s, 0), P(b, s, -1.6), P(a, s, -1.6), 1); } return new Float32Array(v); }

// L'IGN trace parfois l'aller et le retour d'une même remontée : on garde le tracé le plus détaillé
// L'IGN arrête le câble tantôt au milieu de la gare, tantôt à son entrée : la poulie est replacée d'après l'emprise du bâtiment, puis le sol est relu à cet endroit
function remPlacer(b) { const n = b.g.length - 1; for (const [i, j, q] of [[0, 1, 0], [n, n - 1, 1]]) { const d = Math.hypot(...remMetres(b.g[i], b.g[j])), c = b.capot[q]; let x = b.recul[q]; if (c && !(b.bat[i] > 0)) { const long = b.type === "siege6"; if (long) b.ech[q] = Math.min(1.45, Math.max(.8, (c[1] - c[0]) / 16.8)); x = Math.max(-16, Math.min(8, (c[0] + c[1]) / 2 - (long ? 3.1 * b.ech[q] : .5))); if (n > 1 && d < c[1] + 1.5) b.pyl[j] = 0; } b.recul[q] = remDixieme(Math.min(x, d - 4)); b.gares[q] = b.bout(i, b.recul[q]); } delete b.bout; delete b.capot; }
function remSansDouble(l) { const d = (p, q) => Math.hypot(...remMetres(p, q)) < 15; return l.filter((a, i) => !l.some((b, j) => j !== i && b.type === a.type && (d(a.g[0], b.g[0]) && d(a.g.at(-1), b.g.at(-1)) || d(a.g[0], b.g.at(-1)) && d(a.g.at(-1), b.g[0])) && (b.g.length > a.g.length || b.g.length === a.g.length && j < i))); }

/* ---------- Partie « remontees » ---------- */
decor.ajouter({
  nom: "remontees", maille: REM_MAILLE, rayon: 3500, rayonEco: 1200,
  async charger(c) {
    const cle = REM_GARDE + c.z + "-" + c.x + "-" + c.y, garde = await gardeDecor.lire(cle), souffle = remSouffle(), o = decor.o; let l = garde && (Date.now() - garde.quand < 60 * 86400000 || !navigator.onLine) ? garde.l : null;
    if (!l) try { const f = (await remCablesBruts(c.z, c.x, c.y)).filter(f => f.geometry && !/projet|construction/i.test(f.properties.etat_de_l_objet || "")); let manque = false; l = []; for (const q of f) { if (c.arret.signal.aborted) throw new Error("arrêt"); try { const b = await remLire(q); if (b) l.push(b); } catch { manque = true; } await souffle(); } l = remSansDouble(l); await remBatiments(l, c.arret.signal).catch(() => { manque = true; }); for (const b of l) remPlacer(b); if (!manque) gardeDecor.ecrire(cle, { quand: Date.now(), l }); } catch (e) { if (!garde) throw e; l = garde.l; }
    const sortie = []; for (const b of l) { if (decor.o !== o) throw new Error("origine déplacée"); const deja = REM.lignes.get(b.id); sortie.push(deja?.o === o ? deja : remBatir(b)); await souffle(); } return sortie.length ? sortie : null;
  },
  preparer(gl) {
    remPreparer(gl); this.lots = {}; for (const n in REM_MODELES) if (n !== "isolateur") this.lots[n] = new RemLot(gl, remModele(REM_MODELES[n])); this.cable = remCables(gl); this.treillis = remTreillis(gl); this.bande = new RemBrut(gl, [4, 3]); this.pBande = decor.programme(gl, REM_BANDE_VS, REM_BANDE_FS, ["pos", "cou"]); REM.lignes.clear(); REM.sale = true;
  },
  vider(gl) { if (!this.lots) return; for (const l of [...Object.values(this.lots), this.cable, this.treillis, this.bande]) l.jeter(gl); gl.deleteProgram(this.pBande.p); this.lots = null; REM.lignes.clear(); remQuitter(gl); },
  // une ligne traverse plusieurs cases : elle n'est gardée qu'une fois, tant qu'une de ces cases est là
  televerser(gl, c) { c.lignes = []; for (let L of c.donnees) { if (L.o !== decor.o) continue; const deja = REM.lignes.get(L.id); if (deja) L = deja; else { REM.lignes.set(L.id, L); REM.sale = true; } L.cases.add(c.cle); c.lignes.push(L); } },
  oublier(gl, c) { for (const L of c.lignes || []) { L.cases.delete(c.cle); if (!L.cases.size && REM.lignes.get(L.id) === L) { REM.lignes.delete(L.id); REM.sale = true; } } c.lignes = null; },
  // Choisit pour chaque objet le modèle fin ou léger, selon la distance
  ranger(gl, s) {
    const cam = s.camera, q = Math.max(.3, s.qualite), lots = this.lots, d2 = p => (p[0] - cam[0]) ** 2 + (p[1] - cam[1]) ** 2 + ((p[2] + p[4]) * relief - cam[2]) ** 2, carre = x => x * x, presP = carre(REM_PRES.pylone * q), presS = carre(REM_PRES.siege * q), presC = carre(REM_PRES.cabine * q);
    for (const L of REM.vues) { const T = REM_TYPES[L.type]; for (const p of L.pylones) (p[10] > .5 ? lots.sabots : T.fut < .7 ? lots.potence : d2(p) < presP ? lots.pylone : lots.pyloneLoin).poser(p); for (const p of L.gares) lots[T.gare].poser(p); const loin = carre(REM_LOIN * (.4 + .6 * q) * (L.type === "teleski" ? .35 : 1)); for (const p of L.vehicules) { const d = d2(p); if (d < loin) (T.modele === "siege" ? d < presS ? lots.siege : lots.siegeLoin : T.modele === "cabineTC" ? d < presC ? lots.cabineTC : lots.cabineLoin : lots[T.modele]).poser(p); } }
    for (const k in lots) lots[k].envoyer(gl);
  },
  dessiner(gl, s, cases) {
    if (REM.sale) { REM.sale = false; REM.signe = -1; const l = [...REM.lignes.values()]; this.cable.remplir(gl, l.map(q => q.cable)); this.treillis.remplir(gl, l.map(q => q.treillis)); this.bande.remplir(gl, l.filter(q => q.bande).map(q => q.bande)); } if (!REM.lignes.size || !cases.length) return;
    // lignes visibles à l'écran, une seule fois chacune
    const m = s.m, cam = s.camera; REM.vues.length = 0; REM.image++; let signe = relief + Math.round(s.qualite * 10) * 10; for (const c of cases) for (const L of c.lignes) { if (L.vue === REM.image) continue; L.vue = REM.image; const [x, y, z] = L.centre, r = L.rayon * relief; let dedans = true; for (let i = 0; i < 4 && dedans; i++) { const k = i >> 1, e = i & 1 ? -1 : 1, a = m[3] + e * m[k], b = m[7] + e * m[4 + k], d = m[11] + e * m[8 + k], w = m[15] + e * m[12 + k]; if (a * x + b * y + d * z * relief + w < -r * Math.hypot(a, b, d)) dedans = false; } if (dedans) { REM.vues.push(L); signe = (signe * 31 + Math.abs(x * 8 + y)) % 1e9; } }
    if (signe !== REM.signe || Math.hypot(cam[0] - REM.oeil[0], cam[1] - REM.oeil[1], cam[2] - REM.oeil[2]) > 40) { REM.signe = signe; REM.oeil[0] = cam[0]; REM.oeil[1] = cam[1]; REM.oeil[2] = cam[2]; this.ranger(gl, s); }      // seulement si l'on s'est déplacé
    if (!REM.vues.length) return; remUtiliser(gl, REM.pObjet, s); for (const k in this.lots) this.lots[k].tracer(gl, s); if (this.bande.n) { remUtiliser(gl, this.pBande, s); this.bande.tracer(gl, s); } remFins(gl, s, this.treillis, this.cable);
  },
});

/* ---------- Partie « lignes » : lignes électriques ---------- */
// Selon la tension : e hauteur entre bras, r longueur des bras (bas, milieu, haut), i longueur des chaînes d'isolateurs, d deux circuits (6 conducteurs au lieu de 3)
const remTension = kv => kv >= 380 ? { e: 8.5, r: [8.5, 10.5, 8], i: 3.6, d: true } : kv >= 200 ? { e: 5.8, r: [5.6, 7, 5.2], i: 2.4, d: true } : kv >= 130 ? { e: 4.6, r: [4.4, 5.4, 4.2], i: 1.7, d: true } : { e: 2.7, r: [3, 3.3, 2.7], i: 1.05, d: false }, REM_TROIS = [[-1, 0], [1, 1], [-1, 2]], REM_SIX = [[-1, 0], [1, 0], [-1, 1], [1, 1], [-1, 2], [1, 2]];
decor.ajouter({
  nom: "lignes", maille: REM_MAILLE, rayon: 3500, rayonEco: 1200,
  async charger(c) {
    const B = bornesCase(c.z, c.x, c.y), cle = LIGNES_GARDE + c.z + "-" + c.x + "-" + c.y, garde = await gardeDecor.lire(cle), o = decor.o, dedans = p => p[0] >= B[0] && p[0] < B[2] && p[1] >= B[1] && p[1] < B[3]; let d = garde && (Date.now() - garde.quand < 90 * 86400000 || !navigator.onLine) ? garde : null;
    if (!d) try {      // on déborde de 1,5 km : il faut connaître le pylône suivant, dans la case voisine
      const L = await wfsDecor("BDTOPO_V3:ligne_electrique", B, c.arret.signal), M = [B[0] - .0195, B[1] - .0135, B[2] + .0195, B[3] + .0135], dans = p => p && p[0] > M[0] && p[0] < M[2] && p[1] > M[1] && p[1] < M[3], court = v => +v.toFixed(7); d = { quand: Date.now(), l: [], p: [] };
      if (L.length) {
        d.p = (await wfsDecor("BDTOPO_V3:pylone", M, c.arret.signal)).filter(f => f.geometry).map(f => ({ p: f.geometry.coordinates.map(court), h: +f.properties.hauteur || 0 }));
        for (const f of L) if (f.geometry) for (const g of f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates]) { let suite = []; const finir = () => { if (suite.length > 1) d.l.push({ kv: parseInt(String(f.properties.voltage || "").replace(/\s/g, "")) || 63, g: suite }); suite = []; }; g.forEach((p, i) => { if (dans(p) || dans(g[i + 1]) || dans(g[i - 1])) suite.push(p.map(court)); else finir(); }); finir(); }
        const sol = await remSols([...d.p.map(q => q.p), ...d.l.flatMap(l => l.g)].filter(dedans)), lu = p => { const s = dedans(p) ? sol(p[0], p[1]) : NaN; return s > -500 ? remDixieme(s) : null; }; for (const q of d.p) q.sol = lu(q.p); for (const l of d.l) l.s = l.g.map(lu); if (d.p.some(q => dedans(q.p) && q.sol == null)) throw new Error("sol absent");
      } gardeDecor.ecrire(cle, d);
    } catch (e) { if (!garde) throw e; d = garde; }
    if (!d.l.length) return null; await new Promise(r => setTimeout(r)); if (decor.o !== o) throw new Error("origine déplacée"); return this.batir(d, dedans);
  },
  batir(d, dedans) {
    const T = [], cable = [], iso = [], pyl = d.p.map(q => { const l = decor.local(q.p[0], q.p[1], 0), sol = q.sol ?? q.p[2] - (q.h || 25); let z = q.p[2] > 0 ? q.p[2] : sol + (q.h || 25); if (q.sol != null && q.h && Math.abs(z - q.h - sol) > 10) z = sol + q.h; return { x: l[0], y: l[1], sol, z: Math.max(z, sol + 9), dans: dedans(q.p), nb: 0, kv: 0 }; });      // sommet donné par l'IGN ; s'il contredit la hauteur, on repart du sol
    // 1. pylônes de chaque ligne, dans l'ordre du tracé : ceux qui en sont à moins de 25 m
    const suites = d.l.map(l => {
      const g = l.g.map(p => decor.local(p[0], p[1], 0)), s = [0], suite = []; for (let i = 1; i < g.length; i++) s.push(s[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
      for (const p of pyl) { let m = 25, ou = -1; for (let i = 1; i < g.length; i++) { const a = g[i - 1], ux = g[i][0] - a[0], uy = g[i][1] - a[1], q = ux * ux + uy * uy || 1, t = Math.min(1, Math.max(0, ((p.x - a[0]) * ux + (p.y - a[1]) * uy) / q)), e = Math.hypot(p.x - a[0] - ux * t, p.y - a[1] - uy * t); if (e < m) { m = e; ou = s[i - 1] + t * Math.sqrt(q); } } if (ou >= 0) suite.push([ou, p]); }
      // sommet du tracé sans pylône connu, mais bien au-dessus du sol : c'est un appui, à la hauteur donnée
      l.g.forEach((p, i) => { const h = l.s[i] != null ? p[2] - l.s[i] : NaN; if (!(h > 8 && h < 90) || suite.some(q => Math.abs(q[0] - s[i]) < 40)) return; const n = { x: g[i][0], y: g[i][1], sol: l.s[i], z: p[2], dans: true, nb: 0, kv: 0 }; pyl.push(n); suite.push([s[i], n]); });
      const S = suite.sort((a, b) => a[0] - b[0]).map(q => q[1]); for (const p of S) { p.nb++; p.kv = Math.max(p.kv, l.kv); } return S;
    });
    // 2. cap de chaque pylône : entre la portée qui arrive et celle qui part
    for (const S of suites) S.forEach((p, i) => { if (p.az != null) return; let x = 0, y = 0; for (const [a, b] of [[S[i - 1], p], [p, S[i + 1]]]) if (a && b) { const h = Math.hypot(b.x - a.x, b.y - a.y) || 1; x += (b.x - a.x) / h; y += (b.y - a.y) / h; } p.az = Math.atan2(y, x); });
    for (const p of pyl) { if (!p.kv) continue; const t = p.t = remTension(p.kv); t.r = t.r.slice(); t.haut = 1.6 + t.e * .55; const k = Math.max(.35, Math.min(1, (p.z - p.sol - 8) / (t.haut + 2 * t.e + t.i))); t.e *= k; t.haut *= k; t.i *= Math.max(.6, k); t.d ||= p.nb > 1; }
    const attache = (p, s, j) => { const r = s * p.t.r[j]; return [p.x - Math.sin(p.az) * r, p.y + Math.cos(p.az) * r, p.z - p.t.haut - (2 - j) * p.t.e]; };      // s : côté, j : étage
    for (const p of pyl) { if (!p.kv || !p.dans) continue; const t = p.t, H = p.z - p.sol, bas = p.z - t.haut - 2 * t.e, col = p.z - t.haut + t.e * .35, w = .5 + t.e * .1, b = .07 + H * .0011; remFut(T, p.x, p.y, p.az, p.sol - 1.5, bas, Math.max(w * 1.6, H * .095), w, b); remFut(T, p.x, p.y, p.az, bas, col, w, w * .8, b * .8); remFut(T, p.x, p.y, p.az, col, p.z, w * .8, .1, b * .75); for (const [s, j] of t.d ? REM_SIX : REM_TROIS) { const q = attache(p, s, j); remBras(T, p.x, p.y, p.az, q[2], w, s * t.r[j], t.e * .33, b * .7); iso.push(q[0], q[1], q[2], p.az, 0, 0, 0, t.i, 0, 1, 0, 1); } }
    // 3. conducteurs et câble de garde : chaque portée appartient à la case de son premier pylône
    const faites = new Set(), rang = new Map(pyl.map((p, i) => [p, i])); for (const S of suites) for (let i = 1; i < S.length; i++) {
      const p = S[i - 1], q = S[i], k = [rang.get(p), rang.get(q)].sort((a, b) => a - b).join(), L = Math.hypot(q.x - p.x, q.y - p.y); if (!p.dans || faites.has(k) || L < 5 || L > 2200) continue; faites.add(k); const fl = Math.min(8e-5 * L * L, .05 * L, Math.max(1, Math.min(p.z - p.sol, q.z - q.sol) - p.t.haut - 2 * p.t.e - p.t.i - 6 + L * .01)), n = Math.min(24, Math.max(4, Math.ceil(L / 22))), inv = Math.cos(p.az - q.az) < 0 ? -1 : 1;
      const tendre = (a, b, f, r) => { let v = a; for (let e = 1; e <= n; e++) { const t = e / n, w = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * f * t * (1 - t)]; cable.push(v[0], v[1], v[2], r, w[0], w[1], w[2], 1); v = w; } }; for (const [s, j] of p.t.d && q.t.d ? REM_SIX : REM_TROIS) { const a = attache(p, s, j), b = attache(q, s * inv, j); a[2] -= p.t.i; b[2] -= q.t.i; tendre(a, b, fl, .016); } tendre([p.x, p.y, p.z], [q.x, q.y, q.z], fl * .75, .009); }
    return { o: decor.o, treillis: new Float32Array(T), cable: new Float32Array(cable), iso: new Float32Array(iso) };
  },
  preparer(gl) { remPreparer(gl); this.iso = new RemLot(gl, remModele(REM_MODELES.isolateur)); this.cable = remCables(gl); this.treillis = remTreillis(gl); this.morceaux = new Map(); this.sale = false; },
  vider(gl) { if (!this.iso) return; for (const l of [this.iso, this.cable, this.treillis]) l.jeter(gl); this.iso = null; this.morceaux.clear(); remQuitter(gl); },
  televerser(gl, c) { if (c.donnees.o !== decor.o) return; this.morceaux.set(c.cle, c.donnees); this.sale = true; },
  oublier(gl, c) { if (this.morceaux.delete(c.cle)) this.sale = true; },
  dessiner(gl, s, cases) {
    if (this.sale) { this.sale = false; const l = [...this.morceaux.values()]; this.cable.remplir(gl, l.map(d => d.cable)); this.treillis.remplir(gl, l.map(d => d.treillis)); for (const d of l) for (let i = 0; i < d.iso.length; i += 12) this.iso.poser(d.iso, i); this.iso.envoyer(gl); }
    if (!cases.length || !this.morceaux.size) return; if (cases[0].distance < 2500) { remUtiliser(gl, REM.pObjet, s); this.iso.tracer(gl, s); } remFins(gl, s, this.treillis, this.cable);
  },
});
