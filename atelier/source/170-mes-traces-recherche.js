/* ======================================================================
   9. MES SORTIES, RECHERCHE, ONGLETS
   ====================================================================== */
let alerteMemoire = false;
function garderTraces() {
  if (!memoire.ecrire("traces", traces) && !alerteMemoire) { alerteMemoire = true; dire("Mémoire pleine ou bloquée : exporte tes traces en GPX."); }
  memoire.ecrire("active", ouverte.id);
}
function creerTrace(nom, pts = []) {
  const id = Math.max(0, ...traces.map(t => t.id)) + 1, prises = traces.filter(t => t.visible).map(t => t.couleur);
  const couleur = COULEURS_TRACES.find(c => !prises.includes(c)) || COULEURS_TRACES[id % COULEURS_TRACES.length];
  const t = { id, nom: nom || "Trace " + id, couleur, visible: true, points: pts, sport: SPORTS[reglages.sport] ? reglages.sport : "ski" }; traces.unshift(t); return t;
}
function creerDossier(nom) { const d = { id: Math.max(0, ...dossiers.map(x => x.id)) + 1, nom, ouvert: true }; dossiers.push(d); garderDossiers(); return d; }
function garderDossiers() { if (!memoire.ecrire("dossiers", dossiers)) dire("Mémoire pleine ou bloquée : le dossier ne sera pas gardé."); }
function cadrer(liste) { const g = liste.flatMap(t => geometrie(t.points)); if (g.length) carte.fitBounds(L.latLngBounds(g), { padding: [40, 60], maxZoom: 16 }); }
// Rend une trace modifiable. L'ancienne reste affichée, dans sa couleur.
function activerTrace(t) {
  if (ouverte && ouverte !== t && !ouverte.points.length) traces = traces.filter(x => x !== ouverte);      // une trace restée vide ne sert à rien
  ouverte = t; t.visible = true; points = t.points; historique = []; $("nom").value = t.nom; montrerSport(); basculerDessin(false); dessinerAutres();
}
function ouvrirTrace(t) { activerTrace(t); if (t.points.length < 2) { cadrer([t]); return fermerFeuille(); } if (!MOBILE.matches) { cadrer([t]); return montrer("pTrace"); } ouvrirFeuille("pTrace"); cadrer([t]); setTimeout(() => cadrerSous(t), 300); }
// Cadre la trace dans la partie de la carte laissée libre par l'encadré
function cadrerSous(t) { const g = geometrie(t.points); if (g.length < 2 || !$("panneau").classList.contains("ouvert")) return; const h = carte.getContainer().getBoundingClientRect().bottom - $("panneau").getBoundingClientRect().top; carte.fitBounds(L.latLngBounds(g), { paddingTopLeft: [40, 80], paddingBottomRight: [70, Math.min(h, carte.getSize().y - 180) + 20], maxZoom: 16, animate: false }); }
function nouvelleTrace() { if (ouverte.points.length) activerTrace(creerTrace()); fermerFeuille(); basculerDessin(true); }
$("bNouvelle").onclick = $("bNouvelle2").onclick = nouvelleTrace;
$("bAjouter").onclick = () => { const m = $("menuAjouter"); m.hidden = !m.hidden; $("bAjouter").setAttribute("aria-expanded", !m.hidden); };
$("bModifier").onclick = () => basculerDessin(true); $("b3DTrace").onclick = () => { if (points.length < 2) return dire("Dessine d'abord la trace."); fermerFeuille(); cadrer([ouverte]); ouvrir3D(); };

