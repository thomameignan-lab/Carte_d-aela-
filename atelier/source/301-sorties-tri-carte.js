/* ======================================================================
   17 bis. OÙ ALLER : trier, filtrer, voir les sorties sur la carte, et montrer d'abord ce qui est déjà gardé
   Les deux sites sont interrogés dans 300-ou-aller.js. Ici, on range et on montre ce qu'ils publient, sans rien ajouter.
   ====================================================================== */

/* --- 1. La recherche en cours ---
   rechercheSorties = { cle, valeur, lieu, jours, sites }. Pour chaque site : l (ses sorties), quand (heure de réception),
   jours (période reçue), cours (demande en route), souci (pourquoi il manque). Chaque site vit sa vie : l'un peut manquer sans gêner l'autre. */
let rechercheSorties = null, vieilleReponse = Infinity;               // vieilleReponse : heure de la plus ancienne réponse resservie par 300, pour ne pas afficher une heure trop récente
const CLE_SORTIES = "sorties-gardees", MAX_RECHERCHES = 6, SORTIES_FRAICHES = 600000, ATTENTE_SITE = 45000;      // 6 recherches gardées ; moins de 10 min : on ne redemande pas ; 45 s sans réponse : le site est dit en panne
const sitesSuivis = () => [["Camptocamp", sortiesCamptocamp], ...(reglages.cleSkitour ? [["Skitour", sortiesSkitour]] : [])];
const cleLieu = (valeur, lieu) => /^\d+$/.test(valeur) ? "massif" + valeur : valeur + JSON.stringify(lieu.contours || lieu.bornes.toBBoxString());
const heureDite = t => { const d = new Date(t), h = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }), j = jourIso(d); return (j === jourIso(new Date()) ? "" : j === jourIso(debutPeriode(1)) ? "hier " : "le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " ") + "à " + h; };

// Garder dans le téléphone : seulement les sorties et le lieu cherché, jamais la clé
const lireRecherches = () => reserve.lire("fichiers", CLE_SORTIES).then(l => Array.isArray(l) ? l : [], () => []);
async function garderRecherche(r) {
  const sites = {}; for (const [nom, s] of Object.entries(r.sites)) if (s.quand) sites[nom] = { quand: s.quand, jours: s.jours, incomplet: s.incomplet, l: s.l.map(x => ({ ...x, pos: x.pos ? [x.pos.lat, x.pos.lng] : null })) };
  if (!Object.keys(sites).length) return; const b = r.lieu.bornes, fiche = { cle: r.cle, valeur: r.valeur, jours: r.jours, lieu: { ...r.lieu, bornes: [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]] }, sites };
  await reserve.ecrire("fichiers", CLE_SORTIES, [fiche, ...(await lireRecherches()).filter(x => x.cle !== r.cle)].slice(0, MAX_RECHERCHES)).catch(() => {});
}
function reprendreSites(r, fiche) {                                   // remet les sorties gardées dans la recherche, sans écraser une réponse déjà arrivée
  for (const [nom, s] of Object.entries(r.sites)) { const g = fiche.sites[nom]; if (!g || s.quand) continue; let l = g.l.map(x => ({ ...x, pos: x.pos ? L.latLng(x.pos) : null })); if (fiche.cle !== r.cle) l = l.filter(x => x.pos && estDans(r.lieu, x.pos)); Object.assign(s, { l, quand: g.quand, jours: g.jours, incomplet: g.incomplet }); }
}
const sitesNeufs = () => Object.fromEntries(sitesSuivis().map(([nom]) => [nom, { l: [], quand: 0, jours: 0, cours: false, souci: "" }]));

