/* ======================================================================
   11. VUE 3D : les couches affichées et les traces, posées sur le relief
   ====================================================================== */
/* D'où viennent les altitudes, de la plus fine à la moins fine. Ce qui manque dans l'une est complété par la suivante. */
const RELIEF_LIDAR  = "IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G";                  // MNT LiDAR HD de l'IGN
const RELIEF_MNS    = "IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G";                  // MNS LiDAR HD : le dessus des arbres et des bâtiments
const RELIEF_IGN    = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES";                                    // MNT RGE ALTI de l'IGN
const RELIEF_MONDE  = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";    // relief mondial, hors de France
const ZOOM_RELIEF = 17, ZOOM_LIDAR_MINI = 12, ZOOM_MONDE = 13;   // en vue large, le LiDAR n'apporte rien et serait lent à calculer
const DELAI_RELIEF = 15000, RELIEFS_A_LA_FOIS = 8, MAX_RELIEFS_VUS = 400;   // l'IGN calcule chaque relief à la demande : 15 s d'attente au plus (30 s pour un grand carré), 8 demandes à la fois
let carte3D = null, relief = 1, surface = [0, 1, 2].includes(reglages.surface3D) ? reglages.surface3D : 1,  comptes3D = { lidar: 0, trous: 0 };      // surface : 0 relief IGN, 1 sol nu LiDAR HD (MNT), 2 dessus des arbres et bâtiments (MNS)
// Lit une image de carte ; si l'on est plus près que son zoom maximal, renvoie la partie à agrandir
async function morceauImage(url, zMin, zMax, z, x, y, secours, verifierVide) {
  if (z < zMin) return null; const e = Math.max(0, z - zMax), n = 2 ** e; let p;
  const plusHaut = async pleine => { const q = await imageDuDessus(url, zMin, z - e, x >> e, y >> e, pleine); if (!q) return null; const t = uneToile(q).k; return { img: t, sx: (x % n) * 256 / n, sy: (y % n) * 256 / n, s: 256 / n }; };
  try { const img = await createImageBitmap(await chercherBlob(L.Util.template(url, { z: z - e, x: x >> e, y: y >> e }))); p = { img, sx: (x % n) * img.width / n, sy: (y % n) * img.height / n, s: img.width / n }; }
  catch (err) { const q = secours && await plusHaut(); if (q) return q; throw err; }
  if (verifierVide && z - e >= 16 && toileVide(uneToile({ img: p.img, sx: 0, sy: 0, s: p.img.width }).g)) return await plusHaut(true) || p;
  return p;
}
let melange3D = [];                                              // photo des couches affichées à l'ouverture de la vue 3D
function preparerMelange() {
  melange3D = ordre.filter(id => id !== "toponymes" && active(id) && carte.hasLayer(cartes[id].couche)).reverse().map(id => ({ def: COUCHES[id], couche: cartes[id].couche, fondu: id === "pentes" ? fonduPentes(cartes[id].curseur.value / 100) * (pentesALEncre() ? .55 : 1) : cartes[id].curseur.value / 100, encre: id === "pentes" && pentesALEncre(), ombre: cartes[id].ombre ? cartes[id].ombre.value / 100 : 0, teinte: cartes[id].couche.options?.teinte }));
  if (!active("soleil") && !active("photohiver") && !melange3D.some(m => m.def.ombrage)) {            // sans ombrage, le relief se devine à peine : on en ajoute un, juste au-dessus du fond de carte
    const id = surface === 2 ? "mnshd" : surface ? "mnthd" : "mnt", i = melange3D.findIndex(m => !m.def.fond); melange3D.splice(i < 0 ? melange3D.length : i, 0, { def: COUCHES[id], couche: cartes[id].couche, fondu: .6, ombre: cartes[id].ombre.value / 100 });
  }
}
async function carreMelange(z, x, y, nu, arret) {                   // nu : laisse vide ce qui manque, pour le panorama ; arret : prévient quand le carré est sorti de l'écran
  const k = document.createElement("canvas"); k.width = k.height = 256; const g = k.getContext("2d"); g.fillStyle = "#e9eef2"; g.fillRect(0, 0, 256, 256);
  arret?.addEventListener("abort", () => equipeHiver.bientot(), { once: true }); const parts = await Promise.all(melange3D.map(async m => {
    if (suiteEnPlan(m.def) && z > m.def.zoomMax + 1) { const q = COUCHES[m.def.suite], p = await morceauImage(q.url, 0, q.zoomMax, z, x, y).catch(() => null); if (p) return [p]; }      // le relief demande un zoom de plus que la carte à plat
    if (m.def.url) return [await morceauImage(m.def.url, m.def.zoomMin || 0, m.def.zoomMax, z, x, y, !m.def.osm, m.def.verifierVide).then(p => p && m.def.retouche ? retoucher(m.def.retouche, p, Math.min(z, m.def.zoomMax)) : p).catch(() => null)];
    if (m.def.neige) return Promise.all(m.couche.getLayers().map(c => carreHiver(c.options, z, x, y, arret && (() => !arret.aborted), false, !nu).then(img => ({ img, sx: 0, sy: 0, s: 256 })).catch(() => null)));
    if (m.def.satellite) return Promise.all(m.couche.getLayers().map(c => morceauImage(c._url, 9, 14, z, x, y).catch(() => null)));
    if (m.def.sentiers) return [{ img: m.couche.createTile({ x, y, z }), sx: 0, sy: 0, s: 512 }];
    if (m.def.reseau && m.couche.image) return [{ img: m.couche.createTile({ x, y, z }), sx: 0, sy: 0, s: 256 }];
    return [];
  })); if (arret?.aborted) throw new DOMException("arrêt", "AbortError");
  const fonds = melange3D.map((m, i) => m.def.fond ? parts[i] : null).filter(Boolean), absent = fonds.length > 0 && !fonds.some(l => l.some(Boolean)); if (absent) { if (!nu) { noterManque("carte", z, x, y);      // les jumelles le disent elles-mêmes
      g.strokeStyle = "#c3ced8"; g.lineWidth = 12; for (let i = -256; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 256); g.lineTo(i + 256, 0); g.stroke(); } } }
  if (!absent && !nu) { carresPoses3D.add([z, x, y].join("/")); if (carresPoses3D.size > 3000) carresPoses3D.clear(); if (!$("manque3D").hidden) bientotManque3D(); }
  if (!absent && !nu && manques3D.length) { const n = manques3D.length; manques3D = manques3D.filter(m => m.cle !== [z, x, y].join("/")); if (n !== manques3D.length) bientotManque3D(); }      // ce carré manquait : le voilà
  if (absent && nu) return null;
  parts.forEach((l, i) => { g.globalAlpha = melange3D[i].fondu; g.globalCompositeOperation = melange3D[i].def.ombrage ? "multiply" : melange3D[i].encre ? "darken" : "source-over"; for (const p of l) if (p) { let q = p; if (melange3D[i].ombre || melange3D[i].teinte) { const t = document.createElement("canvas"); t.width = t.height = 256; const h = t.getContext("2d", { willReadFrequently: true }); h.drawImage(p.img, p.sx, p.sy, p.s, p.s, 0, 0, 256, 256); adoucirOmbres(h, 256, 256, melange3D[i].ombre); teinter(h, 256, 256, melange3D[i].teinte); q = { img: t, sx: 0, sy: 0, s: 256 }; } g.drawImage(q.img, q.sx, q.sy, q.s, q.s, 0, 0, 256, 256); } });
  return createImageBitmap(k);
}
const lire3D = url => chercherBlob(url).then(b => b.arrayBuffer());
const convertir = (Tableau, a, f) => { const n = a.length, t = new Tableau(n); for (let i = 0; i < n; i++) t[i] = f(a[i]); return t; };      // comme Tableau.from(a, f), mais bien plus rapide
const altitudeOk = v => v > -500 && v < 9000;                    // les trous valent -9999 ou -99999

let enCours3D = 0; const attente3D = [];
async function chacunSonTour(f) { if (enCours3D >= RELIEFS_A_LA_FOIS) await new Promise(ok => attente3D.push(ok)); enCours3D++; try { return await f(); } finally { enCours3D--; attente3D.shift()?.(); } }

