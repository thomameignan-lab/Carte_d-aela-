/* « Informations sur la carte » : ce qui se pose par-dessus la carte, en petites cases à toucher, comme les configurations. Bleu : affiché.
   Chaque case garde son interrupteur (caché) : le reste de l'appli s'en sert toujours. Un point « ! » dit qu'un service ne répond pas ; la raison est écrite sous les cases. */
const CASES_INFOS = [["noms", "Sommets", "sommet"], ["refuges", "Refuges", "refuge"], ["alpin", "Stations", '<path d="M3 7 21 3"/><path d="M12 5v5"/><path d="M7 10h10v3a5 5 0 0 1-10 0Z"/><path d="M7 21l10-3"/>'], ["fond", "Ski de fond", "fond"],
  ["bra", "BRA", '<path d="M12 3 22 20H2Z"/><path d="M12 9.5v5M12 17.4v.1"/>'], ["sorties", "Sorties récentes", '<path d="M4 20c5 0 3-7 8-7s4-7 8-9"/><circle cx="4" cy="20" r="1.5"/><circle cx="20" cy="4" r="1.5"/>'], ["relais", "Relais radio", "antenne"]];
{ const soucis = $("soucisInfos"), cases = CASES_INFOS.map(([id, nom, icone]) => {
    const c = $("couche-" + id), l = c.closest("label"), etat = l.querySelector(".etat"), n = el("span", nom, "nom"); l.className = "cfgCase infoCase"; l.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (icone[0] === "<" ? icone : ICONES_CONFIG[icone][1]) + "</svg>"; l.prepend(c); l.append(n, etat); $("dessus").append(l); return { id, nom, c, etat }; });
  const dire2 = () => { const l = cases.filter(o => o.c.checked && o.etat.textContent); soucis.hidden = !l.length; soucis.textContent = l.map(o => o.nom + " : " + o.etat.textContent).join(". ") + "."; lettres.hidden = !$("couche-refuges").checked; };
  // « BRA » règle les deux : le risque de chaque massif et le contour des massifs
  const bra = $("couche-bra"), contours = $("couche-contoursBra"), accorder = () => { if (contours.checked !== bra.checked) contours.click(); }; contours.closest("label").hidden = true; $("dessus2").append(contours.closest("label")); bra.addEventListener("change", accorder); accorder();
  const lettres = $("reperes").querySelector(".note"); $("dessus2").append(lettres, $("blocRelais")); $("dessus").addEventListener("change", dire2); const o = new MutationObserver(dire2); for (const q of cases) o.observe(q.etat, { childList: true, characterData: true, attributes: true }); dire2(); }
const compterFiltres = () => { const n = [["noteSorties", "0", "pourSorties"], ["skiSorties", "9"], ["denivMin", "0", "pourSorties"], ["denivMax", "0", "pourSorties"], ["versantTopos", "", "pourTopos"]].filter(([id, v, c]) => $(id).value !== v && (!c || (c === "pourTopos") === enTopos())).length; $("bVolet").textContent = (enTopos() ? "Filtres" : "Trier, filtrer") + (n ? " · " + n : ""); };
$("filtres").addEventListener("change", compterFiltres); for (const b of $("genreSorties").children) b.addEventListener("click", compterFiltres); setTimeout(compterFiltres);

/* Démarrage : on rouvre la dernière trace */
activerTrace(traces.find(t => t.id === memoire.lire("active", 0)) || traces.find(t => t.visible) || creerTrace());
window.Android?.pret?.(); if (versionWeb) caches.open("carte-aela-1").then(c => c.put("demarre", new Response("oui"))).catch(() => {});                                          // dit à la coquille que la page a bien démarré
