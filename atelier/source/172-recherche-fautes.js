/* ======================================================================
   15b. RECHERCHE QUI PARDONNE LES FAUTES
   Un nom mal écrit est comparé mot par mot, à la lettre et au son (« crole » et « Crolles » s'entendent pareil).
   ressemblance("dent de crole", "Dent de Crolles") rend une note de 0 (rien à voir) à 1 (même nom). Elle peut servir ailleurs.
   ====================================================================== */
const NOTE_PROCHE = .8,             // à partir de cette note, le nom répond à la recherche
  NOTE_NETTE = .82,                 // à partir de cette note, on ose « Tu cherchais… ? »
  ECART_NET = .04,                  // … à condition que le nom suivant soit nettement moins bon
  MAX_VARIANTES = 2,                // demandes de plus au service, une à la fois, quand la première ne donne rien de proche
  ATTENTE_VARIANTES = 500;          // on laisse finir de taper avant de les envoyer (millisecondes)
// Petits mots ignorés, et mots trop courants pour reconnaître un lieu à eux seuls : ils comptent peu
const MOTS_VIDES = new Set("de du des d la le les l un une a au aux en et".split(" "));
const MOTS_COURANTS = new Set("col mont montagne pic pointe dent dents aiguille aiguilles tete cret crete roc rocher rochers sommet dome croix lac lacs refuge cabane chalet habert glacier pas breche combe plateau vallon gorges cascade saint sainte grand grande grands grandes petit petite bourg val cormet mer".split(" "));
const ABREGES = { st: "saint", ste: "sainte", mt: "mont", mts: "mont", ref: "refuge", aig: "aiguille", gd: "grand", gde: "grande", pt: "petit", pte: "pointe", "7": "sept", "2": "deux", "3": "trois" };

// Le nom découpé en mots simples : sans accent, tiret, apostrophe ni petit mot
function motsDuNom(t) {
  const tous = sansAccent((t || "").replace(/[œŒ]/g, "oe").replace(/[çÇ]/g, "ss")).split(/[^a-z0-9]+/).filter(Boolean).map(m => ABREGES[m] || m), utiles = tous.filter(m => !MOTS_VIDES.has(m));
  return utiles.length ? utiles : tous;
}
// Comment un mot s'entend, en règles simples. X = « ch », W = « ou/oi », A = « an/en », I = « in/ain », O = « on »
function sonDuMot(m) {
  return m.replace(/([aeiouy])s(?=[aeiouy])/g, "$1z").replace(/ph/g, "f").replace(/s?ch|sh/g, "X").replace(/h/g, "").replace(/y/g, "i").replace(/qu|q|ck/g, "k").replace(/gu(?=[ei])/g, "G").replace(/g(?=[ei])/g, "j").replace(/g/g, "G")
    .replace(/sc(?=[ei])|c(?=[ei])/g, "s").replace(/c/g, "k").replace(/x$/, "").replace(/ss/g, "s").replace(/ill/g, "i")
    .replace(/eau|au/g, "o").replace(/oe|eu/g, "e").replace(/oi|ou/g, "W").replace(/(ai|ei|i)[nm](?![aeiounm])/g, "I").replace(/[ae][nm](?![aeiounm])/g, "A").replace(/o[nm](?![aeiounm])/g, "O")
    .replace(/ai|ei/g, "e").replace(/(.)\1+/g, "$1").replace(/e?[sz]$/, "").replace(/(?<=..)e[rt]$/, "e").replace(/(?<=..)[tdpszx]$/, "").replace(/(?<=..)e$/, "");
}
// Nombre de fautes entre deux mots. Une voyelle pour une autre, une lettre doublée ou deux lettres inversées comptent moins qu'une vraie erreur.
// Les prix sont rangés d'avance dans un tableau (numéro de lettre x 128 + numéro de l'autre), et trois lignes de calcul resservent : c'est ce qui rend la recherche rapide
const PRIX_FAUTES = new Float32Array(128 * 128).fill(1), LIGNES_FAUTES = [0, 1, 2].map(() => new Float32Array(64));
{ const prix = (x, y, v) => { PRIX_FAUTES[x.charCodeAt(0) * 128 + y.charCodeAt(0)] = PRIX_FAUTES[y.charCodeAt(0) * 128 + x.charCodeAt(0)] = v; }, voyelles = [..."aeiouyAIOW"]; for (const x of voyelles) for (const y of voyelles) prix(x, y, .6);
  for (const p of ["bp", "dt", "mn", "sz", "Gk", "fv", "ck", "cs", "jg", "Xs", "Xj"]) prix(p[0], p[1], .6); for (let i = 0; i < 128; i++) PRIX_FAUTES[i * 129] = 0; }
