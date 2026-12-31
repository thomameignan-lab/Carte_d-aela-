/* ======================================================================
   17 ter. OÙ SKIER, LA LISTE : une ligne par massif proche, pour comparer
   Onglet « Massifs » de l'écran « Où aller ». La neige et le vent viennent de 331, les sorties de Camptocamp et de Skitour (300).
   On montre des nombres, triés sur un seul critère à la fois : aucune note, aucun avis. Le BRA se lit à part.
   ====================================================================== */
const enMassifs = () => reglages.genreSorties === "massifs";
const LISTE_OU_JOURS_SORTIES = 7, SORTIES_OU_FRAICHES = 3600000, METEO_OU_FRAICHE = 3 * 3600000, LISTE_OU_POINTS_PAR_LOT = 40, LISTE_OU_ATTENTE = 45000, LISTE_OU_CLE_SORTIES = "ou-sorties", LISTE_OU_MAX_C2C = 400;      // sorties redemandées après 1 h, neige et vent après 3 h ; 400 : ce que 300 lit au plus sur Camptocamp
const LISTE_OU_ECART_RAFALES = 15, LISTE_OU_ECART_NEIGE = 5, LISTE_OU_ACCORD_DIR = .6;  // au-delà (km/h, cm), on écrit une fourchette ; accord des directions entre 0 et 1, en dessous : « variable »
const LISTE_OU_DISTANCES = [["30", "30 km"], ["60", "60 km"], ["100", "100 km"], ["0", "Tout"]];
const LISTE_OU_PERIODES_DITES = { "-168": "des 7 derniers jours", "-72": "des 3 derniers jours", "-24": "des dernières 24 h", "+24": "des prochaines 24 h", "+48": "des prochaines 48 h" };
const massifListeOu = x => ({ id: x[0], nom: x[1], contours: x[2] });      // un massif, tel qu'on le donne à 331 et à la fiche
const LISTE_OU_LISTE_MASSIFS = MASSIFS.map(x => { const [lat, lng] = milieuMassif(x[2]); return { m: massifListeOu(x), lat, lng, contours: x[2], pts: null, km: 0, ligne: null }; });
const pointsListeOu = x => x.pts ||= pointsMassif(x.m);
INFOS.massifsOu = ["Comparer les massifs", "Neige et vent : estimation du modèle Météo-France (Open-Meteo), à l'altitude choisie, en plusieurs points de chaque massif. « 45 à 80 » : du point le plus calme au plus venté du massif. « puis 12 cm » : la neige prévue dans les 48 h à venir ; le vent prévu est dans la fiche du massif. Un seul nombre : les points se ressemblent, c'est la valeur du milieu. « raf. » : la plus forte rafale, en km/h. Les lettres disent d'où vient le vent, la flèche où il va. « – » : pas de vent à cette altitude, le sol y est plus haut. « variable » : la direction change selon les secteurs. « Neige » et « Peu de vent » rangent sur la valeur du milieu (médiane des points), pas sur la fourchette : un massif calme en moyenne peut avoir un secteur très venté. Touche un massif pour voir ses secteurs. Sorties : celles publiées depuis 7 jours sur Camptocamp, et sur Skitour si tu as mis ta clé, avec la date de la dernière. Une sortie publiée sur les deux sites compte deux fois. Distance : à vol d'oiseau, jusqu'au milieu du massif."];

