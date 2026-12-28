/* ======================================================================
   13. RELAIS RADIO DE SECOURS (Réseau Radio Sécurité Dauphiné)
   Noms et altitudes : radio-secours-montagne-isere.com. Positions : retrouvées avec les noms de lieux de l'IGN.
   Le réseau ne publie pas de portée : la zone est calculée ici, à vue sur le relief.
   ====================================================================== */
const RELAIS = [                                                   // nom, longitude, latitude, altitude publiée, position approximative ?, zone calculable ?
  ["Taillefer", 5.924283, 45.039428, 2839], ["La Sure", 5.597882, 45.235096, 1643], ["Le Graou", 6.211205, 44.952116, 3014, true], ["L'Obiou", 5.839057, 44.775118, 2789],
  ["Grande Moucherolle", 5.564011, 45.004944, 2284], ["L'Aulp du Seuil", 5.897278, 45.358439, 1987, true], ["Roc de Peyrole", 5.456543, 44.768931, 2016, true], ["Belle Étoile", 6.054022, 45.236935, 2718],
  ["Dent de l'Ours", 5.821115, 45.388654, 1820], ["Les Rouies", 6.257761, 44.864228, 3200, true, false], ["Saint-Marcellin", 5.309372, 45.152198, 174], ["Pic Blanc", 6.127825, 45.125173, 3400],
  ["Collet d'Allevard", 6.153348, 45.37671, 2090, true], ["Oriol-en-Royans", 5.237631, 45.004486, 1130, true],
].map(([nom, lon, lat, alt, approx = false, zone = true]) => ({ nom, lon, lat, alt, approx, zone }));
const PORTEE_RELAIS = 50000, HAUTEUR_ANTENNE = 5, HAUTEUR_RADIO = 1.5, ZOOM_RELAIS = 10, VERSION_RELAIS = 1;   // mètres ; zoom 10 = un point de relief tous les 110 m environ
const groupeRelais = L.layerGroup(); let zoneRelais = null;         // { x0, y0, l, h, vus } : pour chaque point, quels relais sont en vue (un bit par relais)
const rRelais = ligneCouche("relais", "Relais radio de secours", oui => { oui ? groupeRelais.addTo(carte) : groupeRelais.remove(); $("blocRelais").hidden = !oui; montrerZoneRelais(); });
{ const b = el("div"), l = el("label", "Zone en vue "), choix = el("select"), n = el("p", null, "note"), a = el("a", "Site du réseau"); b.id = "blocRelais"; b.hidden = !rRelais.coche.checked; choix.id = "choixRelais"; choix.style.width = "100%";
  choix.append(new Option("Aucune", ""), new Option("Tous les relais", "tous"), ...RELAIS.map((r, i) => r.zone ? new Option(r.nom, i) : null).filter(Boolean)); choix.onchange = () => montrerZoneRelais(); l.append(choix);
  n.textContent = "Isère et alentours. Zone théorique, calculée à vue sur le relief jusqu'à 50 km : le réseau ne publie pas de portée. Une zone colorée ne garantit pas la liaison. Il faut une radio programmée pour ce réseau. En premier, appelle le 112. "; a.href = "https://www.radio-secours-montagne-isere.com/les-relais-du-reseau.html"; a.target = "_blank"; a.rel = "noopener"; n.append(a);
  b.append(l, n); $("reperes").append(b); if (rRelais.coche.checked) groupeRelais.addTo(carte); }
RELAIS.forEach((r, i) => L.marker([r.lat, r.lon], { title: "Relais " + r.nom, autoPanOnFocus: false, icon: L.divIcon({ className: "", iconSize: [28, 28], html: '<div class="relais"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M12 11v10M8.5 14.5a5 5 0 0 1 0-7M15.500 14.500a5 5 0 0 0 0-7M5.500 17.500a9 9 0 0 1 0-13M18.500 17.500a9 9 0 0 0 0-13"/></svg></div>' }) })
  .bindPopup(() => { const d = el("div"); d.append(el("b", "Relais radio : " + r.nom), el("div", r.alt.toLocaleString("fr-FR") + " m, Réseau Radio Sécurité Dauphiné")); if (r.approx) d.append(el("div", "Position approximative"));
    if (r.zone) { const b = el("button", "Voir la zone en vue"); b.onclick = () => { carte.closePopup(); $("choixRelais").value = i; montrerZoneRelais(true); }; d.append(b); } else d.append(el("div", "Position trop incertaine pour calculer une zone")); return d; }, { autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 84] }).addTo(groupeRelais));

