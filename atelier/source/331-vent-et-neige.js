/* ======================================================================
   18 bis. VENT ET NEIGE pour « Où skier » : les données et les calculs, aucun écran.
   Une seule demande à Open-Meteo par endroit donne la neige, l'eau, les rafales et le vent à quatre altitudes, sur 7 jours passés et 3 jours à venir.
   Les valeurs vont aussi dans la mémoire de 330 (pointsCumul) : la carte des cumuls et « Où skier » ne demandent pas deux fois la même chose.
   Ce sont des estimations du modèle de Météo-France, pas des mesures. Une valeur absente reste « null », jamais 0.
   ====================================================================== */

/* --- Réglages --- */
const PERIODES_OU = [{ id: "-168", nom: "− 7 j" }, { id: "-72", nom: "− 3 j" }, { id: "-24", nom: "− 24 h" }, { id: "+24", nom: "+ 24 h" }, { id: "+48", nom: "+ 48 h" }];      // attention : dans 330, le signe est à l'envers (72 = 3 jours passés)
const ALTITUDES_OU = [1500, 2000, 2500, 3000];
const NIVEAUX_OU = [[850, 1457], [800, 1949], [750, 2466], [700, 3012]];      // le modèle donne le vent par niveau de pression (hPa). Altitude en m : atmosphère standard ; la vraie varie d'un jour à l'autre, souvent de 100 à 200 m
const VENT_FORT_OU = 30, VENT_ROSE_OU = 15, CHUTE_OU = 5, PAUSE_CHUTE_OU = 6;      // km/h ; km/h ; cm ; une chute continue malgré 6 h sans neige
const PROCHE_OU = 1200, GARDE_OU = 7 * 86400000, MAX_GARDES_OU = 600, REPRISE_OU = 180000;      // m : moitié d'une maille (2,5 km) ; durée de garde sans réseau ; relevés écrits dans le téléphone ; une demande en attente est abandonnée après 3 min
const ACCORD_OU = .5;                              // sous cette valeur (0 à 1), on n'annonce pas une direction mais « variable »
const NOM_RAFALES_OU = "Rafales près du sol (10 m), sur le relief du modèle", SOURCE_OU = "Estimation du modèle Météo-France (Open-Meteo)";      // il n'existe pas de rafale en altitude dans ces données : raf ne change donc pas avec l'altitude choisie
const SERIES_OU = ["snowfall", "precipitation", "wind_gusts_10m", ...NIVEAUX_OU.flatMap(([p]) => ["wind_speed_" + p + "hPa", "wind_direction_" + p + "hPa"])];      // 11 séries
const VENT_SECOURS_OU = "meteofrance_arome_france", SERIES_SOL_OU = SERIES_OU.slice(0, 3), SERIES_VENT_OU = SERIES_OU.slice(3), RAPPEL_VENT_OU = 7 * 86400000;      // si « meteofrance_seamless » ne rend pas le vent en altitude, il est demandé à AROME France, le modèle fin de Météo-France. Retenu 7 jours, puis on redemande au premier
let ventAilleurs = memoire.lire("vent-ailleurs", 0), ventSansSecours = false, ventVerifie = false;      // heure du dernier constat ; vrai : AROME ne l'a pas non plus, on n'insiste pas avant la prochaine ouverture ; vrai : on sait déjà quel modèle donne le vent
const REESSAI_VENT_OU = 45000, aReprendreOu = e => e.ventManque && Date.now() - e.quand > REESSAI_VENT_OU;      // le secours n'a pas pu être demandé (limite, réseau) : ce relevé est à redemander, au plus tôt 45 s après
const ventParSecours = () => Date.now() - ventAilleurs < RAPPEL_VENT_OU && !ventSansSecours, poidsPointOu = () => ventParSecours() ? 2 : poidsOu(1, SERIES_OU.length);
const poidsOu = (points, series) => points * Math.max(1, series / 10);      // Open-Meteo : au-delà de 10 séries, un point compte plus (11 séries = 1,1). En dessous, on compte 1 par prudence

/* --- Période et altitude choisies --- */
const direOu = (nom, detail) => document.dispatchEvent(new CustomEvent("ou:" + nom, { detail }));
const periodeOu = () => PERIODES_OU.some(p => p.id === reglages.periodeOu) ? reglages.periodeOu : "-72";
const altitudeOu = () => ALTITUDES_OU.includes(reglages.altitudeOu) ? reglages.altitudeOu : 2500;
function choisirPeriodeOu(id) { id = String(id?.id ?? id); if (!PERIODES_OU.some(p => p.id === id) || id === periodeOu()) return; garderReglage("periodeOu", id); direOu("change", { quoi: "periode" }); }
function choisirAltitudeOu(m) { m = +m; if (!ALTITUDES_OU.includes(m) || m === altitudeOu()) return; garderReglage("altitudeOu", m); direOu("change", { quoi: "altitude" }); }

/* --- Mémoire : les relevés restent 7 jours, pour servir sans réseau avec leur heure --- */
const relevesOu = new Map(), enRouteOu = new Map(); let memoireOu = null, ecritureOu = 0;
const cleOu = (lat, lon) => +(+lat).toFixed(3) + "," + +(+lon).toFixed(3), fraisOu = e => Date.now() - e.quand < DUREE_CUMUL;      // même écriture des clés que la grille de 330
function rangerOu(cle, e) { relevesOu.delete(cle); relevesOu.set(cle, e); if (fraisOu(e)) pointsCumul.set(cle, e); }
function lireMemoireOu() {                          // lue à la première demande, pas à l'ouverture de l'appli
  return memoireOu ??= Promise.all([memoireCumul, reserve.lire("fichiers", "releves-ou").catch(() => null)]).then(([, l]) => {
    const tous = [...(Array.isArray(l) ? l : []), ...[...pointsCumul].filter(([, e]) => e.niveaux)].filter(([, e]) => e?.niveaux && Date.now() - e.quand < GARDE_OU);
    for (const [cle, e] of tous) { const deja = relevesOu.get(cle); if (!deja || deja.quand < e.quand) rangerOu(cle, e); }
    reserve.effacer("fichiers", ["cumul"]).catch(() => {});      // l'ancienne mémoire de 330, remplacée par « releves-ou »
  }).catch(() => {});
}
function garderOu() {
  clearTimeout(ecritureOu); ecritureOu = setTimeout(() => {
    for (const [cle, e] of relevesOu) if (Date.now() - e.quand > GARDE_OU || relevesOu.size > 2 * MAX_GARDES_OU) relevesOu.delete(cle);
    reserve.ecrire("fichiers", "releves-ou", [...relevesOu].slice(-MAX_GARDES_OU)).catch(() => {});
  }, 2000);
}
const metresOu = (la, lo, la2, lo2) => Math.hypot((la - la2) * 111200, (lo - lo2) * 111200 * Math.cos(la * Math.PI / 180));
// Le relevé de cet endroit, sinon celui d'un point à moins de 1,2 km : c'est la même maille du modèle, ou sa voisine
function trouverOu(lat, lon, fraisSeulement) {
  const exact = relevesOu.get(cleOu(lat, lon)); if (exact && fraisOu(exact) && !(fraisSeulement && aReprendreOu(exact))) return exact;
  let mieux = null, dMin = PROCHE_OU; for (const e of relevesOu.values()) { if (!fraisOu(e) || fraisSeulement && aReprendreOu(e)) continue; const d = metresOu(lat, lon, e.lat, e.lon); if (d < dMin) { dMin = d; mieux = e; } }
  if (mieux || fraisSeulement) return mieux; if (exact) return exact;
  dMin = PROCHE_OU; for (const e of relevesOu.values()) { const d = metresOu(lat, lon, e.lat, e.lon); if (d < dMin) { dMin = d; mieux = e; } } return mieux;
}

