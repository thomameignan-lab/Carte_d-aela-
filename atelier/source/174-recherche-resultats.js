/* ======================================================================
   9b. RÉSULTATS DE LA RECHERCHE : lieux de l'IGN, refuges, parkings, ski de fond, stations et traces de l'utilisateur, dans une seule liste
   Ordre : le nom le plus proche du texte d'abord ; à ressemblance égale, le plus près de l'endroit regardé.
   Ce que l'appli connaît déjà s'affiche tout de suite, même sans réseau ; le reste s'ajoute quand il arrive.
   ====================================================================== */
const GENRES_RESULTATS = {                           // mot : la nature écrite sous le nom ; dessin : le petit logo, en traits blancs
  refuge:  { mot: "Refuge", couleur: "#a3122a", dessin: '<path d="M3 12 12 4l9 8M6 10v10h12V10M10 20v-6h4v6"/>' },
  parking: { mot: "Parking", couleur: "#0a4fb0", dessin: '<path d="M8 21V3h5.500a5 5 0 0 1 0 10H8" stroke-width="3"/>' },
  fond:    { mot: "Ski de fond", couleur: "#5b3fa0", dessin: '<path d="M8 3v14q0 4-4 4M16 3v14q0 4-4 4M5 10h6M13 10h6"/>' },
  station: { mot: "Station de ski", couleur: "#2b2f36", dessin: '<path d="M2 8 22 3M12 5.500V11M6 11h12v9H6zM6 15h12"/>' },
  trace:   { mot: "Trace", couleur: "#d6249f", dessin: '<path d="M4 20c6 0 3-8 8-8s3-8 8-8"/><circle cx="4" cy="20" r="1.500"/><circle cx="20" cy="4" r="1.500"/>' },
  sommet:  { mot: "Sommet", couleur: "#7a4a1e", dessin: '<path d="M2 20 9.500 6l4 7 2-3L22 20z"/>' },
  col:     { mot: "Col", couleur: "#7a4a1e", dessin: '<path d="M2 6c5 0 6 11 10 11S17 6 22 6"/>' },
  village: { mot: "Lieu habité", couleur: "#506072", dessin: '<path d="M2 20v-8l5-4 5 4v8zM12 20V9l5-5 5 5v11z"/>' },
  eau:     { mot: "Lac ou rivière", couleur: "#1b6fa8", dessin: '<path d="M2 9q2.500-3 5 0t5 0 5 0 5 0M2 16q2.500-3 5 0t5 0 5 0 5 0"/>' },
  lieu:    { mot: "Lieu", couleur: "#506072", dessin: '<path d="M12 21s-7-6.500-7-11.500a7 7 0 0 1 14 0C19 14.500 12 21 12 21z"/><circle cx="12" cy="9.500" r="2"/>' },
};
const NOTE_MINI = .6, NOTE_MINI_FAUTES = .8, MAX_PAR_GENRE = 4, MAX_RESULTATS = 12;                          // note de ressemblance : de 0 (rien à voir) à 1 (même nom). Avec la recherche qui pardonne les fautes, on est plus exigeant
const RAYON_PARKING = 1500, RAYON_PARKING_ICI = 5000, ATTENTE_PARKING = 900;          // mètres autour du lieu écrit, ou autour du centre de la carte ; attente en ms, pour ne pas demander à chaque lettre
const ZONE_STATIONS = [42.2, -1.9, 48.5, 8.3];                                        // sud, ouest, nord, est : toutes les montagnes de France, en une seule demande par mois

