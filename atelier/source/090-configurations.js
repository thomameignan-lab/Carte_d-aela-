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
    if (oui && def.refusee) { c.couche.remove(); c.etat.classList.remove("ko"); c.etat.textContent = "indisponible pour l'instant"; }      // voir « Courbes refusées », partie 3b
    else if (oui && !cachee) { if (!carte.hasLayer(c.couche)) c.couche.addTo(carte); if (c.etat.textContent === "cachée dessous") c.etat.textContent = ""; }
    else { c.couche.remove(); c.etat.classList.remove("ko"); c.etat.textContent = oui ? "cachée dessous" : ""; }
    if (oui && def.plein && +c.curseur.value === 100) cachee = true;
  });
  // On ne touche à la liste que si elle a changé : déplacer un curseur pendant qu'on le tient fait perdre le doigt au téléphone
  const voulus = ordre.filter(active).map(id => cartes[id].bloc), pile = $("pile");
  if (voulus.length !== pile.children.length || voulus.some((b, i) => pile.children[i] !== b)) pile.replaceChildren(...voulus);
  $("pileVide").hidden = voulus.length > 0; accorderPentes(); listerDispositions();
}
function garderOrdre() { garderReglage("ordre", ordre); actualiserCouches(); }
function activer(id, oui) {
  if (oui) {                                                         // une carte ajoutée doit se voir : elle passe au-dessus des fonds déjà affichés
    const i = ordre.indexOf(id), j = ordre.findIndex(x => x !== id && active(x) && COUCHES[x].fond);
    if (j >= 0 && i > j) { ordre.splice(i, 1); ordre.splice(j, 0, id); }
  }
  if (oui && COUCHES[id].refusee) redemanderCourbes();
  garderReglage(id, oui); garderOrdre();
}
function regler(id, v) { const c = cartes[id]; c.curseur.value = v; c.valeur.textContent = v + " %"; c.couche.setOpacity(v / 100); garderReglage("op-" + id, +v); }
/* Mes configurations. Une configuration = la pile de cartes affichées (du dessus vers le dessous), le fondu de chacune et les refuges.
   Elles s'affichent en cases : une grande icône, le nom dessous, 3 par ligne.
   - « Ajouter une configuration » : créer la sienne avec ce qui est à l'écran, ou prendre une suggestion toute prête (MELANGES, partie 1).
   - « Modifier » puis toucher une case : changer son nom et son icône.
   - Appui long sur une case : une croix apparaît sur chacune ; toucher une case deux fois la retire. Une toute prête retirée revient par les suggestions. */