/* --- La demande --- */
async function appelOu(points, series, modeles) {
  envois.push([Date.now(), poidsOu(points.length, series.length * modeles.split(",").length)]);      // compteur commun avec 330 et 185
  const stop = new AbortController(), fin = setTimeout(() => stop.abort(), 25000);
  try {
    const rep = await fetch(PREVISION + "?latitude=" + points.map(p => p.lat).join(",") + "&longitude=" + points.map(p => p.lon).join(",") + "&hourly=" + series.join(",") + "&past_days=7&forecast_days=3&models=" + modeles + "&timeformat=unixtime&timezone=UTC", { signal: stop.signal });      // heures en secondes UTC : le changement d'heure ne peut ni doubler ni sauter une heure
    if (rep.status === 429) { const t = await rep.text().catch(() => ""), jour = /daily|day|tomorrow/i.test(t), long = jour || /hour/i.test(t); pauseCumul = Date.now() + (long ? 3600000 : 65000); throw Object.assign(new Error(jour ? "limite gratuite du jour atteinte" : long ? "limite gratuite de l'heure atteinte" : "limite"), { long }); }
    if (!rep.ok) throw new Error("ne répond pas"); const j = await rep.json(), l = Array.isArray(j) ? j : [j]; if (l.length !== points.length || l.some(x => !x?.hourly?.time)) throw new Error("réponse incomplète"); return l;
  } catch (e) { throw e.name === "AbortError" ? new Error("ne répond pas") : e; } finally { clearTimeout(fin); }
}
const TROU_OU = -32768, serrerOu = l => Int16Array.from(l, v => v == null || !Number.isFinite(v) ? TROU_OU : Math.round(v * 10));      // vent en dixièmes, sur 2 octets : quatre fois moins de place dans le téléphone
const desserrerOu = l => Array.from(l, v => v === TROU_OU ? null : v / 10);
const dansAromeOu = p => p.lat > 37.5 && p.lat < 55.4 && p.lon > -12 && p.lon < 16;      // AROME France ne couvre que la France et ses voisins
// Vrai si la neige est là, mais pas une seule valeur de vent en altitude
const ventAbsentOu = l => !ventSansSecours && l.some(x => x.hourly.snowfall?.some(v => v != null)) && !l.some(x => SERIES_VENT_OU.some(n => x.hourly[n]?.some(v => v != null)));
async function ventDeSecoursOu(lot, l) {                             // met le vent d'AROME France dans les réponses déjà reçues, heure par heure. Une seule demande. Rend faux si elle n'a pas pu se faire : le vent reste « pas de donnée », et sera redemandé
  if (!lot.every(dansAromeOu)) return true; if (attenteCumul(lot.length)) return false; let autres; try { autres = await appelOu(lot, SERIES_VENT_OU, VENT_SECOURS_OU); } catch { return false; }
  if (!autres.some(x => SERIES_VENT_OU.some(n => x.hourly[n]?.some(v => v != null)))) { ventSansSecours = true; return true; }
  if (!ventParSecours()) memoire.ecrire("vent-ailleurs", ventAilleurs = Date.now());
  autres.forEach((x, k) => { const rang = new Map(x.hourly.time.map((t, i) => [t, i])); for (const n of SERIES_VENT_OU) l[k].hourly[n] = l[k].hourly.time.map(t => x.hourly[n]?.[rang.get(t)] ?? null); }); return true;
}
// Demande un relevé complet pour chaque point { lat, lon, cle }. Sert aussi à 330. Un lot raté n'efface pas les autres ; la première erreur est renvoyée à la fin
async function demanderOu(points) {
  const lots = []; for (let k = 0; k < points.length; k += POINTS_PAR_DEMANDE) lots.push(points.slice(k, k + POINTS_PAR_DEMANDE));
  const faire = async lot => {
    const secours = ventParSecours(), l = await appelOu(lot, secours ? SERIES_SOL_OU : SERIES_OU, "meteofrance_seamless"); const ventManque = (secours || ventAbsentOu(l)) && !await ventDeSecoursOu(lot, l), temps = l[0].hourly.time, pauvres = [];
    l.forEach((x, k) => {
      const h = x.hourly, s = nom => h.time.map((_, i) => h[nom]?.[i] ?? null), t = temps.length === h.time.length && temps[0] === h.time[0] ? temps : h.time;
      const e = { quand: Date.now(), lat: +lot[k].lat, lon: +lot[k].lon, sol: Number.isFinite(x.elevation) ? x.elevation : null, temps: t, neige: s("snowfall"), eau: s("precipitation"), raf: serrerOu(s("wind_gusts_10m")), niveaux: NIVEAUX_OU.map(([p]) => ({ v: serrerOu(s("wind_speed_" + p + "hPa")), d: serrerOu(s("wind_direction_" + p + "hPa")) })), iso: null, autreModele: false, ventManque }; if (!ventManque) ventVerifie = true;
      rangerOu(lot[k].cle ?? cleOu(e.lat, e.lon), e); const utiles = t.map((q, i) => i).filter(i => Math.abs(t[i] - Date.now() / 1000) < 168 * 3600), trous = utiles.filter(i => e.neige[i] == null || e.eau[i] == null).length; if (trous > utiles.length / 10) pauvres.push([lot[k], e]);
    });
    // Rare : Météo-France n'a pas la neige ici. Comme 330, on complète avec l'autre modèle d'Open-Meteo, et on le note
    if (pauvres.length && !attenteCumul(pauvres.length)) try {
      const autres = await appelOu(pauvres.map(([p]) => p), ["snowfall", "precipitation"], "best_match");
      autres.forEach((x, k) => { const e = pauvres[k][1], rang = new Map(x.hourly.time.map((t, i) => [t, i])); for (const [n, nom] of [["neige", "snowfall"], ["eau", "precipitation"]]) e[n] = e[n].map((v, i) => { if (v != null) return v; const w = x.hourly[nom]?.[rang.get(e.temps[i])] ?? null; if (w != null) e.autreModele = true; return w; }); });
    } catch { /* les trous restent des trous */ }
  };
  // Premier appel depuis l'ouverture : un seul lot d'abord, pour savoir quel modèle donne le vent. Sinon tous les lots seraient demandés deux fois
  let premier = null; const lancer = lot => { const p = premier && !ventVerifie ? premier.then(() => faire(lot), () => faire(lot)) : faire(lot); premier ??= p; const cles = lot.map(q => q.cle ?? cleOu(q.lat, q.lon)); for (const c of cles) enRouteOu.set(c, p); return p.finally(() => { for (const c of cles) if (enRouteOu.get(c) === p) enRouteOu.delete(c); }); };
  const finis = await Promise.allSettled(lots.map(lancer));
  if (finis.some(f => f.status === "fulfilled")) { garderOu(); direOu("donnees"); }
  const rate = finis.find(f => f.status === "rejected"); if (rate) throw rate.reason;
}

