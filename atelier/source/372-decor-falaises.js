/* ======================================================================
   FALAISES ET SOL : une matière de roche sur les faces raides.
   Pourquoi : la photo aérienne est prise d'en haut ; plaquée sur une paroi, elle s'étire en traînées. Au-delà d'environ 45°, on peint donc de la roche à la place.
   C'est un HABILLAGE : bancs, fissures et coulures sont imaginés, seuls la forme du terrain et la teinte moyenne viennent des données.
   Comment : MapLibre dessine le relief avec un petit programme graphique. On en ajoute une variante à côté de l'original, sans toucher à l'original :
   carte dessinée affichée, ou téléphone qui refuse la variante -> MapLibre reprend tout seul son programme d'origine, et la 3D s'ouvre comme avant.
   Le bouton « Décor » n'y change rien : éteint, il retire les objets (arbres, bâtiments, remontées, lacs), pas la roche.
   ====================================================================== */
const FALAISES = {
  force: 1,             // 0 = pas de roche, 1 = normale
  relief: .7,          // creux et bosses simulés par la lumière
  grainSol: .1,         // léger grain sur le sol tout près, pour cacher le flou de la photo
  cristallin: null,     // null = selon le massif ; 0 = calcaire partout, 1 = cristallin partout (pour les essais)
  taille: 512, periode: 16384, tourTerre: 28238000,      // période : la roche se répète exactement tous les 16 384 m, ce qui garde des nombres petits et des raccords parfaits entre morceaux
  textures: new WeakMap(), enPanne: false,
};
/* Massifs cristallins (granite, gneiss) : tracés grossiers [latitude, longitude, latitude, longitude, demi-largeur en km]. Ailleurs : calcaire lité. Sert seulement à choisir l'aspect, ce n'est pas une carte géologique. */
const FALAISES_MASSIFS = [
  [45.00, 5.83, 45.25, 6.03, 8], [45.25, 6.03, 45.45, 6.22, 8], [45.45, 6.22, 45.72, 6.60, 8],             // Belledonne, Lauzière, Beaufortain
  [45.06, 6.11, 45.24, 6.17, 5], [44.90, 6.20, 44.92, 6.42, 15],                                          // Grandes Rousses, Écrins
  [45.74, 6.76, 45.95, 7.05, 8], [45.90, 6.77, 45.98, 6.91, 3], [44.28, 6.95, 44.10, 7.45, 10],           // Mont-Blanc, Aiguilles Rouges, Mercantour
];
function FALAISES_cristallin(lat, lon) {
  if (FALAISES.cristallin !== null) return FALAISES.cristallin; let v = 0;
  for (const [a, b, c, d, r] of FALAISES_MASSIFS) { const kx = 111.3 * Math.cos(a * Math.PI / 180), ky = 111.2, x = (d - b) * kx, y = (c - a) * ky, px = (lon - b) * kx, py = (lat - a) * ky, t = Math.min(1, Math.max(0, (px * x + py * y) / (x * x + y * y))); v = Math.max(v, Math.min(1, Math.max(0, (r + 1 - Math.hypot(px - t * x, py - t * y)) / 2))); }
  return v;
}

/* Deux petites images de roche, dessinées par la carte graphique elle-même à l'ouverture de la 3D (une fraction de seconde, rien à garder dans le téléphone). Elles se répètent sans couture :
   - la STRUCTURE de la paroi (256 à 384 m de côté) : grands pans et dièdres, joints de stratification discontinus, vires, longues fissures, coulures sous les vires, écailles ;
   - le GRAIN : petites cassures et rugosité, posé plus ou moins fort selon que la zone est calme ou fracturée.
   Deux temps : d'abord la hauteur de chaque point, puis sa pente (rouge, vert) et le fond des creux (bleu). Alpha : structure -> coulure (sous 128) ou écaille (au-dessus) ; grain -> taches. */
