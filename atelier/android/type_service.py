# Dans le manifeste compilé, remplace l'attribut android:priority (0x0101001c) par android:foregroundServiceType (0x01010599), exigé par Android 14.
import sys,zipfile,struct
a,b=sys.argv[1:]; n=0
with zipfile.ZipFile(a) as e, zipfile.ZipFile(b,'w') as s:
    for i in e.infolist():
        d=e.read(i)
        if i.filename=='AndroidManifest.xml':
            n=d.count(struct.pack('<I',0x0101001c)); assert n==1,n; d=d.replace(struct.pack('<I',0x0101001c),struct.pack('<I',0x01010599))
        s.writestr(i,d,compress_type=i.compress_type)
