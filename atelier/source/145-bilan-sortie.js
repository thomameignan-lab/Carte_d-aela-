/* ======================================================================
   14d. BILAN D'UNE SORTIE : arrêts, temps en mouvement, montées et descentes
   Seulement du calcul, refait à chaque affichage à partir des points gardés. Aucun point n'est effacé :
   si un arrêt est mal reconnu, la trace reste entière et une version suivante peut refaire le calcul.
   ====================================================================== */
const BILAN = {
  pas: 20,          // secondes : une montre note un point par seconde, on n'en lit qu'un toutes les 20 s (le tremblement du GPS ferait grossir la distance)
  rayon: 36,        // mètres : à l'arrêt, le GPS se promène dans un cercle de cette taille
  arret: 360,       // secondes : durée la plus courte d'un arrêt vu dans un nuage de points
  trou: 180,        // secondes sans point : arrêt probable, ou perte de signal
  reste: 200,       // secondes : surplus de temps à partir duquel ce trou contient un arrêt
  grimpe: 60,       // m/h : au-dessus, on monte vraiment, même si on avance peu sur la carte (conversions)
  derive: 1.5,      // m/min : au-dessus, on avance vraiment
  bosse: 40,        // mètres : une montée ou une descente plus petite n'a pas sa ligne dans la liste
};
const medianeDe = l => { const s = [...l].sort((a, b) => a - b), k = s.length >> 1; return s.length ? s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2 : 0; };

/* Un paquet de points serrés est-il un arrêt ? On cherche une progression régulière, en plan ou en altitude : le bruit du GPS n'en a pas, une montée lente en a une. */
function paquetImmobile(l) {
  const n = l.length; if (n < 3 || l[n - 1].t - l[0].t < BILAN.arret * 1000) return false;
  // Comparaison de la première et de la seconde moitié, par leurs milieux (médianes) : un point qui saute n'y change rien
  const m = n >> 1, A = l.slice(0, m), Z = l.slice(n - m), minutes = (medianeDe(Z.map(p => p.t)) - medianeDe(A.map(p => p.t))) / 60000, pente = cle => { const v = q => q.map(p => p[cle]).filter(x => x != null), a = v(A), b = v(Z); return a.length && b.length ? (medianeDe(b) - medianeDe(a)) / minutes : 0; };
  return Math.abs(pente("z")) * 60 < BILAN.grimpe && Math.hypot(pente("x"), pente("y")) < BILAN.derive;
}
/* Les derniers pas avant l'arrêt et les premiers après sont dans le même cercle : on les rend à la marche. */
function serrer(l) {
  const cx = medianeDe(l.map(p => p.x)), cy = medianeDe(l.map(p => p.y)), zs = l.map(p => p.z).filter(z => z != null), cz = medianeDe(zs), r = Math.max(8, 2 * medianeDe(l.map(p => Math.hypot(p.x - cx, p.y - cy)))), h = Math.max(4, 3 * medianeDe(zs.map(z => Math.abs(z - cz))));
  const loin = p => Math.hypot(p.x - cx, p.y - cy) > r || p.z != null && Math.abs(p.z - cz) > h; let a = 0, b = l.length - 1; while (a < b && loin(l[a])) a++; while (b > a && loin(l[b])) b--; return l.slice(a, b + 1);
}
/* Étape 1 : la sortie devient une suite d'étapes. Une étape est un point de passage, ou un arrêt (tous ses points réunis en un seul endroit, à une seule altitude). */
function etapesDe(pts) {
  const p = []; let k = 1, la0, lo0;
  for (const q of pts) {                                             // mètres autour du départ, heures qui avancent, un point toutes les 20 s au plus
    if (!Number.isFinite(q.t) || p.length && q.t - p[p.length - 1].t < BILAN.pas * 1000) continue; if (!p.length) { la0 = q.lat; lo0 = q.lon; k = Math.cos(la0 * Math.PI / 180); }
    p.push({ x: (q.lon - lo0) * 111320 * k, y: (q.lat - la0) * 111320, z: Number.isFinite(q.z) ? q.z : null, t: q.t });
  }
  const etapes = [];
  for (let i = 0; i < p.length;) {
    let j = i, sx = p[i].x, sy = p[i].y; const dedans = q => Math.hypot(q.x - sx / (j - i + 1), q.y - sy / (j - i + 1)) <= BILAN.rayon;
    while (j + 1 < p.length && (dedans(p[j + 1]) || j + 2 < p.length && j > i && dedans(p[j + 2]))) { j++; sx += p[j].x; sy += p[j].y; }      // un point isolé qui saute puis revient ne coupe pas l'arrêt
    let paquet = p.slice(i, j + 1); while (paquet.length > 2 && paquet[paquet.length - 1].t - paquet[0].t >= BILAN.arret * 1000 && !paquetImmobile(paquet)) paquet = paquet.slice(0, Math.min(paquet.length - 1, Math.floor(paquet.length * .9)));      // le début du paquet peut être un arrêt, et la fin déjà la reprise
    const l = paquetImmobile(paquet) ? serrer(paquet) : [];
    if (l.length > 1) { etapes.push({ x: medianeDe(l.map(q => q.x)), y: medianeDe(l.map(q => q.y)), z: l.some(q => q.z != null) ? medianeDe(l.map(q => q.z).filter(z => z != null)) : null, t0: l[0].t, t1: l[l.length - 1].t, arret: true, avant: p.indexOf(l[0]) - i }); const a = etapes.pop(), n = a.avant; delete a.avant; for (let k = i; k < i + n; k++) etapes.push({ x: p[k].x, y: p[k].y, z: p[k].z, t0: p[k].t, t1: p[k].t }); etapes.push(a); i += n + l.length; }
    else { etapes.push({ x: p[i].x, y: p[i].y, z: p[i].z, t0: p[i].t, t1: p[i].t }); i++; }
  }
  return etapes;
}
/* Étape 2 : entre deux étapes, combien de temps a-t-on vraiment bougé ? L'enregistreur ne note rien quand on ne bouge pas : un arrêt est souvent un simple trou.
   On compare le trou au temps qu'il fallait pour ce trajet, à l'allure tenue juste avant et juste après. Le surplus est l'arrêt. Une perte de signal en marchant n'en laisse presque pas. */
