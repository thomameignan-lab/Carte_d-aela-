/* ======================================================================
   12b. ZONES HORS LIGNE, LA SUITE : les voir sur la carte, la fiche d'une zone, la mise à jour sans tout reprendre, le décor 3D
   Une zone garde, en plus d'avant : « recu » (date de chaque part), « dessinHiver » (version du dessin d'hiver) et « maj » (mise à jour commencée).
   Les zones plus anciennes n'ont rien de tout cela : elles restent lisibles, et leur date de création sert pour tout.
   ====================================================================== */
NOMS_PARTS.decor3d = ["Décor 3D"]; NOMS_PARTS.lignes = ["Itinéraires et refuges"];
INFOS.decor3d = ["Décor 3D", "Les arbres, bâtiments, remontées, lignes électriques et lacs de la vue 3D, prêts sans réseau. Ils sont calculés à partir des mesures de l'IGN : le téléphone reçoit beaucoup, mais garde peu. À prendre en wifi."];
INFOS.fiche = ["Mettre à jour", "Déjà coché : ce qui manque ou ce qui a vieilli. Les cartes de fond changent rarement : coche-les seulement si tu veux les reprendre. L'ancienne version reste utilisable jusqu'à ce que la nouvelle soit complète."];
POIDS_DEPART.decor3d = 15;                                       // Ko gardés par case, mesuré sur Crolles, Chamrousse et Chamonix
const RECU_PAR_CASE = 400;                                       // Ko reçus par case de décor, au plus : les altitudes brutes servent au calcul, puis sont jetées
const SECONDES_PAR_CASE = .4;                                    // temps de calcul par case de décor, pour la durée annoncée
const JOUR = 86400000, DELAI_LIGNES = 30 * JOUR, DELAI_CABLES = 60 * JOUR;      // âge à partir duquel refuges et itinéraires, puis remontées et lignes électriques du décor, sont dits « vieillis »
const DESSIN_HIVER = RENDU_HIVER + " " + PERIODE_NEIGE.join(" ");               // change quand l'appli dessine autrement la carte d'hiver, ou avec une autre neige