/* --- 2. Chercher : d'abord ce qui est gardé, puis les sites --- */
async function chercherSorties(forcer = false) {
  if (enTopos()) return chercherTopos();
  const lieu = lieuChoisi(); if (!lieu) return dessinerZoneSorties();
  if (lieu.bornes.getNorth() - lieu.bornes.getSouth() > 2.5) { rechercheSorties = null; toutesSorties = []; montrerSorties(); $("etatSorties").textContent = "Zone trop grande : zoome ou choisis un massif."; return; }
  const valeur = $("lieuSorties").value, r = { cle: cleLieu(valeur, lieu), valeur, lieu, jours: +$("joursSorties").value, sites: sitesNeufs() }, avant = rechercheSorties;
  if (avant?.cle === r.cle) for (const nom in r.sites) if (avant.sites[nom]) r.sites[nom] = { ...avant.sites[nom], cours: false };
  rechercheSorties = r; for (const s of Object.values(r.sites)) s.cours = true; montrerSorties();
  cadreSorties.remove(); if (lieu.contours) cadreSorties.setLatLngs(lieu.contours.map(c => [c])).addTo(carte); if (lieu.massif) cadrerMassif(lieu);
  // un endroit de la carte est rarement cadré deux fois pareil : une recherche gardée plus large convient aussi
  const l = await lireRecherches(), fiche = l.find(x => x.cle === r.cle) || !lieu.contours && l.find(x => !x.lieu.contours && L.latLngBounds(x.lieu.bornes).contains(lieu.bornes)); if (r !== rechercheSorties) return;
  if (fiche) reprendreSites(r, fiche); for (const s of Object.values(r.sites)) s.cours = false; await demanderSites(r, forcer);
}
// Demande aux sites ce qui manque ou date ; « seulement » : ne relancer que ceux qui ont échoué
async function demanderSites(r, forcer = false, seulement = null) {
  if (forcer) reponsesSkitour.clear(); const vieux = s => forcer || !s.quand || siteEnPanne(s) || s.jours < r.jours || Date.now() - s.quand > SORTIES_FRAICHES;
  const liste = sitesSuivis().filter(([nom]) => r.sites[nom] && (seulement ? seulement.includes(nom) : vieux(r.sites[nom])));
  for (const [nom] of liste) r.sites[nom].cours = true; if (r === rechercheSorties) sortiesArrivees();
  await Promise.all(liste.map(async ([nom, demander]) => {
    const s = r.sites[nom], jours = r.jours, tour = s.tour = (s.tour || 0) + 1; let arret; if (nom === "Skitour") vieilleReponse = Infinity;
    try {
      if (!navigator.onLine) throw new Error("pas de réseau"); const debut = Date.now();
      const l = await Promise.race([demander(r.lieu, jours), new Promise((_, non) => { arret = setTimeout(() => non(new Error("ne répond pas")), ATTENTE_SITE); })]); if (tour !== s.tour) return;            // une demande plus récente est partie entre-temps
      Object.assign(s, { l: l.filter(x => x.garder || x.pos && estDans(r.lieu, x.pos)), quand: nom === "Skitour" ? Math.min(debut, vieilleReponse) : debut, jours, souci: "", incomplet: (l.alerte || "").replace(/Skitour : /g, "") });
    } catch (x) { if (tour === s.tour) s.souci = x instanceof TypeError ? souciReseau() : x.message; } finally { clearTimeout(arret); if (tour === s.tour) s.cours = false; }
    if (r === rechercheSorties) sortiesArrivees();                    // chaque site s'affiche dès qu'il arrive
  }));
  if (r !== rechercheSorties) return; if (liste.length) garderRecherche(r);
  if (!enTopos() && toutesSorties.length && !rSorties.coche.checked) rSorties.coche.click();      // on montre ce qu'on vient de trouver
}
function sortiesArrivees() { if (!enTopos()) montrerSorties(true); }   // pendant la lecture des topos, on range sans rien afficher
const siteEnPanne = s => !!s.souci || /ne répond pas|incomplète|indisponibles/.test(s.incomplet || "");      // une réponse à moitié arrivée se redemande aussi
const sitesEnPanne = () => rechercheSorties ? Object.entries(rechercheSorties.sites).filter(([, s]) => !s.cours && siteEnPanne(s)).map(x => x[0]) : [];
// Un seul bouton : « Chercher », puis « Actualiser », ou « Réessayer » quand un site manque
function boutonSorties() {
  if (enTopos()) return chercherTopos(); const p = sitesEnPanne(), r = rechercheSorties;
  if (p.length && r.valeur === $("lieuSorties").value) return demanderSites(r, false, p); chercherSorties(true);
}
function changerAnciennete() {                                        // une période plus courte ne redemande rien
  const r = rechercheSorties; if (!r) return; r.jours = +$("joursSorties").value; montrerSorties(); if (Object.values(r.sites).some(s => s.jours < r.jours)) demanderSites(r);
}
// À la première ouverture de l'écran : la dernière recherche, avec son heure, puis sa mise à jour. La carte ne bouge pas.
async function rouvrirSorties() {
  if (rechercheSorties || enTopos() || enFond() || enMassifs()) return; const [fiche] = await lireRecherches(); if (!fiche || rechercheSorties || enTopos() || enFond() || enMassifs() || dessinSorties || $("lieuSorties").value !== "ecran") return;
  const lieu = { ...fiche.lieu, bornes: L.latLngBounds(fiche.lieu.bornes) }; if (fiche.valeur === "ecran") lieu.nom = "au dernier endroit cherché"; if (fiche.valeur === "zone") formeSorties = lieu.contours[0];
  if (fiche.valeur !== "trace" || points.length > 1) $("lieuSorties").value = fiche.valeur;
  const r = rechercheSorties = { cle: fiche.cle, valeur: $("lieuSorties").value, lieu, jours: +$("joursSorties").value, sites: sitesNeufs() }; reprendreSites(r, fiche); await demanderSites(r);
}
new MutationObserver(() => { if (!$("pSorties").hidden) rouvrirSorties(); }).observe($("pSorties"), { attributes: true, attributeFilter: ["hidden"] });      // rien n'est lu tant que l'écran n'est pas ouvert
for (const b of $("genreSorties").children) b.addEventListener("click", () => { titrerBoutonSorties(); rouvrirSorties(); });

