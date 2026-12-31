/* ======================================================================
   5a bis. ACCROCHAGE : suivre une ligne sans crochet, sans aller-retour, sans détour par le sentier d'à côté
   Principe : le doigt n'est pas précis. Quand plusieurs endroits sont possibles sous le doigt, on prend celui qui donne le trajet le plus court,
   sachant que s'éloigner du doigt d'un mètre « coûte » un mètre et demi. Le doigt garde donc le dernier mot, sauf s'il touche deux lignes voisines à la fois.
   ====================================================================== */
const ACCROCHAGE = {
  ecart: 1.5,        // prix d'un mètre d'écart avec le doigt
  choix: 1 / 3,      // lignes comparées : celles à peine plus loin que la plus proche (un tiers du rayon d'accroche, soit 10 pixels)...
  choixMax: 40,      // ... et jamais à plus de 40 m de la plus proche
  crochet: 1 / 2,    // un petit aller-retour sous le doigt est retiré s'il est plus court que la moitié du rayon d'accroche (15 pixels)...
  crochetMax: 60,    // ... et jamais au-delà de 60 m : plus long, il est voulu
  bout: 15,          // un point posé à moins de 15 m du bout d'un sentier est voulu (sommet, refuge) : on n'y touche pas
  detour: 5, detourPlus: 300,      // au-delà de 5 fois la ligne droite plus 300 m, ce n'est plus le même chemin : ligne droite
  sortie: .1,        // un point posé hors des lignes : on suit la ligne puis on la quitte, si le bout tout droit fait moins d'un dixième du trajet
};
const COUT_HORS_LIGNE = 2;          // 100 m hors des lignes « coûtent » autant que 200 m en les suivant
const doigtsPoses = new WeakMap();  // point du tracé -> où était vraiment le doigt : { lat, lon, rayon, libre }
const ecartMetres = (a, b) => carte.distance([a.lat, a.lon], [b.lat, b.lon]);
function distanceTroncon(p, a, b) { const k = Math.cos(p.lat * Math.PI / 180) * 111320, ax = (a.lon - p.lon) * k, ay = (a.lat - p.lat) * 111200, dx = (b.lon - a.lon) * k, dy = (b.lat - a.lat) * 111200, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(ax + t * dx, ay + t * dy); }      // en mètres
const enLieu = p => ({ lat: p[0], lon: p[1] });

function accrocher(pos) {                             // colle la position du doigt à la ligne voisine
  if (mode !== "suivre") return [pos.lat, pos.lng];
  const metres = carte3D ? ACCROCHE_PIXELS * metresParPixel3D(pos) : carte.distance(pos, carte.containerPointToLatLng(carte.latLngToContainerPoint(pos).add([ACCROCHE_PIXELS, 0]))), rayon = Math.min(ACCROCHE_METRES, metres);
  const p = plusProche(pos.lat, pos.lng, rayon), c = p ? [p.lat, p.lon] : [pos.lat, pos.lng]; doigtsPoses.set(c, { lat: pos.lat, lon: pos.lng, rayon, libre: !p }); return c;
}
/* Endroits possibles autour d'une position : sur chaque ligne, le point le plus proche ; et les carrefours si on les demande.
   Un endroit = { lat, lon, d (écart), voisins (les nœuds qu'on atteint directement), ar (son arête, s'il est au milieu) } */
