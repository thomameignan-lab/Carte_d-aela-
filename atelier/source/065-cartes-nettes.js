/* ======================================================================
   3b. CARTES PLUS LISIBLES : pentes, courbes sur la photo, SCAN 25 sur écran fin
   Rien ici ne change une classe de pente ni une valeur de l'IGN : seulement la façon de la poser à l'écran.
   ====================================================================== */
const ECRAN_FIN = devicePixelRatio >= 2;                             // téléphone : 2 à 3 points d'écran pour un point de carte
const CARTES_SOMBRES = ["photo", "hiver", "photohiver"];             // fonds où une couleur « à l'encre » disparaîtrait dans les forêts

/* PENTES : posées comme une encre sur une carte claire (« darken » : chaque point garde le plus foncé des deux). Traits, chemins et noms restent entiers.
   Sur une photo, l'encre serait noire sur noir : la couleur est posée par-dessus, et ne la cache jamais tout à fait. */
function pentesALEncre() { const l = ordre.slice(ordre.indexOf("pentes") + 1).find(id => active(id) && COUCHES[id].fond); return !!l && !CARTES_SOMBRES.includes(l); }
const fonduPentes = v => pentesALEncre() || v <= .6 ? v : .6 + (v - .6) * .3;      // sur une photo : 100 % au curseur = 72 % de couleur
function accorderPentes() {                                          // appelée dès que la pile de cartes ou un fondu change
  const c = cartes.pentes; if (!c || !carte.hasLayer(c.couche)) return; c.couche.getContainer()?.classList.toggle("encre", pentesALEncre()); c.couche.setOpacity(fonduPentes(c.curseur.value / 100));
}

/* Bords des pentes : l'image de l'IGN est faite de petits carrés, visibles de près. Chaque point de l'écran prend la classe la plus présente autour de lui (2,3 m).
   Pas de fondu entre deux couleurs : du jaune mêlé à du rouge ferait un faux orange. Si l'image n'a pas les quatre couleurs connues, elle est montrée telle quelle. */