const FALAISES_FORMES = `#version 300 es
precision highp float; precision highp int; uniform float uCote; uniform int uGrain; out vec4 sortie;
// tirage au sort en nombres entiers : le même sur tous les téléphones
float alea(ivec2 p, int s) { uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(s) * 1274126177u; h = (h ^ (h >> 13)) * 1103515245u; h ^= h >> 16; h *= 2654435769u; return float(h >> 8) / 16777216.0; }
ivec2 boucle(ivec2 p, ivec2 n) { return ((p % n) + n) % n; }
float pointe(ivec2 p, ivec2 n, int s, vec2 d) { float t = alea(boucle(p, n), s) * 6.2832; return cos(t) * d.x + sin(t) * d.y; }
float bruit(vec2 p, ivec2 n, int s) { p *= vec2(n); vec2 f = floor(p), u = p - f, q = u * u * u * (u * (u * 6.0 - 15.0) + 10.0); ivec2 i = ivec2(f); return clamp(.5 + .85 * mix(mix(pointe(i, n, s, u), pointe(i + ivec2(1, 0), n, s, u - vec2(1, 0)), q.x), mix(pointe(i + ivec2(0, 1), n, s, u - vec2(0, 1)), pointe(i + ivec2(1, 1), n, s, u - vec2(1, 1)), q.x), q.y), 0.0, 1.0); }
float nuage(vec2 p, ivec2 n, int s, int oct) { float t = 0.0, a = .5, q = 0.0; for (int k = 0; k < oct; k++) { t += a * bruit(p, n << k, s + k); q += a; a *= .52; } return t / q; }
// pans : la roche casse en faces planes, chacune tournée à sa façon ; x surtout, pour faire des dièdres verticaux
float pans(vec2 p, ivec2 n, int s, vec2 pente) { p *= vec2(n); ivec2 i = ivec2(floor(p)); float d1 = 9.0, h = 0.0; for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) { ivec2 c = i + ivec2(a, b), m = boucle(c, n); vec2 d = vec2(c) + vec2(alea(m, s), alea(m, s + 1)) - p; float l = dot(d, d); if (l < d1) { d1 = l; h = alea(m, s + 2) * .3 + dot(d * pente, vec2(alea(m, s + 3), alea(m, s + 4)) - .5); } } return h; }
// dalles : comme les pans, mais étirées le long d'une direction, donc à longs bords droits et parallèles
float dalles(vec2 p, ivec2 n, int s, vec2 dir, vec2 etire) { p *= vec2(n); ivec2 i = ivec2(floor(p)); float d1 = 99.0, h = 0.0; for (int b = -2; b <= 2; b++) for (int a = -1; a <= 1; a++) { ivec2 c = i + ivec2(a, b), m = boucle(c, n); vec2 d = vec2(c) + .15 + .7 * vec2(alea(m, s), alea(m, s + 1)) - p, e = vec2(dot(d, dir), dot(d, vec2(-dir.y, dir.x))); float l = dot(e * etire, e * etire); if (l < d1) { d1 = l; h = alea(m, s + 2) * .35 + dot(e, vec2(2.2, .5) * (vec2(alea(m, s + 3), alea(m, s + 4)) - .5)); } } return h; }
// facettes : des plans qui se touchent par leurs arêtes, comme un bloc de granite cassé ; aucune marche, donc aucun long trait
float facettes(vec2 p, ivec2 n, int s) { p *= vec2(n); vec2 f = floor(p), u = p - f; ivec2 i = ivec2(f); float a = alea(boucle(i, n), s), b = alea(boucle(i + ivec2(1, 0), n), s), c = alea(boucle(i + ivec2(0, 1), n), s), d = alea(boucle(i + ivec2(1, 1), n), s); if (alea(boucle(i, n), s + 1) < .5) return u.x > u.y ? a + (b - a) * u.x + (d - b) * u.y : a + (d - c) * u.x + (c - a) * u.y; return u.x + u.y < 1.0 ? a + (b - a) * u.x + (c - a) * u.y : d + (c - d) * (1.0 - u.x) + (b - d) * (1.0 - u.y); }
// une famille de fissures droites et parallèles, inégalement espacées, visibles par longs tronçons
float fissures(vec2 p, vec2 dir, int n, int s, float rare) { float x = dot(p, dir) * float(n), l = length(dir) * float(n), i = floor(x), v = 0.0; for (int k = -1; k <= 1; k++) { ivec2 c = boucle(ivec2(int(i) + k, 0), ivec2(n, 1)); float d = (i + float(k) + .1 + .8 * alea(c, s) - x) / l; if (abs(d) < .008) v = max(v, (.4 + .6 * alea(c, s + 1)) * exp(-d * d * 160000.0) * smoothstep(rare - .06, rare + .06, nuage(p + float(c.x) * .29, ivec2(3), s + 2, 2))); } return v; }
const int NB = 6; const float HAUT[7] = float[7](0.0, .27, .36, .56, .63, .665, 1.0); const float SAILLIE[7] = float[7](.6, .35, .85, .5, .1, .75, .6);
void main() {
  vec2 p = gl_FragCoord.xy / uCote; float h, t = 0.0;
  if (uGrain == 1) {
    vec2 d = vec2(nuage(p, ivec2(6), 21, 4), nuage(p, ivec2(7), 27, 4)) - .5; h = .035 * pans(p + .09 * d, ivec2(9), 131, vec2(1.0)) + .03 * pans(p + .07 * d.yx, ivec2(21), 141, vec2(1.0)) + .14 * (nuage(p, ivec2(6, 6), 151, 6) - .5); t = (nuage(p, ivec2(4), 161, 6) - .5) * 3.2;
  } else if (uGrain == 2) {
    // CRISTALLIN : facettes planes de toutes tailles, plus hautes que larges ; quelques fissures fines, presque pas d'écailles
    vec2 q = p + .10 * (vec2(nuage(p, ivec2(3), 31, 2), nuage(p, ivec2(4), 37, 2)) - .5);
    h = .100 * (facettes(q, ivec2(7, 4), 41) - .5) + .050 * (facettes(q + .13, ivec2(15, 9), 45) - .5) + .026 * (facettes(q + .37, ivec2(31, 22), 49) - .5) + .013 * (facettes(q + .71, ivec2(63, 50), 53) - .5);
    h -= .0016 * fissures(q, vec2(4, 1), 3, 61, .60) + .0012 * fissures(q, vec2(3, -2), 3, 71, .62);
    float u = p.x, n = .5 * bruit(vec2(u, .3), ivec2(17, 1), 91) + .5 * bruit(vec2(u, .3), ivec2(61, 1), 101); t = -.7 * smoothstep(.52, .72, n) * smoothstep(.45, .7, nuage(p, ivec2(5, 3), 111, 3)) + .9 * smoothstep(.55, .62, nuage(q, ivec2(3, 2), 121, 4));
  } else {
    float onde = bruit(p, ivec2(2), 21) - .5, menu = nuage(p, ivec2(7, 6), 31, 5) - .5, menu2 = nuage(p, ivec2(8, 9), 37, 5) - .5; vec2 q = p + vec2(.05 * menu2 + .02 * onde, .03 * onde + .05 * menu);
    float grand = pans(q, ivec2(6, 3), 41, vec2(1.8, .6)), moyen = pans(q + .02 * menu2, ivec2(13, 8), 51, vec2(1.5, .7)), petit = pans(q, ivec2(29, 21), 61, vec2(1.0));
    // bancs : chaque grand pan décale un peu les joints, qui s'effacent par endroits
    float v = fract(q.y + .018 * (grand - .2) + .010 * moyen); int k = 0; for (int i = 1; i < NB; i++) if (v >= HAUT[i]) k = i; float ep = HAUT[k + 1] - HAUT[k], bas = v - HAUT[k], reste = HAUT[k + 1] - v, joint = smoothstep(.42, .62, nuage(p + float(k) * .13, ivec2(4, 3), 71, 3)), jointBas = smoothstep(.42, .62, nuage(p + float((k + NB - 1) % NB) * .13, ivec2(4, 3), 71, 3));
    h = .055 * grand + .030 * moyen + .010 * petit + .05 * (nuage(p, ivec2(3), 81, 6) - .5);
    // vire : le banc du dessous dépasse, puis s'arrondit ; le joint lui-même est un creux étroit
    h += .030 * mix(SAILLIE[k], SAILLIE[k + 1], smoothstep(.012, 0.0, reste) * .5) * mix(.35, 1.0, joint) - .015 * joint * exp(-reste * reste * 60000.0) - .008 * jointBas * exp(-bas * bas * 60000.0);
    for (int i = 0; i < 2; i++) { ivec2 c = ivec2(k, i); if (ep < .08) break; float y = bas / ep, x = fract(q.x - (float(i) + .15 + .7 * alea(c, 3)) * .5 - .05 * (alea(c, 8) - .5) * y + .5) - .5, l = smoothstep(alea(c, 4) * .7 - .2, alea(c, 4) * .7, y) * smoothstep(1.2 - alea(c, 5) * .6, 1.0 - alea(c, 5) * .6, y); h -= l * (.4 + .6 * alea(c, 7)) * .010 * exp(-x * x * 90000.0); }
    // écaille tombée : un petit pan sur vingt
    vec2 z = (q + .02 * menu2) * vec2(13, 8); ivec2 i0 = ivec2(floor(z)); float d1 = 9.0, d2 = 9.0, tire = 0.0; for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) { ivec2 c = i0 + ivec2(a, b), m = boucle(c, ivec2(13, 8)); vec2 d = vec2(c) + vec2(alea(m, 51), alea(m, 52)) - z; float l = dot(d, d); if (l < d1) { d2 = d1; d1 = l; tire = alea(m, 57); } else d2 = min(d2, l); }
    float ecaille = step(.93, tire) * smoothstep(.0, .06, sqrt(d2) - sqrt(d1)); h -= .006 * ecaille;
    float u = p.x + .008 * menu, n = .4 * bruit(vec2(u, .3), ivec2(11, 1), 91 + k) + .35 * bruit(vec2(u, .3), ivec2(43, 1), 101 + k) + .25 * bruit(vec2(u, .3), ivec2(118, 1), 111 + k), longueur = ep * (.15 + 1.2 * bruit(vec2(u, .3), ivec2(31, 1), 121 + k));
    t = ep < .08 ? 0.0 : -smoothstep(.5, .68, n) * smoothstep(longueur, 0.0, reste) * smoothstep(0.0, .02, reste); if (ecaille > .02) t = ecaille * (.7 + .5 * (nuage(p, ivec2(13, 9), 131, 3) - .3));
  }
  h = clamp(h * 2.0 + .45, 0.0, .9999) * 255.0; sortie = vec4(floor(h) / 255.0, fract(h), clamp(t * .5 + .5, 0.0, 1.0), 1.0);
}`;
const FALAISES_PENTES = `#version 300 es
precision highp float; uniform sampler2D uImage; uniform float uCote; uniform int uGrain; out vec4 sortie;
float haut(ivec2 p) { int n = int(uCote); vec4 c = texelFetch(uImage, ((p % n) + n) % n, 0); return (c.r * 255.0 + c.g) / 510.0; }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); float h = haut(p), m = 0.0; for (int i = 0; i < 16; i++) { float a = float(i) * .3927, r = i % 2 == 0 ? 4.0 : 8.0; m += haut(p + ivec2(round(r * vec2(cos(a), sin(a))))) / 16.0; }
  vec2 g = vec2(haut(p + ivec2(1, 0)) - haut(p - ivec2(1, 0)), haut(p + ivec2(0, 1)) - haut(p - ivec2(0, 1))) * (uGrain == 1 ? 10.0 : uGrain == 2 ? 62.0 : 9.0); sortie = vec4(.5 + g, .5 + (h - m) * (uGrain == 1 ? 10.0 : 17.0), texelFetch(uImage, p, 0).b); }`;