function montrerTrace(t, oui) {
  t.visible = oui;
  if (!oui && t === ouverte) return activerTrace(traces.find(x => x.visible && x !== t) || creerTrace());  // on ne peut pas modifier une trace masquée
  dessinerAutres(); garderTraces(); listerTraces();
}
function supprimerTrace(t) {
  traces = traces.filter(y => y !== t);
  if (t === ouverte) { ouverte = null; activerTrace(traces.find(y => y.visible) || creerTrace()); } else { dessinerAutres(); garderTraces(); listerTraces(); }
  dire("« " + (t.nom || "Sans nom") + " » supprimée.");
}
function demanderSuppression(bouton, t, apres) {      // deux appuis, pour éviter les erreurs
  let sur = false;
  bouton.onclick = () => { if (sur) { if (apres) apres(); return supprimerTrace(t); } sur = true; bouton.textContent = "Confirmer"; setTimeout(() => { sur = false; bouton.textContent = "Supprimer"; }, 3000); };
}
function dessinerAutres() {
  autresTraces.clearLayers();
  for (const t of traces) {
    if (!t.visible || t.points.length < 2) continue;
    const g = geometrie(t.points);
    if (t !== ouverte) { L.polyline(g, { color: "#fff", weight: 7, opacity: .8, interactive: false }).addTo(autresTraces); L.polyline(g, { color: t.couleur, weight: 4, interactive: false }).addTo(autresTraces); }
    // ligne invisible plus large, facile à toucher du doigt
    L.polyline(g, { weight: 26, opacity: 0, bubblingMouseEvents: true }).addTo(autresTraces).on("click", e => {
      if (enDessin) return; L.DomEvent.stopPropagation(e);
      const d = el("div"), o = el("button", "Voir le profil", "fort"), m = el("button", "Masquer"), g2 = el("button", "Régler"), x = el("button", "Supprimer"); d.append(el("b", t.nom), el("div", resumeTrace(t)), o, " ", m, " ", g2, " ", x);
      g2.onclick = () => { carte.closePopup(); reglerTrace(t); };
      demanderSuppression(x, t, () => carte.closePopup());
      o.onclick = () => { carte.closePopup(); ouvrirTrace(t); }; m.onclick = () => { carte.closePopup(); montrerTrace(t, false); };
      L.popup({ minWidth: 270, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 84] }).setLatLng(e.latlng).setContent(d).openOn(carte);
    });
  }
}
function resumeTrace(t) {
  if (t.points.length < 2) return "vide";
  const reel = sortieDe(t); if (reel && t.stats) return (t.stats.d / 1000).toFixed(1).replace(".", ",") + " km, D+ " + metres(t.stats.plus) + ", " + dureeHumaine(reel[reel.length - 1][3] - reel[0][3]);
  if (t.stats && enregistree(t)) return (t.stats.d / 1000).toFixed(1).replace(".", ",") + " km, D+ " + metres(t.stats.plus);
  if (t.stats) return (t.stats.d / 1000).toFixed(1).replace(".", ",") + " km, D+ " + metres(t.stats.plus) + ", " + duree(t.stats.heures) + " en " + SPORTS[sportDe(t)].nom;
  const g = geometrie(t.points); return (g.slice(1).reduce((s, p, i) => s + carte.distance(g[i], p), 0) / 1000).toFixed(1).replace(".", ",") + " km";
}
/* Liste : les dossiers d'abord, puis les traces sans dossier. « ⋯ » ouvre les réglages juste en dessous.
   Le bloc de réglages est gardé d'un affichage à l'autre, pour ne pas perdre ce qu'on est en train d'écrire. */