/* Altitudes IGN d'un morceau de carte de 256 x 256 points. Deux accélérations :
   - les morceaux voisins demandés en même temps partent en une seule demande (bloc = 2 ou 4 morceaux de côté) ;
   - un morceau déjà reçu reste dans le téléphone, même appli fermée. */
const lotsRelief = new Map(), reliefsVus = new Set(), cleVu = (couche, z, x, y) => ["vu", couche === RELIEF_LIDAR ? "lidar" : couche === RELIEF_MNS ? "mns" : "ign", z, x, y].join("/");
reservePrete.then(() => { for (const c of clesHorsLigne) if (c.startsWith("vu/")) { reliefsVus.add(c); clesHorsLigne.delete(c); } });
async function altitudesIGN(couche, z, x, y, bloc = 2) {
  await reservePrete; const cle = cleVu(couche, z, x, y);
  if (reliefsVus.has(cle)) { const b = await reserve.lire("images", cle).catch(() => null); if (b) { reliefsVus.delete(cle); reliefsVus.add(cle); return convertir(Float32Array, new Int16Array(b), v => v / 10 + 2400); } }
  const k = [couche, z, Math.floor(x / bloc), Math.floor(y / bloc), bloc].join("/"); let lot = lotsRelief.get(k);
  if (!lot) { lot = { liste: [] }; lotsRelief.set(k, lot); lot.recu = pause(25).then(() => { lotsRelief.delete(k); return demanderLot(couche, z, lot.liste, bloc); }); }      // 25 ms : le temps que les voisins s'ajoutent
  lot.liste.push([x, y]); const a = (await lot.recu)?.get(x + "/" + y) || null;
  if (a && bloc === 2 && a.every(altitudeOk) && !reliefsVus.has(cle)) {                                    // gardé à 10 cm près
    reliefsVus.add(cle); reserve.ecrire("images", cle, convertir(Int16Array, a, v => Math.round((v - 2400) * 10)).buffer).catch(() => reliefsVus.delete(cle));
    if (reliefsVus.size > MAX_RELIEFS_VUS) { const vieux = [...reliefsVus].slice(0, 40); vieux.forEach(c => reliefsVus.delete(c)); reserve.effacer("images", vieux).catch(() => {}); }
  }
  return a;
}
async function demanderLot(couche, z, liste, bloc) {
  const xs = liste.map(c => c[0]), ys = liste.map(c => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), nx = Math.max(...xs) - x0 + 1, ny = Math.max(...ys) - y0 + 1;
  try { const b = await demanderAltitudes(couche, z, x0, y0, nx, ny), sortie = new Map();
    // Le service range les lignes à pas de latitude constant, la carte non : on va chercher la bonne ligne
    const latG = j => Math.atan(Math.sinh(Math.PI - 2 * Math.PI * j / 2 ** z)), haut = latG(y0), bas = latG(y0 + ny);
    for (const [x, y] of liste) { const a = new Float32Array(65536); for (let j = 0; j < 256; j++) { const l = Math.min(ny * 256 - 1, Math.max(0, Math.floor((haut - latG(y + (j + .5) / 256)) / (haut - bas) * ny * 256))) * nx * 256 + (x - x0) * 256; a.set(b.subarray(l, l + 256), j * 256); } sortie.set(x + "/" + y, a); }
    return sortie;
  } catch (e) {
    if (nx * ny === 1 || !/^\d+$/.test(e.message)) return null;      // le service refuse le grand carré : un par un
    const sortie = new Map(); await Promise.all(liste.map(async c => { const m = await demanderLot(couche, z, [c], bloc); if (m) sortie.set(c.join("/"), m.get(c.join("/"))); })); return sortie;
  }
}
// Demande en degrés (EPSG:4326) : en EPSG:3857, le service répète une ligne sur deux.
const demanderAltitudes = (couche, z, x, y, nx, ny) => chacunSonTour(async () => {
  const lat = j => Math.atan(Math.sinh(Math.PI - 2 * Math.PI * j / 2 ** z)) * 180 / Math.PI, lon = i => i / 2 ** z * 360 - 180, stop = new AbortController(), minuterie = setTimeout(() => stop.abort(), DELAI_RELIEF * (nx * ny > 4 ? 2 : 1));
  try {
    const rep = await fetch(IGN + "wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=normal&CRS=EPSG:4326&WIDTH=" + 256 * nx + "&HEIGHT=" + 256 * ny + "&FORMAT=" + encodeURIComponent("image/x-bil;bits=32") + "&LAYERS=" + couche + "&BBOX=" + [lat(y + ny), lon(x), lat(y), lon(x + nx)].join(","), { signal: stop.signal });
    if (!rep.ok) throw new Error(rep.status); const b = await rep.arrayBuffer(); if (b.byteLength !== 262144 * nx * ny) throw new Error("500"); return new Float32Array(b);
  } finally { clearTimeout(minuterie); }
});
// Relief mondial : décodé, puis agrandi en douceur si l'on est plus près que son zoom maximal
// Agrandit en douceur une partie d'un morceau d'altitudes (e = nombre de zooms d'écart)
function agrandirAltitudes(a0, e, x, y) {
  const n = 2 ** e, a = (i, j) => a0[Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))], sortie = new Float32Array(65536);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const u = ((x % n) * 256 + i + .5) / n - .5, v = ((y % n) * 256 + j + .5) / n - .5, i0 = Math.floor(u), j0 = Math.floor(v), du = u - i0, dv = v - j0;
    sortie[j * 256 + i] = (a(i0, j0) * (1 - du) + a(i0 + 1, j0) * du) * (1 - dv) + (a(i0, j0 + 1) * (1 - du) + a(i0 + 1, j0 + 1) * du) * dv;
  }
  return sortie;
}
// Relief téléchargé : altitudes brutes, rangées par morceaux de zoom 10 à 14
const ZOOM_RELIEF_RESERVE = 14, cleRelief = (z, x, y) => "relief/" + z + "/" + x + "/" + y;
async function altitudesReserve(z, x, y) {
  for (let e = Math.max(0, z - ZOOM_RELIEF_RESERVE); z - e >= 10; e++) { const c = cleRelief(z - e, x >> e, y >> e); if (!clesHorsLigne.has(c)) continue; const b = await reserve.lire("images", c).catch(() => null); if (!b) continue;
    const q = new Int16Array(b), a = convertir(Float32Array, q, v => (v >> 1) / 4 + 3000), sortie = e ? agrandirAltitudes(a, e, x, y) : a, n = 2 ** e;
    sortie.lidar = (i, j) => q[Math.floor(((y % n) * 256 + j + .5) / n) * 256 + Math.floor(((x % n) * 256 + i + .5) / n)] & 1;      // ce point vient-il du LiDAR HD ?
    return sortie; }
  return null;
}
async function altitudesMonde(z, x, y) {
  const e = Math.max(0, z - ZOOM_MONDE), n = 2 ** e, img = await createImageBitmap(new Blob([await lire3D(L.Util.template(RELIEF_MONDE, { z: z - e, x: x >> e, y: y >> e }))]));
  const k = document.createElement("canvas"); k.width = k.height = 256; const g = k.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0); const p = g.getImageData(0, 0, 256, 256).data;
  const a = new Float32Array(65536); for (let i = 0; i < 65536; i++) a[i] = p[4 * i] * 256 + p[4 * i + 1] + p[4 * i + 2] / 256 - 32768;
  return e ? agrandirAltitudes(a, e, x, y) : a;
}
// Fabrique un morceau de relief : l'altitude de chaque point est codée dans les couleurs d'une image (format « terrarium »)
const reliefsPrets = new Map(); let altitudeMoyenne = 0;          // sert à boucher un trou sans créer de falaise
async function tuileRelief(fin, z, x, y) {
  const cle = [fin, z, x, y].join("/"); if (reliefsPrets.has(cle)) return createImageBitmap(reliefsPrets.get(cle));
  let alt = null, sur = true;
  if (fin === 2 && z >= ZOOM_LIDAR_MINI) { alt = await altitudesIGN(RELIEF_MNS, z, x, y); if (!alt) sur = false; if (alt && alt.every(altitudeOk)) comptes3D.mns = (comptes3D.mns || 0) + 1; else comptes3D.sol = (comptes3D.sol || 0) + 1; }
  if ((!alt || !alt.every(altitudeOk)) && (!navigator.onLine || clesHorsLigne.has(cleRelief(z, x, y)))) { const b = await altitudesReserve(z, x, y); if (b) comptes3D.lidar++; if (!alt) alt = b; else if (b) for (let i = 0; i < alt.length; i++) if (!altitudeOk(alt[i])) alt[i] = b[i]; }
  const incomplet = () => !alt || !alt.every(altitudeOk), completer = b => { if (!alt) alt = b; else if (b) for (let i = 0; i < alt.length; i++) if (!altitudeOk(alt[i])) alt[i] = b[i]; };
  if (incomplet() && fin && z >= ZOOM_LIDAR_MINI) { const b = await altitudesIGN(RELIEF_LIDAR, z, x, y); if (!b) sur = false; completer(b); if (incomplet()) comptes3D.trous++; else comptes3D.lidar++; }
  if (incomplet()) { const b = await altitudesIGN(RELIEF_IGN, z, x, y); if (!b) sur = false; completer(b); }
  if (incomplet()) completer(navigator.onLine ? await altitudesMonde(z, x, y).catch(() => null) : await mondeOuMoins(z, x, y));
  if (incomplet()) { completer(await altitudesReserve(z, x, y)); sur = false; }
  const connues = alt ? alt.filter(altitudeOk) : []; if (!connues.length) noterManque("relief", z, x, y); if (connues.length) altitudeMoyenne = connues.reduce((a, b) => a + b, 0) / connues.length;
  const d = coderRelief(alt);
  if (sur) { reliefsPrets.set(cle, d); if (reliefsPrets.size > 200) reliefsPrets.delete(reliefsPrets.keys().next().value); }   // gardé en mémoire, sauf si une source n'a pas répondu
  reliefsDefinitifs.set(cle, d); if (reliefsDefinitifs.size > 150) reliefsDefinitifs.delete(reliefsDefinitifs.keys().next().value); return createImageBitmap(d);
}
/* Affichage sans à-coups. Si le LiDAR HD tarde :
   - un morceau plus large est déjà là : le moteur le garde affiché en attendant, rien à faire ;
   - rien n'est encore là (ouverture, zone nouvelle) : on montre le relief mondial, puis on remplace ce seul morceau, une fois le geste fini. */
