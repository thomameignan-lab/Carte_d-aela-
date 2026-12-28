/* ======================================================================
   DÉCOR 3D, partie EAU : lacs et retenues de l'IGN (BD TOPO, plan_d_eau), et CIEL SOBRE.
   Rien ne bouge : une surface plane, à l'altitude réelle, au contour réel. Seules la couleur et la force du reflet sont imaginées.
   ====================================================================== */

/* Ciel de plein jour, sans brouillard sur le relief. regleCielSobre(true) à l'ouverture de la 3D, regleCielSobre(false) quand le décor est éteint. */
const CIEL_SOBRE = { "sky-color": "#6fa3d6", "horizon-color": "#d3e3f0", "fog-color": "#d3e3f0", "sky-horizon-blend": .7, "horizon-fog-blend": 1, "fog-ground-blend": 1 };      // fog-ground-blend à 1 : le brouillard ne commence jamais
let CIEL_origine = null, CIEL_vue = null;                             // réglages d'avant, et la vue 3D à laquelle ils appartiennent
function regleCielSobre(oui) {
  if (!carte3D) return; const m = carte3D; if (CIEL_vue !== m) { CIEL_vue = m; CIEL_origine = null; }      // chaque ouverture de la 3D crée une nouvelle vue
  try { if (oui) { CIEL_origine ||= { ...m.getSky() }; m.setSky(CIEL_SOBRE); } else if (CIEL_origine) { m.setSky(CIEL_origine); CIEL_origine = null; } } catch (e) { console.warn("ciel", e.message); }
}

const EAU_VERSION = 2, EAU_BANDE = 24, EAU_COTE = 256, EAU_AZIMUTS = 24;      // EAU_BANDE : largeur (m) où la distance à la rive est connue
const EAU_souffler = async () => { await new Promise(r => setTimeout(r, 0)); await decor.calme(); };
const EAU_aire = l => { let a = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) a += l[j][0] * l[i][1] - l[i][0] * l[j][1]; return a / 2; };
const EAU_mediane = l => { l.sort((a, b) => a - b); return l[l.length >> 1]; };

// Retire les points inutiles d'un contour fermé (écart maximal « tol » en mètres) : moins de triangles, même dessin
function EAU_alleger(l, tol) {
  const p = l.filter((q, i) => { const r = l[(i || l.length) - 1]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > .05; }); if (p.length < 5) return p;
  let loin = 0, dm = 0; p.forEach((q, i) => { const d = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]); if (d > dm) { dm = d; loin = i; } });
  p.push(p[0]); const garde = new Uint8Array(p.length); garde[0] = garde[loin] = garde[p.length - 1] = 1; const pile = [[0, loin], [loin, p.length - 1]];
  while (pile.length) { const [a, b] = pile.pop(), dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], n = dx * dx + dy * dy || 1; let k = -1, m = tol;
    for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((p[i][0] - p[a][0]) * dx + (p[i][1] - p[a][1]) * dy) / n)), d = Math.hypot(p[i][0] - p[a][0] - t * dx, p[i][1] - p[a][1] - t * dy); if (d > m) { m = d; k = i; } }
    if (k > 0) { garde[k] = 1; pile.push([a, k], [k, b]); } }
  return p.slice(0, -1).filter((q, i) => garde[i]);
}
/* Découpe un contour et ses îles en triangles (« oreilles » coupées une à une). Chaque île est d'abord reliée au contour par une coupure.
   Rend une liste de points, trois par trois. */
