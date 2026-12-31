/* ======================================================================
   18 ter. LA FICHE D'UN MASSIF, OU D'UN ENDROIT PRÉCIS : neige et vent heure par heure, vent aux quatre altitudes, vent depuis la chute, à venir, balises, sorties
   Les valeurs et les calculs de vent viennent de 331 (modèle de Météo-France, par Open-Meteo), les balises de 332, les sorties de 300 et 301. On décrit, on ne donne aucun avis.
   Un massif n'a pas UN vent : on lit plusieurs points. Le milieu (médiane) sert de repère, et l'écart entre secteurs est toujours montré.
   ouvrirMassifOu(m) : m est une ligne de MASSIFS, { id, nom } ou un numéro. ouvrirLieuOu({ lat, lng }, nom) : même fiche sur un seul point.
   Le dernier paramètre, facultatif, dit où ramène la flèche « ‹ » (et la touche Retour du téléphone).
   ====================================================================== */
const FICHE_AVANT = 72, FICHE_APRES = 48, KM_BALISES_OU = 8, KM_BALISES_LIEU = 15;      // heures passées et à venir ; km : balises autour des points lus d'un massif, ou autour d'un endroit
const FLECHES_OU = [..."↓↙←↖↑↗→↘"].map(f => f + "\uFE0E"), duSecteur = nom => (/^[eo]/.test(nom) ? "de l'" : "du ") + nom, variableOu = d => /^variable/.test(d?.dirTexte || "");      // la flèche montre où va le vent ; « variable » vient de 331 quand les secteurs ou les heures ne s'accordent pas
INFOS.ventMassif = ["Neige et vent d'un massif", "Un massif n'a pas un seul vent. L'appli lit le modèle de Météo-France en plusieurs points du massif. Trait : la valeur du milieu. Bande grise : du secteur le moins venté au plus venté. Le modèle a une maille de quelques kilomètres : il ne voit pas l'accélération du vent sur une crête ou dans un col. Rafales : à 10 m du sol du modèle, les mêmes à toutes les altitudes."];
INFOS.ventLieu = ["Neige et vent ici", "Valeurs du modèle de Météo-France pour ce seul point, à l'altitude choisie, qui n'est pas forcément celle du terrain. Le modèle a une maille de quelques kilomètres : il ne voit pas l'accélération du vent sur une crête ou dans un col. Rafales : à 10 m du sol du modèle, les mêmes à toutes les altitudes."];
INFOS.vent30 = ["Pourquoi 30 km/h ?", "C'est un repère arrondi. Des mesures à 10 m du sol montrent que la neige sèche commence le plus souvent à être déplacée entre 14 et 40 km/h de vent, 28 en moyenne. La neige mouillée demande plus de vent : 36 en moyenne. Ce seuil change avec la neige. Ici, le vent est celui du modèle en altitude, pas à 10 m du sol. Source : Li et Pomeroy, Journal of Applied Meteorology, 1997."];
INFOS.ventAltitudes = ["Vent à plusieurs altitudes", "Vent moyen du modèle, en km/h, toutes les 3 heures. La flèche montre où il va. Souligné : 30 km/h ou plus. « ≠ » : les secteurs du massif n'ont pas la même direction. Une altitude plus basse que le sol n'est pas montrée. Touche une altitude pour y calculer toute la fiche."];

