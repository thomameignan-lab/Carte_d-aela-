/* TROIS DESSINS DE LA FORÊT D'HIVER. Le bouton n'est montré qu'en version d'essai (ESSAI_3D dans 040) ; sans lui, c'est toujours « cimes dessinées ».
   Cimes dessinées : chaque arbre est une petite tache avec son ombre, et le sol se voit entre les arbres. En 3D, là où le décor plante ses arbres, il ne reste que l'ombre à leur pied.
   Nouveau calcul : un sous-bois gris-vert uni ; la neige est comptée sur le seul sol que le satellite peut voir entre les arbres, donc une clairière brune peut devenir blanche.
   Ancien calcul : le même sous-bois, mais la neige est comptée sur toute la case, arbres compris. */
const DESSINS_FORET = { cimes: "cimes dessinées", nouveau: "nouveau calcul", ancien: "ancien calcul" };
const dessinForet = () => ESSAI_3D && !telechargement && DESSINS_FORET[reglages.dessinForet] ? reglages.dessinForet : "cimes";      // une zone qu'on télécharge garde toujours les cimes
const comparaisonForet = () => ESSAI_3D && navigator.onLine && !telechargement && reglages.dessinForet !== undefined;      // dès qu'on a touché au bouton, on redessine tout : les carrés d'une zone téléchargée peuvent être d'un autre dessin
/* En 3D : 1 si le sol doit seulement porter l'ombre des arbres du décor, 0 s'il doit montrer la forêt lui-même, entre les deux pour passer de l'un à l'autre.
   Un carré de zoom 16 est à moins de 2,3 km environ, et de zoom 15 à moins de 4 km : les distances où le décor plante des arbres (1,9 km en économie de données, 3,5 km sinon). */
function piedDesArbres(z) {
  const p = decor.parties.find(q => q.nom === "arbres"); if (!decor.actif || !p || p.eteinte || p.pret === false || decor.enDouble(p)) return 0;
  return z >= 16 ? 1 : z === 15 && !decor.econome() ? .6 : 0;
}
const boutonsForet = [], texteForet = () => "Forêt : " + (DESSINS_FORET[reglages.dessinForet] || DESSINS_FORET.cimes);
function boutonNeigeForet() {
  const b = el("button", texteForet()); b.className = "essaiForet"; boutonsForet.push(b);
  b.onclick = () => {
    if (telechargement) return dire("Attends la fin du téléchargement."); const l = Object.keys(DESSINS_FORET);
    garderReglage("dessinForet", l[(l.indexOf(dessinForet()) + 1) % l.length]); for (const x of boutonsForet) x.textContent = texteForet();
    carresHiver.clear(); finisHiver.clear();            // les carrés en mémoire sont de l'autre dessin
    cartes.photohiver?.couche.eachLayer(t => t.redraw()); if (carte3D && active("photohiver")) rhabiller3D();
  }; return b;
}