let dispositions = memoire.lire("dispositions", []);                // celles de l'utilisateur : [{ nom, icone, pile: [[id, fondu]], detail, refuges, ombres }]
const pileActuelle = () => ordre.filter(active).map(id => [id, +cartes[id].curseur.value]);
const detailActuel = () => active("scan25") ? +(reglages["detail-scan25"] || 0) : 0;
var viseur = null;                                                 // panorama ouvert (partie 14b)
// Icônes au choix, dessinées au trait sur 24 x 24 : sports d'hiver et montagne
const ICONES_CONFIG = {
  rando: ["Ski de rando", '<circle cx="15" cy="4" r="2"/><path d="m8 21 13-5"/><path d="m14 7-3 5 4 2-1 4"/><path d="m11 12-3-1-2 3"/><path d="m17 9 2 3"/><path d="M6 14 4 21"/>'],
  alpin: ["Ski alpin", '<circle cx="9" cy="4" r="2"/><path d="m3 13 18 8"/><path d="m10 7 4 4-3 3 2 4"/><path d="m10 7-4 3 3 2"/><path d="m16 8-3 2"/>'],
  fond: ["Ski de fond", '<circle cx="13" cy="4" r="2"/><path d="M3 20h18"/><path d="m12 7-2 6 4 2-1 5"/><path d="m10 13-4 2-1 5"/><path d="m12 8 4 3"/><path d="m16 11 3 9"/>'],
  raquettes: ["Raquettes", '<ellipse cx="8" cy="12" rx="4" ry="8"/><ellipse cx="17" cy="12" rx="4" ry="8"/><path d="M4.5 10h7M4.5 14h7M13.5 10h7M13.5 14h7"/>'],
  marche: ["Randonnée", '<circle cx="12" cy="4" r="2"/><path d="m11 8-2 6 3 3 1 4"/><path d="m9 14-3 7"/><path d="m11 8 4 4 3 1"/><path d="M18 9v12"/>'],
  piolet: ["Alpinisme", '<path d="M14 3 7 21"/><path d="M8 5c3-2 7-2 11 1"/><path d="M8 5c-1 1-3 1.5-4 1"/>'],
  sommet: ["Sommet", '<path d="m2 20 7-11 3 4 3-6 7 13Z"/><path d="M15 7V2l4 1.5L15 5"/>'],
  refuge: ["Refuge", '<path d="m3 12 9-8 9 8"/><path d="M5 10.5V20h14v-9.5"/><path d="M10 20v-5h4v5"/>'],
  flocon: ["Neige", '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2M4 11l2.5 1L4 13M20 11l-2.5 1 2.5 1"/>'],
  soleil: ["Soleil", '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>'],
  sapin: ["Forêt", '<path d="M12 2 6 10h3l-4 6h14l-4-6h3Z"/><path d="M12 16v6"/>'],
  carte: ["Carte", '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15M15 6v15"/>'],
  parapente: ["Parapente", '<path d="M3 8c5-5 13-5 18 0"/><path d="m3 8 9 10M21 8l-9 10M8.5 5.3 12 18M15.5 5.3 12 18"/><circle cx="12" cy="20" r="1.5"/>'],
  boussole: ["Boussole", '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>'],
  lac: ["Lac", '<path d="m3 12 5-7 3 4 2-2 5 5"/><path d="M3 16c2 0 2.5 1.5 4.5 1.5S10 16 12 16s2.5 1.5 4.5 1.5S19 16 21 16M3 20c2 0 2.5 1.5 4.5 1.5S10 20 12 20s2.5 1.5 4.5 1.5S19 20 21 20"/>'],
  antenne: ["Réseau", '<circle cx="12" cy="9" r="1.5"/><path d="M12 11v10M9 21h6"/><path d="M8.5 5.5a5 5 0 0 0 0 7M15.5 5.5a5 5 0 0 1 0 7M5.5 3a9 9 0 0 0 0 12M18.5 3a9 9 0 0 1 0 12"/>'],
};
const ICONE_MELANGE = { "Ski de rando": "rando", "Carte IGN": "carte", "Neige récente": "flocon", "Photo d'été": "sommet", "Carte d'hiver": "sapin", "Randonnée d'été": "marche", "Photo et courbes": "sommet", "Soleil et ombres": "soleil", "Réseau mobile": "antenne" };
const MELANGES_DEPART = ["Ski de rando", "Carte IGN", "Neige récente", "Photo d'été", "Carte d'hiver"];   // celles que chacun a au départ ; les autres attendent dans les suggestions
const MELANGES_NOUVEAUX = ["Photo et courbes", "Randonnée d'été", "Soleil et ombres", "Réseau mobile"];                       // marquées « nouvelle » dans les suggestions
let configsBase = memoire.lire("configsBase", MELANGES_DEPART).filter(n => MELANGES[n]);                  // les toutes prêtes ajoutées, dans l'ordre
let looksBase = memoire.lire("looksBase", {});
let suggestionsRetirees = memoire.lire("suggestionsRetirees", []);                                       // suggestions qu'on ne veut plus voir (restent dans Mes configurations si ajoutées)
let modeSugg = false, confirmeSugg = null, minuterieSugg;                                                           // nom et icône changés d'une toute prête : { "Ski de rando": { nom, icone } }
let modeConfigs = "", confirmeRetrait = null, minuterieRetrait, minuterieAppui, doigtPose = false, tempsDoigtLeve = 0, ficheConfig = null, iconeChoisie = "rando";
const dessinIcone = cle => `<svg viewBox="0 0 24 24" aria-hidden="true">${(ICONES_CONFIG[cle] || ICONES_CONFIG.carte)[1]}</svg>`;
function mesConfigs() {                                            // toutes les cases, dans l'ordre : toutes prêtes ajoutées, puis les miennes
  return [...configsBase.map(n => ({ base: n, nom: looksBase[n]?.nom || n, icone: looksBase[n]?.icone || ICONE_MELANGE[n] || "carte", pile: Object.entries(MELANGES[n]) })),
          ...dispositions.map(d => ({ ...d, perso: d, icone: d.icone || "carte" }))];
}
const cleConfig = c => c.base ? "b:" + c.base : "p:" + dispositions.indexOf(c.perso);
const justeApresAppuiLong = () => doigtPose || Date.now() - tempsDoigtLeve < 350;     // le doigt qui se lève après l'appui long ne compte pas comme un toucher
function appliquerDisposition(d) {
  const pile = d.pile.filter(([id]) => COUCHES[id]), ids = pile.map(([id]) => id);
  for (const id in COUCHES) reglages[id] = ids.includes(id);
  for (const [id, v] of pile) regler(id, v);
  if (d.detail != null) { const c = cartes.scan25.choixDetail; c.value = d.detail; c.onchange(); }
  for (const id in d.ombres || {}) if (cartes[id]?.ombre) { cartes[id].ombre.value = d.ombres[id]; cartes[id].ombre.oninput(); }
  if (d.refuges != null && $("couche-refuges").checked !== d.refuges) $("couche-refuges").click();
  ordre = [...ids, ...ordre.filter(id => !ids.includes(id))]; garderOrdre();
}
function caseConfig(c, ici) {
  const b = el("button", null, "cfgCase"), cle = cleConfig(c); b.innerHTML = dessinIcone(c.icone); b.append(el("span", c.nom));
  b.oncontextmenu = e => e.preventDefault();                       // pas de menu du téléphone sur l'appui long
  if (modeConfigs === "retrait") {
    b.setAttribute("aria-label", "Retirer : " + c.nom);
    if (confirmeRetrait === cle) { b.classList.add("cfgConfirme"); b.replaceChildren(el("b", "Retirer ?"), el("span", "Touche encore")); }
    else b.append(el("i", "×", "cfgCroix"));
    b.onclick = () => {
      if (justeApresAppuiLong()) return;
      if (confirmeRetrait !== cle) { confirmeRetrait = cle; clearTimeout(minuterieRetrait); minuterieRetrait = setTimeout(() => { confirmeRetrait = null; listerDispositions(); }, 3000); return listerDispositions(); }
      retirerConfig(c);
    };
  } else if (modeConfigs === "modif") {
    b.setAttribute("aria-label", "Modifier : " + c.nom); b.append(el("i", "✎", "cfgCrayon")); b.onclick = () => ouvrirFiche(c);
  } else {
    b.setAttribute("aria-pressed", JSON.stringify(c.pile) === ici && (c.detail == null || c.detail === detailActuel()));
    b.onclick = () => { if (!justeApresAppuiLong()) appliquerDisposition(c); };
    b.onpointerdown = e => {
      const x0 = e.clientX, y0 = e.clientY; clearTimeout(minuterieAppui);
      minuterieAppui = setTimeout(() => { doigtPose = true; const leve = () => { doigtPose = false; tempsDoigtLeve = Date.now(); }; addEventListener("pointerup", leve, { capture: true, once: true }); addEventListener("pointercancel", leve, { capture: true, once: true }); navigator.vibrate?.(30); fermerVoletsConfig(); modeConfigs = "retrait"; confirmeRetrait = null; listerDispositions(); }, 550);
      b.onpointermove = m => { if (Math.hypot(m.clientX - x0, m.clientY - y0) > 12) clearTimeout(minuterieAppui); };      // le doigt glisse : c'est un défilement
    };
    b.onpointerup = b.onpointercancel = b.onpointerleave = () => clearTimeout(minuterieAppui);
  }
  return b;
}
function listerDispositions() {
  const ici = JSON.stringify(pileActuelle()), liste = $("melanges"), volet = !$("ajoutConfig").hidden || !$("formDispo").hidden;
  liste.classList.toggle("cfgModeRetrait", modeConfigs === "retrait"); liste.classList.toggle("cfgModeModif", modeConfigs === "modif");
  liste.replaceChildren(...mesConfigs().map(c => caseConfig(c, ici)));
  $("aideConfigs").hidden = !modeConfigs; $("aideConfigs").textContent = modeConfigs === "retrait" ? "Touche une case deux fois pour la retirer." : "Touche une configuration pour changer son nom ou son icône.";
  $("bFiniConfigs").hidden = !modeConfigs; $("bDispo").hidden = !!modeConfigs || volet; $("bModifConfigs").hidden = !!modeConfigs || volet;
  if (!$("ajoutConfig").hidden) listerSuggestions();
  const bouton = d => {                                              // vue 3D : boutons simples, sans icône
    const b = el("button", d.nom); b.setAttribute("aria-pressed", JSON.stringify(d.pile) === ici && (d.detail == null || d.detail === detailActuel())); return b;
  };
  if (viseur) {                                                      // face à la montagne, seuls ces modes sont utiles
    const mode = (nom, oui, f) => { const b = el("button", nom); b.setAttribute("aria-pressed", !!oui); b.onclick = f; return b; };
    $("dispos3D").replaceChildren(mode("Appareil photo", viseur.photo, allumerPhoto), mode("Dessin", !viseur.carte && !viseur.photo, () => configurerViseur(null)), ...["Photo d'été", "Carte d'hiver"].map(nom => mode(nom, viseur.carte === nom, () => configurerViseur({ nom, pile: Object.entries(MELANGES[nom]) }))));
  } else $("dispos3D").replaceChildren(...mesConfigs().map(d => { const b = bouton(d); b.onclick = () => disposer3D(d); return b; }));
  $("bRecaler").textContent = viseur?.photo ? "Caler sur la crête" : "Annuler le calage";
}
function retirerConfig(c) {
  if (c.base) { configsBase = configsBase.filter(n => n !== c.base); memoire.ecrire("configsBase", configsBase); }
  else { dispositions = dispositions.filter(y => y !== c.perso); memoire.ecrire("dispositions", dispositions); }
  confirmeRetrait = null; if (!mesConfigs().length) modeConfigs = ""; dire("Configuration retirée."); listerDispositions();
}
function listerSuggestions() {                                     // les toutes prêtes, en cases ; celles déjà ajoutées sont grisées
  const noms = Object.keys(MELANGES).filter(n => !suggestionsRetirees.includes(n));
  if (!noms.length) modeSugg = false;
  $("suggestions").classList.toggle("cfgModeRetrait", modeSugg);
  $("suggestions").replaceChildren(...noms.map(n => {
    const deja = configsBase.includes(n), b = el("button", null, "cfgCase" + (deja ? " cfgDeja" : "")); b.type = "button"; b.innerHTML = dessinIcone(ICONE_MELANGE[n] || "carte"); b.append(el("span", n));
    b.oncontextmenu = e => e.preventDefault();                     // pas de menu du téléphone sur l'appui long
    if (modeSugg) {                                                // retrait : deux touchers retirent la case des suggestions
      b.setAttribute("aria-label", "Retirer des suggestions : " + n);
      if (confirmeSugg === n) { b.classList.add("cfgConfirme"); b.replaceChildren(el("b", "Retirer ?"), el("span", "Touche encore")); }
      else b.append(el("i", "×", "cfgCroix"));
      b.onclick = () => {
        if (justeApresAppuiLong()) return;
        if (confirmeSugg !== n) { confirmeSugg = n; clearTimeout(minuterieSugg); minuterieSugg = setTimeout(() => { confirmeSugg = null; listerSuggestions(); }, 3000); return listerSuggestions(); }
        suggestionsRetirees.push(n); memoire.ecrire("suggestionsRetirees", suggestionsRetirees); confirmeSugg = null; dire("Suggestion retirée."); listerSuggestions();
      };
      return b;
    }
    if (deja) { b.setAttribute("aria-disabled", "true"); b.setAttribute("aria-label", n + " : déjà ajoutée"); b.append(el("i", "✓", "cfgCoche")); b.onclick = () => {}; }
    else {
      if (MELANGES_NOUVEAUX.includes(n)) b.append(el("i", "nouvelle", "cfgNouv"));
      b.onclick = () => { if (justeApresAppuiLong()) return; configsBase.push(n); memoire.ecrire("configsBase", configsBase); $("ajoutConfig").hidden = true; appliquerDisposition({ nom: n, pile: Object.entries(MELANGES[n]) }); dire("Configuration ajoutée."); listerDispositions(); };
    }
    b.onpointerdown = e => {                                       // appui long : les croix apparaissent
      const x0 = e.clientX, y0 = e.clientY; clearTimeout(minuterieAppui);
      minuterieAppui = setTimeout(() => { doigtPose = true; const leve = () => { doigtPose = false; tempsDoigtLeve = Date.now(); }; addEventListener("pointerup", leve, { capture: true, once: true }); addEventListener("pointercancel", leve, { capture: true, once: true }); navigator.vibrate?.(30); modeSugg = true; confirmeSugg = null; listerSuggestions(); }, 550);
      b.onpointermove = m => { if (Math.hypot(m.clientX - x0, m.clientY - y0) > 12) clearTimeout(minuterieAppui); };
    };
    b.onpointerup = b.onpointercancel = b.onpointerleave = () => clearTimeout(minuterieAppui);
    return b;
  }));
  $("aideSugg").textContent = modeSugg ? "Touche une case deux fois pour la retirer des suggestions. Elle reste dans tes configurations." : "Touche une case pour l'ajouter à tes configurations. Appui long : retirer des suggestions.";
  $("bFiniSugg").hidden = !modeSugg; $("bCreerConfig").hidden = modeSugg;
  $("bRemettreSugg").hidden = modeSugg || !suggestionsRetirees.length;
}
$("bFiniSugg").onclick = () => { modeSugg = false; confirmeSugg = null; listerSuggestions(); };
$("bRemettreSugg").onclick = () => { suggestionsRetirees = []; memoire.ecrire("suggestionsRetirees", suggestionsRetirees); dire("Suggestions remises."); listerSuggestions(); };
function fermerVoletsConfig() { $("ajoutConfig").hidden = true; $("formDispo").hidden = true; $("nomDispo").blur(); }
function ouvrirFiche(c) {                                          // c : la configuration à modifier ; rien : en créer une avec ce qui est à l'écran
  fermerVoletsConfig(); modeConfigs = ""; ficheConfig = c || null; iconeChoisie = c?.icone || "rando";
  $("titreFiche").textContent = c ? "Modifier la configuration" : "Créer ma configuration"; $("bOkFiche").textContent = c ? "OK" : "Enregistrer";
  $("noteFiche").textContent = c ? "" : "Elle retient les cartes affichées, leur ordre et leur transparence.";
  $("nomDispo").value = c?.nom || ""; $("formDispo").hidden = false; dessinerIcones(); listerDispositions();
  $("formDispo").scrollIntoView({ block: "nearest" }); if (!c) $("nomDispo").focus();
}
function dessinerIcones() {
  $("icones").replaceChildren(...Object.entries(ICONES_CONFIG).map(([k, [nom]]) => {
    const b = el("button"); b.type = "button"; b.innerHTML = dessinIcone(k); b.append(el("span", nom)); b.setAttribute("aria-pressed", k === iconeChoisie);
    b.onclick = () => { iconeChoisie = k; dessinerIcones(); }; return b;
  }));
  const a = el("div", null, "cfgCase"); a.innerHTML = dessinIcone(iconeChoisie); a.append(el("span", $("nomDispo").value.trim() || "Nom")); $("apercuConfig").replaceChildren(a);
}
$("nomDispo").oninput = dessinerIcones;
$("bDispo").onclick = () => { fermerVoletsConfig(); modeConfigs = ""; modeSugg = false; confirmeSugg = null; $("ajoutConfig").hidden = false; listerDispositions(); $("ajoutConfig").scrollIntoView({ block: "nearest" }); };
$("bFermerAjout").onclick = () => { $("ajoutConfig").hidden = true; listerDispositions(); };
$("bCreerConfig").onclick = () => ouvrirFiche();
$("bModifConfigs").onclick = () => { fermerVoletsConfig(); modeConfigs = "modif"; listerDispositions(); };
$("bFiniConfigs").onclick = () => { modeConfigs = ""; confirmeRetrait = null; listerDispositions(); };
$("bAnnulerFiche").onclick = () => { fermerVoletsConfig(); listerDispositions(); };
$("formDispo").onsubmit = e => {
  e.preventDefault(); const nom = $("nomDispo").value.trim(), c = ficheConfig;
  if (!nom) { $("nomDispo").focus(); return dire("Donne un nom à la configuration."); }
  let ok;
  if (c?.base) { looksBase[c.base] = { nom, icone: iconeChoisie }; ok = memoire.ecrire("looksBase", looksBase); }
  else if (c?.perso) { c.perso.nom = nom; c.perso.icone = iconeChoisie; ok = memoire.ecrire("dispositions", dispositions); }
  else {
    const d = { nom, icone: iconeChoisie, pile: pileActuelle(), detail: detailActuel(), refuges: $("couche-refuges").checked, ombres: Object.fromEntries(ordre.filter(id => active(id) && cartes[id].ombre).map(id => [id, +cartes[id].ombre.value])) }, i = dispositions.findIndex(y => y.nom.toLowerCase() === nom.toLowerCase());
    if (i >= 0) dispositions[i] = d; else dispositions.push(d);      // même nom : la configuration est remplacée
    ok = memoire.ecrire("dispositions", dispositions);
  }
  dire(ok ? (c ? "Configuration modifiée." : "Configuration enregistrée.") : "Ce téléphone refuse d'enregistrer.");
  fermerVoletsConfig(); listerDispositions();
};
// Change de configuration sans quitter la 3D : la caméra ne bouge pas, la carte 2D suit l'endroit regardé pour charger les bonnes images
let tourDispo3D = 0;
async function disposer3D(d) {
  if (!carte3D) return; const n = ++tourDispo3D, c = carte3D.getCenter(), g = $("dispos3D").scrollLeft; carte.setView([c.lat, c.lng], carte.getZoom(), { animate: false }); appliquerDisposition(d); $("dispos3D").scrollLeft = g; habillerSoleil3D(); rhabiller3D();
  const lentes = ordre.filter(id => active(id) && COUCHES[id].satellite).map(id => cartes[id].couche); if (!lentes.length) return;      // images satellite : il faut d'abord la liste des passages
  $("etat3D").textContent = "Chargement de la carte…"; await Promise.race([Promise.all(lentes.map(l => l.verifier())), pause(12000)]).catch(() => {}); if (n !== tourDispo3D || !carte3D) return; $("etat3D").textContent = ""; rhabiller3D();
}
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
  hiver: ["Neige récente", "La vraie photo prise par le satellite Sentinel-2 (Copernicus), à la date affichée. Il passe tous les 2 à 5 jours. L'appli propose le dernier passage dégagé à l'écran ; les flèches montrent celui d'avant ou d'après. Un point de l'image mesure 10 m sur le terrain. Les nuages sont comptés par Copernicus, qui peut les confondre avec la neige. Les jours très nuageux ne sont pas dans la liste."],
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
  soleil: ["Soleil et ombres", "Les ombres des montagnes à l'heure que tu choisis, calculées sur le relief, sans les nuages. Touche la carte pour y poser le cercle : il montre la course du soleil, et l'appli fait la moyenne du soleil sur tout ce qu'il entoure (91 points, et une paroi compte pour sa surface réelle). Sa taille se règle dans les détails. Le bouton rond le cache : tu as alors les heures exactes de l'endroit visé. Touche l'heure pour les détails et pour choisir « Le point » ou « Tout le cercle ». Ces heures tiennent compte du relief, pas des arbres."],
  cign: ["Sentiers IGN", "Les sentiers et les chemins de l'IGN. Pointillé : sentier. Trait plein : chemin carrossable."],
  cosm: ["Sentiers OSM", "Les sentiers d'OpenStreetMap, dessinés par les contributeurs. Pointillé : sentier. Trait plein : chemin carrossable."],
  infosCarte: ["Informations sur la carte", "Touche une case pour afficher ou cacher. Stations : remontées de l'IGN, pistes d'OpenStreetMap ; les étiquettes carrées donnent les remontées ouvertes d'après le bulletin de la station, « ? » veut dire pas de relevé. Ski de fond : domaines et pistes ouvertes de Nordic France, tracé d'OpenStreetMap. BRA : le risque d'avalanche publié par Météo-France pour chaque massif, et les limites des massifs. Sorties récentes : Camptocamp, et Skitour avec ta clé. Relais radio : réseau de secours en montagne de l'Isère. Refuges : refuges.info."],
  alpin: ["Stations", "Les remontées mécaniques viennent de l'IGN, les pistes de ski alpin d'OpenStreetMap. Pistes : trait plein vert, bleu, rouge ou noir. Remontées : trait gris avec des barreaux ; en 3D, le câble et ses pylônes sont à leur vraie hauteur. Les pistes de ski de fond ont leur propre case, en tirets fins bordés de blanc. Touche une ligne pour voir son nom. Étiquettes carrées : remontées ouvertes sur le total, d'après le bulletin de la station, relevé trois fois par jour. « ? » : pas de relevé, touche pour avoir le lien."],
  fond: ["Ski de fond", "Les domaines viennent de Nordic France, avec le nombre de pistes ouvertes. Le tracé des pistes vient d'OpenStreetMap : tirets fins bordés de blanc, verts, bleus, rouges ou noirs selon la difficulté, violets quand elle n'est pas indiquée."],
  configs: ["Mes configurations", "Une configuration retient les cartes affichées, leur ordre et leur transparence. Touche-la pour tout retrouver d'un coup. « Ajouter une configuration » en propose des toutes prêtes, ou garde ce que tu as à l'écran. « Modifier » change son nom et son icône. Appui long : la retirer."],
  zones: ["Hors ligne", "Une zone téléchargée marche sans réseau et en mode avion. « Modifier » ajoute ou enlève des cartes : seul ce qui manque est téléchargé."],
  decor: ["Décor", "En 3D, dessine les arbres, les bâtiments, les remontées, les lignes électriques et les lacs. Leur place et leur hauteur viennent de l'IGN (BD TOPO, BD Forêt, LiDAR HD). Leur aspect est imaginé : fenêtres, matières et branches ne sont pas des relevés. Sur données mobiles, seul le plus proche est chargé. Éteins-le si la 3D n'est pas fluide. La roche des parois reste affichée, Décor allumé ou éteint : prise d'en haut, la photo s'y étire en coulures. La forme de la paroi et la teinte sont vraies ; fissures, dalles et grain sont imaginés."],
  place: ["Images déjà vues", "L'appli garde les cartes que tu regardes, pour les réafficher plus vite. Tu peux les vider sans perdre tes zones ni tes traces."],
  skitour: ["Skitour", "Ta clé permet d'afficher les topos et les sorties de Skitour. Elle reste dans ton téléphone."],
  bilan: ["Montées et descentes", "Calculées avec l'altitude lissée. Une bosse de moins de 40 m n'a pas sa ligne, elle compte seulement dans le D+ si elle dépasse le flou des mesures. La durée et la vitesse sont sans les arrêts. Un arrêt de moins de 4 à 6 minutes n'est pas toujours vu, et des conversions très lentes peuvent être prises pour un arrêt. La trace, elle, garde tous ses points."],
  temps: ["Calcul du temps", "Le temps vient de ces trois vitesses, du dénivelé et de la distance. Il ne compte pas les pauses. Règle-les selon ton rythme."],
  cumul: ["Neige et pluie tombées", "La quantité calculée par les modèles de Météo-France sur la période choisie, posée sur la carte."],
  viseur: ["Jumelles", "L'appli calcule la ligne des crêtes depuis ta position et la pose sur l'image. « Caler sur la crête » cherche la limite entre la montagne et le ciel, et corrige la boussole. Un nom est décalé ? Glisse-le sur son sommet : tout suit. « Figer » garde l'image : tu peux baisser le téléphone, zoomer et te déplacer dedans ; « Reprendre » relance l'appareil photo. + et −, deux doigts ou un double appui zooment : à chaque cran, plus de noms. Une fois zoomé, glisse le doigt pour te déplacer ; le cadre jaune montre où tu regardes. Dans « Options » : les autres vues et les réglages. « Masquer les boutons » enlève tous les boutons, un toucher les ramène. « Sommets cachés » ajoute les sommets juste derrière une crête : nom en italique, trait pointillé vers leur vraie place. Touche un nom pour sa fiche. Noms : IGN."],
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
  const couche = def.neige ? new CouchePhotoHiver({ opacity: curseur.value / 100 }, etat) : def.satellite ? new CoucheNeigeRecente({ opacity: curseur.value / 100 }, etat, dates) : def.soleil ? new CoucheSoleil({ opacity: curseur.value / 100, attribution: "" }, etat) : def.sentiers ? new CoucheSentiers({ opacity: curseur.value / 100, attribution: "" }, etat, def.sentiers) : def.reseau ? new CoucheReseau({ opacity: curseur.value / 100, maxZoom: ZOOM_MAXI }) : creerCouche(def, { opacity: curseur.value / 100, className: def.ombrage ? "ombrage" : "", ombrage: def.ombrage, ombre: (reglages["ombre-" + id] ?? OMBRE_DEPART) / 100, teinte: def.teintable && reglages["teinte-" + id] || "" }, etat);

  if (def.ombrage) {                                               // second curseur : adoucir seulement les versants à l'ombre
    const d = el("label", null, "fondu ombres"), c = ombre = el("input"), v = el("output"); c.type = "range"; c.min = 0; c.max = 100; c.step = 5; c.id = "ombre-" + id; c.value = reglages["ombre-" + id] ?? OMBRE_DEPART; v.textContent = c.value + " %";
    c.setAttribute("aria-label", "Adoucir les ombres : " + def.nom); c.onpointerdown = () => effacerPanneau(bloc); c.oninput = () => { if ($("panneau").classList.contains("regle")) effacerPanneau(bloc); v.textContent = c.value + " %"; garderReglage("ombre-" + id, +c.value); couche.reglerOmbre(c.value / 100); };
    d.append(el("span", "Adoucir les ombres"), c, v); bloc.append(d);
  }
  if (def.neige) {
    const l = el("label", null, "choix"), c = el("input"); c.type = "checkbox"; c.id = "comblerNeige"; c.checked = reglages.comblerNeige !== false; c.onchange = () => { garderReglage("comblerNeige", c.checked); couche.eachLayer(t => t.redraw()); };
    l.append(c, el("span", "Combler les zones sans neige entourées de neige")); bloc.append(l, ...(ESSAI_3D ? [boutonNeigeForet()] : []), el("p", "Toujours la neige de " + TEXTE_NEIGE + ", quand elle est descendue bas, pas celle d'aujourd'hui. Pour l'enneigement récent, regarde Copernicus.", "note"));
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
    const l = el("label", null, "choix"), s = el("input"); s.type = "checkbox"; s.id = "suitePlan"; s.checked = reglages.suitePlan === true; s.onchange = () => { garderReglage("suitePlan", s.checked); if (couche._map) { couche._resetView?.(); couche.redraw(); } };
    l.append(s, el("span", "De très près, passer au Plan IGN (plus net)")); bloc.append(l);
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
const ORDRE_GALERIE = ["scan25", "toponymes", "routes", "pentes", "mnthd", "ski", "cign", "cosm", "photohiver", "photo", "courbes", "plan", "topo", "osm", "hiver", "soleil", "reseau", "mnshd", "mnt"], NOMS_OUTILS = { mnthd: "Ombrage du relief", mnshd: "Ombrage avec arbres", mnt: "Ombrage IGN" };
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