/* --- Charger des points, dans la limite gratuite --- */
let soucisOu = "", minuterieOu = 0; const attenteOu = new Map();      // points qui attendent la minute suivante : clé -> { point, heure de la demande }
const placeOu = () => Date.now() < pauseCumul ? 0 : (attenteCumul(0), Math.max(0, Math.floor((POINTS_PAR_MINUTE - envois.reduce((s, e) => s + e[1], 0)) / poidsPointOu())));      // nombre de points qu'on peut demander tout de suite
const etatOu = () => ({ souci: !navigator.onLine ? "Pas de réseau" : soucisOu, enCours: enRouteOu.size > 0, enAttente: attenteOu.size, attente: attenteOu.size || Date.now() < pauseCumul ? attenteCumul(poidsPointOu()) : 0 });      // attente en secondes
async function releveOu(points) {
  await lireMemoireOu(); const manquants = new Map(), deja = new Set();
  for (const p of points) { const lat = +(+p.lat).toFixed(3), lon = +(+(p.lon ?? p.lng)).toFixed(3); if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue; const cle = cleOu(lat, lon); if (enRouteOu.has(cle)) deja.add(enRouteOu.get(cle)); else if (!trouverOu(lat, lon, true)) manquants.set(cle, { cle, lat, lon }); }
  if (manquants.size && navigator.onLine) {
    const l = [...manquants.values()], place = placeOu(), maintenant = l.slice(0, place), plusTard = l.slice(place);
    for (const p of maintenant) attenteOu.delete(p.cle);
    if (maintenant.length) try { await demanderOu(maintenant); soucisOu = ""; if (navigator.onLine) plusTard.push(...maintenant.filter(p => relevesOu.get(p.cle)?.ventManque)); } catch (e) {
      if (e.message === "limite") plusTard.push(...maintenant.filter(p => !trouverOu(p.lat, p.lon, true)));
      soucisOu = e.message === "limite" ? "Limite gratuite d'Open-Meteo atteinte" : "Open-Meteo : " + (e instanceof TypeError ? "pas de réponse" : e.message); if (e.long) { attenteOu.clear(); plusTard.length = 0; }
    }
    if (plusTard.length) { if (Date.now() < pauseCumul && attenteCumul(1) > 120) soucisOu ||= "Limite gratuite d'Open-Meteo atteinte"; else { for (const p of plusTard) attenteOu.set(p.cle, { p, depuis: attenteOu.get(p.cle)?.depuis ?? Date.now() }); reprendreOu(); } }
  }
  await Promise.allSettled([...deja]); return etatOu();
}
// La suite arrive toute seule quand la limite le permet ; l'écran est prévenu par « ou:donnees »
function reprendreOu() {
  clearTimeout(minuterieOu); minuterieOu = setTimeout(() => {
    for (const [cle, a] of attenteOu) if (Date.now() - a.depuis > REPRISE_OU || trouverOu(a.p.lat, a.p.lon, true)) attenteOu.delete(cle);
    if (!attenteOu.size) return; if (document.hidden || !placeOu()) return reprendreOu(); releveOu([...attenteOu.values()].map(a => a.p));
  }, Math.max(1, attenteCumul(poidsPointOu())) * 1000 + 500);
}