function FALAISES_fabriquer(gl, contexte) {
  const lier = f => { const p = gl.createProgram(); for (const [g, t] of [[gl.VERTEX_SHADER, "#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }"], [gl.FRAGMENT_SHADER, f]]) { const q = gl.createShader(g); gl.shaderSource(q, t); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); gl.deleteShader(q); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const formes = lier(FALAISES_FORMES), pentes = lier(FALAISES_PENTES), cadre = gl.createFramebuffer(), vao = gl.createVertexArray();
  const vide = n => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
  gl.activeTexture(gl.TEXTURE0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, cadre); for (const e of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.STENCIL_TEST, gl.SCISSOR_TEST]) gl.disable(e); gl.colorMask(true, true, true, true);
  const images = [FALAISES.taille, FALAISES.taille / 2, FALAISES.taille].map((n, i) => { const brut = vide(n), fini = vide(n); gl.viewport(0, 0, n, n); for (const [p, cible] of [[formes, brut], [pentes, fini]]) { gl.useProgram(p); gl.uniform1f(gl.getUniformLocation(p, "uCote"), n); gl.uniform1i(gl.getUniformLocation(p, "uGrain"), i); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cible, 0); gl.bindTexture(gl.TEXTURE_2D, p === pentes ? brut : null); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.bindTexture(gl.TEXTURE_2D, fini); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.deleteTexture(brut); return fini; });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.deleteFramebuffer(cadre); gl.deleteVertexArray(vao); gl.deleteProgram(formes); gl.deleteProgram(pentes); contexte.setDirty(); return images;      // setDirty : MapLibre remet lui-même tous ses réglages
}

