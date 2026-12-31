package fr.thoma.skirando;

import android.app.*;
import android.content.*;
import android.location.*;
import android.os.*;
import java.io.*;
import java.util.*;

/**
 * Enregistre la trace, même écran éteint. Le rythme suit le mouvement (Rythme.java) : serré en descente, espacé en montée, très espacé à l'arrêt.
 * Fichier trace.csv : une ligne par point, « latitude,longitude,altitude,heure », le même format depuis la première version.
 */
public class Trace extends Service {
  static final long GROUPE = 60000, RELEVE = 30 * 60000L;                                // ms : les points attendent au plus une minute en mémoire avant d'être écrits ; un relevé de batterie par demi-heure
  static volatile boolean vivant = false;                                               // faux si Android a fermé l'appli : MainActivity relance alors l'enregistrement
  private final Rythme rythme = new Rythme(); private int modeDemande = -1; private long derniere = 0;

  // ---- Le fichier. Les points sont écrits par petits groupes ; la page qui lit la trace fait d'abord écrire ce qui attend
  private static final StringBuilder attente = new StringBuilder(); private static long depuis = 0;
  static File fichier(Context c) { return new File(c.getFilesDir(), "trace.csv"); }
  static File fichierBatterie(Context c) { return new File(c.getFilesDir(), "batterie.csv"); }
  static SharedPreferences notes(Context c) { return c.getSharedPreferences("trace", MODE_PRIVATE); }
  static void noter(Location l) {
    synchronized (attente) { if (attente.length() == 0) depuis = SystemClock.elapsedRealtime(); attente.append(String.format(Locale.US, "%.6f,%.6f,%.0f,%d\n", l.getLatitude(), l.getLongitude(), l.hasAltitude() ? l.getAltitude() : -1.0, l.getTime())); }
  }
  static void ecrire(Context c) {
    synchronized (attente) {
      if (attente.length() == 0) return;
      try (Writer w = new FileWriter(fichier(c), true)) { w.write(attente.toString()); attente.setLength(0); }
      catch (IOException e) { if (attente.length() > 200000) attente.setLength(0); }     // mémoire pleine : on réessaiera au prochain point, sans grossir sans fin
    }
  }
  static String lire(Context c) { ecrire(c); try { File f = fichier(c); return f.exists() ? new String(Maj.lire(new FileInputStream(f)), "UTF-8") : ""; } catch (IOException e) { return ""; } }
  static void effacer(Context c) { synchronized (attente) { attente.setLength(0); fichier(c).delete(); } }

  // ---- Les positions
  private final LocationListener oreille = new LocationListener() {
    @Override public void onLocationChanged(Location l) { livrer(Collections.singletonList(l)); }
    /** Depuis Android 12, plusieurs positions peuvent arriver d'un coup. L'outil de fabrication ne connaît pas encore cette fonction, d'où l'absence de « Override ». */
    public void onLocationChanged(List<Location> l) { livrer(l); }
    @Override public void onStatusChanged(String f, int e, Bundle b) {}
    @Override public void onProviderEnabled(String f) {}
    @Override public void onProviderDisabled(String f) {}
  };
  private void livrer(List<Location> positions) {
    livraisons++; if (((PowerManager) getSystemService(POWER_SERVICE)).isInteractive()) ecranAllume++;
    for (Location l : positions) {
      if (l.getElapsedRealtimeNanos() <= derniere) continue;                            // déjà vue : Android redonne parfois la dernière position après un changement de rythme
      if (derniere > 0) duree[rythme.mode] += (l.getElapsedRealtimeNanos() - derniere) / 1000000; derniere = l.getElapsedRealtimeNanos(); recues++;
      if (rythme.recevoir(l.getLatitude(), l.getLongitude(), l.hasAccuracy() ? l.getAccuracy() : -1, l.hasSpeed() ? l.getSpeed() : -1, l.getTime())) { noter(l); gardees++; }
    }
    if (SystemClock.elapsedRealtime() - depuis > GROUPE) ecrire(this);
    if (SystemClock.elapsedRealtime() - releveLe >= RELEVE) { relever("suite"); if (essai) rythme.ancien(rythme.mode != Rythme.ANCIEN); }      // essai de batterie : une demi-heure sur deux à l'ancien rythme
    demander();
  }
  /** Demande des positions au rythme du moment, seulement si ce rythme a changé. */
  private void demander() {
    if (rythme.mode == modeDemande) return; modeDemande = rythme.mode; long pas = Rythme.INTERVALLE[modeDemande], paquet = Rythme.LIVRAISON[modeDemande]; LocationManager g = (LocationManager) getSystemService(LOCATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 31) try {                                             // livraison par paquets : Android 12 et plus, appelée par son nom car l'outil de fabrication est plus ancien
      Class<?> f = Class.forName("android.location.LocationRequest$Builder"), q = Class.forName("android.location.LocationRequest"); Object b = f.getConstructor(long.class).newInstance(pas);
      f.getMethod("setQuality", int.class).invoke(b, 100);                             // 100 : QUALITY_HIGH_ACCURACY
      f.getMethod("setMinUpdateIntervalMillis", long.class).invoke(b, pas); f.getMethod("setMaxUpdateDelayMillis", long.class).invoke(b, paquet);
      LocationManager.class.getMethod("requestLocationUpdates", String.class, q, java.util.concurrent.Executor.class, LocationListener.class).invoke(g, LocationManager.GPS_PROVIDER, f.getMethod("build").invoke(b), principal, oreille);
      return;
    } catch (Exception e) { /* ce téléphone refuse : demande ordinaire, sans paquets */ }
    g.requestLocationUpdates(LocationManager.GPS_PROVIDER, pas, 0, oreille);
  }
  private final java.util.concurrent.Executor principal = new java.util.concurrent.Executor() { private final Handler h = new Handler(Looper.getMainLooper()); @Override public void execute(Runnable r) { h.post(r); } };