/* --- Lire un endroit, à l'altitude voulue --- */
const versUV = (v, d) => { const a = d * Math.PI / 180; return [v * Math.sin(a), v * Math.cos(a)]; }, versDir = (x, y) => { const d = Math.round(Math.atan2(x, y) * 180 / Math.PI); return (d + 360) % 360; };      // x vers l'est, y vers le nord, du côté D'OÙ vient le vent
const lusOu = new WeakMap();
// Force et direction entre deux niveaux, à l'heure i ; f : 0 = niveau du bas, 1 = niveau du haut
function entreNiveauxOu(bas, haut, i, f) {
  if ([bas.v[i], bas.d[i], haut.v[i], haut.d[i]].some(x => x === TROU_OU || x === undefined)) return [null, null];
  const [x1, y1] = versUV(bas.v[i] / 10, bas.d[i] / 10), [x2, y2] = versUV(haut.v[i] / 10, haut.d[i] / 10), x = x1 + (x2 - x1) * f, y = y1 + (y2 - y1) * f, v = Math.hypot(x, y); return [Math.round(v * 10) / 10, v < .05 ? null : versDir(x, y)];
}
const sousSolOu = (e, alt) => e.sol != null && alt < e.sol;      // un point ne compte pour une altitude que si elle est au moins à la hauteur de son sol : plus bas, le modèle donne des nombres qui ne veulent rien dire (relevé réel : 18,6 km/h à 850 et 800 hPa, 63 à 750, pour un sol à 2 131 m)
function lireReleveOu(e, alt) {
  let parAlt = lusOu.get(e); if (!parAlt) lusOu.set(e, parAlt = new Map()); const cle = alt + "/" + e.quand + "/" + !!e.iso + "/" + e.autreModele; if (parAlt.has(cle)) return parAlt.get(cle);
  // Vent entre les deux niveaux de pression qui encadrent l'altitude, en mélangeant les vecteurs (350° et 10° donnent 0°, pas 180°)
  const n = NIVEAUX_OU.length; let k = 0; while (k < n - 2 && alt > NIVEAUX_OU[k + 1][1]) k++; const f = Math.min(1, Math.max(0, (alt - NIVEAUX_OU[k][1]) / (NIVEAUX_OU[k + 1][1] - NIVEAUX_OU[k][1]))), bas = e.niveaux[k], haut = e.niveaux[k + 1], vent = [], dir = [], sousSol = sousSolOu(e, alt);
  for (let i = 0; i < e.temps.length; i++) {
    const [v, d] = sousSol ? [null, null] : entreNiveauxOu(bas, haut, i, f); vent.push(v); dir.push(d);
  }
  const r = { quand: e.quand, vieux: !fraisOu(e), lat: e.lat, lon: e.lon, alt, sol: e.sol, sousSol, temps: e.temps, neige: e.neige, eau: e.eau, vent, dir, raf: desserrerOu(e.raf), iso: e.iso || e.temps.map(() => null), autreModele: e.autreModele, releve: e };
  parAlt.set(cle, r); return r;
}
function lireOu(lat, lon, alt = altitudeOu()) { const e = trouverOu(lat, lon); if (!e) return null; const r = lireReleveOu(e, +alt); r.vieux = !fraisOu(e); return r; }
const modeleVentOu = () => ventParSecours() ? " Vent en altitude : modèle AROME France." : "";      // écrit sous les cartes, listes et fiches quand le modèle de secours sert
// Dit à quelles altitudes le vent n'est pas donné, alors que le relevé est là. "" si tout va bien. Une altitude sous le sol n'est pas un manque
function ventManqueDitOu(points, altitudes = ALTITUDES_OU) {
  const vues = altitudes.map(alt => ({ alt, l: points.map(p => lireOu(p.lat, p.lon ?? p.lng, alt)).filter(r => r && !r.sousSol) })).filter(x => x.l.length), sans = vues.filter(x => !x.l.some(r => r.vent.some(v => v != null))).map(x => x.alt);
  return !sans.length ? "" : (altitudes.length > 1 && sans.length === vues.length ? "Vent en altitude" : "Vent à " + sans.map(metres).join(", ")) + " : pas de donnée";
}
// L'isotherme 0 °C n'est pas annoncée dans la documentation des modèles Météo-France : elle est demandée à part, pour un seul endroit, quand une fiche en a besoin
async function completerIsoOu(lat, lon) {
  const e = trouverOu(lat, lon); if (!e || e.iso || !navigator.onLine || attenteCumul(1)) return lireOu(lat, lon);
  try { const [x] = await appelOu([{ lat: e.lat, lon: e.lon }], ["freezing_level_height"], "meteofrance_seamless,best_match"), h = x.hourly, rang = new Map(h.time.map((t, i) => [t, i])); e.iso = e.temps.map(t => { const i = rang.get(t); return h.freezing_level_height_meteofrance_seamless?.[i] ?? h.freezing_level_height_best_match?.[i] ?? null; }); garderOu(); direOu("donnees"); } catch { /* reste « pas de donnée » */ }
  return lireOu(lat, lon);
}

/* --- Bilans --- */
const SECTEURS_OU = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"], NOMS_SECTEURS_OU = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"], secteurOu = d => Math.round(d / 45) % 8;
const dureeOu = p => +String(p?.id ?? p ?? periodeOu());      // -72 : les 72 h passées ; +48 : les 48 h à venir
function bornesOu(p) { const d = dureeOu(p), t = Date.now() / 1000; return d < 0 ? [t + d * 3600, t] : [t, t + d * 3600]; }
// Le vent entre deux heures. Une heure manquante sur dix au plus, sinon « pas de donnée »
function ventEntreOu(r, a, b) {
  const attendu = Math.max(0, Math.floor(b / 3600) - Math.floor(a / 3600)), rose = Array(8).fill(0); let n = 0, somme = 0, fort = 0, max = null, x = 0, y = 0, nr = 0, raf = null;
  r.temps.forEach((t, i) => {
    if (t <= a || t > b) return; const v = r.vent[i], d = r.dir[i], g = r.raf[i]; if (g != null) { nr++; raf = Math.max(raf ?? 0, g); }
    if (v == null) return; n++; somme += v; max = Math.max(max ?? 0, v); if (v >= VENT_FORT_OU) fort++; if (d == null) return; const [p, q] = versUV(v, d); x += p; y += q; if (v > VENT_ROSE_OU) rose[secteurOu(d)]++;
  });
  const assez = k => k > 0 && attendu - k <= attendu / 10, bon = assez(n), force = Math.hypot(x, y);
  return { heures: attendu, trousVent: attendu - n, trousRaf: attendu - nr, ventMoyen: bon ? somme / n : null, ventMax: bon ? max : null, heuresVent: bon ? fort : null, rafMax: assez(nr) ? raf : null, ...directionOu(bon ? x / n : 0, bon ? y / n : 0, bon && somme ? force / somme : null), rose: bon ? rose : null, vecteur: bon ? [x / n, y / n] : null };
}
// dir : un des 8 noms ; dirAccord : 1 si le vent vient toujours du même côté, proche de 0 s'il tourne
function directionOu(x, y, accord, tourne = "variable au fil des heures") { const ok = accord != null && Math.hypot(x, y) > .05, d = ok ? versDir(x, y) : null; return { dir: ok ? SECTEURS_OU[secteurOu(d)] : null, dirDeg: d, dirAccord: accord == null ? null : Math.round(accord * 100) / 100, dirTexte: accord == null ? null : !ok || accord < ACCORD_OU ? tourne : NOMS_SECTEURS_OU[secteurOu(d)] }; }
// Fin (en secondes) de la dernière chute de 5 cm ou plus avant l'heure b. Des pauses de 6 h au plus font partie de la même chute
function finChuteOu(r, b) {
  let total = 0, fin = null, derniere = null; for (let i = 0; i < r.temps.length && r.temps[i] <= b; i++) { const cm = r.neige[i]; if (!(cm > 0)) continue; if (fin != null && r.temps[i] - fin > (PAUSE_CHUTE_OU + 1) * 3600) total = 0; total += cm; fin = r.temps[i]; if (total >= CHUTE_OU - 1e-6) derniere = { fin, cm: total }; }
  return derniere;
}
function bilanOu(r, periode = periodeOu(), alt) {
  if (!r) return null; if (alt != null && +alt !== r.alt) r = lireReleveOu(r.releve, +alt);
  const [a, b] = bornesOu(periode), attendu = Math.abs(dureeOu(periode)), total = quoi => { let s = 0, n = 0; r.temps.forEach((t, i) => { if (t > a && t <= b && r[quoi][i] != null) { n++; s += r[quoi][i]; } }); return { trous: Math.max(0, attendu - n), v: n && attendu - n <= attendu / 10 ? s : null }; };
  const neige = total("neige"), eau = total("eau"), v = ventEntreOu(r, a, b), chute = finChuteOu(r, b), d = chute && ventEntreOu(r, chute.fin, b);
  return { periode: String(periode?.id ?? periode), passe: dureeOu(periode) < 0, alt: r.alt, sousSol: r.sousSol, sol: r.sol, quand: r.quand, vieux: r.vieux, autreModele: r.autreModele, neige: neige.v, eau: eau.v, rafMax: v.rafMax, ventMax: v.ventMax, ventMoyen: v.ventMoyen, heuresVent: v.heuresVent, dir: v.dir, dirDeg: v.dirDeg, dirAccord: v.dirAccord, dirTexte: v.dirTexte, rose: v.rose, vecteur: v.vecteur,
    finChute: chute?.fin ?? null, cmChute: chute?.cm ?? null, apres: d && { heures: d.heures, heuresVent: d.heuresVent, ventMax: d.ventMax, rafMax: d.rafMax, dir: d.dir, dirDeg: d.dirDeg, dirAccord: d.dirAccord, dirTexte: d.dirTexte, vecteur: d.vecteur }, trous: neige.trous, trousVent: v.trousVent, trousRaf: v.trousRaf };
}
// Le vent aux quatre altitudes pour un même endroit. Celles qui sont sous le sol ne sont pas rendues
function profilOu(r, periode = periodeOu()) {
  const e = r?.releve ?? Object.values(r || {}).find(x => x?.releve)?.releve; if (!e) return [];
  return ALTITUDES_OU.filter(alt => !sousSolOu(e, alt)).map(alt => { const v = ventEntreOu(lireReleveOu(e, alt), ...bornesOu(periode)); return { alt, moyen: v.ventMoyen, max: v.ventMax, dir: v.dir, dirDeg: v.dirDeg, dirAccord: v.dirAccord, dirTexte: v.dirTexte, heuresVent: v.heuresVent, trous: v.trousVent }; });
}

