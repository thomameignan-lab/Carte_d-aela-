/* ======================================================================
   4b. NOMS DES SOMMETS (source : BD TOPO de l'IGN, « détail orographique »)
   La France est découpée en cases de 0,1 degré, chacune demandée une fois puis gardée dans le téléphone.
   L'IGN place ses noms à quelques dizaines de mètres près : on cherche le point le plus haut autour, ce qui donne aussi l'altitude.
   ====================================================================== */
const FILTRE_NOMS = ["<=", ["get", "i"], ["step", ["zoom"], 2, 10.5, 3, 12, 4, 13.3, 6]], PAS_NOMS = .1, casesNoms = new Map(), groupeNoms = L.layerGroup(), PRECISION_NOMS = 45; let minuterieNoms, minuterieNoms3D, tourAltitudes = 0;
const texteNom = p => p.nom + (p.z ? "\n" + p.z.toLocaleString("fr-FR") + " m" : ""), listeNoms = () => [...casesNoms.values()].filter(Array.isArray).flat();
async function chargerCaseNoms(i, j) {                                     // liste de { nom, i (importance, 1 = majeur), lat, lon, z }
  const cle = "noms1-" + i + "-" + j; if (casesNoms.has(cle)) return casesNoms.get(cle);
  const p = (async () => {
    const garde = await reserve.lire("fichiers", cle).catch(() => null); if (Array.isArray(garde)) return garde;
    const rep = await fetch(IGN + "wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=1000&TYPENAMES=BDTOPO_V3:detail_orographique&PROPERTYNAME=toponyme,nature,importance,geometrie&BBOX=" + [i * PAS_NOMS, j * PAS_NOMS, (i + 1) * PAS_NOMS, (j + 1) * PAS_NOMS].map(v => v.toFixed(4)).join(",") + ",EPSG:4326"); if (!rep.ok) throw new Error(rep.status);
    const l = (await rep.json()).features.filter(f => { const q = f.properties, n = +q.importance || 6; return f.geometry && q.toponyme && (/^(Pic|Sommet|Volcan)$/.test(q.nature) || (/^(Montagne|Rochers|Crête)$/.test(q.nature) && n <= (q.nature === "Rochers" ? 4 : 3))) && !/^(la |le |les )?(pierre|arête|crête)/i.test(q.toponyme); })
      .map(f => ({ nom: f.properties.toponyme[0].toUpperCase() + f.properties.toponyme.slice(1), i: +f.properties.importance || 6, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], z: 0 }));
    reserve.ecrire("fichiers", cle, l).catch(() => {}); return l;
  })();
  casesNoms.set(cle, p); p.then(l => { l.cle = cle; casesNoms.set(cle, l); }, () => casesNoms.delete(cle)); return p;
}
async function altitudesNoms(l, fini) {                              // seulement pour les noms affichés
  l = l.filter(p => !p.z && !p.essai).slice(0, 60); if (!l.length || !navigator.onLine) return; for (const p of l) p.essai = true; const n = ++tourAltitudes;
  const autour = p => { const e = PRECISION_NOMS / 111320, c = Math.cos(p.lat * Math.PI / 180), t = [{ lat: p.lat, lon: p.lon }]; for (const [q, k] of [[.5, 6], [1, 10]]) for (let a = 0; a < k; a++) t.push({ lat: p.lat + q * e * Math.sin(2 * Math.PI * a / k), lon: p.lon + q * e * Math.cos(2 * Math.PI * a / k) / c }); return t; };
  try {
    const pts = l.map(autour); await chercherAltitudes(pts.flat(), () => false); const cases = new Set();
    l.forEach((p, k) => { let h = null; for (const q of pts[k]) { const z = altitudesConnues.get(cleAlt(q)); if (z != null && (!h || z > h.z)) h = { ...q, z }; } if (h) { p.lat = h.lat; p.lon = h.lon; p.z = Math.round(h.z); } delete p.essai; });
    for (const c of casesNoms.values()) if (Array.isArray(c) && c.some(p => l.includes(p))) cases.add(c); for (const c of cases) reserve.ecrire("fichiers", c.cle, c.map(({ essai, ...p }) => p)).catch(() => {});
    fini();
  } catch { for (const p of l) delete p.essai; }
}
const casesAutour = (lat, lon, km, max = 30) => { const a = km / 111, o = a / Math.cos(lat * Math.PI / 180), t = []; for (let i = Math.floor((lon - o) / PAS_NOMS); i <= Math.floor((lon + o) / PAS_NOMS); i++) for (let j = Math.floor((lat - a) / PAS_NOMS); j <= Math.floor((lat + a) / PAS_NOMS); j++) t.push([i, j, Math.hypot((i + .5) * PAS_NOMS - lon, (j + .5) * PAS_NOMS - lat)]); return t.sort((x, y) => x[2] - y[2]).slice(0, max); };
// Carte à plat : les plus importants d'abord, un nom est sauté s'il en couvre un autre
const rNoms = ligneCouche("noms", "Noms des sommets", oui => { if (oui) { groupeNoms.addTo(carte); chargerNoms(); } else groupeNoms.remove(); accorderNoms3D(); });
if (reglages.noms !== true) rNoms.coche.checked = false; else groupeNoms.addTo(carte);
/* Villages, hameaux et cols : seulement en 3D, en étiquettes droites. i règle à partir de quel zoom le nom apparaît */
const casesLieux = new Map();
async function chargerCaseLieux(i, j) {
  const cle = "lieux1-" + i + "-" + j; if (casesLieux.has(cle)) return casesLieux.get(cle); const boite = [i * PAS_NOMS, j * PAS_NOMS, (i + 1) * PAS_NOMS, (j + 1) * PAS_NOMS].map(v => v.toFixed(4)).join(","), maj = t => t[0].toUpperCase() + t.slice(1);
  const lire = async couche => { const rep = await fetch(IGN + "wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=1000&TYPENAMES=BDTOPO_V3:" + couche + "&PROPERTYNAME=toponyme,nature,importance,geometrie&BBOX=" + boite + ",EPSG:4326"); if (!rep.ok) throw new Error(rep.status); return (await rep.json()).features.filter(f => f.geometry && f.properties.toponyme); };
  const p = (async () => {
    const garde = await reserve.lire("fichiers", cle).catch(() => null); if (Array.isArray(garde)) return garde; const [h, c] = await Promise.all([lire("zone_d_habitation"), lire("detail_orographique")]);
    const l = [...h.filter(f => f.properties.nature === "Lieu-dit habité" && +f.properties.importance <= 3).map(f => { let o = 180, e = -180, s = 90, n = -90; for (const [x, y] of f.geometry.coordinates.flat(9).reduce((a, v, k, t) => { if (typeof t[0] === "number" && k % (f.geometry.type === "Point" ? t.length : 2) === 0) a.push([v, t[k + 1]]); return a; }, [])) { o = Math.min(o, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); } const q = +f.properties.importance; return { nom: maj(f.properties.toponyme.replace(/^Commune (de la |de l'|des |du |d'|de )/i, (m, a) => ({ "de la ": "La ", "de l'": "L'", "des ": "Les ", "du ": "Le " })[a] || "")), g: "village", i: q === 1 ? 2 : q + 2, lat: (s + n) / 2, lon: (o + e) / 2 }; }),
      ...c.filter(f => f.properties.nature === "Col").map(f => ({ nom: maj(f.properties.toponyme), g: "col", i: +f.properties.importance || 6, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }))].filter(x => Number.isFinite(x.lat) && x.lat > -90); reserve.ecrire("fichiers", cle, l).catch(() => {}); return l;
  })();
  casesLieux.set(cle, p); p.then(l => casesLieux.set(cle, l), () => casesLieux.delete(cle)); return p;
}
const ombresLieux = () => { const vus = new Set(), l = []; for (const c of casesLieux.values()) if (Array.isArray(c)) for (const p of c) { const k = p.nom + Math.round(p.lat * 100); if (vus.has(k)) continue; vus.add(k); l.push({ type: "Feature", properties: { t: p.nom, i: p.i, g: p.g, k: p.i * 10000 + 5000 }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } }); } return l; };
async function chargerNoms() {
  if (!carte.hasLayer(groupeNoms)) return; if (carte.getZoom() < 10) { groupeNoms.clearLayers(); rNoms.etat.textContent = "zoome pour afficher"; return; }
  const c = carte.getCenter(), km = Math.min(30, c.distanceTo(carte.getBounds().getNorthEast()) / 1000); rNoms.etat.textContent = ""; dessinerNoms();
  const l = await Promise.allSettled(casesAutour(c.lat, c.lng, km).map(([i, j]) => chargerCaseNoms(i, j))); if (l.some(q => q.status === "rejected")) rNoms.etat.textContent = souciReseau(); dessinerNoms(true);
}
function dessinerNoms(altitudes) {
  if (!carte.hasLayer(groupeNoms)) return; const b = carte.getBounds(), max = [2, 3, 4, 5][Math.min(3, Math.max(0, Math.round(carte.getZoom()) - 10))] + (carte.getZoom() >= 14 ? 1 : 0), pris = [], vus = [];
  for (const p of listeNoms().filter(p => p.i <= max && b.contains([p.lat, p.lon])).sort((x, y) => x.i - y.i || y.z - x.z)) { const q = carte.latLngToContainerPoint([p.lat, p.lon]), w = p.nom.length * 3.7 + 6; if (pris.some(o => Math.abs(o.x - q.x) < o.w + w && Math.abs(o.y - q.y) < 40)) continue; pris.push({ x: q.x, y: q.y, w }); vus.push(p); if (vus.length >= 60) break; }
  groupeNoms.clearLayers(); for (const p of vus) { const e = el("div", p.nom, "nomSommet"); if (p.z) e.append(el("small", p.z.toLocaleString("fr-FR") + " m")); L.marker([p.lat, p.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: "", iconSize: [0, 0], html: e }) }).addTo(groupeNoms); }
  if (altitudes) altitudesNoms(vus, () => dessinerNoms());
}
carte.on("moveend", () => { clearTimeout(minuterieNoms); minuterieNoms = setTimeout(chargerNoms, 500); }); setTimeout(chargerNoms, 1500);
// Vue 3D : étiquettes toujours face à l'écran, triées par le moteur. Seulement ce qui est coché : « Sommets » pour les sommets, la couche « Noms des lieux » pour tout
const lieux3D = () => active("toponymes"), sommets3D = () => rNoms.coche.checked || lieux3D(); let nomsChoisis3D = "";
function accorderNoms3D() { if (!carte3D) return; const s = lieux3D() + "/" + sommets3D(); if (s === nomsChoisis3D) return; nomsChoisis3D = s; poserNoms3D(); bientotNoms3D(); }
const ombresNoms = () => [...(lieux3D() ? ombresLieux() : []), ...(sommets3D() ? listeNoms() : []).map(p => ({ type: "Feature", properties: { t: texteNom(p), i: p.i, k: p.i * 10000 - p.z }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } }))];
const poserNoms3D = () => carte3D?.getSource("noms")?.setData({ type: "FeatureCollection", features: ombresNoms() });
async function chargerNoms3D() {
  if (!carte3D || !sommets3D() || viseur) return; const c = carte3D.getCenter(), z = carte3D.getZoom(), km = z > 14 ? 9 : z > 12.5 ? 14 : 24, a = carte3D.getBearing() * Math.PI / 180, d = carte3D.getPitch() > 40 ? km * .5 / 111 : 0, lat = c.lat + d * Math.cos(a), lon = c.lng + d * Math.sin(a) / Math.cos(c.lat * Math.PI / 180); let fait = 0, dernier = 0;
  await Promise.allSettled(casesAutour(lat, lon, km).flatMap(([i, j]) => [chargerCaseNoms(i, j), ...(z > 11 && lieux3D() ? [chargerCaseLieux(i, j)] : [])]).map(q => q.then(() => { if (Date.now() - dernier > 600) { dernier = Date.now(); setTimeout(poserNoms3D); } }))); if (!carte3D) return; poserNoms3D();
  carte3D.once("idle", () => { if (!carte3D) return; const vus = new Set(carte3D.queryRenderedFeatures({ layers: ["noms"] }).map(f => f.properties.t)); altitudesNoms(listeNoms().filter(p => vus.has(texteNom(p))), poserNoms3D); });
}
const bientotNoms3D = () => { clearTimeout(minuterieNoms3D); minuterieNoms3D = setTimeout(chargerNoms3D, 400); };

