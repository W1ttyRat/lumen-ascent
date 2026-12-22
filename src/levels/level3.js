// Level 3 — Cinder Citadel. A gothic fortress climbing out of a lava lake inside an erupting caldera.
import * as THREE from 'three';
import { rng, noise2, noise3, fbm2, ridged2, clamp, lerp, smoothstep } from '../util.js';
import { makeBox, makeCyl } from '../physics.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FOG = new THREE.Color('#5a2a1f'), FOG_D = 0.0046;
const EXT = 134.4, CELLS = 224, CS = (EXT * 2) / CELLS, NV = CELLS + 1;
const MAXFIRE = 26;

/* ================= terrain ================= */
const ROUTE = [[0, 94], [8, 84], [9, 75], [0, 69], [0, 62]];
function routeDist(x, z) {
  let b = 1e9;
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const [ax, az] = ROUTE[i], [bx, bz] = ROUTE[i + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < b) b = d;
  }
  return b;
}
const boxSd = (x, z, cx, cz, hx, hz) => { const a = Math.abs(x - cx) - hx, b = Math.abs(z - cz) - hz; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0); };
const FALLS = [ // lava streams pouring down the caldera wall: angle, half width
  { a: -2.62, w: 5 }, { a: 2.35, w: 4 }, { a: -0.12, w: 6 }, { a: 1.05, w: 3.6 }, { a: -1.9, w: 3.4 },
];
function rawHeight(x, z) {
  const n = fbm2(x * 0.045, z * 0.045, 4), fine = fbm2(x * 0.21 + 40, z * 0.21, 3), rd = routeDist(x, z);
  let h = -5 + n * 1.5;
  const crustIsle = fbm2(x * 0.07 + 90, z * 0.07 - 30, 3);
  h = Math.max(h, -5 + 13 * smoothstep(0.34, 0.66, crustIsle) + fine);
  // southern shore
  const off = smoothstep(3.5, 11, rd), side = smoothstep(15, 34, Math.abs(x));
  const coast = z - 65.5 - 5 * fbm2(x * 0.06, 3.3, 3) * smoothstep(3, 9, Math.abs(x)) + side * 3;
  let sh = 4.3 + off * (0.55 * n + 0.35 * fine) + side * (2 + 7 * Math.max(0, ridged2(x * 0.05, z * 0.05, 4) - 0.55) * 2);
  h = Math.max(h, lerp(-5, sh, smoothstep(-3, 0.6, coast + fine * 0.8 * off)));
  // northern bank under the barbican
  const bd = boxSd(x, z, 0, 28, 20, 9.5) + fine * 0.9 + n;
  h = Math.max(h, lerp(-5, 6.9 + 0.12 * fine, smoothstep(3.2, -0.6, bd)));
  // side island
  const id = Math.hypot(x + 63, z - 28) - 9.5 + fine * 1.2;
  h = Math.max(h, lerp(-5, 6.9 + 0.1 * fine, smoothstep(3, -0.8, id)));
  // eastern ruin island
  const ed = Math.hypot(x - 57, (z - 30) * 1.2) - 9 + n * 4;
  h = Math.max(h, lerp(-5, 5 + n * 2 + fine, smoothstep(5, -2, ed)));
  // crag that carries the fortress
  const fd = Math.min(boxSd(x, z, 0, -53, 34, 45), boxSd(x, z, 0, 13, 9, 5));
  h = Math.max(h, lerp(-5, 8 + 2.5 * n, smoothstep(4.6, -1.5, fd + fine * 2.2 + n * 1.5)));
  // caldera wall
  const r = Math.hypot(x, z), a = Math.atan2(x, z);
  const rn = ridged2(Math.cos(a) * 3.1 + r * 0.012 + 7, Math.sin(a) * 3.1 + 2, 5), wob = fbm2(Math.cos(a) * 5, Math.sin(a) * 5, 3);
  let chan = 0; for (const f of FALLS) { let d = Math.abs(a - f.a); if (d > Math.PI) d = Math.PI * 2 - d; chan = Math.max(chan, smoothstep(f.w * 1.7, f.w * 0.5, d * r)); }
  const s = (r - 104 - wob * 5 + rn * 4 + chan * 3) / 24;
  if (s > 0) {
    const strata = 0.5 + 0.5 * Math.sin(s * 26 + n * 4), t = clamp(s, 0, 1.4);
    let w = Math.pow(t, 0.75) * (33 + 27 * rn) + strata * 2.4 * smoothstep(0, 0.3, s) + 9 * (ridged2(x * 0.06, z * 0.06, 4) - 0.6) * smoothstep(0, 0.4, s) + fine * 2;
    w -= chan * 7 * smoothstep(0, 0.35, s);
    h = Math.max(h, lerp(h, w + Math.max(h, -4), smoothstep(0, 0.1, s)));
  }
  return h;
}
let hgrid = null;
function buildHeights() {
  if (hgrid) return hgrid;
  const g = new Float32Array(NV * NV);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) g[j * NV + i] = rawHeight(i * CS - EXT, j * CS - EXT);
  return (hgrid = g);
}
function heightAt(x, z) {
  const u = clamp((x + EXT) / CS, 0, CELLS - 0.001), v = clamp((z + EXT) / CS, 0, CELLS - 0.001), i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * NV + i, g = hgrid;
  const b = g[k + 1], c = g[k + NV];
  if (fx + fz < 1) { const a = g[k]; return a + (b - a) * fx + (c - a) * fz; }
  const d = g[k + NV + 1]; return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

/* ================= shared GPU noise =================
 R: soft fbm, G: ridged fbm, B: distance to cell border (cracks), A: fine grain. Tileable. */
let noiseTex = null;
function getNoise() {
  if (noiseTex) return noiseTex;
  const N = 256, d = new Uint8Array(N * N * 4), r = rng(77);
  const lat = Array.from({ length: 4 }, () => { const a = new Float32Array(64 * 64); for (let i = 0; i < a.length; i++) a[i] = r(); return a; });
  const vn = (x, y, p, L) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), A = lat[L], q = (a, b) => A[(((b % p) + p) % p) * 64 + (((a % p) + p) % p)]; return lerp(lerp(q(xi, yi), q(xi + 1, yi), u), lerp(q(xi, yi + 1), q(xi + 1, yi + 1), u), v); };
  const C = 9, pts = []; for (let i = 0; i < C * C; i++) pts.push([r(), r()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let f = 0, g = 0, s = 0, a = 1, p = 4;
    for (let o = 0; o < 4; o++) { f += a * vn(u * p, v * p, p, o); g += a * (1 - Math.abs(2 * vn(u * p + 0.5, v * p, p, (o + 1) & 3) - 1)); s += a; a *= 0.55; p *= 2; }
    f /= s; g /= s;
    const wx = u * C + (f - 0.5) * 1.5, wy = v * C + (g - 0.5) * 1.5, cx = Math.floor(wx), cy = Math.floor(wy); let d1 = 9, d2 = 9;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = pts[((((cy + j) % C) + C) % C) * C + ((((cx + i) % C) + C) % C)], e = Math.hypot(cx + i + q[0] - wx, cy + j + q[1] - wy); if (e < d1) { d2 = d1; d1 = e; } else if (e < d2) d2 = e; }
    const k = (y * N + x) * 4;
    d[k] = clamp((f - 0.2) * 1.65) * 255; d[k + 1] = clamp((g - 0.25) * 1.5) * 255; d[k + 2] = clamp((d2 - d1) * 1.25) * 255; d[k + 3] = (0.6 * vn(u * 32, v * 32, 32, 0) + 0.4 * vn(u * 64, v * 64, 64, 1)) * 255;
  }
  noiseTex = new THREE.DataTexture(d, N, N); noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping; noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter; noiseTex.generateMipmaps = true; noiseTex.anisotropy = 4; noiseTex.needsUpdate = true;
  return noiseTex;
}

