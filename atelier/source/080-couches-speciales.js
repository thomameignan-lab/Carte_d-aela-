/* Sentiers et chemins (IGN ou OpenStreetMap) dessinés comme une carte transparente. Les lignes sont celles du suivi (partie 5a) : chargées une seule fois pour les deux usages.
   Pointillé : sentier. Trait plein : chemin carrossable. Trait fin : route. */
const ZOOM_SENTIERS = 13, sentiersAffiches = new Set();              // en dessous de ce zoom, il y aurait trop de lignes à charger
const typeLigne = n => /sentier|escalier|^(path|footway|steps|bridleway)$/i.test(n || "") ? "sentier" : /chemin|empierr|^track$/i.test(n || "") ? "chemin" : /piste cyclable|^cycleway$/i.test(n || "") ? "chemin" : "route";
const CoucheSentiers = L.GridLayer.extend({
  options: { updateWhenIdle: false, keepBuffer: 2, maxZoom: ZOOM_MAXI },
  initialize(options, etat, res) { L.setOptions(this, options); this.etat = etat; this.res = res; },
  onAdd(c) { L.GridLayer.prototype.onAdd.call(this, c); sentiersAffiches.add(this); c.on("moveend", this.bientot, this); this.bientot(null, 0); },
  onRemove(c) { c.off("moveend", this.bientot, this); clearTimeout(this.minuterie); this.numero = (this.numero || 0) + 1; sentiersAffiches.delete(this); L.GridLayer.prototype.onRemove.call(this, c); },
  bientot(e, attente = 400) { clearTimeout(this.minuterie); this.minuterie = setTimeout(() => this.verifier(), attente); },
  dire(t, ko) { if (this._map) { this.etat.textContent = t; this.etat.classList.toggle("ko", !!ko); } },
  async verifier() {
    if (!this.pret) { this.pret = true; this.repeindre(); }
    const n = this.numero = (this.numero || 0) + 1, vue = carte.getBounds(), r = RESEAUX[this.res];
    await injecterLignes(vue); if (n !== this.numero || !this._map) return;
    if (r.zones.some(q => q.contains(vue))) return this.dire("");
    if (!navigator.onLine) return this.dire(r.zones.some(q => q.intersects(vue)) ? "" : "pas de réseau");
    if (carte.getZoom() < ZOOM_SENTIERS) return this.dire("zoome pour charger");
    this.dire("chargement…");
    try { const complet = await chargerReseau(this.res, vue); if (n === this.numero) this.dire(complet ? "" : "liste partielle, zoome"); }
    catch { if (n === this.numero) this.dire(souciReseau(), true); }
  },
  createTile(c) { const t = document.createElement("canvas"); t.width = t.height = 512; this.peindre(t, c); return t; },
  repeindre() { for (const k in this._tiles || {}) this.peindre(this._tiles[k].el, this._tiles[k].coords); },
  peindre(t, { x, y, z }) {
    const g = t.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 512, 512); if (!this.pret || z < 11) return;
    const r = RESEAUX[this.res], n = 2 ** z, m = 6 / 256, gros = z >= 15 ? 1.25 : z >= 13 ? 1 : .7, lots = { route: new Path2D(), chemin: new Path2D(), sentier: new Path2D() };
    for (const l of r.traces) {
      if (!l.p) {                                                    // position dans le monde (0 à 1), calculée une fois par ligne
        let o = 2, h = 2, e = -1, b = -1; l.p = l.map(([lat, lon]) => { const s = Math.sin(lat * Math.PI / 180), px = lon / 360 + .5, py = .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); o = Math.min(o, px); e = Math.max(e, px); h = Math.min(h, py); b = Math.max(b, py); return [px, py]; }); l.b = [o, h, e, b];
      }
      if (l.b[2] * n < x - m || l.b[0] * n > x + 1 + m || l.b[3] * n < y - m || l.b[1] * n > y + 1 + m) continue;
      const c = lots[l.type || "chemin"]; l.p.forEach(([px, py], i) => i ? c.lineTo((px * n - x) * 512, (py * n - y) * 512) : c.moveTo((px * n - x) * 512, (py * n - y) * 512));
    }
    g.lineJoin = "round"; g.lineCap = "round";
    const L_ = { route: 2.6 * gros, chemin: 5 * gros, sentier: 4.4 * gros };
    g.strokeStyle = "rgba(255,255,255,.85)"; for (const k in lots) { g.lineWidth = L_[k] + 3.5; g.stroke(lots[k]); }      // liseré blanc : lisible aussi sur les photos
    g.strokeStyle = r.couleur; for (const k in lots) { g.lineWidth = L_[k]; g.setLineDash(k === "sentier" ? [11 * gros, 9 * gros] : []); g.stroke(lots[k]); } g.setLineDash([]);
  },
});
const repeindreSentiers = () => sentiersAffiches.forEach(c => c.repeindre());

