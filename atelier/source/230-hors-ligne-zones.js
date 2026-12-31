function carres(b, z, forme) {                                // carrés de carte qui couvrent la zone à un zoom donné
  const a = carte.project(b.getNorthWest(), z).divideBy(256).floor(), c = carte.project(b.getSouthEast(), z).divideBy(256).floor(), l = [], pts = forme && forme.map(p => carte.project(p, z).divideBy(256));
  for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) if (!pts || toucheCarre(pts, x, y)) l.push([z, x, y]); return l;
}
function toucheCarre(pts, x, y) {                             // le contour dessiné touche-t-il ce carré, ou le contient-il ?
  let dedans = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const p = pts[i], q = pts[j]; if (L.LineUtil.clipSegment(p, q, L.bounds([x, y], [x + 1, y + 1]))) return true;
    if (p.y > y + .5 !== q.y > y + .5 && x + .5 < (q.x - p.x) * (y + .5 - p.y) / (q.y - p.y) + p.x) dedans = !dedans;
  }
  return dedans;
}
function poserInfos() { for (const e of document.querySelectorAll("[data-info]")) if (!e.querySelector(".info")) e.append(boutonInfo(e.dataset.info)); }
/* Une zone est faite de parts : une par carte, plus la carte d'hiver (dessinée par le téléphone), le relief et les sommets autour.
   Chaque part a sa liste de clés dans la réserve : on sait donc ce qui est déjà là, et on ne demande que le reste. */
