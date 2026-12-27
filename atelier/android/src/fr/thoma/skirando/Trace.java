package fr.thoma.skirando;

import android.app.*;
import android.content.*;
import android.location.*;
import android.os.*;
import java.io.*;
import java.util.*;

/** Enregistre la trace, même écran éteint : un point par minute, écrit tout de suite dans un fichier. Entre deux points, le GPS se repose. */
public class Trace extends Service {
  static final long PAUSE = 60000; static final float PRECISION = 60, ECART = 20;      // ms entre deux points ; mètres : point trop flou ignoré ; déplacement minimal
  private Location dernier;
  static File fichier(Context c) { return new File(c.getFilesDir(), "trace.csv"); }
  static SharedPreferences notes(Context c) { return c.getSharedPreferences("trace", MODE_PRIVATE); }

  private final LocationListener oreille = new LocationListener() {
    @Override public void onLocationChanged(Location l) {
      if (l.hasAccuracy() && l.getAccuracy() > PRECISION) return;
      if (dernier != null && dernier.distanceTo(l) < Math.max(ECART, l.hasAccuracy() ? l.getAccuracy() : 0)) return;      // on n'a pas bougé
      dernier = l;
      try (Writer w = new FileWriter(fichier(Trace.this), true)) { w.write(String.format(Locale.US, "%.6f,%.6f,%.0f,%d\n", l.getLatitude(), l.getLongitude(), l.hasAltitude() ? l.getAltitude() : -1.0, l.getTime())); } catch (IOException e) { /* mémoire pleine : le point est perdu */ }
    }
    @Override public void onStatusChanged(String f, int e, Bundle b) {}
    @Override public void onProviderEnabled(String f) {}
    @Override public void onProviderDisabled(String f) {}
  };

  @Override public int onStartCommand(Intent i, int d, int n) {
    try {
      startForeground(1, avis());
      LocationManager g = (LocationManager) getSystemService(LOCATION_SERVICE); g.removeUpdates(oreille); g.requestLocationUpdates(LocationManager.GPS_PROVIDER, PAUSE, 0, oreille);
      return START_STICKY;                               // si Android le ferme pour gagner de la place, il le relance
    } catch (RuntimeException e) { stopSelf(); return START_NOT_STICKY; }
  }
  @Override public void onDestroy() { try { ((LocationManager) getSystemService(LOCATION_SERVICE)).removeUpdates(oreille); } catch (RuntimeException e) { /* déjà arrêté */ } super.onDestroy(); }
  @Override public IBinder onBind(Intent i) { return null; }

  /** Avis permanent, obligatoire. Les canaux datent d'Android 8, l'outil de fabrication d'Android 6 : on y accède par leur nom. */
  @SuppressWarnings("deprecation") private Notification avis() {
    Notification.Builder b = new Notification.Builder(this);
    if (Build.VERSION.SDK_INT >= 26) try {
      Class<?> k = Class.forName("android.app.NotificationChannel"); Object canal = k.getConstructor(String.class, CharSequence.class, int.class).newInstance("trace", "Enregistrement de la trace", 2);
      NotificationManager.class.getMethod("createNotificationChannel", k).invoke(getSystemService(NOTIFICATION_SERVICE), canal);
      b = Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(this, "trace");
    } catch (Exception e) { throw new RuntimeException(e); }
    PendingIntent ouvrir = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), 0x04000000 | PendingIntent.FLAG_UPDATE_CURRENT);      // 0x04000000 : FLAG_IMMUTABLE
    return b.setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Trace en cours").setContentText("Un point par minute. Touche pour ouvrir la carte.").setContentIntent(ouvrir).setOngoing(true).build();
  }

  static void demarrer(Context c) throws Exception {
    Intent i = new Intent(c, Trace.class); if (Build.VERSION.SDK_INT >= 26) Context.class.getMethod("startForegroundService", Intent.class).invoke(c, i); else c.startService(i);
  }
}
