/* ======================================================================
   14b. VISER : le panorama depuis l'endroit où l'on est, qui tourne avec le téléphone
   Pour chaque direction, on avance sur le relief en s'éloignant de l'œil. Un point se voit s'il dépasse tout ce qui est devant lui.
   Le résultat est une longue image à 360 degrés ; l'écran n'en montre que la partie visée. Un sommet caché par une crête n'est pas nommé.
   ====================================================================== */
const HAUT_NOMS = 84, PANO = { pas: .06, bas: -22, haut: 50, portee: 45000 }, CHAMP_VISEUR = 50, NOMS_VISEUR = [[2, 60], [3, 40], [4, 18], [6, 7]]; let attenteViseur = false;     // NOMS_VISEUR : [importance, nommé jusqu'à (km)]
const viseeDe = (alpha, beta, gamma) => { const R = Math.PI / 180, [a, b, c] = [alpha * R, beta * R, gamma * R]; return { cap: Math.atan2(-Math.cos(a) * Math.sin(c) - Math.sin(a) * Math.sin(b) * Math.cos(c), -Math.sin(a) * Math.sin(c) + Math.cos(a) * Math.sin(b) * Math.cos(c)) / R, haut: Math.asin(Math.max(-1, Math.min(1, -Math.cos(b) * Math.cos(c)))) / R }; };
const nomCap = c => ["le nord", "le nord-est", "l'est", "le sud-est", "le sud", "le sud-ouest", "l'ouest", "le nord-ouest"][Math.round(c / 45) % 8];
/* Deux sources : le gyroscope (« deviceorientation »), vif et sans à-coups mais sans nord ; la boussole, qui connaît le nord mais traîne et se laisse troubler par le métal.
   Le gyroscope mène ; l'écart entre les deux (v.ecartNord) est suivi très lentement, et ne bouge plus une fois la ligne calée sur la crête. */
