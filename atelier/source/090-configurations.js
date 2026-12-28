// Ancien réglage « un seul fond » : on le reprend une fois
if (COUCHES[reglages.fond]) { for (const id of ["scan25", "plan", "photo", "mnthd", "mnt"]) reglages[id] = id === reglages.fond; delete reglages.fond; }
let ordre = (reglages.ordre || []).filter(id => COUCHES[id]);        // du dessus vers le dessous
for (const id in COUCHES) if (!ordre.includes(id)) ordre.push(id);
const cartes = {};                                                   // id -> { couche, bloc, vignette, curseur, etat }
const active = id => reglages[id] ?? !!COUCHES[id].visible;

function actualiserCouches() {                                       // remet la carte et la liste en accord avec les réglages
  let cachee = false;
  ordre.forEach((id, i) => {
    const c = cartes[id], def = COUCHES[id], oui = active(id);
    c.couche.setZIndex(ordre.length - i); c.vignette.setAttribute("aria-pressed", oui);
    if (oui && !cachee) { if (!carte.hasLayer(c.couche)) c.couche.addTo(carte); if (c.etat.textContent === "cachée dessous") c.etat.textContent = ""; }
    else { c.couche.remove(); c.etat.classList.remove("ko"); c.etat.textContent = oui ? "cachée dessous" : ""; }
    if (oui && def.plein && +c.curseur.value === 100) cachee = true;
  });
  // On ne touche à la liste que si elle a changé : déplacer un curseur pendant qu'on le tient fait perdre le doigt au téléphone
  const voulus = ordre.filter(active).map(id => cartes[id].bloc), pile = $("pile");
  if (voulus.length !== pile.children.length || voulus.some((b, i) => pile.children[i] !== b)) pile.replaceChildren(...voulus);
  $("pileVide").hidden = voulus.length > 0; listerDispositions();
}
function garderOrdre() { garderReglage("ordre", ordre); actualiserCouches(); }
function activer(id, oui) {
  if (oui) {                                                         // une carte ajoutée doit se voir : elle passe au-dessus des fonds déjà affichés
    const i = ordre.indexOf(id), j = ordre.findIndex(x => x !== id && active(x) && COUCHES[x].fond);
    if (j >= 0 && i > j) { ordre.splice(i, 1); ordre.splice(j, 0, id); }
  }
  garderReglage(id, oui); garderOrdre();
}
function regler(id, v) { const c = cartes[id]; c.curseur.value = v; c.valeur.textContent = v + " %"; c.couche.setOpacity(v / 100); garderReglage("op-" + id, +v); }
/* Dispositions : une disposition = la pile de cartes affichées (du dessus vers le dessous), le fondu de chacune et les refuges */
let dispositions = memoire.lire("dispositions", []);                // celles de l'utilisateur : [{ nom, pile: [[id, fondu]], detail, refuges }]
const pileActuelle = () => ordre.filter(active).map(id => [id, +cartes[id].curseur.value]);
const detailActuel = () => active("scan25") ? +(reglages["detail-scan25"] || 0) : 0;
var viseur = null;                                                 // panorama ouvert (partie 14b)
function appliquerDisposition(d) {
  const pile = d.pile.filter(([id]) => COUCHES[id]), ids = pile.map(([id]) => id);
  for (const id in COUCHES) reglages[id] = ids.includes(id);
  for (const [id, v] of pile) regler(id, v);
  if (d.detail != null) { const c = cartes.scan25.choixDetail; c.value = d.detail; c.onchange(); }
  for (const id in d.ombres || {}) if (cartes[id]?.ombre) { cartes[id].ombre.value = d.ombres[id]; cartes[id].ombre.oninput(); }
  if (d.refuges != null && $("couche-refuges").checked !== d.refuges) $("couche-refuges").click();
  ordre = [...ids, ...ordre.filter(id => !ids.includes(id))]; garderOrdre();
}
function listerDispositions() {
  const ici = JSON.stringify(pileActuelle()), bouton = d => {
    const b = el("button", d.nom); b.onclick = () => appliquerDisposition(d);
    b.setAttribute("aria-pressed", JSON.stringify(d.pile) === ici && (d.detail == null || d.detail === detailActuel())); return b;
  };
  $("melanges").replaceChildren(...Object.entries(MELANGES).map(([nom, m]) => bouton({ nom, pile: Object.entries(m) })), ...dispositions.map(d => {
    const g = el("span", null, "perso"), x = el("button", "×"); let sur = false; x.setAttribute("aria-label", "Supprimer la disposition : " + d.nom);
    x.onclick = () => { if (!sur) { sur = true; x.textContent = "Supprimer ?"; setTimeout(() => { sur = false; x.textContent = "×"; }, 3000); return; } dispositions = dispositions.filter(y => y !== d); memoire.ecrire("dispositions", dispositions); listerDispositions(); };
    g.append(bouton(d), x); return g;
  }), $("bDispo"));
  if (viseur) {                                                      // face à la montagne, seuls ces modes sont utiles
    const mode = (nom, oui, f) => { const b = el("button", nom); b.setAttribute("aria-pressed", !!oui); b.onclick = f; return b; };
    $("dispos3D").replaceChildren(mode("Appareil photo", viseur.photo, allumerPhoto), mode("Dessin", !viseur.carte && !viseur.photo, () => configurerViseur(null)), ...["Photo d'été", "Carte d'hiver"].map(nom => mode(nom, viseur.carte === nom, () => configurerViseur({ nom, pile: Object.entries(MELANGES[nom]) }))));
  } else $("dispos3D").replaceChildren(...[...Object.entries(MELANGES).map(([nom, m]) => ({ nom, pile: Object.entries(m) })), ...dispositions].map(d => { const b = bouton(d); b.onclick = () => disposer3D(d); return b; }));
  $("bRecaler").textContent = viseur?.photo ? "Caler sur la crête" : "Annuler le calage";
}
// Change de configuration sans quitter la 3D : la caméra ne bouge pas, la carte 2D suit l'endroit regardé pour charger les bonnes images
let tourDispo3D = 0;
async function disposer3D(d) {
  if (!carte3D) return; const n = ++tourDispo3D, c = carte3D.getCenter(), g = $("dispos3D").scrollLeft; carte.setView([c.lat, c.lng], carte.getZoom(), { animate: false }); appliquerDisposition(d); $("dispos3D").scrollLeft = g; habillerSoleil3D(); rhabiller3D();
  const lentes = ordre.filter(id => active(id) && COUCHES[id].satellite).map(id => cartes[id].couche); if (!lentes.length) return;      // images satellite : il faut d'abord la liste des passages
  $("etat3D").textContent = "Chargement de la carte…"; await Promise.race([Promise.all(lentes.map(l => l.verifier())), pause(12000)]).catch(() => {}); if (n !== tourDispo3D || !carte3D) return; $("etat3D").textContent = ""; rhabiller3D();
}
$("bDispo").onclick = () => { $("bDispo").hidden = true; $("formDispo").hidden = false; $("nomDispo").focus(); };
$("formDispo").onsubmit = e => {
  e.preventDefault(); const nom = $("nomDispo").value.trim(); $("formDispo").hidden = true; $("bDispo").hidden = false; $("nomDispo").value = ""; $("nomDispo").blur(); if (!nom) return;
  const d = { nom, pile: pileActuelle(), detail: detailActuel(), refuges: $("couche-refuges").checked, ombres: Object.fromEntries(ordre.filter(id => active(id) && cartes[id].ombre).map(id => [id, +cartes[id].ombre.value])) }, i = dispositions.findIndex(y => y.nom.toLowerCase() === nom.toLowerCase());
  if (i >= 0) dispositions[i] = d; else dispositions.push(d);        // même nom : la disposition est remplacée
  dire(memoire.ecrire("dispositions", dispositions) ? (i >= 0 ? "Disposition mise à jour." : "Disposition enregistrée.") : "Ce téléphone refuse d'enregistrer."); listerDispositions();
};

