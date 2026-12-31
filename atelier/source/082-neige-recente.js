/* ======================================================================
   3b. NEIGE RÉCENTE : la photo du satellite Sentinel-2, sa date toujours à l'écran, et le passage d'avant ou d'après en un toucher
   Règles : la date écrite est celle de l'image que l'on voit, jamais celle qui se charge. Une image reste en place tant que la suivante n'est pas prête.
   Les nuages sont comptés par Copernicus sur chaque passage ; on les relit pour la partie à l'écran, car le chiffre publié vaut pour un carré de 110 km.
   Des faits et leur source, aucun avis sur les conditions.
   ====================================================================== */
const NEIGE_RECENTE = {
  MOIS: [11, 12, 1, 2, 3, 4, 5, 6],     // mois cherchés : une saison va de novembre à juin
  DEGAGE: 10, CACHE: 80,                // % de nuages à l'écran : en dessous « dégagé », au-dessus « caché »
  LOT: 4,                               // passages dont on lit les nuages d'avance, pour proposer le plus récent qui soit dégagé
  PATIENCE: 2500,                       // ms : au-delà, on choisit avec le chiffre publié pour 110 km
  JOURS_CHUTE: 45,                      // jours de neige tombée demandés au modèle
  FLOU: 16,                             // à partir de ce zoom, on rappelle que le satellite ne voit pas plus fin que 10 m
};
const jourNeige = (j, annee = true) => new Date(j + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", ...(annee ? { year: "numeric" } : {}) });
const ageNeige = j => { const n = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(j + "T12:00")) / 86400000); return n < 1 ? "aujourd'hui" : n === 1 ? "hier" : n < 60 ? "il y a " + n + " j" : "il y a " + Math.round(n / 30.4) + " mois"; };
const saisonEnCours = () => { const a = new Date(); return a.getFullYear() - (a.getMonth() < 10 ? 1 : 0); };      // année où la saison a commencé

