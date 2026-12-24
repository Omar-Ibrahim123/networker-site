import numpy as np, scipy.signal as sg, scipy.io.wavfile as wf
SR=48000;D=41;N=SR*D;rs=np.random.RandomState(7)
bus={k:np.zeros((N+SR*4,2)) for k in('mus','drm','fx','rev','dly')}
def put(b,x,t,g=1,pan=0,rev=0,dly=0):
    i=int(round(t*SR)); 
    if i<0: x=x[-i:];i=0
    if x.ndim==1: a=(pan+1)*np.pi/4; x=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2
    x=x[:N+SR*4-i]
    for k,v in((b,g),('rev',rev*g),('dly',dly*g)):
        if v: bus[k][i:i+len(x)]+=x*v
T=lambda d:np.arange(int(d*SR))/SR
hz=lambda m:440*2**((m-69)/12)
def flt(x,f,kind='low',o=2): return sg.sosfilt(sg.butter(o,np.clip(np.array(f)/(SR/2),1e-4,.99),kind,output='sos'),x,axis=0)
def saw(f,d,ph=0):
    dt=f/SR;p=(ph+np.arange(int(d*SR))*dt)%1;y=2*p-1;a=p<dt;q=p[a]/dt;y[a]-=q+q-q*q-1;b=p>1-dt;q=(p[b]-1)/dt;y[b]-=q*q+q+q+1;return y
def adsr(n,a,d,s,r):
    a,d,r=[max(1,int(v*SR))for v in(a,d,r)];e=np.full(n,s,float);e[:a]=np.linspace(0,1,a)[:n];m=min(d,max(0,n-a));e[a:a+m]=np.linspace(1,s,d)[:m];r=min(r,n);e[-r:]*=np.linspace(1,0,r);return e
def sweep(x,f0,f1,curve=1,kind='low',nb=10):
    n=len(x);fs=np.geomspace(f0,f1,nb);pos=(np.linspace(0,1,n)**curve)*(nb-1);y=np.zeros_like(x)
    for i,f in enumerate(fs):
        w=np.clip(1-abs(pos-i),0,1);w=w if x.ndim==1 else w[:,None];y+=flt(x,f,kind)*w
    return y
def supersaw(m,d,det=.13,v=7):
    L=np.zeros(int(d*SR));R=L.copy()
    for i in range(v):
        o=(i/(v-1)-.5)*2;s=saw(hz(m+o*det),d,rs.rand());p=(o+1)/2;L+=s*np.sqrt(1-p);R+=s*np.sqrt(p)
    return np.stack([L,R],1)/v*1.6
def kick(p=1):
    t=T(.38);f=46+150*np.exp(-t*38);x=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*8.5);x+=.35*rs.randn(len(t))*np.exp(-t*420);return np.tanh(x*1.9)*.8*p
def noise(d):return rs.randn(int(d*SR),2)
def clap():
    t=T(.28);e=sum(np.exp(-np.maximum(t-o,0)*(240 if i<3 else 19))*(t>=o)for i,o in enumerate((0,.011,.022,.031)));return flt(noise(.28)*e[:,None],[900,7500],'band')*.55
def hat(d=.04,o=0):
    t=T(d*5);return flt(noise(d*5)*np.exp(-t/d)[:,None],8200,'high')*.3
def pluck(m,d=.5,b=5,fm=2):
    t=T(d);f=hz(m);return np.sin(2*np.pi*f*t+fm*np.exp(-t*b*3)*np.sin(2*np.pi*f*2*t))*np.exp(-t*b)*np.minimum(1,t*600)
def bell(m,d=2,b=2.2):
    t=T(d);f=hz(m);return sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t*b*k)for r,a,k in((1,1,1),(2.0,.5,1.6),(3.01,.28,2.6),(5.43,.14,4)))*np.minimum(1,t*900)*.5
def boom(d=2.6,f=38):
    t=T(d);p=2*np.pi*np.cumsum(f+95*np.exp(-t*16))/SR;x=np.tanh(np.sin(p)*2.2)*np.exp(-t*1.9);n=flt(noise(d),900)*np.exp(-t*7)[:,None]*.9;return x[:,None]*.8+n