/* ---------- 1. Où en est une zone ? ---------- */
const jourZone = t => { const d = new Date(t), p = v => String(v).padStart(2, "0"); return p(d.getDate()) + "/" + p(d.getMonth() + 1) + (d.getFullYear() === new Date().getFullYear() ? "" : "/" + d.getFullYear()); };
const datePart = (z, id) => z.recu?.[id] || z.date || 0;
// Clés de chaque part. Le décor suit la version actuelle de l'appli : après un changement de calcul, l'ancien décor ne sert plus et ses cases comptent comme absentes.
// Le tri est gardé tant que la liste ne change pas : une grande zone a plus de dix mille clés.
const trisZones = new WeakMap(); function clesParPart(z) {
  const parts = partsDe(z), signe = z.cles.length + parts.join(), vu = trisZones.get(z.cles); if (vu?.signe === signe) return { ...vu.t };
  const t = {}, prefixes = new Map(); for (const id of parts) t[id] = []; for (const c of z.cles) { const q = c.slice(0, 230).split("&TILEMATRIX=")[0].split("/", c.startsWith("http") ? 9 : 1).join("/"); if (!prefixes.has(q)) prefixes.set(q, partDe(c)); (t[prefixes.get(q)] ||= []).push(c); }
  if (t.decor3d) t.decor3d = casesDecor(bornesDe(z), z.forme); if (t.sommets) t.sommets = imagesAutour(z); trisZones.set(z.cles, { signe, t }); return { ...t };
}
// Carrés d'hiver déjà dessinés à la façon actuelle, toutes zones confondues : deux zones voisines partagent leurs carrés
const hiverRecent = () => new Set(zones.filter(z => z.dessinHiver === DESSIN_HIVER).flatMap(z => z.cles.filter(c => c.startsWith("hiver/"))));
// Pour chaque part : clés, ce qui manque, ce qui a vieilli, et la phrase à montrer
function bilanZone(z) {
  const l = [], recents = hiverRecent(), t = clesParPart(z);
  for (const id in t) {
    const cles = t[id], manque = cles.filter(c => !clesHorsLigne.has(c)), d = datePart(z, id), q = { id, cles, manque, vieux: [], date: d };
    if (id === "photohiver") q.vieux = cles.filter(c => clesHorsLigne.has(c) && !recents.has(c));
    if (id === "decor3d" && Date.now() - d > DELAI_CABLES) q.vieux = cles.filter(c => clesHorsLigne.has(c) && estCable(c)); l.push(q);
  }
  const d = datePart(z, "lignes"), rate = !z.complete && !z.maj && !l.some(q => q.manque.length); l.push({ id: "lignes", cles: [], manque: [], vieux: [], date: d, rate, perime: rate || Date.now() - d > DELAI_LIGNES }); return l;      // rate : tout le reste est là, c'est donc ce serveur qui n'a pas répondu
}
// L'état en quelques mots. genre : ok, vieux, manque, cours
function etatZone(z, bilan = bilanZone(z)) {
  if (telechargement && z.enCours) return { genre: "cours", texte: "En cours" };
  if (z.maj) return { genre: "manque", texte: "Mise à jour à finir" };
  const decor = bilan.find(q => q.id === "decor3d"), refait = decor?.manque.length && z.complete; if (!z.complete || bilan.some(q => q.manque.length && q !== decor)) return { genre: "manque", texte: "Incomplète" };
  const hiver = bilan.find(q => q.id === "photohiver"), lignes = bilan.find(q => q.id === "lignes");
  if (hiver?.vieux.length) return { genre: "vieux", texte: "Carte d'hiver du " + jourZone(hiver.date) };
  if (refait) return { genre: "vieux", texte: "Décor 3D à refaire" }; if (lignes.perime) return { genre: "vieux", texte: "Refuges du " + jourZone(lignes.date) }; if (decor?.vieux.length) return { genre: "vieux", texte: "Remontées 3D du " + jourZone(decor.date) };
  return { genre: "ok", texte: "À jour" };
}
const resumeZone = z => poids((z.octets || 0) / 1000) + ", " + jourZone(Math.max(z.date || 0, ...Object.values(z.recu || {}))), cartesDe = z => partsDe(z).map(nomPart).join(", ");

/* ---------- 2. Les zones sur la carte ----------
   Un trait fin et un nom, allumés depuis l'écran Hors ligne. Les contours ne prennent aucun toucher : c'est la carte qui cherche la zone sous le doigt, sans gêner les traces ni les repères. */
