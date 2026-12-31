/* ======================================================================
   9b. INVERSER, COUPER, COLLER une trace
   Règle : rien n'est jamais perdu. Inverser une trace préparée la change sur place (deux inversions = la trace de départ).
   Couper, coller, ou inverser une sortie enregistrée crée de nouvelles traces ; celles de départ restent dans Mes traces, masquées.
   Après chaque geste, un petit volet en bas propose « Annuler ».
   ====================================================================== */
INFOS.outilsTrace = ["Inverser, couper, coller", "Inverser : le départ devient l'arrivée. Couper : touche la trace, elle devient deux traces. Coller : ajoute une autre trace à un bout de celle-ci. Les traces de départ restent dans Mes traces, masquées. Une sortie enregistrée garde ses vraies heures ; sa copie inversée n'en a pas, puisque tu ne l'as pas faite dans ce sens."];
const COULEUR_DEBUT = "#0a3fd0", COULEUR_FIN = "#e07000", ECART_COLLAGE = 50;      // au-delà de 50 m entre deux bouts, on prévient du trait droit
let outilTrace = null;                                  // { genre: "couper", "coller" ou "fait", trace, points, dessiner, defaire }
const voletTrace = el("div"); voletTrace.id = "voletTrace"; voletTrace.hidden = true; voletTrace.setAttribute("role", "group"); voletTrace.setAttribute("aria-label", "Inverser, couper, coller"); $("zoneCarte").append(voletTrace);
carte.createPane("outilsTrace").style.zIndex = 620;     // au-dessus des traces, sous les bulles
const apercuTrace = L.layerGroup().addTo(carte);

/* ----- Petits calculs ----- */
const enKm = m => m < 950 ? Math.round(m) + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km";
const longueurDe = g => g.slice(1).reduce((s, p, i) => s + carte.distance(g[i], p), 0);
const nomAvecSuite = (nom, suite) => nomLibre(couperMilieu(nom || "Sans nom", 76 - suite.length) + suite);      // un nom fait 80 lettres au plus
const nomLibre = nom => { let k = nom, n = 2; while (traces.some(t => t.nom === k)) k = nom + " " + n++; return k; };      // jamais deux traces du même nom
// Trace collée : « X (1) » et « X (2) » donnent « X (collée) » ; sinon les deux noms
function nomColle(a, b) { const nu = t => (t.nom || "Sans nom").replace(/(?: \((?:\d+|début|fin|collée|inversée|copie)\)(?: \d+)?)+$/, ""), x = nu(a), y = nu(b); return x === y ? nomAvecSuite(x, " (collée)") : nomLibre(couperMilieu(x, 36) + " + " + couperMilieu(y, 36)); }

/* Profils déjà calculés. Inverser, couper ou coller ne change pas le terrain : on réutilise les altitudes au lieu de les redemander.
   La clé est la liste de points elle-même : dès qu'un point change, l'appli refait le calcul habituel. */