def crash(d=3):
    t=T(d);return flt(noise(d)*np.exp(-t*1.7)[:,None],4200,'high')*.4
def riser(d,f0=300,f1=9000,g=1):
    x=noise(d);e=np.linspace(0,1,len(x))**2.2;return sweep(flt(x,150,'high'),f0,f1,1.3)*e[:,None]*.5*g
def whoosh(d=.5,f0=500,f1=6000,pk=.6):
    n=int(d*SR);u=np.linspace(0,1,n);e=np.where(u<pk,(u/pk)**2,((1-u)/(1-pk))**2);x=noise(d);k=int(n*pk);y=np.concatenate([sweep(x[:k],f0,f1),sweep(x[k:],f1,f0)]);return y*e[:,None]*.6
def clunk():
    t=T(.5);return(np.sin(2*np.pi*92*t)*np.exp(-t*16)*.9+flt(rs.randn(len(t)),[300,2600],'band')*np.exp(-t*60)*1.2+np.sin(2*np.pi*331*t)*np.exp(-t*34)*.3)
def tick(g=1):
    t=T(.03);return flt(rs.randn(len(t)),[2200,9000],'band')*np.exp(-t*260)*g
# harmony: Fm Db Ab Eb, one bar (2 s) each
CH=[(41,[53,56,60,63]),(37,[53,56,61,63]),(44,[51,56,60,63]),(39,[51,55,58,63])]
ch=lambda t:CH[int(t//2)%4]
kicks=[]
def drums(a,b,full=True,claps=True):
    for i in range(int((b-a)*2)):
        t=a+i*.5;put('drm',kick(),t,.95);kicks.append(t)
        if claps and i%2:put('drm',clap(),t,.8,rev=.12)
        if full:put('drm',hat(.05),t+.25,.75)
    if full:
        for i in range(int((b-a)*8)):put('drm',hat(.018),a+i*.125,.22+.13*(i%2),pan=.0)
def bass(a,b,g=1,cut=900):
    pat=[0,.25,.5,.75,1,1.25,1.5,1.75]
    for k in range(int((b-a)/2+.999)):
        r=ch(a+k*2)[0]
        for i,o in enumerate(pat):
            t=a+k*2+o
            if t>=b:continue
            m=r-12+(12 if i in(3,7)else 0);d=.235;n=int(d*SR);x=saw(hz(m+12),d)*.55+np.sin(2*np.pi*hz(m)*T(d))*.9;put('mus',np.tanh(flt(x,cut)*1.5)*adsr(n,.004,.1,.7,.03),t,.42*g)
def chords(a,b,g=1,f0=1400,f1=6500,gate=None,oct=12):
    t=a
    while t<b-1e-6:
        e=min(b,(t//2+1)*2);d=e-t;x=sum(supersaw(m+oct,d) for m in ch(t)[1])/2.4;x=sweep(x,f0+(f1-f0)*(t-a)/(b-a),f0+(f1-f0)*(e-a)/(b-a),nb=4);x*=adsr(len(x),.01,.2,.85,.06)[:,None]
        put('mus',x,t,.3*g,rev=.22);t=e
def pad(a,b,g=1,cut=900):
    t=a
    while t<b-1e-6:
        e=min(b,(t//2+1)*2);d=e-t+.6;x=sum(supersaw(m,d,.1,5)for m in ch(t)[1])/2.4;put('mus',flt(x,cut)*adsr(len(x),.35,.3,.8,.6)[:,None],t,.26*g,rev=.5);t=e
def arp(a,b,g=1,step=.125,oct=24,fm=1.6):
    seq=[0,2,1,3,2,1,3,2]
    for i in range(int((b-a)/step+.001)):
        t=a+i*step;c=ch(t)[1];put('mus',pluck(c[seq[i%8]]+oct-(12 if i%3==0 else 0),.35,9,fm),t,.17*g,pan=.55*np.sin(i*1.9),rev=.25,dly=.28)
# --- 0-4 the room
pad(0,4,1.2,700);
for t in(0,1):put('drm',kick(.6),t,.7);put('drm',kick(.45),t+.18,.5)
for i,m in enumerate([72,75,80,79,75,72]):put('mus',bell(m,1.6,2.6),.25+i*.25,.16,pan=(-1)**i*.4,rev=.6,dly=.3)
put('fx',boom(2,34),0,.35,rev=.3)
for i in range(7):put('fx',clunk(),2+i*.25,.85,pan=.5*np.sin(i*2),rev=.55)
t_=T(1.7);put('fx',np.sin(2*np.pi*np.cumsum(150*2**(-1.6*t_/1.7))/SR)*np.exp(-t_*1.1)*.5,2,.5,rev=.4)
# --- 4-8 the sticker
for i in range(11):put('fx',bell(92+(i%3)*2,.7,7),4+.55*(1-(1-i/11)**1.7)*2.6,.10*(1-i/16),pan=np.cos(i*1.6)*.7,rev=.7)
put('fx',whoosh(.7,300,3500,.25),3.95,.5,rev=.3);pad(4,8,.8,600)
put('fx',whoosh(.6,400,7000,.9),5.42,.8);put('fx',boom(1.4,44),6,.75,rev=.3);put('fx',clunk(),6,1.1,rev=.3);put('fx',bell(80,2.2,2),6.02,.3,rev=.7,dly=.4)
for i in range(16):put('drm',hat(.02),4+i*.25,.2 if i<8 else .4)
bass(6,8,.75,420);[(put('drm',kick(),t,.7),kicks.append(t))for t in(6.5,7,7.5)];arp(6,8,.6)
for t in(6.12,6.26,6.42):put('fx',whoosh(.22,1200,6000),t-.1,.22)
# --- 8-10 the tap
put('fx',riser(1.9),8,1.0);pad(8,9.85,.9,1100);t_=T(1.88);x=np.sin(2*np.pi*np.cumsum(110*2**(2.0*(t_/1.88)**2))/SR)*(t_/1.88)**2;put('fx',flt(np.tanh(x*3),1800),8,.16,rev=.3)
for i,t in enumerate([8,8.5,9,9.25,9.5,9.625,9.75,9.8125,9.875]):put('fx',bell(68+[0,3,5,7,10,12,15,17,19][i],.8,5),t,.36,rev=.4,dly=.2);put('drm',kick(.8),t,.6*(t<9.8))
for i in range(10):put('drm',clap(),9.25+i*.0625,.12+.045*i)
# --- 10-14 drop
put('fx',boom(3.2,36),10,1.15,rev=.35);put('fx',crash(),10,.9,rev=.3);put('fx',bell(84,2.5,1.6),10,.4,rev=.7,dly=.5)
drums(10,14);bass(10,14);chords(10,14,1,2600,7000);arp(10,14,1)
for t in(10.62,10.87):put('fx',clunk(),t+.2,.5,rev=.2);put('fx',whoosh(.3,900,7000,.8),t-.05,.4)
put('fx',whoosh(.7,300,5000,.45),12,.7,rev=.2);[put('fx',pluck(75+[0,5,9,12][i%4]+12,.4,8),12.3+i*.0625,.16,pan=-1+i*.2,rev=.4,dly=.3)for i in range(11)];put('fx',bell(87,2,2),12.75,.4,rev=.6,dly=.5)
# --- 14-17 three punches
for t in(14,15,16):
    x=sum(supersaw(m+12,.42)for m in ch(t)[1])/2.4;put('mus',flt(x,6500)*adsr(len(x),.002,.15,.45,.1)[:,None],t,.5,rev=.25);put('fx',boom(.8,48),t,.55);put('fx',whoosh(.34,700,8000,.85),t-.3,.45)
    for o,p in((0,1),(.75,.8)):put('drm',kick(),t+o,.95*p);kicks.append(t+o)
    put('drm',clap(),t+.5,.9,rev=.2)
    for i in range(4):put('drm',hat(.02),t+.125+i*.25,.35)
    for o,m in((0,0),(.375,0),(.625,12)):n=int(.2*SR);put('mus',np.tanh(flt(saw(hz(ch(t)[0]+m),.2),900)*1.6)*adsr(n,.003,.08,.7,.03),t+o,.5)
for k,b in enumerate((14,15,16)):
    for i in range(9):put('fx',tick(1.2),b+i*.047,.6,pan=-.4,rev=.05);put('fx',pluck(75+k*2+i*1.5,.12,26,1),b+i*.047,.16,pan=-.3)
    put('fx',bell(84+[0,3,7][k],1.3,3),b+.42,.34,rev=.5,dly=.2);put('fx',clunk(),b+.42,.5,rev=.2)
for t in(6.5,6.75,7,7.25,7.5):put('fx',whoosh(.16,1500,8000,.7),t-.1,.5,pan=.4);put('fx',tick(2),t,1.0,pan=.3,rev=.2);put('fx',pluck(80+[0,3,7,5,12][int((t-6.5)*4)],.4,8),t,.2,pan=.3,rev=.4)
pad(17,20,1.3,950);put('fx',whoosh(.7,300,4000,.4),16.9,.5,rev=.3)
for i,m in enumerate([68,72,75,77,80,84,87,82]):put('fx',pluck(m,.6,6,2.2),17.29+i*.1875,.36,pan=-.6+i*.17,rev=.3,dly=.2);put('fx',tick(1.2),17.29+i*.1875,.6,pan=-.6+i*.17)
put('fx',bell(87,2,2),19.02,.5,rev=.6,dly=.4);put('fx',boom(1,50),19,.45,rev=.2)
for i,m in enumerate([72,75,80,84,82,79]):put('mus',bell(m,1.4,2.6),17.25+i*.375,.15,rev=.6,dly=.4)
for t in(17,18,19):put('drm',kick(.7),t,.6);kicks.append(t)
put('fx',riser(1.5,250,10000),18.48,1.05);[put('drm',clap(),19+i*.125,.12+.06*i)for i in range(7)]
# --- 20-28 the room
put('fx',boom(3,36),20,1.05,rev=.3);put('fx',crash(),20,.85,rev=.3);drums(20,26);bass(20,27);chords(20,27,1.05,2800,8000);arp(20,27,1.15)
LEAD=[(0,84),(.75,82),(1.5,80),(2,80),(2.75,77),(3.5,75),(4,79),(4.75,80),(5.5,82)]
for o,m in LEAD:
    x=supersaw(m,.62,.09,5);put('mus',flt(x,5200)*adsr(len(x),.01,.2,.6,.15)[:,None],20+o,.17,rev=.4,dly=.35)
for i in range(30):t=20+round(rs.rand()*32)/8;put('fx',pluck([80,82,84,87,91,92,96][rs.randint(7)],.5,7,1),t,.10,pan=rs.rand()*1.8-.9,rev=.5,dly=.3)
for t in(20.1,20.5):put('fx',whoosh(.3,900,7000,.8),t,.4)
for i in range(101):
    if i%2==0:put('fx',pluck(72+i*.24,.09,40,1),23.6+3.4*(i/100)**.8,.09,rev=.1)
put('fx',riser(2,300,11000),24.95,.9)
for i in range(16):put('drm',clap(),26+i*.0625*(1 if i<16 else 1),.10+.03*i)
for t in(26,26.5):put('drm',kick(),t,.9);kicks.append(t)
put('fx',boom(2.4,38),27,1.05,rev=.4);put('fx',crash(),27,1.0,rev=.4)
for m in(80,84,87,92):put('fx',bell(m,2.4,1.8),27,.24,rev=.7,dly=.4)
for i in range(3):put('fx',flt(noise(.08)*np.exp(-T(.08)*70)[:,None],[500,6000],'band'),27+i*.055,1.4,rev=.4)
chords(27,28,.9,7000,6000);[(put('drm',kick(),t,.9),kicks.append(t))for t in(27,27.5)]
# --- 28-32 the report
put('fx',whoosh(.5,400,6000,.4),27.8,.5);drums(28,32,full=False);bass(28,32,.8,650);pad(28,32,.9,1500);arp(30,32,.8)
for i in range(32):put('drm',hat(.018),28+i*.125,.2+.12*(i%2))
for i in range(4):put('fx',whoosh(.2,900,7000,.4),28.47+i*.125,.6,pan=.2+.2*i);put('fx',tick(1.6),28.56+i*.125,.8,pan=.2*i,rev=.15)
for i,m in enumerate([68,72,75,77,80,84,87,82]):put('fx',pluck(m,.5,7,2.2),29.12+i*.0625,.26,pan=-.2+i*.1,rev=.3)
for i in range(5):put('fx',pluck(84+[0,3,7,8,12][i],.4,8),29.7+i*.125,.2,rev=.3)
put('fx',whoosh(1.2,250,4000,.5),29.3,.5)
# --- 32-36 the network
pad(32,36,1.2,1300);arp(32,35.8,1.2,.125,24,1);arp(34,35.8,.8,.0625,36,.6);[(put('drm',kick(.8),t,.6),kicks.append(t))for t in(32,33,34,34.5,35,35.25,35.5)]
put('fx',riser(2.4,200,12000),33.5,1.25);x=crash(1.6)[::-1];put('fx',x,34.35,.8);[put('drm',clap(),35+i*.0625,.05+.035*i)for i in range(14)]
# --- 36 the mark
put('fx',boom(4,34),36,1.3,rev=.5);put('fx',crash(4),36,1.0,rev=.5)
fin=[44,51,56,60,63,68,72];d=4.6
x=sum(supersaw(m+(12 if m>50 else 0),d)for m in fin)/3.4;x=sweep(x,7000,700,.6);put('mus',x*(np.exp(-T(d)*.75)*adsr(int(d*SR),.004,.2,.95,.8))[:,None],36,.5,rev=.5)
put('mus',np.sin(2*np.pi*hz(32)*T(d))*np.exp(-T(d)*.8),36,.5)
put('fx',whoosh(.6,400,6000,.6),36.3,.5)
for i in range(9):put('fx',tick(1.2),36.62+i*.035,.4,pan=-.4+i*.1)
for i,m in enumerate([80,84,87,92]):put('mus',bell(m,2.6,1.6),37+i*.25,.26,pan=(-1)**i*.3,rev=.7,dly=.4)
put('mus',bell(96,2.8,1.4),38.4,.28,rev=.8,dly=.4)
# --- mix
sc=np.ones(N+SR*4)
for t in kicks:
    i=int(t*SR);n=int(.3*SR);sc[i:i+n]=np.minimum(sc[i:i+n],.28+.72*np.linspace(0,1,n)**1.4)
t=T(2.8);ir=np.stack([rs.randn(len(t)),rs.randn(len(t))],1)*np.exp(-t*2.6)[:,None];ir=flt(flt(ir,6500),220,'high');ir/=np.sqrt((ir**2).sum(0))
rev=sg.fftconvolve(bus['rev'],ir,axes=0)[:N+SR*4]*.75
dl=np.zeros_like(bus['dly']);src=flt(bus['dly'],[400,5000],'band')
for k in range(1,6):
    o=int(.375*k*SR);y=src[:-o]*(.55**k);dl[o:]+=y[:,::-1]if k%2 else y
m=(bus['mus']*1.45*sc[:,None]+(rev+dl)*(.45+.55*sc[:,None]))*1.0+bus['drm']*.8+bus['fx']*.75
for a,b in((9.93,10),(19.94,20),(35.95,36)): m[int(a*SR):int(b*SR)]*=np.linspace(1,.05,int(b*SR)-int(a*SR))[:,None]
m=m[:N];lo=flt(m,120);hi=flt(m,2600,'high');m=(m-lo)*1.25+lo.mean(1,keepdims=True)*.58+hi*.55;m=flt(m,28,'high')
pk=np.percentile(abs(m),99.7);m=np.tanh(m/pk*.95)
m[-int(.9*SR):]*=np.linspace(1,0,int(.9*SR))[:,None]**1.5
wf.write('music.wav',SR,(m/abs(m).max()*.93*32767).astype(np.int16))
e=[20*np.log10(np.sqrt((m[i*SR:(i+1)*SR]**2).mean())+1e-6)for i in range(D)];print(' '.join(f'{i}:{v:.0f}'for i,v in enumerate(e)))
for a,b in((10,14),(20,24),(28,32)):
    f,P=sg.welch(m[a*SR:b*SR].mean(1),SR,nperseg=8192);tot=P.sum();print(a,[round(10*np.log10(P[(f>=l)&(f<h)].sum()/tot),1)for l,h in((20,60),(60,120),(120,250),(250,500),(500,1000),(1000,2000),(2000,4000),(4000,8000),(8000,16000))])