/* Points du terrain : position en mètres et pente, lue sur les altitudes affichées (écart entre les points voisins). */
const FALAISES_POINTS = `
uniform vec4 u_fal_case; uniform highp float u_fal_neige; out highp vec3 v_fal_lieu; out highp vec2 v_fal_pente; out highp vec2 v_fal_large;
float fal_alt(vec2 p) { vec2 q = clamp(p, vec2(0.0), vec2(u_terrain_dim + 1.0)), f = fract(q), c = (floor(q) + .5) / (u_terrain_dim + 2.0); float d = 1.0 / (u_terrain_dim + 2.0), a = ele(c); if (f.x + f.y < .01) return a; return mix(mix(a, ele(c + vec2(d, 0.0)), f.x), mix(ele(c + vec2(0.0, d)), ele(c + vec2(d, d)), f.x), f.y); }
void fal_points(vec2 pos, float haut) {
  v_fal_lieu = vec3(u_fal_case.x + pos.x / 8192.0 * u_fal_case.z, u_fal_case.y - pos.y / 8192.0 * u_fal_case.z, haut);
  float part = u_terrain_matrix[0][0] * 8192.0, pas = max(1.0, floor(part * u_terrain_dim / 128.0)), maille = u_fal_case.w / max(1.0, part * u_terrain_dim), fin = u_terrain_dim + 1.0;
  vec2 c = (u_terrain_matrix * vec4(pos, 0.0, 1.0)).xy * u_terrain_dim + 1.0, a = max(c - pas, vec2(0.0)), b = min(c + pas, vec2(fin));
  v_fal_pente = vec2(fal_alt(vec2(b.x, c.y)) - fal_alt(vec2(a.x, c.y)), fal_alt(vec2(c.x, a.y)) - fal_alt(vec2(c.x, b.y))) / (b - a) / maille * u_terrain_exaggeration;
  // la même pente, lissée sur une vingtaine de mètres, et le creux en travers de la pente (couloir > 0, éperon < 0) : le bord de la neige ne doit pas suivre les triangles du relief
  if (u_fal_neige < .5) { v_fal_large = vec2(0.0); return; }
  float L = clamp(floor(9.0 / maille + .5), 2.0 * pas, 24.0); vec2 a2 = max(c - L, vec2(0.0)), b2 = min(c + L, vec2(fin)); float o = fal_alt(vec2(a2.x, c.y)), e = fal_alt(vec2(b2.x, c.y)), n = fal_alt(vec2(c.x, a2.y)), s = fal_alt(vec2(c.x, b2.y)); vec2 dedans = step(vec2(L), c) * step(c, vec2(fin - L));
  v_fal_large = vec2(length(vec2(e - o, n - s) / (b2 - a2)) / maille, 0.0); vec2 g = normalize(vec2(e - o, n - s) + 1e-4); float h = 2.0 * fal_alt(c); v_fal_large.y = dedans.x * dedans.y * ((e + o - h) * g.y * g.y + (n + s - h) * g.x * g.x) / (L * maille);
}
`;
/* Couleur : le sol peu raide sort tout de suite, sans calcul ; la roche n'est calculée que sur les parois. */
const FALAISES_COULEURS = `
uniform highp sampler2D u_fal_roche, u_fal_grain, u_fal_granit; uniform highp vec4 u_fal_reglage, u_fal_cristal; uniform highp vec3 u_fal_soleil; uniform highp vec2 u_fal_echelle; uniform highp float u_fal_neige; uniform highp vec2 u_fal_palier;      // palier : x = finesse, y = douceur des mélanges (1 = tout, 0 = l'essentiel). Une couche dont le poids est nul n'est pas lue : 7 lectures d'image au lieu de 22
in highp vec3 v_fal_lieu; in highp vec2 v_fal_pente, v_fal_large;
const highp float FP = 1.0 / 16384.0;
highp float fal_lum(highp vec3 c) { return dot(c, vec3(.3, .59, .11)); }
// une taille de motif : f = nombre de répétitions sur la période, donc toujours un entier. S'efface seule quand elle devient plus petite que l'écran.
highp vec4 fal_lire(sampler2D im, highp vec2 p, highp float f, highp float pix, highp float n) { highp float m = pix * f * FP * n; return m > n * .4 ? vec4(.5) : textureLod(im, p * f * FP, max(0.0, log2(m))); }
// une façade verticale vue de face : x le long de la paroi, y vers le haut. Le cristallin a sa propre structure.
highp vec4 fal_structure(highp vec2 p, highp float f, highp float pix, bool cris) { if (cris) return fal_lire(u_fal_granit, p, f, pix, 512.0); return fal_lire(u_fal_roche, p, f, pix, 512.0); }
void fal_facade(highp vec2 p, highp float massif, highp float pix, bool cris, highp float w, inout highp vec2 g, inout highp vec4 k, inout highp vec2 o) {
  highp float zone = .5; if (u_fal_palier.x > 0.0) zone = mix(.5, fal_lire(u_fal_grain, p, 32.0, pix, 256.0).a, u_fal_palier.x); highp vec4 e = fal_lire(u_fal_grain, p + 333.0, 80.0, pix, 256.0), b = fal_lire(u_fal_grain, p + 40.0 * zone, 240.0, pix, 256.0), c = vec4(.5), d = vec4(.5), a = vec4(.5); if (u_fal_palier.y > 0.0) c = mix(c, fal_lire(u_fal_grain, p, 1008.0, pix, 256.0), u_fal_palier.y); if (u_fal_palier.x > 0.0) d = mix(d, fal_lire(u_fal_grain, p, 4000.0, pix, 256.0), u_fal_palier.x);
  // deux grands motifs de tailles différentes selon le massif ; leurs joints ondulent, s'effacent et reprennent
  highp vec2 q = p + vec2(b.a - .5, e.a - .5) * vec2(6.0, 10.0) + vec2(0.0, (b.a - .5) * 3.0 + (c.a - .5) * .8); if (cris) q = p; highp float choix = mix(step(.5, massif), smoothstep(.47, .53, massif), u_fal_palier.x), net = cris ? .35 + .75 * smoothstep(.34, .62, zone) : .45 + .55 * smoothstep(.36, .6, e.a);
  if (choix < 1.0) a = mix(fal_structure(q, cris ? 72.0 : 64.0, pix, cris), a, choix); if (choix > 0.0) a += (fal_structure(q + vec2(911.0, 57.0), cris ? 104.0 : 96.0, pix, cris) - .5) * choix;      // granite : pans de 25 à 50 m, cassés en facettes jusqu'à 3 m
  highp float casse = .1 + .75 * smoothstep(.42, .7, b.a * .35 + e.a * .65) * (cris ? .5 : 1.0);      // zones calmes, zones fracturées
  g += w * ((a.rg - .5) * 1.15 * net + ((b.rg - .5) * .9 + (c.rg - .5) * .8) * casse + (d.rg - .5) * .35);
  k += w * vec4((a.b - .5) * 1.0 * net + ((b.b - .5) * .9 + (c.b - .5) * .8) * (.25 + casse) + (d.b - .5) * .4, zone, b.a * .55 + c.a * .45, a.a);
  o += w * (cris ? (a.rg - .5) * vec2(46.0, 34.0) + (c.rg - .5) * 9.0 : vec2((b.a - .5) * 13.0 + (c.a - .5) * 7.0, (e.a - .5) * 9.0 + (c.a - b.a) * 4.0 + (d.a - .5) * 1.5));      // granite : chaque facette prend sa teinte à un endroit de la photo, donc une couleur par facette et non des volutes
}
// hachures « données non chargées » : reconnues à leurs deux teintes exactes, pour ne jamais les cacher sous de la roche
highp float fal_absent(highp vec3 c) { highp vec3 a = vec3(.914, .933, .949), b = vec3(.765, .808, .847) - a; if (u_fal_neige < .5) { a /= .949; b = vec3(.903, .954, 1.0) - a; c /= max(.05, c.b); } highp float t = clamp(dot(c - a, b) / dot(b, b), 0.0, 1.0); return step(distance(c, a + b * t), .01); }
highp vec3 fal_peindre(highp vec3 photo, highp vec2 uv) {
  highp float force = u_fal_reglage.x; if (force <= 0.0) return photo;
  highp vec3 ex = dFdx(v_fal_lieu), ey = dFdy(v_fal_lieu); highp float lx = length(ex), ly = length(ey), pix = max(.001, mix(sqrt(lx * ly), max(lx, ly), .5)), raide = length(v_fal_pente) * u_fal_reglage.w;      // pente réelle, même si le relief est exagéré
  if (max(raide, v_fal_large.x) < .62) {                                               // moins de 32° : la photo, avec un léger grain quand on est tout près
    highp float pres = (1.0 - smoothstep(.05, .22, pix)) * u_fal_reglage.z; if (pres <= 0.0) return photo;
    highp float s = textureLod(u_fal_grain, v_fal_lieu.xy * 2336.0 * FP, max(0.0, log2(pix * 36.5))).a + textureLod(u_fal_grain, v_fal_lieu.yx * 8192.0 * FP, max(0.0, log2(pix * 128.0))).b - 1.0; return photo * (1.0 + s * pres * 2.0);
  }
  highp vec3 N = normalize(vec3(-v_fal_pente, 1.0)); highp vec2 aval = normalize(v_fal_pente + 1e-5);
  // roche : deux façades (est-ouest, nord-sud), fondues là où la paroi tourne. Les bancs penchent de 4 à 7°, et ondulent d'un bout à l'autre du massif
  bool cris = mix(mix(u_fal_cristal.x, u_fal_cristal.y, uv.x), mix(u_fal_cristal.z, u_fal_cristal.w, uv.x), 1.0 - uv.y) > .5;
  highp float massif = textureLod(u_fal_grain, v_fal_lieu.xy * 16.0 * FP, 4.5).a, pli = (massif - .5) * 26.0, lw = mix(.04, .2, u_fal_palier.y), wx = smoothstep(.5 - lw, .5 + lw, N.x * N.x / (N.x * N.x + N.y * N.y)), z = v_fal_lieu.z + pli; highp vec2 ga = vec2(0.0), gb = vec2(0.0); highp vec4 k = vec4(0.0); highp vec2 o = vec2(0.0);
  if (wx > 0.0) fal_facade(vec2(v_fal_lieu.y, z + v_fal_lieu.x * .0625 - v_fal_lieu.y * .125), massif, pix, cris, wx, ga, k, o);
  if (wx < 1.0) fal_facade(vec2(v_fal_lieu.x, z + v_fal_lieu.x * .0625 - v_fal_lieu.y * .125), massif, pix, cris, 1.0 - wx, gb, k, o);
  // teinte moyenne de la photo : lectures espacées en travers et dans le sens de la pente ; les traits de couleur ne comptent pas
  // plus la paroi est raide, plus la photo y est étirée : on la lit alors plus large, et décalée par la roche, pour qu'aucune colonne de couleur ne file du haut en bas
  highp float etire = smoothstep(1.0, 2.6, raide), r = max(mix(7.0, 17.0, etire), pix * 1.5) * u_fal_echelle.x; highp vec2 t = vec2(-aval.y, -aval.x) * r, m = vec2(aval.x, -aval.y) * r, ici = uv + (vec2(-aval.y, -aval.x) * o.x + vec2(aval.x, -aval.y) * o.y) * mix(1.0, 1.7, etire) * u_fal_echelle.x * vec2(1.0, -1.0); highp vec3 moy = vec3(0.0); highp float poids = 0.0, froid = 0.0, absent = fal_absent(photo);
  for (int i = 0; i < 6; i++) { if (i > 1 && u_fal_palier.y <= 0.0) { absent += 2.0 * absent; break; } highp vec2 w = i == 0 ? t : i == 1 ? -t : i == 2 ? 2.3 * t + m : i == 3 ? -2.3 * t - m : i == 4 ? m * 4.0 : -m * 4.0; highp vec3 c = texture(u_texture, clamp(ici + vec2(w.x, -w.y), .002, .998)).rgb; highp float s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)), q = (i > 3 ? .5 : 1.0) * (i > 1 ? u_fal_palier.y : 1.0) * (1.02 - smoothstep(.3, .5, s)); moy += c * q; poids += q; absent += fal_absent(c); froid = max(froid, smoothstep(-.01, .03, c.b - c.r) * smoothstep(.42, .56, fal_lum(c))); }
  if (absent > 6.5) return photo;
  moy /= poids; highp float lum = fal_lum(moy), vert = smoothstep(.03, .15, (moy.g - max(moy.r, moy.b)) / max(.05, moy.g));
  highp vec3 G = vec3(gb.x, ga.x, ga.y + gb.y); G -= N * dot(G, N); highp float franc = .3 + .7 * smoothstep(1.1, 2.0, raide); highp vec3 n = normalize(N - G * u_fal_reglage.y * 1.6 * franc);      // sur les talus, des bancs à plat dessineraient des courbes de niveau : on les efface
  // la vraie photo, relue un peu à côté selon la roche : ses traînées verticales se cassent en taches irrégulières, et ses teintes (végétation des vires, roche claire ou brune) restent à leur place à quelques mètres près
  highp vec3 vraie = texture(u_texture, clamp(ici, .002, .998)).rgb; highp float vif = max(vraie.r, max(vraie.g, vraie.b)) - min(vraie.r, min(vraie.g, vraie.b)); vraie = mix(vraie, moy, max(mix(.3, .85, etire), smoothstep(.3, .42, vif)));
  highp float herbe = smoothstep(.04, .14, (vraie.g - max(vraie.r, vraie.b)) / max(.05, vraie.g));
  // où finit le sol, où commence la paroi : bord irrégulier, pentes boisées ou herbeuses respectées plus longtemps
  highp float seuil = raide + (N.z - n.z) * .8 + (k.z - .5) * .9 - k.x * .25 - vert * .75 * (1.0 - u_fal_neige), paroi = smoothstep(.92, 1.5, seuil) * force;
  // hiver : la roche perce par plaques irrégulières, d'abord sur les éperons ; la neige remonte dans les couloirs
  if (u_fal_neige > .5) paroi = force * smoothstep(1.2, 1.4, max(v_fal_large.x, raide * .9) + (k.y - .5) * .7 + (k.z - .5) * 1.7 + (N.z - n.z) * (cris ? .5 : 1.4) - clamp(v_fal_large.y, -.4, .7) * 1.3 * smoothstep(2.4, 1.6, max(raide, v_fal_large.x)) - k.x * .3) * smoothstep(.95, 1.2, v_fal_large.x + (k.z - .5) * .5);
  highp vec3 base = mix(cris ? vec3(1.06, 1.0, .91) : vec3(1.03, 1.0, .95), vec3(1.0, 1.0, 1.01), u_fal_neige * .8); highp float lv = fal_lum(vraie), leve = max(0.0, .30 - lv) * .4 * (1.0 - herbe) * (1.0 - vert), blanche = u_fal_neige * smoothstep(-.015, .03, vraie.b - vraie.r) * smoothstep(.40, .55, lv), clair = mix(mix(lv, cris ? .42 : .56, .14 * (1.0 - herbe)), (cris ? .42 : .55) * (.75 + .4 * lv), blanche);      // en hiver, la carte peint parfois la paroi en blanc : on lui rend son gris
  highp float noir = clamp(.5 - k.w, 0.0, .5) * 2.0 * smoothstep(.7, .5, k.y) * (cris ? .4 : 1.0) * (1.0 - herbe), ocre = smoothstep(.66, .82, k.w + (k.z - .5) * .4) * smoothstep(cris ? -.03 : .02, cris ? .05 : .10, moy.r - moy.b) * smoothstep(.5, .6, k.y) * (1.0 - herbe);
  highp vec3 roche = mix(vraie / max(.04, lv), base, max(max(.25 * (1.0 - herbe), leve * 3.5), blanche)) * (clair + leve) * (1.0 + (k.z - .5) * .24 + (k.y - .5) * .14);
  roche = mix(roche, clair * vec3(1.13, .97, .79), ocre * .45); roche *= mix(vec3(1.0), vec3(.66, .68, .71), noir * .6); roche *= clamp(1.0 + k.x * franc * mix(1.2, .6, herbe), .55, 1.25);
  // lumière douce de plein jour, seulement comme écart avec la face lisse : la photo contient déjà l'ombre générale
  highp float l0 = .4 + .6 * (.5 + .5 * dot(N, u_fal_soleil)), l1 = .4 + .6 * (.5 + .5 * dot(n, u_fal_soleil)); roche *= clamp(1.0 + (l1 / l0 - 1.0) * (cris ? 2.6 : 1.5), cris ? .42 : .5, cris ? 1.38 : 1.24) * mix(1.0, clamp(.40 + .84 * l0, .6, 1.18), .9 * franc);      // et les vrais dièdres et piliers du LiDAR, que la photo prise d'en haut ne montre pas
  // vires : herbe rase en été, neige en hiver là où la carte d'hiver en montre à côté
  highp float vire = smoothstep(.10, .26, n.z - N.z + (k.z - .5) * .12) * smoothstep(2.6, 1.1, raide); roche = mix(roche, mix(moy, vec3(.40, .43, .27) * clair * 2.0, .6), vire * .25 * (1.0 - u_fal_neige) * (cris ? .7 : 1.0));
  highp float fort = max(raide, v_fal_large.x), neige = u_fal_neige * froid * (1.0 - herbe) * smoothstep(1.0, 1.3, v_fal_large.x) * smoothstep(.45, .7, raide / fort) * smoothstep(cris ? .055 : .0, cris ? .15 : .065, (n.z - N.z) * (cris ? .55 : 1.0) + (k.z - .5) * (cris ? .05 : .14) + (k.y - .5) * (cris ? .16 : .0) + max(0.0, 1.7 - fort) * .12 + clamp(v_fal_large.y, -.1, .4) * .25 * smoothstep(2.3, 1.6, fort)) * smoothstep(8.0, 2.0, raide); roche = mix(roche, vec3(.86, .89, .94) * clamp(.72 + .32 * l1, 0.0, 1.0), neige * .92);
  roche = mix(roche, photo * clamp(fal_lum(roche) / max(.04, fal_lum(photo)), .5, 2.2), u_fal_echelle.y);      // carte des pentes ou du réseau posée sur la photo : ses couleurs restent exactement à leur place, la roche ne fait que les ombrer
  // traits dessinés sur le terrain : couleurs vives, blanc et noir francs restent devant la roche
  highp float haut = max(photo.r, max(photo.g, photo.b)), sat = haut - min(photo.r, min(photo.g, photo.b)), ecart = fal_lum(photo) - lum, trait = max(mix(smoothstep(.34, .48, sat), smoothstep(.45, .60, sat), u_fal_echelle.y), max((1.0 - u_fal_neige) * smoothstep(.965, .995, min(photo.r, min(photo.g, photo.b))) * smoothstep(.12, .22, ecart), smoothstep(.05, .03, distance(photo, vec3(.169, .184, .212))) * smoothstep(.14, .22, -ecart)));
  highp vec3 sol = photo + max(0.0, .30 - fal_lum(photo)) * .4 * smoothstep(.62, 1.1, raide) * (1.0 - vert) * (1.0 - trait) * force * vec3(1.0, 1.0, 1.04);
  return mix(sol, roche, paroi * (1.0 - trait));
}
`;

