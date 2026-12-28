/* ======================================================================
   17. SORTIES RÉCENTES de Camptocamp et Skitour : par massif, par zone, et selon la note donnée par l'auteur
   On affiche le titre, la date, l'auteur, la note et un lien : le récit se lit sur le site d'origine.
   Note commune de 1 à 5. Camptocamp : « conditions ». Skitour : « skiabilité ».
   ====================================================================== */
const MARGE_SORTIES = 4000, MAX_SORTIES_LISTE = 100;                 // mètres autour de la trace
const NOTES = { 5: ["Excellente", "#1b7837"], 4: ["Bonne", "#4d8a2f"], 3: ["Moyenne", "#b56a00"], 2: ["Mauvaise", "#c0182b"], 1: ["Très mauvaise", "#7a0019"] }, SANS_NOTE = ["Sans note", "#5b6773"];
const NOTE_C2C = { excellent: 5, good: 4, average: 3, poor: 2, awful: 1 }, noteDe = x => NOTES[x.note] || SANS_NOTE;
const groupeSorties = L.layerGroup(), rSorties = ligneCouche("sorties", "Sorties récentes sur la carte", oui => { oui ? groupeSorties.addTo(carte) : groupeSorties.remove(); }); if (rSorties.coche.checked) groupeSorties.addTo(carte);
let toutesSorties = [], infoSorties = "", numeroSorties = 0, formeSorties = null;
{ // massifs dans la liste, par région
  const regions = [["Alpes du Nord", c => c <= 12 || c === 14 || c === 15], ["Alpes du Sud", c => c === 13 || c >= 16 && c <= 23], ["Corse", c => c === 40 || c === 41], ["Pyrénées", c => c >= 64]];
  for (const [nom, f] of regions) { const g = el("optgroup"); g.label = nom; MASSIFS.filter(m => f(m[0])).sort((a, b) => a[1].localeCompare(b[1])).forEach(m => g.append(new Option(m[1], m[0]))); $("lieuSorties").append(g); }
  const l = el("label", "Clé Skitour (facultatif)"), c = el("input"), n = el("p", null, "note"); c.type = "password"; c.id = "cleSkitour"; c.autocomplete = "off"; c.style.width = "100%"; c.value = reglages.cleSkitour || "";
  let att, faite = c.value; const essayer = () => { clearTimeout(att); const v = reglages.cleSkitour; if (v && v !== faite) { faite = v; chercherSorties(); } };
  c.oninput = () => { garderReglage("cleSkitour", c.value.replace(/\s/g, "")); clearTimeout(att); att = setTimeout(essayer, 1200); }; c.onchange = () => { c.oninput(); essayer(); };       // gardée dès la frappe, puis essayée aussitôt
  n.textContent = "Skitour demande une clé gratuite : connecte-toi sur skitour.fr, ouvre la modification de ton profil, copie la clé et colle-la ici. Elle reste sur cet appareil et n'est envoyée qu'à Skitour. Camptocamp marche sans clé."; l.append(c); const t = el("button", "Tester Skitour"), z = el("div"); t.style.width = "100%"; t.id = "bTestSkitour"; t.onclick = () => testerSkitour(); z.id = "testSkitour"; z.hidden = true; $("blocCle").append(l, t, z, n);
  for (const id of ["joursSorties", "noteSorties", "skiSorties", "triSorties"]) { const defaut = id === "joursSorties" ? "15" : $(id).value; $(id).value = reglages[id] ?? defaut; $(id).onchange = () => { garderReglage(id, $(id).value); id === "joursSorties" ? toutesSorties.length && chercherSorties() : montrerSorties(); }; }
}
const jourIso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"), cadreSorties = L.polygon([], { color: "#14202e", weight: 2, dashArray: "6 6", fill: false, interactive: false });
function dansContour(p, contour) { let d = false; for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) { const [y1, x1] = contour[i], [y2, x2] = contour[j]; if (y1 > p.lat !== y2 > p.lat && p.lng < (x2 - x1) * (p.lat - y1) / (y2 - y1) + x1) d = !d; } return d; }
// « 1 jour » = depuis hier minuit, donc hier et aujourd'hui
const debutPeriode = jours => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - jours); return d; };
// Où chercher : { nom, bornes, contours } ; sans contour, tout le rectangle compte
function lieuChoisi() {
  const v = $("lieuSorties").value;
  if (v === "zone") return formeSorties && { nom: "dans la zone", bornes: L.latLngBounds(formeSorties), contours: [formeSorties] };
  if (v === "trace" && points.length > 1) { const b = L.latLngBounds(geometrie(points).map(p => [p[0], p[1]])), dy = MARGE_SORTIES / 111320, dx = dy / Math.cos(b.getCenter().lat * Math.PI / 180); return { nom: "à moins de " + MARGE_SORTIES / 1000 + " km de la trace", bornes: L.latLngBounds([b.getSouth() - dy, b.getWest() - dx], [b.getNorth() + dy, b.getEast() + dx]) }; }
  if (/^\d+$/.test(v)) { const m = MASSIFS.find(q => q[0] === +v), contours = m[2].map(c => { const l = []; for (let i = 0; i < c.length; i += 2) l.push([c[i + 1], c[i]]); return l; }); return { nom: "dans le massif " + m[1], massif: m[1], bornes: L.latLngBounds(contours.flat()), contours }; }
  return { nom: "à l'écran", bornes: carte.getBounds() };
}
const estDans = (lieu, p) => lieu.contours ? lieu.contours.some(c => dansContour(p, c)) : lieu.bornes.contains(p);
const niveauSki = t => { const m = /^([1-5])(?:\.(\d))?/.exec(t || ""); return m ? { texte: m[0], n: +m[1] } : null; };

