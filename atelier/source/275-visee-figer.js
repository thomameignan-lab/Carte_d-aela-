/* ======================================================================
   14g. VISÉE : FIGER LA VUE
   « Figer » garde l'image et la direction du moment. On peut alors baisser le téléphone, zoomer et se déplacer dans l'image, et toucher les noms.
   « Reprendre » rallume l'appareil photo et suit de nouveau le téléphone. Rien n'est enregistré.
   v.fixe : { axes, angle, l, h, long, image, tl, th } pendant que la vue est figée. axes, angle : direction et sens du téléphone ; l, h : écran à cet instant ;
   image : la toile qui remplace la vidéo (appareil photo seulement) ; tl, th : taille de la vidéo.
   ====================================================================== */
const FIGE_MAXI = 8e6;                                               // points de l'image figée : au-delà, la mémoire du téléphone souffre

function accorderFiger() {                                           // le bouton dit ce qu'il va faire
  const b = $("bFiger"), oui = !!viseur?.fixe; b.setAttribute("aria-pressed", oui); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (oui ? '<path d="M8 5l11 7-11 7z"/>' : '<path d="M8.5 5v14M15.5 5v14"/>') + "</svg><span>" + (oui ? "Reprendre" : "Figer") + "</span>";
}
accorderFiger();
function oublierImage(v) { const a = v?.fixe; if (a?.image) { a.image.remove(); a.image = null; } }

// Longueur d'écran qui correspond au champ de l'objectif. Figée, l'image garde son échelle même si on tourne le téléphone
const agrandie = (a, w, h) => Math.max(w / a.tl, h / a.th);          // la vidéo couvre tout l'écran
const longEcran = (v, w, h) => v.fixe?.image ? Math.max(v.fixe.l, v.fixe.h) * agrandie(v.fixe, w, h) / agrandie(v.fixe, v.fixe.l, v.fixe.h) : Math.max(w, h);
// De combien on peut se déplacer sans sortir de l'image, en points d'écran à x1 : toute l'image, y compris ce que l'écran coupait sur les côtés
function bornesFigees(v) { const a = v.fixe, k = $("panorama"), w = k.clientWidth, h = k.clientHeight; if (!a.image) return [1e9, 1e9]; const e = agrandie(a, w, h) / (v.zoomCam || 1), z = v.zoom || 1; return [Math.max(0, a.tl * e - w / z) / 2, Math.max(0, a.th * e - h / z) / 2]; }
function placerImageFigee(v, x, y) { const a = v.fixe, k = $("panorama"), e = agrandie(a, k.clientWidth, k.clientHeight), s = a.image.style; s.width = a.tl * e + "px"; s.height = a.th * e + "px"; s.transform = "translate(-50%,-50%) translate(" + x + "px," + y + "px) scale(" + (v.zoom || 1) / (v.zoomCam || 1) + ")"; }

// Téléphone tourné pendant que l'image est figée : elle reprend toute la place, et on regarde toujours le même endroit
function recadrerImage(v, w, h) { const a = v.fixe, e = agrandie(a, w, h), r = e / (a.e || agrandie(a, a.l, a.h)), o = v.loupe; a.e = e; if (o) { delete o.voulu; o.x *= r; o.y *= r; } montrerZoom(v); }

function figerViseur(oui) {
  const v = viseur; if (!v?.pret || oui === !!v.fixe || oui && v.prise) return;
  if (oui) {
    const c = $("camera"), k = $("panorama"); if (v.photo && !c.videoWidth) return dire("L'appareil photo s'ouvre. Réessaie dans un instant.");
    v.fixe = { axes: v.fige = axesPour(v), angle: screen.orientation?.angle || 0, l: k.clientWidth, h: k.clientHeight };
    if (v.photo) { const i = toileDe(c, c.videoWidth, c.videoHeight); Object.assign(v.fixe, { image: i, tl: i.width, th: i.height }); i.id = "imageFigee"; c.after(i); affinerImage(v, v.fixe, i).catch(() => {}); }
    if (v.photo && v.loupe?.voulu) delete v.loupe.voulu; $("aideViseur").textContent = v.photo ? "Image figée. Zoome, puis glisse pour te déplacer." : "Vue figée. Glisse pour regarder autour.";
  } else {
    const photo = v.photo; oublierImage(v); v.fixe = v.fige = v.loupe = null; v.passe = []; v.zoom = 1; tourLoupe++;
    if (photo) { eteindrePhoto(); allumerPhoto(); } else $("aideViseur").textContent = v.capteur ? AIDE_VISEUR : SANS_BOUSSOLE;
  }
  accorderFiger(); listerDispositions(); montrerZoom(v); tournerViseur();
}
/* Une vraie photo, plus fine que la vidéo, remplace l'image figée une seconde plus tard si on la retrouve à la même place. Ensuite l'appareil photo s'éteint : figer économise la batterie. */
async function affinerImage(v, a, video) {
  const piste = fluxCamera?.getVideoTracks()[0], bon = () => viseur === v && v.fixe === a && a.image === video; try {
    const photo = piste && await photoPleine(piste).catch(() => null); if (!photo) return; if (!bon() || photo.width * photo.height < a.tl * a.th * 1.2) return photo.close?.();
    const e = Math.min(1, Math.sqrt(PHOTO_MAXI / (photo.width * photo.height))), grande = toileDe(photo, Math.round(photo.width * e), Math.round(photo.height * e)); photo.close?.(); await pause(0); const r = raccorderImages(video, grande); if (!r || !bon()) return;
    const n = Math.max(1, Math.min(r.s, Math.sqrt(FIGE_MAXI / (a.tl * a.th)))), t = document.createElement("canvas"); t.width = Math.round(a.tl * n); t.height = Math.round(a.th * n); const g = t.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(video, 0, 0, t.width, t.height);
    g.translate(t.width / 2, t.height / 2); g.scale(n / r.s, n / r.s); g.rotate(-r.a); g.translate(-grande.width / 2 - r.tx, -grande.height / 2 - r.ty); g.drawImage(grande, 0, 0);      // la photo, remise à la place de la vidéo : la crête et les noms restent justes
    t.id = "imageFigee"; video.replaceWith(t); a.image = t; montrerZoom(v);
  } finally { if (viseur === v && v.fixe === a && v.photo) { fluxCamera?.getTracks().forEach(t => t.stop()); fluxCamera = null; } }
}
