/* ======================================================================
   10 bis. MÉTÉO HEURE PAR HEURE, NEIGE TOMBÉE ET À VENIR
   Une seule demande à Open-Meteo donne tout : 7 jours passés et 4 jours à venir, à l'endroit et à l'altitude choisis.
   La réponse est gardée avec son heure, et resservie pour les points proches et sans réseau.
   ====================================================================== */
const METEO_PROCHE = 750;                          // m : la moitié d'une maille du modèle AROME HD (1,5 km). Plus près, la réponse déjà reçue convient
const METEO_SECOURS = 5000;                        // m : sans réseau, distance maximale de la réponse qu'on remontre
const METEO_FRAICHE = 3600000, METEO_FRAICHE_MAX = 3 * 3600000;   // une réponse sert 1 h, et jusqu'à 3 h si le modèle n'a pas été recalculé depuis
const METEO_GARDEES = 25, ALT_PAS = 100, ALT_ARRONDI = 50, ALT_MAX_METEO = 4900;
const MODELES_CALCUL = { AROME: "meteofrance_arome_france_hd", ARPEGE: "meteofrance_arpege_europe" };
const adresseCalcul = m => "https://api.open-meteo.com/data/" + m + "/static/meta.json";    // Open-Meteo ne compte pas ces demandes dans la limite
INFOS.altmeteo = ["Altitude de la prévision", "Au départ, l'altitude du terrain sous le point, arrondie à 50 m. Quand tu la changes, Open-Meteo refait son calcul pour cette altitude : il corrige la température. L'appli n'ajoute aucune correction : le vent et la neige peuvent donc rester les mêmes."];
INFOS.neigepoint = ["Neige tombée et à venir", "La neige calculée par les modèles, additionnée heure par heure. Ce n'est pas une mesure. Elle est comptée fraîche, sans le vent, le tassement ni la fonte."];

/* --- Réponses gardées --- */
const previsionsGardees = [], previsionsEnRoute = new Map(); let memoirePrevisions = null, ecriturePrevisions = 0;
const lirePrevisions = () => memoirePrevisions ??= reserve.lire("fichiers", "previsions").then(l => { if (Array.isArray(l)) previsionsGardees.unshift(...l); }).catch(() => {});      // lu à la première météo, pas à l'ouverture
function garderPrevision(p) {
  previsionsGardees.push(p); previsionsGardees.splice(0, Math.max(0, previsionsGardees.length - METEO_GARDEES));
  clearTimeout(ecriturePrevisions); ecriturePrevisions = setTimeout(() => reserve.ecrire("fichiers", "previsions", previsionsGardees).catch(() => {}), 1000);
}
// Heure du dernier calcul de chaque modèle, relue au plus tous les quarts d'heure
let calculsModeles = { quand: 0 }, demandeCalculs = null;
function lireCalculs() {
  if (Date.now() - calculsModeles.quand < 900000) return Promise.resolve(calculsModeles);
  return demandeCalculs ??= (async () => {
    const c = { quand: Date.now() };
    await Promise.all(Object.entries(MODELES_CALCUL).map(async ([nom, m]) => {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 6000);
      try { const r = await fetch(adresseCalcul(m), { signal: stop.signal }), j = r.ok && await r.json(); if (j?.last_run_initialisation_time) c[nom] = { calcul: j.last_run_initialisation_time * 1000, dispo: (j.last_run_availability_time || 0) * 1000 }; } catch { /* l'heure du calcul restera « non communiquée » */ } finally { clearTimeout(t); }
    }));
    demandeCalculs = null; return calculsModeles = c;
  })();
}
// Une réponse est encore bonne si elle a moins d'une heure, ou si aucun calcul plus récent n'est sorti (Open-Meteo conseille d'attendre 10 minutes après la sortie)
async function encoreFraiche(p) {
  const age = Date.now() - p.quand; if (age < METEO_FRAICHE) return true; if (age > METEO_FRAICHE_MAX) return false;
  const c = await Promise.race([lireCalculs(), attendre(1500)]); return !!(c?.AROME?.dispo && c.AROME.dispo + 600000 <= p.quand);
}
const distancePrevision = (p, pos) => carte.distance(p.pos, pos), memeAltitude = (p, alt) => alt == null ? p.demandee == null : p.demandee === alt;
function previsionProche(pos, max, garde = () => true, alt = null) {      // la plus proche ; à égalité, l'altitude la plus voisine puis la plus récente
  const cout = p => distancePrevision(p, pos) + (alt != null && p.alt != null ? Math.abs(p.alt - alt) * 5 : 0);
  return previsionsGardees.filter(p => distancePrevision(p, pos) <= max && garde(p)).sort((a, b) => cout(a) - cout(b) || b.quand - a.quand)[0];
}

