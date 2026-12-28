# Fabrique l'appli : colle les fichiers du dossier source, dans l'ordre de leur numero, puis ajoute les bibliotheques.
#   python3 fabriquer.py essai    -> essai.html, a ouvrir dans un navigateur pour essayer (rien n'est publie)
#   python3 fabriquer.py publier  -> lance par GitHub : numero suivant, page Android sans signature, page web/iPhone
#   python3 fabriquer.py empreinte -> note que la source est deja publiee
#   python3 fabriquer.py coller <fichier> -> la source d'un seul tenant, sans les bibliotheques
import hashlib, json, os, re, sys
ICI = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.dirname(ICI)
def lire(f): return open(os.path.join(ICI, f), encoding='utf8', newline='').read()
def ecrire(f, t): open(os.path.join(ICI, f), 'w', encoding='utf8', newline='').write(t)
SOURCE = os.path.join(ICI, 'source')
def source():
    if os.path.exists(os.path.join(ICI, 'source.html')): os.remove(os.path.join(ICI, 'source.html'))      # l'ancien fichier unique
    return ''.join(lire('source/' + f).replace('\r\n', '\n') for f in sorted(os.listdir(SOURCE)) if re.match(r'\d+-.*\.(js|css|html)$', f))
def empreintes():
    A = os.path.join(ICI, 'android'); h = hashlib.sha256()
    for f in sorted(os.path.relpath(os.path.join(r, x), A) for r, _, fs in os.walk(A) for x in fs): h.update(f.encode() + b'\0' + open(os.path.join(A, f), 'rb').read())
    return hashlib.sha256(source().encode()).hexdigest(), h.hexdigest()
def a_publier():                    # non, page (la source a change) ou android (il faut aussi refaire l'APK)
    avant = lire('publie.txt').split() if os.path.exists(os.path.join(ICI, 'publie.txt')) else []; s, a = empreintes()
    return 'non' if avant == [s, a] else 'android' if len(avant) > 1 and avant[1] != a else 'page'
def noter(): ecrire('publie.txt', '\n'.join(empreintes()) + '\n')
NUMERO = re.compile(r'const VERSION = "([\d.]+)", CODE_VERSION = (\d+);')

def assembler(s):
    for f, c in (('leaflet.css', 'LEAFLET_CSS'), ('leaflet.js', 'LEAFLET_JS'), ('maplibre-gl.css', 'MAPLIBRE_CSS'), ('maplibre-gl.js', 'MAPLIBRE_JS'), ('pdf.min.js', 'PDF_JS'), ('pdf.worker.min.js', 'PDF_FOND_JS')):
        if s.count('/*' + c + '*/') != 1: sys.exit(f'Le repere /*{c}*/ a disparu du dossier source : il faut le remettre.')
        s = s.replace('/*' + c + '*/', re.sub(r'//# sourceMappingURL=(leaflet|maplibre-gl)\.js\.map', '', lire('bibliotheques/' + f)))
    return s

def version_web(s):
    for a, b in (('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'),
                 ('</style>\n</head>', '</style>\n' + lire('tete.html') + '</head>'),
                 ("Elle reste sur cet appareil et n'est envoyée qu'à Skitour.", "Elle reste sur cet iPhone. Pour aller à Skitour, elle passe par le site qui héberge l'appli.")):
        if s.count(a) != 1: sys.exit('Ce passage de la source doit exister une seule fois, sans changement : ' + a)
        s = s.replace(a, b)
    return s

def annoncer(s, code, v, en_ligne):      # la phrase NOUVEAUTES accompagne l'annonce, sauf si c'est encore celle d'avant
    m = re.search(r'const NOUVEAUTES = ("(?:[^"\\\\]|\\\\.)*");', s); n = json.loads(m[1]) if m else ''
    json.dump({'code': code, 'version': v, 'quoi': '' if n == en_ligne.get('note') else n, 'note': n}, open(os.path.join(SITE, 'version.json'), 'w', encoding='utf8'), ensure_ascii=False)
def publier():
    apk = a_publier() == 'android'
    s = source(); m = NUMERO.search(s)
    if not m: sys.exit('La ligne « const VERSION = ..., CODE_VERSION = ...; » est introuvable dans le dossier source.')
    if 'const SITE_MAJ = "https://thomameignan-lab.github.io/Carte_d-aela-/";' not in s: sys.exit("L'adresse des mises a jour (SITE_MAJ) a change : refuse, les telephones ne se mettraient plus a jour.")
    en_ligne = json.load(open(os.path.join(SITE, 'version.json'))); code = max(en_ligne['code'], int(m[2])) + 1; v = m[1]
    if v == en_ligne['version']: p = v.split('.'); p[-1] = str(int(p[-1]) + 1); v = '.'.join(p)
    for f in os.listdir(SOURCE):      # le numero est ecrit dans le fichier des reglages
        t = lire('source/' + f)
        if NUMERO.search(t): ecrire('source/' + f, NUMERO.sub(f'const VERSION = "{v}", CODE_VERSION = {code};', t))
    s = source()
    page = assembler(s); web = version_web(page)
    ecrire('../Preparation_ski_rando.html', page); ecrire('../index.html', web)
    annoncer(s, code, v, en_ligne); 
    if apk: ecrire('android/AndroidManifest.xml', re.sub(r'versionCode="\d+" android:versionName="[\d.]+"', f'versionCode="{code}" android:versionName="{v}"', lire('android/AndroidManifest.xml')))
    noter(); print(code)

quoi = sys.argv[1] if len(sys.argv) > 1 else 'essai'
if quoi == 'essai': ecrire('essai.html', assembler(source())); print('Ouvre essai.html dans ton navigateur.')
elif quoi == 'publier': publier()
elif quoi == 'empreinte': noter()
elif quoi == 'a-publier': print(a_publier())
elif quoi == 'coller': open(sys.argv[2], 'w', encoding='utf8', newline='').write(source())
