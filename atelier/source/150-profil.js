/* ======================================================================
   7. PROFIL ALTIMÉTRIQUE
   ====================================================================== */
const svg = $("profil"), G = 46, D = 8, H = 10, B = 22;   // marges gauche, droite, haut, bas
const curseurCarte = L.circleMarker([0, 0], { radius: 8, color: "#fff", weight: 3, fillColor: "#c0182b", fillOpacity: 1, interactive: false });
function dessinerProfil(c) {
  svg.replaceChildren(); curseurCarte.remove();
  const l = svg.clientWidth, h = 150; if (!c || l < 80) return;
  const creer = (nom, attrs, texte) => { const e = document.createElementNS("http://www.w3.org/2000/svg", nom); for (const k in attrs) e.setAttribute(k, attrs[k]); if (texte != null) e.textContent = texte; svg.append(e); return e; };
  const dMax = profil[profil.length - 1].d, ecart = Math.max(50, c.zMax - c.zMin), pas = [20, 50, 100, 200, 500, 1000, 2000].find(p => ecart / p <= 4) || 2000;
  const bas = Math.floor(c.zMin / pas) * pas, haut = Math.max(bas + pas, Math.ceil(c.zMax / pas) * pas);
  const X = d => G + d / dMax * (l - G - D), Y = z => h - B - (z - bas) / (haut - bas) * (h - H - B);
  for (let z = bas; z <= haut; z += pas) { creer("line", { x1: G, x2: l - D, y1: Y(z), y2: Y(z), stroke: "var(--grilleProfil,#dbe3eb)" }); creer("text", { x: G - 6, y: Y(z) + 4, "text-anchor": "end", "font-size": 12, fill: "var(--mute)" }, z); }
  for (const m of parCouleur(colorer() ? morceauxColores(profil) : [{ c: { couleur: "var(--trace)" }, pts: profil }])) {
    const trace = l => l.map((p, i) => (i ? "L" : "M") + X(p.d).toFixed(1) + " " + Y(p.z).toFixed(1)).join(""), d = m.morceaux.map(trace).join("");
    creer("path", { d: m.morceaux.map(l => trace(l) + `L${X(l[l.length - 1].d).toFixed(1)} ${h - B}L${X(l[0].d).toFixed(1)} ${h - B}Z`).join(""), fill: m.c.couleur, "fill-opacity": colorer() ? .3 : .14 });
    creer("path", { d, fill: "none", stroke: m.c.couleur, "stroke-width": 2.5 });
  }
  creer("text", { x: G, y: h - 5, "font-size": 12, fill: "var(--mute)" }, "0");
  creer("text", { x: l - D, y: h - 5, "text-anchor": "end", "font-size": 12, fill: "var(--mute)" }, (dMax / 1000).toFixed(1).replace(".", ",") + " km");
  const trait = creer("line", { y1: H, y2: h - B, stroke: "var(--stop)", "stroke-width": 1.5, visibility: "hidden" });
  svg.onpointermove = svg.onpointerdown = e => {
    if (!profil.length) return;
    const d = (e.clientX - svg.getBoundingClientRect().left - G) / (l - G - D) * dMax;
    const p = profil.reduce((a, b) => Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a);
    trait.setAttribute("x1", X(p.d)); trait.setAttribute("x2", X(p.d)); trait.setAttribute("visibility", "visible");
    $("lecture").textContent = (p.d / 1000).toFixed(2).replace(".", ",") + " km, altitude " + metres(p.z);
    curseurCarte.setLatLng([p.lat, p.lon]).addTo(carte);
  };
  svg.onpointerleave = () => { trait.setAttribute("visibility", "hidden"); curseurCarte.remove(); };
}
let largeurProfil = 0;
new ResizeObserver(() => { if (svg.clientWidth !== largeurProfil) { largeurProfil = svg.clientWidth; afficher(); } }).observe(svg);
new ResizeObserver(() => document.body.style.setProperty("--haut", Math.max(0, $("outils").offsetHeight - 62) + "px")).observe($("outils"));
new ResizeObserver(() => carte.invalidateSize()).observe($("zoneCarte"));

