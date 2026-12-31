/* ======================================================================
   17b. SKI DE FOND : l'état de chaque domaine vient de sa page publique chez Nordic France, lue telle quelle ; les pistes viennent d'OpenStreetMap.
   Pour ajouter un domaine : son adresse (la fin du lien explore.nordicfrance.fr/fr/domaines-nordiques/...), son nom, sa latitude, sa longitude.
   ====================================================================== */
const DOMAINES_FOND = [
  ["autrans-meaudre-en-vercors", "Autrans-Méaudre", 45.178, 5.548],
  ["haut-vercors-villard-de-lans", "Haut Vercors, Bois Barbu", 45.062, 5.515],
  ["haut-vercors-correncon-en-vercors", "Haut Vercors, Corrençon", 45.012, 5.525],
  ["lans-en-vercors", "Lans-en-Vercors", 45.128, 5.588],
  ["les-coulmes", "Les Coulmes", 45.128, 5.447],
  ["gresse-en-vercors", "Gresse-en-Vercors", 44.902, 5.567],
  ["chichilianne", "Chichilianne", 44.812, 5.574],
  ["domaine-chamechaude-col-de-porte-sarcenas", "Col de Porte", 45.290, 5.767],
  ["domaine-chamechaude-le-sappey-en-chartreuse", "Le Sappey-en-Chartreuse", 45.262, 5.777],
  ["domaine-chamechaude-saint-hugues", "Saint-Hugues-de-Chartreuse", 45.318, 5.803],
  ["la-ruchere-saint-christophe-sur-guiers", "La Ruchère", 45.408, 5.786],
  ["le-desert-d-entremont", "Le Désert d'Entremont", 45.437, 5.845],
  ["col-de-marcieu", "Col de Marcieu", 45.352, 5.905],
  ["chamrousse", "Chamrousse, plateau de l'Arselle", 45.0988, 5.8758],
  ["le-barioz", "Le Barioz", 45.298, 6.023],
  ["beldina-les-sept-laux-prapouel", "Beldina, Les Sept Laux", 45.257, 5.994],
  ["allemont", "Allemont", 45.131, 6.040],
  ["alpe-du-grand-serre", "Alpe du Grand Serre", 45.020, 5.862],
  ["col-d-ornon", "Col d'Ornon", 45.006, 5.973],
  ["les-signaraux-la-motte-d-aveillan", "Les Signaraux", 44.945, 5.710],
  ["savoie-grand-revard", "Savoie Grand Revard", 45.643, 5.982],
  ["aussois-val-cenis-sardieres", "Aussois, Val Cenis Sardières", 45.250, 6.765],
  ["domaine-nordique-du-val-d-ambin-val-cenis-bramans", "Val d'Ambin, Bramans", 45.225, 6.777],
  ["bessans", "Bessans", 45.321, 6.993],
  ["les-saisies", "Les Saisies", 45.760, 6.530],
  ["areches-beaufort-domaine-nordique-de-marcot", "Arêches-Beaufort, Marcôt", 45.680, 6.566],
  ["naves", "Naves", 45.545, 6.522],
  ["champagny-en-vanoise", "Champagny-en-Vanoise", 45.467, 6.738],
  ["pralognan-la-vanoise", "Pralognan-la-Vanoise", 45.382, 6.722],
  ["peisey-vallandry", "Peisey-Vallandry", 45.540, 6.780],
  ["valloire", "Valloire", 45.165, 6.428],
  ["plateau-des-glieres", "Plateau des Glières", 45.963, 6.333],
  ["le-semnoz", "Le Semnoz", 45.800, 6.100],
  ["le-grand-bornand", "Le Grand-Bornand", 45.943, 6.465],
  ["les-confins-la-clusaz", "Les Confins, La Clusaz", 45.915, 6.475],
  ["beauregard", "Beauregard", 45.885, 6.400],
  ["megeve", "Megève", 45.857, 6.618],
  ["les-contamines-montjoie", "Les Contamines-Montjoie", 45.806, 6.726],
  ["vallee-de-chamonix-mont-blanc-argentiere-chamonix-vallorcine", "Vallée de Chamonix", 45.935, 6.885],
  ["haut-giffre-joux-plane-fer-a-cheval-vallee-morillon-samoens-sixt", "Haut-Giffre", 46.070, 6.760],
  ["praz-de-lys-sommand", "Praz de Lys Sommand", 46.145, 6.570],
  ["les-brasses-plaine-joux-ski-nordique", "Les Brasses, Plaine Joux", 46.187, 6.460],
  ["les-moises", "Les Moises", 46.262, 6.460],
  ["domaine-nordique-d-avoriaz", "Avoriaz", 46.190, 6.770],
  ["la-chapelle-d-abondance", "La Chapelle-d'Abondance", 46.295, 6.790],
  ["agy", "Agy", 46.085, 6.625],
  ["nevache", "Névache, vallée de la Clarée", 45.018, 6.607],
  ["val-des-pres", "Val-des-Prés", 44.950, 6.680],
  ["serre-chevalier", "Serre Chevalier", 44.945, 6.560],
  ["villar-d-arene", "Villar-d'Arêne", 45.043, 6.338],
  ["cervieres-col-d-izoard", "Cervières, col d'Izoard", 44.870, 6.720],
  ["villar-saint-pancrace", "Villar-Saint-Pancrace", 44.873, 6.627],
  ["vallouise", "Vallouise", 44.846, 6.490],
  ["puy-saint-vincent", "Puy-Saint-Vincent", 44.830, 6.480],
  ["reallon", "Réallon", 44.595, 6.365],
  ["ancelle", "Ancelle", 44.624, 6.205],
  ["gap-bayard", "Gap-Bayard", 44.613, 6.082],
  ["devoluy", "Le Dévoluy", 44.680, 5.930],
  ["crevoux", "Crévoux", 44.547, 6.615],
  ["col-de-rousset", "Col de Rousset", 44.840, 5.405],
  ["font-durle", "Font d'Urle", 44.900, 5.320],
  ["plateau-de-retord", "Plateau de Retord", 46.050, 5.700],
  ["domaine-nordique-de-sur-lyand-grand-colombier", "Sur-Lyand, Grand Colombier", 45.920, 5.775],
  ["plateau-d-hauteville", "Plateau d'Hauteville", 45.970, 5.600],
  ["monts-jura-domaine-nordique-de-la-vattay-la-valserine", "Monts Jura, La Vattay", 46.390, 6.010],
  ["station-des-rousses", "Les Rousses", 46.485, 6.060],
  ["domaine-nordique-des-hautes-combes", "Hautes Combes", 46.300, 5.900],
].map(([id, nom, lat, lon]) => ({ id, nom, pos: L.latLng(lat, lon) }));
const SITE_FOND = "https://explore.nordicfrance.fr/fr/domaines-nordiques/", DUREE_FOND = 30 * 60000, PROCHES_FOND = 12, ZOOM_PISTES_FOND = 12, MAILLE_FOND = .1;
const enFond = () => reglages.genreSorties === "fond", groupeFond = L.layerGroup(), pistesFond = L.layerGroup(), etatsFond = new Map(), carresFond = new Map(); let numeroFond = 0, minuterieFond;
if (reglages.fond === undefined) reglages.fond = false;               // éteint tant qu'on n'a pas choisi « Ski de fond »
const rFond = ligneCouche("fond", "Ski de fond : domaines et pistes", oui => { if (oui) { groupeFond.addTo(carte); pistesFond.addTo(carte); chargerFond(); } else { groupeFond.remove(); pistesFond.remove(); } });
function textePage(html) {                                          // texte de la page, un espace entre chaque morceau
  const d = new DOMParser().parseFromString(html, "text/html"), l = []; d.querySelectorAll("script,style,noscript,template,svg").forEach(x => x.remove()); const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) l.push(w.currentNode.data); return l.join(" ").replace(/\s+/g, " ");
}
function lireFond(html, maintenant = new Date()) {
  const titre = new DOMParser().parseFromString(html, "text/html").querySelector("h1")?.textContent.replace(/\s+/g, " ").trim(), tout = textePage(html), i = titre ? tout.lastIndexOf(titre, tout.indexOf("Pistes nordiques") > 0 ? tout.indexOf("Pistes nordiques") : tout.length) : 0, t = tout.slice(Math.max(0, i) + (titre || "").length), nombre = x => parseFloat(x.replace(",", ".")), jour = x => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(x || ""); return m ? new Date(+m[3], m[2] - 1, +m[1]).getTime() : null; };
  const fin = ["Itinéraires", "Mis à jour", "Neige", "Pistes et ouvertures", "À propos"], coupe = (de, bornes) => { const a = t.indexOf(de); if (a < 0) return ""; const q = t.slice(a + de.length), k = Math.min(...bornes.map(b => q.indexOf(b)).filter(x => x >= 0), 400); return q.slice(0, k); };
  const p = coupe("Pistes nordiques", fin), compte = /(\d+)\s*\/\s*(\d+)(?!\/)(?!\d)/.exec(p.replace(/\d{1,2}\/\d{1,2}\/\d{4}/g, "")), km = /([\d.,]+) ?km ([\d.,]+) ?km ([\d.,]+) ?km/.exec(p), dam = /Dernier damage ?:? ?(\d{1,2}\/\d{1,2}\/\d{4}|avant-hier|hier|aujourd['’]hui|cette nuit|ce matin|cet après-midi|ce soir)(?: (?:dans |en |au |à |le |la |l['’])*(matinée|matin|après-midi|nuit|soirée|soir|midi|journée))?/i.exec(t), tete = t.slice(0, 160), statut = /(Partiellement ouvert|Ouvert|Fermé)(?![a-zà-ÿ])/i.exec(tete);
  if (!compte && !km && !dam) return null;                            // la page a changé de forme : on préfère ne rien afficher
  // L'heure « Mis à jour » de cette page est celle du site, la même pour tous les domaines : elle ne dit rien de la station, on l'ignore.
  const horaires = /^.{0,80}?(?:Ouvert jusqu'à|Ouvre de|Ouvre à|Ouvert de)[^A-Za-zÀ-ÿ]*(?:\d{1,2}[h:]\d{2})(?: à \d{1,2}[h:]\d{2})?/i.exec(t), avant = t.slice(horaires ? horaires[0].length : statut ? statut.index + statut[0].length : 0, Math.max(0, t.indexOf("Pistes ouvertes"))).replace(/^(?:\s*(?:Partiellement ouvert|Ouvert|Fermé)(?![a-zà-ÿ]))+/i, "").trim(), neige = /Hauteur totale de neige (\d+) ?cm/i.exec(t), qualite = /Qualité de la neige ([A-ZÀ-Ý][^\d]{2,25}?)(?= (?:Neige|Piste|Dernière|Pistes|Hauteur|Risque|À propos|Itinéraires)\b|$)/.exec(t), chute = /Dernière chute ?:? ?(\d{1,2}\/\d{1,2}\/\d{4})(?: ?- ?(\d+) ?cm)?/i.exec(t);
  return { statut: statut?.[1], nuit: /^ferm/i.test(statut?.[1] || "") && /Ouvre (?:demain|aujourd|à|de|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/i.test(t.slice(0, 200)), ouvertes: compte ? +compte[1] : null, pistes: compte ? +compte[2] : null, km: km ? nombre(km[2]) : null, kmTotal: km ? nombre(km[3]) : null, damage: dam ? jour(dam[1]) ?? new Date(maintenant).setHours(0, 0, 0, 0) - (/avant-hier/i.test(dam[1]) ? 2 : /hier/i.test(dam[1]) ? 1 : 0) * 86400000 : null, moment: (dam?.[2] || /^(?:cette|ce|cet) (.+)/i.exec(dam?.[1] || "")?.[1])?.toLowerCase(), message: avant.length > 5 && avant.length < 700 ? avant : "", neige: neige ? +neige[1] : null, qualite: qualite?.[1].trim(), chute: chute ? jour(chute[1]) : null, chuteCm: chute?.[2] ? +chute[2] : null };
}
const joursDepuis = t => { const a = new Date(), b = new Date(t); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); return Math.round((a - b) / 86400000); }, ilYA = t => { const n = joursDepuis(t); return n <= 0 ? "aujourd'hui" : n === 1 ? "hier" : "il y a " + n + " jours"; }, jourCourt = t => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const JOURS_VIEUX_FOND = 2;                                         // au-delà, l'étiquette passe en gris
const douteuxFond = e => !!e.soir || e.ouvertes === 0 && !e.propre && (/^(ouvert|partiel)/i.test(e.statut || "") || !!e.nuit || !!e.damage && joursDepuis(e.damage) <= JOURS_VIEUX_FOND), fermeFond = e => /^ferm/i.test(e.statut || "") && !e.nuit && !e.ouvertes && !douteuxFond(e);
const ouvertSansDetail = e => !e.soir && !e.nuit && !(e.ouvertes > 0) && /^(ouvert|partiel)/i.test(e.statut || "");       // le domaine s'annonce ouvert sans remplir ses pistes (Chamrousse)
// 0 piste alors que le domaine est ouvert, seulement fermé pour la nuit, ou damé il y a peu : ce 0 n'est pas fiable, on affiche « ? »
const dateFond = e => e.maj || e.damage || e.chute || null, vieuxFond = e => !(e.direct && !e.maj) && !fermeFond(e) && (!dateFond(e) || joursDepuis(dateFond(e)) > JOURS_VIEUX_FOND);      // date de la station : son bulletin, sinon son damage, sinon sa dernière chute
// Autrans ne remplit pas ses pistes sur le nouveau site de Nordic France, mais tient à jour sa page sur l'ancien, piste par piste
const SECOURS_FOND = { "autrans-meaudre-en-vercors": "https://www.nordicfrance.fr/nordicfrance_station/domaine-nordique-autrans-meaudre-en-vercors" };
function lireAncienFond(html, maintenant = new Date()) {
  const t = textePage(html), l = [...t.matchAll(/(\d+(?:[.,]\d+)?) ?km - Ski de fond (Partiellement ouverte?|Ouverte?|Fermée?)/gi)], km = /(\d+(?:[.,]\d+)?) ?\/ ?(\d+(?:[.,]\d+)?) ?km/.exec(t), m = /Mise à jour ?:? ?(\d{1,2})\/(\d{1,2})(?: à (\d{1,2}) ?[h:] ?(\d{2})?)?/i.exec(t); if (!l.length || !km || !m) return null;
  const d = new Date(maintenant.getFullYear(), m[2] - 1, +m[1], +(m[3] || 0), +(m[4] || 0)); if (d - maintenant > 86400000) d.setFullYear(d.getFullYear() - 1); const n = x => parseFloat(x.replace(",", ".")), neige = /Hauteur de neige ?:? ?([\d/ -]+) ?cm/i.exec(t), q = /Qualité ?:? ?([A-ZÀ-Ý][a-zà-ÿ]+)/.exec(t);
  return { ouvertes: l.filter(x => !/^ferm/i.test(x[2])).length, pistes: l.length, km: n(km[1]), kmTotal: n(km[2]), maj: d.getTime(), neige: neige ? neige[1].trim() : null, qualite: q?.[1] };
}
const damageFond = e => e.damage ? "Damage " + ilYA(e.damage) + (e.moment ? ", " + e.moment : "") + " (" + jourCourt(e.damage) + ")" : "Damage : non indiqué";
const kmFond = x => String(x).replace(".", ",") + " km", palierFond = p => ["#b02020", "#ba4a0a", "#946800", "#587410", "#187a3a"][Math.max(0, Math.min(4, Math.floor(p * 5 + 1e-9)))];      // 5 paliers de 20 %, du rouge au vert
const couleurFond = e => e && ouvertSansDetail(e) ? "#1b5e8c" : !e || douteuxFond(e) || vieuxFond(e) ? "#6b7785" : e.ouvertes != null && e.pistes ? palierFond(e.ouvertes / e.pistes) : fermeFond(e) ? palierFond(0) : "#6b7785";
const compteFond = e => e && ouvertSansDetail(e) ? e.statut : !e || douteuxFond(e) ? "?" : e.ouvertes != null ? e.ouvertes + "/" + e.pistes : e.statut || "?";
// Domaines qui tiennent leur propre page, piste par piste, encore remplie le soir. Pour en ajouter un : son identifiant, l'adresse, et la fonction qui la lit.
const PROPRE_FOND = {
  "le-barioz": { url: "https://www.espacenordiquedubarioz.fr/enneigement", lire: h => lireCroixFond(h) },                                     // une croix sous « ouvert » ou sous « fermé »
  "les-saisies": { url: "https://bulletinv3.lumiplan.pro/bulletin.php?station=les-saisies&lang=fr&isSoir=false;isMarge=false", lire: h => lireLumiplanFond(h) },      // bulletin de la station
  "praz-de-lys-sommand": { url: "https://bulletinv3.lumiplan.pro/bulletin.php?station=praz-lys-sommand&lang=fr&isSoir=false", lire: h => lireLumiplanFond(h) },
  "gresse-en-vercors": { url: "https://gresse-en-vercors.fr/ouverture-des-pistes-de-ski-nordique/", lire: h => lireGresseFond(h) }      // tableau de la commune, dans 325-etat-stations.js
};
function lireLumiplanFond(html) {                                    // après l'icône d'une piste de fond vient son icône d'état : ouverte, fermée, ou ouverture prévue (le soir pour le lendemain)
  const n = { opened: 0, closed: 0, scheduled: 0 }; let piste = false;
  for (const i of new DOMParser().parseFromString(html, "text/html").querySelectorAll("img")) { const u = i.getAttribute("src") || i.getAttribute("data-src") || "", m = /lp_runway_trail_(opened|closed|scheduled)/.exec(u); if (/CROSS_COUNTRY_SKIING_[A-Z]+\.svg/.test(u)) piste = true; else if (m) { if (piste) n[m[1]]++; piste = false; } else if (!/damage|DEFAULT_IMAGE/i.test(u)) piste = false; }
  const pistes = n.opened + n.closed + n.scheduled; return pistes >= 3 ? { ouvertes: n.opened + n.scheduled, pistes, prevues: n.scheduled > n.opened, direct: true, ...dateBulletin(textePage(html)) } : null;
}
function lireCroixFond(html) {
  const d = new DOMParser().parseFromString(html, "text/html"), net = c => c.textContent.replace(/\s+/g, " ").trim(), rangs = [...d.querySelectorAll("tr")].filter(t => !t.querySelector("table")).map(t => [...t.children].flatMap(c => [net(c), ...Array(Math.max(0, (+c.getAttribute("colspan") || 1) - 1)).fill("")])); let ko = -1, kf = -1, ouvertes = 0, pistes = 0;
  for (const c of rangs) {
    const o = c.findIndex(x => /^ouverte?s?$/i.test(x)), f = c.findIndex(x => /^ferm[ée]e?s?$/i.test(x)); if (o >= 0 && f >= 0) { ko = o; kf = f; continue; }
    if (ko < 0 || !/^\d+\s*\S/.test(c[0] || "")) continue; const a = /^x$/i.test(c[ko] || ""), b = /^x$/i.test(c[kf] || ""); if (a !== b) { pistes++; if (a) ouvertes++; }
  }
  return pistes >= 3 ? { ouvertes, pistes } : null;                  // tableau absent ou changé : on garde la page de Nordic France
}
async function lireDomaineFond(id, chercher) {
  const e = await lirePageFond(id, chercher).catch(x => { if (PROPRE_FOND[id]) return null; throw x; }); if (!PROPRE_FOND[id]) return e;
  try { const q = await chercher(PROPRE_FOND[id].url), a = q && PROPRE_FOND[id].lire(q); if (a && !(a.maj && joursDepuis(a.maj) > 7)) return { ...e, km: null, ...a, nuit: false, statut: a.ouvertes ? "Ouvert" : "Fermé", propre: true }; } catch { /* on garde l'autre page */ } return e;
}
async function lirePageFond(id, chercher) {                        // chercher(adresse) rend le texte de la page, ou null. Sert aussi au relevé fait par GitHub (atelier/ski_de_fond.js)
  const html = await chercher(SITE_FOND + id), e = html && lireFond(html); if (!e) return null;
  if (douteuxFond(e) && SECOURS_FOND[id]) { try { const q = await chercher(SECOURS_FOND[id]), a = q && lireAncienFond(q); if (a && joursDepuis(a.maj) <= 7) return { ...e, ...a, neige: a.neige ?? e.neige, ancien: true }; } catch { /* on garde la première page */ } }
  return e;
}
const enJournee = t => { const h = +new Date(t).toLocaleString("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }); return h >= 9 && h < 16; }, bonReleve = (e, t) => enJournee(t) && !e.nuit && (ouvertSansDetail(e) || e.ouvertes != null && !douteuxFond(e));
// FIN DE LA LECTURE (repère pour atelier/ski_de_fond.js)
/* LE SOIR, les pages repassent à 0 piste. On montre alors le dernier relevé fait en journée, avec son heure : celui de ce téléphone, ou celui de GitHub (fond.json, rempli trois fois par jour), le plus récent des deux. */
const joursFond = new Map(); let relevesFondQuand = 0;
function garderJourFond(id, g) { if (!g?.e || (joursFond.get(id)?.quand || 0) >= g.quand) return; joursFond.set(id, g); reserve.ecrire("fichiers", "fondjour-" + id, g).catch(() => {}); }
async function lireRelevesFond() {
  if (!joursFond.size) for (const d of DOMAINES_FOND) { const g = await reserve.lire("fichiers", "fondjour-" + d.id).catch(() => null); if (g && (joursFond.get(d.id)?.quand || 0) < g.quand) joursFond.set(d.id, g); }
  if (!SITE_MAJ || !navigator.onLine || Date.now() - relevesFondQuand < 600000) return; relevesFondQuand = Date.now();
  try { const rep = await fetch(SITE_MAJ + "fond.json?" + Math.floor(Date.now() / 300000), { cache: "no-store", signal: AbortSignal.timeout?.(12000) }); const tous = rep.ok ? await rep.json() : {}; garderStations(tous.alpin); for (const [id, g] of Object.entries(tous)) if (Number.isFinite(g?.quand) && g.e) garderJourFond(id, g); } catch { relevesFondQuand = 0; }
}
function etatMontre(d) {                                              // { e, quand, jour } : jour = relevé de la journée, à la place de la page du soir
  const g = etatsFond.get(d.id), j = joursFond.get(d.id), recent = j && joursDepuis(j.quand) <= 1;
  if (!g || !g.e) return recent ? { ...j, jour: true } : null;
  if (g.e.prevues && recent && !j.e.prevues && !enJournee(Date.now()) && !joursDepuis(j.quand)) return { ...j, jour: true, ferme: true, suite: g.e };
  if (g.e.ouvertes > 0 || enJournee(g.quand) && !g.e.nuit) return recent && j.quand > g.quand ? { ...j, jour: true } : g;
  if (!recent) return { ...g, e: { ...g.e, soir: true } }; const e = { ...j.e }; for (const k of ["neige", "qualite", "chute", "chuteCm", "damage", "moment"]) if (g.e[k]) e[k] = g.e[k]; return { e, quand: j.quand, jour: true, ferme: true };
}
const heureReleve = t => ilYA(t) + " à " + new Date(t).toLocaleTimeString("fr-FR", { hour: "numeric", minute: "2-digit" }).replace(":", " h ");
async function etatFondDe(d, force) {
  await lireRelevesFond();
  let g = etatsFond.get(d.id) || await reserve.lire("fichiers", "fond2-" + d.id).catch(() => null); if (g) { etatsFond.set(d.id, g); if (g.e && bonReleve(g.e, g.quand)) garderJourFond(d.id, g); } if (g && !force && Date.now() - g.quand < DUREE_FOND) return true; if (!window.Android || !navigator.onLine) return joursFond.has(d.id);
  const stop = new AbortController(), m = setTimeout(() => stop.abort(), 20000);
  try { const e = await lireDomaineFond(d.id, async u => { const rep = await fetch(u, { signal: stop.signal }); return rep.ok ? rep.text() : null; }); if (!e) return false;
    g = { quand: Date.now(), e }; etatsFond.set(d.id, g); if (bonReleve(e, g.quand)) garderJourFond(d.id, g); reserve.ecrire("fichiers", "fond2-" + d.id, g).catch(() => {}); return true; } catch { return false; } finally { clearTimeout(m); }
}
const prochesFond = () => { const c = carte.getCenter(); return DOMAINES_FOND.map(d => ({ d, m: c.distanceTo(d.pos) })).sort((a, b) => a.m - b.m); };
async function chargerFond(force) {
  if (!carte.hasLayer(groupeFond) && !enFond()) return; const n = ++numeroFond, l = prochesFond().slice(0, PROCHES_FOND).map(x => x.d), etat = $("etatFond"); montrerFond(); chargerPistesFond(); etat.textContent = "Lecture des domaines…"; let rates = 0; const file = [...l];
  await Promise.all([0, 1, 2].map(async () => { while (file.length && n === numeroFond) { const d = file.shift(), ok = await etatFondDe(d, force); if (n !== numeroFond) return; if (!ok) rates++; montrerFond(); } })); if (n !== numeroFond) return;
  etat.textContent = !window.Android && joursFond.size ? "Derniers relevés faits en journée." : !window.Android ? "L'état des pistes ne se lit que dans l'appli Android. Ici, touche un domaine pour ouvrir sa page." : !navigator.onLine ? "Sans réseau : dernier état reçu." : rates === l.length ? "Nordic France ne répond pas. Touche un domaine pour ouvrir sa page." : "Les " + l.length + " domaines les plus proches." + (rates ? " Sans réponse : " + rates + "." : "");
}
function montrerFond() {
  $("domainesFond").replaceChildren(...prochesFond().slice(0, PROCHES_FOND).map(({ d, m }) => { const li = el("li"); li.append(ligneFond(d, m)); return li; })); groupeFond.clearLayers();
  for (const d of DOMAINES_FOND) { const e = etatMontre(d)?.e, t = compteFond(e), w = Math.max(28, 16 + t.length * 8); L.marker(d.pos, { icon: L.divIcon({ className: "", iconSize: [w, 24], html: '<div class="domaineFond" style="background:' + couleurFond(e) + '"></div>' }), title: "Ski de fond : " + d.nom, autoPanOnFocus: false, zIndexOffset: 300 }).on("click", () => ouvrirFond(d)).on("add", x => { x.target.getElement().firstChild.textContent = t; }).addTo(groupeFond); }
}
function ligneFond(d, m) {
  const g = etatMontre(d), e = g?.e, a = el("button", null, "sortieLigne"), q = el("div"), p = el("span", e && ouvertSansDetail(e) ? e.statut : !e || douteuxFond(e) ? "?" : e.ouvertes != null ? e.ouvertes + " / " + e.pistes : e.statut || "?", "pastille"); p.style.background = couleurFond(e);
  q.append(el("b", d.nom), el("small", [e?.km != null && !douteuxFond(e) ? kmFond(e.km) + " ouverts sur " + kmFond(e.kmTotal) : "", "à " + Math.round(m / 1000) + " km"].filter(Boolean).join(", ")), el("small", e ? damageFond(e) : "État pas encore reçu")); if (e?.prevues) q.append(el("small", "Ouverture prévue par la station")); if (g && (g.jour || Date.now() - g.quand <= 12 * 3600000)) q.append(el("small", "Relevé " + heureReleve(g.quand))); if (e?.soir) q.append(el("small", "Fermé le soir, pas de relevé de la journée")); else if (e && douteuxFond(e)) q.append(el("small", ouvertSansDetail(e) ? "Annoncé ouvert, sans le nombre de pistes" : e.nuit ? "Fermé à cette heure, pistes non renseignées" : "Pistes non renseignées")); else if (e && vieuxFond(e)) q.append(el("small", dateFond(e) ? "Infos anciennes : " + jourCourt(dateFond(e)) + " (" + ilYA(dateFond(e)) + ")" : "Infos sans date")); if (g && !g.jour && Date.now() - g.quand > 12 * 3600000) q.append(el("small", "Vu le " + jourCourt(g.quand) + ", à actualiser")); a.append(q, p); a.onclick = () => ouvrirFond(d); return a;
}
async function ouvrirFond(d) {
  if (enDessin || cadrage || dessinSorties) return; garderReglage("genreSorties", "fond"); reglerGenre(); MOBILE.matches ? ouvrirFeuille("pSorties") : montrer("pSorties"); const n = ++numeroTopo, z = $("detailTopo"); $("blocSorties").hidden = true; z.hidden = false; $("pSorties").scrollTop = 0;
  const tracer = (fini) => {
    const g = etatMontre(d), e = g?.e, ret = el("button", "‹ Domaines de ski de fond"), dl = el("dl"), rang = el("div", null, "rang"), voir = el("button", "Voir sur la carte"), a = el("a", "Voir la page du domaine"), note = el("p", null, "note"), fiche = (k, v) => v && dl.append(el("dt", k), el("dd", v)); ret.onclick = fermerTopo; voir.onclick = () => ficheSurCarte(d.nom, () => carte.setView(d.pos, 13)); rang.append(voir); a.href = e?.propre ? PROPRE_FOND[d.id].url : e?.ancien ? SECOURS_FOND[d.id] : SITE_FOND + d.id; a.target = "_blank"; a.rel = "noopener"; z.replaceChildren(ret, el("h2", d.nom));
    if (e) { fiche("Relevé", heureReleve(g.quand)); fiche("Domaine", g.ferme || e.nuit || e.soir ? "Fermé à cette heure" : e.prevues || g.jour && !ouvertSansDetail(e) ? null : e.statut); fiche(e.prevues ? "Ouverture prévue" : "Pistes ouvertes", e.soir ? "pas de relevé de la journée" : douteuxFond(e) ? "non renseigné" : e.ouvertes != null ? e.ouvertes + " sur " + e.pistes : e.statut); fiche("Prévu ensuite", g.suite && g.suite.ouvertes + " sur " + g.suite.pistes); fiche("Kilomètres ouverts", e.km != null && !douteuxFond(e) && kmFond(e.km) + " sur " + kmFond(e.kmTotal)); fiche("Dernier damage", e.damage ? jourCourt(e.damage) + (e.moment ? ", " + e.moment : "") + " (" + ilYA(e.damage) + ")" : "non indiqué"); fiche("Neige", e.neige != null && e.neige + " cm" + (e.qualite ? ", " + e.qualite.toLowerCase() : "")); fiche("Dernière chute", e.chute && jourCourt(e.chute) + (e.chuteCm ? ", " + e.chuteCm + " cm" : "")); fiche("Bulletin du domaine", e.maj ? e.majJour ? ilYA(e.maj) : heureReleve(e.maj) : null); z.append(dl); if (g.ferme && !g.suite && !ouvertSansDetail(e)) z.append(el("p", "Le soir, la page du domaine repasse à 0 piste. Les pistes et les kilomètres affichés sont ceux relevés dans la journée.")); if (e.soir) z.append(el("p", "Le soir, la page du domaine repasse à 0 piste.")); else if (ouvertSansDetail(e)) z.append(el("p", "Le domaine s'annonce ouvert, mais n'indique pas ses pistes à Nordic France.")); else if (douteuxFond(e)) z.append(el("p", "La page indique 0 piste ouverte, mais le reste de la page ne va pas dans ce sens : cette partie n'est sans doute pas remplie. Vérifie sur son site ou par téléphone.")); if (e.ouvertes > 0 && !e.nuit && /^ferm/i.test(e.statut || "")) z.append(el("p", "La page se contredit : domaine annoncé fermé, mais des pistes indiquées ouvertes. Vérifie avant d'y aller.")); if (!douteuxFond(e) && vieuxFond(e)) z.append(el("p", dateFond(e) ? "Attention, la dernière info datée est du " + jourCourt(dateFond(e)) + " (" + ilYA(dateFond(e)) + ")." : "Attention, la page ne dit pas de quand datent ces infos.")); if (e.message) z.append(el("p", "« " + e.message + " »")); }
    else z.append(el("p", !fini ? "Lecture de la page du domaine…" : !window.Android ? "L'état des pistes ne se lit que dans l'appli Android." : !navigator.onLine ? "Il faut du réseau." : "Le domaine n'a pas répondu.")); if (e && fini && !g.jour && Date.now() - g.quand > DUREE_FOND) z.append(el("p", "Dernier état reçu le " + new Date(g.quand).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "."));
    note.append("Source : " + (e?.propre ? "site du domaine" : "Nordic France") + ", affiché tel quel. ", a); z.append(rang, note);
  }; tracer(false); await etatFondDe(d); if (n === numeroTopo) tracer(true);
}
// Pistes de fond d'OpenStreetMap, par petits carrés gardés 30 jours
const COULEURS_FOND = { novice: "#1d8a3c", easy: "#1b63d1", intermediate: "#c9202c", advanced: "#111", expert: "#111" };
async function chargerPistesFond() {
  const etat = t => { rFond.etat.textContent = t; }; if (!carte.hasLayer(pistesFond)) return; if (carte.getZoom() < ZOOM_PISTES_FOND) { etat("zoome pour voir les pistes"); return; } const b = carte.getBounds(), manquants = [];
  for (let y = Math.floor(b.getSouth() / MAILLE_FOND); y <= Math.floor(b.getNorth() / MAILLE_FOND); y++) for (let x = Math.floor(b.getWest() / MAILLE_FOND); x <= Math.floor(b.getEast() / MAILLE_FOND); x++) { const k = y + "," + x; if (carresFond.has(k)) continue; carresFond.set(k, null); const g = await reserve.lire("fichiers", "pistesfond-" + k).catch(() => null); if (g && Date.now() - g.quand < 30 * 86400000) dessinerPistesFond(k, g.v); else manquants.push([k, y, x, g]); }
  if (!manquants.length) { etat(""); return; } if (manquants.length > 12) { manquants.forEach(q => carresFond.delete(q[0])); etat("zoome pour voir les pistes"); return; } etat("chargement…"); let rate = false;
  const boites = manquants.map(([, y, x]) => [y, x, y + 1, x + 1].map(v => (v * MAILLE_FOND).toFixed(3)).join(",")), q = "[out:json][timeout:25];(" + boites.map(z => 'way["piste:type"~"nordic"](' + z + ");").join("") + ")->.w;.w out geom;rel(bw.w)[\"piste:type\"~\"nordic\"];out body;" + "(" + boites.map(z => 'rel["piste:type"~"nordic"](' + z + ");").join("") + ")->.r;way(r.r)->.v;.v out geom;.r out body;";
  try { let j; for (const serveur of SERVEURS_OSM) { try { const rep = await fetch(serveur + "?data=" + encodeURIComponent(q)); if (!rep.ok) throw 0; j = await rep.json(); if (j.remark && !j.elements.length) throw 0; break; } catch { j = null; } } if (!j) throw 0;
    const w = new Map(); for (const e of j.elements) if (e.type === "way" && e.geometry) w.set(e.id, { id: e.id, nom: e.tags?.["piste:name"] || (e.tags?.["piste:type"] ? e.tags.name : ""), niveau: e.tags?.["piste:difficulty"], g: e.geometry.map(p => [+p.lat.toFixed(5), +p.lon.toFixed(5)]) }); for (const e of j.elements) if (e.type === "relation") for (const m of e.members || []) { const x = w.get(m.ref); if (x && m.type === "way") { x.nom ||= e.tags?.["piste:name"] || e.tags?.name; x.niveau ||= e.tags?.["piste:difficulty"]; } }
    for (const [k, y, x] of manquants) { const z = L.latLngBounds([y * MAILLE_FOND, x * MAILLE_FOND], [(y + 1) * MAILLE_FOND, (x + 1) * MAILLE_FOND]), v = [...w.values()].filter(t => t.g.some(p => z.contains(p))); dessinerPistesFond(k, v); if (!j.remark) reserve.ecrire("fichiers", "pistesfond-" + k, { quand: Date.now(), v }).catch(() => {}); }
  } catch { rate = true; for (const [k, , , g] of manquants) g ? dessinerPistesFond(k, g.v) : carresFond.delete(k); } etat(rate ? souciReseau("OpenStreetMap ne répond pas") : "");
}
const pistesVues = new Set();
// Pistes de fond : tirets fins de la couleur du niveau, sur un liseré blanc. L'épaisseur suit le zoom. Les liserés passent tous sous les couleurs.
carte.createPane("fond").style.zIndex = 391; const traitsFond = [], toileFond = L.svg({ pane: "fond", padding: .3 });
function styleFond(role) { const z = Math.floor(carte.getZoom()), k = z >= 16 ? 3 : z >= 14 ? 2 : z >= 13 ? 1 : 0; return { bord: { weight: [2.6, 3.4, 4.6, 6][k], opacity: [.6, .75, .85, .9][k] }, piste: { weight: [1.3, 1.7, 2.3, 3][k], dashArray: ["4 2", "5 3", "7 4", "9 5"][k] }, toucher: { weight: [6, 10, 16, 20][k] } }[role]; }
let zoomFond = -1; carte.on("zoomend", () => { const z = Math.max(12, Math.min(16, Math.floor(carte.getZoom()))); if (z === zoomFond) return; zoomFond = z; for (const [x, role] of traitsFond) x.setStyle(styleFond(role)); });
function dessinerPistesFond(k, v) {
  carresFond.set(k, true);
  for (const t of v) {
    if (pistesVues.has(t.id)) continue; pistesVues.add(t.id); const trait = (role, o) => { const x = L.polyline(t.g, { pane: "fond", renderer: toileFond, interactive: false, ...o, ...styleFond(role) }).addTo(pistesFond); traitsFond.push([x, role]); return x; };
    const bord = trait("bord", { color: "#fff" }); if (carte.hasLayer(bord)) bord.bringToBack(); trait("piste", { color: COULEURS_FOND[t.niveau] || "#5b3fa0", lineCap: "butt", attribution: "© OpenStreetMap" });
    trait("toucher", { color: "#000", opacity: 0, interactive: true }).bindTooltip(("Ski de fond : " + (t.nom || "piste")).replace(/[<>&]/g, " "), { sticky: true });
  }
}
