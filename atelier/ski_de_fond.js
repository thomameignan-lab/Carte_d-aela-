// Relevé des domaines de ski de fond, lancé par GitHub en journée (.github/workflows/ski_de_fond.yml).
// Il se sert des mêmes fonctions de lecture que l'appli (dossier source) et garde, pour chaque domaine, le dernier bon relevé dans fond.json.
const fs = require("fs"), path = require("path"), { JSDOM } = require(process.env.JSDOM || "jsdom");
const SITE = path.join(__dirname, ".."), DOSSIER = path.join(__dirname, "source"), page = fs.readdirSync(DOSSIER).filter(f => /^\d+-.*\.(js|css|html)$/.test(f)).sort().map(f => fs.readFileSync(path.join(DOSSIER, f), "utf8")).join(""), entre = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw new Error("Repère introuvable dans le dossier source : " + a); return page.slice(i, j); };
const w = new JSDOM("").window, lu = new Function("DOMParser", "NodeFilter", 'const SITE_FOND = "https://explore.nordicfrance.fr/fr/domaines-nordiques/";\n' + entre("function textePage(html)", "// FIN DE LA LECTURE") + "\nreturn { lireDomaineFond, bonReleve, enJournee };")(w.DOMParser, w.NodeFilter);
const ids = [...entre("const DOMAINES_FOND = [", "].map(").matchAll(/^\s*\["([a-z0-9-]+)",/gm)].map(m => m[1]), f = path.join(SITE, "fond.json"), releves = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {}, pause = +(process.env.PAUSE ?? 2000);
(async () => {
  if (!lu.enJournee(Date.now()) && !process.env.FORCER) return console.log("Hors journée : les domaines sont fermés, on garde le dernier relevé.");
  let bons = 0;
  for (const id of ids) {
    try { const e = await lu.lireDomaineFond(id, async u => { const r = await fetch(u, { headers: { "User-Agent": "CarteAela/1.0 (+https://github.com/thomameignan-lab/Carte_d-aela-)" }, signal: AbortSignal.timeout(20000) }); return r.ok ? r.text() : null; }), quand = Date.now(); if (e && (lu.bonReleve(e, quand) || process.env.FORCER)) { releves[id] = { quand, e }; bons++; } else console.log(id, e ? "pas renseigné" : "pas de réponse"); } catch (x) { console.log(id, x.message); }
    await new Promise(r => setTimeout(r, pause));
  }
  for (const id in releves) if (Date.now() - releves[id].quand > 7 * 86400000) delete releves[id];
  fs.writeFileSync(f, JSON.stringify(releves)); console.log(bons + " domaines relevés sur " + ids.length);
})();
