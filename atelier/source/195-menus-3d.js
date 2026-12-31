/* ======================================================================
   11b. LES FONCTIONS DE LA CARTE DANS LA VUE 3D
   La vue 3D s'affiche dans la carte, sous les mêmes menus (voir 190). Les repères, bulles et contours de la carte à plat sont dessous, cachés :
   ici, on les montre aussi sur le relief. Rien n'est refait : le repère 3D est une copie, et le toucher revient au vrai repère.
   Couper, coller, « Tout voir » et le choix d'un point se font à plat : la 3D se ferme d'abord.
   ====================================================================== */
const MAX_REPERES_3D = 60, copies3D = new Map(); let minuterieReperes, bulleCopiee = null, curseur3D = null;      // copies3D : vrai repère -> { html, marque }
const en3D = () => !!carte3D && !!arrivee3D?.montree && !viseur, aPlat = () => { if (carte3D && !viseur) fermer3D(true); };

/* --- Repères : endroit trouvé, sorties, ski de fond, stations, noms des zones --- */
function reperesAMontrer() {                            // les plus proches du centre d'abord : au-delà de 60, la vue ralentirait
  const l = [], c = carte3D.getCenter(), ajouter = (cle, pos, e, toucher) => e && l.push({ cle, pos, e, toucher, d: cle === repereTrouve ? -1 : carte.distance(pos, c) });
  const marque = m => ajouter(m, m.getLatLng(), m.getElement?.(), ev => ev.target.closest("button") && m === repereTrouve ? retirerRepere() : m.fire("click", { latlng: m.getLatLng(), originalEvent: ev }));
  if (repereTrouve) marque(repereTrouve); for (const g of [groupeSorties, groupeFond, etiquettesStations]) if (carte.hasLayer(g)) g.eachLayer(m => { if (m instanceof L.Marker) marque(m); });
  if (zonesMontrees) zonesVues.eachLayer(f => { const p = f.getBounds().getCenter(); ajouter(f, p, f.getTooltip()?.getElement(), () => carte.fire("click", { latlng: p })); });
  return l.sort((a, b) => a.d - b.d).slice(0, MAX_REPERES_3D);
}
function refleter3D() {
  if (!en3D()) return oublierCopies3D(); const voulus = reperesAMontrer(), garder = new Set(voulus.map(r => r.cle));
  for (const [cle, q] of copies3D) if (!garder.has(cle)) { q.marque.remove(); copies3D.delete(cle); }
  for (const r of voulus) {
    const html = r.e.className + r.e.innerHTML, avant = copies3D.get(r.cle); if (avant?.html === html) { avant.marque.setLngLat([r.pos.lng, r.pos.lat]); continue; } avant?.marque.remove();
    const boite = el("div", null, "copie3D"), k = r.e.cloneNode(true), zone = k.classList.contains("zoneVue"); k.style.transform = zone ? "translate(-50%,-50%)" : ""; k.style.opacity = ""; k.style.zIndex = ""; k.style.position = "absolute"; k.hidden = false; k.classList.remove("leaflet-zoom-animated", "leaflet-zoom-hide"); boite.append(k); boite.style.zIndex = zone ? 0 : r.cle === repereTrouve ? 3 : 1;
    boite.addEventListener("click", ev => { ev.stopPropagation(); if (!enDessin) { caler2D(); r.toucher(ev); } });
    copies3D.set(r.cle, { html, marque: new maplibregl.Marker({ element: boite, anchor: "center" }).setLngLat([r.pos.lng, r.pos.lat]).addTo(carte3D) });
  }
  poserZones3D(); carte3D.getSource("refuges")?.setData(collection(carte.hasLayer(groupeRefuges) ? groupeRefuges.getLayers().map(m => { const q = m.getLatLng(); return { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [q.lng, q.lat] } }; }) : []));
}
function oublierCopies3D() { for (const q of copies3D.values()) q.marque.remove(); copies3D.clear(); }
const bientotReperes3D = (delai = 200) => { if (!carte3D) return; clearTimeout(minuterieReperes); minuterieReperes = setTimeout(refleter3D, delai); };
carte.on("layeradd layerremove", e => { if (carte3D && !(e.layer instanceof L.GridLayer)) bientotReperes3D(); });
// Contours des zones hors ligne, posés sur le relief
function poserZones3D() {
  const f = []; if (zonesMontrees) zonesVues.eachLayer(z => { const g = z.getLatLngs()[0].map(p => [p.lng, p.lat]); f.push({ type: "Feature", properties: { c: z.options.color }, geometry: { type: "LineString", coordinates: [...g, g[0]] } }); });
  const s = carte3D.getSource("zones"); if (s) return s.setData(collection(f)); if (!f.length || !carte3D.getLayer("blancs")) return;
  carte3D.addSource("zones", { type: "geojson", data: collection(f) }); carte3D.addLayer({ id: "zones", type: "line", source: "zones", paint: { "line-color": ["get", "c"], "line-width": 2.5 } }, "blancs");
}