const profilsRepris = new WeakMap();                    // points -> { profil, source } ou { attente } pendant un collage
const profilConnu = t => t === ouverte && profil.length ? profil : profilsRepris.get(t.points)?.profil || null;
function retenirProfil(pts, pr, source) { if (pr?.length > 1 && pr.every(p => p.z != null)) profilsRepris.set(pts, { profil: pr, source: source || sourceAvecFichier(pr, sourceDesAltitudes(pr)) }); }
function profilRepris(n) {                              // appelée à chaque changement de la trace ouverte, juste avant de demander les altitudes
  if (outilTrace && (enDessin || ouverte !== outilTrace.trace || points !== outilTrace.points)) fermerOutilTrace();      // la trace a changé : le volet ne la concerne plus
  const su = profilsRepris.get(points); if (!su) return false;
  if (su.profil) { profil = su.profil; sourceAltitudes = su.source; afficher(); return true; }
  $("lecture").textContent = "Calcul des altitudes…"; su.attente.then(() => { if (n === numeroCalcul) programmerCalcul(); }); return true;
}
// D'où viennent les altitudes affichées (la phrase sous le titre du profil)
function sourceDesAltitudes(pr) {
  const ech = pr.filter(p => !p.coupe), secours = ech.filter(p => altitudesFinesConnues.get(cleAlt(p)) == null && (altitudesReserveConnues.get(cleAlt(p)) == null || horsLidar.has(cleAlt(p)))).length, part = secours ? Math.min(99, Math.floor(100 * (ech.length - secours) / ech.length)) : 100;
  return (part === 100 ? "LiDAR HD sur 100 % du tracé" : part ? "LiDAR HD sur " + part + " % du tracé, RGE ALTI ou relief mondial ailleurs" : "Sans LiDAR HD : RGE ALTI ou relief mondial") + (ech.some(p => altitudesFinesConnues.get(cleAlt(p)) == null && altitudesReserveConnues.has(cleAlt(p))) ? " (relief téléchargé)" : "");
}
const profilInverse = pr => { const total = pr[pr.length - 1].d; return pr.map(({ t, ...p }) => ({ ...p, d: total - p.d })).reverse(); };
function profilCoupe(pr, g, c) {                        // les deux morceaux du profil ; c = l'endroit de la coupe
  const rang = []; for (let i = 0; i < pr.length && rang.length < g.length; i++) { const s = g[rang.length]; if (Math.abs(pr[i].lat - s[0]) < 1e-9 && Math.abs(pr[i].lon - s[1]) < 1e-9) rang.push(i); }
  if (rang.length < g.length) return null;              // ce profil n'est pas celui de cette ligne : l'appli recalculera
  const decaler = (l, d0) => l.map(p => ({ ...p, d: p.d - d0 }));
  if (c.exact) { const i = rang[c.m]; return [pr.slice(0, i + 1), decaler(pr.slice(i), pr[i].d)]; }
  const i = pr.findIndex((p, k) => k > rang[c.m - 1] && (p.d >= c.d || k === rang[c.m])), a = pr[i - 1], b = pr[i], part = Math.min(1, Math.max(0, (c.d - a.d) / Math.max(.01, b.d - a.d)));
  const ici = { lat: c.pos[0], lon: c.pos[1], d: c.d, z: a.z + (b.z - a.z) * part, coupe: true, ...(a.duFichier && b.duFichier ? { duFichier: true } : {}) };      // entre deux altitudes connues, à 25 m d'écart au plus
  return [[...pr.slice(0, i), ici], decaler([ici, ...pr.slice(i)], c.d)];
}

