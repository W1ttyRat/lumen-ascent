// Space worms of the Shattered Firmament: they slide out of one wormhole, arch through the sky and vanish into another. Scenery only.
import * as THREE from 'three';

// wormhole out, two points that bend the way, wormhole in
const PATHS = [
  [[34, -6, 66], [20, 34, 62], [-2, 36, 30], [-8, 8, 6]], [[-68, 18, 62], [-84, 52, 52], [-94, 40, 0], [-76, 14, -12]], [[-6, 40, -76], [0, 78, -88], [46, 62, -88], [52, 20, -64]],
  [[74, 28, -34], [98, 72, -32], [104, 92, 26], [82, 58, 38]], [[24, 32, 34], [18, -10, 38], [-22, -14, 26], [-20, 20, 8]], [[-44, 58, -44], [-24, 102, -52], [28, 112, -48], [44, 72, -44]],
].map((P) => P.map((p) => new THREE.Vector3(...p)));
const LIFE = 17, COUNT = 3, BODY = 0.55; // seconds for one crossing, worms at once, body length as a share of the way
const at = (P, t, out) => { const s = 1 - t; return out.set(0, 0, 0).addScaledVector(P[0], s * s * s).addScaledVector(P[1], 3 * s * s * t).addScaledVector(P[2], 3 * s * t * t).addScaledVector(P[3], t * t * t); };