/* --- La demande --- */
const CHAMPS_METEO = { temp: ["temperature_2m", "température"], eau: ["precipitation", "précipitations"], neige: ["snowfall", "neige"], code: ["weather_code", "ciel"], vent: ["wind_speed_10m", "vent"], raf: ["wind_gusts_10m", "rafales"], dir: ["wind_direction_10m", "direction du vent"], iso: ["freezing_level_height", "isotherme 0 °C"] };
async function demanderPrevision(pos, alt) {
  if (Date.now() < pauseCumul) throw new Error("limite");              // la carte de neige a déjà atteint la limite gratuite : on n'insiste pas
  envois.push([Date.now(), 1]);
  // 8 valeurs par heure et 2 par jour, sur 11 jours : on reste sous le seuil (10 valeurs, 2 semaines) au-delà duquel le service compte double
  const rep = await fetch(PREVISION + "?latitude=" + pos.lat.toFixed(4) + "&longitude=" + pos.lng.toFixed(4) + (alt != null ? "&elevation=" + alt : "") +
    "&hourly=" + Object.values(CHAMPS_METEO).map(c => c[0]).join(",") + "&daily=sunrise,sunset&models=meteofrance_seamless,best_match&timezone=Europe%2FParis&past_days=7&forecast_days=4");
  if (rep.status === 429) { const t = await rep.text().catch(() => ""); pauseCumul = Date.now() + (/hour|dai?ly|day|tomorrow/i.test(t) ? 3600000 : 65000); throw new Error("limite"); }
  if (!rep.ok) throw new Error(rep.status);
  const j = await rep.json(), h = j.hourly, d = j.daily || {}, autres = new Set(), debut = Date.now() - 3600000, fin = debut + 73 * 3600000;
  const lire = (o, nom, i) => o[nom + "_meteofrance_seamless"]?.[i] ?? o[nom + "_best_match"]?.[i] ?? o[nom]?.[i] ?? null;       // Météo-France d'abord, sinon l'autre modèle
  const soleil = {}; (d.time || []).forEach((t, i) => soleil[t] = [lire(d, "sunrise", i), lire(d, "sunset", i)]);
  const heures = h.time.map((t, i) => {
    const x = { t }, quand = new Date(t).getTime(), s = soleil[t.slice(0, 10)];
    for (const [k, [nom, clair]] of Object.entries(CHAMPS_METEO)) { x[k] = lire(h, nom, i); if (x[k] != null && quand > debut && quand < fin && h[nom + "_best_match"] && h[nom + "_meteofrance_seamless"]?.[i] == null) autres.add(clair); }
    x.jour = s?.[0] && s[1] ? +(t >= s[0] && t < s[1]) : null; return x;
  });
  if (!heures.some(x => x.temp != null)) throw new Error("vide");
  return { pos: [pos.lat, pos.lng], demandee: alt, alt: alt ?? j.elevation ?? null, quand: Date.now(), heures, soleil, autres: [...autres], calculs: null };
}
// La réponse pour ce point : déjà gardée, déjà en route, ou demandée
async function obtenirPrevision(pos, alt) {
  await lirePrevisions();
  const deja = previsionProche(pos, METEO_PROCHE, p => memeAltitude(p, alt) && Date.now() - p.quand < METEO_FRAICHE_MAX); if (deja && await encoreFraiche(deja)) return deja;
  const cle = pos.lat.toFixed(3) + "," + pos.lng.toFixed(3) + "," + alt; if (previsionsEnRoute.has(cle)) return previsionsEnRoute.get(cle);
  const d = demanderPrevision(pos, alt).then(p => { garderPrevision(p); lireCalculs().then(c => { if (!c.AROME && !c.ARPEGE) return; p.calculs = Object.fromEntries(Object.keys(MODELES_CALCUL).map(n => [n, c[n]?.calcul])); garderPrevision(previsionsGardees.splice(previsionsGardees.indexOf(p), 1)[0] || p); if (previsionMontree === p) dessinerModele(p); }); return p; }).finally(() => previsionsEnRoute.delete(cle));
  previsionsEnRoute.set(cle, d); return d;
}