async function sortiesCamptocamp(lieu, jours) {
  const M = L.CRS.EPSG3857, a = M.project(lieu.bornes.getSouthWest()), b = M.project(lieu.bornes.getNorthEast()), l = [];
  for (let page = 0; page < 4; page++) {                            // 100 par page, 400 au plus
    const rep = await fetch("https://api.camptocamp.org/outings?act=skitouring&pl=fr&limit=100&offset=" + page * 100 + "&bbox=" + [a.x, a.y, b.x, b.y].map(Math.round).join(",") + "&date=" + jourIso(debutPeriode(jours)) + "," + jourIso(new Date())); if (!rep.ok) throw new Error("ne répond pas (erreur " + rep.status + ")");
    const d = (await rep.json()).documents || []; for (const o of d) { const g = JSON.parse(o.geometry?.geom || "null"), t = o.locales?.[0]; if (g) l.push({ site: "Camptocamp", lettre: "C", id: o.document_id, lien: "https://www.camptocamp.org/outings/" + (+o.document_id), titre: t?.title || "Sortie", date: new Date(o.date_end + "T12:00"), auteur: o.author?.name, plus: o.height_diff_up, note: NOTE_C2C[o.condition_rating], ski: niveauSki(o.ski_rating), pos: M.unproject(L.point(g.coordinates)) }); }
    if (d.length < 100) break;
  }
  return l;
}
const reponsesSkitour = new Map();                                  // gardées 10 min : changer de filtre ou revenir sur un massif ne redemande rien
async function demanderSkitour(chemin, objet) {
  const cle = reglages.cleSkitour, k = cle + chemin, connue = reponsesSkitour.get(k); if (connue && Date.now() - connue.quand < 600000) return connue.j;
  // Android bloque les en-têtes ajoutés par une page : la coquille retire la clé de l'adresse et la met elle-même en en-tête
  const url = "https://skitour.fr/api/" + chemin, rep = await (window.Android ? fetch(url + "&cle=" + encodeURIComponent(cle)) : fetch(window.IPhone ? window.IPhone.skitour + chemin : url, { headers: { cle } }).catch(() => { throw new Error(window.IPhone ? "la demande est bloquée" : "le navigateur du PC bloque la demande, essaie dans l'appli Android"); }));
  const j = await rep.json().catch(() => null); if (j?.ERROR) throw new Error("demande refusée (« " + j.ERROR + " »), vérifie ta clé"); if (rep.status === 401 || rep.status === 403) throw new Error("clé refusée (erreur " + rep.status + ")"); if (!rep.ok) throw Object.assign(new Error("ne répond pas (erreur " + rep.status + ")"), { panne: rep.status }); if (objet ? !j?.id : !Array.isArray(j)) throw Object.assign(new Error("réponse illisible"), { panne: 1 });
  reponsesSkitour.set(k, { quand: Date.now(), j }); return j;
}
const mots = t => (t || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), jumelle = o => mots(o.titre) + "|" + jourSkitour(o);
// La date arrive en secondes, mais on accepte aussi des millisecondes ou un texte
function dateSkitour(o) { const n = +o.date; return new Date(n ? (n > 1e11 ? n : n * 1000) : o.date); }
function jourSkitour(o) { const d = dateSkitour(o); return isNaN(d) ? "?" : jourIso(d); }
// Position d'un sommet, quelle que soit la façon dont elle est écrite : [lat, lon], "lat,lon", { lat, lon }…
function positionSkitour(x) {
  if (!x || typeof x !== "object") return null; const q = x.latlon ?? x.latlng ?? x.coord ?? x.coords ?? x.gps ?? x;
  let c = Array.isArray(q) ? q : typeof q === "string" ? q.split(/[,; ]+/) : [q.lat ?? q.latitude ?? q[0], q.lon ?? q.lng ?? q.long ?? q.longitude ?? q[1]]; c = c.slice(0, 2).map(v => parseFloat(v)); if (c.length < 2 || c.some(v => !v)) return null;
  if (c[0] < 25 && c[1] > 35) c.reverse(); return Math.abs(c[0]) <= 90 && Math.abs(c[1]) <= 180 ? L.latLng(c[0], c[1]) : null;
}
const enListe = v => Array.isArray(v) ? v : v && typeof v === "object" ? (v.id || v.nom || v.sommet ? [v] : Object.values(v)) : [], sommetsDe = o => enListe(o.sommets ?? o.sommet).filter(x => x && typeof x === "object");
// Massifs de Skitour à interroger pour chaque massif de Météo-France : mots à retrouver dans leur nom
const VERS_SKITOUR = { 1: "chablais giffre faucigny", 2: "aravis bornes", 3: "blanc rouges", 4: "bauges", 5: "beaufortain", 6: "vanoise tarentaise grees beaufortain", 7: "chartreuse", 8: "belledonne", 9: "lauziere vanoise arves maurienne cerces", 10: "vanoise", 11: "vanoise maurienne cenis grees", 12: "rousses", 13: "thabor cerces", 14: "vercors", 15: "ecrins oisans taillefer rousses", 16: "ecrins pelvoux cerces", 17: "queyras escreins", 18: "devoluy", 19: "champsaur ecrins", 20: "parpaillon embrunais ubaye", 21: "ubaye", 22: "verdon ubaye provence", 23: "mercantour" };
function massifsSkitour(liste, lieu) {
  const b = lieu.bornes, touche = MASSIFS.filter(([id, nom, contours]) => lieu.massif ? nom === lieu.massif : contours.some(c => { for (let i = 0; i < c.length; i += 2) if (b.contains([c[i + 1], c[i]])) return true; const p = b.getCenter(); return dansContour(p, c.reduce((l, v, i) => (i % 2 ? l[l.length - 1][0] = v : l.push([0, v]), l), [])); }));
  const cles = new Set(touche.flatMap(([id]) => (VERS_SKITOUR[id] || (id < 60 ? "corse" : "pyrenees " + mots(MASSIFS.find(m => m[0] === id)[1]))).split(" ")));
  return liste.filter(m => mots(m.nom).split(" ").some(x => cles.has(x)));
}
// Le serveur de Skitour plante (erreur 500) sur certaines demandes : on essaie plusieurs écritures, et on garde celle qui marche
const saisonSkitour = () => { const d = new Date(); return d.getFullYear() + (d.getMonth() >= 8 ? 1 : 0); };
const ECRITURES = [["nombre et jours", (q, j) => "sorties?c=1&l=500&j=" + j + q], ["jours", (q, j) => "sorties?c=1&j=" + j + q], ["saison", q => "sorties?c=1&a=" + saisonSkitour() + q]]; let ecriture = 0;
async function listeSkitour(q, jours) {
  let erreur; for (let k = 0; k < ECRITURES.length; k++) { const e = (ecriture + k) % ECRITURES.length; try { const l = await demanderSkitour(ECRITURES[e][1](q, jours)); ecriture = e; return l; } catch (x) { erreur = x; if (!x.panne) throw x; } } throw erreur;
}
async function sortiesSkitour(lieu, periode) {
  const jours = Math.max(8, periode + 1);                           // au moins 8 jours : passer de 7 à 1, 2 ou 3 jours ne redemande rien
  const tout = new Map(), ajouter = l => l.forEach(o => tout.set(String(o.id), o)), alertes = [];
  let massifs = [], erreur; try { massifs = massifsSkitour(await demanderSkitour("massifs?t=1"), lieu); } catch (x) { if (!x.panne) throw x; erreur = x; }
  const rates = [], parMassif = massifs.length > 0 && massifs.length <= 6;
  if (parMassif) for (const m of massifs) try { ajouter(await listeSkitour("&m=" + encodeURIComponent(m.id), jours)); } catch (x) { if (!x.panne) throw x; erreur = x; rates.push(m.nom); }
  if (!parMassif || rates.length === massifs.length) for (let p = 1; p <= 4; p++) {      // grande zone ou panne : toute la France, page par page, puis on trie nous-mêmes
    try { const avant = tout.size, l = await listeSkitour(p > 1 ? "&p=" + p : "", jours); ajouter(l); erreur = null; if (l.length < 100 || tout.size === avant) break; } catch (x) { if (p === 1) throw erreur || x; alertes.push("Skitour : liste incomplète"); break; }
  } else if (rates.length) alertes.push("Skitour : " + rates.join(", ") + " ne répond pas");
  // Position : celle d'un sommet de la sortie ; si elle manque, on la cherche dans la liste des sommets du massif
  const l = [...tout.values()].map(o => ({ o, pos: sommetsDe(o).map(positionSkitour).find(Boolean) || null })), perdues = l.filter(x => !x.pos), memes = o => { const nom = mots(o.massif?.nom); return !!lieu.massif && (" " + nom + " ").includes(" " + mots(lieu.massif) + " "); };
  const ids = [...new Set(perdues.map(x => x.o.massif?.id).filter(Boolean))].slice(0, 6); if (ids.length) try {
    const parId = new Map(), parNom = new Map(); for (const q of await demanderSkitour("sommets?m=" + ids.join(","))) { const p = positionSkitour(q); if (!p) continue; parId.set(String(q.id), p); parNom.set(q.massif?.id + "|" + mots(q.sommet || q.nom), p); }
    for (const x of perdues) for (const q of sommetsDe(x.o)) x.pos ||= parId.get(String(q.id)) || parNom.get(x.o.massif?.id + "|" + mots(q.nom || q.sommet)) || null;
  } catch { /* elles restent dans la liste, sans point sur la carte */ }
  const gardees = l.filter(x => memes(x.o) || x.pos && estDans(lieu, x.pos)), sansLieu = l.filter(x => !x.pos && !memes(x.o)).length; if (sansLieu) alertes.push("Skitour : " + sansLieu + " sans position, non affichée" + (sansLieu > 1 ? "s" : ""));
  // La note (« skiabilité ») est dans un autre service : on la rattache par numéro ou par titre, à la même date
  const notes = new Map(); let recues = 0; const notesDe = [...new Set(gardees.map(x => x.o.massif?.id).filter(Boolean))].slice(0, 12);
  for (const m of notesDe) try { for (const o of await demanderSkitour("conditions?m=" + encodeURIComponent(m))) if (+o.skiabilite) { notes.set(jumelle(o), +o.skiabilite); notes.set("n" + o.id + "|" + jourSkitour(o), +o.skiabilite); } recues++; } catch { /* la sortie reste sans note */ }
  if (notesDe.length && !recues) alertes.push("Skitour : notes indisponibles");
  const sortie = gardees.map(({ o, pos }) => ({ site: "Skitour", lettre: "S", id: o.id, lien: "https://skitour.fr/sorties/" + (+o.id), titre: o.titre || "Sortie", date: dateSkitour(o), auteur: o.auteur?.pseudo, plus: parseInt(o.denivele) || 0, note: +o.skiabilite || notes.get("n" + o.id + "|" + jourSkitour(o)) || notes.get(jumelle(o)), ski: niveauSki(o.dif_ski), pos, garder: true }));
  sortie.alerte = alertes.join(". "); return sortie;
}
// Bouton « Tester Skitour » : essaie chaque demande et montre la réponse, sans jamais afficher la clé
async function testerSkitour() {
  const d = $("testSkitour"), ecrire = t => { d.append(el("div", t)); }; d.hidden = false; d.replaceChildren(); if (!reglages.cleSkitour) return ecrire("Colle d'abord ta clé."); ecrire("Version " + VERSION + ", clé de " + reglages.cleSkitour.length + " caractères"); reponsesSkitour.clear();
  const essai = async (nom, chemin) => { try { const l = await demanderSkitour(chemin); ecrire("✓ " + nom + " : " + l.length); return l; } catch (x) { ecrire("✗ " + nom + " : " + (x instanceof TypeError ? "pas de réseau" : x.message)); return null; } };
  const m = await essai("massifs", "massifs?t=1"), id = m?.find(x => /belledonne/i.test(x.nom))?.id ?? m?.[0]?.id ?? 1; if (m) ecrire("Belledonne = n° " + id);
  for (const [nom, f] of ECRITURES) await essai("massif, " + nom, f("&m=" + id, 7)); for (const [nom, f] of ECRITURES.slice(0, 2)) await essai("France, " + nom, f("", 7)); await essai("sans détails", "sorties?j=7&m=" + id); await essai("autour d'un point", "sorties?c=1&j=7&ll=45.2,5.9");
  // Forme de la première sortie : noms des champs et façon d'écrire la position
  const q = (await demanderSkitour(ECRITURES[ecriture][1]("&m=" + id, 7)).catch(() => []))[0]; if (q) { const m1 = sommetsDe(q)[0], court = v => (JSON.stringify(v) ?? "absent").slice(0, 140); ecrire("Champs : " + Object.keys(q).join(", ")); ecrire("Date : " + court(q.date)); ecrire("Massif : " + court(q.massif)); ecrire("Sommets : " + court(q.sommets)); ecrire("Position lue : " + (positionSkitour(m1) ? "oui" : "non")); }
  const so = await essai("sommets", "sommets?m=" + id); if (so?.[0]) ecrire("Sommet : " + JSON.stringify(so[0]).slice(0, 140));
  try { const f = await sortiesSkitour({ massif: "Belledonne", ...(() => { const c = MASSIFS.find(x => x[0] === 8)[2].map(c => { const l = []; for (let i = 0; i < c.length; i += 2) l.push([c[i + 1], c[i]]); return l; }); return { contours: c, bornes: L.latLngBounds(c.flat()) }; })() }, 7); ecrire("Recherche Belledonne : " + f.length + " gardées, " + f.filter(x => x.pos).length + " placées, " + f.filter(x => x.note).length + " notées" + (f.alerte ? ". " + f.alerte : "")); } catch (x) { ecrire("Recherche Belledonne : " + x.message); }
  const k = await essai("notes", "conditions?m=" + id); if (k) ecrire("dont notées : " + k.filter(x => +x.skiabilite).length); ecrire("Test fini. Envoie une capture de cette liste.");
}
function cadrerMassif(lieu) { const bas = MOBILE.matches && $("panneau").classList.contains("ouvert") ? Math.max(10, carte.getContainer().getBoundingClientRect().bottom - $("panneau").getBoundingClientRect().top) : 10, z = Math.min(12, Math.max(9, carte.getBoundsZoom(lieu.bornes, false, L.point(20, Math.min(74 + bas, carte.getSize().y - 60))))); carte.setView(carte.unproject(carte.project(lieu.bornes.getCenter(), z).add([0, (bas - 64) / 2]), z), z); }      // cadré au-dessus de la feuille, sans trop dézoomer
async function chercherSorties() {
  if (enTopos()) return chercherTopos();
  const lieu = lieuChoisi(), etat = $("etatSorties"); if (!lieu) return dessinerZoneSorties(); const n = ++numeroSorties, jours = +$("joursSorties").value;
  if (lieu.bornes.getNorth() - lieu.bornes.getSouth() > 2.5) { toutesSorties = []; montrerSorties(); etat.textContent = "Zone trop grande : zoome ou choisis un massif."; return; }
  toutesSorties = []; montrerSorties(); etat.textContent = "Recherche " + lieu.nom + "…"; cadreSorties.remove(); if (lieu.contours) cadreSorties.setLatLngs(lieu.contours.map(c => [c])).addTo(carte);
  if (lieu.massif) cadrerMassif(lieu);
  const sites = [["Camptocamp", sortiesCamptocamp], ...(reglages.cleSkitour ? [["Skitour", sortiesSkitour]] : [])], res = await Promise.allSettled(sites.map(([, f]) => f(lieu, jours))); if (n !== numeroSorties) return;
  const debut = debutPeriode(jours).getTime(); toutesSorties = res.flatMap(x => x.value || []).filter(x => (x.garder || x.pos && estDans(lieu, x.pos)) && !(x.date.getTime() < debut));
  const soucis = !navigator.onLine ? ["Il faut du réseau"] : sites.flatMap(([q], i) => res[i].status === "rejected" ? [q + " : " + (res[i].reason instanceof TypeError ? "ne répond pas" : res[i].reason.message)] : res[i].value.alerte ? [res[i].value.alerte] : []); if (!reglages.cleSkitour) soucis.push("Pour Skitour, colle ta clé dans ⚙ Réglages");
  infoSorties = [lieu.nom + " depuis le " + debutPeriode(jours).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }).replace(/\.$/, "") + (sites.length > 1 ? " (" + sites.map(([q]) => q + " " + toutesSorties.filter(x => x.site === q).length).join(", ") + ")" : ""), ...soucis].join(". "); montrerSorties(true);
  if (toutesSorties.length && !rSorties.coche.checked) rSorties.coche.click();             // on montre ce qu'on vient de trouver
}
function montrerSorties(fini = toutesSorties.length > 0) {           // applique les filtres, sans rien redemander
  if (enTopos()) return montrerTopos();
  const note = +$("noteSorties").value, ski = +$("skiSorties").value, parNote = $("triSorties").value === "note";
  const okNote = x => !note || x.note && (note > 0 ? x.note >= note : x.note <= 2), okSki = x => ski === 9 || x.ski && x.ski.n <= ski, l = toutesSorties.filter(x => okNote(x) && okSki(x)).sort((a, b) => (parNote ? (b.note || 0) - (a.note || 0) : 0) || (+b.date || 0) - (+a.date || 0));
  $("sorties").replaceChildren(...l.slice(0, MAX_SORTIES_LISTE).map(x => { const li = el("li"); li.append(ligneSortie(x)); return li; })); groupeSorties.clearLayers();
  if (fini) {
    const compte = [5, 4, 3, 2, 1].map(k => [NOTES[k][0].toLowerCase(), l.filter(x => x.note === k).length]).filter(x => x[1]).map(([t, k]) => k + " " + t + (k > 1 ? "s" : "")).join(", "), sans = l.filter(x => !x.note).length, ecartees = toutesSorties.filter(x => note && !x.note || ski !== 9 && !x.ski).length;
    $("etatSorties").textContent = (l.length ? l.length + (l.length > 1 ? " sorties " : " sortie ") : "Aucune sortie ") + (l.length < toutesSorties.length ? "sur " + toutesSorties.length + " " : "") + infoSorties + "." + (compte ? " Notes : " + compte + (sans ? ", " + sans + " sans note" : "") + "." : "") + (l.some(x => !x.pos) ? " Sans point sur la carte : " + l.filter(x => !x.pos).length + "." : "") + (ecartees ? " Masquées faute de note ou de niveau : " + ecartees + "." : "") + (l.length > MAX_SORTIES_LISTE ? " Liste limitée aux " + MAX_SORTIES_LISTE + " premières." : "");
  }
  // plusieurs sorties au même endroit : une seule pastille, avec leur nombre et la couleur de la plus récente
  const lieux = new Map(); for (const x of l) { if (!x.pos) continue; const k = x.pos.lat.toFixed(4) + "," + x.pos.lng.toFixed(4); if (!lieux.has(k)) lieux.set(k, []); lieux.get(k).push(x); }
  for (const t of lieux.values()) { t.sort((a, b) => b.date - a.date); const i = L.divIcon({ className: "", iconSize: [24, 24], html: '<div class="sortie" style="background:' + noteDe(t[0])[1] + '">' + (t.length > 1 ? t.length : t[0].lettre) + "</div>" });
    L.marker(t[0].pos, { icon: i, title: t[0].titre, autoPanOnFocus: false }).bindPopup(() => { const d = el("div"); t.slice(0, 4).forEach(x => d.append(ligneSortie(x))); if (t.length > 4) d.append(el("small", "et " + (t.length - 4) + " autres dans la liste")); return d; }, { minWidth: 240, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 84] }).addTo(groupeSorties); }
}
function ligneSortie(x) {
  const a = el("a", null, "sortieLigne"), d = el("div"), p = el("span", noteDe(x)[0], "pastille"); a.href = x.lien; a.target = "_blank"; a.rel = "noopener"; p.style.background = noteDe(x)[1];
  d.append(el("b", x.titre), el("small", [isNaN(x.date) ? "date inconnue" : x.date.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }), x.ski ? "ski " + x.ski.texte : "", x.plus ? "D+ " + metres(x.plus) : ""].filter(Boolean).join(", ")), el("small", [x.auteur, x.site].filter(Boolean).join(", "))); a.append(d, p); return a;
}
/* Topos de Skitour : liste par massif et fiche de chaque topo, gardées dans le téléphone (30 jours) pour rester lisibles sans réseau.
   Textes sous licence CC BY-SA 4.0 : l'auteur et le lien vers skitour.fr sont toujours affichés. */
