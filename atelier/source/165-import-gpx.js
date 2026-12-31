/* ======================================================================
   8b. IMPORT GPX FIDÈLE : la forme, les altitudes, les heures, tous les morceaux
   Une trace garde jusqu'à 10 000 points ; on n'enlève que ceux qui sont à moins de 3 m de la ligne. Pour rester modifiable, elle montre 300 poignées au plus :
   les autres points sont gardés entre deux poignées, comme quand on suit un sentier (« via »).
   Un point venu d'un fichier garde l'altitude du fichier, en secours : [lat, lon, via, altitude], et [lat, lon, altitude] dans via.
   ====================================================================== */
const IMPORT = { points: 10000, finesse: 3, poignees: 300,
  trou: 100,         // mètres : deux segments plus proches que ça se suivent, c'est la même trace
  trouSortie: 1000, trouHeures: 12 };      // avec des heures qui se suivent : le GPS a perdu le signal, ou a été mis en pause. Même sortie jusqu'à 1 km et 12 h
/* Rangs des points à garder pour que la ligne reste la même (méthode de Douglas-Peucker) : on relie deux points gardés, on cherche celui qui s'écarte le plus de ce trait,
   et on le garde s'il est à plus de « finesse » mètres. Un point retiré est donc toujours à moins de cette distance de la ligne. imposes : rangs gardés dans tous les cas. */
function rangsUtiles(pts, max, finesse, imposes = []) {
  const n = pts.length - 1; if (n < 2) return pts.map((_, i) => i); const k = 111320 * Math.cos(pts[0][0] * Math.PI / 180), X = pts.map(p => (p[1] - pts[0][1]) * k), Y = pts.map(p => (p[0] - pts[0][0]) * 111200), bornes = [...new Set([0, ...imposes, n])].sort((a, b) => a - b);
  for (let tol = finesse; ; tol *= 1.4) {               // trop de points : on recommence en étant un peu moins fin
    const garde = new Set(bornes), pile = bornes.slice(1).map((b, i) => [bornes[i], b]);
    while (pile.length) {
      const [a, b] = pile.pop(), dx = X[b] - X[a], dy = Y[b] - Y[a], c = dx * dx + dy * dy || 1; let pire = tol * tol, m = 0;
      for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((X[i] - X[a]) * dx + (Y[i] - Y[a]) * dy) / c)), u = X[i] - X[a] - t * dx, v = Y[i] - Y[a] - t * dy, d = u * u + v * v; if (d > pire) { pire = d; m = i; } }
      if (m) { garde.add(m); pile.push([a, m], [m, b]); }
    }
    if (garde.size <= max || garde.size === bornes.length) return [...garde].sort((a, b) => a - b);
  }
}
/* Sortie avec heures, enregistrée par le téléphone ({ lat, lon, z, t }) ou lue dans un GPX ([lat, lon, altitude, heure]). Au-delà de 800 points, on garde : la forme,
   un point toutes les 20 s (c'est ce que lit le bilan de la fiche, voir 145), et les deux bouts de chaque silence du GPS. Les arrêts gardent donc leur durée. */