/* --- 1. L'écran et son état --- */
const pageOu = el("section", null, "page"); pageOu.id = "pMassifOu"; pageOu.hidden = true; $("panneau").append(pageOu); TITRES.pMassifOu = "Massif";
let ficheOu = null, numeroFicheOu = 0, minuterieFicheOu;             // ficheOu = { nom, massif, lieu, points, revenir, heure lue, etat, sorties, balises, ouverts, glisse }
const ficheVisible = () => !!ficheOu && !pageOu.hidden && (!MOBILE.matches || $("panneau").classList.contains("ouvert"));
const massifFiche = m => { const l = massifOu(m); return l && { id: l[0], nom: l[1], contours: l[2], dedans: true }; };      // massifOu (331) accepte une ligne de MASSIFS, { id } ou un numéro
function ouvrirMassifOu(m, revenir = null) { const q = massifFiche(m); if (q) ouvrirFicheOu({ nom: q.nom, massif: q, lieu: null, points: pointsMassif(q), revenir }); }
function ouvrirLieuOu(pos, nom, revenir = null) {
  const lieu = { lat: +pos.lat, lng: +(pos.lng ?? pos.lon) }, m = massifA(lieu); ouvrirFicheOu({ nom: nom || "Endroit choisi", massif: m && massifFiche(m), lieu, points: [{ lat: lieu.lat, lon: lieu.lng }], revenir });
}
function ouvrirFicheOu(f) {
  if (enDessin || cadrage || dessinSorties) return; const avant = [...document.querySelectorAll(".page")].find(p => !p.hidden && p !== pageOu)?.id;
  ficheOu = { heure: null, etat: "", sorties: null, balises: null, ouverts: new Set(), glisse: null, avant: avant || "pCartes", ...f }; montrerFicheOu(); pageOu.scrollTop = 0; chargerFicheOu(); chercherSortiesOu();
}
function montrerFicheOu() {                                          // aussi au retour du bulletin ou de « Où aller » : la fiche revient telle quelle
  MOBILE.matches ? ouvrirFeuille("pMassifOu") : montrer("pMassifOu"); $("titre").textContent = ficheOu.nom; retourVers(ficheOu.revenir); dessinerFicheOu();
}
function retourVers(f) { $("bRetourTitre").hidden = !f; if (f) $("bRetourTitre").onclick = () => f(); }      // la touche Retour du téléphone appuie sur cette flèche quand elle est là, sinon elle ferme la feuille (voir 360)
function fermerMassifOu() { if (ficheVisible()) MOBILE.matches ? fermerFeuille() : ficheOu.revenir ? ficheOu.revenir() : montrer(ficheOu.avant); }
const motEtatOu = e => [e?.souci && e.souci + ".", e?.enAttente ? "La suite arrive toute seule, dans " + Math.max(1, e.attente) + " s environ (limite gratuite)." : ""].filter(Boolean).join(" ");
async function chargerFicheOu() {
  const f = ficheOu, n = ++numeroFicheOu; f.etat = "Chargement…"; dessinerFicheOu(); let e; try { e = await releveOu(f.points); } catch { e = { souci: souciReseau("Open-Meteo ne répond pas") }; }
  if (n !== numeroFicheOu || f !== ficheOu) return; f.etat = motEtatOu(e); dessinerFicheOu(); const c = f.points.find(p => p.nom === "centre") || f.points[0]; completerIsoOu(c.lat, c.lon); if (!f.lieu) releveBasOu([f.massif], ALTITUDES_OU);      // l'isotherme se demande à part, pour un seul endroit : le centre du massif. « ou:donnees » redessine quand elle arrive
}
document.addEventListener("ou:change", () => { if (ficheVisible()) chargerFicheOu(); });
document.addEventListener("ou:donnees", () => { clearTimeout(minuterieFicheOu); minuterieFicheOu = setTimeout(() => { if (ficheOu && ficheOu.etat !== "Chargement…") ficheOu.etat = motEtatOu(etatOu()); dessinerFicheOu(); }, 100); });
addEventListener("resize", () => { clearTimeout(minuterieFicheOu); minuterieFicheOu = setTimeout(dessinerFicheOu, 150); });

/* --- 2. Les calculs : ceux de 331, rangés pour la fiche. Une valeur absente reste absente, jamais 0 --- */
const connus = l => l.filter(v => v != null && Number.isFinite(v)), etendue = l => { const t = connus(l); return t.length ? { min: Math.min(...t), max: Math.max(...t), milieu: medianeOu(t) } : null; };
const sensHeure = l => directionZonesOu(l.map(([v, d]) => v != null && d != null ? { vecteur: versUV(v, d), dirAccord: 1 } : null));      // l = [[force, direction]] de chaque point à la même heure
const relevesFiche = () => ficheOu.points.map(p => ({ nom: p.nom || "", r: lireOu(p.lat, p.lon) })).filter(x => x.r);      // seulement les points déjà reçus
// Le vent à une altitude : les points du haut s'ils y sont, sinon ceux de la vallée
const ventsFiche = (alt = altitudeOu()) => { const haut = ficheOu.points.map(p => ({ nom: p.nom || "", r: lireOu(p.lat, p.lon, alt) })).filter(x => x.r && !x.r.sousSol); return haut.length || ficheOu.lieu ? haut : ventValleeOu(ficheOu.massif, alt); };
function serieFiche(l, lv) {                                             // le massif heure par heure : la valeur du milieu, et du plus faible au plus fort
  const h = Math.floor(Date.now() / 3600000) * 3600, rangsDe = q => q.map(({ r }) => new Map(r.temps.map((t, i) => [t, i]))), rangs = rangsDe(l), rangsV = rangsDe(lv), s = [];
  for (let t = h - FICHE_AVANT * 3600; t <= h + FICHE_APRES * 3600; t += 3600) { const v = (k, q = l, g = rangs) => q.map(({ r }, j) => r[k]?.[g[j].get(t)] ?? null), ve = v("vent", lv, rangsV), di = v("dir", lv, rangsV); s.push({ t, passe: t <= h, neige: etendue(v("neige")), vent: etendue(ve), raf: etendue(v("raf")), sens: sensHeure(ve.map((q, j) => [q, di[j]])) }); }
  return s;
}

