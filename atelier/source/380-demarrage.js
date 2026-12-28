/* Rangement des interrupteurs qui ne sont pas des cartes : ils suivent les autres dans l'onglet Carte */
{ const ligne = id => $("couche-" + id).closest("label"), r = $("reperes"); $("dessus").append(ligne("noms"), ligne("alpin"), ligne("bra"), ligne("contoursBra"), ligne("refuges"), r.querySelector(".note")); $("dessus2").append(ligne("sorties"), ligne("fond"), ligne("relais"), $("blocRelais")); }
const compterFiltres = () => { const n = [["noteSorties", "0", "pourSorties"], ["skiSorties", "9"], ["versantTopos", "", "pourTopos"]].filter(([id, v, c]) => $(id).value !== v && (!c || (c === "pourTopos") === enTopos())).length; $("filtres").firstElementChild.textContent = "Filtres" + (n ? " · " + n : ""); };
$("filtres").addEventListener("change", compterFiltres); for (const b of $("genreSorties").children) b.addEventListener("click", compterFiltres); setTimeout(compterFiltres);

/* Démarrage : on rouvre la dernière trace */
activerTrace(traces.find(t => t.id === memoire.lire("active", 0)) || traces.find(t => t.visible) || creerTrace());
window.Android?.pret?.(); if (versionWeb) caches.open("carte-aela-1").then(c => c.put("demarre", new Response("oui"))).catch(() => {});                                          // dit à la coquille que la page a bien démarré
