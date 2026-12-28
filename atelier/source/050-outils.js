/* ======================================================================
   2. PETITS OUTILS
   ====================================================================== */
const $ = id => document.getElementById(id);
// Mémoire du navigateur (peut être bloquée : l'outil marche alors sans mémoire)
const memoire = {
  lire(cle, defaut) { try { return JSON.parse(localStorage.getItem("skirando." + cle)) ?? defaut; } catch { return defaut; } },
  ecrire(cle, v) { try { localStorage.setItem("skirando." + cle, JSON.stringify(v)); return true; } catch { return false; } },
};
let minuterieMessage;
const sansAccent = t => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function dire(texte) {
  $("message").textContent = texte; $("message").hidden = false;
  clearTimeout(minuterieMessage); minuterieMessage = setTimeout(() => $("message").hidden = true, 5000);
}
const attendre = ms => new Promise(r => setTimeout(r, ms));
function el(balise, texte, classe) { const e = document.createElement(balise); if (texte != null) e.textContent = texte; if (classe) e.className = classe; return e; }

