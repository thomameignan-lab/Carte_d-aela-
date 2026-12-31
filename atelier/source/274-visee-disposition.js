/* ======================================================================
   14f. VISÉE : LA DISPOSITION
   À l'écran : la direction avec la croix, « Options », « Figer » et le zoom. Tout le reste (les modes, le calage, les sommets cachés, masquer, l'aide) est dans le panneau « Options », fermé au départ. Leur apparence est dans 026-visee-apparence.css.
   Ce fichier ne calcule rien du panorama : il place, montre et cache.
   ====================================================================== */
const DUREE_MESSAGE = 10000;                                         // ms : un message s'efface tout seul, pour rendre le ciel ; un calcul en cours et une carte qui manque restent affichés

/* ---------- 1. RANGER LES BOUTONS ---------- */
{ const b = $("barreViseur"), boite = (id, ...dedans) => { const d = el("div"); d.id = id; d.append(...dedans); return d; };
  const image = (bouton, dessin, mot) => { bouton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + dessin + "</svg>"; bouton.append(el("span", mot)); return bouton; };
  const quitter = $("bQuitterViseur"), haut = boite("hautViseur", quitter, $("capViseur"), $("aideViseur")), options = el("button"), figer = el("button"), info = b.querySelector(".info") || boutonInfo("viseur"), masquer = el("button"), retour = $("bZoomViseur"), ancien = $("bRecaler").parentNode; b.before(haut); masquer.id = "bMasquer"; quitter.className = ""; $("aideViseur").setAttribute("role", "status");
  image(quitter, '<path d="M5 5l14 14M19 5L5 19"/>', "Quitter"); quitter.setAttribute("aria-label", "Quitter les jumelles"); figer.id = "bFiger"; figer.onclick = () => figerViseur(!viseur?.fixe); options.id = "bOptions"; options.setAttribute("aria-expanded", "false"); options.onclick = () => ouvrirOptions(true); image(options, '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>', "Options"); image(masquer, '<path d="M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12zM4 20L20 4"/>', "Masquer les boutons"); masquer.setAttribute("aria-label", "Masquer tous les boutons"); masquer.onclick = () => masquerBoutons(true);
  retour.replaceChildren($("repereLoupe"), el("span", "Revenir à ×1"));      // le petit repère et « Revenir » ne font plus qu'un bouton
  $("bCaches").textContent = "Sommets cachés"; $("colonneZoom").append(boite("duoZoom", $("bZoomPlus"), $("bZoomMoins")));
  const rang = boite("rangOptions", $("bRecaler"), $("bCaches"), masquer, info), panneau = boite("panneauViseur", $("dispos3D"), rang); panneau.hidden = true;
  panneau.addEventListener("click", e => { const q = e.target.closest("button"); if (q && q !== $("bCaches")) ouvrirOptions(false); });      // un choix referme le panneau ; « Sommets cachés » s'allume et s'éteint sans le fermer
  b.append(boite("gaucheViseur", retour, $("bAnnulerCalage")), $("colonneZoom"), boite("sortieViseur", options), figer, panneau, $("ficheSommet")); ancien.remove(); }

// Le panneau « Options » : un toucher sur le paysage ou la touche Retour le referme (273 et 360)
const optionsOuvertes = () => !$("panneauViseur").hidden;
function ouvrirOptions(oui) { if (oui === optionsOuvertes()) return; if (oui) fermerFicheSommet(); $("panneauViseur").hidden = !oui; $("barreViseur").classList.toggle("options", oui); $("bOptions").setAttribute("aria-expanded", oui); mesurerBoutons(); }

// Les messages de l'appli (« Appareil photo refusé »…) s'écrivent derrière les jumelles, donc invisibles : tant qu'elles sont ouvertes, ils passent devant
{ const ecran = $("vue3D"), m = $("message"), chezLui = document.createComment("place des messages"); m.before(chezLui); new MutationObserver(() => { const ici = ecran.classList.contains("viseur"); if (ici !== (m.parentNode === ecran)) ici ? ecran.append(m) : chezLui.after(m); }).observe(ecran, { attributes: true, attributeFilter: ["class"] }); }

/* ---------- 2. MASQUER ----------
   Plus aucun bouton : le paysage, sa crête et ses noms. On peut toujours tourner, glisser et zoomer à deux doigts. Un toucher bref ramène tout (appelé par appuiFin, dans 273). */