/* --- 3. Les mots --- */
const nombreOu = v => Math.round(v).toLocaleString("fr-FR"), RIEN_OU = "pas de donnée";
// Un seul chiffre si les secteurs se ressemblent, sinon une fourchette
const fourchette = (e, ecart) => !e ? null : Math.round(e.max) - Math.round(e.min) >= ecart ? nombreOu(e.min) + " à " + nombreOu(e.max) : nombreOu(e.milieu);
const jourOu = (t, court) => new Date(t * 1000).toLocaleDateString("fr-FR", { weekday: court ? "short" : "long", day: "numeric" }), heureOu = t => new Date(t * 1000).getHours() + " h", motDuree = h => h < 36 ? Math.round(h) + " h" : Math.round(h / 24) + " jours";
const dixieme = v => v < .05 ? "0" : v < 10 ? v.toFixed(1).replace(".", ",") : nombreOu(v), ligneOu = (...x) => { const p = el("p"); p.append(...x); return p; }, grasOu = t => el("b", t), capitale = t => t[0].toUpperCase() + t.slice(1);
const titreInfoOu = (texte, cle) => { const h = el("h2", texte); if (cle) h.append(boutonInfo(cle)); return h; };
function replierOu(cle, titre, detail, ...contenu) {                  // une partie repliée ; elle reste ouverte quand la fiche se redessine
  const d = el("details"), s = el("summary", titre), f = ficheOu; if (detail) s.append(el("small", detail)); d.open = f.ouverts.has(cle); d.ontoggle = () => d.open ? f.ouverts.add(cle) : f.ouverts.delete(cle); d.append(s, ...contenu); return d;
}

/* --- 4. Dessiner toute la fiche --- */
function dessinerFicheOu() {
  if (!ficheVisible()) return; const f = ficheOu, haut = pageOu.scrollTop, l = relevesFiche(), lv = ventsFiche(), vallee = lv.some(x => x.r.bas), charge = f.etat === "Chargement…", tete = el("div", null, "teteOu"), fermer = el("button", "Fermer"); fermer.onclick = fermerMassifOu; tete.append(el("h2", f.nom), fermer);
  const blocs = [tete, el("p", "Vers " + metres(altitudeOu()) + ", estimation du modèle Météo-France (Open-Meteo)" + (f.lieu ? ", pour ce seul point." : ".") + modeleVentOu(), "sousOu")];
  const quand = l.length ? Math.min(...l.map(x => x.r.quand)) : 0, vieux = quand && Date.now() - quand > 3 * 3600000 + 600000;
  const etat = [charge && l.length ? "" : f.etat, quand && !charge && (vieux || f.etat) ? "Dernier relevé gardé : " + heureDite(quand) + "." : "", l.length && l.length < f.points.length && !charge ? "Valeurs pour " + l.length + " secteurs sur " + f.points.length + "." : "", vallee ? "Le massif est plus haut que cette altitude : vent lu au-dessus de la vallée (" + lv.map(x => x.nom.replace("vallée, ", "")).join(", ") + ")." : l.length && l.every(x => x.r.sousSol) ? "Le sol est plus haut que cette altitude : pas de vent." : l.some(x => x.r.sousSol) ? "Vent lu en " + l.filter(x => !x.r.sousSol).length + " point" + (l.filter(x => !x.r.sousSol).length > 1 ? "s" : "") + " sur " + l.length + " : ailleurs, le sol est plus haut que cette altitude." : "", l.length && !charge && ventManqueDitOu(f.points) ? ventManqueDitOu(f.points) + "." : "", l.some(x => x.r.autreModele) ? "Neige complétée par un autre modèle." : ""].filter(Boolean).join(" ");
  if (etat) { const p = el("p", etat, "souciOu"); p.setAttribute("role", "status"); blocs.push(p); }
  const grille = blocAltitudes();
  if (l.length) {
    const s = serieFiche(l, lv), lecture = el("div"), graph = el("div"), duo = el("div", null, "duoOu"); lecture.id = "lectureOu"; graph.id = "graphOu"; duo.append(blocVent(l, s, lv), blocVenir(l, lv)); blocs.push(titreInfoOu("Heure par heure", f.lieu ? "ventLieu" : "ventMassif"), lecture, graph, ...grille, duo); pageOu.replaceChildren(...blocs); dessinerGraphOu(graph, lecture, s, lv.length > 1);
  } else { if (!charge) { const b = el("button", "Réessayer", "largeOu"); b.onclick = chargerFicheOu; blocs.push(el("p", "Neige et vent : pas de donnée."), b); } pageOu.replaceChildren(...blocs, ...grille); }
  pageOu.append(blocBalisesOu(), blocSortiesOu()); if (f.massif) { const b = el("button", "Bulletin avalanche (BRA) : " + f.massif.nom, "largeOu"); b.id = "bBraOu"; b.onclick = braDepuisFiche; pageOu.append(b); }
  const g = $("grilleOu"); if (g) { g.scrollLeft = f.glisse ?? Math.max(0, (g.querySelector(".iciOu")?.offsetLeft || 0) - g.clientWidth * .55); g.onscroll = () => { f.glisse = g.scrollLeft; }; } pageOu.scrollTop = haut;
}
function braDepuisFiche() { ouvrirBra({ id: ficheOu.massif.id, nom: ficheOu.massif.nom, dedans: true }); if (!$("pBra").hidden) retourVers(montrerFicheOu); }      // la flèche ramène à la fiche, pas à la météo

