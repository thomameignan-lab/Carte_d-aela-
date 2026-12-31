/* ======================================================================
   14c. PHOTO AVEC LES NOMS : direction du téléphone, étiquettes, calage par un nom, image plus fine
   ====================================================================== */

/* ---------- 1. DIRECTION DU TÉLÉPHONE ----------
   Deux sources : le gyroscope (« deviceorientation »), vif et sans à-coups mais sans nord ; la boussole, qui connaît le nord mais traîne et se laisse troubler par le métal.
   Le gyroscope mène. L'écart entre les deux (v.ecartNord) est suivi lentement, et la boussole n'est pas crue quand elle saute d'un coup. */
const RETARD_CAMERA = 85;                                            // ms : l'image de la caméra arrive un peu après le mouvement (mesuré ensuite dans v.retard quand le téléphone le permet)
const NORD = { calme: .4, saut: 4, patience: 12, lent: 8, cale: 45, secteur: 15 };      // calme : on n'écoute la boussole que téléphone presque immobile. saut (degrés) : au-delà, elle est troublée. patience (s) : si elle insiste, on la croit. lent, cale (s) : vitesse de suivi avant et après le calage. secteur : degrés autour de la direction calée

function axesDe(a, b, c) {                                           // regard (3 nombres) et haut du téléphone (3 nombres), d'après ses angles
  const R = Math.PI / 180, [sa, ca, sb, cb, sc, cc] = [a, b, c].flatMap(q => [Math.sin(q * R), Math.cos(q * R)]);
  return [-ca * sc - sa * sb * cc, -sa * sc + ca * sb * cc, -cb * cc, -sa * cb, ca * cb, sb];
}
const angleEntre = (x, y) => Math.acos(Math.max(-1, Math.min(1, (x[0] * y[0] + x[1] * y[1] + x[2] * y[2]) / (Math.hypot(x[0], x[1], x[2]) * Math.hypot(y[0], y[1], y[2]) || 1)))) * 180 / Math.PI;
/* Lissage qui s'adapte : fort quand on ne bouge pas (la vue ne tremble pas), presque nul quand on tourne (la vue ne traîne pas).
   repos : fréquence gardée à l'arrêt, en hertz ; elan : ce qu'on ajoute par degré par seconde. */
function lisserAxes(f, neuf, m, repos, elan) {
  if (!f.x || m - f.m > 500) { f.x = neuf; f.brut = neuf; f.vit = 0; f.m = m; return neuf; }
  const dt = Math.max(1, m - f.m) / 1000, part = hz => 1 - Math.exp(-2 * Math.PI * hz * dt); f.vit += (angleEntre(neuf, f.x) / Math.max(dt, .1) - f.vit) * part(4); f.m = m; const k = part(repos + elan * f.vit); return f.x = f.x.map((o, i) => o + (neuf[i] - o) * k);
}
function orienterViseur(v, a, b, c, gyro) {                          // a, b, c : angles du téléphone, a déjà ramené au nord
  if (v.fixe) return;                                              // vue figée : le téléphone peut bouger, pas elle
  const m = performance.now(), brut = axesDe(a, b, c); v.axes = gyro ? brut : lisserAxes(v.filtreBoussole ||= {}, brut, m, .8, .12);      // sans gyroscope, la boussole tremble : on la lisse d'abord
  (v.passe ||= []).push([m, v.axes]); while (v.passe.length > 2 && m - v.passe[0][0] > 600) v.passe.shift();
  const q = viseeDe(a, b, c); if (Math.abs(q.haut) > 80) return;      // téléphone à plat : il ne vise rien
  // v.v sert au dessin et aux cartes, où il n'y a pas d'image de caméra à suivre : on peut y lisser aussi le tremblement de la main
  const x = gyro ? lisserAxes(v.filtreVue ||= {}, brut, m, 1.5, .3) : v.axes, k = Math.atan2(x[0], x[1]) + DECLINAISON * Math.PI / 180; v.v = [Math.sin(k), Math.cos(k), Math.asin(Math.max(-1, Math.min(1, x[2] / (Math.hypot(x[0], x[1], x[2]) || 1)))) * 180 / Math.PI];
  suivreArret(v, m); tournerViseur();
}
function viserSelon(e) {                                             // boussole
  const v = viseur; if (!v || e.beta == null) return; let a = e.alpha; if (e.webkitCompassHeading != null) { if (e.webkitCompassAccuracy < 0) return; a += capDe(e.alpha, e.beta, e.gamma) - e.webkitCompassHeading; } else if (!e.absolute || a == null) return; v.capteur = true;
  const m = performance.now(); if (!v.gyro || m - v.gyro.t > 300) { orienterViseur(v, a, e.beta, e.gamma, false); return; }      // pas de gyroscope
  const vrai = viseeDe(a, e.beta, e.gamma), rel = viseeDe(v.gyro.a, v.gyro.b, v.gyro.c); if (Math.abs(vrai.haut) > 70) return; suivreNord(v, ecartAngle(vrai.cap - rel.cap), m, rel.cap);
}
/* Suit le nord donné par la boussole. n.vu : temps d'écoute déjà passé (on apprend vite au début, puis de plus en plus lentement).
   Une fois la ligne calée, l'erreur de la boussole est apprise (n.biais) : ensuite elle sert seulement à retenir le gyroscope, qui glisse un peu avec les minutes, sans défaire le calage. */
