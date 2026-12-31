/* ======================================================================
   14d. LE CONTOUR DES CRÊTES : le trait sur le ciel, les crêtes intérieures, le contraste entre les plans
   Tout vient du relief. Une crête est un endroit où le terrain passe derrière lui-même : on la mesure rayon par rayon, à la hauteur exacte, puis on relie les rayons voisins en lignes.
   Les lignes sont gardées en degrés (direction, hauteur) et tracées à l'écran à chaque image : elles restent donc fines et lisses à tous les zooms.
   ====================================================================== */
const CRETES = {
  faible: [.008, 10], nette: [.018, 20], franche: [.05, 40], creux: [.005, 8],                                // ce qui apparaît derrière doit être plus loin de : part de la distance + mètres. « faible » suffit pour prolonger une ligne, « nette » pour la créer, « franche » pour la tracer pleinement. creux : profondeur mini cachée derrière, même calcul
  seule: 34, pale: 64, tenue: 10, paleTenue: 32,                                            // longueur mini à l'écran, en points : crête isolée, isolée et peu franche, accrochée à une autre, accrochée et peu franche
  dedans: 1.6, longues: 110,                                        // crêtes devant le ciel : à partir de ce zoom, et d'au moins cette longueur à l'écran (points). En dessous, ce sont des bouts de traits qui chargent l'image
  niveaux: 5, pres: 400, loin: 16000,                                 // cinq épaisseurs, de la plus proche à la plus lointaine (mètres)
  marge: 1.35, colonnes: 1600, carres: 24                             // partie calculée finement : largeur par rapport à l'écran, rayons au plus, carrés de relief demandés au plus à la fois
};

/* ---------- 1. LE RELIEF PLUS FIN SOUS LES CRÊTES LOINTAINES ----------
   Au-delà de 3 km, le relief gardé autour de l'œil a un point tous les 13 à 50 m : au zoom, la crête s'arrondit. On redemande donc du relief fin, mais seulement
   pour les petits carrés où passe une crête visée. Il est rangé dans l'anneau qu'il précise (b.fin) et hauteurEn le lit d'abord : le dessin, la carte et le trait changent ensemble. */