function endroitsAutour(lat, lon, rayon, carrefours) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 111200, m = v => Math.floor(v / MAILLE), vues = new Set(), sortie = new Map(), xy = n => [(n.lon - lon) * kx, (n.lat - lat) * ky];
  const surNoeud = (n, d) => sortie.set(n.cle, { lat: n.lat, lon: n.lon, d, voisins: [n] });
  for (let x = m(lon - rayon / kx); x <= m(lon + rayon / kx); x++) for (let y = m(lat - rayon / ky); y <= m(lat + rayon / ky); y++) for (const ar of grille.get(x + "," + y) || []) {
    const [a, b] = ar; if (!RESEAUX[a.res].actif || vues.has(ar)) continue; vues.add(ar);
    const [ax, ay] = xy(a), [bx, by] = xy(b), dx = bx - ax, dy = by - ay, t = -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1);
    if (t > 0 && t < 1) { const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px, py); if (d <= rayon) sortie.set(ar, { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon), d, ar, voisins: [a, b, ...(ar.jonctions || [])] }); }
    else {                                              // un bout de l'arête : retenu si aucune des lignes qui en partent ne rapproche du doigt
      const n = t <= 0 ? a : b, [nx, ny] = xy(n), d = Math.hypot(nx, ny);
      if (d <= rayon && !sortie.has(n.cle) && [...n.voisins.keys()].every(c => { const v = noeuds.get(c); if (v.res !== n.res) return true; const [vx, vy] = xy(v); return (vx - nx) * -nx + (vy - ny) * -ny <= 1e-6; })) surNoeud(n, d);
    }
    if (carrefours) for (const n of [a, b, ...(ar.jonctions || [])]) if (n.voisins.size > 2 && !sortie.has(n.cle)) { const d = Math.hypot(...xy(n)); if (d <= rayon) surNoeud(n, d); }
  }
  return [...sortie.values()].sort((p, q) => p.d - q.d).slice(0, 40);
}
/* Endroits où une liaison peut commencer ou finir, avec leur prix.
   Point déjà posé : il ne bouge pas. S'il touche deux lignes voisines (deux sources, par exemple), on peut passer de l'une à l'autre sur place. */
function endroitsFixes(p) {
  const l = endroitsAutour(p[0], p[1], RACCORD); if (!l.length || l[0].d > 3) return [];
  return l.map(e => ({ ...e, cout: e.d <= 3 ? e.d : 10 + ACCROCHAGE.ecart * e.d, pas: e.d > .3 }));      // pas : il faut un petit pas de côté pour rejoindre la ligne
}
function endroitsDoigt(p, part, max, carrefours) {     // point que l'on vient de poser : il peut glisser un peu
  const g = doigtsPoses.get(p); if (!g || g.libre) return endroitsFixes(p); const l = endroitsAutour(g.lat, g.lon, g.rayon, carrefours); if (!l.length) return endroitsFixes(p); const d0 = l[0].d;
  return l.filter(e => e.d <= d0 + Math.min(g.rayon * part, max)).map(e => ({ ...e, cout: ACCROCHAGE.ecart * (e.d - d0) }));
}
const endroitsPoses = p => endroitsDoigt(p, ACCROCHAGE.choix, ACCROCHAGE.choixMax);

/* Dans une même source, un sentier peut finir contre un autre sans point commun (à moins de 5 m) : on les relie, sinon le carrefour n'existe pas. */
const RACCORD_BOUT = 5, COUT_BOUT = 10;                 // le passage « coûte » 10 m : une vraie jonction est toujours préférée
function raccorderBouts(res) {
  if (!RESEAUX[res].actif) return;
  for (const n of RESEAUX[res].aRaccorder) {
    if (n.voisins.size !== 1) continue; const l = endroitsAutour(n.lat, n.lon, RACCORD_BOUT, true).filter(e => e.voisins[0].res === res && !e.voisins.includes(n)), e = l.find(e => !e.ar) || l[0]; if (!e) continue;
    const bout = e.ar && e.voisins.slice(0, 2).find(k => ecartMetres(k, n) <= RACCORD_BOUT); if (!e.ar || bout) { lier(n, bout || e.voisins[0], COUT_BOUT); continue; }      // un nœud tout près : on relie les deux nœuds, sans petit retour en arrière
    const j = { cle: "b" + n.cle, res, lat: e.lat, lon: e.lon, voisins: new Map() }; noeuds.set(j.cle, j); for (const k of e.voisins) lier(j, k); (e.ar.jonctions ||= []).push(j); lier(j, n, COUT_BOUT);
  }
}

