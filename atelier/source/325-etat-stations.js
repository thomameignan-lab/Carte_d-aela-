/* ======================================================================
   17d. ÉTAT DES STATIONS DE SKI ALPIN : remontées et pistes ouvertes, telles que la station les publie.
   GitHub lit chaque bulletin trois fois par jour (atelier/ski_de_fond.js) et range le résultat dans fond.json, à côté du ski de fond. L'appli lit ce fichier d'abord.
   Pour ajouter une station : une ligne dans STATIONS_ALPIN, avec l'adresse de son bulletin et la fonction qui le lit. Sans fonction, l'étiquette affiche « ? » et le lien.
   Avant d'ajouter une station : regarder son robots.txt et ses mentions légales. Plusieurs interdisent la reprise de leurs chiffres (liste dans BRANCHEMENTS.md).
   ====================================================================== */
const BULLETIN = "https://bulletinv3.lumiplan.pro/bulletin.php?station=";      // bulletin public commun à beaucoup de stations
const STATIONS_ALPIN = [                                            // position de l'étiquette : posée à la main, au kilomètre près
  { id: "lans-en-vercors", nom: "Lans-en-Vercors", pos: [45.116, 5.609], url: BULLETIN + "lans-en-vercors&lang=fr&isSoir=false", lire: h => lireLumiplanAlpin(h) },
  { id: "autrans-meaudre", nom: "Autrans-Méaudre, les deux sites", pos: [45.126, 5.529], url: BULLETIN + "autrans-meaudre&lang=fr&isSoir=false", lire: h => lireLumiplanAlpin(h) },
  { id: "gresse-en-vercors", nom: "Gresse-en-Vercors", pos: [44.890, 5.548], url: "https://gresse-en-vercors.fr/ouverture-des-pistes-ski-alpin-hauteur-de-neige/", lire: h => lireGresseAlpin(h) },
  { id: "les-saisies", nom: "Les Saisies", pos: [45.763, 6.545], url: BULLETIN + "les-saisies&lang=fr&isSoir=false;isMarge=false", lire: h => lireLumiplanAlpin(h) },
  { id: "la-clusaz", nom: "La Clusaz", pos: [45.904, 6.424], url: BULLETIN + "la-clusaz&lang=fr&isSoir=false", lire: h => lireLumiplanAlpin(h) },
  { id: "praz-de-lys-sommand", nom: "Praz de Lys Sommand", pos: [46.142, 6.602], url: BULLETIN + "praz-lys-sommand&lang=fr&isSoir=false", lire: h => lireLumiplanAlpin(h) },
  { id: "devoluy", nom: "Le Dévoluy", pos: [44.665, 5.935], url: BULLETIN + "super-devoluy&lang=fr&isSoir=false", lire: h => lireLumiplanAlpin(h) },
  // Autour de Grenoble, sans lecture possible ou permise : seulement le lien vers la page de la station
  { id: "chamrousse", nom: "Chamrousse", pos: [45.125, 5.875], url: "https://www.chamrousse.com/ouverture-piste-remontee-alpin-nordique.html" },
  { id: "les-7-laux", nom: "Les 7 Laux", pos: [45.262, 6.008], url: "https://www.les7laux.com/hiver/ski-alpin-nordique-autres-glisses/ski/infos-pistes/" },
  { id: "le-collet", nom: "Le Collet", pos: [45.407, 6.124], url: "https://www.lecollet.com/hiver/skier/infos-pistes/" },
  { id: "villard-correncon", nom: "Villard-de-Lans, Corrençon", pos: [45.046, 5.566], url: "https://www.villarddelans-correnconenvercors.com/live/info-pistes/" },
  { id: "alpe-d-huez", nom: "L'Alpe d'Huez", pos: [45.091, 6.069], url: "https://skipass.alpedhuez.com/hiver/meteo-et-ouvertures-en-direct/" },
  { id: "les-2-alpes", nom: "Les 2 Alpes", pos: [45.007, 6.122], url: "https://www.les2alpes.com/hiver/live/etat-des-pistes-en-live/" },
];
// LECTURE DES STATIONS (repère pour atelier/ski_de_fond.js : tout ce qui suit sert aussi au relevé fait par GitHub)
function dateBulletin(texte, maintenant = Date.now()) {              // « Mis à jour le 28/12/2026 à 10:49 », ou seulement le jour. Rend {} si la date manque ou n'est pas possible
  const m = /Mise? à jour\s*(?:le)?\s*:?\s*(?:le)?\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4}|\d{2})(?:\s*(?:à|-)?\s*(\d{1,2})\s*[:h]\s*(\d{2}))?/i.exec(texte); if (!m) return {};
  const d = new Date(+m[3] + (m[3].length === 2 ? 2000 : 0), m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)); if (d.getMonth() !== m[2] - 1 || d - maintenant > 86400000) return {};
  return { maj: d.getTime(), ...(m[4] ? {} : { majJour: true }) };
}
// Bulletin Lumiplan : en haut, le nombre officiel suit son icône (« 11 /12 » après LIFTS.svg). On reprend ce nombre-là, car certaines stations détaillent une piste en plusieurs lignes.
function lireLumiplanAlpin(html) {
  const d = new DOMParser().parseFromString(html, "text/html"); d.querySelectorAll("script,style,noscript,template").forEach(x => x.remove());
  const w = d.createTreeWalker(d.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), suites = [], etats = { opened: 0, scheduled: 0 }; let remontee = false;
  while (w.nextNode()) {
    const n = w.currentNode; if (n.nodeType === 3) { if (suites.length) suites[suites.length - 1][1] += n.data; continue; } if (n.localName !== "img") continue;
    const u = n.getAttribute("src") || n.getAttribute("data-src") || "", type = /\/type\/([A-Z_]+)\.svg/.exec(u)?.[1], etat = /lp_runway_trail_(opened|scheduled)/.exec(u)?.[1]; suites.push([type, ""]);
    if (type) remontee = type !== "LIFTS" && /LIFT|GONDOLA|CARPET|TOW|TRAM|CABLE|FUNI/.test(type); else if (etat && remontee) { etats[etat]++; remontee = false; }
  }
  const compte = icone => { for (const [type, t] of suites) { const m = type === icone && /^\D*(\d+)\s*\/\s*(\d+)(?!\s*\/)/.exec(t); if (m && +m[2] > 0 && +m[1] <= +m[2]) return [+m[1], +m[2]]; } return null; };
  const remontees = compte("LIFTS"), pistes = compte("DOWNHILL_SKIING"); return remontees || pistes ? { remontees, pistes, ...(etats.scheduled > etats.opened ? { prevues: true } : {}), ...dateBulletin(textePage(html)) } : null;
}
function grilleTableau(table) {                                      // les cases du tableau, à leur vraie colonne même quand une case couvre plusieurs lignes
  const g = []; [...table.rows].forEach((r, y) => { g[y] ||= []; let x = 0; for (const c of r.cells) { while (g[y][x] !== undefined) x++; for (let i = 0; i < Math.max(1, c.rowSpan); i++) for (let k = 0; k < Math.max(1, c.colSpan); k++) (g[y + i] ||= [])[x + k] = i || k ? "" : c.textContent.replace(/\s+/g, " ").trim(); x += Math.max(1, c.colSpan); } }); return g.slice(0, table.rows.length).map(l => Array.from(l, x => x ?? ""));
}
const etatOuvert = x => /^ouvert/i.test(x || "") ? true : /^ferm/i.test(x || "") ? false : null;      // ni l'un ni l'autre : on ne compte pas la ligne
// Gresse-en-Vercors : deux pages de la commune, un tableau rempli à la main. On retrouve les colonnes par leur titre.
function lireGresseAlpin(html) {
  for (const table of new DOMParser().parseFromString(html, "text/html").querySelectorAll("table")) {
    const g = grilleTableau(table), y = g.findIndex(l => /^appareils/i.test(l[0]) && l.some(x => /^pistes?$/i.test(x))); if (y < 0) continue;
    const cp = g[y].findIndex(x => /^pistes?$/i.test(x)), er = g[y].findIndex(x => /^ouverture/i.test(x)), ep = g[y].findIndex((x, i) => i > cp && /^ouverture/i.test(x)); if (er < 0 || er > cp || ep < 0) return null;
    const compter = (nom, etat) => { const l = g.slice(y + 1).filter(c => c[nom]).map(c => etatOuvert(c[etat])).filter(x => x !== null); return l.length >= 3 ? [l.filter(Boolean).length, l.length] : null; }, remontees = compter(0, er), pistes = compter(cp, ep);
    return remontees || pistes ? { remontees, pistes, ...dateBulletin(textePage(html)) } : null;
  } return null;
}
function lireGresseFond(html) {
  for (const table of new DOMParser().parseFromString(html, "text/html").querySelectorAll("table")) {
    const g = grilleTableau(table), y = g.findIndex(l => l.some(x => /^distance/i.test(x)) && l.some(x => /^ouverture/i.test(x))); if (y < 0) continue;
    const cd = g[y].findIndex(x => /^distance/i.test(x)), ce = g[y].findIndex(x => /^ouverture/i.test(x)), l = g.slice(y + 1).map(c => [etatOuvert(c[ce]), parseFloat((c[cd] || "").replace(",", "."))]).filter(x => x[0] !== null); if (l.length < 3) return null;
    const somme = q => Math.round(q.reduce((a, x) => a + x[1], 0) * 10) / 10, km = l.every(x => x[1] > 0); return { ouvertes: l.filter(x => x[0]).length, pistes: l.length, ...(km ? { km: somme(l.filter(x => x[0])), kmTotal: somme(l) } : {}), ...dateBulletin(textePage(html)) };
  } return null;
}
// FIN DE LA LECTURE DES STATIONS (repère pour atelier/ski_de_fond.js)