/* ----- Volet du bas et dessin provisoire ----- */
function ouvrirVolet(outil, ...contenu) {
  outilTrace = outil; voletTrace.replaceChildren(...contenu.filter(Boolean)); voletTrace.hidden = false; voletTrace.classList.toggle("fait", outil.genre === "fait");
  document.body.classList.toggle("outilTrace", outil.genre !== "fait"); apercuTrace.clearLayers(); outil.dessiner?.();
}
function fermerOutilTrace() { outilTrace = null; voletTrace.hidden = true; document.body.classList.remove("outilTrace"); apercuTrace.clearLayers(); }
const rangBoutons = (...l) => { const d = el("div", null, "rang"); d.append(...l.filter(Boolean)); return d; };
const boutonFort = (texte, faire) => { const b = bouton(texte, faire); b.className = "fort"; return b; };
function titreVolet(texte) { const b = el("b", texte, "titreVolet"); b.append(boutonInfo("outilsTrace")); return b; }
function ligneApercu(g, couleur, tirets) {
  if (g.length < 2) return; const base = { pane: "outilsTrace", interactive: false };
  L.polyline(g, { ...base, color: "#fff", weight: 9 }).addTo(apercuTrace); L.polyline(g, { ...base, color: couleur, weight: 5, dashArray: tirets ? "4 9" : null }).addTo(apercuTrace);
}
function repereApercu(p, classe) { L.marker([p[0], p[1]], { pane: "outilsTrace", interactive: false, keyboard: false, zIndexOffset: 9000, icon: pastille("pt" + classe, 18) }).addTo(apercuTrace); }
function sensApercu(g) {                                // flèches dans le sens de la marche, départ vert, arrivée rouge
  const P = g.map(p => carte.project([p[0], p[1]], carte.getZoom())), total = P.slice(1).reduce((s, p, i) => s + p.distanceTo(P[i]), 0), n = Math.max(1, Math.min(12, Math.floor(total / 70)));
  for (let i = 1, fait = 0, k = 0; i < P.length && k < n; i++) {
    const l = P[i].distanceTo(P[i - 1]);
    for (; k < n && (k + .5) * total / n <= fait + l; k++) {
      const part = l ? ((k + .5) * total / n - fait) / l : 0, q = carte.unproject(P[i - 1].add(P[i].subtract(P[i - 1]).multiplyBy(part)), carte.getZoom()), angle = Math.atan2(P[i].y - P[i - 1].y, P[i].x - P[i - 1].x) * 180 / Math.PI;
      L.marker(q, { pane: "outilsTrace", interactive: false, keyboard: false, zIndexOffset: 5000, icon: L.divIcon({ className: "", iconSize: [20, 20], html: `<svg class="flecheSens" viewBox="0 0 20 20" width="20" height="20" style="transform:rotate(${angle.toFixed(0)}deg)"><path d="M5 3 17 10 5 17z" fill="#fff" stroke="#14202e" stroke-width="2" stroke-linejoin="round"/></svg>` }) }).addTo(apercuTrace);
    }
    fait += l;
  }
  repereApercu(g[0], " debut"); repereApercu(g[g.length - 1], " fin");
}
function cadrerOutil(g) {                               // toute la ligne, dans la partie de la carte que le volet laisse libre
  const h = carte.getContainer().getBoundingClientRect().bottom - voletTrace.getBoundingClientRect().top;
  carte.fitBounds(L.latLngBounds(g), { paddingTopLeft: [40, 50], paddingBottomRight: [50, Math.max(30, Math.min(h, carte.getSize().y - 180) + 25)], maxZoom: 16, animate: false });
}
carte.on("zoomend", () => { if (outilTrace?.dessiner) { apercuTrace.clearLayers(); outilTrace.dessiner(); } });      // les flèches gardent leur écartement à l'écran
// Pendant « Couper » ou « Coller », un appui sur la carte ne doit ouvrir ni bulle ni météo : on l'intercepte avant elle
boiteCarte.addEventListener("click", e => {
  if (!outilTrace || outilTrace.genre === "fait" || e.target.closest(".leaflet-control")) return; e.stopImmediatePropagation();
  if (outilTrace.genre === "couper" && !carte.dragging.moved()) toucherCoupe(carte.mouseEventToLatLng(e));
}, true);
addEventListener("keydown", e => { if (outilTrace?.defaire && (e.ctrlKey || e.metaKey) && e.key === "z" && e.target.tagName !== "INPUT") { e.preventDefault(); e.stopImmediatePropagation(); outilTrace.defaire(); } }, true);