const FONDU_FIN = 48;                                               // points
function altitudeFine(b, u, v) {
  const f = b.fin, k = f.k, U = (u + .5) * k - .5, V = (v + .5) * k - .5, i = Math.floor(U), j = Math.floor(V), x = i >> 8, y = j >> 8; if (x < 0 || y < 0 || x >= f.n || y >= f.n) return NaN;
  const H = f.carres[y * f.n + x]; if (!H) return NaN; const p = i & 255, q = j & 255, p1 = p < 255 ? p + 1 : p, q1 = q < 255 ? q + 1 : q, a = U - i, c = V - j;
  const z = (H[q * 256 + p] * (1 - a) + H[q * 256 + p1] * a) * (1 - c) + (H[q1 * 256 + p] * (1 - a) + H[q1 * 256 + p1] * a) * c;
  // Au bord d'un carré sans voisin, on passe en douceur au relief ordinaire : sinon la différence ferait une fausse falaise
  const voisin = (i, j) => x + i < 0 || y + j < 0 || x + i >= f.n || y + j >= f.n || !!f.carres[(y + j) * f.n + x + i], F = FONDU_FIN; let k0 = 1; if (p < F && !voisin(-1, 0)) k0 = Math.min(k0, p / F); if (p > 255 - F && !voisin(1, 0)) k0 = Math.min(k0, (255 - p) / F); if (q < F && !voisin(0, -1)) k0 = Math.min(k0, q / F); if (q > 255 - F && !voisin(0, 1)) k0 = Math.min(k0, (255 - q) / F);
  if (p < F || p > 255 - F) for (const s of [-1, 1]) if ((p < F) === (s < 0)) for (const t of [-1, 1]) if ((t < 0 ? q < F : q > 255 - F) && !voisin(s, t)) k0 = Math.min(k0, Math.hypot(p < F ? p : 255 - p, t < 0 ? q : 255 - q) / F);      // le coin aussi
  if (k0 >= 1) return z; const I = Math.floor(u), J = Math.floor(v), n = b.n, G = b.H; if (I < 0 || J < 0 || I > n - 2 || J > n - 2) return z; const m = J * n + I, A = u - I, C = v - J, large = (G[m] * (1 - A) + G[m + 1] * A) * (1 - C) + (G[m + n] * (1 - A) + G[m + n + 1] * A) * C; return large > -500 ? large + (z - large) * k0 : z;
}
async function affinerCretes(v, c, demi) {                           // rend le nombre de carrés nouveaux
  const voulus = new Map(), R = Math.PI / 180, relief = v.relief; for (const l of [...v.lignes || [], ...v.fenetre?.relief === relief ? v.fenetre.lignes : []]) for (let i = 0; i < l.az.length; i++) {
    const e = Math.abs(ecartAngle(l.az[i] - c)), d = l.d[i]; if (e > demi || d < 2800) continue; const b = anneau(relief, d); if (!b.z || b.z > 13) continue;
    const z = b.z === 13 ? 15 : 14, f = b.fin ||= { z, k: 2 ** (z - b.z), n: b.n / 256 * 2 ** (z - b.z), carres: [], vus: new Set() }, a = l.az[i] * R, px = (b.x + Math.sin(a) * d / b.m + .5) * f.k, py = (b.y - Math.cos(a) * d / b.m + .5) * f.k, F = FONDU_FIN + 8;
    for (const [i, j] of [[-F, -F], [F, -F], [-F, F], [F, F]]) { const X = Math.floor((px + i) / 256), Y = Math.floor((py + j) / 256), n = Y * f.n + X;      // près d'un bord, le voisin aussi
    if (X < 0 || Y < 0 || X >= f.n || Y >= f.n || f.vus.has(n)) continue; const cle = z + "/" + b.z + "/" + n, o = voulus.get(cle); if (!o) voulus.set(cle, { b, f, X, Y, n, e }); else if (e < o.e) o.e = e; } }
  const file = [...voulus.values()].sort((a, b) => a.e - b.e).slice(0, CRETES.carres)[Symbol.iterator](), p = carte.project(v.pos, 0); let neufs = 0;
  const un = async () => { for (const { b, f, X, Y, n } of file) {
    if (viseur !== v || v.relief !== relief) return; const x = Math.round((p.x * 2 ** b.z - b.x - .5) / 256) * f.k + X, y = Math.round((p.y * 2 ** b.z - b.y - .5) / 256) * f.k + Y; f.vus.add(n); let a = await altitudesReserve(f.z, x, y).catch(() => null);
    if (!a && navigator.onLine) for (const couche of [RELIEF_LIDAR, RELIEF_IGN]) { a = await altitudesIGN(couche, f.z, x, y).catch(() => null); if (a && a.every(altitudeOk)) { if (couche === RELIEF_IGN) a = flouCarre(Float32Array.from(a), 1); break; } a = null; }
    if (a) { f.carres[n] = a; neufs++; } } }; await Promise.all([un(), un(), un(), un()]); return neufs;
}
// Tout le relief fin utile à la partie visée : le LiDAR HD proche (déjà prévu) et les carrés sous les crêtes lointaines
async function reliefVise(v, c, demi) { const [a, b] = await Promise.all([reliefDevant(v, c, demi + 4), affinerCretes(v, c, demi + 1)]); if (a || b) { v.finesse = (v.finesse || 0) + 1; reposerNoms(v, c, demi + 4); } return a + b; }

/* ---------- 2. MESURER LES CRÊTES D'UN RAYON ----------
   Rend une suite de nombres, 4 par crête : pente vers le sommet de la crête, distance, distance de ce qui apparaît derrière (0 pour le ciel), profondeur du creux caché entre les deux.
   Le creux distingue une vraie arête d'un simple arrondi dans une pente de neige. Entre deux pas, le point le plus haut est cherché précisément : sans cela le trait ferait des marches. */
