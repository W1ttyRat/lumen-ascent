// Large boss effects drawn with their own shaders: breath mist, dust devils, star beams, black hole, sand mound.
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
export function disposeFx(o) { o.removeFromParent(); o.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); }); }