/* --- 3. Le point d'où l'on compte les distances ---
   Un lieu touché sur la carte est gardé dans le téléphone, à part des réglages. « Ma position » ne sert que jusqu'à la fermeture de l'appli. */
let pointDistances = memoire.lire("pointDistances", null), pointAvant = null, choixPoint = null, attentePoint = false;
INFOS.distanceSorties = ["Distance", "En ligne droite (à vol d'oiseau), depuis le point que tu choisis jusqu'au point donné par le site : souvent le sommet. Par la route, c'est plus long. Ton point reste dans ce téléphone."];
const kmSortie = x => pointDistances && x.pos ? carte.distance(pointDistances, x.pos) / 1000 : null;
const direKm = km => (km < 9.95 ? km.toFixed(1).replace(".", ",") : Math.round(km)) + "\u00a0km";
const nomPoint = () => pointDistances.moi ? "ta position " + heureDite(pointDistances.quand) : "le lieu touché sur la carte";
function changerPoint(p, trier = true) {
  const avant = pointDistances; if (!p && avant?.moi) p = memoire.lire("pointDistances", null);      // oublier sa position ramène au lieu gardé, s'il y en a un
  pointAvant = avant; pointDistances = p; if (!p?.moi) memoire.ecrire("pointDistances", p);
  if (p && trier) { $("triSorties").value = "distance"; garderReglage("triSorties", "distance"); } montrerPoint(); montrerSorties();
}
function montrerPoint() {
  $("textePoint").textContent = pointDistances ? "Depuis " + nomPoint() + ", à vol d'oiseau." : attentePoint ? "Recherche de ta position…" : "Choisis d'où compter, à vol d'oiseau.";
  $("bPointMoi").disabled = attentePoint; $("bPointOubli").hidden = !pointDistances && !pointAvant; $("bPointOubli").textContent = pointAvant ? "Annuler" : "Oublier";
}
// Le GPS est allumé le temps d'une position, puis éteint, sauf s'il l'était déjà ou si on s'en sert entre-temps
async function pointSurMoi() {
  if (attentePoint) return; attentePoint = true; const allume = !gps.actif; if (allume) { demarrerGps(); gps.suivre = false; montrerGps(); } montrerPoint();
  const debut = Date.now(), bonne = () => gps.pos && Date.now() - gps.quand < 120000 && (gps.precision < 1000 || Date.now() - debut > 10000);
  while (gps.actif && !bonne() && Date.now() - debut < 40000) await attendre(300);
  const p = gps.actif && bonne() ? { lat: gps.pos.lat, lng: gps.pos.lng, quand: gps.quand, moi: true } : null; attentePoint = false; const tarde = gps.actif;      // refusée : l'appli l'a déjà dit
  if (allume && gps.actif && !gps.suivre && !attenteViseur && !viseur && !suiviActif()) arreterGps();
  if (p) changerPoint(p); else { montrerPoint(); if (tarde) dire("Position non trouvée. Réessaie dehors, ou touche un lieu sur la carte."); }
}
function choisirPoint() {
  if (cadrage) return dire("Termine d'abord la zone hors ligne."); if (enDessin) basculerDessin(false); quitterCarteSorties(); noterPlace(); choixPoint = {}; carte.closePopup(); fermerFeuille();
  aPlat(); finFicheCarte(); montrerBarre("Touche la carte à l'endroit d'où compter.", "Annuler", finChoixPoint);
}
function finChoixPoint() { choixPoint = null; cacherBarre(); revenirListe(); }
// Pendant ce choix, le toucher n'est que pour nous : ni bulle, ni météo, ni appui long. Glisser la carte marche toujours.
boiteCarte.addEventListener("pointerdown", e => { if (!choixPoint) return; clearTimeout(appuiLong); choixPoint.x = e.clientX; choixPoint.y = e.clientY; });
boiteCarte.addEventListener("contextmenu", e => { if (choixPoint) { e.preventDefault(); e.stopPropagation(); } }, true);
boiteCarte.addEventListener("click", e => {
  if (!choixPoint || e.target.closest(".leaflet-control")) return; e.stopPropagation(); e.preventDefault(); if (Math.hypot(e.clientX - choixPoint.x, e.clientY - choixPoint.y) > 10) return;
  const p = carte.mouseEventToLatLng(e); finChoixPoint(); changerPoint({ lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) });
}, true);

