/* ======================================================================
   10c. DÉCOR 3D : arbres, bâtiments, remontées, ciel. Un seul calque de dessin, partagé.
   Le SOCLE (ce fichier) découpe le terrain en cases, charge les données au repos, et donne à chaque PARTIE la même lumière, la même brume et la même unité :
   le mètre, compté depuis une origine proche (x vers l'est, y vers le nord, z = altitude x relief).
   Une partie : { nom, maille (zoom des cases), rayon (m), async charger(c), televerser(gl, c), dessiner(gl, scene, cases), oublier(gl, c), preparer(gl), vider(gl) }.
   Facultatif : rayonEco (m, sur données mobiles), pres (true : invisible au-delà de « rayon » de la caméra, donc inutile d'en charger plus loin).
   Pour le téléphone : rien n'est chargé, calculé ni envoyé à la puce graphique pendant un geste (decor.calme), les cases lointaines sont libérées quand la mémoire est pleine, et fluidite.js règle « qualite ».
   ====================================================================== */
const decor = {
  parties: [], actif: reglages.decor3D !== false, gl: null, cases: new Map(), file: [], enCours: 0, qualite: 1, scene: null, o: null, u: 1,
  // limites communes ; fluidite.js les abaisse sur un petit téléphone
  limites: { memoire: 60e6, charges: 3, demandes: 4, octetsParImage: 3e6, rayon: 1 }, octetsFixes: 0, dernierMouvement: -1e9, dernierEnvoi: 0, mesures: { ouverture: 0, premier: 0, complet: 0, objets: 0, demandesObjets: 0, texteObjets: 0 },
  ajouter(p) { this.parties.push(p); return p; },
  // position en mètres dans le repère du décor (z : altitude réelle en mètres, multipliée par l'exagération du relief)
  local(lon, lat, alt = 0) { const w = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0); return [(w.x - this.o.x) / this.u, (this.o.y - w.y) / this.u, alt * relief]; },
  // fabrique un programme WebGL2 ; .u("nom") donne l'adresse d'une variable
  programme(gl, vs, fs, attributs = []) {
    const lire = (g, t) => { const q = gl.createShader(g); gl.shaderSource(q, "#version 300 es\n" + t); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error("décor : " + gl.getShaderInfoLog(q)); return q; };
    const p = gl.createProgram(); gl.attachShader(p, lire(gl.VERTEX_SHADER, "precision highp float;\n" + SCENE_GLSL + vs)); gl.attachShader(p, lire(gl.FRAGMENT_SHADER, "precision highp float;\n" + SCENE_GLSL + LUMIERE_GLSL + fs)); attributs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("décor : " + gl.getProgramInfoLog(p)); const v = new Map(); return { p, u: n => { if (!v.has(n)) v.set(n, gl.getUniformLocation(p, n)); return v.get(n); } };
  },
  // à appeler avant de dessiner avec un programme : remplit les variables communes
  utiliser(gl, prog) { const s = this.scene; gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u("uM"), false, s.m); gl.uniform3fv(prog.u("uCamera"), s.camera); gl.uniform3fv(prog.u("uSoleil"), s.soleil); gl.uniform3fv(prog.u("uLumiere"), s.lumiere); gl.uniform3fv(prog.u("uCiel"), s.ciel); gl.uniform3fv(prog.u("uRebond"), s.rebond); gl.uniform4fv(prog.u("uBrume"), s.brume); gl.uniform1f(prog.u("uNeige"), s.neige); gl.uniform1f(prog.u("uTemps"), s.temps); gl.uniform2fv(prog.u("uEcran"), s.ecran); },
  hasard(n) { let a = (n | 0) + 0x6D2B79F5; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },      // hasard répétable : le même arbre garde la même forme
};
const SCENE_GLSL = "uniform mat4 uM; uniform vec3 uCamera, uSoleil, uLumiere, uCiel, uRebond; uniform vec4 uBrume; uniform float uNeige, uTemps; uniform vec2 uEcran;\n";
// eclairer(couleur, normale, position) : soleil + ciel + lumière renvoyée par le sol, puis brume du lointain. Tout le décor passe par là.
const LUMIERE_GLSL = "vec3 brumer(vec3 c, vec3 p){ float d = length(p - uCamera); return mix(c, uBrume.rgb, 1.0 - exp(-pow(d * uBrume.a, 1.5))); }\nvec3 eclairer(vec3 c, vec3 n, vec3 p){ float s = max(dot(n, uSoleil), 0.0); vec3 l = uLumiere * s + mix(uRebond, uCiel, n.z * .5 + .5); return brumer(c * l, p); }\n";