/* File d'attente triée : le plus petit coût sort le premier */
function fileTriee() {
  const tas = [];
  return { vide: () => !tas.length,
    pousser(c, n) { tas.push([c, n]); let i = tas.length - 1; while (i) { const j = (i - 1) >> 1; if (tas[j][0] <= tas[i][0]) break; [tas[i], tas[j]] = [tas[j], tas[i]]; i = j; } },
    tirer() { const haut = tas[0], fin = tas.pop(); if (tas.length) { tas[0] = fin; let i = 0; for (;;) { let m = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < tas.length && tas[j][0] < tas[m][0]) m = j; if (m === i) break; [tas[i], tas[m]] = [tas[m], tas[i]]; i = m; } } return haut; } };
}
/* Parcours des lignes de proche en proche, le plus court d'abord (algorithme de Dijkstra). visiter(nœud, coût) rend le coût au-delà duquel il est inutile de continuer. */
function parcourir(departs, visiter) {
  const couts = new Map(), avant = new Map(), faits = new Set(), file = fileTriee();
  const noter = (n, c, d) => { if (c < (couts.get(n.cle) ?? Infinity)) { couts.set(n.cle, c); avant.set(n.cle, d); file.pousser(c, n); } };
  for (const e of departs) for (const n of e.voisins) noter(n, e.cout + ecartMetres(e, n), { depart: e });
  while (!file.vide()) {
    const [c, n] = file.tirer(); if (faits.has(n.cle)) continue; faits.add(n.cle); if (c > visiter(n, c)) break;
    for (const [cle, d] of n.voisins) { const v = noeuds.get(cle); if (RESEAUX[v.res].actif) noter(v, c + d, { n }); }
  }
  return fin => { const l = []; for (let n = fin; n;) { l.unshift([n.lat, n.lon]); const a = avant.get(n.cle); if (a.depart) return { depart: a.depart, via: l }; n = a.n; } };      // remonte le chemin jusqu'à son départ
}
/* Meilleur trajet vers chaque arrivée. Rend une liste de { arrivee, depart, cout, via }, dans l'ordre des arrivées ; null si on n'y arrive pas sous la limite. */
function trajets(departs, arrivees, limite) {
  const r = arrivees.map(() => null), parNoeud = new Map(); let reste = Infinity;
  const noter = (k, x) => { if (x.cout <= limite && (!r[k] || x.cout < r[k].cout)) { r[k] = x; reste = r.every(Boolean) ? Math.max(...r.map(q => q.cout)) : Infinity; } };
  arrivees.forEach((e, k) => { for (const n of e.voisins) { if (!parNoeud.has(n.cle)) parNoeud.set(n.cle, []); parNoeud.get(n.cle).push([k, ecartMetres(e, n) + e.cout]); }
    for (const s of departs) if (s.ar && s.ar === e.ar) noter(k, { arrivee: e, depart: s, cout: s.cout + ecartMetres(s, e) + e.cout, via: [] }); });      // même arête : tout droit de l'un à l'autre
  const chemin = parcourir(departs, (n, c) => { for (const [k, d] of parNoeud.get(n.cle) || []) noter(k, { arrivee: arrivees[k], cout: c + d, fin: n }); return Math.min(limite, reste); });
  for (const x of r) if (x?.fin) Object.assign(x, chemin(x.fin)); return r;
}
// Points intermédiaires d'un trajet, sans doublon avec ses deux bouts
function viaDe(x, p, q) {
  const l = [...(x.depart.pas ? [[x.depart.lat, x.depart.lon]] : []), ...x.via, ...(x.arrivee.pas ? [[x.arrivee.lat, x.arrivee.lon]] : [])], sortie = []; let der = p;
  for (const v of l) if (carte.distance(der, v) > .3) { sortie.push(v); der = v; } while (sortie.length && carte.distance(sortie[sortie.length - 1], [q[0], q[1]]) <= .3) sortie.pop(); return sortie;
}
const limiteDetour = (p, q) => carte.distance([p[0], p[1]], [q[0], q[1]]) * ACCROCHAGE.detour + ACCROCHAGE.detourPlus;

/* Un des deux points est hors des lignes. On suit la ligne depuis l'autre, et on la quitte à l'endroit le plus pratique, tout droit.
   strict : le point hors des lignes vient d'être posé loin exprès. On reste alors tout droit, sauf s'il ne manque qu'un petit bout. */