let reglage = null;                                   // { cible : trace ou dossier, bloc }
function basculerReglage(cible, creer) { reglage = reglage?.cible === cible ? null : { cible, bloc: creer(cible) }; listerTraces(); reglage?.bloc.scrollIntoView({ block: "nearest" }); }
function reglerTrace(t) { MOBILE.matches ? ouvrirFeuille("pListe") : montrer("pListe"); const d = dossiers.find(x => x.id === t.dossier); if (d && !d.ouvert) { d.ouvert = true; garderDossiers(); } reglage = null; basculerReglage(t, blocTrace); }
$("bReglerTrace").onclick = () => reglerTrace(ouverte);
const champ = (titre, x) => { const l = el("label", titre); l.append(x); return l; };
function champNom(o, surFrappe) { const i = el("input"); i.type = "text"; i.maxLength = 80; i.value = o.nom; i.setAttribute("aria-label", "Nom"); i.oninput = () => { o.nom = i.value; surFrappe(); }; return i; }
function deuxAppuis(texte, faire) { const b = el("button", texte, "danger"); let sur = false; b.onclick = () => { if (sur) return faire(); sur = true; b.textContent = "Confirmer"; setTimeout(() => { sur = false; b.textContent = texte; }, 3000); }; return b; }
function bouton(texte, faire) { const b = el("button", texte); b.onclick = faire; return b; }
function coloriser(liste, c) {
  for (const t of liste) t.couleur = c;
  if (liste.includes(ouverte) && colorer()) { $("cColorer").checked = false; garderReglage("colorer", false); dire("Couleurs de montée coupées, pour voir ta couleur. Tu peux les remettre dans la fiche de la trace."); }
  colorerTrace(); dessinerAutres(); garderTraces(); listerTraces();
}
function blocTrace(t) {
  const d = el("div", null, "reglage"), q = el("select"), r = el("div", null, "rang");
  q.append(el("option", "Sans dossier")); q.options[0].value = ""; for (const x of dossiers) { const o = el("option", x.nom || "Sans nom"); o.value = x.id; q.append(o); } { const o = el("option", "Nouveau dossier…"); o.value = "+"; q.append(o); } q.value = t.dossier && dossiers.some(x => x.id === t.dossier) ? t.dossier : "";
  q.onchange = () => { const neuf = q.value === "+" && creerDossier("Dossier " + (dossiers.length + 1)), id = neuf ? neuf.id : +q.value; if (id) { t.dossier = id; const x = dossiers.find(y => y.id === id); if (!x.ouvert) { x.ouvert = true; garderDossiers(); } } else delete t.dossier; garderTraces(); if (neuf) { reglage = null; basculerReglage(neuf, blocDossier); reglage.bloc.querySelector("input").select(); } else { listerTraces(); d.scrollIntoView({ block: "nearest" }); } };
  r.append(bouton("Modifier le tracé", () => { activerTrace(t); cadrer([t]); basculerDessin(true); }), bouton("Exporter en GPX", () => exporterTraces(t.nom || "Sans nom", [t])),
    bouton("Dupliquer", () => { const c = creerTrace((t.nom || "Sans nom") + " (copie)", JSON.parse(JSON.stringify(t.points))); if (t.dossier) c.dossier = t.dossier; c.sport = sportDe(t); if (t.stats) c.stats = { ...t.stats }; dessinerAutres(); garderTraces(); reglage = null; basculerReglage(c, blocTrace); }),
    deuxAppuis("Supprimer", () => { reglage = null; supprimerTrace(t); }));
  d.append(champ("Nom", champNom(t, () => { if (t === ouverte) { $("nom").value = t.nom; titrer(); } garderTraces(); d.parentElement?.querySelector(".ouvrir b")?.replaceChildren(t.nom || "Sans nom"); })), choixCouleur(t.couleur, c => coloriser([t], c)), champ("Dossier", q), r); return d;
}
function blocDossier(x) {
  const d = el("div", null, "reglage"), r = el("div", null, "rang"), det = el("details"), dedans = () => traces.filter(t => t.dossier === x.id);
  det.append(el("summary", "Choisir les traces à ranger ici")); det.open = !dedans().length;
  for (const t of traces) { if (!t.points.length) continue; const c = el("input"), l = el("label", null, "choix"); c.type = "checkbox"; c.checked = t.dossier === x.id; c.onchange = () => { if (c.checked) t.dossier = x.id; else delete t.dossier; garderTraces(); listerTraces(); }; const autre = t.dossier && t.dossier !== x.id && dossiers.find(y => y.id === t.dossier); l.append(c, el("span", (t.nom || "Sans nom") + (autre ? " (dans " + autre.nom + ")" : ""))); det.append(l); }
  r.append(bouton("Exporter en GPX", () => exporterTraces(x.nom || "Dossier", dedans())), deuxAppuis("Supprimer le dossier", () => { for (const t of dedans()) delete t.dossier; dossiers = dossiers.filter(y => y !== x); garderDossiers(); garderTraces(); reglage = null; listerTraces(); dire("Dossier supprimé. Ses traces sont gardées, hors dossier."); }));
  d.append(champ("Nom du dossier", champNom(x, () => { garderDossiers(); d.parentElement?.querySelector(".ouvrir b")?.replaceChildren(x.nom || "Sans nom"); })), el("label", "Même couleur pour toutes ses traces"), choixCouleur(dedans().length && dedans().every(t => t.couleur === dedans()[0].couleur) ? dedans()[0].couleur : "", c => coloriser(dedans(), c)), det, r); return d;
}
$("bDossier").onclick = () => { const x = creerDossier("Dossier " + (dossiers.length + 1)); reglage = null; basculerReglage(x, blocDossier); reglage.bloc.querySelector("input").select(); };
function montrerDossier(l, oui) {                     // affiche ou masque tout le dossier d'un coup
  for (const t of l) t.visible = oui; if (!oui && l.includes(ouverte)) return activerTrace(traces.find(t => t.visible) || creerTrace());
  dessinerAutres(); garderTraces(); listerTraces();
}
const OEIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.600-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12z"/><circle class="oui" cx="12" cy="12" r="3" fill="currentColor"/><path class="non" d="M4 20 20 4"/></svg>';
// Trace enregistrée pendant une sortie, ou préparée à la main. Les toutes premières sorties enregistrées se reconnaissent à leur nom
const enregistree = t => t.enregistree ?? (!!t.sortie || t.couleur === SUIVI.couleur && /^Sortie du \d/.test(t.nom || ""));
function ligneFamille(titre, l) { const li = el("li", null, "famille"), vues = l.some(t => t.visible); li.append(el("span", titre), bouton(vues ? "Tout masquer" : "Tout afficher", () => montrerDossier(l, !vues))); return li; }
function boutonPlus(cible, creer, li) { const b = el("button", "⋯", "plus"), oui = reglage?.cible === cible; b.setAttribute("aria-expanded", oui); b.setAttribute("aria-label", "Réglages : " + (cible.nom || "Sans nom")); b.onclick = () => basculerReglage(cible, creer); li.append(b); if (oui) li.append(reglage.bloc); }
function ligneTrace(t, dedans) {
  const li = el("li", null, (t === ouverte ? "actif" : "") + (dedans ? " dedans" : "")), v = el("button", null, "oeil"), o = el("button", null, "ouvrir");
  if (!t.visible) li.classList.add("cachee"); v.style.setProperty("--c", t.couleur); v.innerHTML = OEIL; v.setAttribute("aria-pressed", t.visible); v.setAttribute("aria-label", (t.visible ? "Masquer : " : "Afficher : ") + t.nom); v.onclick = () => montrerTrace(t, !t.visible);
  o.append(el("b", t.nom || "Sans nom"), el("small", resumeTrace(t) + (t === ouverte ? ", ouverte" : ""))); o.onclick = () => ouvrirTrace(t);
  li.append(v, o); boutonPlus(t, blocTrace, li); return li;
}
function ligneDossier(x, l) {
  const li = el("li", null, "dossier"), v = el("button", null, "oeil"), o = el("button", null, "ouvrir"), vues = l.filter(t => t.visible).length;
  v.style.setProperty("--c", "#506072"); v.innerHTML = OEIL; v.disabled = !l.length; v.setAttribute("aria-pressed", !vues ? "false" : vues === l.length ? "true" : "mixed"); v.setAttribute("aria-label", (vues ? "Masquer" : "Afficher") + " tout le dossier : " + x.nom); v.onclick = () => montrerDossier(l, !vues);
  o.setAttribute("aria-expanded", x.ouvert); o.append(el("b", x.nom || "Sans nom"), el("small", l.length ? l.length + (l.length > 1 ? " traces" : " trace") : "vide")); o.onclick = () => { x.ouvert = !x.ouvert; garderDossiers(); listerTraces(); };
  li.append(v, o); boutonPlus(x, blocDossier, li); return li;
}
function listerTraces() {
  const actif = document.activeElement, garde = reglage?.bloc.contains(actif) && actif, lignes = [], haut = $("pListe").scrollTop;
  for (const x of dossiers) { const l = traces.filter(t => t.dossier === x.id); lignes.push(ligneDossier(x, l)); if (x.ouvert) lignes.push(...l.map(t => ligneTrace(t, true))); }
  const libres = traces.filter(t => (t.points.length || t === ouverte && enDessin) && !dossiers.some(x => x.id === t.dossier)); for (const [titre, l] of [["Mes sorties enregistrées", libres.filter(enregistree)], ["Mes traces préparées", libres.filter(t => !enregistree(t))]]) if (l.length) lignes.push(ligneFamille(titre, l), ...l.map(t => ligneTrace(t)));
  $("liste").replaceChildren(...lignes); $("pListe").scrollTop = haut; if (garde && garde.isConnected) garde.focus({ preventScroll: true });
}
$("nom").addEventListener("change", () => { if (sansAccent(ouverte.nom).includes("aela")) dire("Trace validée par la gestionnaire de l’aléa. (Pour rire !)"); });
$("nom").oninput = () => { ouverte.nom = $("nom").value; if (reglage?.cible === ouverte) reglage = null; titrer(); garderTraces(); listerTraces(); };

