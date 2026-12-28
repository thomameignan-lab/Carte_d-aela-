/* ======================================================================
   14. MA POSITION : le GPS du téléphone (marche sans réseau). Sur PC, celle du navigateur.
   ====================================================================== */
let gps = { actif: false, suivre: false, pos: null, precision: 0, quand: 0 }, veilleur = null, minuterieGps;
// Cône de direction : 50 degrés d'ouverture, tourné selon la boussole du téléphone
const CONE = '<svg viewBox="-46 -46 92 92"><defs><radialGradient id="degCone" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="46"><stop offset=".2" stop-color="#1a73e8" stop-opacity=".75"/><stop offset="1" stop-color="#1a73e8" stop-opacity=".08"/></radialGradient></defs><path d="M0 0L-19.400 -41.700A46 46 0 0 1 19.400 -41.700Z" fill="url(#degCone)" stroke="#fff" stroke-opacity=".7"/></svg>';
let cap = null, vecteurCap = null, dernierCap = 0, moi3D = null; const DECLINAISON = 3;      // en France alpine, la boussole indique environ 3 degrés à gauche du nord de la carte
const capDe = (alpha, beta, gamma) => {                              // direction visée, que le téléphone soit à plat (haut de l'appareil) ou levé devant soi (dos de l'appareil)
  const R = Math.PI / 180, [a, b, c] = [alpha * R, beta * R, gamma * R], x = -Math.sin(a) * Math.cos(b) - Math.cos(a) * Math.sin(c) - Math.sin(a) * Math.sin(b) * Math.cos(c), y = Math.cos(a) * Math.cos(b) - Math.sin(a) * Math.sin(c) + Math.cos(a) * Math.sin(b) * Math.cos(c);
  return Math.atan2(x, y) / R;
};
function boussole(e) {
  viserSelon(e);
  let v = e.webkitCompassHeading; if (v == null) { if (!e.absolute || e.alpha == null) return; v = capDe(e.alpha, e.beta, e.gamma); }
  v = (v + DECLINAISON + (e.beta < 45 ? screen.orientation?.angle || 0 : 0)) * Math.PI / 180; vecteurCap = vecteurCap ? [vecteurCap[0] * .8 + Math.sin(v) * .2, vecteurCap[1] * .8 + Math.cos(v) * .2] : [Math.sin(v), Math.cos(v)];
  if (Date.now() - dernierCap < 80) return; dernierCap = Date.now(); cap = (Math.atan2(...vecteurCap) * 180 / Math.PI + 360) % 360; tournerCone();
}
function tournerCone() {
  for (const c of document.querySelectorAll(".cone")) { c.hidden = cap == null; if (!c.closest("#vue3D")) c.style.transform = "rotate(" + Math.round(cap || 0) + "deg)"; } moi3D?.setRotation(cap || 0);
}
const EVENEMENT_CAP = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
