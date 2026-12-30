import{B as Te,C as Re,D as Y,E as qe,a as K,c as de,d as fe,e as me,f as re,h as he,i as ye,j as we,k as ge,l as B,m as V,n as A,o as be,q as ze,r as se,s as D,t as Se,u as Ce,v as Le,w as Fe}from"./chunk-KL6NZOBD.js";import{a as f}from"./chunk-2NES5BPR.js";import{a as L,b as Pe,i as Me}from"./chunk-T4K7HEZI.js";import"./chunk-AGHHY7C5.js";var m=s=>{let l=String(s);return/[.e]/.test(l)?l:l+"."},W=(...s)=>`vec${s.length}(${s.map(m)})`,N=s=>W(...[1,3,5].map(l=>parseInt(s.slice(l,l+2),16)/255)),F=new V(...Pe).normalize(),E=`
const vec3 FELT=${N("#0C3F2C")}, FELTLO=${N("#08301F")}, STICKER=${N("#F2C230")}, STICKERLO=${N("#DDAA12")}, INK=${N("#14201A")};
const vec3 L=${W(F.x,F.y,F.z)};
const float CW=${m(L.w)}, CH=${m(L.h)};
uniform vec4 uPool; uniform vec3 uSun; uniform float uLight;
// Lit floor: bright in the middle, falling off; uLight brings the lamps up from the back of the room to the front.
float pool(vec2 p){ return 1.-smoothstep(.5,1.3,length((p-uPool.xy)/uPool.zw)); }
float lamps(vec2 p){ return smoothstep(0.,1.,uLight*2.6-clamp((p.y-uPool.y)/uPool.w*.5+.5,0.,1.)*1.6); }
// Low sun through tall windows on the left: panes of light lying across the floor.
float sun(vec2 p){
  vec2 d=${W(+(-F.x/Math.hypot(F.x,F.z)).toFixed(4),+(-F.z/Math.hypot(F.x,F.z)).toFixed(4))}; vec2 q=vec2(dot(p,d),dot(p,vec2(-d.y,d.x)))/uSun.x; q.y=mod(q.y+uSun.y,8.2)-4.1; q.x+=uSun.z;
  float s=.16, w=1.-smoothstep(3.-s,3.+s,abs(q.y)), l=1.-smoothstep(8.6-s,8.6+s,abs(q.x));
  float bars=smoothstep(.10-s*.4,.10+s*.6,abs(q.y))*smoothstep(.12-s*.4,.12+s*.7,abs(mod(q.x+2.15,4.3)-2.15));
  return w*l*mix(.35,1.,bars);
}
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }`,Ie=`
attribute vec4 aPos, aRot, aInfo; // xyz+size, yaw lean roll pulse, sheet cell + is visitor + lift + hello
vec3 turn(vec3 p){
  float c=cos(aRot.z), s=sin(aRot.z); p.xy=vec2(p.x*c-p.y*s,p.x*s+p.y*c);
  c=cos(aRot.x); s=sin(aRot.x); p.xz=vec2(p.x*c+p.z*s,-p.x*s+p.z*c);
  c=cos(aRot.y); s=sin(aRot.y); p.yz=vec2(p.y*c+p.z*s,-p.y*s+p.z*c); return p;
}
vec3 place(vec3 p){ return turn(p*aPos.w)+aPos.xyz; }`,ke=`${E}${Ie}
attribute vec4 aFace; // normal, 1 = front, -1 = back (printed the same, like a badge that may flip on its lanyard)
varying vec3 vN, vP, vW; varying vec4 vInfo; varying vec3 vLit; varying float vFront;
void main(){
  vec3 w=place(position); vN=turn(aFace.xyz); vP=position; vW=w; vInfo=vec4(aInfo.xy,aRot.w,aInfo.w); vFront=aFace.w;
  vLit=vec3(pool(aPos.xz),lamps(aPos.xz),w.z);
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`,De=`
float arc(vec2 p, float cx, float r, float h){ p.x-=cx; float e=sqrt(r*r-h*h); return abs(p.y)<h&&p.x>0.?abs(length(p)-r):length(vec2(p.x-e,abs(p.y)-h)); }
float wave(vec2 p){ return min(min(arc(p,-10.87,6.,3.5),arc(p,-10.,10.,6.)),arc(p,-9.12,14.,8.5))-1.35; }`,Ne=`${E}${De}
uniform sampler2D uSheet, uYou; uniform vec2 uSheetSize;
varying vec3 vN, vP, vW; varying vec4 vInfo; varying vec3 vLit; varying float vFront;
float cut(float d){ float w=max(fwidth(d),1e-5); return 1.-smoothstep(-w*.6,w*.6,d); }
void main(){
  bool you=vInfo.y>.5; float id=floor(vInfo.x+.5); vec2 p=vP.xy; if(vFront<-.5) p.x=-p.x; vec3 N=normalize(vN);
  float edge=box(p-vec2(0.,CH*.5),vec2(CW,CH)*.5,${m(L.r)});
  vec3 col=vec3(1.);
  vec2 sp=p-vec2(${m(L.sx)},${m(L.sy)}); float r=${m(L.sr)}, t=vInfo.z;
  float pop=t<.7?sin(min(t/.35,1.)*3.1416)*.22*exp(-t*2.):0.;
  // Textures are read outside the branch below so their detail level is right.
  vec2 c=vec2((p.x+.5),(1.125-p.y)/${m(f.h/f.w)}); vec2 uv=(vec2(mod(id,${m(f.cols)}),floor(id/${m(f.cols)}))+clamp(c,.004,.996))*${W(f.w,f.h)}/uSheetSize;
  vec2 g=vec2(1.,-${m(f.w/f.h)}); vec2 dx=dFdx(p)*g*${W(f.w,f.h)}/uSheetSize*.62, dy=dFdy(p)*g*${W(f.w,f.h)}/uSheetSize*.62;
  vec2 print=textureGrad(uSheet,uv,dx,dy).rg;
  vec2 mine=texture2D(uYou,vec2((p.x+.46)/.92,(1.13-p.y)/.4025),-.6).rg;
  if(abs(vFront)>.5){
    if(you){ col=mix(STICKER,vec3(1.),cut(-edge-.052)); print=mine*step(abs(p.x),.46)*step(.7275,p.y)*step(p.y,1.13); sp=p-vec2(-.21,.34); r=.18; }
    else print*=step(.6875,p.y)*step(p.y,1.125);
    col=mix(col,INK,print.r); col=mix(col,you?INK:${N("#4E5B54")},print.g);
    float d=length(sp)-r*(1.+pop), a=cut(wave(sp/(r*(1.+pop))*17.)*r/17.);
    col=mix(col,you?INK:STICKER,cut(d)); col=mix(col,you?STICKER:INK,a);
    // Hello: two rings leave the sticker, like the wave in the logo.
    for(float i=0.;i<2.;i++){ float k=(t-i*.13)/.75; if(k>0.&&k<1.) col=mix(col,you?INK:STICKER,cut(abs(length(sp)-r-k*.55)-.022*(1.-k))*(1.-k)); }
    col=mix(col,FELTLO,cut(box(p-vec2(0.,1.205),vec2(.12,.02),.02)));            // slot
    vec2 en=normalize(p-vec2(0.,CH*.5)); col*=1.-.16*smoothstep(-.02,-.002,edge)*smoothstep(-.2,.9,dot(en,vec2(.75,-.6)));
  } else if(you) col=mix(vec3(1.),STICKERLO,.25);
  float d=max(dot(N,L),0.), beam=sun((vW-L*(vW.y/L.y)).xz), lit=.62+.12*beam+(.32+.26*beam)*d;
  col*=min(mix(vec3(.74,.86,.80),vec3(1.,.992,.965),clamp(lit,0.,1.))*mix(.86,1.,clamp(lit,0.,1.)),vec3(1.));
  col*=mix(vec3(.80,.90,.85),vec3(1.),smoothstep(-.05,.42,p.y));                    // felt bounces a little green on the lower edge
  col*=mix(vec3(.60,.70,.65),vec3(1.),you?1.:vLit.x)*mix(.30,1.,vLit.y);
  gl_FragColor=vec4(col,1.);
}`,We=`${E}${Ie}
varying vec2 vP;
void main(){ vP=vec2(position.x*1.5,mix(-.04,CH+.24,position.y)); vec3 w=place(vec3(vP,0.)); w-=L*(w.y/L.y);
  // Edge-on to the light a card still has some thickness.
  vec2 side=normalize(vec2(-L.z,L.x)); w.xz+=side*sign(dot(turn(vec3(1.,0.,0.)).xz,side))*position.x*.2; gl_Position=projectionMatrix*viewMatrix*vec4(w.x,0.,w.z,1.); }`,_e=`${E}
varying vec2 vP;
void main(){ float h=max(vP.y,0.), w=.012+h*.115, d=box(vP-vec2(0.,CH*.5),vec2(CW,CH)*.5,${m(L.r)}); gl_FragColor=vec4((1.-smoothstep(-w,w,d))*mix(1.,.72,h/CH),0.,0.,1.); }`,Ae=`${E}
attribute vec4 aA, aB, aC, aD; // ends (w = slack, w = strength), grown pulse bend side, twang width flash mine
uniform vec2 uRes; uniform float uPx;
vec3 curve(float t){
  vec3 a=aA.xyz, b=aB.xyz, d=b-a; float len=length(d.xz)+.001; vec3 side=vec3(-d.z,0.,d.x)/len;
  vec3 p=mix(a,b,t); p.y-=min(.1+.05*len,.45*min(a.y,b.y)+.1)*4.*t*(1.-t); p+=vec3(side.x,.6,side.z)*aD.x*sin(t*3.1416);
  float s=t*len, e=(1.-t)*len; vec3 q=mix(a,b,t); q.y=.03+a.y*exp(-s*5.)+b.y*exp(-e*5.);
  q+=side*(aC.z*sin(t*3.1416)+aC.w*sin(t*6.2832))*(.18+.06*len);
  p=mix(p,q,aA.w); p.y=max(p.y,.03); return p;
}`,He=`${Ae}
varying vec2 vT; varying vec4 vC; varying float vW;
void main(){
  float t=position.x*aC.x, e=.008; vec3 w=curve(t), w2=curve(t+e);
  vec4 a=projectionMatrix*viewMatrix*vec4(w,1.), b=projectionMatrix*viewMatrix*vec4(w2,1.);
  vec2 dir=normalize((b.xy/b.w-a.xy/a.w)*uRes+1e-5), nrm=vec2(-dir.y,dir.x);
  float px=max(aD.y*uPx/a.w,.5); vW=px; px+=.8;                                   // half width in device px, plus a soft edge
  a.xy+=nrm*position.y*px*2./uRes*a.w; vT=vec2(t,position.y*px); vC=vec4(aB.w,aC.y,aD.z,mix(.5,1.,pool(w.xz))*mix(.25,1.,lamps(w.xz)));
  gl_Position=a;
}`,Ge=`${E}
varying vec2 vT; varying vec4 vC; varying float vW;
void main(){
  float a=clamp(vW+.5-abs(vT.y),0.,1.), q=(vT.x-vC.y)*9.;
  float bead=exp(-q*q)+.5*exp(-max(vC.y-vT.x,0.)*7.)*step(vT.x,vC.y)*step(vC.y,1.2);
  vec3 c=mix(STICKER*(.93-.13*vT.y/(vW+.8)),vec3(1.,.97,.82),clamp(bead,0.,1.)); c*=vC.w;
  gl_FragColor=vec4(c,a*clamp(vC.x+bead+vC.z,0.,1.));
}`,Ke=`${Ae}
varying vec2 vT;
void main(){
  float t=position.x*aC.x; vec3 w=curve(t), w2=curve(t+.008); w-=L*(w.y/L.y); w2-=L*(w2.y/L.y);
  vec4 a=projectionMatrix*viewMatrix*vec4(w.x,0.,w.z,1.), b=projectionMatrix*viewMatrix*vec4(w2.x,0.,w2.z,1.);
  vec2 dir=normalize((b.xy/b.w-a.xy/a.w)*uRes+1e-5); a.xy+=vec2(-dir.y,dir.x)*position.y*max(uPx*.05/a.w,1.5)*2./uRes*a.w;
  vT=vec2(position.y,(aB.w+aD.z)*step(.001,aC.x)); gl_Position=a;
}`,Be="varying vec2 vT; void main(){ gl_FragColor=vec4((1.-vT.x*vT.x)*min(vT.y*vT.y*1.1,.55),0.,0.,1.); }",Oe="varying vec2 vX; void main(){ vX=position.xz; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }",Ue=`${E}
varying vec2 vX;
uniform sampler2D uShade, uDigits, uWords; uniform vec2 uRes;
uniform vec4 uNum;      // x middle, z of the foot, size across, size deep
uniform vec4 uReel[3];  // left edge, width, digit, next digit
uniform vec3 uTurn; uniform vec4 uLine; uniform vec4 uStrip; uniform vec2 uCellSize; uniform float uFill, uFlash;
uniform sampler2D uGoal; uniform vec4 uSay; // half width, far z, near z, how far in
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float digit(float d, vec2 q, vec2 gx, vec2 gy){
  if(d>9.5) return 0.;
  vec2 uv=vec2(q.x/uCellSize.x,.5-(q.y-.5)/uCellSize.y); if(uv.x<-.5||uv.x>.5||uv.y<0.||uv.y>1.) return 0.; uv.x+=.5;
  vec2 cell=vec2(mod(d,4.),floor(d/4.)), k=vec2(.25,1./3.); vec2 s=k/uCellSize;
  return textureGrad(uDigits,(cell+uv)*k,gx*s,gy*s).r;
}
// The number at a point: digits ride past a window as tall as they are, like a counter wheel.
float number(vec2 q, vec2 gx, vec2 gy){
  if(q.y<-.03||q.y>1.03) return 0.;
  for(int i=0;i<3;i++){ vec4 r=uReel[i]; float x=q.x-r.x; if(x>-.06&&x<r.y+.06){
    float f=uTurn[i]*1.16, y=q.y-f; x-=r.y*.5; return max(digit(r.z,vec2(x,y),gx,gy),digit(r.w,vec2(x,y+1.16),gx,gy)*step(.0001,uTurn[i])); } }
  return 0.;
}
// "Goal reached.", rolling up out of the goal line.
float words(vec2 p, vec2 gx, vec2 gy){
  vec2 uv=vec2(p.x/uSay.x*.5+.5,(p.y-uSay.y)/(uSay.z-uSay.y)); if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return 0.;
  uv.y-=1.-uSay.w; return uv.y<0.?0.:textureGrad(uGoal,uv,gx,gy).r;
}
void main(){
  float sh=texture2D(uShade,gl_FragCoord.xy/uRes).r, pl=pool(vX);
  float px=length(fwidth(vX));
  float grain=(noise(vX*vec2(38.,90.))+noise(vX*vec2(97.,41.))-1.)*(1.-smoothstep(.012,.05,px))+(noise(vX*2.3)-.5)*.35;
  float beam=sun(vX)*(1.-sh);
  vec3 col=mix(FELTLO,FELT,pl)*(1.+grain*.10)*mix(.94,1.2,beam);
  vec3 dark=mix(vec3(1.),vec3(.36,.44,.42),sh);
  // The number is a thick vinyl sheet on the felt: lit top, a darker side toward us, its own shadow to the right.
  vec2 q=vec2((vX.x-uNum.x)/uNum.z,(uNum.y-vX.y)/uNum.w), gx=dFdx(q), gy=dFdy(q);
  float w=clamp(length(fwidth(q))*90.,.08,.45); // edge softness, about one pixel
  float top=0., side=0., drop=0.; vec2 th=vec2(0.,.075/uNum.w);
  if(q.y>-.15&&q.y<1.2){
  top=smoothstep(.5-w,.5+w,number(q,gx,gy));
  for(float i=1.;i<=4.;i++) side=max(side,number(q+th*i*.25,gx,gy));
  side=smoothstep(.5-w,.5+w,side);
  drop=smoothstep(.2,.8,max(number(q+vec2(-.085/uNum.z,-.02/uNum.w),gx,gy),number(q+vec2(-.05/uNum.z,.05/uNum.w),gx,gy)));
  }
  vec2 k=vec2(.5/uSay.x,1./(uSay.z-uSay.y)), hx=dFdx(vX)*k, hy=dFdy(vX)*k;
  if(uSay.w>.001&&vX.y>uSay.y&&vX.y<uSay.z+.1){
    float b=clamp(length(abs(hx)+abs(hy))*60.,.1,.45);
    top=max(top,smoothstep(.5-b,.5+b,words(vX,hx,hy)));
    side=max(side,smoothstep(.5-b,.5+b,max(words(vX-vec2(0.,.03),hx,hy),words(vX-vec2(0.,.06),hx,hy))));
    drop=max(drop,smoothstep(.2,.8,words(vX-vec2(.07,.02),hx,hy)));
  }
  col*=mix(1.,.62,drop*(1.-side));
  float edge=mix(.86,1.,smoothstep(0.,.10,min(q.y+.03,1.03-q.y))); vec3 T=min(uTurn,1.-uTurn); edge=mix(1.,edge,min((T.x+T.y+T.z)*9.,1.));
  vec3 lamp=vec3(mix(.80,1.,pl)*mix(.92,1.,beam));
  col=mix(col,STICKERLO*.80*lamp,side); col=mix(col,mix(STICKER*edge,vec3(1.,.96,.80),uFlash)*lamp,top);
  // Goal line and its words, painted on.
  vec2 uv=vec2(vX.x/uStrip.x*.5+.5,(vX.y-uLine.z)/(uLine.w-uLine.z)); vec4 s=texture2D(uWords,uv,-.7);
  if(vX.y>uLine.x-.05&&vX.y<uLine.w+.05){
    float hw=uStrip.x, fx=fwidth(vX.x), fz=fwidth(vX.y);
    float line=smoothstep(-fz,fz,vX.y-uLine.x)*smoothstep(-fz,fz,uLine.y-vX.y)*smoothstep(-fx,fx,hw-abs(vX.x));
    float full=smoothstep(-fx,fx,-hw+2.*hw*uFill-vX.x);
    col=mix(col,mix(mix(col,vec3(1.),.24),mix(STICKER,vec3(1.),uFlash)*lamp,full),line);
    if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) col=mix(col,vec3(1.)*lamp,s.r);
  }
  col*=dark; col*=mix(.42,1.,lamps(vX));
  col+=(hash(gl_FragCoord.xy)-.5)/255.;
  gl_FragColor=vec4(col,1.);
}`;function je(){let s=[],{w:l,h:c,r:h,t:R}=L;for(let[y,v,p]of[[l/2-h,h,-90],[l/2-h,c-h,0],[-l/2+h,c-h,90],[-l/2+h,h,180]])for(let u=0;u<=5;u++){let w=(p+u*18)*Math.PI/180;s.push([y+Math.cos(w)*h,v+Math.sin(w)*h,Math.cos(w),Math.sin(w)])}let i=[],X=[],d=(y,v,p,u,w,C,n)=>{i.push(y,v,p),X.push(u,w,C,n)};for(let y=0;y<s.length;y++){let v=s[y],p=s[(y+1)%s.length];d(0,c/2,R,0,0,1,1),d(v[0],v[1],R,0,0,1,1),d(p[0],p[1],R,0,0,1,1),d(0,c/2,0,0,0,-1,-1),d(p[0],p[1],0,0,0,-1,-1),d(v[0],v[1],0,0,0,-1,-1);for(let[u,w]of[[v,R],[v,0],[p,0],[v,R],[p,0],[p,R]])d(u[0],u[1],w,u[2],u[3],0,0)}return[new Float32Array(i),new Float32Array(X)]}function Qe(s,l,c){let i=new qe({canvas:s,antialias:!0,alpha:!1,powerPreference:"high-performance",stencil:!1});i.setClearColor(new ze(0),1),i.info.autoReset=!1;let X=null;i.debug.onShaderError=(e,o,a,x)=>{X=(e.getShaderInfoLog(a)||"")+(e.getShaderInfoLog(x)||"")||"link"};let d=(e,o=!0)=>{let a=new Fe(e);return a.colorSpace=we,a.flipY=!1,a.generateMipmaps=o,a.minFilter=o?ye:he,a.anisotropy=Math.min(8,i.capabilities.getMaxAnisotropy()),a},y=d(c.badges),v=d(c.you),p=d(c.digits.canvas),u=d(c.words),w=d(c.goal),C=new be(4,4,{depthBuffer:!1,generateMipmaps:!1}),n={uPool:{value:new A},uSun:{value:new V},uLight:{value:0},uRes:{value:new B},uPx:{value:1},uSheet:{value:y},uYou:{value:v},uSheetSize:{value:new B(c.badges.width,c.badges.height)},uShade:{value:C.texture},uDigits:{value:p},uWords:{value:u},uGoal:{value:w},uSay:{value:new A(1,0,1,0)},uNum:{value:new A},uReel:{value:[0,1,2].map(()=>new A)},uTurn:{value:new V},uLine:{value:new A},uStrip:{value:new A},uCellSize:{value:new B(c.digits.cw,c.digits.ch)},uFill:{value:0},uFlash:{value:0}},O={...n,uRes:{value:new B},uPx:{value:1}},_=(e,o,a={},x=n)=>new Te({vertexShader:e,fragmentShader:o,uniforms:x,...a}),q=(e,o)=>{let a=new Le(new Float32Array(e*o),o);return a.setUsage(ge),a},J=q(l,4),Q=q(l,4),Z=q(l,4),le={aPos:J,aRot:Q,aInfo:Z},[Ee,Xe]=je(),U=new Y;U.setAttribute("position",new D(Ee,3)),U.setAttribute("aFace",new D(Xe,4));let ee=new Y;ee.setAttribute("position",new D(new Float32Array([-.5,0,0,.5,0,0,.5,1,0,-.5,0,0,.5,1,0,-.5,1,0]),3));for(let e of[U,ee]){for(let o in le)e.setAttribute(o,le[o]);e.instanceCount=l}let $=new Y,ce=[],ve=[];for(let e=0;e<=36;e++)ce.push(e/36,-1,0,e/36,1,0),e<36&&ve.push(e*2,e*2+1,e*2+2,e*2+1,e*2+3,e*2+2);$.setAttribute("position",new D(new Float32Array(ce),3)),$.setIndex(ve);let te=q(420,4),oe=q(420,4),ae=q(420,4),ie=q(420,4);for(let[e,o]of Object.entries({aA:te,aB:oe,aC:ae,aD:ie}))$.setAttribute(e,o);let ue=new Se;ue.setAttribute("position",new D(new Float32Array([-90,0,60,90,0,60,90,0,-120,-90,0,60,90,0,-120,-90,0,-120]),3));let H=(e,o,a,x)=>{let b=new Ce(o,a);return b.frustumCulled=!1,b.renderOrder=x,e.add(b),b},pe={blending:fe,blendEquation:me,blendSrc:re,blendDst:re,depthTest:!1,depthWrite:!1,transparent:!0,side:K},j=new se,G=new se;H(j,ee,_(We,_e,pe,O),0);let $e=H(j,$,_(Ke,Be,pe,O),1);H(G,ue,_(Oe,Ue,{depthTest:!1,depthWrite:!1,side:K}),0),H(G,U,_(ke,Ne,{side:K}),1),H(G,$,_(He,Ge,{transparent:!0,depthWrite:!1,blending:de,side:K}),2);let g=new Re,k,ne=1,xe=1,P=(e,o,a,x,b,T)=>{let z=o*4,S=e.array;S[z]=a,S[z+1]=x,S[z+2]=b,S[z+3]=T};return{renderer:i,size(e,o,a){k=e,ne=a,i.setDrawingBufferSize(e.W,e.H,a);let x=s.width,b=s.height,T=a>1.7?.5:a>1.2?.67:1;C.setSize(Math.ceil(x*T),Math.ceil(b*T)),xe=T,n.uRes.value.set(x,b),O.uRes.value.set(C.width,C.height),g.fov=e.fov*180/Math.PI,g.aspect=e.W/e.H,g.near=1,g.far=200,g.updateProjectionMatrix();let z=e.floor(0,0),S=e.floor(0,e.H),t=e.floor(e.W,e.H*.5);n.uPool.value.set(0,(z[1]+S[1])/2+(e.phone?0:.8),t[0]*(e.phone?1.5:1.02),(S[1]-z[1])/2*1.02),n.uSun.value.set(e.phone?.62:1.05,e.phone?1.2:2.6,e.phone?.4:1.2),n.uLine.value.set(o.l0,o.l1,o.t0,o.t1)},async ready(){for(let o of[y,p,u,w,v])i.initTexture(o),await new Promise(a=>setTimeout(a));i.setRenderTarget(C);let e=i.compileAsync(j,g);i.setRenderTarget(null),await Promise.race([Promise.all([e,i.compileAsync(G,g)]),new Promise(o=>setTimeout(o,6e3))])},print(){v.needsUpdate=!0},words(e){e&&u.dispose(),u.needsUpdate=!0},draw(e){e.people.forEach((t,r)=>{P(J,r,t.x,t.y+t.lift,t.z,t.s),P(Q,r,t.yaw+t.spin,t.lean,t.roll,t.pulse),P(Z,r,t.id,t.g?0:1,0,0)}),J.needsUpdate=Q.needsUpdate=Z.needsUpdate=!0;let o=e.threads.filter(t=>t.alpha+t.flash>.015),a=Math.max(0,o.length-420),x=o.length-a;for(let t=0;t<x;t++){let r=o[a+t],M=r.pa,I=r.pb;P(te,t,M[0],M[1],M[2],r.slack),P(oe,t,I[0],I[1],I[2],r.alpha),P(ae,t,r.grown,r.bead,r.b1,r.b2),P(ie,t,r.twang,r.wide,r.flash,0)}for(let t of[te,oe,ae,ie])t.clearUpdateRanges(),t.addUpdateRange(0,x*4),t.needsUpdate=!0;$.instanceCount=x;let[b,T]=Me(e.reels,c.digits.widths,e.gap),z=-b/2;e.reels.forEach(([t,r,M],I)=>{n.uReel.value[I].set(z,T[I],t,r),z+=T[I]+(t===10?M*M*(3-2*M):1)*e.gap}),n.uTurn.value.set(e.reels[0][2],e.reels[1][2],e.reels[2][2]),n.uNum.value.set(0,e.foot,e.across,e.deep),n.uStrip.value.x=e.half,n.uSay.value.set(e.say.half,e.say.z0,e.say.z1,e.say.k),n.uFill.value=e.fill,n.uLight.value=e.light,n.uFlash.value=e.flash;let S=k.H/2/Math.tan(k.fov/2);if(n.uPx.value=S*ne,O.uPx.value=S*ne*xe,g.position.set(e.cam[0],k.cy+e.cam[1],k.cz+e.cam[2]),g.rotation.set(-k.pitch,0,e.cam[3]),i.info.reset(),i.setRenderTarget(C),i.clear(),i.render(j,g),i.setRenderTarget(null),i.render(G,g),X)throw new Error(X)},lite(e){$e.visible=!e},dispose(){i.dispose(),C.dispose()}}}export{Qe as makeGL};