/* --- Ressemblance entre le texte écrit et un nom --- */
const motsRecherche = t => sansAccent(t).replace(/[^a-z0-9]+/g, " ").trim(), PETITS_MOTS = /^(de|du|des|d|la|le|les|l)$/;
function ressemblanceSimple(texte, nom) {
  const t = motsRecherche(texte), n = motsRecherche(nom); if (!t || !n) return 0;
  if (t === n) return 1; if ((" " + n + " ").includes(" " + t + " ")) return .9; if (n.startsWith(t)) return .8; if ((" " + n).includes(" " + t)) return .7;      // « pra » : le refuge de la Pra passe avant Pralognan
  const tous = t.split(" "), utiles = tous.filter(m => !PETITS_MOTS.test(m)), l = utiles.length ? utiles : tous, dansNom = n.split(" "), trouves = l.filter(m => dansNom.some(x => x.startsWith(m))).length;
  return trouves === l.length ? .6 : .5 * trouves / l.length;
}
// La recherche qui pardonne les fautes (tâche 8a) sert dès qu'elle est là
const noteMini = () => typeof ressemblance === "function" ? NOTE_MINI_FAUTES : NOTE_MINI, noterNom = (texte, nom) => { const n = typeof ressemblance === "function" ? +ressemblance(texte, nom) : ressemblanceSimple(texte, nom); return Number.isFinite(n) ? n : 0; };
// « refuge pra » ou « station chamrousse » : le mot de nature compte aussi, s'il est écrit en entier
function noterResultat(texte, nom, mot) { const debut = motsRecherche(mot).split(" ")[0]; return Math.max(noterNom(texte, nom), (motsRecherche(texte) + " ").startsWith(debut + " ") ? noterNom(texte, mot + " " + nom) : 0); }