const enTopos = () => reglages.genreSorties === "topos", DUREE_TOPOS = 30 * 86400000, VERSANTS = { SW: "SO", W: "O", NW: "NO" }; let tousTopos = [], infoTopos = "";
async function gardeOuDemande(cle, demander) {                        // réserve d'abord ; périmée, elle ne sert que si Skitour ne répond pas
  const g = await reserve.lire("fichiers", cle).catch(() => null); if (g && Date.now() - g.quand < DUREE_TOPOS) return g.v;
  try { const v = await demander(); reserve.ecrire("fichiers", cle, { quand: Date.now(), v }).catch(() => {}); return v; } catch (e) { if (g) return g.v; throw e; }
}
const sommetsDuMassif = id => gardeOuDemande("topos-sommets2-" + id, async () => (await demanderSkitour("sommets?m=" + encodeURIComponent(id))).map(x => { const p = positionSkitour(x), nom = texteSimple(x.sommet || x.nom); return p && nom ? { nom, alt: +x.altitude || 0, lat: p.lat, lng: p.lng } : null; }).filter(Boolean));
// Un topo s'appelle « Sommet, itinéraire » : on cherche le sommet au nom le plus long qui commence ce titre
const sansArticle = t => mots(t).replace(/^(le|la|les|l|un|une) /, "");
function sommetDuTitre(titre, l) { const t = sansArticle(titre) + " "; let m = null, long = 0; for (const x of l) { const n = sansArticle(x.nom); if (n.length > 2 && n.length > long && t.startsWith(n + " ")) { m = x; long = n.length; } } if (m) return m; const u = " " + t; for (const x of l) { const n = sansArticle(x.nom); if (n.length > 5 && n.length > long && u.includes(" " + n + " ")) { m = x; long = n.length; } } return m; }
/* Aperçu du topo ouvert : départ, sommets et trace GPX, sur la carte et en 3D, sans rien ajouter aux traces */
const groupeTopo = L.layerGroup().addTo(carte), COULEUR_TOPO = "#7b2fd0"; let apercuTopo = null;
function lireGPX(texte) { const d = new DOMParser().parseFromString(texte, "text/xml"), f = (b, p) => [...d.getElementsByTagNameNS("*", b)].map(t => [...t.getElementsByTagNameNS("*", p)].map(q => [parseFloat(q.getAttribute("lat")), parseFloat(q.getAttribute("lon"))]).filter(q => q.every(Number.isFinite))).filter(l => l.length > 1), l = f("trkseg", "trkpt"); return l.length ? l : f("rte", "rtept"); }
function repereTopo(p) { const e = el("div", null, "repereTopo " + p.genre); e.append(el("i"), el("span", p.nom)); return e; }
function effacerApercu() { apercuTopo = null; groupeTopo.clearLayers(); }
// Itinéraires de ski de rando de l'IGN autour du départ et du sommet, pour un topo sans trace
const itinerairesAutour = (id, reperes) => { const b = L.latLngBounds(reperes.map(p => p.pos)), my = Math.max(.008, (b.getNorth() - b.getSouth()) * .25), mx = Math.max(.011, (b.getEast() - b.getWest()) * .25), zone = [b.getWest() - mx, b.getSouth() - my, b.getEast() + mx, b.getNorth() + my].map(v => +v.toFixed(4)); return gardeOuDemande("topo-ign-" + id, async () => (await RESEAUX.ski.charger(zone)).lignes.map(l => l.coords.map(p => [+p[1].toFixed(5), +p[0].toFixed(5)]))); };
const urlGpx = v => { const u = typeof v === "string" ? v.trim().replace(/^\/(?!\/)/, "https://skitour.fr/").replace(/^http:/, "https:").replace("//www.skitour.fr/", "//skitour.fr/") : ""; return /^https:\/\/skitour\.fr\/\S+gpx/i.test(u) ? u : null; };
// Sorties faites sur ce topo et publiées avec leur GPX : les plus récentes d'abord
async function tracesSorties(id) {
  const l = await gardeOuDemande("topo-sorties-" + id, async () => { let q = await demanderSkitour("sorties?t=" + (+id) + "&g=1&l=20").catch(() => []); if (!q.length) q = await demanderSkitour("sorties?t=" + (+id) + "&g=1&l=20&j=5000"); return q.map(x => ({ id: x.id, date: dateSkitour(x).getTime(), auteur: x.auteur?.pseudo, titre: texteSimple(x.titre) })); });
  return [...l].sort((a, b) => b.date - a.date).slice(0, 5).map(x => ({ nom: "Sortie" + (isNaN(x.date) ? "" : " du " + new Date(x.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })) + (x.auteur ? ", " + x.auteur : ""), source: "Trace GPX d'une sortie faite sur ce topo, skitour.fr.", lire: async () => { const o = await gardeOuDemande("sortie-" + x.id, () => demanderSkitour("sortie/" + (+x.id) + "?t=1", true).then(q => ({ id: q.id, gpx: q.gpx }))), u = urlGpx(o.gpx); if (!u) throw new Error("sans gpx"); return lireGPX(await lireTraceTopo("s" + x.id, u)); } }));
}
// Itinéraires de Camptocamp vers le même sommet, dont le tracé a été dessiné
async function tracesC2C(id, sommet) {
  const l = await gardeOuDemande("topo-c2c-" + id, async () => { const p = L.CRS.EPSG3857.project(sommet.pos), d = 3500, rep = await fetch("https://api.camptocamp.org/routes?act=skitouring&pl=fr&limit=60&bbox=" + [p.x - d, p.y - d, p.x + d, p.y + d].map(Math.round).join(",")); if (!rep.ok) throw new Error(rep.status); return (await rep.json()).documents.filter(x => x.geometry?.has_geom_detail).map(x => ({ id: x.document_id, avant: x.locales?.[0]?.title_prefix || "", titre: x.locales?.[0]?.title || "", ski: x.ski_rating })); });
  const n = sansArticle(sommet.nom); return l.filter(x => { const a = sansArticle(x.avant); return a.length > 2 && (a.includes(n) || n.includes(a)); }).slice(0, 5).map(x => ({ nom: "Camptocamp : " + [x.titre, x.ski && "ski " + x.ski].filter(Boolean).join(", "), source: "Itinéraire Camptocamp vers le même sommet, licence CC BY-SA 3.0. Ce n'est pas forcément celui du topo.", lien: "https://www.camptocamp.org/routes/" + x.id, lire: () => gardeOuDemande("c2c-trace-" + x.id, async () => { const rep = await fetch("https://api.camptocamp.org/routes/" + x.id); if (!rep.ok) throw new Error(rep.status); const g = JSON.parse((await rep.json()).geometry.geom_detail); return (g.type === "MultiLineString" ? g.coordinates : [g.coordinates]).map(q => q.map(([a, b]) => { const c = L.CRS.EPSG3857.unproject(L.point(a, b)); return [+c.lat.toFixed(6), +c.lng.toFixed(6)]; })); }) }));
}
function montrerApercu(id, reperes, lignes, autour = []) {
  groupeTopo.clearLayers(); const b = L.latLngBounds([]); for (const l of autour) { L.polyline(l, { color: "#fff", weight: 6, opacity: .8, interactive: false }).addTo(groupeTopo); L.polyline(l, { color: COULEUR_TOPO, weight: 3, dashArray: "7 6", interactive: false }).addTo(groupeTopo); } for (const l of lignes) { L.polyline(l, { color: "#fff", weight: 8, opacity: .9, interactive: false }).addTo(groupeTopo); L.polyline(l, { color: COULEUR_TOPO, weight: 4, interactive: false }).addTo(groupeTopo); b.extend(l); }
  for (const p of reperes) { b.extend(p.pos); L.marker(p.pos, { interactive: false, zIndexOffset: 900, icon: L.divIcon({ className: "", iconSize: [0, 0], html: repereTopo(p) }) }).addTo(groupeTopo); } apercuTopo = b.isValid() ? { id, reperes, lignes, autour, bornes: b } : null;
}
function cadrerApercu(feuille) { if (!apercuTopo) return; const h = feuille && MOBILE.matches ? Math.max(0, carte.getContainer().getBoundingClientRect().bottom - $("panneau").getBoundingClientRect().top) : 0; carte.fitBounds(apercuTopo.bornes, { paddingTopLeft: [40, 90], paddingBottomRight: [60, Math.min(h, carte.getSize().y - 200) + 30], maxZoom: 15, animate: false }); }
const toposDuMassif = id => gardeOuDemande("topos-" + id, async () => {
  const l = new Map(); for (let p = 1; p <= 8; p++) { const avant = l.size, q = await demanderSkitour("topos?m=" + encodeURIComponent(id) + (p > 1 ? "&p=" + p : "")); q.forEach(t => l.set(String(t.id), t)); if (q.length < 100 || l.size === avant) break; } return [...l.values()];
});
async function chercherTopos() {
  const lieu = lieuChoisi(), etat = $("etatSorties"); if (!lieu) return dessinerZoneSorties(); const n = ++numeroSorties; tousTopos = []; infoTopos = ""; montrerTopos(); cadreSorties.remove();
  if (!reglages.cleSkitour) { etat.textContent = "Les topos demandent une clé Skitour gratuite : colle-la dans ⚙ Réglages."; return; }
  if (lieu.bornes.getNorth() - lieu.bornes.getSouth() > 2.5) { etat.textContent = "Zone trop grande : zoome ou choisis un massif."; return; }
  etat.textContent = "Recherche des topos " + lieu.nom + "…"; if (lieu.contours) cadreSorties.setLatLngs(lieu.contours.map(c => [c])).addTo(carte); if (lieu.massif) cadrerMassif(lieu);
  try {
    const massifs = massifsSkitour(await gardeOuDemande("topos-massifs", () => demanderSkitour("massifs?t=1")), lieu); if (massifs.length > 6) { etat.textContent = "Trop de massifs à la fois : zoome ou choisis un massif."; return; }
    const [lots, pics] = await Promise.all([Promise.allSettled(massifs.map(m => toposDuMassif(m.id))), Promise.all(massifs.map(m => sommetsDuMassif(m.id).catch(() => [])))]), sommetsConnus = pics.flat(); if (n !== numeroSorties) return; const rates = massifs.filter((m, i) => lots[i].status === "rejected"); if (rates.length && rates.length === massifs.length) throw lots.find(x => x.status === "rejected").reason;
    const vus = new Map(); for (const t of lots.flatMap(x => x.value || [])) { const pos = positionSkitour(t.depart), som = sommetDuTitre(t.nom, sommetsConnus); if (pos && estDans(lieu, pos) || som && estDans(lieu, L.latLng(som.lat, som.lng)) || lieu.massif && mots(t.massif?.nom) === mots(lieu.massif)) vus.set(String(t.id), { id: t.id, titre: texteSimple(t.nom) || "Topo", pos, som, plus: parseInt(t.denivele) || 0, ski: niveauSki(t.dif_ski), expo: t.expo, versant: t.orientation || "", depart: texteSimple(t.depart?.nom), massif: t.massif?.nom, trace: !!t.gpx && String(t.gpx) !== "0" }); }
    tousTopos = [...vus.values()]; infoTopos = lieu.nom + (rates.length ? ". Ne répond pas : " + rates.map(m => m.nom).join(", ") : ""); montrerTopos(); if (tousTopos.length && !rSorties.coche.checked) rSorties.coche.click();
  } catch (e) { if (n === numeroSorties) etat.textContent = "Skitour : " + (!navigator.onLine ? "il faut du réseau la première fois" : e instanceof TypeError ? "ne répond pas" : e.message) + "."; }
}
function montrerTopos() {
  const ski = +$("skiSorties").value, v = $("versantTopos").value, l = tousTopos.filter(t => (ski === 9 || t.ski && t.ski.n <= ski) && (!v || t.versant.toUpperCase().split(/[^A-Z]+/).includes(v))).sort((a, b) => a.titre.localeCompare(b.titre, "fr"));
  $("sorties").replaceChildren(...l.slice(0, MAX_SORTIES_LISTE).map(t => { const li = el("li"); li.append(ligneTopo(t)); return li; })); groupeSorties.clearLayers();
  if (infoTopos) $("etatSorties").textContent = (l.length ? l.length + (l.length > 1 ? " topos " : " topo ") : "Aucun topo ") + (l.length < tousTopos.length ? "sur " + tousTopos.length + " " : "") + infoTopos + "." + (l.length > MAX_SORTIES_LISTE ? " Les " + MAX_SORTIES_LISTE + " premiers sont dans la liste, tous sont sur la carte." : "");
  const lieux = new Map(); for (const t of l) { const ou = t.som || t.pos; if (!ou) continue; const k = ou.lat.toFixed(4) + "," + ou.lng.toFixed(4); if (!lieux.has(k)) lieux.set(k, []); lieux.get(k).push(t); }
  for (const q of lieux.values()) L.marker(q[0].som ? [q[0].som.lat, q[0].som.lng] : q[0].pos, { icon: L.divIcon({ className: "", iconSize: [24, 24], html: '<div class="sortie" style="background:#6b35a0">' + (q.length > 1 ? q.length : "T") + "</div>" }), title: q[0].som?.nom || q[0].depart || q[0].titre, autoPanOnFocus: false }).bindPopup(() => { const d = el("div", null, "listeTopos"); if (q[0].som) d.append(el("b", q[0].som.nom + (q[0].som.alt ? " (" + metres(q[0].som.alt) + ")" : ""))); else if (q[0].depart) d.append(el("b", "Départ : " + q[0].depart)); q.forEach(t => d.append(ligneTopo(t))); return d; }, { minWidth: 240, maxHeight: 260, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 84] }).addTo(groupeSorties);
}
function ligneTopo(t) {
  const a = el("button", null, "sortieLigne"), d = el("div"); d.append(el("b", t.titre), el("small", [t.ski ? "ski " + t.ski.texte : "", t.plus ? "D+ " + metres(t.plus) : "", t.versant ? "versant " + (VERSANTS[t.versant] || t.versant) : "", t.som && t.depart ? "départ " + t.depart : "", t.trace ? "avec trace" : ""].filter(Boolean).join(", "))); a.append(d); a.onclick = () => ouvrirTopo(t); return a;
}
const lireTraceTopo = (id, gpx) => gardeOuDemande("topo-gpx-" + id, async () => { const q = await fetch(gpx); if (!q.ok) throw new Error(q.status); return q.text(); }); let numeroTopo = 0; const texteSimple = t => { const d = new DOMParser().parseFromString(String(t || "").replace(/<br\s*\/?>|<\/p>/gi, "\n"), "text/html"); return d.body.textContent.trim(); };
function fermerTopo() { numeroTopo++; $("detailTopo").hidden = true; $("blocSorties").hidden = false; effacerApercu(); }
async function ouvrirTopo(t) {
  if (enDessin) return; carte.closePopup(); MOBILE.matches ? ouvrirFeuille("pSorties") : montrer("pSorties"); const n = ++numeroTopo, d = $("detailTopo"), rang = el("div", null, "rang"), dl = el("dl"), corps = el("div"), lien = "https://skitour.fr/topos/" + (+t.id); $("blocSorties").hidden = true; d.hidden = false; $("pSorties").scrollTop = 0;
  const ret = el("button", "‹ Liste des topos"); ret.onclick = fermerTopo; const fiche = (k, v) => v && dl.append(el("dt", k), el("dd", String(v))); fiche("Ski", t.ski && t.ski.texte + (t.expo ? ", exposition E" + t.expo : "")); fiche("Dénivelé", t.plus && metres(t.plus)); fiche("Versant", VERSANTS[t.versant] || t.versant); fiche("Départ", t.depart);
  const rep = [...(t.pos ? [{ genre: "depart", nom: t.depart || "Départ", pos: t.pos }] : []), ...(t.som ? [{ genre: "sommet", nom: t.som.nom, pos: L.latLng(t.som.lat, t.som.lng) }] : [])], b3 = el("button", "Voir en 3D", "fort"), bc = el("button", "Voir sur la carte"); b3.onclick = () => { fermerFeuille(); cadrerApercu(); ouvrir3D(); }; bc.onclick = () => { fermerFeuille(); cadrerApercu(); };
  montrerApercu(t.id, rep, []); cadrerApercu(true); b3.disabled = bc.disabled = !apercuTopo; rang.append(b3, bc); corps.append(el("p", "Chargement du topo…")); d.replaceChildren(ret, el("h2", t.titre), dl, rang, corps);
  const source = q => { const p = el("p", null, "note"), a = el("a", "Voir sur skitour.fr"); a.href = lien; a.target = "_blank"; a.rel = "noopener"; p.append("Topo" + (q?.auteur?.pseudo ? " de " + q.auteur.pseudo : "") + ", skitour.fr, licence CC BY-SA 4.0. ", a); return p; };
  try {
    let choisie = null, bAjout; const q = await gardeOuDemande("topo-" + t.id, () => demanderSkitour("topo/" + (+t.id) + "?t=1", true)); if (n !== numeroTopo) return; corps.replaceChildren();
    const gpx = urlGpx(q.gpx); { const b = el("button", "Ajouter à mes traces"); bAjout = b; b.disabled = true; b.onclick = async () => { if (!choisie) return; const x = '<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>' + choisie.lignes.flat().map(p => '<trkpt lat="' + p[0] + '" lon="' + p[1] + '"/>').join("") + "</trkseg></trk></gpx>"; if (await importerGPX([{ name: (texteSimple(q.nom) || t.titre) + ".gpx", text: async () => x }])) fermerTopo(); }; rang.append(b); }
    const vus = sommetsDe(q).map(x => ({ genre: "sommet", nom: x.nom, pos: positionSkitour(x) })).filter(x => x.nom && x.pos), dep = positionSkitour(q.depart) || t.pos, reperes = [...(dep ? [{ genre: "depart", nom: q.depart?.nom || t.depart || "Départ", pos: dep }] : []), ...(vus.length ? vus : rep.filter(x => x.genre === "sommet"))]; montrerApercu(t.id, reperes, []); cadrerApercu(true); b3.disabled = bc.disabled = !apercuTopo;
    const recadrer = () => { if (n === numeroTopo && $("vue3D").hidden && !$("detailTopo").hidden) cadrerApercu($("panneau").classList.contains("ouvert") || !MOBILE.matches); }; setTimeout(recadrer, 350);      // une fois l'encadré à sa vraie hauteur
    const etatTrace = el("p", "Recherche d'une vraie trace…", "note"), choix = el("div", null, "choixTrace"); corps.append(etatTrace, choix); let numeroTrace = 0;
    const la = () => n === numeroTopo, montrerTraceTopo = async x => {
      const k = ++numeroTrace; for (const b of choix.children) b.setAttribute("aria-pressed", b.trace === x); etatTrace.textContent = "Chargement de la trace…";
      try { const l = (await x.lire()).filter(q => q.length > 1); if (!la() || k !== numeroTrace) return true; if (!l.length) throw new Error("vide"); choisie = { lignes: l }; bAjout.disabled = false; montrerApercu(t.id, reperes, l); recadrer(); etatTrace.replaceChildren("En violet. " + x.source + " "); if (x.lien) { const a = el("a", "Voir l'itinéraire"); a.href = x.lien; a.target = "_blank"; a.rel = "noopener"; etatTrace.append(a); } if (carte3D) habiller3DTopo(true); return true; }
      catch { if (la() && k === numeroTrace) etatTrace.textContent = "Cette trace ne répond pas."; return false; }
    }, proposer = async l => { if (!la() || !l.length) return false; choix.append(...l.map(x => { const b = el("button", x.nom); b.trace = x; b.onclick = () => montrerTraceTopo(x); return b; })); for (const x of l) if (await montrerTraceTopo(x)) return true; choix.replaceChildren(); return false; };
    (async () => {                                                   // du plus sûr au moins sûr : le topo, ses sorties, Camptocamp, puis les lignes de l'IGN
      const pic = reperes.find(x => x.genre === "sommet"), l1 = gpx ? [{ nom: "Trace du topo", source: "Trace GPX du topo, skitour.fr.", lire: async () => lireGPX(await lireTraceTopo(t.id, gpx)) }] : [];
      if (await proposer(l1)) return; if (await proposer(await tracesSorties(t.id).catch(() => []))) return; if (pic && await proposer(await tracesC2C(t.id, pic).catch(() => []))) return; if (!la()) return;
      etatTrace.textContent = "Pas de vraie trace pour ce topo. Recherche des itinéraires IGN…"; const l = reperes.length ? await itinerairesAutour(t.id, reperes).catch(() => null) : []; if (!la()) return;
      if (l?.length) { montrerApercu(t.id, reperes, [], l); recadrer(); if (carte3D) habiller3DTopo(); } etatTrace.textContent = "Aucune vraie trace trouvée, ni sur Skitour ni sur Camptocamp. " + (l?.length ? "En pointillé : les itinéraires de ski de rando de l'IGN autour. Ce n'est pas forcément celui du topo." : l ? "L'IGN n'a pas d'itinéraire de ski de rando ici." : "L'IGN ne répond pas.");
    })();
    const so = sommetsDe(q).filter(x => x.nom); if (so.length) corps.append(el("p", "Sommet" + (so.length > 1 ? "s" : "") + " : " + so.map(x => x.nom + (+x.altitude ? " (" + metres(+x.altitude) + ")" : "")).join(", ")));
    const partie = (titre, texte) => { texte = texteSimple(texte); if (texte) corps.append(el("h2", titre), el("p", texte)); }; partie("Accès", q.depart?.acces); partie("Présentation", q.presentation); partie("Itinéraire", q.itineraire); partie("Remarques", q.remarques); partie("Matériel", q.materiel);
    for (const v of enListe(q.variantes)) { const f = el("details"); f.append(el("summary", "Variante : " + (v.nom || "sans nom") + (v.ski ? ", ski " + v.ski : "")), el("p", texteSimple(v.description))); corps.append(f); } corps.append(source(q));
  } catch (e) { if (n === numeroTopo) corps.replaceChildren(el("p", !navigator.onLine ? "Sans réseau, et ce topo n'a pas encore été ouvert." : "Skitour ne répond pas pour ce topo."), source()); }
}
function reglerGenre() { $("pSorties").classList.toggle("topos", enTopos()); $("pSorties").classList.toggle("fond", enFond()); for (const b of $("genreSorties").children) b.setAttribute("aria-pressed", b.dataset.genre === (enFond() ? "fond" : enTopos() ? "topos" : "sorties")); }
for (const b of $("genreSorties").children) b.onclick = () => { effacerApercu(); garderReglage("genreSorties", b.dataset.genre); reglerGenre(); numeroSorties++; if (enFond()) { if (!rFond.coche.checked) rFond.coche.click(); else chargerFond(); return; } if (enTopos() ? tousTopos.length : toutesSorties.length) montrerSorties(); else { $("sorties").replaceChildren(); groupeSorties.clearLayers(); $("etatSorties").textContent = "Choisis un massif ou une zone, puis « Chercher »."; } };
$("versantTopos").onchange = () => montrerTopos(); setTimeout(reglerGenre);
$("bSorties").onclick = () => chercherSorties();
$("lieuSorties").onchange = () => { const v = $("lieuSorties").value; formeSorties = null; cadreSorties.remove(); if (v === "trace" && points.length < 2) { $("lieuSorties").value = "ecran"; return dire("Ouvre d'abord une trace."); } chercherSorties(); };
function dessinerZoneSorties() { if (enDessin) basculerDessin(false); if (cadrage) return dire("Termine d'abord la zone hors ligne."); fermerFeuille(); dessinSorties = true; gesteZone(); dire("Entoure la zone avec un doigt. Deux doigts déplacent la carte."); }
function finZoneSorties() { dessinSorties = false; montrerContour(null); gesteZone(); MOBILE.matches ? ouvrirFeuille("pSorties") : montrer("pSorties"); }
function zoneSortiesFaite(contour) { formeSorties = contour; finZoneSorties(); chercherSorties(); }
function annulerZoneSorties() { formeSorties = null; $("lieuSorties").value = "ecran"; finZoneSorties(); }