/* AFFICHAGE : une étiquette par station, mêmes couleurs que le ski de fond, avec des coins carrés. Le soir, on garde le dernier relevé de la journée avec son heure. */
const relevesStations = new Map(), etiquettesStations = L.layerGroup(), essaisStations = new Map();
function garderStations(tous, ecrire = true) {                        // garde le relevé le plus récent de chaque station
  let neuf = false; for (const [id, g] of Object.entries(tous || {})) if (Number.isFinite(g?.quand) && g.e && (relevesStations.get(id)?.quand || 0) < g.quand) { relevesStations.set(id, g); neuf = true; }
  if (neuf) { peindreStations(); if (ecrire) reserve.ecrire("fichiers", "stationsjour", Object.fromEntries(relevesStations)).catch(() => {}); }
}
const releveStation = s => { const g = relevesStations.get(s.id); return g && joursDepuis(g.quand) <= 1 ? g : null; }, vieuxStation = e => !!e.maj && joursDepuis(e.maj) > JOURS_VIEUX_FOND;
function peindreStations() {
  for (const m of etiquettesStations.getLayers()) {
    const e = releveStation(m.station)?.e, c = e && (e.remontees || e.pistes), t = c ? c.join("/") : "?", w = Math.max(28, 16 + t.length * 8); m.setIcon(L.divIcon({ className: "", iconSize: [w, 24], html: '<div class="domaineFond stationAlpin" style="background:' + (c && !vieuxStation(e) ? palierFond(c[0] / c[1]) : "#6b7785") + '">' + t + "</div>" }));
    if (m.isPopupOpen()) m.getPopup().update();
  }
}
function ficheStation(s) {                                           // la bulle, avec les mêmes lignes que la fiche d'un domaine de fond
  const g = releveStation(s), e = g?.e, z = el("div", null, "ficheStation"), dl = el("dl"), a = el("a", "Voir la page de la station"), fiche = (k, v) => v && dl.append(el("dt", k), el("dd", v)), sur = c => c && c[0] + " sur " + c[1]; a.href = s.url; a.target = "_blank"; a.rel = "noopener"; z.append(el("b", s.nom), el("div", "Ski alpin"));
  if (e) {
    fiche("Relevé", heureReleve(g.quand)); fiche(e.prevues ? "Remontées prévues" : "Remontées ouvertes", sur(e.remontees)); fiche(e.prevues ? "Pistes prévues" : "Pistes ouvertes", sur(e.pistes)); fiche("Bulletin", e.maj && (e.majJour ? ilYA(e.maj) : heureReleve(e.maj))); z.append(dl);
    if (vieuxStation(e)) z.append(el("p", "Attention, bulletin ancien : " + jourCourt(e.maj) + " (" + ilYA(e.maj) + ").")); else if (!enJournee(Date.now()) || joursDepuis(g.quand)) z.append(el("p", "C'est l'état relevé dans la journée, pas celui de maintenant."));
  } else z.append(el("p", s.lire ? "Pas de relevé récent." : "L'état du jour se lit seulement sur le site de la station."));
  z.append(el("small", e ? "Source : bulletin de la station, affiché tel quel. " : ""), a); return z;
}
async function rafraichirStation(s) {                                // appli Android, en journée : une lecture directe si le relevé a plus d'une demi-heure
  const t = Date.now(); if (!s.lire || !window.Android || !navigator.onLine || !enJournee(t) || t - Math.max(relevesStations.get(s.id)?.quand || 0, essaisStations.get(s.id) || 0) < DUREE_FOND) return; essaisStations.set(s.id, t);
  try { const rep = await fetch(s.url, { signal: AbortSignal.timeout?.(20000) }), e = rep.ok && s.lire(await rep.text()); if (e) garderStations({ [s.id]: { quand: Date.now(), e } }); } catch { /* on garde le relevé de GitHub */ }
}
async function chargerStations() {
  if (!etiquettesStations.getLayers().length) for (const s of STATIONS_ALPIN) { const m = L.marker(s.pos, { title: "Station : " + s.nom, autoPanOnFocus: false, zIndexOffset: 310 }); m.station = s; m.bindPopup(() => ficheStation(s), { minWidth: 220, maxWidth: 236, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [60, 84] }).on("popupopen", () => rafraichirStation(s)); etiquettesStations.addLayer(m); }
  peindreStations(); etiquettesStations.addTo(carte); if (!relevesStations.size) garderStations(await reserve.lire("fichiers", "stationsjour").catch(() => null), false); await lireRelevesFond(); bientotStations(0);
}
/* Les chiffres arrivent seuls, sans toucher l'étiquette : on lit le bulletin des stations à l'écran dont le relevé a plus d'une demi-heure, deux à la fois.
   rafraichirStation garde ses règles : appli Android, réseau, en journée, et jamais deux lectures de la même station en moins d'une demi-heure. */
let minuterieStations, lectureStations = false;
function bientotStations(attente = 700) { clearTimeout(minuterieStations); minuterieStations = setTimeout(rafraichirVisibles, attente); }
async function rafraichirVisibles() {
  if (lectureStations || document.hidden || !carte.hasLayer(etiquettesStations)) return; lectureStations = true; const c = carte.getCenter(), file = STATIONS_ALPIN.filter(s => s.lire && carte.getBounds().pad(.15).contains(s.pos)).sort((a, b) => c.distanceTo(a.pos) - c.distanceTo(b.pos));
  const un = async () => { while (file.length) await rafraichirStation(file.shift()); }; try { await Promise.all([un(), un()]); } finally { lectureStations = false; }
}
carte.on("moveend", () => bientotStations()); setInterval(() => bientotStations(0), 300000); document.addEventListener("visibilitychange", () => document.hidden || bientotStations());
stationsAlpin.on("add", chargerStations).on("remove", () => etiquettesStations.remove()); if (carte.hasLayer(stationsAlpin)) chargerStations();