/* --- Parking demandé ? « parking col de porte », « col de porte parking », « P col de porte ». Rend le lieu écrit à côté (vide s'il n'y en a pas), ou null si on ne demande pas de parking --- */
function lieuDuParking(q) {
  let r = q.replace(/(^|\s)parkings?(?=\s|$)/i, " "); if (r === q) r = q.replace(/^p\s+(?=\S)/i, " ").replace(/\sP$/, " "); if (r === q) return null;
  return r.replace(/\s+/g, " ").trim().replace(/^(?:(?:de la|du|des|de)\s+|(?:de l|d)['’]\s*)/i, "");
}
const lieuDemande = q => lieuDuParking(q) || q;                                       // ce qu'on envoie à l'IGN : le lieu, sans le mot « parking »

/* --- Demandes à OpenStreetMap : le second serveur ne sert que si le premier ne répond pas --- */
async function demanderLieuxOsm(requete) {
  for (const serveur of SERVEURS_OSM) {
    const stop = new AbortController(), m = setTimeout(() => stop.abort(), 20000);
    try { const rep = await fetch(serveur + "?data=" + encodeURIComponent(requete), { signal: stop.signal }); if (!rep.ok) continue; const j = await rep.json(); if (!j.remark) return j.elements; } catch { /* serveur suivant */ } finally { clearTimeout(m); }
  }
  throw new Error("OpenStreetMap ne répond pas");
}
// Une liste gardée dans le téléphone. Trop vieille : redemandée, mais l'ancienne sert encore si le réseau manque. Après un échec, on laisse 5 minutes au serveur.
const listesLieux = new Map();
function listeGardee(cle, jours, demander) {
  const connue = listesLieux.get(cle); if (connue && !(connue.rate && Date.now() - connue.rate > 300000)) return connue.p;
  const g = {}; g.p = (async () => {
    const garde = await reserve.lire("fichiers", cle).catch(() => null); if (garde && Date.now() - garde.quand < jours * 86400000) return garde.v;
    try { if (!navigator.onLine) throw new Error("hors ligne"); const v = await demander(); reserve.ecrire("fichiers", cle, { quand: Date.now(), v }).catch(() => {}); return v; } catch (e) { g.rate = navigator.onLine ? Date.now() : 1; if (garde) return garde.v; throw e; }
  })(); listesLieux.set(cle, g); return g.p;
}
const positionOsm = e => e.center ? [e.center.lat, e.center.lon] : [e.lat, e.lon], boiteAutour = (pos, m) => { const y = m / 111320, x = y / Math.cos(pos.lat * Math.PI / 180); return [pos.lat - y, pos.lng - x, pos.lat + y, pos.lng + x].map(v => v.toFixed(4)); };      // sud, ouest, nord, est
// Stations de ski alpin nommées dans OpenStreetMap. Les domaines nordiques sont déjà dans DOMAINES_FOND.
const stationsConnues = () => listeGardee("stationsnoms1", 30, async () => {
  const z = "(" + ZONE_STATIONS.join(",") + ")", l = []; for (const e of await demanderLieuxOsm('[out:json][timeout:18];(nwr["landuse"="winter_sports"]["name"]' + z + ';rel["site"="piste"]["name"]' + z + ";);out tags center;")) {
    const nom = e.tags?.name, pos = positionOsm(e); if (!nom || !Number.isFinite(pos[0]) || /nordique|nordic|ski de fond/i.test(nom) || l.some(s => motsRecherche(s.nom) === motsRecherche(nom) && carte.distance(s.pos, pos) < 8000)) continue; l.push({ nom, pos }); }
  return l;
});
// Refuges autour de l'endroit regardé (environ 60 km de côté), comme la couche « Refuges et cabanes »
function refugesAutour(c) {
  const y = Math.round(c.lat * 5) / 5, x = Math.round(c.lng * 5) / 5; return listeGardee("refugesnoms1-" + y.toFixed(1) + "," + x.toFixed(1), 7, async () => {
    const rep = await fetch("https://www.refuges.info/api/bbox?bbox=" + [x - .4, y - .3, x + .4, y + .3].map(v => v.toFixed(3)).join(",") + "&type_points=" + Object.keys(TYPES_REFUGE).join(",") + "&nb_points=250&format=geojson&detail=simple&format_texte=texte"); if (!rep.ok) throw new Error(rep.status); return (await rep.json()).features || [];
  });
}
// Parkings : OpenStreetMap, qui connaît les petits parkings de départ ; l'IGN ne garde que les grands ou ceux qui ont un nom, il ne sert que si OpenStreetMap ne répond pas
function parkingsAutour(pos, rayon) {
  const [s, o, n, e] = boiteAutour(pos, rayon); return listeGardee("parkings1-" + pos.lat.toFixed(2) + "," + pos.lng.toFixed(2) + "-" + rayon, 30, async () => {
    try { return (await demanderLieuxOsm('[out:json][timeout:18];nwr["amenity"="parking"](' + [s, o, n, e].join(",") + ");out tags center;")).filter(p => !/^(private|no)$/.test(p.tags?.access || "")).map(p => ({ nom: p.tags?.name || "", places: parseInt(p.tags?.capacity) || 0, pos: positionOsm(p), source: "OpenStreetMap" })); } catch { /* on demande à l'IGN */ }
    const rep = await fetch(IGN + "wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=500&TYPENAMES=BDTOPO_V3:equipement_de_transport&BBOX=" + [o, s, e, n].join(",") + ",EPSG:4326"); if (!rep.ok) throw new Error(rep.status);
    return (await rep.json()).features.filter(f => f.geometry && f.properties.nature === "Parking" && !/projet|construction/i.test(f.properties.etat_de_l_objet || "")).map(f => { const c = L.geoJSON(f).getBounds().getCenter(); return { nom: f.properties.toponyme || "", places: 0, pos: [c.lat, c.lng], source: "IGN" }; });
  });
}

/* --- Un résultat : { genre, mot, nom, pos, note, details, ouvrir } --- */
// Nature d'un lieu de l'IGN, d'après la catégorie qu'il donne lui-même
function genreIgn(categorie, nom) {
  const c = sansAccent([categorie || []].flat().join(" ")), n = sansAccent(nom);
  if (/refuge|cabane|gite/.test(c) || /^(refuge|cabane)\b/.test(n)) return "refuge"; if (/parking/.test(c)) return "parking"; if (/\bcol\b/.test(c) || !c && /^col\b/.test(n)) return "col"; if (/sommet|\bpic\b|volcan|montagne|crete/.test(c)) return "sommet";
  if (/commune|habite|habitation|quartier|hameau|village/.test(c)) return "village"; if (/\blac\b|hydrograph|cours d.eau|plan d.eau|cascade|glacier/.test(c)) return "eau"; return "lieu";
}
// Deux formes acceptées : la réponse brute de l'IGN, ou les lieux de la tâche 8a { nom, genre, lat, lon, categorie }, dont le genre est la nature (nom gardé dans le téléphone) ou la commune (réponse en ligne)
const DU_TELEPHONE = { sommet: "sommet", col: "col", village: "village" }, DEJA_MELES = /^(ma trace|refuge|ski de fond)$/;
function lieuRecu(x) {
  if (!x.properties) return { nom: x.nom, genre: DU_TELEPHONE[x.genre], ville: DU_TELEPHONE[x.genre] ? "" : x.genre, categorie: x.categorie, lat: x.lat, lon: x.lon };
  const un = v => Array.isArray(v) ? v[0] : v, p = x.properties; return { nom: un(p.toponym) || un(p.name) || un(p.label) || "Sans nom", ville: un(p.city), categorie: p.category, lat: x.geometry.coordinates[1], lon: x.geometry.coordinates[0] };
}
function resultatIgn(x, texte, sommets) {
  const { nom, ville, categorie, lat, lon, genre = genreIgn(categorie, nom) } = lieuRecu(x), pos = L.latLng(lat, lon);
  const connu = sommets.find(s => s.z && motsRecherche(s.nom) === motsRecherche(nom) && pos.distanceTo([s.lat, s.lon]) < 400);      // altitude, si l'appli l'a déjà
  return { ign: true, genre, nom, pos, note: Math.max(noterNom(texte, nom), ville ? noterNom(texte, nom + " " + ville) : 0), details: [ville !== nom && ville, connu && metres(connu.z)], ouvrir: () => allerAuLieu(pos, 15) };
}
const resultatRefuge = (f, texte) => { const p = f.properties, t = TYPES_REFUGE[p.type?.id]; if (!t || !p.nom) return null; const pos = L.latLng(f.geometry.coordinates[1], f.geometry.coordinates[0]); return { genre: "refuge", mot: t.nom, couleur: t.couleur, nom: p.nom, pos, note: noterResultat(texte, p.nom, "Refuge"), details: [p.coord?.alt && metres(p.coord.alt)], ouvrir: () => ouvrirRefuge(f, pos) }; };
const resultatFond = (d, texte) => ({ genre: "fond", nom: d.nom, pos: d.pos, note: noterResultat(texte, d.nom, "Ski de fond"), details: [], ouvrir: () => { ouvrirFond(d); allerAuLieu(d.pos, 13); } });
const resultatStation = (s, texte) => ({ genre: "station", nom: s.nom, pos: L.latLng(s.pos), note: noterResultat(texte, s.nom, "Station de ski"), details: [], ouvrir: () => { allerAuLieu(s.pos, 13); bulleLieu(s.pos, s.nom, "Station de ski", "OpenStreetMap"); } });
function resultatTrace(t, texte) { const nom = t.nom || "Sans nom", note = noterResultat(texte, nom, "Trace"); if (note < noteMini()) return null; const g = geometrie(t.points); return { genre: "trace", mot: enregistree(t) ? "Ta sortie" : "Ta trace", couleur: t.couleur, nom, pos: L.latLng(g[0][0], g[0][1]), note, details: [resumeTrace(t)], ouvrir: () => ouvrirTrace(t) }; }
const resultatParking = (p, autour) => { const pos = L.latLng(p.pos), nom = p.nom || "Parking", places = p.places ? p.places + " places" : ""; return { genre: "parking", nom, pos, note: 2, depuis: autour, details: [places], ouvrir: () => { allerAuLieu(pos, 16); bulleLieu(pos, nom, ["Parking", places].filter(Boolean).join(", "), p.source); } }; };      // note 2 : demandé en toutes lettres, donc en premier

/* --- Aller au lieu et ouvrir sa fiche --- */
// Sur téléphone, une feuille ouverte cache le bas de la carte : le lieu est placé au milieu de ce qui reste visible
function allerAuLieu(pos, zoom) {
  const cache = MOBILE.matches && $("panneau").classList.contains("ouvert") ? Math.max(0, carte.getContainer().getBoundingClientRect().bottom - $("panneau").getBoundingClientRect().top) : 0;
  carte.setView(carte.unproject(carte.project(pos, zoom).add([0, Math.min(cache, carte.getSize().y - 120) / 2]), zoom), zoom, { animate: false });
}
const BULLE_RESULTAT = { autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [60, 84] };
function bulleLieu(pos, nom, nature, source) { const d = el("div"); d.append(el("b", nom)); if (nature !== nom) d.append(el("div", nature)); d.append(el("small", "Source : " + source)); L.popup(BULLE_RESULTAT).setLatLng(pos).setContent(d).openOn(carte); }
function ouvrirRefuge(f, pos) {                      // la même fiche que sur la carte, même si la couche des refuges est éteinte
  ajouterRefuge(f); allerAuLieu(pos, 15); const m = groupeRefuges.getLayers().find(x => x.options.title === f.properties.nom && x.getLatLng().equals(pos)), c = m?.getPopup()?.getContent(); if (c) L.popup(BULLE_RESULTAT).setLatLng(pos).setContent(typeof c === "function" ? c(m) : c).openOn(carte);
}

/* --- Repère nommé sur l'endroit trouvé. Un seul à la fois ; « × » le retire --- */
let repereTrouve = null; const retirerRepere = () => { repereTrouve?.remove(); repereTrouve = null; };
function poserRepere(pos, nom) {
  retirerRepere(); const d = el("div", null, "repereTrouve"), b = el("button", "×"), n = el("span"); n.textContent = couperMilieu(nom, 32); b.setAttribute("aria-label", "Retirer le repère " + nom); d.innerHTML = '<svg viewBox="0 0 24 30" width="28" height="35" aria-hidden="true"><path d="M12 29S2 18 2 11a10 10 0 0 1 20 0c0 7-10 18-10 18z" fill="#c0182b" stroke="#fff" stroke-width="2"/><circle cx="12" cy="11" r="3.500" fill="#fff"/></svg>'; const p = el("div"); p.append(n, b); d.append(p);
  repereTrouve = L.marker(pos, { keyboard: false, autoPanOnFocus: false, zIndexOffset: 1500, icon: L.divIcon({ className: "", iconSize: [0, 0], html: d }) }).addTo(carte).on("click", e => { if (e.originalEvent.target === b) retirerRepere(); });
}

/* --- La liste --- */
const distanceLisible = m => "à " + (m < 950 ? Math.max(50, Math.round(m / 50) * 50) + " m" : Math.round(m / 1000).toLocaleString("fr-FR") + " km");
function ligneResultat(r) {
  const g = GENRES_RESULTATS[r.genre], b = el("button", null, "resultat"), i = el("i"), s = el("span"), mot = r.mot || g.mot; i.style.background = r.couleur || g.couleur; i.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + g.dessin + "</svg>";
  s.append(el("b", r.nom), el("small", [mot !== r.nom && mot, ...r.details, distanceLisible(r.m) + (r.depuis ? " de " + r.depuis.nom : "")].filter(Boolean).join(", "))); b.append(i, s); return b;
}
function classerResultats(liste, centre) {           // nom le plus proche d'abord (par paliers de 0,1), puis le plus près
  for (const r of liste) r.m = r.pos.distanceTo(r.depuis?.pos || centre); liste.sort((a, b) => Math.round(b.note * 10) - Math.round(a.note * 10) || a.m - b.m);
  const compte = {}; return liste.filter(r => r.ign || (compte[r.genre] = (compte[r.genre] || 0) + 1) <= MAX_PAR_GENRE);
}
// Le même refuge ou le même parking vient parfois de deux sources : on garde celui qui a une fiche
const enDouble = (r, liste) => r.ign && liste.some(x => !x.ign && (x.genre === "refuge" || x.genre === "parking") && (x.genre === r.genre || motsRecherche(x.nom) === motsRecherche(r.nom)) && x.pos.distanceTo(r.pos) < 300);
/* Appelée par chercherLieu à chaque recherche. q : le texte ; n : son numéro, pour oublier les réponses d'une recherche dépassée.
   Rend { lieux(liste, titre), rate() } : ce que la recherche appelle quand l'IGN a répondu, ou non. Le titre (« Tu cherchais… ? ») est facultatif. */
function melangerResultats(q, n) {
  const texte = lieuDemande(q), lieuP = lieuDuParking(q), centre = carte.getCenter(), arrives = { ign: [], refuges: [], stations: [], parkings: [], sus: [] }; let mention = "", titre = "", parkingsDemandes = false, cles = "", affiche = 0;
  arrives.sus = [...DOMAINES_FOND.map(d => resultatFond(d, texte)), ...traces.filter(t => t.points.length > 1).map(t => resultatTrace(t, texte))];
  const montrerListe = () => {
    if (n !== numeroQ) return 0; const mini = noteMini(), locaux = [...arrives.sus, ...arrives.refuges, ...arrives.stations].filter(r => r && r.note >= mini), autres = [...locaux, ...arrives.parkings];
    const l = classerResultats([...autres, ...arrives.ign.filter(r => !enDouble(r, autres))], centre).slice(0, MAX_RESULTATS), k = titre + "|" + mention + "|" + l.map(r => r.genre + r.nom + r.pos).join("|"); if (k === cles) return l.length; const change = !!cles; cles = k;
    affiche = change ? performance.now() : 0; const lignes = l.map(r => { const b = ligneResultat(r); b.onclick = () => { if (performance.now() - affiche < 300) return; fermerResultats(); carte.closePopup(); r.ouvrir(); r.genre === "trace" ? retirerRepere() : poserRepere(r.pos, r.nom); }; return b; });      // la liste vient de bouger sous le doigt : ce toucher-là ne compte pas
    if (titre && l.length) lignes.unshift(el("p", titre, "titreResultats")); if (mention) lignes.push(el("p", mention)); $("resultats").replaceChildren(...lignes); if (l.length && $("message").textContent === "Aucun lieu trouvé.") $("message").hidden = true; return l.length;
  };
  montrerListe();
  refugesAutour(centre).then(l => { arrives.refuges = l.map(f => resultatRefuge(f, texte)); montrerListe(); }, () => {});
  stationsConnues().then(l => { arrives.stations = l.map(s => resultatStation(s, texte)); montrerListe(); }, () => {});
  const parkings = async () => {                     // seulement si on les demande, et une fois le texte fini
    if (lieuP === null || parkingsDemandes || lieuP && lieuP.length < 3) return; await attendre(ATTENTE_PARKING); if (n !== numeroQ || parkingsDemandes) return;
    const mini = noteMini(), proche = l => classerResultats(l.filter(r => r && r.note >= mini), centre)[0], autour = lieuP ? proche([...arrives.ign]) || proche([...arrives.sus.filter(r => r?.genre !== "trace"), ...arrives.refuges, ...arrives.stations]) || arrives.ign[0] : { pos: centre }; if (!autour) return; parkingsDemandes = true;
    mention = "Je cherche les parkings…"; montrerListe();
    try { const l = await parkingsAutour(autour.pos, lieuP ? RAYON_PARKING : RAYON_PARKING_ICI); arrives.parkings = l.map(p => resultatParking(p, lieuP ? autour : null)); mention = l.length ? "" : "Aucun parking connu " + (lieuP ? "près de " + autour.nom : "autour d'ici") + "."; } catch { mention = navigator.onLine ? "Les parkings ne répondent pas." : "Parkings : il faut du réseau."; } montrerListe();
  };
  return {
    lieux(liste, enTete = "") { const sommets = listeNoms(); titre = enTete; arrives.ign = liste.filter(x => (x.geometry || Number.isFinite(x.lat)) && !DEJA_MELES.test(x.genre || "")).map(x => resultatIgn(x, texte, sommets)).filter((r, i, l) => !l.slice(0, i).some(x => x.genre === r.genre && motsRecherche(x.nom) === motsRecherche(r.nom) && x.pos.distanceTo(r.pos) < 3000));      // le même lieu, reçu en ligne et gardé dans le téléphone
      const combien = montrerListe(); if (!combien && lieuP === null && n === numeroQ) dire("Aucun lieu trouvé."); parkings(); return combien; },
    rate() { if (montrerListe()) { mention = navigator.onLine ? "La recherche de lieu ne répond pas : liste incomplète." : "Pas de réseau : liste incomplète."; montrerListe(); } else dire("La recherche de lieu ne répond pas."); parkings(); },
  };
}
function fermerResultats() { numeroQ++; $("resultats").replaceChildren(); $("q").blur(); }       // le numéro change : une réponse en retard ne rouvre pas la liste