carte.createPane("zones").style.cssText += "z-index:379;pointer-events:none";
const zonesVues = L.layerGroup().addTo(carte), traitZones = L.svg({ pane: "zones", padding: .3 }); let zonesMontrees = reglages.zonesSurCarte === true;
function dessinerZones() {
  zonesVues.clearLayers(); if (!zonesMontrees) return;
  for (const z of zones) {
    const e = etatZone(z), o = { pane: "zones", renderer: traitZones, interactive: false, weight: 2, color: e.genre === "ok" ? "#1b7a3d" : e.genre === "cours" ? "#0a3fd0" : "#b35c00", fillOpacity: .05 }, f = z.forme ? L.polygon(z.forme, o) : L.rectangle(bornesDe(z), o), t = el("div");
    t.append(el("b", z.nom), el("span", e.texte + " · " + resumeZone(z)), el("small", cartesDe(z))); zonesVues.addLayer(f); f.bindTooltip(t, { permanent: true, direction: "center", className: "zoneVue", pane: "zones" });
  } ajusterNoms();
}
// De loin, le nom seul ; plus près, le poids, la date et les cartes. Rien si la zone est minuscule à l'écran.
function ajusterNoms() { zonesVues.eachLayer(f => { const b = f.getBounds(), l = carte.latLngToContainerPoint(b.getSouthEast()).x - carte.latLngToContainerPoint(b.getNorthWest()).x, t = f.getTooltip()?.getElement(); if (!t) return; t.hidden = l < 60; t.classList.toggle("court", l < 210); f.getTooltip().update(); }); }
carte.on("zoomend", ajusterNoms);
function montrerZones(oui) {
  zonesMontrees = oui; garderReglage("zonesSurCarte", oui); $("voirZones").checked = oui; dessinerZones(); if (!oui || !zones.length) return;
  fermerFeuille(); if (!zones.some(z => bornesDe(z).intersects(carte.getBounds()))) carte.fitBounds(zones.map(bornesDe).reduce((a, b) => a.extend(b), L.latLngBounds([])), { padding: [30, 30] });
}
const zoneSous = p => zones.filter(z => bornesDe(z).contains(p) && (!z.forme || dedansForme(z.forme, [[p.lat, p.lng]]))).sort((a, b) => a.cles.length - b.cles.length)[0];      // la plus petite, si plusieurs se recouvrent
carte.on("click", e => { if (!zonesMontrees || enDessin || cadrage || dessinSorties || surCarteSorties || meteoOuverte() || MOBILE.matches && $("panneau").classList.contains("ouvert")) return; const z = zoneSous(e.latlng); if (z) setTimeout(() => ouvrirZone(z)); });      // après les autres réponses au toucher, qui ferment les feuilles
{ const l = el("label", null, "choix"), c = el("input"); l.id = "ligneVoirZones"; c.type = "checkbox"; c.id = "voirZones"; c.checked = zonesMontrees; c.onchange = () => montrerZones(c.checked); l.append(c, "Voir mes zones sur la carte"); l.hidden = true; $("zones").before(l); }