/* --- 1. D'où l'on compte : ta position si l'appli la connaît, sinon le milieu de la carte --- */
let departListeOu = null, positionListeOu = null, chercheMoiListeOu = false;         // positionListeOu : ta dernière position, oubliée à la fermeture de l'appli
function choisirDepartListeOu() {
  if (gps.pos) positionListeOu = { lat: gps.pos.lat, lng: gps.pos.lng, quand: gps.quand }; else if (pointDistances?.moi && !(positionListeOu?.quand > pointDistances.quand)) positionListeOu = pointDistances;
  if (positionListeOu && Date.now() - positionListeOu.quand < 3600000) departListeOu = { ...positionListeOu, moi: true }; else { const c = carte.getCenter(); departListeOu = { lat: c.lat, lng: c.lng }; }
  for (const x of LISTE_OU_LISTE_MASSIFS) x.km = carte.distance(departListeOu, x) / 1000;
}
// Le GPS s'allume le temps d'une position, puis s'éteint, sauf s'il servait déjà ou si on s'en sert entre-temps
async function meTrouverListeOu() {
  if (chercheMoiListeOu) return; chercheMoiListeOu = true; const allume = !gps.actif; if (allume) { demarrerGps(); gps.suivre = false; montrerGps(); } montrerDepartListeOu(); const debut = Date.now();
  while (gps.actif && Date.now() - debut < 40000 && !(gps.pos && Date.now() - gps.quand < 120000 && (gps.precision < 1000 || Date.now() - debut > 10000))) await attendre(300);
  const trouve = !!gps.pos, tarde = gps.actif; if (trouve) positionListeOu = { lat: gps.pos.lat, lng: gps.pos.lng, quand: gps.quand };
  if (allume && gps.actif && !gps.suivre && !attenteViseur && !viseur && !suiviActif() && !attentePoint) arreterGps();
  chercheMoiListeOu = false; if (trouve) { choisirDepartListeOu(); classerListeOu(); actualiserListeOu(); } else if (tarde) dire("Position non trouvée. Les distances partent du milieu de la carte."); montrerDepartListeOu();
}
function montrerDepartListeOu() {
  $("bDepartListeOu").disabled = chercheMoiListeOu; $("bDepartListeOu").replaceChildren(el("small", "Distances depuis"), el("b", chercheMoiListeOu ? "recherche…" : departListeOu?.moi ? "ta position, " + heureDite(departListeOu.quand).replace(/^à /, "") : "le milieu de la carte"));
  $("bDepartListeOu").setAttribute("aria-label", "Distances depuis " + $("bDepartListeOu").lastChild.textContent + ". Toucher pour utiliser ma position");
}

/* --- 2. Les sorties : une seule demande par région pour Camptocamp, une seule pour toute la France pour Skitour ---
   On ne garde que les dates, par massif. ids : massifs couverts par la demande ; plein : il y en avait plus que ce qu'on peut lire. */