/* --- 4. Trier et filtrer --- */
const recentes = (a, b) => (+b.date || 0) - (+a.date || 0), TRIS_SORTIES = {
  date: recentes, note: (a, b) => (b.note || 0) - (a.note || 0), monte: (a, b) => (a.plus || 1e9) - (b.plus || 1e9), descend: (a, b) => (b.plus || 0) - (a.plus || 0),
  distance: (a, b) => (kmSortie(a) ?? 1e9) - (kmSortie(b) ?? 1e9) };   // ce qui n'est pas renseigné va à la fin
function sortiesFiltrees() {
  const note = +$("noteSorties").value, ski = +$("skiSorties").value, bas = +$("denivMin").value, haut = +$("denivMax").value || Infinity, parDeniv = bas > 0 || haut < Infinity, tri = $("triSorties").value;
  const l = toutesSorties.filter(x => (!note || x.note && (note > 0 ? x.note >= note : x.note <= 2)) && (ski === 9 || x.ski && x.ski.n <= ski) && (!parDeniv || x.plus && x.plus >= bas && x.plus <= haut));
  l.sort((a, b) => (TRIS_SORTIES[tri === "distance" && !pointDistances ? "date" : tri] || recentes)(a, b) || recentes(a, b));
  return { l, muettes: toutesSorties.filter(x => note && !x.note || ski !== 9 && !x.ski || parDeniv && !x.plus).length };      // muettes : masquées parce que le site ne donne pas l'information
}
function changerDeniv(id) {                                           // deux bornes croisées ne laisseraient rien : l'autre est levée
  const bas = +$("denivMin").value, haut = +$("denivMax").value; if (haut && bas > haut) { const autre = id === "denivMin" ? "denivMax" : "denivMin"; $(autre).value = "0"; garderReglage(autre, "0"); } montrerSorties();
}
function changerTri() { montrerPoint(); if ($("triSorties").value === "distance" && !pointDistances) { $("blocPoint").scrollIntoView({ block: "nearest" }); dire("Choisis d'où compter : ta position ou un lieu sur la carte."); } montrerSorties(); }
$("bVolet").onclick = () => { $("filtres").open = !$("filtres").open; $("bVolet").setAttribute("aria-expanded", $("filtres").open); montrerPoint(); };
$("bPointMoi").onclick = pointSurMoi; $("bPointCarte").onclick = choisirPoint; $("titrePoint").append(boutonInfo("distanceSorties"));
$("bPointOubli").onclick = () => { if (pointAvant) { changerPoint(pointAvant, false); pointAvant = null; montrerPoint(); } else changerPoint(null, false); };