/* Part de la photo visible sous les autres cartes : la roche ne se pose jamais sur une carte dessinée (SCAN 25, plan). Sert aussi aux jumelles (276).
   On compare la photo à la carte dessinée, et non au fond blanc : une photo seule, même très transparente, garde sa roche. */
function FALAISES_melange() {
  let photo = 0, dessin = 0, couleurs = 0; for (const m of melange3D) { const p = m.def === COUCHES.photo || m.def.satellite; if (m.def.fond) { photo = photo * (1 - m.fondu) + (p ? m.fondu : 0); dessin = dessin * (1 - m.fondu) + (p ? 0 : m.fondu); } else if (m.def === COUCHES.pentes || m.def.reseau) couleurs = Math.max(couleurs, m.fondu); }
  return { force: FALAISES.force * Math.min(1, Math.max(0, (photo / (photo + dessin || 1) - .5) / .3)), couleurs: couleurs > 0 ? 1 : 0 };
}
/* Appelé par MapLibre à chaque dessin du relief : rend le programme avec roche, ou rien (il prend alors le sien). */
function FALAISES_programme(peintre, programmes, variables, assembler) {
  try {
    if (FALAISES.enPanne || !decor.scene || !carte3D || !(peintre.context.gl instanceof WebGL2RenderingContext)) return null;
    const m = FALAISES_melange(), couleurs = m.couleurs, force = m.force * (decor.presence?.falaises ?? 1); if (force <= 0) return null;
    if (!programmes.terrainRoche) {
      const f = programmes.terrain.fragmentSource, v = programmes.terrain.vertexSource, lecture = "vec4 surface_color=texture(u_texture,vec2(v_texture_pos.x,1.0-v_texture_pos.y));", fin = "gl_Position=projectTileFor3D(a_pos3d.xy,ele-ele_delta);"; if (!f.includes(lecture) || !v.includes(fin) || !f.includes("void main() {") || !v.includes("void main() {")) throw new Error("programme du relief inconnu");
      programmes.terrainRoche = assembler(f.replace("void main() {", () => FALAISES_COULEURS + "void main() {").replace(lecture, () => lecture + "surface_color.rgb=fal_peindre(surface_color.rgb,vec2(v_texture_pos.x,1.0-v_texture_pos.y));"), v.replace("void main() {", () => "\n#ifdef TERRAIN3D" + FALAISES_POINTS + "#endif\nvoid main() {").replace(fin, () => fin + "fal_points(a_pos3d.xy,ele-ele_delta);")); variables.terrainRoche = variables.terrain;
    }
    const p = peintre.useProgram("terrainRoche"), gl = peintre.context.gl; if (p.failedToCreate) return null;
    if (!FALAISES.textures.has(gl)) { gl.canvas.addEventListener("webglcontextrestored", () => FALAISES.textures.delete(gl), { once: true }); FALAISES.textures.set(gl, FALAISES_fabriquer(gl, peintre.context)); }
    if (!p.falaises) { p.falaises = {}; for (const n of ["roche", "grain", "granit", "reglage", "cristal", "soleil", "echelle", "neige", "case", "palier"]) p.falaises[n] = gl.getUniformLocation(p.program, "u_fal_" + n); }
    lumiereDecor(); FALAISES.valeurs = [force, FALAISES.relief, FALAISES.grainSol, 1 / relief, couleurs > 0 ? 1 : 0]; return p;
  } catch (e) { FALAISES.enPanne = true; console.warn("décor : falaises,", e.message); return null; }
}
/* Avant chaque morceau de terrain : où il est, combien il mesure, calcaire ou cristallin. */
const FALAISES_coins = new Map();
function FALAISES_morceau(p, contexte, id) {
  if (!p.falaises) return; const gl = contexte.gl, u = p.falaises, { z, x, y } = id.canonical, n = 2 ** z, P = FALAISES.periode, monde = FALAISES.tourTerre / n, cle = z + "/" + x + "/" + y + "/" + FALAISES.cristallin, v = FALAISES.valeurs, s = decor.scene; let q = FALAISES_coins.get(cle);
  if (!q) { const [o, sud, e, nord] = bornesCase(z, x, y); q = { reel: 40075017 * Math.cos((sud + nord) * Math.PI / 360) / n, c: new Float32Array([FALAISES_cristallin(nord, o), FALAISES_cristallin(nord, e), FALAISES_cristallin(sud, o), FALAISES_cristallin(sud, e)]) }; if (FALAISES_coins.size > 600) FALAISES_coins.clear(); FALAISES_coins.set(cle, q); }
  contexte.program.set(p.program); FALAISES.textures.get(gl).forEach((x, i) => { contexte.activeTexture.set(gl.TEXTURE0 + 6 + i); gl.bindTexture(gl.TEXTURE_2D, x); }); gl.uniform1i(u.roche, 6); gl.uniform1i(u.grain, 7); gl.uniform1i(u.granit, 8);
  gl.uniform4f(u.case, x * monde % P, P - y * monde % P, monde, q.reel); gl.uniform4f(u.reglage, v[0], v[1], v[2], v[3]); gl.uniform4fv(u.cristal, q.c); gl.uniform3fv(u.soleil, s.soleil); gl.uniform2f(u.echelle, 1 / q.reel, v[4]); gl.uniform1f(u.neige, s.neige); const net = s.qualite ?? 1; gl.uniform2f(u.palier, Math.min(1, Math.max(0, (net - .75) / .2)), Math.min(1, Math.max(0, (net - .6) / .2)));
}
globalThis.FALAISES_programme = FALAISES_programme; globalThis.FALAISES_morceau = FALAISES_morceau;