/* Un seul graphique à deux étages, avec la même échelle de temps : le vent en haut, la neige dessous. Chacun garde son unité ; à droite de « maintenant », la prévision est plus pâle. */
function dessinerGraphOu(boite, lecture, s, plusieurs) {
  const L0 = Math.max(260, boite.clientWidth), bas = innerHeight <= 500, G = 28, D = 6, HV = bas ? 72 : 96, HN = bas ? 40 : 54, y0 = 34, yv = y0 + HV, n0 = yv + 24, yn = n0 + HN, H = yn + 20, n = s.length - 1, pas = (L0 - G - D) / n, X = i => G + i * pas, iNow = FICHE_AVANT, xn = X(iNow) + (Date.now() / 1000 - s[iNow].t) / 3600 * pas;
  const vMax = Math.max(60, Math.ceil(Math.max(0, ...s.map(x => x.vent?.max ?? 0)) / 30) * 30), nMax = Math.max(2, Math.ceil(Math.max(0, ...s.map(x => x.neige?.milieu ?? 0)))), YV = v => yv - v / vMax * HV, YN = v => yn - v / nMax * HN, T = (x, y, t, c = "", a = "start") => `<text x="${x}" y="${y}" class="${c}" text-anchor="${a}">${t}</text>`, k = v => v.toFixed(1);
  const o = [`<rect class="venirOu" x="${k(xn)}" y="${y0}" width="${k(L0 - D - xn)}" height="${yn - y0}"/>`];
  for (let v = 0; v <= vMax; v += vMax > 120 ? 60 : 30) o.push(`<path class="grilleOu" d="M${G} ${k(YV(v))}H${L0 - D}"/>`, T(G - 5, YV(v) + 4, v, "echelleOu", "end")); for (const v of [0, nMax]) o.push(`<path class="grilleOu" d="M${G} ${YN(v)}H${L0 - D}"/>`, T(G - 5, YN(v) + 4, v, "echelleOu", "end"));
  s.forEach((x, i) => { const h = new Date(x.t * 1000).getHours(); if (h === 0) o.push(`<path class="grilleOu" d="M${k(X(i))} ${y0}V${yn + 5}"/>`); if (h === 12 && i >= 10 && i <= n - 10) o.push(T(k(X(i)), yn + 16, jourOu(x.t, true), "echelleOu", "middle")); });
  // passé puis à venir : mêmes dessins, le second plus pâle. Une heure absente coupe le trait
  for (const [de, a, c] of [[0, iNow, ""], [iNow, n, "pale"]]) { let trait = "", bandes = "", suite = [];
    const finir = () => { if (plusieurs && suite.length > 1) bandes += "M" + suite.map(i => k(X(i)) + " " + k(YV(s[i].vent.max))).join("L") + "L" + [...suite].reverse().map(i => k(X(i)) + " " + k(YV(s[i].vent.min))).join("L") + "Z"; suite = []; };
    for (let i = de; i <= a; i++) { if (!s[i].vent) { finir(); continue; } trait += (suite.length ? "L" : "M") + k(X(i)) + " " + k(YV(s[i].vent.milieu)); suite.push(i); } finir();
    const barres = s.map((x, i) => i > de && i <= a && x.neige?.milieu >= .05 ? `<rect class="barreOu" x="${k(X(i - 1) + .3)}" y="${k(YN(x.neige.milieu))}" width="${k(Math.max(1, pas - .6))}" height="${k(YN(0) - YN(x.neige.milieu))}"/>` : "").join("");      // la neige d'une heure est tombée pendant l'heure d'avant
    o.push(`<g class="${c}"><path class="bandeOu" d="${bandes}"/>${barres}<path class="traitOu" d="${trait}"/></g>`); }
  o.push(`<path class="trenteOu" d="M${G} ${k(YV(30))}H${L0 - D}"/>`, T(0, 12, "Vent moyen, km/h" + (plusieurs ? " (bande : écart entre secteurs)" : ""), "titreOu"), T(G, yv + 17, "Neige, cm par heure", "titreOu"), `<path class="maintenantOu" d="M${k(xn)} ${y0 - 4}V${yn}"/>`, T(k(xn - 4), y0 - 7, "maintenant", "nowOu", "end"), T(k(xn + 5), y0 - 7, "prévision", "echelleOu"), `<path class="doigtOu" d="M0 ${y0}V${yn}"/>`);
  boite.innerHTML = `<svg viewBox="0 0 ${L0} ${H}" height="${H}" tabindex="0" role="slider" aria-label="Heure lue sur le graphique" aria-valuemin="0" aria-valuemax="${n}">${o.join("")}</svg>`;
  const g = boite.firstChild, doigt = g.querySelector(".doigtOu"), f = ficheOu, lire = i => {
    const x = s[i], km = e => e ? fourchette(e, 10) + "\u00a0km/h" : RIEN_OU, sens = !x.vent || !x.sens.dirTexte ? "" : variableOu(x.sens) ? ", direction variable" : " " + duSecteur(x.sens.dirTexte); f.heure = i === iNow ? null : x.t; doigt.setAttribute("transform", `translate(${k(X(i))} 0)`); doigt.style.display = i === iNow ? "none" : "";
    lecture.replaceChildren(grasOu(jourOu(x.t) + ", " + heureOu(x.t) + (i === iNow ? " (maintenant)" : x.passe ? " (passé)" : " (prévision)")), "Vent " + km(x.vent) + sens + ". Rafales au sol : " + km(x.raf) + ". Neige : " + (!x.neige ? RIEN_OU : x.neige.max < .05 ? "aucune" : (x.neige.max - x.neige.min >= 1 ? dixieme(x.neige.min) + " à " + dixieme(x.neige.max) : dixieme(x.neige.milieu)) + " cm dans l'heure") + "."); g.setAttribute("aria-valuenow", i); g.setAttribute("aria-valuetext", lecture.textContent); };
  const viser = e => { const q = g.getBoundingClientRect(); lire(Math.min(n, Math.max(0, Math.round(((e.clientX - q.left) * L0 / q.width - G) / pas)))); }; g.onpointerdown = e => { g.setPointerCapture?.(e.pointerId); viser(e); }; g.onpointermove = e => { if (e.pointerType === "mouse" || e.buttons) viser(e); };
  const place = () => { const i = f.heure == null ? iNow : s.findIndex(x => x.t === f.heure); return i < 0 ? iNow : i; }; g.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); lire(Math.min(n, Math.max(0, place() + d))); } }; lire(place());
}

