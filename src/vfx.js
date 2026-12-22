// Pooled GPU particle effects, decals, ribbons, projectiles, telegraphs, damage numbers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePlanet } from './bossfx.js';
import { rng, noise2, noise3, fbm2, clamp, lerp, smoothstep } from './util.js';

const TAU = Math.PI * 2;
// atlas frames (4x4)
const F = { glow: 0, streak: 1, smoke0: 2, smoke1: 3, smoke2: 4, flame0: 5, flame1: 6, ring: 7, flake: 8, leaf: 9, star: 10, chunk: 11, shard: 12, flash: 13, drop: 14, ember: 15 };
const NOFLOOR = -9999;

// ---------------------------------------------------------------- sprites
// two value-noise fbms on rotated domains averaged: hides the lattice that single value noise shows
const smokeN = (x, y) => { const a = fbm2(x, y, 4), b = fbm2(x * 0.766 - y * 0.643 + 31, x * 0.643 + y * 0.766 - 17, 4); return (a + b) * 0.72; };
function buildAtlas() {
  const C = 256, N = C * 4, data = new Uint8Array(N * N * 4);
  const cell = (idx, fn) => {
    const ox = (idx % 4) * C, oy = Math.floor(idx / 4) * C;
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      const x = ((i + 0.5) / C) * 2 - 1, y = ((j + 0.5) / C) * 2 - 1, r = Math.hypot(x, y);
      const edge = Math.max(Math.abs(x), Math.abs(y));
      let [s, a] = fn(x, y, r);
      a *= smoothstep(0.985, 0.9, edge) || 0;
      const o = ((oy + j) * N + ox + i) * 4;
      data[o] = data[o + 1] = data[o + 2] = clamp(s) * 255; data[o + 3] = clamp(a) * 255;
    }
  };
  const fall = (r, p) => Math.pow(clamp(1 - r), p);
  cell(F.glow, (x, y, r) => [1, fall(r, 2.6) * 0.85 + Math.exp(-r * r * 60) * 0.5]);
  cell(F.streak, (x, y) => {
    const w = 0.34 * Math.pow(clamp(1 - Math.abs(x)), 0.7) * (x > 0 ? 1 : 0.55 + 0.45 * (1 + x)) + 1e-3, q = Math.abs(y) / w;
    return [1, (Math.exp(-q * q * 9) + Math.exp(-q * q * 2) * 0.3) * smoothstep(-1, 0.2, x) * smoothstep(1, 0.8, x)];
  });
  for (let k = 0; k < 3; k++) cell(F.smoke0 + k, (x, y, r) => {
    const o = k * 31.7;
    const wx = x + 0.3 * smokeN(x * 1.7 + o, y * 1.7), wy = y + 0.3 * smokeN(x * 1.7 - o, y * 1.7 + 9);
    const n = smokeN(wx * 2.3 + o, wy * 2.3 - o) * 0.5 + 0.5, n2 = smokeN(wx * 2.3 + o + 0.18, wy * 2.3 - o + 0.22) * 0.5 + 0.5; // offset sample = cheap relief shading
    const d = smoothstep(0.98, 0, Math.hypot(wx, wy) * 0.55 + r * 0.5);
    return [0.66 + (n - n2) * 1.7 + n * 0.2, d * (0.35 + 0.75 * smoothstep(0.25, 0.75, n * 0.7 + d * 0.3))];
  });
  for (let k = 0; k < 2; k++) cell(F.flame0 + k, (x, y, r) => {
    const o = 50 + k * 17.3, t = (y + 1) / 2; // wide at the bottom, licking to the top
    const sway = 0.3 * noise2(y * 1.7 + o, 3) * t, nx = x - sway;
    const n = fbm2(nx * 3 + o, y * 1.8 - o, 4) * 0.5 + 0.5;
    const w = 0.62 * Math.pow(clamp(1 - t), 0.55) * smoothstep(0, 0.3, t) + 0.02;
    const b = clamp(1 - Math.abs(nx) / (w + 0.18 * n));
    return [0.55 + 0.45 * b, Math.pow(b, 1.3) * smoothstep(0.2, 0.62, n + b * 0.32) * smoothstep(1, 0.7, r)];
  });
  cell(F.ring, (x, y, r) => [1, Math.exp(-Math.pow((r - 0.8) / 0.045, 2)) + 0.4 * Math.exp(-Math.pow((r - 0.74) / 0.14, 2))]);
  cell(F.flake, (x, y, r) => {
    const a = Math.atan2(y, x), s = Math.abs(((a / (Math.PI / 3)) % 1 + 1) % 1 - 0.5) * (Math.PI / 3); // distance to nearest arm
    const ang = Math.PI / 6 - s, across = r * Math.sin(ang), along = r * Math.cos(ang);
    let v = Math.exp(-Math.pow(across / 0.045, 2)) * smoothstep(0.86, 0.7, along);
    for (const [at, l] of [[0.34, 0.26], [0.56, 0.2]]) { const u = along - at - across * 0.6; if (across < l) v = Math.max(v, Math.exp(-Math.pow(u / 0.045, 2))); }
    return [1, v * 0.9 + fall(r, 2) * 0.5];
  });
  cell(F.leaf, (x, y) => {
    const w = 0.4 * Math.sin(Math.PI * clamp((x + 0.85) / 1.7)) * (1 - 0.25 * x), vein = Math.exp(-Math.pow(y / 0.02, 2));
    return [0.65 + 0.25 * noise2(x * 9, y * 9) - vein * 0.25, smoothstep(w, w - 0.05, Math.abs(y)) * (Math.abs(x) < 0.86 ? 1 : 0)];
  });
  cell(F.star, (x, y, r) => {
    const ray = (u, v, l, w) => Math.exp(-Math.pow(v / (w * (1.02 - clamp(Math.abs(u) / l))), 2)) * Math.pow(clamp(1 - Math.abs(u) / l), 1.4);
    const d = Math.SQRT1_2, u = (x + y) * d, v = (x - y) * d;
    return [1, ray(x, y, 0.95, 0.045) + ray(y, x, 0.95, 0.045) + 0.5 * ray(u, v, 0.5, 0.04) + 0.5 * ray(v, u, 0.5, 0.04) + fall(r, 4) * 0.9];
  });
  cell(F.chunk, (x, y, r) => {
    const a = Math.atan2(y, x), e = 0.6 + 0.14 * Math.sin(a * 2 + 1) + 0.1 * Math.sin(a * 5 + 2) + 0.05 * Math.sin(a * 9);
    const facet = x * 0.5 - y * 0.6 > 0.1 ? 0.95 : x * 0.9 + y * 0.3 > 0 ? 0.62 : 0.4;
    return [facet + 0.18 * noise2(x * 12, y * 12), smoothstep(e, e - 0.05, r)];
  });
  cell(F.shard, (x, y) => {
    const w = 0.3 * clamp((1 - Math.abs(x) / 0.95) * 1.4) * (x > 0 ? 1 : 0.8), a = smoothstep(w, w - 0.03, Math.abs(y));
    return [(y > 0.05 * Math.sin(x * 4) ? 1 : 0.55) + 0.4 * Math.exp(-Math.pow((y - 0.04) / 0.03, 2)), a];
  });
  cell(F.flash, (x, y, r) => {
    const a = Math.atan2(y, x), n = noise2(Math.cos(a) * 5 + 3, Math.sin(a) * 5) * 0.5 + 0.5, n2 = noise2(Math.cos(a) * 14, Math.sin(a) * 14 + 7) * 0.5 + 0.5;
    const l = 0.3 + 0.66 * Math.pow(n * 0.55 + n2 * 0.45, 1.5);
    return [1, Math.pow(clamp(1 - r / l), 1.2) + fall(r, 5)];
  });
  cell(F.drop, (x, y) => {
    const w = 0.34 * Math.sqrt(clamp(1 - Math.pow((x - 0.35) / 0.5, 2))) * (x > 0.35 ? 1 : 1), tail = 0.3 * Math.pow(clamp((x + 0.9) / 1.25), 1.6) * (x < 0.4 ? 1 : 0);
    const e = Math.max(w * (x > -0.15 ? 1 : 0), tail);
    return [0.7 + 0.5 * Math.exp(-(Math.pow((x - 0.45) / 0.12, 2) + Math.pow((y - 0.12) / 0.07, 2))), smoothstep(e, e - 0.07, Math.abs(y))];
  });
  cell(F.ember, (x, y, r) => [1, Math.exp(-r * r * 26) * 1.2 + fall(r, 3) * 0.35]);
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}

