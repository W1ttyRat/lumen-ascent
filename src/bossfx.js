// Large boss effects drawn with their own shaders: breath mist, dust devils, star beams, black hole, planets, sand mound.
// Each maker returns a hidden Object3D with userData.set(...) to move it on; enemies.js decides when and where.
import * as THREE from 'three';
import { rng } from './util.js';

const NOISE = `float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
 float n(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
 float fbm(vec2 p){ return n(p)*.55+n(p*2.1+3.7)*.3+n(p*4.3+9.1)*.15; }`;
const shader = (uniforms, vertexShader, fragmentShader, o = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms, vertexShader, fragmentShader: NOISE + fragmentShader, ...o });
function hidden(o, name, order = 6) { o.visible = false; o.name = name; o.frustumCulled = false; o.renderOrder = order; return o; }

/** Rolling fog from a mouth to the ground, as long and as wide as the area it covers. set(time, strength 0..1, height of the mouth) */
export function makeMist(color, length, halfAngle) {
  const N = 90, r = rng(41), s = new Float32Array(N * 4); for (let i = 0; i < s.length; i++) s[i] = r();
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
  const u = { uT: { value: 0 }, uK: { value: 0 }, uDrop: { value: 3 }, uLen: { value: length }, uHalf: { value: halfAngle }, uCol: { value: new THREE.Color(color) } };
  const m = hidden(new THREE.Mesh(g, shader(u, `attribute vec4 aS; uniform float uT,uDrop,uLen,uHalf; varying vec2 vP; varying float vA,vS;
    void main(){ float ph=fract(aS.x+uT*(.5+.3*aS.y)), d=ph*uLen, a=(aS.z*2.-1.)*uHalf*.95, low=step(.55,aS.w), s=mix(.45,2.1,sqrt(ph))*(.8+.5*aS.y);
      vec3 p=vec3(sin(a)*d, mix(0.,-uDrop+s*.45,low>.5?sqrt(ph):ph)+(1.-low)*ph*.9, cos(a)*d);
      vec4 mv=modelViewMatrix*vec4(p,1.); float w=uT*(aS.w-.5)*1.4+aS.y*6.; vec2 q=mat2(cos(w),-sin(w),sin(w),cos(w))*position.xy; mv.xy+=q*s;
      vP=position.xy; vS=aS.x*17.; vA=smoothstep(0.,.08,ph)*(1.-smoothstep(.72,1.,ph))*smoothstep(.5,2.6,-mv.z); gl_Position=projectionMatrix*mv; }`,
  `uniform float uT,uK; uniform vec3 uCol; varying vec2 vP; varying float vA,vS;
    void main(){ float r=length(vP), f=fbm(vP*1.7+vS+vec2(0.,-uT*.5)); float a=smoothstep(1.,.15,r+(f-.5)*.9)*vA*uK*.5; if(a<.004) discard; gl_FragColor=vec4(uCol*(.7+.65*f),a); }`)), 'mist', 9);
  m.userData.tint = (c) => u.uCol.value.set(c);
  m.userData.set = (t, k, drop) => { u.uT.value = t; u.uK.value = k; u.uDrop.value = drop; };
  return m;
}

/** A spinning column of sand, 5 m tall. set(time, strength) */
export function makeTwister(color) {
  const pts = []; for (let i = 0; i <= 14; i++) { const y = i / 14; pts.push(new THREE.Vector2(0.35 + 1.25 * Math.pow(y, 1.5), y * 5)); }
  const u = { uT: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color(color) } }, g = new THREE.Group();
  const mat = shader(u, `uniform float uT; varying vec2 vU; varying float vF; void main(){ vU=uv; vec3 p=position; p.x+=sin(uT*2.3+p.y*1.1)*.22*p.y*.4; p.z+=cos(uT*1.9+p.y*1.3)*.2*p.y*.4; vec4 mv=modelViewMatrix*vec4(p,1.); vec3 nn=normalize(normalMatrix*normal); vF=abs(dot(nn,normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }`,
    `uniform float uT,uK; uniform vec3 uCol; varying vec2 vU; varying float vF;
      void main(){ float x=vU.x*6.2832, y=vU.y; vec2 c=vec2(cos(x+uT*7.-y*5.),sin(x+uT*7.-y*5.)); float f=fbm(c*2.2+vec2(y*5.-uT*1.5,y*3.)), band=.5+.5*sin(x*2.+uT*9.-y*16.);
        float a=smoothstep(.3,.75,f*.75+band*.35)*(1.-smoothstep(.7,1.,y))*smoothstep(0.,.06,y)*(.35+.65*vF)*uK*.85; if(a<.005) discard; gl_FragColor=vec4(uCol*(.55+.8*f),a); }`, { side: THREE.DoubleSide });
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 28), mat)); const inner = new THREE.Mesh(g.children[0].geometry, mat); inner.scale.set(0.6, 0.92, 0.6); inner.rotation.y = 1; g.add(inner); for (const m of g.children) { m.frustumCulled = false; m.renderOrder = 7; }
  hidden(g, 'twister'); g.userData.set = (t, k) => { u.uT.value = t; u.uK.value = k; }; return g;
}