/* Le vent aux quatre altitudes, toutes les 3 heures. Toucher une altitude y passe toute la fiche (et la carte). Sous le sol du modèle, lireOu ne rend rien : la ligne manque */
function blocAltitudes() {
  const now = Math.floor(Date.now() / 3600000) * 3600, heures = []; for (let t = now - FICHE_AVANT * 3600; t <= now + FICHE_APRES * 3600; t += 3600) if (new Date(t * 1000).getHours() % 3 === 0) heures.push(t); const ici = heures.find(t => t > now);
  const lignes = [...ALTITUDES_OU].sort((a, b) => b - a).map(alt => { const l = ventsFiche(alt).map(({ r }) => ({ r, rang: new Map(r.temps.map((t, i) => [t, i])) })); return l.length && { alt, v: heures.map(t => { const q = l.map(({ r, rang }) => [r.vent[rang.get(t)], r.dir[rang.get(t)]]); return { vent: medianeOu(q.map(x => x[0])), sens: sensHeure(q) }; }) }; }).filter(Boolean); if (!lignes.length) return [];
  const boite = el("div"), t = el("table"), tete = el("thead"), corps = el("tbody"), r = el("tr"), marque = (e, h) => { if (h === ici) e.classList.add("iciOu"); if (h > now) e.classList.add("futurOu"); return e; }; boite.id = "grilleOu"; boite.tabIndex = 0; boite.setAttribute("role", "region"); boite.setAttribute("aria-label", "Vent par altitude et par heure, à faire glisser"); r.append(el("th", "km/h"));
  heures.forEach((h, i) => { const c = marque(el("th"), h); c.append(el("b", !i || new Date(h * 1000).getHours() % 12 === 0 ? jourOu(h, true) : ""), heureOu(h)); r.append(c); }); tete.append(r);
  for (const { alt, v } of lignes) { const q = el("tr", null, alt === altitudeOu() ? "choisie" : ""), c = el("th"), b = el("button", metres(alt)); b.setAttribute("aria-pressed", alt === altitudeOu()); b.onclick = () => choisirAltitudeOu(alt); c.append(b); q.append(c);
    v.forEach((x, i) => { const d = marque(el("td"), heures[i]); if (x.vent == null) d.textContent = "–"; else { d.append(el("i", x.sens.dirDeg == null ? "" : variableOu(x.sens) ? "≠" : FLECHES_OU[secteurOu(x.sens.dirDeg)]), el("span", nombreOu(x.vent), x.vent >= VENT_FORT_OU ? "fortOu" : "")); } q.append(d); }); corps.append(q); }
  t.append(tete, corps); boite.append(t); return [titreInfoOu("Vent par altitude", "ventAltitudes"), boite];
}

