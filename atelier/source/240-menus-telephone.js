/* Téléphone : barre du bas et feuilles */
const TITRES = { pCartes: "Carte", pTrace: "Ma trace", pMeteo: "Conditions", pBra: "Bulletin avalanche", pSorties: "Où aller", pListe: "Mes traces", pReglages: "Réglages" }, PARENTS = { pTrace: "pListe", pBra: "pMeteo" };
function fermerFeuille() { if (bande.ouverte) fermerBande(); choisirContour(null); montrerPanneau(); if (MOBILE.matches) cadresZones.clearLayers(); if (MOBILE.matches) epingle.remove(); $("panneau").classList.remove("ouvert"); for (const b of document.querySelectorAll("[data-feuille]")) b.setAttribute("aria-pressed", false); }
function ouvrirFeuille(id, detail) {
  if (id === "pMeteo" && !detail && MOBILE.matches) return ouvrirBande();
  if (!detail && id !== "pBra") bande.retour = false; const versBande = bande.retour; fermerFeuille(); bande.retour = versBande; if (!detail) $("pMeteo").classList.remove("heures", "carte"); montrer(id); if (id === "pCartes") dessinerVignettes(); if (id === "pReglages") listerZones(); else cadresZones.clearLayers(); $("bRetourTitre").hidden = !PARENTS[id]; $("bRetourTitre").onclick = () => ouvrirFeuille(PARENTS[id]); $("titre").textContent = TITRES[id]; titrer();
  $("panneau").classList.add("ouvert"); $("panneau").classList.toggle("trace", id === "pTrace"); $("panneau").classList.toggle("meteo", id === "pMeteo"); $("panneau").classList.toggle("bra", id === "pBra"); if (id !== "pBra") fermerPdf(); if (id === "pTrace") $(id).scrollTop = 0;      // une fiche de trace se lit toujours depuis le haut
  if (id !== "pSorties") finFicheCarte();
  document.querySelector(`[data-feuille=${PARENTS[id] || id}]`)?.setAttribute("aria-pressed", true);
}
for (const b of document.querySelectorAll("[data-feuille]")) b.onclick = () => b.getAttribute("aria-pressed") === "true" && (bande.ouverte || !$(b.dataset.feuille).hidden) ? (bande.retour = false, fermerFeuille()) : ouvrirFeuille(b.dataset.feuille);
$("bReglages").onclick = () => MOBILE.matches ? $("panneau").classList.contains("ouvert") && !$("pReglages").hidden ? fermerFeuille() : ouvrirFeuille("pReglages") : montrer("pReglages");
const fermerOuBande = () => { const q = bande.retour; bande.retour = false; q ? ouvrirBande() : fermerFeuille(); };      // un détail de la météo se referme sur le bandeau
$("bFermer").onclick = fermerOuBande;
/* Un titre qu'on déplie amène son contenu à l'écran : en entier s'il tient, sinon depuis le titre */
let titreTouche = null; addEventListener("click", e => { titreTouche = e.target.closest?.("summary")?.parentElement || titreTouche; }, true);
document.addEventListener("toggle", e => { const d = e.target; if (d !== titreTouche || !d.open) return; titreTouche = null; requestAnimationFrame(() => { const p = d.closest(".page"); if (p) d.scrollIntoView({ block: d.offsetHeight > p.clientHeight - 10 ? "start" : "nearest", behavior: "smooth" }); }); }, true);
carte.on("click", e => { if (enDessin || cadrage || dessinSorties) return; if (bande.ouverte) amenerSousMire(e.latlng); else if (bande.retour) fermerOuBande(); else if (meteoOuverte()) prevoir(e.latlng); else fermerFeuille(); });