/* --- Massifs : plusieurs points en altitude, car un massif n'a pas un seul vent ---
   Points [latitude, longitude] choisis sur les crêtes et les sommets, 5 à 8 selon la surface, tous dans le contour de Météo-France. */
const POINTS_MASSIFS = {
  1: [[46.352, 6.731], [46.29, 6.68], [46.256, 6.806], [46.189, 6.607], [46.119, 6.584], [46.09, 6.77], [46.025, 6.851], [45.97, 6.72]],               // Chablais
  2: [[46.001, 6.466], [45.98, 6.31], [45.956, 6.556], [45.929, 6.225], [45.856, 6.447], [45.828, 6.287], [45.721, 6.353]],                            // Aravis
  3: [[45.934, 6.97], [45.934, 6.838], [45.834, 6.687], [45.82, 6.803], [45.765, 6.745]],                                                              // Mont-Blanc
  4: [[45.797, 6.105], [45.68, 6.12], [45.655, 6.24], [45.647, 6.058], [45.61, 5.97], [45.585, 6.207]],                                                // Bauges
  5: [[45.785, 6.53], [45.76, 6.68], [45.671, 6.675], [45.645, 6.505], [45.56, 6.5], [45.56, 6.6]],                                                    // Beaufortain
  6: [[45.72, 6.79], [45.63, 6.96], [45.58, 6.92], [45.527, 6.86], [45.5, 6.99], [45.4, 6.99]],                                                        // Haute-Tarentaise
  7: [[45.55, 5.82], [45.465, 5.927], [45.45, 5.84], [45.4, 5.88], [45.337, 5.68], [45.288, 5.788]],                                                   // Chartreuse
  8: [[45.49, 6.17], [45.42, 6.13], [45.34, 6.14], [45.33, 6.05], [45.22, 6.1], [45.172, 5.987], [45.125, 5.902]],                                     // Belledonne
  9: [[45.57, 6.3], [45.47, 6.33], [45.42, 6.28], [45.26, 6.3], [45.21, 6.44], [45.18, 6.53], [45.17, 6.29]],                                          // Maurienne
  10: [[45.49, 6.63], [45.49, 6.77], [45.44, 6.43], [45.405, 6.827], [45.38, 6.65], [45.33, 6.79], [45.31, 6.5], [45.27, 6.6]],                        // Vanoise
  11: [[45.41, 7.12], [45.32, 7.1], [45.28, 7.055], [45.25, 6.97], [45.21, 6.83], [45.18, 6.77]],                                                      // Haute-Maurienne
  12: [[45.125, 6.127], [45.12, 6.05], [45.08, 6.28], [45.07, 6.38], [45.07, 6.2]],                                                                    // Grandes-Rousses
  13: [[45.113, 6.565], [45.06, 6.49], [45.04, 6.62], [45, 6.55], [44.92, 6.7]],                                                                       // Thabor
  14: [[45.2, 5.54], [45.147, 5.639], [45.05, 5.31], [45, 5.57], [44.99, 5.43], [44.9, 5.38], [44.87, 5.527], [44.74, 5.46]],                          // Vercors
  15: [[45.02, 6.03], [45.004, 6.308], [45, 5.93], [45, 6.4], [44.98, 5.83], [44.95, 6.1], [44.89, 6], [44.858, 6.2]],                                 // Oisans
  16: [[44.97, 6.48], [44.922, 6.36], [44.86, 6.51], [44.78, 6.5], [44.67, 6.47]],                                                                     // Pelvoux
  17: [[44.86, 6.68], [44.83, 6.94], [44.822, 6.787], [44.7, 6.86], [44.69, 6.98], [44.69, 6.74]],                                                     // Queyras
  18: [[44.82, 5.79], [44.775, 5.839], [44.75, 6], [44.67, 5.81], [44.625, 5.935], [44.6, 6.03], [44.6, 5.76]],                                        // Devoluy
  19: [[44.782, 6.265], [44.735, 6.19], [44.72, 6.34], [44.65, 6.33], [44.64, 6.25], [44.58, 6.27]],                                                   // Champsaur
  20: [[44.62, 6.75], [44.6, 6.65], [44.55, 6.62], [44.55, 6.33], [44.51, 6.56], [44.49, 6.41]],                                                       // Embrunnais Parpaillon
  21: [[44.61, 6.84], [44.46, 6.9], [44.42, 6.8], [44.41, 6.39], [44.358, 6.566], [44.33, 6.47], [44.31, 6.7]],                                        // Ubaye
  22: [[44.28, 6.49], [44.265, 6.7], [44.24, 6.75], [44.21, 6.59], [44.157, 6.97], [44.12, 6.83], [44.1, 6.69], [44.03, 6.97]],                        // Haut-Var Haut-Verdon
  23: [[44.3, 6.83], [44.283, 6.97], [44.19, 7.18], [44.17, 7.68], [44.14, 7.51], [44.13, 7.18], [44.07, 7.4]],                                        // Mercantour
  40: [[42.49, 8.89], [42.47, 9], [42.38, 8.946], [42.3, 8.88], [42.23, 8.93], [42.217, 9.055], [42.14, 9.106]],                                       // Cinto Rotondo
  41: [[42.06, 9.134], [41.98, 9.2], [41.95, 9.15], [41.9, 9.19], [41.85, 9.207], [41.75, 9.23]],                                                      // Renoso Incudine
  64: [[43.05, -1.17], [43.05, -0.85], [43.05, -1.05], [43.02, -0.8], [42.988, -1.006], [42.98, -0.77]],                                               // Pays-Basque
  65: [[43.03, -0.58], [42.945, -0.71], [42.94, -0.29], [42.94, -0.54], [42.94, -0.4], [42.86, -0.33], [42.843, -0.438]],                              // Aspe Ossau
  66: [[43, 0.09], [42.92, -0.14], [42.89, 0.24], [42.848, 0.124], [42.84, -0.05], [42.839, -0.29], [42.774, -0.147], [42.73, 0.11]],                  // Haute-Bigorre
  67: [[42.86, 0.46], [42.83, 0.39], [42.79, 0.27], [42.78, 0.42], [42.72, 0.33], [42.7, 0.44]],                                                       // Aure Louron
  68: [[42.88, 0.68], [42.84, 0.53], [42.75, 0.53], [42.71, 0.61], [42.7, 0.56]],                                                                      // Luchonnais
  69: [[42.95, 0.73], [42.88, 0.92], [42.83, 1.44], [42.82, 0.87], [42.798, 1.085], [42.77, 1.19], [42.75, 1.27], [42.72, 1.35]],                      // Couserans
  70: [[42.72, 1.48], [42.71, 1.72], [42.67, 1.407], [42.67, 1.57], [42.62, 1.71]],                                                                    // Haute-Ariege
  71: [[42.61, 1.59], [42.592, 1.444], [42.55, 1.72], [42.48, 1.57], [42.48, 1.46]],                                                                   // Andorre
  72: [[42.82, 1.77], [42.74, 1.88], [42.73, 1.96], [42.68, 2.06], [42.67, 1.98], [42.65, 1.86]],                                                      // Orlu St-Barthelemy
  73: [[42.67, 2.13], [42.65, 2.22], [42.62, 2.03], [42.6, 2.12], [42.57, 1.931], [42.55, 2.05], [42.54, 1.75]],                                       // Capcir Puymorens
  74: [[42.519, 2.457], [42.5, 2.55], [42.46, 2.3], [42.45, 2.22], [42.45, 2.13], [42.42, 2.37], [42.4, 2.1]],                                         // Cerdagne Canigou
};
const massifOu = m => MASSIFS.find(x => x[0] === +(Array.isArray(m) ? m[0] : m?.id ?? m)), pointsNommesOu = new Map();
// Chaque point reçoit un nom selon sa place dans le massif : « centre », « nord-est »… S'il y en a deux du même côté, le plus éloigné devient « nord-est, au bout »
function pointsMassif(m) {
  const x = massifOu(m); if (!x) return []; if (pointsNommesOu.has(x[0])) return pointsNommesOu.get(x[0]);
  const l = (POINTS_MASSIFS[x[0]] || [milieuMassif(x[2])]).map(([lat, lon]) => ({ lat, lon })), c = { lat: l.reduce((s, p) => s + p.lat, 0) / l.length, lon: l.reduce((s, p) => s + p.lon, 0) / l.length };
  for (const p of l) { p.loin = metresOu(c.lat, c.lon, p.lat, p.lon); p.cote = secteurOu(versDir((p.lon - c.lon) * Math.cos(c.lat * Math.PI / 180), p.lat - c.lat)); }
  const centre = l.reduce((a, b) => a.loin <= b.loin ? a : b); centre.nom = "centre"; const groupes = Map.groupBy ? Map.groupBy(l.filter(p => p !== centre), p => p.cote) : l.filter(p => p !== centre).reduce((g, p) => g.set(p.cote, [...(g.get(p.cote) || []), p]), new Map());
  for (const [cote, g] of groupes) { g.sort((a, b) => a.loin - b.loin); g.forEach((p, i) => { p.nom = NOMS_SECTEURS_OU[cote] + (g.length === 1 ? "" : i === g.length - 1 ? ", au bout" : i ? ", plus loin" : ", près du centre"); }); }
  const rendu = l.map(({ lat, lon, nom }) => ({ lat, lon, nom })); pointsNommesOu.set(x[0], rendu); return rendu;
}
const releveMassifs = liste => releveOu(liste.flatMap(pointsMassif));      // les premiers de la liste sont demandés les premiers
/* --- Points bas : le vent à 1 500 et 2 000 m des massifs dont tous les points du haut sont plus hauts que ça ---
   Des villages de vallée [latitude, longitude, nom], dans le massif ou à son bord (positions : GeoNames). Ils ne servent QU'AU VENT, jamais à la neige, aux rafales ni aux sorties.
   On ne les demande que s'ils servent, avec deux niveaux seulement (4 séries). À 2 000 m on prend le niveau 800 hPa (1 949 m). Si leur sol est trop haut lui aussi, ils ne comptent pas. */
