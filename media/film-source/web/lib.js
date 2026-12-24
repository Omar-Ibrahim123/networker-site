import * as THREE from 'three';
import {Font} from './three/jsm/loaders/FontLoader.js';
import {RoundedBoxGeometry} from './three/jsm/geometries/RoundedBoxGeometry.js';
export const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
export const C=h=>new THREE.Color(h);
export const INK='#14201A',YEL='#F2C230',STOCK='#EEF1EC',GREEN='#4CC38A',DARK='#0B120E';
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const prog=(t,a,b)=>clamp((t-a)/(b-a));
export const lerp=(a,b,k)=>a+(b-a)*k;
export const E={out:k=>1-Math.pow(1-k,3),out5:k=>1-Math.pow(1-k,5),in:k=>k*k*k,io:k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2,
  sm:k=>k*k*(3-2*k),back:k=>{const c=1.9;return 1+(c+1)*Math.pow(k-1,3)+c*Math.pow(k-1,2)},expo:k=>k>=1?1:1-Math.pow(2,-10*k)};
export const ring=(t,A,w,k)=>t<=0?0:A*Math.exp(-k*t)*Math.sin(w*t);
export function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
export const fonts={};
export async function loadFonts(){for(const n of['black','bold']){const j=await(await fetch(n+'.json')).json();fonts[n]=new Font(j)}
  await Promise.all(['100px Arch','100px ArchB','400 40px "IBM Plex Sans"','500 40px "IBM Plex Sans"','500 40px "IBM Plex Mono"'].map(f=>document.fonts.load(f)))}
const TL=new THREE.TextureLoader();
export async function tex(u){const t=await TL.loadAsync(u);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=16;return t}
export function canvasTex(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=16;return t}

export function rrect(w,h,r,cx=0,cy=0){const s=new THREE.Shape(),x=cx-w/2,y=cy-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,1.5*Math.PI);return s}
export function flat(shape,w,h,seg=24){const g=new THREE.ShapeGeometry(shape,seg),p=g.attributes.position,u=g.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);return g}
export function slab(shape,d,b=.006,seg=24){const g=new THREE.ExtrudeGeometry(shape,{depth:d-2*b,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:4,curveSegments:seg});g.translate(0,0,-(d-2*b)/2);return g}
// the three arcs of the NetWorker mark, in a 24-unit box centred on 0
export function arcShapes(sw=2.6){return[[1.13,6,3.5],[2,10,6],[2.88,14,8.5]].map(([cx,r,h])=>{const a=Math.asin(h/r),s=new THREE.Shape(),w=sw/2,X=cx-12;
  s.absarc(X,0,r+w,-a,a,false);s.absarc(X+r*Math.cos(a),r*Math.sin(a),w,a,a+Math.PI,false);s.absarc(X,0,r-w,a,-a,true);s.absarc(X+r*Math.cos(a),-r*Math.sin(a),w,Math.PI-a,2*Math.PI-a,false);return s})}
export function inArcs(x,y,pad=0){for(const[cx,r,h]of[[1.13,6,3.5],[2,10,6],[2.88,14,8.5]]){const X=x+12-cx,a=Math.asin(h/r),th=Math.atan2(y,X),t2=clamp(th,-a,a);if(Math.hypot(X-r*Math.cos(t2),y-r*Math.sin(t2))<1.3+pad)return true}return false}

