/* ======================================================================
   14e. RYTHME DE L'ENREGISTREMENT ET MESURE DE LA BATTERIE
   L'appli Android récente adapte le nombre de points au mouvement (Rythme.java) et relève la batterie. L'ancienne note toujours un point par minute :
   la page marche avec les deux, elle regarde seulement si les nouvelles fonctions existent.
   ====================================================================== */
const rythmeAdapte = () => !!window.Android?.traceBatterie;
const phraseRythme = () => rythmeAdapte() ? "Plus de points en descente, moins en montée, presque rien à l'arrêt. Marche écran éteint et en mode avion." : "Un point par minute, même écran éteint et en mode avion. Pour te repérer, en consommant peu.";
/* Sortie en cours alors que le téléphone a fermé l'enregistreur : on le dit, au lieu d'afficher « En cours ». */
function direCoupure(oui) { if (oui && window.Android?.traceVivante && !Android.traceVivante()) $("etatSuivi").textContent = "Enregistrement coupé par le téléphone. Ferme l'appli et rouvre-la pour continuer la même trace."; }

/* Sortie de plus de 800 points : allegerSortie est dans 165-import-gpx.js */

/* Relevés écrits par Trace.java : un au début, un par demi-heure, un à la fin. Entre deux relevés, la charge perdue est celle de TOUT le téléphone. */
function bilanBatterie(texte) {
  const l = texte.trim().split("\n").map(x => x.split(",")).filter(x => x.length === 15).map(x => ({ t: +x[0], quoi: x[1], rythme: x[2], charge: +x[3], pc: +x[4], branche: x[6] === "1", reveils: +x[8], ecran: +x[9], points: +x[11] })); if (l.length < 2) return null;
  const r = { nouveau: { mAh: 0, h: 0 }, ancien: { mAh: 0, h: 0 }, pc: l[0].pc - l[l.length - 1].pc, h: (l[l.length - 1].t - l[0].t) / 3600000, reprises: l.filter(x => x.quoi === "reprise").length, branche: l.some(x => x.branche), exact: l.every(x => x.charge > 0), ecartees: 0 };
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], h = (b.t - a.t) / 3600000, propre = r.exact && !a.branche && !b.branche && b.quoi !== "reprise" && h > .15 && b.ecran <= .2 * b.reveils;      // écran souvent allumé, ou téléphone branché : cette demi-heure ne dit rien sur le GPS
    if (propre) { r[b.rythme].mAh += (a.charge - b.charge) / 1000; r[b.rythme].h += h; } else r.ecartees++;
  }
  return r;
}
function montrerBatterie() {
  const d = $("resultatBatterie"), b = bilanBatterie(Android.traceBatterie()), oui = Android.traceEnEssai(), bouton = $("bEssaiBatterie"), l = []; bouton.textContent = oui ? "Essai prévu : toucher pour l'annuler" : "Faire l'essai à la prochaine sortie"; bouton.setAttribute("aria-pressed", oui);
  if (!b) return d.replaceChildren(el("p", "Pas encore de mesure.", "note"));
  l.push(el("p", "Dernière sortie : " + b.pc + " % de batterie en " + dureeHumaine(b.h * 3600000) + ", pour tout le téléphone." + (b.branche ? " Il a été branché : la mesure est faussée." : "") + (b.reprises ? " Enregistrement coupé puis repris " + b.reprises + " fois." : "")));
  for (const [cle, nom] of [["nouveau", "Nouveau rythme"], ["ancien", "Un point par minute"]]) if (b[cle].h) l.push(el("p", nom + " : " + Math.round(b[cle].mAh / b[cle].h) + " mAh par heure, sur " + dureeHumaine(b[cle].h * 3600000) + " écran éteint."));
  if (!b.exact) l.push(el("p", "Ce téléphone ne donne que le pourcentage.", "note")); const x = el("button", "Exporter les relevés"); x.onclick = () => Android.enregistrer("batterie.csv", Android.traceBatterie()); l.push(x); d.replaceChildren(...l);
}
if (rythmeAdapte()) { $("mesureBatterie").hidden = false; $("mesureBatterie").ontoggle = montrerBatterie; $("bEssaiBatterie").onclick = () => { Android.traceEssai(!Android.traceEnEssai()); montrerBatterie(); }; }