const POINTS_BAS_OU = {
  1: [[46.181, 6.707, "Morzine"], [46.083, 6.726, "Samoëns"]],                                                                // Chablais
  2: [[45.881, 6.326, "Thônes"], [45.942, 6.431, "Le Grand-Bornand"]],                                                        // Aravis
  3: [[45.924, 6.869, "Chamonix"], [45.822, 6.729, "Les Contamines-Montjoie"]],                                               // Mont-Blanc
  4: [[45.686, 6.137, "Le Châtelard"], [45.713, 6.105, "Lescheraines"]],                                                      // Bauges
  5: [[45.719, 6.573, "Beaufort"], [45.615, 6.768, "Bourg-Saint-Maurice"]],                                                   // Beaufortain
  6: [[45.624, 6.801, "Séez"], [45.589, 6.885, "Sainte-Foy-Tarentaise"], [45.451, 6.975, "Val-d'Isère"]],                     // Haute-Tarentaise
  7: [[45.343, 5.815, "Saint-Pierre-de-Chartreuse"], [45.295, 5.632, "Voreppe"]],                                             // Chartreuse
  8: [[45.394, 6.075, "Allevard"], [45.125, 5.817, "Vaulnaveys-le-Haut"]],                                                    // Belledonne
  9: [[45.275, 6.353, "Saint-Jean-de-Maurienne"], [45.165, 6.43, "Valloire"]],                                                // Maurienne
  10: [[45.443, 6.649, "Bozel"], [45.382, 6.505, "Saint-Martin-de-Belleville"], [45.383, 6.719, "Pralognan-la-Vanoise"]],     // Vanoise
  11: [[45.2, 6.669, "Modane"], [45.286, 6.876, "Lanslebourg-Mont-Cenis"]],                                                   // Haute-Maurienne
  12: [[45.055, 6.034, "Le Bourg-d'Oisans"], [45.129, 6.037, "Allemond"]],                                                    // Grandes-Rousses
  13: [[44.9, 6.642, "Briançon"], [44.976, 6.509, "Le Monêtier-les-Bains"]],                                                  // Thabor
  14: [[45.072, 5.556, "Villard-de-Lans"]],                                                                                   // Vercors
  15: [[45.055, 6.034, "Le Bourg-d'Oisans"], [44.901, 5.789, "La Mure"], [44.99, 6.116, "Vénosc"]],                           // Oisans
  16: [[44.846, 6.489, "Vallouise"], [44.75, 6.58, "La Roche-de-Rame"]],                                                      // Pelvoux
  17: [[44.66, 6.649, "Guillestre"], [44.873, 6.627, "Villar-Saint-Pancrace"]],                                               // Queyras
  18: [[44.816, 5.751, "Mens"], [44.694, 5.941, "Le Dévoluy"]],                                                               // Devoluy
  19: [[44.683, 6.083, "Saint-Bonnet-en-Champsaur"], [44.685, 6.325, "Orcières"], [44.623, 6.206, "Ancelle"]],                // Champsaur
  20: [[44.564, 6.495, "Embrun"], [44.66, 6.649, "Guillestre"], [44.598, 6.692, "Vars"]],                                     // Embrunnais Parpaillon
  21: [[44.387, 6.652, "Barcelonnette"], [44.417, 6.729, "Jausiers"]],                                                        // Ubaye
  22: [[44.241, 6.629, "Allos"], [44.09, 6.853, "Guillaumes"]],                                                               // Haut-Var Haut-Verdon
  23: [[44.069, 7.256, "Saint-Martin-Vésubie"], [44.088, 7.594, "Tende"], [44.256, 6.925, "Saint-Étienne-de-Tinée"]],         // Mercantour
  40: [[42.509, 8.855, "Calenzana"], [42.486, 9.114, "Moltifao"]],                                                            // Cinto Rotondo
  41: [[42.003, 9.054, "Bastelica"], [41.749, 9.171, "Zonza"]],                                                               // Renoso Incudine
  65: [[42.988, -0.427, "Laruns"], [43, -0.6, "Bedous"]],                                                                     // Aspe Ossau
  66: [[42.889, -0.114, "Cauterets"], [42.872, -0.003, "Luz-Saint-Sauveur"], [42.817, 0.322, "Saint-Lary-Soulan"]],           // Haute-Bigorre
  67: [[42.817, 0.322, "Saint-Lary-Soulan"], [42.905, 0.36, "Arreau"]],                                                       // Aure Louron
  68: [[42.791, 0.593, "Luchon"]],                                                                                            // Luchonnais
  69: [[42.864, 1.2, "Seix"], [42.766, 1.481, "Auzat"]],                                                                      // Couserans
  70: [[42.72, 1.839, "Ax-les-Thermes"], [42.766, 1.481, "Auzat"]],                                                           // Haute-Ariege
  71: [[42.508, 1.521, "Andorra la Vella"], [42.556, 1.533, "Ordino"]],                                                       // Andorre
  72: [[42.72, 1.839, "Ax-les-Thermes"], [42.764, 1.762, "Luzenac"]],                                                         // Orlu St-Barthelemy
  73: [[42.461, 1.913, "Enveig"], [42.578, 2.075, "Les Angles"]],                                                             // Capcir Puymorens
  74: [[42.549, 2.387, "Vernet-les-Bains"], [42.404, 2.479, "Prats-de-Mollo"], [42.442, 2.033, "Err"]],                       // Cerdagne Canigou
};
const NIVEAUX_BAS_OU = NIVEAUX_OU.slice(0, 2), SERIES_BAS_OU = NIVEAUX_BAS_OU.flatMap(([p]) => ["wind_speed_" + p + "hPa", "wind_direction_" + p + "hPa"]), ALTITUDES_BASSES_OU = ALTITUDES_OU.filter(a => a <= 2000);
const relevesBasOu = new Map(), lusBasOu = new WeakMap(); let memoireBasOu = null, demandeBasOu = null, coursBasOu = false, minuterieBasOu = 0, rateBasOu = 0;      // rateBasOu : heure du dernier échec, on attend une minute
const pointsBasMassif = m => (POINTS_BAS_OU[massifOu(m)?.[0]] || []).map(([lat, lon, nom]) => ({ lat, lon, nom, cle: cleOu(lat, lon) }));
// Vrai si les points du haut sont reçus et tous plus hauts que cette altitude
function manqueBasOu(m, alt) { if (!ALTITUDES_BASSES_OU.includes(+alt)) return false; const p = pointsMassif(m), l = p.map(q => trouverOu(q.lat, q.lon)).filter(Boolean); return l.length > 0 && l.length >= p.length / 2 && l.every(e => sousSolOu(e, alt)); }
function lireBasOu(e, alt) {
  const garde = lusBasOu.get(e)?.get(alt); if (garde) { garde.vieux = !fraisOu(e); return garde; } const [bas, haut] = e.niveaux, f = Math.min(1, Math.max(0, (alt - NIVEAUX_BAS_OU[0][1]) / (NIVEAUX_BAS_OU[1][1] - NIVEAUX_BAS_OU[0][1]))), vent = [], dir = [], rien = e.temps.map(() => null), sousSol = sousSolOu(e, alt);
  e.temps.forEach((_, i) => { const [v, d] = sousSol ? [null, null] : entreNiveauxOu(bas, haut, i, f); vent.push(v); dir.push(d); });
  const r = { quand: e.quand, vieux: !fraisOu(e), lat: e.lat, lon: e.lon, alt, sol: e.sol, sousSol, temps: e.temps, neige: rien, eau: rien, raf: rien, iso: rien, vent, dir, autreModele: false, bas: true }; if (!lusBasOu.has(e)) lusBasOu.set(e, new Map()); lusBasOu.get(e).set(alt, r); return r;
}
// Les relevés de vallée qui remplacent ceux du haut à cette altitude : [{ nom, r }], ou [] s'ils ne servent pas ou ne sont pas là
const ventValleeOu = (m, alt = altitudeOu()) => !manqueBasOu(m, alt) ? [] : pointsBasMassif(m).map(p => { const e = relevesBasOu.get(p.cle); return e && { nom: "vallée, " + p.nom, lat: p.lat, lon: p.lon, r: lireBasOu(e, +alt) }; }).filter(x => x && !x.r.sousSol && x.r.vent.some(v => v != null));
// Demande les points bas utiles à ces massifs, et eux seuls. À appeler après les points du haut. S'il faut attendre la minute suivante, la suite vient seule
async function releveBasOu(massifs, altitudes = [altitudeOu()]) {
  demandeBasOu = { massifs, altitudes, depuis: Date.now() }; await suiteBasOu();
}
async function suiteBasOu() {
  const q = demandeBasOu; if (!q || coursBasOu) return; if (!q.altitudes.some(a => ALTITUDES_BASSES_OU.includes(+a))) return; clearTimeout(minuterieBasOu);
  await (memoireBasOu ??= reserve.lire("fichiers", "releves-bas").then(l => { for (const [c, e] of Array.isArray(l) ? l : []) if (Date.now() - e.quand < GARDE_OU && !relevesBasOu.has(c)) relevesBasOu.set(c, e); }).catch(() => {}));
  if (coursBasOu) return; const voulus = new Map(); for (const m of q.massifs) if (q.altitudes.some(a => manqueBasOu(m, a))) for (const p of pointsBasMassif(m)) { const e = relevesBasOu.get(p.cle); if (!e || !fraisOu(e)) voulus.set(p.cle, p); }
  if (!voulus.size || !navigator.onLine || Date.now() - rateBasOu < 60000) return; const lot = [...voulus.values()].slice(0, POINTS_PAR_DEMANDE), attente = attenteCumul(lot.length);
  if (attente) { if (attente < 120 && Date.now() - q.depuis < REPRISE_OU) minuterieBasOu = setTimeout(suiteBasOu, attente * 1000 + 500); return; }
  coursBasOu = true; let recu = false;
  try {
    const l = await appelOu(lot, SERIES_BAS_OU, ventParSecours() ? VENT_SECOURS_OU : "meteofrance_seamless");
    l.forEach((x, k) => { const s = nom => serrerOu(x.hourly.time.map((_, i) => x.hourly[nom]?.[i] ?? null)); relevesBasOu.set(lot[k].cle, { quand: Date.now(), lat: lot[k].lat, lon: lot[k].lon, sol: Number.isFinite(x.elevation) ? x.elevation : null, temps: x.hourly.time, niveaux: NIVEAUX_BAS_OU.map(([p]) => ({ v: s("wind_speed_" + p + "hPa"), d: s("wind_direction_" + p + "hPa") })) }); }); recu = true;
    reserve.ecrire("fichiers", "releves-bas", [...relevesBasOu]).catch(() => {});
  } catch { rateBasOu = Date.now(); /* reste « – » */ } finally { coursBasOu = false; }
  if (recu) direOu("donnees");                      // l'écran se redessine ; s'il manque encore des points, la suite part aussi (juste dessous)
}
document.addEventListener("ou:donnees", () => { if (demandeBasOu && Date.now() - demandeBasOu.depuis < REPRISE_OU) suiteBasOu(); });      // les points du haut peuvent arriver plus tard
const medianeOu = l => { l = l.filter(v => v != null).sort((a, b) => a - b); const n = l.length; return !n ? null : n % 2 ? l[(n - 1) / 2] : (l[n / 2 - 1] + l[n / 2]) / 2; };
const fourchetteOu = l => { l = l.filter(v => v != null); return l.length ? [Math.min(...l), Math.max(...l)] : [null, null]; };
// Direction de l'ensemble : on additionne les flèches de toutes les zones, jamais les angles
function directionZonesOu(l) {
  const v = l.map(z => z?.vecteur).filter(Boolean); if (!v.length) return directionOu(0, 0, null); const x = v.reduce((s, p) => s + p[0], 0), y = v.reduce((s, p) => s + p[1], 0), forces = v.reduce((s, p) => s + Math.hypot(...p), 0), d = directionOu(x / v.length, y / v.length, forces ? Math.hypot(x, y) / forces : 0, "variable selon les secteurs"), heures = medianeOu(l.map(z => z?.dirAccord));
  return { ...d, dirAccordHeures: heures, dirTexte: d.dirAccord >= ACCORD_OU && heures < ACCORD_OU ? "variable au fil des heures" : d.dirTexte };
}
function bilanMassif(m, periode = periodeOu(), alt = altitudeOu()) {
  const points = pointsMassif(m), zones = points.map(p => { const r = lireOu(p.lat, p.lon, alt), b = bilanOu(r, periode); return b && { ...b, nom: p.nom, lat: p.lat, lon: p.lon }; }).filter(Boolean); if (zones.length < points.length / 2 || !zones.length) return null;      // moins de la moitié des points : on attend la suite
  const bas = ventValleeOu(m, alt), zonesVent = bas.length ? bas.map(x => ({ ...bilanOu(x.r, periode), nom: x.nom, lat: x.lat, lon: x.lon })) : zones, V = k => zonesVent.map(z => z[k]);      // le vent vient des vallées quand tout le haut est au-dessus de cette altitude
  const L = k => zones.map(z => z[k]), F = k => fourchetteOu(L(k)), [neigeMin, neigeMax] = F("neige"), [rafMin, rafMax] = F("rafMax"), [ventMin, ventMax] = fourchetteOu(V("ventMax")), [heuresVentMin, heuresVentMax] = fourchetteOu(V("heuresVent"));
  const roses = V("rose").filter(Boolean), avec = zones.filter(z => z.finChute != null).sort((a, b) => a.finChute - b.finChute), assez = avec.length * 2 >= zones.length, A = k => avec.map(z => z.apres[k]), [aRafMin, aRafMax] = fourchetteOu(A("rafMax")), [aHeuresMin, aHeuresMax] = fourchetteOu(A("heuresVent"));
  return { periode: zones[0].periode, passe: zones[0].passe, alt: +alt, quand: Math.min(...L("quand")), vieux: zones.some(z => z.vieux), autreModele: zones.some(z => z.autreModele), nbPoints: points.length, zones, zonesVent, ventVallee: bas.length > 0,
    neige: medianeOu(L("neige")), neigeMin, neigeMax, eau: medianeOu(L("eau")),
    rafMediane: medianeOu(L("rafMax")), rafMin, rafMax, ventMediane: medianeOu(V("ventMax")), ventMin, ventMax, ventMoyen: medianeOu(V("ventMoyen")), heuresVent: medianeOu(V("heuresVent")), heuresVentMin, heuresVentMax,      // Min et Max : la zone la plus calme et la zone la plus ventée
    ...directionZonesOu(zonesVent), rose: roses.length ? Array.from({ length: 8 }, (_, k) => roses.reduce((s, r) => s + r[k], 0) / roses.length) : null, zonesSousSol: zones.filter(z => z.sousSol).length,
    finChute: assez ? avec[Math.floor((avec.length - 1) / 2)].finChute : null, zonesAvecChute: avec.length, apres: assez ? { heures: medianeOu(A("heures")), heuresVent: medianeOu(A("heuresVent")), heuresVentMin: aHeuresMin, heuresVentMax: aHeuresMax, rafMin: aRafMin, rafMax: aRafMax, ...directionZonesOu(avec.map(z => z.apres)) } : null,
    trous: Math.max(...L("trous")), trousVent: Math.max(...V("trousVent")) };
}