/* ----- Ce qui est commun aux trois gestes ----- */
function commencerOutil(t) {                            // rend la trace seule à l'écran de travail ; faux si elle est vide
  if (t.points.length < 2) { dire("Dessine d'abord la trace."); return false; }
  if (cadrage) { dire("Termine d'abord la zone hors ligne."); return false; } aPlat(); if (choixPoint) { choixPoint = null; cacherBarre(); } finFicheCarte(); quitterCarteSorties();      // la barre des sorties céderait mal la place au volet
  if (outilTrace) fermerOutilTrace(); if (enDessin) basculerDessin(false); if (t !== ouverte) activerTrace(t); carte.closePopup(); reglage = null; fermerFeuille(); listerTraces(); return true;
}
/* Range les nouvelles traces et masque celles de départ. neuves = [{ nom, points, sortie, enregistree, profil }] ; attente = altitudes encore à compléter. */
function remplacerTraces(origines, neuves, texte, attente) {
  const depart = ouverte, passe = historique, liste = traces, source = origines[0], vues = origines.map(o => o.visible), profils = neuves.map(n => n.profil), creees = [];
  for (const n of [...neuves].reverse()) {              // la dernière d'abord : la première se retrouve en haut de la liste
    const t = creerTrace(n.nom, n.points); t.sport = sportDe(source); t.enregistree = n.enregistree; if (n.sortie) t.sortie = n.sortie; if (source.dossier) t.dossier = source.dossier; if (n === neuves[0]) t.couleur = source.couleur; creees.unshift(t);
  }
  for (const o of origines) o.visible = false;
  if (!memoire.ecrire("traces", traces)) {              // mémoire pleine : on ne garde pas un résultat qui disparaîtrait à la fermeture
    const pleine = traces; traces = liste.filter(t => !creees.includes(t)); origines.forEach((o, i) => { o.visible = vues[i]; });
    if (memoire.ecrire("traces", traces)) { activerTrace(depart); return dire("Mémoire pleine : rien n'a été changé. Supprime ou exporte d'abord des traces."); }
    traces = pleine; for (const o of origines) o.visible = false;      // mémoire bloquée depuis le début : l'appli travaille sans elle
  }
  creees.forEach((t, i) => retenirProfil(t.points, profils[i])); if (attente) profilsRepris.set(creees[0].points, { attente });
  activerTrace(creees[0]);
  creees.slice(1).forEach(t => { const pr = profilsRepris.get(t.points)?.profil; if (pr) t.stats = { d: longueurDe(geometrie(t.points)), plus: denivele(t.sortie && vraisPoints(pr, t.sortie) || pr).plus, heures: calculer(pr).heures }; });
  garderTraces(); listerTraces();
  const forme = creees.map(t => t.points);
  annoncerGeste(texte, () => {                          // Annuler : les nouvelles s'en vont (sauf si tu les as modifiées depuis), les anciennes reviennent
    traces = traces.filter(t => !creees.includes(t) || t.points !== forme[creees.indexOf(t)]);
    origines.forEach((o, i) => { if (!traces.includes(o)) traces.unshift(o); o.visible = vues[i]; });
    activerTrace(traces.includes(depart) ? depart : source); historique = passe; $("bAnnuler").disabled = !historique.length; fermerOutilTrace(); cadrer(origines); dire("Annulé.");
  }, creees.map(t => geometrie(t.points)));
}
function annoncerGeste(texte, defaire, lignes) {        // le petit volet « c'est fait », avec Annuler
  ouvrirVolet({ genre: "fait", trace: ouverte, points, defaire, dessiner: () => lignes.forEach(sensApercu) }, el("p", texte), rangBoutons(bouton("Annuler", defaire), boutonFort("OK", fermerOutilTrace)));
  cadrerOutil(lignes.flat());
}

/* ----- Inverser ----- */
function inverserTrace(t) {
  const dessinait = enDessin && t === ouverte; if (!dessinait && !commencerOutil(t)) return; if (points.length < 2) return;
  const pr = profilConnu(t), envers = inverse(points), source = sourceAltitudes; if (pr) retenirProfil(points, pr, source);
  if (enregistree(t)) {                                 // les heures sont celles d'une vraie sortie : on n'y touche pas, et on n'en invente pas à l'envers
    return remplacerTraces([t], [{ nom: nomAvecSuite(t.nom, " (inversée)"), points: envers, enregistree: false, profil: pr && profilInverse(pr) }],
      (t.sortie ? "Copie inversée, sans heures : tu n'as pas fait ce parcours dans ce sens. Le temps est estimé. " : "Copie inversée. ") + "Ta sortie reste intacte dans Mes traces, masquée.");
  }
  if (pr) retenirProfil(envers, profilInverse(pr), source); modifier(envers);
  if (dessinait) return dire("Sens inversé.");          // pendant le tracé, le bouton « Annuler » est déjà à l'écran
  annoncerGeste("Sens inversé : départ en vert, arrivée en rouge.", () => { if (points === envers) annuler(); fermerOutilTrace(); dire("Annulé."); }, [geometrie(envers)]);
}

