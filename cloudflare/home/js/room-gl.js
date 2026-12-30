// Draws the room with WebGL. Six draw calls: shadows of badges and of threads into a small buffer, then floor, badges, threads.
// The badges are flat cards on a flat floor, so each shadow is worked out exactly: sharp at the feet, softer toward the top.
// Colours are written straight to the screen (no tone mapping), so sticker yellow here is sticker yellow in the CSS.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, ShaderMaterial, BufferGeometry, InstancedBufferGeometry, BufferAttribute, InstancedBufferAttribute,
  CanvasTexture, WebGLRenderTarget, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, CustomBlending, MaxEquation, OneFactor, NormalBlending,
  DynamicDrawUsage, DoubleSide, Vector2, Vector3, Vector4, Color,
} from 'three';
import { CARD, LIGHT, numberWidth } from './room-view.js';
import { CELL } from './room-paint.js';

const n = v => { const s = String(v); return /[.e]/.test(s) ? s : s + '.'; };
const vec = (...a) => `vec${a.length}(${a.map(n)})`;
const hex = h => vec(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
const L = new Vector3(...LIGHT).normalize();

const COMMON = `
const vec3 FELT=${hex('#0C3F2C')}, FELTLO=${hex('#08301F')}, STICKER=${hex('#F2C230')}, STICKERLO=${hex('#DDAA12')}, INK=${hex('#14201A')};
const vec3 L=${vec(L.x, L.y, L.z)};
const float CW=${n(CARD.w)}, CH=${n(CARD.h)};
uniform vec4 uPool; uniform vec3 uSun; uniform float uLight;
// Lit floor: bright in the middle, falling off; uLight brings the lamps up from the back of the room to the front.
float pool(vec2 p){ return 1.-smoothstep(.5,1.3,length((p-uPool.xy)/uPool.zw)); }
float lamps(vec2 p){ return smoothstep(0.,1.,uLight*2.6-clamp((p.y-uPool.y)/uPool.w*.5+.5,0.,1.)*1.6); }
// Low sun through tall windows on the left: panes of light lying across the floor.
float sun(vec2 p){
  vec2 d=${vec(+(-L.x/Math.hypot(L.x,L.z)).toFixed(4), +(-L.z/Math.hypot(L.x,L.z)).toFixed(4))}; vec2 q=vec2(dot(p,d),dot(p,vec2(-d.y,d.x)))/uSun.x; q.y=mod(q.y+uSun.y,8.2)-4.1; q.x+=uSun.z;
  float s=.16, w=1.-smoothstep(3.-s,3.+s,abs(q.y)), l=1.-smoothstep(8.6-s,8.6+s,abs(q.x));
  float bars=smoothstep(.10-s*.4,.10+s*.6,abs(q.y))*smoothstep(.12-s*.4,.12+s*.7,abs(mod(q.x+2.15,4.3)-2.15));
  return w*l*mix(.35,1.,bars);
}
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }`;
const PLACE = `
attribute vec4 aPos, aRot, aInfo; // xyz+size, yaw lean roll pulse, sheet cell + is visitor + lift + hello
vec3 turn(vec3 p){
  float c=cos(aRot.z), s=sin(aRot.z); p.xy=vec2(p.x*c-p.y*s,p.x*s+p.y*c);
  c=cos(aRot.x); s=sin(aRot.x); p.xz=vec2(p.x*c+p.z*s,-p.x*s+p.z*c);
  c=cos(aRot.y); s=sin(aRot.y); p.yz=vec2(p.y*c+p.z*s,-p.y*s+p.z*c); return p;
}
vec3 place(vec3 p){ return turn(p*aPos.w)+aPos.xyz; }`;

/* ---- Badges ---- */
const CARD_V = `${COMMON}${PLACE}
attribute vec4 aFace; // normal, 1 = front, -1 = back (printed the same, like a badge that may flip on its lanyard)
varying vec3 vN, vP, vW; varying vec4 vInfo; varying vec3 vLit; varying float vFront;
void main(){
  vec3 w=place(position); vN=turn(aFace.xyz); vP=position; vW=w; vInfo=vec4(aInfo.xy,aRot.w,aInfo.w); vFront=aFace.w;
  vLit=vec3(pool(aPos.xz),lamps(aPos.xz),w.z);
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`;
const arcs = `
float arc(vec2 p, float cx, float r, float h){ p.x-=cx; float e=sqrt(r*r-h*h); return abs(p.y)<h&&p.x>0.?abs(length(p)-r):length(vec2(p.x-e,abs(p.y)-h)); }
float wave(vec2 p){ return min(min(arc(p,-10.87,6.,3.5),arc(p,-10.,10.,6.)),arc(p,-9.12,14.,8.5))-1.35; }`;
const CARD_F = `${COMMON}${arcs}
uniform sampler2D uSheet, uYou; uniform vec2 uSheetSize;
varying vec3 vN, vP, vW; varying vec4 vInfo; varying vec3 vLit; varying float vFront;
float cut(float d){ float w=max(fwidth(d),1e-5); return 1.-smoothstep(-w*.6,w*.6,d); }
void main(){
  bool you=vInfo.y>.5; float id=floor(vInfo.x+.5); vec2 p=vP.xy; if(vFront<-.5) p.x=-p.x; vec3 N=normalize(vN);
  float edge=box(p-vec2(0.,CH*.5),vec2(CW,CH)*.5,${n(CARD.r)});
  vec3 col=vec3(1.);
  vec2 sp=p-vec2(${n(CARD.sx)},${n(CARD.sy)}); float r=${n(CARD.sr)}, t=vInfo.z;
  float pop=t<.7?sin(min(t/.35,1.)*3.1416)*.22*exp(-t*2.):0.;
  // Textures are read outside the branch below so their detail level is right.
  vec2 c=vec2((p.x+.5),(1.125-p.y)/${n(CELL.h / CELL.w)}); vec2 uv=(vec2(mod(id,${n(CELL.cols)}),floor(id/${n(CELL.cols)}))+clamp(c,.004,.996))*${vec(CELL.w, CELL.h)}/uSheetSize;
  vec2 g=vec2(1.,-${n(CELL.w / CELL.h)}); vec2 dx=dFdx(p)*g*${vec(CELL.w, CELL.h)}/uSheetSize*.62, dy=dFdy(p)*g*${vec(CELL.w, CELL.h)}/uSheetSize*.62;
  vec2 print=textureGrad(uSheet,uv,dx,dy).rg;
  vec2 mine=texture2D(uYou,vec2((p.x+.46)/.92,(1.13-p.y)/.4025),-.6).rg;
  if(abs(vFront)>.5){
    if(you){ col=mix(STICKER,vec3(1.),cut(-edge-.052)); print=mine*step(abs(p.x),.46)*step(.7275,p.y)*step(p.y,1.13); sp=p-vec2(-.21,.34); r=.18; }
    else print*=step(.6875,p.y)*step(p.y,1.125);
    col=mix(col,INK,print.r); col=mix(col,you?INK:${hex('#4E5B54')},print.g);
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
}`;

/* ---- Badge shadows: the card laid along the light onto the floor ---- */
const SHADE_V = `${COMMON}${PLACE}
varying vec2 vP;
void main(){ vP=vec2(position.x*1.5,mix(-.04,CH+.24,position.y)); vec3 w=place(vec3(vP,0.)); w-=L*(w.y/L.y);
  // Edge-on to the light a card still has some thickness.
  vec2 side=normalize(vec2(-L.z,L.x)); w.xz+=side*sign(dot(turn(vec3(1.,0.,0.)).xz,side))*position.x*.2; gl_Position=projectionMatrix*viewMatrix*vec4(w.x,0.,w.z,1.); }`;
const SHADE_F = `${COMMON}
varying vec2 vP;
void main(){ float h=max(vP.y,0.), w=.012+h*.115, d=box(vP-vec2(0.,CH*.5),vec2(CW,CH)*.5,${n(CARD.r)}); gl_FragColor=vec4((1.-smoothstep(-w,w,d))*mix(1.,.72,h/CH),0.,0.,1.); }`;

/* ---- Threads: a string tied to two stickers. Taut when it snaps on, then it goes slack and drops to the floor. ---- */
const LINE = `${COMMON}
attribute vec4 aA, aB, aC, aD; // ends (w = slack, w = strength), grown pulse bend side, twang width flash mine
uniform vec2 uRes; uniform float uPx;
vec3 curve(float t){
  vec3 a=aA.xyz, b=aB.xyz, d=b-a; float len=length(d.xz)+.001; vec3 side=vec3(-d.z,0.,d.x)/len;
  vec3 p=mix(a,b,t); p.y-=min(.1+.05*len,.45*min(a.y,b.y)+.1)*4.*t*(1.-t); p+=vec3(side.x,.6,side.z)*aD.x*sin(t*3.1416);
  float s=t*len, e=(1.-t)*len; vec3 q=mix(a,b,t); q.y=.03+a.y*exp(-s*5.)+b.y*exp(-e*5.);
  q+=side*(aC.z*sin(t*3.1416)+aC.w*sin(t*6.2832))*(.18+.06*len);
  p=mix(p,q,aA.w); p.y=max(p.y,.03); return p;
}`;
const LINE_V = `${LINE}
varying vec2 vT; varying vec4 vC; varying float vW;
void main(){
  float t=position.x*aC.x, e=.008; vec3 w=curve(t), w2=curve(t+e);
  vec4 a=projectionMatrix*viewMatrix*vec4(w,1.), b=projectionMatrix*viewMatrix*vec4(w2,1.);
  vec2 dir=normalize((b.xy/b.w-a.xy/a.w)*uRes+1e-5), nrm=vec2(-dir.y,dir.x);
  float px=max(aD.y*uPx/a.w,.5); vW=px; px+=.8;                                   // half width in device px, plus a soft edge
  a.xy+=nrm*position.y*px*2./uRes*a.w; vT=vec2(t,position.y*px); vC=vec4(aB.w,aC.y,aD.z,mix(.5,1.,pool(w.xz))*mix(.25,1.,lamps(w.xz)));
  gl_Position=a;
}`;
const LINE_F = `${COMMON}
varying vec2 vT; varying vec4 vC; varying float vW;
void main(){
  float a=clamp(vW+.5-abs(vT.y),0.,1.), q=(vT.x-vC.y)*9.;
  float bead=exp(-q*q)+.5*exp(-max(vC.y-vT.x,0.)*7.)*step(vT.x,vC.y)*step(vC.y,1.2);
  vec3 c=mix(STICKER*(.93-.13*vT.y/(vW+.8)),vec3(1.,.97,.82),clamp(bead,0.,1.)); c*=vC.w;
  gl_FragColor=vec4(c,a*clamp(vC.x+bead+vC.z,0.,1.));
}`;
const LINE_SHADE_V = `${LINE}
varying vec2 vT;
void main(){
  float t=position.x*aC.x; vec3 w=curve(t), w2=curve(t+.008); w-=L*(w.y/L.y); w2-=L*(w2.y/L.y);
  vec4 a=projectionMatrix*viewMatrix*vec4(w.x,0.,w.z,1.), b=projectionMatrix*viewMatrix*vec4(w2.x,0.,w2.z,1.);
  vec2 dir=normalize((b.xy/b.w-a.xy/a.w)*uRes+1e-5); a.xy+=vec2(-dir.y,dir.x)*position.y*max(uPx*.05/a.w,1.5)*2./uRes*a.w;
  vT=vec2(position.y,(aB.w+aD.z)*step(.001,aC.x)); gl_Position=a;
}`;
const LINE_SHADE_F = `varying vec2 vT; void main(){ gl_FragColor=vec4((1.-vT.x*vT.x)*min(vT.y*vT.y*1.1,.55),0.,0.,1.); }`;

/* ---- Floor: felt, light, the number, the goal line, and every shadow ---- */
const FLOOR_V = `varying vec2 vX; void main(){ vX=position.xz; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const FLOOR_F = `${COMMON}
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
}`;

function cardShape() {
  const pts = [], { w, h, r, t } = CARD;
  for (const [cx, cy, a0] of [[w / 2 - r, r, -90], [w / 2 - r, h - r, 0], [-w / 2 + r, h - r, 90], [-w / 2 + r, r, 180]])
    for (let i = 0; i <= 5; i++) { const a = (a0 + i * 18) * Math.PI / 180; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); }
  const pos = [], face = [], v = (x, y, z, nx, ny, nz, f) => { pos.push(x, y, z); face.push(nx, ny, nz, f); };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    v(0, h / 2, t, 0, 0, 1, 1); v(a[0], a[1], t, 0, 0, 1, 1); v(b[0], b[1], t, 0, 0, 1, 1);
    v(0, h / 2, 0, 0, 0, -1, -1); v(b[0], b[1], 0, 0, 0, -1, -1); v(a[0], a[1], 0, 0, 0, -1, -1);
    for (const [p, z] of [[a, t], [a, 0], [b, 0], [a, t], [b, 0], [b, t]]) v(p[0], p[1], z, p[2], p[3], 0, 0);
  }
  return [new Float32Array(pos), new Float32Array(face)];
}

export function makeGL(canvas, N, sheets) {
  const MAX = 420, SEG = 36;
  const R = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  R.setClearColor(new Color(0x000000), 1); R.info.autoReset = false;
  let broken = null; R.debug.onShaderError = (gl, prog, v, f) => { broken = (gl.getShaderInfoLog(v) || '') + (gl.getShaderInfoLog(f) || '') || 'link'; };
  const tex = (c, mips = true) => { const t = new CanvasTexture(c); t.colorSpace = NoColorSpace; t.flipY = false; t.generateMipmaps = mips; t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter; t.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); return t; };
  const sheet = tex(sheets.badges), you = tex(sheets.you), digits = tex(sheets.digits.canvas), words = tex(sheets.words), goal = tex(sheets.goal);
  const rt = new WebGLRenderTarget(4, 4, { depthBuffer: false, generateMipmaps: false });
  const u = {
    uPool: { value: new Vector4() }, uSun: { value: new Vector3() }, uLight: { value: 0 }, uRes: { value: new Vector2() }, uPx: { value: 1 }, uSheet: { value: sheet }, uYou: { value: you }, uSheetSize: { value: new Vector2(sheets.badges.width, sheets.badges.height) },
    uShade: { value: rt.texture }, uDigits: { value: digits }, uWords: { value: words }, uGoal: { value: goal }, uSay: { value: new Vector4(1, 0, 1, 0) }, uNum: { value: new Vector4() }, uReel: { value: [0, 1, 2].map(() => new Vector4()) }, uTurn: { value: new Vector3() },
    uLine: { value: new Vector4() }, uStrip: { value: new Vector4() }, uCellSize: { value: new Vector2(sheets.digits.cw, sheets.digits.ch) }, uFill: { value: 0 }, uFlash: { value: 0 },
  };
  const uHalf = { ...u, uRes: { value: new Vector2() }, uPx: { value: 1 } };
  const mat = (vertexShader, fragmentShader, o = {}, uniforms = u) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...o });
  const inst = (k, size) => { const a = new InstancedBufferAttribute(new Float32Array(k * size), size); a.setUsage(DynamicDrawUsage); return a; };

  const aPos = inst(N, 4), aRot = inst(N, 4), aInfo = inst(N, 4), who = { aPos, aRot, aInfo };
  const [cp, cf] = cardShape();
  const cards = new InstancedBufferGeometry(); cards.setAttribute('position', new BufferAttribute(cp, 3)); cards.setAttribute('aFace', new BufferAttribute(cf, 4));
  const flat = new InstancedBufferGeometry(); flat.setAttribute('position', new BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 0, 0, .5, 1, 0, -.5, 1, 0]), 3));
  for (const g of [cards, flat]) { for (const k in who) g.setAttribute(k, who[k]); g.instanceCount = N; }

  const lines = new InstancedBufferGeometry(), lp = [], li = [];
  for (let i = 0; i <= SEG; i++) { lp.push(i / SEG, -1, 0, i / SEG, 1, 0); if (i < SEG) li.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  lines.setAttribute('position', new BufferAttribute(new Float32Array(lp), 3)); lines.setIndex(li);
  const aA = inst(MAX, 4), aB = inst(MAX, 4), aC = inst(MAX, 4), aD = inst(MAX, 4);
  for (const [k, a] of Object.entries({ aA, aB, aC, aD })) lines.setAttribute(k, a);

  const ground = new BufferGeometry(); ground.setAttribute('position', new BufferAttribute(new Float32Array([-90, 0, 60, 90, 0, 60, 90, 0, -120, -90, 0, 60, 90, 0, -120, -90, 0, -120]), 3));
  const add = (s, g, m, o) => { const x = new Mesh(g, m); x.frustumCulled = false; x.renderOrder = o; s.add(x); return x; };
  const maxBlend = { blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor, depthTest: false, depthWrite: false, transparent: true, side: DoubleSide };
  const shade = new Scene(), scene = new Scene();
  add(shade, flat, mat(SHADE_V, SHADE_F, maxBlend, uHalf), 0); const lineShade = add(shade, lines, mat(LINE_SHADE_V, LINE_SHADE_F, maxBlend, uHalf), 1);
  add(scene, ground, mat(FLOOR_V, FLOOR_F, { depthTest: false, depthWrite: false, side: DoubleSide }), 0);
  add(scene, cards, mat(CARD_V, CARD_F, { side: DoubleSide }), 1);
  add(scene, lines, mat(LINE_V, LINE_F, { transparent: true, depthWrite: false, blending: NormalBlending, side: DoubleSide }), 2);

  const cam = new PerspectiveCamera(); let view, dpr = 1, half = 1;
  const put = (a, i, x, y, z, w) => { const o = i * 4, d = a.array; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = w; };
  return {
    renderer: R,
    size(v, plan, ratio) {
      view = v; dpr = ratio; R.setDrawingBufferSize(v.W, v.H, ratio);
      const w = canvas.width, h = canvas.height; const k = ratio > 1.7 ? .5 : ratio > 1.2 ? .67 : 1; rt.setSize(Math.ceil(w * k), Math.ceil(h * k)); half = k;
      u.uRes.value.set(w, h); uHalf.uRes.value.set(rt.width, rt.height);
      cam.fov = v.fov * 180 / Math.PI; cam.aspect = v.W / v.H; cam.near = 1; cam.far = 200; cam.updateProjectionMatrix();
      const far = v.floor(0, 0), near = v.floor(0, v.H), side = v.floor(v.W, v.H * .5);
      u.uPool.value.set(0, (far[1] + near[1]) / 2 + (v.phone ? 0 : .8), side[0] * (v.phone ? 1.5 : 1.02), (near[1] - far[1]) / 2 * 1.02);
      u.uSun.value.set(v.phone ? .62 : 1.05, v.phone ? 1.2 : 2.6, v.phone ? .4 : 1.2);
      u.uLine.value.set(plan.l0, plan.l1, plan.t0, plan.t1);
    },
    /** Shaders compiled and pictures uploaded without holding up the page; draw only after this. */
    async ready() {
      for (const t of [sheet, digits, words, goal, you]) { R.initTexture(t); await new Promise(r => setTimeout(r)); }
      R.setRenderTarget(rt); const a = R.compileAsync(shade, cam); R.setRenderTarget(null);
      await Promise.race([Promise.all([a, R.compileAsync(scene, cam)]), new Promise(r => setTimeout(r, 6000))]);
    },
    print() { you.needsUpdate = true; }, words(fresh) { if (fresh) words.dispose(); words.needsUpdate = true; },
    /** s: { people, threads, reels, size, fill, light, flash, cam } */
    draw(s) {
      s.people.forEach((a, i) => { put(aPos, i, a.x, a.y + a.lift, a.z, a.s); put(aRot, i, a.yaw + a.spin, a.lean, a.roll, a.pulse); put(aInfo, i, a.id, a.g ? 0 : 1, 0, 0); });
      aPos.needsUpdate = aRot.needsUpdate = aInfo.needsUpdate = true;
      const T = s.threads.filter(t => t.alpha + t.flash > .015), from = Math.max(0, T.length - MAX), k = T.length - from;
      for (let i = 0; i < k; i++) { const t = T[from + i], A = t.pa, B = t.pb; put(aA, i, A[0], A[1], A[2], t.slack); put(aB, i, B[0], B[1], B[2], t.alpha); put(aC, i, t.grown, t.bead, t.b1, t.b2); put(aD, i, t.twang, t.wide, t.flash, 0); }
      for (const a of [aA, aB, aC, aD]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * 4); a.needsUpdate = true; }
      lines.instanceCount = k;
      const [w, cw] = numberWidth(s.reels, sheets.digits.widths, s.gap); let x = -w / 2;
      s.reels.forEach(([a, b, f], i) => { u.uReel.value[i].set(x, cw[i], a, b); x += cw[i] + (a === 10 ? f * f * (3 - 2 * f) : 1) * s.gap; });
      u.uTurn.value.set(s.reels[0][2], s.reels[1][2], s.reels[2][2]);
      u.uNum.value.set(0, s.foot, s.across, s.deep); u.uStrip.value.x = s.half; u.uSay.value.set(s.say.half, s.say.z0, s.say.z1, s.say.k);
      u.uFill.value = s.fill; u.uLight.value = s.light; u.uFlash.value = s.flash;
      const f = view.H / 2 / Math.tan(view.fov / 2); u.uPx.value = f * dpr; uHalf.uPx.value = f * dpr * half;
      cam.position.set(s.cam[0], view.cy + s.cam[1], view.cz + s.cam[2]); cam.rotation.set(-view.pitch, 0, s.cam[3]);
      R.info.reset();
      R.setRenderTarget(rt); R.clear(); R.render(shade, cam); R.setRenderTarget(null); R.render(scene, cam);
      if (broken) throw new Error(broken);                             // the still picture takes over
    },
    lite(v) { lineShade.visible = !v; },
    dispose() { R.dispose(); rt.dispose(); },
  };
}