  // ---- La vie du service
  @Override public int onStartCommand(Intent i, int d, int n) {
    boolean reprise = i == null || i.getBooleanExtra("reprise", false);
    if (i == null && !notes(this).getBoolean("actif", false)) { stopSelf(); return START_NOT_STICKY; }      // relancé par Android alors que la sortie est terminée
    try {
      startForeground(1, avis()); if (!vivant) { essai = notes(this).getBoolean("essai", false); relever(reprise ? "reprise" : "debut"); } vivant = true; modeDemande = -1; demander();
      return START_STICKY;                                                             // si Android le ferme pour gagner de la place, il le relance
    } catch (RuntimeException e) { vivant = false; stopSelf(); return START_NOT_STICKY; }
  }
  @Override public void onTaskRemoved(Intent i) { ecrire(this); super.onTaskRemoved(i); }      // appli balayée de la liste : l'enregistrement continue, mais on met les points à l'abri
  @Override public void onTrimMemory(int niveau) { ecrire(this); super.onTrimMemory(niveau); }
  @Override public void onDestroy() {
    try { ((LocationManager) getSystemService(LOCATION_SERVICE)).removeUpdates(oreille); } catch (RuntimeException e) { /* déjà arrêté */ }
    ecrire(this); if (vivant) relever("fin"); vivant = false; super.onDestroy();
  }
  @Override public IBinder onBind(Intent i) { return null; }

  // ---- Mesure de la batterie : un relevé au début, chaque demi-heure et à la fin. Lu par la page (Android.traceBatterie)
  private boolean essai = false; private long releveLe = 0; private int livraisons = 0, recues = 0, gardees = 0, ecranAllume = 0; private final long[] duree = new long[4];
  /** Une ligne : heure, quoi, rythme qui se termine, charge (µAh, -1 si inconnue), %, température (dixièmes de degré), branché, économie d'énergie, réveils, dont écran allumé, positions reçues, points gardés, secondes de repos, montée, descente. */
  private void relever(String quoi) {
    releveLe = SystemClock.elapsedRealtime(); BatteryManager b = (BatteryManager) getSystemService(BATTERY_SERVICE); Intent e = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)); int charge = b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER);
    String l = System.currentTimeMillis() + "," + quoi + "," + (rythme.mode == Rythme.ANCIEN ? "ancien" : "nouveau") + "," + (charge > 0 ? charge : -1) + "," + b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) + "," + (e == null ? 0 : e.getIntExtra("temperature", 0)) + "," + (e != null && e.getIntExtra("plugged", 0) != 0 ? 1 : 0) + "," + (((PowerManager) getSystemService(POWER_SERVICE)).isPowerSaveMode() ? 1 : 0)
      + "," + livraisons + "," + ecranAllume + "," + recues + "," + gardees + "," + duree[0] / 1000 + "," + duree[1] / 1000 + "," + duree[2] / 1000 + "\n";
    livraisons = recues = gardees = ecranAllume = 0; Arrays.fill(duree, 0);
    try (Writer w = new FileWriter(fichierBatterie(this), !"debut".equals(quoi))) { w.write(l); } catch (IOException x) { /* une mesure perdue, la trace continue */ }
  }

  /** Avis permanent, obligatoire. Les canaux datent d'Android 8, l'outil de fabrication d'Android 6 : on y accède par leur nom. */
  @SuppressWarnings("deprecation") private Notification avis() {
    Notification.Builder b = new Notification.Builder(this);
    if (Build.VERSION.SDK_INT >= 26) try {
      Class<?> k = Class.forName("android.app.NotificationChannel"); Object canal = k.getConstructor(String.class, CharSequence.class, int.class).newInstance("trace", "Enregistrement de la trace", 2);
      NotificationManager.class.getMethod("createNotificationChannel", k).invoke(getSystemService(NOTIFICATION_SERVICE), canal);
      b = Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(this, "trace");
    } catch (Exception e) { throw new RuntimeException(e); }
    PendingIntent ouvrir = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), 0x04000000 | PendingIntent.FLAG_UPDATE_CURRENT);      // 0x04000000 : FLAG_IMMUTABLE
    return b.setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Trace en cours").setContentText("Plus de points en descente, peu à l'arrêt. Touche pour ouvrir la carte.").setContentIntent(ouvrir).setOngoing(true).build();
  }

  static void demarrer(Context c, boolean reprise) throws Exception {
    Intent i = new Intent(c, Trace.class).putExtra("reprise", reprise); if (Build.VERSION.SDK_INT >= 26) Context.class.getMethod("startForegroundService", Intent.class).invoke(c, i); else c.startService(i);
  }
}