/* --- 5. La liste --- */
function titrerBoutonSorties() { const p = !enTopos() && sitesEnPanne().length, r = !enTopos() && rechercheSorties; $("bSorties").textContent = p ? "Réessayer" : !r ? "Chercher" : $("lieuSorties").value === "ecran" ? "Chercher ici" : "Actualiser"; $("bSorties").disabled = !!r && Object.values(r.sites).every(s => s.cours); }
function montrerSites() {
  const r = rechercheSorties, z = $("sitesSorties"); z.replaceChildren(); if (!r) return; const debut = debutPeriode(r.jours).getTime();
  for (const [nom, s] of Object.entries(r.sites)) {
    const k = s.l.filter(x => !(x.date.getTime() < debut)).length, court = s.jours < r.jours ? " (sur " + s.jours + (s.jours > 1 ? " jours" : " jour") + " seulement)" : "", gardees = k + (k > 1 ? " gardées " : " gardée ") + heureDite(s.quand) + court;
    const d = el("div", nom + " : " + (s.cours ? s.quand ? gardees + ". Mise à jour…" : "recherche…" : s.souci ? s.souci + ". " + (s.quand ? "Affiché : " + gardees + "." : "Ses sorties manquent.") : k + (k > 1 ? " reçues " : " reçue ") + heureDite(s.quand) + (s.incomplet ? ". " + s.incomplet : "")));
    if (!s.cours && s.souci) d.className = "panne"; z.append(d);
  }
  if (!r.sites.Skitour) z.append(el("div", "Skitour : pas de clé dans ⚙ Réglages."));
}
function montrerSorties(arrivee = false) {                            // applique tri et filtres, sans rien redemander
  if (enTopos()) return montrerTopos();
  const r = rechercheSorties, debut = r && debutPeriode(r.jours).getTime(); toutesSorties = r ? Object.values(r.sites).flatMap(s => s.l).filter(x => !(x.date.getTime() < debut)) : [];
  const { l, muettes } = sortiesFiltrees(), sansPoint = l.filter(x => !x.pos).length; titrerBoutonSorties(); montrerSites(); $("bToutCarte").disabled = l.length === sansPoint;
  $("sorties").replaceChildren(...l.slice(0, MAX_SORTIES_LISTE).map(x => { const li = el("li"); li.dataset.sortie = x.site + x.id; li.append(ligneSortie(x)); return li; }));
  if (r) {
    const cours = Object.values(r.sites).some(s => s.cours), rien = cours && !toutesSorties.length;
    $("etatSorties").textContent = rien ? "Recherche " + r.lieu.nom + "…" : (l.length ? l.length + (l.length > 1 ? " sorties " : " sortie ") : "Aucune sortie ") + (l.length < toutesSorties.length ? "sur " + toutesSorties.length + " " : "") + r.lieu.nom + " depuis le " + debutPeriode(r.jours).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }).replace(/\.$/, "") + "."
      + (muettes ? " Masquées faute d'information : " + muettes + "." : "") + ($("triSorties").value === "distance" ? pointDistances ? " Distances à vol d'oiseau." : " Triées par date : choisis d'où compter les distances." : "") + (l.length > MAX_SORTIES_LISTE ? " Les " + MAX_SORTIES_LISTE + " premières sont dans la liste, toutes sont sur la carte." : "");
    const compte = [5, 4, 3, 2, 1].map(k => [NOTES[k][0].toLowerCase(), l.filter(x => x.note === k).length]).filter(x => x[1]).map(([t, k]) => k + " " + t + (k > 1 ? "s" : "")), sans = l.filter(x => !x.note).length; if (sans) compte.push(sans + " sans note");
    $("bilanSorties").textContent = l.length ? "Notes : " + compte.join(", ") + "." + (sansPoint ? " Sans point sur la carte : " + sansPoint + "." : "") : "";
  }
  sortiesSurCarte = l; if (arrivee && bulleSorties()) aRedessiner = true; else dessinerSorties(); if (surCarteSorties) titrerBarre();
}
function ligneSortie(x) {
  const a = el("a", null, "sortieLigne"), d = el("div"), p = el("span", noteDe(x)[0], "pastille"), km = kmSortie(x); a.href = x.lien; a.target = "_blank"; a.rel = "noopener"; p.style.background = noteDe(x)[1];
  d.append(el("b", x.titre), el("small", [isNaN(x.date) ? "date inconnue" : x.date.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }), x.ski ? "ski " + x.ski.texte : "", x.plus ? "D+ " + metres(x.plus) : "", km == null ? "" : "à\u00a0" + direKm(km)].filter(Boolean).join(", ")), el("small", [x.auteur, x.site + (x.note ? x.site === "Skitour" ? " (skiabilité " + x.note + ")" : " (conditions)" : "")].filter(Boolean).join(", "))); a.append(d, p); return a;
}