const CoucheNeigeRecente = CoucheHiver.extend({      // garde l'opacité, l'ordre et l'état de CoucheHiver (070) ; la recherche, le choix et l'affichage sont ici
  initialize(options, etat, choix) {
    CoucheHiver.prototype.initialize.call(this, options, etat, choix); this.tour = 0; this.attente = []; this.saisons = new Set(); this.passages = []; this.date = null; this.voulue = null;
    choix.onchange = () => this.choisir(choix.value);
  },
  onAdd(c) { CoucheHiver.prototype.onAdd.call(this, c); montrerBarreNeige(true); },
  onRemove(c) { this.tour++; this.lacher(); CoucheHiver.prototype.onRemove.call(this, c); this.enChargement = ""; montrerBarreNeige(false); },
  dire(t, ko) { CoucheHiver.prototype.dire.call(this, t, ko); ecrireNeige(); },
  lacher() { for (const l of this.attente) l.remove(); this.attente = []; },

  /* --- La liste des passages --- */
  async verifier(quoi) {                                             // quoi : "avant" pour ajouter l'hiver précédent
    if (carte.getZoom() < 9) return this.dire("zoome pour charger");
    const ici = this.zone?.contains(carte.getBounds()), an = saisonEnCours();
    if (ici && quoi !== "avant") { this.ranger(); if (this.panne || this.date !== this.voulue || !this.date) return this.afficher(); this.dire(""); return this.mesurerPeu(); }
    const n = ++this.numero, z = ici ? this.zone : carte.getBounds().pad(.5), voulues = quoi === "avant" ? [an - 1] : ici ? [...this.saisons] : [an, ...(this.saisons.has(an - 1) ? [an - 1] : [])];
    this.dire("recherche…");
    try {
      let lus = await Promise.all(voulues.map(a => this.chercher(a, z))); if (n !== this.numero) return;
      if (!lus.flat().length && quoi !== "avant" && !voulues.includes(an - 1)) { voulues.push(an - 1); lus = [await this.chercher(an - 1, z)]; if (n !== this.numero) return; }      // début de saison : rien encore, on montre l'hiver d'avant, avec sa date
      const garder = quoi === "avant" ? this.scenes : []; this.scenes = [...garder, ...lus.flat()]; this.saisons = new Set([...(quoi === "avant" ? this.saisons : []), ...voulues]); this.zone = z;
      this.ranger(); if (quoi !== "avant") await this.proposer(); if (n === this.numero && this._map) await this.afficher();
    } catch { if (n === this.numero) this.dire("ne répond pas", true); }
  },
  async chercher(an, z) {                                            // les moins nuageux d'abord : s'il y en a trop, ce sont les pires qui manquent
    const bbox = [z.getWest(), z.getSouth(), z.getEast(), z.getNorth()].map(v => v.toFixed(3)).join(",");
    const rep = await fetch(PC + "stac/v1/search?collections=sentinel-2-l2a&limit=250&sortby=eo:cloud_cover&fields=id,bbox,properties.datetime,properties.eo:cloud_cover,properties.s2:nodata_pixel_percentage&bbox=" + bbox + "&datetime=" + an + "-11-01/" + (an + 1) + "-06-30");
    if (!rep.ok) throw new Error(rep.status);
    return (await rep.json()).features.map(f => ({ id: f.id, quand: new Date(f.properties.datetime).getTime(), date: f.properties.datetime.slice(0, 10), nuages: f.properties["eo:cloud_cover"], vide: f.properties["s2:nodata_pixel_percentage"] ?? 100, bbox: f.bbox, saison: an }))
      .filter(f => f.nuages <= NUAGES_MAX && NEIGE_RECENTE.MOIS.includes(+f.date.slice(5, 7)));
  },
  ranger() {                                                         // un passage par jour, le plus récent d'abord, pour le milieu de la carte ; ce qui était mesuré est gardé
    const c = carte.getCenter(), avant = new Map(this.passages.map(p => [p.date, p])), jours = new Map();
    for (const f of this.scenes) { const [o, s, e, n] = f.bbox; if (c.lng < o || c.lng > e || c.lat < s || c.lat > n) continue; const p = jours.get(f.date) || { date: f.date, quand: f.quand, saison: f.saison, nuages: 100, ici: avant.get(f.date)?.ici ?? null }; p.nuages = Math.min(p.nuages, f.nuages); jours.set(f.date, p); }
    this.passages = [...jours.values()].sort((a, b) => b.date.localeCompare(a.date)); this.remplirMenu();
  },
  remplirMenu() {                                                    // la même liste, dans la feuille « Carte »
    this.choix.replaceChildren(...this.passages.map(p => { const o = el("option", jourNeige(p.date) + ", " + nuagesNeige(p).texte); o.value = p.date; return o; })); if (this.voulue) this.choix.value = this.voulue; this.choix.disabled = !this.passages.length;
  },

  /* --- Le passage proposé : le plus récent qui soit dégagé à l'écran --- */
  meilleur(l = this.passages) { const s = l.filter(p => p.saison === l[0]?.saison); return s.find(p => p.ici != null && p.ici <= NEIGE_RECENTE.DEGAGE) || null; },
  async proposer() {
    if (this.choisie && this.passages.some(p => p.date === this.voulue)) return; this.choisie = false;
    const l = this.passages.filter(p => p.saison === this.passages[0]?.saison), secours = () => l.find(p => p.nuages <= 5) || [...l].sort((a, b) => (a.ici ?? a.nuages) - (b.ici ?? b.nuages))[0];
    let bon = null; for (let k = 0; k < Math.min(l.length, 2 * NEIGE_RECENTE.LOT) && !bon; k += NEIGE_RECENTE.LOT) {
      const lot = l.slice(k, k + NEIGE_RECENTE.LOT); await Promise.race([Promise.all(lot.map(p => this.mesurer(p))), pause(NEIGE_RECENTE.PATIENCE)]); bon = this.meilleur(l); if (lot.every(p => p.ici == null)) break;      // le comptage ne répond pas : inutile d'insister
    }
    this.voulue = (bon || secours() || {}).date || null; this.remplirMenu();
  },
  choisir(date) { if (!date || date === this.voulue && date === this.date) return; this.voulue = date; this.choisie = true; this.choix.value = date; return this.afficher(); },
  voisin(sens) { const i = this.passages.findIndex(p => p.date === this.voulue); return i < 0 ? null : this.passages[i - sens] || null; },      // sens : 1 = plus récent, -1 = plus ancien

  /* --- Les adresses : une seule demande donne le modèle, les autres passages s'en déduisent --- */
  async adresse(id, nuages) {
    if (!this.modele) { this.demandeModele ||= fetch(PC + "data/v1/item/tilejson.json?collection=sentinel-2-l2a&item=" + id + "&assets=visual&asset_bidx=visual%7C1%2C2%2C3&nodata=0&format=png").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(j => { this.modele = { id, url: j.tiles[0] }; }).finally(() => { this.demandeModele = null; }); await this.demandeModele; }
    const m = this.modele, u = m.url.replace("item=" + m.id, "item=" + id); if (!u.includes("item=" + id)) throw new Error("adresse"); if (!nuages) return u;
    const v = u.replace(/assets=visual&asset_bidx=[^&]*/, "assets=SCL&asset_bidx=SCL%7C1"); if (v === u) throw new Error("adresse"); return v;
  },
  utiles(date, b) {                                                  // deux carrés voisins se recouvrent : si l'un contient toute la vue, l'autre ne ferait que doubler le téléchargement
    const l = this.scenes.filter(f => f.date === date && L.latLngBounds([f.bbox[1], f.bbox[0]], [f.bbox[3], f.bbox[2]]).intersects(b)), seul = l.find(f => { const x = (f.bbox[2] - f.bbox[0]) * .05, y = (f.bbox[3] - f.bbox[1]) * .05; return f.vide < 1 && L.latLngBounds([f.bbox[1] + y, f.bbox[0] + x], [f.bbox[3] - y, f.bbox[2] - x]).contains(b); }); return seul ? [seul] : l;
  },

  /* --- Nuages à l'écran : Copernicus range chaque point de 20 m dans une classe (8 et 9 : nuage, 10 : voile, 0 : pas d'image) --- */
  async mesurer(p) {
    try {
      const b = carte.getBounds(), z = Math.max(8, Math.min(12, carte.getZoom() - 2)), n = carte.project(b.getNorthWest(), z), s = carte.project(b.getSouthEast(), z), scenes = this.utiles(p.date, b); let gris = 0, vus = 0, tous = 0; const lots = [];
      for (let x = Math.floor(n.x / 256); x <= Math.floor(s.x / 256); x++) for (let y = Math.floor(n.y / 256); y <= Math.floor(s.y / 256); y++) lots.push(Promise.all(scenes.map(f => classesNuages(this, f.id, z, x, y))).then(l => {
        for (let j = Math.max(0, Math.floor(n.y - y * 256)); j < Math.min(256, s.y - y * 256); j++) for (let i = Math.max(0, Math.floor(n.x - x * 256)); i < Math.min(256, s.x - x * 256); i++) { let c = 0; for (const t of l) if (t && (c = t[j * 256 + i])) break; tous++; if (c) { vus++; if (c >= 8 && c <= 10) gris++; } }
      }));
      await Promise.all(lots); if (!tous || !vus && !scenes.length) return; p.ici = vus ? Math.round(100 * gris / vus) : null; p.vu = vus / tous; ecrireNeige();
    } catch { /* le chiffre publié pour 110 km reste affiché, en le disant */ }
  },
  mesurerPeu() { clearTimeout(this.minuterieMesure); this.minuterieMesure = setTimeout(async () => { const i = this.passages.findIndex(p => p.date === this.voulue); if (i < 0 || !this._map) return; await Promise.all((listeNeige.hidden ? [i, i - 1, i + 1] : this.passages.map((_, k) => k).filter(k => k < 12 || k === i)).map(k => this.passages[k] && this.mesurer(this.passages[k]))); this.remplirMenu(); demanderChutes(); }, 500); },

  /* --- Affichage : la nouvelle image se charge cachée, puis prend la place d'un coup. C'est ce qui permet de comparer avant et après --- */
  async afficher() {
    const n = ++this.tour, date = this.voulue; this.lacher(); if (!date) { this.clearLayers(); this.date = null; this.pose = ""; this.enChargement = ""; return this.dire(this.scenes.length ? "aucune image à cet endroit" : "aucune image dégagée"); }
    const scenes = this.utiles(date, this.zone), pose = date + scenes.map(f => f.id).join(); if (this.pose === pose && !this.panne) { this.enChargement = ""; this.dire(""); return this.mesurerPeu(); }
    this.enChargement = "0"; this.dire("chargement…"); let urls; try { urls = await Promise.all(scenes.map(f => this.adresse(f.id))); } catch { if (n === this.tour) this.rater(); return; } if (n !== this.tour || !this._map) return;
    const premiere = !this.getLayers().length, credit = "Copernicus Sentinel-2 du " + date.split("-").reverse().join("/") + ", Microsoft";
    const l = urls.map((u, i) => { const [o, s, e, no] = scenes[i].bbox; return new CoucheRapide(u, { sansAvance: true, minZoom: 9, maxZoom: ZOOM_MAXI, maxNativeZoom: 14, bounds: [[s, o], [no, e]], opacity: premiere ? this.o.opacity : 0, zIndex: this.o.zIndex, attribution: credit }); });
    const poser = () => { this.attente = []; this.clearLayers(); for (const t of l) { t.setOpacity(this.o.opacity); this.addLayer(t); } this.date = date; this.pose = pose; this.enChargement = premiere && !en3D() ? this.enChargement : ""; };
    if (en3D()) { poser(); this.dire(""); rhabiller3D(); return this.mesurerPeu(); }      // en 3D, l'ancienne image reste sur le relief jusqu'à l'arrivée de la nouvelle
    let restent = l.length, bonnes = 0, ratees = 0; const finir = () => { if (n !== this.tour || !this._map) return; clearTimeout(limite); if (!bonnes && ratees) return this.rater(); if (!premiere) poser(); this.enChargement = ""; this.dire(""); this.mesurerPeu(); }, limite = setTimeout(finir, 25000);
    for (const t of l) { t.once("load", () => { if (!--restent) setTimeout(finir); }); t.on("tileload", () => { bonnes++; if (n === this.tour && this.enChargement) { this.enChargement = String(bonnes); ecrireNeige(); } }).on("tileerror", () => ratees++); }
    if (premiere) poser(); else { this.attente = l; for (const t of l) t.addTo(carte); } ecrireNeige();
  },
  rater() { this.lacher(); this.enChargement = ""; if (this.date && this.getLayers().length && this.date !== this.voulue) { const d = this.voulue; this.voulue = this.date; this.choix.value = this.date; this.dire(""); dire("Image du " + jourNeige(d, false) + " : " + souciReseau("le satellite ne répond pas") + "."); } else this.dire("ne répond pas", true); },
});
const classesLues = new Map();
function classesNuages(couche, id, z, x, y) {                        // petite image de 256 points : une classe par point
  const cle = [id, z, x, y].join("/"); if (!classesLues.has(cle)) { const p = couche.adresse(id, true).then(u => chercherBlob(L.Util.template(u, { z, x, y }), undefined, false)).then(b => createImageBitmap(b)).then(img => { const { g } = uneToile({ img, sx: 0, sy: 0, s: img.width }), q = g.getImageData(0, 0, 256, 256).data, t = new Uint8Array(65536); for (let i = 0; i < 65536; i++) t[i] = q[4 * i + 3] > 127 ? q[4 * i] : 0; return t; });
    p.catch(() => classesLues.delete(cle)); classesLues.set(cle, p); if (classesLues.size > 60) classesLues.delete(classesLues.keys().next().value); } return classesLues.get(cle);
}
function nuagesNeige(p) {                                            // les nuages en mots ; ton : clair, moyen ou gris (couleur du repère)
  if (p.ici == null) return { ton: p.nuages <= 5 ? "clair" : p.nuages > 50 ? "gris" : "moyen", texte: "nuages " + Math.round(p.nuages) + " % sur 110 km" }; if (p.vu < .5) return { ton: "gris", texte: "image incomplète ici" };
  return p.ici <= 2 ? { ton: "clair", texte: "dégagé ici" } : p.ici <= NEIGE_RECENTE.DEGAGE ? { ton: "clair", texte: "nuages ici : " + p.ici + " %" } : p.ici < NEIGE_RECENTE.CACHE ? { ton: "moyen", texte: "nuages ici : " + p.ici + " %" } : { ton: "gris", texte: "caché à " + p.ici + " %" };
}

