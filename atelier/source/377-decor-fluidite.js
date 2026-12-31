/* ======================================================================
   FLUIDITÉ : le décor s'adapte au téléphone.
   1. Mesurer : pendant un geste, on chronomètre les images réellement redessinées. Au repos, rien ne tourne.
   2. Régler : trop lent, la qualité baisse vite ; très à l'aise longtemps, elle remonte d'un cran. Un cran qui a échoué n'est plus retenté avant deux semaines : pas d'aller-retour.
   3. En dernier recours, éteindre par étapes ce qui coûte le plus. Jamais de message à l'écran : decor.etatFluidite dit où l'on en est.
   La qualité ne change à l'image que pendant un mouvement, par petits pas : on ne la voit pas passer.
   ====================================================================== */
const FLUI = {
  MINI: .3, LENT: 36, AISE: 20,          // millisecondes par image : au-delà de 36 (28 images par seconde) on allège ; sous 20 (50 par seconde) on peut remonter
  TRES_LENT: 45,                         // à qualité mini, au-delà de 45 ms (22 images par seconde) on éteint une partie
  LOT: 24,                               // nombre d'images par mesure
  PATIENCE: 8000,                        // durée totale de gestes à l'aise avant de remonter d'un cran
  ETAPES: ["nettete", "arbres", "arbres-loin", "falaises"],      // dans cet ordre : la roche en dernier, et déjà simplifiée à ce moment-là (qualité mini, voir u_fal_palier dans 372). Sans « arbres », la forêt reste dessinée par l'anneau lointain, plus simple.
};
decor.presence = { falaises: 1 };
const fluidite = {
  etape: 0, plafond: 1, essai: 0, aise: 0, lots: 0, fixe: false, image: 1, dernierPas: 0, d: new Float32Array(FLUI.LOT), n: 0, tri: new Float32Array(FLUI.LOT), sansGain: false, avantEtape: 0,
  total: { images: 0, temps: 0, pire: 0, gestes: 0, longues: 0, bloc: new Float32Array(10), k: 0 }, recus: { relief: 0, objets: 0, images: 0, autres: 0, demandes: 0, relues: 0 }, causes: { lentes: 0, calcul: 0, chargement: 0, dessin: 0 }, longs: [],

  /* ---------- Point de départ, d'après l'appareil ---------- */
  carteGraphique(gl) { try { const e = gl.getExtension("WEBGL_debug_renderer_info"); return String((e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ""); } catch { return ""; } },
  estimer(gl) {
    const nom = this.carteGraphique(gl), mem = navigator.deviceMemory || 4, coeurs = navigator.hardwareConcurrency || 4, points = gl.drawingBufferWidth * gl.drawingBufferHeight / 1e6; let q = .7, n;
    // génération de la puce : les petites et les anciennes d'abord
    if (n = nom.match(/Adreno[^\d]*(\d)(\d)\d/i)) q = +n[1] >= 7 ? (+n[2] >= 3 ? 1 : .85) : +n[1] === 6 ? (+n[2] >= 4 ? .85 : .6) : +n[1] === 5 && +n[2] >= 3 ? .5 : .35;
    else if (n = nom.match(/Mali-G(\d+)/i)) { const g = +n[1]; q = g >= 700 ? .9 : g >= 600 ? .7 : g > 99 ? .5 : g >= 77 ? .85 : g >= 71 ? .65 : g >= 57 ? .5 : .35; } else if (/Immortalis|Xclipse|Apple|NVIDIA|Radeon/i.test(nom)) q = .9; else if (/Mali|PowerVR|SwiftShader|llvmpipe/i.test(nom)) q = .35;
    if (mem <= 2) q -= .25; else if (mem <= 3) q -= .15; if (coeurs <= 4) q -= .1; if (points > 3) q -= .1;
    this.puce = nom; return Math.round(Math.min(1, Math.max(FLUI.MINI, q)) * 20) / 20;
  },
  demarrer(gl) {
    const debutNom = this.carteGraphique(gl).slice(0, 60) + "/" + screen.width + "x" + screen.height, appareil = this.signature = debutNom + "/3"; let vu = reglages.fluidite; if (vu?.appareil === debutNom + "/2") vu = { ...vu, appareil, etape: Math.min(1, vu.etape || 0) };      // réglage d'avant, quand la roche s'éteignait tôt : on garde la qualité apprise, pas la roche éteinte
    const bon = vu && vu.appareil === appareil, mem = navigator.deviceMemory || 4;
    if (!this.fixe) { decor.qualite = this.image = bon ? vu.q : this.estimer(gl); this.etape = bon ? vu.etape || 0 : 0; this.plafond = bon && Date.now() - vu.quand < 14 * 86400000 ? vu.plafond ?? 1 : 1; if (bon && this.plafond === 1 && this.etape) this.etape--; }      // après deux semaines, on redonne une chance
    Object.assign(decor.limites, mem <= 2 ? { memoire: 36e6, charges: 2, octetsParImage: 1.2e6 } : mem <= 4 ? { memoire: 48e6, charges: 2, octetsParImage: 2e6 } : { memoire: 60e6, charges: 3, octetsParImage: 3e6 });
    decor.limites.rayon = .7 + .3 * decor.qualite; for (const p of decor.parties) p.eteinte = false; decor.presence.falaises = 1; this.appliquerEtapes(true); this.ouvert = performance.now(); this.n = 0; this.ecouter();
  },
  garder() { if (this.fixe) return; const v = { q: decor.qualite, etape: this.etape, plafond: this.plafond, appareil: this.signature, quand: this.quandPlafond || reglages.fluidite?.quand || Date.now() }, a = reglages.fluidite; if (!a || a.q !== v.q || a.etape !== v.etape || a.plafond !== v.plafond || a.appareil !== v.appareil) garderReglage("fluidite", v); },

  /* ---------- Mesure ---------- */
  ecouter() {
    const m = carte3D; if (!m || this.vue === m) return; this.vue = m; let boucle = 0, avant = 0, dessinee = false, debut = 0, k = 0;
    // une image ne compte que si la carte vient d'être redessinée ET qu'elle bouge : un doigt immobile ne fausse rien
    const tour = t => { if (this.vue !== m || carte3D !== m || !m.isMoving()) { boucle = 0; return; } boucle = requestAnimationFrame(tour); if (avant && dessinee && ++k > 3 && !document.hidden) this.noter(t - avant); avant = t; dessinee = false; };
    m.on("render", () => { if (decor.bouge()) dessinee = true; });
    m.on("movestart", () => { this.total.gestes++; this.changerEtape(); debut = performance.now(); avant = 0; k = 0; if (!boucle) boucle = requestAnimationFrame(tour); });
    m.on("moveend", () => { cancelAnimationFrame(boucle); boucle = 0; if (performance.now() - debut > 200) this.garder(); });
    m.once("remove", () => { cancelAnimationFrame(boucle); boucle = 0; this.vue = null; });
    document.addEventListener("visibilitychange", () => { avant = 0; k = 0; });
  },
  // une image vient de durer dt millisecondes
  noter(dt) {
    if (this.comparaison) return; const T = this.total; if (dt > 250 && this.precedente < 100) { this.precedente = dt; T.longues++; return; } this.precedente = dt; if (dt > 2000) return;      // pause isolée : le système, pas le décor
    T.images++; T.temps += dt; if (dt > 45) { const fin = performance.now(), C = this.causes; C.lentes++; if (this.longs.some(l => l[1] > fin - dt - 8 && l[0] < fin)) C.calcul++; else if (!carte3D.areTilesLoaded() || decor.enCours) C.chargement++; else C.dessin++; } T.bloc[T.k++ % 10] = dt; if (T.k >= 10) { let s = 0; for (const v of T.bloc) s += v; T.pire = Math.max(T.pire, s / 10); }      // « au pire » : moyenne des 10 images les plus lentes à la suite
    if (performance.now() - this.ouvert < 4000 || this.fixe || Math.abs(this.image - decor.qualite) > .01) return;       // pas de jugement pendant l'ouverture ni pendant un changement
    this.d[this.n++] = dt; this.duree = (this.duree || 0) + dt; if (this.n < FLUI.LOT && !(this.n >= 8 && this.duree > 900)) return; const l = this.tri.subarray(0, this.n); l.set(this.d.subarray(0, this.n)); l.sort(); const milieu = l[this.n >> 1], haut = l[this.n * .9 | 0], duree = this.duree; this.n = 0; this.duree = 0; this.juger(milieu, haut, duree);
  },
  juger(milieu, haut, duree) {
    this.milieu = milieu; this.lots++; const q = decor.qualite;
    if (this.avantEtape && this.etape) { if (milieu > this.avantEtape * .93) { this.sansGain = true; this.etape = this.voisine(-1); this.aChanger = true; } this.avantEtape = 0; }      // éteindre n'a rien changé : la lenteur vient d'ailleurs, on rallume et on n'insiste plus
    if (this.avantBaisse) { const [q0, ms] = this.avantBaisse; this.avantBaisse = null; if (milieu > ms * .9) { this.lentes = 0; this.inutile = performance.now(); return this.viser(q0); } }      // dessiner moins n'a pas accéléré : la lenteur vient d'ailleurs, on rend les arbres
    if (this.inutile && performance.now() - this.inutile < 120000) return;
    if (milieu > FLUI.LENT) {
      this.aise = 0; if (++this.lentes < 2 && milieu < 60) return; this.lentes = 0; if (this.essai) { this.plafond = Math.max(FLUI.MINI, q - .1); this.quandPlafond = Date.now(); this.essai = 0; }
      if (q > FLUI.MINI) { this.avantBaisse = [q, milieu]; return this.viser(Math.max(FLUI.MINI, q * Math.min(.85, Math.max(.5, 30 / milieu)))); }
      if (milieu > FLUI.TRES_LENT && this.etape < FLUI.ETAPES.length && !this.sansGain && ++this.rame >= 3) { this.rame = 0; this.avantEtape = milieu; this.etape = this.voisine(1); this.aChanger = true; }
    } else { this.lentes = 0; this.rame = 0; if (milieu < FLUI.AISE && haut < FLUI.LENT) { this.aise += duree; if (this.essai && this.aise > FLUI.PATIENCE) this.essai = 0; if (this.aise > FLUI.PATIENCE * (1 + this.etape) && q < this.plafond - .01) { this.aise = 0; this.essai = 1; this.viser(Math.min(this.plafond, q + .1)); } } else this.aise = 0; }
  },
  lentes: 0, rame: 0,
  // étape suivante ou précédente. Décor éteint, les arbres ne sont pas là : on saute ces étapes, sinon les éteindre « ne changerait rien » et le réglage s'arrêterait là
  voisine(sens) { let e = this.etape + sens; const vide = n => !decor.actif && /^arbres/.test(FLUI.ETAPES[n - 1] || ""); while (vide(e)) e += sens; return Math.min(FLUI.ETAPES.length, Math.max(0, e)); },
  viser(q) { decor.qualite = Math.round(q * 20) / 20; decor.limites.rayon = .7 + .3 * decor.qualite; this.n = 0; },

  /* ---------- Application ---------- */
  // Qualité de l'image en cours : elle rejoint la qualité visée par pas de .05, un toutes les 0,1 s en baisse, 0,4 s en hausse, et seulement quand la carte bouge
  qualiteImage() {
    const t = performance.now(), e = decor.qualite - this.image, P = decor.presence, veut = this.etape >= FLUI.ETAPES.length ? 0 : 1;
    if (this.fixe) this.image = decor.qualite; else if (e && decor.bouge() && t - this.dernierPas > (e < 0 ? 100 : 400)) { this.dernierPas = t; this.image = Math.abs(e) < .051 ? decor.qualite : this.image + Math.sign(e) * .05; }
    if (P.falaises !== veut && decor.bouge()) P.falaises = Math.min(1, Math.max(0, P.falaises + (veut ? .04 : -.04))); return this.image;
  },
  changerEtape() { if (this.aChanger) { this.aChanger = false; this.appliquerEtapes(false); } },
  appliquerEtapes(ouverture) {
    const net = this.etape >= 1 ? 1.4 : 2, m = carte3D; if (m?.setPixelRatio && (this.etape >= 1 || this.netteteBaissee)) { this.netteteBaissee = this.etape >= 1; m.setPixelRatio(Math.min(net, devicePixelRatio)); } if (ouverture && this.etape >= FLUI.ETAPES.length) decor.presence.falaises = 0;
    FLUI.ETAPES.forEach((nom, i) => { const p = decor.parties.find(p => p.nom === nom); if (!p?.maille) return; const oui = i < this.etape; if (oui === !!p.eteinte) return; p.eteinte = oui; for (const q of [...decor.cases.values()]) if (oui && q.partie === p) decor.jeter(q); });
  },
};
decor.qualiteImage = () => fluidite.qualiteImage();
decor.demarrer = gl => fluidite.demarrer(gl);
decor.changement = () => Object.assign(fluidite, { n: 0, duree: 0, lentes: 0, rame: 0, aise: 0, avantEtape: 0, avantBaisse: null, inutile: 0, sansGain: false, ouvert: performance.now() });      // Décor allumé ou éteint : ce qui a été mesuré avant ne vaut plus
decor.fixerQualite = q => { fluidite.fixe = q !== null; if (q !== null) { decor.qualite = fluidite.image = q; decor.limites.rayon = .7 + .3 * q; fluidite.etape = 0; fluidite.appliquerEtapes(true); if (decor.gl) viserDecor(); } };      // pour les essais ; null rend la main au réglage automatique
Object.defineProperty(decor, "etatFluidite", { get() { const f = fluidite; return { qualite: decor.qualite, image: f.image, etape: f.etape, eteint: FLUI.ETAPES.slice(0, f.etape), plafond: f.plafond, msParImage: f.milieu ? Math.round(f.milieu) : null, causeAilleurs: f.sansGain, econome: decor.econome(), puce: f.puce || f.carteGraphique(decor.gl || { getExtension() {}, getParameter() {} }), memoire: Math.round(decor.memoire() / 1e5) / 10 }; } });

try { new PerformanceObserver(l => { for (const e of l.getEntries()) { fluidite.longs.push([e.startTime, e.startTime + e.duration]); if (fluidite.longs.length > 20) fluidite.longs.shift(); } }).observe({ type: "longtask", buffered: false }); } catch { /* mesure absente : rien à faire */ }
/* ---------- Ouverture chronométrée ---------- */
{ const origine = chargerMoteur3D; chargerMoteur3D = function () { Object.assign(decor.mesures, { ouverture: performance.now(), premier: 0, complet: 0 }); return origine(); }; }
/* ---------- Octets reçus ----------
   Taille annoncée par le serveur (donc comprimée) quand elle est donnée ; sinon taille réelle du relief, et longueur du texte pour les objets (la vérité est alors plus basse). */
{ const origine = window.fetch; window.fetch = function (a, o) { const depart = performance.now(), p = origine.call(this, a, o), u = typeof a === "string" ? a : a?.url || ""; if (/^https?:/.test(u)) p.then(r => {
    const R = fluidite.recus, n = +r.headers.get("content-length") || 0, relief = /x-bil/.test(u); if (performance.now() - depart < 25) { R.relues++; return; } R.demandes++; if (relief) R.relief += n || (r.ok ? 4 * (/[?&]WIDTH=(\d+)/.exec(u)?.[1] || 0) * (/[?&]HEIGHT=(\d+)/.exec(u)?.[1] || 0) : 0); else if (/wfs/i.test(u)) R.objets += n; else if (/^image\//.test(r.headers.get("content-type") || "")) R.images += n; else R.autres += n; }, () => {}); return p; }; }
/* ---------- Bilan en français, pour la version d'essai ---------- */
function bilanFluidite() {
  const f = fluidite, T = f.total, R = f.recus, M = decor.mesures, v = (x, n = 0) => x.toFixed(n).replace(".", ","), mille = n => Math.round(n).toLocaleString("fr-FR"), ips = ms => v(1000 / ms), Mo = n => v(n / 1e6, 1) + " Mo", s = decor.scene, duree = t => t && M.ouverture ? v((t - M.ouverture) / 1000, 1) + " s" : "pas encore";
  const noms = { nettete: "netteté réduite", falaises: "roche éteinte", arbres: "arbres proches simplifiés", "arbres-loin": "forêt éteinte" };
  return [T.images > 9 ? "Fluidité : " + ips(T.temps / T.images) + " images par seconde en moyenne pendant les gestes, " + ips(T.pire || T.temps / T.images) + " au pire (" + T.images + " images, " + T.longues + " pauses isolées)." : "Fluidité : pas encore mesurée, bouge la carte quelques secondes.",
    "Images lentes (plus de 45 ms) : " + f.causes.lentes + ", dont " + f.causes.calcul + " pendant un calcul, " + f.causes.chargement + " pendant un chargement, " + f.causes.dessin + " au dessin seul.",
    "Qualité : " + Math.round(decor.qualite * 100) + " %" + (f.fixe ? " (fixée à la main)" : "") + (f.etape ? ", " + FLUI.ETAPES.slice(0, f.etape).map(n => noms[n]).join(", ") : "") + (f.sansGain ? ", la lenteur ne vient pas du décor" : "") + ".",
    "Dessin : " + mille(s?.triangles || 0) + " triangles, " + (s?.appels || 0) + " appels, " + Mo(decor.memoire()) + " de mémoire graphique (estimation).",
    "Ouverture : premiers objets en " + duree(M.premier) + ", décor complet en " + duree(M.complet) + ".",
    "Reçu depuis le lancement : relief " + Mo(R.relief) + ", objets " + Mo(R.objets || M.texteObjets) + ", images " + Mo(R.images) + ", " + mille(R.demandes) + " demandes, " + mille(R.relues) + " relues dans le téléphone" + (decor.econome() ? " (mode économe)" : "") + ".",
    "Appareil : " + (f.puce || (decor.gl ? f.carteGraphique(decor.gl) : "?")) + ", " + (navigator.deviceMemory || "?") + " Go, " + (navigator.hardwareConcurrency || "?") + " coeurs, écran " + (s ? s.ecran.join(" x ") : "?") + "."].join("\n");
}
/* ---------- Comparaison automatique, pour la version d'essai ----------
   La carte tourne toute seule sur la même vue, en éteignant une partie après l'autre : on voit laquelle coûte. Rien n'est gardé dans les réglages. */
async function comparerDecor(dire) {
  const m = carte3D, f = fluidite, P = m.painter, rendu = P.render, avant = { fixe: f.fixe, force: FALAISES.force, net: m.getPixelRatio(), cap: m.getBearing() }, res = []; let calcul = 0, nb = 0, dernier = 0;
  const est = (...l) => p => l.includes(p.nom), CAS = [["tout"], ["relief d'avant", { brut: 128 }], ["relief grossier", { brut: 32 }], ["sans les arbres", { masque: est("arbres", "arbres-loin") }], ["sans la roche", { force: 0 }], ["sans les bâtiments", { masque: est("batiments") }], ["sans aucun décor", { masque: () => true, force: 0 }], ["image moins fine", { net: 1.4 }], ["sans les noms", { noms: false }], ["tout, une seconde fois"]];
  P.render = function (...a) { const t = performance.now(); try { return rendu.apply(this, a); } finally { calcul += performance.now() - t; nb++; } }; f.fixe = f.comparaison = true;
  const tourner = duree => new Promise(fin => { const l = []; let av = 0, fini = false; const image = t => { if (av) l.push(t - av); av = t; if (!fini) requestAnimationFrame(image); }; const stop = () => { if (fini) return; fini = true; clearTimeout(garde); m.off("moveend", stop); fin(l.slice(3)); }, garde = setTimeout(stop, duree + 3000);
    m.jumpTo({ bearing: avant.cap }); setTimeout(() => { m.on("moveend", stop); requestAnimationFrame(image); m.easeTo({ bearing: avant.cap + 150, duration: duree, easing: x => x, essential: true }); }, 700); });
  try {
    dire("Préparation : la carte fait un tour…"); await tourner(6000);
    for (let i = 0; i < CAS.length; i++) { if (m !== carte3D) return null; const [nom, { masque, force, net, brut = 0, noms = true } = {}] = CAS[i]; FINESSE.brut = brut; if (m.getLayer("noms")) m.setLayoutProperty("noms", "visibility", noms ? "visible" : "none"); dire("Essai " + (i + 1) + " sur " + CAS.length + " : " + nom + ". Ne touche pas l'écran."); decor.masquees = masque || null; FALAISES.force = force ?? avant.force; const n = Math.min(net ?? avant.net, avant.net); if (m.getPixelRatio() !== n) m.setPixelRatio(n);
      calcul = nb = 0; const l = (await tourner(5000)).sort((a, b) => a - b), s = l.reduce((a, b) => a + b, 0), lents = l.slice(-Math.max(1, l.length / 20 | 0)); dernier = nb ? calcul / nb : 0; if (l.length) res.push([nom, 1000 * l.length / s, 1000 * lents.length / lents.reduce((a, b) => a + b, 0), dernier]); }
  } finally { P.render = rendu; decor.masquees = null; FINESSE.brut = 0; FALAISES.force = avant.force; if (m === carte3D && m.getLayer("noms")) m.setLayoutProperty("noms", "visibility", "visible"); f.fixe = avant.fixe; f.comparaison = false; if (m === carte3D) { if (m.getPixelRatio() !== avant.net) m.setPixelRatio(avant.net); m.jumpTo({ bearing: avant.cap }); } }
  const c = m.getCenter(); return ["Comparaison à " + c.lat.toFixed(3) + ", " + c.lng.toFixed(3) + ", zoom " + m.getZoom().toFixed(1) + ", qualité " + Math.round(decor.qualite * 100) + " %", "(images par seconde / au pire / calcul par image)", ...res.map(r => r[0] + " : " + Math.round(r[1]) + " / " + Math.round(r[2]) + " / " + r[3].toFixed(1).replace(".", ",") + " ms")].join("\n");
}