/* Le vent depuis la fin de la dernière chute de 5 cm ou plus ; sans chute récente, celui des 3 derniers jours */
function blocVent(l, s, lv) {
  const f = ficheOu, d = el("div"), now = s[FICHE_AVANT].t, debut = now - FICHE_AVANT * 3600, neigeOk = s.slice(1, FICHE_AVANT + 1).filter(x => x.neige).length >= FICHE_AVANT * .9, fin = !neigeOk ? null : (f.lieu ? bilanOu(l[0].r, "-72") : bilanMassif(f.massif, "-72"))?.finChute ?? null, recente = fin > debut;      // même chute que dans la liste : celle de 331
  const depuis = recente && now - fin >= 3600, a = depuis ? fin : debut, faits = lv.map(x => ({ nom: x.nom, ...ventEntreOu(x.r, a, now) })), trois = lv.map(x => ventEntreOu(x.r, debut, now)), bons = faits.filter(x => x.rose), sens = directionZonesOu(faits);
  d.append(titreInfoOu(depuis ? "Vent depuis la chute (" + motDuree((now - fin) / 3600) + ")" : "Vent des 3 derniers jours", "vent30"));
  d.append(el("p", depuis ? "Dernière chute de 5 cm ou plus : finie " + jourOu(fin) + " vers " + heureOu(fin) + "." : recente ? "La dernière chute se termine à peine, ou continue." : neigeOk ? "Pas de chute de 5 cm ou plus en 3 jours, d'après le modèle." : "Neige des 3 derniers jours : pas de donnée.", "sousOu"));
  if (!bons.length) { d.append(el("p", "Vent : pas de donnée.")); return d; }
  const rose = SECTEURS_OU.map((_, k) => bons.reduce((q, x) => q + x.rose[k], 0) / bons.length), boite = el("div", null, "ventOu"), mots3 = el("div"), h3 = etendue(trois.map(x => x.heuresVent)), hd = etendue(faits.map(x => x.heuresVent)), raf = fourchette(etendue(l.map(x => ventEntreOu(x.r, a, now).rafMax)), 10);      // les rafales restent celles du massif
  boite.innerHTML = dessinRose(rose); mots3.append(!sens.dirTexte ? ligneOu("Direction : " + RIEN_OU) : variableOu(sens) ? ligneOu("Direction ", grasOu(sens.dirTexte)) : ligneOu("Surtout ", grasOu(duSecteur(sens.dirTexte))), ligneOu("Rafale maxi au sol : ", grasOu(raf ? raf + "\u00a0km/h" : RIEN_OU)));
  const p = h3 ? ligneOu(grasOu(fourchette(h3, 3) + "\u00a0h"), " à 30 km/h ou plus en 3 jours") : ligneOu("Heures à 30 km/h ou plus : " + RIEN_OU); if (depuis && h3 && hd) p.append(el("small", "dont " + fourchette(hd, 3) + " h après la chute")); mots3.append(p); boite.append(mots3); d.append(boite, el("p", NOM_RAFALES_OU + ".", "sousOu"));
  const trous = Math.max(...bons.map(x => x.trousVent)); if (trous > 0) d.append(el("p", "Heures sans donnée : jusqu'à " + trous + ".", "sousOu")); if (lv.length > 1) d.append(replierOu("secteurs", "Par secteur du massif", null, tableauSecteurs(faits))); return d;
}
function dessinRose(rose) {                                           // une part par secteur, d'où vient le vent ; sa longueur dit le nombre d'heures
  const max = Math.max(...rose), P = (r, a) => (66 + r * Math.sin(a * Math.PI / 180)).toFixed(1) + " " + (66 - r * Math.cos(a * Math.PI / 180)).toFixed(1), parts = max ? rose.map((v, i) => { const r = v / max * 46; return v ? `<path d="M66 66L${P(r, i * 45 - 20)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${P(r, i * 45 + 20)}Z"/>` : ""; }).join("") : "";
  return `<svg viewBox="0 0 132 132" role="img" aria-label="${max ? "Heures de vent au-dessus de 15 km/h, selon d'où il vient : " + rose.map((v, i) => [SECTEURS_OU[i], Math.round(v)]).filter(x => x[1]).map(x => x[0] + " " + x[1] + " h").join(", ") : "Pas de vent au-dessus de 15 km/h"}"><circle cx="66" cy="66" r="48"/>${parts}<text x="66" y="8">N</text><text x="125" y="66">E</text><text x="66" y="125">S</text><text x="7" y="66">O</text></svg>`;
}
function petitTableau(titres, lignes) {
  const t = el("table", null, "petitOu"), tete = el("thead"), corps = el("tbody"), r = el("tr"); for (const c of titres) r.append(el("th", c)); tete.append(r);
  for (const [nom, sous, ...v] of lignes) { const q = el("tr"), c = el("th", nom); if (sous) c.append(el("small", sous)); q.append(c, ...v.map(x => el("td", x))); corps.append(q); } t.append(tete, corps); return t;
}
const tableauSecteurs = faits => petitTableau(["Secteur", "Vient", "Rafale, km/h", "30 et plus"], faits.map(x => [capitale(x.nom), "", !x.dirTexte ? "–" : variableOu(x) ? "variable" : FLECHES_OU[secteurOu(x.dirDeg)] + " " + x.dir, x.rafMax == null ? "–" : nombreOu(x.rafMax), x.heuresVent == null ? "–" : x.heuresVent + " h"]));
function blocVenir(l, lv) {
  const d = el("div"), g = el("div", null, "casesOu"), now = Math.floor(Date.now() / 3600000) * 3600; d.append(el("h2", "À venir")); g.append(...[24, 48].map(h => {
    const c = el("div"), b = l.map(x => bilanOu(x.r, "+" + h)), bv = lv.map(x => bilanOu(x.r, "+" + h)), neige = etendue(b.map(x => x.neige)), vent = fourchette(etendue(bv.map(x => x.ventMax)), 10), raf = fourchette(etendue(b.map(x => x.rafMax)), 10), sens = directionZonesOu(bv), iso = connus(l.flatMap(({ r }) => r.temps.map((t, i) => t > now && t <= now + h * 3600 ? r.iso?.[i] : null))).map(v => Math.round(v / 100) * 100);
    c.append(grasOu("D'ici " + h + " h"), ...[!neige ? "Neige : " + RIEN_OU : neige.max < .5 ? "Neige : moins de 1 cm" : "Neige : " + fourchette(neige, 2) + " cm", !vent ? "Vent : " + RIEN_OU : "Vent maxi : " + vent + "\u00a0km/h", ...(vent && sens.dirTexte ? [variableOu(sens) ? "Direction " + sens.dirTexte : "Vient " + duSecteur(sens.dirTexte)] : []), "Rafales : " + (raf ? raf + "\u00a0km/h" : RIEN_OU), "0 °C : " + (!iso.length ? RIEN_OU : Math.min(...iso) === Math.max(...iso) ? "vers " + metres(iso[0]) : nombreOu(Math.min(...iso)) + "–" + metres(Math.max(...iso)).replace(" m", "\u00a0m"))].map(t => el("div", t))); return c; })); d.append(g); return d;
}