/* Pose les deux crochets dans MapLibre juste avant son démarrage. Texte non trouvé (autre version) : MapLibre reste intact. */
function FALAISES_crocheter(t) {
  const a = 'h=e.useProgram("terrain");', b = 'h.draw(r,s.TRIANGLES,c,di.disabled,l,ci.backCCW,m,d,f,"terrain",', noms = t.match(/new \w+\(this\.context,(\w+)\[e\],t,(\w+)\[e\],this\._showOverdrawInspector/), fab = t.match(/terrain:(\w+)\("uniform sampler2D u_texture;/);
  if (!noms || !fab || t.split(a).length !== 2 || t.split(b).length !== 2) return null;
  return t.replace(a, () => `h=globalThis.FALAISES_programme?.(e,${noms[1]},${noms[2]},${fab[1]})||e.useProgram("terrain");`).replace(b, () => "h.falaises&&globalThis.FALAISES_morceau(h,r,o.tileID)," + b);
}
{ const origine = chargerMoteur3D; chargerMoteur3D = function () {
  if (!window.maplibregl) try { const e = $("code3D"), t = FALAISES_crocheter(e.textContent); if (t) e.textContent = t; else console.warn("décor : falaises, moteur 3D inconnu, terrain d'origine"); } catch { /* terrain d'origine */ }
  return origine();
}; }
decor.ajouter({ nom: "falaises",      // pas de cases à charger : tout se passe dans le dessin du terrain
  dessiner() {}, televerser() {}, oublier() {}, vider(gl) { const x = FALAISES.textures.get(gl); if (x) { x.forEach(t => gl.deleteTexture(t)); FALAISES.textures.delete(gl); } } });
