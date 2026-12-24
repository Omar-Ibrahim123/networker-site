import json,string
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont,OverlapMode
from fontTools.pens.basePen import BasePen
import uharfbuzz as hb
CH=string.ascii_letters+string.digits+" .,'!?-%+&\u2019"
for nm,w,wd in (('black',900,125),('bold',750,110)):
    f=instantiateVariableFont(TTFont('dl/font/Archivo.ttf'),dict(wght=w,wdth=wd),overlap=OverlapMode.REMOVE)
    p=f'web/{nm}.ttf'; f.save(p); gs=f.getGlyphSet(); cm=f.getBestCmap()
    class Pen(BasePen):
        def __init__(s,g): super().__init__(g); s.o=[]
        def _moveTo(s,p): s.o+=['m',*p]
        def _lineTo(s,p): s.o+=['l',*p]
        def _qCurveToOne(s,c,p): s.o+=['q',*p,*c]
        def _curveToOne(s,a,b,p): s.o+=['b',*p,*a,*b]
    G={}
    for c in CH:
        pen=Pen(gs); gs[cm[ord(c)]].draw(pen); G[c]=dict(ha=gs[cm[ord(c)]].width,o=' '.join(str(round(x,1)) if not isinstance(x,str) else x for x in pen.o))
    font=hb.Font(hb.Face(hb.Blob.from_file_path(p)))
    def adv(s):
        b=hb.Buffer(); b.add_str(s); b.guess_segment_properties(); hb.shape(font,b,{'liga':False}); return sum(x.x_advance for x in b.glyph_positions)
    A={c:adv(c) for c in CH}; K={}
    for a in CH:
        for b in CH:
            k=adv(a+b)-A[a]-A[b]
            if k: K[a+b]=k
    json.dump(dict(glyphs=G,kern=K,familyName=nm,ascender=f['hhea'].ascent,descender=f['hhea'].descent,underlinePosition=-100,underlineThickness=50,boundingBox=dict(xMin=0,yMin=-200,xMax=1000,yMax=900),resolution=f['head'].unitsPerEm),open(f'web/{nm}.json','w'))
    print(nm,f['head'].unitsPerEm,len(K),K.get('Ta'))
