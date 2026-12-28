/* ======================================================================
   4. REFUGES (source : refuges.info)
   ====================================================================== */
const groupeRefuges = L.layerGroup(), refugesVus = new Set();
const rRefuges = ligneCouche("refuges", "Refuges et cabanes", oui => { if (oui) { groupeRefuges.addTo(carte); chargerRefuges(); } else groupeRefuges.remove(); });
if (rRefuges.coche.checked) groupeRefuges.addTo(carte);
{ const l = el("p", null, "note"); l.textContent = Object.values(TYPES_REFUGE).map(t => t.lettre + " : " + t.nom.toLowerCase()).join(", ") + "."; $("reperes").append(l); }

function etatRefuges(texte, ko) { rRefuges.etat.textContent = texte; rRefuges.etat.classList.toggle("ko", !!ko); }
let demandeRefuges = 0;
async function chargerRefuges() {
  if (!carte.hasLayer(groupeRefuges)) return;
  if (carte.getZoom() < ZOOM_REFUGES) { etatRefuges("zoome pour charger"); return; }
  const numero = ++demandeRefuges, b = carte.getBounds();
  const zone = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(v => v.toFixed(3)).join(",");
  try {
    const r = await fetch("https://www.refuges.info/api/bbox?bbox=" + zone + "&type_points=" + Object.keys(TYPES_REFUGE).join(",") + "&nb_points=250&format=geojson&detail=simple&format_texte=texte");
    if (!r.ok) throw new Error(r.status);
    const recus = (await r.json()).features || [];
    recus.forEach(ajouterRefuge);
    if (numero === demandeRefuges) etatRefuges(recus.length >= 250 ? "liste partielle, zoome" : "");
  } catch { if (numero === demandeRefuges) etatRefuges(navigator.onLine ? "ne répond pas" : "hors ligne", navigator.onLine); }
}
function ajouterRefuge(f) {
  const p = f.properties, type = TYPES_REFUGE[p.type?.id];
  if (!type || refugesVus.has(p.id)) return;
  refugesVus.add(p.id);
  const pos = L.latLng(f.geometry.coordinates[1], f.geometry.coordinates[0]);
  L.marker(pos, { title: p.nom, autoPanOnFocus: false, icon: L.divIcon({ className: "", iconSize: [26, 26], html: `<div class="refuge" style="width:26px;height:26px;background:${type.couleur}">${type.lettre}</div>` }) })
    .bindPopup(() => {
      const d = el("div"); d.append(el("b", p.nom));
      const info = t => d.append(el("div", t));
      info(type.nom + (p.coord?.alt ? ", " + p.coord.alt + " m" : ""));
      if (p.etat?.valeur) { const e = el("div", "État : " + p.etat.valeur); e.style.cssText = "color:#c0182b;font-weight:600"; d.append(e); }
      if (p.places?.valeur != null) info("Places : " + p.places.valeur);
      const c = p.info_comp || {};
      for (const [cle, nom] of [["poele", "Poêle"], ["cheminee", "Cheminée"], ["couvertures", "Couvertures"], ["eau", "Eau à proximité"], ["manque_un_mur", "Manque un mur"]])
        if (c[cle]?.valeur) info(nom + " : " + String(c[cle].valeur).toLowerCase());
      if (/^https:\/\/www\.refuges\.info\//.test(p.lien || "")) { const a = el("a", "Fiche et commentaires récents"); a.href = p.lien; a.target = "_blank"; a.rel = "noopener"; d.append(a, el("br")); }
      const b = el("button", "Ajouter au tracé"); b.onclick = () => { carte.closePopup(); ajouterPoint(pos); }; d.append(b);
      return d;
    }, { autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 84] }).addTo(groupeRefuges);
}
carte.attributionControl.addAttribution("© IGN, refuges.info, OpenStreetMap");
let minuterieRefuges;
carte.on("moveend", () => { clearTimeout(minuterieRefuges); minuterieRefuges = setTimeout(chargerRefuges, 600); });
chargerRefuges();