async function EAU_trianguler(dehors, iles, signal) {
  let l = EAU_aire(dehors) < 0 ? [...dehors].reverse() : [...dehors]; const cote = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const dedans = (a, b, c, p) => cote(a, b, p) >= 0 && cote(b, c, p) >= 0 && cote(c, a, p) >= 0, droite = q => q.reduce((m, p, i) => p[0] > q[m][0] ? i : m, 0);
  for (const ile of iles.map(q => EAU_aire(q) > 0 ? [...q].reverse() : q).sort((a, b) => b[droite(b)][0] - a[droite(a)][0])) {
    const k = droite(ile), M = ile[k]; let mx = Infinity, v = -1;      // du point le plus à l'est de l'île, premier bord rencontré vers l'est
    for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if (a[1] > M[1] || b[1] < M[1] || a[1] === b[1]) continue; const x = a[0] + (M[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0]); if (x >= M[0] && x < mx) { mx = x; v = a[0] > b[0] ? i : (i + 1) % l.length; } }
    if (v < 0) continue; const I = [mx, M[1]], P = l[v]; let pente = Infinity;      // un point du contour peut se trouver devant : on prend celui qu'on voit vraiment
    for (let i = 0; i < l.length; i++) { const q = l[i]; if (q === P || q[0] < M[0] || !(P[1] > M[1] ? dedans(M, I, P, q) : dedans(M, P, I, q))) continue; const t = Math.abs(q[1] - M[1]) / (q[0] - M[0] || 1e-9); if (t < pente && cote(l[(i || l.length) - 1], q, l[(i + 1) % l.length]) < 0) { pente = t; v = i; } }
    l = [...l.slice(0, v + 1), ...ile.slice(k), ...ile.slice(0, k + 1), ...l.slice(v)];
  }
  const n = l.length, avant = new Int32Array(n), apres = new Int32Array(n), creux = new Uint8Array(n), sortie = []; for (let i = 0; i < n; i++) { avant[i] = (i + n - 1) % n; apres[i] = (i + 1) % n; }
  const juger = i => { creux[i] = cote(l[avant[i]], l[i], l[apres[i]]) <= 0 ? 1 : 0; }; for (let i = 0; i < n; i++) juger(i);
  let reste = n, i = 0, rate = 0, t = performance.now();
  while (reste > 3) {
    if (performance.now() - t > 8) { await EAU_souffler(); if (signal?.aborted) throw new Error("arrêt"); t = performance.now(); }
    const a = avant[i], b = apres[i], A = l[a], B = l[i], C = l[b]; let bon = !creux[i];
    if (bon) for (let j = apres[b]; j !== a; j = apres[j]) { const q = l[j]; if (creux[j] && q !== A && q !== B && q !== C && dedans(A, B, C, q)) { bon = false; break; } }
    if (!bon && ++rate <= reste) { i = b; continue; }                  // contour abîmé : après un tour complet sans succès, on coupe quand même
    if (bon || cote(A, B, C) > 0) sortie.push(A, B, C); apres[a] = b; avant[b] = a; juger(a); juger(b); reste--; rate = 0; i = apres[b];
  }
  sortie.push(l[avant[i]], l[i], l[apres[i]]); return sortie;
}
// Garde d'un triangle ce qui tombe dans la case (carré de 0 à 1) : un grand lac est partagé entre les cases, sans trou ni doublon
function EAU_couper(tri, sortie) {
  let p = tri; for (const [k, v, s] of [[0, 0, 1], [0, 1, -1], [1, 0, 1], [1, 1, -1]]) { const q = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], da = (a[k] - v) * s, db = (b[k] - v) * s; if (da >= 0) q.push(a); if (da >= 0 !== db >= 0) { const t = da / (da - db), c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; c[k] = v; q.push(c); } } p = q; if (p.length < 3) return; }
  for (let i = 1; i < p.length - 1; i++) sortie.push(p[0], p[i], p[i + 1]);
}
// Niveau de l'eau, un seul par lac même s'il couvre plusieurs cases : sinon une marche apparaîtrait entre deux cases
const EAU_niveaux = new Map(), EAU_cretes = new Map();            // crêtes autour de chaque lac : partagées entre les cases, pour que le reflet soit continu
async function EAU_niveau(cle, sol, points, ecrit) {
  if (EAU_niveaux.has(cle)) return EAU_niveaux.get(cle); const garde = await gardeDecor.lire("eau-niveau-" + cle); if (EAU_niveaux.has(cle)) return EAU_niveaux.get(cle); if (Number.isFinite(garde)) { EAU_niveaux.set(cle, garde); return garde; }
  let v = null; if (points.length) { const m = EAU_mediane(points.map(([u, w]) => lireAltitude(sol, u, w)).filter(altitudeOk)); if (m !== undefined) v = m; } if (v == null) v = ecrit; if (v == null) return null;
  EAU_niveaux.set(cle, v); gardeDecor.ecrire("eau-niveau-" + cle, v); return v;
}

