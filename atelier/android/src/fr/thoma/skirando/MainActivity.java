package fr.thoma.skirando;

import android.app.Activity;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.*;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.*;
import java.io.*;
import java.net.*;
import java.util.*;

/** Coquille Android : elle affiche assets/page.html, ou la mise à jour reçue ensuite. Tout l'outil est dans cette page, rien à changer ici en temps normal. */
public class MainActivity extends Activity {
  private static final String PAGE = "file:///android_asset/index.html";
  private static final int OUVRIR = 1, ENREGISTRER = 2, AVIS = 77;
  private WebView web; private volatile int vraieVue = 0;
  private ValueCallback<Uri[]> attente;   // import GPX en cours
  private String gpx;                     // export GPX en cours

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().setStatusBarColor(0xFF14202E);
    web = new WebView(this) {                          // pendant un téléchargement, la page se croit toujours à l'écran : sinon Android ralentit puis arrête ses calculs
      @Override protected void onWindowVisibilityChanged(int v) { vraieVue = v; super.onWindowVisibilityChanged(Telechargement.actif ? VISIBLE : v); }
    };
    WebSettings r = web.getSettings();
    r.setJavaScriptEnabled(true);
    r.setDomStorageEnabled(true);                    // garde les sorties enregistrées
    r.setAllowUniversalAccessFromFileURLs(true);     // la page locale peut interroger l'IGN et refuges.info
    r.setTextZoom(100);
    web.addJavascriptInterface(new Pont(), "Android");
    try { android.net.http.HttpResponseCache.install(new File(getCacheDir(), "osm"), 100L << 20); } catch (IOException e) { /* sans mémoire, on redemande */ }
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
        return "GET".equals(q.getMethod()) && NOMMES.contains(q.getUrl().getHost()) ? demander(q.getUrl().toString()) : null;
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        if (url.startsWith("https://")) lancer(new Intent(Intent.ACTION_VIEW, Uri.parse(url)), 0);
        return true;                                 // les sites s'ouvrent dans le navigateur, jamais ici
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      /** La page demande la caméra (viser un sommet) : seulement l'image, jamais le micro. */
      @Override public void onPermissionRequest(final PermissionRequest q) { runOnUiThread(new Runnable() { public void run() {
        if (!Arrays.asList(q.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { q.deny(); return; }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) q.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else { camera = q; requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA); }
      } }); }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (attente != null) attente.onReceiveValue(null);
        attente = cb;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT);
        i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*");
        if (!lancer(i, OUVRIR)) { attente = null; return false; }
        return true;
      }
    });
    setContentView(web);
    web.loadUrl(PAGE);
    // Filet de sécurité : si la page n'a pas démarré en 15 s, on ouvre directement celle de l'APK
    web.postDelayed(new Runnable() { public void run() { if (!demarree) web.loadUrl("file:///android_asset/page.html"); } }, 15000);
  }
  private volatile boolean demarree = false;

  /** Bouton Retour : la page ferme d'abord ce qui est ouvert ; sinon l'appli se ferme. */
  @Override public void onBackPressed() {
    web.evaluateJavascript("retour()", new ValueCallback<String>() {
      @Override public void onReceiveValue(String r) { if (!"true".equals(r)) { if (Telechargement.actif) moveTaskToBack(true); else finish(); } }
    });
  }

  /** Les serveurs d'OpenStreetMap demandent que l'appli donne son nom. Une page ne peut pas le faire : ces demandes passent par ici. */
  private static final List<String> NOMMES = Arrays.asList("overpass-api.de", "overpass.private.coffee", "tile.openstreetmap.org", "tile.opentopomap.org", "api.camptocamp.org", "skitour.fr");
  private static final String NOM = "SkiDeRando (appli Android personnelle)";
  private static WebResourceResponse demander(String url) {
    String cle = null;                                   // la clé Skitour quitte l'adresse et part en en-tête, vers Skitour seulement
    if (url.startsWith("https://skitour.fr/api/")) { cle = Uri.parse(url).getQueryParameter("cle"); url = url.replaceAll("&cle=[^&]*", ""); }
    Map<String, String> enTetes = new HashMap<>(); enTetes.put("Access-Control-Allow-Origin", "*");
    try {
      HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
      c.setRequestProperty("User-Agent", NOM); c.setRequestProperty("Accept", "*/*");
      if (cle != null) { c.setRequestProperty("cle", cle); c.setUseCaches(false); }
      c.setConnectTimeout(10000); c.setReadTimeout(30000);
      int code = c.getResponseCode(); String type = c.getContentType(); InputStream s = code < 400 ? c.getInputStream() : c.getErrorStream();
      if (code >= 300 && code < 400) throw new IOException("redirection");
      return new WebResourceResponse(type == null ? "application/octet-stream" : type.split(";")[0].trim(), "utf-8", code, code == 200 ? "OK" : "Erreur", enTetes, s == null ? new ByteArrayInputStream(new byte[0]) : s);
    } catch (Exception e) {
      return new WebResourceResponse("text/plain", "utf-8", 504, "Pas de reponse", enTetes, new ByteArrayInputStream(new byte[0]));
    }
  }

  private boolean lancer(Intent i, int code) {
    try { if (code == 0) startActivity(i); else startActivityForResult(i, code); return true; }
    catch (Exception e) { dire("Aucune application du téléphone ne peut faire cela."); return false; }
  }
  private void dire(String t) { android.widget.Toast.makeText(this, t, android.widget.Toast.LENGTH_LONG).show(); }

  // ---- Mise à jour sans réinstaller : une page signée remplace celle de l'APK
  private File maj() { return new File(getFilesDir(), "page.html"); }
  private android.content.SharedPreferences notes() { return getSharedPreferences("maj", MODE_PRIVATE); }
  private int codeApk() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return Integer.MAX_VALUE; } }
  @SuppressWarnings("deprecation") private int codeSigne(byte[] page) {
    try { return Maj.verifier(page, Maj.cle(getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES).signatures[0].toByteArray())); } catch (Exception e) { return -1; }
  }
  /** Page à afficher : la mise à jour si elle est plus récente que l'APK et bien signée, sinon celle de l'APK. */
  private String choisirPage() throws IOException {
    File f = maj();
    if (f.exists()) {
      int essais = notes().getInt("essais", 0); byte[] p = Maj.lire(new FileInputStream(f));
      if (essais < 2 && codeSigne(p) > codeApk()) { notes().edit().putInt("essais", essais + 1).commit(); return new String(p, "UTF-8"); }
      f.delete(); notes().edit().putInt("essais", 0).commit();          // dépassée, abîmée, ou deux démarrages ratés de suite : on revient à la page de l'APK
    }
    return new String(Maj.lire(getAssets().open("page.html")), "UTF-8");
  }

  /** Appelé par la page (bouton Exporter en GPX). */
  private class Pont {
    @JavascriptInterface public String page() { try { return choisirPage(); } catch (IOException e) { return "<h1>Page illisible : réinstalle l'appli.</h1>"; } }
    @JavascriptInterface public void pret() { demarree = true; notes().edit().putInt("essais", 0).apply(); }
    /** Rend un texte vide si tout va bien, sinon la raison du refus. */
    @JavascriptInterface public String installer(String page) {
      try {
        byte[] p = page.getBytes("UTF-8"); int code = codeSigne(p), actuel = codeApk();
        if (code < 0) return "Ce fichier n'est pas une mise à jour valable.";
        if (maj().exists()) actuel = Math.max(actuel, codeSigne(Maj.lire(new FileInputStream(maj()))));
        if (code <= actuel) return code == actuel ? "Cette version est déjà installée." : "Ce fichier est plus ancien que ton appli.";
        File t = new File(getFilesDir(), "page.tmp"); try (OutputStream s = new FileOutputStream(t)) { s.write(p); }
        if (!t.renameTo(maj())) return "La mise à jour n'a pas pu être enregistrée.";
        notes().edit().putInt("essais", 0).commit();
        web.postDelayed(new Runnable() { public void run() { web.loadUrl(PAGE); } }, 1200);
        return "";
      } catch (Exception e) { return "La mise à jour n'a pas pu être enregistrée."; }
    }
    /** Trace enregistrée écran éteint (Trace.java). Démarrer efface la trace précédente : la page l'a déjà rangée. */
    @JavascriptInterface public void tracer(final boolean oui) { runOnUiThread(new Runnable() { public void run() { if (oui) demarrerTrace(true); else { Trace.notes(MainActivity.this).edit().putBoolean("actif", false).commit(); stopService(new Intent(MainActivity.this, Trace.class)); } } }); }
    /** Place libre sur le téléphone, en octets (texte : un nombre trop grand pour un entier). */
    @JavascriptInterface public String placeLibre() { return String.valueOf(getFilesDir().getUsableSpace()); }
    @JavascriptInterface public void viderCache() { runOnUiThread(new Runnable() { public void run() { web.clearCache(true); } }); }
    /** Téléchargement d'une zone : un texte pour la notification, vide quand c'est fini. */
    @JavascriptInterface public void telecharger(final String texte) { runOnUiThread(new Runnable() { public void run() {
      if (texte != null && texte.length() > 0) {
        if (!Telechargement.actif && android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED && !Trace.notes(MainActivity.this).getBoolean("avis", false)) { Trace.notes(MainActivity.this).edit().putBoolean("avis", true).commit(); requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, AVIS); }
        Telechargement.montrer(MainActivity.this, texte);
      } else { Telechargement.actif = false; web.postDelayed(new Runnable() { public void run() { if (!Telechargement.actif) stopService(new Intent(MainActivity.this, Telechargement.class)); } }, 1500); if (vraieVue != View.VISIBLE) web.dispatchWindowVisibilityChanged(vraieVue); }
    } }); }
    @JavascriptInterface public boolean traceActive() { return Trace.notes(MainActivity.this).getBoolean("actif", false); }
    @JavascriptInterface public String traceTexte() { return Trace.lire(MainActivity.this); }
    @JavascriptInterface public void traceEffacer() { if (!traceActive()) Trace.effacer(MainActivity.this); }
    /** Faux si le téléphone a coupé l'enregistrement et qu'il n'a pas pu repartir. */
    @JavascriptInterface public boolean traceVivante() { return Trace.vivant; }
    /** Mesure de la batterie : relevés de la dernière sortie, et essai qui alterne ancien et nouveau rythme (pris en compte à la sortie suivante). */
    @JavascriptInterface public String traceBatterie() { try { File f = Trace.fichierBatterie(MainActivity.this); return f.exists() ? new String(Maj.lire(new FileInputStream(f)), "UTF-8") : ""; } catch (IOException e) { return ""; } }
    @JavascriptInterface public boolean traceEnEssai() { return Trace.notes(MainActivity.this).getBoolean("essai", false); }
    @JavascriptInterface public void traceEssai(boolean oui) { Trace.notes(MainActivity.this).edit().putBoolean("essai", oui).commit(); }
    @JavascriptInterface public void gps(final boolean oui) { runOnUiThread(new Runnable() { public void run() { voulu = oui; if (oui) allumerGps(true); else eteindreGps(); } }); }
    /** FACULTATIF. Photo prise par la page : un JPEG en base64, rangé dans la galerie (Images / Carte d'Aëla). Rend un texte vide si tout va bien, « ancien » si ce téléphone est trop vieux (avant Android 10) : la page prend alors l'autre chemin. */
    @JavascriptInterface public String enregistrerImage(String nom, String base64) {
      if (android.os.Build.VERSION.SDK_INT < 29) return "ancien";
      android.content.ContentResolver r = getContentResolver(); Uri u = null;
      try {
        byte[] o = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
        android.content.ContentValues v = new android.content.ContentValues();
        v.put("_display_name", nom); v.put("mime_type", "image/jpeg"); v.put("relative_path", "Pictures/Carte d'Aëla"); v.put("is_pending", 1);
        u = r.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        try (OutputStream s = r.openOutputStream(u)) { s.write(o); }
        v.clear(); v.put("is_pending", 0); r.update(u, v, null, null); return "";
      } catch (Exception e) { if (u != null) try { r.delete(u, null, null); } catch (Exception x) { /* tant pis */ } return "La photo n'a pas pu être enregistrée."; }
    }
    @JavascriptInterface public void enregistrer(final String nom, final String texte) {
      runOnUiThread(new Runnable() { public void run() {
        gpx = texte;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("application/octet-stream"); i.putExtra(Intent.EXTRA_TITLE, nom);
        lancer(i, ENREGISTRER);
      }});
    }
  }

  // ---- Ma position : GPS du téléphone, seulement quand l'appli est à l'écran
  private static final int POSITION = 3;
  private boolean voulu = false, ecoute = false;
  private Location derniere;
  private final LocationListener oreille = new LocationListener() {
    @Override public void onLocationChanged(Location l) {
      // le réseau donne une position grossière : on l'ignore si le GPS a répondu il y a moins de 20 s
      if (derniere != null && LocationManager.GPS_PROVIDER.equals(derniere.getProvider()) && !LocationManager.GPS_PROVIDER.equals(l.getProvider()) && l.getTime() - derniere.getTime() < 20000) return;
      derniere = l;
      web.evaluateJavascript(String.format(Locale.US, "gpsRecu(%.6f,%.6f,%.1f,%d)", l.getLatitude(), l.getLongitude(), l.hasAccuracy() ? l.getAccuracy() : 50f, l.getTime()), null);
    }
    @Override public void onStatusChanged(String f, int e, Bundle b) {}
    @Override public void onProviderEnabled(String f) {}
    @Override public void onProviderDisabled(String f) {}
  };
  private void allumerGps(boolean demander) {
    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      if (demander) requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, POSITION);
      return;
    }
    if (ecoute) return;
    LocationManager g = (LocationManager) getSystemService(LOCATION_SERVICE); int sources = 0;
    for (String f : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) try {
      if (g.isProviderEnabled(f)) { g.requestLocationUpdates(f, 2000, 0, oreille); sources++; }
    } catch (SecurityException | IllegalArgumentException e) { /* source absente ou position précise refusée */ }
    ecoute = sources > 0;
    if (!ecoute) { voulu = false; web.evaluateJavascript("gpsRefuse('Active la localisation du téléphone, puis recommence.')", null); }
  }
  private void eteindreGps() { ((LocationManager) getSystemService(LOCATION_SERVICE)).removeUpdates(oreille); ecoute = false; derniere = null; }
  private static final int TRACE = 4, CAMERA = 5;
  private void demarrerTrace(boolean demander) {
    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      if (demander) requestPermissions(android.os.Build.VERSION.SDK_INT >= 33 ? new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, "android.permission.POST_NOTIFICATIONS"} : new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, TRACE);
      else traceRefusee("Position précise refusée. Autorise-la dans les réglages Android de l\u2019appli.");
      return;
    }
    if (demander && android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED && !Trace.notes(this).getBoolean("avis", false)) { Trace.notes(this).edit().putBoolean("avis", true).commit(); requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, TRACE); return; }
    if (!((LocationManager) getSystemService(LOCATION_SERVICE)).isProviderEnabled(LocationManager.GPS_PROVIDER)) { traceRefusee("Active la localisation du téléphone, puis recommence."); return; }
    try { Trace.effacer(this); Trace.demarrer(this, false); Trace.notes(this).edit().putBoolean("actif", true).commit(); web.evaluateJavascript("suivreTrace()", null); }
    catch (Exception e) { traceRefusee("Ce téléphone refuse l\u2019enregistrement."); }
  }
  private void traceRefusee(String t) { web.evaluateJavascript("traceRefusee('" + t + "')", null); }
  private PermissionRequest camera;      // demande de la page, en attente de l'accord Android
  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
    if (code == AVIS) return;
    if (code == TRACE) { demarrerTrace(false); return; }
    if (code == CAMERA && camera != null) { if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) camera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else camera.deny(); camera = null; return; }
    if (code != POSITION || !voulu) return;
    for (int x : r) if (x == PackageManager.PERMISSION_GRANTED) { allumerGps(false); return; }
    voulu = false; web.evaluateJavascript("gpsRefuse('Position refusée. Autorise-la dans les réglages Android de l\u2019appli.')", null);
  }
  @Override protected void onPause() { super.onPause(); if (ecoute) eteindreGps(); }
  @Override protected void onResume() { super.onResume(); if (voulu) allumerGps(false); reprendreTrace(); }

  /** Sortie en cours, mais service disparu (appli fermée par le téléphone) : on repart, à la suite des points déjà écrits. Android ne l'autorise que lorsque l'appli est à l'écran. */
  private void reprendreTrace() {
    if (Trace.vivant || !Trace.notes(this).getBoolean("actif", false) || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return;
    try { Trace.demarrer(this, true); } catch (Exception e) { /* la page dira que l'enregistrement est coupé */ }
  }

  // ---- Pendant un enregistrement, page cachée : ses minuteries dorment. Sinon chaque réveil du GPS lui ferait refaire des calculs que personne ne voit
  private boolean cachee = false; private final android.os.Handler minuterie = new android.os.Handler();
  @Override protected void onStop() {
    super.onStop(); cachee = true;
    minuterie.postDelayed(new Runnable() { public void run() {      // 5 s de délai : la page finit d'abord de ranger ses affaires
      if (cachee && demarree && !Telechargement.actif && Trace.notes(MainActivity.this).getBoolean("actif", false)) web.pauseTimers();
    } }, 5000);
  }
  @Override protected void onStart() { super.onStart(); cachee = false; web.resumeTimers(); }

  @Override protected void onActivityResult(int code, int res, Intent d) {
    super.onActivityResult(code, res, d);
    Uri u = res == RESULT_OK && d != null ? d.getData() : null;
    if (code == OUVRIR && attente != null) { attente.onReceiveValue(u == null ? null : new Uri[]{u}); attente = null; }
    if (code == ENREGISTRER && u != null) {
      if (gpx == null) { dire("Export interrompu : recommence."); return; }
      try (OutputStream s = getContentResolver().openOutputStream(u)) { s.write(gpx.getBytes("UTF-8")); dire("GPX enregistré."); }
      catch (Exception e) { dire("Le GPX n'a pas pu être enregistré."); }
      gpx = null;
    }
  }
}