function suivreNord(v, ecart, m, cap) {
  const n = v.nord ||= { vu: 0, m, moyenne: 0, refus: 0 }, dt = Math.min(.1, (m - n.m) / 1000); n.m = m;
  if (v.ecartNord == null || n.perdu) { v.ecartNord = ecart - (n.biais || 0); n.perdu = false; n.vu = n.moyenne = 0; return; }      // premier relevé, ou gyroscope reparti de zéro après une mise en veille
  if ((v.calme || 0) >= NORD.calme) return;                           // en tournant, la boussole est en retard
  if (v.cale && n.cale !== v.dc) { n.cale = v.dc; n.biais = null; n.vu = n.moyenne = n.refus = 0; n.cap = cap; }      // calage nouveau
  if (!v.cale && n.cale != null) { n.cale = n.biais = null; n.vu = 0; }
  if (v.cale && Math.abs(ecartAngle(cap - n.cap)) > NORD.secteur) return;      // l'erreur de la boussole change avec la direction : on ne la connaît qu'autour de celle du calage
  if (v.cale && (n.biais == null || n.vu < 3)) { const d = ecartAngle(ecart - v.ecartNord); n.vu += dt; n.biais = n.biais == null ? d : n.biais + (d - n.biais) * Math.min(1, dt / n.vu); return; }
  const d = ecartAngle(ecart - (n.biais || 0) - v.ecartNord); n.moyenne += (d - n.moyenne) * (1 - Math.exp(-dt / .3));
  if (n.vu > 1.5 && (Math.abs(n.moyenne) > NORD.saut || Math.abs(d) > NORD.saut * 2)) { n.refus += dt; if (v.cale || n.refus < NORD.patience) return; n.vu = 0; }      // elle a sauté : du métal tout près, sans doute
  n.refus = 0; n.vu += dt; v.ecartNord += d * (1 - Math.exp(-dt / (v.cale ? NORD.cale : Math.min(NORD.lent, .4 + n.vu))));
}
function gyroscope(e) {
  const v = viseur; if (!v || e.absolute || e.alpha == null || e.beta == null) return; const m = performance.now(); if (v.gyro && m - v.gyro.t > 1000 && v.nord) v.nord.perdu = true;
  v.gyro = { a: e.alpha, b: e.beta, c: e.gamma, t: m }; if (e.webkitCompassHeading != null) viserSelon(e); if (v.ecartNord == null) return; orienterViseur(v, e.alpha - v.ecartNord, e.beta, e.gamma, true);
}
/* Direction à dessiner sur l'image de la caméra : celle d'il y a un instant (v.retard), pour que la ligne et l'image bougent ensemble.
   Comme on regarde un peu en arrière, on connaît aussi ce qui a suivi : la moyenne prise des deux côtés de cet instant enlève le tremblement sans ajouter de retard. */
function axesPour(v) {
  if (v.fige) return v.fige; const l = v.passe; if (!v.gyro || !l || l.length < 2) return v.axes; const r = v.retard || RETARD_CAMERA, t = performance.now() - r, large = Math.min(r, 45), s = [0, 0, 0, 0, 0, 0]; let i = l.length - 1;
  for (const [q, p] of [[1, 1], [.67, 2], [.33, 3], [0, 4], [-.33, 3], [-.67, 2], [-1, 1]]) {
    const u = t + q * large; while (i > 0 && l[i][0] > u) i--; const [ta, a] = l[i], [tb, b] = l[Math.min(i + 1, l.length - 1)], k = tb > ta ? Math.max(0, Math.min(1, (u - ta) / (tb - ta))) : 0; for (let n = 0; n < 6; n++) s[n] += (a[n] + (b[n] - a[n]) * k) * p / 16;
  }
  return s;
}
// Quand on s'arrête après avoir bougé, la ligne se recale doucement sur la crête (calerPhoto refuse si l'utilisateur a corrigé lui-même)
function suivreArret(v, m) {
  const l = v.passe, vieux = l.find(q => m - q[0] < 260) || l[0], dt = (m - vieux[0]) / 1000; if (dt < .08) return; const vit = angleEntre(v.axes, vieux[1]) / dt; v.calme = vit / 10;
  if (vit > 6) { v.bouge = true; v.arret = 0; return; } v.arret ||= m; if (v.photo && v.cale && !v.main && v.bouge && m - v.arret > 450 && m - (v.touche || 0) > 2500 && !v.calage) { v.bouge = false; calerPhoto(true); }
}