let minuterieQ, numeroQ = 0;
$("q").oninput = () => { clearTimeout(minuterieQ); minuterieQ = setTimeout(chercherLieu, 350); };
async function chercherLieu() {
  const q = $("q").value.trim(), n = ++numeroQ; $("resultats").replaceChildren(); if (q.length < 3) return;
  surpriseMot(q); const montrerLieu = (lat, lon) => { $("resultats").replaceChildren(); carte.setView([lat, lon], 15); $("q").blur(); };
  try {
    const c = carte.getCenter();
    const r = await fetch(IGN + "geocodage/search?index=poi&limit=6&q=" + encodeURIComponent(q) + "&lat=" + c.lat.toFixed(4) + "&lon=" + c.lng.toFixed(4));
    if (!r.ok) throw new Error(r.status);
    const liste = (await r.json()).features || []; if (n !== numeroQ) return;
    const un = v => Array.isArray(v) ? v[0] : v;
    $("resultats").replaceChildren(...liste.map(f => {
      const p = f.properties, b = el("button", [un(p.toponym) || un(p.name) || un(p.label), un(p.city)].filter(Boolean).join(", "));
      b.onclick = () => montrerLieu(f.geometry.coordinates[1], f.geometry.coordinates[0]); return b;
    }));
    if (!liste.length) dire("Aucun lieu trouvé.");
  } catch { if (n === numeroQ) dire("La recherche de lieu ne répond pas."); }
}
function montrer(id) { if (id !== "pBra") choisirContour(null);
  for (const p of document.querySelectorAll(".page")) p.hidden = p.id !== id;
  for (const b of $("onglets").children) b.setAttribute("aria-selected", b.dataset.page === id);
  if (id === "pMeteo" && lieuMeteo) epingle.setLatLng(lieuMeteo).addTo(carte); else if (id !== "pMeteo") epingle.remove();
  if (id === "pMeteo" && !lieuMeteo) prevoir(carte.getCenter());
}
for (const b of $("onglets").children) b.onclick = () => montrer(b.dataset.page);