/* ---------- 3. La fiche d'une zone ---------- */
TITRES.pZone = "Zone hors ligne"; PARENTS.pZone = "pReglages"; { const s = el("section", null, "page"); s.id = "pZone"; s.hidden = true; $("pReglages").after(s); }
let ficheZone = null, choixFiche = null;                         // zone montrée, et parts cochées
function ouvrirZone(z) { ficheZone = z; choixFiche = null; MOBILE.matches ? ouvrirFeuille("pZone") : montrer("pZone"); remplirFiche(); $("pZone").scrollTop = 0; if (!z.octetsLignes) peserLignes(z).then(() => { if (ficheZone === z) remplirFiche(); }); }
async function peserLignes(z) { const l = await reserve.lire("fichiers", "lignes" + z.id).catch(() => null); z.octetsLignes = JSON.stringify([l, z.refuges || []]).length; }
// Ce qu'on redemande si l'on coche une part : ce qui manque et ce qui a vieilli ; si rien ne manque et que rien n'a vieilli, tout
const aReprendre = q => q.vieux.length || q.manque.length ? { refaire: q.vieux, manque: q.manque } : { refaire: q.id === "sommets" ? [] : q.cles, manque: [] };
function poidsReprise(z, q) { if (q.id === "lignes") return (z.octetsLignes || 0) / 1000; const r = aReprendre(q), n = q.cles.length - q.manque.length, un = z.poids?.[q.id] && n > 0 ? z.poids[q.id] / 1000 / n : poidsPart(q.id); return (r.refaire.length + r.manque.length) * un; }
const recuReprise = q => { const r = aReprendre(q); return (r.refaire.length + r.manque.length) * RECU_PAR_CASE; };
function remplirFiche() {
  const z = ficheZone, p = $("pZone"); if (!z || p.hidden) return; if (!zones.includes(z)) { ficheZone = null; return ouvrirReglages(); }
  const bilan = bilanZone(z), e = etatZone(z, bilan), b = bornesDe(z), km = v => (v / 1000).toFixed(v < 9500 ? 1 : 0).replace(".", ","), utile = q => !!(q.manque.length || q.vieux.length || q.perime), stable = q => !["lignes", "photohiver", "decor3d"].includes(q.id), y = p.scrollTop;
  choixFiche ??= new Set(z.maj ? [] : bilan.filter(utile).map(q => q.id));
  const tete = el("div", null, "teteZone"), retour = el("button", "‹ Hors ligne", "retourZone"); retour.onclick = ouvrirReglages; tete.append(el("b", z.nom), el("span", e.texte, "etatZone " + e.genre), el("small", km(carte.distance(b.getNorthWest(), b.getNorthEast())) + " km sur " + km(carte.distance(b.getNorthWest(), b.getSouthWest())) + " km, " + poids((z.octets || 0) / 1000) + ", créée le " + jourZone(z.date) + "."));
  const corps = []; let total = 0, recu = 0;
  if (e.genre === "cours") corps.push(el("p", "Le téléchargement avance en bas de la carte.", "note"));
  else if (z.maj) corps.push(el("p", "Une mise à jour a été commencée. L'ancienne version reste utilisable. « Reprendre » continue où elle s'est arrêtée.", "note"));
  else for (const [titre, l] of [["Ce qui change", bilan.filter(q => !stable(q))], ["Ce qui ne change presque pas", bilan.filter(stable)]]) {
    if (!l.length) continue; const h = el("h2", titre), d = el("div", null, "partsZone"); if (l[0].id !== "lignes" && !corps.length || !stable(l[0])) h.append(boutonInfo("fiche"));
    for (const q of l.sort((a, b) => utile(b) - utile(a))) {
      const g = el("label"), c = el("input"), n = el("span", nomPart(q.id)), ko = poidsReprise(z, q), oui = choixFiche.has(q.id), rien = q.id === "sommets" && !q.manque.length; if (INFOS[q.id]) n.append(boutonInfo(q.id));
      const part = q.cles.length ? Math.ceil(100 * q.manque.length / q.cles.length) : 0; n.append(el("small", q.manque.length ? q.id === "decor3d" && z.complete ? "À refaire : le calcul a changé" : part >= 100 ? "Pas encore reçu" : "Il en manque " + part + " %" : q.id === "photohiver" && q.vieux.length ? "Du " + jourZone(q.date) + ". Le dessin a " + (z.dessinHiver ? "" : "peut-être ") + "changé depuis" : q.rate ? "N'ont pas fini d'arriver" : q.vieux.length ? "Remontées et lignes du " + jourZone(q.date) : "Du " + jourZone(q.date)));
      c.type = "checkbox"; c.checked = oui; c.disabled = rien; c.onchange = () => { c.checked ? choixFiche.add(q.id) : choixFiche.delete(q.id); remplirFiche(); }; if (oui) { total += ko; if (q.id === "decor3d") recu = recuReprise(q); }
      g.append(c, n, el("em", rien ? "" : ko ? poids(ko) : "")); d.append(g);
    } corps.push(h, d);
  }
  const pied = el("div", null, "piedZone");
  if (e.genre !== "cours") {
    const go = el("button", z.maj || !z.complete ? "Reprendre" : "Mettre à jour", "fort"); go.id = "bMajZone"; if (z.maj) go.onclick = () => reprendreZone(z); else { go.disabled = !choixFiche.size; go.onclick = () => lancerMaj(z, choixFiche, total); }
    if (!z.maj) pied.append(el("div", choixFiche.size ? "Environ " + poids(total) + " à garder." + (recu ? " Le décor reçoit jusqu'à " + poids(recu) + " pour ses calculs." : "") + (choixFiche.has("photohiver") ? " La carte d'hiver reçoit plus que son poids pour se dessiner." : "") : e.genre === "ok" ? "Rien à reprendre." : "Coche ce que tu veux reprendre.")); pied.append(go);
    if (z.maj) { const a = el("button", "Annuler la mise à jour"); a.onclick = async () => { await oublierMaj(z); choixFiche = null; listerZones(); dire("Mise à jour annulée. Ta zone n'a pas changé."); }; pied.append(a); }
  }
  const rang = el("div", null, "rang"), v = el("button", "Voir"), m = el("button", "Modifier"), k = el("button", zonesMontrees ? "Cacher les zones" : "Montrer les zones"); v.onclick = () => { fermerFeuille(); carte.fitBounds(b); }; m.onclick = () => modifierZone(z); k.onclick = () => { montrerZones(!zonesMontrees); remplirFiche(); }; m.disabled = !!telechargement; rang.append(v, m, k);
  p.replaceChildren(retour, tete, ...corps, pied, rang); p.scrollTop = y;
}
// Appelé chaque fois que la liste des zones est refaite
// À l'ouverture de l'appli, l'état et les contours attendent que la carte soit affichée : les calculer ne doit rien ralentir.
let minuterieZones; const auCalme = f => performance.now() < 5000 && $("pReglages").hidden ? setTimeout(f, 1500) : f();
function rafraichirZones() { $("ligneVoirZones").hidden = !zones.length; clearTimeout(minuterieZones); minuterieZones = auCalme(dessinerZones); remplirFiche(); }
function boutonEtat(z) { const b = el("button", "…", "etatZone"); b.onclick = () => ouvrirZone(z); auCalme(() => { const e = etatZone(z); b.textContent = e.texte; b.className = "etatZone " + e.genre; b.setAttribute("aria-label", z.nom + ", " + e.texte + ". Ouvrir la fiche"); }); return b; }