const reliefsDefinitifs = new Map(), PATIENCE_RELIEF = 350; let aRemplacer = [], minuterieRelief;
const parentConnu = (fin, z, x, y) => { for (let e = 1; e <= 5; e++) if (reliefsDefinitifs.has([fin, z - e, x >> e, y >> e].join("/"))) return true; return false; };
async function reliefRapide(fin, z, x, y) {
  const fait = reliefsDefinitifs.get([fin, z, x, y].join("/")); if (fait) return createImageBitmap(fait);
  const fine = tuileRelief(fin, z, x, y); if (parentConnu(fin, z, x, y)) return fine;
  const simple = altitudesMonde(z, x, y).catch(() => null), vite = await Promise.race([fine, pause(PATIENCE_RELIEF)]); if (vite) return vite;
  const alt = await Promise.race([fine.then(() => null), simple]); if (!alt) return fine;
  const vue = carte3D; fine.then(() => { if (carte3D === vue && fin === surface) { aRemplacer.push({ z, x, y }); remplacerReliefs(); } }, () => {});
  return createImageBitmap(coderRelief(alt));
}
function remplacerReliefs() {
  clearTimeout(minuterieRelief); minuterieRelief = setTimeout(() => { if (!carte3D || !aRemplacer.length) return; if (carte3D.isMoving()) return remplacerReliefs(); const l = aRemplacer; aRemplacer = []; carte3D.refreshTiles("relief", l); }, 200);
}
// Au repos, la caméra ne suit plus le sol : quand un relief plus fin arrive, le terrain se précise mais la vue ne bouge pas.
// Le moteur se recale tout seul à la fin du geste suivant. (_elevationFreeze : réglage interne de MapLibre 5.24.)
const tenirCamera = () => { if (carte3D) carte3D._elevationFreeze = true; };
const lacherCamera = () => { carte3D._elevationFreeze = false; carte3D.once("idle", tenirCamera); };
function coderRelief(alt) {
  const d = new ImageData(256, 256), p = d.data;
  for (let i = 0; i < 65536; i++) { const v = (alt && altitudeOk(alt[i]) ? alt[i] : altitudeMoyenne) + 32768; p[4 * i] = v >> 8; p[4 * i + 1] = v & 255; p[4 * i + 2] = (v - Math.floor(v)) * 256; p[4 * i + 3] = 255; }
  return d;
}
const adresseRelief = () => ["relief://" + surface + "/{z}/{x}/{y}"];
function annoncerRelief() {
  manques3D = []; $("manque3D").hidden = true; const m = carte3D; carte3D.off("moveend", bientotManque3D); carte3D.on("moveend", bientotManque3D); carte3D.once("idle", () => { if (m !== carte3D) return; if (!$("manque3D").hidden) { $("etat3D").textContent = ""; return; }
    $("etat3D").textContent = (!surface || (!comptes3D.lidar && !comptes3D.trous && !comptes3D.sol && !comptes3D.mns) ? "Relief IGN" : surface === 2 && comptes3D.sol ? (!comptes3D.mns ? "Arbres non mesurés ici (pas de MNS) : terrain nu (MNT)" : "Terrain et arbres (MNS), complété par le terrain nu (MNT)") : surface === 2 ? "Terrain, arbres et bâtiments (MNS LiDAR HD)" : !comptes3D.lidar ? "LiDAR HD indisponible ici : relief IGN" : comptes3D.trous ? "Relief LiDAR HD, complété par endroits" : "Relief LiDAR HD") + ". " + (MOBILE.matches ? "Deux doigts pour incliner et tourner." : "Clic droit et glisser pour incliner et tourner.");
    setTimeout(() => { if (m === carte3D) $("etat3D").textContent = ""; }, 5000); });
}
function chargerMoteur3D() {
  if (window.maplibregl) return; const css = el("style", $("codeCSS3D").textContent), js = el("script", $("code3D").textContent); document.head.append(css, js);
  if (!window.maplibregl) throw new Error("moteur");
  maplibregl.addProtocol("melange", async (p, arret) => ({ data: await carreMelange(...p.url.slice(10).split("/").slice(1).map(Number), false, arret?.signal) }));   // mêmes images que la carte à plat, déjà en mémoire
  maplibregl.addProtocol("soleil", async p => ({ data: await soleil3D(...p.url.slice(9).split("/").slice(1).map(Number)) }));
  maplibregl.addProtocol("relief", async p => { const c = p.url.slice(9).split("/").map(Number); try { const d = await reliefRapide(...c); if (!d) throw new Error("relief"); return { data: d }; } catch (e) { noterManque("relief", ...c); throw e; } });
}
/* DONNÉES NON CHARGÉES : on le dit clairement, à plat comme en 3D. Un morceau rayé est un morceau absent, pas un terrain sans relief. */
const sansReseau = () => !navigator.onLine; var minuterieManque;
const couchesATuiles = id => { const l = [], voir = c => { if (c instanceof L.GridLayer) l.push(c); else c?.eachLayer?.(voir); }; voir(cartes[id].couche); return l; };
function verifierManque() {
  let fond = 0, fondTotal = 0, satellite = "", attend = 0; const autres = [], vue = carte.getPixelBounds(); for (const id of ordre) { if (!active(id) || !carte.hasLayer(cartes[id].couche) || COUCHES[id].sentiers || COUCHES[id].soleil || COUCHES[id].reseau) continue; let rate = 0, total = 0;
    for (const c of couchesATuiles(id)) for (const k in c._tiles || {}) { const t = c._tiles[k], e = 2 ** (carte.getZoom() - t.coords.z) * 256; if (!t.current || (t.coords.x + 1) * e < vue.min.x || t.coords.x * e > vue.max.x || (t.coords.y + 1) * e < vue.min.y || t.coords.y * e > vue.max.y) continue; total++; if (t.el._absent) rate++; if (t.el._attend) attend++; }
    if (COUCHES[id].satellite && (cartes[id].couche.panne || rate && rate >= total / 3)) { satellite = COUCHES[id].nom; if (!total) fond = fondTotal = 1; }
    if (COUCHES[id].fond) { fond += rate; fondTotal += total; } else if (rate && rate >= total / 3) autres.push(COUCHES[id].nom); }
  const b = $("manque"), cause = sansReseau() ? "Pas de réseau : " : satellite ? "Le satellite ne répond pas : " : "Le serveur ne répond pas : ", quoi = satellite ? "« " + satellite + " » ne s'affiche pas ici" : fond ? "carte non chargée " + (fond >= fondTotal * .8 ? "ici" : "par endroits") : autres.length ? autres.slice(0, 2).join(" et ") + (autres.length > 1 ? " non chargées ici" : " non chargé ici") : ""; b.hidden = !quoi && !attend; b.textContent = quoi ? cause + quoi + (sansReseau() ? "" : ". Toucher pour réessayer") : attend ? "Carte d'hiver en préparation : les hachures attendent la neige du satellite" : ""; document.body.classList.toggle("manque", fond > 0);
}
function bientotManque() { clearTimeout(minuterieManque); minuterieManque = setTimeout(() => verifierManque(), 500); }      // fonction, et non constante : la carte d'hiver peut l'appeler dès l'ouverture
const surveillees = new WeakSet(), surveiller = c => { if (!(c instanceof L.GridLayer) || surveillees.has(c)) return; surveillees.add(c); c.on("tileerror", e => { e.tile._absent = true; bientotManque(); }).on("tileload", e => { e.tile._absent = false; bientotManque(); }); };
carte.on("layeradd", e => surveiller(e.layer)); carte.eachLayer(surveiller); carte.on("moveend layerremove", bientotManque);
const reessayerCartes = () => { for (const id of ordre) if (active(id) && cartes[id].couche.panne) cartes[id].couche.verifier?.(); for (const id of ordre) if (active(id)) for (const c of couchesATuiles(id)) if (Object.values(c._tiles || {}).some(t => t.el._absent)) c.redraw(); bientotManque(); };
$("manque").onclick = () => { if (!sansReseau()) reessayerCartes(); };
let manques3D = []; const noterManque = (genre, z, x, y) => { manques3D.push({ genre, cle: genre === "carte" ? [z, x, y].join("/") : "", p: carte.unproject([(x + .5) * 256, (y + .5) * 256], z), r: 40075016 / 2 ** z }); if (manques3D.length > 400) manques3D.splice(0, 200); bientotManque3D(); };
const carresPoses3D = new Set();      // un grand carré manque, mais un plus fin est posé au centre de la vue : rien ne manque à l'écran
const plusFinPose3D = (c, z0) => { for (let z = z0 + 1; z <= 18; z++) { const p = carte.project([c.lat, c.lng], z); if (carresPoses3D.has([z, Math.floor(p.x / 256), Math.floor(p.y / 256)].join("/"))) return true; } return false; };
let minuterieManque3D; const bientotManque3D = () => { clearTimeout(minuterieManque3D); minuterieManque3D = setTimeout(() => {
  if (!carte3D) return; const c = carte3D.getCenter(), pres = manques3D.filter(m => carte.distance(m.p, c) < m.r * .9 && !(m.cle && plusFinPose3D(c, +m.cle.split("/")[0]))), g = new Set(pres.map(m => m.genre)), b = $("manque3D"), attend = !g.size && hiverAttendu3D(); b.hidden = !g.size && !attend; if (attend) { b.textContent = "Carte d'hiver en préparation : elle attend la neige du satellite"; return; }
  b.textContent = !sansReseau() && g.has("carte") && hiverMuet3D() ? "Le satellite ne répond pas : « Carte d'hiver » ne s'affiche pas ici. Toucher pour réessayer" : (sansReseau() ? "Pas de réseau : " : "Le serveur ne répond pas : ") + (g.has("carte") && g.has("relief") ? "carte et relief non chargés ici" : g.has("relief") ? "relief non chargé ici, le terrain semble plat" : "carte non chargée ici") + (sansReseau() ? "" : ". Toucher pour réessayer");
}, 500); };
const reessayer3D = () => { if (!carte3D) return; manques3D = []; hiver3D.muet = 0; $("manque3D").hidden = true; for (const id of ordre) if (active(id) && cartes[id].couche.panne) cartes[id].couche.verifier?.().then?.(() => carte3D && rhabiller3D()); rhabiller3D(); lacherCamera(); carte3D.getSource("relief").setTiles(adresseRelief()); };
$("manque3D").onclick = () => { if (!sansReseau()) reessayer3D(); };
addEventListener("online", () => setTimeout(() => { reessayerCartes(); if (manques3D.length) reessayer3D(); }, 1500)); addEventListener("offline", () => { bientotManque(); bientotManque3D(); });
const ligne3D = (id, pts, couleur, largeur) => ({ id, type: "line", source: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map(p => [p[1], p[0]]) } } }, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": couleur, "line-width": largeur } });
let numeroMelange = 0;
function traces3D(enCours) {                                         // toutes les traces visibles ; enCours = la trace ouverte telle qu'on est en train de la tirer
  const traits = [], blancs = [], forme = pts => ({ type: "LineString", coordinates: pts.map(p => [p[1], p[0]]) }), trait = (pts, c) => traits.push({ type: "Feature", properties: { c }, geometry: forme(pts) });
  for (const t of traces) {
    const pts = t === ouverte ? enCours || points : t.points; if (!t.visible || pts.length < 2) continue; const g = geometrie(pts); blancs.push({ type: "Feature", properties: {}, geometry: forme(g) });
    if (t === ouverte && !enCours && colorer() && profil.length > 1) parCouleur(morceauxColores(profil)).forEach(m => traits.push({ type: "Feature", properties: { c: m.c.couleur }, geometry: { type: "MultiLineString", coordinates: m.morceaux.map(l => l.map(p => [p.lon, p.lat])) } })); else trait(g, t.couleur);
  }
  return { traits, blancs };
}
/* TRACER EN 3D : mêmes points, mêmes boutons et mêmes règles que sur la carte à plat. Seuls le doigt et les poignées passent par le relief. */
let poignees3D = [], bulle3D = null, peinture3D = 0, trait3D = null;
const collection = f => ({ type: "FeatureCollection", features: f });
function peindreTraces3D(enCours) {                                  // au plus une fois par image affichée
  if (!carte3D) return; const m = carte3D; cancelAnimationFrame(peinture3D);
  peinture3D = requestAnimationFrame(() => { if (m !== carte3D || !m.getSource("traits")) return; const { traits, blancs } = traces3D(enCours === points ? null : enCours); m.getSource("blancs").setData(collection(blancs)); m.getSource("traits").setData(collection(traits)); });
}
function peindreLignes3D() {                                         // les lignes qu'on peut suivre
  const src = carte3D?.getSource("lignes"); if (!src) return; const f = [], ajouter = (l, c, d) => { if (l.length) f.push({ type: "Feature", properties: { c, d }, geometry: { type: "MultiLineString", coordinates: l.map(t => t.map(p => [p[1], p[0]])) } }); };
  if (enDessin && mode === "suivre") { for (const id of ["osm", "chemins", "ski"]) if (RESEAUX[id].actif) ajouter(RESEAUX[id].traces, RESEAUX[id].couleur, 0); if (RESEAUX.ski.actif) ajouter(tracesDelicates, "#c0182b", 1); }
  src.setData(collection(f));
}
function metresParPixel3D(pos) {                                     // au loin, un pixel couvre plus de terrain
  const o = carte3D.project([pos.lng, pos.lat]), k = Math.cos(pos.lat * Math.PI / 180), v = [[30 / 111320 / k, 0], [0, 30 / 111200]].map(([x, y]) => { const q = carte3D.project([pos.lng + x, pos.lat + y]); return Math.hypot(q.x - o.x, q.y - o.y); }); return 30 / Math.max(.01, ...v);
}
function toucher3D(x, y) {                                           // l'endroit du relief sous le doigt, ou null dans le ciel
  const p = carte3D.terrain?.pointCoordinate(new maplibregl.Point(x, y))?.toLngLat(); return p && Number.isFinite(p.lat + p.lng) ? L.latLng(p.lat, p.lng) : null;
}
const MAX_POIGNEES_3D = 60;
function poserPoignees3D() {
  const points = pointsTirables();      // trace longue : voir 165
  for (const m of poignees3D) m.remove(); poignees3D = []; if (!carte3D || !enDessin) return;
  const poser = (p, classe, t, tirable) => { const e = el("div"); e.append(pastille(classe, t).createIcon().firstElementChild); if (!tirable) e.style.pointerEvents = "none"; const m = new maplibregl.Marker({ element: e, draggable: tirable, anchor: "center" }).setLngLat([p[1], p[0]]).addTo(carte3D); poignees3D.push(m); return m; };
  const nature = i => i === 0 ? " debut" : i === points.length - 1 ? " fin" : "";
  if (mode === "libre") { for (const i of new Set([0, points.length - 1])) if (points[i]) poser(points[i], "pt" + nature(i), 18, false); return; }
  const c = carte3D.getCenter(), vus = points.map((p, i) => [i, carte.distance([p[0], p[1]], [c.lat, c.lng])]).sort((a, b) => a[1] - b[1]).slice(0, MAX_POIGNEES_3D);   // trace importée : seulement les points les plus proches
  for (const [i] of vus) {
    const p = points[i], remplacer = c => points.map((q, j) => j === i ? c : j === i + 1 ? [q[0], q[1]] : q), m = poser(p, "pt" + nature(i), 18, true); m.getElement().style.zIndex = 2;
    m.on("drag", () => { const l = m.getLngLat(); peindreTraces3D(remplacer([l.lat, l.lng])); });
    m.on("dragend", () => modifier(relier(remplacer(accrocher(m.getLngLat())), i, i + 1)));
    m.getElement().addEventListener("click", e => { e.stopPropagation(); bulle3D?.remove(); const b = el("button", "Supprimer ce point"); b.onclick = () => { bulle3D.remove(); modifier(relier(points.filter((_, j) => j !== i), i)); }; bulle3D = new maplibregl.Popup({ closeButton: false, offset: 16 }).setLngLat([p[1], p[0]]).setDOMContent(b).addTo(carte3D); });
    if (!i) continue; const a = carte3D.project([points[i - 1][1], points[i - 1][0]]), z = carte3D.project([p[1], p[0]]); if (Math.hypot(a.x - z.x, a.y - z.y) <= 60) continue;
    const g = geometrie([points[i - 1], p]), k = g.length >> 1, inserer = c => [...points.slice(0, i), c, [p[0], p[1]], ...points.slice(i + 1)], n = poser([(g[k - 1][0] + g[k][0]) / 2, (g[k - 1][1] + g[k][1]) / 2], "mi", 12, true);
    n.on("drag", () => { const l = n.getLngLat(); peindreTraces3D(inserer([l.lat, l.lng])); });
    n.on("dragend", () => modifier(relier(inserer(accrocher(n.getLngLat())), i, i + 1)));
  }
}
function reglerDessin3D() {                                          // barre de dessin, gestes et lignes : selon qu'on dessine en 3D ou non
  const oui = !!carte3D && enDessin, libre = oui && mode === "libre"; for (const id of ["mini", "outils", "message"]) (carte3D ? $("vue3D") : $("zoneCarte")).append($(id));
  $("trait3D").classList.toggle("actif", libre); if (!oui) { bulle3D?.remove(); bulle3D = null; } if (!carte3D) return;
  carte3D.doubleClickZoom[oui ? "disable" : "enable"](); carte3D.dragPan._mousePan[libre ? "disable" : "enable"]();
  carte3D.dragPan._touchPan._shouldBePrevented = n => n < (libre ? 2 : 1);      // main levée : un doigt dessine, deux doigts déplacent (réglage interne de MapLibre 5.24)
}
function habillerDessin3D() {
  const m = carte3D; let minuterie; reglerDessin3D(); if (enDessin) { chargerItineraires(); poserPoignees3D(); }
  m.on("moveend", () => { if (!enDessin) return; clearTimeout(minuterie); minuterie = setTimeout(() => { if (m === carte3D && enDessin && !trait3D) { chargerItineraires(); if (!poignees3D.some(p => p.getElement().style.pointerEvents === "none" && p._isDragging)) poserPoignees3D(); } }, 400); });
  m.on("click", e => {
    if (!enDessin || mode === "libre" || e.originalEvent.target.closest(".maplibregl-marker,.maplibregl-popup")) return; if (bulle3D?.isOpen()) return;
    const p = toucher3D(e.point.x, e.point.y); if (!p) return dire("Touche la montagne, pas le ciel."); const c = carte3D.getCenter(); if (metresParPixel3D(p) > 8 * metresParPixel3D({ lat: c.lat, lng: c.lng })) return dire("C'est trop loin : rapproche-toi pour poser un point ici."); ajouterPoint(p);
  });
}
// Main levée : le doigt est suivi à l'écran, puis chaque point est posé sur le relief. Un second doigt annule le trait.
{ const boite = $("carte3D"), doigts = new Set(), ou = e => { const b = boite.getBoundingClientRect(); return L.point(e.clientX - b.left, e.clientY - b.top); }, montrer = () => $("trait3D").firstElementChild.setAttribute("points", (trait3D || []).map(p => p.x.toFixed(1) + "," + p.y.toFixed(1)).join(" "));
  boite.addEventListener("pointerdown", e => { if (!carte3D || !enDessin || mode !== "libre" || e.button || e.target.closest(".maplibregl-ctrl")) return; doigts.add(e.pointerId); trait3D = doigts.size > 1 ? null : [ou(e)]; montrer(); }, true);
  addEventListener("pointermove", e => { if (!trait3D || !doigts.has(e.pointerId)) return; const p = ou(e); if (p.distanceTo(trait3D[trait3D.length - 1]) < 4) return; trait3D.push(p); montrer(); });
  for (const fin of ["pointerup", "pointercancel"]) addEventListener(fin, e => {
    if (!doigts.delete(e.pointerId) || !trait3D) return; const brut = trait3D; trait3D = null; montrer(); if (fin === "pointercancel" || !carte3D) return;
    const sol = brut.map(e => { const p = toucher3D(e.x, e.y); return p && { p, e, m: metresParPixel3D(p) }; }).filter(Boolean); if (!sol.length) return dire("Dessine sur la montagne, pas dans le ciel.");
    let der = sol[0]; const garde = [der.p];
    for (const q of sol.slice(1)) if (q.m < 1.6 * der.m && carte.distance(der.p, q.p) < Math.max(150, 4 * der.m * q.e.distanceTo(der.e))) { garde.push(q.p); der = q; }      // le doigt a débordé d'une crête : on ne saute pas sur la montagne de derrière
    const plan = garde.map(p => carte.project(p, 18)), tol = 2 * metresParPixel3D(garde[garde.length >> 1]) / (156543 * Math.cos(garde[0].lat * Math.PI / 180) / 2 ** 18);
    modifier([...points, ...L.LineUtil.simplify(plan, tol).map(q => { const l = carte.unproject(q, 18); return [l.lat, l.lng]; })]);
  });
}
function couches3D() {                                               // du dessous vers le dessus : une image de carte, les traces, les refuges
  preparerMelange(); numeroMelange++; carresPoses3D.clear();
  const { traits, blancs } = traces3D();
  const refuges = carte.hasLayer(groupeRefuges) ? groupeRefuges.getLayers().map(m => { const q = m.getLatLng(); return { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [q.lng, q.lat] } }; }) : [];
  const donnees = f => ({ type: "geojson", data: { type: "FeatureCollection", features: f } }), rond = { "line-cap": "round", "line-join": "round" };
  return { version: 8,
    sources: {
      relief: { type: "raster-dem", tiles: adresseRelief(), encoding: "terrarium", tileSize: 256, maxzoom: ZOOM_RELIEF },        // à 512, le relief était 2 fois plus grossier, sans être plus fluide
      cartes: { type: "raster", tiles: ["melange://" + numeroMelange + "/{z}/{x}/{y}"], tileSize: 256, minzoom: 6, maxzoom: 18, attribution: "© IGN, Copernicus, contributeurs OpenStreetMap, OpenTopoMap (CC-BY-SA)" },
      topo: donnees([]), lignes: donnees([]), blancs: donnees(blancs), traits: donnees(traits), refuges: donnees(refuges), noms: donnees(ombresNoms()), suivi: { type: "geojson", data: traitSuivi() }, alpin: { type: "geojson", data: traitsAlpin() },
    },
    layers: [
      { id: "fond", type: "background", paint: { "background-color": "#e9eef2" } },
      { id: "cartes", type: "raster", source: "cartes", paint: { "raster-fade-duration": 0 } },
      { id: "topoBlanc", type: "line", source: "topo", layout: rond, paint: { "line-color": "#fff", "line-width": 9 } },
      { id: "topo", type: "line", source: "topo", filter: ["==", ["get", "q"], 0], layout: rond, paint: { "line-color": COULEUR_TOPO, "line-width": 5 } },
      { id: "topoAutour", type: "line", source: "topo", filter: ["==", ["get", "q"], 1], paint: { "line-color": COULEUR_TOPO, "line-width": 4, "line-dasharray": [2, 1.6] } },
      { id: "alpinBlanc", type: "line", source: "alpin", layout: rond, paint: { "line-color": "#fff", "line-width": 5, "line-opacity": .7 } }, { id: "alpin", type: "line", source: "alpin", filter: ["==", ["get", "r"], 0], layout: rond, paint: { "line-color": ["get", "c"], "line-width": 3.5 } }, { id: "remontees", type: "line", source: "alpin", filter: ["==", ["get", "r"], 1], paint: { "line-color": "#2b2f36", "line-width": 3, "line-dasharray": [3, 1.2] } },
      { id: "lignes", type: "line", source: "lignes", filter: ["==", ["get", "d"], 0], layout: rond, paint: { "line-color": ["get", "c"], "line-width": 3.5, "line-opacity": .8 } }, { id: "lignesDelicates", type: "line", source: "lignes", filter: ["==", ["get", "d"], 1], paint: { "line-color": ["get", "c"], "line-width": 4, "line-dasharray": [1.2, 1.6] } },
      { id: "blancs", type: "line", source: "blancs", layout: rond, paint: { "line-color": "#fff", "line-width": 8 } },
      { id: "traits", type: "line", source: "traits", layout: rond, paint: { "line-color": ["get", "c"], "line-width": 5 } },
      { id: "suiviBlanc", type: "line", source: "suivi", layout: rond, paint: { "line-color": "#fff", "line-width": 8 } }, { id: "suivi", type: "line", source: "suivi", layout: rond, paint: { "line-color": SUIVI.couleur, "line-width": 5 } },
      { id: "refuges", type: "circle", source: "refuges", paint: { "circle-radius": 6, "circle-color": "#7a4a1e", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } },
      { id: "noms", type: "symbol", source: "noms", filter: FILTRE_NOMS, layout: { "text-field": ["get", "t"], "text-font": ["Roboto, sans-serif"], "text-size": 13.5, "text-line-height": 1.15, "text-anchor": "bottom", "text-offset": [0, -.35], "text-padding": 5, "symbol-sort-key": ["get", "k"], "text-max-width": 11 }, paint: { "text-color": ["match", ["get", "g"], "village", "#7a3300", "col", "#0a4a7a", "#142033"], "text-halo-color": "#fff", "text-halo-width": 2 } },
    ],
    terrain: { source: "relief", exaggeration: relief }, sky: { "sky-color": "#7fb2e0", "horizon-color": "#dfeaf5", "fog-color": "#dfeaf5", "sky-horizon-blend": .6, "horizon-fog-blend": .5, "fog-ground-blend": .8 } };
}
// Tant qu'un morceau de relief n'est pas chargé, MapLibre se fie à un morceau bien plus large, donc à des altitudes lissées : il pouvait juger
// un morceau tout proche « hors de l'écran » et ne jamais le demander (trou bleu au premier plan). On lui donne une marge.
function elargirAltitudes(proto) {
  if (proto.elargi) return; proto.elargi = true; const origine = proto.getMinMaxElevation;
  proto.getMinMaxElevation = function (id) { const m = origine.call(this, id), t = this.tileManager.getSourceTile(id, true); if (m.minElevation != null && t && id.canonical.z - t.tileID.canonical.z > 1 && t.tileID.canonical.z < ZOOM_RELIEF) { m.minElevation -= 1500; m.maxElevation += 1500; } return m; };
}
/* LA VUE 3D S'AFFICHE DANS LA CARTE, sous les mêmes menus qu'à plat (recherche, boutons ronds, barre du bas). Ses réglages sont dans la feuille « Carte ».
   ARRIVÉE EN DOUCEUR : elle se prépare cachée, à plat, au même endroit et à la même échelle que la carte, qui reste affichée en attendant.
   Dès que les images de la carte sont posées, elle prend sa place sans que rien ne bouge, puis s'incline. Le relief se précise ensuite, sans attente. */