decor.ajouter({ nom: "eau", maille: 14, rayon: 5000,
  /* Gardé dans le téléphone (quelques Ko par case) : « points » = (u, v, niveau, réglage) par sommet, u et v de 0 à 1 dans la case ; « bords » = morceaux de rive, en mètres ;
     « groupes » = pour chaque lac (premier sommet, nombre, milieu du lac entier, niveau). L'image de la distance à la rive est refaite à l'ouverture. */
  async charger(c) {
    const cle = "eau-" + EAU_VERSION + "-" + c.z + "-" + c.x + "-" + c.y, vu = await gardeDecor.lire(cle); if (vu?.rien) return null;
    const bornes = bornesCase(c.z, c.x, c.y), n = 2 ** c.z, metres = 40075016.7 / n * Math.cos((bornes[1] + bornes[3]) / 2 * RAD), signal = c.arret.signal; if (vu?.points) return { ...vu, rives: await this.rives(vu.bords, metres, signal) };
    const place = ([lon, lat]) => [((lon + 180) / 360 * n - c.x) * metres, ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n - c.y) * metres];      // mètres depuis le coin nord-ouest
    const lacs = (await wfsDecor("BDTOPO_V3:plan_d_eau", bornes, signal).catch(async e => { if (signal.aborted) throw e; await new Promise(r => setTimeout(r, 1500)); return wfsDecor("BDTOPO_V3:plan_d_eau", bornes, signal); })).filter(f => f.geometry && !/glacier|n[ée]v[ée]|marais/i.test(f.properties.nature || "") && !/projet|construction|ruine/i.test(f.properties.etat_de_l_objet || ""));
    let sol = null, zMin = 9000, zMax = 0; const points = [], bords = [], groupes = [];
    for (const f of lacs) for (const [rang, poly] of (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).entries()) {
      const bruts = poly.map(a => a.slice(0, -1).map(place)), surface = Math.abs(EAU_aire(bruts[0] || [])); if (surface < 40) continue;
      const tol = surface > 2e6 ? 1.5 : .5, [dehors, ...iles] = bruts.map(a => EAU_alleger(a, tol)); if (dehors.length < 3) continue;
      const tri = await EAU_trianguler(dehors, iles.filter(a => a.length > 2 && Math.abs(EAU_aire(a)) > 10), signal), ici = []; for (let i = 0; i < tri.length; i += 3) EAU_couper([0, 1, 2].map(k => [tri[i + k][0] / metres, tri[i + k][1] / metres]), ici); if (!ici.length) continue;
      sol ||= await solDecor(c.z, c.x, c.y); if (signal.aborted) throw new Error("arrêt");
      const dans = []; for (let i = 0; i < ici.length; i += 3) { const [A, B, C] = [ici[i], ici[i + 1], ici[i + 2]], aire = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) * metres * metres / 2, k = Math.min(60, Math.ceil(aire / 150)); for (let j = 0; j < k; j++) { let s = (j + .5) / k, t = (j * .618034) % 1; const r = Math.sqrt(s); dans.push([A[0] * (1 - r) + B[0] * r * (1 - t) + C[0] * r * t, A[1] * (1 - r) + B[1] * r * (1 - t) + C[1] * r * t]); } }      // points répartis selon la surface
      const hauteurs = poly[0].map(p => p[2]).filter(v => v > -50 && v < 4900), ecrit = +f.properties.altitude_moyenne || (hauteurs.length ? EAU_mediane(hauteurs) : null);
      const z = await EAU_niveau((f.properties.cleabs || f.id) + "-" + rang, sol, sol ? dans : [], ecrit); if (z == null) continue; zMin = Math.min(zMin, z); zMax = Math.max(zMax, z);
      const force = f.properties.caractere_permanent === false || /intermittent/i.test(f.properties.persistance || "") ? .55 : 1, coin = k => (Math.min(...dehors.map(p => p[k])) + Math.max(...dehors.map(p => p[k]))) / 2 / metres;
      groupes.push(points.length / 4, ici.length, (c.x + coin(0)) / n, (c.y + coin(1)) / n, z); for (const p of ici) points.push(p[0], p[1], z, force);
      for (const a of [dehors, ...iles]) for (let i = 0; i < a.length; i++) { const p = a[i], q = a[(i + 1) % a.length]; if ([0, 1].every(k => Math.max(p[k], q[k]) > -EAU_BANDE && Math.min(p[k], q[k]) < metres + EAU_BANDE)) bords.push(p[0], p[1], q[0], q[1]); }
    }
    if (!points.length) { gardeDecor.ecrire(cle, { rien: 1 }); return null; }
    const r = { points: new Float32Array(points), bords: new Float32Array(bords), groupes: new Float64Array(groupes), zMin, zMax }; gardeDecor.ecrire(cle, r); return { ...r, rives: await this.rives(r.bords, metres, signal) };
  },
  // distance à la rive, seulement près des bords : elle sert à éclaircir l'eau peu profonde
  async rives(bords, metres, signal) {
    const rives = new Uint8Array(EAU_COTE * EAU_COTE).fill(255), pas = metres / EAU_COTE; let t = performance.now();
    for (let m = 0; m < bords.length; m += 4) { const a = [bords[m], bords[m + 1]], b = [bords[m + 2], bords[m + 3]];
      if (performance.now() - t > 8) { await EAU_souffler(); if (signal.aborted) throw new Error("arrêt"); t = performance.now(); }
      const x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - EAU_BANDE) / pas)), x1 = Math.min(EAU_COTE - 1, Math.ceil((Math.max(a[0], b[0]) + EAU_BANDE) / pas)), y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - EAU_BANDE) / pas)), y1 = Math.min(EAU_COTE - 1, Math.ceil((Math.max(a[1], b[1]) + EAU_BANDE) / pas)), dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy || 1;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const x = (i + .5) * pas - a[0], y = (j + .5) * pas - a[1], s = Math.max(0, Math.min(1, (x * dx + y * dy) / q)), d = Math.hypot(x - s * dx, y - s * dy) / EAU_BANDE * 255, k = j * EAU_COTE + i; if (d < rives[k]) rives[k] = d; }
    }
    return rives;
  },
  preparer(gl) {
    this.p = decor.programme(gl, `in vec4 pos; out vec3 vP; out vec2 vUV; out float vZ, vForce; uniform float uR, uCote; uniform vec2 uCentre;
void main(){ vUV = pos.xy; vZ = pos.z; vForce = pos.w; vP = vec3(uCentre + vec2(pos.x - .5, .5 - pos.y) * uCote, (pos.z + .3) * uR); gl_Position = uM * vec4(vP, 1.);
  // le relief affiché est approximatif au loin : pour la profondeur seule, l'eau est rapprochée de l'oeil, sinon elle scintille avec le sol
  vec3 v = uCamera - vP; float d = length(v); vec4 q = uM * vec4(vP + v / d * min(1. + d * .006, d * .2), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }`,
`in vec3 vP; in vec2 vUV; in float vZ, vForce; out vec4 f; uniform sampler2D uRives; uniform float uHorizon[${EAU_AZIMUTS}]; uniform float uFondu; uniform vec3 uJour;
float EAU_hasard(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float EAU_bruit(vec2 p){ vec2 i = floor(p), q = fract(p); q = q * q * (3. - 2. * q); return mix(mix(EAU_hasard(i), EAU_hasard(i + vec2(1., 0.)), q.x), mix(EAU_hasard(i + vec2(0., 1.)), EAU_hasard(i + 1.), q.x), q.y); }
void main(){
  float rive = texture(uRives, vUV).r * ${EAU_BANDE}.; vec3 v = normalize(vP - uCamera); float plaques = EAU_bruit(vP.xy / 70.) * .6 + EAU_bruit(vP.xy / 23.) * .4;
  // été comme hiver, le lac reste en eau : l'appli n'affirme rien sur la glace (choix de l'utilisateur)
  // couleur de l'eau : la vraie, celle de la photo dessous, se voit à moitié ; par-dessus, bleu-vert sombre au large, plus clair près du bord
  vec3 fond = mix(vec3(.24, .31, .28), vec3(.085, .165, .185), smoothstep(0., 18., rive)); if (uNeige > .5) fond = mix(fond, vec3(.085, .15, .18), .6);
  // reflet : ce que voit le rayon renvoyé, le versant s'il passe sous la crête (hauteurs lues dans le relief), sinon le ciel ; bord adouci
  vec3 r = vec3(v.xy, abs(v.z)); float a = atan(r.x, r.y) / 6.2831853 * ${EAU_AZIMUTS}., k = floor(a); int i = int(mod(k, ${EAU_AZIMUTS}.)), j = (i + 1) % ${EAU_AZIMUTS}; float crete = mix(uHorizon[i], uHorizon[j], a - k), pente = r.z / max(length(r.xy), .001);
  vec3 ciel = mix(vec3(.80, .87, .93), vec3(.42, .61, .82), smoothstep(0., .9, r.z)), versant = (uNeige > .5 ? vec3(.62, .66, .72) : vec3(.40, .44, .31)) * (.68 + .3 * max(dot(normalize(vec3(-r.xy, .6)), uSoleil), 0.));
  vec3 reflet = mix(versant, ciel, smoothstep(crete - .10, crete + .10, pente)); float fresnel = .03 + .97 * pow(1. - clamp(-v.z, 0., 1.), 5.);
  fresnel *= .78 + .14 * plaques;      // une eau réelle n'est jamais un miroir parfait
  vec3 c = mix(fond, reflet, fresnel) * uJour; float voile = mix(.12, .58, smoothstep(0., 9., rive)) * vForce;
  f = vec4(c, max(voile, fresnel) * uFondu); }`, ["pos"]);
  },
  televerser(gl, c) {
    const d = c.donnees; c.vao = gl.createVertexArray(); c.tampon = gl.createBuffer(); gl.bindVertexArray(c.vao); gl.bindBuffer(gl.ARRAY_BUFFER, c.tampon); gl.bufferData(gl.ARRAY_BUFFER, d.points, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 0); gl.bindVertexArray(null); c.n = d.points.length / 4; c.zMin = d.zMin * relief; c.zMax = (d.zMax + 1) * relief; c.relief = relief;
    c.rives = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c.rives); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, EAU_COTE, EAU_COTE, 0, gl.RED, gl.UNSIGNED_BYTE, d.rives); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    c.lacs = []; for (let i = 0; i < d.groupes.length; i += 5) { const g = d.groupes, cle = g[i + 2].toFixed(8) + "/" + g[i + 3].toFixed(8); let q = EAU_cretes.get(cle); if (!q) EAU_cretes.set(cle, q = { milieu: [g[i + 2], g[i + 3]], niveau: g[i + 4], horizon: new Float32Array(EAU_AZIMUTS), essais: 0, prochain: 0 }); c.lacs.push({ debut: g[i], n: g[i + 1], q }); }
  },
  // Lumière reçue par le plan d'eau : plein jour ; si « Soleil » est allumé et que le soleil passe sous la crête, l'ombre bleutée du relief voisin
  jour(gl, c) {
    let k = 1; if (active("soleil")) { const m = carte3D.getCenter(), q = positionSoleil(dateA(minuteSoleil), m.lat, m.lng), a = (q.az / (2 * Math.PI) * EAU_AZIMUTS + EAU_AZIMUTS) % EAU_AZIMUTS, i = a | 0, h = c.horizon[i % EAU_AZIMUTS] * (1 - a + i) + c.horizon[(i + 1) % EAU_AZIMUTS] * (a - i); k = Math.min(1, Math.max(0, (Math.tan(q.haut) * relief - h) / .06 + .5)); }
    gl.uniform3f(this.p.u("uJour"), .56 + .5 * k, .57 + .49 * k, .66 + .4 * k);
  },
  // hauteur des crêtes tout autour du lac (tangente de l'angle), lue dans le relief déjà affiché : aucune demande de plus
  crete(c) {
    const W = maplibregl.MercatorCoordinate, t = carte3D.terrain; if (!t) return;
    for (let k = 0; k < EAU_AZIMUTS; k++) { const a = k / EAU_AZIMUTS * 2 * Math.PI; let h = 0; for (let d = 150; d < 12000; d *= 1.4) { const p = new W(c.milieu[0] + Math.sin(a) * d * decor.u, c.milieu[1] - Math.cos(a) * d * decor.u).toLngLat(), z = t.getElevationForLngLatZoom(p, 14); if (z) h = Math.max(h, (z - c.niveau * relief) / d); } c.horizon[k] = h; }
  },
  dessiner(gl, s, l) {
    if (!l.length) return; const p = this.p, t = performance.now(); decor.utiliser(gl, p); gl.uniform1f(p.u("uR"), relief); gl.uniform1i(p.u("uRives"), 0); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); let apparait = false;
    for (let i = l.length - 1; i >= 0; i--) { const c = l[i], fondu = Math.min(1, (t - c.apparu) / 400); if (fondu < 1) apparait = true; if (c.relief !== relief) { c.zMin *= relief / c.relief; c.zMax *= relief / c.relief; c.relief = relief; }
      gl.uniform2f(p.u("uCentre"), c.centre[0], c.centre[1]); gl.uniform1f(p.u("uCote"), c.cote); gl.uniform1f(p.u("uFondu"), fondu); gl.bindTexture(gl.TEXTURE_2D, c.rives); gl.bindVertexArray(c.vao);
      for (const k of c.lacs) { const q = k.q;
        if (q.relief !== relief) { q.relief = relief; q.essais = 0; q.prochain = 0; } if (q.essais < 3 && t > q.prochain) { q.essais++; q.prochain = t + 1500; this.crete(q); }      // relu quelques fois : le relief lointain arrive après le lac
        gl.uniform1fv(p.u("uHorizon[0]"), q.horizon); this.jour(gl, q); gl.drawArrays(gl.TRIANGLES, k.debut, k.n); s.triangles += k.n / 3; s.appels++; } }
    gl.disable(gl.BLEND); gl.depthMask(true); if (apparait) carte3D.triggerRepaint();      // seulement pendant le fondu d'arrivée
  },
  oublier(gl, c) { gl.deleteVertexArray(c.vao); gl.deleteBuffer(c.tampon); gl.deleteTexture(c.rives); },
  vider(gl) { if (this.p) gl.deleteProgram(this.p.p); this.p = null; EAU_cretes.clear(); },
});