function trajetHorsLigne(surLigne, hors, strict) {
  const h = enLieu(hors), direct = Math.min(...surLigne.map(e => ecartMetres(e, h))), kx = Math.cos(hors[0] * Math.PI / 180); let mieux = null, total = direct * COUT_HORS_LIGNE;
  const essayer = (cout, suivi, lieu, fin, depart) => { const bout = ecartMetres(lieu, h), t = cout + bout * COUT_HORS_LIGNE; if (strict && (bout > ACCROCHE_METRES || bout > ACCROCHAGE.sortie * suivi)) return; if (t < total) { total = t; mieux = { lieu, fin, depart }; } };
  const pied = (a, b) => { const dx = (b.lon - a.lon) * kx, dy = b.lat - a.lat, t = Math.max(0, Math.min(1, ((h.lon - a.lon) * kx * dx + (h.lat - a.lat) * dy) / (dx * dx + dy * dy || 1))); return { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) }; };      // l'endroit de [a, b] le plus proche du point hors ligne
  for (const e of surLigne) for (const n of e.voisins) { const l = pied(e, n), d = ecartMetres(e, l); essayer(e.cout + d, d, l, null, e); }
  const chemin = parcourir(surLigne, (n, c) => { essayer(c, c, n, n); for (const cle of n.voisins.keys()) { const v = noeuds.get(cle); if (!RESEAUX[v.res].actif) continue; const l = pied(n, v), d = ecartMetres(n, l); essayer(c + d, c + d, l, n); } return total; });
  if (!mieux) return null; const x = mieux.fin ? chemin(mieux.fin) : { depart: mieux.depart, via: [] }; x.via.push([mieux.lieu.lat, mieux.lieu.lon]); x.arrivee = {}; return x;
}
// Demi-tour en p : 20 m avant et 20 m après, le tracé est du même côté
function demiTour(avant, p, apres) {
  const recul = l => { let q = p, reste = 20; for (const v of l) { const d = carte.distance([q[0], q[1]], [v[0], v[1]]); if (d >= reste) return [q[0] + (v[0] - q[0]) * reste / d, q[1] + (v[1] - q[1]) * reste / d]; reste -= d; q = v; } return q; }, k = Math.cos(p[0] * Math.PI / 180);
  const a = recul(avant), b = recul(apres), ax = (a[1] - p[1]) * k, ay = a[0] - p[0], bx = (b[1] - p[1]) * k, by = b[0] - p[0], n = Math.hypot(ax, ay) * Math.hypot(bx, by); return n > 0 && (ax * bx + ay * by) / n > .87;
}
const presDuBout = p => endroitsAutour(p[0], p[1], ACCROCHAGE.bout, true).some(e => e.voisins.length === 1 && e.voisins[0].voisins.size === 1) || [...endroitsAutour(p[0], p[1], 3)].some(e => e.voisins.some(n => n.voisins.size === 1 && ecartMetres(n, enLieu(p)) < ACCROCHAGE.bout));