/* --- Choisir le point et l'altitude --- */
let altPrevision = null, altTerrain = null, altVoulue = null, previsionMontree = null, attenteAltitude = 0;
const ageMeteo = q => { const m = Math.max(0, Math.round((Date.now() - q) / 60000)); return m < 1 ? "à l'instant" : "il y a " + (m < 60 ? m + " min" : m < 2880 ? Math.round(m / 60) + " h" : Math.round(m / 1440) + " jours"); };
async function prevoir(pos, voulue = null) {
  clearTimeout(attenteAltitude); const n = ++numeroMeteo; lieuMeteo = pos; altVoulue = voulue; epingle.setLatLng(pos); if (!bande.ouverte) epingle.addTo(carte);
  degagerPoint(); nommerBera(); $("lieuPrev").textContent = "Chargement de la prévision…"; attente(true);
  let z = null; const p = { lat: pos.lat, lon: pos.lng };
  try { await chercherAltitudes([p], () => false); z = altitudesConnues.get(cleAlt(p)) ?? null; } catch { /* sans l'altitude IGN, le service prend la sienne */ }
  if (n !== numeroMeteo) return; altTerrain = z == null ? null : Math.round(z / ALT_ARRONDI) * ALT_ARRONDI; const alt = voulue ?? altTerrain;
  try { const r = await obtenirPrevision(pos, alt); if (n === numeroMeteo) montrerPrevision(r, ""); }
  catch (e) {
    if (n !== numeroMeteo) return; const souci = !navigator.onLine ? "Pas de réseau" : e.message === "limite" ? "Limite gratuite d'Open-Meteo atteinte" : "Open-Meteo ne répond pas";
    const vieille = previsionProche(pos, METEO_SECOURS, q => heuresAVenir(q).length, alt); if (vieille) return montrerPrevision(vieille, souci);      // la dernière réponse connue du secteur, avec son âge
    previsionMontree = null; altPrevision = null; for (const id of ["joursPrev", "heuresPrev", "chiffresPrev", "cumulsPrev", "modelePrev"]) $(id).replaceChildren(); $("altPrev").hidden = $("notePrev").hidden = true; $("bandeJours").replaceChildren(); attente(false); titrerBande();
    const relance = () => { const b = el("button", "Réessayer"); b.onclick = () => prevoir(pos, voulue); return b; }; $("lieuPrev").replaceChildren(souci + ", et rien de gardé ici. ", relance()); $("bandeNote").replaceChildren(souci + ", et rien de gardé ici. ", relance()); $("bandeNote").hidden = false;
  }
}
const heuresAVenir = p => p.heures.map(x => ({ ...x, date: new Date(x.t) })).filter(x => x.temp != null && x.date.getTime() > Date.now() - 3600000);
function montrerPrevision(p, souci) {
  previsionMontree = p; altPrevision = p.alt; const loin = distancePrevision(p, lieuMeteo), a = p.alt != null ? " à " + metres(p.alt) : "";
  const texte = souci ? souci + " : prévision reçue " + ageMeteo(p.quand) + a + (loin > METEO_PROCHE ? ", à " + (loin / 1000).toFixed(1).replace(".", ",") + " km d'ici" : "") + "." : "";
  $("lieuPrev").textContent = texte || (MOBILE.matches ? "Point visé" + a + "." : "Point orange" + a + ". Touche la carte pour changer."); $("notePrev").hidden = false; $("altPrev").hidden = p.alt == null; $("altMeteo").textContent = p.alt != null ? metres(p.alt) : "";
  $("bAltTerrain").hidden = altTerrain == null || p.alt === altTerrain; if (altTerrain != null) $("bAltTerrain").textContent = "Terrain : " + metres(altTerrain);
  dessinerPrevision(p); if (texte) { $("bandeNote").textContent = texte; $("bandeNote").hidden = false; } attente(false); degagerPoint();
}
// Plusieurs appuis de suite ne font qu'une demande : on attend que le doigt s'arrête
function changerAltitude(ecart) {
  if (!lieuMeteo || altPrevision == null) return; const depart = altVoulue ?? altPrevision, a = Math.min(ALT_MAX_METEO, Math.max(0, depart + ecart)); altVoulue = Math.round(a / ALT_ARRONDI) * ALT_ARRONDI;
  $("altMeteo").textContent = metres(altVoulue); clearTimeout(attenteAltitude); attenteAltitude = setTimeout(() => prevoir(lieuMeteo, altVoulue), 800);
}
$("bAltMoins").onclick = () => changerAltitude(-ALT_PAS); $("bAltPlus").onclick = () => changerAltitude(ALT_PAS); $("bAltTerrain").onclick = () => prevoir(lieuMeteo);

