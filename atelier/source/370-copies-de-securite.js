/* Copies de sécurité des traces : une avant chaque nouvelle version, puis une par jour où elles ont changé (une de plus si des traces ont disparu). Rangées à part ; les 7 dernières restent.
   Récupérer une copie ajoute ce qui manque et n'efface jamais rien.
   La copie faite avant une nouvelle version est écrite en clair, pour que l'ancienne version sache la relire, et la dernière de ce genre n'est jamais remplacée. */
const MAX_COPIES = 7, vraies = l => (l || []).filter(t => t.points?.length > 1), empreinte = t => { const q = plierTrace(t); return JSON.stringify(q.plis || q.points); }, lireCopies = () => reserve.lire("fichiers", "copies-traces").then(l => l || []);
let copieEnCours = Promise.resolve();
function copierTraces(version, forcer, perte) {              // perte : juste avant d'effacer ou de supprimer une trace
  const court = t => JSON.stringify(plierTraces(t)), l = JSON.parse(forcer ? JSON.stringify(vraies(traces)) : court(vraies(traces))), d = JSON.parse(JSON.stringify(dossiers)); if (!l.length) { if (forcer) pliageRetenu = false; return copieEnCours; }
  return copieEnCours = copieEnCours.then(async () => { const c = await lireCopies(), der = c[0], jour = t => new Date(t).toDateString(), pareil = der && court(der.traces) === court(l); if (pareil && (!forcer && !perte || der.avant)) return;
    // dans la journée, une copie remplace la précédente si aucune trace n'a disparu ; après une perte, seulement si tout ce qu'elle contient est encore là, sans changement
    const ici = new Set(l.map(t => t.id)), formes = der?.perte && new Set(l.map(empreinte)), complete = der && der.traces.every(t => formes ? formes.has(empreinte(t)) : ici.has(t.id));
    if (pareil || der && !forcer && !der.avant && jour(der.quand) === jour(Date.now()) && complete) c.shift(); c.unshift({ quand: Date.now(), version, traces: l, dossiers: d, ...(forcer ? { avant: true } : {}), ...(perte ? { perte: true } : {}) }); const avant = c.find(x => x.avant), garde = (avant && avant !== c[0] ? [c[0], avant, ...c.slice(1).filter(x => x !== avant)] : c).slice(0, MAX_COPIES);      // en deuxième place : même une 1.6 rouverte, qui coupe la fin de la liste, la garde
    await reserve.ecrire("fichiers", "copies-traces", garde); }).then(() => { if (forcer) pliageRetenu = false; }).catch(() => {});
}
function recupererCopie(c) {
  const la = new Set(vraies(traces).map(empreinte)), manque = deplierTraces(c.traces).filter(t => !la.has(empreinte(t))); if (!manque.length) { dire("Rien à récupérer : toutes ces traces sont déjà là."); return 0; }
  for (const t of manque) { const vieux = c.dossiers.find(x => x.id === t.dossier), n = { ...t, id: Math.max(0, ...traces.map(x => x.id)) + 1, visible: false }; delete n.dossier; if (vieux) n.dossier = (dossiers.find(x => x.nom === vieux.nom) || creerDossier(vieux.nom)).id; traces.push(n); }
  garderTraces(); listerTraces(); dire(manque.length > 1 ? manque.length + " traces récupérées." : "Trace récupérée."); return manque.length;
}
async function montrerCopies() {
  const z = $("copies"), l = await lireCopies().catch(() => []); z.replaceChildren(el("p", l.length ? "Récupérer une copie ajoute les traces manquantes, sans rien effacer." : "Pas encore de copie : la première se fait avec ta première trace.", "note"));
  for (const c of [...l].sort((a, b) => b.quand - a.quand)) { const b = el("button", new Date(c.quand).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " : " + c.traces.length + (c.traces.length > 1 ? " traces" : " trace")); b.style.cssText = "display:block;width:100%;margin-top:6px"; b.onclick = () => recupererCopie(c); z.append(b); }
}
$("bCopies").onclick = () => { $("copies").hidden = !$("copies").hidden; if (!$("copies").hidden) montrerCopies(); };
if (!tracesPerdues) copierTraces(versionAvant || VERSION, versionAvant !== VERSION);
else setTimeout(async () => { const c = (await lireCopies().catch(() => []))[0]; if (c && recupererCopie(c)) dire("La mémoire des traces était vide ou abîmée : " + c.traces.length + " récupérées de la copie du " + new Date(c.quand).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + "."); }, 1800);
document.addEventListener("visibilitychange", () => { if (document.hidden) copierTraces(VERSION); });