/* Soleil et ombres : dessin de la couche (le calcul est en partie 10b). Un carré de 512 points à l'écran = un morceau de relief. */
const CoucheSoleil = L.GridLayer.extend({
  options: { tileSize: 512, minZoom: 11, maxZoom: ZOOM_MAXI, updateWhenIdle: true, keepBuffer: 1 },
  initialize(options, etat) { L.setOptions(this, options); this.etat = etat; },
  onAdd(c) { L.GridLayer.prototype.onAdd.call(this, c); c.on("zoomend", this.verifier, this); setTimeout(() => { if (this._map) { this.pret = true; montrerBarreSoleil(true); this.verifier(); this.repeindre(); } }); },
  onRemove(c) { c.off("zoomend", this.verifier, this); L.GridLayer.prototype.onRemove.call(this, c); setTimeout(() => { if (!this._map) montrerBarreSoleil(false); }); },
  verifier() { this.dire(carte.getZoom() < 11 ? "zoome pour voir" : ""); },
  dire(t, ko) { if (this._map) { this.etat.textContent = t; this.etat.classList.toggle("ko", !!ko); } },
  createTile(c, fini) { const t = document.createElement("canvas"); t.width = t.height = 512; if (this.pret) this.peindre(t, c).then(() => fini(null, t)); else setTimeout(() => fini(null, t)); return t; },
  async peindre(t, { x, y, z }) {
    const Z = z - 1, e = Math.max(0, Z - ZOOM_SOLEIL), n = 2 ** e, a = [Z - e, x >> e, y >> e], tour = t._tour = (t._tour || 0) + 1, poser = k => { if (!k || tour !== t._tour) return; poserSoleil(t, k, x % n, y % n, n); return true; };
    const fin = carreSoleil(...a, "fin").then(k => { poser(k); return true; }, () => false), arrive = await Promise.race([fin, pause(300)]); if (arrive) return;
    if (tour === t._tour) { const k = await carreSoleil(...a, "vite").catch(() => null); if (!(await Promise.race([fin, pause(0)]))) poser(k); }
    fin.then(ok => { if (!ok) this.dire("relief indisponible", true); });
  },
  async repeindre() {                                                // en mouvement : les carrés à l'écran seulement, posés tous ensemble ; au repos : tous, et nets
    const v = carte.getPixelBounds(), tous = Object.values(this._tiles || {}).filter(t => t.current), visible = ({ coords: c }) => (c.x + 1) * 512 > v.min.x && c.x * 512 < v.max.x && (c.y + 1) * 512 > v.min.y && c.y * 512 < v.max.y, l = tous.filter(visible);
    if (allureSoleil !== "vif") { for (const t of [...l, ...tous.filter(t => !l.includes(t))]) { if (allureSoleil === "vif") return; await this.peindre(t.el, t.coords); } return; }
    const pret = await Promise.all(l.map(async t => { const { x, y, z } = t.coords, Z = z - 1, e = Math.max(0, Z - ZOOM_SOLEIL), n = 2 ** e; t.el._tour = (t.el._tour || 0) + 1; return [t.el, await carreSoleil(Z - e, x >> e, y >> e, "pret", "vif").catch(() => null), x % n, y % n, n]; })); for (const q of pret) if (q[1]) poserSoleil(...q);
  },
});
function poserSoleil(t, k, i, j, n) { const g = t.getContext("2d"), c = k.width / n; g.imageSmoothingQuality = "high"; g.clearRect(0, 0, 512, 512); g.drawImage(k, i * c, j * c, c, c, 0, 0, 512, 512); }      // n : de plus près que le dernier zoom calculé, on n'agrandit qu'une partie

