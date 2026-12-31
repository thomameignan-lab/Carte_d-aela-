/* ======================================================================
   3. CARTE, FONDS ET COUCHES
   ====================================================================== */
const reglages = memoire.lire("reglages", {});
const vue = memoire.lire("vue", { c: [45.28, 5.93], z: 13 });
// Zoom le plus fort. Aucune carte n'a d'image plus fine que 18 (19 pour la photo) : au-delà, la dernière image est agrandie, donc floue, mais on peut continuer à s'approcher
const ZOOM_MAXI = 21;
const carte = L.map("carte", { maxZoom: ZOOM_MAXI, minZoom: 6, fadeAnimation: false }).setView(vue.c, vue.z);
carte.attributionControl.setPrefix(false);
L.control.scale({ imperial: false }).addTo(carte);
carte.on("moveend", () => { const c = carte.getCenter(); memoire.ecrire("vue", { c: [c.lat, c.lng], z: carte.getZoom() }); });
function garderReglage(cle, valeur) { reglages[cle] = valeur; memoire.ecrire("reglages", reglages); }

/* Chargement rapide des cartes
   - les images déjà vues restent en mémoire : revenir à un zoom précédent est immédiat ;
   - les images devenues inutiles pendant un zoom sont abandonnées, pour laisser passer les bonnes ;
   - une fois la carte affichée, le zoom d'avant et le zoom d'après sont préparés. */