const codesLettres = m => { const c = Uint8Array.from(m.slice(0, 60), x => x.charCodeAt(0) & 127); let lettres = 0; for (const x of c) lettres |= 1 << (x & 31); return { c, lettres, oter: Float32Array.from(c, (x, i) => i && x === c[i - 1] ? .3 : x === 101 || x === 104 ? .5 : 1) }; };      // 101 et 104 : « e » et « h », souvent muets
const combien = v => { let n = 0; while (v) { v &= v - 1; n++; } return n; };
function coutFautes(A, B, max) {
  const a = A.c, b = B.c, la = a.length, lb = b.length; if (Math.abs(la - lb) * .3 > max || Math.max(combien(A.lettres & ~B.lettres), combien(B.lettres & ~A.lettres)) * .5 > max) return 9;      // trop de lettres différentes : inutile de calculer
  let [avant2, avant, ligne] = LIGNES_FAUTES; avant[0] = 0; for (let j = 0; j < lb; j++) avant[j + 1] = avant[j] + B.oter[j];
  for (let i = 0; i < la; i++) {
    const x = a[i], ox = A.oter[i], rang = x * 128; let mini = ligne[0] = avant[0] + ox;
    for (let j = 0; j < lb; j++) {
      const y = b[j]; let v = avant[j] + PRIX_FAUTES[rang + y], w = avant[j + 1] + ox; if (w < v) v = w; w = ligne[j] + B.oter[j]; if (w < v) v = w;
      if (i && j && x === b[j - 1] && a[i - 1] === y) { w = avant2[j - 1] + .7; if (w < v) v = w; } ligne[j + 1] = v; if (v < mini) mini = v;
    }
    if (mini > max) return 9; const t = avant2; avant2 = avant; avant = ligne; ligne = t;
  }
  return avant[lb];
}
// Deux mots : la meilleure des notes, à la lettre ou au son. fin : dernier mot, peut-être pas fini de taper
const noteFautes = (A, B) => { const n = Math.max(A.c.length, B.c.length); return n ? Math.max(0, 1 - coutFautes(A, B, n * .45) / n) : 0; };
function noteMots(a, b, fin) {
  if (a.m === b.m) return 1; if (/\d/.test(a.m + b.m)) return 0; let n = 0;
  if (Math.min(a.m.length, b.m.length) > 2) n = Math.max(noteFautes(a.lettres, b.lettres), a.son.length > 1 ? .97 * noteFautes(a.sons, b.sons) : 0);
  if (a.son[0] !== b.son[0]) n -= .06;                // on se trompe rarement sur le premier son
  if (fin && a.son.length > 3 && b.son.startsWith(a.son)) n = Math.max(n, .86);
  if (fin && a.m.length < b.m.length && b.m.startsWith(a.m)) n = Math.max(n, a.m.length > 2 ? .93 : .85);
  return n < .55 ? 0 : n;
}
// Chaque nom n'est préparé qu'une fois : la comparaison reste rapide sur des dizaines de milliers de noms
const nomsPrepares = new Map(), motsPrepares = new Map();
const decrireMot = m => { const son = sonDuMot(m); return { m, son, lettres: codesLettres(m), sons: codesLettres(son), poids: MOTS_COURANTS.has(m) ? .3 : 1 }; };
function preparerMot(m) { let p = motsPrepares.get(m); if (!p) motsPrepares.set(m, p = decrireMot(m)); return p; }
function preparerNom(nom) {
  let p = nomsPrepares.get(nom); if (p) return p; const mots = motsDuNom(nom).map(preparerMot); p = { mots, colle: null, longueur: mots.reduce((s, x) => s + x.m.length, 0) };
  if (nomsPrepares.size > 60000) { nomsPrepares.clear(); motsPrepares.clear(); } nomsPrepares.set(nom, p); return p;
}
// Prépare une recherche ; rend la fonction qui note un nom. Les mots déjà comparés ne le sont pas deux fois
function comparateur(texte) {
  const mots = motsDuNom(texte).map(m => ({ ...decrireMot(m), vus: new Map() })), t = mots.map(x => x.m).join(""), colle = decrireMot(t), total = mots.reduce((s, x) => s + x.poids, 0);
  const note = (a, b, fin) => { let n = a.vus.get(b.m); if (n === undefined) a.vus.set(b.m, n = noteMots(a, b, fin)); return n; };
  return nom => {
    const p = preparerNom(nom); if (!mots.length || !p.mots.length) return 0; const pris = new Set(), collable = mots.length !== p.mots.length && t.length > 5 && Math.abs(t.length - p.longueur) < 4; let somme = 0, propre = 0, poidsPropre = 0;
    for (let i = 0; i < mots.length; i++) {
      const a = mots[i]; let n = 0, ou = -1; for (let j = 0; j < p.mots.length; j++) if (!pris.has(j)) { const v = note(a, p.mots[j], i === mots.length - 1); if (v > n) { n = v; ou = j; } }
      if (ou >= 0) { pris.add(ou); if (a.poids === 1 && p.mots[ou].poids < 1 && n < .95) n *= .8; } somme += n * a.poids; if (a.poids === 1) { propre += n; poidsPropre++; }
    }
    // Un nom partiel est accepté, mais perd un peu pour chaque mot qui manque
    let reste = 0; p.mots.forEach((b, j) => { if (!pris.has(j)) reste += b.poids; }); let n = somme / total - Math.min(.12, .05 * reste); if (poidsPropre && propre / poidsPropre < .6) n = Math.min(n, .5);
    // Mots collés ou coupés au mauvais endroit : « montblanc », « grandveymont »
    if (collable && n < .97) n = Math.max(n, .97 * noteMots(colle, p.colle ||= decrireMot(p.mots.map(x => x.m).join("")), false));
    return Math.max(0, Math.min(1, n));
  };
}
function ressemblance(texte, nom) { return comparateur(texte)(nom); }