/** A bar of starlight along +Z. set(time, strength) */
export function makeBeam(color, length) {
  const u = { uT: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color(color) } }, g = new THREE.Group();
  for (const [r, core] of [[0.55, 0], [0.17, 1]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, length, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, length / 2), shader({ ...u, uCore: { value: core } }, 'varying vec2 vU; varying float vF; void main(){ vU=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vF=abs(dot(normalize(normalMatrix*normal),normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }',
      `uniform float uT,uK,uCore; uniform vec3 uCol; varying vec2 vU; varying float vF; void main(){ float f=.7+.3*sin(vU.y*90.+uT*40.)*n(vec2(vU.y*30.+uT*22.,uT*6.)); vec3 c=mix(uCol*pow(vF,2.2)*1.3,vec3(1.8,1.7,2.1),uCore); gl_FragColor=vec4(c*f*uK,1.); }`, { blending: THREE.AdditiveBlending })); m.frustumCulled = false; m.renderOrder = 8; g.add(m);
  }
  hidden(g, 'beam'); g.userData.set = (t, k) => { u.uT.value = t; u.uK.value = k; }; return g;
}

/** Black hole above a whirlpool of light on the ground. set(time, strength, reach of the pull) */
export function makeHole(color) {
  const u = { uT: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color(color) } }, g = new THREE.Group(), quad = new THREE.PlaneGeometry(2, 2);
  const eye = new THREE.Mesh(quad, shader(u, 'uniform float uK; varying vec2 vP; void main(){ vP=position.xy; vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.); mv.xy+=position.xy*2.6*uK; gl_Position=projectionMatrix*mv; }',
    `uniform float uT; uniform vec3 uCol; varying vec2 vP; void main(){ float r=length(vP), a=atan(vP.y,vP.x); float disc=smoothstep(.36,.34,r), ring=exp(-pow((r-.39)*26.,2.))*2.4;
      float sw=fbm(vec2(a*2.+log(r+.02)*5.+uT*3.,r*4.))*smoothstep(1.,.45,r)*smoothstep(.33,.42,r); vec2 q=vP; q.y*=4.5; float bar=exp(-pow(length(q)-.8,2.)*18.)*.9*(1.-disc*step(0.,vP.y));
      vec3 c=mix(uCol,vec3(1.),.35)*ring+uCol*sw*1.6+mix(uCol,vec3(1.,.9,1.),.4)*bar; float al=max(disc,clamp(max(max(c.r,c.g),c.b),0.,1.)); gl_FragColor=vec4(c,al); }`)); eye.position.y = 2.4;
  const pool = new THREE.Mesh(quad.clone().rotateX(-Math.PI / 2), shader(u, 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    `uniform float uT,uK; uniform vec3 uCol; varying vec2 vP; void main(){ float r=length(vP); if(r>1.) discard; float a=atan(vP.y,vP.x), s=.5+.5*sin(a*5.+log(r+.03)*7.+uT*6.), f=fbm(vec2(a*2.5+log(r+.03)*4.+uT*2.,r*5.+uT)); float k=pow(s*f*1.5,2.)*smoothstep(1.,.55,r)*uK; gl_FragColor=vec4(uCol*k*1.5,1.); }`, { blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); pool.position.y = 0.06;
  for (const m of [eye, pool]) { m.frustumCulled = false; m.renderOrder = m === eye ? 10 : 3; g.add(m); }
  hidden(g, 'hole'); g.userData.set = (t, k, reach) => { u.uT.value = t; u.uK.value = k; pool.scale.setScalar(reach); }; return g;
}

/** Heap of sand pushed up by something that digs below. */
export function makeMound(color) {
  const g = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position, r = rng(7);
  for (let i = 0; i < p.count; i++) { const k = 1 + (r() - 0.5) * 0.09; p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.5 * k, p.getZ(i) * 1.15 * k); } g.computeVertexNormals();
  const m = hidden(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1 })), 'mound', 0); m.castShadow = true; return m;
}
/** Sticky web on the ground, radius 1. set(strength) */
export function makeWeb(color, seed) {
  const u = { uK: { value: 0 }, uS: { value: seed }, uCol: { value: new THREE.Color(color) } };
  const m = hidden(new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), shader(u, 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    `uniform float uK,uS; uniform vec3 uCol; varying vec2 vP; void main(){ float r=length(vP), a=atan(vP.y,vP.x)+uS, s=a*11./6.2832, f=abs(fract(s)-.5), w=.8+.35*n(vec2(floor(s)*3.7+uS,1.)); float spoke=smoothstep(.05,.0,(.5-f)*r)*step(r,w*uK);
      float rr=r*(1.+.16*cos((fract(s)-.5)*6.2832))*8.+n(vec2(floor(s),uS))*.5, ring=smoothstep(.16,.02,abs(fract(rr)-.5))*step(r,w*.93*uK); float gum=smoothstep(.55,0.,r)*.35+.1*step(r,w*uK*.9); float al=max(max(spoke,ring*.85),gum)*min(1.,uK*1.5); if(al<.02) discard; gl_FragColor=vec4(uCol*(.8+.4*n(vP*9.+uS)),al); }`, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })), 'web', 3);
  m.userData.set = (k) => { u.uK.value = k; }; return m;
}
/** What holds the hero still: silk, stone or ice around the whole body. set(strength 0..1, kind), torn open from the top as the strength drops. */
export function makeCocoon() {
  const LOOK = { web: [0xe6f0f2, 0], stone: [0x8d8a80, 1], ice: [0x8fdcff, 2] }, u = { uK: { value: 1 }, uM: { value: 0 }, uCol: { value: new THREE.Color() } };
  const prof = [[0.02, 0], [0.42, 0.05], [0.5, 0.4], [0.5, 0.95], [0.44, 1.4], [0.33, 1.72], [0.2, 1.95], [0.02, 2.05]].map((p) => new THREE.Vector2(...p));
  const m = hidden(new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(28), 34), shader(u, 'varying vec3 vP,vN,vV; void main(){ vP=position; vec3 p=position; p.xz*=1.+.05*sin(p.y*19.+atan(p.z,p.x)*3.); vN=normalMatrix*normal; vec4 mv=modelViewMatrix*vec4(p,1.); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    `uniform float uK,uM; uniform vec3 uCol; varying vec3 vP,vN,vV; void main(){ float a=atan(vP.z,vP.x), f=abs(dot(normalize(vN),normalize(vV))), v=fbm(vec2(a*2.2,vP.y*3.)+vP.xz), hole=fbm(vec2(sin(a)*3.,vP.y*4.+cos(a)*2.));
      if(hole*.75+vP.y*.16+.05>.28+uK*.8) discard; vec3 c; float al=1.;
      if(uM<.5){ float s1=abs(sin(vP.y*26.+a*4.+v*5.)), s2=abs(sin(vP.y*17.-a*6.+v*4.)), st=max(smoothstep(.55,1.,s1),smoothstep(.6,1.,s2)); c=uCol*(.42+.55*st)*(.55+.55*f); al=.82+.18*st; if(uK<.7&&st<.25*(1.-uK)*2.) discard; }
      else if(uM<1.5){ float cr=smoothstep(.05,.0,abs(v-.45)); c=uCol*(.35+.7*v)*(.45+.65*f)*(1.-.75*cr); }
      else { float cr=smoothstep(.06,.0,abs(v-.48)); c=uCol*(.35+.9*pow(1.-f,2.)+.8*cr)+.1; al=.42+.4*(1.-f)+.35*cr; }
      gl_FragColor=vec4(c,min(al,1.)); }`, { depthWrite: true, side: THREE.DoubleSide })), 'cocoon', 3);
  m.userData.set = (k, kind) => { u.uK.value = k; const [col, mode] = LOOK[kind]; u.uCol.value.set(col); u.uM.value = mode; }; return m;
}
/** Silk line between two points. set(from, to) */
export function makeThread(color, r = 0.05) {
  const m = hidden(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color })), 'thread', 5); m.material.color.multiplyScalar(1.3);
  m.userData.set = (a, b) => { m.position.copy(a); m.lookAt(b); m.scale.z = Math.max(0.01, a.distanceTo(b)); }; return m;
}
/** Lightning between two points in n jagged pieces. set(from, to, random), fade(0..1) */
export function makeBolt(color, n) {
  const m = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), base = new THREE.Color(color).multiplyScalar(4), a = new THREE.Vector3(), b = new THREE.Vector3();
  const g = new THREE.CylinderGeometry(0.035, 0.035, 1, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5); for (let i = 0; i < n; i++) m.add(new THREE.Mesh(g, mat));
  m.userData.set = (from, to, random) => { a.copy(from); const j = from.distanceTo(to) * 0.12; m.children.forEach((c, i) => { b.lerpVectors(from, to, (i + 1) / n); if (i < n - 1) b.set(b.x + (random() - 0.5) * j * 2, b.y + (random() - 0.5) * j * 2, b.z + (random() - 0.5) * j * 2); c.position.copy(a); c.lookAt(b); c.scale.z = Math.max(0.01, a.distanceTo(b)); a.copy(b); }); mat.color.copy(base); };
  m.userData.fade = (k) => { mat.color.copy(base).multiplyScalar(k); }; return m;
}
/** Dark spot under something that hangs overhead, radius 1. set(strength) */
/** a round pool of bubbling venom, radius 1 */
export function makeVenom(i) {
  const u = { uT: { value: 0 }, uK: { value: 0 } }, m = hidden(new THREE.Mesh(new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2), shader(u, 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    `uniform float uT,uK; varying vec2 vP; void main(){ vec2 q=vP*2.6+${(i * 7.3).toFixed(1)}; float r=length(vP)+(fbm(q)-.5)*.35, a=smoothstep(uK*.9,uK*.78,r); if(a<.01) discard; float f=fbm(q*1.6+vec2(uT*.3,-uT*.22)), b=smoothstep(.62,.7,fbm(q*2.4-uT*.35)), rim=smoothstep(uK*.6,uK*.85,r); gl_FragColor=vec4(mix(vec3(.02,.07,.01),vec3(.24,.75,.05),f*f)+vec3(.35,.8,.1)*(b*.6+rim*.45),a*.9); }`, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })), 'venom', 3);
  m.userData.set = (t, k) => { u.uT.value = t; u.uK.value = k; }; return m;
}
export function makeShadow() {
  const u = { uK: { value: 0 } }, m = hidden(new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), shader(u, 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    'uniform float uK; varying vec2 vP; void main(){ float r=length(vP), a=atan(vP.y,vP.x); float legs=smoothstep(.5,1.,abs(cos(a*4.)))*smoothstep(1.,.5,r)*.8; gl_FragColor=vec4(0.,0.,0.,max(smoothstep(.55,.3,r),legs)*uK); }', { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })), 'shadow', 4);
  m.userData.set = (k) => { u.uK.value = k; }; return m;
}
/** Egg sac that swells until it hatches. set(time, age 0..1) */
export function makeEgg() {
  const u = { uT: { value: 0 }, uK: { value: 0 } }, m = hidden(new THREE.Mesh(new THREE.SphereGeometry(0.55, 26, 18).scale(1, 1.2, 1).translate(0, 0.5, 0), shader(u, 'uniform float uT,uK; varying vec3 vN,vP,vV; void main(){ vec3 p=position; p*=1.+.05*sin(uT*(6.+14.*uK)+p.y*5.)*(.4+uK); vP=position; vN=normalMatrix*normal; vec4 mv=modelViewMatrix*vec4(p,1.); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    'uniform float uT,uK; varying vec3 vN,vP,vV; void main(){ float f=abs(dot(normalize(vN),normalize(vV))), v=fbm(vP.xy*7.+vP.z*5.), silk=smoothstep(.5,.62,n(vec2(vP.y*22.+vP.x*9.,vP.z*6.))); float yolk=pow(f,2.)*(.45+.55*uK)*(.8+.2*sin(uT*(5.+12.*uK))); vec3 c=mix(vec3(.62,.6,.55)*(.5+.6*v),vec3(1.3,.16,.05),yolk*(1.-silk*.5)); c+=vec3(.75,.78,.8)*silk*.35; gl_FragColor=vec4(c,1.); }', { transparent: false, depthWrite: true })), 'egg', 0);
  m.castShadow = true; m.userData.set = (t, k) => { u.uT.value = t; u.uK.value = k; m.scale.setScalar(Math.min(1, k * 6) * (0.8 + 0.4 * k)); }; return m;
}
/** Small world with its own weather: gas giant, molten rock, frozen moon or ringed violet star-child, by number. set(time) turns it. Radius 1, unlit by the scene. */
let ball = null, belt = null;
const WORLDS = [[0x2a1450, 0xb478ff, 0xff7ad8, 0], [0x24080a, 0x8c2a14, 0xff9a2e, 1], [0x0c2340, 0x3f9ad8, 0xc8f4ff, 0], [0x3a2412, 0xd8a05a, 0xfff0c0, 0]];
export function makePlanet(i) {
  ball ||= new THREE.SphereGeometry(1, 36, 24); belt ||= new THREE.RingGeometry(1.35, 2.15, 64, 1).rotateX(-1.2); const [a, b, c, lava] = WORLDS[i % 4], u = { uT: { value: 0 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uC: { value: new THREE.Color(c) }, uL: { value: lava }, uS: { value: i * 7.3 } }, g = new THREE.Group();
  g.add(new THREE.Mesh(ball, shader(u, 'varying vec3 vO,vN,vV; void main(){ vO=position; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
    `uniform float uT,uL,uS; uniform vec3 uA,uB,uC; varying vec3 vO,vN,vV; void main(){ float lon=atan(vO.z,vO.x)+uT*.7, f=fbm(vec2(sin(lon)*2.2+uS,cos(lon)*2.2+vO.y*2.)), band=.5+.5*sin(vO.y*13.+f*7.+uS);
      vec3 day=mix(uA,uB,mix(band,smoothstep(.3,.7,f),uL)); float crack=smoothstep(.07,0.,abs(f-.48))*uL; float l=clamp(dot(normalize(vN),normalize(vec3(-.5,.75,.55))),0.,1.), rim=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.6);
      gl_FragColor=vec4(day*(.22+1.25*l)+uC*(rim*1.7+crack*2.4+smoothstep(.8,1.,band)*.25*(1.-uL)),1.); }`, { transparent: false, depthWrite: true })));
  if (i % 4 === 0 || i % 4 === 3) g.add(new THREE.Mesh(belt, shader(u, 'varying vec3 vO; void main(){ vO=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', 'uniform vec3 uB,uC; varying vec3 vO; void main(){ float r=length(vO), k=smoothstep(1.35,1.45,r)*smoothstep(2.15,2.,r)*(.35+.65*n(vec2(r*26.,1.))); gl_FragColor=vec4(mix(uB,uC,.4)*1.3,k*.85); }', { side: THREE.DoubleSide })));
  g.userData.set = (t) => { u.uT.value = t; }; g.userData.free = () => g.children.forEach((m) => m.material.dispose()); return hidden(g, 'planet');
}
/** A ball of blue foxfire: white heart, licking edge. */
export function makeOrb(color) {
  ball ||= new THREE.SphereGeometry(1, 36, 24); const u = { uT: { value: 0 }, uC: { value: new THREE.Color(color) } }, g = new THREE.Group(), vs = (k) => `uniform float uT; varying vec3 vO,vN,vV; void main(){ vO=position; vec3 p=position*(1.+${k}*(sin(position.x*7.+uT*5.)*sin(position.y*6.-uT*7.)*sin(position.z*8.+uT*4.))); vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(p,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
  g.add(new THREE.Mesh(ball, shader(u, vs('.1'), 'uniform float uT; uniform vec3 uC; varying vec3 vO,vN,vV; void main(){ float c=abs(dot(normalize(vN),normalize(vV))), f=fbm(vec2(atan(vO.z,vO.x)*2.+uT*.6,vO.y*3.-uT*1.4)); gl_FragColor=vec4(mix(uC*1.5,vec3(2.6,3.,3.4),smoothstep(.45,1.,c*.75+f*.45))+uC*pow(1.-c,2.)*2.,1.); }', { transparent: false, depthWrite: true })));
  const halo = new THREE.Mesh(ball, shader(u, vs('.22'), 'uniform vec3 uC; varying vec3 vO,vN,vV; void main(){ float c=abs(dot(normalize(vN),normalize(vV))); gl_FragColor=vec4(uC*1.6,pow(c,2.2)*.42); }', { blending: THREE.AdditiveBlending })); halo.scale.setScalar(1.5); g.add(halo);
  g.userData.set = (t) => { u.uT.value = t; }; g.userData.free = () => g.children.forEach((m) => m.material.dispose()); return hidden(g, 'orb');
}
export function disposeFx(o) { o.removeFromParent(); if (o.userData.free) return o.userData.free(); o.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); }); }