const imagesEnMemoire = new Map(), imagesEnRoute = new Map(), MAX_IMAGES = 700;
function garderImage(url, blob) {
  const im = { blob, src: "" }; imagesEnMemoire.set(url, im);         // src : adresse pour l'afficher, fabriquée seulement si une carte à plat la demande (c'est lent)
  if (imagesEnMemoire.size > MAX_IMAGES) { const [vieille, v] = imagesEnMemoire.entries().next().value; imagesEnMemoire.delete(vieille); if (v.src) setTimeout(() => { URL.revokeObjectURL(v.src); v.src = ""; }, 5000); }
  return im;
}
/* Réserve du téléphone : une petite base de données qui garde les cartes téléchargées, même appli fermée */
const reserve = {
  base: null,
  ouvrir() { return this.base ??= new Promise((ok, non) => { const q = indexedDB.open("skirando", 2);
    q.onupgradeneeded = () => { for (const n of ["fichiers", "images"]) if (!q.result.objectStoreNames.contains(n)) q.result.createObjectStore(n); };
    q.onsuccess = () => ok(q.result); q.onerror = () => { this.base = null; non(q.error); }; }); },
  async faire(boite, mode, f) { const b = await this.ouvrir(); return new Promise((ok, non) => { const t = b.transaction(boite, mode), q = f(t.objectStore(boite)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => non(t.error); }); },
  // Sur iPhone, Safari refuse parfois de garder une image telle quelle : on garde ses octets, et on refait l'image à la lecture
  async plier(v) { return window.IPhone && v instanceof Blob ? { octetsImage: await v.arrayBuffer(), genre: v.type } : v; },
  async lire(boite, cle) { const v = await this.faire(boite, "readonly", s => s.get(cle)); return v?.octetsImage ? new Blob([v.octetsImage], { type: v.genre }) : v; },
  async ecrire(boite, cle, v) { v = await this.plier(v); return this.faire(boite, "readwrite", s => s.put(v, cle)); },
  cles(boite) { return this.faire(boite, "readonly", s => s.getAllKeys()); },
  async ecrirePlusieurs(boite, paires) { paires = await Promise.all(paires.map(async ([c, v]) => [c, await this.plier(v)])); return this.faire(boite, "readwrite", s => { paires.forEach(([c, v]) => s.put(v, c)); }); },
  effacer(boite, cles) { return this.faire(boite, "readwrite", s => { cles.forEach(c => s.delete(c)); }); },
};
let clesHorsLigne = new Set();                        // adresses des images déjà dans la réserve
const reservePrete = reserve.cles("images").then(c => { clesHorsLigne = new Set(c); }).catch(() => {});

const pause = (ms, signal) => new Promise(r => { const t = setTimeout(r, ms); signal?.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });
// Demande une image et insiste : l'IGN répond parfois « trop de demandes ». Sans cela, il resterait un trou où l'on verrait la carte du dessous.
const ATTENTES_ESSAIS = [600, 1500, 3500, 8000];
async function demanderImage(url, signal, insister = true) {
  for (let essai = 0; ; essai++) {
    let souci;
    try { const rep = await fetch(url, { signal }); noterCourbes(url, rep.status); if (rep.ok) return await rep.blob(); souci = new Error(rep.status); }
    catch (e) { souci = e; }
    const definitif = /^4\d\d$/.test(souci.message) && !/^(408|425|429)$/.test(souci.message);       // l'image n'existe pas : inutile d'insister
    if (signal?.aborted || definitif || !insister || !navigator.onLine || essai >= ATTENTES_ESSAIS.length) throw souci;
    if (!/^\d+$/.test(souci.message) && essai >= 1) throw souci;                                        // réseau coupé ou lecture refusée : l'autre méthode prend le relais
    await pause(ATTENTES_ESSAIS[essai] * (.7 + .6 * Math.random()), signal);
  }
}
// Une image de carte : son adresse pour l'afficher (chercherImage), ou son contenu pour calculer avec (chercherBlob)
const chercherImage = (url, signal, insister) => chercherEntree(url, signal, insister).then(im => im.src ||= URL.createObjectURL(im.blob)), chercherBlob = (url, signal, insister) => chercherEntree(url, signal, insister).then(im => im.blob);
function chercherEntree(url, signal, insister) {
  const connue = imagesEnMemoire.get(url);
  if (connue) { imagesEnMemoire.delete(url); imagesEnMemoire.set(url, connue); return Promise.resolve(connue); }
  if (imagesEnRoute.has(url)) return insister === false ? imagesEnRoute.get(url) : imagesEnRoute.get(url).catch(() => chercherEntree(url, signal));
  const enReserve = clesHorsLigne.has(url) ? reserve.lire("images", url).catch(() => null) : null;            // d'abord la réserve, puis internet
  const p = (enReserve ? enReserve.then(b => b || demanderImage(url, signal, insister)) : demanderImage(url, signal, insister)).then(b => garderImage(url, b));
  if (!signal) { imagesEnRoute.set(url, p); p.catch(() => {}).finally(() => imagesEnRoute.delete(url)); }
  return p;
}
/* Rangée de pastilles de couleur, avec une couleur libre au bout. « origine » ajoute le choix de la couleur de départ. */
function choixCouleur(valeur, choisir, origine) {
  const d = el("div", null, "couleurs"), libre = el("input"); d.setAttribute("role", "group"); d.setAttribute("aria-label", "Couleur");
  const marquer = v => { for (const b of d.querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset.c === v); libre.classList.toggle("choisie", !!v && !COULEURS_CHOIX.includes(v)); if (v) libre.value = v; };
  for (const c of [...(origine ? [""] : []), ...COULEURS_CHOIX]) { const b = el("button", c ? null : "D'origine"); b.dataset.c = c; if (c) { b.style.setProperty("--c", c); b.className = "rond"; b.setAttribute("aria-label", "Couleur " + c); } b.onclick = () => { marquer(c); choisir(c); }; d.append(b); }
  libre.type = "color"; libre.setAttribute("aria-label", "Autre couleur"); libre.title = "Autre couleur"; libre.onchange = () => { marquer(libre.value); choisir(libre.value); }; d.append(libre); marquer(valeur || ""); return d;
}
/* Ombres adoucies : les teintes plus sombres que le terrain plat remontent vers lui, les versants éclairés ne changent pas.
   Le relief reste lisible à l'ombre, et la carte du dessous aussi. force : 0 (ombre d'origine) à 1 (presque plus d'ombre). */
const OMBRE_DEPART = 40, TEINTE_PLATE = 190;                        // en % ; gris (0 à 255) au-dessous duquel un versant est à l'ombre
function adoucirOmbres(g, l, h, force) {
  if (!force) return; const d = g.getImageData(0, 0, l, h), p = d.data, t = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) t[v] = v < TEINTE_PLATE ? TEINTE_PLATE - (TEINTE_PLATE - v) * (1 - .9 * force) : v;
  for (let i = 0; i < p.length; i += 4) { const a = p[i + 3]; if (!a) continue; for (let c = 0; c < 3; c++) p[i + c] = t[Math.round((p[i + c] * a + 255 * (255 - a)) / 255)]; p[i + 3] = 255; }      // une ombre codée en transparence est d'abord posée sur du blanc
  g.putImageData(d, 0, 0);
}
// Contour blanc autour de tout ce qui est dessiné sur l'image : la silhouette en blanc, décalée tout autour, puis l'image par-dessus
function peindreContour(k, e) {
  const g = k.getContext("2d"), s = document.createElement("canvas"); s.width = k.width; s.height = k.height; const h = s.getContext("2d"); h.drawImage(k._img, 0, 0); h.globalCompositeOperation = "source-in"; h.fillStyle = "#fff"; h.fillRect(0, 0, s.width, s.height);
  g.clearRect(0, 0, k.width, k.height); for (let a = 0; a < 16; a++) g.drawImage(s, Math.cos(a * Math.PI / 4) * e, Math.sin(a * Math.PI / 4) * e); g.drawImage(k._img, 0, 0);
}
function peindreToile(k, o) {
  if (o.retouche) return peindreRetouche(k, o);      // voir 065
  if (o.contour) return peindreContour(k, o.contour); const g = k.getContext("2d", { willReadFrequently: true }); g.clearRect(0, 0, k.width, k.height); g.drawImage(k._img, 0, 0); if (o.ombrage) adoucirOmbres(g, k.width, k.height, o.ombre); teinter(g, k.width, k.height, o.teinte); }