/* ---------- Ménager le téléphone ---------- */
Object.assign(decor, {
  // la carte a-t-elle bougé il y a moins de 150 ms ? (un doigt posé mais immobile ne compte pas)
  bouge() { return performance.now() - this.dernierMouvement < 150; },
  // attend la fin du geste avant un gros travail ; au bout de 3 s de geste sans arrêt, on laisse passer un peu
  async calme(max = 3000) { const t = performance.now(); while (this.bouge() && performance.now() - t < max) await new Promise(r => setTimeout(r, 60)); },
  // une seule image demandée pour plusieurs arrivées rapprochées : chaque image redessine tout le relief
  redessiner() { this.minuterieImage ||= setTimeout(() => { this.minuterieImage = 0; carte3D?.triggerRepaint(); }, 120); },
  // Données mobiles ou économie de données : seulement le nécessaire autour du centre. reglages.decorDonnees = "plein" ou "econome" force le choix.
  econome() { const r = reglages.decorDonnees; if (r === "plein" || r === "econome") return r === "econome"; const c = navigator.connection; return !!c && (!!c.saveData || c.type === "cellular" || (c.type !== "wifi" && /2g|3g/.test(c.effectiveType || ""))); },
  // relief « Avec arbres (MNS) » : les arbres et les toits sont déjà dans la forme du terrain, on ne les dessine pas une seconde fois
  enDouble: p => surface === 2 && (/^arbres/.test(p.nom) || p.nom === "batiments"),
  rayonDe(p) { return p.eteinte || this.enDouble(p) ? 0 : (this.econome() ? p.rayonEco ?? p.rayon : p.rayon) * (p.pres ? this.limites.rayon : 1); },
  // compte les octets envoyés à la carte graphique pendant f (les fonctions d'envoi sont remplacées le temps de l'appel, puis rendues)
  peser(gl, f) {
    let n = 0; const point = t => ({ [gl.R8]: 1, [gl.RED]: 1, [gl.LUMINANCE]: 1, [gl.ALPHA]: 1 })[t] || 4, compte = { bufferData: a => a[2] === gl.STREAM_DRAW ? 0 : typeof a[1] === "number" ? a[1] : a[4] ? a[4] * a[1].BYTES_PER_ELEMENT : a[1]?.byteLength || 0, texImage2D: a => a[1] ? 0 : (a.length > 6 ? a[3] * a[4] : (a[5]?.width || 0) * (a[5]?.height || 0)) * point(a[2]) * 1.33, texStorage2D: a => a[3] * a[4] * point(a[2]) * (a[1] > 1 ? 1.33 : 1), texStorage3D: a => a[3] * a[4] * a[5] * point(a[2]) * (a[1] > 1 ? 1.33 : 1) };
    for (const k in compte) { const o = gl[k]; gl[k] = function (...a) { n += compte[k](a); return o.apply(gl, a); }; } try { f(); } finally { for (const k in compte) delete gl[k]; } return n;
  },
  // Plafond de triangles pour l'ensemble : 300 000 à qualité 1, 120 000 à .3. Les arbres, dessinés avant les remontées, prennent ce que les autres laissent.
  resteTriangles(s) { return Math.max(0, 43000 + 257000 * s.qualite - s.triangles - (this.apresArbres || 0)); },
  memoire() { let n = this.octetsFixes; for (const q of this.cases.values()) if (q.monte) n += q.poids || 0; return n; },
});
// Demandes d'objets : quelques-unes à la fois
const attenteObjets = []; let objetsEnCours = 0;
async function tourObjets(signal, f) { if (objetsEnCours >= decor.limites.demandes) await new Promise(r => attenteObjets.push(r)); objetsEnCours++; try { if (signal?.aborted) throw new DOMException("arrêt", "AbortError"); return await f(); } finally { objetsEnCours--; attenteObjets.shift()?.(); } }