/* Réseau mobile : une image par opérateur, préparée par preparer_reseau.py et importée une fois. Elle reste dans le téléphone et marche sans réseau. */
const boiteReseau = { lire: () => reserve.lire("fichiers", "reseau"), ecrire: v => reserve.ecrire("fichiers", "reseau", v) };
const CoucheReseau = L.GridLayer.extend({
  options: { updateWhenIdle: false, keepBuffer: 1 },
  createTile(c) {
    const t = document.createElement("canvas"); t.width = t.height = 256; if (!this.image) return t;
    const m = 2 * Math.PI * 6378137 / 2 ** c.z, x = c.x * m - Math.PI * 6378137, y = Math.PI * 6378137 - c.y * m, [o, s, e, n] = this.emprise, px = this.image.width / (e - o), py = this.image.height / (n - s);
    const g = t.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(this.image, (x - o) * px, (n - y) * py, m * px, m * py, 0, 0, 256, 256); return t;
  },
  async montrer(donnees, op) {                                       // décode l'image de l'opérateur et la colorie
    const img = new Image(); img.src = "data:image/png;base64," + donnees.operateurs[op].png; await img.decode();
    const k = document.createElement("canvas"); k.width = img.width; k.height = img.height; const g = k.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, k.width, k.height), p = d.data; for (let i = 0; i < p.length; i += 4) { const c = NIVEAUX_RESEAU[Math.round(p[i] / 85)][1]; p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2]; p[i + 3] = 255; }
    g.putImageData(d, 0, 0); this.image = k; this.emprise = donnees.emprise; if (this._map) this.redraw();
  },
});
function blocReseau(couche, etat) {                                 // choix de l'opérateur, légende, import
  const d = el("div", null, "dates"), choix = el("select"), leg = el("div", null, "legende"), note = el("p", null, "note"), imp = el("button", "Importer le fichier réseau"), fichier = el("input");
  choix.id = "operateur"; choix.setAttribute("aria-label", "Opérateur"); fichier.type = "file"; fichier.accept = ".json,application/json,application/octet-stream"; fichier.hidden = true; fichier.id = "fichierReseau"; imp.id = "bReseau";
  for (const [nom, c] of NIVEAUX_RESEAU) { const x = el("div"), i = el("i"); i.style.background = `rgb(${c})`; x.append(i, nom); leg.append(x); }
  leg.style.marginLeft = 0; d.append(choix, leg, note, imp, fichier); let donnees = null;
  const afficher = () => couche.montrer(donnees, choix.value).catch(() => { etat.textContent = "fichier illisible"; etat.classList.add("ko"); });
  const installer = v => {
    donnees = v; const oui = !!v; choix.hidden = leg.hidden = !oui; imp.textContent = oui ? "Remplacer le fichier" : "Importer le fichier réseau";
    note.textContent = oui ? "4G en extérieur, simulation Arcep, " + v.date + ". Le relief peut couper le réseau là où la carte l'annonce." : "Il faut d'abord le fichier « reseau_mobile.json », créé sur PC avec preparer_reseau.";
    if (!oui) return; choix.replaceChildren(...Object.entries(v.operateurs).map(([id, o]) => { const x = el("option", o.nom); x.value = id; return x; }));
    choix.value = v.operateurs[reglages.operateur] ? reglages.operateur : Object.keys(v.operateurs)[0]; afficher();
  };
  choix.onchange = () => { garderReglage("operateur", choix.value); afficher(); };
  imp.onclick = () => fichier.click();
  fichier.onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { const v = JSON.parse(await f.text()); if (v.format !== "reseau-ski-1") throw 0; installer(v); await boiteReseau.ecrire(v).catch(() => dire("Carte affichée, mais ce téléphone refuse de la garder.")); dire("Réseau mobile importé."); }
    catch { dire("Ce fichier n'est pas une carte de réseau de l'appli."); }
  };
  installer(null); boiteReseau.lire().then(v => v && installer(v)).catch(() => {});
  return d;
}

