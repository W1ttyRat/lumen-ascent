// The Drifter: a planet-sized horror that circles the sky of the Shattered Firmament. Scenery only: one mesh, moved in the vertex shader.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2, rng } from '../util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** head toward +z, about 300 long with its trailing arms */
export function createHorror() {
  const R = rng(1928), rr = (a, b) => a + (b - a) * R(), parts = [];
  /** aM: sway 0..1, phase, kind (0 skin, 1 eye, 2 gullet, 3 tooth and claw), membrane; a negative membrane hangs on the lower jaw */
  function add(g, f) { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals(); const p = g.attributes.position, a = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) a.set(f(p.getX(i), p.getY(i), p.getZ(i), i), i * 4); g.setAttribute('aM', new THREE.BufferAttribute(a, 4)); parts.push(g); }
  function blob(x, y, z, sx, sy, sz, amp, k, detail = 5) { const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), n = 1 + amp * (fbm2(a * k + c * 1.7 + 5, b * k - c * 1.3, 4) + 0.6 * Math.abs(Math.sin(b * 9 + a * 3))); p.setXYZ(i, x + a * sx * n, y + b * sy * n, z + c * sz * n); } const m = new THREE.BufferGeometry(); m.setAttribute('position', p); m.computeVertexNormals(); add(smooth(g, m), () => [0, 0, 0, 0]); }
  function smooth(g, m) { // normals shared between the loose triangles of an icosphere
    const p = m.attributes.position, sum = new Map(), key = (i) => `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`, n = m.attributes.normal; for (let i = 0; i < p.count; i++) { const k = key(i); sum.set(k, (sum.get(k) || V(0, 0, 0)).add(V(n.getX(i), n.getY(i), n.getZ(i)))); } for (let i = 0; i < p.count; i++) { const q = sum.get(key(i)).clone().normalize(); n.setXYZ(i, q.x, q.y, q.z); } g.dispose(); return m;
  }
  /** arm along points, thick r0 to thin r1, with knots where the suckers sit */
  function arm(pts, r0, r1, seg = 44) { const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, seg, 1, 9), p = g.attributes.position, ph = rr(0, 6.28), w = new Float32Array(p.count); for (let i = 0; i <= seg; i++) { const t = i / seg, o = c.getPointAt(t), r = (r0 + (r1 - r0) * Math.pow(t, 0.7)) * (1 + 0.1 * Math.sin(t * 60)); for (let j = 0; j <= 9; j++) { const k = i * 10 + j; w[k] = t; p.setXYZ(k, o.x + (p.getX(k) - o.x) * r, o.y + (p.getY(k) - o.y) * r, o.z + (p.getZ(k) - o.z) * r); } } g.computeVertexNormals(); const ix = g.index.array; add(g, (x, y, z, i) => [w[ix[i]], ph, 0, 0]); }
  const eye = (x, y, z, r) => add(new THREE.SphereGeometry(r, 14, 10).translate(x, y, z), () => [0, 0, 1, 0]);
  /** a hooked spike from a toward b */
  const spike = (a, b, r, w = 0, bow = 0.18) => { const d = b.clone().sub(a), m = a.clone().lerp(b, 0.55).add(V(0, d.length() * bow, 0)), c = new THREE.QuadraticBezierCurve3(a, m, b), g = new THREE.TubeGeometry(c, 7, 1, 6), p = g.attributes.position; for (let i = 0; i <= 7; i++) { const o = c.getPointAt(i / 7), k = r * (1 - i / 7) + 0.02; for (let j = 0; j <= 6; j++) { const q = i * 7 + j; p.setXYZ(q, o.x + (p.getX(q) - o.x) * k, o.y + (p.getY(q) - o.y) * k, o.z + (p.getZ(q) - o.z) * k); } } g.computeVertexNormals(); add(g, () => [0, 0, 3, w]); };

  // head, brow, mantle and the ribbed trunk behind it
  blob(0, 0, 0, 34, 32, 38, 0.2, 2.2); blob(0, 26, -26, 28, 27, 44, 0.24, 2.6); blob(0, -4, -62, 25, 24, 46, 0.24, 3); blob(0, -10, -108, 15, 14, 34, 0.26, 3, 4);
  for (const s of [-1, 1]) { blob(s * 17, 11, 25, 14, 7, 12, 0.25, 3, 4); for (const [x, y, z, r] of [[17, 2, 32, 5.4], [25, -4, 25, 3.2], [9, 0, 37.5, 2.6], [27, 7, 20, 2.3], [21, -10, 27, 2.0], [12, 9, 37, 1.6], [30, 0, 14, 1.9], [31, 10, 6, 1.5], [6, 8, 38.5, 1.3]]) eye(s * x, y, z, r); }
  // the maw: a gullet that burns, three rows of teeth and a jaw that drops when it calls
  add(new THREE.SphereGeometry(1, 20, 14).scale(17, 13, 15).translate(0, -15, 27), () => [0, 0, 2, 0]);
  { const jaw = new THREE.SphereGeometry(1, 26, 12, 0, 6.2832, 1.75, 1.4).scale(21, 19, 21).translate(0, -13, 25); add(jaw, () => [0, 0, 0, -1]); }
  for (const [n, r, l, z] of [[17, 1, 10, 0], [13, 0.8, 7, -4], [9, 0.62, 5, -7]]) for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 2.7, x = Math.sin(a) * 18.5 * r, zz = 26 + Math.cos(a) * 17 * r + z, L = l * rr(0.7, 1.35); spike(V(x, -8, zz), V(x * 0.94, -8 - L, zz + 0.8), 1.25 * r, 0, 0.02); spike(V(x * 0.97, -21, zz - 1), V(x * 0.92, -21 + L * 0.9, zz - 0.6), 1.2 * r, -1, 0.02); }
  // a crown of horns, a ridge of spines, and ribs that no longer hold anything
  for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.4; spike(V(Math.sin(a) * 25, 22 + Math.cos(a) * 9, 4), V(Math.sin(a) * rr(44, 58), 40 + Math.cos(a) * rr(20, 36), -26 - rr(0, 16)), rr(2.6, 4)); }
  for (let i = 0; i < 12; i++) { const z = -8 - i * 10; spike(V(rr(-2, 2), 26 - i * 1.4 - Math.max(0, i - 5) * 2.2, z), V(rr(-6, 6), 50 - i * 2 + rr(-5, 5) - Math.max(0, i - 5) * 2, z - 17), 3.4 - i * 0.16); }
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) spike(V(s * 20, 2, -48 - i * 9), V(s * rr(10, 16), -44 + i * 2.4, -42 - i * 9), 2.3, 0, -0.32 * s * s);
  // two arms that could close around an island
  for (const s of [-1, 1]) {
    const w = V(s * 66, -58, 74); arm([V(s * 24, -10, -34), V(s * 58, 4, -20), V(s * 84, -24, 18), V(s * 78, -46, 50), w], 11, 5.5, 36);
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.42, b = V(w.x + Math.sin(a) * 15 - s * 3, w.y - 4 + (i === 4 ? 5 : 0), w.z + Math.cos(a) * 17), t = V(b.x + Math.sin(a) * 9 - s * 5, b.y - 17, b.z + Math.cos(a) * 12); arm([w, V((w.x + b.x) / 2, w.y + 5, (w.z + b.z) / 2), b, t], 4.2, 2.6, 14); spike(t, V(t.x - s * 3, t.y - 17, t.z - 3), 2.5, 0, 0.12); }
  }
  // the face: a beard of arms around a mouth no one has described
  for (let i = 0; i < 22; i++) { const a0 = (i / 21 - 0.5) * 2, a = a0 + Math.sign(a0) * 0.55, d = i % 2, x = Math.sin(a) * (25 - d * 4), z = 18 + Math.cos(a) * (17 - d * 4), l = rr(55, 100) * (1 - Math.abs(a) * 0.18); arm([V(x, -12, z), V(x * 1.15, -25, z + 9), V(x * 1.35 + rr(-6, 6), -25 - l * 0.3, z + 12 + rr(-8, 8)), V(x * 1.5 + rr(-12, 12), -25 - l * 0.62, z + rr(-12, 14)), V(x * 1.7 + rr(-20, 20), -25 - l * 0.9, z + rr(-4, 30))], rr(3.6, 5.4), 0.5); }
  // long trailing arms
  for (let i = 0; i < 12; i++) { const a = i * 0.5236, x = Math.sin(a), y = Math.cos(a), l = rr(110, 175); arm([V(x * 10, -10 + y * 9, -112), V(x * 22, -12 + y * 18, -112 - l * 0.25), V(x * 34 + rr(-8, 8), -14 + y * 27, -112 - l * 0.55), V(x * 28 + rr(-20, 20), -14 + y * 28 + rr(-14, 14), -112 - l * 0.8), V(x * 46, -14 + y * 40, -112 - l)], rr(4, 6.5), 0.4, 56); }
  // ragged wings: three long fingers each, with torn skin between them
  for (const s of [-1, 1]) {
    const root = V(s * 16, 14, -44), tips = [V(s * 150, 96, -40), V(s * 168, 34, -92), V(s * 128, -14, -128), V(s * 44, -10, -122)], bend = (T, t) => root.clone().lerp(T, t).add(V(0, Math.sin(t * Math.PI) * 26, Math.sin(t * Math.PI) * 14)), sway = (t) => t * 0.55;
    tips.slice(0, 3).forEach((T) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map((t) => bend(T, t))), 30, 2.6, 7); add(g, (x, y, z) => { const t = Math.min(1, V(x, y, z).distanceTo(root) / T.distanceTo(root)); return [sway(t), 0, 0, 0.35]; }); });
    const p = [], w = [], n = 18; for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) for (let j = 0; j < 10; j++) { const q = (u, v) => { const t = u / n, e = v / 10, cut = 1 - 0.26 * Math.sin(e * Math.PI) - 0.07 * Math.abs(Math.sin(e * 17 + k)); const o = bend(tips[k], t * cut).lerp(bend(tips[k + 1], t * cut), e); p.push(o.x, o.y - Math.sin(e * Math.PI) * t * 9, o.z); w.push(t); }; for (const [u, v] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) q(u, v); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); add(g, (x, y, z, i) => [sway(w[i]), 0, 0, 1]);
  }
  const geo = mergeGeometries(parts); for (const g of parts) g.dispose();
  const uniforms = { uT: { value: 0 }, uOpen: { value: 0 }, uSun: { value: V(0, 1, 0) } }, mat = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, // no fog: it is far behind all of it, hazed by hand
    vertexShader: `attribute vec4 aM; uniform float uT,uOpen; varying vec3 vN,vW,vP; varying vec4 vM;
      void main(){ vec3 p=position; float w=aM.x; vP=p; vM=aM;
        if(aM.w<0.){ p.y-=uOpen*(15.+max(0.,p.z-20.)*.5); p.z-=uOpen*4.; } if(aM.z>1.5&&aM.z<2.5) p.y=p.y*(1.+uOpen*.35)-uOpen*3.; if(aM.w>0.) p.y+=sin(uT*.42-w*1.6)*w*w*150.; else { float a=uT*.5+aM.y-w*5.5; p+=vec3(sin(a),cos(a*.83+aM.y)*.6,sin(a*.7+2.*aM.y)*.7)*w*w*26.; }
        p*=1.+.012*sin(uT*.6+p.z*.03); vec4 q=modelMatrix*vec4(p,1.); vW=q.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*q; }`,
    fragmentShader: `uniform float uT,uOpen; uniform vec3 uSun; varying vec3 vN,vW,vP; varying vec4 vM;
      float h(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5); }
      float n(vec3 p){ vec3 i=floor(p),f=fract(p); f*=f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+1.),f.x),f.y),f.z); }
      void main(){ vec3 N=normalize(vN), E=normalize(cameraPosition-vW); if(dot(N,E)<0.) N=-N; float t=n(vP*.16)*.6+n(vP*.5)*.4, rim=pow(1.-max(dot(N,E),0.),2.6), sun=max(dot(N,uSun),0.);
        if(vM.z>2.5) gl_FragColor=vec4(mix(vec3(.5,.42,.3),vec3(.12,.07,.08),n(vP*.5))*(.12+1.2*sun)+vec3(.4,.12,.3)*rim*.5,1.);
        else if(vM.z>1.5){ float g=n(vec3(vP.xy*.25,uT*.8+vP.z*.2)); gl_FragColor=vec4(mix(vec3(.05,.0,.01),vec3(2.6,.34,.06),smoothstep(.25,.9,g)*(.25+.95*uOpen)),1.); }
        else if(vM.z>.5){ float blink=smoothstep(.0,.05,abs(fract(uT*.045)-.5)), c=max(dot(N,E),0.), slit=smoothstep(.04,.14,abs(N.x*E.z-N.z*E.x)); gl_FragColor=vec4(mix(vec3(.02,.05,.06),mix(vec3(1.5,.08,.03),vec3(3.6,1.25,.25),pow(c,3.))*(1.+uOpen*.9)*mix(.25,1.,slit),blink),1.); }
        else { float rot=n(vP*.09+7.), wet=pow(max(dot(N,normalize(uSun+E)),0.),24.); vec3 skin=mix(vec3(.008,.014,.016),vec3(.055,.075,.06),t); skin=mix(skin,vec3(.1,.022,.03),smoothstep(.5,.75,rot)*.7); skin*=.55+.45*smoothstep(.2,.5,abs(n(vP*.3)-.5)*4.); if(vM.w>.9) skin=mix(vec3(.02,.006,.014),vec3(.11,.02,.045),t);
          vec3 c=skin*(.1+1.5*sun)+vec3(.3,.12,.55)*rim*(.3+.8*sun)+vec3(.5,.5,.6)*wet*.35; float vein=smoothstep(.045,.0,abs(n(vP*.1+3.)-.5))*smoothstep(.35,.65,n(vP*.05)); c+=vec3(1.,.07,.05)*vein*(.12+.3*pow(.5+.5*sin(uT*1.5-vP.z*.04),4.)+.8*uOpen);
          gl_FragColor=vec4(mix(c,vec3(.03,.012,.08),.2),1.); }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'horror'; mesh.scale.setScalar(2.5); mesh.frustumCulled = false;
  /** One round takes about four and a half minutes. Twice a minute it turns, looks straight at the islands and opens its mouth; true at the moment it starts to call. */
  const EVERY = 31; let last = -1; const ramp = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  function update(time) {
    const a = 2.45 + time * 0.0233, d = 560, s = (time + 14) % EVERY, call = ramp(s / 4) * (1 - ramp((s - 11) / 5)), open = ramp((s - 3.4) / 1.6) * (1 - ramp((s - 9.5) / 2)); uniforms.uOpen.value = open * (0.9 + 0.1 * Math.sin(time * 19)) + 0.06 + 0.05 * Math.sin(time * 0.8); mesh.position.set(Math.sin(a) * d, 215 + 45 * Math.sin(a * 2 + 1), Math.cos(a) * d); mesh.rotation.set(0.06 * Math.sin(time * 0.11), a + Math.PI / 2 + 0.8 + 0.25 * Math.sin(time * 0.07) + call * (Math.PI / 2 - 0.8 - 0.25 * Math.sin(time * 0.07)), 0.1 * Math.sin(time * 0.09), 'YXZ'); uniforms.uT.value = time; uniforms.uSun.value.set(-120, 150, -230).sub(mesh.position).normalize(); const n = Math.floor((time + 14 - 3.4) / EVERY), now = n !== last && last >= 0; last = n; return now;
  }
  update(0); return { mesh, update, dispose() { geo.dispose(); mat.dispose(); } };
}