// Le panneau s'efface pendant qu'on règle un fondu. Il revient toujours : quand le doigt se lève n'importe où, ou au plus tard 1,5 s après le dernier mouvement.
let minuteriePanneau;
function effacerPanneau(bloc) { $("panneau").classList.add("regle"); bloc.classList.add("tenu"); clearTimeout(minuteriePanneau); minuteriePanneau = setTimeout(montrerPanneau, 1500); }
function montrerPanneau() { clearTimeout(minuteriePanneau); $("panneau").classList.remove("regle"); for (const b of document.querySelectorAll(".bloc.tenu")) b.classList.remove("tenu"); }
for (const fin of ["pointerup", "pointercancel", "touchend", "touchcancel", "blur"]) addEventListener(fin, montrerPanneau, true);
document.addEventListener("visibilitychange", montrerPanneau);

function deplacer(id, sens) {                                        // échange avec la couche affichée voisine
  const pile = ordre.filter(active), voisin = pile[pile.indexOf(id) + sens]; if (!voisin) return false;
  const a = ordre.indexOf(id), b = ordre.indexOf(voisin); [ordre[a], ordre[b]] = [ordre[b], ordre[a]]; garderOrdre(); return true;
}
/* Petits « i » : ce que c'est et d'où ça vient, seulement là où le nom ne suffit pas */
const INFOS = {
  sommets: ["Sommets autour", "Le relief et les noms des montagnes jusqu'à 40 km autour de la zone. Ils servent aux jumelles, pour nommer les sommets sans réseau."],
  relief: ["Relief", "Les altitudes mesurées par l'IGN. Elles servent à la vue 3D, aux dénivelés et au profil de tes traces sans réseau."],
  finesse: ["Finesse", "Fine : tu peux zoomer de très près. Légère : il manque le dernier niveau de zoom, et la zone est environ trois fois moins lourde."],
  photohiver: ["Carte d'hiver", "Une carte dessinée par ton téléphone : la neige vue par le satellite Sentinel-2 en janvier et février 2026, posée sur le relief et la photo de l'IGN. C'est la même image tout l'hiver."],
  hiver: ["Neige récente", "La vraie photo prise par le satellite Sentinel-2 (Copernicus), à la date affichée. Il passe tous les 2 à 5 jours ; les jours trop nuageux ne sont pas proposés."],
  photo: ["Photo d'été", "La photo aérienne de l'IGN, prise en été. C'est la plus précise."],
  toponymes: ["Noms des lieux", "Les noms de l'IGN : villages, sommets, cols, rivières. À poser sur la photo ou la carte d'hiver, qui n'ont aucun texte."],
  routes: ["Routes", "Les routes et les chemins de l'IGN, sans fond de carte. À poser sur la photo ou la carte d'hiver."],
  pentes: ["Pentes", "La carte des pentes de l'IGN. Jaune : 30 à 35°. Orange : 35 à 40°. Rouge : 40 à 45°. Violet : plus de 45°."],
  ski: ["Traces de ski", "Les itinéraires de ski de randonnée publiés par l'IGN."],
  mnthd: ["Ombres du relief", "Le sol mesuré au laser par l'IGN (LiDAR HD), sans les arbres. Il donne du relief aux cartes posées dessous."],
  mnshd: ["Surface LiDAR HD", "Comme les ombres du relief, mais avec les arbres et les bâtiments."],
  mnt: ["Relief IGN", "L'ancien relief de l'IGN, moins fin que le LiDAR HD, mais présent partout."],
  scan25: ["Carte IGN", "La carte de randonnée au 1:25 000, celle des cartes papier."],
  reseau: ["Réseau mobile", "La couverture calculée par les opérateurs et publiée par l'Arcep."],
  soleil: ["Soleil et ombres", "Les ombres des montagnes à l'heure que tu choisis, calculées sur le relief."],
  cign: ["Sentiers IGN", "Les sentiers et les chemins de l'IGN. Pointillé : sentier. Trait plein : chemin carrossable."],
  cosm: ["Sentiers OSM", "Les sentiers d'OpenStreetMap, dessinés par les contributeurs. Pointillé : sentier. Trait plein : chemin carrossable."],
  alpin: ["Stations", "Les remontées mécaniques viennent de l'IGN, les pistes de ski alpin d'OpenStreetMap. Pistes : trait plein vert, bleu, rouge ou noir. Remontées : trait gris avec des barreaux ; en 3D, le câble et ses pylônes sont à leur vraie hauteur. Les pistes de ski de fond sont dans « Plus d'informations », en tirets fins bordés de blanc. Touche une ligne pour voir son nom."],
  fond: ["Ski de fond", "Les domaines viennent de Nordic France, avec le nombre de pistes ouvertes. Le tracé des pistes vient d'OpenStreetMap : tirets fins bordés de blanc, verts, bleus, rouges ou noirs selon la difficulté, violets quand elle n'est pas indiquée."],
  configs: ["Mes configurations", "Une configuration retient les cartes affichées, leur ordre et leur transparence. Touche-la pour tout retrouver d'un coup. Le « + » enregistre ce que tu as à l'écran."],
  zones: ["Hors ligne", "Une zone téléchargée marche sans réseau et en mode avion. « Modifier » ajoute ou enlève des cartes : seul ce qui manque est téléchargé."],
  decor: ["Décor", "En 3D, dessine les arbres, les bâtiments, les remontées, les lignes électriques, les lacs et la roche. Leur place et leur hauteur viennent de l'IGN (BD TOPO, BD Forêt, LiDAR HD). Leur aspect est imaginé : fenêtres, matières, branches et fissures ne sont pas des relevés. Sur données mobiles, seul le plus proche est chargé. Éteins-le si la 3D n'est pas fluide."],
  place: ["Images déjà vues", "L'appli garde les cartes que tu regardes, pour les réafficher plus vite. Tu peux les vider sans perdre tes zones ni tes traces."],
  skitour: ["Skitour", "Ta clé permet d'afficher les topos et les sorties de Skitour. Elle reste dans ton téléphone."],
  temps: ["Calcul du temps", "Le temps vient de ces trois vitesses, du dénivelé et de la distance. Il ne compte pas les pauses. Règle-les selon ton rythme."],
  cumul: ["Neige et pluie tombées", "La quantité calculée par les modèles de Météo-France sur la période choisie, posée sur la carte."],
  viseur: ["Jumelles", "L'appli calcule la ligne des crêtes depuis ta position et la pose sur l'image. « Caler sur la crête » cherche la limite entre la montagne et le ciel, et corrige la boussole. Ensuite, écarte deux doigts pour zoomer."],
};
function boutonInfo(cle) { const b = el("button", "i", "info"); b.type = "button"; b.setAttribute("aria-label", "À quoi ça sert : " + INFOS[cle][0]); b.onclick = e => { e.preventDefault(); e.stopPropagation(); montrerInfo(cle, b); }; b.onpointerdown = e => e.stopPropagation(); return b; }
let infoOuverte = null; const fermerInfo = () => { $("bulle").hidden = true; infoOuverte = null; };
function montrerInfo(cle, b) {
  if (infoOuverte === b) return fermerInfo(); infoOuverte = b; const u = $("bulle"), q = b.getBoundingClientRect(); u.replaceChildren(el("b", INFOS[cle][0]), el("p", INFOS[cle][1])); u.hidden = false; const h = u.offsetHeight, w = u.offsetWidth; u.style.left = Math.max(10, Math.min(innerWidth - w - 10, q.left + q.width / 2 - w / 2)) + "px"; u.style.top = (q.top - h - 8 > 10 ? q.top - h - 8 : Math.min(innerHeight - h - 10, q.bottom + 8)) + "px";
}
addEventListener("pointerdown", e => { if (infoOuverte && !e.target.closest?.("#bulle,.info")) fermerInfo(); }, true); addEventListener("scroll", () => infoOuverte && fermerInfo(), true);
const OPTIONS_CARTES = { pentes: "Légende", ski: "Couleur", cign: "Couleur", cosm: "Couleur", mnthd: "Ombres", mnshd: "Ombres", mnt: "Ombres", scan25: "Précision", hiver: "Date", reseau: "Réglages", photohiver: "Neige" };   // texte du bouton bleu de chaque couche
for (const [id, def] of Object.entries(COUCHES)) {
  const bloc = el("div", null, "bloc"), tete = el("div", null, "tete"), etat = el("span", "", "etat");
  const poignee = el("button", "≡", "poignee"), retirer = el("button", "×", "retirer");
  poignee.setAttribute("aria-label", "Déplacer : " + def.nom + " (flèches haut et bas)"); retirer.setAttribute("aria-label", "Retirer : " + def.nom);
  { const n = el("b", def.nom); if (INFOS[id]) n.append(boutonInfo(id)); tete.append(poignee, n, etat, retirer); } bloc.append(tete, el("small", "Source : " + SOURCES_CARTES[id], "source")); bloc.dataset.id = id;
  retirer.onclick = () => activer(id, false);
  poignee.onkeydown = e => { const s = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (s) { e.preventDefault(); deplacer(id, s); poignee.focus(); } };
  // glisser la poignée : la couche prend la place de celle qu'elle dépasse
  poignee.onpointerdown = e => { poignee.setPointerCapture(e.pointerId); bloc.classList.add("glisse"); };
  poignee.onpointermove = e => {
    if (!bloc.classList.contains("glisse")) return;
    const haut = bloc.previousElementSibling, bas = bloc.nextElementSibling, milieu = x => { const q = x.getBoundingClientRect(); return q.top + q.height / 2; };
    const sens = haut && e.clientY < milieu(haut) ? -1 : bas && e.clientY > milieu(bas) ? 1 : 0;
    if (!sens) return;
    // on déplace la voisine et non la couche tenue, pour ne pas perdre le doigt
    const voisine = sens < 0 ? haut : bas, a = ordre.indexOf(id), b = ordre.indexOf(voisine.dataset.id);
    [ordre[a], ordre[b]] = [ordre[b], ordre[a]]; sens < 0 ? bloc.after(voisine) : bloc.before(voisine);
  };
  poignee.onpointerup = poignee.onpointercancel = poignee.onlostpointercapture = () => { if (bloc.classList.contains("glisse")) { bloc.classList.remove("glisse"); garderOrdre(); } };

  const reglage = el("div", null, "fondu"), curseur = el("input"), valeur = el("output");
  curseur.type = "range"; curseur.min = 5; curseur.max = 100; curseur.step = 5; curseur.value = reglages["op-" + id] ?? def.opacite; curseur.id = "op-" + id;
  curseur.setAttribute("aria-label", "Fondu : " + def.nom);
  reglage.append(curseur, valeur); bloc.append(reglage); valeur.textContent = curseur.value + " %";
  // pendant le réglage du fondu, le panneau s'efface pour laisser voir la carte
  curseur.onpointerdown = () => effacerPanneau(bloc);
  curseur.oninput = () => { if ($("panneau").classList.contains("regle")) effacerPanneau(bloc); regler(id, +curseur.value); actualiserCouches(); };
  if (id === "pentes") {
    const leg = el("div", null, "legende");
    for (const [couleur, texte] of LEGENDE_PENTES) { const d = el("div"), i = el("i"); i.style.background = couleur; d.append(i, texte); leg.append(d); }
    bloc.append(leg);
  }
  let dates, choixDetail, ombre;
  if (def.satellite && !def.neige) { dates = el("select"); dates.id = "dateHiver"; dates.disabled = true; dates.setAttribute("aria-label", "Date de l'image satellite"); dates.append(el("option", "Date de l'image")); const d = el("div", null, "dates"); d.append(dates); bloc.append(d); }
  const couche = def.neige ? new CouchePhotoHiver({ opacity: curseur.value / 100 }, etat) : def.satellite ? new CoucheHiver({ opacity: curseur.value / 100 }, etat, dates) : def.soleil ? new CoucheSoleil({ opacity: curseur.value / 100, attribution: "" }, etat) : def.sentiers ? new CoucheSentiers({ opacity: curseur.value / 100, attribution: "" }, etat, def.sentiers) : def.reseau ? new CoucheReseau({ opacity: curseur.value / 100, maxZoom: 18 }) : creerCouche(def, { opacity: curseur.value / 100, className: def.ombrage ? "ombrage" : "", ombrage: def.ombrage, ombre: (reglages["ombre-" + id] ?? OMBRE_DEPART) / 100, teinte: def.teintable && reglages["teinte-" + id] || "" }, etat);

  if (def.ombrage) {                                               // second curseur : adoucir seulement les versants à l'ombre
    const d = el("label", null, "fondu ombres"), c = ombre = el("input"), v = el("output"); c.type = "range"; c.min = 0; c.max = 100; c.step = 5; c.id = "ombre-" + id; c.value = reglages["ombre-" + id] ?? OMBRE_DEPART; v.textContent = c.value + " %";
    c.setAttribute("aria-label", "Adoucir les ombres : " + def.nom); c.onpointerdown = () => effacerPanneau(bloc); c.oninput = () => { if ($("panneau").classList.contains("regle")) effacerPanneau(bloc); v.textContent = c.value + " %"; garderReglage("ombre-" + id, +c.value); couche.reglerOmbre(c.value / 100); };
    d.append(el("span", "Adoucir les ombres"), c, v); bloc.append(d);
  }
  if (def.neige) {
    const l = el("label", null, "choix"), c = el("input"); c.type = "checkbox"; c.id = "comblerNeige"; c.checked = reglages.comblerNeige !== false; c.onchange = () => { garderReglage("comblerNeige", c.checked); couche.eachLayer(t => t.redraw()); };
    l.append(c, el("span", "Combler les zones sans neige entourées de neige")); bloc.append(l, el("p", "Toujours la neige de " + TEXTE_NEIGE + ", quand elle est descendue bas, pas celle d'aujourd'hui. Pour l'enneigement récent, regarde Copernicus.", "note"));
  }
  if (def.teintable) bloc.append(choixCouleur(couche.options.teinte, c => { garderReglage("teinte-" + id, c); couche.reglerTeinte(c); }, true));
  if (def.sentiers) bloc.append(el("small", "Pointillé : sentier. Trait plein : chemin. Trait fin : route.", "source"));
  if (def.reseau) bloc.append(blocReseau(couche, etat));
  if (def.details) {
    const choix = choixDetail = el("select"), d = el("div", null, "dates"); choix.id = "detail-" + id; choix.setAttribute("aria-label", "Niveau de détail : " + def.nom);
    for (const z in def.details) { const o = el("option", def.details[z]); o.value = z; choix.append(o); }
    choix.value = reglages["detail-" + id] || 0; couche.options.detail = +choix.value;
    choix.onchange = () => { garderReglage("detail-" + id, +choix.value); couche.options.detail = +choix.value; if (couche._map) couche.redraw(); listerDispositions(); };
    d.append(choix); bloc.append(d);
  }

  const vignette = el("button", null, "vignette"), image = el("span", null, "image" + (def.satellite ? " neige" : def.soleil ? " solaire" : def.reseau ? " ondes" : def.sentiers ? " sentes " + def.sentiers : "")); vignette.id = "vignette-" + id;
  vignette.append(image, el("span", def.nom)); vignette.onclick = () => activer(id, !active(id)); $("galerie").append(vignette);
  // une ligne : poignée, miniature, nom et transparence, croix ; le reste s'ouvre avec le bouton bleu
  const plus = el("div", null, "plusBloc"), mini = el("span", null, "mini"), nom = el("div", null, "nomCouche"), options = el("button", OPTIONS_CARTES[id] || "Détails", "options"); plus.hidden = true; plus.append(...[...bloc.children].filter(e => e !== tete && e !== reglage)); mini.append(image.cloneNode());
  options.setAttribute("aria-expanded", false); options.setAttribute("aria-label", options.textContent + " : " + def.nom); options.onclick = () => { plus.hidden = !plus.hidden; options.setAttribute("aria-expanded", !plus.hidden); };
  nom.append(tete.querySelector("b"), options, etat); reglage.append(valeur); tete.append(mini, nom, retirer); bloc.append(plus);
  cartes[id] = { couche, bloc, vignette, image, curseur, valeur, etat, choixDetail, ombre, mini: mini.firstChild, options };
}
/* Ordre des cartes à ajouter et noms plus parlants. Pour changer l'ordre à l'écran, déplacer un nom dans cette liste. */
const ORDRE_GALERIE = ["scan25", "toponymes", "routes", "pentes", "mnthd", "ski", "cign", "cosm", "photohiver", "photo", "plan", "topo", "osm", "hiver", "soleil", "reseau", "mnshd", "mnt"], NOMS_OUTILS = { mnthd: "Ombrage du relief", mnshd: "Ombrage avec arbres", mnt: "Ombrage IGN" };
for (const id of [...ORDRE_GALERIE, ...Object.keys(COUCHES).filter(x => !ORDRE_GALERIE.includes(x))]) $("galerie").append(cartes[id].vignette);
for (const id in NOMS_OUTILS) { cartes[id].bloc.querySelector("b").textContent = cartes[id].vignette.lastChild.textContent = NOMS_OUTILS[id]; if (INFOS[id]) cartes[id].bloc.querySelector("b").append(boutonInfo(id)); }
actualiserCouches();

// Vignettes : un petit extrait de chaque carte, pris au centre de l'écran
function dessinerVignettes() {
  for (const [id, def] of Object.entries(COUCHES)) {
    if (!def.url) continue;
    const z = Math.max(def.zoomMin || 0, Math.min(14, def.zoomMax, Math.round(carte.getZoom()))), p = carte.project(carte.getCenter(), z).divideBy(256).floor();
    chercherImage(L.Util.template(def.url, { z, x: p.x, y: p.y })).then(src => { cartes[id].image.style.backgroundImage = `url(${src})`; cartes[id].mini.style.backgroundImage = `url(${src})`; }).catch(() => {});
  }
}

function ligneCouche(id, nom, activer) {                             // case simple, sans fondu (refuges)
  const ligne = el("label", null, "choix"), coche = el("input"), etat = el("span", "", "etat");
  coche.type = "checkbox"; coche.id = "couche-" + id; coche.checked = reglages[id] !== false;
  { const n = el("span", nom); if (INFOS[id]) n.append(boutonInfo(id)); ligne.append(coche, n, etat); } $("reperes").append(ligne);
  coche.onchange = () => { garderReglage(id, coche.checked); activer(coche.checked); };
  return { coche, etat };
}