export const M={};
export function initMats(){
  const nfc=canvasTex(1024,1024,(g,w)=>{g.fillStyle='#808080';g.fillRect(0,0,w,w);g.lineWidth=9;for(let i=0;i<9;i++){g.strokeStyle='#b4b4b4';g.beginPath();g.arc(w/2,w/2,300+i*21,0,7);g.stroke()}g.fillStyle='#a8a8a8';g.fillRect(w/2-46,w/2-46,92,92)});nfc.colorSpace='';
  M.sticker=new THREE.MeshPhysicalMaterial({color:YEL,roughness:.42,clearcoat:1,clearcoatRoughness:.08,bumpMap:nfc,bumpScale:1.2,emissive:C(YEL),emissiveIntensity:0});
  M.ink=new THREE.MeshPhysicalMaterial({color:INK,roughness:.35,clearcoat:.6});
  M.metal=new THREE.MeshStandardMaterial({color:'#c9d0cc',metalness:1,roughness:.22});
  M.phone=new THREE.MeshPhysicalMaterial({color:'#2b312e',metalness:.95,roughness:.28,clearcoat:.4});
  M.phoneBack=new THREE.MeshPhysicalMaterial({color:'#1b2420',metalness:.2,roughness:.3,clearcoat:1,clearcoatRoughness:.12});
  M.glass=new THREE.MeshPhysicalMaterial({color:'#000',roughness:.06,metalness:0,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,envMapIntensity:.55});
  M.edge=new THREE.MeshPhysicalMaterial({color:'#dfe4de',roughness:.5,clearcoat:.5});
  const strap=canvasTex(128,1024,(g,w,h)=>{g.fillStyle='#24493a';g.fillRect(0,0,w,h);for(let y=0;y<h;y+=6){g.fillStyle=y%12?'rgba(255,255,255,.05)':'rgba(0,0,0,.14)';g.fillRect(0,y,w,3)}g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,0,8,h);g.fillRect(w-8,0,8,h);
    g.save();g.translate(w/2,h/2);g.rotate(-Math.PI/2);g.fillStyle='#F2C230';g.font='58px Arch';g.textAlign='center';g.textBaseline='middle';g.fillText('NetWorker',-h/4,4);g.fillText('NetWorker',h/4,4);g.restore()});strap.wrapT=THREE.RepeatWrapping;
  M.strapTex=strap;M.strap=new THREE.MeshStandardMaterial({map:strap,roughness:.75,side:THREE.DoubleSide});
}
let qrc;export function qrCanvas(){if(qrc)return qrc;const q=qrcode(0,'M');q.addData('https://net-worker.ca');q.make();const n=q.getModuleCount();qrc=document.createElement('canvas');qrc.width=qrc.height=n*12;const g=qrc.getContext('2d');g.fillStyle=INK;for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))g.fillRect(x*12,y*12,12,12);return qrc}
export function badgeTex(name,role,s=1){const[a,b]=name.split(' ');return canvasTex(1000*s,1370*s,(g)=>{g.scale(s,s);g.fillStyle='#fff';g.fillRect(0,0,1000,1370);g.fillStyle='#56625B';g.font='500 46px "IBM Plex Sans"';g.fillText('Spring Mixer',86,232);
  g.fillStyle=INK;let z=150;g.font=z+'px Arch';while(Math.max(g.measureText(a).width,g.measureText(b).width)>830){z-=4;g.font=z+'px Arch'}g.letterSpacing='-3px';g.fillText(a,80,400);g.fillText(b,80,400+z*.98);g.letterSpacing='0px';
  g.fillStyle='#56625B';g.font='400 58px "IBM Plex Sans"';g.fillText(role,86,400+z*.98+96);g.drawImage(qrCanvas(),640,1010,270,270)})}
export const BW=1,BH=1.37,SX=-.24,SY=-.46,SR=.185;   // sticker centre on the badge
export function badgeShape(){const s=rrect(BW,BH,.06);const h=rrect(.17,.036,.018,0,BH/2-.075);s.holes.push(new THREE.Path(h.getPoints(10)));return s}
export function sticker(r=SR){const g=new THREE.Group(),c=new THREE.Shape();c.absarc(0,0,r,0,Math.PI*2);const geo=slab(c,.012,.003,96);const p=geo.attributes.position,u=geo.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/r/2+.5,p.getY(i)/r/2+.5);
  const mat=M.sticker.clone();const d=new THREE.Mesh(geo,mat);const k=r/19;const a=new THREE.Mesh(new THREE.ExtrudeGeometry(arcShapes(),{depth:.004/k,bevelEnabled:true,bevelThickness:.05,bevelSize:.05,bevelSegments:2,curveSegments:32}),M.ink);a.scale.setScalar(k);a.position.set(0,0,.005);d.castShadow=a.castShadow=true;d.receiveShadow=true;g.add(d,a);g.disc=d;g.mat=mat;return g}