/* ================= geometry kit ================= */
class Bucket {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  add(geo, m, col) {
    const P = geo.attributes.position, N = geo.attributes.normal, base = this.p.length / 3, e = m.elements;
    const nm = new THREE.Matrix3().getNormalMatrix(m), q = nm.elements, flip = m.determinant() < 0;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = N.getX(i), b = N.getY(i), c = N.getZ(i);
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      this.p.push(X, Y, Z);
      const nx = q[0] * a + q[3] * b + q[6] * c, ny = q[1] * a + q[4] * b + q[7] * c, nz = q[2] * a + q[5] * b + q[8] * c, l = Math.hypot(nx, ny, nz) || 1;
      this.n.push(nx / l, ny / l, nz / l);
      const v = 0.86 + 0.2 * noise3(X * 0.21, Y * 0.12, Z * 0.21); this.c.push(col[0] * v, col[1] * v, col[2] * v);
    }
    const I = geo.index, cnt = I ? I.count : P.count;
    for (let k = 0; k < cnt; k += 3) { const a = I ? I.getX(k) : k, b = I ? I.getX(k + 1) : k + 1, c = I ? I.getX(k + 2) : k + 2; flip ? this.i.push(base + a, base + c, base + b) : this.i.push(base + a, base + b, base + c); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const uv = new Float32Array((this.p.length / 3) * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = (this.p[i * 3] + this.p[i * 3 + 2]) * 0.4; uv[i * 2 + 1] = this.p[i * 3 + 1] * 0.4; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(this.i); this.p = this.n = this.c = this.i = null; return g;
  }
}
/** Box with a real chamfer whose normals are blended: catches light along every edge. */
function bevelBox(w, h, d, b = 0.06) {
  const H = [w / 2, h / 2, d / 2]; b = Math.min(b, w * 0.4, h * 0.4, d * 0.4);
  const p = [], n = [], idx = [], id = {};
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
    const v = [0, 0, 0], u = (a + 1) % 3, w2 = (a + 2) % 3, sg = [0, 0, 0]; sg[a] = s; sg[u] = s1; sg[w2] = s2;
    v[a] = s * H[a]; v[u] = s1 * (H[u] - b); v[w2] = s2 * (H[w2] - b); id[a + ':' + sg.join()] = p.length / 3; p.push(...v); const nn = [0, 0, 0]; nn[a] = s; n.push(...nn);
  }
  const tri = (a, b2, c) => { const A = p.slice(a * 3, a * 3 + 3), B = p.slice(b2 * 3, b2 * 3 + 3), C = p.slice(c * 3, c * 3 + 3), e = B.map((v, i) => v - A[i]), f = C.map((v, i) => v - A[i]); const x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], o = x[0] * (A[0] + B[0] + C[0]) + x[1] * (A[1] + B[1] + C[1]) + x[2] * (A[2] + B[2] + C[2]); o > 0 ? idx.push(a, b2, c) : idx.push(a, c, b2); };
  const at = (a, sg) => id[a + ':' + sg.join()];
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, w2 = (a + 2) % 3; for (const s of [-1, 1]) { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const g = [0, 0, 0]; g[a] = s; g[u] = x; g[w2] = y; return at(a, g); }); tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]); }
    for (const x of [-1, 1]) for (const y of [-1, 1]) { const g0 = [0, 0, 0], g1 = [0, 0, 0]; g0[a] = -1; g1[a] = 1; g0[u] = g1[u] = x; g0[w2] = g1[w2] = y; const A = at(u, g0), B = at(u, g1), C = at(w2, g1), D = at(w2, g0); tri(A, B, C); tri(A, C, D); } }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); return g;
}
const flat = (g) => { const r = g.index ? g.toNonIndexed() : g; r.computeVertexNormals(); return r; };
const lathe = (pts, seg = 16) => new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(q[0], q[1])), seg);
function prism(points, depth, bevel = 0) { // 2D outline (x,y) extruded and centred along z
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map((q) => new THREE.Vector2(q[0], q[1]))), { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, bevelOffset: -bevel, curveSegments: 6 });
  g.translate(0, 0, -depth / 2 + bevel); return g;
}
function archPts(w, hs, n = 7) { // pointed (equilateral) arch, from bottom right counter-clockwise
  const o = [[w / 2, 0]]; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 3; o.push([-w / 2 + w * Math.cos(a), hs + w * Math.sin(a)]); }
  for (let i = n - 1; i >= 0; i--) { const a = (i / n) * Math.PI / 3; o.push([w / 2 - w * Math.cos(a), hs + w * Math.sin(a)]); }
  o.push([-w / 2, 0]); return o;
}
function archRing(w, hs, t, d, bevel = 0.05) { const o = archPts(w + t * 2, hs), i = archPts(w, hs); return prism([...o, ...i.reverse()], d, bevel); }
function taperTube(pts, r0, r1, seg = 14, rad = 8, pow = 1) {
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, seg, 1, rad), P = g.attributes.position, q = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const r = lerp(r0, r1, Math.pow(i / seg, pow)); for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; P.setXYZ(k, q.x + (P.getX(k) - q.x) * r, q.y + (P.getY(k) - q.y) * r, q.z + (P.getZ(k) - q.z) * r); } }
  g.computeVertexNormals(); return g;
}
function rockGeo(seed, det = 4, amp = 0.32, ridge = 0.25) {
  const g = new THREE.IcosahedronGeometry(1, det), P = g.attributes.position, n = new Map(), v = V(0, 0, 0);
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const f = 1 + amp * noise3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3) + 0.12 * noise3(v.x * 3.7, v.y * 3.7 + seed, v.z * 3.7) - ridge * Math.abs(noise3(v.x * 2.1 + 9, v.y * 2.1, v.z * 2.1 + seed)); v.multiplyScalar(f); P.setXYZ(i, v.x, v.y * 0.82, v.z); }
  g.computeVertexNormals(); // weld normals
  const N = g.attributes.normal, key = (i) => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`;
  for (let i = 0; i < P.count; i++) { const k = key(i), a = n.get(k) || [0, 0, 0]; a[0] += N.getX(i); a[1] += N.getY(i); a[2] += N.getZ(i); n.set(k, a); }
  for (let i = 0; i < P.count; i++) { const a = n.get(key(i)), l = Math.hypot(...a) || 1; N.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
}

/* ================= shaders ================= */
const RAMP = /* glsl */`
vec3 molten(float t){ t=clamp(t,0.,1.5); return vec3(3.4,0.62,0.07)*pow(t,1.7)+vec3(1.6,1.75,0.55)*pow(max(t-.55,0.),2.2)*3.2; }`;
const LAVA_FRAG = /* glsl */`
uniform float uTime; uniform sampler2D uNoise; uniform vec3 uFog; uniform float uFogD; uniform vec3 uSun;
varying vec3 vP; varying vec2 vFlow; varying float vDepth;
${RAMP}
// x: heat, y: crust relief
vec2 layer(vec2 p){
  vec4 w=texture2D(uNoise,p*.017);
  vec2 q=p+(w.rg-.5)*7.;
  float big=texture2D(uNoise,q*.0075+.3).r;
  vec4 c=texture2D(uNoise,q*.021);
  vec4 f=texture2D(uNoise,q*.083);
  float open=smoothstep(.5,.78,big+(f.r-.5)*.22);
  float crack=1.-smoothstep(.0,.13+.2*open,c.b+(f.g-.5)*.1);
  float hair=(1.-smoothstep(.0,.1,f.b))*.42*smoothstep(.25,.7,big+.1);
  float vein=pow(c.g,3.)*.35*big;
  float heat=max(max(crack*(.5+.55*big),hair),open*(.5+.5*f.g))+vein;
  return vec2(heat, c.b*.7+f.a*.22+f.r*.3);
}
void main(){
  vec2 fl=vFlow; float n=texture2D(uNoise,vP.xz*.01).r;
  float ph=fract(uTime*.045+n), ph2=fract(ph+.5), k=13.;
  float w=abs(1.-2.*ph);
  vec2 a=layer(vP.xz-fl*(ph-.5)*k), b=layer(vP.xz-fl*(ph2-.5)*k+17.);
  vec2 l=mix(a,b,w);
  float pulse=.86+.2*sin(uTime*.55+n*9.+vP.x*.03)+.1*sin(uTime*1.7+vP.z*.12);
  float shore=1.-smoothstep(.0,1.5,vDepth);
  float edge=(1.-smoothstep(.0,.35,vDepth+(l.y-.5)*.35));
  float heat=l.x*pulse*(1.-.35*shore)+edge*.75;
  vec3 N=normalize(vec3(-dFdx(l.y)*2.2,1.,-dFdy(l.y)*2.2));
  float cr=clamp(l.y,0.,1.);
  vec3 crust=vec3(.028,.019,.017)*(.45+1.1*cr)+vec3(.16,.06,.032)*pow(max(dot(N,uSun),0.),2.)*cr*.35;
  crust+=vec3(.32,.03,.004)*smoothstep(.12,.6,l.x+.2)*pulse*.5;
  vec3 col=crust*(1.-smoothstep(.15,.6,heat))+molten(heat*1.02);
  float d=length(vP-cameraPosition), fg=1.-exp(-d*d*uFogD*uFogD);
  col=mix(col,uFog*1.5,fg*.72);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const LAVA_VERT = /* glsl */`
uniform float uTime; attribute vec2 aFlow; attribute float aDepth; varying vec3 vP; varying vec2 vFlow; varying float vDepth;
void main(){ vec3 p=position; float d=clamp(aDepth*.5,0.,1.); p.y+=d*(.16*sin(p.x*.21+uTime*.5)+.13*sin(p.z*.27-uTime*.37)); vP=p; vFlow=aFlow; vDepth=aDepth; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FALL_VERT = `varying vec3 vP; varying vec2 vU; attribute float aSpeed; varying float vS; void main(){ vU=uv; vS=aSpeed; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const FALL_FRAG = /* glsl */`
uniform float uTime; uniform sampler2D uNoise; uniform vec3 uFog; uniform float uFogD; varying vec3 vP; varying vec2 vU; varying float vS;
${RAMP}
void main(){
  float s=vU.y-uTime*vS; // metres along the stream
  vec4 a=texture2D(uNoise,vec2(vU.x*.16+.1*sin(s*.05),s*.028));
  vec4 b=texture2D(uNoise,vec2(vU.x*.42+a.r*.2,s*.075+.4));
  vec4 c=texture2D(uNoise,vec2(vU.x*.9,s*.12+a.g*.2));
  float e=1.-abs(vU.x*2.-1.);
  if(e<.16*b.r+.1*a.g*sin(vU.y*.7)*.5) discard;
  float core=smoothstep(.0,.6,e);
  float crust=smoothstep(.42,.66,a.r*.55+c.r*.55)*(.45+.55*smoothstep(.9,.2,e));
  float heat=(.3+.42*b.g*core+.16*a.g)*(1.-.8*crust);
  vec3 col=molten(heat);
  col*=.55+.45*smoothstep(.0,.25,e);
  float d=length(vP-cameraPosition), fg=1.-exp(-d*d*uFogD*uFogD);
  col=mix(col,uFog*1.6,fg*.6);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function runeCanvas(kind, seed = 5) {
  const r = rng(seed), c = document.createElement('canvas'), g = (c.width = kind === 'strip' ? 128 : 1024, c.height = 1024, c.getContext('2d'));
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
  const glyph = (x, y, s, w) => {
    g.save(); g.translate(x, y); g.lineWidth = w; g.beginPath(); g.moveTo(0, -s); g.lineTo(0, s);
    for (let i = 0; i < 3; i++) { const y0 = (r() * 2 - 1) * s * 0.8, d = r() < 0.5 ? -1 : 1; g.moveTo(0, y0); g.lineTo(d * s * 0.6, y0 + (r() - 0.5) * s * 1.1); if (r() < 0.5) g.lineTo(0, y0 + (r() - 0.2) * s * 0.7); }
    if (r() < 0.4) { g.moveTo(s * 0.35, -s * 0.2); g.arc(0, -s * 0.2, s * 0.35, 0, 6.3); } g.stroke(); g.restore();
  };
  if (kind === 'strip') { g.shadowColor = '#fff'; g.shadowBlur = 16; for (let i = 0; i < 8; i++) glyph(64, 64 + i * 128, 38, 9); } else {
    g.translate(512, 512); g.shadowColor = '#fff'; g.shadowBlur = 12;
    for (const [R, w] of [[495, 7], [478, 3], [395, 4], [382, 9], [170, 6], [156, 2]]) { g.lineWidth = w; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke(); }
    for (let i = 0; i < 28; i++) { g.save(); g.rotate((i / 28) * Math.PI * 2); glyph(0, -437, 28, 7); g.restore(); }
    g.lineWidth = 5; for (let k = 0; k < 2; k++) { g.beginPath(); for (let i = 0; i <= 7; i++) { const a = (i * 3 / 7) * Math.PI * 2 + k * Math.PI / 7; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 380, Math.sin(a) * 380); } g.stroke(); }
    for (let i = 0; i < 10; i++) { g.save(); g.rotate((i / 10) * Math.PI * 2); glyph(0, -108, 26, 6); g.restore(); }
    g.globalCompositeOperation = 'destination-out'; g.shadowBlur = 0; // worn away in places
    for (let i = 0; i < 900; i++) { const a = r() * 7, d = Math.sqrt(r()) * 512, s = 2 + r() * r() * 20; g.globalAlpha = 0.25 + r() * 0.6; g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, s, s * 0.4, r() * 6, 0, 7); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
function bannerTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 768; const g = c.getContext('2d'), r = rng(9);
  const gr = g.createLinearGradient(0, 0, 0, 768); gr.addColorStop(0, '#7d0f0c'); gr.addColorStop(0.7, '#5a0a09'); gr.addColorStop(1, '#2a0605');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 0); g.lineTo(256, 640); for (let x = 256; x >= 0; x -= 8) g.lineTo(x, 640 + (128 - Math.abs(x - 128)) * 0.8 - r() * 34); g.closePath(); g.fill(); g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = '#b98a3a'; g.lineWidth = 9; g.strokeRect(14, -20, 228, 1000); g.lineWidth = 3; g.strokeRect(26, -20, 204, 1000);
  g.save(); g.translate(128, 270); g.fillStyle = g.strokeStyle = '#c79a48'; // horned crown over a burning blade
  g.beginPath(); g.moveTo(0, -120); g.lineTo(13, -20); g.lineTo(13, 130); g.lineTo(0, 175); g.lineTo(-13, 130); g.lineTo(-13, -20); g.fill();
  for (const s of [-1, 1]) { g.save(); g.scale(s, 1); g.beginPath(); g.moveTo(16, 8); g.bezierCurveTo(70, 22, 98, -30, 74, -112); g.bezierCurveTo(78, -52, 52, -20, 16, -16); g.fill(); g.beginPath(); g.moveTo(20, 40); g.quadraticCurveTo(62, 50, 78, 20); g.quadraticCurveTo(66, 72, 20, 62); g.fill(); g.beginPath(); g.moveTo(20, 84); g.quadraticCurveTo(48, 92, 58, 70); g.quadraticCurveTo(50, 108, 20, 102); g.fill(); g.restore(); } g.restore();
  for (let x = 0; x < 256; x += 2) { g.fillStyle = `rgba(0,0,0,${r() * 0.18})`; g.fillRect(x, 0, 1, 768); } for (let y = 0; y < 768; y += 3) { g.fillStyle = `rgba(0,0,0,${r() * 0.14})`; g.fillRect(0, y, 256, 1); }
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 16; i++) { g.beginPath(); g.ellipse(r() * 256, 380 + r() * 330, 2 + r() * 5, 4 + r() * 14, r(), 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* ================= level ================= */
export async function createLevel(G) {
  const R = rng(3303), group = new THREE.Group(); group.name = 'Cinder Citadel';
  const colliders = [], climbs = [], disposables = [], fires = [], glows = [];
  buildHeights(); const uTime = { value: 0 }, noise = getNoise();
  const sunDir = V(-0.62, 0.5, 0.6).normalize();
  const own = (x) => { disposables.push(x); return x; };

  /* ---- lava proximity map: how much lava light reaches a place ---- */
  const LM = 128, lm = new Float32Array(LM * LM);
  for (let j = 0; j < LM; j++) for (let i = 0; i < LM; i++) { const x = ((i + 0.5) / LM * 2 - 1) * EXT, z = ((j + 0.5) / LM * 2 - 1) * EXT; lm[j * LM + i] = heightAt(x, z) < 0 ? 1 : 0; }
  for (let pass = 0; pass < 3; pass++) for (const [sx, sy] of [[1, 0], [0, 1]]) { const s = lm.slice(); for (let j = 0; j < LM; j++) for (let i = 0; i < LM; i++) { let a = 0; for (let k = -2; k <= 2; k++) a += s[clamp(j + k * sy, 0, LM - 1) * LM + clamp(i + k * sx, 0, LM - 1)]; lm[j * LM + i] = a / 5; } }
  const lmTex = own(new THREE.DataTexture(Uint8Array.from(lm, (v) => v * 255), LM, LM, THREE.RedFormat)); lmTex.magFilter = lmTex.minFilter = THREE.LinearFilter; lmTex.needsUpdate = true;

  const heatU = { uTime, uNoiseH: { value: noise }, uLavaMap: { value: lmTex }, uFires: { value: Array.from({ length: MAXFIRE }, () => new THREE.Vector4(0, -999, 0, 0)) } };
  /** Adds lava light from below, pools of firelight and (optionally) glowing cracks to any standard material. */
  function heat(mat, cracks = 0, bounce = 1) {
    const prev = mat.onBeforeCompile, pk = mat.customProgramCacheKey?.bind(mat);
    mat.onBeforeCompile = function (s, r) {
      prev?.call(mat, s, r); Object.assign(s.uniforms, heatU);
      s.vertexShader = s.vertexShader.replace('void main() {', `varying vec3 vHP;\nvoid main() {\n vec4 hP=vec4(position,1.);\n #ifdef USE_INSTANCING\n hP=instanceMatrix*hP;\n #endif\n vHP=(modelMatrix*hP).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vHP; uniform float uTime; uniform sampler2D uNoiseH; uniform sampler2D uLavaMap; uniform vec4 uFires[${MAXFIRE}];\nvoid main() {`)
        .replace('#include <opaque_fragment>', /* glsl */`{
          vec3 hN=inverseTransformDirection(normal,viewMatrix);
          float prox=texture2D(uLavaMap,vHP.xz/${(EXT * 2).toFixed(1)}+.5).r;
          float flick=.9+.1*sin(uTime*.6+vHP.x*.05)*sin(uTime*.43+vHP.z*.06);
          vec3 irr=vec3(1.,.23,.045)*prox*exp(-max(vHP.y,0.)*.115)*(.62-.55*hN.y)*${(2.6 * bounce).toFixed(2)}*flick;
          for(int i=0;i<${MAXFIRE};i++){ vec4 f=uFires[i]; vec3 d=f.xyz-vHP; float q=dot(d,d); if(q<400.){ float l=sqrt(q); irr+=vec3(1.,.38,.1)*f.w*max(dot(hN,d/l)*.8+.2,0.)/(1.+q*.16)*pow(1.-q/400.,2.)*(.88+.12*sin(uTime*(7.+float(i)*.37)+float(i)*2.1)); } }
          outgoingLight+=diffuseColor.rgb*irr;
          ${cracks ? `
          vec2 cp=vHP.xz+vHP.y*vec2(.55,.45); vec4 n0=texture2D(uNoiseH,cp*.013); vec4 n1=texture2D(uNoiseH,cp*.055+(n0.rg-.5)*.12); vec4 n2=texture2D(uNoiseH,cp*.19);
          float m=${cracks === 1 ? 'smoothstep(.12,.55,prox)*smoothstep(26.,1.5,vHP.y)*smoothstep(.36,.62,n0.r+prox*.35-max(vHP.y-3.,0.)*.018)' : 'smoothstep(.62,.8,n0.r)*.8'};
          float ck=(1.-smoothstep(.0,.055,n1.b+(n2.a-.5)*.05))*m; float halo=(1.-smoothstep(.0,.34,n1.b))*m;
          float pu=.75+.25*sin(uTime*.8+n0.g*14.);
          outgoingLight*=1.-.6*ck; outgoingLight+=(vec3(3.2,.62,.07)*ck+vec3(.42,.05,.008)*halo*halo)*pu;` : ''}
        }
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => (pk ? pk() : '') + '|heat' + cracks + bounce; return own(mat);
  }
  const FALL = { basalt: '#2b2728', cliff: '#30292a', darkbrick: '#3a3334', cobble: '#383133', obsidian: '#0c0b10', darkmetal: '#24211f', metal: '#3d3835', wood: '#2b1a10', gold: '#8c6428' };
  function M(name, opts = {}) {
    if (G.tex?.triplanar) return G.tex.triplanar(name, opts);
    const { scale, top, topAmount, ...r } = opts; return new THREE.MeshStandardMaterial({ color: FALL[name] || '#333', roughness: 0.85, ...r });
  }
  const T = (a, b, c) => new THREE.Color(a, b, c);
  const mats = {
    brick: heat(M('darkbrick', { scale: 0.3, vertexColors: true, color: T(1.42, 1.42, 1.5) })),
    floor: heat(M('cobble', { scale: 0.28, vertexColors: true, color: T(1.15, 1.06, 1.04) }), 2),
    trim: heat(M('basalt', { scale: 0.35, vertexColors: true, color: T(1.5, 1.48, 1.55) })),
    statue: heat(M('darkmetal', { scale: 0.55, vertexColors: true, metalness: 0.2, roughness: 0.9, color: T(0.4, 0.38, 0.4) }), 0, 1.4),
    basalt: heat(M('basalt', { scale: 0.3, color: T(2.6, 2.5, 2.5) })),
    rock: heat(M('basalt', { scale: 0.22, color: T(1.5, 1.42, 1.4) }), 1),
    metal: heat(M('darkmetal', { scale: 0.7, vertexColors: true, metalness: 0.75, roughness: 0.55 }), 0, 1.6),
    wood: heat(M('wood', { scale: 0.45, vertexColors: true, color: '#6b5548' })),
    obsidian: heat(M('obsidian', { scale: 0.3, roughness: 0.16, metalness: 0.1 }), 0, 1.5),
    hot: own(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 0.42, 0.06) })),
  };
  const B = {}; for (const k of ['brick', 'floor', 'trim', 'metal', 'wood', 'obsidian', 'hot', 'glass']) B[k] = new Bucket();
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = V(1, 1, 1), _p = V(0, 0, 0);
  const cache = new Map(), bb = (w, h, d, b) => { const k = `${w.toFixed(2)},${h.toFixed(2)},${d.toFixed(2)},${b}`; let g = cache.get(k); if (!g) cache.set(k, (g = bevelBox(w, h, d, b))); return g; };
  const col = (v = 1, w = 0) => { const k = v * (0.88 + R() * 0.2); return [k * (1 + w), k, k * (1 - w)]; };
  function put(b, g, x, y, z, o = {}) { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), typeof o.s === 'number' ? _s.setScalar(o.s) : o.s ? _s.set(...o.s) : _s.set(1, 1, 1)); B[b].add(g, _m, o.c || col()); }
  /** Block given by its extents. solid adds the matching collider. */
  function block(b, x0, x1, y0, y1, z0, z1, { solid = true, bevel = 0.08, c, surface = 'stone' } = {}) {
    put(b, bb(x1 - x0, y1 - y0, z1 - z0, bevel), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, { c });
    if (solid) colliders.push(makeBox((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, 0, { surface }));
  }
  const solid = (x0, x1, y0, y1, z0, z1, e) => colliders.push(makeBox((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, 0, { surface: 'stone', ...e }));
  const inst = (geo, mat, list, colors, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); if (colors) list.forEach((x, i) => m.setColorAt(i, colors[i]));
    m.castShadow = m.receiveShadow = shadow; m.computeBoundingSphere(); group.add(m); return m;
  };
  const xf = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(sx, sy, sz));

  /* ---- terrain mesh ---- */
  {
    const g = new THREE.BufferGeometry(), P = new Float32Array(NV * NV * 3), N = new Float32Array(NV * NV * 3), C = new Float32Array(NV * NV * 3), A = new Float32Array(NV * NV), I = [];
    for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
      const k = j * NV + i, x = i * CS - EXT, z = j * CS - EXT, h = hgrid[k]; P[k * 3] = x; P[k * 3 + 1] = h; P[k * 3 + 2] = z;
      const hx = hgrid[j * NV + Math.min(i + 1, CELLS)] - hgrid[j * NV + Math.max(i - 1, 0)], hz = hgrid[Math.min(j + 1, CELLS) * NV + i] - hgrid[Math.max(j - 1, 0) * NV + i], l = Math.hypot(hx, 2 * CS, hz);
      N[k * 3] = -hx / l; N[k * 3 + 1] = (2 * CS) / l; N[k * 3 + 2] = -hz / l;
      A[k] = smoothstep(4.2, 1.6, routeDist(x, z) + fbm2(x * 0.4, z * 0.4, 2) * 1.2);
      const v = 0.8 + 0.45 * fbm2(x * 0.03, z * 0.03, 3) + 0.3 * fbm2(x * 0.11, h * 0.16 + z * 0.05, 3) * smoothstep(5, 14, h); C[k * 3] = v * 1.05; C[k * 3 + 1] = v * 0.97; C[k * 3 + 2] = v * 0.95;
    }
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
      const a = j * NV + i, b = a + 1, c = a + NV, d = c + 1; if (Math.hypot((i + 0.5) * CS - EXT, (j + 0.5) * CS - EXT) > 133 || Math.max(hgrid[a], hgrid[b], hgrid[c], hgrid[d]) < -0.8) continue;
      I.push(a, c, b, b, c, d);
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aMask', new THREE.BufferAttribute(A, 1)); g.setIndex(I);
    const mat = G.tex?.terrain ? G.tex.terrain({ base: 'basalt', slope: 'basalt', extra: 'dirt', scale: 0.16, slopeScale: 0.075, vertexColors: true, color: new THREE.Color(1.55, 1.45, 1.42) }) : new THREE.MeshStandardMaterial({ color: '#3a3130', vertexColors: true, roughness: 0.95 });
    const m = new THREE.Mesh(g, heat(mat, 1)); m.castShadow = m.receiveShadow = true; group.add(m);
  }

  /* ---- lava lake ---- */
  const lavaU = { uTime, uNoise: { value: noise }, uFog: { value: FOG }, uFogD: { value: FOG_D }, uSun: { value: sunDir } };
  {
    const n = 136, s = (EXT * 2) / n, W = n + 1, P = [], F = [], D = [], I = [], map = new Int32Array(W * W).fill(-1);
    const vert = (i, j) => { const k = j * W + i; if (map[k] >= 0) return map[k]; const x = i * s - EXT, z = j * s - EXT, e = 3.5, h = heightAt(x, z), gx = heightAt(x + e, z) - heightAt(x - e, z), gz = heightAt(x, z + e) - heightAt(x, z - e), gl = Math.hypot(gx, gz); let vx = 1, vz = 0.25 * Math.sin(x * 0.04); if (gl > 0.2) { const q = Math.min(1, gl / 5), dt = (vx * gx + vz * gz) / gl; vx -= (dt * gx / gl) * q; vz -= (dt * gz / gl) * q; } P.push(x, 0, z); F.push(vx, vz); D.push(Math.max(0, -h)); return (map[k] = P.length / 3 - 1); };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * s - EXT, z = j * s - EXT, r = Math.hypot(x + s / 2, z + s / 2); if (r > 122) continue; let lo = 99; for (let q = 0; q < 9; q++) lo = Math.min(lo, heightAt(x + ((q % 3) / 2) * s, z + (((q / 3) | 0) / 2) * s)); if (lo > 0.4) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); I.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aFlow', new THREE.Float32BufferAttribute(F, 2)); g.setAttribute('aDepth', new THREE.Float32BufferAttribute(D, 1)); g.setIndex(I);
    const m = new THREE.Mesh(g, own(new THREE.ShaderMaterial({ uniforms: lavaU, vertexShader: LAVA_VERT, fragmentShader: LAVA_FRAG }))); m.name = 'lava'; group.add(m);
  }
  /* ---- lava falls: caldera streams and spouts in the fortress wall ---- */
  {
    const P = [], U = [], S = [], I = [];
    const ribbon = (rows, cols, at, speed) => { const b = P.length / 3; let len = 0, prev = null; for (let j = 0; j <= rows; j++) { const mid = at(0.5, j / rows); if (prev) len += mid.distanceTo(prev); prev = mid; for (let i = 0; i <= cols; i++) { const q = at(i / cols, j / rows); P.push(q.x, q.y, q.z); U.push(i / cols, len); S.push(speed); } } for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = b + j * (cols + 1) + i, c = a + cols + 1; I.push(a, c, a + 1, a + 1, c, c + 1); } };
    for (const f of FALLS) { let r1 = 100; for (let r = 126; r > 92; r -= 0.5) if (heightAt(Math.sin(f.a) * r, Math.cos(f.a) * r) < 0) { r1 = r; break; }
      ribbon(64, 8, (u, v) => { const r = lerp(131, r1 - 1.5, v), wig = Math.sin(r * 0.35 + f.a) * 0.8, w = (u - 0.5) * 2 * f.w * (0.75 + 0.35 * v) + wig, x = Math.sin(f.a) * r + Math.cos(f.a) * w, z = Math.cos(f.a) * r - Math.sin(f.a) * w; let h = -9; for (const [a, b] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) h = Math.max(h, heightAt(x + a, z + b)); return V(x, Math.max(-0.1, h + 0.15 + 0.7 * (1 - (2 * u - 1) ** 2)), z); }, 3.2);
      glows.push([Math.sin(f.a) * (r1 - 4), 3, Math.cos(f.a) * (r1 - 4), 30, 0.5]); }
    for (const [x, z, y, w, nx, nz] of [[-21, -5.6, 11.5, 1.5, 0, 1], [21, -5.6, 11.5, 1.5, 0, 1], [-36.4, -30, 11, 1.7, -1, 0], [36.4, -30, 11, 1.7, 1, 0], [-26.2, -74, 20, 2, -1, 0], [26.2, -74, 20, 2, 1, 0]]) {
      ribbon(16, 6, (u, v) => { const s = (u - 0.5) * 2 * w * (1 + v * 0.35), o = 0.1 + 2.6 * Math.sqrt(v) + 0.5 * (1 - (2 * u - 1) ** 2); return V(x + nz * s + nx * o, y - v * v * (y + 0.4) - 0.0, z - nx * s + nz * o); }, 7);
      glows.push([x + nx * 3, 1.5, z + nz * 3, 13, 0.7]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aSpeed', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I);
    group.add(new THREE.Mesh(g, own(new THREE.ShaderMaterial({ uniforms: lavaU, vertexShader: FALL_VERT, fragmentShader: FALL_FRAG, side: THREE.DoubleSide }))));
  }

  /* ================= architecture kit ================= */
  const oct = (r0, r1, h) => flat(new THREE.CylinderGeometry(r1, r0, h, 8, 1).rotateY(Math.PI / 8).translate(0, h / 2, 0));
  function spire(b, x, y, z, r, h, o = {}) {
    const g = flat(lathe([[r * 1.18, 0], [r * 1.18, h * 0.02], [r * 0.95, h * 0.05], [r * 0.62, h * 0.3], [r * 0.34, h * 0.6], [r * 0.12, h * 0.9], [0.01, h]], 8)); put(b, g, x, y, z, { ry: Math.PI / 8, c: o.c || col(0.8) });
    if (r > 0.9) for (let e = 0; e < 8; e++) for (let k = 1; k < 7; k++) { const t = k / 7.5, a = (e / 8) * Math.PI * 2 + Math.PI / 8, rr = r * lerp(0.9, 0.12, Math.pow(t, 0.75)); put(b, bb(0.16 * r, 0.3 * r, 0.34 * r, 0.03), x + Math.sin(a) * rr, y + h * (0.05 + t * 0.85), z + Math.cos(a) * rr, { ry: a, rx: -0.6, s: 1 - t * 0.55, c: col(0.85) }); }
    put('metal', lathe([[0.05, 0], [0.09, 0.3], [0.2, 0.5], [0.09, 0.72], [0.05, 0.9], [0.0, 2.1]], 8), x, y + h - 0.4, z, { s: Math.max(0.5, r * 0.5) });
  }
  function pinnacle(x, y, z, s) { put('trim', bb(1, 1.6, 1, 0.08), x, y + 0.8 * s, z, { s }); for (let k = 0; k < 4; k++) put('trim', prism([[-0.55, 0], [0.55, 0], [0, 0.95]], 0.14), x + Math.sin(k * Math.PI / 2) * 0.5 * s, y + 1.5 * s, z + Math.cos(k * Math.PI / 2) * 0.5 * s, { ry: k * Math.PI / 2, s }); spire('trim', x, y + 1.6 * s, z, 0.42 * s, 3.4 * s); }
  /** Stepped gothic buttress leaning on a wall. normal = outward direction (yaw). */
  function buttress(x, z, y0, y1, w, d, yaw, top = true) {
    const H = y1 - y0, sx = Math.sin(yaw), cz = Math.cos(yaw); let y = y0;
    [[0.42, 1], [0.33, 0.7], [0.25, 0.42]].forEach(([f, k], i) => { const h = H * f, dd = d * k; put('brick', bb(w, h, dd, 0.08), x + sx * dd / 2, y + h / 2, z + cz * dd / 2, { ry: yaw }); const nd = [0.7, 0.42, 0.1][i] * d, sl = (dd - nd) * 1.15; put('trim', prism([[0, 0], [dd + 0.12, 0], [dd + 0.12, 0.18], [nd, sl + 0.18], [0, sl + 0.18]], w + 0.16), x, y + h, z, { ry: yaw - Math.PI / 2 }); y += h; });
    const hx = Math.abs(cz) > 0.5 ? w / 2 : d / 2, hz = Math.abs(cz) > 0.5 ? d / 2 : w / 2; colliders.push(makeBox(x + sx * d / 2, y0 + H * 0.21, z + cz * d / 2, hx, H * 0.21, hz, 0, { surface: 'stone' }));
    if (top) pinnacle(x + sx * d * 0.25, y1 - H * 0.02, z + cz * d * 0.25, Math.min(1.5, w));
  }
  function windowAt(x, y, z, w, hs, yaw, depth = 0.45, bars = true) {
    const sx = Math.sin(yaw), cz = Math.cos(yaw); put('trim', archRing(w, hs, w * 0.16, depth), x, y, z, { ry: yaw }); put('trim', archRing(w * 1.32, hs, w * 0.09, depth * 0.55), x, y, z, { ry: yaw });
    put('trim', bb(w * 1.7, 0.35, depth * 1.5, 0.06), x, y - 0.15, z, { ry: yaw }); const sh = new THREE.ShapeGeometry(new THREE.Shape(archPts(w, hs).map((q) => new THREE.Vector2(...q))), 6); put('glass', sh, x + sx * 0.05, y, z + cz * 0.05, { ry: yaw, c: [1, 1, 1] });
    if (bars) { put('metal', bb(w * 0.07, hs + w * 0.8, 0.12, 0.02), x + sx * 0.1, y + (hs + w * 0.8) / 2, z + cz * 0.1, { ry: yaw }); for (let k = 1; k < 4; k++) put('metal', bb(w, 0.07, 0.1, 0.02), x + sx * 0.1, y + (hs * k) / 3.2, z + cz * 0.1, { ry: yaw }); if (w > 1.7) for (const s of [-1, 1]) put('trim', archRing(w * 0.4, hs * 0.96, w * 0.04, 0.2, 0.02), x + sx * 0.12 + cz * s * w * 0.25, y, z + cz * 0.12 - sx * s * w * 0.25, { ry: yaw }); }
  }
  /** Rows of slightly proud stones break up big wall planes. */
  function dress(x0, z0, x1, z1, y0, y1, yaw, dens = 0.16) {
    const L = Math.hypot(x1 - x0, z1 - z0), sx = Math.sin(yaw), cz = Math.cos(yaw);
    for (let y = y0 + 0.4; y < y1 - 0.4; y += 0.8) for (let s = 0.8; s < L - 0.8; s += 1.5) { if (R() > dens) continue; const t = (s + (Math.round(y / 0.8) & 1) * 0.7) / L, w = 0.8 + R() * 0.7, d = 0.16 + R() * 0.16; put('brick', bb(1, 0.72, 0.3, 0.05), lerp(x0, x1, t) + sx * (d / 2 - 0.09), y, lerp(z0, z1, t) + cz * (d / 2 - 0.09), { ry: yaw, s: [w, 1, d / 0.3 + 0.5], c: col(0.7 + R() * 0.55) }); }
  }
  function course(x0, x1, z0, z1, y, out = 0.25, h = 0.45, b = 'trim') { put(b, bb(x1 - x0 + out * 2, h, z1 - z0 + out * 2, 0.12), (x0 + x1) / 2, y, (z0 + z1) / 2, {}); }
  /** Crenellated parapet along an axis aligned line; `skip` lists [from,to] openings along it. */
  function parapet(x0, z0, x1, z1, y, { skip = [], h = 0.85, t = 0.7, ruin = 0.1, inY = 0.35 } = {}) {
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1), a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1), f = alongX ? z0 : x0;
    const segs = []; let c = a0; for (const [s, e] of skip.sort((a, b) => a[0] - b[0])) { if (s > c) segs.push([c, s]); c = Math.max(c, e); } if (c < a1) segs.push([c, a1]);
    const bx = (u0, u1, v0, v1, w, b, so = true) => (alongX ? block(b, u0, u1, v0, v1, f - w / 2, f + w / 2, { solid: so, bevel: 0.07 }) : block(b, f - w / 2, f + w / 2, v0, v1, u0, u1, { solid: so, bevel: 0.07 }));
    for (const [s, e] of segs) { const L = e - s; bx(s, e, y - inY, y + h, t, 'brick'); bx(s, e, y + h - 0.02, y + h + 0.13, t + 0.16, 'trim', false); const n = Math.max(1, Math.round(L / 2.1)), w = (L / n) * 0.56; for (let i = 0; i < n; i++) { if (R() < ruin) continue; const m = s + (i + 0.5) * (L / n), mh = 0.95 + (R() < 0.12 ? -0.4 : 0); bx(m - w / 2, m + w / 2, y + h + 0.1, y + h + mh, t, 'brick'); if (mh > 0.9) { put('trim', prism([[-t / 2 - 0.1, 0], [t / 2 + 0.1, 0], [t / 2 + 0.1, 0.1], [0, 0.42], [-t / 2 - 0.1, 0.1]], w + 0.14), alongX ? m : f, y + h + mh, alongX ? f : m, { ry: alongX ? Math.PI / 2 : 0 }); } } }
  }
  function corbels(x0, z0, x1, z1, y, yaw, d = 0.7, step = 1.4) { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / step), g = prism([[0, 0], [d, 0], [d, -0.3], [d * 0.62, -0.55], [d * 0.55, -0.85], [d * 0.15, -1.15], [0, -1.5]], 0.5); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; put('trim', g, lerp(x0, x1, t), y, lerp(z0, z1, t), { ry: yaw - Math.PI / 2 }); } }
  /** Octagonal tower with courses, slit windows, corbelled crown and spire. */
  function tower(x, z, r, y0, y1, { spireH = 14, solidFrom = y0, windows = true, base = true, corbelled = 0 } = {}) {
    const H = y1 - y0; put('brick', oct(r, r * 0.97, H), x, y0, z, {}); if (base) put('trim', oct(r * 1.18, r * 1.02, 2.2), x, y0, z);
    if (corbelled) { put('trim', flat(lathe([[0.05, 0], [r * 0.35, 0.5], [r * 0.5, 1.2], [r * 0.8, corbelled * 0.6], [r * 1.02, corbelled]], 8)), x, y0 - corbelled, z, { ry: Math.PI / 8 }); }
    for (let e = 0; e < 8; e++) { const a = (e / 8) * Math.PI * 2 + Math.PI / 8; put('trim', bb(0.42, H, 0.42, 0.06), x + Math.sin(a) * r * 0.985, y0 + H / 2, z + Math.cos(a) * r * 0.985, { ry: a + Math.PI / 4 }); }
    for (let y = y0 + 6; y < y1 - 2; y += 7) put('trim', oct(r * 1.05, r * 1.05, 0.4), x, y, z);
    if (windows) for (let y = y0 + 3, k = 0; y < y1 - 5; y += 7, k++) for (let e = k & 1; e < 8; e += 2) { const a = (e / 8) * Math.PI * 2, q = r * Math.cos(Math.PI / 8) * 0.98; windowAt(x + Math.sin(a) * q, y, z + Math.cos(a) * q, r * 0.2, 1.7, a, 0.3, false); }
    for (let e = 0; e < 16; e++) { const a = (e / 16) * Math.PI * 2, q = r * 0.95; put('trim', prism([[0, 0], [0.7, 0], [0.7, -0.35], [0.3, -0.9], [0, -1.3]], 0.45), x + Math.sin(a) * q, y1, z + Math.cos(a) * q, { ry: a - Math.PI / 2 }); }
    put('trim', oct(r * 1.2, r * 1.2, 0.5), x, y1, z); put('brick', oct(r * 1.14, r * 1.14, 1), x, y1 + 0.5, z);
    for (let e = 0; e < 16; e++) { const a = ((e + 0.5) / 16) * Math.PI * 2, q = r * 1.06; put('brick', bb(r * 0.27, 1, 0.5, 0.06), x + Math.sin(a) * q, y1 + 1.95, z + Math.cos(a) * q, { ry: a }); put('trim', bb(r * 0.33, 0.18, 0.64, 0.05), x + Math.sin(a) * q, y1 + 2.5, z + Math.cos(a) * q, { ry: a }); }
    if (spireH) { put('brick', oct(r * 0.86, r * 0.84, 3), x, y1 + 1, z); spire('trim', x, y1 + 4, z, r * 0.86, spireH); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; pinnacle(x + Math.sin(a) * r * 1.02, y1 + 1.3, z + Math.cos(a) * r * 1.02, 0.8); } }
    colliders.push(makeCyl(x, (solidFrom + y1 + 3) / 2, z, r * 0.98, (y1 + 3 - solidFrom) / 2, { surface: 'stone' }));
  }
  function stairs(x0, x1, z0, dir, y0, rise, n, depth = 0.5, base = y0, axis = 'z', b = 'floor') { // each step reaches down to base
    for (let i = 0; i < n; i++) { const a = z0 + dir * i * depth, c = a + dir * (depth + 0.06), y = y0 + rise * (i + 1), lo = Math.max(base, y - 1.6); const q = [Math.min(a, c), Math.max(a, c)];
      if (axis === 'z') { block(b, x0, x1, lo, y, q[0], q[1], { bevel: 0.05 }); if (lo > base) solid(x0, x1, base, lo, q[0], q[1]); } else { block(b, q[0], q[1], lo, y, x0, x1, { bevel: 0.05 }); if (lo > base) solid(q[0], q[1], base, lo, x0, x1); } }
  }
  function arcade(axis, a0, a1, f0, f1, y0, y1, n, pier = 1.2) { // wall of pointed arches carrying a walkway
    const L = a1 - a0, bay = L / n, w = bay - pier, hs = Math.max(0.5, y1 - y0 - w * 0.87 - 1), pts = [[0, y1 - y0], [0, 0]];
    for (let i = 0; i < n; i++) { const c = (i + 0.5) * bay, ap = archPts(w, hs).reverse(); for (const [x, y] of ap) pts.push([c + x, y]); }
    pts.push([L, 0], [L, y1 - y0]); const g = prism(pts, f1 - f0, 0.05); axis === 'z' ? put('brick', g, (f0 + f1) / 2, y0, a0, { ry: -Math.PI / 2 }) : put('brick', g, a0, y0, (f0 + f1) / 2, {});
    for (let i = 0; i < n; i++) for (const s of [f0 - 0.02, f1 + 0.02]) { const c = a0 + (i + 0.5) * bay; axis === 'z' ? put('trim', archRing(w - 0.1, hs, 0.35, 0.3), s, y0, c, { ry: Math.PI / 2 }) : put('trim', archRing(w - 0.1, hs, 0.35, 0.3), c, y0, s, {}); }
    for (let i = 0; i <= n; i++) { const c0 = a0 + i * bay - pier / 2, p0 = Math.max(a0, c0), p1 = Math.min(a1, c0 + pier); axis === 'z' ? solid(f0, f1, y0, y1, p0, p1) : solid(p0, p1, y0, y1, f0, f1); }
    axis === 'z' ? solid(f0, f1, y1 - 1, y1, a0, a1) : solid(a0, a1, y1 - 1, y1, f0, f1);
  }

  /* ---- chains ---- */
  const links = [], linkGeo = own(new THREE.TorusGeometry(0.17, 0.05, 5, 8).scale(0.78, 1.35, 1)), LS = 0.33;
  function chain(a, b, sag = 0, s = 1) {
    const L = a.distanceTo(b) + sag * 0.9, n = Math.max(2, Math.round(L / (LS * s))), pt = (t) => V(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - sag * 4 * t * (1 - t), lerp(a.z, b.z, t)), up = V(0, 1, 0);
    for (let i = 0; i < n; i++) { const p = pt((i + 0.5) / n), d = pt(Math.min(1, (i + 1) / n)).sub(pt(i / n)).normalize(); const q = new THREE.Quaternion().setFromUnitVectors(up, d).multiply(new THREE.Quaternion().setFromAxisAngle(up, (i & 1) * Math.PI / 2 + 0.3)); links.push(new THREE.Matrix4().compose(p, q, V(s, s, s))); }
  }
  /* ---- braziers ---- */
  const brz = [], flames = [];
  function brazier(x, y, z, s = 1, light = 1, solidB = true) {
    brz.push(xf(x, y, z, s, s, s, R() * 6)); flames.push([x, y + 1.32 * s, z, 1.15 * s, 1.9 * s]); glows.push([x, y + 2 * s, z, 5.5 * s, 0.42]);
    if (light) fires.push([x, y + 2.1 * s, z, light]); if (solidB) colliders.push(makeCyl(x, y + 0.75 * s, z, 0.5 * s, 0.75 * s, { surface: 'metal' }));
  }
  /* ---- banners ---- */
  const banners = []; const banner = (x, y, z, w, h, yaw) => { banners.push(xf(x + Math.sin(yaw) * 0.35, y, z + Math.cos(yaw) * 0.35, w, h, 1, yaw)); put('metal', new THREE.CylinderGeometry(0.06, 0.06, w + 0.6, 8).rotateZ(Math.PI / 2), x + Math.sin(yaw) * 0.35, y, z + Math.cos(yaw) * 0.35, { ry: yaw }); for (const s of [-1, 1]) put('metal', new THREE.ConeGeometry(0.12, 0.35, 8).rotateZ(-s * Math.PI / 2), x + Math.sin(yaw) * 0.35 + Math.cos(yaw) * s * (w / 2 + 0.45), y, z + Math.cos(yaw) * 0.35 - Math.sin(yaw) * s * (w / 2 + 0.45), { ry: yaw }); };
  /* ---- climb walls ---- */
  const runeStrips = [];
  function climbWall(x, y, z, w, h, yaw) {
    const n = V(Math.sin(yaw), 0, Math.cos(yaw)), t = V(Math.cos(yaw), 0, -Math.sin(yaw)); climbs.push({ center: V(x, y, z), width: w, height: h, normal: n });
    const at = (s, yy, o) => [x + t.x * s + n.x * o, y + yy, z + t.z * s + n.z * o];
    for (const s of [-1, 1]) { put('trim', bb(0.7, h + 0.5, 0.5, 0.08), ...at(s * (w / 2 + 0.45), h / 2 - 0.25, 0.05), { ry: yaw }); runeStrips.push(xf(...at(s * (w / 2 + 0.45), h / 2, 0.315), 0.5, h * 0.94, 1, yaw)); put('metal', lathe([[0.02, 0], [0.16, 0.05], [0.16, 0.2], [0.05, 0.3], [0, 0.32]], 8), ...at(s * (w / 2 - 0.35), h - 0.35, 0), { ry: yaw, rx: Math.PI / 2 }); chain(V(...at(s * (w / 2 - 0.35), h - 0.2, 0.22)), V(...at(s * (w / 2 - 0.35), 0.1, 0.22)), 0, 1.15); }
    for (let k = 0.45; k < h - 0.1; k += 0.58) { put('metal', new THREE.CylinderGeometry(0.055, 0.055, w - 0.45, 8).rotateZ(Math.PI / 2), ...at(0, k, 0.2), { ry: yaw }); for (const s of [-0.28, 0.28]) put('hot', new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8).rotateZ(Math.PI / 2), ...at(s * w * 0.55, k, 0.212), { ry: yaw }); }
    put('trim', bb(w + 1.7, 0.3, 0.5, 0.08), ...at(0, h - 0.17, -0.05), { ry: yaw });
  }

  /* ================= the ascent ================= */
  // --- quay on the shore, ruined
  block('floor', -3, 3, 0.5, 4.5, 64, 69.5, { bevel: 0.14 }); course(-3, 3, 64, 69.5, 4.1, 0.18, 0.35);
  for (const s of [-1, 1]) { block('brick', s * 3.6 - 0.6, s * 3.6 + 0.6, 1, 5.7, 64.2, 65.4); pinnacle(s * 3.6, 5.7, 64.8, 0.62); brazier(s * 3.7, 4.35, 71, 0.9, 1.2); }
  brazier(4.2, heightAt(4.2, 86.5), 86.5, 1, 1.35); brazier(12.8, heightAt(12.8, 77), 77, 1, 1.35);
  for (const [x, z, yw] of [[-4.6, 86, 0.25], [13.6, 82, -0.5], [4.6, 71.5, 0.1], [-5.4, 70.5, 0.2], [-9.5, 36, 0], [9.5, 36, 0]]) { const y = heightAt(x, z) - 0.3; put('metal', new THREE.CylinderGeometry(0.07, 0.1, 7.2, 10), x, y + 3.6, z); put('metal', new THREE.ConeGeometry(0.16, 0.7, 8), x, y + 7.5, z); put('trim', oct(0.55, 0.4, 0.7), x, y, z); banner(x - Math.sin(yw) * 0.2, y + 6.7, z - Math.cos(yw) * 0.2, 1.5, 4.2, yw); colliders.push(makeCyl(x, y + 3.5, z, 0.3, 3.5, { surface: 'metal' })); }
  // --- basalt stepping columns over the lava river (top = standable)
  const STEPS = [[1.7, 60.5, 4.9, 1.95], [-1.7, 55.8, 5.4, 1.95], [1.4, 50.7, 5.8, 2.4], [-1.9, 45.7, 6.3, 1.95], [0.8, 41.4, 6.8, 1.95]];
  const cols = [], colTint = []; const addCol = (x, z, top, r, bottom = -3, sol = true) => { const h = top - bottom; cols.push(xf(x, bottom, z, r, h, r, 0)); const v = (Math.hypot(x, z) > 98 ? 0.27 : 0.42) + R() * 0.22; colTint.push(new THREE.Color(v * 1.03, v * 0.97, v * 0.96)); if (sol) colliders.push(makeCyl(x, (top + bottom) / 2, z, r * 0.92, h / 2, { surface: 'stone' })); };
  for (const [x, z, y, r] of STEPS) { addCol(x, z, y, r); for (let k = 0; k < 6; k++) if (R() < 0.75) { const a = (k + 0.5) * Math.PI / 3 + Math.PI / 6 + Math.PI / 6, d = r * 0.866 + 0.72; addCol(x + Math.sin(a) * d, z + Math.cos(a) * d, y - 1.7 - R() * 2.6, 0.82); } }
  // --- landing on the far bank
  block('floor', -4, 4, 2, 7, 35, 38.6, { bevel: 0.14 }); block('floor', -3, 3, 6.4, 7.02, 18, 35, { bevel: 0.05 });
  for (const s of [-1, 1]) { brazier(s * 4.8, 6.9, 34.5, 1, 1.2); }
  // --- barbican with the first climb
  block('brick', -9, 9, 0, 16, 8, 18, { bevel: 0.1 }); course(-9, 9, 8, 18, 15.4, 0.3, 0.5); course(-9, 9, 8, 18, 8, 0.35, 0.6); block('floor', -8.9, 8.9, 15.9, 16.02, 8.1, 17.9, { bevel: 0.02, solid: false });
  dress(-9, 18, 9, 18, 7, 15, 0, 0.13); dress(9, 18, 9, 8, 3, 15, Math.PI / 2, 0.15); dress(-9, 18, -9, 8, 3, 15, -Math.PI / 2, 0.15);
  climbWall(0, 7, 18, 4, 9, 0); parapet(-9, 17.6, 9, 17.6, 16, { skip: [[-2.6, 2.6]] }); parapet(-8.6, 8, -8.6, 17.2, 16); parapet(8.6, 8, 8.6, 17.2, 16); parapet(-9, 8.4, 9, 8.4, 16, { skip: [[-3.4, 3.4]] });
  for (const s of [-1, 1]) { buttress(s * 7.6, 18, 6.4, 15.6, 1.5, 1.7, 0); banner(s * 4.6, 14.6, 18, 2, 6, 0); brazier(s * 3.6, 7, 21, 1, 1.3); brazier(s * 7.4, 16, 9.8, 0.9, 1); corbels(s > 0 ? 9 : -9, 18, s > 0 ? 9 : -9, 8, 15.2, s * Math.PI / 2, 0.6); }
  // --- drawbridge on chains
  for (let i = 0; i < 15; i++) { const z = 8.1 - i * 0.9; put('wood', bb(5.2 + (R() - 0.5) * 0.35, 0.22, 0.86, 0.05), (R() - 0.5) * 0.12, 15.9, z - 0.4, { rz: (R() - 0.5) * 0.012, c: col(0.8 + R() * 0.4) }); }
  for (const s of [-1, 0, 1]) put('wood', bb(0.4, 0.5, 13.6, 0.05), s * 2.1, 15.55, 1.3); for (const s of [-1, 1]) { put('metal', bb(0.18, 0.34, 13.4, 0.04), s * 2.55, 16.02, 1.3); for (let k = 0; k < 6; k++) put('metal', new THREE.SphereGeometry(0.13, 8, 6), s * 2.62, 16.12, 7 - k * 2.3); chain(V(s * 2.6, 16.2, 6.4), V(s * 4.1, 28.5, -4.3), 0.5, 1.7); }
  solid(-2.6, 2.6, 15.3, 16.01, -5.6, 8.2, { surface: 'wood' });
  // --- fortress plateau
  block('brick', -30, 30, 0, 16, -50, -9, { bevel: 0.05 }); block('floor', -30, 30, 15.8, 16.02, -50, -8.9, { solid: false, bevel: 0.02 });
  for (let z = -13; z > -42; z -= 0) { for (let x = -29; x < 29.5; x += 3.05 + R() * 0.4) { const w = 2.6 + R() * 0.4; put('floor', bb(2.9, 0.12, 2.5, 0.05), x + 1, 16.0, z - 1, { s: [w / 2.9, 1, 1], ry: (R() - 0.5) * 0.02, c: col(0.75 + R() * 0.55) }); } z -= 2.62; }
  block('brick', -5, 5, 6, 16, -9.1, -5.4, { bevel: 0.08 }); block('floor', -3.5, 3.5, 15.9, 16.02, -9.1, -5.4, { solid: false, bevel: 0.02 });
  // --- curtain walls
  const curtain = (x0, x1, z0, z1, top) => { block('brick', x0, x1, -2, top, z0, z1, { bevel: 0.1 }); course(x0, x1, z0, z1, top - 1, 0.22, 0.4); course(x0, x1, z0, z1, 14.5, 0.3, 0.5); block('floor', x0 + 0.1, x1 - 0.1, top - 0.1, top + 0.02, z0 + 0.1, z1 - 0.1, { solid: false, bevel: 0.02 }); };
  curtain(-34, -30, -50, -10, 24); curtain(30, 34, -50, -10, 24); curtain(-34, -5, -10, -6, 24); curtain(5, 34, -10, -6, 24);
  parapet(-34, -6.4, -13, -6.4, 24); parapet(13, -6.4, 34, -6.4, 24); parapet(-33.6, -44, -33.6, -14, 24); parapet(33.6, -44, 33.6, -14, 24);
  corbels(-34, -6, -13, -6, 23.6, 0); corbels(13, -6, 34, -6, 23.6, 0); corbels(-34, -50, -34, -10, 23.6, -Math.PI / 2); corbels(34, -50, 34, -10, 23.6, Math.PI / 2);
  dress(-34, -6, -13, -6, 3, 22, 0); dress(13, -6, 34, -6, 3, 22, 0); dress(-34, -50, -34, -6, 3, 22, -Math.PI / 2); dress(34, -50, 34, -6, 3, 22, Math.PI / 2); dress(-30, -42, -30, -10, 16.5, 23, Math.PI / 2, 0.1); dress(30, -42, 30, -10, 16.5, 23, -Math.PI / 2, 0.1);
  for (const x of [-26.5, -16, 16, 26.5]) buttress(x, -6, 0, 22, 1.8, 2.6, 0); for (const s of [-1, 1]) for (const z of [-20, -38]) buttress(s * 34, z, 0, 22, 1.8, 2.6, s * Math.PI / 2);
  for (const x of [-21, 21]) { put('trim', archRing(2.6, 1.2, 0.5, 1.1), x, 10.4, -6, {}); windowAt(x, 16.5, -6, 1.5, 3, 0); banner(x > 0 ? 29.5 : -29.5, 21.5, -6, 2.2, 7, 0); }
  for (const [x, z, yw] of [[-34, -30, -Math.PI / 2], [34, -30, Math.PI / 2]]) put('trim', archRing(2.8, 1.2, 0.5, 1), x, 9.8, z, { ry: yw });
  for (const [x, z] of [[-33, -9], [33, -9], [-33, -47], [33, -47]]) tower(x, z, 4.4, -2, 32, { spireH: 15 });
  // --- great gate
  { const o = [[-5, 0], [-5, 19], [5, 19], [5, 0], ...archPts(7, 6)]; put('brick', prism(o, 9, 0.06), 0, 16, -9); solid(-5, -3.5, 14, 28, -13.5, -4.5); solid(3.5, 5, 14, 28, -13.5, -4.5); solid(-5, 5, 27.5, 35, -13.5, -4.5);
    for (const z of [-4.45, -13.55]) { put('trim', archRing(7, 6, 0.55, 0.7), 0, 16, z); put('trim', archRing(8.1, 6, 0.4, 0.4), 0, 16, z); } put('trim', archRing(7.6, 6, 0.2, 1.1), 0, 16, -4.4);
    put('trim', prism([[-6, 0], [6, 0], [0, 9]], 1), 0, 35, -4.9); put('brick', prism([[-5.2, 0], [5.2, 0], [0, 7.6]], 1.4), 0, 35.1, -4.9); for (let k = 1; k < 8; k++) for (const s of [-1, 1]) put('trim', bb(0.45, 0.6, 0.5, 0.08), s * (6 - k * 0.74), 35.3 + k * 1.12, -4.9, { rz: s * 0.5 }); pinnacle(0, 43, -4.9, 1.1);
    rose(0, 31.6, -4.42, 2, 0, 8); }
  for (const s of [-1, 1]) { tower(s * 9.2, -9.2, 4.7, -2, 37, { spireH: 18 }); brazier(s * 4.1, 16, -2.9, 0.01, 0, false); banner(s * 9.2, 31.5, -4.65, 2.6, 9.5, 0); }
  brz.splice(-2); flames.splice(-2); glows.splice(-2);
  for (let k = -3; k <= 3; k++) { put('metal', bb(0.2, 5.4, 0.2, 0.04), k * 0.98, 26.6, -7.4); put('metal', new THREE.ConeGeometry(0.2, 0.7, 6).rotateX(Math.PI), k * 0.98, 23.7, -7.4); } for (let k = 0; k < 4; k++) put('metal', bb(6.6, 0.18, 0.24, 0.04), 0, 24.6 + k * 1.2, -7.4);
  for (const s of [-1, 1]) { // open door leaves lying along the passage
    put('wood', bb(0.3, 7.4, 3.2, 0.05), s * 3.28, 19.7, -11.6); for (let k = 0; k < 4; k++) put('metal', bb(0.38, 0.3, 3.24, 0.04), s * 3.26, 17 + k * 1.8, -11.6); for (let k = 0; k < 16; k++) put('metal', new THREE.SphereGeometry(0.1, 6, 5), s * 3.04, 17 + (k >> 2) * 1.8, -10.4 - (k & 3) * 0.8); solid(s > 0 ? 3.1 : -3.5, s > 0 ? 3.5 : -3.1, 16, 23.4, -13.2, -10); }
  function rose(x, y, z, r, yaw, n = 12) { const g = new THREE.CircleGeometry(r, 40); put('glass', g, x, y, z + 0.06, { c: [1, 1, 1] }); for (const [k, t] of [[1.06, 0.13], [0.62, 0.06], [0.26, 0.07]]) put('trim', new THREE.TorusGeometry(r * k, r * t, 8, 40), x, y, z + 0.1); put('trim', new THREE.TorusGeometry(r * 1.24, r * 0.05, 8, 40), x, y, z + 0.05); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; put('trim', bb(r * 0.055, r * 0.75, r * 0.1, 0.02), x + Math.sin(a) * r * 0.62, y + Math.cos(a) * r * 0.62, z + 0.12, { rz: -a }); const b = a + Math.PI / n; put('trim', new THREE.TorusGeometry(r * 0.14, r * 0.025, 6, 14), x + Math.sin(b) * r * 0.82, y + Math.cos(b) * r * 0.82, z + 0.12); } }
  // --- courtyard: statues, braziers, stair to the terrace
  block('brick', -30, 30, 14, 22, -50, -42, { bevel: 0.08 }); course(-30, 30, -50, -42, 21.6, 0.15, 0.4); block('floor', -29.9, 29.9, 21.9, 22.02, -49.9, -42.1, { solid: false, bevel: 0.02 }); dress(-30, -42, 30, -42, 16.3, 21, 0, 0.12);
  stairs(-6, 6, -32, -1, 16, 0.3, 20, 0.5, 15.8); for (const s of [-1, 1]) { block('brick', s * 6.7 - 0.7, s * 6.7 + 0.7, 15, 18.4, -36.5, -31.4); block('trim', s * 6.7 - 0.85, s * 6.7 + 0.85, 18.3, 18.6, -36.6, -31.2); block('brick', s * 6.7 - 0.7, s * 6.7 + 0.7, 15, 22, -42, -36.5); brazier(s * 6.7, 18.6, -32.2, 0.95, 1.4); }
  parapet(-30, -42.4, 30, -42.4, 22, { skip: [[-7.4, 7.4]] });
  for (const x of [-24, -14, 14, 24]) { windowAt(x, 16.8, -42, 1.6, 2.4, 0); } for (const x of [-19, 19]) banner(x, 21.3, -42, 1.8, 4.6, 0);
  for (const [x, z] of [[-9.5, -16.5], [9.5, -16.5], [-20, -28], [20, -28]]) brazier(x, 16, z, 1.1, 1.4);
  // --- bastion + second climb
  block('brick', -24, 24, 0, 32, -96, -50, { bevel: 0.1 }); block('floor', -23.9, 23.9, 31.9, 32.02, -95.9, -50.1, { solid: false, bevel: 0.02 }); course(-24, 24, -96, -50, 31.3, 0.3, 0.5); course(-24, 24, -96, -50, 23.2, 0.2, 0.4);
  dress(-24, -50, 24, -50, 22.5, 31, 0, 0.13); dress(-24, -96, -24, -50, 4, 31, -Math.PI / 2, 0.12); dress(24, -96, 24, -50, 4, 31, Math.PI / 2, 0.12);
  climbWall(-10, 22, -50, 4, 10, 0); parapet(-24, -50.4, 24, -50.4, 32, { skip: [[-12.6, -7.4], [-21.1, -16.9]] }); parapet(-23.6, -96, -23.6, -51, 32); parapet(23.6, -96, 23.6, -51, 32); parapet(-24, -95.6, 24, -95.6, 32);
  corbels(-24, -96, -24, -50, 31, -Math.PI / 2); corbels(24, -96, 24, -50, 31, Math.PI / 2);
  for (const s of [-1, 1]) for (const z of [-60, -70, -80, -90]) buttress(s * 24, z, 0, 30, 1.9, 2.8, s * Math.PI / 2); for (const x of [2, 12, 22]) buttress(x, -50, 22, 31, 1.4, 1.1, 0, false);
  for (const x of [-15.6, 7, 17]) banner(x, 30.5, -50, 2, 6.5, 0); brazier(-13.6, 22, -47.6, 1, 1.4); brazier(-6.4, 22, -47.6, 1, 0); brazier(14, 22, -47, 1, 1.2); brazier(-4, 32, -52.2, 0.9, 1.2);
  // --- the keep
  block('brick', -17, 17, 30, 61.8, -89, -55, { bevel: 0.12 }); solid(-17, 17, 61, 62, -89, -55); block('floor', -17, 17, 61.7, 62.0, -89, -55, { solid: false, bevel: 0.04 });
  for (const y of [38.5, 48, 57]) course(-17, 17, -89, -55, y, 0.16, 0.4); course(-17, 17, -89, -55, 61, 0.35, 0.7);
  dress(-17, -55, 17, -55, 33, 60, 0, 0.12); dress(-17, -89, -17, -55, 33, 60, -Math.PI / 2, 0.13); dress(17, -89, 17, -55, 33, 60, Math.PI / 2, 0.13); dress(-17, -89, 17, -89, 33, 60, Math.PI, 0.13);
  rose(0, 45.6, -55, 4.3, 0, 12); { put('trim', archRing(4.4, 3.4, 0.6, 1), 0, 32, -55); put('trim', archRing(5.6, 3.4, 0.35, 0.6), 0, 32, -55); put('wood', new THREE.ShapeGeometry(new THREE.Shape(archPts(4.4, 3.4).map((q) => new THREE.Vector2(...q)))), 0, 32, -54.93); for (let k = 0; k < 3; k++) put('metal', bb(4.2, 0.26, 0.1, 0.03), 0, 33 + k * 1.3, -54.88); put('metal', bb(0.14, 6.6, 0.1, 0.03), 0, 35.3, -54.88); }
  for (const x of [-10.5, 10.5]) windowAt(x, 35.5, -55, 2.4, 7.5, 0); windowAt(13, 49.5, -55, 2.2, 4.5, 0); windowAt(-13.5, 55.4, -55, 1.3, 2.6, 0); windowAt(-3, 55.4, -55, 1.3, 2.6, 0);
  for (const z of [-60, -66, -72, -78, -84]) { windowAt(17, 50, z, 2, 6.2, Math.PI / 2); windowAt(-17, 34.5, z, 2, 6, -Math.PI / 2); } for (const x of [-12, -6, 0, 6, 12]) { windowAt(x, 51, -89, 2, 5.6, Math.PI); windowAt(x, 33.5, -89, 1.8, 2.6, Math.PI); }
  // spiral: east flight, up to 40
  stairs(17, 21, -57, -1, 32, 8 / 26, 26, 0.5, 31.9); block('floor', 17, 21, 38.9, 40, -76, -70, { bevel: 0.1 }); arcade('z', -76, -70, 17, 21, 32, 38.95, 1, 1.4);
  // broken corner and piers along the north face
  const slab = (x0, x1, y, z0, z1) => { block('floor', x0, x1, y - 0.7, y, z0, z1, { bevel: 0.12 }); };
  arcade('z', -93, -78.8, 17, 21, 32, 39.95, 2, 1.4); slab(17, 21, 40.6, -93, -78.8); slab(12, 17.05, 40.6, -93, -89); block('brick', 12, 14, 32, 39.95, -93, -89); corbels(12, -93, 21, -93, 39.9, Math.PI, 0.5);
  for (const [x0, x1, y] of [[5.4, 9.2, 41.6], [-1.4, 2.5, 42.6]]) { slab(x0, x1, y, -93, -89); block('brick', x0 + 0.5, x1 - 0.5, 32, y - 0.65, -92.6, -89); block('trim', x0 + 0.2, x1 - 0.2, y - 1.3, y - 0.68, -92.85, -89, { solid: false }); block('trim', x0 + 0.3, x1 - 0.3, 32, 33, -92.8, -89); }
  arcade('x', -21, -4.2, -93, -89, 32, 42.95, 3, 1.4); slab(-9.6, -4.2, 43.6, -93, -89); stairs(-93, -89, -9.6, -1, 43.6, 0.3, 8, 0.5, 42.9, 'x'); slab(-21, -13.55, 46, -93, -89); block('brick', -21, -13.55, 42.9, 45.4, -93, -89, { bevel: 0.05 });
  // west flight 46 -> 54
  arcade('z', -89, -50, -21, -17, 32, 45.4, 6, 1.4); slab(-21, -17, 46, -89.05, -85.9); stairs(-21, -17, -86, 1, 46, 8 / 26, 26, 0.5, 45.35); arcade('z', -73, -50, -21, -17, 45.4, 53.35, 4, 1.2); slab(-21, -17, 54, -73.05, -50);
  parapet(-20.65, -72, -20.65, -50.3, 54, { t: 0.6, ruin: 0.25 });
  // balcony 54, third climb to the crown
  slab(-17.05, 9, 54, -55, -50); block('brick', -17, 9, 52.6, 53.4, -55, -50.3, { bevel: 0.05 }); { const br = prism([[0, 0], [4.6, 0], [4.6, -0.6], [3.4, -1.3], [2.2, -2.6], [1.1, -4.4], [0.5, -6.2], [0, -6.6]], 0.9, 0.06); for (const x of [-16, -11.2, -6.4, 6.4, 8.4]) put('trim', br, x, 52.65, -55, { ry: -Math.PI / 2 }); }
  parapet(-20.4, -50.35, 9, -50.35, 54, { ruin: 0.12, t: 0.6 }); parapet(8.7, -55, 8.7, -50.7, 54, { t: 0.6, ruin: 0 });
  climbWall(4, 54, -55, 4, 8, 0); brazier(7.4, 54, -52.6, 0.9, 1.4); brazier(-14.5, 54, -53.6, 0.9, 1.2); for (const x of [-8.6]) banner(x, 60.6, -55, 2, 5.6, 0); banner(12.2, 60.6, -55, 2.4, 9, 0);
  brazier(22.4, 32, -56.4, 1, 1.5); brazier(20.3, 40.6, -92.3, 0.85, 1.7); brazier(-20.3, 46, -92.3, 0.85, 1.7); brazier(-20.2, 54, -71.6, 0.7, 1.3); for (const z of [-63, -69, -83]) banner(17, 48.6, z, 1.6, 5.5, Math.PI / 2); for (const x of [-9, -3, 3, 9]) banner(x, 50.6, -89, 1.5, 5, Math.PI);
  // --- the crown: rooftop arena
  for (const [x, z] of [[-17, -55], [17, -55], [-17, -89], [17, -89]]) tower(x, z, 3, 60, 68.5, { spireH: 13, corbelled: 3, solidFrom: 59, windows: false, base: false });
  parapet(-14, -55.5, 14, -55.5, 62, { skip: [[1.4, 6.6]], h: 1 }); parapet(-14, -88.5, 14, -88.5, 62, { h: 1 }); parapet(-16.5, -86, -16.5, -58, 62, { h: 1 }); parapet(16.5, -86, 16.5, -58, 62, { h: 1 });
  corbels(-14, -89, 14, -89, 61.6, Math.PI); corbels(-17, -86, -17, -58, 61.6, -Math.PI / 2); corbels(17, -86, 17, -58, 61.6, Math.PI / 2);
  for (const [x, z] of [[-12.6, -60], [12.6, -60], [-12.6, -84], [12.6, -84]]) brazier(x, 62, z, 1.35, 1.8);
  for (const s of [-1, 1]) for (const [z, k] of [[-64, 1], [-72, 1.35], [-80, 1.15]]) put('obsidian', taperTube([V(0, -3, 0), V(1.7, 1, 0), V(3, 5.5, 0), V(2.7, 10.5, 0), V(0.4, 15.5, 0)], 1.15, 0.04, 22, 9, 1.25), s * 17.2, 60.5, z, { s: [s * k, k, k] });
  for (const [x, k] of [[-8, 1], [0, 1.6], [8, 1]]) put('obsidian', taperTube([V(0, -3, 0), V(0, 1, -1.7), V(0, 5.5, -3), V(0, 10.5, -2.7), V(0, 15.5, -0.4)], 1.15, 0.04, 22, 9, 1.25), x, 60.5, -89.2, { s: k });
  for (let i = 0; i < 90; i++) { const x = (R() * 2 - 1) * 15, z = -72 + (R() * 2 - 1) * 15; put('floor', bb(2.2, 0.08, 1.7, 0.03), Math.round(x / 2.3) * 2.3, 62.0 + R() * 0.02, Math.round(z / 1.8) * 1.8, { c: col(0.7 + R() * 0.6) }); }
  // --- wall-walk detour: optional climb to a chest
  climbWall(-30, 16, -29, 3.4, 8, Math.PI / 2);
  // --- giant anchor chains from the keep to the caldera
  chain(V(-19, 63, -87), V(-86, 40, -92), 9, 6); chain(V(19, 63, -87), V(88, 42, -90), 9, 6); chain(V(-19, 62, -57), V(-112, 36, -34), 12, 6); chain(V(19, 62, -57), V(113, 36, -30), 12, 6);

  /* ---- side island and its ferry stone ---- */
  block('floor', -24.5, -19.5, 1, 7.02, 25, 31, { bevel: 0.14 }); block('floor', -57, -52.2, 1, 7.02, 25, 31, { bevel: 0.14 }); brazier(-20.6, 7.02, 32.4, 0.8, 1.2); brazier(-58, 6.9, 32.6, 0.9, 1.4);
  const ferry = new THREE.Group(), ferryC = makeBox(-28, 6.6, 28, 2.2, 0.42, 2.2, 0, { dynamic: true, velocity: V(0, 0, 0), surface: 'stone' }); colliders.push(ferryC);
  { const b = new Bucket(), a = (g, x, y, z, o = {}) => b.add(g, xf(x, y, z, 1, 1, 1, o.ry || 0), o.c || [1, 1, 1]); a(bevelBox(4.4, 0.5, 4.4, 0.1), 0, 0.17, 0); a(bevelBox(4.7, 0.34, 4.7, 0.12), 0, -0.15, 0, { c: [0.7, 0.7, 0.7] }); a(bevelBox(3.4, 0.6, 3.4, 0.2), 0, -0.6, 0, { c: [0.7, 0.7, 0.7] }); a(rockGeo(4, 3, 0.35, 0.3).scale(1.5, 1.5, 1.5), 0, -1.3, 0, { c: [0.6, 0.6, 0.6] }); const m = new THREE.Mesh(b.geometry(), mats.trim); m.castShadow = m.receiveShadow = true; ferry.add(m); group.add(ferry); }
  // ruined shrine on the island
  for (let k = 0; k < 7; k++) { const a = k * 0.72 + 2.2, x = -65 + Math.sin(a) * 6.4, z = 28 + Math.cos(a) * 6.4, h = 2.4 + R() * 4; put('brick', oct(0.62, 0.55, h), x, 6.6, z); put('trim', oct(0.85, 0.7, 0.5), x, 6.6, z); if (h > 4) put('trim', oct(0.6, 0.9, 0.5), x, 6.6 + h, z); colliders.push(makeCyl(x, 6.6 + h / 2, z, 0.62, h / 2, { surface: 'stone' })); }
  // drowned tower on the eastern island
  tower(57, 30, 5, -3, 19, { spireH: 0 }); put('brick', oct(3.6, 3.2, 6), 66, -3, 22, { rz: 0.35 }); 

  /* ---- statues ---- */
  { const b = new Bucket(), a = (g, x, y, z, o = {}) => b.add(g, xf(x, y, z, ...(o.s ? (Array.isArray(o.s) ? o.s : [o.s, o.s, o.s]) : [1, 1, 1]), o.ry || 0, o.rx || 0, o.rz || 0), o.c || [1, 1, 1]);
    a(bevelBox(2.6, 0.5, 2.6, 0.1), 0, 0.25, 0); a(bevelBox(2.1, 1.5, 2.1, 0.08), 0, 1.2, 0); a(bevelBox(2.5, 0.35, 2.5, 0.12), 0, 2.05, 0);
    const robe = lathe([[0.02, 0], [1.02, 0], [1.0, 0.3], [0.86, 1.2], [0.72, 2.2], [0.6, 2.9], [0.55, 3.2], [0.72, 3.8], [0.78, 4.3], [0.6, 4.75], [0.28, 4.95], [0.2, 5.2]], 40), P = robe.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), an = Math.atan2(x, z), f = 1 + (0.09 * Math.sin(an * 11 + y * 0.7) + 0.05 * Math.sin(an * 5 + 1 + y)) * smoothstep(3.3, 1, y); P.setXYZ(i, x * f, y, z * f * 0.8); } robe.computeVertexNormals(); a(robe, 0, 2.2, 0);
    const cape = new THREE.CylinderGeometry(0.62, 1.25, 4.6, 26, 8, true, Math.PI * 0.55, Math.PI * 0.9), Q = cape.attributes.position; for (let i = 0; i < Q.count; i++) { const an = Math.atan2(Q.getX(i), Q.getZ(i)), y = Q.getY(i), f = 1 + 0.09 * Math.sin(an * 14 + y * 0.5) * smoothstep(2, -1, y); Q.setXYZ(i, Q.getX(i) * f * 1.05, y, Q.getZ(i) * f * 0.95 - 0.1); } cape.computeVertexNormals(); a(cape, 0, 4.5, 0);
    for (const s of [-1, 1]) { a(new THREE.SphereGeometry(0.46, 16, 10), s * 0.78, 6.55, 0, { s: [1, 0.8, 1.05] }); a(new THREE.ConeGeometry(0.13, 0.8, 8), s * 1.02, 7, 0, { rz: -s * 0.7 }); a(taperTube([V(s * 0.82, 6.45, 0), V(s * 1.0, 5.6, 0.25), V(s * 0.6, 5.0, 0.72), V(s * 0.12, 4.95, 0.95)], 0.29, 0.17, 12, 10), 0, 0, 0); a(new THREE.SphereGeometry(0.2, 10, 8), s * 0.09, 4.93 + s * 0.08, 0.96); a(taperTube([V(s * 0.26, 7.75, 0), V(s * 0.75, 8.0, -0.05), V(s * 0.95, 8.6, 0.1), V(s * 0.72, 9.15, 0.2)], 0.15, 0.02, 12, 8), 0, 0, 0); }
    a(lathe([[0.02, 1.02], [0.2, 0.95], [0.36, 0.68], [0.38, 0.35], [0.33, 0.05], [0.2, -0.1]], 18), 0, 7.05, 0.02, { s: [1, 1, 1.15] }); a(bevelBox(0.5, 0.07, 0.1, 0.02), 0, 7.5, 0.42, { c: [0.1, 0.1, 0.1] }); a(bevelBox(0.09, 0.62, 0.12, 0.03), 0, 7.42, 0.45);
    a(bevelBox(0.38, 3.0, 0.1, 0.045), 0, 3.35, 1.0); a(bevelBox(1.4, 0.18, 0.2, 0.06), 0, 4.75, 1.0); a(new THREE.CylinderGeometry(0.07, 0.07, 0.75, 8), 0, 5.15, 1.0); a(new THREE.SphereGeometry(0.15, 10, 8), 0, 5.6, 1.0);
    const list = [], st = (x, y, z, s, ry) => { list.push(xf(x, y, z, s, s, s, ry)); colliders.push(makeBox(x, y + 3.5 * s, z, 1.2 * s, 3.5 * s, 1.2 * s, ry, { surface: 'stone' })); };
    st(-9.5, 6.9, 28, 1, Math.PI / 2 * 0.6); st(9.5, 6.9, 28, 1, -Math.PI / 2 * 0.6); st(-14, 16, -24, 1.15, Math.PI / 2); st(14, 16, -24, 1.15, -Math.PI / 2); st(-14, 16, -34, 1.15, Math.PI / 2); st(14, 16, -34, 1.15, -Math.PI / 2); st(-22, 22, -47.4, 0.85, 0); st(20.5, 22, -47.6, 0.85, 0); st(-7.4, 62, -85.4, 1.05, 0); st(7.4, 62, -85.4, 1.05, 0); st(-13, 4.3, 73, 1.25, 1.9);
    inst(b.geometry(), mats.statue, list); }

  /* ---- hexagonal basalt columns ---- */
  {
    const quayClear = (x, z) => Math.abs(x) < 7.5 && z > 36 && z < 72, fortress = (x, z) => boxSd(x, z, 0, -53, 37, 46) < 0 || boxSd(x, z, 0, 13, 10.5, 6) < 0;
    const r0 = 1.05, dx = r0 * Math.sqrt(3), dz = r0 * 1.5; let n = 0;
    for (let j = -88; j <= 88; j++) for (let i = -72; i <= 72; i++) {
      const x = (i + (j & 1) * 0.5) * dx, z = j * dz, rr = Math.hypot(x, z); if (rr > 113 || n > 2500) continue;
      const h = heightAt(x, z); if (h < -4.6 && rr < 99) continue; if (quayClear(x, z) || fortress(x, z) || boxSd(x, z, 0, 28, 17, 11) < 0 || boxSd(x, z, -40, 28, 21, 5) < 0 || Math.hypot(x + 63, z - 28) < 9.5 || Math.hypot(x - 57, z - 30) < 7 || FALLS.some((f) => Math.abs(Math.sin(f.a) * z - Math.cos(f.a) * x) < f.w * 2 && Math.sin(f.a) * x + Math.cos(f.a) * z > 0)) continue;
      const rd = routeDist(x, z), m = fbm2(x * 0.045 + 11, z * 0.045, 3), jt = noise2(x * 1.7, z * 1.7), q = noise2(x * 0.33, z * 0.33); let top = null;
      if (rr > 98) { if (m > -0.06) { const wx = x + noise2(x * 0.3, z * 0.3) * 3, wz = z + noise2(x * 0.3 + 50, z * 0.3) * 3, cx = Math.floor(wx / 7), cz = Math.floor(wz / 7), cm = fbm2(cx * 0.315 + 11, cz * 0.315, 3); top = Math.max(heightAt(cx * 7 + 3.5, cz * 7 + 3.5), h - 1, 0) + 2 + (cm + 0.2) * 24 + noise2(cx * 3.7, cz * 5.3) * 4 + jt * 0.45; } if (z > 80 && Math.abs(x) < 22 && top) top = Math.min(top, h + 1.5 + Math.abs(x) * 0.2 + jt); }
      else if (rd > 8.5 && h > 2.5 && z > 60 && m > 0.12 && !(Math.hypot(x + 13, z - 73) < 4.5) && !(Math.hypot(x - 19, z - 88) < 6.5)) top = h + 0.6 + (m - 0.1) * 16 * smoothstep(8.5, 16, rd) + jt * 0.7;
      else if (h > -3.4 && h < 4.6 && rd > 6 && m > -0.22) top = clamp(h + 1.2 + jt * 1.1 + q * 1.3, 0.35, 6);
      if (top === null || top < 0.3) continue; addCol(x, z, top, r0 * 0.985, Math.min(h - 1, 0) - 1, rr < 107 && h > -6); n++;
    }
    const ring = []; // hex column with a chamfered, slightly dished head and joint lines
    const prof = [[1, 0], [1, 0.6], [0.985, 0.605], [1, 0.61], [1, 0.985], [0.93, 1], [0.0, 0.997]]; for (const p of prof) ring.push(p);
    const g = flat(lathe(ring, 6)); // the lathe starts at +z: a vertex; the lattice above matches that orientation
    const P = g.attributes.position; void P; inst(g, mats.basalt, cols, colTint);
  }

  /* ---- boulders, obsidian shards ---- */
  {
    const shapes = [rockGeo(1, 3), rockGeo(7, 3, 0.42, 0.35), rockGeo(13, 4, 0.25, 0.4)], L = [[], [], []]; let guard = 0;
    while (L[0].length + L[1].length + L[2].length < 330 && guard++ < 6000) { const a = R() * 7, r = Math.sqrt(R()) * 106, x = Math.sin(a) * r, z = Math.cos(a) * r, h = heightAt(x, z), rd = routeDist(x, z); if (h < 0.3 || h > 26 || boxSd(x, z, 0, -53, 35, 46) < 2 || boxSd(x, z, 0, 13, 9, 6) < 2) continue; const bank = boxSd(x, z, 0, 28, 20, 10) < 0 || Math.hypot(x + 63, z - 28) < 9.5; let s = bank ? 0.12 + R() * 0.22 : rd < 4.5 ? 0.08 + R() * 0.2 : 0.25 + R() * R() * (rd > 12 ? 3 : 1.1); if (bank && Math.abs(x) < 4) continue; if (Math.hypot(x - 19, z - 88) < 4 || (z > 60 && s > 0.45 && SPAWN_XZ.some(([a2, b2]) => Math.hypot(x - a2, z - b2) < s + 2))) continue; if (s > 0.45) colliders.push(makeCyl(x, h + s * 0.2, z, s * 0.86, s * 0.62, { surface: 'stone' })); const sq = 0.8 + R() * 0.4; L[(R() * 3) | 0].push(xf(x, h + s * 0.12, z, s, s * sq, s, R() * 7, (R() - 0.5) * 0.5, (R() - 0.5) * 0.5)); }
    shapes.forEach((g, i) => inst(g, mats.rock, L[i]));
    const sh = (seed) => { const r = rng(seed), b = new Bucket(); for (let k = 0; k < 7; k++) { const h = k ? 0.4 + r() * 0.75 : 1.25, w = 0.09 + h * 0.13, g = flat(lathe([[w, -0.25], [w * 1.08, h * 0.55], [w * 0.55, h * 0.86], [0.004, h]], 5 + (r() * 2 | 0))); const P = g.attributes.position; const kx = (r() - 0.5) * 0.4; for (let i = 0; i < P.count; i++) if (P.getY(i) > h * 0.8) P.setX(i, P.getX(i) + kx * w * 2); g.computeVertexNormals(); const a = r() * 7, t = k ? 0.25 + r() * 0.5 : 0.05; b.add(g, xf(Math.sin(a) * 0.22 * (k ? 1 : 0), 0, Math.cos(a) * 0.22 * (k ? 1 : 0), 1, 1, 1, a, t, 0), [1, 1, 1]); } return b.geometry(); };
    const S = [[], []]; guard = 0; while (S[0].length + S[1].length < 150 && guard++ < 6000) { const a = R() * 7, r = Math.sqrt(R()) * 108, x = Math.sin(a) * r, z = Math.cos(a) * r, h = heightAt(x, z), rd = routeDist(x, z); if (h < 0.8 || h > 22 || rd < 5.5 || fbm2(x * 0.06, z * 0.06 + 70, 2) < 0.02 || boxSd(x, z, 0, -53, 35, 46) < 1.5 || boxSd(x, z, 0, 13, 9, 6) < 2 || boxSd(x, z, 0, 28, 17, 9) < 0 || Math.hypot(x + 63, z - 28) < 7.5 || Math.hypot(x - 19, z - 88) < 5 || SPAWN_XZ.some(([a2, b2]) => Math.hypot(x - a2, z - b2) < 3)) continue; const s = 0.8 + R() * R() * 3.6; S[R() * 2 | 0].push(xf(x, h, z, s, s * (0.9 + R() * 0.5), s, R() * 7)); colliders.push(makeCyl(x, h + s * 0.45, z, s * 0.3, s * 0.5, { surface: 'stone' })); }
    inst(sh(3), mats.obsidian, S[0]); inst(sh(8), mats.obsidian, S[1]);
  }

  /* ---- finish buckets ---- */
  for (const k of ['brick', 'floor', 'trim', 'metal', 'wood', 'obsidian', 'hot']) { const m = new THREE.Mesh(B[k].geometry(), mats[k]); m.castShadow = k !== 'hot' && k !== 'floor'; m.receiveShadow = k !== 'hot'; m.name = k; group.add(m); }
  const glassMat = own(new THREE.ShaderMaterial({ uniforms: lavaU, vertexShader: 'varying vec3 vP; varying vec3 vN; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: /* glsl */`uniform float uTime; uniform sampler2D uNoise; uniform vec3 uFog; uniform float uFogD; varying vec3 vP; varying vec3 vN;
    void main(){ vec2 p=abs(vN.z)>.5?vP.xy:abs(vN.x)>.5?vP.zy:vec2(vP.x+vP.z,vP.y); vec2 g=vec2(p.x+p.y*.62,p.x-p.y*.62)*1.9; vec2 c=floor(g),f=abs(fract(g)-.5); float lead=smoothstep(.5,.44,max(f.x,f.y)); float h=fract(sin(dot(c,vec2(12.9,78.2)))*43758.5);
    float n=texture2D(uNoise,p*.02+vec2(0.,uTime*.012)).r, fl=.8+.2*sin(uTime*2.1+vP.x*.7+vP.z*.4)*sin(uTime*1.3+vP.y); vec3 a=mix(vec3(1.5,.34,.05),vec3(1.7,.72,.16),h); if(h>.86) a=vec3(1.3,.09,.04); vec3 col=a*(.45+1.15*n)*lead*fl+vec3(.02,.006,.003); float d=length(vP-cameraPosition),fg=1.-exp(-d*d*uFogD*uFogD); gl_FragColor=vec4(mix(col,uFog,fg*.5),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` })); group.add(new THREE.Mesh(B.glass.geometry(), glassMat));
  inst(linkGeo, mats.metal, links, links.map(() => new THREE.Color(1, 1, 1)));
  { // braziers
    const b = new Bucket(), I4 = (x, y, z, ry = 0, rx = 0, rz = 0) => xf(x, y, z, 1, 1, 1, ry, rx, rz), w = [1, 1, 1]; b.add(lathe([[0.06, 0.92], [0.2, 0.94], [0.42, 1.1], [0.55, 1.36], [0.6, 1.4], [0.57, 1.44], [0.5, 1.4], [0.36, 1.2], [0.02, 1.14]], 18), I4(0, 0, 0), w); b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), I4(0, 0.5, 0), w); b.add(new THREE.TorusGeometry(0.27, 0.03, 6, 16).rotateX(Math.PI / 2), I4(0, 0.42, 0), w);
    for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3, S = Math.sin(a), C = Math.cos(a); b.add(taperTube([V(S * 0.5, 0, C * 0.5), V(S * 0.42, 0.12, C * 0.42), V(S * 0.2, 0.5, C * 0.2), V(S * 0.34, 1.02, C * 0.34), V(S * 0.62, 1.35, C * 0.62), V(S * 0.66, 1.78, C * 0.66)], 0.055, 0.015, 14, 6), I4(0, 0, 0), w); }
    for (let k = 0; k < 9; k++) { const a = k * Math.PI * 2 / 9; b.add(new THREE.ConeGeometry(0.035, 0.24, 6), I4(Math.sin(a) * 0.57, 1.52, Math.cos(a) * 0.57), w); } inst(b.geometry(), mats.metal, brz);
    const c = new Bucket(); for (let k = 0; k < 14; k++) { const a = R() * 7, d = Math.sqrt(R()) * 0.42; c.add(rockGeo(k, 1, 0.3, 0.2).scale(0.13, 0.11, 0.13), I4(Math.sin(a) * d, 1.33, Math.cos(a) * d), [1, 1, 1]); } inst(c.geometry(), mats.hot, brz, null, false);
  }
  fires.sort((a, b) => b[3] - a[3]); if (fires.length > MAXFIRE) fires.length = MAXFIRE; fires.forEach((f, i) => heatU.uFires.value[i].set(f[0], f[1], f[2], f[3] * 4.2));
  { // flames, haloes
    const quad = own(new THREE.PlaneGeometry(1, 1)), bill = (cyl) => `varying vec2 vU; varying float vS; varying float vD; void main(){ vU=uv; vec3 c=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz; vec2 s=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz)); vS=fract(c.x*.37+c.z*.71)*40.; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), u=${cyl ? 'vec3(0.,1.,0.)' : 'vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])'}; vec3 p=c+r*position.x*s.x+u*(position.y${cyl ? '+.42' : ''})*s.y; vD=length(p-cameraPosition); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
    const mk = (cyl, frag) => own(new THREE.ShaderMaterial({ uniforms: lavaU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: bill(cyl), fragmentShader: 'uniform float uTime; uniform sampler2D uNoise; varying vec2 vU; varying float vS; varying float vD;\n' + frag + '\n#include <colorspace_fragment>\n}' }));
    const a = inst(quad, mk(true, `void main(){ float t=uTime*1.25+vS; vec2 u=vU; vec4 n=texture2D(uNoise,vec2(u.x*.32+vS,u.y*.3-t*.42)); vec4 m=texture2D(uNoise,vec2(u.x*.7-vS,u.y*.55-t*.75)); float x=(u.x-.5)*2.+(n.r-.5)*1.15*u.y+(m.r-.5)*.4*u.y; float w=.62*pow(max(1.-u.y,0.),.62)*(.55+.45*smoothstep(0.,.16,u.y)); float d=abs(x)/max(w,.001); float body=1.-smoothstep(.25,1.05,d+(m.g-.42)*.75*(.25+u.y)); body*=smoothstep(1.,.62,u.y+(n.g-.5)*.55)*smoothstep(0.,.08,u.y); float core=body*body*(1.-u.y*.75); vec3 c=vec3(2.6,.55,.06)*body+vec3(1.4,1.25,.38)*pow(core,1.8)*1.7; gl_FragColor=vec4(c*(1.-.35*u.y)*smoothstep(.6,2.6,vD),1.);`), flames.map((f) => xf(f[0], f[1], f[2], f[3], f[4], 1)), null, false); a.renderOrder = 5;
    const h = inst(quad, mk(false, `void main(){ float r=length(vU-.5)*2.; float g=pow(max(1.-r,0.),2.6); gl_FragColor=vec4(vec3(1.,.3,.06)*g*.34*(.9+.1*sin(uTime*6.+vS))*smoothstep(1.,7.,vD),1.);`), glows.map((f) => xf(f[0], f[1], f[2], f[3], f[3] * (f[3] > 10 ? 0.6 : 1), 1)), null, false); h.renderOrder = 4;
  }
  { // rune strips and arena sigil
    const mk = (kind, s) => own(new THREE.MeshBasicMaterial({ map: own(runeCanvas(kind, s)), color: new THREE.Color(2.6, 0.62, 0.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    mats.rune = mk('strip', 5); mats.sigil = mk('sigil', 11); inst(own(new THREE.PlaneGeometry(1, 1)), mats.rune, runeStrips, null, false);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), mats.sigil); s.position.set(0, 62.09, -72); group.add(s); inst(own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), mats.step = mk('sigil', 11), STEPS.map(([x, z, y, r]) => xf(x, y + 0.03, z, r * 1.45, 1, r * 1.45)), null, false); const f = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), mats.step); f.position.y = 0.44; ferry.add(f);
  }
  { // banners
    const m = own(new THREE.MeshStandardMaterial({ map: own(bannerTexture()), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.92 })); m.onBeforeCompile = (s) => { s.uniforms.uTime = uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `vec3 transformed=position; float fw=-position.y; vec3 bo=instanceMatrix[3].xyz; float ph=uTime*1.6+bo.x*.7+bo.z*.5; transformed.z+=fw*fw*.5*(.35+.5*sin(ph))+fw*.16*sin(ph*1.7-fw*7.+position.x*3.); transformed.x+=fw*.03*sin(ph*1.2-fw*5.);`).replace('#include <beginnormal_vertex>', `vec3 objectNormal=normalize(vec3(-.12*cos(position.x*17.+uTime+instanceMatrix[3].x),.25*sin(uTime*2.7+position.y*7.),1.));`); };
    inst(own(new THREE.PlaneGeometry(1, 1, 8, 18).translate(0, -0.5, 0)), m, banners);
  }

  /* ---- the world outside: ash plains, ranges and the great cone ---- */
  const CONE = V(-250, 0, -400), CONE_H = 285;
  {
    const P = [], I = [], A = 200, RN = 74, hOut = (x, z) => { const r = Math.hypot(x, z), d = Math.hypot(x - CONE.x, z - CONE.z), an = Math.atan2(x - CONE.x, z - CONE.z); let h = -30 + 70 * ridged2(x * 0.006, z * 0.006, 5) * smoothstep(140, 480, r) + Math.max(0, 28 * (1 - (r - 128) / 60)); const g = ridged2(Math.cos(an) * 4 + d * 0.004, Math.sin(an) * 4, 5); const c = CONE_H * Math.exp(-Math.max(d - 26, 0) / 105) * (0.88 + 0.2 * g) - (d < 26 ? 24 * (1 - d / 26) : 0); return Math.max(h, c - 8); };
    for (let j = 0; j <= RN; j++) { const r = 127 + Math.pow(j / RN, 1.6) * 800; for (let i = 0; i <= A; i++) { const a = (i / A) * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r; P.push(x, hOut(x, z), z); } }
    // extra dense patch so the cone reads crisply
    for (let j = 0; j < RN; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, c = a + A + 1; const mx = (P[a * 3] + P[c * 3]) / 2 - CONE.x, mz = (P[a * 3 + 2] + P[c * 3 + 2]) / 2 - CONE.z; if (Math.hypot(mx, mz) < 178) continue; I.push(a, c, a + 1, a + 1, c, c + 1); }
    const b0 = P.length / 3, CA = 150, CR = 56; for (let j = 0; j <= CR; j++) { const r = Math.pow(j / CR, 1.25) * 205; for (let i = 0; i <= CA; i++) { const a = (i / CA) * Math.PI * 2, x = CONE.x + Math.sin(a) * r, z = CONE.z + Math.cos(a) * r; P.push(x, hOut(x, z) + (j === CR ? -6 : 0), z); } }
    for (let j = 0; j < CR; j++) for (let i = 0; i < CA; i++) { const a = b0 + j * (CA + 1) + i, c = a + CA + 1; I.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    group.add(new THREE.Mesh(g, own(new THREE.ShaderMaterial({ uniforms: { ...lavaU, uCone: { value: V(CONE.x, CONE_H, CONE.z) } }, vertexShader: 'varying vec3 vP; varying vec3 vN; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: /* glsl */`uniform float uTime; uniform sampler2D uNoise; uniform vec3 uFog; uniform vec3 uSun; uniform vec3 uCone; varying vec3 vP; varying vec3 vN; ${RAMP}
      void main(){ vec4 n=texture2D(uNoise,vP.xz*.006+vP.y*.004), n2=texture2D(uNoise,vP.xz*.03+vP.y*.02); vec3 N=normalize(vN+vec3(n2.r-.5,0.,n2.g-.5)*.9); float s=max(dot(N,uSun),0.); vec3 rock=vec3(.05,.036,.036)*(.5+n.r+n2.a*.5); vec3 col=rock*(s*vec3(3.4,1.5,.8)+vec3(.5,.28,.3));
      vec2 d=vP.xz-uCone.xz; float r=length(d), a=atan(d.x,d.y); float k=clamp((uCone.y-vP.y)/uCone.y,0.,1.); float w=a+.35*(texture2D(uNoise,vec2(r*.006,a*.3)).r-.5); float vein=texture2D(uNoise,vec2(w*.55,r*.0016-uTime*.0016)).b; float st=(1.-smoothstep(.0,.05+.06*(1.-k),vein))*smoothstep(.92,.15,k)*step(r,200.); st*=smoothstep(.3,.6,texture2D(uNoise,vec2(w*.35+.2,.3)).r+.25*(1.-k));
      col+=molten(st*(.75+.3*sin(uTime*.7+r*.08)))*.8; col+=vec3(1.5,.32,.05)*exp(-k*17.)*step(r,120.);
      float D=length(vP-cameraPosition); float hz=(1.-exp(-D*.0021))*mix(1.,.55,smoothstep(20.,260.,vP.y)); col=mix(col,uFog*1.55,hz); gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }))));
    // smoke column
    const list = []; for (let i = 0; i < 46; i++) list.push(xf(CONE.x, CONE_H, CONE.z, 1)); const g2 = own(new THREE.PlaneGeometry(1, 1)); g2.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from(list, (_, i) => i / 46), 1));
    const sm = inst(g2, own(new THREE.ShaderMaterial({ uniforms: { ...lavaU, uCone: { value: V(CONE.x, CONE_H, CONE.z) } }, transparent: true, depthWrite: false, vertexShader: /* glsl */`uniform float uTime; uniform vec3 uCone; attribute float aSeed; varying vec2 vU; varying float vA; varying float vS; void main(){ vU=uv; vS=aSeed; float a=fract(aSeed+uTime*.0055); vA=a; float j=fract(aSeed*37.3), j2=fract(aSeed*91.7); vec3 c=uCone+vec3(-10.,-22.,0.)+vec3(150.*a*a+55.*a+(j-.5)*70.*a, 330.*pow(a,.72), (j2-.5)*60.*a); float s=(42.+185.*pow(a,.8))*(.8+.5*j); float ro=j*6.28+a*(j2-.5)*2.5; vec2 q=mat2(cos(ro),sin(ro),-sin(ro),cos(ro))*position.xy*s; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); gl_Position=projectionMatrix*viewMatrix*vec4(c+r*q.x+u*q.y,1.); }`, fragmentShader: /* glsl */`uniform float uTime; uniform sampler2D uNoise; uniform vec3 uFog; varying vec2 vU; varying float vA; varying float vS; void main(){ vec2 p=vU-.5; float r=length(p)*2.; vec4 n=texture2D(uNoise,vU*.33+vS*7.+uTime*.002), m=texture2D(uNoise,vU*.8+vS*3.); float d=smoothstep(1.,.25,r+(n.r-.5)*.95+(m.r-.5)*.4); float l=clamp(.5+(n.r-.5)*1.3+(m.r-.5)*.7-p.x*.7+p.y*.5,0.,1.); vec3 c=mix(vec3(.035,.02,.022),vec3(.27,.12,.085),l); c+=vec3(1.5,.3,.05)*exp(-vA*11.)*(1.2-l)*1.3; c=mix(c,uFog*1.2,.22); gl_FragColor=vec4(c,d*.72*smoothstep(0.,.03,vA)*smoothstep(1.,.55,vA));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })), list, null, false); sm.frustumCulled = false; sm.renderOrder = -1;
  }
  { // sparks: rising above lava + a fountain from the cone
    const P = [], S = []; let g = 0; while (P.length < 620 * 3 && g++ < 20000) { const x = (R() * 2 - 1) * 90, z = R() < 0.6 ? 35 + R() * 32 : -100 + R() * 160; if (heightAt(x, z) < -0.5) { P.push(x, 0, z); S.push(R(), 0); } } for (let i = 0; i < 260; i++) { P.push(CONE.x, CONE_H - 14, CONE.z); S.push(R(), 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('aS', new THREE.Float32BufferAttribute(S, 2));
    const pts = new THREE.Points(geo, own(new THREE.ShaderMaterial({ uniforms: lavaU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: /* glsl */`uniform float uTime; attribute vec2 aS; varying float vA; void main(){ float s=aS.x; vec3 p=position; float sz; if(aS.y<.5){ float a=fract(uTime*(.09+.08*s)+s*17.); p.y+=a*(7.+16.*s); p.x+=sin(uTime*.8+s*50.)*1.4*a+a*3.; p.z+=cos(uTime*.7+s*80.)*1.4*a; vA=(1.-a)*smoothstep(0.,.05,a); sz=.05+.07*fract(s*9.7); } else { float a=fract(uTime*.13+s); float an=s*251.; vec3 v=vec3(sin(an)*(10.+22.*fract(s*7.)),52.+38.*fract(s*13.),cos(an)*(10.+22.*fract(s*7.))); float t=a*5.; p+=v*t-vec3(0.,9.*t*t,0.); vA=(1.-a)*1.6; sz=1.6+2.*fract(s*31.); } vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(sz*700./-mv.z,1.,14.); }`, fragmentShader: `varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; float g=max(1.-r,0.); gl_FragColor=vec4(vec3(3.2,.85,.14)*g*vA,1.); }` }))); pts.frustumCulled = false; pts.renderOrder = 6; group.add(pts);
  }
  /* ---- three roaming firelights (never added or removed) ---- */
  const lights = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ff7a2c', 0, 22, 1.7); l.position.set(0, -50, 0); group.add(l); return { l, f: -1, k: 0 }; }), order = fires.map((_, i) => i);

  /* ================= gameplay data ================= */
  const path = [], W = (move, ...pts) => { for (const [x, y, z] of pts) path.push({ pos: V(x, y, z), move }); };
  W('walk', [8, heightAt(8, 84), 84], [9, heightAt(9, 75), 75], [0, 4.5, 68], [0.4, 4.5, 64.7]);
  for (const [x, z, y] of STEPS) W('jump', [x, y, z]); W('jump', [0, 7, 37.6]);
  W('walk', [0, 7, 30], [0, 7, 18.9]); W('climb', [0, 16, 16.8]); W('walk', [0, 16, 8.6], [0, 16, -5], [0, 16, -15], [0, 16, -30.5], [0, 22, -43.6], [-10, 22, -46.5], [-10, 22, -49.1]); W('climb', [-10, 32, -51.2]);
  W('walk', [-6, 32, -53.7], [19, 32, -53], [19, 32, -56.2], [19, 40, -71], [19, 40, -75.5]); W('jump', [19, 40.6, -80.4]); W('walk', [19, 40.6, -91], [12.7, 40.6, -91]); W('jump', [7.6, 41.6, -91]); W('walk', [6, 41.6, -91]); W('jump', [0.8, 42.6, -91]); W('walk', [-0.8, 42.6, -91]); W('jump', [-6, 43.6, -91]);
  W('walk', [-14.5, 46, -91], [-19, 46, -90.5], [-19, 46, -86.8], [-19, 54, -71.5], [-19, 54, -53], [4, 54, -52.4], [4, 54, -54.1]); W('climb', [4, 62, -56.3]); W('walk', [0, 62, -61]);
  const sp = (type, x, y, z, level, patrol) => ({ type, pos: V(x, y ?? heightAt(x, z), z), level, patrol });
  const spawns = [sp('imp', 13, null, 79, 8, 3), sp('hellhound', 5, null, 77, 8, 4), sp('alphahound', -7, null, 70, 8, 4), sp('emberknight', -8, null, 32, 8, 3), sp('imp', 9, null, 23, 9, 3), sp('imp', 5, 16, 13.5, 9, 2),
    sp('emberknight', -5, 16, -19, 9, 4), sp('alphahound', 11, 16, -21, 9, 5), sp('hellhound', -18, 16, -21, 9, 5), sp('emberknight', 6, 16, -28, 10, 3), sp('imp', 23, 16, -35, 9, 4), sp('imp', -24, 16, -36, 10, 4), sp('emberknight', 9, 22, -46, 10, 3),
    sp('alphahound', 6, 32, -53, 10, 3), sp('emberknight', 20.5, 32, -54, 10), sp('imp', 19, 40.6, -87, 10, 1), sp('imp', -19, 46, -91, 11, 1), sp('emberknight', -19, 54, -64, 11, 1), sp('emberknight', -5, 54, -52.6, 11, 3), sp('imp', -64, null, 25, 10, 3)];
  const level = {
    name: 'Cinder Citadel', subtitle: 'Where the mountain burns and the Warlord waits', summit: 'the burning crown of the keep', group, heightAt, colliders, climbs, music: 'ember',
    spawn: { pos: V(0, heightAt(0, 92), 92), yaw: Math.PI }, bounds: { minX: -108, maxX: 108, minZ: -108, maxZ: 108 }, killY: -12,
    hazards: [{ type: 'lava', dps: 400, instakill: true, test: (p) => p.y < 0.55 && heightAt(p.x, p.z) < 0.3 }],
    spawns, boss: { type: 'warlord', level: 13, pos: V(0, 62, -76), trigger: { center: V(0, 62, -70), radius: 13 }, arena: { center: V(0, 62, -72), radius: 14.5 } },
    checkpoints: [{ pos: V(0, 7.02, 32.5), radius: 3.2 }, { pos: V(0, 16.05, -17.5), radius: 3.2 }, { pos: V(-6, 32, -53.7), radius: 3 }, { pos: V(0.4, 54, -52.6), radius: 3 }],
    chests: [{ pos: V(-66, heightAt(-66, 28), 28), yaw: Math.PI / 2, tier: 'epic' }, { pos: V(19, heightAt(19, 88), 88), yaw: -2, tier: 'rare' }, { pos: V(-31.6, 24, -38), yaw: 0, tier: 'rare' }, { pos: V(-12, 32, -94), yaw: 0, tier: 'epic' }],
    potions: [{ pos: V(-3, heightAt(-3, 74), 74) }, { pos: V(12, heightAt(12, 28), 28) }, { pos: V(26, 16.05, -16) }, { pos: V(20, 32, -53) }, { pos: V(-12, 54, -52) }], path,
    merchant: { pos: V(6, heightAt(6, 35), 35), yaw: -1.97 }, loot: [[-19, 78], [1, 92], [-15, 21], [-27, 66], [-17, 34], [34, 86]].map(([x, z]) => V(x, heightAt(x, z), z)),
    env: {
      sky: { top: '#2b2748', horizon: '#e0743a', bottom: '#3a1a14', sunColor: '#ffb070', sunSize: 1.3, clouds: 0.72, cloudColor: '#a5563c', stars: 0.12, aurora: 0 },
      sunDir, sunColor: '#ffac70', sunIntensity: 5.2, hemiSky: '#8e86b8', hemiGround: '#6a3524', hemiIntensity: 1.9, envIntensity: 1.0, fogColor: '#' + FOG.getHexString(), fogDensity: FOG_D, heightFog: { y: 2, density: 0.012 }, exposure: 1.2,
      bloom: { strength: 0.6, radius: 0.65, threshold: 0.95 }, grade: { tint: '#ffffff', saturation: 1.06, contrast: 1.08, vignette: 0.34 }, ambient: 'embers',
    },
    update(dt, time, pp) {
      uTime.value = time; const T = 26, u = (time % T) / T, tri = u < 0.5 ? u * 2 : 2 - u * 2, e = smoothstep(0.16, 0.84, tri), x = lerp(-27.6, -49.1, e), y = 6.6 + 0.0 * time;
      ferryC.velocity.set(dt > 0 ? (x - ferryC.center.x) / dt : 0, 0, 0); if (Math.abs(ferryC.velocity.x) > 8) ferryC.velocity.x = 0; ferryC.center.x = x; ferry.position.set(x, y, 28);
      const p = 0.75 + 0.25 * Math.sin(time * 1.7); mats.rune.color.setRGB(2.8 * p, 0.62 * p, 0.1 * p); mats.step.color.setRGB(2.2 * p, 0.42 * p, 0.06 * p); mats.sigil.color.setRGB(0.62 * p, 0.1 * p, 0.014 * p);
      if (!pp) return; const d2 = (i) => { const f = fires[i]; return (f[0] - pp.x) ** 2 + (f[2] - pp.z) ** 2 + 2 * (f[1] - pp.y) ** 2; };
      let a = -1, b = -1, c = -1; for (const i of order) { const d = d2(i); if (a < 0 || d < d2(a)) { c = b; b = a; a = i; } else if (b < 0 || d < d2(b)) { c = b; b = i; } else if (c < 0 || d < d2(c)) c = i; }
      for (const L of lights) { const keep = L.f === a || L.f === b || L.f === c; if (keep) L.k = Math.min(1, L.k + dt * 2.5); else { L.k -= dt * 4; if (L.k <= 0) { L.k = 0; for (const n of [a, b, c]) if (n >= 0 && lights[0].f !== n && lights[1].f !== n && lights[2].f !== n) { L.f = n; const f = fires[n]; L.l.position.set(f[0], f[1], f[2]); break; } } } L.l.intensity = L.f < 0 ? 0 : Math.max(0, L.k) * fires[L.f][3] * 26 * (0.88 + 0.08 * Math.sin(time * 11 + L.f * 3) + 0.06 * Math.sin(time * 17.3 + L.f)); }
    },
    dispose() { for (const d of disposables) d.dispose?.(); },
  };
  return level;
}
const SPAWN_XZ = [[13, 79], [5, 77], [-7, 72], [-3, 74], [0, 92]];
