package fr.thoma.skirando;

import java.io.*;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.util.regex.*;

/** Contrôle d'une page de mise à jour. Elle finit par <!--maj:CODE:SIGNATURE-->, signée avec la même clé que l'APK. */
class Maj {
  private static final Pattern FIN = Pattern.compile("\n<!--maj:(\\d{1,9}):([A-Za-z0-9+/=]+)-->\\s*$");
  static PublicKey cle(byte[] certificat) throws GeneralSecurityException { return CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(certificat)).getPublicKey(); }
  /** Numéro de version de la page, ou -1 si la signature manque ou est fausse. */
  static int verifier(byte[] page, PublicKey cle) throws GeneralSecurityException, IOException {
    int n = Math.min(page.length, 1000), debut = page.length - n;
    Matcher m = FIN.matcher(new String(page, debut, n, "ISO-8859-1")); if (!m.find()) return -1;
    Signature s = Signature.getInstance("SHA256withRSA"); s.initVerify(cle); s.update(page, 0, debut + m.start()); s.update(("\n" + m.group(1)).getBytes("US-ASCII"));
    return s.verify(base64(m.group(2))) ? Integer.parseInt(m.group(1)) : -1;
  }
  private static byte[] base64(String t) {
    String a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; ByteArrayOutputStream o = new ByteArrayOutputStream(); int v = 0, b = 0;
    for (char c : t.toCharArray()) { int i = a.indexOf(c); if (i < 0) continue; v = v << 6 | i; b += 6; if (b >= 8) { b -= 8; o.write(v >> b & 255); } }
    return o.toByteArray();
  }
  static byte[] lire(InputStream s) throws IOException { try { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] t = new byte[65536]; int n; while ((n = s.read(t)) > 0) o.write(t, 0, n); return o.toByteArray(); } finally { s.close(); } }
}
