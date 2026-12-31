/* ======================================================================
   18. NEIGE ET PLUIE TOMBÉES : la limite gratuite d'Open-Meteo, comptée ici pour toute l'appli
   Les valeurs sont demandées dans 331, la carte est dessinée dans 333.
   ====================================================================== */
const POINTS_PAR_DEMANDE = 40, POINTS_PAR_MINUTE = 400, DUREE_CUMUL = 3 * 3600000;      // Open-Meteo compte chaque point comme une demande : 600 par minute et 5 000 par heure au plus ; valeurs gardées 3 h
const pointsCumul = new Map(), memoireCumul = reserve.lire("fichiers", "cumul").then(l => { for (const [k, v] of l || []) if (Date.now() - v.quand < DUREE_CUMUL) pointsCumul.set(k, v); }).catch(() => {});      // relevés gardés, remplis et relus par 331
let pauseCumul = 0; const envois = [];                               // [heure, nombre de points] de la dernière minute
// Secondes à attendre avant de pouvoir demander n points sans dépasser la limite gratuite
function attenteCumul(n) { const m = Date.now(); while (envois.length && m - envois[0][0] > 60000) envois.shift(); let reste = envois.reduce((a, e) => a + e[1], 0) + n - POINTS_PAR_MINUTE, fin = m; for (const [q, k] of envois) { if (reste <= 0) break; reste -= k; fin = q + 60000; } return Math.ceil(Math.max(fin - m, pauseCumul - m, 0) / 1000); }