export function badge(name,role,{withSticker=true}={}){ // origin = clip point, hangs below
  const g=new THREE.Group(),b=new THREE.Group();b.position.y=-BH/2+.06;g.add(b);
  const body=new THREE.Mesh(slab(badgeShape(),.022,.004),M.edge);body.castShadow=body.receiveShadow=true;
  const mat=new THREE.MeshPhysicalMaterial({map:badgeTex(name,role),roughness:.5,clearcoat:.55,clearcoatRoughness:.12});const sh=badgeShape();const fr=new THREE.Mesh(flat(sh,BW,BH),mat);fr.position.z=.0125;fr.receiveShadow=true;b.add(body,fr);
  if(withSticker){const s=sticker();s.position.set(SX,SY,.02);b.add(s);g.sticker=s}
  const clip=new THREE.Mesh(new RoundedBoxGeometry(.1,.2,.05,4,.02),M.metal);clip.position.y=.06;const rg=new THREE.Mesh(new THREE.TorusGeometry(.06,.012,12,40),M.metal);rg.position.y=.18;clip.castShadow=rg.castShadow=true;g.add(clip,rg);
  for(const s of[-1,1]){const L=7,pg=new THREE.PlaneGeometry(.15,L,1,40);pg.translate(0,L/2,0);const p=pg.attributes.position,u=pg.attributes.uv;for(let i=0;i<p.count;i++){const y=p.getY(i)/L;p.setX(i,p.getX(i)+s*(.03+Math.sin(Math.min(1,y*1.25)*Math.PI/2)*1.15*y**.55));p.setZ(i,-.02-.35*y*y+s*.012+p.getX(i)*0);u.setY(i,y*L/1.2)}pg.computeVertexNormals();const m=new THREE.Mesh(pg,M.strap);m.position.y=.2;m.castShadow=true;g.add(m)}
  g.body=b;g.front=fr;return g}
export const PW=.74,PH=1.56;
export function phone(map){const g=new THREE.Group(),d=.078;const sh=rrect(PW,PH,.115);const b=new THREE.Mesh(slab(sh,d,.012,32),M.phone);b.castShadow=true;b.receiveShadow=true;
  const bk=new THREE.Mesh(flat(rrect(PW-.03,PH-.03,.1),PW,PH),M.phoneBack);bk.rotation.y=Math.PI;bk.position.z=-d/2-.0008;
  const bez=new THREE.Mesh(flat(rrect(PW-.022,PH-.022,.104),PW,PH),new THREE.MeshBasicMaterial({color:'#050706'}));bez.position.z=d/2+.0008;
  const sw=PW-.058,shh=PH-.058;const sm=new THREE.MeshBasicMaterial({map});const s=new THREE.Mesh(flat(rrect(sw,shh,.088),sw,shh),sm);s.position.z=d/2+.0018;
  const isl=new THREE.Mesh(flat(rrect(.2,.056,.028),1,1),new THREE.MeshBasicMaterial({color:'#000'}));isl.position.set(0,PH/2-.085,d/2+.0026);
  const gl=new THREE.Mesh(flat(rrect(PW-.022,PH-.022,.104),PW,PH),M.glass);gl.position.z=d/2+.0036;
  const cam=new THREE.Mesh(slab(rrect(.33,.33,.09),.03,.008),M.phoneBack);cam.position.set(.17,PH/2-.21,-d/2-.012);g.add(b,bk,bez,s,isl,gl,cam);
  for(const[x,y]of[[-.075,.075],[.075,-.075],[-.075,-.075]]){const l=new THREE.Mesh(new THREE.CylinderGeometry(.058,.062,.03,40),M.phone);l.rotation.x=Math.PI/2;l.position.set(.17+x,PH/2-.21+y,-d/2-.035);const q=new THREE.Mesh(new THREE.CircleGeometry(.046,40),new THREE.MeshPhysicalMaterial({color:'#04070a',roughness:.05,clearcoat:1}));q.rotation.y=Math.PI;q.position.set(.17+x,PH/2-.21+y,-d/2-.0505);g.add(l,q)}
  g.screen=sm;g.shadow=b;return g}