function tronconsDe(e) {
  const l = e.slice(1).map((b, i) => { const a = e[i], dt = (b.t0 - a.t1) / 1000; return { dt, d: Math.hypot(b.x - a.x, b.y - a.y), dz: a.z != null && b.z != null ? b.z - a.z : 0, arret: 0 }; });
  const allure = (i, sens) => { const v = []; for (let k = i + sens, vus = 0; l[k] && vus < 12 && v.length < 7; k += sens, vus++) if (l[k].dt > 0) v.push(l[k]); return v.length > 1 ? { h: medianeDe(v.map(s => s.d / s.dt)), z: medianeDe(v.map(s => s.dz / s.dt)) } : null; };
  l.forEach((s, i) => {
    if (s.dt < BILAN.trou) return; const autour = [allure(i, -1), allure(i, 1)].filter(Boolean); if (!autour.length) autour.push({ h: .7, z: 0 });
    const temps = autour.map(a => Math.max(s.d / Math.max(a.h, .1), s.dz * a.z > 0 && Math.abs(a.z) > .02 ? s.dz / a.z : 0)), memeSens = autour.map((a, k) => a.z * s.dz > 0 && Math.abs(a.z) > .02 ? temps[k] : null).filter(t => t != null);
    const utile = Math.min(s.dt, Math.abs(s.dz) > 10 && memeSens.length ? Math.max(...memeSens) : Math.max(...temps)), surplus = s.dt - utile; if (surplus >= BILAN.reste && surplus > .35 * s.dt) s.arret = surplus;
  });
  return l;
}
/* Étape 3 : altitude lissée avec les voisins de moins de 90 s, mais seulement s'ils sont à peu près à la même hauteur : une descente rapide garde son vrai sommet. */
function altitudesLissees(e) {
  return e.map((p, i) => {
    if (p.z == null || p.arret) return p.z; let s = 0, n = 0;
    for (let k = Math.max(0, i - 6); k <= Math.min(e.length - 1, i + 6); k++) { const q = e[k], dt = Math.max(0, q.t0 - p.t1, p.t0 - q.t1) / 1000; if (q.z == null || dt > 90) continue; const w = (1 - dt / 120) * Math.exp(-(((q.z - p.z) / 15) ** 2)); s += q.z * w; n += w; }
    return s / n;
  });
}
/* Étape 4 : points hauts et points bas. On ne change de sens que si l'altitude a varié de plus que le seuil. Rend les rangs des sommets et des creux. */
function retournements(z, seuil) {
  const rangs = []; let haut = -1, bas = -1, sens = 0;
  z.forEach((v, i) => {
    if (v == null) return; if (haut < 0) { haut = bas = i; return; } if (sens >= 0 && v > z[haut]) haut = i; if (sens <= 0 && v < z[bas]) bas = i;
    if (sens >= 0 && z[haut] - v >= seuil) { rangs.push(haut); sens = -1; bas = i; } else if (sens <= 0 && v - z[bas] >= seuil) { rangs.push(bas); sens = 1; haut = i; }
  });
  if (sens) rangs.push(sens > 0 ? haut : bas); return rangs;
}
/* Le bilan complet. pts : [{ lat, lon, z, t }], z en mètres ou null, t en millisecondes. gpsSeul : altitudes du GPS, bien plus floues que le terrain, donc seuils plus hauts. Durées rendues en millisecondes, vitesses verticales en m/h. */
function bilanSortie(pts, gpsSeul) {
  const e = etapesDe(pts); if (e.length < 2) return null;
  const s = tronconsDe(e), z = altitudesLissees(e), arrets = []; let distance = 0;
  const noter = (t0, t1) => { const a = arrets[arrets.length - 1]; if (a && t0 - a.t1 < 60000) a.t1 = t1; else arrets.push({ t0, t1 }); };
  e.forEach((p, i) => { if (p.arret) noter(p.t0, p.t1); if (s[i]) { distance += s[i].d; if (s[i].arret) noter(p.t1, p.t1 + s[i].arret * 1000); } });
  const bouge = (a, b) => { let t = 0; for (let i = a; i < b; i++) { t += s[i].dt - s[i].arret; } return t * 1000; }, total = e[e.length - 1].t1 - e[0].t0, mouvement = bouge(0, e.length - 1);
  // Flou de l'altitude, mesuré sur la trace : le seuil du dénivelé s'y adapte (10 m au moins, 25 m au plus)
  const ecarts = []; for (let i = 1; i < z.length - 1; i++) if (z[i - 1] != null && z[i] != null && z[i + 1] != null) ecarts.push(Math.abs(e[i].z - (e[i - 1].z + e[i + 1].z) / 2)); const flou = 1.21 * medianeDe(ecarts), seuil = gpsSeul ? 35 : Math.min(25, Math.max(10, 2.5 * flou)), bosse = gpsSeul ? 70 : BILAN.bosse;
  let plus = 0, moins = 0; retournements(z, seuil).forEach((r, i, l) => { if (!i) return; const d = z[r] - z[l[i - 1]]; if (d > 0) plus += d; else moins -= d; });
  const parties = []; retournements(z, bosse).forEach((r, i, l) => {
    if (!i) return; let a = l[i - 1], b = r; const d = z[b] - z[a], monte = d > 0;
    // Plus de 10 min à plat avant ou après : ce n'est pas de la montée, on ne la compte pas dans sa durée
    const pres = (k, ref) => z[k] == null || Math.abs(z[k] - z[ref]) < 8; let a2 = a, b2 = b; for (let k = a; k < b; k++) if (pres(k, a)) a2 = k; for (let k = b; k > a2; k--) if (pres(k, b)) b2 = k; if (bouge(a, a2) > 600000) a = a2; if (bouge(b2, b) > 600000) b = b2;
    const temps = bouge(a, b), auBout = k => [a, b].some(q => z[k] != null && Math.abs(z[k] - z[q]) < 15); let dedans = 0;      // l'arrêt au sommet ou au départ n'est pas un arrêt « pendant » la montée
    for (let k = a; k < b; k++) { if (s[k].arret && !auBout(k) && !auBout(k + 1)) dedans += s[k].arret * 1000; if (k > a && e[k].arret && !auBout(k)) dedans += e[k].t1 - e[k].t0; }
    parties.push({ monte, d: Math.abs(d), temps, arret: dedans, vitesse: temps > 60000 ? Math.abs(d) / temps * 3600000 : null, t0: e[a].t1, t1: e[b].t0 });
  });
  const allure = monte => { const l = parties.filter(p => p.monte === monte), t = l.reduce((a, p) => a + p.temps, 0); return t > 120000 ? l.reduce((a, p) => a + p.d, 0) / t * 3600000 : null; };
  // Vitesse la plus haute tenue pendant une minute environ (un point isolé ne suffit pas)
  let vMax = 0; for (let i = 0, j = 0; i < e.length; i++) { while (j < e.length - 1 && (j <= i || e[j].t0 - e[i].t1 < 40000)) j++; const dt = (e[j].t0 - e[i].t1) / 1000; if (j > i && dt >= 40 && dt <= 120) { let d = 0; for (let k = i; k < j; k++) d += s[k].d; vMax = Math.max(vMax, d / dt * 3.6); } }
  return { total, mouvement, vMax, arret: total - mouvement, distance, plus, moins, arrets, parties, montee: allure(true), descente: allure(false), moyenne: mouvement ? distance / mouvement * 3600 : 0, altitudes: z.some(v => v != null), debut: e[0].t0, fin: e[e.length - 1].t1 };
}