let sortiesListeOu = null, coursSortiesListeOu = false, soucisSortiesListeOu = [];
const regionListeOu = id => id < 40 ? "Alpes" : id < 60 ? "Corse" : "Pyrénées";
const contoursListeOu = x => x.bords ||= x.contours.map(c => { const l = []; for (let i = 0; i < c.length; i += 2) l.push([c[i + 1], c[i]]); return l; });
const lireSortiesListeOu = async () => sortiesListeOu ||= await reserve.lire("fichiers", LISTE_OU_CLE_SORTIES).catch(() => null) || {};
const siteFraisListeOu = s => s && Date.now() - s.quand < SORTIES_OU_FRAICHES;
const avecLimiteListeOu = p => { let t; return Promise.race([p, new Promise((_, non) => { t = setTimeout(() => non(new Error("ne répond pas")), LISTE_OU_ATTENTE); })]).finally(() => clearTimeout(t)); };
function rangerSortiesListeOu(l, liste) {                                  // l : [{ pos, date }], chacune dans le massif dont le contour la contient
  const debut = debutPeriode(LISTE_OU_JOURS_SORTIES).getTime(), parMassif = {}; for (const o of l) { const t = +o.date; if (!(t >= debut)) continue; const x = o.massif || o.pos && liste.find(q => contoursListeOu(q).some(c => dansContour(o.pos, c))); if (x) (parMassif[x.m.id] ||= []).push(t); } return parMassif;
}
async function demanderC2CListeOu(liste) {                                 // seulement les massifs affichés : la demande reste petite
  const bornes = L.latLngBounds(liste.flatMap(x => contoursListeOu(x).flat())), l = await sortiesCamptocamp({ bornes }, LISTE_OU_JOURS_SORTIES); return { quand: Date.now(), ids: liste.map(x => x.m.id), plein: l.length >= LISTE_OU_MAX_C2C, m: rangerSortiesListeOu(l, liste) };
}
async function demanderSkitourListeOu() {                                  // même demande que l'onglet « Sorties » (8 jours) : si elle vient d'être faite, elle ressert
  const tout = new Map(); vieilleReponse = Infinity; let plein = true; for (let p = 1; p <= 4; p++) { const avant = tout.size, l = await listeSkitour(p > 1 ? "&p=" + p : "", LISTE_OU_JOURS_SORTIES + 1); l.forEach(o => tout.set(String(o.id), o)); if (l.length < 100 || tout.size === avant) { plein = false; break; } }
  // sans position : le nom du massif suffit s'il est celui d'un massif du bulletin ; sinon la sortie n'est comptée nulle part
  const l = [...tout.values()].map(o => { const pos = sommetsDe(o).map(positionSkitour).find(Boolean) || null, nom = mots(o.massif?.nom); return { pos, date: dateSkitour(o), massif: !pos && nom && LISTE_OU_LISTE_MASSIFS.find(x => mots(x.m.nom) === nom) || null }; });
  return { quand: Math.min(Date.now(), vieilleReponse), ids: LISTE_OU_LISTE_MASSIFS.map(x => x.m.id), plein, m: rangerSortiesListeOu(l, LISTE_OU_LISTE_MASSIFS) };
}
async function chargerSortiesListeOu(liste) {
  await lireSortiesListeOu(); remplirListeOu(); if (coursSortiesListeOu || !liste.length) return; const taches = [];
  for (const r of new Set(liste.map(x => regionListeOu(x.m.id)))) { const l = liste.filter(x => regionListeOu(x.m.id) === r), nom = "Camptocamp " + r, s = sortiesListeOu[nom]; if (!siteFraisListeOu(s) || l.some(x => !s.ids.includes(x.m.id))) taches.push([nom, () => demanderC2CListeOu(l)]); }
  if (reglages.cleSkitour) { if (!siteFraisListeOu(sortiesListeOu.Skitour)) taches.push(["Skitour", demanderSkitourListeOu]); } else delete sortiesListeOu.Skitour;
  soucisSortiesListeOu = []; if (!taches.length) return; if (!navigator.onLine) { soucisSortiesListeOu = ["pas de réseau"]; return; }
  coursSortiesListeOu = true; remplirListeOu();
  await Promise.all(taches.map(async ([nom, f]) => { try { sortiesListeOu[nom] = await avecLimiteListeOu(f()); remplirListeOu(); } catch (x) { soucisSortiesListeOu.push(nom.split(" ")[0] + " : " + (x instanceof TypeError ? souciReseau() : x.message)); } }));
  coursSortiesListeOu = false; reserve.ecrire("fichiers", LISTE_OU_CLE_SORTIES, sortiesListeOu).catch(() => {});
  if (listeVisibleOu() && !soucisSortiesListeOu.length && ordreListeOu.some(x => !compterSortiesListeOu(x.m.id))) return chargerSortiesListeOu([...ordreListeOu]);      // la distance a été élargie pendant la demande
}
function compterSortiesListeOu(id) {                                       // null : aucun site n'a répondu pour ce massif
  const debut = debutPeriode(LISTE_OU_JOURS_SORTIES).getTime(), l = Object.values(sortiesListeOu || {}).filter(s => s.quand > debut && s.ids.includes(id)); if (!l.length) return null;
  const d = l.flatMap(s => s.m[id] || []).filter(t => t >= debut); return { n: d.length, der: d.length ? Math.max(...d) : null, plein: l.some(s => s.plein) };
}
const jourDitListeOu = t => { const k = Math.round((debutPeriode(0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000); return k <= 0 ? "auj." : k === 1 ? "hier" : "il y a " + k + " j"; };

/* --- 3. La neige et le vent : par lots, les massifs les plus proches d'abord, et seulement ce qui manque ou date --- */
let attenteMeteoListeOu = false, tourListeOu = 0, coursMeteoListeOu = false, souciMeteoListeOu = "";
const vieuxListeOu = x => pointsListeOu(x).some(p => { const r = lireOu(p.lat, p.lon); return !r || Date.now() - r.quand > METEO_OU_FRAICHE; });
async function chargerMeteoListeOu(liste) {
  const n = ++tourListeOu; coursMeteoListeOu = true; souciMeteoListeOu = ""; attenteMeteoListeOu = false; remplirListeOu();
  const reste = liste.filter(vieuxListeOu).sort((a, b) => a.km - b.km);
  while (reste.length && n === tourListeOu && listeVisibleOu()) {         // liste refermée : on ne demande pas la suite
    const lot = [reste.shift()]; let k = pointsListeOu(lot[0]).length; while (reste.length && k + pointsListeOu(reste[0]).length <= LISTE_OU_POINTS_PAR_LOT) { k += pointsListeOu(reste[0]).length; lot.push(reste.shift()); }
    try { const e = await avecLimiteListeOu(Promise.resolve(releveOu(lot.flatMap(pointsListeOu)))); souciMeteoListeOu = (e?.souci || "").replace(/^Open-Meteo : /, "").replace(" d'Open-Meteo", ""); if (e?.enAttente) attenteMeteoListeOu = true; } catch (x) { souciMeteoListeOu = x instanceof TypeError ? souciReseau() : x.message; }
    if (n !== tourListeOu) return; remplirListeOu(); if (souciMeteoListeOu) break;
  }
  if (n === tourListeOu && !souciMeteoListeOu && listeVisibleOu()) await releveBasOu(liste.map(x => x.m));      // vent à 1 500 ou 2 000 m : les points de vallée, seulement s'ils servent
  if (n === tourListeOu) coursMeteoListeOu = false;
}
/* Un massif s'étend sur des dizaines de kilomètres : on garde le milieu (médiane) et l'écart entre ses points.
   zones : un bilan par point (331). La médiane et l'écart se calculent ici, à partir d'elles. */
function resumeListeOu(x, periode) {
  const b = bilanMassif(x.m, periode); if (!b) return null; const z = b.zones?.length ? b.zones : [b];
  const etendue = (c, zz = z) => { const l = zz.map(q => q[c]).filter(v => v != null).sort((a, b) => a - b), n = l.length; return n ? { mil: (l[(n - 1) >> 1] + l[n >> 1]) / 2, min: l[0], max: l[n - 1] } : null; };
  const variable = b.dirTexte ? /^variable/.test(b.dirTexte) : b.dirAccord != null && (typeof b.dirAccord === "number" ? b.dirAccord < LISTE_OU_ACCORD_DIR : b.dirAccord === false || b.dirAccord === "faible");
  return { neige: etendue("neige"), eau: etendue("eau"), raf: etendue("rafMax"), moyen: etendue("ventMax", b.zonesVent), vallee: b.ventVallee, sousSol: !b.ventVallee && z.every(q => q.sousSol), dir: variable ? "variable" : b.dir || "" };
}
const fourchetteListeOu = (e, ecart) => { const a = Math.round(e.min), b = Math.round(e.max); return b - a >= ecart ? a + " à " + b : String(Math.round(e.mil)); };
const neigeDiteListeOu = e => (e.max > 0 && e.max < 1 ? "< 1" : fourchetteListeOu(e, LISTE_OU_ECART_NEIGE)) + " cm";

/* --- 4. L'ordre : un seul critère. Ce qui n'a pas de donnée va à la fin ; à égalité, le plus proche d'abord --- */
const LISTE_OU_TRIS = { neige: ["Neige", x => x.b?.neige ? -x.b.neige.mil : null], vent: ["Peu de vent", x => x.b?.raf ? x.b.raf.mil : null], sorties: ["Sorties", x => x.s ? -x.s.n : null], distance: ["Distance", x => x.km] };
const triListeOu = () => LISTE_OU_TRIS[reglages.triOu] ? reglages.triOu : "neige", maxListeOu = () => +(reglages.distanceOu ?? 60);
let ordreListeOu = [], toucheListeOu = false, reclasseListeOu = 0, aReclasserListeOu = false;      // toucheListeOu : le doigt est déjà venu dans la liste, elle ne bouge plus toute seule
function ordreVouluListeOu() {
  const l = LISTE_OU_LISTE_MASSIFS.filter(x => !maxListeOu() || x.km <= maxListeOu()), f = LISTE_OU_TRIS[triListeOu()][1]; for (const x of l) { x.b = resumeListeOu(x, periodeOu()); x.s = compterSortiesListeOu(x.m.id); }
  return l.sort((a, b) => { const p = f(a), q = f(b); return (p == null) - (q == null) || p - q || a.km - b.km; });
}
function classerListeOu() {                                                // demandé par l'utilisateur, ou à l'ouverture
  ordreListeOu = ordreVouluListeOu(); toucheListeOu = aReclasserListeOu = false; $("lignesListeOu").replaceChildren(...ordreListeOu.map(x => (x.ligne ||= ligneListeOu(x)).li)); remplirListeOu();
}
// Tout est arrivé : si personne n'a touché la liste, elle se range une fois. Sinon elle reste en place, et un bouton propose de la ranger.
function finirListeOu() {
  const l = ordreVouluListeOu(); aReclasserListeOu = l.length !== ordreListeOu.length || l.some((x, i) => x !== ordreListeOu[i]);
  if (aReclasserListeOu && !toucheListeOu) { classerListeOu(); reclasseListeOu = Date.now(); } else remplirListeOu();
}

/* --- 5. Les lignes : hauteur fixe, seuls les textes changent quand les valeurs arrivent --- */
const LISTE_OU_DIRS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
function ligneListeOu(x) {
  const li = el("li"), b = el("button"), q = {}; for (const r of [["nom", "km", "sorties"], ["neige", "vent", "suite"]]) { const d = el("span", null, "rangee"); for (const c of r) d.append(q[c] = el("span", null, c)); b.append(d); } q.nom.textContent = x.m.nom; li.dataset.massif = x.m.id; li.append(b);
  b.onclick = () => { if (Date.now() - reclasseListeOu < 700) return; ouvrirMassifOu(x.m, revenirListeOu); };      // la liste vient de se ranger sous le doigt : ce toucher visait peut-être un autre massif
  return { li, q };
}
function venirListeOu(r) {                                                 // la neige des 48 h à venir, en très court ; le reste est dans la fiche
  if (!r) return ""; const { neige: n, eau: e } = r;
  return "puis " + (n && n.max >= 1 ? neigeDiteListeOu(n) : e && e.max >= 1 ? "pluie" : !n || !e ? "?" : n.max > 0 ? "< 1 cm" : e.max > .2 ? "< 1 mm" : "sec");
}
const ecrireListeOu = (e, t) => { if (e.textContent !== t) e.textContent = t; };
function remplirListeOu() {
  const per = periodeOu(), vide = coursMeteoListeOu ? "…" : "pas de donnée";
  for (const x of ordreListeOu) {
    const q = x.ligne.q, b = x.b = resumeListeOu(x, per), s = x.s = compterSortiesListeOu(x.m.id);
    ecrireListeOu(q.km, direKm(x.km)); ecrireListeOu(q.neige, b?.neige ? neigeDiteListeOu(b.neige) : "neige : " + vide); q.neige.classList.toggle("sans", !b?.neige);
    const d = b ? LISTE_OU_DIRS.indexOf(b.dir) : -1, force = b?.raf ? "raf. " + fourchetteListeOu(b.raf, LISTE_OU_ECART_RAFALES) : b?.moyen ? "moyen " + fourchetteListeOu(b.moyen, LISTE_OU_ECART_RAFALES) : "", t = [b?.dir || (b && !b.moyen ? "–" : ""), force].filter(Boolean).join(", ") || "vent : " + vide;
    if (q.vent.dataset.t !== t) { q.vent.dataset.t = t; q.vent.textContent = t; q.vent.classList.toggle("sans", !b?.dir && !force); if (d >= 0) q.vent.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 20 20" aria-hidden="true" style="transform:rotate(' + d * 45 + 'deg)"><path d="M10 2v15M4.500 11.500 10 17l5.500-5.500"/></svg>'); }
    ecrireListeOu(q.sorties, !s ? "sorties : " + (coursSortiesListeOu || !sortiesListeOu ? "…" : "non lues") : s.n ? s.n + (s.plein ? "+" : "") + (s.n > 1 ? " sorties, " : " sortie, ") + jourDitListeOu(s.der) : "0 sortie"); q.sorties.classList.toggle("sans", !s?.n);
    ecrireListeOu(q.suite, per[0] === "+" ? "" : venirListeOu(resumeListeOu(x, "+48")));      // période à venir : ce serait deux fois la même chose
  }
  montrerEtatListeOu();
}
function montrerEtatListeOu() {
  const attendus = ordreListeOu.reduce((n, x) => n + pointsListeOu(x).length, 0), dates = ordreListeOu.flatMap(x => pointsListeOu(x).map(p => lireOu(p.lat, p.lon)?.quand)).filter(Boolean), quand = dates.length ? Math.min(...dates) : 0;
  const per = LISTE_OU_PERIODES_DITES[periodeOu()] || "", alt = ", vers " + metres(altitudeOu()), releve = (quand ? ", relevé " + heureDite(quand) : "") + ".", tous = [souciMeteoListeOu && "Open-Meteo : " + souciMeteoListeOu, ...soucisSortiesListeOu].filter(Boolean), sans = !navigator.onLine || tous.some(t => /réseau/.test(t)), soucis = tous.filter(t => !/réseau/.test(t));
  const sansVent = ventManqueDitOu(ordreListeOu.flatMap(pointsListeOu), [altitudeOu()]);
  // En haut, un résumé des choix et une petite ligne : le souci s'il y en a un, sinon d'où partent les distances. Tout le détail est en bas de liste.
  const court = sans ? "Sans réseau" + (quand ? ", relevé " + heureDite(quand) : "") : soucis.length > 1 ? "Des sources ne répondent pas" : soucis[0] || (attenteMeteoListeOu && dates.length < attendus ? "Limite gratuite : la suite arrive" : sansVent);
  const jours = per.replace(/^des /, ""); ecrireListeOu($("resumeListeOu"), jours[0].toUpperCase() + jours.slice(1) + " · " + metres(altitudeOu()) + " · " + (maxListeOu() ? maxListeOu() + " km" : "tout"));
  ecrireListeOu($("alerteListeOu"), court || (coursMeteoListeOu || coursSortiesListeOu ? "Mise à jour…" : "depuis " + (departListeOu?.moi ? "ta position" : "le milieu de la carte"))); $("alerteListeOu").classList.toggle("panne", !!court);
  const vus = Object.values(sortiesListeOu || {}).filter(s => ordreListeOu.some(x => s.ids.includes(x.m.id))).map(s => s.quand);
  ecrireListeOu($("etatListeOu"), (sans ? "Sans réseau. " : soucis.length ? soucis.join(". ") + ". " : "") + "Neige et vent " + per + alt + ", rafales en km/h. Estimation du modèle Météo-France (Open-Meteo)" + releve + (sansVent ? " " + sansVent + "." : modeleVentOu()) + (ordreListeOu.some(x => x.b?.vallee) ? " Massifs plus hauts que " + metres(altitudeOu()) + " : direction lue au-dessus de la vallée." : "") + (ordreListeOu.some(x => x.b?.sousSol) ? " « – » : le sol du massif est plus haut que " + metres(altitudeOu()) + "." : "") + (vus.length ? " Sorties sur 7 jours, relevées " + heureDite(Math.min(...vus)) + "." : ""));
  $("bReclasserListeOu").hidden = !aReclasserListeOu; $("rienListeOu").hidden = !!ordreListeOu.length; ecrireListeOu($("rienListeOu"), "Aucun massif à moins de " + maxListeOu() + " km. Choisis une distance plus grande.");
  for (const b of $("triListeOu").children) b.setAttribute("aria-pressed", b.dataset.tri === triListeOu()); $("periodeListeOu").value = periodeOu(); $("altitudeListeOu").value = altitudeOu(); $("distanceListeOu").value = String(maxListeOu());
}

/* --- 6. Ouvrir, tenir à jour, réagir aux choix --- */
const listeVisibleOu = () => enMassifs() && !$("pSorties").hidden && (!MOBILE.matches || $("panneau").classList.contains("ouvert"));
let numeroListeOu = 0, placeListeOu = 0, ouvertureListeOu = 0;                         // placeListeOu : jusqu'où la liste était défilée ; ouvertureListeOu : heure de la dernière mise en ordre à l'ouverture
async function actualiserListeOu() {                                       // d'abord ce qui est gardé (déjà affiché), puis ce qui manque
  const n = ++numeroListeOu, l = [...ordreListeOu]; await Promise.all([chargerSortiesListeOu(l), chargerMeteoListeOu(l)]); if (n === numeroListeOu && listeVisibleOu()) finirListeOu(); else if (n === numeroListeOu) remplirListeOu();
}
async function ouvrirListeOu() {                                      // revenir d'une fiche ou de la carte : même ordre, même endroit ; après 10 min, on repart à neuf
  if (Date.now() - ouvertureListeOu > 600000 || !ordreListeOu.length) { choisirDepartListeOu(); await lireSortiesListeOu(); classerListeOu(); ouvertureListeOu = Date.now(); placeListeOu = 0; } montrerDepartListeOu(); $("pSorties").scrollTop = placeListeOu; actualiserListeOu();
}
function revenirListeOu() { garderReglage("genreSorties", "massifs"); reglerGenre(); MOBILE.matches ? ouvrirFeuille("pSorties") : montrer("pSorties"); }      // pour la carte (333) et la fiche (334)
$("pSorties").addEventListener("scroll", () => { if (listeVisibleOu() && $("pSorties").scrollTop !== placeListeOu) { placeListeOu = $("pSorties").scrollTop; toucheListeOu = true; } }, { passive: true });
$("lignesListeOu").addEventListener("pointerdown", () => { toucheListeOu = true; });
{ // les commandes
  for (const [id, [nom]] of Object.entries(LISTE_OU_TRIS)) { const b = el("button", nom); b.dataset.tri = id; b.onclick = () => { garderReglage("triOu", id); classerListeOu(); }; $("triListeOu").append(b); }
  for (const p of PERIODES_OU) $("periodeListeOu").append(new Option(p.nom, p.id)); for (const m of ALTITUDES_OU) $("altitudeListeOu").append(new Option(metres(m), m)); for (const [v, t] of LISTE_OU_DISTANCES) $("distanceListeOu").append(new Option(t, v));
  $("periodeListeOu").onchange = () => choisirPeriodeOu($("periodeListeOu").value); $("altitudeListeOu").onchange = () => choisirAltitudeOu(+$("altitudeListeOu").value);      // la carte suit : 331 prévient tout le monde (« ou:change »)
  $("distanceListeOu").onchange = () => { garderReglage("distanceOu", +$("distanceListeOu").value); classerListeOu(); actualiserListeOu(); };
  $("bDepartListeOu").onclick = meTrouverListeOu; $("bReclasserListeOu").onclick = () => { classerListeOu(); $("pSorties").scrollTop = 0; }; $("bChoixListeOu").onclick = () => { const o = $("choixListeOu").hidden; $("choixListeOu").hidden = !o; $("bChoixListeOu").setAttribute("aria-expanded", o); }; $("bCarteListeOu").onclick = () => { if (MOBILE.matches) fermerFeuille(); ouvrirCarteOu(null, revenirListeOu); }; $("noteListeOu").append(" ", boutonInfo("massifsOu"));
  if (typeof ouvrirCarteOu !== "function") { $("bCarteListeOu").remove(); $("rangListeOu").style.gridTemplateColumns = "minmax(0,1fr)"; }      // le bouton « carte » n'existe que si la carte neige et vent (333) est là
}
let minuterieListeOu, altitudeVueListeOu = null;
document.addEventListener("ou:change", () => { if (!ordreListeOu.length) return; if (!listeVisibleOu()) { ouvertureListeOu = 0; return; } classerListeOu(); const a = altitudeOu(); if (a === altitudeVueListeOu) return; altitudeVueListeOu = a; coursMeteoListeOu = true; remplirListeOu(); clearTimeout(minuterieListeOu); minuterieListeOu = setTimeout(actualiserListeOu, 500); });      // seule l'altitude demande de nouvelles valeurs
document.addEventListener("ou:donnees", () => { if (!listeVisibleOu()) return; remplirListeOu(); if (!coursMeteoListeOu && !coursSortiesListeOu) finirListeOu(); });      // des valeurs peuvent venir plus tard : 331 attend la minute suivante, ou la carte en a demandé
addEventListener("online", () => { if (listeVisibleOu()) actualiserListeOu(); }); addEventListener("offline", () => { if (listeVisibleOu()) montrerEtatListeOu(); }); document.addEventListener("visibilitychange", () => { if (!document.hidden && listeVisibleOu()) actualiserListeOu(); });
carte.on("moveend", () => { if (MOBILE.matches || !listeVisibleOu() || departListeOu?.moi) return; clearTimeout(minuterieListeOu); minuterieListeOu = setTimeout(() => { choisirDepartListeOu(); classerListeOu(); actualiserListeOu(); }, 1000); });      // sur PC, la carte bouge à côté de la liste
// Rien n'est lu ni demandé tant que la liste n'est pas à l'écran
{ let avant = false; const voir = () => { const oui = listeVisibleOu(); if (oui && !avant) { altitudeVueListeOu = altitudeOu(); ouvrirListeOu(); } avant = oui; }, o = new MutationObserver(voir); o.observe($("pSorties"), { attributes: true, attributeFilter: ["hidden", "class"] }); o.observe($("panneau"), { attributes: true, attributeFilter: ["class"] }); }