let arrivee3D = null, fermeture3D = false, bascule3D = null;         // bascule3D : le geste à deux doigts en cours, qui ouvre la 3D
function marquer3D(oui) { document.body.classList.toggle("en3D", oui); $("b3D").textContent = oui ? "2D" : "3D"; $("b3D").setAttribute("aria-label", oui ? "Revenir à la carte à plat" : "Voir en 3D"); }
function ouvrir3D() {
  if (carte3D) { if (arrivee3D?.montree && apercuTopo && carte.getBounds().pad(.3).intersects(apercuTopo.bornes)) habiller3DTopo(true); return; }      // déjà en 3D : « Voir en 3D » vise le topo
  const geste = bascule3D; bascule3D = null;
  fermerFeuille(); arreterLecture(); const v = $("vue3D"); $("carte").after(v); v.classList.add("bascule"); v.hidden = false;      // dans la carte ; cachée tant qu'elle n'est pas prête
  reliefsDefinitifs.clear(); aRemplacer = []; $("etat3D").textContent = ""; comptes3D = { lidar: 0, trous: 0 };
  try {
    chargerMoteur3D(); const c = carte.getCenter(), plat = Math.min(18, Math.max(8, carte.getZoom() - 1)), loin = Math.min(14.5, Math.max(9, carte.getZoom() - 1)), viseTopo = apercuTopo && carte.getBounds().pad(.3).intersects(apercuTopo.bornes);
    carte3D = new maplibregl.Map({ container: "carte3D", style: couches3D(), center: [c.lng, c.lat], zoom: plat, pitch: 0, maxPitch: 75, minZoom: 8, maxZoom: ZOOM_MAXI - 1, attributionControl: { compact: true }, pixelRatio: Math.min(2, devicePixelRatio), fadeDuration: 0, maxTileCacheSize: 120, refreshExpiredTiles: false });
    signature3D = signer3D();
    carte3D.once("load", () => carte3D && carte3D.setSourceTileLodParams(6, 1.5));   // moins de détail au loin
    carte3D.once("load", () => carte3D && elargirAltitudes(Object.getPrototypeOf(carte3D.terrain)));
    carte3D.on("moveend", tenirCamera); carte3D.once("idle", tenirCamera); carte3D.once("load", bientotNoms3D); carte3D.once("load", poserAlpin3D); carte3D.once("load", placerMoi3D); carte3D.once("load", habillerDessin3D); carte3D.once("load", poserDecor); carte3D.on("moveend", bientotNoms3D);
    carte3D.once("load", () => { $("vue3D").append(barreSoleil); habillerSoleil3D(); }); suivreSoleil3D(carte3D);
    carte3D.on("error", () => {});              // une image manquante n'arrête pas la vue
    brancherMenus3D(carte3D); arriver3D(geste, plat, loin, viseTopo);
    annoncerRelief();
  } catch { fermer3D(true); dire("Cet appareil ne peut pas afficher la 3D."); }
}
function arriver3D(geste, plat, loin, viseTopo) {
  const m = carte3D, v = $("vue3D"), a = arrivee3D = { m, geste, plat, montree: false, annulee: false }; let style = false, repos = false;
  m.once("style.load", () => { style = true; if (viseTopo) habiller3DTopo(!geste); });      // topo ouvert : la trace est posée ; la caméra ne le vise que si l'on arrive par le bouton
  m.once("idle", () => { repos = true; });
  const prete = () => { try { return style && m.isSourceLoaded("cartes") === true; } catch { return false; } }, voir = () => { if (prete()) requestAnimationFrame(a.montrer); };
  a.montrer = () => {
    if (a.montree || a.annulee || m !== carte3D) return; a.montree = true; m.off("render", voir);
    if (!geste && !viseTopo) { const c = carte.getCenter(); m.jumpTo({ center: [c.lng, c.lat], zoom: Math.min(18, Math.max(8, carte.getZoom() - 1)) }); }      // la carte a pu bouger pendant la préparation
    v.classList.add("fondu3D"); v.classList.remove("bascule"); marquer3D(true); bientotReperes3D();
    for (const d of [0, 600]) setTimeout(() => { const s = m === carte3D && v.querySelector(".maplibregl-ctrl-attrib"); if (s) { s.classList.remove("maplibregl-compact-show"); s.removeAttribute("open"); } }, d);      // les sources : repliées sous le petit « i », comme après un premier geste
    setTimeout(() => { v.classList.remove("fondu3D"); if (m === carte3D) redresser2D(true); }, 200);
    if (!geste && !viseTopo) { m.easeTo({ pitch: 55, zoom: loin, duration: 900 }); m.once("moveend", () => { if (m === carte3D) lacherCamera(); }); }      // elle s'incline toute seule ; la caméra suit le sol tant que le relief arrive
    setTimeout(() => { if (m === carte3D && !repos && !$("etat3D").textContent) $("etat3D").textContent = "Chargement du relief…"; }, 1500);
  };
  m.on("render", voir); setTimeout(a.montrer, 1500);                 // réseau lent ou absent : on n'attend pas davantage
}
/* LES MÊMES MENUS EN 3D. La carte à plat reste dessous, cachée. Pour que les menus parlent du bon endroit, elle est recalée sur la vue 3D
   dès qu'on touche un menu. Dans l'autre sens, quand un menu déplace la carte à plat (recherche, position, trace…), la vue 3D la suit. */