function allegerSortie(l) {
  if (l.length <= 800) return l; const heure = p => p.t ?? p[3], n = l.length - 1, pas = Math.max(20000, (heure(l[n]) - heure(l[0])) / (IMPORT.points / 4)), imposes = []; let der = -Infinity;
  l.forEach((p, i) => { if (heure(p) - der >= pas || i < n && heure(l[i + 1]) - heure(p) > pas) { imposes.push(i); der = heure(p); } });
  return rangsUtiles(l.map(p => p.lat == null ? p : [p.lat, p.lon]), IMPORT.points, IMPORT.finesse, imposes).map(i => l[i]);
}
const tirables = new WeakMap();                         // trace de plus de 300 points -> la même, avec 300 poignées au plus
function grouperPoints(pts) {
  const garde = rangsUtiles(pts, IMPORT.poignees, IMPORT.finesse), sortie = []; let avant = -1;
  for (const i of garde) { const via = []; for (let k = avant + 1; k <= i; k++) { if (avant >= 0 && pts[k][2]) via.push(...pts[k][2]); if (k < i) via.push(pts[k][3] == null ? [pts[k][0], pts[k][1]] : [pts[k][0], pts[k][1], pts[k][3]]); } sortie.push(avecAltitude(pts[i], via.length ? via : null)); avant = i; }
  return sortie;
}
// Les points qu'on peut tirer du doigt. Une trace longue n'est regroupée pour de bon que si tu la modifies : sans modification, elle garde ses heures.
function pointsTirables() { if (points.length <= IMPORT.poignees) return points; let l = tirables.get(points); if (!l) tirables.set(points, l = grouperPoints(points)); return l; }
function avecAltitude(p, via) { const q = via ? [p[0], p[1], via] : [p[0], p[1]]; if (p[3] != null) { q[2] ??= null; q[3] = p[3]; } return q; }

/* ----- Altitudes : le terrain d'abord, le fichier en secours ----- */
const altitudeFichier = (a, b, part) => a[2] != null && b[2] != null ? { f: a[2] + (b[2] - a[2]) * part } : null;      // entre deux points du fichier
/* Service d'altitude : 100 points par demande. Une trace de 10 000 points en ferait 100 : on demande 2 000 points bien répartis, les autres sont calculés entre deux voisins. */
async function chercherAltitudesReparties(ech, reste, perime) {
  let demandes = reste;
  if (reste.length > 2000 && ech[0].d === 0) { const pas = Math.max(PAS_PROFIL, ech[ech.length - 1].d / 1900), dedans = new Set(reste); let der = -Infinity; demandes = ech.filter((p, i) => { if (!dedans.has(p) || p.d - der < pas && i < ech.length - 1) return false; der = p.d; return true; }); }
  try { await chercherAltitudes(demandes, perime); } catch (e) { if (!reste.every(p => p.f != null || altitudesConnues.get(cleAlt(p)) != null)) throw e; return; }      // service muet ou pas de réseau : le fichier suffit-il ?
  if (demandes === reste || perime()) return; const su = p => altitudesFinesConnues.get(cleAlt(p)) ?? altitudesReserveConnues.get(cleAlt(p)) ?? altitudesConnues.get(cleAlt(p)); let avant = null, trou = [];
  for (const p of ech) { const z = su(p); if (z == null) { trou.push(p); continue; } if (avant) for (const q of trou) q.entre = avant.z + (z - avant.z) * (q.d - avant.d) / Math.max(.01, p.d - avant.d); avant = { d: p.d, z }; trou = []; }
}
function altitudeDeSecours(p) { const z = p.entre ?? null; if (z != null) return z; if (p.f == null) return null; p.duFichier = true; return p.f; }
function sourceAvecFichier(ech, source) { const n = ech.filter(p => p.duFichier).length; return !n ? source : n > .995 * ech.length ? "Altitudes du fichier GPX : celles du terrain ne répondent pas" : source + ", altitudes du fichier GPX sur " + Math.max(1, Math.round(100 * n / ech.length)) + " %"; }

/* ----- Export de la trace ouverte : une sortie enregistrée part avec ses vrais points et leurs heures ----- */
function pointsAExporter() {
  const q = sortieDe(ouverte); if (q) return profil.length && vraisPoints(profil, q) || q.map(p => ({ lat: p[0], lon: p[1], z: vraiZ(p[2]), t: p[3] }));
  return profil.length ? profil : geometrie(points).map(p => ({ lat: p[0], lon: p[1], z: p[2] ?? null }));
}
/* ----- Dessin : une seule ligne par couleur, au lieu d'une par petit morceau (des centaines sur une longue trace) ----- */
function parCouleur(morceaux) { const l = new Map(); for (const m of morceaux) { if (!l.has(m.c)) l.set(m.c, { c: m.c, morceaux: [] }); l.get(m.c).morceaux.push(m.pts); } return [...l.values()]; }

