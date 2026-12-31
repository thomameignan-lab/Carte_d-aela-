function retour() {
  if (infoOuverte) { fermerInfo(); return true; }
  if (!$("choixTracer").hidden) { fermerChoixTracer(); return true; }
  if ($("blague")) { fermerBlague(); return true; }
  if (dessinSorties) { annulerZoneSorties(); return true; }
  if (cadrage) { $("bZoneNon").click(); return true; }
  if (outilTrace && outilTrace.genre !== "fait") { fermerOutilTrace(); return true; }
  if (viseur?.fiche) { fermerFicheSommet(); return true; }
  if (viseur && boutonsMasques()) { masquerBoutons(false); return true; }
  if (viseur && optionsOuvertes()) { ouvrirOptions(false); return true; }
  if (viseur) { quitterViseur(); return true; }
  if (!$("detailTopo").hidden && !$("pSorties").hidden && $("panneau").classList.contains("ouvert")) { fermerTopo(); return true; }
  if ($("panneau").classList.contains("ouvert") && !$("bRetourTitre").hidden) { $("bRetourTitre").click(); return true; }
  if (bande.ouverte) { fermerBande(); return true; }
  if ($("panneau").classList.contains("ouvert")) { fermerOuBande(); return true; }
  if (document.querySelector(".leaflet-popup")) { carte.closePopup(); return true; }
  if (legendeVisible()) { basculerLegende(false); return true; }
  if (fermerListeNeige()) return true;
  if (retourCarteOu()) return true;
  if (attenteViseur) { abandonnerViseur(); return true; }
  if (revenirFicheCarte()) return true;
  if (retourSorties()) return true;
  if (!$("vue3D").hidden) { if (carte3D && enDessin) basculerDessin(false); else fermer3D(); return true; }
  if (enDessin) { basculerDessin(false); return true; }
  return false;
}

if (!MOBILE.matches) { let m; const v = () => { clearTimeout(m); m = setTimeout(() => $("pCartes").hidden || dessinerVignettes(), 1200); }; carte.on("moveend", v); v(); }

/* Mise à jour sans réinstaller : la coquille Android vérifie la signature du fichier, le range et relance l'appli */
if (window.Android?.installer) { $("blocMaj").hidden = false; $("bMaj").onclick = () => $("fichierMaj").click();
  $("fichierMaj").onchange = async () => { const f = $("fichierMaj").files[0]; $("fichierMaj").value = ""; if (!f) return; if (f.size > 2e7) return dire("Ce n'est pas un fichier de mise à jour."); const souci = window.Android.installer(await f.text()); dire(souci || "Mise à jour installée. L'appli redémarre."); }; }

/* Mise à jour proposée : on demande au site s'il y a plus récent, on l'annonce, et rien ne s'installe sans accord.
   L'annonce attend la fin d'un tracé, d'un GPS allumé, d'un téléchargement ou de la 3D. « Plus tard » : on en reparle le lendemain.
   Android : la page est téléchargée d'avance, puis vérifiée par la coquille. iPhone et web : elle est rangée dans la réserve du navigateur, puis l'appli se recharge. */
let majPrete = null, majVue = 0;
const versionWeb = !window.Android && !!window.IPhone && "serviceWorker" in navigator && "caches" in window;
const majPossible = () => majPrete && !enDessin && !gps.actif && !telechargement && !cadrage && !dessinSorties && $("vue3D").hidden && !$("blague") && !$("aInstaller");
async function chercherMaj() {
  if (!SITE_MAJ || !(window.Android?.installer || versionWeb) || !navigator.onLine || majPrete || Date.now() - majVue < 3600000) return annoncerMaj(); majVue = Date.now();
  try {
    const v = await (await fetch((versionWeb ? "" : SITE_MAJ) + "version.json?" + majVue, { cache: "no-store" })).json(); if (!(v.code > CODE_VERSION)) { $("etatMaj").hidden = false; $("etatMaj").textContent = "À jour. Vérifié à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + "."; return; }
    const rep = await fetch(versionWeb ? "./?maj=" + v.code : SITE_MAJ + "Preparation_ski_rando.html?" + v.code, { cache: "no-store" }); if (!rep.ok) return; const page = await rep.text();
    if (page.length > 2e7 || !page.slice(-2000).includes("<!--maj:" + v.code + ":") && !(versionWeb && page.includes("CODE_VERSION = " + v.code + ";"))) return; majPrete = { page, code: v.code, version: v.version, quoi: String(v.quoi || "").slice(0, 600).split("|").map(x => x.trim()).filter(Boolean).slice(0, 8) };      // la coquille vérifie ensuite la signature : un fichier étranger est refusé
    $("blocMaj").hidden = $("etatMaj").hidden = false; $("etatMaj").textContent = "Version " + v.version + " disponible. " + majPrete.quoi.join(" "); $("bMaj").textContent = "Installer la version " + v.version; $("bMaj").onclick = installerMaj; annoncerMaj();
  } catch { majVue = 0; }                                          // pas de réseau ou site en panne : on réessaiera, l'appli marche comme avant
}
function annoncerMaj() {
  const tard = memoire.lire("majPlusTard", null), oui = majPossible() && !(tard?.code === majPrete.code && Date.now() < tard.jusque); $("annonceMaj").hidden = !oui; if (!oui) return;
  $("titreMaj").textContent = "Version " + majPrete.version + " disponible"; $("quoiMaj").replaceChildren(...majPrete.quoi.map(x => el("li", x))); $("quoiMaj").hidden = !majPrete.quoi.length;
}
$("bMajOui").onclick = installerMaj; $("bMajTard").onclick = () => { memoire.ecrire("majPlusTard", { code: majPrete.code, jusque: Date.now() + 86400000 }); annoncerMaj(); dire("D'accord. Elle reste disponible dans ⚙ Réglages."); };
async function installerMaj() {
  if (enDessin || gps.actif || telechargement) return dire("Termine d'abord ce qui est en cours : l'appli va redémarrer.");
  const { page } = majPrete; $("annonceMaj").hidden = true;
  if (versionWeb) { try { await (await caches.open("carte-aela-1")).put("./", new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } })); location.reload(); } catch { dire("La mise à jour n'a pas pu être rangée. Réessaie plus tard."); } return; }
  const souci = window.Android.installer(page); majPrete = null; if (souci) { dire(souci); $("etatMaj").hidden = true; } else dire("Mise à jour installée. L'appli redémarre.");
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) chercherMaj(); }); setInterval(() => { if (majPrete && !document.hidden) annoncerMaj(); }, 5000);
setTimeout(chercherMaj, 8000);
{ const avant = memoire.lire("version", ""); if (avant !== VERSION) { memoire.ecrire("version", VERSION); if (window.Android && (avant || traces.length)) setTimeout(() => dire("Carte d’Aëla est passée en version " + VERSION + "."), 1500); } }