/* --- Neige tombée entre deux passages, d'après le modèle : une seule demande par endroit, gardée 3 h --- */
const chutesNeige = { cle: "", quand: 0, temps: [], cm: [], enCours: false };
async function demanderChutes() {
  const c = carte.getCenter(), cle = c.lat.toFixed(1) + "," + c.lng.toFixed(1), q = chutesNeige; if (q.enCours || !navigator.onLine || q.cle === cle && Date.now() - q.quand < DUREE_CUMUL) return ecrireNeige(); const poids = Math.ceil(NEIGE_RECENTE.JOURS_CHUTE / 7); if (attenteCumul(poids)) return;
  q.enCours = true; envois.push([Date.now(), poids]);
  try { const r = await fetch(PREVISION + "?latitude=" + c.lat.toFixed(1) + "&longitude=" + c.lng.toFixed(1) + "&hourly=snowfall&past_days=" + NEIGE_RECENTE.JOURS_CHUTE + "&forecast_days=1&models=meteofrance_seamless,best_match&timeformat=unixtime&timezone=UTC"); if (!r.ok) throw 0; const h = (await r.json()).hourly; Object.assign(q, { cle, quand: Date.now(), temps: h.time, cm: h.time.map((_, i) => h.snowfall_meteofrance_seamless?.[i] ?? h.snowfall_best_match?.[i] ?? h.snowfall?.[i] ?? null) }); }
  catch { q.cle = ""; } finally { q.enCours = false; } ecrireNeige();
}
function chuteEntre(a, b) {                                          // cm, ou null si le modèle ne couvre pas toute la période
  const q = chutesNeige, c = carte.getCenter(); if (!q.cle || q.cle !== c.lat.toFixed(1) + "," + c.lng.toFixed(1) || a < q.temps[0] * 1000) return null; let s = 0, trous = 0, n = 0; q.temps.forEach((t, i) => { if (t * 1000 > a && t * 1000 <= b) { n++; q.cm[i] == null ? trous++ : s += q.cm[i]; } }); return trous > n / 10 ? null : s;
}
const ecrireChute = cm => cm < 1 ? "moins de 1 cm" : "environ " + Math.round(cm) + " cm";