/* --- 6. Les sorties sur la carte, groupées quand leurs points se touchent --- */
let sortiesSurCarte = [], surCarteSorties = false, aRedessiner = false, placeListe = null; const LOGO_SORTIE = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="15" cy="4.500" r="1.800" fill="#fff" stroke="none"/><path d="M13 8 9 12l4 3-2 4M13 8l4 3h3M5 9l3 9M3 17l17 5"/></svg>', TAILLE_POINT = 36, ZOOM_POINTS_MAX = 15;
const bulleSorties = () => document.querySelector(".leaflet-popup .bulleSorties,.bulle3D .bulleSorties");
// Tant que deux points se touchent à l'écran, on les réunit ; le groupe se place au milieu des siens
function grouperSorties(l, zoom, taille = TAILLE_POINT) {
  let g = l.map(x => { const p = carte.project(x.pos, zoom); return { x: p.x, y: p.y, l: [x] }; });
  for (let encore = true; encore;) { encore = false; const suite = []; for (const a of g) { const b = suite.find(q => Math.hypot(q.x - a.x, q.y - a.y) < taille); if (!b) { suite.push(a); continue; } const n = b.l.length, m = a.l.length; b.x = (b.x * n + a.x * m) / (n + m); b.y = (b.y * n + a.y * m) / (n + m); b.l = [...b.l, ...a.l]; encore = true; } g = suite; }
  return g;
}
function dessinerSorties() {
  aRedessiner = false; groupeSorties.clearLayers(); if (enTopos()) return; const z = carte.getZoom();
  for (const g of grouperSorties(sortiesSurCarte.filter(x => x.pos), z)) {
    const x = g.l[0], seul = g.l.length === 1, e = el("div", seul ? null : g.l.length, "groupeSorties" + (seul ? " seule" : "")); if (seul) e.innerHTML = LOGO_SORTIE; if (seul) e.style.background = noteDe(x)[1];
    const m = L.marker(seul ? x.pos : carte.unproject([g.x, g.y], z), { icon: L.divIcon({ className: "", iconSize: [34, 34], html: e }), title: seul ? x.titre : g.l.length + " sorties", autoPanOnFocus: false, zIndexOffset: surCarteSorties ? 800 : 0 }).addTo(groupeSorties);
    m.on("click", () => { if (!seul && ecarterSorties(g.l)) return; L.popup({ minWidth: 230, maxWidth: Math.min(300, innerWidth - 100), maxHeight: 260, autoPanPaddingTopLeft: [8, 64], autoPanPaddingBottomRight: [52, 100] }).setLatLng(m.getLatLng()).setContent(bulleDe(g.l)).openOn(carte); });
  }
  if (surCarteSorties && pointDistances) L.marker(pointDistances, { interactive: false, icon: L.divIcon({ className: "", iconSize: [18, 18], html: el("div", null, "pointDistances") }) }).addTo(groupeSorties);
}
// Toucher un groupe rapproche la carte ; s'il ne peut plus se séparer, on donne la liste de ses sorties
function ecarterSorties(l) {
  const z = carte.getZoom(); if (z >= ZOOM_POINTS_MAX || grouperSorties(l, ZOOM_POINTS_MAX).length < 2) return false; const b = L.latLngBounds(l.map(x => x.pos));
  carte.setView(b.getCenter(), Math.min(ZOOM_POINTS_MAX, Math.max(z + 1, carte.getBoundsZoom(b, false, L.point(80, 200))))); return true;
}
function bulleDe(l) {
  const d = el("div", null, "bulleSorties"); [...l].sort(recentes).forEach(x => d.append(ligneSortie(x))); if (l.length === 1) { const a = el("a", "Ouvrir sur " + l[0].site, "ouvrirSortie"); a.href = l[0].lien; a.target = "_blank"; a.rel = "noopener"; d.append(a); } return d;
}
carte.on("zoomend", () => { if (carte.hasLayer(groupeSorties) && !enTopos() && sortiesSurCarte.length) dessinerSorties(); }); carte.on("popupclose", () => setTimeout(() => { if (aRedessiner && !bulleSorties()) dessinerSorties(); }));