const boutonsMasques = () => $("vue3D").classList.contains("sansBoutons");
function masquerBoutons(oui) { if (oui === boutonsMasques()) return; $("vue3D").classList.toggle("sansBoutons", oui); ouvrirOptions(false); if (oui) { fermerFicheSommet(); dire("Touche l'écran pour ramener les boutons."); } else $("message").hidden = true; mesurerBoutons(); }
addEventListener("keydown", () => { if (viseur && boutonsMasques()) masquerBoutons(false); });      // au clavier, sur un ordinateur : n'importe quelle touche

/* ---------- 3. CE QUI EST UTILE MAINTENANT ----------
   Appareil photo : « Caler sur la crête ». Autres modes : « Annuler le calage », seulement s'il y a un calage à annuler. Appelée à chaque image : elle ne touche à la page que si ça change. */
function accorderBoutons(v) { const cache = !v.photo && Math.abs(v.dc) + Math.abs(v.dh) < .05 || v.photo && !!v.fixe && v.zoomCam > 1.05, b = $("bRecaler"); if (b.hidden !== cache) b.hidden = cache; if (!v.photo && !$("bAnnulerCalage").hidden) $("bAnnulerCalage").hidden = true; }
let minuterieAide; const messageReste = t => /…$|non chargée/.test(t);
new MutationObserver(() => { const a = $("aideViseur"); clearTimeout(minuterieAide); a.hidden = false; if (!messageReste(a.textContent)) minuterieAide = setTimeout(() => { a.hidden = true; }, DUREE_MESSAGE); }).observe($("aideViseur"), { childList: true });
$("aideViseur").onclick = () => { $("aideViseur").hidden = true; };

/* ---------- 4. LES NOMS ÉVITENT LES BOUTONS ----------
   Place prise par les boutons, en points d'écran, mesurée seulement quand elle change.
   gauche, droite : colonnes { haut : là où elle commence, large }. haut : la case de la direction. bord : haut libre de l'écran (encoche). bas : plus bas que ça, un nom serait sous les boutons. */
const PLACE_BOUTONS = { bas: 1e9, bord: 6, haut: null, gauche: [], droite: [] };
function mesurerBoutons() {
  if (!viseur) return; const ecran = $("vue3D").getBoundingClientRect(), place = id => { const q = $(id).getBoundingClientRect(); return q.height > 1 ? { haut: q.top - ecran.top, bas: q.bottom - ecran.top, gauche: q.left - ecran.left, droite: q.right - ecran.left } : null; }, P = PLACE_BOUTONS;
  const g = place("gaucheViseur"); P.haut = place("hautViseur"); if (P.haut) P.bord = P.haut.haut; P.bas = Math.min(...["sortieViseur", "panneauViseur", "ficheSommet"].map(id => place(id)?.haut ?? 1e9)) - 4;
  P.gauche = g ? [{ haut: g.haut, large: g.droite + 6 }] : []; P.droite = [place("colonneZoom")].filter(q => q && q.haut < P.bas).map(q => ({ haut: q.haut, large: ecran.width - q.gauche + 6 }));
  const sous = P.haut ? P.haut.bas : P.bord; $("message").style.setProperty("--sousHaut", sous + "px"); const m = place("message"); if (m) { if (m.haut > ecran.height / 2) P.bas = Math.min(P.bas, m.haut - 4); else P.haut = P.haut ? { haut: P.haut.haut, bas: m.bas, gauche: Math.min(P.haut.gauche, m.gauche), droite: Math.max(P.haut.droite, m.droite) } : m; }      // un message de l'appli, quelques secondes
  ETIQUETTE.sommetEcran = sous + 6; tournerViseur();
}
{ const o = new ResizeObserver(mesurerBoutons); for (const id of ["vue3D", "message", "hautViseur", "gaucheViseur", "colonneZoom", "sortieViseur", "bFiger", "panneauViseur", "ficheSommet"]) o.observe($(id)); }
// Une plaque qui arrive à la hauteur d'une colonne de boutons, ou sous la case de la direction, s'en écarte petit à petit pour ne pas sauter
const largeurPrise = (colonnes, bas) => colonnes.reduce((m, p) => Math.max(m, p.large * rampe(bas, p.haut - 14, p.haut + 6)), 0), bordGauche = bas => largeurPrise(PLACE_BOUTONS.gauche, bas), bordDroit = (v, bas, w) => w - largeurPrise(PLACE_BOUTONS.droite, bas);
const bordHaut = (X, L) => { const { haut, bord } = PLACE_BOUTONS; return haut ? bord + (haut.bas + 6 - bord) * rampe(Math.min(X + L - haut.gauche, haut.droite - X + L), -20, -4) : bord; };
// Sommet visible posé devant une crête nettement plus haute que lui : sa plaque, au-dessus, couvrirait cette crête
const devantCrete = (v, n, k) => !!v.profil && creteVers(v, n.az) - n.t > 14 / k;