const sommetRelief = b => { if (!b.sommet) { let m = -500; const H = b.H; for (let i = 0; i < H.length; i += 3) if (H[i] > m) m = H[i]; b.sommet = m + 100; } return b.sommet; };      // altitude jamais dépassée dans cet anneau (100 m de marge)
function rayonCretes(bandes, oeil, az, finesse, depart = 40) {      // depart : mètres devant l'œil, comme le dessin (40) ou la carte fine (30)
  const a = az * Math.PI / 180, sx = Math.sin(a), sy = Math.cos(a), nb = bandes.length, fin = bandes[nb - 1], r = [], pente = d => { for (let i = 0; i < nb; i++) { const b = bandes[i]; if (d < b.max || i === nb - 1) { const z = hauteurEn(b, sx * d, sy * d); if (z > -500) return (z - courbure(d) - oeil) / d; } } return NaN; };
  let plafond = -500; for (const b of bandes) if (b.z) plafond = Math.max(plafond, sommetRelief(b)); let maxi = -1e9, dC = 0, vu = false, avant = 0, dernier = 0, bas = 0, dBas = 0, bout = true;
  for (let d = depart; d < PANO.portee; d += Math.max(finesse * 4, d * .0032 * finesse)) {
    const t = pente(d); if (!(t > -1e8)) { if (d > fin.max) break; continue; }
    if (t > maxi) { if (!vu && dC && d - dC > dC * CRETES.faible[0] + CRETES.faible[1]) r.push(maxi, dC, d, (maxi - bas) * dBas); maxi = t; dC = d; vu = true; }
    else {
      if (vu) { vu = false; bas = maxi; dBas = dC; let g = Math.max(depart, 2 * dC - d), h = d; for (let k = 0; k < 9; k++) { const p = g + (h - g) * .382, q = g + (h - g) * .618; if (pente(p) > pente(q)) h = q; else g = p; } const m = (g + h) / 2, x = pente(m); if (x > maxi) { maxi = x; dC = m; } }
      if (t < bas) { bas = t; dBas = d; } if (maxi > 0 && maxi * d > plafond - oeil) { bout = false; break; } }      // plus loin, aucun sommet connu ne peut dépasser
    avant = dernier; dernier = d;
  }
  if (dC && (!bout || dC < avant)) r.push(maxi, dC, 0, 0);            // le terrain monte encore là où le relief connu s'arrête : ce n'est pas une crête, on ne trace rien
  return r;
}
// Tour complet : un rayon sur deux suffit, la partie visée est toujours refaite plus finement ensuite
function releverTranche(v, i0, T) { v.rayons ||= []; for (let i = i0; i < i0 + T; i += 2) v.rayons[i / 2] = rayonCretes(v.relief, v.oeil, i * PANO.pas, 1.6); }

/* ---------- 3. RELIER LES RAYONS EN LIGNES ----------
   Une crête se prolonge d'un rayon au suivant si sa hauteur et sa distance changent peu. Une ligne n'est gardée que si elle est nette sur une bonne partie de sa longueur : pas de miettes. */