/* --- 5. « Mesuré » : le bloc de 332, à part du modèle. Il n'est demandé qu'au premier dépliage, une seule fois par fiche --- */
function blocBalisesOu() {
  const f = ficheOu; if (typeof blocBalises !== "function") return ""; const boite = f.balises ||= el("div"), d = replierOu("balises", "Mesuré (balises)", "Météo-France : d'hier", boite), garder = d.ontoggle;
  d.ontoggle = async () => {
    garder(); if (!d.open || boite.dataset.demande) return; boite.dataset.demande = 1; const n = f.points.length, c = f.lieu || { lat: f.points.reduce((s, p) => s + p.lat, 0) / n, lng: f.points.reduce((s, p) => s + p.lon, 0) / n };
    try { await releveOu(f.points); } catch { /* sans le modèle, une balise à 0 est seulement moins bien vérifiée */ }
    boite.append(blocBalises(c.lat, c.lng, f.lieu ? KM_BALISES_LIEU : Math.ceil(KM_BALISES_OU + Math.max(...f.points.map(p => metresOu(c.lat, c.lng, p.lat, p.lon))) / 1000))); };      // un massif : depuis son centre, jusqu'à 8 km au-delà du point le plus loin
  return d;
}

/* --- 6. Les sorties récentes du massif : mêmes sites et même ancienneté que « Où aller », gardées à part pour ne pas changer sa dernière recherche --- */
const CLE_SORTIES_OU = "sorties-fiche", ilYAOu = d => { const j = Math.round((debutPeriode(0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000); return j <= 0 ? "aujourd'hui" : j === 1 ? "hier" : "il y a " + j + " j"; };
async function chercherSortiesOu() {
  const f = ficheOu, m = f.massif; if (!m) return; const contours = m.contours.map(c => { const l = []; for (let i = 0; i < c.length; i += 2) l.push([c[i + 1], c[i]]); return l; }), cle = "massif" + m.id;
  const r = f.sorties = { cle, valeur: String(m.id), lieu: { nom: "dans le massif " + m.nom, massif: m.nom, bornes: L.latLngBounds(contours.flat()), contours }, jours: +$("joursSorties").value, sites: sitesNeufs() }; for (const s of Object.values(r.sites)) s.cours = true;
  const lues = await reserve.lire("fichiers", CLE_SORTIES_OU).catch(() => null), gardees = [...(Array.isArray(lues) ? lues : []), ...await lireRecherches()].filter(x => x.cle === cle), age = x => Math.max(0, ...Object.values(x.sites).map(s => s.quand));
  for (const [nom, s] of Object.entries(r.sites)) { const v = rechercheSorties?.cle === cle && rechercheSorties.sites[nom]; if (v?.quand) Object.assign(s, { l: v.l, quand: v.quand, jours: v.jours, incomplet: v.incomplet }); } gardees.sort((a, b) => age(b) - age(a)).forEach(x => reprendreSites(r, x)); if (f !== ficheOu) return; dessinerFicheOu();
  await Promise.all(Object.entries(r.sites).map(async ([nom, s]) => { if (!s.quand || siteEnPanne(s) || s.jours < r.jours || Date.now() - s.quand > SORTIES_FRAICHES) await demanderSites(r, false, [nom]); s.cours = false; if (f === ficheOu) dessinerFicheOu(); }));      // chaque site s'affiche dès qu'il arrive
  const sites = Object.fromEntries(Object.entries(r.sites).filter(([, s]) => s.quand).map(([nom, s]) => [nom, { quand: s.quand, jours: s.jours, incomplet: s.incomplet, l: s.l.map(x => ({ ...x, pos: x.pos ? [x.pos.lat, x.pos.lng] : null })) }]));
  if (Object.keys(sites).length) reserve.lire("fichiers", CLE_SORTIES_OU).catch(() => null).then(l => reserve.ecrire("fichiers", CLE_SORTIES_OU, [{ cle, sites }, ...(Array.isArray(l) ? l : []).filter(x => x.cle !== cle)].slice(0, MAX_RECHERCHES))).catch(() => {});
}
function blocSortiesOu() {
  const f = ficheOu, d = el("div"), r = f.sorties; if (!f.massif) return d; d.append(el("h2", "Sorties récentes" + (f.lieu ? " : " + f.massif.nom : ""))); if (!r) return d;
  const debut = debutPeriode(r.jours).getTime(), sites = Object.entries(r.sites), l = sites.flatMap(([, s]) => s.l).filter(x => x.date.getTime() >= debut).sort(recentes), cours = sites.some(([, s]) => s.cours), pannes = sites.filter(([, s]) => !s.cours && siteEnPanne(s));
  for (const x of l.slice(0, 3)) { const a = el("a", null, "sortieOu"), t = el("span", x.titre); t.append(el("small", [x.site, x.plus ? "D+ " + metres(x.plus) : ""].filter(Boolean).join(", "))); a.href = x.lien; a.target = "_blank"; a.rel = "noopener"; a.append(t, el("em", ilYAOu(x.date))); d.append(a); }
  if (cours) d.append(el("p", "Recherche des sorties…", "sousOu")); else if (!l.length && !pannes.length) d.append(el("p", "Aucune sortie publiée en " + r.jours + (r.jours > 1 ? " jours." : " jour."), "sousOu"));
  for (const [nom, s] of pannes) d.append(el("p", nom + " : " + (s.souci || s.incomplet) + "." + (s.quand ? " Affiché : reçu " + heureDite(s.quand) + "." : ""), "sousOu"));
  const b = el("button", "Toutes" + (l.length > 3 ? " (" + l.length + ")" : ""), "largeOu"); b.id = "bToutesOu"; b.setAttribute("aria-label", "Toutes les sorties du massif, dans Où aller"); b.onclick = toutesDepuisFiche; d.append(b); return d;
}
function toutesDepuisFiche() {                                       // « Où aller », réglé sur ce massif ; la flèche ramène à la fiche
  const m = ficheOu.massif; if (!$("detailTopo").hidden) fermerTopo(); $("lieuSorties").value = m.id; formeSorties = null; if (enTopos() || enFond() || enMassifs()) $("genreSorties").querySelector("[data-genre=sorties]").click();
  MOBILE.matches ? ouvrirFeuille("pSorties") : montrer("pSorties"); retourVers(montrerFicheOu); $("pSorties").scrollTop = 0; chercherSorties();
}