/** a tube around the z axis: z runs from the mouth (0) to the tail (1), aK marks teeth (1) and gullet (2) */
function wormGeometry() {
  const p = [], k = [], ix = [], N = 120, M = 18; let n = 0;
  const ring = (z, r, kind) => { for (let j = 0; j <= M; j++) { const a = (j / M) * Math.PI * 2; p.push(Math.sin(a) * r, Math.cos(a) * r, z); k.push(kind); } n++; }, join = () => { for (let j = 0; j < M; j++) { const a = (n - 2) * (M + 1) + j, b = a + M + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } };
  ring(0.07, 0.15, 2); ring(0.03, 0.55, 2); join(); ring(0, 0.9, 2); join(); // down the throat
  for (let i = 0; i <= N; i++) { const u = i / N, head = 1 + 0.28 * Math.exp(-(((u - 0.03) / 0.035) ** 2)); ring(u, head * Math.pow(1 - u, 0.42) * (0.9 + 0.13 * Math.abs(Math.sin(u * 95))), 0); join(); }
  for (const [m, z, r, l] of [[13, 0.0, 0.95, 0.42], [11, 0.018, 0.74, 0.34], [9, 0.036, 0.5, 0.26]]) for (let i = 0; i < m; i++) { const a = (i / m) * 6.283, w = 0.14, b = p.length / 3, q = (d, R, Z) => { p.push(Math.sin(a + d) * R, Math.cos(a + d) * R, Z); k.push(1); }; q(-w / r, r, z); q(w / r, r, z); q(0, r * 1.08, z + 0.012); q(0, r - l, z - 0.022); ix.push(b, b + 1, b + 3, b + 1, b + 2, b + 3, b + 2, b, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1)); g.setIndex(ix); return g;
}
const VERT = `attribute float aK; uniform vec3 uP[4]; uniform float uHead,uR,uT; varying vec3 vN,vW,vO; varying float vS,vK;
  vec3 way(float t){ float s=1.-t; return uP[0]*s*s*s+uP[1]*3.*s*s*t+uP[2]*3.*s*t*t+uP[3]*t*t*t; }
  void main(){ float s=uHead-position.z*${BODY.toFixed(2)}; vec3 T=normalize(way(s+.01)-way(s-.01)), X=normalize(cross(vec3(0.,1.,.01),T)), Y=cross(T,X); float w=sin(position.z*13.-uT*2.6)*1.3*smoothstep(0.,.25,position.z), v=cos(position.z*9.-uT*1.9)*.8*smoothstep(0.,.25,position.z), gape=1.+.12*sin(uT*3.)*step(.5,aK);
    vec3 c=way(s)+X*w+Y*v, o=(X*position.x+Y*position.y); vN=normalize(o)*(aK>1.5?-1.:1.); vW=c+o*uR*gape; vO=position; vS=s; vK=aK; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const FRAG = `uniform float uT; varying vec3 vN,vW,vO; varying float vS,vK; float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
  void main(){ if(vS<0.||vS>1.) discard; vec3 N=normalize(vN), E=normalize(cameraPosition-vW); float a=atan(vO.x,vO.y), rim=pow(1.-abs(dot(N,E)),2.2), band=abs(sin(vO.z*95.)), sun=max(dot(N,normalize(vec3(-.42,.6,-.55))),0.);
    vec3 c=mix(vec3(.02,.008,.03),vec3(.2,.07,.13),band)*(.45+1.5*sun)+vec3(.45,.16,.8)*rim*.7; vec2 q=vec2(a*3.183,vO.z*30.); float spot=step(.78,h(floor(q)))*smoothstep(.34,.1,length(fract(q)-.5)); c+=vec3(.15,1.5,1.3)*spot*(.6+.4*sin(uT*2.+vO.z*30.)); c*=.75+.25*cos(a);
    if(vK>1.5) c=vec3(1.5,.18,.1)*(.15+.85*smoothstep(.0,.07,vO.z)); else if(vK>.5) c=vec3(.85,.78,.62)*(.35+.9*sun+.3*rim);
    float edge=exp(-min(vS,1.-vS)*38.); c+=vec3(.7,.3,2.2)*edge*1.6; float d=length(cameraPosition-vW); gl_FragColor=vec4(mix(vec3(.02,.008,.06),c,exp(-d*.0035)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const HOLE = `uniform float uT,uK; varying vec2 vU; void main(){ vec2 p=vU*2.-1.; float r=length(p), a=atan(p.y,p.x); if(r>1.) discard; float s=.5+.5*sin(a*3.+log(r+.02)*7.+uT*5.), t=.5+.5*sin(a*7.-log(r+.02)*11.+uT*8.); float ring=exp(-abs(r-.62)*9.), hole=smoothstep(.56,.38,r); vec3 c=(vec3(.45,.16,1.6)*s+vec3(.1,.7,1.1)*t*.6)*ring*2.4+vec3(1.,.8,1.8)*exp(-abs(r-.55)*40.)*1.6; float al=max(hole,clamp(ring*(.35+.65*s),0.,1.))*smoothstep(1.,.8,r); gl_FragColor=vec4(c*(1.-hole*.95),al*uK);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createWorms() {
  const group = new THREE.Group(), body = wormGeometry(), disc = new THREE.PlaneGeometry(2, 2), mats = [], v = new THREE.Vector3(), w = new THREE.Vector3(); group.name = 'worms';
  const worms = Array.from({ length: COUNT }, (_, i) => {
    const u = { uP: { value: PATHS[0] }, uHead: { value: 0 }, uR: { value: 3 }, uT: { value: 0 } }, m = new THREE.Mesh(body, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })), holes = [0, 1].map(() => new THREE.Mesh(disc, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: u.uT, uK: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: HOLE })));
    for (const o of [m, ...holes]) { o.frustumCulled = false; o.renderOrder = 6; group.add(o); mats.push(o.material); } return { u, m, holes, i, cycle: -1 };
  });
  /** Returns the wormhole a worm has just come out of, or null. */
  function update(time) {
    let born = null;
    for (const o of worms) {
      const t = time / (LIFE + 2.5) + o.i / COUNT, cycle = Math.floor(t), s = (t - cycle) * (LIFE + 2.5), P = PATHS[(cycle * COUNT + o.i) % PATHS.length], k = (a, b) => Math.min(1, Math.max(0, (s - a) / (b - a))); o.u.uT.value = time;
      if (cycle !== o.cycle) { o.cycle = cycle; o.u.uP.value = P; o.u.uR.value = 2.6 + ((cycle * 7 + o.i * 3) % 5) * 0.4; o.said = s > 2; o.holes.forEach((h, e) => { h.position.copy(P[e * 3]); h.lookAt(at(P, e ? 0.98 : 0.02, v)); }); }
      o.u.uHead.value = k(1.4, LIFE - 1) * (1 + BODY * 1.02); o.m.visible = s > 1.4 && s < LIFE - 1; const open = [k(0, 1.4) * (1 - k(LIFE * 0.55, LIFE * 0.55 + 1.5)), k(LIFE * 0.4, LIFE * 0.4 + 1.4) * (1 - k(LIFE - 1, LIFE + 0.6))];
      o.holes.forEach((h, e) => { h.visible = open[e] > 0; h.scale.setScalar(o.u.uR.value * 3 * (0.05 + 0.95 * open[e])); h.material.uniforms.uK.value = open[e]; }); if (!o.said && s > 1.6) { o.said = true; born = P[0]; }
    }
    return born && w.copy(born);
  }
  return { group, update, dispose() { body.dispose(); disc.dispose(); for (const m of mats) m.dispose(); } };
}