function enchainerCretes(rayons, az0, pas) {
  const n = rayons.length, deg = 180 / Math.PI, ciel = { az: [], t: [], d: [] }, lignes = [], finies = []; let actives = [];
  for (let i = 0; i < n; i++) {
    const r = rayons[i] || [], az = az0 + i * pas, pts = []; for (let k = 0; k < r.length; k += 4) pts.push({ t: Math.atan(r[k]) * deg, d: r[k + 1], fond: r[k + 2], creux: r[k + 3] });
    const h = pts[pts.length - 1]; if (h && !h.fond) { ciel.az.push(az); ciel.t.push(h.t); ciel.d.push(h.d); } else if (ciel.az.length) { lignes.push({ ciel: true, ...ciel }); ciel.az = []; ciel.t = []; ciel.d = []; }
    const paires = []; for (const c of actives) { const k = c.az.length - 1, e = i - c.i, prevu = c.t[k] + c.penche * e, large = pas * 5 + Math.abs(c.penche) * .7; for (const q of pts) { const dt = Math.min(Math.abs(q.t - prevu), Math.abs(q.t - c.t[k])), dd = Math.abs(Math.log(q.d / c.d[k])); if (dt < large && dd < .1) paires.push([dt / large + dd * 8 + e * .1, c, q]); } }
    paires.sort((a, b) => a[0] - b[0]); for (const [, c, q] of paires) { if (c.i === i || q.pris) continue; q.pris = true; const p = (q.t - c.t[c.t.length - 1]) / (i - c.i); c.penche += (p - c.penche) * .4; c.i = i; c.az.push(az); c.t.push(q.t); c.d.push(q.d); c.fond.push(q.fond); c.creux.push(q.creux); }
    for (const q of pts) if (!q.pris) actives.push({ i, penche: 0, az: [az], t: [q.t], d: [q.d], fond: [q.fond], creux: [q.creux] });
    actives = actives.filter(c => i - c.i < 3 || (finies.push(c), false));
  }
  if (ciel.az.length) lignes.push({ ciel: true, ...ciel }); finies.push(...actives);
  // Le morceau d'une ligne qui se découpe sur le ciel est déjà dans le trait du ciel : on garde le reste, avec un point commun pour que les deux se touchent
  for (const c of finies) for (let a = 0; a < c.az.length; a++) {
    if (!c.fond[a]) continue; let b = a, forts = 0, francs = 0; const passe = (s, i) => c.fond[i] - c.d[i] > c.d[i] * s[0] + s[1]; while (b < c.az.length && c.fond[b]) { if (passe(CRETES.nette, b) && c.creux[b] > c.d[b] * CRETES.creux[0] + CRETES.creux[1]) forts++; if (passe(CRETES.franche, b)) francs++; b++; }
    const g = Math.max(0, a - 1), h = Math.min(c.az.length, b + 1), bord = c.az[a] < az0 + pas * 1.5 || c.az[b - 1] > az0 + (n - 2.5) * pas; if (b - a > 3 && forts > (b - a) * .4) couperNiveaux(lignes, { az: c.az.slice(g, h), t: c.t.slice(g, h), d: c.d.slice(g, h) }, francs / (b - a), g < a || h > b || bord && francs > (b - a) * .5); a = b;
  }
  return lignes.map(l => finirLigne(l, pas * .22));
}
const niveauCrete = d => Math.max(0, Math.min(1, Math.log(d / CRETES.pres) / Math.log(CRETES.loin / CRETES.pres))) * (CRETES.niveaux - 1);
function couperNiveaux(lignes, l, force, tenue) {                    // une longue arête qui s'éloigne s'affine : on la coupe là où elle change d'épaisseur
  const long = l.az[l.az.length - 1] - l.az[0]; let a = 0, n = Math.round(niveauCrete(l.d[0])); for (let i = 1; i <= l.az.length; i++) { const fin = i === l.az.length, x = fin ? 0 : niveauCrete(l.d[i]); if (!fin && Math.abs(x - n) < .75) continue; const h = Math.min(i + 1, l.az.length); if (h - a > 1) lignes.push({ az: l.az.slice(a, h), t: l.t.slice(a, h), d: l.d.slice(a, h), niveau: n, long, force, tenue }); a = i; n = Math.round(x); }
}
function finirLigne(l, ecart) {                                      // enlève les points inutiles (écart invisible), puis prépare sinus et cosinus : l'image suivante n'a plus que des multiplications
  const n = l.az.length, garde = new Uint8Array(n), pile = [0, n - 1]; garde[0] = garde[n - 1] = 1; while (pile.length) { const b = pile.pop(), a = pile.pop(); if (b - a < 2) continue; const k = (l.t[b] - l.t[a]) / (l.az[b] - l.az[a]); let m = b - a > 60 ? 0 : ecart, q = 0; for (let i = a + 1; i < b; i++) { const e = Math.abs(l.t[i] - l.t[a] - k * (l.az[i] - l.az[a])) / Math.sqrt(1 + k * k); if (e > m) { m = e; q = i; } } if (!q && b - a > 60) q = a + b >> 1; if (q) { garde[q] = 1; pile.push(a, q, q, b); } }
  const g = i => garde[i], az = Float64Array.from(l.az.filter((_, i) => g(i))), t = Float64Array.from(l.t.filter((_, i) => g(i))), d = Float64Array.from(l.d.filter((_, i) => g(i))), R = Math.PI / 180; return { ...l, az, t, d, sa: az.map(x => Math.sin(x * R)), ca: az.map(x => Math.cos(x * R)), st: t.map(x => Math.sin(x * R)), ct: t.map(x => Math.cos(x * R)) };
}
const hauteurCiel = q => q?.length && !q[q.length - 2] ? Math.atan(q[q.length - 4]) * 180 / Math.PI : NaN;      // hauteur de la crête sur le ciel, en degrés
// Tour d'horizon complet : v.crete sert au calage sur la photo, v.lignes au dessin
function relever(v) {
  const haut = v.crete = new Float32Array(v.l).fill(NaN), r = v.rayons || []; for (let i = 0; i < v.l; i += 2) haut[i] = hauteurCiel(r[i / 2]); for (let i = 1; i < v.l; i += 2) haut[i] = (haut[i - 1] + haut[(i + 1) % v.l]) / 2;
  v.lignes = enchainerCretes([...r, r[0]], 0, PANO.pas * 2);              // le premier rayon est remis à la fin : le tour se referme
}