/* ----- Couper ----- */
/* Endroits de la trace sous le doigt. Un aller-retour passe deux fois au même endroit : chaque passage est proposé.
   m = numéro du sommet de la ligne ; exact = on coupe sur ce sommet, sinon juste avant lui. */
function passagesSous(pts, pos, heures) {
  const z = carte.getZoom(), doigt = carte.project(pos, z), g = geometrie(pts), P = g.map(p => carte.project([p[0], p[1]], z)), cumul = [0], ecarts = [Infinity]; let mieux = Infinity;
  for (let m = 1; m < g.length; m++) { cumul.push(cumul[m - 1] + carte.distance(g[m - 1], g[m])); ecarts.push(doigt.distanceTo(L.LineUtil.closestPointOnSegment(doigt, P[m - 1], P[m]))); mieux = Math.min(mieux, ecarts[m]); }
  if (mieux > 45) return { trop: "Touche plus près de la trace." };
  const total = cumul[g.length - 1], retenus = [];
  for (let m = 1; m < g.length; m++) {
    if (ecarts[m] > mieux + 12) continue; let k = m; for (; m < g.length && ecarts[m] <= mieux + 12; m++) if (ecarts[m] < ecarts[k]) k = m;      // un passage = une suite de morceaux sous le doigt
    const pres = doigt.distanceTo(P[k - 1]) < doigt.distanceTo(P[k]) ? k - 1 : k, q = L.LineUtil.closestPointOnSegment(doigt, P[k - 1], P[k]); let c;
    if (heures || doigt.distanceTo(P[pres]) <= 10) c = { m: pres, exact: true, pos: g[pres], d: cumul[pres] };      // sortie enregistrée : sur un vrai point, pour garder une vraie heure
    else { const l = P[k].distanceTo(P[k - 1]), part = l ? q.distanceTo(P[k - 1]) / l : 0; c = { m: k, exact: false, pos: [0, 1].map(j => +(g[k - 1][j] + (g[k][j] - g[k - 1][j]) * part).toFixed(7)), d: cumul[k - 1] + (cumul[k] - cumul[k - 1]) * part }; }
    c.ecart = ecarts[k]; c.g = g; c.total = total; if (c.m > 0 && !(c.exact && c.m === g.length - 1) && c.d >= 5 && total - c.d >= 5 && !retenus.some(r => r.exact && c.exact && r.m === c.m)) retenus.push(c);
  }
  return retenus.length ? { l: retenus, debut: retenus.findIndex(c => c.ecart <= mieux + 3) } : { trop: "Trop près du bout de la trace." };
}
// Altitude du fichier GPX à l'endroit de la coupe, entre ses deux voisins ; rien si la trace n'en a pas
function altitudeCoupe(c) { const b = c.g[c.m], a = c.g[c.m - 1]; if (c.exact) return b[2] ?? null; const l = carte.distance([a[0], a[1]], [b[0], b[1]]); return altitudeFichier(a, b, l ? carte.distance([a[0], a[1]], c.pos) / l : 0)?.f ?? null; }
function couperPoints(pts, c) {                         // les sections suivies au sentier sont gardées de part et d'autre
  let i = 0, reste = c.m; while (reste > 0) { i++; const n = pts[i][2]?.length || 0; if (reste <= n + 1) { reste--; break; } reste -= n + 1; }      // i = point d'arrivée du morceau coupé, reste = rang dans ce morceau
  const via = pts[i][2] || [], surPoint = c.exact && reste === via.length, avec = (p, v) => avecAltitude(p, v.length ? v : null), seul = p => avecAltitude(p, null);
  if (surPoint) return [pts.slice(0, i + 1), [seul(pts[i]), ...pts.slice(i + 1)]];
  const h = altitudeCoupe(c), ici = h == null ? [c.pos[0], c.pos[1]] : [c.pos[0], c.pos[1], null, h];
  return [[...pts.slice(0, i), avec(ici, via.slice(0, reste))], [seul(ici), avec(pts[i], via.slice(reste + (c.exact ? 1 : 0))), ...pts.slice(i + 1)]];
}
function commencerCoupe(t) {
  if (!commencerOutil(t)) return; const o = { genre: "couper", trace: t, points, dessiner: () => sensApercu(geometrie(t.points)) };
  ouvrirVolet(o, titreVolet("Couper"), el("p", "Touche la trace à l'endroit où couper. Zoome pour être précis."), rangBoutons(bouton("Annuler", fermerOutilTrace))); cadrerOutil(geometrie(points));
}
function toucherCoupe(pos) { const r = passagesSous(points, pos, sortieDe(ouverte)); if (r.trop) return dire(r.trop); $("message").hidden = true; montrerCoupe(r.l, Math.max(0, r.debut)); }
function montrerCoupe(passages, k) {
  const t = ouverte, c = passages[k], [a, b] = couperPoints(points, c), ga = geometrie(a), gb = geometrie(b), q = sortieDe(t), sa = q?.slice(0, c.m + 1), sb = q?.slice(c.m), pr = profilConnu(t), [pa, pb] = pr && profilCoupe(pr, c.g, c) || [];
  const partie = (nom, couleur, d, p, s) => { const l = el("p", null, "partie"), r = el("i"); r.style.background = couleur; l.append(r, el("b", nom), " " + enKm(d) + (p ? ", D+ " + metres(denivele(s && vraisPoints(p, s) || p).plus) : "") + (s ? ", " + heureMin(s[0][3]) + " à " + heureMin(s[s.length - 1][3]) : "")); return l; };
  const rec = enregistree(t), debut = { points: a, sortie: sa, enregistree: rec, profil: pa }, fin = { points: b, sortie: sb, enregistree: rec, profil: pb }, garde = " L'original reste dans Mes traces, masqué.";
  const outil = { genre: "couper", trace: t, points, dessiner: () => { for (const [g, couleur] of c.d < c.total / 2 ? [[gb, COULEUR_FIN], [ga, COULEUR_DEBUT]] : [[ga, COULEUR_DEBUT], [gb, COULEUR_FIN]]) ligneApercu(g, couleur);      // la plus courte par-dessus : sur un aller-retour, on voit les deux
    repereApercu(ga[0], " debut"); repereApercu(gb[gb.length - 1], " fin"); repereApercu(c.pos, " coupe"); } };
  ouvrirVolet(outil, titreVolet("Couper ici ?"), partie("Début", COULEUR_DEBUT, c.d, pa, sa), partie("Fin", COULEUR_FIN, c.total - c.d, pb, sb),
    passages.length > 1 && rangBoutons(bouton("La trace passe " + passages.length + " fois ici : passage " + (k + 1), () => montrerCoupe(passages, (k + 1) % passages.length))),
    rangBoutons(bouton("Garder le début", () => remplacerTraces([t], [{ ...debut, nom: nomAvecSuite(t.nom, " (début)") }], "Début gardé : " + enKm(c.d) + "." + garde)), bouton("Garder la fin", () => remplacerTraces([t], [{ ...fin, nom: nomAvecSuite(t.nom, " (fin)") }], "Fin gardée : " + enKm(c.total - c.d) + "." + garde))),
    rangBoutons(bouton("Annuler", fermerOutilTrace), boutonFort("Faire deux traces", () => remplacerTraces([t], [{ ...debut, nom: nomAvecSuite(t.nom, " (1)") }, { ...fin, nom: nomAvecSuite(t.nom, " (2)") }], "Deux traces : " + enKm(c.d) + " et " + enKm(c.total - c.d) + "." + garde))));
  const bas = carte.latLngToContainerPoint(c.pos).y + carte.getContainer().getBoundingClientRect().top - voletTrace.getBoundingClientRect().top + 50; if (bas > 0) carte.panBy([0, bas], { animate: false });      // le volet a grandi : l'endroit touché reste visible
}

