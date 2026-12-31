/* ======================================================================
   18c. BALISES : le vent MESURÉ en montagne, à part de l'estimation du modèle (331). Deux sources :
   - Météo-France (Nivose et autres stations) : le gros fichier du jour est lu par GitHub (atelier/ski_de_fond.js) et rangé dans fond.json, sous « balises ». Ces mesures ont environ un jour de retard.
   - OpenWindMap : balises des associations et des clubs, lues directement par l'appli, à quelques minutes près. Leur licence demande la mention et le lien, toujours visibles.
   On montre la mesure telle quelle. Une balise bizarre (givrée, muette) est marquée « à vérifier », jamais corrigée.
   ====================================================================== */
const MESURES = { OWM: "https://api.openwindmap.org/v1/", ALTI: 1000, FRAIS: 15 * 60000, LISTE: 7 * 86400000, PERIME: 7 * 86400000, HEURES: 72, SERIES: 4, KM_SERIE: 30, UN_PAR_UN: 10,      // altitude mini ; relevé gardé 15 min ; liste des balises gardée 7 j ; au-delà de 7 j une mesure n'est plus montrée ; historique des 4 balises les plus proches, à moins de 30 km (une carte n'en a pas besoin) ; plus de 10 balises à rafraîchir : une seule demande pour toutes
  CALME: 1, HEURES_CALMES: 6, MODELE_SOUFFLE: 15, CALME_SEUL: 24 };      // « vent à 0 » : 1 km/h au plus pendant 6 h alors que le modèle donne 15 km/h ou plus en moyenne ; sans modèle, 24 h de suite
const SOURCES_BALISES = { mf: { nom: "Météo-France", lien: "https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires", ancien: 36 * 3600000 }, owm: { nom: "OpenWindMap", lien: "https://openwindmap.org", ancien: 2 * 3600000 } };      // ancien : au-delà, on écrit « donnée ancienne »
SOURCES_INFOS.push(["Vent mesuré", "Météo-France, Licence Ouverte 2.0, et les contributeurs du réseau OpenWindMap (openwindmap.org)"]);
// Ce qui est gardé sur le téléphone, pour l'ouvrir hors ligne : { mf, owm: { quand, l: { numéro: balise } }, series: { numéro: { quand, h } } }
let mesuresLues = null, ecritureMesures = 0; const mesures = { mf: null, owm: { quand: 0, l: {} }, series: {} }, soucisMesures = { mf: "", owm: "" }, demandesMesures = new Map(); let essaiMf = 0, essaiOwm = 0;
const lireMesures = () => mesuresLues ??= reserve.lire("fichiers", "balises").then(g => { if (g?.owm?.l) Object.assign(mesures, g); }).catch(() => {});
function garderMesures() { clearTimeout(ecritureMesures); ecritureMesures = setTimeout(() => { for (const id in mesures.series) if (Date.now() - mesures.series[id].quand > MESURES.PERIME) delete mesures.series[id]; reserve.ecrire("fichiers", "balises", { ...mesures }).catch(() => {}); }, 1500); }
const uneFois = (cle, f) => { if (!demandesMesures.has(cle)) demandesMesures.set(cle, f().finally(() => demandesMesures.delete(cle))); return demandesMesures.get(cle); };      // deux écrans qui demandent la même chose : une seule demande
async function jsonMesures(u) { const r = await fetch(u, { cache: "no-store", signal: AbortSignal.timeout?.(15000) }); if (!r.ok) throw Object.assign(new Error("ne répond pas"), { code: r.status }); return r.json(); }
const kmMesures = (a, b, c, d) => Math.hypot((a - c) * 111.2, (b - d) * 111.2 * Math.cos(a * Math.PI / 180)), nombreOuRien = v => typeof v === "number" && Number.isFinite(v) ? v : null;