/* ----- Lecture du fichier ----- */
function lirePointsGPX(bloc, balise) {
  const l = [];
  for (const n of bloc.getElementsByTagNameNS("*", balise)) {
    const lat = Math.round(parseFloat(n.getAttribute("lat")) * 1e6) / 1e6, lon = Math.round(parseFloat(n.getAttribute("lon")) * 1e6) / 1e6; if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    let z = null, t = null; for (const c of n.children) if (c.localName === "ele") z = parseFloat(c.textContent); else if (c.localName === "time") t = Date.parse(c.textContent);
    l.push({ n, lat, lon, z: Number.isFinite(z) ? Math.round(z * 10) / 10 : null, t: Number.isFinite(t) ? t : null });
  }
  return l;
}
/* Les segments d'une trace. Ceux qui se suivent sont mis bout à bout ; les autres deviennent des traces à part, pour ne pas inventer un trait entre deux endroits éloignés. */
function morceauxGPX(bloc, balise) {
  const segs = balise === "trkpt" ? [...bloc.getElementsByTagNameNS("*", "trkseg")] : [bloc], sortie = [];
  for (const s of segs) {
    const l = lirePointsGPX(s, balise); if (!l.length) continue; const avant = sortie[sortie.length - 1], a = avant?.[avant.length - 1], b = l[0], d = a ? ecartMetres(a, b) : Infinity, h = a?.t != null && b.t != null ? (b.t - a.t) / 3600000 : null;
    if (h == null ? d <= IMPORT.trou : h >= 0 && h < IMPORT.trouHeures && d <= IMPORT.trouSortie) avant.push(...l); else sortie.push(l);
  }
  return sortie;
}
// Un itinéraire (rte) qui double une trace (trk) du même fichier : tous ses points sont sur elle, à 30 m près
function dejaDans(l, traces) {
  const plan = p => carte.project([p.lat, p.lon], 18), max = 30 / (0.597 * Math.cos(l[0].lat * Math.PI / 180));
  return traces.some(t => { const g = t.map(plan); return l.every(p => { const q = plan(p); for (let i = 1; i < g.length; i++) if (L.LineUtil.pointToSegmentDistance(q, g[i - 1], g[i]) <= max) return true; return false; }); });
}
function traceDuFichier(nom, l) {
  const t = creerTrace(nom, []), sansHeure = l.filter(p => p.t == null).length;
  if (sansHeure <= .02 * l.length) poserHeures(t, { getElementsByTagNameNS: () => l.map(p => p.n) }, "trkpt");      // avec des heures : sortie enregistrée (voir 145). S'il en manque trop, la forme passe avant
  if (t.sortie) { t.sortie = t.sortie.map(p => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6, p[2], p[3]]); t.points = t.sortie.map(p => avecAltitude([p[0], p[1], null, vraiZ(p[2])])); return t; }
  const pts = l.map(p => avecAltitude([p.lat, p.lon, null, p.z])); let garde = rangsUtiles(pts, IMPORT.points, IMPORT.finesse).map(i => pts[i]); t.points = garde.length > IMPORT.poignees ? grouperPoints(garde) : garde; return t;
}
const vraiNom = n => n && !/^(trace|track|trk|tracé|activité|activity|route|unnamed|untitled|sans nom)?[ _-]*\d*$/i.test(n) ? n : "";      // « Track 1 » ne dit rien : le nom du fichier vaut mieux
// Rien si le fichier se lit ; sinon la raison, en mots simples
function pourquoiIllisible(texte, doc) {
  if (texte == null) return "le téléphone n'arrive pas à l'ouvrir."; if (!texte.trim()) return "le fichier est vide.";
  if (/^PK/.test(texte)) return "c'est un fichier compressé (ZIP ou KMZ). Décompresse-le d'abord."; if (texte.slice(8, 12) === ".FIT") return "c'est un fichier FIT de montre. Exporte-le en GPX.";
  if (doc.getElementsByTagName("parsererror").length) return /<gpx[\s>]/i.test(texte) ? "le fichier est abîmé ou coupé avant la fin. Télécharge-le à nouveau." : "ce n'est pas un fichier GPX.";
  const r = doc.documentElement.localName; return r === "gpx" ? "" : r === "kml" ? "c'est un fichier KML. Exporte-le en GPX." : r === "TrainingCenterDatabase" ? "c'est un fichier TCX. Exporte-le en GPX." : "ce n'est pas un fichier GPX.";
}
async function importerGPX(fichiers) {                  // chaque élément a un nom et un texte, comme un fichier
  const faites = [], refus = []; let reperes = 0, isoles = 0, sansHeures = 0;
  for (const f of fichiers) {
    const texte = await f.text().catch(() => null), doc = new DOMParser().parseFromString(texte || "", "text/xml"), souci = pourquoiIllisible(texte, doc); if (souci) { refus.push("« " + couperMilieu(f.name, 30) + " » : " + souci); continue; }
    const base = f.name.replace(/\.gpx$/i, ""), nomDe = x => [...(x?.children || [])].find(c => c.localName === "name")?.textContent.trim(), lues = [], lignes = [];
    reperes += doc.getElementsByTagNameNS("*", "wpt").length;
    for (const [balise, point] of [["trk", "trkpt"], ["rte", "rtept"]]) for (const bloc of doc.getElementsByTagNameNS("*", balise)) {
      const c = bloc.getElementsByTagNameNS(ESPACE_GPX, "couleur")[0]?.textContent, tous = morceauxGPX(bloc, point), l = tous.filter(m => m.length > 1); isoles += tous.length - l.length;
      l.forEach((m, i) => { if (balise === "rte" && dejaDans(m, lignes)) return; if (balise === "trk") lignes.push(m); lues.push({ m, titre: nomDe(bloc), suite: l.length > 1 ? " (" + (i + 1) + "/" + l.length + ")" : "", couleur: /^#[0-9a-f]{6}$/i.test(c || "") ? c : null }); });
    }
    if (!lues.length) refus.push("« " + couperMilieu(f.name, 30) + " » : " + (doc.getElementsByTagNameNS("*", "wpt").length ? "ce fichier n'a que des repères, aucune trace." : "aucune trace dedans."));
    const dossier = lues.length > 1 ? creerDossier(nomDe(doc.getElementsByTagNameNS("*", "metadata")[0]) || base).id : null;      // un fichier de plusieurs traces devient un dossier
    for (const x of lues) { const t = traceDuFichier(couperMilieu(vraiNom(x.titre) || lues.length === 1 && vraiNom(nomDe(doc.getElementsByTagNameNS("*", "metadata")[0])) || lues.length > 1 && x.titre || base, 72) + x.suite, x.m); if (!t.sortie && x.m.some(p => p.t != null)) sansHeures++; if (x.couleur) t.couleur = x.couleur; if (dossier) t.dossier = dossier; faites.push(t); }
  }
  const n = faites.length; if (!n) { dire(refus.join(" ") || "Aucune trace trouvée."); return false; }
  ouvrirTrace(faites[n - 1]); if (n > 1) cadrer(traces.filter(t => t.visible));
  if (!memoire.ecrire("traces", traces)) { dire("Mémoire pleine : cette trace s'affiche, mais elle ne sera pas gardée. Supprime ou exporte d'abord d'autres traces."); return true; }
  const h = faites.filter(t => t.sortie).length; dire((n > 1 ? n + " traces importées" + (h ? ", dont " + h + " avec les heures" : "") : "Trace importée" + (h ? " avec ses heures" : "")) + "." + (reperes ? reperes > 1 ? " Les " + reperes + " repères du fichier ne sont pas repris." : " Le repère du fichier n'est pas repris." : "") + (isoles ? " " + isoles + (isoles > 1 ? " points isolés laissés." : " point isolé laissé.") : "") + (sansHeures ? " Heures du fichier incomplètes ou calculées : non gardées." : "") + (refus.length ? " Pas importé : " + refus.join(" ") : "")); return true;
}