/* Noms déjà dans le téléphone : sommets, cols et villages déjà vus ou téléchargés, refuges affichés, domaines de fond, traces.
   Lus à la première recherche qui en a besoin, jamais à l'ouverture. */
let nomsGardes = null;
const lireNomsGardes = () => nomsGardes ??= Promise.all(["noms1-", "lieux1-"].map(c => reserve.faire("fichiers", "readonly", s => s.getAll(IDBKeyRange.bound(c, c + "\uffff"))))).then(l => l.flat(2).filter(p => p?.nom)).catch(() => { nomsGardes = null; return []; });
async function nomsPresents() {                       // liste de { nom, genre, lat, lon } ; une trace porte aussi « trace »
  const l = [], vus = new Set(), ajouter = (nom, genre, lat, lon, plus) => { const k = nom + "|" + Math.round(lat * 50) + "|" + Math.round(lon * 50) + (plus ? genre : ""); if (!nom || vus.has(k)) return; vus.add(k); l.push({ nom, genre, lat, lon, ...plus }); };
  for (const t of traces) if (t.points.length) ajouter(t.nom, "ma trace", t.points[0][0] ?? t.points[0].lat, t.points[0][1] ?? t.points[0].lng, { trace: t });
  groupeRefuges.eachLayer(r => { const p = r.getLatLng(); ajouter(r.options.title, "refuge", p.lat, p.lng); });
  for (const p of [...listeNoms(), ...[...casesLieux.values()].filter(Array.isArray).flat(), ...await lireNomsGardes()]) ajouter(p.nom, p.g || (/^col\b/i.test(p.nom) ? "col" : "sommet"), p.lat, p.lon);
  for (const d of DOMAINES_FOND) ajouter(d.nom, "ski de fond", ...(p => [p.lat, p.lng])(L.latLng(d.pos)));
  return l;
}
// Les meilleurs noms du téléphone, les plus ressemblants d'abord. Une pause toutes les 20 ms, pour que la carte continue de bouger
async function chercherDansTelephone(texte, abandon = () => false) {
  const l = await nomsPresents(), noter = comparateur(texte), bons = [], c = carte.getCenter(), loin = p => Math.hypot(p.lat - c.lat, (p.lon - c.lng) * .7);
  let pauseA = performance.now() + 20;
  for (let i = 0; i < l.length; i++) { if (i % 100 === 99 && performance.now() > pauseA) { await attendre(0); if (abandon()) return []; pauseA = performance.now() + 20; } const note = noter(l[i].nom); if (note >= NOTE_PROCHE) bons.push({ ...l[i], note }); }
  return bons.sort((a, b) => Math.round((b.note - a.note) * 100) || loin(a) - loin(b)).slice(0, 6);
}
// Vrai si le premier nom corrige nettement la recherche : assez ressemblant, seul en tête, et pas déjà écrit comme il faut
function correctionNette(texte, l) {
  if (!l.length || l[0].note < NOTE_NETTE) return false; const ecrit = motsDuNom(l[0].nom).join(" "), q = motsDuNom(texte).join(" "); if ((" " + ecrit).includes(" " + q)) return false;
  const tete = motsDuNom(l[0].nom).find(m => !MOTS_COURANTS.has(m)); if (tete && !motsDuNom(texte).some((m, i, t) => noteMots(decrireMot(m), preparerMot(tete), i === t.length - 1)) && noteMots(decrireMot(motsDuNom(texte).join("")), decrireMot(ecrit.replace(/ /g, ""))) < NOTE_NETTE) return false;      // « st pancrase » n'est pas une faute pour « Villar-Saint-Pancrace »
  const autre = l.find(x => !(" " + motsDuNom(x.nom).join(" ") + " ").includes(" " + ecrit + " "));      // « Habert de Chamechaude » n'empêche pas « Chamechaude » 
  return !autre || l[0].note - autre.note >= ECART_NET;
}
// Autres façons de demander le nom au service : l'orthographe la plus courante du même son, puis les mots courants et le début du mot le plus long
function variantesRecherche(texte) {
  const ecrire = m => MOTS_COURANTS.has(m) ? m : m.replace(/sh/g, "ch").replace(/ph/g, "f").replace(/k|qu(?=[aou])/g, "c").replace(/ss(?=[ei])/g, "c").replace(/^e(?=gu)/, "ai");
  const tous = sansAccent(texte).split(/[^a-z0-9]+/).filter(Boolean).map(m => ecrire(ABREGES[m] || m)), mots = motsDuNom(texte).map(ecrire), long = mots.filter(m => !MOTS_COURANTS.has(m)).sort((a, b) => b.length - a.length)[0] || "";
  const debut = long.length > 4 ? [...mots.filter(m => MOTS_COURANTS.has(m)), long.slice(0, Math.max(3, Math.ceil(long.length * .6)))].join(" ") : "", deja = sansAccent(texte).trim();
  return [...new Set([tous.join(" "), debut])].filter(v => v.length > 2 && v !== deja).slice(0, MAX_VARIANTES);
}