const NOMS_PARTS = { scan25: ["Carte IGN"], photo: ["Photo d'été"], photohiver: ["Carte d'hiver"], ski: ["Traces de ski"], pentes: ["Pentes > 30°"], mnthd: ["Ombres du relief"], relief: ["Relief"], sommets: ["Sommets autour"] };
const nomPart = id => NOMS_PARTS[id]?.[0] || COUCHES[id]?.nom || id, PARTS_PROPOSEES = ["scan25", "photo", "photohiver", "toponymes", "routes", "ski", "pentes", "mnthd"], partPossible = id => id === "photohiver" || COUCHES[id]?.url && !COUCHES[id].osm;
const poidsAppris = memoire.lire("poids-images", {}), POIDS_DEPART = { scan25: 30, photo: 22, photohiver: 14, toponymes: 4, routes: 5, ski: 3, pentes: 9, mnthd: 30, mnshd: 34, mnt: 26, plan: 20, relief: 131, sommets: 142 };      // Ko par image ; remplacés par les vrais poids dès qu'on en a reçu
const poidsPart = id => poidsAppris[id] || POIDS_DEPART[id] || POIDS_MOYEN;
function contenuZone(b, forme, parts, fin = ZOOM_ZONE_MAXI) {
  const parZoom = {}, t = {}; for (let z = ZOOM_ZONE_MINI; z <= fin; z++) parZoom[z] = carres(b, z, forme);
  for (const id of parts) {
    if (id === "decor3d") t[id] = casesDecor(b, forme); else if (id === "relief") { t[id] = []; for (let z = 10; z <= ZOOM_RELIEF_RESERVE; z++) for (const c of parZoom[z]) t[id].push(cleRelief(...c)); }
    else if (id === "sommets") t[id] = imagesAutour({ bornes: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] });
    else if (id === "photohiver") { t[id] = []; for (let z = ZOOM_ZONE_MINI; z <= fin; z++) for (const c of parZoom[z]) t[id].push(cleHiver(...c)); }
    else if (COUCHES[id]?.url) { const d = COUCHES[id]; t[id] = []; for (let z = Math.max(ZOOM_ZONE_MINI, d.zoomMin || 0); z <= Math.min(fin, d.zoomMax); z++) for (const [zz, x, y] of parZoom[z]) t[id].push(L.Util.template(d.url, { z: zz, x, y })); }
  } return t;
}
const partsDe = z => z.parts || [...z.couches, "relief", ...(z.autour ? ["sommets"] : [])], clesDe = z => [...z.cles, ...(partsDe(z).includes("sommets") ? imagesAutour(z) : [])];
const debutUrl = id => COUCHES[id].url.split("&TILEMATRIX=")[0], partDe = c => c.startsWith("decor/") ? "decor3d" : c.startsWith("relief/") ? "relief" : c.startsWith("hiver/") ? "photohiver" : Object.keys(COUCHES).find(id => COUCHES[id].url && !COUCHES[id].osm && c.startsWith(debutUrl(id))) || "sommets";
async function peserZone(z) {                                        // poids exact de chaque part, lu dans la réserve
  const cles = clesDe(z).filter(c => clesHorsLigne.has(c)), poids = {}, nombre = {}, prefixes = new Map(); const part = c => { const q = c.slice(0, 230).split("&TILEMATRIX=")[0].replace(/\/\d.*$/, ""); if (!prefixes.has(q)) prefixes.set(q, partDe(c)); return prefixes.get(q); };
  for (let k = 0; k < cles.length; k += 500) await reserve.faire("images", "readonly", s => { for (const c of cles.slice(k, k + 500)) { const q = s.get(c); q.onsuccess = () => { const v = q.result, n = v?.size ?? v?.byteLength ?? v?.octetsImage?.byteLength ?? (v ? poidsDecor(v) : 0), p = part(c); poids[p] = (poids[p] || 0) + n; nombre[p] = (nombre[p] || 0) + 1; }; } }).catch(() => {});
  z.poids = poids; z.octets = Object.values(poids).reduce((a, b) => a + b, 0); for (const p in poids) if (nombre[p] > 30) poidsAppris[p] = Math.round(poids[p] / nombre[p] / 100) / 10; memoire.ecrire("poids-images", poidsAppris); return z;
}
const poids = ko => ko < 1000 ? Math.round(ko) + " Ko" : ko < 995000 ? (ko / 1000).toFixed(ko < 10000 ? 1 : 0).replace(".", ",") + " Mo" : (ko / 1e6).toFixed(1).replace(".", ",") + " Go";
/* Place : l'appli Android donne la vraie place libre du téléphone ; sinon le navigateur donne sa propre limite. En Ko. */
async function placeLibre() { try { const n = Number(window.Android?.placeLibre?.()); if (n > 0) return { ko: n / 1000, vraie: true }; } catch { /* appli plus ancienne */ } const e = await navigator.storage?.estimate?.().catch(() => null); return e?.quota ? { ko: Math.max(0, e.quota - e.usage) / 1000, vraie: false } : null; }
const ZONE_LOURDE = 500000, MAX_IMAGES_TOTAL = 45000;
let zonePrete = null, zoneModifiee = null, partsChoisies = null, finZone = ZOOM_ZONE_MAXI, numeroEstimation = 0; const jauges = new Set();
const cadreZone = () => { const h = innerHeight - $("barreZone").offsetHeight, c = carte.getContainer().getBoundingClientRect(), bas = MOBILE.matches ? Math.max(160, Math.min(c.height, h - c.top)) : c.height; return L.latLngBounds(carte.containerPointToLatLng([0, 0]), carte.containerPointToLatLng([c.width, bas])); };      // seulement la partie visible de la carte
function partsProposees() { const l = PARTS_PROPOSEES.filter(partPossible); for (const id of [...ordre.filter(id => active(id)), ...(zoneModifiee ? partsDe(zoneModifiee) : [])]) if (partPossible(id) && !l.includes(id)) l.push(id); return [...l, "relief", "decor3d", "sommets"]; }
// Configurations : un appui coche toutes leurs cartes, un second les décoche, sauf celles qui servent à une autre configuration cochée
const configsZone = () => mesConfigs().map(c => [c.nom, c.pile.map(([id]) => id)]).filter(([, ids]) => ids.every(partPossible) && ids.length);
function listerConfigs() {
  const l = configsZone(), oui = ids => ids.every(id => partsChoisies.has(id)), x = $("configZone").scrollLeft; $("configZone").replaceChildren(...l.map(([nom, ids]) => { const b = el("button", nom); b.setAttribute("aria-pressed", oui(ids)); b.onclick = () => { if (!oui(ids)) ids.forEach(id => partsChoisies.add(id)); else { const autres = new Set(l.filter(([n, i]) => n !== nom && oui(i) && !i.every(id => ids.includes(id))).flatMap(([, i]) => i)); ids.filter(id => !autres.has(id)).forEach(id => partsChoisies.delete(id)); } estimerZone(); }; return b; })); $("configZone").scrollLeft = x;
}
async function jauger(id, cles) {                                    // vraies images de la zone, pour une estimation juste ; elles servent ensuite au téléchargement
  if (jauges.has(id) || poidsAppris[id] || !navigator.onLine || id === "relief" || id === "photohiver" || id === "sommets" || id === "decor3d" || cles.length < 5) return; jauges.add(id); const l = cles.slice(Math.floor(cles.length * .3)), choix = [.1, .35, .6, .85].map(q => l[Math.floor(q * l.length)]);
  const t = (await Promise.all(choix.map(u => demanderImage(u, undefined, false).then(b => { garderImage(u, b); return b.size; }).catch(() => null)))).filter(Boolean); if (t.length > 1) { poidsAppris[id] = Math.round(t.reduce((a, b) => a + b, 0) / t.length / 100) / 10; if (cadrage) estimerZone(); } else jauges.delete(id);
}
function estimerZone() {
  if (!cadrage || telechargement) return; const n = ++numeroEstimation, z0 = zoneModifiee, dessin = !z0 && choixZone === "dessin"; zonePrete = null; $("bZoneOui").disabled = true; $("alerteZone").hidden = true; $("totalZone").replaceChildren();
  for (const b of $("choixZone").children) b.setAttribute("aria-pressed", b.dataset.zone === choixZone); const attendre = t => { $("texteZone").textContent = t; $("listeZone").replaceChildren(); $("configZone").replaceChildren(); };
  if (dessin && !formeZone) return attendre("Entoure la zone avec un doigt. Deux doigts déplacent la carte.");
  const forme = z0 ? z0.forme : dessin ? formeZone : null, b = z0 ? bornesDe(z0) : dessin ? L.latLngBounds(formeZone) : cadreZone(), coin = carte.project(b.getSouthEast(), ZOOM_ZONE_MAXI).subtract(carte.project(b.getNorthWest(), ZOOM_ZONE_MAXI)).divideBy(256); if (coin.x * coin.y > 60000) return attendre(dessin ? "Zone trop grande : dessine plus petit." : "Zone trop grande : zoome sur la carte.");
  const possibles = partsProposees(); partsChoisies ??= new Set(possibles.filter(id => id !== "decor3d" && (!COUCHES[id] || active(id)))); const tout = contenuZone(b, forme, possibles, finZone), km = v => (v / 1000).toFixed(v < 9500 ? 1 : 0).replace(".", ","), avant = z0 ? new Set(partsDe(z0)) : new Set(), lignes = []; let total = 0, images = 0, enleve = 0, hiver = 0, decors = 0;
  for (const id of possibles) {
    const cles = tout[id] || [], manque = cles.filter(c => !clesHorsLigne.has(c)).length, ko = manque * poidsPart(id), oui = partsChoisies.has(id), l = el("label"), c = el("input"), nom = el("span", nomPart(id)); if (INFOS[id]) nom.append(boutonInfo(id)); c.type = "checkbox"; c.checked = oui; c.onchange = () => { c.checked ? partsChoisies.add(id) : partsChoisies.delete(id); accorderParts(id, c.checked); estimerZone(); };
    const pese = z0?.poids?.[id] / 1000 || cles.length * poidsPart(id); if (oui) { total += ko; images += manque; if (id === "photohiver") hiver = manque; if (id === "decor3d") decors = manque; } else if (avant.has(id)) enleve += pese; jauger(id, cles);
    if (id === "decor3d" && manque) nom.append(el("small", "Reçoit jusqu'à " + poids(manque * RECU_PAR_CASE) + ", garde " + poids(ko))); const partiel = id !== "decor3d" && manque && manque < cles.length * .97; if (!oui && avant.has(id)) nom.append(el("small", "Sera effacée du téléphone")); else if (partiel) nom.append(el("small", "Déjà là à " + Math.floor(100 * (1 - manque / cles.length)) + " %, je prends le reste"));
    l.append(c, nom, el("em", !manque ? !oui && avant.has(id) ? "- " + poids(pese) : "Déjà là" : poids(ko), !manque && !(!oui && avant.has(id)) ? "la" : "")); lignes.push(l);
  }
  { const l = el("label", null, "fin"), s = el("span", "Finesse"), c = el("select"); s.append(boutonInfo("finesse")); for (const [v, t] of [[16, "Fine"], [15, "Légère, 3 fois moins lourde"]]) { const o = el("option", t); o.value = v; c.append(o); } c.value = finZone; c.onchange = () => { finZone = +c.value; estimerZone(); }; l.append(s, c); lignes.push(l); }
  const y = $("listeZone").scrollTop; $("listeZone").replaceChildren(...lignes); listerConfigs(); $("listeZone").scrollTop = y; $("texteZone").replaceChildren(z0 ? "Modifier « " + z0.nom + " »" : "", el("small", km(carte.distance(b.getNorthWest(), b.getNorthEast())) + " km sur " + km(carte.distance(b.getNorthWest(), b.getSouthWest())) + " km. Coche ce que tu veux garder."));
  const parts = possibles.filter(id => partsChoisies.has(id)), change = z0 && (z0.fin || ZOOM_ZONE_MAXI) > finZone; if (enleve === 0 && change) enleve = -1;
  const secondes = (images - hiver - decors) / IMAGES_PAR_SECONDE + hiver * .8 + decors * SECONDES_PAR_CASE, ouvert = parts.some(id => id !== "sommets"); $("totalZone").append(el("span", total ? "À télécharger" : enleve ? "À libérer" : "Rien à télécharger"), el("span", total ? "environ " + poids(total) : enleve > 0 ? "environ " + poids(enleve) : ""));
  if (images > 400) $("totalZone").firstChild.append(el("small", ", " + (secondes < 90 ? "une minute environ" : "environ " + Math.round(secondes / 60) + " min")));
  $("bZoneOui").textContent = z0 && !total ? "Appliquer" : "Télécharger"; const alerte = (t, info, bouton) => { const a = $("alerteZone"); a.classList.toggle("info", !!info); a.replaceChildren(...t); if (bouton) { const q = el("button", bouton[0]); q.onclick = bouton[1]; a.append(q); } a.hidden = false; };
  const dans = !z0 && zones.find(z => bornesDe(z).pad(.03).contains(b) && (!z.forme || dedansForme(z.forme, forme || [b.getNorthWest(), b.getNorthEast(), b.getSouthEast(), b.getSouthWest()].map(p => [p.lat, p.lng]))));
  if (images > MAX_IMAGES_TOTAL) return alerte([el("b", "Trop d'images d'un coup. "), "Choisis la finesse légère, enlève une carte, ou prends plus petit."]);
  if (!ouvert) return alerte([z0 ? "Il ne resterait rien : supprime plutôt la zone dans les réglages." : "Coche au moins une carte ou le relief."]);
  if (!total && !z0) return alerte([el("b", "Tout est déjà sur ton téléphone. "), dans ? "C'est dans « " + dans.nom + " »." : "Rien à télécharger ici."], true);
  zonePrete = { b, forme, parts, fin: finZone, total, contenu: Object.fromEntries(parts.map(id => [id, tout[id]])) }; $("bZoneOui").disabled = !!z0 && !total && !enleve && !change;
  if (dans) alerte(["Tu as déjà cette zone dans « " + dans.nom + " ». Je ne prends que ce qui manque."], true, ["Compléter « " + dans.nom + " »", () => modifierZone(dans, parts)]);
  placeLibre().then(libre => {                                       // trop lourd, ou plus assez de place ?
    if (n !== numeroEstimation || !zonePrete || !total) return; const gros = parts.filter(id => id !== "relief" && id !== "sommets").map(id => [id, tout[id].filter(c => !clesHorsLigne.has(c)).length * poidsPart(id)]).sort((a, b) => b[1] - a[1])[0], aide = gros && parts.length > 1 && gros[1] > total * .25 ? " Sans « " + nomPart(gros[0]) + " », elle tombe à " + poids(total - gros[1]) + "." : finZone === ZOOM_ZONE_MAXI ? " La finesse légère la réduit d'environ 3 fois." : "", enlever = gros && parts.length > 1 && gros[1] > total * .25 ? ["Enlever « " + nomPart(gros[0]) + " »", () => { partsChoisies.delete(gros[0]); estimerZone(); }] : finZone === ZOOM_ZONE_MAXI ? ["Passer en finesse légère", () => { finZone = 15; estimerZone(); }] : null;
    if (libre) $("totalZone").after($("alerteZone")); const reste = libre && libre.ko - total;
    if (libre && reste < 60000) { zonePrete = null; $("bZoneOui").disabled = true; return alerte([el("b", "Pas assez de place. "), "Il reste " + poids(libre.ko) + (libre.vraie ? " sur le téléphone." : " pour l'appli.") + aide], false, enlever); }
    if (total > ZONE_LOURDE || libre && reste < 500000) alerte([el("b", "Cette zone est lourde : " + poids(total) + ". "), (libre && reste < 2e6 ? "Il te resterait " + poids(reste) + " de libre." : "") + aide], false, enlever);
  });
}
const dedansForme = (forme, pts) => pts.every(([la, lo]) => { let d = false; for (let i = 0, j = forme.length - 1; i < forme.length; j = i++) { const [y1, x1] = forme[i], [y2, x2] = forme[j]; if (y1 > la !== y2 > la && lo < (x2 - x1) * (la - y1) / (y2 - y1) + x1) d = !d; } return d; });
function modifierZone(z, parts) {                                    // ajouter ou enlever des cartes à une zone déjà là
  if (telechargement) return dire("Attends la fin du téléchargement en cours."); if (!cadrage) basculerCadrage(true); zoneModifiee = z; document.body.classList.add("modifZone"); finZone = z.fin || ZOOM_ZONE_MAXI; partsChoisies = new Set([...partsDe(z), ...(parts || [])]); $("nomZone").value = z.nom; montrerContour(null); gesteZone(); carte.fitBounds(bornesDe(z), { paddingTopLeft: [20, 20], paddingBottomRight: [20, Math.min(innerHeight * .6, 430)], animate: false }); estimerZone();
}
carte.on("moveend", () => { if (choixZone === "ecran" && !zoneModifiee) estimerZone(); });
let dessinSorties = false;                                      // on entoure une zone pour chercher des sorties
function gesteZone() { const oui = dessinSorties || cadrage && !telechargement && choixZone === "dessin" && !formeZone; document.body.classList.toggle("contour", oui); if (!enDessin) oui ? carte.dragging.disable() : carte.dragging.enable(); }
function montrerContour(pts, fini) { contourZone ??= L.polygon([], { color: "#14202e", weight: 3, dashArray: "6 6", fillColor: "#0a3fd0", fillOpacity: .15, interactive: false }); pts ? contourZone.setLatLngs(pts).addTo(carte) : contourZone.remove(); }
function basculerCadrage(oui) {
  cadrage = oui; document.body.classList.toggle("cadrage", oui); $("barreZone").hidden = !oui && !telechargement; formeZone = null; zoneModifiee = null; partsChoisies = null; finZone = ZOOM_ZONE_MAXI; document.body.classList.remove("modifZone"); $("listeZone").replaceChildren(); montrerContour(null); gesteZone(); cadresZones.clearLayers();
  if (oui) { fermerFeuille(); for (const z of zones) (z.forme ? L.polygon(z.forme, traitDeja) : L.rectangle(bornesDe(z), traitDeja)).bindTooltip(z.nom, { permanent: true, direction: "center", className: "nomZone" }).addTo(cadresZones); $("nomZone").value = "Zone " + (Math.max(0, ...zones.map(z => z.id)) + 1); estimerZone(); if (choixZone === "ecran") estimerZone(); }
}
for (const b of $("choixZone").children) b.onclick = () => { choixZone = b.dataset.zone; formeZone = null; montrerContour(null); gesteZone(); estimerZone(); };       // retoucher « Dessiner » recommence le contour
$("bZone").onclick = () => { if (dessinSorties) annulerZoneSorties(); if (telechargement) return dire("Un téléchargement est déjà en cours."); if (enDessin) basculerDessin(false); basculerCadrage(true); };
$("bZoneNon").onclick = () => { if (telechargement) telechargement.stop = true; else basculerCadrage(false); };
// Contour dessiné au doigt. Un second doigt annule le trait et déplace la carte.
let traitZone = null; const doigtsZone = new Set();
boiteCarte.addEventListener("pointerdown", e => {
  if (!document.body.classList.contains("contour") || e.button || e.target.closest(".leaflet-control")) return; doigtsZone.add(e.pointerId); clearTimeout(appuiLong);
  if (doigtsZone.size > 1) { traitZone = null; montrerContour(null); return; } traitZone = [positionDoigt(e)];
});
addEventListener("pointermove", e => { if (!traitZone || !doigtsZone.has(e.pointerId)) return; const p = positionDoigt(e); if (p.distanceTo(traitZone[traitZone.length - 1]) < 4) return; traitZone.push(p); montrerContour(traitZone.map(q => carte.containerPointToLatLng(q))); });
for (const fin of ["pointerup", "pointercancel"]) addEventListener(fin, e => {
  if (!doigtsZone.delete(e.pointerId) || !traitZone) return; const pts = L.LineUtil.simplify(traitZone, 3), b = L.bounds(pts); traitZone = null;
  if (fin === "pointercancel" || pts.length < 3 || Math.min(b.getSize().x, b.getSize().y) < 15) return montrerContour(null);      // simple toucher : on ignore
  const contour = pts.map(q => { const l = carte.containerPointToLatLng(q); return [+l.lat.toFixed(5), +l.lng.toFixed(5)]; }); if (dessinSorties) return zoneSortiesFaite(contour); formeZone = contour; montrerContour(formeZone); gesteZone(); estimerZone();
});