/* === ÉCRAN : fiche de la trace === */
const vraiZ = z => Number.isFinite(z) && z !== -1 ? z : null;         // l'enregistreur note -1 quand le GPS n'a pas donné d'altitude
const bilansFaits = new WeakMap();                                    // un seul calcul par profil : la fiche se redessine souvent
function bilanOuverte() {                                             // sortie ouverte, avec les altitudes du terrain ; null si ce n'est pas une sortie avec ses heures
  const q = sortieDe(ouverte); if (!q || !profil.length) return null; const fait = bilansFaits.get(profil); if (fait?.trace === ouverte) return fait.b;
  const v = vraisPoints(profil, q), b = v && v.length > 2 ? bilanSortie(v) : null; bilansFaits.set(profil, { trace: ouverte, b }); return b;
}
/* Mesures de la fiche : le bilan, et la courbe minute par minute (taux de montée, vitesse). */
function mesuresReelles() {
  const b = bilanOuverte(); if (!b) return null; const v = []; for (const p of vraisPoints(profil, sortieDe(ouverte))) if (!v.length || p.t - v[v.length - 1].t >= 40000) v.push(p); if (v.length < 3) return null;
  const poids = (l, i, lire, w) => { let s = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(l.length - 1, i + 2); k++) { const q = w(l[k], k); s += lire(l[k]) * q; n += q; } return n ? s / n : 0; }, z = v.map((_, i) => poids(v, i, p => p.z, (_, k) => 3 - Math.abs(k - i))), l = [];
  for (let i = 1; i < v.length; i++) { const t = v[i].t, t0 = v[i - 1].t, dt = (t - t0) / 1000, d = v[i].d - v[i - 1].d, pause = b.arrets.reduce((s, a) => s + Math.max(0, Math.min(t, a.t1) - Math.max(t0, a.t0)), 0) > dt * 500; l.push({ i, t, dt, d, pause, mh: pause ? 0 : (z[i] - z[i - 1]) / dt * 3600, kmh: pause ? 0 : d / dt * 3.6 }); }
  l.forEach((p, i) => { p.montee = poids(l, i, q => q.mh, q => q.dt); p.vitesse = poids(l, i, q => q.kmh, q => q.dt); });
  return { points: v, l, total: v[v.length - 1].t - v[0].t, debut: v[0].t, fin: v[v.length - 1].t, bilan: b };
}
const ecartSigne = (monte, d) => (Math.round(d) ? monte ? "+" : "−" : "") + metres(d);
function listeParties(b) {                                            // « Montée 1 : +620 m », et dessous la durée et la vitesse verticale
  const u = el("ul", null, "parties"), n = { true: 0, false: 0 };
  for (const p of b.parties) { const li = el("li", null, p.monte ? "monte" : "descend"), arret = Math.round(p.arret / 60000); li.append(el("span", (p.monte ? "Montée " : "Descente ") + ++n[p.monte]), el("b", ecartSigne(p.monte, p.d)), el("small", "en " + dureeHumaine(p.temps) + (arret >= 3 ? ", plus " + dureeHumaine(p.arret) + " d'arrêt" : "")), el("small", p.vitesse ? parHeure(p.vitesse) : "")); u.append(li); }
  return u;
}
function montrerBilan(d, b, note) {
  const c = (v, n) => { const x = el("div"); x.append(el("b", v), el("span", n)); return x; }, g = el("div", null, "mesures"), v = x => x == null ? "–" : parHeure(x);
  g.append(c(dureeHumaine(b.mouvement), "en mouvement"), c(dureeHumaine(b.arret), "à l'arrêt"), c(v(b.montee), "montée moyenne"), c(v(b.descente), "descente moyenne"), c(nb1(b.moyenne) + " km/h", "vitesse sans les arrêts"), c(nb1(b.vMax) + " km/h", "maximum sur une minute"));
  const h = el("h3", "Montées et descentes"); h.append(boutonInfo("bilan"));
  d.replaceChildren(g, h, b.parties.length ? listeParties(b) : el("p", b.altitudes ? "Aucune montée de plus de " + BILAN.bosse + " m." : "Altitudes inconnues.", "note"), el("p", "De " + heureMin(b.debut) + " à " + heureMin(b.fin) + "." + (note || ""), "note"));
}
function montrerBilanGps(d) {                                         // sans réseau ni relief téléchargé : les temps restent justes, les dénivelés viennent du GPS
  const q = sortieDe(ouverte), b = q?.length > 2 && bilanSortie(q.map(p => ({ lat: p[0], lon: p[1], z: vraiZ(p[2]), t: p[3] })), true); if (b) montrerBilan(d, b, " Dénivelés d'après le GPS, en attendant les altitudes du terrain."); return !!b;
}