// Points en vue d'un relais : on part du relais dans toutes les directions, et on retient la pente la plus haute rencontrée
function calculerVue(alt, l, h, px, py, r, bit, vus) {
  const res = 2 * Math.PI * 6378137 / 2 ** (ZOOM_RELAIS + 8) * Math.cos(r.lat * Math.PI / 180), n = Math.floor(PORTEE_RELAIS / res), rayons = Math.ceil(2 * Math.PI * n), courbure = 1 / (2 * 6371000 * 4 / 3);
  let sol = -1e4; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sol = Math.max(sol, alt[(Math.floor(py) + j) * l + Math.floor(px) + i]);
  const antenne = Math.max(sol, r.alt) + HAUTEUR_ANTENNE;
  for (let k = 0; k < rayons; k++) { const dx = Math.cos(2 * Math.PI * k / rayons), dy = Math.sin(2 * Math.PI * k / rayons); let max = -Infinity;
    for (let m = 1; m <= n; m++) { const x = Math.floor(px + dx * m), y = Math.floor(py + dy * m); if (x < 0 || y < 0 || x >= l || y >= h) break;
      const i = y * l + x, d = m * res, z = alt[i] - d * d * courbure - antenne; if ((z + HAUTEUR_RADIO) / d >= max) vus[i] |= bit; if (d > 300 && z / d > max) max = z / d; } }
}
let calculRelais = null;
async function preparerRelais() {
  if (zoneRelais) return zoneRelais; const garde = await reserve.lire("fichiers", "relais").catch(() => null); if (garde?.version === VERSION_RELAIS) return zoneRelais = garde;
  const n = 2 ** ZOOM_RELAIS * 256, X = lon => (lon + 180) / 360 * n, Y = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n, marge = PORTEE_RELAIS / (2 * Math.PI * 6378137 / n * Math.cos(45.4 * Math.PI / 180)) + 2, u = RELAIS.filter(r => r.zone);
  const t = (f, v, s) => Math.floor((f(...u.map(v)) + s * marge) / 256), x0 = t(Math.min, r => X(r.lon), -1), x1 = t(Math.max, r => X(r.lon), 1), y0 = t(Math.min, r => Y(r.lat), -1), y1 = t(Math.max, r => Y(r.lat), 1), l = (x1 - x0 + 1) * 256, h = (y1 - y0 + 1) * 256;
  const alt = new Float32Array(l * h), liste = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) liste.push([x, y]); let k = 0, faits = 0; const total = liste.length;
  await Promise.all(Array.from({ length: 6 }, async () => { while (k < total) { const [x, y] = liste[k++], a = await altitudesMonde(ZOOM_RELAIS, x, y); for (let j = 0; j < 256; j++) alt.set(a.subarray(j * 256, j * 256 + 256), ((y - y0) * 256 + j) * l + (x - x0) * 256); rRelais.etat.textContent = "relief " + Math.round(100 * ++faits / total) + " %"; } }));
  const vus = new Uint16Array(l * h); for (const [i, r] of RELAIS.entries()) if (r.zone) { calculerVue(alt, l, h, X(r.lon) - x0 * 256, Y(r.lat) - y0 * 256, r, 1 << i, vus); await new Promise(ok => setTimeout(ok)); }
  zoneRelais = { version: VERSION_RELAIS, x0: x0 * 256, y0: y0 * 256, l, h, vus }; reserve.ecrire("fichiers", "relais", zoneRelais).catch(() => {}); return zoneRelais;
}
const CoucheVue = L.GridLayer.extend({
  createTile(c) { const t = document.createElement("canvas"); t.width = t.height = 256; if (!this.image) return t; const e = 2 ** (ZOOM_RELAIS - c.z), g = t.getContext("2d"); g.imageSmoothingEnabled = c.z <= ZOOM_RELAIS; g.drawImage(this.image, c.x * 256 * e - zoneRelais.x0, c.y * 256 * e - zoneRelais.y0, 256 * e, 256 * e, 0, 0, 256, 256); return t; },
});
const coucheVue = new CoucheVue({ zIndex: 60, opacity: .4 }); let numeroVue = 0;
async function montrerZoneRelais(cadrer) {
  const v = $("choixRelais").value, n = ++numeroVue; if (!rRelais.coche.checked || v === "") { coucheVue.remove(); rRelais.etat.textContent = ""; return; }
  rRelais.etat.classList.remove("ko");
  try { calculRelais ??= preparerRelais(); await calculRelais; } catch { calculRelais = null; if (n === numeroVue) { coucheVue.remove(); $("choixRelais").value = ""; rRelais.etat.textContent = navigator.onLine ? "relief indisponible" : "réseau nécessaire la 1re fois"; rRelais.etat.classList.add("ko"); dire("Zone des relais : " + rRelais.etat.textContent + "."); } return; }
  if (n !== numeroVue) return; rRelais.etat.textContent = "";
  const { l, h, vus } = zoneRelais, bit = v === "tous" ? 0xffff : 1 << +v, k = document.createElement("canvas"); k.width = l; k.height = h; const g = k.getContext("2d"), d = g.createImageData(l, h), q = new Uint32Array(d.data.buffer); for (let i = 0; i < q.length; i++) if (vus[i] & bit) q[i] = 0xffa08a00; g.putImageData(d, 0, 0);     // bleu-vert
  coucheVue.image = k; carte.hasLayer(coucheVue) ? coucheVue.redraw() : coucheVue.addTo(carte);
  if (cadrer && v !== "tous") { carte.setView([RELAIS[v].lat, RELAIS[v].lon], 10); dire("Zone théorique : touche la carte pour voir les relais en vue."); }
}
function relaisEnVue(pos) { const p = carte.project(pos, ZOOM_RELAIS), x = Math.floor(p.x) - zoneRelais.x0, y = Math.floor(p.y) - zoneRelais.y0; if (x < 0 || y < 0 || x >= zoneRelais.l || y >= zoneRelais.h) return []; const v = zoneRelais.vus[y * zoneRelais.l + x]; return RELAIS.filter((r, i) => v & 1 << i).map(r => ({ nom: r.nom, d: carte.distance(pos, [r.lat, r.lon]) })).sort((a, b) => a.d - b.d); }
carte.on("click", e => {
  if (enDessin || cadrage || dessinSorties || meteoOuverte() || !zoneRelais || !carte.hasLayer(coucheVue)) return; const l = relaisEnVue(e.latlng), d = el("div"); d.append(el("b", l.length ? "Relais en vue ici" : "Aucun relais en vue ici"));
  l.slice(0, 6).forEach(r => d.append(el("div", r.nom + ", " + (r.d / 1000).toFixed(0) + " km"))); if (l.length > 6) d.append(el("div", "et " + (l.length - 6) + " autres")); d.append(el("small", "Calcul théorique, non mesuré")); L.popup({ autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 84] }).setLatLng(e.latlng).setContent(d).openOn(carte);
});