/* ---------- 2. ÉTIQUETTES ----------
   Chaque nom a une plaque au-dessus de son sommet, reliée par un trait fin. Les plus importants choisissent leur place d'abord ; les autres montent d'un étage ou se décalent.
   Les places sont calculées pour tout le tour d'horizon, pas pour l'écran : tourner le téléphone ne les change donc pas, et rien ne saute. */
const ETIQUETTE = { haut: 36, ecart: 18, etage: 42, etages: 5, marge: 5, sommetEcran: 62 };      // en points d'écran. sommetEcran : place gardée en haut pour les boutons
let regleTexte;                                                      // petit dessin caché qui sert à mesurer les textes
const POLICE_NOM = "700 14px Inter,Roboto,sans-serif", POLICE_DETAIL = "500 11.5px Inter,Roboto,sans-serif";
function demiLargeur(n) {
  const t = detailNom(n); if (n.demiTexte === t) return n.demi; const g = regleTexte ||= document.createElement("canvas").getContext("2d"); g.font = POLICE_NOM; const a = g.measureText(n.nom).width; g.font = POLICE_DETAIL; n.demiTexte = t; return n.demi = Math.max(a, g.measureText(t).width) / 2 + 8;
}
/* l : noms dans l'ordre d'importance, chacun { cle, L }. entre(o, p) : écart en points entre deux sommets. avant : places d'avant, gardées quand elles conviennent encore.
   bord(o, dx, dy) : vrai si la plaque sort du cadre (photo). Rend, pour chaque nom gardé, le décalage dx et la hauteur dy de sa plaque. */
