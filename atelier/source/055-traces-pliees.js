/* ======================================================================
   2b. GROSSES TRACES : écriture courte dans la mémoire du téléphone
   La mémoire des traces est limitée à 5 millions de lettres. Une trace de 10 000 points en prend 900 000 écrite en clair, 100 000 environ « pliée ».
   Pliée : on note l'écart avec le point précédent au lieu du point entier. Position au décimètre, altitude au décimètre, heure à la seconde (ou au millième si le fichier l'a).
   Seules les traces de plus de 300 points sont pliées. Les autres, et toutes les anciennes, gardent leur format et sont toujours relues.
   Dans l'appli, une trace est toujours dépliée : le pliage n'existe que dans memoire.lire, memoire.ecrire et les copies de sécurité.
   ====================================================================== */
const PLI_MIN = 300, PLI_LETTRES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_", PLI_VIDE = -99999;      // PLI_VIDE : altitude inconnue
const PLI_RANGS = []; [...PLI_LETTRES].forEach((c, i) => { PLI_RANGS[c.charCodeAt(0)] = i; });      // lettre -> valeur
let pliageRetenu = false;                               // vrai à la première ouverture d'une nouvelle version, jusqu'à ce que la copie de sécurité soit rangée (voir 130 et 370)
const plisFaits = new WeakMap();                        // liste de points -> sa version pliée : une trace qui n'a pas changé n'est pas repliée à chaque enregistrement
function plierNombres(l) {                              // chaque lettre porte 5 bits de l'écart ; les 32 dernières lettres veulent dire « la suite au caractère suivant »
  let s = "", avant = 0;
  for (const v of l) { const e = v - avant; let u = e < 0 ? -2 * e - 1 : 2 * e; avant = v; while (u >= 32) { s += PLI_LETTRES[32 + u % 32]; u = Math.floor(u / 32); } s += PLI_LETTRES[u]; }
  return s;
}
function deplierNombres(s) {
  const l = []; let v = 0, u = 0, poids = 1;
  for (let i = 0; i < s.length; i++) { const k = PLI_RANGS[s.charCodeAt(i)]; u += k % 32 * poids; if (k >= 32) { poids *= 32; continue; } v += u % 2 ? -(u + 1) / 2 : u / 2; l.push(v); u = 0; poids = 1; }
  return l;
}
function plierListe(points) {                           // points de la trace, avec les points suivis entre deux (« via »)
  let q = plisFaits.get(points); if (q) return q; const tous = points.flatMap(p => [...(p[2] || []).map(v => [v[0], v[1], v[2]]), [p[0], p[1], p[3]]]), vias = points.map(p => p[2] ? p[2].length + 1 : 0);
  q = { la: plierNombres(tous.map(p => Math.round(p[0] * 1e6))), lo: plierNombres(tous.map(p => Math.round(p[1] * 1e6))) };
  if (tous.some(p => p[2] != null)) q.al = plierNombres(tous.map(p => p[2] == null ? PLI_VIDE : Math.round(p[2] * 10))); if (vias.some(n => n)) q.via = plierNombres(vias);
  plisFaits.set(points, q); return q;
}
function plierSortie(s, points) {                       // points d'une sortie enregistrée : [lat, lon, altitude, heure]
  let q = plisFaits.get(s); if (q && q.pour === points) return q.pli; const meme = s.length === points.length && s.every((p, i) => p[0] === points[i][0] && p[1] === points[i][1] && !points[i][2]), u = s.every(p => p[3] % 1000 === 0) ? 1000 : 1;
  const pli = { u, h: plierNombres(s.map(p => Math.round(p[3] / u))), z: plierNombres(s.map(p => Number.isFinite(p[2]) ? Math.round(p[2] * 10) : PLI_VIDE)) };
  if (!meme) { pli.la = plierNombres(s.map(p => Math.round(p[0] * 1e6))); pli.lo = plierNombres(s.map(p => Math.round(p[1] * 1e6))); }      // d'habitude les points sont ceux de la trace : on ne les note pas deux fois
  plisFaits.set(s, { pour: points, pli }); return pli;
}
const nombreDePoints = t => (t.points || []).reduce((n, p) => n + 1 + (p[2]?.length || 0), 0);
function plierTrace(t) {
  if (!t || !Array.isArray(t.points) || nombreDePoints(t) <= PLI_MIN && !(t.sortie?.length > PLI_MIN)) return t;
  const { points, sortie, ...reste } = t; reste.points = []; reste.plis = plierListe(points);      // points vide : une version 1.6 rouverte par erreur voit une trace vide au lieu de planter, et ne perd rien
  if (sortie) reste.plisSortie = plierSortie(sortie, points); return reste;
}
function deplierTrace(t) {
  if (!t?.plis) return t; const { plis: q, plisSortie: s, ...reste } = t; if (t.points?.length) return reste;      // redessinée entre-temps par une version 1.6
  const la = deplierNombres(q.la), lo = deplierNombres(q.lo), al = q.al && deplierNombres(q.al), via = q.via && deplierNombres(q.via), points = []; let k = 0;
  const haut = i => al && al[i] !== PLI_VIDE ? al[i] / 10 : null, un = () => { const z = haut(k), p = [la[k] / 1e6, lo[k] / 1e6]; if (z != null) p.push(z); k++; return p; };
  while (k < la.length) { const n = via ? via[points.length] : 0, v = n ? Array.from({ length: n - 1 }, un) : null, p = un(), z = p[2]; points.push(z == null ? v ? [p[0], p[1], v] : [p[0], p[1]] : [p[0], p[1], v, z]); }
  reste.points = points; if (s) { const h = deplierNombres(s.h), z = deplierNombres(s.z), a = s.la ? deplierNombres(s.la) : la, b = s.lo ? deplierNombres(s.lo) : lo; reste.sortie = h.map((x, i) => [a[i] / 1e6, b[i] / 1e6, z[i] === PLI_VIDE ? null : z[i] / 10, x * s.u]); }
  return reste;
}
const plierTraces = l => Array.isArray(l) ? l.map(plierTrace) : l, deplierTraces = l => Array.isArray(l) ? l.map(deplierTrace) : l;

