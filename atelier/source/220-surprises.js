/* ======================================================================
   SURPRISES : pour rire, sans effet sur la carte ni sur les traces. L'animation laisse passer les doigts et s'arrête seule.
   Logo touché 5 fois, ou « aléa » dans la recherche : éboulement. « Aëla » : confettis aux couleurs de l'aléa. « Poudreuse » : il neige.
   ====================================================================== */
let toucherLogo = 0, minuterieLogo, surpriseEnCours = 0;
// Compté dès que le doigt se pose : un petit glissement ne fait plus rater le toucher
$("bLogo").oncontextmenu = e => e.preventDefault(); $("bLogo").onkeydown = e => { if (e.key === "Enter") $("bLogo").onpointerdown(); };
$("bLogo").onpointerdown = () => { clearTimeout(minuterieLogo); minuterieLogo = setTimeout(() => toucherLogo = 0, 4000); toucherLogo++; if (toucherLogo === 3 || toucherLogo === 4) dire(toucherLogo === 3 ? "Ça craque… encore 2." : "Ça bouge… encore 1."); if (toucherLogo >= 5) { toucherLogo = 0; surprise("blocs"); dire("Aléa rocheux : fort. Écartez-vous ! (Pour rire.)"); } };
function surpriseMot(q) {
  const m = sansAccent(q).trim();
  if (m.replace(/ +/g, " ") === lireSecret("wrp wrp")) blagueSecrete(); else if (m === "alea") { surprise("blocs"); dire("Tu cherchais plutôt Aëla ? (Pour rire.)"); } else if (m === "aela") blagueAela(); else if (m === "poudreuse") { surprise("neige"); dire("Si seulement ça marchait en vrai…"); }
}
function surprise(genre) {
  $("surprise")?.remove(); const k = el("canvas"), g = k.getContext("2d"), L = innerWidth, H = innerHeight, d = Math.min(2, devicePixelRatio), n = ++surpriseEnCours, hasard = (a, b) => a + Math.random() * (b - a);
  k.id = "surprise"; k.width = L * d; k.height = H * d; g.scale(d, d); document.body.append(k);
  const COUL = { blocs: ["#6d747c", "#8a8f94", "#5a6068", "#9b8f80"], confettis: ["#d7263d", "#f5822a", "#f7c325", "#3fae5a"], neige: ["#fff"], ballons: ["#d7263d", "#f5822a", "#f7c325", "#3fae5a", "#2f6fd0", "#a14bc9"] }[genre], ballons = genre === "ballons", neige = genre === "neige", blocs = genre === "blocs", duree = neige || ballons ? 7000 : 5000;
  const P = Array.from({ length: neige ? 110 : ballons ? 24 : blocs ? 26 : 90 }, () => { const t = neige ? hasard(2, 5) : blocs ? hasard(9, 30) : hasard(5, 9); return { x: hasard(0, L), y: hasard(neige ? -H : -H * .9, -30), vx: neige ? hasard(-15, 15) : hasard(-70, 70), vy: neige ? hasard(60, 130) : hasard(0, 120), t, a: hasard(0, 6), va: hasard(-4, 4), c: COUL[Math.floor(hasard(0, COUL.length))], f: Array.from({ length: 7 }, () => hasard(.72, 1.1)), r: 0 }; });
  if (ballons) for (const p of P) { p.t = hasard(17, 27); p.y = hasard(H + 40, H * 1.7); p.vy = hasard(-210, -130); p.vx = 0; p.va = 0; p.a = hasard(0, 6); }
  const debut = performance.now(); let avant = debut;
  const image = t => {
    if (n !== surpriseEnCours) return; const dt = Math.min(.04, (t - avant) / 1000), age = t - debut; avant = t; if (age > duree) return k.remove();
    g.clearRect(0, 0, L, H); g.globalAlpha = Math.min(1, (duree - age) / 800);
    for (const p of P) {
      if (ballons) { p.y += p.vy * dt; const x = p.x + Math.sin(t / 600 + p.a) * 9; g.strokeStyle = "#5a6068"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, p.y + p.t * 1.2); g.quadraticCurveTo(x + 7, p.y + p.t * 2.2, x, p.y + p.t * 3.2); g.stroke(); g.fillStyle = p.c; g.beginPath(); g.ellipse(x, p.y, p.t, p.t * 1.2, 0, 0, 7); g.fill(); g.fillStyle = "#fff7"; g.beginPath(); g.ellipse(x - p.t * .35, p.y - p.t * .45, p.t * .18, p.t * .3, .5, 0, 7); g.fill(); continue; }
      if (!neige) p.vy += (blocs ? 1100 : 260) * dt; p.x += p.vx * dt + (neige ? Math.sin(t / 700 + p.a) * .5 : 0); p.y += p.vy * dt; p.a += p.va * dt;
      if (blocs && p.y > H - p.t && p.vy > 0) { p.y = H - p.t; p.vy *= -.48; p.vx = p.vx * .8 + hasard(-40, 40); p.va *= .7; if (Math.abs(p.vy) < 60) { p.vy = 0; p.vx *= .5; p.va *= .4; } }
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.beginPath();
      if (neige) { g.arc(0, 0, p.t, 0, 7); g.shadowColor = "#1236"; g.shadowBlur = 3; } else if (blocs) p.f.forEach((f, i) => g.lineTo(Math.cos(i * .8976) * p.t * f, Math.sin(i * .8976) * p.t * f)); else g.rect(-p.t, -p.t / 2, p.t * 2, p.t);
      g.fill(); if (blocs) { g.fillStyle = "#fff3"; g.beginPath(); g.moveTo(0, 0); for (const i of [3, 4, 5]) g.lineTo(Math.cos(i * .8976) * p.t * p.f[i], Math.sin(i * .8976) * p.t * p.f[i]); g.fill(); } g.restore();
    }
    requestAnimationFrame(image);
  };
  requestAnimationFrame(image);
}