/* --- « Voir sur la carte » depuis une fiche (topo, domaine de ski de fond) : la barre et la touche « Retour » ramènent à la fiche --- */
let ficheCarte = false; const finFicheCarte = () => { if (ficheCarte) { ficheCarte = false; cacherBarre(); } };
function revenirFicheCarte() { if (!ficheCarte) return false; finFicheCarte(); carte.closePopup(); ouvrirFeuille("pSorties"); return true; }
function ficheSurCarte(nom, montrerLieu) { if (!MOBILE.matches) return montrerLieu(); fermerFeuille(); montrerLieu(); ficheCarte = true; montrerBarre(couperMilieu(nom, 40), "‹ Retour à la fiche", revenirFicheCarte); }

/* --- 7. « Tout voir sur la carte », puis retour à la liste au même endroit --- */
const barreSorties = el("div"); { barreSorties.id = "barreSorties"; barreSorties.hidden = true; barreSorties.append(el("span"), el("button")); $("zoneCarte").append(barreSorties); }
function montrerBarre(texte, bouton, action) { barreSorties.firstChild.textContent = texte; barreSorties.lastChild.textContent = bouton; barreSorties.lastChild.onclick = action; barreSorties.hidden = false; document.body.classList.add("surSorties"); }
function cacherBarre() { barreSorties.hidden = true; document.body.classList.remove("surSorties"); }
function noterPlace() {                                               // la première sortie visible sert de repère : la liste peut s'allonger entre-temps
  const p = $("pSorties"), haut = p.getBoundingClientRect().top, li = p.scrollTop > 0 && [...$("sorties").children].find(x => x.getBoundingClientRect().bottom > haut); placeListe = { y: p.scrollTop, cle: li && li.dataset.sortie, ecart: li ? li.getBoundingClientRect().top - haut : 0 };
}
function revenirListe() {
  MOBILE.matches ? ouvrirFeuille("pSorties") : montrer("pSorties"); const p = $("pSorties"), q = placeListe; if (!q) return; p.scrollTop = q.y;
  const li = q.cle && [...$("sorties").children].find(x => x.dataset.sortie === q.cle); if (li) p.scrollTop += li.getBoundingClientRect().top - p.getBoundingClientRect().top - q.ecart;
}
function titrerBarre() { const l = sortiesSurCarte, k = l.filter(x => x.pos).length; montrerBarre(k + (k > 1 ? " sorties" : " sortie") + (k < l.length ? ", " + (l.length - k) + " sans point" : ""), "‹ Retour à la liste", retourSorties); }
function toutVoirSurCarte() {
  const l = sortiesSurCarte.filter(x => x.pos); if (!l.length) return; if (cadrage) return dire("Termine d'abord la zone hors ligne."); if (enDessin) basculerDessin(false); if (!rSorties.coche.checked) rSorties.coche.click();
  aPlat(); finFicheCarte(); if (MOBILE.matches) { noterPlace(); surCarteSorties = true; fermerFeuille(); titrerBarre(); }      // sur PC, la liste reste à côté de la carte
  carte.closePopup(); carte.fitBounds(L.latLngBounds(l.map(x => x.pos)), { ...(carte.getSize().y < 420 ? { paddingTopLeft: [30, 74], paddingBottomRight: [110, 76] } : { paddingTopLeft: [30, 80], paddingBottomRight: [66, 110] }), maxZoom: 13, animate: false });      // téléphone couché : moins de marge, sinon la carte part très loin dessinerSorties();
}
function quitterCarteSorties() { if (!surCarteSorties) return false; surCarteSorties = false; cacherBarre(); carte.closePopup(); dessinerSorties(); return true; }
function retourSorties() { if (choixPoint) { finChoixPoint(); return true; } if (!quitterCarteSorties()) return false; revenirListe(); return true; }      // aussi pour la touche « Retour » du téléphone
$("bToutCarte").onclick = toutVoirSurCarte;
// Un autre bouton de l'appli met fin à ce mode ; « Où aller » ramène à la liste, au même endroit
document.addEventListener("click", e => {
  const b = e.target.closest?.("#barre button,#bReglages,#bTracerMobile,#b3D"); if (!b || !surCarteSorties && !choixPoint && !ficheCarte) return; if (ficheCarte) { if (b.dataset.feuille === "pSorties") { e.stopPropagation(); revenirFicheCarte(); } else finFicheCarte(); return; }
  if (b.dataset.feuille === "pSorties") { e.stopPropagation(); return retourSorties(); } choixPoint = null; cacherBarre(); quitterCarteSorties();
}, true);
