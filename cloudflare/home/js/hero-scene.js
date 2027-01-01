// Draws the badge. Everything is lit by one made-up photo studio, written as maths in the shaders: a few rectangular
// soft boxes in a dim room with the yellow wall behind. That gives razor-sharp reflections, exact page colours and
// nothing to rebuild if the graphics context is lost. Units: the badge is 300 wide, its resting centre is 0,0,0, y is up.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Group, ShaderMaterial, BufferGeometry, BufferAttribute, DynamicDrawUsage, Vector2, Vector3, Vector4, Matrix4,
  CatmullRomCurve3, TubeGeometry, LatheGeometry, ShapeUtils, CanvasTexture, WebGLRenderTarget, DoubleSide, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter,
  CustomBlending, MaxEquation, OneFactor, NoBlending, NoColorSpace,
} from 'three';
import * as print from './hero-print.js';

export const EYE = 1900, WALL = 112;                  // camera distance; how far the badge hangs in front of the page
const SLOPE = [.62, .56];                             // light comes from the upper right, so shadows slide down and left

const STUDIO = /* glsl */`
precision highp float;
const vec3 L = vec3(.476,.430,.767);
const vec3 WALLC = vec3(.888,.539,.030);
vec3 lin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c)); }
vec3 srgb(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
// One soft box: centre c, half-axes u and v. Rougher surfaces see a softer edge.
float lamp(vec3 p, vec3 r, vec3 c, vec3 u, vec3 v, float rough){
  vec3 n = normalize(cross(u,v)); float dn = dot(r,n); dn = abs(dn)<1e-4 ? 1e-4 : dn;
  float t = dot(c-p,n)/dn;
  vec3 q = p+r*t-c; vec2 h = vec2(length(u),length(v)), a = abs(vec2(dot(q,u)/h.x, dot(q,v)/h.y))-h;
  float s = 10.+rough*t*1.15, d = length(max(a,0.))+min(max(a.x,a.y),0.)-18.;
  s += min(fwidth(d),900.)*.9;                          // on tight curves many reflections share a pixel: blend them
  return step(0.,t)*(1.-smoothstep(-s,s,d))*min(1., h.x*h.y/(s*s*.4));
}
vec3 studio(vec3 p, vec3 r, float rough){
  float back = 1.-smoothstep(-.12-rough,.12+rough, r.z);
  vec3 room = mix(vec3(.030,.034,.032), vec3(.16,.165,.16), smoothstep(-.5,.9,r.y));
  room += vec3(.10,.09,.05)*(1.-smoothstep(-.9,.2,r.y));
  vec3 c = mix(room, WALLC*(.62+.3*r.y), back);
  c += vec3(1.,.985,.95)*5.4*lamp(p,r, vec3(830.,590.,1450.), vec3(724.,-340.,0.), vec3(235.,501.,0.), rough);   // key
  c += vec3(.93,.97,1.)*3.4*lamp(p,r, vec3(-1500.,150.,700.), vec3(110.,0.,240.), vec3(0.,950.,0.), rough);        // tall strip, left
  c += vec3(1.,.98,.94)*4.6*lamp(p,r, vec3(1300.,-100.,350.), vec3(-60.,0.,150.), vec3(0.,800.,0.), rough);        // tall strip, right
  c += vec3(1.)*4.0*lamp(p,r, vec3(100.,1500.,500.), vec3(900.,0.,0.), vec3(0.,0.,260.), rough);                   // overhead
  return c;
}
float fresnel(float c, float f0){ return f0+(1.-f0)*pow(1.-clamp(c,0.,1.),5.); }
float matte(vec3 n){ return max(.12, .60+.40*dot(n,L)/L.z); }                                                     // 1 when facing you
`;
const VERT = /* glsl */`
varying vec3 vP, vN, vO, vON; varying vec2 vUv;
void main(){ vO=position; vON=normal; vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
const HEAD = STUDIO + 'varying vec3 vP, vN, vO, vON; varying vec2 vUv;\n';

/* Printed paper, and the sticker (the same, but a little glossy and embossed by the coil inside it). */
const PAPER = HEAD + /* glsl */`
uniform sampler2D front, back; uniform vec3 edge;
void main(){
  vec3 n=normalize(vN), v=normalize(cameraPosition-vP);
  float side=step(abs(vON.z),.7);
  vec3 a = side>.5 ? edge : lin(vON.z>0. ? texture2D(front,vUv,-.6).rgb : texture2D(back,vec2(1.-vUv.x,vUv.y),-.6).rgb);
  float m = matte(n);
#ifdef STICKER
  float r=length(vO.xy); vec2 o=vO.xy/max(r,.001);
  float coil = smoothstep(29.5,31.,r)*(1.-smoothstep(40.,41.5,r));
  n = normalize(mat3(1.)*n + (vN.z>0.?1.:-1.)*vec3(o,0.)*coil*.075*sin(r*2.1));
  m = matte(n);
  vec3 c = a*m*mix(1.,.90,smoothstep(43.,46.,r)) + studio(vP,reflect(-v,n),.16)*fresnel(dot(n,v),.045)*1.1 - .004;
  c += vec3(1.,.9,.6)*smoothstep(44.2,45.6,r)*(.42*pow(max(dot(o,normalize(L.xy)),0.),2.)) + a*.06*dot(o,normalize(L.xy))*smoothstep(8.,46.,r);   // light catches the near edge
#else
  vec3 c = a*m*(.885+.05*smoothstep(-260.,260.,vP.x*.6+vP.y));
  vec2 e = vec2(138.,186.)-abs(vO.xy); c *= mix(.84,1.,smoothstep(0.,5.,min(e.x,e.y)));
#endif
  gl_FragColor = vec4(srgb(c)+(hash(gl_FragCoord.xy)-.5)/255.,1.);
}`;

/* Clear plastic. Adds its reflections on top of what's behind it, so highlights stay bright however clear it is. */
const PLASTIC = HEAD + /* glsl */`
float rbox(vec2 p, vec2 h, float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec3 n=normalize(vN), v=normalize(cameraPosition-vP);
  float flatness=smoothstep(.72,.995,abs(vON.z));
  // Real sleeves are never quite flat: a slow buckle bends the reflections.
  vec2 q=vO.xy*.013; vec2 b=vec2(sin(q.x*1.7+q.y*2.3+1.)+.6*sin(q.y*4.1-q.x*1.3), cos(q.y*1.9-q.x*2.6)+.6*sin(q.x*4.7+q.y*.8+2.));
  float d=rbox(vO.xy-vec2(0.,-12.), vec2(141.5,189.5), 11.), weld=exp(-d*d/1.6);
  n=normalize(n+flatness*vec3(b*.0062,0.)+flatness*vec3(sign(vO.xy)*weld*.10*sin(d*1.6),0.));
  float c=dot(n,v), f=fresnel(c,.043);
  vec3 s=studio(vP,reflect(-v,n),.012)*f;
  float outside=smoothstep(-1.,1.,d);
  float rim=1.-flatness;
  float lit=dot(vON.xy,normalize(L.xy));                    // the edge facing the light glows, the far one catches what passed through
  vec3 col = s*.92 + vec3(1.,.985,.93)*(rim*(.75*pow(max(lit,0.),1.5)+.38*pow(max(-lit,0.),3.)+.05) + outside*.045 + weld*.06*(1.+sin(d*1.6)));
  float a = outside*.05 + rim*(.42-.25*abs(lit)) + weld*.12;
  gl_FragColor = vec4(1.-exp(-col*1.7), a);   // light added over the page, not a colour of its own
}`;

const METAL = HEAD + /* glsl */`
uniform float rough, brushed;
void main(){
  vec3 n=normalize(vN), v=normalize(cameraPosition-vP);
  float g=(hash(vec2(floor(vO.y*7.),floor(vO.x*.35)))-.5);
  n=normalize(n+brushed*(vec3(0.,g*.07,0.)+vec3(vO.x*.030,(vO.y-0.)*.034,0.)*step(.5,abs(vON.z))));   // brushed, and faintly pillowed
  float c=max(0.,dot(n,v)); vec3 f=mix(vec3(.70,.69,.655),vec3(1.),pow(max(0.,1.-c),5.));                 // a negative base is NaN on some graphics chips
  vec3 col=studio(vP,reflect(-v,n),rough)*f; col=(1.-exp(-col*.62))*vec3(1.,.985,.955)+.012*matte(n);
  gl_FragColor=vec4(srgb(col),1.);
}`;

/* Woven ribbon: fine twill, thicker yarn at the edges, yellow yarn for the words. */
const WEAVE = HEAD + /* glsl */`
uniform sampler2D ink;
void main(){
  vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.), v=normalize(cameraPosition-vP);
  float x=vUv.x-.5, y=vUv.y, px=x*27.;
  float fade=1.-smoothstep(.55,1.6,length(fwidth(vec2(px,y))));
  float tw=sin((px*1.15+y)*2.62), wa=sin(px*4.2), rib=sin(y*1.15);
  float yarn=.5+.5*mix(0.,tw*(.72+.28*wa),fade)+.10*rib;
  float hem=smoothstep(.405,.43,abs(x)); yarn=mix(yarn,.5+.5*sin(y*2.1)*fade,hem*.8);
  float word=texture2D(ink,vec2(y/176.,.5-x),-.4).r*(gl_FrontFacing?1.:0.);
  vec3 base=mix(vec3(.0085,.0165,.0120), vec3(.860,.505,.026), word);
  float graze=pow(max(0.,1.-max(0.,dot(n,v))),2.5);
  float li=matte(normalize(n+vec3(x*.5,0.,0.)));
  vec3 c=base*li*(.52+.62*yarn) + vec3(.026,.032,.028)*yarn*yarn*li*(1.-word*.5) + graze*vec3(.05,.055,.045);
  c*=1.-.35*smoothstep(.46,.5,abs(x));
  gl_FragColor=vec4(srgb(c),1.);
}`;

/* Shadows: every part is flattened onto the page along the light, blurred twice (close and tight, far and wide). */
const CAST_V = 'uniform vec4 map; void main(){ vec4 w=modelMatrix*vec4(position,1.); vec2 q=w.xy-vec2(' + SLOPE + ')*(w.z+' + WALL.toFixed(1) + '); gl_Position=vec4(q*map.xy+map.zw,0.,1.); }';
const CAST_F = 'uniform float amount; void main(){ gl_FragColor=vec4(amount); }';
const FULL_V = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const BLUR_F = 'precision highp float; varying vec2 vUv; uniform sampler2D src; uniform vec2 dir; void main(){ float s=0.,w=0.; for(int i=-8;i<=8;i++){ float x=float(i)/8.*2.4, g=exp(-.5*x*x); s+=g*texture2D(src,vUv+dir*x).r; w+=g; } gl_FragColor=vec4(s/w); }';
/* The shadow on yellow, words and phone alike. */
const PAGE_F = /* glsl */`
precision highp float; varying vec2 vUv;
uniform sampler2D near, wide; uniform vec4 view, room, phone; uniform vec3 phoneR; uniform float dpr;
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
vec2 at(vec2 q){ vec2 p=vec2(view.x+q.x*view.z, view.y-q.y*view.z); return vec2((p.x+room.z)/(room.x+2.*room.z), 1.-(p.y+room.z)/(room.y+2.*room.z)); }
void main(){
  vec2 p=vec2(gl_FragCoord.x/dpr, room.y-gl_FragCoord.y/dpr), q=vec2(p.x-view.x, view.y-p.y)/view.z;
  float sh=.50*texture2D(near,at(q)).r+.50*texture2D(wide,at(q)).r;
  float on=0.;
  if(phone.z>0.){                                                 // the phone stands off the page, so the shadow on it lands closer
    vec2 r=q-phone.xy; r=vec2(r.x*phoneR.x-r.y*phoneR.y, r.x*phoneR.y+r.y*phoneR.x);
    vec2 a=abs(r)-phone.zw+phoneR.z; float d=length(max(a,0.))+min(max(a.x,a.y),0.)-phoneR.z;
    on=1.-smoothstep(-.5,.5,d*view.z*dpr);
    vec2 k=q-vec2(${SLOPE})*52.;
    sh=mix(sh, .78*texture2D(near,at(k)).r+.22*texture2D(wide,at(k)).r, on);
  }
  float a=sh*.46; vec3 c=vec3(.15,.075,.0)*a;
  a+=(hash(gl_FragCoord.xy)-.5)/200.*step(.002,a);
  gl_FragColor=vec4(c,max(a,0.));
}`;
/* The ripple a tap sends out, lit like a wave in the paper. It's drawn small and copied to a canvas under the words, so ink stays ink. */
const RIPPLE_F = /* glsl */`
precision highp float; varying vec2 vUv; uniform vec4 view, room, ring;
void main(){
  vec2 p=vec2(vUv.x*room.x, (1.-vUv.y)*room.y), e=vec2(p.x-view.x, view.y-p.y)/view.z-ring.xy;
  float l=length(e), d=l-ring.z, w=34., k2=d+w*3.1;
  float wave=exp(-d*d/(3.*w*w))*sin(d/w*1.75)+.38*exp(-k2*k2/(2.*w*w))*sin(k2/w*1.75);
  float k=ring.w*smoothstep(8.,60.,l), s=wave*k, t=dot(e/max(l,1.),vec2(.742,.670));
  float hi=max(0.,s*t)+.25*max(0.,s)*(1.-abs(t)), lo=max(0.,-s*t), crest=exp(-d*d/90.)*k*.16;
  float a=min(1.,lo*.42+hi*.55+crest*.5);
  gl_FragColor=vec4(vec3(1.,.93,.66)*(hi*.72+crest)+vec3(.13,.06,0.)*lo*.42, a);
}`;

/** A slab with rounded edges. outline and holes are lists of [x,y,nx,ny]; uv spans box. */
function slab(outline, holes, thick, bevel, box) {
  const pos = [], nor = [], uv = [], idx = [], put = (x, y, z, a, b, c) => { pos.push(x, y, z); nor.push(a, b, c); uv.push((x - box[0]) / box[2], (y - box[1]) / box[3]); return pos.length / 3 - 1; };
  const rings = []; for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; rings.push([Math.sin(a), Math.cos(a), 1]); } for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; rings.push([Math.cos(a), -Math.sin(a), -1]); }
  for (const loop of [outline, ...holes]) {
    const start = pos.length / 3, n = loop.length;
    for (const [out, up, s] of rings) for (const [x, y, nx, ny] of loop) put(x - nx * bevel * (1 - out), y - ny * bevel * (1 - out), s * (thick / 2 - bevel) + up * bevel, nx * out, ny * out, up);
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = start + r * n + i, b = start + r * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  }
  const cap = [outline, ...holes].map(l => l.map(([x, y, nx, ny]) => new Vector2(x - nx * bevel, y - ny * bevel))), tri = ShapeUtils.triangulateShape(cap[0], cap.slice(1)), flat = cap.flat();
  for (const s of [1, -1]) { const o = pos.length / 3; flat.forEach(p => put(p.x, p.y, s * thick / 2, 0, 0, s)); tri.forEach(([a, b, c]) => s > 0 ? idx.push(o + a, o + b, o + c) : idx.push(o + a, o + c, o + b)); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); return g;
}
/** Rounded rectangle as [x,y,nx,ny], counter-clockwise; hole = clockwise with normals pointing in. */
function round(cx, cy, w, h, r, hole, seg = 14) {
  const out = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => { for (let i = 0; i <= seg; i++) { const a = (q + i / seg) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); out.push([cx + sx * (w / 2 - r) + c * r, cy + sy * (h / 2 - r) + s * r, c, s]); } });
  return hole ? out.reverse().map(([x, y, a, b]) => [x, y, -a, -b]) : out;
}

const SEG = 72;                                       // slices along each strap
function strapGeometry() {
  const g = new BufferGeometry(), n = (SEG + 1) * 2, idx = [];
  for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new BufferAttribute(new Float32Array(n * s), s).setUsage(DynamicDrawUsage));
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  g.setIndex(idx); return g;
}

export async function makeScene(canvas, under, qr) {
  await print.fontsReady();
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0); renderer.autoClear = false;
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (c, wrap) => { const t = new CanvasTexture(c); t.colorSpace = NoColorSpace; t.anisotropy = aniso; t.minFilter = LinearMipmapLinearFilter; if (wrap) t.wrapS = RepeatWrapping; return t; };

  const mat = (fragmentShader, uniforms = {}, more = {}) => new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, ...more });
  const u = v => ({ value: v });
  const paper = mat(PAPER, { front: u(null), back: u(null), edge: u(new Vector3(.62, .62, .58)) });
  const stick = mat(PAPER, { front: u(null), back: u(null), edge: u(new Vector3(.80, .47, .022)) }, { defines: { STICKER: 1 } });
  const plastic = mat(PLASTIC, {}, { transparent: true, premultipliedAlpha: true, depthWrite: false });
  const polished = mat(METAL, { rough: u(.07), brushed: u(0) }), satin = mat(METAL, { rough: u(.16), brushed: u(1) });
  const weave = mat(WEAVE, { ink: u(null) }, { side: DoubleSide });

  const scene = new Scene(), card = new Group(), hook = new Group(), camera = new PerspectiveCamera();
  camera.position.set(0, 0, EYE); camera.updateMatrixWorld();
  card.matrixAutoUpdate = hook.matrixAutoUpdate = false;
  const add = (g, m, to, y = 0, z = 0) => { const o = new Mesh(g, m); o.position.set(0, y, z); o.frustumCulled = false; to.add(o); return o; };
  const P = print.CARD;
  add(slab(round(0, 0, P.w, P.h, 9), [], 2.4, .8, [-P.w / 2, -P.h / 2, P.w, P.h]), paper, card, -P.y);
  const disc = Array.from({ length: 72 }, (_, i) => { const a = i / 72 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [c * 46, s * 46, c, s]; });
  const spot = add(slab(disc, [], 2.4, 1.2, [-48, -48, 96, 96]), stick, card, -print.SPOT.y, 6.4); spot.position.x = print.SPOT.x; spot.scale.x = spot.scale.y = print.SPOT.r / 46;   // drawn 46 in radius, shown about real size
  const holder = add(slab(round(0, 0, 300, 420, 20), [round(0, 191.5, 56, 14, 6.9, true, 8)], 11, 4, [-150, -210, 300, 420]), plastic, card); holder.renderOrder = 2;

  // Clip: a crimp that holds both straps, a swivel, and a loop that goes through the slot. Hook's origin is the slot.
  const oval = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); oval.push(new Vector3(15.5 * Math.sign(c) * Math.pow(Math.abs(c), .8), 23 + 23 * Math.sign(s) * Math.pow(Math.abs(s), .9), 0)); }
  add(new TubeGeometry(new CatmullRomCurve3(oval, true), 120, 3.9, 20, true), polished, hook).rotation.y = .98;
  add(slab(round(0, 0, 11, 27, 5), [], 11, 4, [0, 0, 1, 1]), satin, hook, 22).position.set(-8.7, 25, 13);    // the gate you'd press
  add(new LatheGeometry([[0, 42], [6, 42.2], [7.8, 43.5], [8.4, 45], [8.4, 47], [7.8, 48.5], [5.6, 49.5], [5.4, 51.5], [9.6, 52.6], [11, 54], [11.4, 56], [11.4, 59], [11, 61], [9.6, 62.4], [6.5, 63.2], [6.5, 70], [0, 70]].map(p => new Vector2(...p)), 40), polished, hook);
  add(slab(round(0, 0, 44, 25, 5), [], 13, 3.2, [0, 0, 1, 1]), satin, hook, 79);
  const straps = [0, 1].map(() => add(strapGeometry(), weave, scene));
  scene.add(card, hook);

  /* Shadow and page passes */
  const tri = new BufferGeometry(); tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cast = new ShaderMaterial({ vertexShader: CAST_V, fragmentShader: CAST_F, uniforms: { map: u(new Vector4()), amount: u(1) }, side: DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor });
  const blur = new ShaderMaterial({ vertexShader: FULL_V, fragmentShader: BLUR_F, uniforms: { src: u(null), dir: u(new Vector2()) }, depthTest: false, depthWrite: false, blending: NoBlending });
  const page = new ShaderMaterial({ vertexShader: FULL_V, fragmentShader: PAGE_F, uniforms: { near: u(null), wide: u(null), view: u(new Vector4()), room: u(new Vector4()), phone: u(new Vector4()), phoneR: u(new Vector3()), dpr: u(1) }, depthTest: false, depthWrite: false, transparent: true, premultipliedAlpha: true });
  const ripple = new ShaderMaterial({ vertexShader: FULL_V, fragmentShader: RIPPLE_F, uniforms: { view: page.uniforms.view, room: page.uniforms.room, ring: u(new Vector4()) }, depthTest: false, depthWrite: false, blending: NoBlending }), ug = under.getContext('2d'); let rippling = false;
  const flat = new Scene(), quad = new Mesh(tri, page); quad.frustumCulled = false; flat.add(quad);
  const rt = Array.from({ length: 4 }, () => new WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }));
  page.uniforms.near.value = rt[0].texture; page.uniforms.wide.value = rt[2].texture;

  let V = null, inked = 0;
  /** W,H: canvas in css px. cx,cy: the badge's resting centre. S: css px per unit. */
  function size(W, H, dpr, cx, cy, S) {
    V = { W, H, dpr, cx, cy, S, pad: 90 };
    renderer.setDrawingBufferSize(W, H, dpr);
    // Off-centre view: the vanishing point is the badge, not the middle of the page, so at rest you see it square on.
    const near = 300, k = near / EYE / S;
    camera.projectionMatrix.makePerspective(-cx * k, (W - cx) * k, cy * k, (cy - H) * k, near, 5000); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const fw = W + V.pad * 2, fh = H + V.pad * 2;
    cast.uniforms.map.value.set(2 * S / fw, 2 * S / fh, (cx + V.pad) / fw * 2 - 1, 1 - (cy + V.pad) / fh * 2);
    page.uniforms.view.value.set(cx, cy, S, 0); page.uniforms.room.value.set(W, H, V.pad, 0); page.uniforms.dpr.value = dpr;
    rt.forEach((t, i) => t.setSize(Math.round(fw / (i < 2 ? 2 : 4)), Math.round(fh / (i < 2 ? 2 : 4))));
    const want = Math.min(4, S * Math.min(devicePixelRatio, 2) * 1.5);
    if (Math.abs(want - inked) > .15) {
      inked = want; const swap = (m, key, t) => { m.uniforms[key].value?.dispose(); m.uniforms[key].value = t; };
      swap(paper, 'front', tex(print.front(want, qr))); swap(paper, 'back', tex(print.back(want)));
      const s = tex(print.sticker(want)); swap(stick, 'front', s); stick.uniforms.back.value = s; swap(weave, 'ink', tex(print.ribbon(want), true));
    }
  }
  const phone = p => { page.uniforms.phone.value.set(p ? p.x : 0, p ? p.y : 0, p ? p.w / 2 : 0, p ? p.h / 2 : 0); if (p) page.uniforms.phoneR.value.set(Math.cos(p.a), Math.sin(p.a), p.r); };

  const T = new Vector3(), N = new Vector3(), B = new Vector3(), pt = new Vector3();
  function bend(mesh, points, face, side) {           // lay a ribbon along the points; face = which way its front looks at the clip end
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(p.x, p.y, p.z)), false, 'centripetal'), g = mesh.geometry.attributes; let run = 0; const prev = new Vector3();
    for (let i = 0; i <= SEG; i++) {
      const t = 1 - i / SEG; curve.getPoint(t, pt); curve.getTangent(t, T); if (i) run += pt.distanceTo(prev); prev.copy(pt);
      const tw = Math.min(1, run / 260); N.set(side * tw * .34, .05 * tw, 1).lerp(face, 1 - Math.min(1, run / 90)); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N).normalize();   // T runs down, so B points left
      const w = 13.6, z = side * 1.1 * (1 - tw);
      for (let s = 0; s < 2; s++) { const k = s ? -w : w, j = i * 2 + s; g.position.setXYZ(j, pt.x + B.x * k, pt.y + B.y * k, pt.z + B.z * k + z); g.normal.setXYZ(j, N.x, N.y, N.z); g.uv.setXY(j, s, run); }
    }
    g.position.needsUpdate = g.normal.needsUpdate = g.uv.needsUpdate = true;
  }

  const pass = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(flat, camera); };
  const smear = (a, b, r, w, h) => { blur.uniforms.src.value = a.texture; blur.uniforms.dir.value.set(r / w, 0); pass(blur, b); blur.uniforms.src.value = b.texture; blur.uniforms.dir.value.set(0, r / h); };
  /** s: { c, u, v, n } badge pose, { a, x, z, o } hook pose, chains, high = how far it's lifted, ring */
  function draw(s) {
    card.matrix.makeBasis(s.u, s.v, s.n).setPosition(s.c); card.matrixWorldNeedsUpdate = true;
    hook.matrix.makeBasis(s.hx, s.hy, s.hz).setPosition(s.slot); hook.matrixWorldNeedsUpdate = true;
    s.chains.forEach((c, i) => bend(straps[i], c, s.hz, i ? 1 : -1));
    if (s.ring) {
      const w = Math.min(V.W, 900), h = Math.round(w * V.H / V.W); if (under.width !== w || under.height !== h) { under.width = w; under.height = h; }
      ripple.uniforms.ring.value.set(s.ring.x, s.ring.y, s.ring.r, s.ring.k); rippling = true;
      renderer.setRenderTarget(null); renderer.setViewport(0, 0, w / V.dpr, h / V.dpr); pass(ripple, null); renderer.setViewport(0, 0, V.W, V.H);
      ug.clearRect(0, 0, w, h); ug.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
    } else if (rippling) { rippling = false; ug.clearRect(0, 0, under.width, under.height); }

    const fw = V.W + V.pad * 2, fh = V.H + V.pad * 2, soft = 1 + Math.max(-.6, s.high / WALL) * .8;
    scene.overrideMaterial = cast; renderer.setRenderTarget(rt[0]); renderer.clear();
    cast.uniforms.amount.value = 1; holder.visible = false; renderer.render(scene, camera);
    cast.uniforms.amount.value = .34; card.children.forEach(m => m.visible = m === holder); hook.visible = straps[0].visible = straps[1].visible = false; renderer.render(scene, camera);
    card.children.forEach(m => m.visible = true); hook.visible = straps[0].visible = straps[1].visible = true; scene.overrideMaterial = null;
    smear(rt[0], rt[1], 6 * V.S * soft, fw, fh); pass(blur, rt[0]);
    smear(rt[0], rt[3], 27 * V.S * soft, fw, fh); pass(blur, rt[2]);

    renderer.setRenderTarget(null); renderer.clear(); pass(page, null); renderer.render(scene, camera);
  }
  /** Builds every shader before the badge is shown, so neither the first frame nor the first tap has to wait for one. */
  async function compile() {
    const jobs = [], make = (s, to) => { renderer.setRenderTarget(to); jobs.push(renderer.compileAsync(s, camera)); };   // a shader is built for where it draws: a texture or the screen
    make(scene, null); for (const [m, to] of [[page, null], [ripple, null], [blur, rt[0]], [cast, rt[0]]]) { quad.material = m; make(flat, to); }
    renderer.setRenderTarget(null); await Promise.all(jobs);
  }
  return { size, phone, draw, compile, dispose() { renderer.dispose(); renderer.forceContextLoss(); } };
}
