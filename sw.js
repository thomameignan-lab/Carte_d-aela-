/* Garde l'appli sur l'iPhone : elle s'ouvre sans réseau. La page propose les nouvelles versions et les range ici quand on accepte. */
const RESERVE = "carte-aela-1", FICHIERS = ["./", "manifest.webmanifest", "icone-180.png", "icone-192.png", "icone-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(RESERVE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n !== RESERVE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const nom = u.pathname.slice(new URL(self.registration.scope).pathname.length);      // seuls les fichiers de l'appli passent par la réserve : l'APK et les mises à jour se téléchargent normalement
  if (nom !== "" && nom !== "index.html" && !FICHIERS.includes(nom)) return;
  if (u.search && e.request.mode !== "navigate") return;                                // la page va chercher une nouvelle version : directement sur le site
  const cle = e.request.mode === "navigate" ? "./" : e.request;
  e.respondWith((async () => {
    const c = await caches.open(RESERVE), garde = await c.match(cle);
    // La page change seulement quand on accepte la mise à jour. Exception : si elle n'a pas bien démarré la dernière fois, on la remplace d'office.
    if (cle === "./" && garde && await c.match("demarre")) { await c.delete("demarre"); return garde; }
    const neuf = fetch(cle === "./" ? new Request("./", { cache: "no-cache" }) : e.request).then(async r => { if (r.ok && !r.redirected) await c.put(cle, r.clone()); return r; });
    if (!garde) return neuf; e.waitUntil(neuf.catch(() => {})); return garde;
  })());
});