const ecartAngle = a => ((a + 540) % 360 + 360) % 360 - 180;
function orienterViseur(v, a, b, c, vif) {                           // a, b, c : angles du téléphone, a déjà ramené au nord
  const R = Math.PI / 180, [A, B, C] = [a * R, b * R, c * R], [sa, ca, sb, cb, sc, cc] = [Math.sin(A), Math.cos(A), Math.sin(B), Math.cos(B), Math.sin(C), Math.cos(C)], neuf = [-ca * sc - sa * sb * cc, -sa * sc + ca * sb * cc, -cb * cc, -sa * cb, ca * cb, sb], t = v.axes; v.axes = t ? t.map((o, i) => o * (1 - vif) + neuf[i] * vif) : neuf;      // regard et haut du téléphone
  const m = performance.now(); (v.passe ||= []).push([m, v.axes]); while (v.passe.length > 2 && m - v.passe[0][0] > 600) v.passe.shift();
  const q = viseeDe(a, b, c), k = (q.cap + DECLINAISON) * R, p = v.v; if (Math.abs(q.haut) > 80) return; v.v = p ? [p[0] * (1 - vif) + Math.sin(k) * vif, p[1] * (1 - vif) + Math.cos(k) * vif, p[2] * (1 - vif) + q.haut * vif] : [Math.sin(k), Math.cos(k), q.haut];      // téléphone à plat : il ne vise rien
  suivreArret(v, m); tournerViseur();
}
function viserSelon(e) {                                             // boussole
  const v = viseur; if (!v || e.beta == null) return; let a = e.alpha; if (e.webkitCompassHeading != null) a += capDe(e.alpha, e.beta, e.gamma) - e.webkitCompassHeading; else if (!e.absolute || a == null) return; v.capteur = true;
  if (!v.gyro || performance.now() - v.gyro.t > 300) { orienterViseur(v, a, e.beta, e.gamma, .2); return; }      // pas de gyroscope : comme avant
  const vrai = viseeDe(a, e.beta, e.gamma), rel = viseeDe(v.gyro.a, v.gyro.b, v.gyro.c); if (Math.abs(vrai.haut) > 70) return; const d = ecartAngle(vrai.cap - rel.cap); if (v.ecartNord == null) v.ecartNord = d; else if (!v.cale && (v.calme || 0) < .4) v.ecartNord += ecartAngle(d - v.ecartNord) * .03;      // on n'écoute la boussole que téléphone presque immobile : en tournant, elle est en retard
}
function gyroscope(e) {
  const v = viseur; if (!v || e.absolute || e.alpha == null || e.beta == null) return; v.gyro = { a: e.alpha, b: e.beta, c: e.gamma, t: performance.now() }; if (e.webkitCompassHeading != null) viserSelon(e); if (v.ecartNord == null) return; orienterViseur(v, e.alpha - v.ecartNord, e.beta, e.gamma, .6);
}
// L'image de la caméra arrive un peu après le mouvement : on dessine la ligne avec la direction d'il y a un instant, pour qu'elles bougent ensemble
const RETARD_CAMERA = 85;
function axesPour(v) { const l = v.passe; if (!v.gyro || !l || l.length < 2) return v.axes; const t = performance.now() - (v.retard || RETARD_CAMERA); if (t >= l[l.length - 1][0]) return l[l.length - 1][1]; let i = l.length - 2; while (i > 0 && l[i][0] > t) i--; const [ta, a] = l[i], [tb, b] = l[i + 1], k = Math.max(0, Math.min(1, (t - ta) / Math.max(1, tb - ta))); return a.map((o, n) => o * (1 - k) + b[n] * k); }
// Quand on s'arrête après avoir bougé, la ligne se recale doucement sur la crête
function suivreArret(v, m) {
  const l = v.passe, vieux = l.find(q => m - q[0] < 260) || l[0], dt = (m - vieux[0]) / 1000; if (dt < .08) return; const x = v.axes, y = vieux[1], vit = Math.acos(Math.max(-1, Math.min(1, (x[0] * y[0] + x[1] * y[1] + x[2] * y[2]) / (Math.hypot(x[0], x[1], x[2]) * Math.hypot(y[0], y[1], y[2]) || 1)))) * 180 / Math.PI / dt; v.calme = vit / 10;
  if (vit > 6) { v.bouge = true; v.arret = 0; return; } v.arret ||= m; if (v.photo && v.cale && v.bouge && m - v.arret > 450 && m - (v.touche || 0) > 2500 && !v.calage) { v.bouge = false; calerPhoto(true); }
}
const AIDE_VISEUR = "Tourne-toi vers la montagne. Écarte deux doigts pour zoomer.";
// Relief autour de l'œil, en quatre anneaux : 7 m par point jusqu'à 3 km, 13 m jusqu'à 7 km, 27 m jusqu'à 14 km, 50 m au-delà.
// D'abord le relief mondial, rapide mais arrondi ; puis, pour les trois premiers, celui de l'IGN, qui rend leur forme aux falaises.
async function mondeOuMoins(z, x, y) { for (let e = 0; e <= 3; e++) { const a = await altitudesMonde(z - e, x >> e, y >> e).catch(() => null); if (a) return e ? agrandirAltitudes(a, e, x, y) : a; if (navigator.onLine && e) break; } return null; }      // sans réseau, on se contente d'un relief plus grossier
/* APPAREIL PHOTO : l'image de la caméra, avec par-dessus la ligne de crête et les noms calculés. Le téléphone peut être penché : chaque direction est projetée comme le ferait l'objectif. */
let fluxCamera = null; const AIDE_PHOTO = "Vise une crête bien nette sur le ciel.";
async function allumerPhoto() {
  const v = viseur; if (!v?.pret) return; v.carte = false; v.photo = true; listerDispositions(); $("aideViseur").textContent = "J'ouvre l'appareil photo…";
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("absent"); if (!fluxCamera) { const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (viseur !== v || !v.photo) { f.getTracks().forEach(t => t.stop()); return; } fluxCamera = f;
      const nom = () => fluxCamera.getVideoTracks()[0]?.label || "", arriere = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === "videoinput" && /back|arri|environment/i.test(d.label)), bon = arriere.find(d => /camera2? ?0\b/i.test(d.label));      // le numéro 0 est l'objectif principal, les autres le très grand-angle ou le zoom
      if (bon && nom() !== bon.label) { fluxCamera.getTracks().forEach(t => t.stop()); fluxCamera = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: bon.deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } } }).catch(() => null) || await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } }); if (viseur !== v || !v.photo) return eteindrePhoto(); }
      v.objectif = nom() || "arriere"; if (reglages.champsPhoto?.[v.objectif]) reglages.champPhoto = reglages.champsPhoto[v.objectif]; }
    const c = $("camera"); c.srcObject = fluxCamera; c.hidden = false; await c.play().catch(() => {}); if (c.requestVideoFrameCallback) { const mesurer = (m, info) => { if (viseur !== v || !v.photo) return; if (info.captureTime) { const d = performance.now() - info.captureTime; if (d > 5 && d < 300) v.retard = v.retard ? v.retard * .9 + d * .1 : d; } c.requestVideoFrameCallback(mesurer); }; c.requestVideoFrameCallback(mesurer); } $("aideViseur").textContent = v.capteur ? AIDE_PHOTO : SANS_BOUSSOLE; tournerViseur(); attendreCrete(v);
  } catch (e) { v.photo = false; eteindrePhoto(); listerDispositions(); tournerViseur(); dire(e.name === "NotAllowedError" ? "Appareil photo refusé. Autorise-le dans les réglages Android de l'appli." : "Appareil photo indisponible sur cet appareil."); $("aideViseur").textContent = AIDE_VISEUR; while (viseur === v && !v.fini) await pause(200); if (viseur === v && !v.photo && !v.carte) configurerViseur({ nom: "Photo d'été", pile: Object.entries(MELANGES["Photo d'été"]) }); }
}
// Cherche l'échelle f et le décalage (tx, ty) qui posent la crête calculée sur la limite ciel / terrain de l'image. X, Y : crête en unités d'objectif, centrée ; image w x h en pixels RGBA.
function calerCrete(px, w, h, X, Y, fMin, fMax, dxMax, dyMax) {
  const C = new Float32Array(w * (h + 1)), K = new Float32Array(w * (h + 1));      // cumuls par colonne : ciel, clarté
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { const o = (y * w + x) * 4, r = px[o], v = px[o + 1], b = px[o + 2], l = .3 * r + .59 * v + .11 * b, bleu = Math.max(0, Math.min(1, (b - r - 4) / 24)) * Math.max(0, Math.min(1, (l - 70) / 50)), blanc = Math.max(0, Math.min(1, (l - 205) / 25)) * (Math.max(r, v, b) - Math.min(r, v, b) < 24 ? 1 : 0); C[(y + 1) * w + x] = C[y * w + x] + Math.max(bleu, blanc); K[(y + 1) * w + x] = K[y * w + x] + l; }
  const moy = (T, x, a, b) => { a = Math.max(0, a); b = Math.min(h, b); return b > a ? (T[b * w + x] - T[a * w + x]) / (b - a) : 0; }, large = X[X.length - 1] - X[0];
  const note = (f, tx, ty, pas, e) => { let s = 0, n = 0; for (let i = 0; i < X.length; i += pas) { const x = Math.round(w / 2 + f * X[i] + tx), y = Math.round(h / 2 + f * Y[i] + ty); if (x < 0 || x >= w || y < 4 || y > h - 4) continue; n++; s += moy(C, x, y - e, y - 1) - moy(C, x, y + 1, y + e) + .5 * Math.max(-1, Math.min(1, (moy(K, x, y - 4, y - 1) - moy(K, x, y + 1, y + 4)) / 45)); } return n * pas / X.length * f * large < w * .5 ? -1 : s / n; };
  let top = []; const garder = (o, k) => { if (top.length < k || o.s > top[top.length - 1].s) { top.push(o); top.sort((a, b) => b.s - a.s); if (top.length > k) top.length = k; } };
  for (let f = fMin; f <= fMax * 1.001; f *= 1.06) for (let tx = -dxMax; tx <= dxMax; tx += 5) for (let ty = -dyMax; ty <= dyMax; ty += 5) garder({ f, tx, ty, s: note(f, tx, ty, 4, 14) }, 12);
  for (const [df, d, e] of [[.02, 2, 9], [.006, 1, 6]]) { const l = top; top = []; for (const o of l) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) { const f = o.f * (1 + a * df), tx = o.tx + b * d, ty = o.ty + c * d; garder({ f, tx, ty, s: note(f, tx, ty, 2, e) }, 6); } }
  return top[0];
}
// Calage automatique : compare la crête calculée à la limite du ciel dans l'image. Corrige à la fois la boussole, l'inclinaison et le grossissement de l'objectif.
async function calerPhoto(discret) {
  const v = viseur, c = $("camera"); if (!v?.photo || !c.videoWidth || !v.crete || v.calage) return; v.calage = true; if (!discret && (v.zoom || 1) > 1) { sansZoom(v); await pause(700); } if (!discret) { $("aideViseur").textContent = "Je cherche la crête dans l'image…"; await pause(30); }
  try {
    const k = $("panorama"), w0 = k.clientWidth, h0 = k.clientHeight, w = 180, h = Math.round(w * h0 / w0), t = document.createElement("canvas"); t.width = w; t.height = h; const g = t.getContext("2d", { willReadFrequently: true }), e = Math.max(w / c.videoWidth, h / c.videoHeight); g.drawImage(c, (w - c.videoWidth * e) / 2, (h - c.videoHeight * e) / 2, c.videoWidth * e, c.videoHeight * e); const px = g.getImageData(0, 0, w, h).data, R = Math.PI / 180, long = Math.max(w, h) / 2;
    const essai = (dc, dh, champ, marge, decale) => {               // crête autour de la direction visée, projetée avec une focale de 1
      const X = [], Y = [], q = reperePhoto(v, dc, dh); for (let a = -52; a <= 52; a += PANO.pas * 4) { const i = ((Math.round((q.cap + a) / PANO.pas) % v.l) + v.l) % v.l, o = v.crete[i] === v.crete[i] && q.projeter(i * PANO.pas, v.crete[i]); if (o && (!X.length || o[0] > X[X.length - 1])) { X.push(o[0]); Y.push(o[1]); } } if (X.length < 60) return null;
      const f = long / Math.tan(champ / 2 * R), o = calerCrete(px, w, h, X, Y, f / marge, f * marge, decale, decale * 1.2); if (!o) return null; return { s: o.s, dc: dc - Math.atan(o.tx / o.f) / R, dh: dh + Math.atan(o.ty / o.f) / R, champ: 2 * Math.atan(long / o.f) / R }; };
    if (discret) {                                                  // recalage après un mouvement : petite recherche autour, et seulement si c'est au moins aussi convaincant qu'avant
      const o = essai(v.dc, v.dh, 2 * Math.atan(Math.tan((reglages.champPhoto || 72) / 2 * R) / (v.zoomCam || 1)) / R, v.zoomCam > 1 ? 1.03 : 1.015, 26); if (!o || o.s < Math.max(.68, (v.note || .7) - .22) || viseur !== v || !v.photo) return; const a = v.dc, b = v.dh, da = o.dc - a, db = o.dh - b; if (Math.hypot(da, db) > 9) return; for (let k = 1; k <= 8; k++) { if (viseur !== v || m0(v)) return; const e = k / 8, q = e * e * (3 - 2 * e); v.dc = a + da * q; v.dh = b + db * q; tournerViseur(); await pause(28); } return;
    }
    const connu = reglages.champsPhoto?.[v.objectif], champ = connu || 72, marge = connu ? 1.08 : 1.9; let m = essai(v.dc, v.dh, champ, marge, 75);
    let seuil = .68; if (!m || m.s < seuil) { seuil = .72; for (let a = 20; a < 360 && viseur === v; a += 20) { const o = essai(v.dc + a, v.dh, champ, marge, 60); if (o && o.s > (m?.s ?? -1)) m = o; if (a % 60 === 0) await pause(0); } }      // boussole perdue : on fait le tour complet
    if (viseur !== v || !v.photo) return; if (!m || m.s < seuil) { $("aideViseur").textContent = "Crête non trouvée. Vise une crête bien nette sur le ciel, ou glisse la ligne du doigt."; return; }
    m = essai(m.dc, m.dh, m.champ, 1.05, 14) || m; v.dc = ((m.dc + 540) % 360) - 180; v.dh = m.dh; reglages.champPhoto = m.champ; garderReglage("champPhoto", m.champ); garderReglage("champsPhoto", { ...reglages.champsPhoto, [v.objectif]: m.champ }); v.note = m.s; v.cale = true; v.bouge = false; tournerViseur(); $("aideViseur").textContent = "Calé sur la crête. Écarte deux doigts pour zoomer.";
  } finally { v.calage = false; }
}
const m0 = v => performance.now() - (v.touche || 0) < 400;            // le doigt est en train de caler : on ne touche à rien
// Repère de l'appareil photo : regard, haut et droite du téléphone ; projeter donne la place dans l'image pour une focale de 1
function reperePhoto(v, dc, dh) {
  const R = Math.PI / 180, x = axesPour(v) || [Math.sin(v.depart), Math.cos(v.depart), 0, 0, 0, 1], n = Math.hypot(x[0], x[1], x[2]) || 1, b = [x[0] / n, x[1] / n, x[2] / n]; let u = [x[3], x[4], x[5]]; const p = u[0] * b[0] + u[1] * b[1] + u[2] * b[2]; u = u.map((o, i) => o - p * b[i]); const m = Math.hypot(...u) || 1; u = u.map(o => o / m);
  let d = [b[1] * u[2] - b[2] * u[1], b[2] * u[0] - b[0] * u[2], b[0] * u[1] - b[1] * u[0]]; const T = (screen.orientation?.angle || 0) * R, ct = Math.cos(T), st = Math.sin(T); if (T && v.axes) [d, u] = [d.map((o, i) => o * ct - u[i] * st), u.map((o, i) => o * ct + d[i] * st)];      // téléphone en largeur
  const dec = v.axes ? DECLINAISON + dc : dc; return { cap: (Math.atan2(b[0], b[1]) / R + dec + 720) % 360, projeter: (az, el) => { const A = (az - dec) * R, E = (el - dh) * R, e0 = Math.sin(A) * Math.cos(E), e1 = Math.cos(A) * Math.cos(E), e2 = Math.sin(E), z = e0 * b[0] + e1 * b[1] + e2 * b[2]; return z < .2 ? null : [(e0 * d[0] + e1 * d[1] + e2 * d[2]) / z, -(e0 * u[0] + e1 * u[1] + e2 * u[2]) / z]; } };
}
// Le calage attend le relief précis, sinon la ligne serait posée sur une crête trop arrondie ; au bout de 8 s il fait avec ce qu'il a
async function attendreCrete(v) {
  await pause(1200); if (!v.affine) $("aideViseur").textContent = "Je calcule la crête…"; while (viseur === v && v.photo && !v.affine && !(v.fini && Date.now() - v.fini > 8000)) await pause(200);
  if (viseur !== v || !v.photo || $("camera").hidden) return; if (!v.crete) relever(v); calerPhoto();
}
function eteindrePhoto() { if (viseur) { viseur.zoom = viseur.zoomCam = 1; viseur.zoomBase = 0; } montrerZoom(viseur); fluxCamera?.getTracks().forEach(t => t.stop()); fluxCamera = null; const c = $("camera"); c.srcObject = null; c.hidden = true; }      // éteinte dès qu'on ne s'en sert plus : elle consomme beaucoup
document.addEventListener("visibilitychange", () => { if (!viseur?.photo) return; if (document.hidden) eteindrePhoto(); else allumerPhoto(); });
function relever(v) {                                                // ligne de crête de chaque direction, et crêtes intérieures
  const { l, h, prof } = v, haut = new Float32Array(l).fill(NaN), dedans = []; for (let i = 0; i < l; i++) { let y = 0; while (y < h && !prof[y * l + i]) y++; if (y >= h) continue; haut[i] = PANO.haut - y * PANO.pas; for (let q = y + 4; q < h; q++) { const d = prof[q * l + i], o = prof[(q - 1) * l + i]; if (o > d * 1.12 + 60) dedans.push(i, PANO.haut - q * PANO.pas); } } v.crete = haut; v.dedans = dedans;
}
function dessinerPhoto() {
  const v = viseur; if (!v) return; v.image = 0; if (!v.photo) return tournerViseur(); if (!v.crete) relever(v); const k = $("panorama"), D = Math.min(2.5, devicePixelRatio || 1), w = k.clientWidth, h = k.clientHeight, R = Math.PI / 180; if (k.width !== Math.round(w * D) || k.height !== Math.round(h * D)) { k.width = Math.round(w * D); k.height = Math.round(h * D); }
  const g = k.getContext("2d"); g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, w, h); const f = Math.max(w, h) / 2 / Math.tan((reglages.champPhoto || 72) / 2 * R) * (v.zoom || 1), rep = reperePhoto(v, v.dc, v.dh), projeter = (az, el) => { const q = rep.projeter(az, el); return q && [w / 2 + f * q[0], h / 2 + f * q[1]]; }; v.f = f;
  const c = rep.cap, demi = Math.min(80, Math.atan(Math.hypot(w, h) / 2 / f) / R + 8), pas = PANO.pas, dansVue = i => Math.abs((i * pas - c + 540) % 360 - 180) < demi;
  g.fillStyle = "rgba(255,210,63,.55)"; for (let i = 0; i < v.dedans.length; i += 2) if (dansVue(v.dedans[i])) { const q = projeter(v.dedans[i] * pas, v.dedans[i + 1]); if (q) g.fillRect(q[0] - .8, q[1] - .8, 1.6, 1.6); }
  const ligne = new Path2D(); let suite = false; for (let a = -demi; a <= demi; a += pas) { const i = ((Math.round((c + a) / pas) % v.l) + v.l) % v.l, q = v.crete[i] === v.crete[i] && projeter(i * pas, v.crete[i]); if (!q) { suite = false; continue; } suite ? ligne.lineTo(q[0], q[1]) : ligne.moveTo(q[0], q[1]); suite = true; }
  g.lineJoin = "round"; g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 5; g.stroke(ligne); g.strokeStyle = "#ffd23f"; g.lineWidth = 2.4; g.stroke(ligne);
  poserNoms(g, v.noms.map(o => { const q = dansVue(o.az / pas) && projeter(o.az, o.t); return q && { n: o, x: q[0], y: q[1] }; }).filter(Boolean), w, h, "#fff", "rgba(0,0,0,.8)"); $("capViseur").textContent = "Vers " + nomCap(c) + ", " + Math.round(c) % 360 + "°";
}
// Noms : les plus importants d'abord ; un nom qui en couvre un autre monte d'un cran, puis renonce
function poserNoms(g, l, w, h, encre, halo) {
  const pris = []; g.textAlign = "center"; g.lineJoin = "round"; for (const { n, x, y } of l) {
    if (x < -40 || x > w + 40 || y < 0 || y > h) continue; const t2 = (n.z ? n.z.toLocaleString("fr-FR") + " m · " : "") + (n.km < 10 ? n.km.toFixed(1).replace(".", ",") : Math.round(n.km)) + " km"; g.font = "700 14px Inter,Roboto,sans-serif"; const L = Math.max(g.measureText(n.nom).width, t2.length * 5.7) / 2 + 4, X = Math.max(L + 2, Math.min(w - L - 2, x));
    let Y = Math.max(HAUT_NOMS, y - 22), ok = false; for (let u = 0; u < 5 && Y >= HAUT_NOMS; u++, Y -= 34) if (!pris.some(o => Math.abs(o[0] - X) < o[2] + L && Math.abs(o[1] - Y) < 33)) { ok = true; break; } if (!ok) continue; pris.push([X, Y, L]);
    g.strokeStyle = encre; g.lineWidth = 1.2; g.beginPath(); g.moveTo(X, Y + 4); g.lineTo(x, y); g.stroke(); g.fillStyle = encre; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); g.strokeStyle = halo; g.lineWidth = 4; g.strokeText(n.nom, X, Y - 12); g.fillText(n.nom, X, Y - 12); g.font = "500 11.5px Inter,Roboto,sans-serif"; g.strokeText(t2, X, Y + 1); g.fillText(t2, X, Y + 1);
  }
}
async function reliefLeger(z, x0, y0, c, precis) {
  const n = 256 * c, H = new Float32Array(n * n).fill(NaN); let bons = 0;
  await Promise.all(Array.from({ length: c * c }, async (_, k) => {
    const i = k % c, j = Math.floor(k / c), x = x0 + i, y = y0 + j; let a = null;
    if (precis) { a = await altitudesReserve(z, x, y).catch(() => null); if (!a && navigator.onLine) { a = await altitudesIGN(RELIEF_IGN, z, x, y).catch(() => null); if (a && a.every(altitudeOk)) a = flouCarre(Float32Array.from(a), 1); else a = null; } if (a) bons++; }      // moyenne sur 3 points : le service de l'IGN répète des lignes
    if (!a) a = await altitudesReserve(z, x, y).catch(() => null) || await mondeOuMoins(z, x, y);
    if (a) for (let l = 0; l < 256; l++) H.set(a.subarray(l * 256, l * 256 + 256), (j * 256 + l) * n + i * 256);
  })); return { H, bons };
}
const ANNEAUX = [[14, 2], [13, 2], [12, 2], [11, 3]];
async function anneauViseur(p, [z, r], precis) { const c = carte.project(p, z), x0 = Math.floor(c.x / 256) - r, y0 = Math.floor(c.y / 256) - r, { H, bons } = await reliefLeger(z, x0, y0, 2 * r + 1, precis), m = mailleSoleil(z, c.y / 256); return { H, bons, n: (2 * r + 1) * 256, m, x: c.x - x0 * 256 - .5, y: c.y - y0 * 256 - .5, max: r * 256 * m }; }
const anneau = (bandes, d) => bandes.find(b => d < b.max) || bandes[bandes.length - 1];
const hauteurEn = (b, dx, dy) => { const u = b.x + dx / b.m, v = b.y - dy / b.m, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > b.n - 2 || j > b.n - 2) return NaN; const a = u - i, c = v - j, k = j * b.n + i, H = b.H; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - c) + (H[k + b.n] * (1 - a) + H[k + b.n + 1] * a) * c; };
const courbure = d => d * d * .87 / 12742000;                        // rondeur de la Terre, corrigée de la réfraction de l'air
const grainDe = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), h = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; }; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - w) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * w; };      // hasard doux, fixe pour chaque lieu : arbres, roche
function dessinerPanorama(v, i0, T) {                                // T colonnes à partir de i0 : couleur du dessin (v.dessin) et distance de chaque point (v.prof)
  const { portee } = PANO, pas = v.pas || PANO.pas, haut = v.haut ?? PANO.haut, h = v.h, L = v.l, px = v.dessin, prof = v.prof, R = Math.PI / 180, bandes = v.relief, loin = bandes[bandes.length - 1], finesse = v.az0 == null ? 1 : Math.max(.3, Math.min(1, pas / PANO.pas * 1.6));
  for (let i = i0; i < i0 + T; i++) {
    const a = (i * pas + (v.az0 || 0)) * R, sx = Math.sin(a), sy = Math.cos(a), lx = .62 * Math.sin(a + 1.05), ly = .62 * Math.cos(a + 1.05); let y = h, maxi = -90, avant = 0, suivi = false, rA = 0, wA = 0, uA = 0; for (let q = 0; q < h; q++) { px[q * L + i] = 0; prof[q * L + i] = 0; }
    for (let d = 40; d < portee && y > 0; d += Math.max(finesse * 4, d * .0032 * finesse)) {
      let b = anneau(bandes, d), z = hauteurEn(b, sx * d, sy * d); if (!(z > -500) && b === v.relief[0] && v.az0 != null) { b = anneau(bandes.slice(1), d); z = hauteurEn(b, sx * d, sy * d); } if (!(z > -500)) { if (b === loin) break; suivi = false; continue; }
      const t = Math.atan2(z - courbure(d) - v.oeil, d) / R; if (t <= maxi) { suivi = false; continue; } maxi = t; const yy = Math.max(0, Math.ceil((haut - t) / pas)); if (yy >= y) continue;
      const e = b.m * 1.2, gx = (hauteurEn(b, sx * d + e, sy * d) - hauteurEn(b, sx * d - e, sy * d)) / (2 * e), gy = (hauteurEn(b, sx * d, sy * d + e) - hauteurEn(b, sx * d, sy * d - e)) / (2 * e), n = Math.sqrt(gx * gx + gy * gy + 1), raide = Math.sqrt(gx * gx + gy * gy);
      // Lumière : soleil derrière l'épaule gauche, quelle que soit la direction visée ; chaque montagne montre donc un côté clair et un côté dans l'ombre
      const lum = Math.max(0, (gx * lx + gy * ly + .52) / n), W = sx * d, S = sy * d, g0 = d < 2600 ? grainDe(W / 3.2, S / 3.2) : .5, E = b.m * 5, creux = d < 16000 ? Math.max(-1, Math.min(1, ((hauteurEn(b, W + E, S) + hauteurEn(b, W - E, S) + hauteurEn(b, W, S + E) + hauteurEn(b, W, S - E)) / 4 - z) / (E * .22))) || 0 : 0, g1 = grainDe(W / 9, S / 9) * .6 + g0 * .4, g2 = grainDe(W / 70, S / 70), g3 = grainDe(W / 420, S / 420), loinG = 1 - rampe(d, 3000, 14000);
      // Prés dans les pentes douces du bas, forêt sombre au-dessus, alpages puis neige ; rocher dès que c'est raide, avec des strates
      const limite = 1650 + 260 * (g3 - .5), foret = rampe(raide, .12, .3) * (1 - rampe(z, limite - 120, limite + 90)) * (1 - rampe(raide, .95, 1.3)) * rampe(g2 * .5 + g3 * .5 + rampe(raide, .1, .6) * .5, .42, .62), neige = rampe(z + 160 * (g2 - .5), 1550, 1950) * (1 - .92 * rampe(raide + .25 * (g1 - .5) * loinG, .95, 1.35)), roc = rampe(raide, .85, 1.25);
      let r = 156 + 10 * g2, w = 166 + 10 * g2, u = 118 + 10 * g2; r += (150 - r) * rampe(z, 1300, 1700); w += (146 - w) * rampe(z, 1300, 1700); u += (120 - u) * rampe(z, 1300, 1700);
      const strate = (Math.sin(z / 11 + 5 * g3) * .5 + .5) * loinG * .13 + Math.pow(Math.abs(2 * grainDe(W / 26, S / 26 + z / 160) - 1), 3) * .2 * loinG, k0 = .92 - strate + .12 * (g1 - .5) * loinG; r += (168 * k0 - r) * roc; w += (158 * k0 - w) * roc; u += (150 * k0 - u) * roc;
      const k1 = .8 + .55 * g1 * loinG + .2 * (1 - loinG); r += (72 * k1 - r) * foret; w += (94 * k1 - w) * foret; u += (74 * k1 - u) * foret; r += (250 - r) * neige; w += (251 - w) * neige; u += (253 - u) * neige;
      // ombres bleutées, lumière chaude, voile de distance
      const q0 = Math.min(1, lum), k = (.5 + .62 * q0) * (1 - .3 * creux) * (1 + .1 * (g0 - .5) * (1 - neige)), brume = (1 - Math.exp(-d / 30000)) * .92; r = Math.min(255, r * (k * 1.03 - .03)); w = Math.min(255, w * k); u = Math.min(255, u * (k * .86 + .13)); r += (188 - r) * brume; w += (209 - w) * brume; u += (232 - u) * brume;
      const d0 = suivi ? avant : d, m = y - yy; if (!suivi) { rA = r; wA = w; uA = u; } for (let q = yy; q < y; q++) { const k = (y - q) / m; px[q * L + i] = 0xff000000 | uA + (u - uA) * k << 16 | wA + (w - wA) * k << 8 | rA + (r - rA) * k; prof[q * L + i] = d0 + (d - d0) * k; } y = yy; avant = d; suivi = true; rA = r; wA = w; uA = u;
    }
  }
}
/* Carte plaquée sur le panorama : pour chaque point on connaît la direction et la distance, donc l'endroit de la carte. */
const CARTE_VIDE = 0xfff2eee9;                                       // fond de carreMelange (#e9eef2) : pas de carte ici, on garde le dessin
const TEXTURES = [[14, 1], [13, 1], [12, 1], [10, 2]];                        // zoom et nombre de carrés autour de l'œil
function posersTextures(v) { return TEXTURES.map(([z, r]) => { const c = carte.project(v.pos, z), m = mailleSoleil(z, c.y / 256); return { z, x: c.x, y: c.y, m, max: r * 256 * m, carres: new Map() }; }); }
function peindreTranche(v, i0, T, g) {
  const h = v.h, L = v.l, im = g.createImageData(T, h), px = new Uint32Array(im.data.buffer), { dessin, prof } = v, R = Math.PI / 180, tex = v.textures;
  for (let i = 0; i < T; i++) {
    const a = (i0 + i) * PANO.pas * R, sx = Math.sin(a), sy = Math.cos(a), g1 = (i0 + i + L - 1) % L, d1 = (i0 + i + 1) % L; let dernier = -1, image = null;
    for (let q = 0; q < h; q++) {
      const k = q * L + i0 + i, d = prof[k]; if (!d) continue; let c = dessin[k];
      if (tex) { const t = d < tex[0].max ? tex[0] : d < tex[1].max ? tex[1] : d < tex[2].max ? tex[2] : d < tex[3].max ? tex[3] : null; if (t) {
        const fx = t.x + sx * d / t.m - .5, fy = t.y - sy * d / t.m - .5, x = Math.floor(fx), y = Math.floor(fy), cle = t.z * 1e12 + (x >> 8) * 1e6 + (y >> 8); if (cle !== dernier) { dernier = cle; image = t.carres.get((x >> 8) + "/" + (y >> 8)); }
        if (image && image[(y & 255) * 256 + (x & 255)] !== CARTE_VIDE) { const X = x & 255, Y = y & 255, o = Y * 256 + X, a = image[o], b = image[X < 255 ? o + 1 : o], e = image[Y < 255 ? o + 256 : o], g = image[(X < 255 ? 1 : 0) + (Y < 255 ? 256 : 0) + o], ux = fx - x, uy = fy - y, A = (1 - ux) * (1 - uy), B = ux * (1 - uy), C = (1 - ux) * uy, D = ux * uy, f = (1 - Math.exp(-d / 38000)) * .85, m = s => (a >> s & 255) * A + (b >> s & 255) * B + (e >> s & 255) * C + (g >> s & 255) * D;      // moyenne des 4 points voisins
          c = 0xff000000 | m(16) * (1 - f) + 224 * f << 16 | m(8) * (1 - f) + 198 * f << 8 | m(0) * (1 - f) + 176 * f; } } }
      const o = Math.max(q ? prof[k - L] || 1e6 : 0, i ? prof[q * L + g1] || 1e6 : 0, i < T - 1 ? prof[q * L + d1] || 1e6 : 0);
      if (o > d * 1.045 + 18) { const f = (o > d * 1.12 + 60 ? .3 + .45 * Math.exp(-d / 20000) : .2 * Math.exp(-d / 12000)); c = 0xff000000 | (c >> 16 & 255) * (1 - f) + 60 * f << 16 | (c >> 8 & 255) * (1 - f) + 44 * f << 8 | (c & 255) * (1 - f) + 34 * f; }      // traits de crête : là où le terrain saute au loin
      px[q * T + i] = c;
    }
  }
  g.putImageData(im, i0, 0);
}
async function parTranches(v, f) {                                   // tranches de 14 degrés, la direction visée d'abord ; faux si le viseur a été fermé
  const T = 200, n = v.l / T, q = v.v ? Math.atan2(v.v[0], v.v[1]) : v.depart, c0 = Math.floor(((q * 180 / Math.PI + v.dc + 720) % 360) / PANO.pas / T);
  for (let i = 0; i < n; i++) { f(((c0 + (i % 2 ? (i + 1) / 2 : -i / 2) + n) % n) * T, T); tournerViseur(); if (i % 2) await pause(0); if (viseur !== v) return false; } return true;
}
const peindrePanorama = v => { const g = v.toile.getContext("2d"); return parTranches(v, (i, T) => peindreTranche(v, i, T, g)); };
// Charge les carrés de carte que l'on voit vraiment, les plus proches de la direction visée d'abord
// Points d'un carré de carte, gardés un moment : les derniers servis restent
async function pointsCarte(v, z, x, y) {
  const c = v.carres ||= new Map(), cle = v.carte + z + "/" + x + "/" + y; if (c.has(cle)) { const b = c.get(cle); c.delete(cle); c.set(cle, b); return b; }
  const p = (async () => { const b = await carreMelange(z, x, y, true).catch(() => null); if (!b) return null; const k = document.createElement("canvas"); k.width = k.height = 256; const g = k.getContext("2d", { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close?.(); return new Uint32Array(g.getImageData(0, 0, 256, 256).data.buffer); })();
  c.set(cle, p); p.then(b => { if (!b) c.delete(cle); }); while (c.size > 260) c.delete(c.keys().next().value); return p;
}
/* Vue détaillée. Le tour d'horizon complet n'a qu'un point tous les 0,06 degré ; ici, seulement la partie visée, redessinée à la finesse de l'écran :
   le relief est relancé rayon par rayon, puis chaque point reçoit la carte au zoom qui convient à sa distance (jusqu'à 20 cm par point pour la photo). */
const ZOOM_DETAIL = { "Photo d'été": 19, "Carte d'hiver": 17 }, DETAIL_CARRES = 170;
const champVu = v => CHAMP_VISEUR / (v?.zoom || 1);
function vueDetaillee(v) { const k = $("panorama"), D = Math.min(2.5, devicePixelRatio || 1), e = k.clientHeight / champVu(v), s = 1 / (e * D); return { s, L: Math.round(k.clientWidth * D * 1.3), H: Math.round(k.clientHeight * D * 1.12) }; }
const detailConvient = (v, d) => { const { c, a } = v.vue, k = $("panorama"), e = k.clientHeight / champVu(v), mx = d.L * d.s / 2 - k.clientWidth / 2 / e, my = d.H * d.s / 2 - champVu(v) / 2; return d.relief === v.relief && d.mode === v.carte && d.s < 1.3 * vueDetaillee(v).s && Math.abs(ecartAngle(c - d.c)) <= mx + .05 && Math.abs(a - d.a) <= my + .05; };
function demanderDetail(v) {                                         // dès que la vue se pose sur un endroit pas encore détaillé
  if (v.photo || !v.fini || (v.details || []).some(d => detailConvient(v, d))) return; const q = v.vue; if (v.enDetail && detailConvient(v, v.enDetail)) return;
  if (v.minuterieDetail && Math.hypot(ecartAngle(q.c - v.vise.c), q.a - v.vise.a) < champVu(v) / 40 && v.vise.z === (v.zoom || 1)) return; v.vise = { ...q, z: v.zoom || 1 }; clearTimeout(v.minuterieDetail); v.minuterieDetail = setTimeout(() => { v.minuterieDetail = 0; if (viseur === v && !v.photo) detailler(v).catch(() => {}); }, 160);
}
async function reliefDevant(v, c, demi) {                            // relief LiDAR HD à 3 m, seulement dans la direction visée et jusqu'à 3 km
  const z = 15, r = 3, p = carte.project(v.pos, z), x0 = Math.floor(p.x / 256) - r, y0 = Math.floor(p.y / 256) - r, m = mailleSoleil(z, p.y / 256), n = (2 * r + 1) * 256; const b = v.proche ||= { H: new Float32Array(n * n).fill(NaN), n, m, x: p.x - x0 * 256 - .5, y: p.y - y0 * 256 - .5, max: r * 256 * m, faits: new Set() }; const l = [];
  for (let j = 0; j <= 2 * r; j++) for (let i = 0; i <= 2 * r; i++) { if (b.faits.has(i + "/" + j)) continue; let devant = false; for (let q = 0; q < 9 && !devant; q++) { const X = (i + (q % 3) / 2) * 256 - b.x, Y = b.y - (j + Math.floor(q / 3) / 2) * 256; devant = Math.hypot(X, Y) < 200 || Math.abs(ecartAngle(Math.atan2(X, Y) * 180 / Math.PI - c)) < demi; } if (devant) l.push([i, j]); }
  let neufs = 0; const file = l[Symbol.iterator](), un = async () => { for (const [i, j] of file) { if (viseur !== v) return; let a = await altitudesReserve(z, x0 + i, y0 + j).catch(() => null); if (!a && navigator.onLine) { a = await altitudesIGN(RELIEF_LIDAR, z, x0 + i, y0 + j).catch(() => null); if (a && !a.every(altitudeOk)) a = null; } if (!a) continue; b.faits.add(i + "/" + j); neufs++; for (let y = 0; y < 256; y++) b.H.set(a.subarray(y * 256, y * 256 + 256), (j * 256 + y) * n + i * 256); } }; await Promise.all([un(), un(), un(), un()]); return neufs;
}
async function detailler(v) {
  const n = v.numeroDetail = (v.numeroDetail || 0) + 1, { s, L, H } = vueDetaillee(v), { c, a } = v.vue, d = v.enDetail = { c, a, s, L, H, mode: v.carte, n, relief: v.relief }, bon = () => viseur === v && v.numeroDetail === n && v.carte === d.mode, R = Math.PI / 180; preparerMelange();
  try {
    if (!v.carte) {                                                  // dessin : le même, à la finesse de l'écran
      const w = { pas: s, haut: a + (H * s) / 2 - champVu(v) * .05, az0: c - L * s / 2, l: L, h: H, dessin: new Uint32Array(L * H), prof: new Float32Array(L * H), oeil: v.oeil, relief: v.relief }; d.el0 = w.haut; d.toile = document.createElement("canvas"); d.toile.width = L; d.toile.height = H; const g = d.toile.getContext("2d");
      const tout = async () => { for (let i = 0; i < L; i += 32) { dessinerPanorama(w, i, Math.min(32, L - i)); peindreTranche(w, i, Math.min(32, L - i), g); await pause(0); if (!bon()) return false; } v.details = [...(v.details || []).filter(x => x !== d && x.mode === d.mode).slice(-2), d]; tournerViseur(); return true; };
      const proche = reliefDevant(v, c, L * s / 2 + 4); if (await tout() && await proche && bon()) { w.relief = [v.proche, ...v.relief]; await tout(); } return;
    }
    const maxi = ZOOM_DETAIL[v.carte] || 17, o = carte.project(v.pos, 19), m19 = mailleSoleil(19, o.y / 256), k = d.toile = document.createElement("canvas"); k.width = L; k.height = H; const g = k.getContext("2d"), loin = new Float32Array(L * H), zoom = new Uint8Array(L * H), az0 = c - L * s / 2; d.el0 = a + (H * s) / 2 - champVu(v) * .05; d.az0 = az0;
    let images = new Map();
    const lancer = async () => {                                     // distance de chaque point de l'image
      const bandes = v.proche?.faits.size ? [v.proche, ...v.relief] : v.relief, fin = bandes[bandes.length - 1], lat = s * R; let debut = performance.now();
      for (let i = 0; i < L; i++) {
        const A = (az0 + (i + .5) * s) * R, sx = Math.sin(A), sy = Math.cos(A); let y = H, haut = -90, avant = 0, suivi = false; for (let q = i; q < L * H; q += L) loin[q] = 0;
        for (let x = 30; x < PANO.portee && y > 0; x += Math.max(1.5, x * .0015)) {
          let z = NaN; for (const b of bandes) if (x < b.max || b === fin) { z = hauteurEn(b, sx * x, sy * x); if (z > -500) break; } if (!(z > -500)) { suivi = false; continue; }
          const t = Math.atan2(z - courbure(x) - v.oeil, x) / R; if (t <= haut) { suivi = false; continue; } haut = t; const yy = Math.max(0, Math.ceil((d.el0 - t) / s)); if (yy >= y) { continue; }
          const x0 = suivi ? avant : x, l = y - yy, pas = Math.max(x * lat * .3, Math.min(x * lat, suivi && l > 0 ? (x - x0) / l : x * lat)), zz = Math.max(10, Math.min(maxi, 19 - Math.round(Math.log2(pas * 1.1 / m19)))); for (let q = yy; q < y; q++) { loin[q * L + i] = x0 + (x - x0) * (y - q) / l; zoom[q * L + i] = zz; } y = yy; avant = x; suivi = true;
        }
        if (performance.now() - debut > 14) { await pause(0); if (!bon()) return false; debut = performance.now(); }
      } return true; };
    const besoins = () => {                                          // carrés utiles, les plus vus d'abord ; un carré à peine visible laisse la place à son parent
      const t = new Map(), num = (z, x, y) => (z * 1048576 + x) * 1048576 + y; for (let y = 1; y < H; y += 3) for (let i = 1; i < L; i += 3) { const q = y * L + i, x = loin[q]; if (!x) continue; const A = (az0 + (i + .5) * s) * R, z = zoom[q], f = 2 ** (z - 19) / 256, e = num(z, Math.floor((o.x + Math.sin(A) * x / m19) * f), Math.floor((o.y - Math.cos(A) * x / m19) * f)); t.set(e, (t.get(e) || 0) + 1); }
      const lire = e => [Math.floor(e / 1048576 / 1048576), Math.floor(e / 1048576) % 1048576, e % 1048576]; for (let z = maxi; z > 10; z--) for (const [e, p] of [...t]) { const [Z, x, y] = lire(e); if (Z !== z || p >= 25) continue; t.delete(e); const q = num(z - 1, x >> 1, y >> 1); t.set(q, (t.get(q) || 0) + p); }
      while (t.size > DETAIL_CARRES) { const [e, p] = [...t].filter(([e]) => lire(e)[0] > 10).sort((a, b) => a[1] - b[1])[0]; t.delete(e); const [z, x, y] = lire(e), q = num(z - 1, x >> 1, y >> 1); t.set(q, (t.get(q) || 0) + p); }
      return [...t].sort((a, b) => b[1] - a[1]).map(([e]) => lire(e)); };
    const peindre = async () => {
      let debut = performance.now(); const T = 64; for (let i0 = 0; i0 < L; i0 += T) {
        const l = Math.min(T, L - i0), im = g.createImageData(l, H), px = new Uint32Array(im.data.buffer);
        for (let i = 0; i < l; i++) {
          const A = (az0 + (i0 + i + .5) * s) * R, sx = Math.sin(A) / m19, sy = Math.cos(A) / m19, ip = ((Math.round((az0 + (i0 + i + .5) * s) / PANO.pas) % v.l) + v.l) % v.l; let dernier = -1, image = null, zi = 0;
          for (let y = 0; y < H; y++) {
            const q = y * L + i0 + i, x = loin[q]; if (!x) continue; const X = o.x + sx * x, Y = o.y - sy * x; let c = 0; const z0 = zoom[q], f0 = 2 ** (z0 - 27), cle = (z0 * 1048576 + Math.floor(X * f0)) * 1048576 + Math.floor(Y * f0);
            if (cle !== dernier) { dernier = cle; image = null; for (let z = z0; z >= 10 && !image; z--) { const f = 2 ** (z - 27); image = images.get((z * 1048576 + Math.floor(X * f)) * 1048576 + Math.floor(Y * f)); zi = z; } }
            if (image) { const f = 2 ** (zi - 19), fx = X * f - .5, fy = Y * f - .5, u = Math.floor(fx), w = Math.floor(fy), U = u & 255, W = w & 255, o = W * 256 + U, a = image[o], b = image[U < 255 ? o + 1 : o], e = image[W < 255 ? o + 256 : o], h = image[(U < 255 ? 1 : 0) + (W < 255 ? 256 : 0) + o], ux = fx - u, uy = fy - w, p1 = (1 - ux) * (1 - uy), p2 = ux * (1 - uy), p3 = (1 - ux) * uy, p4 = ux * uy, v = (1 - Math.exp(-x / 38000)) * .85, n = 1 - v;
              c = 0xff000000 | ((a >> 16 & 255) * p1 + (b >> 16 & 255) * p2 + (e >> 16 & 255) * p3 + (h >> 16 & 255) * p4) * n + 224 * v << 16 | ((a >> 8 & 255) * p1 + (b >> 8 & 255) * p2 + (e >> 8 & 255) * p3 + (h >> 8 & 255) * p4) * n + 198 * v << 8 | ((a & 255) * p1 + (b & 255) * p2 + (e & 255) * p3 + (h & 255) * p4) * n + 176 * v; }
            else { let yp = Math.max(0, Math.min(v.h - 1, Math.round((PANO.haut - d.el0 + y * s) / PANO.pas))); while (yp < v.h - 1 && !v.dessin[yp * v.l + ip]) yp++; c = v.dessin[yp * v.l + ip]; }
            const saut = y ? loin[q - L] || 1e6 : 0; if (saut > x * 1.06 + 25) { const f = .16 + .3 * Math.exp(-x / 20000); c = 0xff000000 | (c >> 16 & 255) * (1 - f) + 60 * f << 16 | (c >> 8 & 255) * (1 - f) + 44 * f << 8 | (c & 255) * (1 - f) + 34 * f; }      // trait de crête
            px[y * l + i] = c;
          }
        }
        g.putImageData(im, i0, 0); if (performance.now() - debut > 14) { await pause(0); if (!bon()) return false; debut = performance.now(); }
      } return true; };
    const montrer = async () => { if (!await peindre()) return false; v.details = [...(v.details || []).filter(x => x !== d && x.mode === d.mode).slice(-2), d]; tournerViseur(); return true; };
    const chargerFin = async premier => { const l = besoins(), file = l[Symbol.iterator](); let faits = 0, vu = performance.now(), pose = false; d.carres = l.length; const un = async () => { for (const [z, x, y] of file) { if (!bon()) return; const b = await pointsCarte(v, z, x, y); if (b) images.set((z * 1048576 + x) * 1048576 + y, b); faits++; if (premier && !pose && faits > l.length * .45 && performance.now() - vu > 700) { pose = true; await montrer(); pose = false; vu = performance.now(); } } }; await Promise.all(Array.from({ length: 8 }, un)); while (pose) await pause(20); return bon() && montrer(); };
    for (const t of v.textures || []) for (const [q, b] of t.carres) { const [x, y] = q.split("/").map(Number); images.set((t.z * 1048576 + x) * 1048576 + y, b); }      // en attendant : la carte du tour d'horizon
    const proche = reliefDevant(v, c, L * s / 2 + 4); if (!await lancer() || !await chargerFin(true)) return; if (await proche && bon()) { if (!await lancer() || !await chargerFin(false)) return; } d.fini = true;
  } finally { if (v.enDetail === d) v.enDetail = null; }
}
// Laisse passer d'abord la partie visée : c'est elle qu'on regarde
async function detailFini(v, max) { const fin = Date.now() + max; await pause(250); while (viseur === v && (v.enDetail || v.minuterieDetail) && Date.now() < fin) await pause(60); }
async function habillerPanorama(v) {
  const n = v.tourTexture = (v.tourTexture || 0) + 1, bon = () => viseur === v && v.tourTexture === n; if (!v.carte) { v.textures = null; v.fondPret = false; return peindrePanorama(v); } v.fondPret = false;
  const lentes = ordre.filter(id => active(id) && COUCHES[id].satellite).map(id => cartes[id].couche); $("aideViseur").textContent = "Je pose la carte sur le relief…"; if (lentes.length) await Promise.race([Promise.all(lentes.map(l => l.verifier())), pause(12000)]).catch(() => {}); if (!bon()) return;
  preparerMelange(); const tex = posersTextures(v), vus = new Map(), R = Math.PI / 180, q = v.v ? Math.atan2(v.v[0], v.v[1]) : v.depart; v.sansCarte = 0; const but = (q * 180 / Math.PI + v.dc + 720) % 360;
  for (let i = 0; i < v.l; i += 5) { const a = i * PANO.pas, sx = Math.sin(a * R), sy = Math.cos(a * R), e = Math.abs((a - but + 540) % 360 - 180); for (let y = 0; y < v.h; y += 3) { const d = v.prof[y * v.l + i]; if (!d) continue; const t = tex.find(t => d < t.max); if (!t) continue; const cle = t.z + "/" + (Math.floor(t.x + sx * d / t.m) >> 8) + "/" + (Math.floor(t.y - sy * d / t.m) >> 8), o = vus.get(cle); if (!o) vus.set(cle, { t, e, n: 1 }); else { o.n++; if (e < o.e) o.e = e; } } }
  const l = [...vus].filter(([, o]) => o.n > 3).sort((a, b) => (a[1].e > 25) - (b[1].e > 25) || b[1].n - a[1].n); v.textures = tex; let faits = 0;
  const charger = async liste => { const file = liste[Symbol.iterator](), un = async () => { for (const [cle, { t }] of file) { if (!bon()) return; const [z, x, y] = cle.split("/").map(Number), b = await pointsCarte(v, z, x, y); if (!b) v.sansCarte++; else t.carres.set(x + "/" + y, b); faits++; } }; await Promise.all([un(), un(), un(), un(), un(), un()]); };
  tournerViseur(); await charger(l.filter(([, o]) => o.e <= 40)); await detailFini(v, 8000); if (!bon()) return; await peindrePanorama(v); if (!bon()) return; v.fondPret = true; tournerViseur(); $("aideViseur").textContent = v.capteur ? AIDE_VISEUR : SANS_BOUSSOLE; await charger(l.filter(([, o]) => o.e > 40)); if (!bon()) return; await peindrePanorama(v); if (bon()) $("aideViseur").textContent = v.sansCarte > l.length / 3 ? (sansReseau() ? "Pas de réseau : " : "Le serveur ne répond pas : ") + "carte non chargée ici, je montre le dessin." : v.capteur ? AIDE_VISEUR : SANS_BOUSSOLE;
}
const SANS_BOUSSOLE = "La boussole de cet appareil ne répond pas. Tourne la vue avec le doigt.";
function configurerViseur(d) {                                       // d : une configuration, ou null pour le dessin simple
  const v = viseur; if (!v?.pret) return; if (v.photo) { v.photo = false; eteindrePhoto(); } v.carte = d ? d.nom : false; v.zoom = 1; montrerZoom(v); v.details = []; v.numeroDetail = (v.numeroDetail || 0) + 1; clearTimeout(v.minuterieDetail); v.minuterieDetail = 0; $("camera").hidden = true;
  if (d) { d = { ...d, pile: d.pile.filter(([id]) => id !== "toponymes" && id !== "routes") }; v.avant ||= { pile: pileActuelle(), detail: detailActuel(), refuges: $("couche-refuges").checked, ombres: Object.fromEntries(ordre.filter(id => active(id) && cartes[id].ombre).map(id => [id, +cartes[id].ombre.value])) }; carte.setView(v.pos, Math.max(12, carte.getZoom()), { animate: false }); appliquerDisposition(d); } listerDispositions(); habillerPanorama(v);
}
function sommetVu(v, dx, dy, z) {                                    // angle au-dessus de l'horizon, ou null si une crête cache le sommet
  const d = Math.hypot(dx, dy), R = Math.PI / 180, t = Math.atan2(z - courbure(d) - v.oeil, d) / R; for (let q = 40; q < d - Math.max(120, d * .012); q += Math.max(12, q * .005)) { const b = anneau(v.relief, q), h = hauteurEn(b, dx / d * q, dy / d * q); if (Math.atan2(h - courbure(q) - v.oeil, q) / R > t + .12) return null; } return t;
}
function nommerPanorama() {                                          // place chaque nom sur le point le plus haut du relief autour de lui
  if (!viseur?.relief) return; const v = viseur, l = []; for (const p of listeNoms()) {
    const km = carte.distance(v.pos, [p.lat, p.lon]) / 1000; if (km < .15 || !NOMS_VISEUR.some(([i, m]) => p.i <= i && km <= m)) continue;
    const X = (p.lon - v.pos.lng) * 111320 * Math.cos((p.lat + v.pos.lat) / 2 * Math.PI / 180), Y = (p.lat - v.pos.lat) * 110574 + 0, f = Math.hypot(X, Y) ? km * 1000 / Math.hypot(X, Y) : 1, b = anneau(v.relief, km * 1050), e = b.m * .8; let m = null;
    for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) { const x = X * f + a * e, y = Y * f + c * e, z = hauteurEn(b, x, y); if (z > (m?.z ?? -1e9)) m = { x, y, z }; } if (!m) continue;
    const t = sommetVu(v, m.x, m.y, m.z); if (t != null) l.push({ nom: p.nom, i: p.i, z: p.z || 0, p, km, az: (Math.atan2(m.x, m.y) * 180 / Math.PI + 360) % 360, t });
  }
  v.noms = l.sort((a, b) => a.i - b.i || a.km - b.km); tournerViseur();
}
function tournerViseur() {
  if (!viseur?.pret || viseur.image) return; if (viseur.photo) { viseur.image = requestAnimationFrame(dessinerPhoto); return; } viseur.image = requestAnimationFrame(() => {
    if (!viseur) return; viseur.image = 0; const v = viseur, k = $("panorama"), D = Math.min(2.5, devicePixelRatio || 1), w = k.clientWidth, h = k.clientHeight; if (k.width !== Math.round(w * D) || k.height !== Math.round(h * D)) { k.width = Math.round(w * D); k.height = Math.round(h * D); }
    const q = v.v || [Math.sin(v.depart), Math.cos(v.depart), 0], c = (Math.atan2(q[0], q[1]) * 180 / Math.PI + v.dc + 720) % 360, a = Math.max(PANO.bas, Math.min(PANO.haut - 6, q[2] + v.dh)), e = h / champVu(v), g = k.getContext("2d"), { pas, bas, haut } = PANO; g.setTransform(D, 0, 0, D, 0, 0);
    const horizon = h * .45 + a * e, ciel = g.createLinearGradient(0, horizon - 30 * e, 0, horizon); ciel.addColorStop(0, "#5f9fdc"); ciel.addColorStop(.6, "#a9cdee"); ciel.addColorStop(1, "#e9f1f8"); g.fillStyle = ciel; g.fillRect(0, 0, w, h);
    const L = v.toile.width, x0 = (c - w / 2 / e) / pas, lar = w / e / pas, yh = horizon - haut * e, hh = (haut - bas) * e; for (const s of [-L, 0, L]) { const o = Math.max(0, x0 + s), f = Math.min(L, x0 + s + lar); if (f > o) g.drawImage(v.toile, o, 0, f - o, v.toile.height, Math.floor((o - x0 - s) * pas * e), yh, Math.ceil((f - o) * pas * e) + 1, hh); } if (yh + hh < h) { g.fillStyle = "#8f9a7c"; g.fillRect(0, yh + hh - 1, w, h); }
    v.vue = { c, a }; for (const d of [...(v.details || [])].sort((a, b) => b.s - a.s)) { const x = w / 2 + (ecartAngle(d.c - c) - d.L * d.s / 2) * e, y = horizon - d.el0 * e, lx = d.L * d.s * e, ly = d.H * d.s * e; if (x > w || x + lx < 0 || y > h || y + ly < 0) continue; g.save(); g.beginPath(); g.rect(x, y, lx, ly); g.clip(); g.fillStyle = ciel; g.fillRect(0, 0, w, h); g.drawImage(d.toile, x, y, lx, ly); g.restore(); }
    demanderDetail(v);
    poserNoms(g, v.noms.map(n => ({ n, x: w / 2 + ((n.az - c + 540) % 360 - 180) * e, y: horizon - n.t * e })), w, h, "#142033", "#fffffff0");
    $("capViseur").textContent = "Vers " + nomCap(c) + ", " + Math.round(c) % 360 + "°";
  });
}
const montrerAttente = () => $("bViser").classList.toggle("attend", !!attenteViseur);
async function ouvrirViseur(photo = true) {                         // photo : ouvre directement l'appareil photo
  if (viseur) return; if (!gps.pos) { if (attenteViseur) { attenteViseur = false; montrerAttente(); return; } attenteViseur = Date.now(); if (!gps.actif) demarrerGps(); montrerAttente(); dire("Je cherche ta position, puis j'ouvre l'appareil photo."); return; }
  attenteViseur = false; montrerAttente(); if (!carte3D) { $("vue3D").classList.add("seul"); $("vue3D").hidden = false; } $("etat3D").textContent = ""; addEventListener("deviceorientation", gyroscope); const p = gps.pos, v = viseur = { pos: p, dc: 0, dh: 0, carte: false, depart: (cap ?? 0) * Math.PI / 180, noms: [], pret: false }; $("vue3D").classList.add("viseur"); $("barreViseur").hidden = $("panorama").hidden = false; listerDispositions(); $("capViseur").textContent = "Je calcule le panorama…"; $("aideViseur").textContent = AIDE_VISEUR; { const k = $("panorama"); k.width = k.width; }
  try {
    const [z, rel] = await Promise.all([Promise.race([altitudeIci(p), pause(3000)]), Promise.all(ANNEAUX.slice(1).map(a => anneauViseur(p, a)))]); if (viseur !== v) return; const regler = rel => { const sol = hauteurEn(rel[0], 0, 0); if (!(sol > -500)) throw new Error("relief"); v.relief = rel; v.oeil = Math.max(z ?? sol, sol) + 6; };
    regler(rel); const k = v.toile = document.createElement("canvas"); v.l = k.width = Math.round(360 / PANO.pas); v.h = k.height = Math.round((PANO.haut - PANO.bas) / PANO.pas); v.dessin = new Uint32Array(v.l * v.h); v.prof = new Float32Array(v.l * v.h); const g = k.getContext("2d"), tracer = () => parTranches(v, (i, T) => { dessinerPanorama(v, i, T); peindreTranche(v, i, T, g); });
    v.pret = true; if (photo) allumerPhoto(); if (!await tracer()) return; v.crete = null; v.fini = Date.now(); nommerPanorama();
    // deuxième passe avec le relief précis, puis la carte par-dessus
    (async () => { if (!v.photo) $("aideViseur").textContent = "J'affine le relief…"; const fins = await Promise.all(ANNEAUX.slice(0, 3).map(a => anneauViseur(p, a, true))); if (viseur !== v) return; if (fins.some(b => b.bons)) { regler([...fins, rel[2]].filter(Boolean)); if (!v.photo) { tournerViseur(); await detailFini(v, 6000); if (viseur !== v) return; } if (!await tracer()) return; v.crete = null; nommerPanorama(); } v.affine = true; if (v.photo) { if (v.cale) calerPhoto(true); return; } if (!v.carte && !v.dejaVu) { v.dejaVu = true; configurerViseur({ nom: "Photo d'été", pile: Object.entries(MELANGES["Photo d'été"]) }); } else await habillerPanorama(v); if (viseur === v && !v.carte && !v.photo) $("aideViseur").textContent = v.capteur ? AIDE_VISEUR : SANS_BOUSSOLE; })().catch(() => {});
  } catch { if (viseur === v) { quitterViseur(); dire("Relief inconnu ici : il faut du réseau, ou une zone téléchargée."); } return; }
  const cases = casesAutour(p.lat, p.lng, 45, 90); for (let k = 0; k < cases.length; k += 8) { await Promise.allSettled(cases.slice(k, k + 8).map(([i, j]) => chargerCaseNoms(i, j))); if (viseur !== v) return; nommerPanorama(); }
  altitudesNoms(v.noms.map(n => n.p), () => viseur === v && nommerPanorama());
}
function quitterViseur() { attenteViseur = false; montrerAttente(); if (!viseur) return; cancelAnimationFrame(viseur.image); const avant = viseur.avant; clearTimeout(viseur.minuterieDetail); removeEventListener("deviceorientation", gyroscope); viseur = null; eteindrePhoto(); listerDispositions(); if (avant) appliquerDisposition(avant); $("vue3D").classList.remove("viseur"); $("barreViseur").hidden = $("panorama").hidden = true; if (!carte3D) { $("vue3D").classList.remove("seul"); $("vue3D").hidden = true; carte.invalidateSize(); } }
$("bViser").onclick = () => ouvrirViseur(); $("bQuitterViseur").onclick = quitterViseur; $("bRecaler").onclick = () => { if (viseur?.photo) return calerPhoto(); if (viseur) { viseur.dc = viseur.dh = 0; viseur.cale = false; tournerViseur(); } };
{ const doigts = new Map(), z = $("panorama"); let ecart = 0; const mesurer = () => { const [a, b] = [...doigts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  z.onpointerdown = e => { doigts.set(e.pointerId, [e.clientX, e.clientY]); try { z.setPointerCapture(e.pointerId); } catch { /* sans importance */ } if (doigts.size === 2) ecart = mesurer(); };
  z.onpointermove = e => { const d = doigts.get(e.pointerId); if (!viseur || !d) return; const dx = e.clientX - d[0], dy = e.clientY - d[1]; doigts.set(e.pointerId, [e.clientX, e.clientY]);
    if (doigts.size === 2) { if (ecart > 20) { const n = mesurer(), R = Math.PI / 180; if (viseur.photo && !viseur.cale) reglages.champPhoto = Math.max(35, Math.min(110, 2 * Math.atan(Math.tan((reglages.champPhoto || 72) / 2 * R) * ecart / n) / R)); else zoomer(viseur, (viseur.zoom || 1) * n / ecart); ecart = n; tournerViseur(); } return; }      // avant le calage, deux doigts règlent la taille de la ligne ; après, ils zooment
    const q = viseur.photo && viseur.f ? 180 / Math.PI / viseur.f : champVu(viseur) / z.clientHeight; if (Math.hypot(dx, dy) < 1) return; viseur.dc -= dx * q; viseur.dh += dy * q; viseur.touche = performance.now(); viseur.cale = true; tournerViseur(); };
  z.onpointerup = z.onpointercancel = e => { if (doigts.size === 2 && viseur?.photo && viseur.cale) zoomOptique(viseur); else if (doigts.size === 2 && viseur?.photo) { garderReglage("champPhoto", reglages.champPhoto || 72); garderReglage("champsPhoto", { ...reglages.champsPhoto, [viseur.objectif]: reglages.champPhoto || 72 }); } doigts.delete(e.pointerId); }; }
/* Zoom du viseur. Dessin et cartes : la vue est redessinée plus fine. Appareil photo : l'image est agrandie tout de suite, puis,
   quand les doigts se lèvent, l'appareil prend le relais avec son vrai zoom s'il en a un (zoomCam), et l'image n'est plus agrandie que du reste. */
function zoomer(v, z) { v.zoom = Math.max(1, Math.min(v.photo ? 10 : 12, z)); if (v.zoom < 1.04) v.zoom = 1; montrerZoom(v); }
function montrerZoom(v) { const b = $("bZoomViseur"), z = v?.zoom || 1; b.hidden = z === 1; b.textContent = "×" + z.toFixed(1).replace(".", ",") + "  revenir"; $("camera").style.transform = v?.photo ? "scale(" + (z / (v.zoomCam || 1)) + ")" : ""; }
let tourZoom = 0;
async function zoomOptique(v) {
  const n = ++tourZoom, piste = fluxCamera?.getVideoTracks()[0], k = piste?.getCapabilities?.().zoom; if (!k || !(k.min > 0) || !(k.max > k.min)) return; v.zoomBase ||= piste.getSettings().zoom || 1; const but = Math.max(1, Math.min(v.zoom, k.max / v.zoomBase)); if (Math.abs(but - (v.zoomCam || 1)) < .05) return;
  try { await piste.applyConstraints({ advanced: [{ zoom: but * v.zoomBase }] }); await pause(180); if (viseur !== v || !v.photo || fluxCamera?.getVideoTracks()[0] !== piste) return; v.zoomCam = (piste.getSettings().zoom || but * v.zoomBase) / v.zoomBase; montrerZoom(v); tournerViseur(); if (n === tourZoom) { await pause(400); if (viseur === v && v.photo && v.cale && !m0(v)) calerPhoto(true); } } catch { /* pas de zoom optique : l'agrandissement suffit */ }
}
function sansZoom(v) { if (!v) return; v.zoom = 1; if ((v.zoomCam || 1) !== 1) zoomOptique(v); montrerZoom(v); tournerViseur(); }
$("bZoomViseur").onclick = () => sansZoom(viseur);
function ecouterBoussole(oui) { removeEventListener(EVENEMENT_CAP, boussole); if (!oui) { cap = vecteurCap = null; return; } const demande = window.DeviceOrientationEvent?.requestPermission; if (demande) demande.call(DeviceOrientationEvent).then(q => { if (q === "granted" && gps.actif) addEventListener(EVENEMENT_CAP, boussole); }).catch(() => {}); else addEventListener(EVENEMENT_CAP, boussole); }
function placerMoi3D() {                                             // la position et le cône, posés à plat sur le relief
  if (!carte3D || !gps.pos) { moi3D?.remove(); moi3D = null; return; }
  if (!moi3D) { const e = el("div"); e.innerHTML = '<div class="cone" hidden>' + CONE + '</div><div class="moi"></div>'; moi3D = new maplibregl.Marker({ element: e, rotationAlignment: "map", pitchAlignment: "map" }); } moi3D.setLngLat([gps.pos.lng, gps.pos.lat]).addTo(carte3D); tournerCone();
}
const moi = L.marker([0, 0], { zIndexOffset: 900, title: "Ma position", autoPanOnFocus: false, icon: L.divIcon({ className: "", iconSize: [20, 20], html: '<div class="cone" hidden>' + CONE + '</div><div class="moi"></div>' }) }), rondMoi = L.circle([0, 0], { radius: 1, weight: 1, color: "#1a73e8", fillOpacity: .12, interactive: false });
function montrerGps() { const b = $("bGps"); b.setAttribute("aria-pressed", gps.actif); b.classList.toggle("suit", gps.actif && gps.suivre); }
function arreterGps() { gps.actif = gps.suivre = false; gps.pos = null; ecouterBoussole(false); placerMoi3D(); clearInterval(minuterieGps); moi.remove(); rondMoi.remove(); window.Android?.gps ? Android.gps(false) : veilleur != null && navigator.geolocation.clearWatch(veilleur); veilleur = null; montrerGps(); }
function demarrerGps() {
  gps.actif = gps.suivre = true; montrerGps(); ecouterBoussole(true); dire("Recherche de ta position…"); minuterieGps = setInterval(() => moi.getElement()?.lastChild.classList.toggle("vieux", Date.now() - gps.quand > 30000), 5000);     // gris : position de plus de 30 s
  if (window.Android?.gps) return Android.gps(true);
  if (!navigator.geolocation) return gpsRefuse("Ce navigateur ne donne pas la position.");
  veilleur = navigator.geolocation.watchPosition(p => gpsRecu(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.timestamp), e => { if (e.code === 1) gpsRefuse("Position refusée : autorise-la dans les réglages."); else if (!gps.pos) dire("Pas encore de position. Va dehors, à ciel ouvert."); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
function gpsRefuse(texte) { arreterGps(); dire(texte); }           // appelée aussi par la coquille Android
function gpsRecu(lat, lon, precision, quand) {                      // idem, à chaque nouvelle position
  if (!gps.actif) return; const premier = !gps.pos; gps.pos = L.latLng(lat, lon); gps.precision = precision; gps.quand = quand;
  moi.setLatLng(gps.pos).addTo(carte); rondMoi.setLatLng(gps.pos).setRadius(precision).addTo(carte); moi.getElement()?.lastChild.classList.toggle("vieux", Date.now() - quand > 30000);
  if (SUIVI.points.length) tracerSuivi(); tournerCone(); placerMoi3D(); if (attenteViseur) { if (Date.now() - attenteViseur < 90000) ouvrirViseur(); else { attenteViseur = false; montrerAttente(); } } else if (viseur && carte.distance(viseur.pos, gps.pos) > 60 + precision) { const photo = !!viseur.photo; quitterViseur(); ouvrirViseur(photo); } if (gps.suivre) premier ? carte.setView(gps.pos, Math.max(14, carte.getZoom())) : carte.panTo(gps.pos);
}
$("bGps").onclick = () => { if (!gps.actif) demarrerGps(); else if (gps.pos && !gps.suivre) { gps.suivre = true; carte.panTo(gps.pos); montrerGps(); } else arreterGps(); };      // 1er appui : allumer. Après avoir bougé la carte : recentrer. Sinon : éteindre.
carte.on("dragstart", () => { if (gps.suivre) { gps.suivre = false; montrerGps(); } });
async function altitudeIci(p) { const q = { lat: p.lat, lon: p.lng }; await altitudesFines([q], () => false).catch(() => {}); let z = altitudesFinesConnues.get(cleAlt(q)) ?? altitudesReserveConnues.get(cleAlt(q)); if (z == null) { await chercherAltitudes([q], () => false).catch(() => {}); z = altitudesConnues.get(cleAlt(q)); } return z; }
function copierTexte(t) {                                            // l'ancienne méthode marche aussi dans l'appli Android
  const z = el("textarea"); z.value = t; z.style.cssText = "position:fixed;top:0;opacity:0"; document.body.append(z); z.select(); z.setSelectionRange(0, t.length); let ok = false; try { ok = document.execCommand("copy"); } catch { /* refusé */ } z.remove();
  if (ok) dire("Coordonnées copiées."); else (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => dire("Coordonnées copiées."), () => dire("Copie refusée : " + t));
}
// Fiche d'un point : coordonnées, altitude, copier et envoyer
function fichePoint(p, titre, infos, details) {
  const d = el("div", null, "fichePoint"), xy = p.lat.toFixed(5) + ", " + p.lng.toFixed(5), alt = el("div", "Altitude du terrain : …"); let z = null; d.append(el("b", titre), el("div", xy, "xy"), alt, ...infos.map(t => el("div", t)));
  altitudeIci(p).then(v => { z = v; alt.textContent = "Altitude du terrain : " + (v != null ? metres(v) : "inconnue ici sans réseau"); });
  const texte = () => titre + " : " + xy + (z != null ? ", altitude " + metres(z) : "") + (details ? details() : "") + "\nhttps://www.google.com/maps?q=" + xy.replace(" ", ""), l = el("div", null, "envois"), copier = el("button", "Copier"), b = el("button", "Ajouter au tracé"); copier.onclick = () => copierTexte(texte()); l.append(copier);
  if (navigator.share && !window.Android) { const e = el("button", "Envoyer", "fort"); e.onclick = () => navigator.share({ text: texte() }).catch(() => {}); l.append(e); }
  else { const e = el("a", "WhatsApp", "bouton"); e.target = "_blank"; e.rel = "noopener"; e.href = "https://wa.me/"; e.addEventListener("click", () => { e.href = "https://wa.me/?text=" + encodeURIComponent(texte()); }); l.append(e); }
  b.onclick = () => { carte.closePopup(); ajouterPoint(p); }; d.append(l, b); return d;
}
moi.bindPopup(() => { const age = Math.max(0, Math.round((Date.now() - gps.quand) / 1000)); return fichePoint(gps.pos, "Ma position", [...(cap == null ? [] : ["Tu regardes vers " + nomCap(cap) + " (" + Math.round(cap) + "°)"]), "Précise à " + Math.round(gps.precision) + " m, reçue il y a " + (age < 90 ? age + " s" : Math.round(age / 60) + " min")], () => ", précise à " + Math.round(gps.precision) + " m, relevée à " + new Date(gps.quand).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }));
}, { minWidth: 230, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 84] });
// Appui long sur la carte : la fiche de cet endroit
carte.on("contextmenu", e => { if (enDessin || cadrage || dessinSorties) return; L.popup({ minWidth: 230, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [70, 84] }).setLatLng(e.latlng).setContent(fichePoint(e.latlng, "Ce point", [])).openOn(carte); });

