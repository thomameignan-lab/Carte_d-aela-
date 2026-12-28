/* Copies de sécurité des traces : une avant chaque nouvelle version, puis une par jour où elles ont changé (une de plus si des traces ont disparu). Rangées à part ; les 7 dernières restent.
   Récupérer une copie ajoute ce qui manque et n'efface jamais rien. */
const MAX_COPIES = 7, vraies = l => (l || []).filter(t => t.points?.length > 1), empreinte = t => JSON.stringify(t.points), lireCopies = () => reserve.lire("fichiers", "copies-traces").then(l => l || []);
let copieEnCours = Promise.resolve();
function copierTraces(version, forcer) {
  const l = JSON.parse(JSON.stringify(vraies(traces))), d = JSON.parse(JSON.stringify(dossiers)); if (!l.length) return copieEnCours;
  return copieEnCours = copieEnCours.then(async () => { const c = await lireCopies(), der = c[0], jour = t => new Date(t).toDateString(), pareil = der && JSON.stringify(der.traces) === JSON.stringify(l); if (pareil) return; if (der && !forcer && jour(der.quand) === jour(Date.now()) && l.length >= der.traces.length) c.shift(); c.unshift({ quand: Date.now(), version, traces: l, dossiers: d }); await reserve.ecrire("fichiers", "copies-traces", c.slice(0, MAX_COPIES)); }).catch(() => {});
}
function recupererCopie(c) {
  const la = new Set(vraies(traces).map(empreinte)), manque = c.traces.filter(t => !la.has(empreinte(t))); if (!manque.length) { dire("Rien à récupérer : toutes ces traces sont déjà là."); return 0; }
  for (const t of manque) { const vieux = c.dossiers.find(x => x.id === t.dossier), n = { ...t, id: Math.max(0, ...traces.map(x => x.id)) + 1, visible: false }; delete n.dossier; if (vieux) n.dossier = (dossiers.find(x => x.nom === vieux.nom) || creerDossier(vieux.nom)).id; traces.push(n); }
  garderTraces(); listerTraces(); dire(manque.length > 1 ? manque.length + " traces récupérées." : "Trace récupérée."); return manque.length;
}
async function montrerCopies() {
  const z = $("copies"), l = await lireCopies().catch(() => []); z.replaceChildren(el("p", l.length ? "Récupérer une copie ajoute les traces manquantes, sans rien effacer." : "Pas encore de copie : la première se fait avec ta première trace.", "note"));
  for (const c of l) { const b = el("button", new Date(c.quand).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " : " + c.traces.length + (c.traces.length > 1 ? " traces" : " trace")); b.style.cssText = "display:block;width:100%;margin-top:6px"; b.onclick = () => recupererCopie(c); z.append(b); }
}
$("bCopies").onclick = () => { $("copies").hidden = !$("copies").hidden; if (!$("copies").hidden) montrerCopies(); };
if (!tracesPerdues) copierTraces(versionAvant || VERSION, versionAvant !== VERSION);
else setTimeout(async () => { const c = (await lireCopies().catch(() => []))[0]; if (c && recupererCopie(c)) dire("La mémoire des traces était vide ou abîmée : " + c.traces.length + " récupérées de la copie du " + new Date(c.quand).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + "."); }, 1800);
document.addEventListener("visibilitychange", () => { if (document.hidden) copierTraces(VERSION); });