let calage3D = false, tailleChangee = 0, signature3D = "", minuterieHabit;
function caler2D() {
  if (!carte3D || !arrivee3D?.montree || viseur) return; const c = carte3D.getCenter(), z = Math.round(carte3D.getZoom() + 1), p = carte.latLngToContainerPoint([c.lat, c.lng]), t = carte.getSize();
  if (z === carte.getZoom() && Math.hypot(p.x - t.x / 2, p.y - t.y / 2) < 2) return;
  calage3D = true; try { carte.setView([c.lat, c.lng], z, { animate: false }); } finally { calage3D = false; }
}
addEventListener("pointerdown", e => { if (carte3D && !e.target.closest?.("#vue3D")) caler2D(); }, true);
carte.on("resize", () => { tailleChangee = Date.now(); });
carte.on("moveend", () => {
  if (!carte3D || calage3D || fermeture3D || !arrivee3D?.montree || viseur) return; if (Date.now() - tailleChangee < 600) return caler2D();      // clavier qui s'ouvre, écran qui tourne : la 3D ne bouge pas
  const c = carte.getCenter(), z = carte.getZoom(), z3 = carte3D.getZoom(), q = carte3D.getCenter(), p = carte.latLngToContainerPoint([q.lat, q.lng]), t = carte.getSize(), meme = Math.round(z3 + 1) === z;
  if (meme && Math.hypot(p.x - t.x / 2, p.y - t.y / 2) < 2) return;
  carte3D.easeTo({ center: [c.lng, c.lat], zoom: meme ? z3 : Math.max(8, z - 1), duration: 600 });
});
function brancherMenus3D(m) {
  let minuterie; brancherReperes3D(m);      // nos repères et nos bulles : voir 195
  m.on("click", e => { if (enDessin || viseur || !arrivee3D?.montree) return; caler2D(); carte.fire("preclick"); if (toucherObjet3D(e)) return; carte.fire("click", { latlng: L.latLng(e.lngLat.lat, e.lngLat.lng) }); });      // toucher la carte : comme à plat (fermer la feuille, météo ici…)
  m.on("dragstart", e => { if (e.originalEvent) carte.fire("dragstart"); });                     // on déplace la vue : elle ne suit plus la position
  m.on("moveend", () => { clearTimeout(minuterie); minuterie = setTimeout(() => { if (m === carte3D && ($("panneau").classList.contains("ouvert") || bande.ouverte || !MOBILE.matches)) caler2D(); }, 400); });
  m.on("pitchend", e => { if (e.originalEvent && m === carte3D && arrivee3D?.montree && !viseur && !enDessin && m.getPitch() < 6) fermer3D(); });      // remise à plat avec deux doigts : retour à la carte
}
// Une couche ajoutée, retirée, un fondu réglé ou une configuration choisie dans la feuille : la vue 3D se rhabille
const signer3D = () => JSON.stringify([surface, active("soleil"), ordre.filter(id => id !== "toponymes" && active(id) && cartes[id]?.couche && carte.hasLayer(cartes[id].couche)).map(id => [id, cartes[id].curseur?.value, cartes[id].ombre?.value, cartes[id].couche.options?.teinte])]);
function bientotRhabiller3D() {
  if (!carte3D) return; clearTimeout(minuterieHabit); minuterieHabit = setTimeout(async () => {
    if (!carte3D || viseur) return; accorderNoms3D(); const s = signer3D(); if (s === signature3D) return; habillerSoleil3D(); rhabiller3D();
    const lentes = ordre.filter(id => active(id) && COUCHES[id].satellite).map(id => cartes[id].couche); if (!lentes.length) return;      // images satellite : il faut d'abord la liste des passages
    await Promise.race([Promise.all(lentes.map(l => l.verifier())), pause(12000)]).catch(() => {}); if (carte3D && s === signature3D) rhabiller3D();
  }, 350);
}
for (const quoi of ["click", "input", "change", "pointerup"]) $("panneau").addEventListener(quoi, bientotRhabiller3D); carte.on("layeradd layerremove", bientotRhabiller3D);
// La vue 3D est dans la carte ; les jumelles la reprennent en plein écran, puis la rendent
new MutationObserver(() => { const v = $("vue3D"), dedans = !!carte3D && !v.classList.contains("viseur"); if (dedans === (v.parentNode === $("zoneCarte"))) return; if (dedans) $("carte").after(v); else $("barre").before(v); carte3D?.resize(); }).observe($("vue3D"), { attributes: true, attributeFilter: ["class"] });
// Choisir une zone se fait sur la carte à plat : on y revient
new MutationObserver(() => { if (carte3D && !viseur && document.body.matches(".cadrage,.contour")) fermer3D(true); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
if (typeof dessinerZoneSorties === "function") { const origine = dessinerZoneSorties; dessinerZoneSorties = function () { if (carte3D && !viseur) fermer3D(true); return origine(); }; }
// Le moteur 3D est préparé d'avance, à un moment calme : le premier passage en 3D ne fait pas attendre
setTimeout(() => { const preparer = () => { try { chargerMoteur3D(); maplibregl.prewarm(); } catch { /* la vue 3D le dira elle-même si elle ne peut pas s'ouvrir */ } }; window.requestIdleCallback ? requestIdleCallback(preparer, { timeout: 4000 }) : preparer(); }, 3500);
// Topo ouvert, en 3D : la trace violette, le départ et le sommet ; la caméra regarde du départ vers le sommet
let reperes3D = []; function habiller3DTopo(viser) {
  if (!carte3D || !apercuTopo) return; const a = apercuTopo, f = [...a.lignes.map(l => [l, 0]), ...a.autour.map(l => [l, 1])].map(([l, q]) => ({ type: "Feature", properties: { q }, geometry: { type: "LineString", coordinates: l.map(p => [p[1], p[0]]) } })), src = carte3D.getSource("topo");
  if (src) src.setData({ type: "FeatureCollection", features: f }); for (const m of reperes3D) m.remove(); reperes3D = a.reperes.map(p => { const e = el("div"); e.style.cssText = "width:0;height:0"; e.append(repereTopo(p)); return new maplibregl.Marker({ element: e, anchor: "center" }).setLngLat([p.pos.lng, p.pos.lat]).addTo(carte3D); });
  if (!viser) return; const d = a.reperes.find(p => p.genre === "depart")?.pos || (a.lignes[0] && L.latLng(a.lignes[0][0])), h = a.reperes.find(p => p.genre === "sommet")?.pos, cap = d && h ? Math.atan2((h.lng - d.lng) * Math.cos(d.lat * Math.PI / 180), h.lat - d.lat) * 180 / Math.PI : 0, b = a.bornes; carte3D.fitBounds([[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]], { padding: { top: 110, left: 40, right: 40, bottom: 170 }, bearing: cap, pitch: 55, maxZoom: 15, duration: 0 });
}
function fermer3D(net) {                                             // net : tout de suite ; sinon la vue se remet à plat, face au nord, et la carte reprend sa place sans à-coup
  const m = carte3D, v = $("vue3D");
  if (net !== true && m && arrivee3D?.montree && !viseur) {
    if (fermeture3D) return; fermeture3D = true; caler2D(); reveiller2D();           // la carte à plat charge déjà ses images dessous
    const finir = () => { if (m !== carte3D || !fermeture3D) return; v.classList.add("fondu3D", "bascule"); setTimeout(() => { if (m === carte3D) fermer3D(true); }, 180); };
    m.easeTo({ pitch: 0, bearing: 0, zoom: Math.round(m.getZoom() + 1) - 1, duration: 450 }); m.once("moveend", finir); setTimeout(finir, 900); return;
  }
  const jamaisVue = !!arrivee3D && !arrivee3D.montree; fermeture3D = false; arrivee3D = null;
  quitterViseur();
  for (const m of reperes3D) m.remove(); reperes3D = []; for (const m of poignees3D) m.remove(); poignees3D = []; trait3D = null; moi3D?.remove(); moi3D = null;
  if (carte3D) { const c = carte3D.getCenter(), z = Math.round(carte3D.getZoom() + 1); carte3D.remove(); carte3D = null; if (!jamaisVue) carte.setView([c.lat, c.lng], z, { animate: false }); }   // libère la mémoire et garde l'endroit
  reglerDessin3D(); if (enDessin) { rafraichir(); chargerItineraires(); }
  reveiller2D(); v.classList.remove("bascule", "fondu3D"); redresser2D(true); v.hidden = true; $("barre").before(v); marquer3D(false);
  $("zoneCarte").append(barreSoleil); if (soleilDepuis3D) { soleilDepuis3D = false; activer("soleil", false); } if (active("soleil")) rafraichirSoleil();
}
$("b3D").onclick = () => carte3D ? fermer3D() : ouvrir3D(); $("bFermer3D").onclick = () => fermer3D();
/* Deux doigts posés sur la carte qui montent ensemble : la carte s'incline sous les doigts. La vue 3D se prépare dessous pendant le geste
   et prend le relais dès qu'elle est prête, au même angle : les doigts continuent alors de l'incliner, elle. Geste trop court : la carte revient à plat.
   Ignoré si les doigts s'écartent ou se rapprochent (zoom), partent de côté (déplacement) ou descendent, et pendant un tracé ou le choix d'une zone. */
function redresser2D(net) {                                          // remet la carte 2D à plat ; net : tout de suite (cachée derrière la 3D)
  const s = $("carte").style; if (!s.transform) return $("zoneCarte").classList.remove("penche");
  s.transition = net ? "" : "transform .25s ease-out"; s.transform = "";
  setTimeout(() => { if (s.transform) return; s.transition = ""; s.transformOrigin = ""; $("zoneCarte").classList.remove("penche"); }, net ? 0 : 260);
}
{ let geste3D = null; const doigts = e => [...e.touches].slice(0, 2).map(t => [t.clientX, t.clientY]), ecart = d => Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]);
  const laSienne = g => arrivee3D && arrivee3D.geste === g && arrivee3D.m === carte3D ? arrivee3D : null;
  const suivre = g => { const a = laSienne(g); if (!a) return; carte3D.jumpTo({ pitch: g.angle, zoom: Math.min(18, a.plat + Math.log2(g.grand)) }); carte3D._elevationFreeze = false; };      // la caméra suit le sol tant que le relief arrive
  const finGeste = () => {
    const g = geste3D; geste3D = null; if (!g?.penche) return; cancelAnimationFrame(g.image); const a = laSienne(g);
    if (a && g.angle >= 20) { suivre(g); lacherCamera(); navigator.vibrate?.(20); setTimeout(a.montrer, 800); return; }      // la 3D reste ; pas encore prête : au plus tard dans 0,8 s
    if (a?.montree) return fermer3D();                               // geste trop court : retour à plat, en douceur
    if (a) a.annulee = true; redresser2D(); setTimeout(() => { if (a && a.m === carte3D) fermer3D(true); }, 270);
  };
  $("carte").addEventListener("touchstart", e => { geste3D = e.touches.length === 2 && !carte3D && $("vue3D").hidden && !document.body.matches(".dessine,.cadrage,.contour") ? { d: doigts(e), t: Date.now() } : null; }, { passive: true, capture: true });
  $("carte").addEventListener("touchmove", e => {
    if (!geste3D) return; if (e.touches.length !== 2) return finGeste();
    const g = geste3D, d = doigts(e), a = g.d, monte = Math.min(...[0, 1].map(i => a[i][1] - d[i][1])), cote = Math.max(...[0, 1].map(i => Math.abs(d[i][0] - a[i][0])));
    const rate = Math.abs(ecart(d) - ecart(a)) > Math.max(40, ecart(a) * .25) || cote > 70 || monte < -20;
    if (!g.penche) {
      if (rate || Date.now() - g.t > 1000) { geste3D = null; return; }
      if (monte < 12) return;
      const z = $("carte").getBoundingClientRect(); Object.assign(g, { penche: true, depart: monte, angle: 0, grand: 1, p: 1.5 * z.height, bas: z.height / 2 });      // p : même perspective que la caméra 3D (champ de vision de 37°)
      $("zoneCarte").classList.add("penche"); const s = $("carte").style; s.transition = ""; s.transformOrigin = "50% 50%";
      bascule3D = g; ouvrir3D();                                     // la vue 3D se prépare dès maintenant
    } else if (rate) { g.angle = 0; return finGeste(); }
    e.stopPropagation();                                             // la carte 2D ne glisse plus sous les doigts : elle s'incline
    const r = (g.angle = Math.max(0, Math.min(60, (monte - g.depart) * .35))) * Math.PI / 180;
    g.grand = Math.max(1, g.p / (g.p * Math.cos(r) + g.bas * Math.sin(r)));            // agrandie juste assez pour que son bord bas reste en bas de l'écran
    if (!laSienne(g)?.montree) $("carte").style.transform = "perspective(" + g.p + "px) rotateX(" + g.angle + "deg) scale(" + g.grand + ")";
    g.image ||= requestAnimationFrame(() => { g.image = 0; suivre(g); });
  }, { passive: true, capture: true });
  for (const f of ["touchend", "touchcancel"]) $("carte").addEventListener(f, finGeste, { passive: true, capture: true }); }
const rhabiller3D = () => { preparerMelange(); numeroMelange++; carresPoses3D.clear(); signature3D = signer3D(); carte3D.getSource("cartes").setTiles(["melange://" + numeroMelange + "/{z}/{x}/{y}"]); };       // redessine les cartes posées sur le relief
$("surface3D").onchange = () => {
  surface = +$("surface3D").value; garderReglage("surface3D", surface); if (!carte3D) return; viserDecor(); rhabiller3D(); aRemplacer = []; lacherCamera();
  comptes3D = { lidar: 0, trous: 0 }; $("etat3D").textContent = "Chargement du relief…"; carte3D.getSource("relief").setTiles(adresseRelief()); annoncerRelief();
};