/* --- La barre : ‹ date › ; toucher la date ouvre la liste ; glisser le doigt dessus change de passage --- */
const barreNeige = el("div"), avantNeige = el("button", "‹"), dateNeige = el("button"), apresNeige = el("button", "›"), detailNeige = el("p"), mieuxNeige = el("button"), listeNeige = el("div");
{ barreNeige.id = "barreNeige"; barreNeige.hidden = true; barreNeige.setAttribute("role", "group"); barreNeige.setAttribute("aria-label", "Image satellite"); avantNeige.setAttribute("aria-label", "Passage plus ancien"); apresNeige.setAttribute("aria-label", "Passage plus récent"); dateNeige.id = "dateNeige"; dateNeige.setAttribute("aria-expanded", false); detailNeige.id = "detailNeige"; mieuxNeige.id = "mieuxNeige"; listeNeige.id = "listeNeige"; listeNeige.hidden = true;
  const l = el("div", null, "rangNeige"); l.append(avantNeige, dateNeige, apresNeige); barreNeige.append(listeNeige, l, mieuxNeige, detailNeige); $("zoneCarte").append(barreNeige); }
const coucheNeige = () => cartes.hiver?.couche;
function montrerBarreNeige(oui) { barreNeige.hidden = !oui; document.body.classList.toggle("neigeRecente", oui); if (!oui) fermerListeNeige(); else ecrireNeige(); }
function ecrireNeige() {
  const c = coucheNeige(); if (!c || barreNeige.hidden) return; const p = c.passages.find(q => q.date === c.date), attendu = c.enChargement !== "" && c.voulue && c.voulue !== c.date, titre = el("b"), sous = el("span");
  barreNeige.classList.toggle("charge", c.enChargement !== "" && c.enChargement != null || /recherche/.test(c.etat.textContent));
  if (c.date) { const n = p && nuagesNeige(p); titre.textContent = jourNeige(c.date); if (n) { const i = el("i", null, n.ton); sous.append(i); } sous.append(ageNeige(c.date) + (n ? " · " + n.texte : "")); if (attendu) sous.replaceChildren("Le " + jourNeige(c.voulue, false) + " arrive…"); }
  else { const t = c.etat.textContent; titre.textContent = "Image satellite"; sous.textContent = c.voulue ? "Le " + jourNeige(c.voulue) + " arrive…" : carte.getZoom() < 9 ? "Zoome pour la voir" : c.panne ? (navigator.onLine ? "Le satellite ne répond pas" : "Pas de réseau") : /aucune/.test(t) ? "Aucun passage dégagé ici" : "Recherche du dernier passage dégagé…"; }
  dateNeige.replaceChildren(titre, sous); dateNeige.disabled = !c.passages.length; avantNeige.disabled = !c.voisin(-1); apresNeige.disabled = !c.voisin(1);
  const m = c.choisie && c.meilleur(), v = c.passages.find(q => q.date === c.voulue); mieuxNeige.hidden = !(m && v && m !== v && (v.ici ?? v.nuages) > NEIGE_RECENTE.DEGAGE); if (!mieuxNeige.hidden) { mieuxNeige.textContent = "Dernier passage dégagé : " + jourNeige(m.date, false); mieuxNeige.onclick = () => c.choisir(m.date); }
  const cm = p && chuteEntre(p.quand, Date.now()); detailNeige.textContent = c.date && carte.getZoom() >= NEIGE_RECENTE.FLOU ? "Un point du satellite = 10 m : de plus près, l'image reste floue." : cm != null ? "Depuis : " + ecrireChute(cm) + " de neige tombée, selon le modèle." : ""; detailNeige.hidden = !detailNeige.textContent;
  if (!listeNeige.hidden) dessinerListeNeige();
}
function dessinerListeNeige() {
  const c = coucheNeige(), y = listeNeige.scrollTop, bon = c.meilleur(), tete = el("div", null, "teteNeige"), l = [tete]; tete.append(el("b", "Passages du satellite"), boutonInfo("hiver")); const x = el("button", "×"); x.setAttribute("aria-label", "Fermer la liste"); x.onclick = fermerListeNeige; tete.append(x);
  c.passages.forEach((p, i) => {
    const b = el("button", null, "passage"), n = nuagesNeige(p), t = el("span"), jour = el("b", jourNeige(p.date, p.saison !== c.passages[0].saison)); if (p === bon) jour.append(el("em", "dernier dégagé")); t.append(jour, el("small", ageNeige(p.date) + " · " + n.texte)); b.append(el("i", null, n.ton), t); b.setAttribute("aria-pressed", p.date === c.voulue); b.onclick = () => { c.choisir(p.date); fermerListeNeige(); }; l.push(b);
    const s = c.passages[i + 1], cm = s && chuteEntre(s.quand, p.quand); if (cm >= 1) l.push(el("p", "❄ " + ecrireChute(cm) + " entre les deux", "chuteNeige"));
  });
  const an = saisonEnCours(); if (!c.saisons.has(an - 1)) { const b = el("button", "Voir aussi l'hiver " + (an - 1) + "-" + an); b.className = "hiverAvant"; b.onclick = () => { b.disabled = true; b.textContent = "Recherche…"; c.verifier("avant"); }; l.push(b); }
  l.push(el("p", "Nuages : comptés par Copernicus, sur la partie à l'écran. Neige tombée : estimation des modèles de Météo-France au milieu de la carte, par Open-Meteo.", "note")); listeNeige.replaceChildren(...l); listeNeige.scrollTop = y;
}
function fermerListeNeige() { if (listeNeige.hidden) return false; listeNeige.hidden = true; dateNeige.setAttribute("aria-expanded", false); return true; }
avantNeige.onclick = () => { const c = coucheNeige(), p = c.voisin(-1); if (p) c.choisir(p.date); }; apresNeige.onclick = () => { const c = coucheNeige(), p = c.voisin(1); if (p) c.choisir(p.date); };
dateNeige.onclick = () => { if (dateNeige.glisse) return; if (fermerListeNeige()) return; listeNeige.hidden = false; dateNeige.setAttribute("aria-expanded", true); dessinerListeNeige(); listeNeige.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest" }); coucheNeige().mesurerPeu(); };
{ let x0 = null; dateNeige.addEventListener("pointerdown", e => { x0 = e.clientX; dateNeige.glisse = false; try { dateNeige.setPointerCapture(e.pointerId); } catch { } }); dateNeige.addEventListener("pointerup", e => { const d = x0 == null ? 0 : e.clientX - x0; x0 = null; if (Math.abs(d) < 40) return; dateNeige.glisse = true; setTimeout(() => { dateNeige.glisse = false; }, 50); (d > 0 ? avantNeige : apresNeige).click(); }); dateNeige.addEventListener("pointercancel", () => { x0 = null; }); }
carte.on("click", fermerListeNeige); new ResizeObserver(() => document.body.style.setProperty("--hautNeige", barreNeige.offsetHeight + "px")).observe(barreNeige);      // le bouton Tracer se met au-dessus de la barre