/* Autre couleur pour des lignes en image : le blanc reste blanc, tout le reste passe à la couleur choisie, avec la même force. */
function teinter(g, l, h, couleur) {
  if (!couleur) return; const d = g.getImageData(0, 0, l, h), p = d.data, c = [1, 3, 5].map(i => parseInt(couleur.slice(i, i + 2), 16));
  for (let i = 0; i < p.length; i += 4) { if (!p[i + 3]) continue; const f = 1 - Math.min(p[i], p[i + 1], p[i + 2]) / 255; for (let k = 0; k < 3; k++) p[i + k] = 255 * (1 - f) + c[k] * f; }
  g.putImageData(d, 0, 0);
}
/* Image absente à ce zoom (ou vide, pour les pentes), ou zone hors ligne pas téléchargée aussi finement : on agrandit la même carte
   prise un, deux ou trois crans plus haut. Sans réseau, on ne cherche que ce qui est déjà dans le téléphone. */
const uneToile = p => { const k = document.createElement("canvas"); k.width = k.height = 256; const g = k.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(p.img, p.sx, p.sy, p.s, p.s, 0, 0, 256, 256); return { k, g }; };
function toileVide(g) { const p = new Uint32Array(g.getImageData(0, 0, 256, 256).data.buffer); let autres = 0; for (let i = 0; i < p.length; i++) if (p[i] !== p[0] && p[i] >>> 24 > 8) autres++; return autres < 60 && (p[0] >>> 24 < 9 || (p[0] & 0xffffff) === 0xffffff); }      // rien, ou presque : transparent ou blanc
async function imageDuDessus(url, zMin, z, x, y, pleine) {
  for (let e = 1; e <= 3 && z - e >= zMin; e++) {
    const u = L.Util.template(url, { z: z - e, x: x >> e, y: y >> e }); if (!navigator.onLine && !imagesEnMemoire.has(u) && !clesHorsLigne.has(u)) continue;
    try { const n = 2 ** e, img = await createImageBitmap(await chercherBlob(u, undefined, false)), p = { img, sx: (x % n) * img.width / n, sy: (y % n) * img.height / n, s: img.width / n }; if (!pleine || !toileVide(uneToile(p).g)) return p; } catch { }
  }
  return null;
}
const CoucheRapide = L.TileLayer.extend({
  options: { updateWhenIdle: false, updateWhenZooming: false, updateInterval: 120, keepBuffer: 3 },
  createTile(coords, fini) {
    const img = document.createElement("img"), url = this.adresse(coords), stop = new AbortController(), o = this.options; img.alt = ""; img._stop = stop;
    const auDessus = pleine => o.sansAvance ? Promise.resolve(null) : imageDuDessus(this._url, o.minNativeZoom, coords.z, coords.x, coords.y, pleine).then(p => p && uneToile(p).k.toDataURL());
    const chercher = async () => {
      let src; if (garderLarge(this, coords)) { src = await auDessus().catch(() => null); if (src) return src; }
      try { src = await chercherImage(url, stop.signal); } catch (e) { const haut = !stop.signal.aborted && await auDessus().catch(() => null); if (haut) return haut; throw e; }
      if (!o.verifierVide || coords.z < 16 || stop.signal.aborted) return src;
      try { const b = await createImageBitmap(await (await fetch(src)).blob()); if (toileVide(uneToile({ img: b, sx: 0, sy: 0, s: b.width }).g)) return await auDessus(true) || src; } catch { } return src;
    };
    if (o.ombrage || o.teinte || o.contour || o.retouche) {      // relief ombré ou lignes recolorées : dessinés sur une toile, pour retoucher les teintes
      const k = document.createElement("canvas"); k.width = k.height = 256; k._stop = stop; k._img = img; k._z = coords.z; k.naturalWidth = 0; img.onerror = e => fini(e, k);
      img.onload = () => { k.width = img.naturalWidth; k.height = img.naturalHeight; k.naturalWidth = k.width; peindreToile(k, this.options); fini(null, k); };
      chercher().then(src => { if (!stop.signal.aborted) img.src = src; }).catch(e => { if (!stop.signal.aborted) fini(e, k); }); return k;
    }
    img.onload = () => fini(null, img); img.onerror = e => fini(e, img);
    chercher().then(src => { if (!stop.signal.aborted) img.src = src; })
      .catch(e => { if (!stop.signal.aborted) /^\d+$/.test(e.message) ? fini(e, img) : img.src = url; });   // lecture directe refusée : chargement classique
    return img;
  },
  reglerOmbre(force) { this.options.ombre = force; cancelAnimationFrame(this._rafOmbre); this._rafOmbre = requestAnimationFrame(() => { for (const k in this._tiles || {}) { const t = this._tiles[k].el; if (t.naturalWidth && t._img) peindreToile(t, this.options); } }); },
  reglerTeinte(c) { this.options.teinte = c; if (this._map) this.redraw(); },
  // Détail gardé : en dézoomant de 1 ou 2 crans, on continue d'afficher les images du niveau choisi, en plus petit.
  // Au-delà, il faudrait 64 fois plus d'images et le dessin serait illisible : on revient au dessin normal.
  _clampZoom(z) { const d = this.options.detail; return d && z < d && z >= d - 2 ? d : suiteEnPlan(this.options) && z > this.options.maxNativeZoom ? Math.min(z, COUCHES[this.options.suite].zoomMax) : L.TileLayer.prototype._clampZoom.call(this, zoomFin(this.options, z)); },
  adresse(c) { const o = this.options; return suiteEnPlan(o) && c.z > o.maxNativeZoom ? L.Util.template(COUCHES[o.suite].url, c) : this.getTileUrl(c); },      // Plan IGN à la suite du SCAN 25 : voir 065
  _abortLoading() {
    for (const k in this._tiles) { const t = this._tiles[k]; if (t.coords.z === this._tileZoom || t.loaded) continue;
      t.el._stop.abort(); t.el.remove(); delete this._tiles[k]; this.fire("tileabort", { tile: t.el, coords: t.coords }); }
  },
  preparer() {                                     // zoom d'avant (vue entière) et zoom d'après (centre de la vue)
    const z = carte.getZoom(), o = this.options; if (o.sansAvance || !this._map || navigator.connection?.saveData) return;
    for (const [zz, part] of [[z - 1, 1], [z + 1, .5]]) {
      if (zz < o.minNativeZoom || zz < o.minZoom || zz > o.maxNativeZoom || zz > carte.getMaxZoom()) continue;
      if (this._clampZoom(zz) !== zz) continue;     // détail gardé : mêmes images qu'à présent
      const c = carte.project(carte.getCenter(), zz), t = carte.getSize().multiplyBy(part / 2 * (zz < z ? 1 : 1));
      const a = c.subtract(t).divideBy(256).floor(), b = c.add(t).divideBy(256).floor();
      for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) aPreparer.push(L.Util.template(this._url, { z: zz, x, y }));
    }
  },
});
let minuteriePrep, enPreparation = 0, aPreparer = [];
function preparerZooms() { clearTimeout(minuteriePrep); minuteriePrep = setTimeout(() => { aPreparer = []; carte.eachLayer(l => l.preparer && l.preparer()); avancerPreparation(); }, 700); }
function avancerPreparation() {                    // 4 images d'avance à la fois au plus : la carte visible passe toujours en premier
  while (enPreparation < 4 && aPreparer.length) { enPreparation++; chercherImage(aPreparer.shift(), undefined, false).catch(() => { aPreparer = []; }).finally(() => { enPreparation--; avancerPreparation(); }); }
}
carte.on("movestart zoomstart", () => { clearTimeout(minuteriePrep); aPreparer = []; });

function creerCouche(def, options, etat) {
  const c = new CoucheRapide(def.url, { maxZoom: ZOOM_MAXI, maxNativeZoom: def.zoomMax, minNativeZoom: def.zoomMin || 0, attribution: def.osm ? (def.nom === "OpenTopoMap" ? "© OpenTopoMap (CC-BY-SA), SRTM" : "© Contributeurs OpenStreetMap") : "", sansAvance: def.osm, verifierVide: def.verifierVide, contour: def.contour, retouche: def.retouche, zoomFin: def.zoomFin, suite: def.suite, minZoom: def.dePres ? def.zoomMin : 0, ...options });
  let bonnes = 0, ratees = 0;
  c.on("loading", () => { bonnes = ratees = 0; });
  c.on("tileload", () => bonnes++);
  c.on("tileerror", () => ratees++);
  // Aucune image reçue : on le dit, plutôt que de laisser croire qu'il n'y a rien à cet endroit
  c.on("load", () => { const ko = ratees > 0 && !bonnes; etat.textContent = ko ? souciReseau() : ""; etat.classList.toggle("ko", ko); });
  c.on("load", preparerZooms);
  c.on("remove", () => { etat.textContent = ""; });
  return c;
}