const FLOU_PENTES = 2.3, ZOOM_BORDS = 15, COULEURS_PENTES = LEGENDE_PENTES.map(([c]) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
function classePente(v) {                                            // v : couleur d'un point (alpha, bleu, vert, rouge) ; 0 : aucune, 1 à 4 : la classe, -1 : inconnue
  const a = v >>> 24, r = v & 255, b = v >> 8 & 255, c = v >> 16 & 255; if (a < 40 || Math.min(r, b, c) > 235) return 0; if (a < 200) return -1; let bon = -1, e = 70;
  COULEURS_PENTES.forEach(([x, y, z], i) => { const d = Math.hypot(x - r, y - b, z - c); if (d < e) { e = d; bon = i + 1; } }); return bon;
}
function lisserPresence(f, t, r) {                                   // moyenne sur 2r+1 points, en largeur puis en hauteur, par sommes glissantes : même durée quel que soit r
  const N = 256; for (let y = 0; y < N; y++) { const o = y * N, d = f[o], e = f[o + N - 1]; let v = (r + 1) * d; for (let x = 1; x <= r; x++) v += f[o + x]; for (let x = 0; x < N; x++) { t[o + x] = v; v += (x + r + 1 < N ? f[o + x + r + 1] : e) - (x < r ? d : f[o + x - r]); } }
  const v = new Int32Array(N); for (let x = 0; x < N; x++) v[x] = (r + 1) * t[x]; for (let y = 1; y <= r; y++) for (let x = 0; x < N; x++) v[x] += t[y * N + x];
  for (let y = 0; y < N; y++) { const o = y * N, p = Math.min(N - 1, y + r + 1) * N, q = Math.max(0, y - r) * N; for (let x = 0; x < N; x++) { f[o + x] = v[x]; v[x] += t[p + x] - t[q + x]; } }
}
function bordsPentes(img, z) {                                       // rend une toile de 512 points, ou null s'il n'y a rien à refaire
  if (z < ZOOM_BORDS) return null; const N = 256, NN = N * N, k = document.createElement("canvas"); k.width = k.height = N; const g = k.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, N, N);
  const p = new Uint32Array(g.getImageData(0, 0, N, N).data.buffer), connues = new Map(), cl = new Uint8Array(NN), nombre = [0, 0, 0, 0, 0], vraie = [0, 0, 0, 0, 0], forts = [0, 0, 0, 0, 0]; let inconnus = 0;
  for (let i = 0; i < NN;) { const v = p[i], de = i; while (i < NN && p[i] === v) i++; let q = connues.get(v); if (!q) { if (connues.size > 200) return null; connues.set(v, q = { c: classePente(v), n: 0 }); } q.n += i - de; if (q.c > 0) cl.fill(q.c, de, i); }      // par suites de points pareils : bien plus rapide
  for (const [v, { c, n }] of connues) if (c < 0) inconnus += n; else { nombre[c] += n; if (c && n > forts[c]) { forts[c] = n; vraie[c] = v; } }      // la couleur exacte de l'image, pas celle de la légende
  const la = [0, 1, 2, 3, 4].filter(c => nombre[c]), L_ = la.length; if (L_ < 2 || inconnus > NN / 50) return null;
  // présence de chaque classe autour de chaque point
  const r = Math.round((Math.sqrt(6 * (FLOU_PENTES / (110700 / 2 ** z)) ** 2 + 1) - 1) / 2), plein = (2 * r + 1) ** 4, t = new Int32Array(NN), poids = la.map(c => { const f = new Int32Array(NN); for (let i = 0; i < NN; i++) if (cl[i] === c) f[i] = 1; if (r) { lisserPresence(f, t, r); lisserPresence(f, t, r); } return f; }), rang = [0, 0, 0, 0, 0]; la.forEach((c, i) => rang[c] = i);
  const D = 512, sortie = new ImageData(D, D), o = new Uint32Array(sortie.data.buffer);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {          // un point de l'image donne quatre points à l'écran
    const i = y * N + x, h = y ? i - N : i, b = y < N - 1 ? i + N : i, G = x ? 1 : 0, E = x < N - 1 ? 1 : 0, f0 = poids[rang[cl[i]]], ou = 4 * y * N + 2 * x;
    if (f0[i] === plein && f0[h - G] === plein && f0[h + E] === plein && f0[b - G] === plein && f0[b + E] === plein && f0[h] === plein && f0[b] === plein && f0[i - G] === plein && f0[i + E] === plein) { o[ou] = o[ou + 1] = o[ou + D] = o[ou + D + 1] = vraie[cl[i]]; continue; }
    let m0 = -1, m1 = -1, m2 = -1, m3 = -1; for (let c = 0; c < L_; c++) { const f = poids[c], v = vraie[la[c]], a = 9 * f[i], n = 3 * f[h], s = 3 * f[b], w = 3 * f[i - G], e = 3 * f[i + E]; let q = a + n + w + f[h - G]; if (q > m0) { m0 = q; o[ou] = v; } q = a + n + e + f[h + E]; if (q > m1) { m1 = q; o[ou + 1] = v; } q = a + s + w + f[b - G]; if (q > m2) { m2 = q; o[ou + D] = v; } q = a + s + e + f[b + E]; if (q > m3) { m3 = q; o[ou + D + 1] = v; } }
  }
  k.width = k.height = D; g.putImageData(sortie, 0, 0); return k;
}

/* COURBES DE NIVEAU sur une photo : traits crème, bordés d'une ombre fine. Visibles sur la forêt comme sur le rocher, la photo reste nette autour. */
const CREME = [255, 244, 205];
function courbesClaires(img) {
  const N = 256, s = document.createElement("canvas"); s.width = s.height = N; const h = s.getContext("2d", { willReadFrequently: true }); h.drawImage(img, 0, 0, N, N); const d = h.getImageData(0, 0, N, N), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const f = p[i + 3] * (1 - Math.min(p[i], p[i + 1], p[i + 2]) / 255); p[i] = CREME[0]; p[i + 1] = CREME[1]; p[i + 2] = CREME[2]; p[i + 3] = Math.min(255, f * 1.1); }      // fond blanc ou transparent : les deux conviennent
  h.putImageData(d, 0, 0); const k = document.createElement("canvas"); k.width = k.height = N; const g = k.getContext("2d"); g.shadowColor = "rgba(0,0,0,.75)"; g.shadowBlur = 1.5; g.drawImage(s, 0, 0); return k;
}

