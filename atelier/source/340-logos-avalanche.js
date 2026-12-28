/* ======================================================================
   19. LOGOS « BRA » SUR LA CARTE : un par massif, avec le risque maximal du bulletin. Un appui ouvre le bulletin.
   ====================================================================== */
const groupeBra = L.layerGroup(), logosBra = new Map(), ZOOM_BRA_MINI = 7; let minuterieBra;
const rBra = ligneCouche("bra", "Bulletins avalanche (BRA)", oui => { oui ? groupeBra.addTo(carte) : groupeBra.remove(); majContoursBra(); chargerBra(); }); if (rBra.coche.checked) groupeBra.addTo(carte);
function milieuMassif(contours) {                                   // centre de gravité du plus grand contour
  let mieux = [0, 0, 0]; for (const c of contours) { let a = 0, x = 0, y = 0; for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) { const k = c[j] * c[i + 1] - c[i] * c[j + 1]; a += k; x += (c[j] + c[i]) * k; y += (c[j + 1] + c[i + 1]) * k; } if (Math.abs(a) > mieux[2]) mieux = [y / (3 * a), x / (3 * a), Math.abs(a)]; } return [mieux[0], mieux[1]];
}
function iconeBra(texte, fond, encre, perime) { return L.divIcon({ className: "", iconSize: [40, 44], html: '<div class="logoBra' + (perime ? " perime" : "") + '" style="background:' + fond + ";color:" + encre + '"><small>BRA</small>' + texte + "</div>" }); }
function majLogo(x, b, garde) {                                     // b : bulletin, null s'il n'y en a pas, undefined s'il n'a pas répondu
  const n = b && /^[1-5]$/.test(b.max) ? b.max : b === null ? "–" : "?", perime = !!b && new Date(b.fin) < new Date(); x.marque.setIcon(iconeBra(n, COULEURS_RISQUE[n] || "#dfe5ea", n >= 4 ? "#fff" : "#14202e", perime));
  const titre = "Bulletin avalanche " + x.m.nom + (n >= 1 ? ", risque " + n + " sur 5" : b === null ? ", aucun bulletin reçu" : "") + (perime ? ", périmé" : garde ? ", dernier reçu" : ""); x.marque.options.title = titre; x.marque.getElement()?.setAttribute("title", titre);
}
for (const [id, nom, contours] of MASSIFS) { const m = { id, nom, dedans: true }, x = { m, marque: L.marker(milieuMassif(contours), { icon: iconeBra("…", "#dfe5ea", "#14202e"), title: "Bulletin avalanche " + nom, zIndexOffset: 500, autoPanOnFocus: false }), essai: 0 }; x.marque.on("click", () => ouvrirBra(m)); logosBra.set(id, x); }
// Contour des massifs du bulletin : trait simple, celui du bulletin ouvert est mis en avant
const contoursBra = L.layerGroup(), traitsBra = new Map(); carte.createPane("contoursBra").style.cssText += "z-index:380;pointer-events:none";
for (const [id, , contours] of MASSIFS) { const l = contours.map(c => { const q = []; for (let i = 0; i < c.length; i += 2) q.push([c[i + 1], c[i]]); return [q]; }), o = { pane: "contoursBra", interactive: false, fill: false }; const fond = L.polygon(l, { ...o, color: "#fff", weight: 5, opacity: .7 }).addTo(contoursBra), trait = L.polygon(l, { ...o, color: "#14202e", weight: 2, opacity: .85 }).addTo(contoursBra); traitsBra.set(id, { fond, trait }); }
for (const { trait } of traitsBra.values()) trait.bringToFront();
const rContours = ligneCouche("contoursBra", "Contours des massifs du BRA", () => majContoursBra());
function majContoursBra() { rBra.coche.checked && rContours.coche.checked ? contoursBra.addTo(carte) : contoursBra.remove(); if (carte.hasLayer(contoursBra)) for (const { trait } of traitsBra.values()) trait.bringToFront(); choisirContour(contourChoisi); }
let contourChoisi = null; function choisirContour(id) { for (const k of [contourChoisi, id]) { const x = traitsBra.get(k); if (!x) continue; const oui = k === id; x.trait.setStyle(oui ? { color: "#0b3fd0", weight: 4, opacity: 1, fill: true, fillColor: "#0b3fd0", fillOpacity: .08 } : { color: "#14202e", weight: 2, opacity: .85, fill: false }); if (oui && carte.hasLayer(x.trait)) { x.fond.bringToFront(); x.trait.bringToFront(); } } contourChoisi = id; }
setTimeout(majContoursBra);
let numeroBra = 0;
function ouvrirBra(m) {
  if (enDessin || cadrage || dessinSorties) return; MOBILE.matches ? ouvrirFeuille("pBra") : montrer("pBra"); choisirContour(m.id); $("titreBra").textContent = m.nom; $("pBra").scrollTop = 0;
  afficherBera(m, $("bra"), () => { const n = ++numeroBra; return () => n === numeroBra; }).then(() => { const c = bulletins.get(m.id); if (c) majLogo(logosBra.get(m.id), c.b); });
}
async function chargerBra() {                                       // seulement les massifs visibles, 4 à la fois
  if (!rBra.coche.checked) return; const vue = carte.getBounds().pad(.1), loin = carte.getZoom() < ZOOM_BRA_MINI, file = [];
  for (const x of logosBra.values()) { const visible = !loin && vue.contains(x.marque.getLatLng()); visible ? x.marque.addTo(groupeBra) : groupeBra.removeLayer(x.marque); if (visible && Date.now() - x.essai > dureeBera(bulletins.get(x.m.id)?.b)) { x.essai = Date.now(); file.push(x); } }
  await Promise.all(Array.from({ length: 4 }, async () => { for (let x; x = file.shift();) try { majLogo(x, await lireBulletin(x.m)); } catch { x.essai = Date.now() - 240000; majLogo(x, memoire.lire("bera-" + x.m.id, undefined), true); } }));      // raté : nouvel essai dans 1 min, au prochain déplacement
}
carte.on("moveend", () => { clearTimeout(minuterieBra); minuterieBra = setTimeout(chargerBra, 500); }); setTimeout(chargerBra, 800); setInterval(() => document.hidden || chargerBra(), 300000); document.addEventListener("visibilitychange", () => document.hidden || chargerBra());      // appli restée ouverte : les logos se mettent à jour seuls

// Bouton « Retour » du téléphone : ferme ce qui est ouvert. Renvoie false s'il n'y a rien à fermer (l'appli se ferme alors)