/* ----- Coller ----- */
// Les quatre façons de mettre b au bout de a, de la plus courte à la plus longue. À égalité, b vient après a, dans son sens.
function faconsDeColler(a, b) {
  const [a0, a1, b0, b1] = [a[0], a[a.length - 1], b[0], b[b.length - 1]], d = (p, q) => carte.distance([p[0], p[1]], [q[0], q[1]]);
  return [{ apres: true, envers: false, ecart: d(a1, b0) }, { apres: false, envers: false, ecart: d(b1, a0) }, { apres: true, envers: true, ecart: d(a1, b1) }, { apres: false, envers: true, ecart: d(b0, a0) }].sort((x, y) => Math.round(x.ecart) - Math.round(y.ecart));
}
/* Le résultat. Les heures ne sont gardées que si elles se suivent vraiment : deux sorties enregistrées, dans leur sens, l'une après l'autre
   et à moins de 12 h (un enregistrement coupé puis repris). Sinon la durée affichée n'aurait pas de sens. */
function collerPoints(t, autre, f) {
  const lui = { trace: autre, points: f.envers ? inverse(autre.points) : autre.points }, moi = { trace: t, points: t.points }, [x, y] = f.apres ? [moi, lui] : [lui, moi], sx = sortieDe(x.trace), sy = sortieDe(y.trace);
  const trou = sx && sy && !f.envers ? sy[0][3] - sx[sx.length - 1][3] : -1, heures = trou >= 0 && trou < 12 * 3600000, confondus = f.ecart < 1 && (!heures || trou === 0);      // bouts confondus : un seul point suffit
  const suite = confondus ? y.points.slice(1) : [avecAltitude(y.points[0], null), ...y.points.slice(1)];
  return { x, y, confondus, points: [...x.points, ...suite], sortie: heures ? [...sx, ...(confondus ? sy.slice(1) : sy)] : null, perdues: !heures && !!(sx || sy), lien: confondus ? null : [x.points[x.points.length - 1], y.points[0]] };
}
async function profilColle(r, envers, autre) {          // assemble les profils connus ; seules les altitudes manquantes sont demandées
  const sens = q => { const pr = q.connu; return pr && (envers && q.trace === autre ? profilInverse(pr) : pr); }, calcul = async g => { const l = echantillonner(g); await remplirAltitudes(l, () => false); return l; };
  const morceaux = [sens(r.x) || await calcul(geometrie(r.x.points)), r.lien && await calcul(r.lien.map(p => [p[0], p[1]])), sens(r.y) || await calcul(geometrie(r.y.points))].filter(Boolean), tout = [];
  for (const m of morceaux) { const d0 = tout.length ? tout[tout.length - 1].d : 0; for (const p of tout.length ? m.slice(1) : m) tout.push({ ...p, d: p.d + d0 }); }
  return tout;
}
function commencerCollage(t) {
  if (!commencerOutil(t)) return; const l = traces.filter(x => x !== t && x.points.length > 1).map(x => ({ x, f: faconsDeColler(t.points, x.points) })).sort((a, b) => a.f[0].ecart - b.f[0].ecart);
  if (!l.length) return dire("Il n'y a pas d'autre trace à coller.");
  const choix = el("div", null, "choixColler"); for (const { x, f } of l) { const b = bouton("", () => montrerCollage(t, x, f, 0)); b.append(el("b", x.nom || "Sans nom"), el("small", enKm(longueurDe(geometrie(x.points))) + (f[0].ecart < 5 ? ", touche celle-ci" : ", à " + enKm(f[0].ecart) + " de celle-ci"))); choix.append(b); }
  ouvrirVolet({ genre: "coller", trace: t, points, dessiner: () => sensApercu(geometrie(t.points)) }, titreVolet("Coller quelle trace ?"), el("p", "Les plus proches de « " + (t.nom || "Sans nom") + " » d'abord."), choix, rangBoutons(bouton("Annuler", fermerOutilTrace)));
  cadrerOutil(geometrie(points));
}
function montrerCollage(t, autre, facons, k) {
  const f = facons[k], r = collerPoints(t, autre, f), g = geometrie(r.points), nom = q => "« " + (q.trace.nom || "Sans nom") + " »" + (f.envers && q.trace === autre ? " à l'envers" : ""), loin = f.ecart > ECART_COLLAGE;
  const outil = { genre: "coller", trace: t, points, dessiner: () => { ligneApercu(geometrie(r.x.points), r.x.trace === t ? COULEUR_DEBUT : COULEUR_FIN); ligneApercu(geometrie(r.y.points), r.y.trace === t ? COULEUR_DEBUT : COULEUR_FIN); if (r.lien) ligneApercu(r.lien.map(p => [p[0], p[1]]), "#14202e", true); sensApercu(g); } };
  const valider = () => {
    r.x.connu = profilConnu(r.x.trace); r.y.connu = profilConnu(r.y.trace);      // avant d'ouvrir la nouvelle trace, qui vide le profil affiché
    const attente = profilColle(r, f.envers, autre).then(pr => { profilsRepris.delete(r.points); retenirProfil(r.points, pr); }).catch(() => { profilsRepris.delete(r.points); });      // en cas d'échec, le calcul habituel reprend et propose « Réessayer »
    remplacerTraces([t, autre], [{ nom: nomColle(t, autre), points: r.points, sortie: r.sortie, enregistree: !!r.sortie }], "Traces collées : " + enKm(longueurDe(g)) + "." + (loin ? " Trait droit de " + enKm(f.ecart) + " entre les deux." : "") + " Les deux traces de départ restent dans Mes traces, masquées.", attente);
  };
  ouvrirVolet(outil, titreVolet("Coller comme ça ?"), el("p", nom(r.x) + ", puis " + nom(r.y) + " : " + enKm(longueurDe(g)) + "."), loin ? el("p", "Il y a " + enKm(f.ecart) + " entre les deux traces : je les relie par un trait droit, en pointillé.", "alerteVolet") : null,
    r.sortie ? el("p", "Les heures des deux sorties sont gardées.") : r.perdues ? el("p", "Le résultat n'aura pas d'heures. Tes sorties gardent les leurs.") : null,
    rangBoutons(bouton("Autre façon (" + (k + 1) + "/4)", () => montrerCollage(t, autre, facons, (k + 1) % facons.length)), bouton("Autre trace", () => commencerCollage(t))), rangBoutons(bouton("Annuler", fermerOutilTrace), boutonFort("Coller", valider)));
  cadrerOutil(g);
}

/* ----- Où sont ces boutons : dans la fiche de la trace, et dans son menu « ⋯ » de Mes traces ----- */
$("bInverser").onclick = () => inverserTrace(ouverte); $("bCouper").onclick = () => commencerCoupe(ouverte); $("bColler").onclick = () => commencerCollage(ouverte);
function outilsTrace(t) {
  const d = el("details"), s = el("summary", "Inverser, couper, coller"); s.append(boutonInfo("outilsTrace"));
  d.append(s, rangBoutons(bouton("Inverser", () => inverserTrace(t)), bouton("Couper", () => commencerCoupe(t)), bouton("Coller", () => commencerCollage(t)))); return d;
}

