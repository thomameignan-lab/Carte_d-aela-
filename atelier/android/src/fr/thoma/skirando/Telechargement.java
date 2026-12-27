package fr.thoma.skirando;

import android.app.*;
import android.content.*;
import android.net.wifi.WifiManager;
import android.os.*;

/** Garde l'appli éveillée pendant qu'une zone hors ligne se télécharge, même écran éteint ou autre appli devant. C'est la page qui télécharge ; ce service l'empêche seulement de s'endormir. */
public class Telechargement extends Service {
  static volatile boolean actif = false;
  private PowerManager.WakeLock eveil; private WifiManager.WifiLock wifi;

  @SuppressWarnings("deprecation") @Override public int onStartCommand(Intent i, int d, int n) {
    try {
      startForeground(2, avis(this, i == null ? null : i.getStringExtra("texte")));
      if (i == null || !actif) { stopSelf(); return START_NOT_STICKY; }
      if (eveil == null) {
        eveil = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "skirando:zone"); eveil.setReferenceCounted(false); eveil.acquire(3 * 3600000L);      // 3 h au plus, par sécurité pour la batterie
        wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL, "skirando:zone"); wifi.setReferenceCounted(false); wifi.acquire();
      }
    } catch (RuntimeException e) { stopSelf(); }
    return START_NOT_STICKY;
  }
  @Override public void onTaskRemoved(Intent i) { stopSelf(); }                 // appli balayée : la page n'est plus là pour télécharger
  @Override public void onDestroy() { actif = false; if (eveil != null && eveil.isHeld()) eveil.release(); if (wifi != null && wifi.isHeld()) wifi.release(); super.onDestroy(); }
  @Override public IBinder onBind(Intent i) { return null; }

  @SuppressWarnings("deprecation") private static Notification avis(Context c, String texte) {
    Notification.Builder b = new Notification.Builder(c);
    if (Build.VERSION.SDK_INT >= 26) try {
      Class<?> k = Class.forName("android.app.NotificationChannel"); Object canal = k.getConstructor(String.class, CharSequence.class, int.class).newInstance("zone", "Téléchargement hors ligne", 2);
      NotificationManager.class.getMethod("createNotificationChannel", k).invoke(c.getSystemService(NOTIFICATION_SERVICE), canal);
      b = Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(c, "zone");
    } catch (Exception e) { throw new RuntimeException(e); }
    PendingIntent ouvrir = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class), 0x04000000 | PendingIntent.FLAG_UPDATE_CURRENT);      // 0x04000000 : FLAG_IMMUTABLE
    return b.setSmallIcon(android.R.drawable.stat_sys_download).setContentTitle("Téléchargement hors ligne").setContentText(texte == null ? "" : texte).setContentIntent(ouvrir).setOngoing(true).setOnlyAlertOnce(true).build();
  }
  /** Démarre le service, ou met à jour son texte s'il tourne déjà. */
  static void montrer(Context c, String texte) {
    if (actif) { ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).notify(2, avis(c, texte)); return; }
    actif = true; Intent i = new Intent(c, Telechargement.class).putExtra("texte", texte);
    try { if (Build.VERSION.SDK_INT >= 26) Context.class.getMethod("startForegroundService", Intent.class).invoke(c, i); else c.startService(i); } catch (Exception e) { actif = false; }
  }
}