/* Altitudes du sol et du dessus (arbres, toits), LiDAR HD d'abord. Case de zoom z : 256 x 256 points, ligne 0 au nord. null si rien. Les trous valent moins de -500. */
async function solDecor(z, x, y) { let a = navigator.onLine || reliefsVus.has(cleVu(RELIEF_LIDAR, z, x, y)) ? await altitudesIGN(RELIEF_LIDAR, z, x, y) : null; if (a && a.every(altitudeOk)) return a; for (const f of [() => altitudesReserve(z, x, y), () => altitudesIGN(RELIEF_IGN, z, x, y), () => altitudesMonde(z, x, y)]) { const b = await f().catch(() => null); if (!b) continue; if (!a) a = b; else for (let i = 0; i < 65536; i++) if (!altitudeOk(a[i])) a[i] = b[i]; if (a.every(altitudeOk)) return a; } return a; }
// Un même morceau de relief sert souvent à plusieurs parties (arbres et bâtiments, sol et lacs) : la réponse reste partagée 30 s. Chacun en reçoit une copie, car certains y bouchent les trous.
{ const origine = altitudesIGN, recents = new Map(); altitudesIGN = function (couche, z, x, y, bloc) {
  if ((!carte3D || !decor.actif) && !decorZone.actif) return origine(couche, z, x, y, bloc); const k = couche + "/" + z + "/" + x + "/" + y; let p = recents.get(k);
  if (!p) { p = origine(couche, z, x, y, decorZone.actif ? 4 : bloc); recents.set(k, p); const oublier = () => { if (recents.get(k) === p) recents.delete(k); }; p.then(a => { if (a) setTimeout(oublier, 30000); else oublier(); }, oublier); if (recents.size > 40) recents.delete(recents.keys().next().value); }
  return p.then(a => a && a.slice()); }; }
const dessusDecor = (z, x, y) => altitudesIGN(RELIEF_MNS, z, x, y);
// altitude en un point (u, v de 0 à 1 dans la case, v vers le sud), adoucie entre les 4 voisins
function lireAltitude(a, u, v) { const x = Math.min(254.999, Math.max(0, u * 256 - .5)), y = Math.min(254.999, Math.max(0, v * 256 - .5)), i = x | 0, j = y | 0, s = x - i, t = y - j, k = j * 256 + i; return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + 256] * (1 - s) + a[k + 257] * s) * t; }
/* Objets de l'IGN dans un carré [ouest, sud, est, nord].
   Les petites demandes des parties sont regroupées ici par grands carrés : une seule demande au serveur, partagée 60 s par tous, puis triée sur place. Personne n'a rien à changer pour en profiter. */