/* === ÉCRAN : pendant l'enregistrement === */
const solEssaye = new Set(); let solEnCours = false;
async function lireSolSuivi(pts) {                                    // relief déjà dans le téléphone, jamais par le réseau : rien de plus à consommer
  const l = pts.filter(p => !solEssaye.has(cleAlt(p))); if (solEnCours || !l.length) return; solEnCours = true;
  try { await altitudesFines(l.map(p => ({ lat: p.lat, lon: p.lon })), () => false, true); for (const p of l) solEssaye.add(cleAlt(p)); suivreTrace(); } catch { /* le GPS suffit */ } finally { solEnCours = false; }
}
let bilanSuiviFait = { cle: "", b: null };
function bilanSuivi() {                                               // refait seulement s'il y a du nouveau ; le point bleu, s'il est frais, dit si on est à l'arrêt depuis le dernier point noté
  const pts = SUIVI.points; if (pts.length < 2) return null; const der = pts[pts.length - 1], sol = pts.map(p => altitudesFinesConnues.get(cleAlt(p)) ?? altitudesReserveConnues.get(cleAlt(p)) ?? null), connus = sol.filter(z => z != null).length, terrain = connus > .9 * pts.length;
  const frais = suiviActif() && gps.pos && Date.now() - gps.quand < 30000 && gps.precision < 60 && gps.quand - der.t > 60000, cle = pts.length + "/" + der.t + "/" + connus + "/" + (frais ? Math.round(gps.quand / 20000) : ""); if (cle === bilanSuiviFait.cle) return bilanSuiviFait.b;
  const l = pts.map((p, i) => ({ ...p, z: terrain ? sol[i] : vraiZ(p.z) })); if (frais) l.push({ lat: gps.pos.lat, lon: gps.pos.lng, z: null, t: gps.quand });
  bilanSuiviFait = { cle, b: bilanSortie(l, !terrain) }; lireSolSuivi(pts); return bilanSuiviFait.b;
}
function montrerSuivi(b) {                                            // six chiffres, pas plus : lisibles d'un coup d'œil
  const d = $("directSuivi"); d.hidden = !b; if (!b) return; const p = b.parties[b.parties.length - 1], c = (v, n) => { const x = el("div"); x.append(el("b", v), el("span", n)); return x; }, z = v => b.altitudes ? v : "–";
  d.replaceChildren(c(z(ecartSigne(true, b.plus)), "D+"), c(z(ecartSigne(false, b.moins)), "D-"), c(p?.vitesse ? parHeure(p.vitesse) : "–", p && !p.monte ? "descente en cours" : "montée en cours"), c(dureeHumaine(b.total), "en tout"), c(dureeHumaine(b.mouvement), "en mouvement"), c(dureeHumaine(b.arret), "à l'arrêt"));
}
const silenceSuivi = b => { const m = b && suiviActif() ? Math.round((Date.now() - b.fin) / 60000) : 0; return m >= 5 ? " Dernier point il y a " + dureeHumaine(m * 60000) + "." : ""; };      // arrêt ou GPS perdu : sans point, on ne tranche pas