async function chercherLignesZone(res, [o, s, e, n], fond = 0) {     // si la réponse est incomplète, on coupe la zone en quatre
  const rep = await RESEAUX[res].charger([o, s, e, n]); if (rep.complet || fond >= 3) return rep.lignes;
  const x = (o + e) / 2, y = (s + n) / 2, l = []; for (const q of [[o, s, x, y], [x, s, e, y], [o, y, x, n], [x, y, e, n]]) l.push(...await chercherLignesZone(res, q, fond + 1)); return l;
}
const IMAGE_VIDE = new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), c => c.charCodeAt(0))], { type: "image/png" });
/* Appli mise de côté ou écran éteint : la coquille Android garde la page éveillée, avec une notification. Ailleurs (iPhone, PC, appli Android plus ancienne), on garde au moins l'écran allumé. */
let verrouEcran = null, avisZone = 0;
async function resterEveille(texte) {
  if (window.Android?.telecharger) { const m = Date.now(); if (texte && m - avisZone < 2000) return; avisZone = texte ? m : 0; try { Android.telecharger(texte); } catch { /* tant pis */ } return; }
  if (!texte) { verrouEcran?.release?.().catch(() => {}); verrouEcran = null; } else if (!verrouEcran && !document.hidden) { verrouEcran = {}; try { const v = await navigator.wakeLock.request("screen"); v.addEventListener("release", () => { verrouEcran = null; }); if (telechargement) verrouEcran = v; else v.release(); } catch { verrouEcran = null; } }
}
async function telechargerZone(zone, contenu) { zone.enCours = true; resterEveille(zone.nom + " : je commence"); try { await telechargerContenu(zone, contenu); } finally { resterEveille(""); delete zone.enCours; garderZones(); } }
// Appli fermée au milieu d'un téléchargement : il reprend tout seul à la réouverture
setTimeout(() => zonesPretes.then(() => { const z = zones.find(z => z.enCours && (!z.complete || z.maj && !z.maj.prete)); if (!z || telechargement) return; if (!navigator.onLine) return; if (cadrage || enDessin || $("panneau").classList.contains("ouvert")) return dire("« " + z.nom + " » n'est pas finie : touche « Reprendre » dans ⚙ Réglages."); dire("Je reprends le téléchargement de « " + z.nom + " »."); reprendreZone(z); }), 5000);
async function telechargerContenu(zone, contenu) {                      // contenu : { part: clés }. Ce qui est déjà dans la réserve n'est pas redemandé
  const t = telechargement = { stop: false }, b = bornesDe(zone), suivi = suivreMaj(zone), manque = id => (contenu[id] || []).filter(c => !suivi.deja(c)), aFaire = Object.fromEntries(Object.keys(contenu).map(id => [id, manque(id)])), prevu = Object.entries(aFaire).reduce((s, [id, l]) => s + l.length * poidsPart(id), 0);
  basculerCadrage(false); $("barreZone").hidden = false; document.body.classList.add("telecharge"); $("avanceZone").value = 0; $("bZoneNon").textContent = "Arrêter"; listerZones();     // petite barre : la carte reste utilisable
  navigator.storage?.persist?.().catch(() => {});                  // demande au téléphone de ne pas effacer la réserve
  const images = Object.entries(aFaire).filter(([id]) => !["relief", "sommets", "photohiver", "decor3d"].includes(id)).flatMap(([id, l]) => l.map(u => [id, u])), reliefs = (aFaire.relief || []).map(c => c.split("/").slice(1).map(Number)), hiver = aFaire.photohiver || [], recents = hiver.length ? hiverRecent() : null, hiverNeuf = hiver.length > 0 && contenu.photohiver.every(c => !clesHorsLigne.has(c) || recents.has(c));
  const total = Object.entries(aFaire).reduce((s, [id, l]) => s + l.length * (id === "photohiver" ? 12 : id === "decor3d" ? 6 : 1), 0) + 4; let faits = 0, rates = 0, plein = false, recu = 0, etape = "", vu = 0;
  const ecrireEtat = force => { const m = performance.now(); if (!force && m - vu < 250) return; vu = m; $("avanceZone").value = Math.min(1, faits / total); $("texteZone").replaceChildren(zone.nom + " : " + (recu ? poids(recu / 1000).replace(/ (Ko|Mo|Go)$/, (q, u) => prevu > recu / 1000 && poids(prevu).endsWith(u) ? "" : q) + " sur environ " + poids(Math.max(prevu, recu / 1000)) : "je commence…"), el("small", etape ? "En ce moment : " + etape : "")); resterEveille(zone.nom + " : " + Math.floor(100 * Math.min(1, faits / total)) + " %" + (etape ? ", " + etape : "")); }, avancer = (nom, n = 1) => { faits += n; if (nom) etape = nom; ecrireEtat(); }; ecrireEtat(true);
  // Écriture par paquets de 40 : bien plus rapide que une par une
  let paquet = []; const vider = async () => { const p = paquet; paquet = []; if (!p.length) return; try { await reserve.ecrirePlusieurs("images", p.map(([c, v]) => [c, v])); for (const [c, , n] of p) { suivi.noter(c); recu += n; } } catch { plein = true; t.stop = true; } };
  const ranger = async (cle, v, taille) => { paquet.push([suivi.ou(cle), v, taille]); if (paquet.length >= 40) await vider(); };
  let prochaine = 0; const cadence = () => { const m = performance.now(); prochaine = Math.max(prochaine + 1000 / IMAGES_PAR_SECONDE, m); return prochaine > m + 4 ? pause(prochaine - m) : null; };
  zones = [zone, ...zones.filter(z => z !== zone)]; await garderZones();   // notée tout de suite : on peut reprendre si l'appli se ferme
  const equipe = (liste, nombre, faire) => { let k = 0; return Promise.all(Array.from({ length: nombre }, async () => { while (k < liste.length && !t.stop) await faire(liste[k++]); })); };
  const carreRelief = async ([z, x, y]) => {
    const cle = cleRelief(z, x, y); if (suivi.deja(cle)) return; const lidar = z >= ZOOM_LIDAR_MINI ? await altitudesIGN(RELIEF_LIDAR, z, x, y, 4) : null; let a = lidar;
    for (const f of [() => altitudesIGN(RELIEF_IGN, z, x, y, 4), () => altitudesMonde(z, x, y)]) { if (a && a.every(altitudeOk)) break; const c = await f().catch(() => null); if (!a) a = c; else if (c) a = a.map((v, i) => altitudeOk(v) ? v : c[i]); }
    if (!a) throw new Error("relief"); await ranger(cle, Int16Array.from(a, (v, i) => Math.round(((altitudeOk(v) ? v : 0) - 3000) * 4) * 2 + (lidar && altitudeOk(lidar[i]) ? 1 : 0)).buffer, 131072);     // altitudes à 25 cm près, dernier chiffre : 1 = LiDAR HD
  };
  const blocs = new Map(); for (const c of reliefs) { const k = [c[0], c[1] >> 2, c[2] >> 2].join("/"); if (!blocs.has(k)) blocs.set(k, []); blocs.get(k).push(c); }
  await Promise.all([                                                     // les cartes et le relief descendent en même temps
    equipe(images, IMAGES_A_LA_FOIS, async ([id, url]) => { try { if (!suivi.deja(url)) { const connue = !suivi.refait(url) && imagesEnMemoire.get(url); let v; if (connue) v = connue.blob; else { await cadence(); v = await (suivi.refait(url) ? demanderFraiche : demanderImage)(url); } await ranger(url, v, v.size); } } catch (x) { if (/^4(00|04)$/.test(x?.message) && !COUCHES[id].fond) suivi.refait(url) || await ranger(url, IMAGE_VIDE, IMAGE_VIDE.size); else rates++; } avancer(nomPart(id).toLowerCase()); }),
    equipe([...blocs.values()], 4, bloc => Promise.all(bloc.map(async c => { try { await carreRelief(c); } catch { rates++; } avancer(images.length ? "" : "relief"); }))),
  ]);
  await vider();
  if (hiver.length && !t.stop) {                                     // carte d'hiver : chaque carré est dessiné ici, comme à l'écran, puis rangé
    etape = "carte d'hiver, je cherche la neige"; ecrireEtat(true); const c = cartes.photohiver.couche; c.preparer(); await c.verifier(null, b).catch(() => {}); let n = 0;
    await equipe([...hiver].reverse(), 3, async cle => { const q = cle.split("/").slice(1).map(Number); try { const k = await carreHiver(c.image.options, ...q, undefined, suivi.refait(cle)), v = await octetsHiver(k); if (!v || suivi.refait(cle) && k.complet === false) throw new Error("image"); await ranger(cle, v, v.size); } catch { rates++; } avancer("carte d'hiver, " + ++n + " sur " + hiver.length, 12); }); await vider();
  }
  if (aFaire.decor3d?.length && !t.stop) { etape = "décor 3D"; ecrireEtat(true); let n = 0; await telechargerDecor(zone, aFaire.decor3d, suivi, () => t.stop, ranger, vider, ok => { if (!ok) rates++; avancer("décor 3D, " + ++n + " sur " + aFaire.decor3d.length, 6); }).catch(() => { rates++; }); await vider(); }
  if (!t.stop && (!zone.maj || zone.maj.lignes || contenu.sommets)) {
    etape = "itinéraires et refuges"; ecrireEtat(true); const lignes = await reserve.lire("fichiers", "lignes" + zone.id).catch(() => null) || {}; for (const res of ["ski", "chemins", ...(RESEAUX.osm.actif || active("cosm") ? ["osm"] : [])]) { try { lignes[res] = await chercherLignesZone(res, zone.bornes); } catch { rates++; } avancer("itinéraires et refuges"); }
    try { const rep = await fetch("https://www.refuges.info/api/bbox?bbox=" + zone.bornes.map(v => v.toFixed(3)).join(",") + "&type_points=" + Object.keys(TYPES_REFUGE).join(",") + "&nb_points=all&format=geojson&detail=simple&format_texte=texte"); if (!rep.ok) throw 0; zone.refuges = (await rep.json()).features || []; zone.refuges.forEach(ajouterRefuge); } catch { rates++; }
    await reserve.ecrire("fichiers", "lignes" + zone.id, lignes).catch(() => { rates++; });
    if (rAlpin.coche.checked) await alpinDeZone(b).catch(() => { rates++; });
    if (contenu.sommets) { etape = "sommets autour"; ecrireEtat(true); rates += await completerAutour(zone, () => t.stop, n => { recu += n; avancer(); }).catch(() => 1); }
  }
  const mot = await conclureZone(zone, Object.keys(aFaire).filter(id => aFaire[id].length), { stop: t.stop, rates, plein, hiverNeuf }); zone.octetsLignes = 0; lignesInjectees.delete(zone.id); await peserZone(zone); await garderZones(); telechargement = null; document.body.classList.remove("telecharge"); $("barreZone").hidden = !cadrage; $("bZoneNon").textContent = "Annuler"; listerZones();
  dire(mot ? mot : plein ? "Plus de place sur le téléphone : zone incomplète." : t.stop ? "Téléchargement arrêté. Tu peux le reprendre plus tard." : rates ? rates + " éléments manquent : touche « Reprendre » dans ⚙ Réglages." : zone.nom + " est disponible hors ligne.");
}
// Autour d'une zone : relief léger à 40 km à la ronde et noms de sommets, pour que « Viser » montre aussi l'horizon sans réseau. Environ 8 Mo.
function imagesAutour(z) { const c = bornesDe(z).getCenter(), l = []; for (const [zoom, r] of [[11, 3], [12, 3]]) { const p = carte.project(c, zoom).divideBy(256).floor(); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) l.push(L.Util.template(RELIEF_MONDE, { z: zoom, x: p.x + i, y: p.y + j })); } return l; }
async function completerAutour(z, stop = () => false, recu = () => {}) {
  let rates = 0; const l = imagesAutour(z).filter(u => !clesHorsLigne.has(u)); for (let k = 0; k < l.length && !stop(); k += 8) { const p = []; await Promise.all(l.slice(k, k + 8).map(async u => { try { const rep = await fetch(u); if (!rep.ok) throw 0; p.push([u, await rep.blob()]); } catch { rates++; } })); if (p.length) { await reserve.ecrirePlusieurs("images", p); for (const [u, v] of p) { clesHorsLigne.add(u); recu(v.size); } } }
  const c = bornesDe(z).getCenter(), q = casesAutour(c.lat, c.lng, 40, 80); for (let k = 0; k < q.length && !stop(); k += 6) for (const x of await Promise.allSettled(q.slice(k, k + 6).map(([i, j]) => chargerCaseNoms(i, j)))) if (x.status === "rejected") rates++;
  { const b = bornesDe(z), l = []; for (let i = Math.floor(b.getWest() / PAS_NOMS); i <= Math.floor(b.getEast() / PAS_NOMS); i++) for (let j = Math.floor(b.getSouth() / PAS_NOMS); j <= Math.floor(b.getNorth() / PAS_NOMS); j++) l.push([i, j]); for (let k = 0; k < Math.min(60, l.length) && !stop(); k += 6) await Promise.allSettled(l.slice(k, k + 6).map(([i, j]) => chargerCaseLieux(i, j))); }      // villages et cols de la zone, pour la 3D
  const noms = listeNoms().filter(p => p.i <= 4 && !p.z && carte.distance(c, [p.lat, p.lon]) < 40000).sort((a, b) => a.i - b.i); for (let k = 0; k < Math.min(300, noms.length) && !stop(); k += 60) await altitudesNoms(noms.slice(k, k + 60), () => {});
  if (!rates && !stop()) { z.autour = 1; await garderZones(); } return rates;
}
// Zones téléchargées avant cette nouveauté : complétées toutes seules au démarrage, s'il y a du réseau
setTimeout(async () => { if (!navigator.onLine || navigator.connection?.saveData || telechargement) return; for (const z of zones) if (!z.autour && z.complete && (!z.parts || z.parts.includes("sommets"))) await completerAutour(z, () => !!telechargement || !navigator.onLine).catch(() => {}); }, 15000);
const garderZones = () => reserve.ecrire("fichiers", "zones", zones).catch(() => {});
async function effacerInutiles(cles) { const utiles = new Set(zones.flatMap(clesDe)), l = cles.filter(c => clesHorsLigne.has(c) && !utiles.has(c)); l.forEach(c => clesHorsLigne.delete(c)); for (let k = 0; k < l.length; k += 1000) await reserve.effacer("images", l.slice(k, k + 1000)).catch(() => {}); return l.length; }      // garde les images utilisées par une autre zone
const poserParts = (z, parts, fin, contenu) => { z.parts = parts; z.fin = fin; z.couches = parts.filter(id => COUCHES[id]); z.cles = parts.filter(id => id !== "sommets").flatMap(id => contenu[id]); if (!parts.includes("sommets")) delete z.autour; };
$("bZoneOui").onclick = async () => {
  if (!zonePrete) return; const { b, forme, parts, fin, contenu, total } = zonePrete, nom = $("nomZone").value.trim() || "Zone", z0 = zoneModifiee; zonePrete = null; $("bZoneOui").disabled = true;
  if (z0) { if (z0.maj) await oublierMaj(z0); const avant = clesDe(z0); z0.nom = nom; poserParts(z0, parts, fin, contenu); await effacerInutiles(avant); if (total) { z0.complete = false; return telechargerZone(z0, contenu); } await peserZone(z0); await garderZones(); basculerCadrage(false); ouvrirReglages(); return dire("« " + nom + " » prend maintenant " + poids(z0.octets / 1000) + "."); }
  const z = { id: Math.max(0, ...zones.map(z => z.id)) + 1, nom, date: Date.now(), bornes: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(v => +v.toFixed(5)), forme, octets: 0, complete: false }; poserParts(z, parts, fin, contenu); telechargerZone(z, contenu);
};
const ouvrirReglages = () => MOBILE.matches ? ouvrirFeuille("pReglages") : (montrer("pReglages"), listerZones());
function reprendreZone(z) {                                         // ne redemande que ce qui manque
  if (telechargement) return; if (z.maj?.prete) return finirBascule(z).then(oui => dire(oui ? "« " + z.nom + " » est à jour." : "Toujours pas assez de place.")); fermerFeuille(); telechargerZone(z, contenuReprise(z));
}
async function supprimerZone(z) {
  if (z.maj) await oublierMaj(z); const cles = clesDe(z); zones = zones.filter(y => y !== z); await effacerInutiles([...cles, ...imagesAutour(z)]);
  await reserve.effacer("fichiers", ["lignes" + z.id]).catch(() => {}); await garderZones(); listerZones(); dire("« " + z.nom + " » supprimée.");
}
/* Place utilisée : les zones, et les images déjà vues que l'appli garde pour aller plus vite */
const estCache = c => typeof c === "string" && (/^(hiver\d|masque)/.test(c));
async function montrerPlace() {
  const d = $("place"), e = await navigator.storage?.estimate?.().catch(() => null), libre = await placeLibre(), total = new Map(); for (const z of zones) for (const p in z.poids || {}) total.set(p, (total.get(p) || 0) + z.poids[p]); const zo = zones.reduce((s, z) => s + (z.octets || 0), 0) / 1000, tout = Math.max(e?.usage / 1000 || 0, zo), autre = Math.max(0, tout - zo);
  const barre = el("div", null, "part"), leg = el("div", null, "leg"), echelle = Math.max(tout, 1) * 1.02; for (const [n, v, c] of [["Zones", zo, "var(--trace)"], ["Images déjà vues et traces", autre, "var(--placeVues,#7b9be8)"]]) { const i = el("i"), k = el("i"), s = el("span"); i.style.cssText = "width:" + 100 * v / echelle + "%;background:" + c; k.style.background = c; s.append(k, n + ", " + poids(v)); barre.append(i); leg.append(s); }
  const t = el("div"); t.append(el("b", poids(tout), "gros"), " pour l'appli" + (libre?.vraie ? ", " + poids(libre.ko) + " libres sur le téléphone" : "")); const v = el("button", "Vider les images déjà vues"), note = el("p", "Vider n'efface ni tes zones, ni tes traces. Les cartes déjà vues se rechargeront avec du réseau.", "note"); v.onclick = async () => { v.disabled = true; v.textContent = "Je vide…"; await viderVues(); dire("Images déjà vues effacées."); montrerPlace(); };
  d.replaceChildren(t, barre, leg, v, note);
}
async function viderVues() {
  const f = (await reserve.cles("fichiers").catch(() => [])).filter(estCache), vus = [...reliefsVus]; for (let k = 0; k < f.length; k += 1000) await reserve.effacer("fichiers", f.slice(k, k + 1000)).catch(() => {}); await reserve.effacer("fichiers", ["hiver-ordre", "masques-ordre"]).catch(() => {}); ordreHiver = Promise.resolve([]); ordreMasques = Promise.resolve([]); await reserve.effacer("images", vus).catch(() => {}); reliefsVus.clear();
  const orphelines = [...clesHorsLigne]; await effacerInutiles(orphelines); await gardeDecor.vider().catch(() => {}); try { window.Android?.viderCache?.(); } catch { /* appli plus ancienne */ }
}
const traitDeja = { color: "#1b7a3d", weight: 2.5, fillColor: "#1b7a3d", fillOpacity: .12, interactive: false };      // zones déjà téléchargées, pendant qu'on en choisit une
const traitCadre = { color: "#14202e", weight: 2, dashArray: "6 6", fill: false, interactive: false };
function listerZones() {
  rafraichirZones();
  cadresZones.clearLayers(); if (!$("pReglages").hidden) for (const z of zones) (z.forme ? L.polygon(z.forme, traitCadre) : L.rectangle(bornesDe(z), traitCadre)).addTo(cadresZones);
  $("zones").replaceChildren(...zones.map(z => {
    const li = el("li"), tete = el("div", null, "tete"), rang = el("div", null, "rang"), v = el("button", "Voir"), m = el("button", "Modifier"), x = el("button", "Supprimer"); let sur = false; const encours = telechargement && z === zones[0] && !z.complete;
    const detail = z.poids ? Object.entries(z.poids).filter(([, n]) => n > 1000).sort((a, b) => b[1] - a[1]).map(([p, n]) => nomPart(p) + " " + poids(n / 1000)).join(", ") : z.couches.map(nomPart).join(", "), texte = detail;
    tete.append(el("span", z.nom), el("span", encours ? "en cours" : poids((z.octets || 0) / 1000))); li.append(tete, el("small", (texte ? texte + "." : "") + (z.fin === 15 ? " Finesse légère." : "") + ""), boutonEtat(z)); v.onclick = () => { fermerFeuille(); carte.fitBounds(bornesDe(z)); }; m.onclick = () => modifierZone(z);
    x.onclick = () => { if (sur) return supprimerZone(z); sur = true; x.textContent = "Confirmer"; setTimeout(() => { sur = false; x.textContent = "Supprimer"; }, 3000); };
    if (!encours) { if ((!z.complete || z.maj) && !telechargement) { const p = el("button", "Reprendre", "fort"); p.onclick = () => reprendreZone(z); rang.append(p); } rang.append(v, m, x); li.append(rang); } return li;
  }));
  if (!$("pReglages").hidden) { montrerPlace(); if (!telechargement) (async () => { let neuf = false; for (const z of zones) if (!z.poids) { await peserZone(z); neuf = true; } if (neuf) { await garderZones(); listerZones(); } })(); }      // zones d'une version précédente : pesées une fois
}
async function injecterLignes(vue) {                                // itinéraires et chemins des zones téléchargées
  await zonesPretes; let neuf = false;
  for (const z of zones) if (!lignesInjectees.has(z.id) && bornesDe(z).intersects(vue)) {
    const l = await reserve.lire("fichiers", "lignes" + z.id).catch(() => null); if (!l) continue; lignesInjectees.add(z.id); neuf = true;
    for (const res in l) if (RESEAUX[res]) { for (const x of l[res]) ajouterLigne(res, x); RESEAUX[res].zones.push(bornesDe(z)); RESEAUX[res].dessin.setLatLngs(RESEAUX[res].traces); }
  }
  if (neuf) { lignesDelicates.setLatLngs(tracesDelicates); raccorder(); repeindreSentiers(); }
}
poserInfos();
const zonesPretes = reservePrete.then(() => reserve.lire("fichiers", "zones")).then(z => { zones = z || []; zones.forEach(x => (x.refuges || []).forEach(ajouterRefuge)); listerZones(); carte.eachLayer(l => l instanceof CoucheRapide && clesHorsLigne.size && !navigator.onLine && l.redraw()); }).catch(() => {});