const GRANDS_CARRES = { "BDTOPO_V3:batiment": 13, "BDTOPO_V3:transport_par_cable": 11, "BDTOPO_V3:ligne_electrique": 11, "BDTOPO_V3:pylone": 11, "BDTOPO_V3:plan_d_eau": 12 }, carresObjets = new Map();
// Un bâtiment a une quarantaine de renseignements ; on ne télécharge que ceux qui servent
const CHAMPS_OBJETS = { "BDTOPO_V3:batiment": "cleabs,nature,usage_1,construction_legere,etat_de_l_objet,nombre_d_etages,hauteur,altitude_minimale_sol,altitude_maximale_sol,altitude_minimale_toit,altitude_maximale_toit,materiaux_des_murs,materiaux_de_la_toiture,geometrie" };
async function demanderObjets(couche, boite, signal) {
  const l = []; for (let k = 0, champs = CHAMPS_OBJETS[couche]; k < 4; k++) { const f = await tourObjets(signal, async () => { const lire = () => fetch(IGN + "wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&STARTINDEX=" + k * 5000 + "&TYPENAMES=" + couche + (champs ? "&PROPERTYNAME=" + champs : "") + "&BBOX=" + boite.map(v => v.toFixed(6)).join(",") + ",EPSG:4326", { signal }); let r = await lire(); if (r.status === 400 && champs) { champs = CHAMPS_OBJETS[couche] = ""; r = await lire(); }
      if (!r.ok) throw new Error(r.status); const t = await r.text(); decor.mesures.demandesObjets++; if (!r.headers.get("content-length")) decor.mesures.texteObjets += t.length; await decor.calme(); return JSON.parse(t).features || []; }); l.push(...f); if (f.length < 5000) break; } return l;
}
const etendueObjet = f => { let o = 1e9, s = 1e9, e = -1e9, n = -1e9; const voir = c => { if (typeof c[0] === "number") { if (c[0] < o) o = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; } else for (const d of c) voir(d); }; if (f.geometry) voir(f.geometry.coordinates); return [o, s, e, n]; };
async function wfsDecor(couche, [o, s, e, n], signal) {
  const z = GRANDS_CARRES[couche]; if (!z) return demanderObjets(couche, [o, s, e, n], signal);
  const N = 2 ** z, X = v => (v + 180) / 360 * N, Y = v => (1 - Math.asinh(Math.tan(v * Math.PI / 180)) / Math.PI) / 2 * N, l = []; for (let y = Math.floor(Y(n) + 1e-4); y <= Math.floor(Y(s) - 1e-4); y++) for (let x = Math.floor(X(o) + 1e-4); x <= Math.floor(X(e) - 1e-4); x++) l.push(carreObjets(couche, z, x, y, signal));
  const lots = await Promise.all(l), vus = new Set(), sortie = []; for (const q of lots) for (let i = 0; i < q.l.length; i++) { const b = q.b[i], f = q.l[i]; if (b[0] > e || b[2] < o || b[1] > n || b[3] < s) continue; const id = f.properties?.cleabs || f.id; if (lots.length > 1 && id) { if (vus.has(id)) continue; vus.add(id); } sortie.push(f); } return sortie;
}
// Un grand carré : chaque partie qui l'attend est comptée ; quand la dernière renonce (endroit quitté), la demande est annulée
function carreObjets(couche, z, x, y, signal) {
  const k = couche + "/" + z + "/" + x + "/" + y; let q = carresObjets.get(k);
  if (!q) { const stop = new AbortController(), m = setTimeout(() => stop.abort(), 40000); q = { stop, attendent: 0, fini: false, boite: bornesCase(z, x, y) }; carresObjets.set(k, q); const oublier = () => { if (carresObjets.get(k) === q) carresObjets.delete(k); };
    q.p = demanderObjets(couche, q.boite, stop.signal).then(l => { l = l.filter(f => f.geometry); q.fini = true; setTimeout(oublier, 60000); return { l, b: l.map(etendueObjet) }; }).finally(() => clearTimeout(m)); q.p.catch(oublier); q.oublier = oublier; }
  q.attendent++; return new Promise((ok, non) => { const partir = () => { non(new DOMException("arrêt", "AbortError")); if (--q.attendent <= 0 && !q.fini) { q.oublier(); q.stop.abort(); } }; if (signal?.aborted) return partir(); signal?.addEventListener("abort", partir, { once: true }); q.p.then(ok, non).finally(() => signal?.removeEventListener("abort", partir)); });
}
// demandes encore en route pour un endroit quitté (à plus de 9 km de la vue)
function annulerObjetsLointains(c) { for (const q of [...carresObjets.values()]) if (!q.fini && !(q.boite[0] - .115 < c.lng && c.lng < q.boite[2] + .115 && q.boite[1] - .08 < c.lat && c.lat < q.boite[3] + .08)) { q.oublier(); q.stop.abort(); } }
const bornesCase = (z, x, y) => { const lat = j => Math.atan(Math.sinh(Math.PI * (1 - 2 * j / 2 ** z))) * 180 / Math.PI, lon = i => i / 2 ** z * 360 - 180; return [lon(x), lat(y + 1), lon(x + 1), lat(y)]; };
// Résultat calculé gardé dans le téléphone (ArrayBuffer ou objet), jamais les reliefs qui ont servi à le calculer. Plafond de 30 Mo : au-delà, les endroits vus il y a le plus longtemps sont effacés.
const PLACE_DECOR = 30e6; let sommaireDecor = null, minuterieSommaire;
const poidsDecor = v => v?.byteLength ?? (ArrayBuffer.isView(v) ? v.buffer.byteLength : v && typeof v === "object" && Object.values(v).some(x => x?.byteLength) ? Object.values(v).reduce((a, x) => a + (x?.byteLength || 40), 0) : JSON.stringify(v ?? "").length);
const lireSommaire = () => sommaireDecor ||= reserve.lire("fichiers", "decor-sommaire").catch(() => null).then(l => new Map(l || []));
const noterSommaire = m => { clearTimeout(minuterieSommaire); minuterieSommaire = setTimeout(() => reserve.ecrire("fichiers", "decor-sommaire", [...m]).catch(() => {}), 1500); };
const gardeDecor = {
  async lire(k) { if (decorZone.neufs.has(k)) return decorZone.neufs.get(k); const z = clesHorsLigne.has("decor/" + k) ? await reserve.lire("images", "decor/" + k).catch(() => null) : null; if (z) return z; const v = await reserve.lire("fichiers", "decor-" + k).catch(() => null), m = await lireSommaire(); if (v && m.has(k)) { const p = m.get(k); m.delete(k); m.set(k, p); noterSommaire(m); } return v; },
  async ecrire(k, v) { if (decorZone.neufs.has(k)) { decorZone.neufs.set(k, v); return; } if (clesHorsLigne.has("decor/" + k)) return reserve.ecrire("images", "decor/" + k, v).catch(() => {}); const m = await lireSommaire(); try { await reserve.ecrire("fichiers", "decor-" + k, v); } catch { return; } m.delete(k); m.set(k, poidsDecor(v)); let total = [...m.values()].reduce((a, b) => a + b, 0); const vieux = []; for (const [c, p] of m) { if (total <= PLACE_DECOR) break; vieux.push(c); total -= p; } for (const c of vieux) m.delete(c); if (vieux.length) reserve.effacer("fichiers", vieux.map(c => "decor-" + c)).catch(() => {}); noterSommaire(m); },
  async vider() { const m = await lireSommaire(); await reserve.effacer("fichiers", [...m.keys()].map(c => "decor-" + c)).catch(() => {}); m.clear(); noterSommaire(m); },
};