/* ---------- 4. Mettre à jour ----------
   Ce qui manque est rangé directement. Ce qui est refait attend à part, sous « neuf/numéro de zone/… » : la carte continue d'utiliser l'ancien.
   Quand tout est là, « bascule » note que la nouvelle version est prête, puis la met en place par paquets. Appli fermée au milieu : elle finit à la réouverture, avec ou sans réseau. */
const clesNeuves = new Set(), debutNeuf = z => "neuf/" + z.id + "/";
const attenteLue = reservePrete.then(() => { for (const c of clesHorsLigne) if (String(c).startsWith("neuf/")) { clesNeuves.add(c); clesHorsLigne.delete(c); } });      // à part : « Vider » et le reste de l'appli ne les voient pas
function lancerMaj(z, choix, ko) {
  if (telechargement) return dire("Attends la fin du téléchargement en cours."); if (!navigator.onLine) return dire("Il faut du réseau pour mettre à jour.");
  placeLibre().then(async libre => {
    if (telechargement) return; if (libre && libre.ko - ko < 60000) return dire("Pas assez de place : il reste " + poids(libre.ko) + ", il en faut environ " + poids(ko + 60000) + ". Ta zone ne change pas.");
    const refaire = [], bilan = bilanZone(z), entiere = !z.complete && bilan.every(q => !q.manque.length || choix.has(q.id)); for (const q of bilan) if (choix.has(q.id)) refaire.push(...aReprendre(q).refaire);
    const decor = bilan.find(q => q.id === "decor3d"); if (decor && choix.has("decor3d")) { const deja = new Set(z.cles); z.cles.push(...decor.cles.filter(c => !deja.has(c))); }      // cases d'un nouveau calcul : notées dès maintenant, l'ancien part à la fin
    if (refaire.length || !entiere) z.maj = { cles: refaire, parts: [...choix], lignes: choix.has("lignes"), debut: Date.now() }; choixFiche = null; reprendreZone(z);
  });
}
// Contenu à demander pour finir : tout pour une zone neuve, seulement les parts choisies pour une mise à jour
function contenuReprise(z) { const t = clesParPart(z); if (!z.maj) { if (!z.parts) t.sommets ||= imagesAutour(z); return t; } return Object.fromEntries(z.maj.parts.filter(id => t[id]).map(id => [id, t[id]])); }
// Aiguillage utilisé pendant un téléchargement : chaque clé est-elle déjà prise, faut-il la refaire, où la ranger ?
function suivreMaj(z) {
  const refaire = new Set(z.maj?.cles), avant = debutNeuf(z);
  return { refait: c => refaire.has(c), deja: c => refaire.has(c) ? clesNeuves.has(avant + c) : clesHorsLigne.has(c), ou: c => refaire.has(c) ? avant + c : c, noter: c => (c.startsWith("neuf/") ? clesNeuves : clesHorsLigne).add(c) };
}
// Image redemandée au serveur sans passer par la mémoire du navigateur, sinon on recevrait l'ancienne
async function demanderFraiche(url) { for (let k = 0; ; k++) { let souci; try { const r = await fetch(url, { cache: "reload" }); if (r.ok) return await r.blob(); souci = new Error(r.status); } catch (e) { souci = e; } if (k > 2 || !navigator.onLine || /^4(?!08|25|29)\d\d$/.test(souci.message)) throw souci; await pause(ATTENTES_ESSAIS[k]); } }
let basculeEnCours = null; const bascule = z => basculeEnCours ||= mettreEnPlace(z).finally(() => { basculeEnCours = null; });
async function finirBascule(z) { try { await bascule(z); await rangerDecor(z); await peserZone(z); await garderZones(); listerZones(); return true; } catch { return false; } }      // false : toujours pas de place, ce sera pour la prochaine ouverture
async function mettreEnPlace(z) {
  const avant = debutNeuf(z); await attenteLue; if (!z.maj.prete) { z.maj.prete = Date.now(); await reserve.ecrire("fichiers", "zones", zones); }
  const l = [...clesNeuves].filter(c => c.startsWith(avant)); for (let k = 0; k < l.length; k += 40) {
    const lot = l.slice(k, k + 40); await reserve.faire("images", "readwrite", s => { for (const c of lot) { const q = s.get(c); q.onsuccess = () => { if (q.result === undefined) return; s.put(q.result, c.slice(avant.length)); s.delete(c); }; } });
    for (const c of lot) { const vraie = c.slice(avant.length); clesNeuves.delete(c); clesHorsLigne.add(vraie); imagesEnMemoire.delete(vraie); if (vraie.startsWith("hiver/")) finisHiver.delete(vraie.slice(6)); }
  }
  for (const id of z.maj.parts) (z.recu ||= {})[id] = z.maj.prete; if (z.maj.parts.includes("photohiver")) z.dessinHiver = DESSIN_HIVER; delete z.maj; if (l.length) for (const id in COUCHES) if (active(id)) for (const c of couchesATuiles(id)) c.redraw();
}
async function oublierMaj(z) { const l = [...clesNeuves].filter(c => c.startsWith(debutNeuf(z))); l.forEach(c => clesNeuves.delete(c)); delete z.maj; for (let k = 0; k < l.length; k += 1000) await reserve.effacer("images", l.slice(k, k + 1000)).catch(() => {}); await garderZones(); }
// Fin d'un téléchargement : rend la phrase à dire, ou rien pour laisser la phrase habituelle
async function conclureZone(z, recues, { stop, rates, plein, hiverNeuf }) {
  if (z.maj) {
    if (plein) { await oublierMaj(z); return "Plus de place sur le téléphone. Ta zone n'a pas changé : libère de la place, puis recommence."; }
    if (stop || rates) return stop ? "Mise à jour arrêtée. L'ancienne version reste utilisable." : rates + " éléments n'ont pas répondu. L'ancienne version reste utilisable : touche « Reprendre » plus tard.";
    try { await bascule(z); } catch { return "Plus de place pour finir la mise à jour. Libère de la place, puis rouvre l'appli : elle finira toute seule."; }
    await rangerDecor(z); z.complete = !clesDe(z).some(c => !clesHorsLigne.has(c)); if (z.complete) z.manque = 0; return "« " + z.nom + " » est à jour.";
  }
  z.complete = !stop && !rates; z.manque = rates; if (!z.complete) return; const m = Date.now(); z.recu ||= {}; for (const id of [...recues, "lignes"]) z.recu[id] = m;
  if (hiverNeuf) z.dessinHiver = DESSIN_HIVER; await rangerDecor(z);
}
// Décor d'un ancien calcul : effacé une fois le nouveau en place
async function rangerDecor(z) { if (!partsDe(z).includes("decor3d")) return; const bonnes = new Set(casesDecor(bornesDe(z), z.forme)), vieilles = z.cles.filter(c => c.startsWith("decor/") && !bonnes.has(c)); if (!vieilles.length) return; z.cles = z.cles.filter(c => !c.startsWith("decor/") || bonnes.has(c)); await effacerInutiles(vieilles); }
// À l'ouverture : finir une mise en place interrompue, et effacer ce qui attendait pour une zone disparue
attenteLue.then(() => zonesPretes).then(async () => {
  for (const z of zones) if (z.maj?.prete) await finirBascule(z);
  const l = [...clesNeuves].filter(c => !zones.some(z => z.maj && c.startsWith(debutNeuf(z)))); if (l.length) { l.forEach(c => clesNeuves.delete(c)); await reserve.effacer("images", l).catch(() => {}); }
});

