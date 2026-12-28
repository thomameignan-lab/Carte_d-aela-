/* ======================================================================
   RELIEF : une maille adaptée à la distance.
   Le moteur dessine le terrain deux fois par image (l'image, puis la profondeur qui cache les noms derrière les crêtes), avec 33 000 triangles par carré, même au loin :
   jusqu'à un million en tout, dix fois le décor. Ici, les carrés proches gardent toute leur finesse, les lointains en ont moins, et la profondeur se contente d'une maille large.
   Les carrés voisins de maille différente se raccordent grâce à la jupe que le moteur dessine déjà sous leurs bords.
   ====================================================================== */
const FINESSE = { actif: true, brut: 0, FIN: 7, MOYEN: 3, tailles: new Map(), profondeur: false, quand: -1, cam: [0, 0, 0] };      // FIN, MOYEN : taille d'un petit triangle à l'écran (en points) au-dessus de laquelle on garde 128, puis 64. brut : force une taille, pour les essais
function tailleMaille(id) {
  if (FINESSE.brut) return FINESSE.brut; if (FINESSE.profondeur) return 32; const m = carte3D, t = m.transform, c = id.canonical, n = 2 ** c.z;
  if (FINESSE.quand !== m._frameId || !m._frameId) { FINESSE.quand = m._frameId; const l = t.getCameraLngLat(), h = t.getCameraAltitude(), p = maplibregl.MercatorCoordinate.fromLngLat(l, 0); FINESSE.cam = [p.x, p.y, h * p.meterInMercatorCoordinateUnits(), p.meterInMercatorCoordinateUnits()]; }
  const [x, y, z, u] = FINESSE.cam, dx = Math.max(0, Math.abs((c.x + .5) / n + id.wrap - x) - .5 / n), dy = Math.max(0, Math.abs((c.y + .5) / n - y) - .5 / n), alt = m.terrain.getMinMaxElevation(id).maxElevation ?? 0, dz = Math.max(0, z - alt * u), d = Math.hypot(dx, dy, dz) || 1e-9;
  const points = t.cameraToCenterDistance * (m.getPixelRatio?.() || 1) / d / n / 128, cle = c.z + "/" + c.x + "/" + c.y, avant = FINESSE.tailles.get(cle), marge = avant === 128 ? .85 : 1, marge2 = avant >= 64 ? .85 : 1;      // marge : un carré ne change pas de maille à chaque petit mouvement
  const v = points > FINESSE.FIN * marge ? 128 : points > FINESSE.MOYEN * marge2 ? 64 : 32; if (v !== avant) { if (FINESSE.tailles.size > 600) FINESSE.tailles.clear(); FINESSE.tailles.set(cle, v); } return v;
}
function allegerRelief() {
  const T = carte3D?.terrain, F = carte3D?.painter?.drawFunctions; if (!T || !F) return; const P = Object.getPrototypeOf(T);
  if (P.getTerrainMesh && !P.getTerrainMesh.allege) { const origine = P.getTerrainMesh; P.getTerrainMesh = function (id) {
    if (!FINESSE.actif || !decor.actif || this !== carte3D?.terrain) return origine.call(this, id); let n = 128; try { n = tailleMaille(id); } catch (e) { FINESSE.actif = false; console.warn("maille du relief", e.message); }
    if (n === 128) return origine.call(this, id); const caches = this._mailles ||= {}, avant = this._meshCache, taille = this.meshSize; this._meshCache = caches[n] ||= {}; this.meshSize = n; try { return origine.call(this, id); } finally { this._meshCache = avant; this.meshSize = taille; } }; P.getTerrainMesh.allege = true;
    const fin = P.destroy; if (fin) P.destroy = function () { for (const c of Object.values(this._mailles || {})) for (const g of Object.values(c)) g.destroy?.(); this._mailles = null; return fin.apply(this, arguments); }; }
  if (F.terrainDepth && !F.terrainDepth.allege) { const origine = F.terrainDepth, g = function () { FINESSE.profondeur = true; try { return origine.apply(this, arguments); } finally { FINESSE.profondeur = false; } }; g.allege = true; try { F.terrainDepth = g; } catch { /* moteur figé : la profondeur garde sa maille */ } }
}
{ const origine = poserDecor; poserDecor = function () { allegerRelief(); carte3D?.on("terrain", allegerRelief); return origine(); }; }