/* --- Météo-France : fond.json, au plus une demande par heure, et seulement si le relevé gardé a plus de 20 h --- */
const chargerMf = () => uneFois("mf", async () => {
  if (!SITE_MAJ || Date.now() - (mesures.mf?.quand || 0) < 20 * 3600000 || Date.now() - essaiMf < 3600000) return; if (!navigator.onLine) { soucisMesures.mf = "pas de réseau"; return; } essaiMf = Date.now();
  try { const b = (await jsonMesures(SITE_MAJ + "fond.json?" + Math.floor(Date.now() / 300000))).balises; soucisMesures.mf = b?.dep ? "" : "relevé pas encore fait"; if (b?.dep && b.quand >= (mesures.mf?.quand || 0)) { mesures.mf = b; garderMesures(); } } catch { essaiMf = Date.now() - 3540000; soucisMesures.mf = souciReseau(); }      // raté : on peut réessayer dans une minute
});
// Une série de fond.json : 6 signes par heure (vent moyen, rafale, direction). Les dixièmes de m/s deviennent des km/h
function deplierSerie(s, fin) {
  const n = Math.floor(s.length / 6), r = { temps: [], vent: [], raf: [], dir: [] }, deux = i => { const t = s.slice(i, i + 2); return t === "--" ? null : parseInt(t, 36); }, kmh = v => v == null ? null : Math.round(v * 3.6) / 10;
  for (let k = 0; k < n; k++) { r.temps.push(fin - (n - 1 - k) * 3600); r.vent.push(kmh(deux(k * 6))); r.raf.push(kmh(deux(k * 6 + 2))); const d = deux(k * 6 + 4); r.dir.push(d == null || !r.vent[k] ? null : d % 360); } return r;      // sans vent, pas de direction
}
const nomStation = n => { const nivose = /[-_ ]NIVOSE$/i.test(n); return n.replace(/[-_ ](NIVOSE|SAPC)$/i, "").replace(/_/g, " ").toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (t, a, b) => a + b.toUpperCase()).replace(/ (De|Du|Des|La|Le|Les|Et|Sur|En)(?= )/g, t => t.toLowerCase()).replace(/ (D|L)(?=['’])/g, t => t.toLowerCase()) + (nivose ? " (Nivose)" : ""); };
function balisesMf(lat, lon, km) {
  const l = []; for (const d of Object.values(mesures.mf?.dep || {})) for (const [num, nom, la, lo, alt, s, douteuses] of d.stations) {
    const loin = kmMesures(lat, lon, la, lo); if (!(loin <= km) || alt < MESURES.ALTI) continue; const serie = deplierSerie(s, d.fin); let i = serie.temps.length - 1; while (i >= 0 && serie.vent[i] == null) i--; if (i < 0) { i = serie.temps.length - 1; while (i >= 0 && serie.raf[i] == null) i--; } if (i < 0) continue;
    l.push({ id: "mf" + num, genre: "mf", nom: nomStation(nom), alt, lat: la, lon: lo, km: loin, quand: serie.temps[i] * 1000, vent: serie.vent[i], raf: serie.raf[i], dir: serie.dir[i], serie, douteuses: douteuses || 0, muette: (d.fin - serie.temps[i]) / 3600 });
  } return l;
}

/* --- OpenWindMap : la liste une fois par semaine, puis seulement les balises proches --- */
function rangerOwm(x) {                             // une balise telle que le site la donne. Hors de France et des massifs voisins, ou sans position : on ne la garde pas
  const la = nombreOuRien(x?.location?.latitude), lo = nombreOuRien(x?.location?.longitude), m = x?.measurements, quand = Date.parse(m?.date); if (la == null || lo == null || !(la > 42 && la < 48.6 && lo > -2 && lo < 10.5) || !Number.isFinite(quand)) return;
  const l = mesures.owm.l, avant = l[x.id], bouge = avant && kmMesures(la, lo, avant.lat, avant.lon) > .2; l[x.id] = { id: x.id, nom: String(x.meta?.name || "Balise " + x.id).slice(0, 80), lat: la, lon: lo, alt: bouge ? undefined : avant?.alt, lu: Date.now(), quand, vent: nombreOuRien(m.wind_speed_avg), raf: nombreOuRien(m.wind_speed_max), dir: nombreOuRien(m.wind_heading) };
}
const presDe = (lat, lon, km) => Object.values(mesures.owm.l).filter(b => kmMesures(lat, lon, b.lat, b.lon) <= km && !(b.alt < MESURES.ALTI));      // altitude pas encore connue : on la garde pour la demander
async function altitudesOwm(l) {                    // le site ne donne pas l'altitude : on la demande à l'IGN, une seule fois par balise. À défaut, celle écrite dans le nom (« Prarion 1865m »)
  const sans = l.filter(b => b.alt == null); if (!sans.length) return;
  try { if (navigator.onLine) await chercherAltitudes(sans, () => false); } catch { /* le nom, plus bas */ }
  for (const b of sans) { const z = altitudesConnues.get(cleAlt(b)); if (z != null) b.alt = Math.round(z); else { const n = b.nom.match(/(?:^|\D)([1-4]\d{3}) ?m\b/i); b.altNom = n ? +n[1] : null; } } garderMesures();
}
async function chargerOwm(lat, lon, km) {
  if (!navigator.onLine) { soucisMesures.owm = "pas de réseau"; return; } if (Date.now() - essaiOwm < 60000) return;      // après un échec, on laisse passer une minute
  try {
    const t = Date.now(), vieille = t - mesures.owm.quand > MESURES.LISTE, vieux = vieille ? [] : presDe(lat, lon, km).filter(b => t - b.lu > MESURES.FRAIS && t - b.quand < 30 * 86400000);
    if (vieille || vieux.length > MESURES.UN_PAR_UN) await uneFois("owm", async () => { const j = await jsonMesures(MESURES.OWM + "live/all"); if (!Array.isArray(j?.data)) throw new Error("réponse inattendue"); for (const b of Object.values(mesures.owm.l)) if (t - b.quand > 30 * 86400000) delete mesures.owm.l[b.id]; j.data.forEach(rangerOwm); mesures.owm.quand = Date.now(); });
    else await Promise.all(vieux.map(b => uneFois("owm" + b.id, async () => { try { rangerOwm((await jsonMesures(MESURES.OWM + "live/" + b.id)).data); } catch (x) { if (x.code !== 404) throw x; b.lu = Date.now(); } })));      // 404 : la balise n'existe plus
    soucisMesures.owm = ""; garderMesures();
  } catch { essaiOwm = Date.now(); soucisMesures.owm = souciReseau(); }
}
// Historique : une mesure toutes les 4 minutes, ramenée à l'heure (vent moyen, plus forte rafale, direction moyenne). On ne redemande que la suite
const serieOwm = id => uneFois("serie" + id, async () => {
  const g = mesures.series[id]; if (g && Date.now() - g.quand < MESURES.FRAIS || !navigator.onLine || Date.now() - essaiOwm < 60000) return; const debut = Math.floor(Date.now() / 3600000) - MESURES.HEURES, h = Object.fromEntries(Object.entries(g?.h || {}).filter(([k]) => +k >= debut)), depuis = Math.max(debut, ...Object.keys(h).map(Number));
  const j = await jsonMesures(MESURES.OWM + "archive/" + id + "?start=" + new Date(depuis * 3600000).toISOString() + "&stop=now"), c = Object.fromEntries((j.legend || []).map((n, i) => [n, i])), tas = {}; if (!Array.isArray(j.data) || !("time" in c)) throw new Error("réponse inattendue");
  for (const x of j.data) { const k = Math.floor(Date.parse(x[c.time]) / 3600000), v = nombreOuRien(x[c.wind_speed_avg]), r = nombreOuRien(x[c.wind_speed_max]), d = nombreOuRien(x[c.wind_heading]); if (!(k >= depuis)) continue; const q = tas[k] ||= { n: 0, s: 0, raf: null, x: 0, y: 0 }; if (v != null) { q.n++; q.s += v; if (d != null) { q.x += v * Math.sin(d * Math.PI / 180); q.y += v * Math.cos(d * Math.PI / 180); } } if (r != null) q.raf = Math.max(q.raf ?? 0, r); }
  for (const [k, q] of Object.entries(tas)) h[k] = [q.n ? Math.round(q.s / q.n * 10) / 10 : null, q.raf, Math.hypot(q.x, q.y) > .1 ? (Math.round(Math.atan2(q.x, q.y) * 180 / Math.PI) + 360) % 360 : null]; mesures.series[id] = { quand: Date.now(), h }; garderMesures();
}).catch(() => {});      // sans historique, la mesure du moment reste montrée
function deplierOwm(id) { const h = mesures.series[id]?.h, k = Object.keys(h || {}).map(Number); if (!k.length) return null; const a = Math.min(...k), b = Math.max(...k), r = { temps: [], vent: [], raf: [], dir: [] }; for (let i = a; i <= b; i++) { const v = h[i] || [null, null, null]; r.temps.push((i + 1) * 3600); r.vent.push(v[0]); r.raf.push(v[1]); r.dir.push(v[2]); } return r; }      // l'heure écrite est la fin de l'heure mesurée, comme chez Météo-France et dans le modèle

/* --- Ce qui mérite un coup d'œil : dit, jamais corrigé --- */
function verifierBalise(b, lat, lon) {
  const s = b.serie, dit = []; b.ancienne = Date.now() - b.quand > SOURCES_BALISES[b.genre].ancien;
  if (b.genre === "mf" && b.muette > 3) dit.push("plus de mesure depuis, alors que les autres stations continuent");
  if (s) {
    let i = s.temps.length - 1, n = 0; while (i >= 0 && s.vent[i] == null) i--; const fin = i; while (i >= 0 && s.vent[i] != null && s.vent[i] <= MESURES.CALME && !(s.raf[i] > 2 * MESURES.CALME)) { n++; i--; }
    if (n >= MESURES.HEURES_CALMES) {               // le modèle au même endroit, sinon au point demandé, à l'altitude la plus proche de la balise ; seulement s'il est déjà chargé
      let m = null; if (typeof lireOu === "function") { const alt = ALTITUDES_OU.reduce((p, q) => Math.abs(q - b.alt) < Math.abs(p - b.alt) ? q : p); try { const r = lireOu(b.lat, b.lon, alt) || lireOu(lat, lon, alt), v = r ? r.temps.map((t, k) => t > s.temps[fin] - n * 3600 && t <= s.temps[fin] ? r.vent[k] : null).filter(x => x != null) : []; if (v.length >= n / 2) m = v.reduce((p, q) => p + q, 0) / v.length; } catch { /* pas de modèle */ } }
      if (m != null ? m >= MESURES.MODELE_SOUFFLE : n >= MESURES.CALME_SEUL) dit.push("vent à 0 depuis " + n + " h" + (m != null ? ", alors que le modèle donne " + Math.round(m) + " km/h en moyenne" : ""));
    }
  }
  if (b.douteuses) dit.push("Météo-France juge douteuses " + b.douteuses + " mesure" + (b.douteuses > 1 ? "s" : "") + " sur 72 h");
  b.aVerifier = dit.length ? "À vérifier : " + dit.join(" ; ") : null; return b;
}

/* --- Ce que les autres fichiers appellent ---
   await balisesProches(lat, lon, km) : la plus proche d'abord. Chaque balise : { nom, alt, lat, lon, km, source, lien, quand (ms), vent, raf (km/h), dir (degrés, d'où il vient), serie ou null { temps[] (s), vent[], raf[], dir[] }, ancienne, aVerifier (texte ou null) }
   etatBalises() : ce qui n'a pas répondu, en clair, ou "" */
async function balisesProches(lat, lon, km = 15) {
  await lireMesures(); await Promise.all([chargerMf(), chargerOwm(lat, lon, km)]);
  await altitudesOwm(presDe(lat, lon, km)); const t = Date.now(), l = presDe(lat, lon, km).filter(b => (b.alt ?? b.altNom) >= MESURES.ALTI && t - b.quand < MESURES.PERIME && b.vent != null).map(b => ({ id: b.id, genre: "owm", nom: b.nom, alt: b.alt ?? b.altNom, lat: b.lat, lon: b.lon, km: kmMesures(lat, lon, b.lat, b.lon), quand: b.quand, vent: b.vent, raf: b.raf, dir: b.vent ? b.dir : null })).sort((a, b) => a.km - b.km);
  if (km <= MESURES.KM_SERIE) await Promise.all(l.slice(0, MESURES.SERIES).map(b => serieOwm(b.id))); for (const b of l) b.serie = deplierOwm(b.id);
  return [...l, ...balisesMf(lat, lon, km).filter(b => t - b.quand < MESURES.PERIME)].map(b => verifierBalise(Object.assign(b, { source: SOURCES_BALISES[b.genre].nom, lien: SOURCES_BALISES[b.genre].lien }), lat, lon)).sort((a, b) => a.km - b.km);
}
const etatBalises = () => [["mf", "Météo-France"], ["owm", "OpenWindMap"]].filter(([k]) => soucisMesures[k]).map(([k, n]) => n + " : " + soucisMesures[k]).join(" ; ");
// Le bloc « Mesuré » d'une fiche, prêt à poser : fiche.append(blocBalises(lat, lon, 15)). Il se remplit tout seul
const secteurMesure = d => ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(d / 45) % 8];
function blocBalises(lat, lon, km = 15, combien = 5) {
  const bloc = el("section", null, "blocMesure"), dire3 = el("p", "Recherche des balises…", "note"); bloc.append(el("h3", "Mesuré"), dire3);
  const vite = v => Math.round(v), ligne = b => {
    const d = el("div", null, "ligneMesure"), haut = el("div"), vent = el("div", null, "ventMesureur"); haut.append(el("b", b.nom), el("small", Math.round(b.alt).toLocaleString("fr-FR") + " m, à " + Math.max(1, Math.round(b.km)) + " km"));
    if (b.dir != null) { const f = el("i", "↓"); f.style.transform = "rotate(" + b.dir + "deg)"; f.setAttribute("aria-hidden", "true"); vent.append(f); } vent.append(el("span", (b.dir != null ? secteurMesure(b.dir) + " " : "") + (b.vent == null ? "vent moyen : pas de donnée" : vite(b.vent) + " km/h") + (b.raf == null ? "" : ", rafales " + vite(b.raf))));
    d.append(haut, vent, el("small", heureReleve(b.quand) + (b.ancienne ? ", donnée ancienne" : "") + ". " + b.source, b.ancienne ? "vieilleMesure" : ""));
    if (b.serie) { let k = -1; b.serie.raf.forEach((v, i) => { if (v != null && b.serie.temps[i] * 1000 > Date.now() - MESURES.HEURES * 3600000 && (k < 0 || v > b.serie.raf[k])) k = i; }); if (k >= 0 && b.serie.raf[k] > 0) d.append(el("small", "Plus forte rafale sur 3 jours : " + vite(b.serie.raf[k]) + " km/h, " + heureReleve(b.serie.temps[k] * 1000))); }
    if (b.aVerifier) d.append(el("small", b.aVerifier, "mesureAVerifier")); return d;
  };
  balisesProches(lat, lon, km).then(l => {
    const souci = etatBalises(); dire3.textContent = (l.length ? "" : "Aucune balise au-dessus de 1 000 m à moins de " + km + " km. ") + (souci ? souci + (l.length ? ". Dernières mesures gardées." : ".") : ""); dire3.hidden = !dire3.textContent; bloc.append(...l.slice(0, combien).map(ligne));
    const m = el("p", "Mesures : ", "note"), lien = (t, u) => { const a = el("a", t); a.href = u; a.target = "_blank"; a.rel = "noopener"; return a; }; m.append(lien("Météo-France", SOURCES_BALISES.mf.lien), " (environ un jour de retard, Licence Ouverte 2.0) et ", lien("contributeurs du réseau OpenWindMap", SOURCES_BALISES.owm.lien), "."); bloc.append(m);
  }).catch(() => { dire3.hidden = false; dire3.textContent = "Balises : pas de donnée."; }); return bloc;
}