/* ---------- 4. LA PARTIE VISÉE, PLUS FINEMENT ----------
   Dès que la vue se pose, les crêtes visées sont recalculées à la finesse de l'écran, puis encore une fois si du relief plus fin est arrivé. Ailleurs, on garde le tour d'horizon. */
function demanderCretes(v, c, demi, e) {                             // c : direction ; demi : moitié de ce qu'on voit, en degrés ; e : points d'écran par degré
  if (!v.fini || !v.lignes || v.cretesEnCours) return; const large = Math.min(100, demi * CRETES.marge + .3), s = Math.max(.002, 2 * large / CRETES.colonnes, Math.min(PANO.pas, .7 / e)), f = v.fenetre, version = v.finesse || 0;
  if (f && f.relief === v.relief && f.version === version && f.s < 1.35 * s && Math.abs(ecartAngle(c - f.c)) + Math.min(demi, f.demi) <= f.demi + .05 && f.demi > demi * .98) return;
  const q = v.viseCretes; if (q && Math.abs(ecartAngle(c - q.c)) < demi / 12 && Math.abs(q.e / e - 1) < .03) return; v.viseCretes = { c, e }; clearTimeout(v.minuterieCretes); v.minuterieCretes = setTimeout(() => { v.viseCretes = null; if (viseur === v) calculerCretes(v, c, large, s).catch(() => {}); }, 160);
}
async function calculerCretes(v, c, demi, s) {
  v.cretesEnCours = true; try {
    for (let tour = 0; tour < 5; tour++) {
      const relief = v.relief, version = v.finesse || 0, bandes = v.proche?.faits.size ? [v.proche, ...relief] : relief, n = Math.ceil(2 * demi / s) + 1, r = [], finesse = Math.max(.3, Math.min(1, s / PANO.pas * 1.6)); let debut = performance.now();
      for (let i = 0; i < n; i++) { r.push(rayonCretes(bandes, v.oeil, c - demi + i * s, finesse, v.carte && !v.photo ? 30 : 40)); if (performance.now() - debut > 8) { await pause(0); if (viseur !== v || v.relief !== relief) return; debut = performance.now(); } }
      v.fenetre = { c, demi, s, relief, version, lignes: enchainerCretes(r, c - demi, s) };
      if (v.crete) for (let i = Math.ceil((c - demi) / PANO.pas); i * PANO.pas < c + demi; i++) { const x = hauteurCiel(r[Math.round((i * PANO.pas - c + demi) / s)]); if (x === x) v.crete[(i % v.l + v.l) % v.l] = x; }      // le calage compare l'image à cette crête : autant lui donner la bonne
      tournerViseur(); if (tour && v.photo && v.cale && !v.main) { v.recale = true; } if (tour === 4) return;
      await reliefVise(v, c, demi); if (viseur !== v || v.relief !== relief || (v.finesse || 0) === version) return;
    }
  } finally { v.cretesEnCours = false; if (viseur === v) { tournerViseur(); if (v.recale && v.photo) { v.recale = false; calerPhoto(true); } } }      // relief plus fin arrivé après le calage : on recale en douceur
}

/* ---------- 5. TRACER ----------
   Sur le ciel : trait noir bordé de blanc, visible sur la neige, la roche, le ciel bleu, le ciel blanc et à contre-jour. À l'intérieur : plus fin et plus pâle avec la distance.
   placer(sa, ca, st, ct, az, t) : range la place à l'écran dans PLACE, ou rend faux si c'est derrière nous. */