// ---- text
export function text(str,{size=.7,font='black',depth=.16,color='#fff',mat,align='center',track=-.012}={}){const F=fonts[font],k=size/F.data.resolution,g=new THREE.Group();let x=0;const L=[];
  mat=mat||new THREE.MeshPhysicalMaterial({color,roughness:.38,clearcoat:.5,clearcoatRoughness:.2,emissive:C(color),emissiveIntensity:.32});
  for(let i=0;i<str.length;i++){const c=str[i],gl=F.data.glyphs[c];if(!gl)throw'glyph '+c;const adv=(gl.ha+(F.data.kern[c+str[i+1]]||0))*k+track*size;if(c!==' '){const shp=F.generateShapes(c,size),geo=new THREE.ExtrudeGeometry(shp,{depth:depth*size,bevelEnabled:true,bevelThickness:.014*size,bevelSize:.008*size,bevelOffset:-.004*size,bevelSegments:3,curveSegments:10});const w=gl.ha*k;geo.translate(-w/2,0,-depth*size/2);const m=new THREE.Mesh(geo,mat);m.castShadow=true;m.userData={x:x+w/2,i:L.length};m.position.x=x+w/2;L.push(m);g.add(m)}x+=adv}
  const off=align==='center'?-x/2:align==='right'?-x:0;L.forEach(m=>{m.userData.x+=off;m.position.x+=off});g.L=L;g.w=x;g.mat=mat;g.size=size;return g}
// letters rise and rotate in from below, leave upward
export function show(g,t,a,b=1e9,{st=.028,dur=.55,out=.28}={}){g.visible=t>a-.01&&t<b+out+.25;if(!g.visible)return;const s=g.size;for(const m of g.L){const i=m.userData.i,k=E.out5(prog(t,a+i*st,a+i*st+dur)),q=E.in(prog(t,b+i*st*.4,b+i*st*.4+out));m.position.x=m.userData.x;m.position.y=-(1-k)*s*1.5+q*s*1.6;m.position.z=(1-k)*s*1.6-q*s;m.rotation.x=(1-k)*1.9-q*1.7;const v=k>.002&&q<.995;m.visible=v;m.scale.setScalar(Math.max(.001,Math.min(1,k*1.6)*(1-q*.9)))}}
// letters slam from the camera
export function slam(g,t,a,b=1e9,{st=.03,dur=.3,out=.2,z=6}={}){g.visible=t>a-.01&&t<b+out;if(!g.visible)return;for(const m of g.L){const i=m.userData.i,k=E.out(prog(t,a+i*st,a+i*st+dur)),q=E.in(prog(t,b,b+out));m.visible=k>.001;m.position.set(m.userData.x,0,(1-k)*z);m.rotation.set((1-k)*-.8,(1-k)*(i%2?.9:-.9),0);m.scale.setScalar(1-q*.999)}}
export function envScene(panels,amb=.02){const s=new THREE.Scene();s.background=new THREE.Color(amb,amb*1.15,amb*1.05);for(const[x,y,z,w,h,c,i]of panels){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:C(c).multiplyScalar(i),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);s.add(m)}return s}
export {RoundedBoxGeometry};
