/* ======================================================================
   5a. LIGNES À SUIVRE : itinéraires de ski IGN, chemins IGN, chemins OpenStreetMap
   Chaque source forme un réseau : des nœuds reliés par des arêtes. Les réseaux sont raccordés là où ils se touchent.
   Entre deux points posés sur ces lignes, on cherche le chemin le plus court (algorithme de Dijkstra).
   ====================================================================== */
const wfs = (couche, champs) => zone => fetch(IGN + "wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=" + MAX_TRONCONS + "&TYPENAMES=" + couche + (champs ? "&PROPERTYNAME=" + champs : "") + "&BBOX=" + zone.join(",") + ",EPSG:4326")
  .then(rep => { if (!rep.ok) throw new Error(rep.status); return rep.json(); })
  .then(j => ({ complet: j.features.length < MAX_TRONCONS, lignes: j.features.filter(f => f.geometry && !/autorout|bretelle|maritime/i.test(f.properties.nature || "")).flatMap(f =>
    (f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates]).map((coords, i) => ({ id: (f.properties.cleabs || f.id) + "/" + i, coords, type: typeLigne(f.properties.nature), delicat: f.properties.passage_delicat }))) }));
async function osm([o, s, e, n]) {
  const q = `[out:json][timeout:25];(way[highway~"^(path|track|footway|steps|bridleway|cycleway|service|unclassified|residential|living_street|tertiary|secondary)$"](${s},${o},${n},${e});way["piste:type"="skitour"](${s},${o},${n},${e}););out geom;`;
  const stop = new AbortController(), fin = setTimeout(() => stop.abort(), DELAI_OSM); let echec; const premierRate = new Promise(ok => { echec = ok; });
  const demander = async (serveur, i) => {
    if (i) await Promise.race([premierRate, pause(RELAIS_OSM * i, stop.signal)]); if (stop.signal.aborted) throw new Error("arrêt");
    try { const rep = await fetch(serveur + "?data=" + encodeURIComponent(q), { signal: stop.signal }); if (!rep.ok) throw new Error(rep.status);
      const j = await rep.json(); if (j.remark && !j.elements.length) throw new Error("saturé");           // le serveur répond « OK », mais n'a pas fini
      return { complet: !j.remark, lignes: j.elements.filter(w => w.geometry).map(w => ({ id: "osm" + w.id, type: typeLigne(w.tags?.highway || "path"), coords: w.geometry.map(p => [p.lon, p.lat]) })) };
    } catch (e) { echec(); throw e; }
  };
  try { return await Promise.any(SERVEURS_OSM.map(demander)); } catch { /* aucun n'a répondu */ } finally { clearTimeout(fin); stop.abort(); }
  throw new Error("osm");
}
const RESEAUX = {
  ski:     { nom: "Ski de rando", charger: wfs(COUCHE_ITINERAIRES), zoom: 13, couleur: "#8a1fb8", actif: true },
  chemins: { nom: "Chemins IGN", charger: wfs("BDTOPO_V3:troncon_de_route", "cleabs,nature,geometrie"), zoom: 14, couleur: "#00796b", actif: true },
  osm:     { nom: "OpenStreetMap", charger: osm, zoom: 14, couleur: "#0277bd", actif: false },
};
const noeuds = new Map();        // clé -> { cle, res, lat, lon, voisins: Map(clé -> coût) }
const MAILLE = 0.003, grille = new Map();   // arêtes rangées par petits carrés, pour trouver vite la plus proche
const RACCORD = 15, COUT_RACCORD = 30;      // deux réseaux à moins de 15 m sont reliés ; changer de réseau « coûte » 30 m
carte.createPane("itineraires").style.zIndex = 390;
const rendu = L.canvas({ pane: "itineraires", padding: .3 });
const styleLigne = { renderer: rendu, pane: "itineraires", interactive: false };
const lignesDelicates = L.polyline([], { ...styleLigne, color: "#c0182b", weight: 4, dashArray: "3 8" }), tracesDelicates = [];
for (const id in RESEAUX) {
  const r = RESEAUX[id]; r.actif = reglages["suivre-" + id] ?? r.actif; r.vus = new Set(); r.zones = []; r.traces = []; r.aRaccorder = [];
  r.dessin = L.polyline([], { ...styleLigne, color: r.couleur, weight: id === "ski" ? 4 : 2.5, opacity: id === "ski" ? .8 : .7 });
  const b = el("button", r.nom); b.style.setProperty("--c", r.couleur); b.setAttribute("aria-pressed", r.actif);
  b.onclick = () => { r.actif = !r.actif; garderReglage("suivre-" + id, r.actif); b.setAttribute("aria-pressed", r.actif); chargerItineraires(); };
  $("sources").append(b);
}
function noeud(res, lon, lat) {
  const cle = res + lat.toFixed(6) + "," + lon.toFixed(6);
  let n = noeuds.get(cle); if (!n) { noeuds.set(cle, n = { cle, res, lat, lon, voisins: new Map() }); RESEAUX[res].aRaccorder.push(n); } return n;
}
function lier(a, b, plus = 0) { const d = carte.distance([a.lat, a.lon], [b.lat, b.lon]) + plus; a.voisins.set(b.cle, d); b.voisins.set(a.cle, d); }
function ajouterLigne(res, { id, coords, type, delicat }) {
  const r = RESEAUX[res]; if (r.vus.has(id)) return; r.vus.add(id);
  const trace = coords.map(c => [c[1], c[0]]); trace.type = type; (delicat ? tracesDelicates : r.traces).push(trace);
  for (let i = 1; i < coords.length; i++) {
    const a = noeud(res, coords[i - 1][0], coords[i - 1][1]), b = noeud(res, coords[i][0], coords[i][1]); if (a === b) continue;
    lier(a, b); const ar = [a, b], m = v => Math.floor(v / MAILLE);
    for (let x = m(Math.min(a.lon, b.lon)); x <= m(Math.max(a.lon, b.lon)); x++) for (let y = m(Math.min(a.lat, b.lat)); y <= m(Math.max(a.lat, b.lat)); y++) {
      const k = x + "," + y; if (!grille.has(k)) grille.set(k, []); grille.get(k).push(ar);
    }
  }
}
// Point le plus proche d'une position sur les réseaux demandés, à moins de maxi mètres
function plusProche(lat, lon, maxi, accepte = res => RESEAUX[res].actif) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 111200, m = v => Math.floor(v / MAILLE); let mieux = null, dMin = maxi;
  for (let x = m(lon - maxi / kx); x <= m(lon + maxi / kx); x++) for (let y = m(lat - maxi / ky); y <= m(lat + maxi / ky); y++) for (const [a, b] of grille.get(x + "," + y) || []) {
    if (!accepte(a.res)) continue;
    const ax = (a.lon - lon) * kx, ay = (a.lat - lat) * ky, dx = (b.lon - lon) * kx - ax, dy = (b.lat - lat) * ky - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d <= dMin) { dMin = d; mieux = { a, b, lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) }; }
  }
  return mieux;
}
function raccorder() {                                // relie les réseaux entre eux là où ils se touchent
  for (const [de, vers] of [["ski", ["chemins", "osm"]], ["osm", ["chemins"]]]) for (const n of RESEAUX[de].aRaccorder) {
    if (de === "osm" && n.voisins.size === 2) continue;       // OpenStreetMap : bouts et croisements seulement
    n.lies ??= new Set();
    for (const v of vers) { if (n.lies.has(v)) continue; const p = plusProche(n.lat, n.lon, RACCORD, res => res === v); if (!p) continue;
      const j = { cle: "j" + v + n.cle, res: v, lat: p.lat, lon: p.lon, voisins: new Map() }; noeuds.set(j.cle, j); lier(j, p.a); lier(j, p.b); lier(j, n, COUT_RACCORD); n.lies.add(v); }
  }
}
let aRelier = false;                                  // des lignes neuves restent à raccorder aux autres réseaux (fait au moment de tracer)
function chargerReseau(id, vue) {                     // charge un réseau autour de la vue ; suivi et couche de carte partagent la même demande
  const r = RESEAUX[id]; if (r.enCours?.z.contains(vue)) return r.enCours.p;
  const z = vue.pad(.2), zone = [z.getWest(), z.getSouth(), z.getEast(), z.getNorth()].map(v => +v.toFixed(4));
  const p = r.charger(zone).then(({ lignes, complet }) => {
    for (const l of lignes) ajouterLigne(id, l); r.dessin.setLatLngs(r.traces); if (id === "ski") lignesDelicates.setLatLngs(tracesDelicates);
    if (complet) r.zones.push(z); aRelier = true; repeindreSentiers(); return complet;
  }).finally(() => { if (r.enCours?.p === p) r.enCours = null; });
  r.enCours = { z, p }; return p;
}
let chargement = Promise.resolve(), numeroSuivi = 0;
const direSuivi = t => { $("etatIti").textContent = t; };
let centreLignes = null;                              // en 3D, on peut toucher un versant loin du centre : on charge alors autour du doigt
function vueLignes() {                                // zoom et cadre où chercher les lignes, à plat comme en 3D
  if (!carte3D) return { zoom: carte.getZoom(), vue: carte.getBounds() };
  const z = Math.round(carte3D.getZoom() + 1), c = centreLignes || carte3D.getCenter(), p = carte.project([c.lat, c.lng], z), b = $("carte3D"), d = L.point(b.clientWidth, b.clientHeight).multiplyBy(.55);
  return { zoom: z, vue: L.latLngBounds(carte.unproject(p.subtract(d), z), carte.unproject(p.add(d), z)) };
}
async function chargerItineraires() {                 // charge les lignes de la zone affichée
  const actifs = Object.entries(RESEAUX).filter(([, r]) => r.actif), visible = enDessin && mode === "suivre", n = ++numeroSuivi;
  for (const id in RESEAUX) visible && RESEAUX[id].actif ? RESEAUX[id].dessin.addTo(carte) : RESEAUX[id].dessin.remove();
  visible && RESEAUX.ski.actif ? lignesDelicates.addTo(carte) : lignesDelicates.remove(); peindreLignes3D();
  if (!enDessin) return;
  if (mode === "droit") return direSuivi("Touche la carte : ligne droite entre les points");
  if (mode === "libre") return direSuivi("Un doigt dessine, deux doigts déplacent la carte");
  if (!actifs.length) return direSuivi("Choisis au moins une source à suivre");
  const { zoom, vue } = vueLignes();
  const possibles = actifs.filter(([, r]) => zoom >= r.zoom); if (!possibles.length) return direSuivi("Zoome pour suivre les lignes");
  await injecterLignes(vue); if (n !== numeroSuivi) return;
  const aCharger = !navigator.onLine ? [] : possibles.filter(([, r]) => !r.zones.some(q => q.contains(vue))), soucis = [];
  if (aCharger.length) direSuivi("Chargement des lignes…");
  const travail = Promise.all(aCharger.map(async ([id, r]) => {
    try { if (!await chargerReseau(id, vue)) soucis.push(r.nom + " incomplet, zoome"); }
    catch { soucis.push(r.nom + " ne répond pas"); }
  })).then(() => { if (aRelier) { aRelier = false; raccorder(); } });
  chargement = travail; await travail; if (n !== numeroSuivi) return; peindreLignes3D();
  const enAttente = actifs.filter(([, r]) => zoom < r.zoom).map(([, r]) => r.nom);
  if (!navigator.onLine && !possibles.some(([, r]) => r.zones.some(q => q.intersects(vue)))) return direSuivi("Hors ligne : pas de ligne téléchargée ici");
  direSuivi(soucis.length ? soucis.join(", ") : enAttente.length ? "Zoome encore pour : " + enAttente.join(", ") : "Touche les lignes de couleur pour les suivre");
}
let minuterieIti;
carte.on("zoomend", () => { if (enDessin && mode !== "libre") rafraichirPoignees(); });
carte.on("moveend", () => { clearTimeout(minuterieIti); minuterieIti = setTimeout(chargerItineraires, 400); });