/* --- Le graphique : une colonne par heure, les échelles restent fixes à gauche --- */
const LH = 32, LARGEUR_ECHELLE = 38, TRAITS = { temp: "var(--traitTemp,#b3400a)", vent: "var(--traitVent,#0b5fc0)", raf: "var(--traitTemp,#b3400a)", pluie: "var(--traitPluie,#1d4ed8)", neige: "var(--traitNeige,#0d9488)", iso: "var(--traitIso,#6b21a8)" };
const jourMeteo = d => d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" }), virgule = v => v < 10 ? (Math.round(v * 10) / 10).toString().replace(".", ",") : String(Math.round(v)), degres = v => String(Math.round(v) || 0).replace("-", "−") + "°";
let heureChoisie = null, heuresMontrees = [];
function dessinerPrevision(p) {
  const toutes = heuresAVenir(p), jours = [...new Set(toutes.map(x => x.t.slice(0, 10)))].slice(0, 3), heures = toutes.filter(x => jours.includes(x.t.slice(0, 10))), n = heures.length, L0 = n * LH + LH, X = i => (i + 1) * LH; heuresMontrees = heures;
  const boite = $("heuresPrev"), defile = boite.scrollLeft, s = [], e = [], T = (x, y, t, plus = "") => `<text x="${x}" y="${y}" ${plus}>${t}</text>`;
  // la nuit en gris, un trait à minuit, le lever et le coucher à leur minute exacte
  const t0 = heures[0].date.getTime(), xDe = t => X((new Date(t).getTime() - t0) / 3600000), HAUT = 58; let bas = HAUT; const fonds = [];
  const nuits = jours.flatMap(j => { const [l, c] = p.soleil?.[j] || [], a = xDe(j + "T00:00"), b = a + 24 * LH; return l && c ? [[a, xDe(l)], [xDe(c), b]] : []; }).map(([a, b]) => [Math.max(0, a), Math.min(L0, b)]).filter(([a, b]) => b > a);
  // un étage : titre, échelle à gauche, une seule unité
  const etage = (titre, haut, min, max, pas, unite, trace) => {
    const y0 = bas + 27, y1 = y0 + haut, Y = v => y1 - (v - min) / (max - min) * haut; e.push(T(4, y0 - 10, titre, 'class="titre"'));
    for (let v = min; v <= max + 1e-6; v += pas) { s.push(`<path d="M0 ${Y(v)}H${L0}" class="${v === 0 && min < 0 ? "zero" : "grille"}"/>`); e.push(T(LARGEUR_ECHELLE - 4, Y(v) + 4, unite(v), 'text-anchor="end"')); }
    trace(Y, y0, y1); bas = y1;
  };
  const ligne = (k, Y) => { let t = "", leve = true; heures.forEach((x, i) => { if (x[k] == null) return leve = true; t += (leve ? "M" : "L") + X(i) + " " + Y(x[k]).toFixed(1); leve = false; }); return t; }, borne = k => heures.map(x => x[k]).filter(v => v != null);
  // heures et ciel
  heures.forEach((x, i) => {
    s.push(T(X(i), 32, +x.t.slice(11, 13), 'text-anchor="middle" class="h"')); const brut = ciel(x.code ?? 0, x.neige), c = brut === "soleil" && x.jour === 0 ? "lune" : brut; if (x.code != null) s.push(`<svg x="${X(i) - 12}" y="35" width="24" height="24" viewBox="0 0 24 24" fill="none">${CIEL[c]}</svg>`);
  });
  e.push(T(4, 32, "heure"));
  const lt = borne("temp"), tMin = Math.floor((Math.min(...lt) - 1) / 5) * 5, tMax = Math.max(tMin + 10, Math.ceil((Math.max(...lt) + 2) / 5) * 5);
  etage("Température, °C", 78, tMin, tMax, tMax - tMin > 20 ? 10 : 5, degres, Y => { s.push(`<path d="${ligne("temp", Y)}" class="trait" stroke="${TRAITS.temp}"/>`); heures.forEach((x, i) => { if (+x.t.slice(11, 13) % 3 === 0) s.push(T(X(i), Y(x.temp) - 7, degres(x.temp), 'text-anchor="middle" class="valeur"')); }); });
  const lv = [...borne("raf"), ...borne("vent")];
  if (lv.length) { const pas = Math.max(...lv) > 90 ? 40 : 20, vMax = Math.max(40, Math.ceil((Math.max(...lv) + 2) / pas) * pas);
    etage(`Vent, km/h : <tspan fill="${TRAITS.vent}">▬</tspan> moyen <tspan fill="${TRAITS.raf}">▬</tspan> rafales`, 72, 0, vMax, pas, v => v, (Y, y0, y1) => { s.push(`<path d="${ligne("raf", Y)}" class="trait" stroke="${TRAITS.raf}"/><path d="${ligne("vent", Y)}" class="trait" stroke="${TRAITS.vent}"/>`); heures.forEach((x, i) => { if (x.dir != null) s.push(`<path transform="translate(${X(i)} ${y1 + 13}) rotate(${Math.round(x.dir)})" d="M0 -8V7M-5 2L0 8L5 2" class="fleche"/>`); }); }); e.push(T(4, bas + 17, "sens")); bas += 24; }
  // la barre couvre l'heure écoulée ; Open-Meteo : 10 mm d'eau font 7 cm de neige
  const pMax = Math.max(2, Math.ceil(Math.max(0, ...borne("eau")) / 2) * 2);
  etage(`Précipitations, mm par heure : <tspan fill="${TRAITS.pluie}">■</tspan> pluie <tspan fill="${TRAITS.neige}">■</tspan> neige`, 54, 0, pMax, pMax / 2, virgule, (Y, y0, y1) => heures.forEach((x, i) => {
    const eau = x.eau || 0, enNeige = Math.min(eau, (x.neige || 0) / .7), g = X(i) - LH + 2, r = (a, b, c) => b - a > .02 ? `<rect x="${g}" y="${Y(b).toFixed(1)}" width="${LH - 4}" height="${(Y(a) - Y(b)).toFixed(1)}" fill="${c}"/>` : ""; s.push(r(0, eau - enNeige, TRAITS.pluie), r(eau - enNeige, eau, TRAITS.neige)); if (x.neige >= .05) s.push(T(g + LH / 2 - 2, y1 + 15, virgule(x.neige), 'text-anchor="middle" class="valeur"'));
  })); e.push(T(4, bas + 15, "cm")); bas += 20;
  const li = borne("iso");
  if (li.length) { const l = p.alt != null ? [...li, p.alt] : li, etendue = Math.max(...l) - Math.min(...l), pas = etendue > 1400 ? 1000 : 500, iMin = Math.max(0, Math.floor((Math.min(...l) - 50) / pas) * pas), iMax = Math.max(iMin + pas, Math.ceil((Math.max(...l) + 50) / pas) * pas);
    etage(`Isotherme 0 °C, m${p.alt != null ? " : ┄ altitude choisie" : ""}`, 60, iMin, iMax, pas, v => v, Y => { if (p.alt != null) s.push(`<path d="M0 ${Y(p.alt)}H${L0}" class="moi"/>`); s.push(`<path d="${ligne("iso", Y)}" class="trait" stroke="${TRAITS.iso}"/>`); }); }
  const H = bas + 8; for (const [a, b] of nuits) fonds.push(`<rect x="${a.toFixed(1)}" y="18" width="${(b - a).toFixed(1)}" height="${H - 18}" class="nuit"/>`);
  jours.forEach(j => {
    const i = heures.findIndex(x => x.t.startsWith(j)), x = i ? xDe(j + "T00:00") : 0; if (i) fonds.push(`<path d="M${x} 0V${H}" class="minuit"/>`); s.push(T(Math.max(x + 5, i ? 0 : LARGEUR_ECHELLE - 32), 14, jourMeteo(new Date(j + "T12:00")), 'class="titre"'));
    (p.soleil?.[j] || []).forEach((t, k) => { if (!t) return; const xs = xDe(t); if (xs < 60 || xs > L0) return; fonds.push(`<path d="M${xs.toFixed(1)} 18V${H}" class="soleil"/>`); s.push(T(xs.toFixed(1), 14, (k ? "☀ ↓ " : "☀ ↑ ") + t.slice(11, 16), 'text-anchor="middle"')); });
  });
  boite.innerHTML = `<div class="ruban"><svg class="echelle" style="width:${LARGEUR_ECHELLE}px;height:${H}px" aria-hidden="true"><rect width="${LARGEUR_ECHELLE}" height="${H}" fill="var(--bg)"/>${e.join("")}</svg><svg class="heures" style="width:${L0}px;height:${H}px" tabindex="0" role="slider" aria-label="Heure de la prévision" aria-valuemin="0" aria-valuemax="${n - 1}">${fonds.join("")}<rect id="colonneHeure" y="18" width="${LH}" height="${H - 18}"/>${s.join("")}</svg></div>`;
  // toucher une heure, la survoler à la souris, ou les flèches du clavier
  const g = boite.querySelector(".heures"), viser = ev => choisirHeure(Math.min(n - 1, Math.max(0, Math.round((ev.clientX - g.getBoundingClientRect().left) / LH) - 1)));
  g.onpointerdown = viser; g.onpointermove = ev => { if (ev.pointerType === "mouse") viser(ev); };
  g.onkeydown = ev => { const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (!d) return; ev.preventDefault(); const i = Math.min(n - 1, Math.max(0, heures.findIndex(x => x.t === heureChoisie) + d)); choisirHeure(i); allerHeure(i, 3); };
  remplirBande(heures); dessinerJours(heures, jours); dessinerCumuls(p); dessinerModele(p);
  choisirHeure(Math.max(0, heures.findIndex(x => x.t === heureChoisie))); boite.scrollLeft = defile;
  boite.onscroll = () => { const i = Math.min(n - 1, Math.max(0, Math.round((boite.scrollLeft + boite.clientWidth / 2) / LH) - 1)), j = jours.indexOf(heures[i].t.slice(0, 10)); [...$("joursPrev").children].forEach((b, k) => b.setAttribute("aria-pressed", k === j)); }; boite.onscroll();
}
const allerHeure = (i, avant = 0) => $("heuresPrev").scrollTo({ left: Math.max(0, (i - avant) * LH + LH / 2), behavior: "smooth" });
// Les chiffres de l'heure touchée, toujours au même endroit
function choisirHeure(i) {
  const x = heuresMontrees[i]; if (!x) return; heureChoisie = i ? x.t : null; $("colonneHeure")?.setAttribute("x", (i + .5) * LH); const g = $("heuresPrev").querySelector(".heures"), h = +x.t.slice(11, 13), brut = ciel(x.code ?? 0, x.neige), c = brut === "soleil" && x.jour === 0 ? "lune" : brut;
  const ligne = (...l) => { const d = el("div"); d.append(...l); return d; }, tombe = x.eau == null ? "précipitations : pas de donnée" : x.neige > 0 ? "neige " + virgule(x.neige) + " cm (" + virgule(x.eau) + " mm d'eau)" : x.eau > 0 ? "pluie " + virgule(x.eau) + " mm" : "rien ne tombe";
  $("chiffresPrev").replaceChildren(ligne(el("b", jourMeteo(x.date) + ", " + h + " h : " + degres(x.temp)), x.code == null ? "" : ", " + NOMS_CIEL[c]), ligne(x.vent == null ? "Vent : pas de donnée" : "Vent " + (x.dir == null ? "" : vientDe(x.dir) + " ") + Math.round(x.vent) + " km/h", x.raf == null ? "" : ", rafales " + Math.round(x.raf) + " km/h"), ligne("De " + (h + 23) % 24 + " à " + h + " h : " + tombe), ligne("Isotherme 0 °C : " + (x.iso == null ? "pas de donnée" : metres(Math.round(x.iso / 50) * 50))));
  g?.setAttribute("aria-valuenow", i); g?.setAttribute("aria-valuetext", $("chiffresPrev").textContent);
}
// Un bouton par jour : le résumé, et un appui fait défiler jusqu'à ce jour
function dessinerJours(heures, jours) {
  $("joursPrev").replaceChildren(...jours.map(j => {
    const l = heures.filter(x => x.t.startsWith(j)), t = l.map(x => x.temp), somme = k => l.reduce((s, x) => s + (x[k] || 0), 0), neige = somme("neige"), eau = somme("eau"), b = el("button");
    b.append(el("b", jourMeteo(new Date(j + "T12:00"))), " " + Math.round(Math.min(...t)) + "/" + Math.round(Math.max(...t)) + "°", el("br"), (neige >= .05 ? "neige " + virgule(neige) + " cm" : eau >= .05 ? "pluie " + virgule(eau) + " mm" : "sec"));
    b.onclick = () => { $("heureParHeure").open = true; const debut = heures.indexOf(l[0]), i = debut ? Math.max(debut, heures.indexOf(l.find(x => x.jour === 1) || l[0])) : 0; choisirHeure(i); allerHeure(i, debut ? 1 : 0); }; return b;      // les jours suivants s'ouvrent au lever du soleil
  }));
}

