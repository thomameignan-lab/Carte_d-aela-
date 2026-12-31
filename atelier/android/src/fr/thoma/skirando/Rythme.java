package fr.thoma.skirando;

/**
 * Décide du rythme du GPS et des points à garder. Rien d'Android ici, seulement du calcul : les essais sur ordinateur (essais/simuler.js) font tourner ce fichier-là, tel quel.
 * Montée : un point toutes les 30 s, le GPS dort entre deux. Descente : toutes les 5 s, sinon les virages sont coupés. Arrêt : toutes les 45 s.
 */
class Rythme {
  static final int REPOS = 0, MONTEE = 1, DESCENTE = 2, ANCIEN = 3;                    // ANCIEN : un point par minute, comme dans la version 1.6, pour comparer la batterie
  static final long[] INTERVALLE = {45000, 30000, 5000, 60000};                         // ms entre deux positions demandées au GPS. Sous 10 s, Android laisse le GPS allumé
  static final long[] LIVRAISON = {0, 0, 30000, 0};                                     // ms : en descente, les positions peuvent arriver par paquets. Pas en montée : on verrait trop tard que la descente commence
  static final float[] ECART = {20, 12, 10, 20};                                        // mètres : déplacement minimal pour garder un point
  static final float[] FLOTTE = {2, 1.8f, 1, 1};                                        // et ce déplacement doit dépasser tant de fois la précision annoncée : à pied, le flou du GPS ressemble à un déplacement
  static final float VITE = 2.2f, LENT = 1.7f;                                          // m/s : au-dessus de 8 km/h, on descend ; sous 6 km/h, on ne descend plus
  static final float NET = 25, FLOU = 60;                                               // mètres : précision annoncée exigée, et celle qu'on accepte s'il n'y a rien de mieux
  static final long PATIENCE = 120000, FIN_DESCENTE = 60000, IMMOBILE = 180000;         // ms sans point net avant d'accepter un point flou ; lenteur avant de quitter la descente ; durée sans bouger avant le repos

  int mode = MONTEE;                                                                    // au départ, on ne sait pas : le rythme du milieu
  private boolean connu = false;                                                        // un point a déjà été gardé
  private float allure = 0;                                                             // vitesse adoucie : une mesure isolée ne change pas le rythme
  private double lat, lon; private long quand, net, rapide;                             // dernier point gardé et son heure ; dernière position nette ; dernière position rapide

  /** Force l'ancien rythme (mesure de la batterie), ou revient au nouveau. */
  void ancien(boolean oui) { if (oui != (mode == ANCIEN)) mode = oui ? ANCIEN : MONTEE; }

  /** Une position arrive. precision et vitesse : -1 si le téléphone ne les donne pas. Rend vrai si le point est à garder. */
  boolean recevoir(double la, double lo, float precision, float vitesse, long t) {
    if (net == 0) net = t;
    if (precision > (mode == ANCIEN || t - net > PATIENCE ? FLOU : NET)) return false;  // trop flou
    if (precision <= NET) net = t;
    double d = connu ? metres(lat, lon, la, lo) : 0; float v = vitesse >= 0 ? vitesse : connu && t > quand ? (float) (d / ((t - quand) / 1000.0)) : 0;
    boolean garde = !connu || d >= Math.max(ECART[mode], FLOTTE[mode] * precision);
    if (mode != ANCIEN) {
      allure = (allure + v) / 2;
      if (allure >= LENT) rapide = t;
      if (allure >= VITE && (garde || mode != REPOS)) mode = DESCENTE;                       // à l'arrêt, une vitesse seule ne suffit pas : il faut aussi avoir changé de place
      else if (mode == DESCENTE && t - rapide > FIN_DESCENTE) mode = MONTEE;
      else if (mode == REPOS && garde) mode = MONTEE;
      if (mode == MONTEE && !garde && t - quand > IMMOBILE) mode = REPOS;
    }
    if (garde) { connu = true; lat = la; lon = lo; quand = t; }
    return garde;
  }

  /** Distance en mètres, assez juste pour des points voisins. */
  static double metres(double a, double b, double c, double d) {
    double x = (d - b) * 111320 * Math.cos(Math.toRadians((a + c) / 2)), y = (c - a) * 111195; return Math.sqrt(x * x + y * y);
  }
}