/* Cases voulues autour de ce qu'on regarde, de la plus proche à la plus lointaine */
function viserDecor() {
  if (!carte3D || !decor.actif || !decor.o || !decor.gl) return; const c = carte3D.getCenter(), cam = decor.camera(), centre = decor.local(c.lng, c.lat, 0), zoom = carte3D.getZoom();
  if (Math.hypot(centre[0], centre[1]) > 25000) { decor.toutVider(); decor.ancrer(); return viserDecor(); }
  annulerObjetsLointains(c); const haut = Math.max(0, cam[2] - (carte3D.transform.elevation || 0)), sousOeil = Math.min(haut, Math.max(0, cam[2] - (carte3D.terrain?.getElevationForLngLatZoom(carte3D.transform.getCameraLngLat(), 14) || 0))), recul = Math.hypot(centre[0] - cam[0], centre[1] - cam[1], haut), voulues = new Set();
  // distance d'une case à ce qu'on regarde. Une partie « pres » n'est visible que près de la caméra : vue de haut ou de loin, elle ne charge rien.
  const ecart = (p, R, x, y, cote) => { const m = cote * .7, a = Math.max(0, Math.hypot(x - cam[0], y - cam[1]) - m), b = Math.max(0, Math.hypot(x - centre[0], y - centre[1]) - m); return p.pres ? Math.min(Math.hypot(a, sousOeil * .8), recul < R * 1.15 ? b : 1e9) : Math.min(a, b); };
  if (zoom >= 12) for (const p of decor.parties) { if (!p.maille || p.pret === false) continue; const R = decor.rayonDe(p); if (!R) continue; const n = 2 ** p.maille, t = maplibregl.MercatorCoordinate.fromLngLat(c), cote = 1 / n / decor.u, r = Math.ceil((R + (p.pres ? recul : 0)) / cote), x0 = Math.floor(t.x * n), y0 = Math.floor(t.y * n); if (r > 30) continue;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const x = x0 + i, y = y0 + j, mx = ((x + .5) / n - decor.o.x) / decor.u, my = (decor.o.y - (y + .5) / n) / decor.u, d = ecart(p, R, mx, my, cote); if (d > R) continue; const k = p.nom + "/" + p.maille + "/" + x + "/" + y; voulues.add(k); let q = decor.cases.get(k); if (!q) decor.cases.set(k, q = { cle: k, partie: p, z: p.maille, x, y, centre: [mx, my], cote, etat: "attente" }); q.distance = d; q.ecart = d / R; } }
  for (const [k, q] of decor.cases) if (!voulues.has(k)) { const R = decor.rayonDe(q.partie), d = R ? ecart(q.partie, R, q.centre[0], q.centre[1], q.cote) : 1e9; q.distance = d; q.ecart = d / (R || 1); if (q.ecart > 1.5 || zoom < 11 || !q.monte) decor.jeter(q); }      // un peu de marge : revenir en arrière ne recharge rien
  decor.tenirMemoire(); decor.file = [...decor.cases.values()].filter(q => q.etat === "attente").sort((a, b) => a.distance - b.distance); suivantDecor(); decor.redessiner();
}
function suivantDecor() {
  if (decor.bouge()) { clearTimeout(decor.minuterieFile); decor.minuterieFile = setTimeout(suivantDecor, 400); return; }      // on ne commence rien pendant un geste
  while (decor.enCours < decor.limites.charges && decor.file.length) { const q = decor.file.shift(); if (q.etat !== "attente" || decor.cases.get(q.cle) !== q) continue; q.etat = "charge"; decor.enCours++; const arret = q.arret = new AbortController(), m = setTimeout(() => arret.abort(), 40000), vaut = () => q.etat === "charge" && q.arret === arret;
    Promise.resolve().then(() => q.partie.charger(q)).then(d => { if (!vaut()) return; q.donnees = d; q.etat = d ? "a-monter" : "vide"; if (d) decor.redessiner(); }, () => { if (!vaut()) return; q.etat = "echec"; q.essais = (q.essais || 0) + 1; if (q.essais < 4) setTimeout(() => { if (q.etat === "echec" && decor.cases.get(q.cle) === q) { q.etat = "attente"; viserDecor(); } }, 4000 * q.essais); }).finally(() => { clearTimeout(m); decor.enCours--; suivantDecor(); if (!decor.enCours && !decor.file.length) decor.redessiner(); }); }
}
Object.assign(decor, {
  ancrer() { const c = carte3D.getCenter(), W = maplibregl.MercatorCoordinate, w = W.fromLngLat(c, 0); this.o = { x: w.x, y: w.y }; this.u = w.meterInMercatorCoordinateUnits(); },
  camera() { const t = carte3D.transform, p = t.getCameraLngLat(), h = t.getCameraAltitude(); const l = this.local(p.lng, p.lat, 0); return [l[0], l[1], h]; },
  demonter(q, etat) { q.etat = etat; q.arret?.abort(); q.donnees = null; if (q.monte && this.gl) q.partie.oublier?.(this.gl, q); q.monte = false; },
  jeter(q) { this.demonter(q, "jetee"); this.cases.delete(q.cle); },
  // Limite de mémoire : on additionne du plus proche au plus lointain ; ce qui dépasse est libéré (« ecartee ») et reviendra quand on s'en approchera
  tenirMemoire() {
    let n = this.octetsFixes; const max = this.limites.memoire * (this.econome() ? .8 : 1), l = [...this.cases.values()].filter(q => q.etat !== "vide" && q.etat !== "echec").sort((a, b) => a.ecart - b.ecart);
    for (const q of l) { n += q.poids || 0; if (n > max) { if (q.etat !== "ecartee") this.demonter(q, "ecartee"); } else if (q.etat === "ecartee") q.etat = "attente"; }
  },
  monter(gl, q) {
    const p = q.partie; q.poids = this.peser(gl, () => p.televerser?.(gl, q)); p.poidsMoyen = p.poidsMoyen === undefined ? q.poids : p.poidsMoyen * .8 + q.poids * .2; q.monte = true; q.etat = "pret"; q.apparu = this.dernierEnvoi = performance.now(); this.mesures.premier ||= q.apparu; if (!p.garderDonnees) q.donnees = null;
  },
  // programmes et images d'une partie : préparés une partie par image, pour ne pas figer l'ouverture
  preparerPartie(gl, p) { const t = performance.now(); try { p.fixes = this.peser(gl, () => p.preparer?.(gl)); p.pret = true; this.octetsFixes += p.fixes; } catch (e) { p.pret = false; p.fixes = 0; console.warn(p.nom, e.message); } p.msPreparation = Math.round(performance.now() - t); if (p.nom === "remontees" && typeof cables !== "undefined") cables.aRefaire = true; },
  viderPartie(p) { for (const q of [...this.cases.values()]) if (q.partie === p) this.jeter(q); if (this.gl && p.pret) try { p.vider?.(this.gl); } catch (e) { console.warn(p.nom, e.message); } p.pret = undefined; p.fixes = 0; },
  // rend tout au téléphone : fermeture de la 3D, décor éteint, ou carte graphique perdue par le système
  toutRendre(saufRoche) { this.toutVider(); for (const p of this.parties) if (!saufRoche || p.nom !== "falaises") this.viderPartie(p); this.octetsFixes = 0; for (const q of carresObjets.values()) if (!q.fini) q.stop.abort(); carresObjets.clear(); clearTimeout(this.minuterieImage); this.minuterieImage = 0; try { carte3D?.painter?.context?.setDirty(); } catch { /* le moteur se débrouille */ } },
  toutVider() { for (const q of [...this.cases.values()]) this.jeter(q); this.file = []; },
  recharger(nom) { for (const q of [...this.cases.values()]) if (!nom || q.partie.nom === nom) this.jeter(q); viserDecor(); },
  allumer(oui) { this.actif = oui; if (typeof cables !== "undefined") cables.aRefaire = true; garderReglage("decor3D", oui); if (carte3D && typeof regleCielSobre === "function") regleCielSobre(true); if (!oui) this.toutRendre(true); else viserDecor(); this.changement?.(); carte3D?.triggerRepaint(); },      // éteint : les objets partent, la roche reste
});
// Lumière neutre de plein jour, sans brume ni effet. Seule la direction suit l'heure choisie quand « Soleil » est allumé.
function lumiereDecor() {
  const c = carte3D.getCenter(), q = active("soleil") ? positionSoleil(dateA(minuteSoleil), c.lat, c.lng) : { az: 215 * RAD, haut: 40 * RAD }, h = Math.max(q.haut, 12 * RAD), s = decor.scene;
  s.neige = Object.keys(COUCHES).some(i => COUCHES[i].neige && active(i)) ? 1 : 0; s.soleil = [Math.sin(q.az) * Math.cos(h), Math.cos(q.az) * Math.cos(h), Math.sin(h)]; s.hauteurSoleil = h;
  s.lumiere = [.95, .93, .89]; s.ciel = [.5, .53, .58]; s.rebond = s.neige ? [.42, .43, .46] : [.3, .3, .28]; s.brume = [.87, .915, .96, 0];
}
// Les cinq bords de l'image, sans rien créer à chaque image
const PLANS_DECOR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]].map(d => ({ d, a: 0, b: 0, c: 0, e: 0, n: 1 }));
function plansDecor(m) { for (const p of PLANS_DECOR) { const [x, y, z] = p.d, v = i => m[i * 4 + 3] + x * m[i * 4] + y * m[i * 4 + 1] + z * m[i * 4 + 2]; p.a = v(0); p.b = v(1); p.c = v(2); p.e = v(3); p.n = Math.hypot(p.a, p.b, p.c) || 1; } }
function caseVisible(q) { const r = q.cote * .75 + 60, z = q.zMin ?? 0, Z = q.zMax ?? 4900; for (const p of PLANS_DECOR) if (p.a * q.centre[0] + p.b * q.centre[1] + Math.max(p.c * z, p.c * Z) + p.e < -r * p.n) return false; return true; }
const parDistance = (a, b) => a.distance - b.distance;
function coucheDecor() {
  return { id: "decor", type: "custom", renderingMode: "3d",
    onAdd(c, gl) { if (typeof WebGL2RenderingContext === "undefined" || !(gl instanceof WebGL2RenderingContext)) return; decor.gl = gl; decor.scene = { temps: 0, ecran: [1, 1], m: new Float32Array(16) }; decor.ancrer(); decor.demarrer?.(gl); setTimeout(viserDecor, 300); },
    onRemove() { decor.toutRendre(); decor.gl = null; },
    render(gl, args) {
      if (decor.gl && !decor.actif) decor.scene.qualite = decor.qualiteImage ? decor.qualiteImage() : decor.qualite;      // Décor éteint : la roche reste, et s'adapte au téléphone
      if (!decor.gl || !decor.actif || gl.isContextLost()) return; const M = args.defaultProjectionData.mainMatrix, { o, u, scene: s } = decor, m = s.m;
      for (let i = 0; i < 4; i++) { m[i] = M[i] * u; m[4 + i] = -M[4 + i] * u; m[8 + i] = M[8 + i] * u; m[12 + i] = M[i] * o.x + M[4 + i] * o.y + M[12 + i]; } s.camera = decor.camera(); s.temps = performance.now() / 1000 % 3600; s.ecran[0] = gl.drawingBufferWidth; s.ecran[1] = gl.drawingBufferHeight; s.zoom = carte3D.getZoom(); s.qualite = decor.qualiteImage ? decor.qualiteImage() : decor.qualite; lumiereDecor(); plansDecor(m);
      const bouge = decor.bouge(), aPreparer = bouge ? null : decor.parties.find(p => p.pret === undefined && !p.eteinte); if (aPreparer) { decor.preparerPartie(gl, aPreparer); carte3D.triggerRepaint(); }
      s.triangles = 0; s.appels = 0; gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND);
      // envois à la puce graphique : rien pendant un geste (sauf une case par demi-seconde s'il dure), sinon quelques-unes par image
      const debut = performance.now(), attente = decor.aMonter ||= []; attente.length = 0; for (const q of decor.cases.values()) if (q.etat === "a-monter" && q.partie.pret) attente.push(q);
      if (attente.length && (!bouge || debut - Math.max(decor.dernierEnvoi, decor.debutMouvement || 0) > 500)) { attente.sort(parDistance); let n = 0, k = 0; while (k < attente.length) { const q = attente[k++]; decor.monter(gl, q); n += q.poids; if (bouge || n > decor.limites.octetsParImage || performance.now() - debut > 8) break; } if (k < attente.length && !bouge) carte3D.triggerRepaint(); if (decor.memoire() > decor.limites.memoire * 1.05) decor.tenirMemoire(); }
      for (const p of decor.parties) (p.liste ||= []).length = 0; let reste = false, apres = 0;
      for (const q of decor.cases.values()) { if (q.etat === "attente" || q.etat === "charge" || q.etat === "a-monter") reste = true; if (q.etat !== "pret") continue; q.distance = Math.max(0, Math.hypot(q.centre[0] - s.camera[0], q.centre[1] - s.camera[1]) - q.cote * .7); if (caseVisible(q)) q.partie.liste.push(q); }
      for (const p of decor.parties) { if (!p.pret || p.eteinte || decor.masquees?.(p) || decor.enDouble(p)) continue; p.liste.sort(parDistance); const t = s.triangles; p.dessiner(gl, s, p.liste); if (p.nom === "remontees") apres = s.triangles - t; else if (p.nom === "lignes") apres += s.triangles - t; } decor.apresArbres = apres;
      gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); if (!reste && decor.cases.size && !aPreparer) decor.mesures.complet ||= performance.now();
    } };
}
// branché par ouvrir3D
let minuterieDecor; function poserDecor() {
  const m = carte3D; if (!m) return; const poser = () => { m.addLayer(coucheDecor(), m.getLayer("noms") ? "noms" : undefined); if (typeof regleCielSobre === "function") regleCielSobre(true); }; poser();
  m.on("movestart", () => { decor.debutMouvement = performance.now(); }); m.on("move", () => { decor.dernierMouvement = performance.now(); });
  m.on("moveend", () => { clearTimeout(minuterieDecor); minuterieDecor = setTimeout(() => { if (m === carte3D) viserDecor(); }, 350); });
  // Android peut reprendre la carte graphique (appli en arrière-plan) : on oublie tout proprement, puis on se remet quand elle revient. Le moteur, lui, ne remet pas ce calque.
  const rendre = () => { if (m !== carte3D || !decor.gl) return; decor.toutRendre(); decor.gl = null; }; m.on("webglcontextlost", rendre); m.once("remove", rendre);      // à la fermeture, le moteur ne prévient pas toujours le calque
  m.on("webglcontextrestored", () => m.once("style.load", () => { if (m !== carte3D) return; poser(); if (typeof poserAlpin3D === "function") poserAlpin3D(); }));
}
navigator.connection?.addEventListener?.("change", () => { if (carte3D && decor.gl) viserDecor(); });      // wifi retrouvé : le reste arrive