/* === GPX qui contient des heures : il devient une sortie enregistrée, avec ses vraies mesures === */
function poserHeures(t, bloc, balise) {
  const lu = (p, n) => [...p.children].find(x => x.localName === n)?.textContent, tous = [...bloc.getElementsByTagNameNS("*", balise)], l = [];
  for (const p of tous) { const h = Date.parse(lu(p, "time") || ""), la = parseFloat(p.getAttribute("lat")), lo = parseFloat(p.getAttribute("lon")), z = parseFloat(lu(p, "ele")); if (Number.isFinite(h) && Number.isFinite(la) && Number.isFinite(lo) && (!l.length || h > l[l.length - 1][3])) l.push([la, lo, Number.isFinite(z) ? Math.round(z) : -1, h]); }
  const total = l.length ? l[l.length - 1][3] - l[0][3] : 0; if (l.length < 10 || l.length < .5 * tous.length || total < 600000 || total > 864e5 * 3) return;
  // Un itinéraire préparé sur un site a parfois des heures inventées, à vitesse constante : ce n'est pas une sortie
  const v = l.slice(1).map((p, i) => carte.distance([l[i][0], l[i][1]], [p[0], p[1]]) / (p[3] - l[i][3])), m = medianeDe(v); if (medianeDe(v.map(x => Math.abs(x - m))) < .02 * m) return;
  let garde = l;
  garde = allegerSortie(l);                                          // voir 165
  t.sortie = garde; t.points = garde.map(p => [p[0], p[1]]); t.enregistree = true;
}