/* --- Bulles : le contenu de la bulle de la carte passe dans une bulle posée sur le relief, puis revient --- */
{ const origine = L.Popup.prototype._adjustPan; L.Popup.prototype._adjustPan = function () { if (!en3D()) return origine.apply(this, arguments); }; }      // la bulle cachée n'a pas à déplacer la vue
function fermerBulle3D() { const b = bulleCopiee; if (!b) return; bulleCopiee = null; b.bulle._wrapper?.prepend(b.contenu); b.vue.remove(); }
carte.on("popupopen", e => {
  fermerBulle3D(); const p = e.popup, contenu = p._contentNode; if (!en3D() || !contenu) return; const q = p.getLatLng(), boite = el("div", null, "bulle3D");
  boite.append(contenu); const vue = new maplibregl.Popup({ closeButton: true, closeOnClick: false, maxWidth: Math.min(320, innerWidth - 40) + "px", offset: 16, focusAfterOpen: false }).setLngLat([q.lng, q.lat]).setDOMContent(boite).addTo(carte3D);
  { const r = vue.getElement().getBoundingClientRect(), z = $("zoneCarte").getBoundingClientRect(), dx = r.left < z.left + 8 ? r.left - z.left - 8 : r.right > z.right - 56 ? r.right - z.right + Math.min(56, Math.max(8, z.width - r.width - 8)) : 0, dy = r.top < z.top + 60 ? r.top - z.top - 60 : r.bottom > z.bottom - 8 ? r.bottom - z.bottom + 8 : 0; if (dx || dy) carte3D.panBy([dx, dy], { duration: 250 }); }      // la bulle entière, hors des boutons
  bulleCopiee = { bulle: p, contenu, vue }; vue.on("close", () => { if (bulleCopiee?.vue === vue) carte.closePopup(p); });
});
carte.on("popupclose", e => { if (bulleCopiee?.bulle === e.popup) fermerBulle3D(); });

/* --- Toucher une trace ou un refuge sur le relief --- */
function toucherObjet3D(e) {
  const x = e.point.x, y = e.point.y, sous = (id, r) => carte3D.getLayer(id) && carte3D.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: [id] }).length > 0, pos = L.latLng(e.lngLat.lat, e.lngLat.lng);
  if (sous("refuges", 14)) { let m = null, d = Infinity; groupeRefuges.eachLayer(r => { const k = pos.distanceTo(r.getLatLng()); if (k < d) { d = k; m = r; } }); if (m) { m.openPopup(); return true; } }
  if (!sous("traits", 12)) return false; const P = carte.latLngToLayerPoint(pos); let mieux = null, dMin = Infinity;
  autresTraces.eachLayer(l => { if (!l.listens("click")) return; const q = l.closestLayerPoint(P); if (q && q.distance < dMin) { dMin = q.distance; mieux = l; } }); if (!mieux) return false;
  mieux.fire("click", { latlng: pos, originalEvent: e.originalEvent }); return true;
}

/* --- Point du profil : le même point rouge sur le relief --- */
curseurCarte.on("add move remove", e => {
  if (e.type === "remove" || !en3D()) { curseur3D?.remove(); curseur3D = null; return; } const q = curseurCarte.getLatLng();
  curseur3D ||= new maplibregl.Marker({ element: el("div", null, "curseur3D"), anchor: "center" }); curseur3D.setLngLat([q.lng, q.lat]); if (!curseur3D._map) curseur3D.addTo(carte3D);
});

/* --- La carte à plat, cachée dessous, ne charge plus d'images. Elle reste au bon endroit pour les menus, les refuges et les stations --- */
let imagesEnRetard = false;
{ const origine = L.GridLayer.prototype._update; L.GridLayer.prototype._update = function () { if (carte3D && arrivee3D?.montree && !fermeture3D && this._map === carte) { imagesEnRetard = true; return; } return origine.apply(this, arguments); }; }
function reveiller2D() { if (!imagesEnRetard) return; imagesEnRetard = false; carte.eachLayer(l => { if (l instanceof L.GridLayer) l._resetView(); }); }      // appelée par fermer3D

/* « absent » : aucun passage du satellite n'a pu être lu. Une photo IGN qui manque donne une autre erreur. */
/* --- Carte d'hiver : en 3D aussi, dire qu'elle se prépare ou que le satellite ne répond pas --- */
const hiver3D = { attente: new Set(), muet: 0 };      // attente : les carrés qui tardent
{ const origine = carreHiver; carreHiver = function (...a) {
  const p = origine.apply(this, a); if (!carte3D || viseur) return p; const [, z, x, y] = a, carre = { p: carte.unproject([(x + .5) * 256, (y + .5) * 256], z), r: 40075016 / 2 ** z }, m = setTimeout(() => { hiver3D.attente.add(carre); bientotManque3D(); }, 3000), fin = () => { clearTimeout(m); if (hiver3D.attente.delete(carre)) bientotManque3D(); };
  p.then(() => { hiver3D.muet = 0; fin(); }, e => { if (e.message === "absent") hiver3D.muet = Date.now(); fin(); }); return p; }; }
const hiverMuet3D = () => active("photohiver") && (cartes.photohiver.couche.panne || hiver3D.muet > 0), hiverAttendu3D = () => active("photohiver") && [...hiver3D.attente].some(q => carte.distance(q.p, carte3D.getCenter()) < q.r * .7);      // au centre de la vue seulement : au loin, un carré qui tarde ne gêne pas

/* --- Branchement, à chaque ouverture (voir brancherMenus3D) --- */
function brancherReperes3D(m) {
  let minuterie; m.on("moveend", () => { clearTimeout(minuterie); minuterie = setTimeout(() => { if (m !== carte3D || !en3D() || m.isMoving()) return; caler2D(); bientotReperes3D(); }, 900); });      // une fois la vue posée : les refuges, stations et groupes de sorties de cet endroit
  m.once("remove", () => { fermerBulle3D(); oublierCopies3D(); curseur3D = null; hiver3D.attente.clear(); hiver3D.muet = 0; });
}