/* ---------- 5. Le décor 3D dans une zone ----------
   Le décor garde déjà ses résultats sous des clés à lui (« arbres-8-16-x-y », « bati5-x-y »…). Une zone les prend tels quels, rangés avec ses cartes sous « decor/ » + la même clé.
   La réserve ordinaire du décor, plafonnée à 30 Mo et vidable, ne les compte pas : elle ne peut donc pas les effacer. gardeDecor regarde d'abord ici. */
const decorZone = { actif: false, neufs: new Map() };            // neufs : cases en fabrication ; gardeDecor y dépose leur résultat au lieu de l'écrire
const FAMILLES_DECOR = [      // [zoom de la case, début de la clé, façon de la fabriquer]. Les grandes d'abord : les petites s'en servent.
  { z: 12, debut: () => "arbres-bois-" + ARBRES.VERSION + "-", faire: (c, k) => fondDecor(k, arbresBois(c.x, c.y)) }, { z: 13, debut: () => "arbres-toits-" + ARBRES.VERSION + "-", faire: (c, k) => fondDecor(k, arbresToits(c.x, c.y)) },
  { z: 13, debut: () => REM_GARDE + "13-", faire: c => partieDecor("remontees").charger(c) }, { z: 13, debut: () => LIGNES_GARDE + "13-", faire: c => partieDecor("lignes").charger(c) },
  { z: 14, debut: () => "eau-" + EAU_VERSION + "-14-", faire: c => partieDecor("eau").charger(c) }, { z: 14, debut: () => "arbres-" + ARBRES.VERSION + "-14-", faire: c => arbresCharger(c, true) },
  { z: 15, debut: () => "bati" + BATI_VERSION + "-", faire: c => batiLire(c, true) }, { z: 16, debut: () => "arbres-" + ARBRES.VERSION + "-16-", faire: (c, k) => tropHaut(c).then(oui => oui ? arbresGarder(k, new ArbresListe(1).plier()).then(() => true) : arbresCharger(c, false)) },
];
const partieDecor = nom => decor.parties.find(p => p.nom === nom), estCable = c => c.startsWith("decor/" + REM_GARDE) || c.startsWith("decor/" + LIGNES_GARDE);
async function fondDecor(k, p) { const t = await p; if (t && decorZone.neufs.has(k) && !decorZone.neufs.get(k)) await arbresGarder(k, t.buffer); return t; }      // grille déjà en mémoire : elle n'avait pas été écrite une seconde fois
// Case entièrement au-dessus de la limite des arbres : elle est vide, inutile de demander ses mesures fines (260 Ko). Le relief léger, déjà demandé pour les arbres lointains, suffit à le dire.
async function tropHaut(c) {
  const a = await arbresPartage(ARBRES.sols, "13/" + (c.x >> 3) + "/" + (c.y >> 3), 6, () => solDecor(13, c.x >> 3, c.y >> 3)); if (!a) return false;
  for (let j = 0, k = (c.y & 7) * 32 * 256 + (c.x & 7) * 32; j < 32; j++, k += 256) for (let i = 0; i < 32; i++) if (!(a[k + i] > ARBRES.LIMITE_BOIS + 60)) return false; return true;
}
const casesDecor = (b, forme) => FAMILLES_DECOR.flatMap(f => carres(b, f.z, forme).map(([, x, y]) => "decor/" + f.debut() + x + "-" + y));
function lireCase(cle) { const k = cle.slice(6), f = FAMILLES_DECOR.find(f => k.startsWith(f.debut()) && /^\d+-\d+$/.test(k.slice(f.debut().length))); if (!f) return null; const [x, y] = k.slice(f.debut().length).split("-").map(Number); return { k, f, z: f.z, x, y }; }
// Un résultat est bon s'il est complet : une lecture rapide de loin, ou une réponse partielle, ne suffit pas pour une zone
const bonneCase = (k, v) => !!v && (/^bati/.test(k) ? !!(v.l && v.complet) : /^arbres/.test(k) ? !!(v.plie || v.brut) : /^eau/.test(k) ? !!(v.rien || v.points) : !!v.l && Date.now() - v.quand < DELAI_CABLES);
async function fabriquerCase(cle, refaire) {
  const q = lireCase(cle); if (!q) throw new Error("case"); if (!refaire) { const vu = await gardeDecor.lire(q.k); if (bonneCase(q.k, vu)) return vu; }      // déjà vue en 3D : rien à demander
  for (let essai = 0; essai < 2; essai++) {
    const arret = new AbortController(), m = setTimeout(() => arret.abort(), 120000), u = decor.u, c = { z: q.z, x: q.x, y: q.y, distance: 0, etat: "charge", arret, centre: [0, 0], get cote() { return 1 / 2 ** q.z / decor.u; } }; decorZone.neufs.set(q.k, null);
    try { const r = await q.f.faire(c, q.k).catch(e => { if (!decorZone.neufs.get(q.k)) throw e; return true; }); for (let n = 0; r && n < 40 && !decorZone.neufs.get(q.k); n++) await attendre(50); const v = decorZone.neufs.get(q.k); if (bonneCase(q.k, v) && decor.u === u) return v; }      // les arbres sont comprimés juste après : on attend un instant
    catch (e) { if (essai || !navigator.onLine) throw e; } finally { clearTimeout(m); decorZone.neufs.delete(q.k); }
  } throw new Error("décor incomplet");
}
/* Par blocs d'environ 1,7 km (zoom 14) : dans un bloc, arbres et bâtiments partagent les mêmes altitudes, demandées une seule fois. Chaque bloc est écrit dès qu'il est prêt : une coupure n'en fait perdre qu'un. */
async function telechargerDecor(zone, cles, suivi, arreter, ranger, vider, fini) {
  chargerMoteur3D(); if (!carte3D) { const c = bornesDe(zone).getCenter(), w = maplibregl.MercatorCoordinate.fromLngLat([c.lng, c.lat], 0); decor.o = { x: w.x, y: w.y }; decor.u = w.meterInMercatorCoordinateUnits(); }      // le repère en mètres, d'habitude posé par la vue 3D
  const blocs = new Map(), grand = [], rang = q => [q.x >> q.z - 13, q.y >> q.z - 13].join("/"); for (const cle of cles) { const q = lireCase(cle); if (!q) continue; if (q.z < 14) { grand.push(cle); continue; } const k = rang(q) + "/" + (q.x >> q.z - 14) + "/" + (q.y >> q.z - 14); if (!blocs.has(k)) blocs.set(k, []); blocs.get(k).push(cle); }
  const faire = async cle => { if (arreter()) return; let ok = true; try { const v = await fabriquerCase(cle, suivi.refait(cle)); await ranger(cle, v, poidsDecor(v)); } catch { ok = false; } fini(ok); };
  decorZone.actif = true; try { for (let k = 0; k < grand.length && !arreter(); k += 4) await Promise.all(grand.slice(k, k + 4).map(faire)); for (const k of [...blocs.keys()].sort()) { if (arreter()) break; await Promise.all(blocs.get(k).map(faire)); await vider(); } } finally { decorZone.actif = false; }
}
// Le décor se pose sur le relief : l'un ne va pas sans l'autre dans une zone
function accorderParts(id, oui) { if (id === "decor3d" && oui) partsChoisies.add("relief"); if (id === "relief" && !oui) partsChoisies.delete("decor3d"); }