/* Le déroulé : le service en ligne d'abord ; s'il ne rend rien de proche, les noms du téléphone, puis quelques variantes */
const reponsesRecherche = new Map();
async function demanderLieux(q, nombre = 6) {          // rend { nom, genre (commune), autres (mots du service), lat, lon }
  const c = carte.getCenter(), adresse = IGN + "geocodage/search?index=poi&limit=" + nombre + "&q=" + encodeURIComponent(q) + "&lat=" + c.lat.toFixed(4) + "&lon=" + c.lng.toFixed(4); if (reponsesRecherche.has(adresse)) return reponsesRecherche.get(adresse);
  const r = await fetch(adresse); if (!r.ok) throw new Error(r.status); const un = v => Array.isArray(v) ? v[0] : v;
  const l = ((await r.json()).features || []).map(f => { const p = f.properties; return { nom: un(p.toponym) || un(p.name) || un(p.label) || "", genre: un(p.city), categorie: p.category, autres: [p.city, p.category, p.toponym, p.name].flat().filter(Boolean), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }; }).filter(x => x.nom);
  if (reponsesRecherche.size > 60) reponsesRecherche.clear(); reponsesRecherche.set(adresse, l); return l;
}
async function chercherAvecFautes(q, n, afficher) {
  let enLigne = null; const perime = () => n !== numeroQ, noter = comparateur(q), noterLieu = x => Math.max(noter(x.nom), ...x.autres.map(a => Math.max(noter(a), noter(x.nom + " " + a))));
  const corriger = l => { const net = correctionNette(q, l); afficher([...l, ...(enLigne || [])].slice(0, 6), net ? "Tu cherchais « " + l[0].nom + " » ?" : ""); };
  try { if (navigator.onLine) enLigne = await demanderLieux(q); } catch { /* pas de réponse : les noms du téléphone prennent le relais */ } if (perime()) return;
  if (enLigne?.some(x => noterLieu(x) >= NOTE_PROCHE)) return afficher(enLigne);
  const ici = await chercherDansTelephone(q, perime); if (perime()) return;
  if (!enLigne) { const combien = afficher(ici, (navigator.onLine ? "La recherche ne répond pas" : "Pas de réseau") + " : noms gardés dans le téléphone" + (correctionNette(q, ici) ? ". Tu cherchais « " + ici[0].nom + " » ?" : "")); if (!combien) dire(navigator.onLine ? "La recherche de lieu ne répond pas." : "Pas de réseau : je cherche seulement parmi les noms déjà reçus dans ce téléphone, et aucun ne ressemble à « " + q + " »."); return; }
  if (ici.length) corriger(ici); else if (enLigne.length) afficher(enLigne); if (correctionNette(q, ici)) return;
  await attendre(ATTENTE_VARIANTES); for (const v of variantesRecherche(q)) {
    if (perime()) return; let l; try { l = await demanderLieux(v, 15); } catch { break; } if (perime()) return;
    const deja = x => ici.some(y => y.nom === x.nom && Math.abs(y.lat - x.lat) + Math.abs(y.lon - x.lon) < .03), bons = l.filter(x => !deja(x)).map(x => ({ ...x, note: noterLieu(x) })).filter(x => x.note >= NOTE_PROCHE); if (bons.length) return corriger([...ici, ...bons].sort((a, b) => b.note - a.note).slice(0, 6));
  }
  if (!enLigne.length && !ici.length && !perime()) afficher([]);
}