/* Une liaison entre deux points posés. mobileP, mobileQ : le point peut glisser vers la ligne voisine. Rend { p, q, via } ; via est null pour une ligne droite. */
function liaison(p, q, mobileP, mobileQ, strict) {
  const nu = x => [x[0], x[1]], P = mobileP ? endroitsPoses(p) : endroitsFixes(p), Q = mobileQ ? endroitsPoses(q) : endroitsFixes(q), droit = { p, q: nu(q), via: null };
  if (!P.length && !Q.length) return droit;
  if (P.length && Q.length) {
    // Lacets : si le chemin vers l'endroit le plus proche du doigt passe déjà par un autre endroit possible, c'est le même sentier un virage plus tôt. Le doigt décide.
    const max = limiteDetour(p, q), sur = P.length + Q.length > 2 && trajets(P.slice(0, 1), Q.slice(0, 1), max)[0], route = sur ? [enLieu(p), ...sur.via.map(enLieu), sur.arrivee] : [], libre = (e, k) => !k || !route.some((b, i) => i && distanceTroncon(e, route[i - 1], b) < 1);
    const x = trajets(P.filter(libre), Q.filter(libre), max).filter(Boolean).sort((a, b) => a.cout - b.cout)[0]; if (!x) return { ...droit, coupe: true };
    const p2 = x.depart.pas == null ? [x.depart.lat, x.depart.lon] : p, q2 = x.arrivee.pas == null ? [x.arrivee.lat, x.arrivee.lon] : nu(q); return { p: p2, q: q2, via: viaDe(x, p2, q2) };
  }
  const x = P.length ? trajetHorsLigne(endroitsFixes(p), q, strict) : trajetHorsLigne(endroitsFixes(q), p, strict); if (!x) return droit;
  return P.length ? { p, q: nu(q), via: viaDe(x, p, q) } : { p, q: nu(q), via: viaDe(x, q, p).reverse() };
}
/* Le point p, posé juste avant, est au fond d'un petit crochet : le doigt avait débordé après un carrefour. On cherche un meilleur endroit sous le doigt. */
function redresser(o, p, q) {
  const P = endroitsDoigt(p, ACCROCHAGE.crochet, ACCROCHAGE.crochetMax, true), O = endroitsFixes(o), Q = endroitsFixes(q); if (P.length < 2 || !Q.length) return null;
  const aller = O.length ? trajets(O, P, limiteDetour(o, p) + 200) : [], departs = P.map((e, k) => ({ ...e, k, cout: aller[k] ? aller[k].cout : O.length ? Infinity : carte.distance([o[0], o[1]], [e.lat, e.lon]) + e.cout })).filter(e => e.cout < Infinity); if (!departs.length) return null;
  const x = trajets(departs, Q, limiteDetour(p, q) + limiteDetour(o, p)).filter(Boolean).sort((a, b) => a.cout - b.cout)[0]; if (!x) return null;
  const n = [x.depart.lat, x.depart.lon], a = aller[x.depart.k], v1 = a ? viaDe(a, o, n) : null, v2 = viaDe(x, n, q); if (carte.distance(n, [p[0], p[1]]) < 1 || demiTour([...(v1 || []).slice().reverse(), o], n, [...v2, q])) return null; return { p: v1 ? [...n, v1] : n, via: v2 };
}
function relier(pts, ...rangs) {        // recalcule la liaison qui arrive à chacun de ces points
  const l = [...pts], garderDoigt = (de, vers) => { const g = doigtsPoses.get(de); if (g && de !== vers) doigtsPoses.set(vers, g); return vers; }, poser = (i, p, via) => { l[i] = garderDoigt(l[i], via ? [p[0], p[1], via] : [p[0], p[1]]); };
  const tire = rangs.length > 1, bouge = doigtsPoses.get(pts[rangs[0]]), strict = !!bouge?.libre;      // tire : point déplacé ou inséré, ses deux côtés sont recalculés
  for (const i of rangs) {
    if (i >= l.length) continue; if (!i || mode !== "suivre") { poser(i, l[i]); continue; }
    const neuf = i === rangs[0] && !!bouge, premier = i === 1 && !tire && doigtsPoses.has(l[0]) && !presDuBout(l[0]), r = liaison(l[i - 1], l[i], premier, neuf, strict);
    if (r.coupe) dire("Pas de liaison entre ces deux points : ligne droite.");
    if (r.p !== l[i - 1]) poser(i - 1, r.p); poser(i, r.q, r.via);
    if (i < 2 || !r.via || !doigtsPoses.has(l[i - 1]) || tire && i === rangs[0]) continue;
    // Le point d'avant fait-il un crochet ?
    const p = l[i - 1]; if (!demiTour([...(p[2] || []).slice().reverse(), l[i - 2]], p, [...r.via, l[i]]) || presDuBout(p)) continue;
    const m = redresser(l[i - 2], p, l[i]); if (m) { l[i - 1] = garderDoigt(p, m.p); poser(i, l[i], m.via); }
  }
  return l;
}

