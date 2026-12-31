/* ======================================================================
   2. PETITS OUTILS
   ====================================================================== */
const $ = id => document.getElementById(id);
// Mémoire du navigateur (peut être bloquée : l'outil marche alors sans mémoire)
const memoire = {
  lire(cle, defaut) { try { const v = JSON.parse(localStorage.getItem("skirando." + cle)) ?? defaut; return cle === "traces" ? deplierTraces(v) : v; } catch { return defaut; } },
  ecrire(cle, v) { 
    const formes = cle !== "traces" ? [v] : pliageRetenu ? [v, null] : [null];      // null : écriture courte des longues traces (voir 055). Elle attend que la copie de sécurité de l'ancienne version soit rangée, sauf si la place manque
    for (const f of formes) try { localStorage.setItem("skirando." + cle, JSON.stringify(f === null && cle === "traces" ? plierTraces(v) : f)); return true; } catch { /* forme suivante */ }
    return false;
  },
};
let minuterieMessage;
const sansAccent = t => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function dire(texte) {
  $("message").textContent = texte; $("message").hidden = false;
  clearTimeout(minuterieMessage); minuterieMessage = setTimeout(() => $("message").hidden = true, 5000);
}
// Pourquoi une source manque : le téléphone n'a pas de réseau, ou c'est elle qui ne répond pas
const souciReseau = (autre = "ne répond pas") => navigator.onLine ? autre : "pas de réseau";
// Nom trop long : on coupe le milieu, jamais la fin, car « (1) », « (fin) » ou une date y disent de quelle trace il s'agit
const couperMilieu = (nom, max) => { if (nom.length <= max) return nom; const fin = Math.min(nom.length, Math.floor(max * .4)); return nom.slice(0, max - fin - 1).trimEnd() + "…" + nom.slice(-fin); };
function poserNom(e, nom) {                             // sur une ligne : le début rétrécit selon la place, la fin reste entière
  const suite = nom.match(/(?: \([^()]*\))+$/)?.[0], n = nom.length > 20 ? Math.min(18, Math.max(8, suite?.length || 0)) : 0; e.replaceChildren(...(n ? [el("span", nom.slice(0, -n), "debutNom"), el("span", nom.slice(-n), "finNom")] : [nom])); e.title = nom;
}
const attendre = ms => new Promise(r => setTimeout(r, ms));
function el(balise, texte, classe) { const e = document.createElement(balise); if (texte != null) e.textContent = texte; if (classe) e.className = classe; return e; }

