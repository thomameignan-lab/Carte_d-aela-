/* ======================================================================
   8. GPX : export et import
   ====================================================================== */
const xml = t => t.replace(/[<>&"']/g, c => "&#" + c.charCodeAt(0) + ";");
const ESPACE_GPX = "https://thoma.fr/ski-rando";                    // sert seulement à noter la couleur dans le GPX, les autres logiciels l'ignorent
const pisteGPX = (nom, couleur, liste) => "<trk><name>" + xml(nom) + '</name><extensions><couleur xmlns="' + ESPACE_GPX + '">' + couleur + "</couleur></extensions><trkseg>\n" +
  liste.map(p => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">${p.z != null ? "<ele>" + p.z.toFixed(1) + "</ele>" : ""}${p.t ? "<time>" + new Date(p.t).toISOString().slice(0, 19) + "Z</time>" : ""}</trkpt>`).join("\n") + "\n</trkseg></trk>\n";
function enregistrerGPX(nom, pistes) {
  const fichier = (nom.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/ +/g, "_") || "Traces") + ".gpx";
  const texte = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Carte d’Aëla" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>' + xml(nom) + "</name></metadata>\n" + pistes.join("") + "</gpx>\n";
  if (window.Android) return window.Android.enregistrer(fichier, texte);     // dans l'appli Android, c'est elle qui enregistre
  if (window.IPhone) return window.IPhone.partager(fichier, texte);          // version iPhone : la feuille de partage d'Apple
  const a = el("a"); a.href = URL.createObjectURL(new Blob([texte], { type: "application/gpx+xml" })); a.download = fichier;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
let exportEnCours = false;
async function exporterTraces(nom, liste) {           // une ou plusieurs traces dans un seul fichier, avec leurs altitudes
  liste = liste.filter(t => t.points.length > 1); if (!liste.length) return dire("Aucune trace à exporter."); if (exportEnCours) return dire("Un export est déjà en cours.");
  exportEnCours = true; const pistes = []; let sans = 0;
  try {
    for (const [i, t] of liste.entries()) {
      if (liste.length > 1) dire("Altitudes : trace " + (i + 1) + " sur " + liste.length + "…"); let pr = t === ouverte && profil.length ? profil : echantillonner(geometrie(t.points));
      if (pr !== profil) { let trop = false; const m = attendre(30000).then(() => { trop = true; }); await Promise.race([remplirAltitudes(pr, () => trop).catch(() => {}), m]); if (pr.some(p => p.z == null)) { sans++; pr = geometrie(t.points).map(p => ({ lat: p[0], lon: p[1] })); } }
      const q = sortieDe(t); if (q) pr = (pr[0].z != null && pr[0].d != null && vraisPoints(pr, q)) || q.map(p => ({ lat: p[0], lon: p[1], t: p[3] }));      // sortie enregistrée : les vrais points, avec leur heure
      pistes.push(pisteGPX(t.nom || "Sans nom", t.couleur, pr));
    }
    enregistrerGPX(nom, pistes); dire((liste.length > 1 ? liste.length + " traces dans un GPX" : "GPX prêt") + (sans ? ", dont " + sans + " sans altitudes." : "."));
  } finally { exportEnCours = false; }
}
$("bExport").onclick = () => {
  const liste = profil.length ? profil : geometrie(points).map(p => ({ lat: p[0], lon: p[1] })), nom = $("nom").value.trim() || "Trace ski de rando";
  enregistrerGPX(nom, [pisteGPX(nom, ouverte.couleur, liste)]); if (!window.Android && !window.IPhone) dire(profil.length ? "GPX exporté dans les téléchargements." : "GPX exporté, mais sans les altitudes.");
};
$("bImport").onclick = () => $("fichier").click();
$("fichier").onchange = e => { const l = [...e.target.files]; e.target.value = ""; importerGPX(l); };
async function importerGPX(fichiers) {                             // chaque élément a un nom et un texte, comme un fichier
  let n = 0, alleges = 0, derniere;
  for (const f of fichiers) {
    const doc = new DOMParser().parseFromString(await f.text(), "text/xml"), base = f.name.replace(/\.gpx$/i, "");
    let blocs = [...doc.getElementsByTagNameNS("*", "trk")].map(t => [t, "trkpt"]); if (!blocs.length) blocs = [...doc.getElementsByTagNameNS("*", "rte")].map(t => [t, "rtept"]);
    let dossier = null;                               // un fichier de plusieurs traces devient un dossier
    for (const [bloc, balise] of blocs) {
      const lus = [...bloc.getElementsByTagNameNS("*", balise)].map(p => [parseFloat(p.getAttribute("lat")), parseFloat(p.getAttribute("lon"))]).filter(p => p.every(Number.isFinite));
      if (lus.length < 2) continue;
      // Allègement : on augmente la tolérance jusqu'à passer sous MAX_POINTS_GPX
      let garde = lus;
      if (lus.length > MAX_POINTS_GPX) {
        const plans = lus.map(p => carte.project(p, 18)); alleges++;
        for (let tol = 2; garde.length > MAX_POINTS_GPX; tol *= 1.4) garde = L.LineUtil.simplify(plans, tol).map(p => { const q = carte.unproject(p, 18); return [q.lat, q.lng]; });
      }
      const titre = [...bloc.children].find(x => x.localName === "name")?.textContent.trim();
      derniere = creerTrace(blocs.length > 1 && titre ? titre : base, garde); n++;
      const c = bloc.getElementsByTagNameNS(ESPACE_GPX, "couleur")[0]?.textContent; if (/^#[0-9a-f]{6}$/i.test(c || "")) derniere.couleur = c;
      if (blocs.length > 1) derniere.dossier = (dossier ||= creerDossier([...(doc.querySelector("metadata")?.children || [])].find(x => x.localName === "name")?.textContent.trim() || base)).id;
    }
  }
  if (!n) { dire("Aucune trace trouvée."); return false; }
  ouvrirTrace(derniere); if (n > 1) cadrer(traces.filter(t => t.visible));
  dire((n > 1 ? n + " traces importées" : "Trace importée") + (alleges ? ", points allégés." : ".")); return true;
}