// Une image retouchée, pour la carte à plat comme pour la 3D : même forme { img, sx, sy, s } que morceauImage
const RETOUCHES = { pentes: bordsPentes, courbes: courbesClaires };
function retoucher(genre, p, z) { const k = RETOUCHES[genre](p.img, z), r = k && k.width / p.img.width; return k ? { img: k, sx: p.sx * r, sy: p.sy * r, s: p.s * r } : p; }
function poserToile(k, q) { if (q.width !== k.width) k.width = k.height = q.width; const g = k.getContext("2d"); g.clearRect(0, 0, k.width, k.height); g.drawImage(q, 0, 0); }
/* À plat, l'image de l'IGN s'affiche tout de suite, puis ses bords sont refaits une image à la fois, doigt levé : la carte ne saccade pas. */
let aLisser = [], minuterieLisser;
function peindreRetouche(k, o) { if (o.retouche !== "pentes") return poserToile(k, RETOUCHES[o.retouche](k._img)); poserToile(k, k._img); if (k._z >= ZOOM_BORDS && (ECRAN_FIN || carte.getZoom() > k._z)) { aLisser.push(k); clearTimeout(minuterieLisser); minuterieLisser = setTimeout(lisserSuite, 60); } }
function lisserSuite() {
  if (carte.dragging.moving() || carte._animatingZoom) { minuterieLisser = setTimeout(lisserSuite, 150); return; }
  let k; while ((k = aLisser.shift()) && !k.isConnected); if (!k) return; const q = bordsPentes(k._img, k._z); if (q) poserToile(k, q); minuterieLisser = setTimeout(lisserSuite, 15);
}

/* SCAN 25 sur écran fin : à l'échelle du zoom 15, on prend les images du zoom 16. C'est le même dessin, à la même taille, deux fois plus fin.
   Pas si l'on économise les données ni si le réseau est lent. Une image du zoom 15 déjà dans le téléphone et pas la 16 : on garde la 15. */
const reseauRapide = () => { const c = navigator.connection; return !c || !c.saveData && !/2g|3g/.test(c.effectiveType || "") && !(c.downlink < 2); };
const zoomFin = (o, z) => o.zoomFin && z === o.zoomFin - 1 && ECRAN_FIN && (!navigator.onLine || reseauRapide()) ? o.zoomFin : z;
const dejaLa = u => imagesEnMemoire.has(u) || clesHorsLigne.has(u);
const garderLarge = (c, { x, y, z }) => c.options.zoomFin === z && carte.getZoom() < z && !c.options.detail && !dejaLa(L.Util.template(c._url, { z, x, y })) && dejaLa(L.Util.template(c._url, { z: z - 1, x: x >> 1, y: y >> 1 }));
/* De très près (zooms 17 et 18), le SCAN 25 n'est plus qu'agrandi. Au choix : le Plan IGN prend la suite. S'il manque (hors ligne), le SCAN 25 agrandi reste. */
const suiteEnPlan = o => o.suite && reglages.suitePlan === true;

/* COURBES REFUSÉES : l'IGN range ses images dans des « grilles », et l'adresse des courbes en nomme une (PM_6_18).
   Si le serveur la refuse 3 fois de suite (400 ou 404) sans avoir jamais rien donné, on essaie une fois avec la grille ordinaire (PM).
   Refusée aussi : la couche se cache jusqu'à la prochaine ouverture, sans message. L'éteindre puis la rallumer la redemande. */
const REFUS_COURBES = 3, courbes = { refus: 0, recues: false, adresse: COUCHES.courbes.url };
function noterCourbes(url, reponse) {                                // appelée à chaque réponse du serveur (voir demanderImage)
  if (courbes.recues || !url.startsWith(COUCHES.courbes.url.split("&TILEMATRIX=")[0] + "&TILEMATRIX=")) return;
  if (reponse === 200) { courbes.recues = true; return; }
  if (reponse !== 400 && reponse !== 404 || ++courbes.refus < REFUS_COURBES) return;
  const ordinaire = courbes.adresse.replace("=PM_6_18", "=PM"), premiere = COUCHES.courbes.url !== ordinaire; courbes.refus = 0;
  if (premiere) changerCourbes(ordinaire, false); else changerCourbes(courbes.adresse, true);
}
function changerCourbes(adresse, refusee) {
  COUCHES.courbes.url = adresse; COUCHES.courbes.refusee = refusee; const c = cartes.courbes; if (!c) return;
  c.couche.setUrl(adresse, refusee); actualiserCouches(); if (carte3D) rhabiller3D();
}
function redemanderCourbes() { courbes.refus = 0; COUCHES.courbes.refusee = false; }