/* --- Neige tombée et à venir, au même point et à la même altitude --- */
function sommerHeures(p, k, duree) {                                  // null s'il manque des heures : un total partiel tromperait
  const m = Date.now(), a = duree > 0 ? m - duree * 3600000 : m, b = duree > 0 ? m : m - duree * 3600000, l = p.heures.filter(x => { const t = new Date(x.t).getTime(); return t > a && t <= b; }), pleins = l.filter(x => x[k] != null);
  return l.length >= Math.abs(duree) && pleins.length >= l.length * .9 ? pleins.reduce((s, x) => s + x[k], 0) : null;
}
function dessinerCumuls(p) {
  const l = [["Tombée", [[168, "7 jours"], [72, "3 jours"], [24, "24 h"]]], ["À venir", [[-24, "24 h"], [-72, "3 jours"]]]].map(([titre, durees]) => [titre, durees.map(([d, nom]) => ({ nom, neige: sommerHeures(p, "neige", d), eau: sommerHeures(p, "eau", d) }))]), max = Math.max(10, ...l.flatMap(([, v]) => v.map(x => x.neige || 0)));
  const titre = el("h3", "Neige, en cm" + (p.alt != null ? ", à " + metres(p.alt) : "")); titre.append(boutonInfo("neigepoint"));
  $("cumulsPrev").replaceChildren(titre, ...l.flatMap(([t, v]) => [el("h4", t), ...v.map(x => { const r = el("div", null, "cumul"), piste = el("i"), barre = el("u"); barre.style.width = (x.neige || 0) / max * 100 + "%"; piste.append(barre); r.append(el("span", x.nom), piste, el("b", x.neige == null ? "–" : x.neige < .05 ? "0" : virgule(x.neige)), el("small", x.eau == null ? "" : virgule(x.eau) + " mm d'eau")); return r; })]));
}
function dessinerModele(p) {
  const heureCalcul = q => { const d = new Date(q); return (d.toDateString() === new Date().toDateString() ? "" : jourMeteo(d) + " ") + d.getHours() + " h"; }, c = Object.entries(p.calculs || {}).filter(x => x[1]).map(([n, q]) => n + " " + heureCalcul(q));
  $("modelePrev").textContent = "Modèles de Météo-France, par Open-Meteo : AROME, puis ARPEGE au-delà de 2 jours. Dernier calcul : " + (c.join(", ") || "heure non communiquée") + ". Reçu " + ageMeteo(p.quand) + "." + (p.autres?.length ? " Complété par un autre modèle : " + p.autres.join(", ") + "." : "");
}