function accrocher(pos) {                             // colle la position du doigt à la ligne voisine
  if (mode !== "suivre") return [pos.lat, pos.lng];
  if (carte3D) { const p = plusProche(pos.lat, pos.lng, Math.min(ACCROCHE_METRES, ACCROCHE_PIXELS * metresParPixel3D(pos))); return p ? [p.lat, p.lon] : [pos.lat, pos.lng]; }
  const q = carte.containerPointToLatLng(carte.latLngToContainerPoint(pos).add([ACCROCHE_PIXELS, 0]));
  const p = plusProche(pos.lat, pos.lng, Math.min(ACCROCHE_METRES, carte.distance(pos, q)));
  return p ? [p.lat, p.lon] : [pos.lat, pos.lng];
}
/* Chemin le long des réseaux entre deux points. Renvoie les points intermédiaires, ou null s'il vaut mieux une ligne droite.
   - les deux points sont sur une ligne : on suit les lignes de l'un à l'autre ;
   - un seul est sur une ligne (on vient d'un tracé en ligne droite ou à main levée, ou on quitte l'itinéraire) : on suit la ligne,
     et on rejoint l'autre point tout droit depuis l'endroit le plus pratique. */
const COUT_HORS_LIGNE = 2;          // 100 m hors des lignes « coûtent » autant que 200 m en les suivant
function chemin(p, q) {
  let A = plusProche(p[0], p[1], 3), B = plusProche(q[0], q[1], 3); if (!A && !B) return null;
  const envers = !A; if (envers) { [A, B] = [B, A]; [p, q] = [q, p]; }                // on part toujours d'un point posé sur une ligne
  const dist = (n, x) => carte.distance([n.lat, n.lon], [x[0], x[1]]), direct = carte.distance([p[0], p[1]], [q[0], q[1]]);
  if (B && A.a === B.a && A.b === B.b) return [];
  const couts = new Map(), avant = new Map(), faits = new Set(), tas = [];
  const pousser = (c, n) => { tas.push([c, n]); let i = tas.length - 1; while (i) { const j = (i - 1) >> 1; if (tas[j][0] <= tas[i][0]) break; [tas[i], tas[j]] = [tas[j], tas[i]]; i = j; } };
  const tirer = () => { const haut = tas[0], fin = tas.pop(); if (tas.length) { tas[0] = fin; let i = 0; for (;;) { let m = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < tas.length && tas[j][0] < tas[m][0]) m = j; if (m === i) break; [tas[i], tas[m]] = [tas[m], tas[i]]; i = m; } } return haut; };
  for (const n of [A.a, A.b]) { const c = dist(n, p); couts.set(n.cle, c); pousser(c, n); }
  let fin = null, total = B ? direct * 5 + 1000 : direct * COUT_HORS_LIGNE;
  while (tas.length) {
    const [c, n] = tirer(); if (c >= total) break; if (faits.has(n.cle)) continue; faits.add(n.cle);
    if (!B || n === B.a || n === B.b) { const t = c + dist(n, q) * (B ? 1 : COUT_HORS_LIGNE); if (t < total) { total = t; fin = n; } }
    for (const [cle, d] of n.voisins) { const v = noeuds.get(cle); if (RESEAUX[v.res].actif && c + d < (couts.get(cle) ?? Infinity)) { couts.set(cle, c + d); avant.set(cle, n); pousser(c + d, v); } }
  }
  if (!fin) return null;
  const via = []; for (let n = fin; n; n = avant.get(n.cle)) via.unshift([n.lat, n.lon]);
  return envers ? via.reverse() : via;
}