function placerEtiquettes(l, entre, avant, bord, decalages) {
  const { haut, ecart, etage, marge } = ETIQUETTE, etages = ETIQUETTE.etages + (bord ? 2 : 0), pris = [], places = new Map();
  for (const o of l) {
    let bon = null; const voisins = pris.map(p => { const [x, y] = entre(o, p); return Math.abs(x) < 2 * (o.L + p.L) + marge && Math.abs(y) < etage * (etages + 2) + ecart ? { p, x, y } : null; }).filter(Boolean), vieux = avant?.get(o.cle);
    for (let k = 0; k < etages + (o.sous ? 1 : 0); k++) for (const s of decalages ? decalages(o) : [0, -.75, .75]) {
      const sous = k === etages, dx = s * o.L, dy = sous ? 4 - haut - ecart : ecart + k * etage; let cout = (sous ? -.5 : k) + Math.abs(s) * .8 - (vieux && vieux.dx === dx && vieux.dy === dy ? 1.2 : 0); if (bon && cout >= bon.cout || bord?.(o, dx, dy)) continue; if (o.couvre?.(dx, dy)) { if (o.sous && !o.doux) continue; cout += 1.5; } let libre = true;
      for (const { p, x, y } of voisins) {                            // x, y : du sommet de p à celui de o
        if (Math.abs(x + dx - p.dx) < o.L + p.L + marge && Math.abs(y - dy + p.dy) < haut + marge) { libre = false; break; }
        const bas = y - dy, basP = -p.dy; if (Math.abs(x - p.dx) < p.L && basP - haut < y && basP > bas) cout += 4;      // le trait de o passerait derrière la plaque de p
        if (Math.abs(x + dx) < o.L && bas - haut < 3 && bas > basP) cout += 4;                                            // la plaque de o cacherait le trait ou le sommet de p
      }
      if (libre && cout < (bord ? 8 : 6) && (!bon || cout < bon.cout)) bon = { cout, dx, dy };
    }
    if (bon) { pris.push({ ...o, ...bon }); places.set(o.cle, bon); }
  }
  return places;
}
function dessinerTrait(g, x, y, X, bas, sombre, cache) { if (cache) return dessinerTraitCache(g, x, y, X, bas, sombre);                    // du sommet à la plaque, bordé pour rester visible sur la neige comme sur le ciel
  const a = sombre ? "#fff" : "#142033", b = sombre ? "rgba(8,16,28,.6)" : "rgba(255,255,255,.85)", H = Math.max(X[0], Math.min(X[1], x)); g.lineCap = "round"; for (const [c, l] of [[b, 3.6], [a, 1.3]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(H, bas > y ? bas - ETIQUETTE.haut + 2 : bas); g.lineTo(x, y); g.stroke(); } for (const [c, r] of [[b, 4], [a, 2.7]]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}
function dessinerPlaque(g, n, X, bas, L, sombre, tenue) { if (n.cache && !tenue) return dessinerPlaqueCache(g, n, X, bas, L, sombre);            // plaque sombre sur une photo, claire sur le dessin ; jaune quand on la tient
  const h = ETIQUETTE.haut - 2, x = X - L, y = bas - h; g.fillStyle = tenue ? "#ffd23f" : sombre ? "rgba(13,22,36,.76)" : "rgba(255,255,255,.92)"; g.beginPath(); g.roundRect ? g.roundRect(x, y, 2 * L, h, 7) : g.rect(x, y, 2 * L, h); g.fill();
  g.textAlign = "center"; g.fillStyle = tenue || !sombre ? "#142033" : "#fff"; g.font = POLICE_NOM; g.fillText(n.nom, X, y + 15); g.font = POLICE_DETAIL; g.fillText(detailNom(n), X, y + 28.5);
}
function roulisDe(v) { const r = reperePhoto(v, v.dc, v.dh), t = v.axes ? Math.asin(Math.max(-.98, Math.min(.98, axesPour(v)[2]))) * 180 / Math.PI + v.dh : v.dh, a = r.projeter(r.cap, t), b = r.projeter(r.cap, t + 1); return a && b ? Math.atan2(b[0] - a[0], a[1] - b[1]) : 0; }      // de combien l'horizon est penché à l'écran (radians)
/* Dessine les étiquettes de cet instant. l : noms visibles { n, x, y } dans l'ordre d'importance ; f : points d'écran par radian. */
function poserEtiquettes(v, g, l, w, h, f, sombre) {
  const { haut } = ETIQUETTE, m = performance.now(), e = v.etiq ||= { vus: new Map() }, dt = Math.min(.1, (m - (e.m || m)) / 1000), roulis = sombre ? roulisDe(v) : 0; e.m = m;
  if (e.noms !== v.noms || e.sombre !== sombre || !(Math.abs(Math.log(f / e.f)) < .06) || Math.abs(roulis - e.roulis) > .12) {      // nouvelle liste, autre zoom ou téléphone penché autrement : on recalcule les places
    const k = f * Math.PI / 180, c = Math.cos(roulis), s = Math.sin(roulis); e.places = placerEtiquettes(v.noms.map(n => ({ cle: n.p, L: demiLargeur(n), az: n.az, t: n.t, doux: !n.cache, sous: !!n.cache || devantCrete(v, n, k), couvre: (dx, dy) => couvreCrete(v, n, dx, dy, demiLargeur(n), k) })), (o, p) => { const a = ecartAngle(o.az - p.az) * k, b = (p.t - o.t) * k; return [a * c - b * s, a * s + b * c]; }, e.places); Object.assign(e, { noms: v.noms, sombre, f, roulis });
  }
  const ici = [], pris = [], vus = new Set(), doux = 1 - Math.exp(-dt / .09); let anime = false;
  for (const { n, x, y } of l) {                                      // où tombe chaque plaque à cet instant
    const c = e.places.get(n.p), L = demiLargeur(n), tenue = v.prise?.n.p === n.p; let s = e.vus.get(n.p); const large = s?.vu ? 18 : 0; let bon = !!(c || tenue) && x > -large && x < w + large && y < h; if (!s) { if (!bon) continue; e.vus.set(n.p, s = { a: 0, dx: c?.dx || 0, dy: c?.dy || 0 }); } vus.add(n.p);
    if (c) { if (s.a === 0) { s.dx = c.dx; s.dy = c.dy; } s.dx += (c.dx - s.dx) * doux; s.dy += (c.dy - s.dy) * doux; if (Math.hypot(c.dx - s.dx, c.dy - s.dy) > .3) anime = true; else { s.dx = c.dx; s.dy = c.dy; } }      // changer de place se fait en glissant
    const X = Math.max(bordGauche(y - s.dy) + L + 4, Math.min(bordDroit(v, y - s.dy, w) - L - 4, x + s.dx)), bas = Math.max(bordHaut(X, L) + haut, y - s.dy); if (bas > PLACE_BOUTONS.bas && !tenue) bon = false; if (y - bas < (s.vu ? 4 : 12) && !tenue && s.dy >= 0) bon = false; if (n.cache && bon && Math.abs(X - x - s.dx) + Math.abs(bas - y + s.dy) > .5 && couvreCrete(v, n, X - x, y - bas, L - (s.vu ? 6 : 0), f * Math.PI / 180)) bon = false; ici.push({ n, x, y, s, X, bas, L, tenue, bon, pousse: Math.abs(X - x - s.dx) > .5 || Math.abs(bas - y + s.dy) > .5 });
  }
  // Une plaque poussée par le bord de l'écran peut en toucher une autre : c'est elle qui s'efface. Il faut plus de place pour revenir que pour rester, sinon ça clignote
  for (const d of [...ici.filter(d => d.tenue), ...ici.filter(d => !d.tenue && !d.pousse), ...ici.filter(d => !d.tenue && d.pousse)]) {
    const s = d.s; if (!d.tenue && d.bon) d.bon = !pris.some(p => { const jeu = s.vu ? 0 : d.pousse || p.pousse ? 14 : 3; return Math.abs(d.X - p.X) < d.L + p.L + jeu && Math.abs(d.bas - p.bas) < haut + jeu; });
    if (d.bon && d.pousse && !d.tenue && pris.some(p => { const jeu = s.vu ? 0 : 8; return Math.abs(p.x - d.X) < d.L + jeu && p.y > d.bas - haut - jeu && p.y < d.bas + jeu; })) d.bon = false; s.vu = d.bon; if (d.bon) pris.push(d); if (s.a !== +d.bon) { s.a = d.bon ? Math.min(1, s.a + dt / .15) : Math.max(0, s.a - dt / .1); anime = true; }
  }
  const dessin = ici.filter(d => d.s.a > .02);
  for (const k of e.vus.keys()) if (!vus.has(k)) e.vus.delete(k);
  for (const traits of [true, false]) for (let i = dessin.length; i--;) { const d = dessin[i]; g.globalAlpha = d.s.a * (v.prise && !d.tenue ? .4 : 1); traits ? dessinerTrait(g, d.x, d.y, [d.X - d.L + 8, d.X + d.L - 8], d.bas, sombre, d.n.cache) : dessinerPlaque(g, d.n, d.X, d.bas, d.L, sombre, d.tenue); } g.globalAlpha = 1;
  v.etiquettes = dessin.filter(d => d.bon); dessinerRepereLoupe(v, w, h, f); if (v.prise) dessinerLoupe(v, g, w, h, dessin.find(d => d.tenue)); if (anime) tournerViseur();
}

/* ---------- 3. CALER EN GLISSANT UN NOM ----------
   On attrape une étiquette et on la glisse : son sommet suit le doigt et tout le reste suit. L'image est arrêtée pendant le geste.
   Un seul nom corrige la direction et l'inclinaison. Un deuxième nom, ailleurs dans l'image, corrige aussi l'échelle. */
const echelleEcran = v => { const k = $("panorama"); return longEcran(v, k.clientWidth, k.clientHeight) / 2 * (v.zoom || 1); };      // points d'écran pour une tangente de 1 quand le champ vaut 90 degrés
/* Cherche dc, dh (et le champ s'il y a deux noms) qui posent chaque nom à l'endroit montré. reperes : { axes, az, t, x, y }, x et y mesurés depuis le centre de l'image, en part de echelleEcran. */
function resoudreCalage(v, reperes, champ) {
  const R = Math.PI / 180, avecChamp = reperes.length > 1, ecarts = q => {
    const foc = 1 / Math.tan(champ / 2 * R) * Math.exp(q[2]), r = []; for (const o of reperes) { const p = reperePhoto({ axes: o.axes, fige: o.axes, depart: v.depart }, q[0], q[1]).projeter(o.az, o.t); if (!p) return null; r.push((foc * p[0] - o.x) / foc / R, (foc * p[1] - o.y) / foc / R); } if (avecChamp) r.push(q[2] * 2); return r; };      // la dernière ligne retient l'échelle quand les deux noms sont trop proches pour la mesurer
  let q = [v.dc, v.dh, 0], r = ecarts(q); if (!r) return null; const n = avecChamp ? 3 : 2;
  for (let tour = 0; tour < 8; tour++) {                              // moindres carrés, par petits pas
    const J = []; for (let i = 0; i < n; i++) { const p = [...q], d = i === 2 ? .001 : .01; p[i] += d; const s = ecarts(p); if (!s) return null; J.push(s.map((o, k) => (o - r[k]) / d)); }
    const M = J.map(a => [...J.map(b => a.reduce((s, o, k) => s + o * b[k], 0)), -a.reduce((s, o, k) => s + o * r[k], 0)]);
    for (let i = 0; i < n; i++) { M[i][i] += 1e-9; for (let j = 0; j < n; j++) if (j !== i) { const k = M[j][i] / M[i][i]; for (let c = i; c <= n; c++) M[j][c] -= k * M[i][c]; } }
    const pas = M.map((l, i) => l[n] / l[i]); if (!pas.every(Number.isFinite)) return null; const essai = q.map((o, i) => o + (pas[i] || 0)), s = ecarts(essai); if (!s) return null; q = essai; r = s; if (Math.hypot(...pas) < 1e-4) break;
  }
  const c = 2 * Math.atan(Math.tan(champ / 2 * R) * Math.exp(-q[2])) / R; return { dc: ecartAngle(q[0]), dh: q[1], champ: c, reste: Math.hypot(...r.slice(0, 2 * reperes.length)) };
}
const etatCalage = v => ({ dc: v.dc, dh: v.dh, champ: reglages.champPhoto || 72, cale: v.cale, main: v.main, reperes: [...(v.reperes || [])] });
function retenirCalage(v) { v.calageAvant = etatCalage(v); clearTimeout(v.finAnnuler); $("bAnnulerCalage").hidden = true; }      // avant un geste, pour « Annuler »
function proposerAnnuler(v) { const b = $("bAnnulerCalage"); if (!v.calageAvant) return; b.hidden = false; clearTimeout(v.finAnnuler); v.finAnnuler = setTimeout(() => { b.hidden = true; }, 8000); }
function garderChamp(v, champ) { reglages.champPhoto = champ; garderReglage("champPhoto", champ); garderReglage("champsPhoto", { ...reglages.champsPhoto, [v.objectif]: champ }); }
function corrigeMain(v) { v.main = v.cale = true; v.bouge = false; v.touche = performance.now(); }      // correction faite par l'utilisateur : gardée tant qu'il reste sur place
function prendreNom(v, x, y) {                                       // vrai si le doigt est sur une étiquette
  if (!v.photo || v.calage || !v.crete) return false; const d = (v.etiquettes || []).find(d => Math.abs(x - d.X) < Math.max(24, d.L + 4) && Math.abs(y - (d.bas - 17)) < 24); if (!d) return false;
  retenirCalage(v); v.prise = { n: d.n, dx: d.x - x, dy: d.y - y, x0: x, y0: y, axes: axesPour(v), champ: reglages.champPhoto || 72 }; return true;
}
function glisserNom(v, x, y) {
  const p = v.prise; if (!p.bouge) { if (Math.hypot(x - p.x0, y - p.y0) < 6) return; p.bouge = true; p.axes = v.fige = axesPour(v); $("camera").pause(); $("aideViseur").textContent = "Pose le point sur le bon sommet, puis lâche."; }
  const k = $("panorama"), e = echelleEcran(v); p.ici = { nom: p.n.p, axes: p.axes, az: p.n.az, t: p.n.t, x: (x + p.dx - k.clientWidth / 2 - loupeEcran(v)[0]) / e, y: (y + p.dy - k.clientHeight / 2 - loupeEcran(v)[1]) / e };
  const autres = (v.reperes || []).filter(o => o.nom !== p.n.p), a = angleRepere(autres[0], p.ici), q = resoudreCalage(v, a ? [autres[0], p.ici] : [p.ici], p.champ); if (!q) return;
  if (a && q.reste < 1.5 && q.champ > 30 && q.champ < 115 && Math.abs(Math.log(q.champ / p.champ)) < .3) { reglages.champPhoto = q.champ; p.echelle = true; Object.assign(v, { dc: q.dc, dh: q.dh }); }
  else { const s = resoudreCalage(v, [p.ici], p.champ); if (!s) return; reglages.champPhoto = p.champ; p.echelle = false; Object.assign(v, { dc: s.dc, dh: s.dh }); } corrigeMain(v); tournerViseur();
}
const angleRepere = (a, b) => !!a && Math.hypot(a.x - b.x, a.y - b.y) > .25;      // assez loin l'un de l'autre dans l'image pour mesurer l'échelle
function lacherNom(v, annule) {
  const p = v.prise; v.prise = null; v.fige = v.fixe?.axes || null; if (!p?.bouge) return tournerViseur(); $("camera").play().catch(() => {}); if (annule) return annulerCalage();
  v.reperes = p.echelle ? [p.ici, ...v.reperes.filter(o => o.nom !== p.n.p)].slice(0, 2) : [p.ici]; if (p.echelle) garderChamp(v, reglages.champPhoto); corrigeMain(v); proposerAnnuler(v); $("aideViseur").textContent = p.echelle ? "Calé sur deux sommets." : "Calé. Un deuxième nom, plus loin, règle aussi l'échelle."; tournerViseur();
}
function annulerCalage() { const v = viseur, a = v?.calageAvant; $("bAnnulerCalage").hidden = true; if (!a) return; Object.assign(v, { dc: a.dc, dh: a.dh, cale: a.cale, main: a.main, reperes: a.reperes, calageAvant: null, bouge: false }); garderChamp(v, a.champ); $("aideViseur").textContent = "Calage d'avant remis."; tournerViseur(); }
function dessinerLoupe(v, g, w, h, d) {                              // le doigt cache le sommet : on le montre agrandi à côté
  const c = $("camera"); if (!d || !v.prise.bouge || !c.videoWidth) return; const r = 58, X = d.x > w / 2 ? r + 14 : w - r - 14, Y = ETIQUETTE.sommetEcran + r + 6, e = Math.max(w / c.videoWidth, h / c.videoHeight) * (v.zoom || 1) / (v.zoomCam || 1), l = r / 3 / e, sx = c.videoWidth / 2 + (d.x - w / 2 - loupeEcran(v)[0]) / e, sy = c.videoHeight / 2 + (d.y - h / 2 - loupeEcran(v)[1]) / e;
  g.save(); g.beginPath(); g.arc(X, Y, r, 0, 7); g.fillStyle = "#142033"; g.fill(); g.clip(); g.drawImage(c, sx - l, sy - l, 2 * l, 2 * l, X - r, Y - r, 2 * r, 2 * r); g.restore(); g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.arc(X, Y, r, 0, 7); g.stroke(); g.strokeStyle = "#ffd23f"; g.lineWidth = 1.6; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(X + a * 7, Y + b * 7); g.lineTo(X + a * 22, Y + b * 22); } g.stroke();
}

/* ---------- 4. LA MÊME IMAGE, PLUS FINE ----------
   L'image de l'écran est celle de la vidéo, peu définie. Quand on fige la vue (275), on demande en plus une vraie photo à l'appareil : son cadre n'est pas tout à fait le même
   et la main a bougé un peu, donc on retrouve la vidéo dedans. Si on ne la retrouve pas, on garde l'image de la vidéo. Rien n'est enregistré. */
const PHOTO_MAXI = 12.6e6;                                           // points : au-delà, les iPhone refusent de dessiner
const toileDe = (im, l, h) => { const k = document.createElement("canvas"); k.width = l; k.height = h; k.getContext("2d", { willReadFrequently: true }).drawImage(im, 0, 0, l, h); return k; };
function relieferImage(im, l, h) {                                   // clarté de l'image moins sa moyenne autour : il ne reste que les formes, quelle que soit l'exposition
  const px = toileDe(im, l, h).getContext("2d").getImageData(0, 0, l, h).data, n = l * h, g = new Float32Array(n), S = new Float64Array((l + 1) * (h + 1)), r = Math.max(3, Math.round(Math.max(l, h) / 14)); for (let i = 0; i < n; i++) g[i] = .3 * px[i * 4] + .59 * px[i * 4 + 1] + .11 * px[i * 4 + 2];
  for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < l; x++) { s += g[y * l + x]; S[(y + 1) * (l + 1) + x + 1] = S[y * (l + 1) + x + 1] + s; }
  const o = new Float32Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const a = Math.max(0, x - r), b = Math.min(l, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1); o[y * l + x] = g[y * l + x] - (S[d * (l + 1) + b] - S[c * (l + 1) + b] - S[d * (l + 1) + a] + S[c * (l + 1) + a]) / ((b - a) * (d - c)); }
  return { l, h, o };
}
/* Retrouve la petite image dans la grande : s (points de la grande pour un point de la petite), décalage tx, ty depuis le centre, angle a. Rien si la ressemblance est trop faible. */
function raccorderImages(petite, grande) {
  const lp = petite.width, hp = petite.height, lg = grande.width, hg = grande.height, base = Math.min(lg / lp, hg / hp);
  const niveau = (cote, s0, grille) => {                              // ressemblance (de -1 à 1) entre les deux images réduites
    const z = cote / Math.max(lg, hg), G = relieferImage(grande, Math.round(lg * z), Math.round(hg * z)), e = s0 * z, P = relieferImage(petite, Math.max(8, Math.round(lp * e)), Math.max(8, Math.round(hp * e))), pas = Math.max(1, Math.sqrt(P.l * P.h / grille)), X = [], Y = [], V = [];
    for (let y = pas; y < P.h - pas; y += pas) for (let x = pas; x < P.l - pas; x += pas) { X.push((Math.floor(x) + .5) / P.l * lp - lp / 2); Y.push((Math.floor(y) + .5) / P.h * hp - hp / 2); V.push(P.o[Math.floor(y) * P.l + Math.floor(x)]); }
    return (s, tx, ty, a) => { const c = Math.cos(a) * s * z, d = Math.sin(a) * s * z; let n = 0, A = 0, B = 0, AA = 0, BB = 0, AB = 0; for (let i = 0; i < V.length; i++) {
      const x = G.l / 2 + tx * z + c * X[i] - d * Y[i] - .5, y = G.h / 2 + ty * z + d * X[i] + c * Y[i] - .5, u = Math.floor(x), w = Math.floor(y); if (u < 0 || w < 0 || u > G.l - 2 || w > G.h - 2) continue; const p = x - u, q = y - w, k = w * G.l + u, b = (G.o[k] * (1 - p) + G.o[k + 1] * p) * (1 - q) + (G.o[k + G.l] * (1 - p) + G.o[k + G.l + 1] * p) * q, v = V[i]; n++; A += v; B += b; AA += v * v; BB += b * b; AB += v * b; }
      if (n < V.length * .6) return -1; const m = (AA - A * A / n) * (BB - B * B / n); return m > 0 ? (AB - A * B / n) / Math.sqrt(m) : -1; };
  };
  const long = Math.max(lg, hg); let top = []; for (let r = .58; r < 1.16; r *= 1.05) { const s = base * r, note = niveau(110, s, 350), p = long / 110 * 1.5; let m = null; for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const n = note(s, i * p, j * p, 0); if (!m || n > m.n) m = { s, tx: i * p, ty: j * p, a: 0, n }; } top.push(m); }
  top = top.sort((a, b) => b.n - a.n).slice(0, 3);
  for (const [cote, grille, fin] of [[260, 1200, .5], [900, 2600, .12]]) { top = top.map(m => { const note = niveau(cote, m.s, grille), q = { ...m, n: note(m.s, m.tx, m.ty, m.a) }; let p = [m.s * (cote > 500 ? .006 : .03), long / (cote > 500 ? 300 : 100), long / (cote > 500 ? 300 : 100), cote > 500 ? .003 : .012];
    for (let tour = 0; tour < 60 && p[1] > long / cote * fin; tour++) { let mieux = false; for (let i = 0; i < 4; i++) for (const d of [-1, 1]) { const o = [q.s, q.tx, q.ty, q.a]; o[i] += d * p[i]; const n = note(...o); if (n > q.n) { [q.s, q.tx, q.ty, q.a] = o; q.n = n; mieux = true; } } if (!mieux) p = p.map(o => o / 2); } return q; }).sort((a, b) => b.n - a.n).slice(0, 1); }
  return top[0].n > .6 ? top[0] : null;
}
const bientot = (p, ms) => Promise.race([p, new Promise((_, non) => setTimeout(() => non(new Error("trop long")), ms))]);
async function photoPleine(piste) {                                  // la meilleure image que l'appareil accepte de donner, ou rien
  if (window.ImageCapture?.prototype?.takePhoto) try { const b = await bientot(new ImageCapture(piste).takePhoto(), 6000); return await createImageBitmap(b); } catch { /* cet appareil ne prend pas de photo depuis une page */ }
  const c = $("camera"), m = piste.getCapabilities?.(), r = piste.getSettings?.() || {}; if (!(m?.width?.max * m?.height?.max > r.width * r.height * 1.3)) return null;      // iPhone : on monte un instant la définition de la vidéo
  const l = c.videoWidth, h = c.videoHeight; try { await bientot(piste.applyConstraints({ width: { ideal: m.width.max }, height: { ideal: m.height.max } }), 2500); for (let i = 0; i < 20 && c.videoWidth * c.videoHeight <= l * h; i++) await pause(80); if (c.videoWidth * c.videoHeight <= l * h * 1.2) return null; await pause(250); return toileDe(c, c.videoWidth, c.videoHeight); }
  catch { return null; } finally { piste.applyConstraints({ width: { ideal: r.width || 1920 }, height: { ideal: r.height || 1080 } }).catch(() => {}); }
}
// « du », « de la », « des » devant un nom de lieu (sert aussi à la météo)
function deLieu(n) {
  const a = { "Le ": "du ", "Les ": "des ", "La ": "de la ", "L'": "de l'", "L’": "de l’" }; for (const k in a) if (n.startsWith(k)) return a[k] + n.slice(k.length);
  if (/^(Aiguille|Arête|Alpe|Épaule|Échelle)\b/.test(n)) return "de l'" + n; if (/^(Aiguilles|Dents|Rochers|Grands|Grandes|Petits|Petites|Trois|Deux)\b/.test(n)) return "des " + n; if (/^(Dent|Tête|Pointe|Croix|Roche|Grande|Grosse|Petite|Tour|Cime|Crête|Montagne|Brèche|Selle|Barre)\b/.test(n)) return "de la " + n;
  if (/^(Pic|Mont|Col|Collet|Pas|Grand|Gros|Petit|Sommet|Rocher|Dôme|Puy|Signal|Casque|Bec|Roc)\b/.test(n)) return "du " + n; return (/^[aeiouyéèêâîôh]/i.test(n) ? "d'" : "de ") + n;
}
// « Annuler » après un calage à la main
{ const a = el("button", "Annuler"); a.setAttribute("aria-label", "Annuler ce calage"); $("barreViseur").append(a); a.id = "bAnnulerCalage"; a.hidden = true; a.onclick = annulerCalage; }