const FOG_PARS = `
#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogDensity,fogNear,fogFar;
#endif
varying float vDepth;
float fogK(){
#ifdef USE_FOG
 #ifdef FOG_EXP2
 return 1.-exp(-fogDensity*fogDensity*vDepth*vDepth);
 #else
 return smoothstep(fogNear,fogFar,vDepth);
 #endif
#else
 return 0.;
#endif
}
vec3 fogC(){
#ifdef USE_FOG
 return fogColor;
#else
 return vec3(0.);
#endif
}`;
const OUT = `
#include <tonemapping_fragment>
#include <colorspace_fragment>`;
const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return vn(p)*.55+vn(p*2.1+7.)*.3+vn(p*4.3-3.)*.15;}`;

const P_VERT = `
attribute vec4 a0,a1,a2,a3,a4,a5;
uniform float uTime;
varying vec2 vUv; varying vec4 vCol; varying vec4 vX; varying float vT; varying float vDepth;
void main(){
 float age=uTime-a0.w, t=age/a1.w;
 vUv=vec2(0.);vCol=vec4(0.);vX=vec4(0.);vT=0.;vDepth=0.;
 if(age<0.||t>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 float k=max(a3.z,.02), e=exp(-k*age), f=(1.-e)/k;
 vec3 v=a1.xyz*e; v.y-=a3.w*f;
 vec3 p=a0.xyz+a1.xyz*f; p.y-=a3.w*(age-f)/k;
 float s=a4.y*7.3;
 p+=a5.y*min(age*1.6,1.)*vec3(sin(age*2.1+s)+.5*sin(age*4.7+s*2.),.6*sin(age*1.7+s*3.),cos(age*2.4+s*1.7)+.5*sin(age*5.1+s));
 float g=1.-(1.-t)*(1.-t);
 float size=mix(a3.x,a3.y,g);
 float roll=1.;
 if(p.y<a5.x+size*.28){ if(a4.w>0.||a3.w>1.){p.y=a5.x+size*.28; v*=.04; roll=0.;} }
 vec4 mv=viewMatrix*vec4(p,1.);
 vec2 c=position.xy; vec2 o;
 if(a4.w>0.){
  vec2 vv=(mat3(viewMatrix)*v).xy; float l=length(vv);
  vec2 d=l>1e-4?vv/l:vec2(cos(a4.y),sin(a4.y));
  o=d*c.x*(size+a4.w*l)+vec2(-d.y,d.x)*c.y*size;
 } else { float r=a4.y+a4.z*f*roll; float cs=cos(r),sn=sin(r); o=vec2(c.x*cs-c.y*sn,c.x*sn+c.y*cs)*size; }
 o*=.5; mv.xy+=o;
 vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz;
 vX=vec4(p.y+dot(vec3(o,0.),up)-a5.x, size, a5.w, a5.x);
 float col=mod(a4.x,4.), row=floor(a4.x/4.);
 vUv=(vec2(col,row)+c*.5+.5)*.25;
 float fin=a5.z>0.?smoothstep(0.,a5.z,t):1.;
 vT=t; vCol=a2; vCol.a*=fin*smoothstep(.15,.9+size*.35,-mv.z);
 vDepth=-mv.z;
 gl_Position=projectionMatrix*mv;
}`;
const P_FRAG = `
uniform sampler2D uMap; uniform vec3 uLight;
varying vec2 vUv; varying vec4 vCol; varying vec4 vX; varying float vT;
${FOG_PARS}
void main(){
 vec4 tx=texture2D(uMap,vUv); float a=tx.a;
 float soft=(vX.w>-9000.&&vX.y>.3)?smoothstep(0.,vX.y*.3,vX.x):1.;
#ifdef ALPHA
 float er=vT*.42; a=smoothstep(er,er+.75,a)*1.25*vCol.a*(1.-smoothstep(.55,1.,vT))*soft;
 if(a<.004)discard;
 vec3 c=vCol.rgb*(.35+.8*tx.r)*mix(vec3(1.),uLight,vX.z);
 c=mix(c,fogC(),fogK());
 a=min(a,1.);gl_FragColor=vec4(c*a,a);
#else
 float fade=(1.-vT)*(1.-vT*.4); a*=vCol.a*fade*soft; if(a<.002)discard;
 vec3 c=vCol.rgb;
 float cool=vX.z;
 c=mix(c,c*vec3(.95,.38,.14),clamp(vT*1.5*cool,0.,1.));
 float m=dot(c,vec3(.3,.5,.2)); c=mix(c,vec3(max(m,max(c.r,max(c.g,c.b))*.8)),tx.a*tx.a*.25*(1.-vT*cool));
 gl_FragColor=vec4(c*tx.r*a*(1.-fogK()),a*.12);
#endif
 ${OUT}
}`;

const D_VERT = `
attribute vec2 aP; attribute float aF; varying vec2 vP; varying float vF; varying float vDepth;
void main(){ vP=aP; vF=aF; vec4 mv=viewMatrix*vec4(position,1.); vDepth=-mv.z; mv.xyz*=1.-min(.16/max(length(mv.xyz),.3),.3); gl_Position=projectionMatrix*mv; }`;
const D_FRAG = `
uniform int uKind; uniform float uT,uR,uLen,uAng,uTime,uSeed,uA; uniform vec3 uCol;
varying vec2 vP; varying float vF;
${FOG_PARS}${NOISE}
float line(float d,float w){return exp(-d*d/(w*w));}
void main(){
 float r=length(vP), q=r/uR, I=0., dark=0.; vec3 c=uCol; float an=atan(vP.x,vP.y);
 if(uKind==0){ // shock ring
  float fr=1.-pow(max(1.-uT,0.),2.6); fr*=.93; float n=fb(vec2(an*3.,uSeed)+vP*.8);
  float w=mix(.05,.11,uT);
  float d=q-fr+(n-.5)*.07;
  I=line(d,w)*(.5+n)*1.7+line(d,w*.28)*1.6;
  I+=smoothstep(fr-.55,fr,q)*step(q,fr)*.35*n;
  I*=pow(max(1.-uT,0.),1.5); dark=I*.3;
 } else if(uKind==1){ // cracked, cooling scorch
  float wv=fb(vP*1.1+uSeed)*1.6; float cell=0.;
  float a2=an+(.5-vn(vec2(r*2.2,uSeed)))*.9;
  float k=a2*7./6.2831+uSeed; float ray=abs(fract(k)-.5)*r*6.2831/7.;
  float lenr=.5+.5*h21(vec2(floor(k),uSeed));
  cell=line(ray,.05+.05*(1.-q))*smoothstep(lenr,lenr*.55,q);
  float rid=abs(vn(vP*2.1+wv+uSeed)-.5); cell=max(cell,line(rid,.035)*smoothstep(.85,.2,q)*.9);
  float open=smoothstep(0.,.06,uT-q*.05);
  float heat=pow(max(1.-uT,0.),2.2);
  I=cell*open*(heat*3.)+smoothstep(.7,0.,q)*heat*heat*.35;
  dark=clamp(cell*.75+smoothstep(1.,.1,q+(wv-.8)*.35)*.5,0.,.85)*(1.-smoothstep(.55,1.,uT))*open;
 } else if(uKind==2){ // rune circle
  float A=an/6.2831;
  float rot=uTime*.06;
  I=line(q-.94,.012)*1.2+line(q-.83,.008)+line(q-.52,.008)*.8;
  float seg=fract((A+rot)*24.); float id=floor((A+rot)*24.);
  float gl=step(.18,seg)*step(seg,.82)*step(.86,q)*step(q,.91);
  float gx=floor((seg-.18)/.16), gy=floor((q-.86)/.0167);
  I+=gl*step(.45,h21(vec2(id*7.+gx,gy+3.)))*1.1;
  for(int i=0;i<2;i++){ float of=float(i)*.5; float aa=(A-rot*.7)*3.+of; float w=(fract(aa)-.5)*6.2831/3.; float tri=q*cos(w)-.41; I+=line(tri,.009)*step(q,.835)*.8; }
  I+=line(fract((A-rot)*48.)-.5,.12)*step(.55,q)*step(q,.6)*.5;
  float rev=smoothstep(0.,.18,uT); I*=smoothstep(rev*1.1,rev*1.1-.12,q); 
  I+=smoothstep(1.,0.,q)*.12;
  I*=1.-smoothstep(.65,1.,uT); dark=I*.35;
 } else if(uKind==6){ // frost
  float n=fb(vP*2.4+uSeed), ridg=1.-abs(vn(vP*5.+n*3.)*2.-1.);
  float ed=smoothstep(1.,.35,q+(n-.5)*.7)*smoothstep(q*.9-.1,q*.9+.05,uT*5.);
  I=ed*(.25+pow(ridg,5.)*.9)*(1.-smoothstep(.5,1.,uT)); dark=I*.55;
 } else { // telegraphs 3 circle, 4 cone, 5 line
  float d,fr;
  if(uKind==3){d=r-uR;fr=q;}
  else if(uKind==4){ float ha=uAng*.5; float ad=abs(an)-ha; float side=ad>1.5708?r:sin(ad)*r; d=max(r-uLen,side); fr=r/uLen;}
  else { vec2 b=abs(vP-vec2(0.,uLen*.5))-vec2(uR,uLen*.5); d=max(b.x,b.y); fr=vP.y/uLen;}
  float ins=smoothstep(.03,-.03,d);
  float edge=line(d+.05,.05)*1.5+exp(-abs(d+.05)*5.)*.45*ins;
  float hat=smoothstep(.35,.5,abs(fract((r-uTime*.6)*1.1)-.5));
  float n=fb(vP*1.7+uTime*.25);
  float fill=ins*step(fr,uT);
  float front=ins*line((fr-uT)*(uKind==3?uR:uLen),.1);
  I=edge+ins*(.13+hat*.07)+fill*(.28+.3*n)+front*1.3;
  float end=smoothstep(.8,1.,uT); I*=1.+end*(.5+.5*sin(uTime*38.))*.5;
  c=mix(uCol,uCol*1.3+vec3(.35,.25,.15),clamp(front+edge*.4,0.,1.));
  dark=clamp(I*.95,0.,.85);
 }
 I*=vF*uA; dark*=vF*uA; if(I+dark<.004)discard;
 float fk=1.-fogK();
 gl_FragColor=vec4(c*I*fk,dark*fk);
 ${OUT}
}`;

const A_VERT = `
attribute vec4 aS; attribute vec4 aB;
uniform float uTime,uPx; uniform vec3 uCam,uBox,uVel; uniform vec4 uP; uniform int uMode;
varying vec2 vUv; varying vec4 vCol; varying float vDepth;
void main(){
 float s=aS.w; vec3 vel=uVel*(.65+.7*aB.y);
 vec3 w; vec3 sway=vec3(sin(uTime*(.5+s)+s*40.),sin(uTime*(.7+aB.y)+s*70.)*uP.y,cos(uTime*(.6+aB.x*.7)+s*90.))*uP.x*(.4+aB.x);
 w=aS.xyz*uBox+vel*uTime+sway;
 vec3 rel=mod(w-uCam+uBox*.5,uBox)-uBox*.5; vec3 p=uCam+rel;
 vec3 ed=1.-smoothstep(vec3(.36),vec3(.5),abs(rel)/uBox);
 vec4 mv=viewMatrix*vec4(p,1.); float z=-mv.z;
 float size,a=1.,frame; vec3 col;
 if(uMode==0){ bool fly=aB.z<.42;
  if(fly){ float bl=pow(max(0.,sin(uTime*(.9+s*1.3)+s*60.)),3.); size=.2*(.7+aB.x*.6); a=bl*1.1; col=mix(vec3(1.7,2.6,.55),vec3(2.7,2.1,.6),aB.y); frame=0.; }
  else { size=.022+.02*aB.x; a=.3*(.5+.5*sin(uTime*1.3+s*50.)); col=vec3(.95,.95,.7); frame=15.; }
 } else if(uMode==1){ size=mix(.022,.06,aB.x*aB.x); a=.85; col=vec3(.86,.92,1.); frame=aB.x>.72?8.:15.; if(frame==8.)size*=1.5;else size*=1.6; }
 else if(uMode==3){ size=.02+.035*aB.x*aB.x; a=.55; col=vec3(1.,.74,.44); frame=15.; }
 else if(uMode==4){ size=aB.z<.12?.16:.03+.03*aB.x; a=.25+.75*pow(.5+.5*sin(uTime*(1.+2.*s)+s*90.),2.); col=mix(vec3(1.1,.7,2.6),vec3(.6,1.5,2.6),aB.y); frame=aB.z<.12?10.:15.; }
 else { bool ash=aB.z<.3; float fl=.55+.45*sin(uTime*(6.+9.*s)+s*80.);
  if(ash){size=.03+.03*aB.x;a=.42;col=vec3(.17,.15,.145);frame=11.;}
  else {size=.028+.05*aB.x*aB.x;a=fl;col=mix(vec3(3.6,1.1,.22),vec3(3.2,.55,.08),aB.y);frame=15.;size*=1.5;} }
 float px=size*uPx/max(z,.1); if(px<1.6){a*=px/1.6; size*=1.6/max(px,.01);}
 a*=ed.x*ed.y*ed.z*smoothstep(.25,1.3,z);
 float r=uTime*(aB.y-.5)*2.5+s*6.28; vec2 c=position.xy;
 if(uMode==2&&aB.z>=.3){ vec2 d=normalize((mat3(viewMatrix)*vel).xy+1e-4); mv.xy+=(d*c.x*1.9+vec2(-d.y,d.x)*c.y)*size*.5; }
 else mv.xy+=vec2(c.x*cos(r)-c.y*sin(r),c.x*sin(r)+c.y*cos(r))*size*.5;
 vUv=(vec2(mod(frame,4.),floor(frame/4.))+c*.5+.5)*.25; vCol=vec4(col,a); vDepth=z; gl_Position=projectionMatrix*mv;
}`;
const A_FRAG = `
uniform sampler2D uMap; uniform float uSolid; uniform vec3 uLight; varying vec2 vUv; varying vec4 vCol;
${FOG_PARS}
void main(){ vec4 t=texture2D(uMap,vUv); float a=t.a*vCol.a*(1.-fogK()); if(a<.003)discard;
 vec3 c=vCol.rgb*t.r*mix(vec3(1.),uLight,uSolid); float dk=vCol.r<.3?1.:uSolid; gl_FragColor=vec4(c*a,a*dk); ${OUT} }`;

const T_VERT = `attribute vec3 aUV; varying vec3 vU; varying float vDepth; void main(){vU=aUV;vec4 mv=viewMatrix*vec4(position,1.);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`;
const T_FRAG = `uniform vec3 uCol; uniform float uTime; varying vec3 vU; ${FOG_PARS}${NOISE}
void main(){ float age=clamp(vU.x,0.,1.),v=clamp(vU.y,0.,1.); float f=1.-age; // MSAA extrapolates varyings: unclamped pow() bases give NaN
 float n=fb(vec2(v*9.,age*2.2-uTime*.7)), st=vn(vec2(v*38.,age*3.));
 float edge=smoothstep(1.,.965,v); float body=pow(v,2.1)*(.28+.8*n*(.4+.9*st));
 float core=exp(-pow((v-.93)/.05,2.))*1.7*f;
 float er=smoothstep(age*.95-.12,age*.95+.3,n*.6+v*.5);
 float I=(body*1.25+core)*edge*pow(f,1.4)*er*vU.z; if(I<.003)discard;
 vec3 c=mix(uCol,vec3(max(uCol.r,max(uCol.g,uCol.b))),clamp(core*.42,0.,.62));
 gl_FragColor=vec4(c*I*(1.-fogK()),min(I*.22,.4)); ${OUT} }`;

const S_VERT = `varying vec3 vN,vV,vL; varying float vDepth; void main(){vL=position;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`;
const S_FRAG = `uniform vec3 uCol; uniform float uT,uTime; varying vec3 vN,vV,vL; ${FOG_PARS}${NOISE}
void main(){ float fr=pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))),0.,1.),3.2); float n=fb(vL.xy*4.+vL.z*3.+uTime);
 float I=(fr*1.5+.035)*(.45+n)*pow(max(1.-uT,0.),1.6); I*=smoothstep(uT*.7-.1,uT*.7+.35,n+.25); gl_FragColor=vec4(uCol*I*(1.-fogK()),I*.12); ${OUT} }`;

const B_VERT = `varying vec2 vU; varying float vDepth; varying vec3 vN,vV; void main(){vU=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`;
const B_FRAG = `uniform vec3 uCol; uniform float uTime,uK; varying vec2 vU; varying vec3 vN,vV; ${FOG_PARS}${NOISE}
void main(){ float h=clamp(vU.y,0.,1.); float n=fb(vec2(vU.x*14.,h*2.-uTime*.35)); float st=vn(vec2(vU.x*42.,h*.8-uTime*.6));
 float side=pow(abs(dot(normalize(vN),normalize(vV)))+1e-5,1.6);
 float I=side*(.2+.7*n*st+.25*n)*pow(1.-h,1.7)*smoothstep(0.,.03,h)*uK; if(I<.002)discard;
 gl_FragColor=vec4(uCol*I*(1.-fogK()),I*.08); ${OUT} }`;

const W_VERT = `varying vec2 vU; varying float vDepth; void main(){vU=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`;
const W_FRAG = `uniform vec3 uCol; uniform float uTime; varying vec2 vU; ${FOG_PARS}${NOISE}
void main(){ float x=abs(vU.x*2.-1.), v=clamp(vU.y,0.,1.); float n=fb(vec2(vU.x*9.,v*3.-uTime*5.)), st=vn(vec2(vU.x*46.,v*2.-uTime*7.));
 float tip=1.-pow(x,3.); float edge=exp(-pow((v-.9)/.055,2.))*2.4; float body=pow(v,2.4)*(.35+1.1*n*st+.3*n)*smoothstep(1.,.93,v);
 float I=(edge+body)*tip; if(I<.004)discard; vec3 c=mix(uCol,vec3(max(uCol.r,max(uCol.g,uCol.b))),clamp(edge*.33,0.,.7));
 gl_FragColor=vec4(c*I*(1.-fogK()),min(I*.2,.5)); ${OUT} }`;

const FB_VERT = `uniform float uTime; varying vec3 vN,vV,vL; varying float vDepth;
void main(){vL=position; vec3 p=position*(1.+.12*sin(position.x*9.+uTime*13.)*sin(position.y*8.-uTime*11.)*sin(position.z*7.+uTime*9.)); vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(p,1.);vV=normalize(-mv.xyz);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`;
const FB_FRAG = `uniform vec3 uCol; uniform float uTime; varying vec3 vN,vV,vL; ${FOG_PARS}${NOISE}
void main(){ float n=fb(vL.xy*7.+vec2(vL.z*5.,uTime*2.6)), k=max(dot(normalize(vN),normalize(vV)),0.);
 float h=clamp(n*1.25-.25+k*.45,0.,1.); vec3 c=mix(uCol*.22,uCol,smoothstep(.15,.6,h)); c=mix(c,vec3(1.15,.95,.6)*max(uCol.r,max(uCol.g,uCol.b)),smoothstep(.62,1.,h));
 gl_FragColor=vec4(mix(c,fogC(),fogK()),1.); ${OUT} }`;

const N_VERT = `attribute vec4 a0,a1,a2,a3; uniform float uTime; varying vec2 vUv; varying vec4 vC;
void main(){ float age=uTime-a0.w,t=age/a1.w; vUv=vec2(0.);vC=vec4(0.); if(t<0.||t>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 float crit=a2.w; float up=1.-pow(1.-t,2.8); vec3 p=a0.xyz; p.y+=up*(crit>.5?1.25:1.);
 vec4 mv=viewMatrix*vec4(p,1.); float ds=clamp(-mv.z/8.,.55,4.);
 float pop=age<.09?mix(.3,crit>.5?1.75:1.25,age/.09):mix(crit>.5?1.75:1.25,1.,smoothstep(.09,crit>.5?.3:.2,age)); pop*=1.-.35*smoothstep(.75,1.,t);
 float s=a1.y*ds*pop; mv.x+=a3.x*up*ds; if(crit>.5&&age<.25)mv.xy+=vec2(sin(age*90.),cos(age*77.))*.03*ds*(1.-age*4.);
 mv.xy+=vec2(a1.x+position.x*.5,position.y*.5)*s; vUv=(vec2(mod(a1.z,8.),floor(a1.z/8.))+position.xy*vec2(.5,-.5)+.5)/8.;
 vC=vec4(a2.rgb,smoothstep(0.,.05,t)*(1.-smoothstep(.7,1.,t))); gl_Position=projectionMatrix*mv; }`;
const N_FRAG = `uniform sampler2D uMap; varying vec2 vUv; varying vec4 vC; void main(){vec4 t=texture2D(uMap,vUv);float a=t.a*vC.a;if(a<.01)discard;gl_FragColor=vec4(vC.rgb*t.rgb*a,a);${OUT}}`;

const GLYPHS = '0123456789+-!.,%ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function buildGlyphs() {
  const C = 128, cv = document.createElement('canvas'); cv.width = cv.height = C * 8;
  const g = cv.getContext('2d'); const adv = {};
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (let i = 0; i < GLYPHS.length; i++) {
    const ch = GLYPHS[i], x = (i % 8) * C + C / 2, y = Math.floor(i / 8) * C + C / 2 + 4;
    g.font = '900 92px Georgia, "Times New Roman", serif';
    adv[ch] = (g.measureText(ch).width + 5) / C;
    g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 8; g.strokeStyle = '#120a06'; g.lineWidth = 13; g.strokeText(ch, x, y); g.shadowBlur = 0;
    const gr = g.createLinearGradient(0, y - 36, 0, y + 36); gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#f4f4f4'); gr.addColorStop(1, '#a8a8a8');
    g.fillStyle = gr; g.fillText(ch, x, y);
  }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { tex: t, adv };
}

// ---------------------------------------------------------------- factory
export function createVfx(G) {
  const scene = G.scene;
  const group = new THREE.Group(); group.name = 'vfx'; scene.add(group);
  const warm = new THREE.Group(); warm.visible = false; group.add(warm); // invisible prototypes so renderer.compile() warms every program
  const R = Math.random; // effects only, never layout
  const rr = (a, b) => a + (b - a) * R();
  const quality = () => ({ low: 0.5, medium: 0.8 }[G.settings?.quality] || 1);
  let time = 1;
  const uTime = { value: time }, uLight = { value: new THREE.Color(0.7, 0.7, 0.75) };
  const atlas = buildAtlas(), uMap = { value: atlas };
  const fogU = () => ({ fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 1000 } });
  const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
  const mat = (vertexShader, fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...fogU(), uTime, ...uniforms }, fog: true, ...blend, ...extra });
  const quadPos = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
  const heightAt = (x, z) => { const h = G.physics ? G.physics.heightAt(x, z) : 0; return h === h ? h : 0; };
  const floorAt = (p, up = 0.6) => { if (!G.physics) return 0; const g = G.physics.groundAt(p.x, p.z, p.y + up, 0.15).y; return g === g && g > p.y - 25 ? g : NOFLOOR; };

  // ---- particle batches
  const STRIDE = 24;
  function batch(cap, alpha) {
    const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', quadPos); geo.setIndex([0, 1, 2, 0, 2, 3]);
    const data = new Float32Array(cap * STRIDE); for (let i = 0; i < cap; i++) { data[i * STRIDE + 3] = -100; data[i * STRIDE + 7] = 0.01; }
    const buf = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1); buf.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 6; i++) geo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
    geo.instanceCount = cap;
    const mesh = new THREE.Mesh(geo, mat(P_VERT, P_FRAG, { uMap, uLight }, alpha ? { defines: { ALPHA: 1 } } : {}));
    mesh.frustumCulled = false; mesh.renderOrder = alpha ? 8 : 10; group.add(mesh);
    return { cap, data, buf, mesh, head: 0, from: 0, dirty: 0, until: 0 };
  }
  const ADD = batch(3600, false), ALP = batch(1200, true);
  function flush(b) {
    if (b.dirty) {
      b.buf.clearUpdateRanges();
      const n = Math.min(b.dirty, b.cap), e = b.from + n;
      if (n >= b.cap) b.buf.addUpdateRange(0, b.cap * STRIDE);
      else { b.buf.addUpdateRange(b.from * STRIDE, (Math.min(e, b.cap) - b.from) * STRIDE); if (e > b.cap) b.buf.addUpdateRange(0, (e - b.cap) * STRIDE); }
      b.buf.needsUpdate = true; b.dirty = 0; b.from = b.head;
    }
    b.mesh.visible = time < b.until;
  }
  // P is a reusable parameter block: set fields, then put(batch)
  const P = { x: 0, y: 0, z: 0, delay: 0, vx: 0, vy: 0, vz: 0, life: 1, r: 1, g: 1, b: 1, a: 1, s0: 0.1, s1: 0.1, drag: 0, grav: 0, frame: 0, rot: 0, spin: 0, stretch: 0, floor: NOFLOOR, turb: 0, fin: 0, w: 0 };
  function put(b) {
    if (!(P.x + P.y + P.z === P.x + P.y + P.z)) return;
    const d = b.data, o = b.head * STRIDE, t0 = time + P.delay;
    d[o] = P.x; d[o + 1] = P.y; d[o + 2] = P.z; d[o + 3] = t0; d[o + 4] = P.vx; d[o + 5] = P.vy; d[o + 6] = P.vz; d[o + 7] = P.life;
    d[o + 8] = P.r; d[o + 9] = P.g; d[o + 10] = P.b; d[o + 11] = P.a; d[o + 12] = P.s0; d[o + 13] = P.s1; d[o + 14] = P.drag; d[o + 15] = P.grav;
    d[o + 16] = P.frame; d[o + 17] = P.rot; d[o + 18] = P.spin; d[o + 19] = P.stretch; d[o + 20] = P.floor; d[o + 21] = P.turb; d[o + 22] = P.fin; d[o + 23] = P.w;
    b.head = (b.head + 1) % b.cap; b.dirty++; b.until = Math.max(b.until, t0 + P.life);
  }
  const at = (p) => { P.x = p.x; P.y = p.y; P.z = p.z; P.delay = 0; P.vx = P.vy = P.vz = 0; P.a = 1; P.drag = 0; P.grav = 0; P.rot = R() * TAU; P.spin = 0; P.stretch = 0; P.turb = 0; P.fin = 0; P.w = 0; };
  const col = (c, k = 1) => { P.r = c.r * k; P.g = c.g * k; P.b = c.b * k; };
  const _v = new THREE.Vector3();
  // random direction: around `dir` with spread 0..1 when given, else sphere (up biased by `up`)
  function rdir(dir, spread, up = 0) {
    const z = rr(-1, 1), a = R() * TAU, q = Math.sqrt(1 - z * z);
    _v.set(q * Math.cos(a), z, q * Math.sin(a));
    if (dir) _v.multiplyScalar(spread).add(dir);
    _v.y += up; const l = _v.length() || 1; return _v.multiplyScalar(1 / l);
  }
  const vel = (d, s) => { P.vx = d.x * s; P.vy = d.y * s; P.vz = d.z * s; };

  // ---- building blocks (pos, scale S, colour C, floor y FL)
  let S = 1, FL = NOFLOOR, N = 1; const C = new THREE.Color(), C2 = new THREE.Color(); let DIR = null; const dirV = new THREE.Vector3();
  const cnt = (n) => Math.max(1, Math.round(n * N));
  function glow(p, c, k, size, life, frame = F.glow, grow = 1.4) { at(p); col(c, k); P.life = life; P.s0 = size * S; P.s1 = size * grow * S; P.frame = frame; P.floor = FL; put(ADD); }
  function sparks(p, c, k, n, sp, o = {}) {
    for (let i = 0, m = cnt(n); i < m; i++) {
      at(p); const d = rdir(DIR, o.spread ?? 0.75, o.up ?? 0.25); vel(d, sp * Math.pow(rr(0.25, 1), 1.3) * Math.sqrt(S)); col(c, k * rr(0.7, 1.3));
      P.x += d.x * 0.08 * S; P.y += d.y * 0.08 * S; P.z += d.z * 0.08 * S;
      P.life = rr(0.25, 0.75) * (o.life ?? 1); P.s0 = rr(0.035, 0.075) * (o.size ?? 1) * Math.sqrt(S); P.s1 = P.s0 * 0.25; P.drag = o.drag ?? 1.6; P.grav = o.grav ?? 13; P.stretch = o.stretch ?? 0.045; P.frame = F.streak; P.floor = FL; P.w = o.cool ?? 1; put(ADD);
    }
  }
  function smoke(p, r, g, b, a, n, o = {}) {
    for (let i = 0, m = cnt(n); i < m; i++) {
      at(p); const q = (o.rad ?? 0.2) * S, an = R() * TAU; const rad = q * Math.sqrt(R());
      P.x += Math.cos(an) * rad; P.z += Math.sin(an) * rad; P.y += rr(0, o.h ?? 0.2) * S;
      const sp = rr(0.4, 1) * (o.speed ?? 1) * Math.sqrt(S); P.vx = Math.cos(an) * sp; P.vz = Math.sin(an) * sp; P.vy = rr(0.3, 1) * (o.rise ?? 0.6);
      if (DIR && o.dir) { P.vx += DIR.x * o.dir; P.vy += DIR.y * o.dir; P.vz += DIR.z * o.dir; }
      const v = rr(0.8, 1.15); P.r = r * v; P.g = g * v; P.b = b * v; P.a = a * rr(0.6, 1); P.life = rr(0.7, 1.3) * (o.life ?? 1); P.s0 = rr(0.25, 0.45) * (o.size ?? 1) * S; P.s1 = P.s0 * (o.grow ?? 2.8);
      P.drag = o.drag ?? 2.2; P.grav = o.grav ?? -0.25; P.frame = F.smoke0 + ((R() * 3) | 0); P.spin = rr(-0.8, 0.8); P.floor = FL; P.fin = 0.08; P.w = o.lit ?? 1; P.turb = 0.08; put(ALP);
    }
  }
  function debris(p, c, n, sp, o = {}) {
    for (let i = 0, m = cnt(n); i < m; i++) {
      at(p); const d = rdir(DIR, 0.8, o.up ?? 0.7); vel(d, sp * rr(0.35, 1) * Math.sqrt(S)); col(c, rr(0.55, 1.2)); P.x += d.x * 0.1; P.z += d.z * 0.1; P.life = rr(0.7, 1.5) * (o.life ?? 1);
      P.s0 = rr(0.05, 0.17) * (o.size ?? 1) * S; P.s1 = P.s0 * 0.85; P.drag = 0.35; P.grav = 15; P.spin = rr(-14, 14); P.frame = o.frame ?? F.chunk; P.floor = FL; P.w = o.lit ?? 1; if (o.stretch) P.stretch = o.stretch; put(o.add ? ADD : ALP);
    }
  }
  function flames(p, c, k, n, o = {}) {
    for (let i = 0, m = cnt(n); i < m; i++) {
      at(p); const an = R() * TAU, q = (o.rad ?? 0.25) * S * Math.sqrt(R()), sp = (o.speed ?? 1) * rr(0.3, 1) * Math.sqrt(S); P.x += Math.cos(an) * q; P.z += Math.sin(an) * q; P.vx = Math.cos(an) * sp; P.vz = Math.sin(an) * sp; P.vy = rr(0.6, 1.6) * (o.rise ?? 1.2);
      col(c, k * rr(0.6, 1.2)); P.life = rr(0.3, 0.7) * (o.life ?? 1); P.s0 = rr(0.35, 0.7) * (o.size ?? 1) * S; P.s1 = P.s0 * (o.grow ?? 1.5); P.drag = 2.5; P.grav = -2; P.frame = R() < 0.6 || P.s0 > 0.7 ? F.smoke0 + ((R() * 3) | 0) : F.flame0 + ((R() * 2) | 0); P.rot = P.frame >= F.flame0 ? rr(-0.4, 0.4) : R() * TAU; P.spin = rr(-1.5, 1.5); P.floor = FL; P.w = 1; P.fin = 0.06; P.delay = rr(0, o.delay ?? 0); put(ADD);
    }
  }
  function motes(p, c, k, n, o = {}) { // slow glowing dust; ring/spiral capable
    for (let i = 0, m = cnt(n); i < m; i++) {
      at(p); const an = R() * TAU, q = (o.rad ?? 0.5) * S * (o.ring ? rr(0.85, 1.05) : Math.sqrt(R())); P.x += Math.cos(an) * q; P.z += Math.sin(an) * q; P.y += rr(0, o.h ?? 0.4) * S;
      const sw = o.swirl ?? 0, out = o.out ?? 0; P.vx = -Math.sin(an) * sw + Math.cos(an) * out; P.vz = Math.cos(an) * sw + Math.sin(an) * out; P.vy = rr(0.4, 1) * (o.rise ?? 1.5);
      col(c, k * rr(0.6, 1.3)); P.life = rr(0.6, 1.2) * (o.life ?? 1); P.s0 = rr(0.05, 0.13) * (o.size ?? 1); P.s1 = P.s0 * 0.2; P.drag = o.drag ?? 1; P.grav = o.grav ?? -0.4; P.turb = o.turb ?? 0.12; P.frame = R() < (o.stars ?? 0.15) ? F.star : F.ember; if (P.frame === F.star) P.s0 *= 2.2; P.floor = NOFLOOR; P.fin = 0.1; P.delay = rr(0, o.delay ?? 0); put(ADD);
    }
  }
  function dustRing(p, r, g, b, a, n, sp, o = {}) {
    for (let i = 0, m = cnt(n); i < m; i++) {
      at(p); const an = ((i + R()) / m) * TAU, cs = Math.cos(an), sn = Math.sin(an), q = (o.rad ?? 0.4) * S; P.x += cs * q; P.z += sn * q; P.y += 0.12 * S; const s = sp * rr(0.7, 1.15) * Math.sqrt(S); P.vx = cs * s; P.vz = sn * s; P.vy = rr(0.2, 0.9);
      const v = rr(0.8, 1.15); P.r = r * v; P.g = g * v; P.b = b * v; P.a = a * rr(0.6, 1); P.life = rr(0.7, 1.25) * (o.life ?? 1); P.s0 = rr(0.35, 0.6) * (o.size ?? 1) * S; P.s1 = P.s0 * 2.7; P.drag = 3; P.grav = -0.2; P.frame = F.smoke0 + ((R() * 3) | 0); P.spin = rr(-0.8, 0.8); P.floor = FL; P.fin = 0.06; P.w = 1; put(ALP);
    }
  }

  // ---- draped decals
  const GRID = 21, decals = [];
  const gridIdx = []; for (let j = 0; j < GRID - 1; j++) for (let i = 0; i < GRID - 1; i++) { const a = j * GRID + i; gridIdx.push(a, a + 1, a + GRID, a + 1, a + GRID + 1, a + GRID); }
  function newDecal() {
    const geo = new THREE.BufferGeometry(), dyn = (n) => { const a = new THREE.BufferAttribute(new Float32Array(GRID * GRID * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    geo.setAttribute('position', dyn(3)); geo.setAttribute('aP', dyn(2)); geo.setAttribute('aF', dyn(1)); const ib = new THREE.BufferAttribute(new Uint16Array(gridIdx), 1); ib.setUsage(THREE.DynamicDrawUsage); geo.setIndex(ib);
    const m = new THREE.Mesh(geo, mat(D_VERT, D_FRAG, { uKind: { value: 0 }, uT: { value: 0 }, uR: { value: 1 }, uLen: { value: 1 }, uAng: { value: 1 }, uSeed: { value: 0 }, uA: { value: 1 }, uCol: { value: new THREE.Color() } }, { side: THREE.DoubleSide }));
    m.frustumCulled = false; m.renderOrder = 5; m.visible = false; group.add(m);
    const d = { mesh: m, u: m.material.uniforms, active: false, t0: 0, dur: 1, loop: false, tele: false, gen: 0, fade: -1 }; decals.push(d); return d;
  }
  for (let i = 0; i < 12; i++) newDecal();
  function decal(kind, pos, radius, dur, color, k, o = {}) {
    let d = null; for (const x of decals) if (!x.active) { d = x; break; }
    if (!d) { if (decals.length < 40) d = newDecal(); else { for (const x of decals) if (!x.tele && !x.loop && (!d || x.t0 < d.t0)) d = x; if (!d) return null; } }
    d.active = true; d.gen++; d.t0 = time + (o.delay ?? 0); d.dur = dur; d.loop = !!o.loop; d.tele = !!o.tele; d.fade = -1; d.mesh.visible = false;
    const u = d.u; u.uKind.value = kind; u.uR.value = radius; u.uSeed.value = rr(1, 60); u.uA.value = 1; u.uT.value = 0; u.uCol.value.set(color).multiplyScalar(k); u.uLen.value = o.length ?? radius; u.uAng.value = o.angle ?? 1;
    // local bounds in metres (x right, y forward)
    const m = 1.04; let x0 = -radius * m, x1 = radius * m, y0 = -radius * m, y1 = radius * m;
    if (kind === 5) { y0 = -0.15; y1 = o.length + 0.15; x0 = -radius - 0.15; x1 = radius + 0.15; }
    if (kind === 4) { const h = o.angle / 2, L = o.length * m, w = h < Math.PI / 2 ? Math.sin(h) * L : L; x0 = -w - 0.1; x1 = w + 0.1; y0 = h < Math.PI / 2 ? -0.1 : Math.cos(Math.min(h, Math.PI)) * L - 0.1; y1 = L; }
    const cs = Math.cos(o.yaw ?? 0), sn = Math.sin(o.yaw ?? 0), g = d.mesh.geometry, pa = g.attributes.position, la = g.attributes.aP, fa = g.attributes.aF; let q = 0;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++, q++) {
      const lx = lerp(x0, x1, i / (GRID - 1)), ly = lerp(y0, y1, j / (GRID - 1)), wx = pos.x + ly * sn + lx * cs, wz = pos.z + ly * cs - lx * sn, dist = Math.hypot(lx, ly);
      let y = pos.y; if (G.physics) { y = G.physics.groundAt(wx, wz, pos.y + 0.8 + dist * 0.55, 0.04).y; if (y !== y) y = pos.y; }
      const drop = Math.abs(y - pos.y); // hide where the ground falls away (platform edge) instead of draping a curtain
      const f = 1 - smoothstep(1.6 + dist * 0.8, 2.4 + dist, drop);
      pa.setXYZ(q, wx, y + 0.05, wz); la.setXY(q, -lx, ly); fa.setX(q, f);
    }
    // skip cells that span a ledge so nothing hangs down platform sides
    const cell = Math.max(x1 - x0, y1 - y0) / (GRID - 1), lim = cell * 1.9 + 0.3, ib = g.index, ia = ib.array; let w = 0;
    for (let i = 0; i < gridIdx.length; i += 3) { const a = gridIdx[i], b = gridIdx[i + 1], c = gridIdx[i + 2], ya = pa.array[a * 3 + 1], yb = pa.array[b * 3 + 1], yc = pa.array[c * 3 + 1]; if (Math.max(ya, yb, yc) - Math.min(ya, yb, yc) < lim) { ia[w++] = a; ia[w++] = b; ia[w++] = c; } }
    ib.needsUpdate = true; g.setDrawRange(0, w);
    pa.needsUpdate = la.needsUpdate = fa.needsUpdate = true;
    return d;
  }
  function telegraph(o) {
    const shape = o.shape || 'circle', kind = shape === 'cone' ? 4 : shape === 'line' ? 5 : 3, dur = Math.max(0.05, o.duration ?? 1);
    const length = o.length ?? (shape === 'line' ? 8 : o.radius ?? 4), radius = shape === 'line' ? (o.width ? o.width / 2 : o.radius ?? 0.9) : o.radius ?? length;
    const d = decal(kind, o.pos, radius, dur, o.color ?? 0xff3318, 1.5, { tele: true, length, angle: o.angle ?? Math.PI / 2, yaw: o.yaw ?? 0 });
    if (!d) return { cancel() {} };
    const gen = d.gen; return { cancel() { if (d.gen === gen && d.active && d.fade < 0) { d.fade = 0.18; d.fade0 = 0.18; } } };
  }

  // ---- shells (nova domes)
  const shells = [], shellGeo = new THREE.SphereGeometry(1, 48, 28);
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(shellGeo, mat(S_VERT, S_FRAG, { uCol: { value: new THREE.Color() }, uT: { value: 0 } }, { side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 9; group.add(m); shells.push({ m, t0: 0, dur: 1, r: 1, active: false }); }
  function shell(p, c, k, radius, dur) { let s = shells[0]; for (const x of shells) { if (!x.active) { s = x; break; } if (x.t0 < s.t0) s = x; } s.active = true; s.t0 = time; s.dur = dur; s.r = radius; s.m.position.copy(p); s.m.material.uniforms.uCol.value.copy(c).multiplyScalar(k); s.m.scale.setScalar(0.01); }

  // ---- pooled lights (always in the scene, intensity only)
  const lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 14, 2); l.castShadow = false; l.position.set(0, -500, 0); scene.add(l); return { l, k: 0, t0: 0, dur: 1, owner: null }; });
  function flash(p, c, k, dur, range = 14) {
    let b = null, bv = 1e9; for (const x of lights) { const v = x.owner ? 1e8 : x.l.intensity; if (v < bv) { bv = v; b = x; } }
    if (bv > k * 2 && bv < 1e8) return; b.owner = null; b.k = k; b.t0 = time; b.dur = dur; b.l.distance = range; b.l.color.copy(c); const m = Math.max(c.r, c.g, c.b, 0.01); b.l.color.multiplyScalar(1 / m); b.l.position.copy(p); b.l.position.y += 0.4; b.l.intensity = k;
  }

  // ---- bursts
  const tmpC = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1), FIRE = new THREE.Color(1, 0.3, 0.05), HOT = new THREE.Color(1, 0.6, 0.22), GOLD = new THREE.Color(1, 0.5, 0.09), STONE = new THREE.Color(0.3, 0.28, 0.25), BLOOD = new THREE.Color(0.32, 0.012, 0.01), ICE = new THREE.Color(0.35, 0.75, 1), GREEN = new THREE.Color(0.25, 1, 0.42), CYAN = new THREE.Color(0.05, 0.75, 1), VIOLET = new THREE.Color(0.55, 0.2, 1);
  const KINDS = {
    hit(p) { glow(p, C, 2.4, 1.15, 0.13, F.flash, 1.5); glow(p, C, 1.0, 1.4, 0.2); glow(p, WHITE, 2.4, 0.42, 0.1, F.star, 1.6); sparks(p, C, 3.2, 20, 9); smoke(p, 0.3, 0.29, 0.28, 0.26, 3, { life: 0.6, size: 0.8 }); },
    crit(p) { glow(p, C, 2.2, 2, 0.18, F.flash, 1.5); glow(p, WHITE, 2.2, 1.7, 0.2, F.star, 1.7); glow(p, C, 1.1, 0.5, 0.32, F.ring, 5.2); glow(p, C, 0.6, 2.4, 0.28); sparks(p, C, 3.8, 46, 14, { size: 1.25 }); sparks(p, WHITE, 3, 12, 18, { life: 0.6, cool: 0 }); flash(p, C, 30, 0.2); },
    blood(p) {
      for (let i = 0, m = cnt(20); i < m; i++) { at(p); vel(rdir(DIR, 0.7, 0.45), rr(1.5, 6.5) * Math.sqrt(S)); col(C, rr(0.6, 1.3)); P.life = rr(0.45, 0.95); P.s0 = rr(0.035, 0.1) * S; P.s1 = P.s0 * 0.8; P.drag = 0.8; P.grav = 14; P.stretch = 0.03; P.frame = F.drop; P.floor = FL; P.w = 0.8; put(ALP); }
      smoke(p, C.r * 0.9, C.g, C.b, 0.42, 4, { size: 0.7, life: 0.45, dir: 1.2, speed: 0.6, grow: 2.2 });
    },
    stone(p) { sparks(p, HOT, 2.6, 9, 8, { life: 0.7 }); debris(p, C, 14, 5.5); smoke(p, C.r * 1.35, C.g * 1.35, C.b * 1.35, 0.5, 6, { dir: 0.6 }); glow(p, HOT, 1.6, 0.6, 0.1, F.flash); },
    ice(p) { glow(p, C, 1.8, 1.4, 0.2, F.flash); debris(p, tmpC.copy(C).lerp(WHITE, 0.45), 18, 6.5, { frame: F.shard, size: 1.25, lit: 0.35 }); sparks(p, C, 2.6, 16, 7, { cool: 0, life: 1.2, grav: 7 }); smoke(p, 0.72, 0.85, 0.95, 0.4, 6, { grav: 0.5, rise: 0.2 }); if (FL > p.y - 1.6) decal(6, _g(p), 1.3 * S, 1.8, C, 0.8); },
    frostbreath(p) { // one puff of a continuous stream; the caller repeats it. DIR points from the mouth to the ground ahead, scale is the reach / 9.5 m
      for (let i = 0, m = cnt(20); i < m; i++) { // cold fog, thin at the mouth and wide at the end
        at(p); vel(DIR, 13 * S * rr(0.8, 1.15)); P.vx += rr(-2.6, 2.6); P.vy += rr(-1, 1); P.vz += rr(-2.6, 2.6); P.drag = 0.5; P.grav = 0; P.floor = FL; P.life = rr(0.6, 0.85); P.s0 = rr(0.25, 0.5); P.s1 = rr(1.7, 2.9); P.frame = F.smoke0 + ((R() * 3) | 0); P.spin = rr(-2, 2); P.fin = 0.05;
        if (i % 3) { P.r = 0.8; P.g = 0.93; P.b = 1; P.a = 0.5; P.w = 0.3; put(ALP); } else { col(C, 0.9); put(ADD); }
      }
      for (let i = 0, m = cnt(14); i < m; i++) { at(p); vel(DIR, 17 * S * rr(0.8, 1.2)); P.vx += rr(-3.4, 3.4); P.vy += rr(-1.4, 1.4); P.vz += rr(-3.4, 3.4); P.life = rr(0.4, 0.65); P.s0 = rr(0.06, 0.15); P.s1 = 0.03; P.stretch = 0.05; P.frame = F.streak; P.floor = FL; col(i % 2 ? WHITE : C, 2.6); put(ADD); }
    },
    fire(p) { flames(p, C, 1.5, 14); sparks(p, C, 3, 12, 4.5, { grav: -1.5, life: 1.7, stretch: 0.03, up: 0.8 }); smoke(p, 0.07, 0.06, 0.055, 0.42, 4, { rise: 1.6, life: 1.4 }); glow(p, C, 1.4, 1.6, 0.35); },
    spark(p) { sparks(p, C, 3.4, 16, 8); glow(p, C, 2, 0.5, 0.12, F.star); },
    dust(p) { dustRing(p, C.r * 1.2, C.g * 1.2, C.b * 1.2, 0.6, 12, 2.2, { rad: 0.12, size: 0.7, life: 0.85 }); },
    levelup(p) {
      flash(p, C, 60, 1.1, 18); decal(2, _g(p), 2.7 * S, 2.6, C, 1.5); decal(0, _g(p), 4.5 * S, 0.9, C, 1.6); p = _q.copy(p); const y = p.y;
      for (let i = 0, m = cnt(110); i < m; i++) { const k = i / m, a = k * TAU * 5 + (i % 2) * Math.PI, q = (1.15 - k * 0.45) * S; at(p); P.x += Math.cos(a) * q; P.z += Math.sin(a) * q; P.y = y + k * 2.6 * S; P.delay = k * 0.75; P.vx = -Math.sin(a) * 1.4; P.vz = Math.cos(a) * 1.4; P.vy = 1.1; P.drag = 1.5; P.grav = -0.5; P.life = rr(0.6, 1.1); P.s0 = rr(0.09, 0.19) * S; P.s1 = 0.02; col(C, rr(2, 3.6)); P.frame = i % 7 ? F.ember : F.star; if (!(i % 7)) P.s0 *= 2.4; P.floor = NOFLOOR; put(ADD); }
      motes(p, C, 3, 60, { rad: 1.4, rise: 3.6, delay: 0.7, h: 0.5, life: 1.2 }); p.y += 1.1 * S; glow(p, C, 0.9, 3.2, 0.9); glow(p, WHITE, 1.8, 2.4, 0.45, F.star, 1.8);
      for (let i = 0; i < 9; i++) { at(p); P.x += rr(-0.6, 0.6) * S; P.z += rr(-0.6, 0.6) * S; P.vy = rr(1.5, 3.5); P.life = rr(0.6, 1.1); P.s0 = 0.16 * S; P.s1 = 0.03; P.stretch = 0.85; P.frame = F.streak; P.floor = NOFLOOR; col(C, 1.4); P.delay = rr(0, 0.4); P.fin = 0.2; put(ADD); }
    },
    heal(p) { decal(2, _g(p), 1.6 * S, 1.5, C, 1.1); motes(p, C, 2.8, 46, { rad: 0.8, ring: true, swirl: 1.6, rise: 2.2, delay: 0.5, h: 0.6 }); p = _q.copy(p); p.y += 1; glow(p, C, 0.7, 2.2, 0.6); },
    nova(p) {
      const rad = 5 * S, s = S; decal(0, _g(p), rad * 1.12, 0.75, C, 1.5); decal(0, _g(p), rad * 0.8, 0.9, C, 0.8, { delay: 0.1 }); decal(1, _g(p), rad * 0.42, 1.6, C, 0.9); _q.copy(p); _q.y += 0.6; shell(_q, C, 1.7, rad, 0.55); flash(_q, C, 110, 0.55, 20); S = Math.sqrt(s);
      glow(_q, WHITE, 2.4, 2.2, 0.16, F.flash, 1.8); glow(_q, C, 1.4, 3.4, 0.35);
      for (let i = 0, m = cnt(90); i < m; i++) { const a = ((i + R()) / m) * TAU, v = rad * rr(2.2, 4.4); at(_q); P.y -= rr(0, 0.4); P.vx = Math.cos(a) * v; P.vz = Math.sin(a) * v; P.vy = rr(-0.3, 2.4); P.drag = 3.4; P.grav = 2; P.life = rr(0.35, 0.8); P.s0 = rr(0.06, 0.13); P.s1 = 0.02; P.stretch = 0.055; P.frame = F.streak; col(C, rr(2, 3.8)); P.floor = FL; put(ADD); }
      motes(p, C, 2.6, 36, { rad: rad * 0.55 / S, rise: 1.8, delay: 0.25, h: 0.4, out: 1.5 }); dustRing(p, 0.42, 0.42, 0.44, 0.24, 14, rad * 1.9 / Math.sqrt(S), { size: 0.8 }); S = s;
    },
    death(p) { glow(p, C, 1.2, 2, 0.4); motes(p, C, 2.4, 44, { rad: 0.55, h: 1.1, rise: 1.6, life: 1.5, turb: 0.35, delay: 0.4 }); sparks(p, C, 2.4, 14, 5, { cool: 0.4 }); smoke(p, 0.09, 0.085, 0.1, 0.5, 9, { rad: 0.4, h: 0.9, rise: 0.9, life: 1.5 }); },
    parry(p) { glow(p, C, 2.6, 2.4, 0.18, F.star, 1.5); glow(p, WHITE, 2, 0.9, 0.1, F.flash, 1.8); glow(p, C, 1.2, 0.4, 0.3, F.ring, 6); sparks(p, C, 4, 38, 13, { size: 1.1, life: 1.1 }); flash(p, C, 40, 0.22); },
    slam(p) {
      const g = _g(p), r = 3.2 * S; decal(0, g, r * 1.25, 0.7, C, 1.1); decal(1, g, r * 0.85, 3.2, C, 1); dustRing(p, 0.36, 0.33, 0.29, 0.55, 26, 8, { rad: 0.6, size: 1.35, life: 1.25 }); smoke(p, 0.34, 0.31, 0.28, 0.5, 10, { rad: 0.9, size: 1.6, rise: 2.2, life: 1.2 });
      debris(p, STONE, 34, 9, { size: 1.5, up: 1.1, life: 1.2 }); sparks(p, C, 2.8, 26, 11, { up: 0.6 }); _q.copy(p); _q.y += 0.3; glow(_q, C, 1.5, 2.6, 0.16, F.flash); flash(_q, C, 50, 0.3);
    },
    pickup(p) { glow(p, C, 1.8, 1, 0.25, F.star, 1.6); glow(p, C, 1.6, 0.3, 0.35, F.ring, 4.5); motes(p, C, 3, 22, { rad: 0.25, rise: 2, out: 0.9, swirl: 1.2, life: 0.8, stars: 0.3 }); },
    explosion(p) {
      flash(p, HOT, 160, 0.5, 20); glow(p, HOT, 2.2, 3.2, 0.14, F.flash, 1.6); glow(p, C, 0.8, 4.2, 0.35); flames(p, C, 1.5, 30, { size: 1.8, speed: 5.5, rad: 0.4, rise: 2.4, life: 1.15, grow: 1.9 }); flames(p, HOT, 1.4, 10, { size: 1.4, speed: 2, rad: 0.25, life: 0.7 });
      sparks(p, C, 3.8, 50, 13, { life: 1.6, size: 1.3, up: 0.4 }); smoke(p, 0.055, 0.05, 0.048, 0.72, 15, { size: 1.9, speed: 3, rise: 2.4, life: 1.8, rad: 0.6 }); debris(p, STONE, 14, 10, { up: 0.9 });
      if (FL > p.y - 2) { decal(0, _g(p), 3.6 * S, 0.5, C, 1.6); decal(1, _g(p), 1.9 * S, 3, C, 1.1); dustRing(p, 0.3, 0.27, 0.24, 0.36, 12, 7, { size: 1.1 }); }
    },
    magic(p) { glow(p, C, 1.6, 1.5, 0.28); glow(p, C, 1.6, 0.4, 0.3, F.ring, 4.4); motes(p, C, 3, 30, { rad: 0.3, out: 1.8, swirl: 2, rise: 0.9, turb: 0.3, stars: 0.25 }); sparks(p, C, 2.8, 12, 6, { cool: 0, grav: 2 }); },
  };
  const DEF = { hit: new THREE.Color(1, 0.6, 0.26), crit: GOLD, blood: BLOOD, stone: STONE, ice: ICE, frostbreath: ICE, fire: FIRE, spark: HOT, dust: new THREE.Color(0.36, 0.33, 0.28), levelup: GOLD, heal: GREEN, nova: CYAN, death: VIOLET, parry: new THREE.Color(1, 0.75, 0.38), slam: FIRE, pickup: GOLD, explosion: FIRE, magic: VIOLET };
  const _q = new THREE.Vector3(), _gp = new THREE.Vector3(), _bp = new THREE.Vector3();
  const _g = (p) => _gp.set(p.x, FL > NOFLOOR + 1 ? FL : p.y, p.z);
  const GROUNDED = { levelup: 1, heal: 1, nova: 1, slam: 1 }; // callers may pass chest height: these start at the feet
  function burst(kind, pos, o = {}) {
    const fn = KINDS[kind] || KINDS.spark; if (!pos || !(pos.x === pos.x && pos.y === pos.y && pos.z === pos.z)) return;
    if (G.camera && G.camera.position.distanceToSquared(pos) > 120 * 120) return;
    _bp.copy(pos); S = clamp(o.scale ?? 1, 0.05, 6); C.copy(DEF[kind] || HOT); if (o.color != null) C.set(o.color); DIR = o.dir ? dirV.copy(o.dir).normalize() : null; if (DIR && !(DIR.x === DIR.x)) DIR = null;
    // opts.count is a target particle count; recipes average ~20
    N = quality() * (o.count != null ? clamp(o.count / 20, 0.05, 4) : 1); FL = floorAt(_bp); if (GROUNDED[kind] && FL > _bp.y - 2) _bp.y = FL; fn(_bp); S = 1; N = 1; DIR = null;
  }

  // ---- weapon ribbons
  const trails = new Set(), CAPN = 40, SUB = 5, MAXP = CAPN * (SUB + 2) + 4;
  const ribIdx = new Uint16Array((MAXP - 1) * 6); for (let i = 0; i < MAXP - 1; i++) { const a = i * 2; ribIdx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
  const ribIndex = new THREE.BufferAttribute(ribIdx, 1);
  const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const _b = new THREE.Vector3(), _t = new THREE.Vector3();
  function trail(base, tip, o = {}) {
    const geo = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(MAXP * 6), 3), uv = new THREE.BufferAttribute(new Float32Array(MAXP * 6), 3); pos.setUsage(THREE.DynamicDrawUsage); uv.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pos); geo.setAttribute('aUV', uv); geo.setIndex(ribIndex); geo.setDrawRange(0, 0);
    const uCol = { value: new THREE.Color() }, m = new THREE.Mesh(geo, mat(T_VERT, T_FRAG, { uCol }, { side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 11; m.visible = false; group.add(m);
    // samples newest-first: b xyz, t xyz, time, brk (1 = not connected to the older one)
    const ss = Array.from({ length: CAPN }, () => new Float32Array(8)); let n = 0, on = false, brk = false; const life = o.life ?? 0.22, width = clamp(o.width ?? 1, 0.05, 3); let sparkT = 0;
    const T = {
      start() { if (!on) { on = true; brk = true; } }, stop() { on = false; }, get active() { return on; },
      setColor(c) { uCol.value.set(c); const k = Math.max(uCol.value.r, uCol.value.g, uCol.value.b, 0.01); uCol.value.multiplyScalar(2.1 / k); },
      dispose() { trails.delete(T); m.removeFromParent(); geo.dispose(); m.material.dispose(); }, clear() { n = 0; on = false; m.visible = false; },
      update(dt) {
        while (n && time - ss[n - 1][6] >= life) n--;
        if (on && dt > 0) {
          base.getWorldPosition(_b); tip.getWorldPosition(_t); if (width !== 1) _b.lerpVectors(_t, _b, width);
          if (n && _t.distanceToSquared(_v.set(ss[0][3], ss[0][4], ss[0][5])) > 25) { n = 0; brk = true; }
          const s = ss[CAPN - 1]; for (let i = CAPN - 1; i > 0; i--) ss[i] = ss[i - 1]; ss[0] = s;
          s[0] = _b.x; s[1] = _b.y; s[2] = _b.z; s[3] = _t.x; s[4] = _t.y; s[5] = _t.z; s[6] = time; s[7] = brk ? 1 : 0; brk = false; n = Math.min(n + 1, CAPN);
          if ((sparkT += dt) > 0.02 && n > 1 && ss[1][6] > time - 0.1) { sparkT = 0; at(_t); P.vx = rr(-0.5, 0.5) + (s[3] - ss[1][3]) * 6; P.vy = rr(-0.2, 0.8) + (s[4] - ss[1][4]) * 6; P.vz = rr(-0.5, 0.5) + (s[5] - ss[1][5]) * 6; P.life = rr(0.25, 0.55); P.s0 = rr(0.04, 0.09); P.s1 = 0.01; P.drag = 3; P.grav = 1; P.frame = F.ember; P.floor = NOFLOOR; col(uCol.value, 1.3); put(ADD); }
        }
        if (n < 2) { m.visible = false; return; }
        let q = 0; const pa = pos.array, ua = uv.array;
        const add = (i0, i1, i2, i3, t, al) => {
          const a = ss[i0], b = ss[i1], c = ss[i2], d = ss[i3], o6 = q * 6; for (let k = 0; k < 6; k++) pa[o6 + k] = cat(a[k], b[k], c[k], d[k], t);
          const age = clamp((time - lerp(b[6], c[6], t)) / life); ua[o6] = ua[o6 + 3] = age; ua[o6 + 1] = 0; ua[o6 + 4] = 1; ua[o6 + 2] = ua[o6 + 5] = al; q++;
        };
        for (let i = 0; i < n - 1; i++) {
          if (ss[i][7]) { add(i, i, i, i, 0, 1); add(i, i, i, i, 0, 0); add(i + 1, i + 1, i + 1, i + 1, 0, 0); continue; }
          const p = i > 0 && !ss[i - 1][7] ? i - 1 : i, nx = i + 2 < n && !ss[i + 1][7] ? i + 2 : i + 1; for (let k = 0; k < SUB; k++) add(p, i, i + 1, nx, k / SUB, 1);
        }
        add(n - 1, n - 1, n - 1, n - 1, 0, 1); pos.needsUpdate = uv.needsUpdate = true; geo.setDrawRange(0, (q - 1) * 6); m.visible = true;
      },
    };
    T.setColor(o.color ?? 0x39e6ff); trails.add(T); return T;
  }

  // ---- projectiles
  const paint = (g, c, e = 0) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const v = 1 + rr(-e, e); a[i * 3] = c.r * v; a[i * 3 + 1] = c.g * v; a[i * 3 + 2] = c.b * v; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
  const cc = (h) => new THREE.Color(h);
  function displaced(seed, amt) { // faceted-but-irregular rock with smooth normals
    const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position; const planes = []; const r = rng(seed); for (let i = 0; i < 11; i++) planes.push(new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(1 / (0.72 + r() * 0.2)));
    for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); let k = 1; for (const q of planes) { const d = _v.dot(q); if (d > 1) k = Math.min(k, 1 / d); } k *= 1 + amt * noise3(_v.x * 3 + seed, _v.y * 3, _v.z * 3) + amt * 0.5 * noise3(_v.x * 8, _v.y * 8 + seed, _v.z * 8); _v.multiplyScalar(k); p.setXYZ(i, _v.x, _v.y, _v.z); }
    // icosahedron is non-indexed: derive smooth normals by averaging faces sharing a position
    const map = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), key = (v) => `${Math.round(v.x * 1e3)},${Math.round(v.y * 1e3)},${Math.round(v.z * 1e3)}`;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); if (!pass) { const n = b.clone().sub(a).cross(c.clone().sub(a)); for (const v of [a, b, c]) { const k = key(v); if (!map.has(k)) map.set(k, new THREE.Vector3()); map.get(k).add(n); } } else [a, b, c].forEach((v, j) => { const n = map.get(key(v)).clone().normalize(); g.attributes.normal.setXYZ(i + j, n.x, n.y, n.z); }); }
    return g;
  }
  function crystal(len, rad, off = [0, 0, 0], tilt = [0, 0]) { // hexagonal double-terminated prism along +Z, flat facets
    const g = new THREE.LatheGeometry([[0.0001, -0.5], [0.55, -0.32], [0.8, 0.02], [0.72, 0.2], [0.0001, 0.5]].map((p) => new THREE.Vector2(p[0] * rad, p[1] * len)), 6).toNonIndexed(); g.rotateX(Math.PI / 2); g.rotateX(tilt[0]); g.rotateY(tilt[1]); g.translate(...off); g.computeVertexNormals(); return g;
  }
  let arrowG, dawnG, iceG, webG, rockG, crescentG; const protoMats = {};
  function build(kind, color) {
    const root = new THREE.Group(), spin = new THREE.Group(); root.add(spin); const add = (g, m, sh) => { const x = new THREE.Mesh(g, m); x.castShadow = !!sh; x.renderOrder = m.transparent ? 11 : 0; spin.add(x); return x; };
    if (kind === 'arrow') {
      if (!arrowG) {
        const parts = [paint(new THREE.CylinderGeometry(0.011, 0.011, 0.78, 8).rotateX(Math.PI / 2), cc(0x7a5a38), 0.12), paint(new THREE.LatheGeometry([[0.0001, 0.17], [0.012, 0.12], [0.032, 0.03], [0.026, 0.01], [0.013, 0], [0.013, -0.06]].reverse().map((q) => new THREE.Vector2(...q)), 4).rotateX(Math.PI / 2).scale(1, 0.4, 1).translate(0, 0, 0.4), cc(0x9aa0a8)), paint(new THREE.CylinderGeometry(0.0135, 0.0135, 0.07, 8).rotateX(Math.PI / 2).translate(0, 0, -0.18), cc(0x501512))];
        for (let i = 0; i < 3; i++) { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.045, -0.05); s.quadraticCurveTo(0.052, -0.13, 0.045, -0.2); s.lineTo(0, -0.17); const f = new THREE.ShapeGeometry(s).rotateX(Math.PI / 2).translate(0.009, 0, -0.2); f.rotateZ((i * TAU) / 3); parts.push(paint(f, cc(i ? 0x8a8478 : 0x9c2a1a), 0.15)); }
        arrowG = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
      }
      add(arrowG, (protoMats.arrow ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide })), true);
    } else if (kind === 'dawnarrow') { // the hero's great arrow: a lance of light with swept wings
      dawnG ??= mergeGeometries([new THREE.ConeGeometry(0.075, 0.62, 6).rotateX(Math.PI / 2).translate(0, 0, 0.95), new THREE.CylinderGeometry(0.028, 0.012, 2.1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.35), ...[0, 1, 2, 3].flatMap((i) => [new THREE.ConeGeometry(0.07, 0.6, 3).scale(1, 1, 0.25).rotateX(-2.45).translate(0, 0.17, 0.42).rotateZ(i * Math.PI / 2), new THREE.ConeGeometry(0.06, 0.5, 3).scale(1, 1, 0.25).rotateX(-2.3).translate(0, 0.15, -1.1).rotateZ(i * Math.PI / 2 + 0.785)])]);
      const m = add(dawnG, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.6 / Math.max(color.r, color.g, color.b, 0.01)).lerp(new THREE.Color(2.4, 2.4, 2.4), 0.3) })); m.userData.own = true;
    } else if (kind === 'planet') { const m = makePlanet(planetN++); m.visible = true; m.scale.setScalar(0.3); m.children.forEach((c) => { c.userData.own = true; }); spin.add(m);
    } else if (kind === 'web') { // a wad of silk with loose strands
      webG ??= mergeGeometries([new THREE.IcosahedronGeometry(0.17, 2), ...[0, 1, 2, 3, 4, 5].map((i) => new THREE.TorusGeometry(0.2 + (i % 3) * 0.035, 0.013, 4, 22).toNonIndexed().rotateX(i * 1.1).rotateY(i * 2.3)), ...[0, 1, 2, 3, 4].map((i) => new THREE.CylinderGeometry(0.012, 0.004, 0.55, 4).toNonIndexed().rotateX(Math.PI / 2 + Math.sin(i * 2) * 0.25).rotateY(Math.cos(i * 2.6) * 0.3).translate(Math.sin(i * 1.3) * 0.09, Math.cos(i * 1.3) * 0.09, -0.38))]);
      add(webG, (protoMats.web ??= new THREE.MeshStandardMaterial({ color: 0xf2f8fa, roughness: 0.55, emissive: 0x8fa4ac, emissiveIntensity: 0.55 })), true);
    } else if (kind === 'iceshard') {
      iceG ??= mergeGeometries([crystal(0.95, 0.13), crystal(0.5, 0.075, [0.09, 0.03, -0.18], [0.05, 0.22]), crystal(0.42, 0.065, [-0.08, 0.05, -0.2], [-0.12, -0.26]), crystal(0.36, 0.055, [0.01, -0.09, -0.22], [0.3, 0])]);
      add(iceG, (protoMats.ice ??= new THREE.MeshStandardMaterial({ color: 0xd8f2ff, roughness: 0.08, metalness: 0.1, emissive: 0x7fd4ff, emissiveIntensity: 1.9, transparent: true, opacity: 0.95 })), true);
    } else if (kind === 'rock') {
      rockG ??= displaced(4, 0.1).scale(0.42, 0.36, 0.4);
      let m = protoMats.rock; if (!m) { try { m = G.tex?.material?.('rock', { color: 0xb8aca0 }); } catch { m = null; } m ||= new THREE.MeshStandardMaterial({ color: 0x6d655c, roughness: 0.92 }); protoMats.rock = m; }
      add(rockG, m, true);
    } else if (kind === 'fireball') {
      protoMats.fbG ??= new THREE.IcosahedronGeometry(0.24, 4); const uCol = { value: color.clone().multiplyScalar(3) };
      const m = add(protoMats.fbG, new THREE.ShaderMaterial({ vertexShader: FB_VERT, fragmentShader: FB_FRAG, uniforms: { ...fogU(), uTime, uCol }, fog: true })); m.userData.own = true;
    } else { // lumenwave: swept crescent, convex side forward
      if (!crescentG) { const U = 40, V = 8, p = [], uv = [], ix = []; for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) { const u = i / U, v = j / V, a = (u - 0.5) * 2.5, w = 0.95 * Math.pow(Math.cos((u - 0.5) * Math.PI), 0.8), r = 1.25 - (1 - v) * w; p.push(Math.sin(a) * r, 0.05 * Math.cos(a * 2) * (1 - v) + 0.0, Math.cos(a) * r - 0.95 - (1 - v) * w * 0.35); uv.push(u, v); if (i < U && j < V) { const q = i * (V + 1) + j; ix.push(q, q + 1, q + V + 1, q + 1, q + V + 2, q + V + 1); } } crescentG = new THREE.BufferGeometry(); crescentG.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); crescentG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); crescentG.setIndex(ix); }
      const uCol = { value: color.clone().multiplyScalar(2.1 / Math.max(color.r, color.g, color.b, 0.01)) }, m = mat(W_VERT, W_FRAG, { uCol }, { side: THREE.DoubleSide });
      const a = add(crescentG, m); a.userData.own = true; a.rotation.z = 0.12; const b = add(crescentG, m); b.rotation.z = -0.5; b.scale.setScalar(0.72); b.position.z = -0.12; const d = add(crescentG, m); d.rotation.z = 0.75; d.scale.setScalar(0.6); d.position.z = -0.2;
    }
    return { root, spin };
  }
  const projs = new Set(), PCOL = { arrow: new THREE.Color(0.7, 0.7, 0.65), iceshard: ICE, fireball: FIRE, lumenwave: CYAN, dawnarrow: CYAN, rock: STONE, planet: new THREE.Color(0.64, 0.36, 1), web: new THREE.Color(0.8, 0.88, 0.92) };
  let planetN = 0;
  function projectile(kind, o = {}) {
    if (!PCOL[kind]) kind = 'fireball'; const color = PCOL[kind].clone(); if (o.color != null) color.set(o.color);
    const { root, spin } = build(kind, color); root.scale.setScalar(o.scale ?? 1); group.add(root); const last = new THREE.Vector3(), here = new THREE.Vector3(), sc = o.scale ?? 1; let has = false, acc = 0, light = null, dead = false, age = 0; root.visible = false;
    if (kind !== 'arrow' && kind !== 'rock' && kind !== 'web') { light = lights.find((l) => !l.owner && l.l.intensity < 5) || null; }
    const P1 = {
      object: root, kind,
      setPosition(v) { _v.subVectors(v, root.position); if (has && _v.lengthSq() > 1e-8) { _t.copy(v).add(_v); root.position.copy(v); root.lookAt(_t); } else root.position.copy(v); if (!has) { has = true; last.copy(v); root.visible = true; } },
      dispose() { if (dead) return; dead = true; projs.delete(P1); root.removeFromParent(); spin.traverse((x) => { if (x.userData.own) x.material.dispose(); }); if (light && light.owner === P1) { light.owner = null; light.k = 0; light.l.intensity = 0; } },
      update(dt) {
        if (dead) return; age += dt; root.getWorldPosition(here); if (!has) { if (here.lengthSq() > 0) { has = true; last.copy(here); root.visible = true; } return; }
        if (light) { if (!light.owner) light.owner = P1; if (light.owner === P1) { light.l.color.copy(color); light.l.color.multiplyScalar(1 / Math.max(color.r, color.g, color.b, 0.01)); light.l.distance = 12; light.l.position.copy(here); light.l.intensity = 26 * sc * (0.9 + 0.1 * Math.sin(time * 31)); } }
        if (kind === 'rock') { spin.rotation.x += dt * 5; spin.rotation.y += dt * 2.3; } else if (kind === 'planet') { spin.rotation.y += dt * 3; spin.children[0].userData.set(age); } else if (kind === 'iceshard' || kind === 'web') spin.rotation.z += dt * 6; else if (kind === 'arrow' || kind === 'dawnarrow') spin.rotation.z += dt * 9;
        const L = here.distanceTo(last); if (L > 15) { last.copy(here); return; } const step = { arrow: 0.12, iceshard: 0.09, fireball: 0.085, lumenwave: 0.055, dawnarrow: 0.07, rock: 0.13, planet: 0.08, web: 0.12 }[kind] / quality(); acc += L; let n = Math.min(30, Math.floor(acc / step)); acc -= n * step; if (acc > step) acc = 0;
        const sp = dt > 0 ? L / dt : 0, dx = L ? (here.x - last.x) / L : 0, dy = L ? (here.y - last.y) / L : 0, dz = L ? (here.z - last.z) / L : 0;
        for (let i = 0; i < n; i++) {
          _q.lerpVectors(last, here, (i + R()) / n); at(_q); P.floor = NOFLOOR; const j = 0.35;
          if (kind === 'fireball') {
            P.x += rr(-0.09, 0.09) * sc; P.y += rr(-0.09, 0.09) * sc; P.z += rr(-0.09, 0.09) * sc; P.vx = dx * sp * 0.18 + rr(-j, j); P.vy = dy * sp * 0.18 + rr(-0.1, 0.7); P.vz = dz * sp * 0.18 + rr(-j, j); P.drag = 2; P.grav = -1.2; P.life = rr(0.22, 0.5); P.s0 = rr(0.42, 0.62) * sc; P.s1 = P.s0 * 0.45; P.frame = F.smoke0 + ((R() * 3) | 0); P.spin = rr(-3, 3); P.w = 1; col(color, rr(1.3, 2.4)); put(ADD);
            if (i % 3 === 0) { P.frame = F.streak; P.stretch = 0.05; P.s0 = 0.05 * sc; P.s1 = 0.01; P.life = rr(0.4, 0.9); P.vx += rr(-1.4, 1.4); P.vy += rr(-1, 1.6); P.vz += rr(-1.4, 1.4); col(color, 3.5); put(ADD); }
            if (i % 4 === 0) { P.stretch = 0; P.frame = F.smoke0 + ((R() * 3) | 0); P.r = 0.07; P.g = 0.06; P.b = 0.055; P.a = 0.32; P.life = rr(0.6, 1); P.s0 = 0.3 * sc; P.s1 = 0.85 * sc; P.fin = 0.25; P.w = 1; put(ALP); }
          } else if (kind === 'iceshard') {
            P.x += rr(-0.07, 0.07); P.y += rr(-0.07, 0.07); P.z += rr(-0.07, 0.07); P.vx = rr(-j, j); P.vy = rr(-j, j); P.vz = rr(-j, j); P.life = rr(0.35, 0.8); P.s0 = rr(0.08, 0.2) * sc; P.s1 = 0.01; P.frame = i % 4 ? F.ember : F.star; P.grav = 1.5; col(color, rr(1.4, 3)); put(ADD);
            if (i % 2 === 0) { P.r = 0.72; P.g = 0.86; P.b = 1; P.a = 0.34; P.life = rr(0.35, 0.7); P.s0 = 0.3 * sc; P.s1 = 0.75 * sc; P.frame = F.smoke0 + ((R() * 3) | 0); P.w = 0.8; put(ALP); }
          } else if (kind === 'lumenwave') {
            const s = rr(-1, 1) * 1.15 * sc; P.x += dz * s; P.z -= dx * s; P.y += rr(-0.12, 0.12) * sc + s * 0.1; const back = Math.abs(s) * 0.45; P.x -= dx * back; P.z -= dz * back; P.vx = dx * sp * 0.22 + rr(-j, j); P.vy = rr(-0.3, 0.6); P.vz = dz * sp * 0.22 + rr(-j, j); P.drag = 2.4; P.life = rr(0.25, 0.6); P.frame = i % 6 ? F.streak : F.star; P.stretch = i % 6 ? 0.07 : 0; P.s0 = (i % 6 ? rr(0.05, 0.1) : 0.3) * sc; P.s1 = 0.02; col(color, rr(1.8, 3.4)); put(ADD);
          } else if (kind === 'planet') { P.x += rr(-0.2, 0.2) * sc; P.y += rr(-0.2, 0.2) * sc; P.z += rr(-0.2, 0.2) * sc; P.vx = rr(-j, j); P.vy = rr(-0.2, 0.3); P.vz = rr(-j, j); P.life = rr(0.4, 0.9); P.s0 = rr(0.12, 0.3) * sc; P.s1 = 0.01; P.frame = i % 4 ? F.ember : F.star; col(color, rr(1.4, 3)); put(ADD);
          } else if (kind === 'dawnarrow') { const a = age * 26 + i * 0.5, q = 0.16 * sc; P.x += Math.cos(a) * q * dz; P.y += Math.sin(a) * q; P.z -= Math.cos(a) * q * dx; P.vx = rr(-j, j); P.vy = rr(-0.2, 0.4); P.vz = rr(-j, j); P.life = rr(0.35, 0.75); P.s0 = rr(0.12, 0.24) * sc; P.s1 = 0.01; P.frame = i % 5 ? F.ember : F.star; col(color, rr(1.8, 3.4)); put(ADD);
          } else if (kind === 'rock') { P.x += rr(-0.2, 0.2) * sc; P.z += rr(-0.2, 0.2) * sc; P.r = 0.34; P.g = 0.31; P.b = 0.27; P.a = 0.2; P.life = rr(0.4, 0.8); P.s0 = 0.4 * sc; P.s1 = 1.1 * sc; P.frame = F.smoke0 + ((R() * 3) | 0); P.w = 1; P.fin = 0.1; put(ALP); }
          else if (kind === 'web') { P.x += rr(-0.08, 0.08) * sc; P.y += rr(-0.08, 0.08) * sc; P.vx = dx * sp * 0.1; P.vy = dy * sp * 0.1; P.vz = dz * sp * 0.1; P.r = 0.85; P.g = 0.9; P.b = 0.93; P.a = 0.5; P.life = rr(0.25, 0.55); P.s0 = 0.045 * sc; P.s1 = 0.02; P.frame = F.streak; P.stretch = 0.16; P.w = 1; P.grav = 2; put(ALP); }
          else { P.r = 0.8; P.g = 0.82; P.b = 0.85; P.a = 0.07; P.life = 0.22; P.s0 = 0.1; P.s1 = 0.18; P.frame = F.glow; P.w = 1; put(ALP); }
        }
        if (kind === 'fireball') { at(here); P.floor = NOFLOOR; P.life = Math.max(dt * 1.6, 0.03); P.s0 = P.s1 = 1.5 * sc; P.frame = F.glow; col(color, 1.1); put(ADD); }
        last.copy(here);
      },
    };
    if (o.pos) P1.setPosition(o.pos); projs.add(P1); return P1;
  }

  // ---- damage numbers
  const NCAP = 192, NST = 16, glyph = buildGlyphs(), nData = new Float32Array(NCAP * NST); for (let i = 0; i < NCAP; i++) { nData[i * NST + 3] = -100; nData[i * NST + 7] = 0.01; }
  const nBuf = new THREE.InstancedInterleavedBuffer(nData, NST, 1); nBuf.setUsage(THREE.DynamicDrawUsage); let nHead = 0, nDirty = 0, nFrom = 0, nUntil = 0, nSide = 1;
  const nGeo = new THREE.InstancedBufferGeometry(); nGeo.setAttribute('position', quadPos); nGeo.setIndex([0, 1, 2, 0, 2, 3]); for (let i = 0; i < 4; i++) nGeo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(nBuf, 4, i * 4)); nGeo.instanceCount = NCAP;
  const nMesh = new THREE.Mesh(nGeo, new THREE.ShaderMaterial({ vertexShader: N_VERT, fragmentShader: N_FRAG, uniforms: { uTime, uMap: { value: glyph.tex } }, ...blend, depthTest: false })); nMesh.frustumCulled = false; nMesh.renderOrder = 30; group.add(nMesh);
  function damageNumber(pos, amount, o = {}) {
    if (!pos || !(pos.x === pos.x)) return; const kind = o.kind || 'enemy', crit = !!o.crit; let txt;
    if (typeof amount === 'number') { if (!(amount === amount)) return; txt = String(Math.max(kind === 'heal' ? 1 : 0, Math.round(Math.abs(amount)))); if (kind === 'heal') txt = '+' + txt; if (kind === 'player') txt = '-' + txt; } else txt = String(amount).toUpperCase();
    if (crit) txt += '!'; txt = txt.slice(0, 14);
    const c = o.color != null ? C2.set(o.color) : kind === 'heal' ? C2.setRGB(0.22, 1, 0.38) : kind === 'player' ? C2.setRGB(1, 0.1, 0.07) : crit ? C2.setRGB(1.5, 0.62, 0.08) : C2.setRGB(1, 0.96, 0.88);
    const size = (crit ? 0.86 : 0.56) * (typeof amount === 'string' ? 0.8 : 1), life = crit ? 1.25 : 0.95; let w = 0; for (const ch of txt) w += glyph.adv[ch] ?? 0.3; nSide = -nSide; const drift = nSide * rr(0.15, 0.55), jx = rr(-0.25, 0.25), jy = rr(-0.05, 0.25), jz = rr(-0.25, 0.25); let x = -w / 2;
    for (const ch of txt) { const a = glyph.adv[ch] ?? 0.3, gi = GLYPHS.indexOf(ch); if (gi >= 0) { nData.set([pos.x + jx, pos.y + jy, pos.z + jz, time, x + a / 2, size, gi, life, c.r, c.g, c.b, crit ? 1 : 0, drift, 0, 0, 0], nHead * NST); nHead = (nHead + 1) % NCAP; nDirty++; } x += a; }
    nUntil = Math.max(nUntil, time + life);
  }

  // ---- ambient volume (wraps around the camera entirely in the vertex shader)
  const AMB = { fireflies: { n: 950, box: [44, 13, 44], vel: [0.12, 0.05, 0.08], p: [1.1, 0.5], mode: 0, solid: 0 }, snow: { n: 5200, box: [34, 22, 34], vel: [-1.7, -2.1, 0.7], p: [0.45, 0.2], mode: 1, solid: 1 }, embers: { n: 1500, box: [38, 20, 38], vel: [0.55, 0.95, 0.25], p: [0.6, 0.4], mode: 2, solid: 0 }, sand: { n: 2600, box: [40, 14, 40], vel: [3.4, -0.12, 1.5], p: [0.7, 0.5], mode: 3, solid: 1 }, spores: { n: 1300, box: [44, 20, 44], vel: [0.12, 0.1, 0.08], p: [0.8, 0.6], mode: 0, solid: 0 }, stardust: { n: 1700, box: [44, 24, 44], vel: [0.1, 0.22, 0.06], p: [0.9, 0.7], mode: 4, solid: 0 } };
  let aMesh = null, ambKind = null;
  {
    const M = 5200, r = rng(77), a = new Float32Array(M * 4), b = new Float32Array(M * 4); for (let i = 0; i < M * 4; i++) { a[i] = r(); b[i] = r(); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quadPos); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4));
    aMesh = new THREE.Mesh(g, mat(A_VERT, A_FRAG, { uMap, uLight, uPx: { value: 600 }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(1, 1, 1) }, uVel: { value: new THREE.Vector3() }, uP: { value: new THREE.Vector4() }, uMode: { value: 0 }, uSolid: { value: 0 } }));
    aMesh.frustumCulled = false; aMesh.renderOrder = 12; aMesh.visible = false; group.add(aMesh);
  }
  function ambient(kind) { ambKind = AMB[kind] ? kind : null; aMesh.visible = !!ambKind; if (!ambKind) return; const A = AMB[kind], u = aMesh.material.uniforms; u.uBox.value.set(...A.box); u.uVel.value.set(...A.vel); u.uP.value.set(...A.p, 0, 0); u.uMode.value = A.mode; u.uSolid.value = A.solid; }

  // ---- shake
  const shakes = [], shakeOffset = new THREE.Vector3();
  function shake(amount, duration = 0.3) { if (!(amount > 0) || !(duration > 0)) return; if (shakes.length > 7) shakes.shift(); shakes.push({ a: Math.min(amount, 1.2), t: 0, d: duration, s: R() * 100 }); }
  function updShake(dt) {
    let x = 0, y = 0, z = 0; for (let i = shakes.length - 1; i >= 0; i--) { const s = shakes[i]; s.t += dt; if (s.t >= s.d) { shakes.splice(i, 1); continue; } const k = 1 - s.t / s.d, e = s.a * 0.42 * k * k, f = s.t * 17 + s.s; x += e * noise2(f, 1.3); y += e * noise2(f, 7.7); z += e * noise2(f, 13.1); }
    if (G.settings && G.settings.shake === false) x = y = z = 0; shakeOffset.set(clamp(x, -0.5, 0.5), clamp(y, -0.5, 0.5), clamp(z, -0.5, 0.5));
  }

  // ---- checkpoint beacons
  const beacons = new Set(); let beamG = null;
  function beacon(pos, color = 0x4fdcff) {
    beamG ??= mergeGeometries([new THREE.CylinderGeometry(0.42, 0.62, 1, 28, 1, true).translate(0, 0.5, 0), new THREE.CylinderGeometry(0.16, 0.2, 1, 16, 1, true).translate(0, 0.5, 0)]);
    const c = new THREE.Color(color), uCol = { value: c.clone().multiplyScalar(1.7) }, uK = { value: 0.18 }, m = new THREE.Mesh(beamG, mat(B_VERT, B_FRAG, { uCol, uK }, { side: THREE.DoubleSide })); m.position.copy(pos); m.scale.set(1, 3, 1); m.renderOrder = 7; group.add(m);
    let on = false, acc = 0, dead = false, h = 3; const p0 = pos.clone(); const rune = decal(2, p0, 1.7, 1, c, 1.2, { loop: true }), gen = rune ? rune.gen : 0; let ra = 0.25;
    const B = {
      setActive(b) { b = !!b; if (b && !on) { burst('pickup', _t.copy(p0).setY(p0.y + 1.2), { color: c, scale: 1.8 }); FL = p0.y; decal(0, p0, 4, 0.9, c, 1.5); flash(p0, c, 40, 0.8); } on = b; }, get active() { return on; },
      dispose() { if (dead) return; dead = true; beacons.delete(B); m.removeFromParent(); m.material.dispose(); if (rune && rune.gen === gen) { rune.active = false; rune.mesh.visible = false; } },
      update(dt) {
        const q = 1 - Math.exp(-dt * 3); uK.value += ((on ? 1 : 0.2) - uK.value) * q; h += ((on ? 13 : 3) - h) * q; m.scale.y = h; ra += ((on ? 1 : 0.3) - ra) * q; if (rune && rune.gen === gen) { rune.u.uT.value = 0.4; rune.u.uA.value = ra * (0.88 + 0.12 * Math.sin(time * 2)); }
        if (G.camera && G.camera.position.distanceToSquared(p0) > 70 * 70) return; acc += dt * (on ? 16 : 4) * quality(); while (acc > 1) { acc--; const a = R() * TAU, r = rr(0.3, 1.5); at(p0); P.x += Math.cos(a) * r; P.z += Math.sin(a) * r; P.y += 0.05; P.vx = -Math.sin(a) * 0.5; P.vz = Math.cos(a) * 0.5; P.vy = rr(0.5, 1.4); P.life = rr(1.2, 2.4); P.s0 = rr(0.04, 0.1); P.s1 = 0.02; P.drag = 0.4; P.grav = -0.2; P.turb = 0.15; P.fin = 0.15; P.frame = F.ember; P.floor = NOFLOOR; col(c, 2.6); put(ADD); }
      },
    };
    beacons.add(B); return B;
  }

  // warm-up prototypes: compile() traverses invisible objects, so first use never hitches
  for (const k of Object.keys(PCOL)) { const b = build(k, PCOL[k]); warm.add(b.root); }
  { const m = new THREE.Mesh(shellGeo, mat(B_VERT, B_FRAG, { uCol: { value: WHITE.clone() }, uK: { value: 0 } }, { side: THREE.DoubleSide })), t = new THREE.Mesh(shellGeo, mat(T_VERT, T_FRAG, { uCol: { value: WHITE.clone() } }, { side: THREE.DoubleSide })); warm.add(m, t); }

  const sunC = new THREE.Color(); let lightT = 0;
  function updLight(dt) { // smoke / snow brightness follows the level's ambient light
    if ((lightT -= dt) > 0) return; lightT = 0.5; const e = G.level?.env; if (!e) return; const h = e.hemiIntensity ?? 0.6, s = (e.sunIntensity ?? 2) * 0.16; uLight.value.set(e.hemiSky ?? 0x8899aa).multiplyScalar(h * 0.9); sunC.set(e.sunColor ?? 0xffffff).multiplyScalar(s); uLight.value.add(sunC); const m = Math.max(uLight.value.r, uLight.value.g, uLight.value.b); if (m < 0.22) uLight.value.addScalar(0.22 - m); if (m > 1.25) uLight.value.multiplyScalar(1.25 / m);
  }
  function update(dt) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1); time += dt; uTime.value = time; updLight(dt); updShake(dt);
    for (const t of trails) t.update(dt); for (const p of projs) p.update(dt); for (const b of beacons) b.update(dt);
    for (const d of decals) {
      if (!d.active) continue; if (d.loop) { d.mesh.visible = true; continue; } const t = (time - d.t0) / d.dur; if (t < 0) continue; const u = d.u;
      if (d.fade >= 0) { d.fade -= dt; if (d.fade <= 0) { d.active = false; d.mesh.visible = false; continue; } u.uA.value = d.fade / d.fade0; } else if (t >= 1) { if (d.tele) { u.uT.value = 1; d.fade = d.fade0 = 0.16; } else { d.active = false; d.mesh.visible = false; } continue; } else u.uT.value = t;
      d.mesh.visible = true;
    }
    for (const s of shells) if (s.active) { const t = (time - s.t0) / s.dur; if (t >= 1) { s.active = false; s.m.visible = false; } else { s.m.visible = true; s.m.scale.setScalar(s.r * (0.12 + 0.88 * (1 - Math.pow(1 - t, 2.6)))); s.m.material.uniforms.uT.value = t; } }
    for (const l of lights) if (!l.owner && l.l.intensity > 0) { const t = (time - l.t0) / l.dur; l.l.intensity = t >= 1 ? 0 : l.k * (1 - t) * (1 - t); }
    if (ambKind && G.camera) { const u = aMesh.material.uniforms; G.camera.getWorldPosition(u.uCam.value); u.uPx.value = (G.renderer?.domElement?.height || 720) * 0.5 * (G.camera.projectionMatrix?.elements[5] || 1.7); aMesh.geometry.instanceCount = Math.round(AMB[ambKind].n * ({ low: 0.35, medium: 0.7 }[G.settings?.quality] || 1)); }
    flush(ADD); flush(ALP);
    if (nDirty) { nBuf.clearUpdateRanges(); if (nFrom + nDirty > NCAP) nBuf.addUpdateRange(0, NCAP * NST); else nBuf.addUpdateRange(nFrom * NST, nDirty * NST); nBuf.needsUpdate = true; nDirty = 0; nFrom = nHead; } nMesh.visible = time < nUntil;
  }
  function clear() { // drops everything transient; trails and beacons stay (their owners dispose them)
    for (const p of [...projs]) p.dispose(); for (const t of trails) t.clear(); for (const d of decals) { if (d.loop) continue; d.active = false; d.loop = false; d.gen++; d.mesh.visible = false; } for (const s of shells) { s.active = false; s.m.visible = false; }
    for (const l of lights) { l.owner = null; l.k = 0; l.l.intensity = 0; } shakes.length = 0; shakeOffset.set(0, 0, 0); time = 1; uTime.value = 1; lightT = 0;
    for (const b of [ADD, ALP]) { for (let i = 0; i < b.cap; i++) { b.data[i * STRIDE + 3] = -100; b.data[i * STRIDE + 7] = 0.01; } b.head = b.from = 0; b.dirty = b.cap; b.until = 0; } for (let i = 0; i < NCAP; i++) { nData[i * NST + 3] = -100; nData[i * NST + 7] = 0.01; } nHead = nFrom = 0; nDirty = NCAP + 1; nUntil = 0; ambient(null);
  }
  return { update, clear, ambient, burst, trail, projectile, telegraph, damageNumber, shake, shakeOffset, beacon, group };
}
