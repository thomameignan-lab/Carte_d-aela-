// Relevé des domaines de ski de fond et des stations de ski alpin, lancé par GitHub en journée (.github/workflows/ski_de_fond.yml).
// Il se sert des mêmes fonctions de lecture que l'appli (dossier source) et garde le dernier bon relevé dans fond.json : les domaines de fond un par un, et les stations sous le nom « alpin ».
process.env.TZ = "Europe/Paris";      // GitHub est à l'heure de Londres : sans cette ligne, l'heure d'un bulletin serait décalée d'une ou deux heures
const fs = require("fs"), path = require("path"), { JSDOM } = require(process.env.JSDOM || "jsdom");
const SITE = path.join(__dirname, ".."), DOSSIER = path.join(__dirname, "source"), page = fs.readdirSync(DOSSIER).filter(f => /^\d+-.*\.(js|css|html)$/.test(f)).sort().map(f => fs.readFileSync(path.join(DOSSIER, f), "utf8")).join(""), entre = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw new Error("Repère introuvable dans le dossier source : " + a); return page.slice(i, j); };
const w = new JSDOM("").window, lu = new Function("DOMParser", "NodeFilter", 'const SITE_FOND = "https://explore.nordicfrance.fr/fr/domaines-nordiques/";\n' + entre("function textePage(html)", "// FIN DE LA LECTURE") + "\n" + entre("const BULLETIN = ", "// FIN DE LA LECTURE DES STATIONS") + "\nreturn { lireDomaineFond, bonReleve, enJournee, STATIONS_ALPIN };")(w.DOMParser, w.NodeFilter);
const ids = [...entre("const DOMAINES_FOND = [", "].map(").matchAll(/^\s*\["([a-z0-9-]+)",/gm)].map(m => m[1]), stations = lu.STATIONS_ALPIN.filter(s => s.lire), f = path.join(SITE, "fond.json"), releves = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {}, pause = +(process.env.PAUSE ?? 2000);
const alpin = releves.alpin || {}, DUREE_MAX = +(process.env.DUREE_MAX ?? 225000), fin = Date.now() + DUREE_MAX;      // au bout de 3 min 45 on s'arrête et on garde ce qui est lu
const balises = releves.balises || {};      // le vent mesuré : à part, ce n'est pas un domaine
delete releves.alpin; delete releves.balises;

// Chaque adresse est lue une seule fois par passage, et on attend entre deux demandes au même site (10 secondes à Gresse, qui le demande dans son robots.txt)
const pages = new Map(), files = new Map(), dormir = ms => new Promise(r => setTimeout(r, ms));
function chercher(u) {
  if (pages.has(u)) return pages.get(u);
  const site = new URL(u).host, avant = files.get(site), lente = /gresse-en-vercors/.test(site) ? pause * 5 : pause, p = (async () => {
    if (avant) { await avant.catch(() => {}); await dormir(lente); } if (Date.now() > fin) throw new Error("plus le temps, ce sera au prochain passage");
    const r = await fetch(u, { headers: { "User-Agent": "CarteAela/1.0 (+https://github.com/thomameignan-lab/Carte_d-aela-)" }, signal: AbortSignal.timeout(20000) }); return r.ok ? r.text() : null;
  })();
  p.catch(() => {}); pages.set(u, p); files.set(site, p); return p;
}
// Une série, l'un après l'autre. Ceux dont le relevé est le plus ancien passent d'abord : si le temps manque, ce ne sont pas toujours les mêmes qui attendent
async function relever(liste, ou, lire, bon) {
  let bons = 0; const quandDe = id => ou[id]?.quand || 0;
  for (const id of [...liste].sort((a, b) => quandDe(a) - quandDe(b))) {
    if (Date.now() > fin) { console.log("Temps écoulé, le reste au prochain passage."); break; }
    try { const e = await lire(id), quand = Date.now(); if (e && (bon(e, quand) || process.env.FORCER)) { ou[id] = { quand, e }; bons++; } else console.log(id, e ? "pas renseigné" : "pas de réponse, ou page changée"); } catch (x) { console.log(id, x.message); }
  }
  for (const id in ou) if (Date.now() - ou[id].quand > 7 * 86400000) delete ou[id];
  return bons;
}
/* ---- BALISES DE MÉTÉO-FRANCE : le vent mesuré en montagne, sur 72 h, rangé dans fond.json sous le nom « balises » ----
   Données climatologiques de base horaires, Licence Ouverte 2.0 (data.gouv.fr). Un gros fichier par département, refait par Météo-France chaque matin : on ne le prend donc qu'une fois par jour.
   Ce relevé passe APRÈS l'enregistrement des pistes : s'il échoue ou traîne, les pistes sont déjà gardées. */
const HOR = process.env.HOR || "https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/HOR/", DEPS_BALISES = (process.env.DEPS || "38,73,74,05,04,06,26").split(",");      // Alpes. Pour les Pyrénées, ajouter 64,65,31,09,66 : fond.json grossit d'autant
const ALTI_MINI = 1000, HEURES_BALISES = 72, POIDS_MAXI = +(process.env.POIDS_MAXI ?? 58000), DUREE_BALISES = +(process.env.DUREE_BALISES ?? 150000);      // mètres, heures, octets, millisecondes
const jourDe = t => new Date(t).toISOString().slice(0, 10), heureMF = s => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10)) / 1000;      // 2026123106 : le 31 décembre à 6 h, heure universelle
// Deux signes par nombre (base 36), « -- » s'il manque. Le vent reste en dixièmes de m/s, comme à la source : rien n'est arrondi
const deuxSignes = n => Number.isFinite(n) && n >= 0 && n < 1296 ? Math.round(n).toString(36).padStart(2, "0") : "--";
// Lit le fichier au fil de l'eau (plusieurs centaines de Mo une fois déplié, jamais gardés en mémoire) et ne retient que les lignes récentes des stations d'altitude
async function lireDepartement(morceaux, depuis) {
  let reste = "", col = null, large = 0; const postes = new Map();
  const ligne = l => {
    if (!col) { const t = l.replace(/^\uFEFF|^\u00EF\u00BB\u00BF/, "").trim().split(";"); col = Object.fromEntries(t.map((n, i) => [n, i])); for (const n of ["NUM_POSTE", "NOM_USUEL", "LAT", "LON", "ALTI", "AAAAMMJJHH", "FF", "DD", "FXI"]) if (!(n in col)) throw new Error("colonne " + n + " absente, le fichier a changé"); large = Math.max(col.ALTI, col.AAAAMMJJHH) + 1; return; }
    const debut = l.split(";", large); if (!(debut[col.AAAAMMJJHH] >= depuis) || !(+debut[col.ALTI] >= ALTI_MINI)) return;
    const c = l.trimEnd().split(";"), lu = n => c[col[n]]?.trim() ? +c[col[n]] : NaN, ff = lu("FF"), dd = lu("DD"), fx = lu("FXI"), num = c[col.NUM_POSTE].trim(); if (isNaN(ff) && isNaN(fx)) return;
    if (!postes.has(num)) postes.set(num, { num, nom: c[col.NOM_USUEL].trim(), lat: lu("LAT"), lon: lu("LON"), alt: lu("ALTI"), h: new Map() });
    postes.get(num).h.set(heureMF(c[col.AAAAMMJJHH]), { t: deuxSignes(ff * 10) + deuxSignes(fx * 10) + deuxSignes(dd <= 360 ? dd : NaN), douteux: lu("QFF") === 2 || lu("QFXI") === 2 });      // code qualité 2 : Météo-France doute de la mesure
  };
  for await (const m of morceaux) { const l = (reste + m.toString("latin1")).split("\n"); reste = l.pop(); if (reste.length > 100000) throw new Error("ce n'est pas le fichier attendu"); l.forEach(ligne); }
  if (reste.trim()) ligne(reste); if (!col) throw new Error("fichier vide");
  const fin = [...postes.values()].reduce((a, p) => Math.max(a, ...p.h.keys()), 0); if (!fin) throw new Error("aucune mesure récente");
  return { fin, stations: [...postes.values()].map(p => { let serie = "", vues = 0, douteuses = 0; for (let k = HEURES_BALISES - 1; k >= 0; k--) { const x = p.h.get(fin - k * 3600); serie += x?.t || "------"; if (x) { vues++; if (x.douteux) douteuses++; } } return vues && [p.num, p.nom, p.lat, p.lon, p.alt, serie, douteuses]; }).filter(Boolean) };
}
async function demanderDepartement(dep, avant, butoir) {
  const an = new Date().getUTCFullYear(), { pipeline } = require("stream/promises"), { Readable } = require("stream"), signal = AbortSignal.timeout(Math.max(1000, butoir - Date.now()));
  for (const annees of [an - 1 + "-" + an, an - 2 + "-" + (an - 1)]) {      // le nom du fichier change au 1er janvier : tant que le nouveau n'existe pas, on prend l'ancien
    const r = await fetch(HOR + "H_" + dep + "_latest-" + annees + ".csv.gz", { headers: { "User-Agent": "CarteAela/1.0 (+https://github.com/thomameignan-lab/Carte_d-aela-)", ...(avant?.annees === annees && avant.fichier ? { "If-Modified-Since": avant.fichier } : {}) }, signal });
    if (r.status === 304) return null; if (r.status === 404 || r.status === 403) { await r.body?.cancel(); continue; } if (!r.ok) throw new Error("réponse " + r.status);
    const lecteur = r.body.getReader(), un = await lecteur.read(), suite = async function* () { for (let x = un; !x.done; x = await lecteur.read()) yield Buffer.from(x.value); };
    let lu; const lire = async m => { lu = await lireDepartement(m, jourDe(Date.now() - 6 * 86400000).replaceAll("-", "") + "00"); }, plie = un.value?.[0] === 0x1f && un.value[1] === 0x8b;      // déjà déplié en route par certains serveurs
    await (plie ? pipeline(Readable.from(suite()), require("zlib").createGunzip(), lire, { signal }) : pipeline(Readable.from(suite()), lire, { signal }));
    return { quand: Date.now(), annees, fichier: r.headers.get("last-modified") || "", ...lu };
  }
  throw new Error("fichier introuvable");
}
async function releverBalises(b) {      // rend vrai s'il y a du nouveau à enregistrer
  const butoir = Date.now() + DUREE_BALISES, auj = jourDe(Date.now()), dep = b.dep ||= {}; let neuf = false;
  for (const d in dep) if (!DEPS_BALISES.includes(d) || Date.now() / 1000 - dep[d].fin > 7 * 86400) { delete dep[d]; neuf = true; }
  const aFaire = DEPS_BALISES.filter(d => { const x = dep[d]; return process.env.FORCER || !x || jourDe(x.fichier ? new Date(x.fichier) : x.quand) !== auj; }).sort((p, q) => (dep[p]?.quand || 0) - (dep[q]?.quand || 0));      // déjà le fichier du jour : on ne redemande rien
  for (const d of aFaire) {
    if (Date.now() > butoir - 5000) { console.log("Balises : temps écoulé, la suite au prochain passage."); break; }
    try { const x = await demanderDepartement(d, dep[d], butoir); if (x) { dep[d] = x; neuf = true; console.log("Balises", d, ":", x.stations.length, "stations, dernière mesure", new Date(x.fin * 1000).toISOString()); } else console.log("Balises", d, ": fichier du jour pas encore paru"); } catch (e) { console.log("Balises", d, ":", e.message); }
  }
  if (!neuf) return false;
  b.source = "Météo-France, Données climatologiques de base horaires, Licence Ouverte 2.0"; b.lien = "https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires"; b.format = "stations : numéro, nom, latitude, longitude, altitude, série, heures douteuses. Série : 72 heures jusqu'à « fin » (secondes, heure universelle), 6 signes par heure en base 36 : vent moyen et rafale en dixièmes de m/s, direction en degrés"; b.quand = Math.max(0, ...Object.values(dep).map(x => x.quand));
  const poids = () => Buffer.byteLength(JSON.stringify(b)); while (poids() > POIDS_MAXI) {      // trop lourd pour les téléphones : on retire les stations les plus basses
    let bas = null; for (const x of Object.values(dep)) x.stations.forEach((s, i) => { if (!bas || s[4] < bas.x.stations[bas.i][4]) bas = { x, i }; }); if (!bas) break; bas.x.stations.splice(bas.i, 1);
  }
  console.log("Balises :", Object.values(dep).reduce((n, x) => n + x.stations.length, 0), "stations,", Math.round(poids() / 1000), "Ko"); return true;
}
(async () => {
  const enregistrer = () => { fs.writeFileSync(f + ".neuf", JSON.stringify({ ...releves, alpin, ...(balises.dep ? { balises } : {}) })); fs.renameSync(f + ".neuf", f); };      // écrit à côté, puis mis en place d'un coup : fond.json n'est jamais à moitié écrit
  if (process.argv[2] === "balises") {      // le second programme, lancé plus bas : seulement le vent mesuré
    setTimeout(() => { console.log("Balises : trop long, abandon."); process.exit(0); }, DUREE_BALISES + 15000);
    if (await releverBalises(balises)) enregistrer(); process.exit(0);
  }
  if (!lu.enJournee(Date.now()) && !process.env.FORCER) return console.log("Hors journée : les domaines sont fermés, on garde le dernier relevé.");
  const station = id => stations.find(s => s.id === id);
  const [fond, ski] = await Promise.all([      // les deux séries avancent ensemble : elles ne vont pas sur les mêmes sites
    relever(ids, releves, id => lu.lireDomaineFond(id, chercher), lu.bonReleve),
    relever(stations.map(s => s.id), alpin, async id => { const h = await chercher(station(id).url); return h && station(id).lire(h); }, (e, t) => lu.enJournee(t)),
  ]);
  enregistrer(); console.log(fond + " domaines relevés sur " + ids.length + ", " + ski + " stations sur " + stations.length);
  // Les pistes sont gardées. Le vent mesuré vient après, dans un programme à part : même s'il plante, manque de mémoire ou reste bloqué, celui-ci finit sans erreur et GitHub enregistre les pistes
  try { const r = require("child_process").spawnSync(process.execPath, [...process.execArgv, __filename, "balises"], { stdio: "inherit", timeout: DUREE_BALISES + 30000, killSignal: "SIGKILL" }); if (r.status !== 0) console.log("Balises : arrêtées,", r.error?.message || r.signal || "code " + r.status); } catch (x) { console.log("Balises :", x.message); }
  process.exit(0);
})();