const PLACE = [0, 0], ENCRE = ["0,0,0", "8,8,8", "18,18,18", "32,32,32", "48,48,48"];
function tracerLignes(v, chemins, lignes, c, demi, e, placer, trou) {
  const R = Math.PI / 180, dansTrou = az => trou && Math.abs(ecartAngle(az - trou.c)) < trou.demi;
  for (const l of lignes) {
    if (l.ciel && (l.az[l.az.length - 1] - l.az[0]) * e < CRETES.seule) continue; if (!l.ciel && l.long * e < (l.force < .5 ? (l.tenue ? CRETES.paleTenue : CRETES.pale) : l.tenue ? CRETES.tenue : CRETES.seule)) continue; const n = l.az.length, milieu = (l.az[0] + l.az[n - 1]) / 2; if (Math.abs(ecartAngle(milieu - c)) > (l.az[n - 1] - l.az[0]) / 2 + demi) continue;
    if (!l.ciel && (v.zoom || 1) < CRETES.dedans) continue; if (!l.ciel && (l.force < .5 || l.long * e < CRETES.longues)) continue;      // sans zoom : la crête sur le ciel, seule. Au zoom : seulement les longues arêtes franches
    const g = chemins[l.ciel ? CRETES.niveaux * 2 : l.niveau * 2 + (l.force < .5 ? 1 : 0)] ||= new Path2D(); let suite = false;
    for (let i = 0; i < n; i++) {
      const az = l.az[i], vu = Math.abs(ecartAngle(az - c)) < demi + 2 && !dansTrou(az);
      if (trou && i && Math.abs(ecartAngle(az - c)) < demi + 2 && dansTrou(az) !== dansTrou(l.az[i - 1])) {      // la ligne entre dans la partie fine ou en sort : point ajouté juste au bord
        const b = trou.demi * Math.sign(ecartAngle(az - trou.c)), x0 = ecartAngle(l.az[i - 1] - trou.c), x1 = ecartAngle(az - trou.c), k = Math.max(0, Math.min(1, (b - x0) / (x1 - x0 || 1))), A = l.az[i - 1] + (az - l.az[i - 1]) * k, T = l.t[i - 1] + (l.t[i] - l.t[i - 1]) * k;
        if (placer(Math.sin(A * R), Math.cos(A * R), Math.sin(T * R), Math.cos(T * R), A, T)) { suite ? g.lineTo(PLACE[0], PLACE[1]) : g.moveTo(PLACE[0], PLACE[1]); suite = !suite; } else suite = false; }
      if (!vu || !placer(l.sa[i], l.ca[i], l.st[i], l.ct[i], az, l.t[i])) { suite = false; continue; } suite ? g.lineTo(PLACE[0], PLACE[1]) : g.moveTo(PLACE[0], PLACE[1]); suite = true;
    }
  }
}
function dessinerCretes(v, g, w, h, c, demi, e, placer) {
  demanderCretes(v, c, demi, e); if (!v.lignes) return; const f = v.fenetre?.relief === v.relief ? v.fenetre : null, chemins = [], u = Math.max(1, Math.min(1.7, Math.min(w, h) / 380));
  if (f) tracerLignes(v, chemins, f.lignes, c, demi, e, placer, null); if (!f || Math.abs(ecartAngle(c - f.c)) + demi > f.demi) tracerLignes(v, chemins, v.lignes, c, demi, e, placer, f);
  encrerCretes(g, chemins, u, v.zoom || 1);
}
function encrerCretes(g, chemins, u, zoom) {                         // chemins : un par épaisseur, le ciel en dernier ; u : taille de l'écran ou de la photo
  const N = CRETES.niveaux; g.save(); g.lineJoin = g.lineCap = "round"; const trait = (q, couleur, l) => { g.strokeStyle = couleur; g.lineWidth = l * u; g.stroke(q); };
  for (let n = N * 2 - 1; n >= 0; n--) { const q = chemins[n]; if (!q) continue; const k = (n >> 1) / (N - 1), doux = n & 1 ? .8 : 1, l = 2.4 - 1.1 * k; trait(q, "rgba(255,255,255," + (.85 - .25 * k) * doux + ")", l + 1.8); trait(q, "rgba(" + ENCRE[n >> 1] + "," + (.95 - .27 * k) * doux + ")", l); }      // du plus loin au plus près
  const q = chemins[N * 2], fin = 1 - .2 * Math.max(0, Math.min(1, Math.log2(zoom) / 1.6)); if (q) { trait(q, "#fff", 5.6 * fin); trait(q, "#000", 2.4 * fin); } g.restore();      // un peu plus fin au zoom, où la crête a plus de détails
}
// Les deux façons de placer un point : dessin et cartes (panorama à plat), appareil photo (comme l'objectif, téléphone penché compris)
function cretesDessin(v, g, w, h, c, horizon, e) { if (!v.crete && v.fini) relever(v); dessinerCretes(v, g, w, h, c, w / 2 / e + .5, e, (sa, ca, st, ct, az, t) => { PLACE[0] = w / 2 + ecartAngle(az - c) * e; PLACE[1] = horizon - t * e; return true; }); }
function cretesPhoto(v, g, w, h, rep, f, c, ox, oy) {      // c : direction au milieu de l'écran ; ox, oy : décalage de la vue zoomée (273)
  const R = Math.PI / 180, { b, d, u, dec } = rep, sD = Math.sin(dec * R), cD = Math.cos(dec * R), sH = Math.sin(v.dh * R), cH = Math.cos(v.dh * R), demi = Math.min(80, Math.atan(Math.hypot(w, h) / 2 / f) / R + 1);
  dessinerCretes(v, g, w, h, c, demi, f * R, (sa, ca, st, ct) => { const E = ct * cH + st * sH, e0 = (sa * cD - ca * sD) * E, e1 = (ca * cD + sa * sD) * E, e2 = st * cH - ct * sH, z = e0 * b[0] + e1 * b[1] + e2 * b[2]; if (z < .2) return false; PLACE[0] = w / 2 + ox + f * (e0 * d[0] + e1 * d[1] + e2 * d[2]) / z; PLACE[1] = h / 2 + oy - f * (e0 * u[0] + e1 * u[1] + e2 * u[2]) / z; return true; });
}

/* ---------- 6. LE CONTRASTE ENTRE LES PLANS ----------
   Pas de brume : elle salit les couleurs de la carte. À la place, juste sous une crête le terrain est un peu assombri, et ce qui apparaît juste derrière est un peu éclairci ; l'effet s'éteint en quelques millimètres.
   Seule la clarté change, la teinte de la carte reste la même. Rend, pour une colonne, de combien multiplier chaque point. */
const PLANS = { ombre: .2, eclat: .16, hauteur: 34 };                 // hauteur : points d'écran
let colonnePlans = new Float32Array(0);
function contrastePlans(prof, k0, L, h, lignes) {                    // k0 : premier point de la colonne ; L : écart entre deux lignes ; lignes : hauteur de l'effet, en lignes de l'image
  const o = colonnePlans.length >= h ? colonnePlans : colonnePlans = new Float32Array(h), perte = Math.exp(-1 / (lignes * .45)), saut = (loin, pres) => rampe(Math.log(loin / pres), .02, .4); let x = 0;
  for (let q = 0; q < h; q++) { const d = prof[k0 + q * L], a = q ? prof[k0 + (q - 1) * L] : 0; x *= perte; if (a && d && a > d) x = Math.max(x, saut(a, d)); o[q] = 1 - PLANS.ombre * x; } x = 0;
  for (let q = h - 2; q >= 0; q--) { const d = prof[k0 + q * L], b = prof[k0 + (q + 1) * L]; x *= perte; if (b && d > b) x = Math.max(x, saut(d, b)); o[q] *= 1 + PLANS.eclat * x; } return o;
}
const eclairer = (c, k) => { if (k > 1) k = Math.min(k, 255 / Math.max(c & 255, c >> 8 & 255, c >> 16 & 255, 1)); return 0xff000000 | (c >> 16 & 255) * k << 16 | (c >> 8 & 255) * k << 8 | (c & 255) * k; };      // sans dépasser le blanc : la teinte ne bouge pas
