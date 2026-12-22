// Level 2 "Frostspire": a snowbound mountain at blue night, climbed from a frozen lake to a shattered ice citadel.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep, rng, noise2, noise3, fbm2, ridged2 } from '../util.js';
import { makeBox, makeCyl } from '../physics.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// ---------------------------------------------------------------- layout
const PEAK = { x: 8, z: -70 }, TOP = 60;
const HALF = 120, CELL = 0.8, N = 300, NV = N + 1; // baked heightfield
const LAKE = { x: -8, z: 67, rx: 26, rz: 16, y: 2 };
const BA = V(-68, 28, -27), BB = V(-76, 28, -51.3); // rope bridge ends
const BM = V(-72, 28, -39.15), BL = Math.hypot(BB.x - BA.x, BB.z - BA.z);
const BD = V((BB.x - BA.x) / BL, 0, (BB.z - BA.z) / BL), BS = V(BD.z, 0, -BD.x); // along bridge / ravine outward (west)
const KA = V(-33.2, 41.8, -28.6), KD = V(0.841, 0, 0.541), KLEN = 11.6, KS = V(-KD.z, 0, KD.x); // crevasse start, travel dir, downhill dir
const TOWER = { x: -60, z: -73, y: 37 };
const n1 = Math.hypot(38, 113);
const WALLS = [
  { x: 46, z: 43, y: 8, h: 7, w: 6, nx: 38 / n1, nz: 113 / n1 },
  { x: -76.5, z: -62, y: 28, h: 9, w: 6, nx: -1, nz: 0 },
  { x: 8, z: -32, y: 46, h: 10, w: 7, nx: 0, nz: 1 },
];
const P1 = [[-50, 106, 3], [-50, 98, 3], [-43, 86, 2.6], [-32, 75, 2.1]];
const P1b = [[16, 63, 2.1], [28, 59, 4], [38, 54, 6.4], [45, 50.5, 7.8], [47.6, 48, 8]];
const P2 = [[44.6, 39, 15], [42, 35.5, 15], [30, 35, 16], [8, 34, 18], [-10, 30, 19.5], [-26, 22, 21], [-42, 12, 23], [-50, 6, 24]];
const TUN = [[-50, 6, 24], [-60, -4, 25.5], [-64, -18, 27]];
const P2b = [[-64, -18, 27], [-66.7, -23, 28], [-67.7, -26, 28]];
const P2c = [[-67, -23, 28], [-75, -20.5, 27.6], [-84.6, -20.2, 27.3]]; // side route to the drifting floe
const P3 = [[-76.6, -53, 28], [-79.5, -57, 28], [-79.5, -62, 28]];
const P4 = [[-73, -62, 37], [-64, -60, 37.2], [-52, -54, 38.5], [-44, -42, 40], [-36, -31.5, 41.6], [KA.x, KA.z, 41.8]];
const P4b = [[KA.x + KD.x * KLEN, KA.z + KD.z * KLEN, 43.8], [-17, -19.4, 44.2], [-4, -20, 45.3], [5, -23.5, 46], [8, -27, 46]];
const P5 = [[8, -35, 56], [8, -37.6, 55.8], [8, -45, 59.6], [8, -48, 60]];
const PT = [[-64, -61, 37], [-60, -66, 37]];
const FR = [[0, 35.5], [25, 35.5], [30, 33], [37.5, 31.25], [45, 30], [60, 26.8], [72, 24.2], [85, 21.75], [95, 17.5], [106, 12.5], [118.5, 8.25], [126, 5.5], [137, 3.2], [900, 3]];
const radial = (r) => { for (let i = 1; i < FR.length; i++) if (r < FR[i][0]) { const a = FR[i - 1], b = FR[i]; return lerp(a[1], b[1], (r - a[0]) / (b[0] - a[0])); } return 3; };
const band = (f) => { // compressed height -> world height; three strata cliffs ring the mountain so that walls must be climbed
  let h = f;
  h += 6.5 * smoothstepL(8.17, 8.33, f); h += 8.5 * smoothstepL(21.67, 21.83, f); h += 9.5 * smoothstepL(31.17, 31.33, f);
  return h;
};
const smoothstepL = (a, b, x) => clamp((x - a) / (b - a));
const TC = new THREE.CatmullRomCurve3(TUN.map((p) => V(p[0], p[2], p[1])));
const TPTS = TC.getSpacedPoints(14).map((p) => [p.x, p.z, p.y]);

const LINES = [
  { p: P1, hw: 3.4, bl: 7 }, { p: P1b, hw: 3.4, bl: 6 }, { p: P2, hw: 3.3, bl: 5 }, { p: TPTS, hw: 5.1, bl: 1.6, tun: true }, { p: P2b, hw: 3.6, bl: 4 },
  { p: P2c, hw: 2.4, bl: 4 }, { p: P3, hw: 3.6, bl: 4 }, { p: P4, hw: 3.3, bl: 5 }, { p: P4b, hw: 3.3, bl: 5 }, { p: P5, hw: 4.2, bl: 3 }, { p: PT, hw: 5, bl: 4 },
  { p: [[TOWER.x, TOWER.z, TOWER.y], [TOWER.x, TOWER.z + 1, TOWER.y]], hw: 7.5, bl: 4 },
];
const SEGS = [];
for (const L of LINES) for (let i = 0; i + 1 < L.p.length; i++) { const a = L.p[i], b = L.p[i + 1], dx = b[0] - a[0], dz = b[1] - a[1]; SEGS.push({ x: a[0], z: a[1], h: a[2], dx, dz, dh: b[2] - a[2], l2: dx * dx + dz * dz, hw: L.hw, bl: L.bl, tun: !!L.tun }); }

const near = { d: 0, w: 0, h: 0, tun: 0 };
function routeInfo(x, z) { // nearest route distance and blended trail height
  let d = 1e9, W = 0, sw = 0, sh = 0, tun = 1e9;
  for (const s of SEGS) {
    const t = clamp(((x - s.x) * s.dx + (z - s.z) * s.dz) / s.l2), q = Math.hypot(x - s.x - s.dx * t, z - s.z - s.dz * t);
    if (q < d) d = q; if (s.tun && q < tun) tun = q;
    if (q < s.hw + s.bl) { const w = 1 - smoothstep(s.hw, s.hw + s.bl, q); if (w > W) W = w; const k = (w * w + 1e-5) / (q * q + 0.2); sw += k; sh += k * (s.h + s.dh * t); }
  }
  near.d = d; near.w = W; near.h = sw ? sh / sw : 0; near.tun = tun; return near;
}
const HORNS = [[-20, -99, 19, 26], [4, -109, 22, 36], [30, -103, 19, 26], [45, -80, 15, 17], [-30, -79, 13, 12]];
const WEAK = [[-74, -2, 2.2, 10], [-95, -55, 2.6, 11]];
/** Mountain without the trail. d = distance to route. */
function wild(x, z, d, tun) {
  const px = x - PEAK.x, pz = z - PEAK.z, r = Math.hypot(px, pz);
  let f = radial(r);
  const k = smoothstep(9, 26, d) * smoothstep(27, 42, r);
  if (k > 0) f += k * (ridged2(x * 0.021 + 3, z * 0.021 - 8, 4) - 0.62) * 24 * smoothstep(175, 110, r);
  const gate = smoothstep(5, 12, d) * smoothstep(25, 33, r); // buttresses and gullies break the strata
  if (gate > 0) { const a = Math.atan2(pz, px); f += gate * (Math.abs(noise2(a * 9 + 3, r * 0.02)) + 0.6 * Math.abs(noise2(a * 21, r * 0.05)) - 0.5) * 2.2 * smoothstep(170, 120, r); }
  if (r > 25 && r < 160) f += 0.5 * fbm2(x * 0.23, z * 0.23, 3) * smoothstep(5, 10, d);
  for (const q of WEAK) f += q[2] * (1 - smoothstep(3, q[3], Math.hypot(x - q[0], z - q[1]))); // steepen weak spots in the lowest cliff ring
  let h = band(Math.max(f, 1.5)); const cl = smoothstep(0.4, 2, Math.abs(f - 8.25)); // keep the lowest cliff ring clean so it cannot be scrambled
  h += fbm2(x * 0.11 + 9, z * 0.11, 3) * 1.1 * cl * smoothstep(4, 14, d) * smoothstep(25, 34, r);
  const cr = cl * smoothstep(15, 27, d) * smoothstep(36, 46, r) * smoothstep(135, 115, r); if (cr > 0) h += cr * 26 * Math.pow(clamp((ridged2(x * 0.034 + 20, z * 0.034 + 5, 4) - 0.66) / 0.3), 1.2) * (0.75 + 0.5 * ridged2(x * 0.17, z * 0.17, 3)); // crags
  if (r > 34 && r < 170) { const rough = smoothstep(9, 18, d) * cl; h += rough * (ridged2(x * 0.13 + 7, z * 0.13, 3) - 0.6) * 3.4 * smoothstep(-0.1, 0.5, noise2(x * 0.03 + 60, z * 0.03) + cr * 0.5); }
  for (const q of HORNS) { const e = Math.hypot(x - q[0], z - q[1]) / q[2]; if (e < 1.35) h += q[3] * Math.pow(Math.max(0, 1.35 - e) / 1.35, 1.35) * (0.1 + 1.45 * Math.pow(ridged2(x * 0.075, z * 0.075, 5), 2)); }
  if (tun < 16) h += 8.5 * (1 - smoothstep(5, 15, tun)); // spur the cavern bores through
  // valley floor rolls, then rises into the surrounding range
  const e = Math.hypot(x, z - 10);
  h += smoothstep(108, 190, e) * smoothstep(138, 185, r) * 9 * (0.5 + fbm2(x * 0.018, z * 0.018, 3));
  if (e > 200) h += smoothstep(210, 430, e) * (Math.pow(ridged2(x * 0.0062 + 4, z * 0.0062 + 11, 4), 2.4) * 235 - 8);
  return h;
}
function ravineAt(x, z) { const dx = x - BM.x, dz = z - BM.z; return { u: dx * BD.x + dz * BD.z, s: dx * BS.x + dz * BS.z }; }
function sculpt(x, z) {
  const n = routeInfo(x, z), d = n.d, pw = n.w, ph = n.h, tun = n.tun;
  let h = wild(x, z, d, tun);
  const r = Math.hypot(x - PEAK.x, z - PEAK.z);
  h = lerp(TOP, h, smoothstep(24.5, 29, r));
  if (pw > 0) h = lerp(h, ph + 0.1 * noise2(x * 0.5, z * 0.5) * (r > 26 && tun > 6 ? 1 : 0.2), pw);
  for (const w of WALLS) {
    const dx = x - w.x, dz = z - w.z, q = -(dx * w.nx + dz * w.nz), s = Math.abs(dx * -w.nz + dz * w.nx);
    const k = (1 - smoothstep(w.w / 2 + 1.6, w.w / 2 + 6, s)) * (1 - smoothstep(6, 10, -q)) * (1 - smoothstep(4.5, 9, q));
    if (k > 0) h = lerp(h, lerp(w.y, w.y + w.h, smoothstep(0.75, 2.6, q)), k);
  }
  const e = lakeE(x, z);
  if (e < 1.5) h = lerp(LAKE.y, h, smoothstep(1, 1.5, e));
  const v = ravineAt(x, z);
  if (v.s > -22) {
    const wob = noise2(x * 0.16 + 40, z * 0.16) * 1.0, wd = Math.min(1, smoothstep(-15, -7, v.s) + 0.0) * (11.2 + smoothstep(22, 60, v.s) * 10);
    const k = 1 - smoothstep(wd - 3.8, wd, Math.abs(v.u) + (Math.abs(wob) * 0.9));
    if (k > 0 && wd > 0.5) h = lerp(h, Math.min(h, 9 - v.s * 0.1 + 1.4 * fbm2(x * 0.3, z * 0.3, 3)), k);
  }
  const cx = x - KA.x, cz = z - KA.z, cu = cx * KD.x + cz * KD.z - KLEN / 2, cs = cx * KS.x + cz * KS.z;
  if (Math.abs(cs) < 34) {
    const wd = (KLEN / 2 - 0.1) * (cs < 0 ? smoothstep(-17, -8, cs) : 1 + smoothstep(8, 30, cs) * 0.6);
    const k = (1 - smoothstep(wd - 2.2, wd, Math.abs(cu) + Math.abs(noise2(x * 0.3, z * 0.3 + 7)) * 0.6)) * (1 - smoothstep(26, 34, cs));
    if (k > 0 && wd > 0.4) h = lerp(h, Math.min(h, 29 - cs * 0.12), k);
  }
  return h;
}
const lakeE = (x, z) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + 0.09 * noise2(x * 0.12, z * 0.12);

// ---------------------------------------------------------------- geometry helpers
const tmpC = new THREE.Color();
function norm(g, color) { // same attribute layout for merging
  if (!g.index) { const n = g.attributes.position.count, a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.color || color !== undefined) { const a = new Float32Array(n * 3); tmpC.set(color ?? 0xffffff); for (let i = 0; i < n; i++) tmpC.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {}; return g;
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = V(1, 1, 1), T = V(0, 0, 0);
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => g.applyMatrix4(M.compose(T.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(s, s, s)));
/** 24-vertex block whose chamfers shade as rounded, worn edges. */
function block(w, h, d, b = 0.06, jit = 0, R = null) {
  const pos = [], nor = [], idx = [], hw = [w / 2, h / 2, d / 2]; b = Math.min(b, w * 0.3, h * 0.3, d * 0.3);
  const vid = (sx, sy, sz, ax) => ((sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)) * 3 + ax;
  for (let c = 0; c < 8; c++) {
    const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1], j = [0, 0, 0]; if (jit) for (let a = 0; a < 3; a++) j[a] = (R() - 0.5) * jit;
    for (let ax = 0; ax < 3; ax++) { for (let a = 0; a < 3; a++) { pos.push(s[a] * (a === ax ? hw[a] : hw[a] - b) + j[a]); nor.push(a === ax ? s[a] : 0); } }
  }
  const P = (i) => V(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), a1 = V(), a2 = V();
  const tri = (a, b2, c) => { const pa = P(a); a1.subVectors(P(b2), pa); a2.subVectors(P(c), pa); a1.cross(a2); const o = pa.add(P(b2)).add(P(c)); if (a1.dot(o) < 0) idx.push(a, c, b2); else idx.push(a, b2, c); };
  const quad = (a, b2, c, e) => { tri(a, b2, c); tri(a, c, e); };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) { const g = (p, q) => { const v = [0, 0, 0]; v[ax] = s; v[(ax + 1) % 3] = p; v[(ax + 2) % 3] = q; return vid(v[0], v[1], v[2], ax); }; quad(g(-1, -1), g(1, -1), g(1, 1), g(-1, 1)); }
  for (let ax = 0; ax < 3; ax++) for (const p of [-1, 1]) for (const q of [-1, 1]) { const A = (ax + 1) % 3, B = (ax + 2) % 3, g = (e, k) => { const v = [0, 0, 0]; v[ax] = e; v[A] = p; v[B] = q; return vid(v[0], v[1], v[2], k); }; quad(g(-1, A), g(1, A), g(1, B), g(-1, B)); }
  for (let c = 0; c < 8; c++) tri(c * 3, c * 3 + 1, c * 3 + 2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return norm(g);
}
function rockProto(seed, detail = 7) { // boulder: sphere cut by random planes, noise, snow swell on top
  const R = rng(seed); let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const planes = []; for (let i = 0; i < 13; i++) planes.push([V(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize(), 0.62 + R() * 0.3]);
  const p = g.attributes.position, v = V(), o = seed * 7.3;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = v.clone(); let r = 1.05;
    for (const [q, d] of planes) { const c = n.dot(q); if (c > 0.05) r = Math.min(r, d / c); }
    r += 0.09 * noise3(n.x * 2.2 + o, n.y * 2.2, n.z * 2.2) + 0.05 * noise3(n.x * 5 + o, n.y * 5, n.z * 5) + 0.025 * noise3(n.x * 11, n.y * 11 + o, n.z * 11);
    v.copy(n).multiplyScalar(r); if (n.y > 0.35) v.y += 0.07 * smoothstep(0.35, 0.8, n.y);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return norm(g);
}
function tube(points, r, seg = 0, rad = 6, color) { const c = new THREE.CatmullRomCurve3(points); return norm(new THREE.TubeGeometry(c, seg || points.length * 4, r, rad, false), color); }
function icicle(R, len, rad) {
  const pts = []; for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push(new THREE.Vector2(Math.max(0.002, rad * Math.pow(1 - t, 0.85) * (1 + 0.16 * Math.sin(t * 23 + R() * 2))), -len * t)); }
  pts.reverse(); const g = new THREE.LatheGeometry(pts, 6); return norm(g);
}
function crystal(R, r, h, { sides = 6, broken = 0, taper = 0.55 } = {}) { // faceted ice shard, base at y=0
  const ang = [], rr = []; for (let i = 0; i < sides; i++) { ang.push((i + (R() - 0.5) * 0.55) / sides * Math.PI * 2); rr.push(0.8 + R() * 0.4); }
  const lv = [0, 0.2, 0.45, 0.72, 1], rings = [], tipx = (R() - 0.5) * r * 0.8, tipz = (R() - 0.5) * r * 0.8;
  lv.forEach((t, k) => { const ring = [], s = lerp(1.05, taper, Math.pow(t, 1.2)); for (let i = 0; i < sides; i++) { const j = k ? 1 + (R() - 0.5) * 0.1 : 1; const y = h * (k === 4 ? 0.8 + broken * (R() - 0.7) * 0.35 + (rr[i] - 1) * 0.12 : t * 0.8); ring.push(V(Math.cos(ang[i]) * r * rr[i] * s * j, y, Math.sin(ang[i]) * r * rr[i] * s * j)); } rings.push(ring); });
  const pos = []; const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let k = 0; k < 4; k++) for (let i = 0; i < sides; i++) { const j = (i + 1) % sides, a = rings[k][i], b = rings[k][j], c = rings[k + 1][j], d = rings[k + 1][i]; tri(a, d, c); tri(a, c, b); }
  const tip = V(tipx, broken ? h * 0.72 : h, tipz); for (let i = 0; i < sides; i++) tri(rings[4][i], tip, rings[4][(i + 1) % sides]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const p = g.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const t = clamp(p.getY(i) / h); col[i * 3] = lerp(0.55, 1, t); col[i * 3 + 1] = lerp(0.72, 1, t); col[i * 3 + 2] = lerp(0.9, 1, t); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return norm(g);
}

// ---------------------------------------------------------------- own textures (small, baked)
function iceTexture() { // R cracks, G clouds, B fine fractures; tileable
  const n = 512, d = new Uint8Array(n * n * 4), layer = (cells, seed) => {
    const R = rng(seed), px = [], pz = []; for (let i = 0; i < cells * cells; i++) { px.push(R()); pz.push(R()); }
    return (u, v) => { u *= cells; v *= cells; const i = Math.floor(u), j = Math.floor(v); let a = 9, b = 9; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const k = ((j + y + cells) % cells) * cells + ((i + x + cells) % cells), q = Math.hypot(i + x + px[k] - u, j + y + pz[k] - v); if (q < a) { b = a; a = q; } else if (q < b) b = q; } return b - a; };
  };
  const A = layer(5, 3), B = layer(13, 8), tn = (x, y, f, o) => { const a = x * Math.PI * 2, b = y * Math.PI * 2, r = f / 6.283; return noise3(Math.cos(a) * r + o, Math.sin(a) * r + Math.cos(b) * r * 1.3, Math.sin(b) * r * 1.3 + o); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i / n, y = j / n, w = tn(x, y, 9, 2) * 0.035, w2 = tn(x, y, 11, 31) * 0.035, ux = (x + w + 1) % 1, uy = (y + w2 + 1) % 1, k = (j * n + i) * 4;
    const cl = tn(x, y, 5, 5) * 0.55 + tn(x, y, 12, 9) * 0.3 + tn(x, y, 28, 14) * 0.15, vary = 0.35 + 0.65 * clamp(0.5 + tn(x, y, 7, 55) * 1.6);
    d[k] = 255 * clamp(Math.pow(1 - clamp(A(ux, uy) / 0.07), 2) * vary + 0.5 * Math.pow(1 - clamp(A(ux, uy) / 0.3), 3) * vary);
    d[k + 1] = 255 * clamp(0.5 + cl * 0.75); d[k + 2] = 255 * clamp(Math.pow(1 - clamp(B(ux, uy) / 0.1), 2) * (0.3 + 0.7 * clamp(cl * 2))); d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function pineTexture() { // left 3/4: frond (tip at top); right 1/4: bark
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), R = rng(77); g.lineCap = 'round';
  const green = ['#1b3226', '#233d2d', '#16281e', '#2c4836', '#1e3530', '#334f3a'], cx = 192, tw = [];
  const twig = (x, y, a, len, dep) => { // needle-covered twig, recursing into side twigs
    g.strokeStyle = '#2b2019'; g.lineWidth = 1.5 + dep * 2; g.beginPath(); g.moveTo(x, y); const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; g.lineTo(ex, ey); g.stroke(); const n = Math.ceil(len / 3.2);
    for (let i = 0; i < n; i++) { const t = i / n, px = x + Math.cos(a) * len * t, py = y + Math.sin(a) * len * t, s = i % 2 ? 1 : -1, b = a + s * (0.35 + R() * 0.75), l = 9 + R() * 12; g.strokeStyle = green[(R() * 6) | 0]; g.lineWidth = 1.6 + R() * 1.2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); g.stroke(); }
    tw.push([x, y, a, len]); if (dep > 0) for (let i = 1; i < dep * 4 + 1; i++) { const t = i / (dep * 4 + 1) + R() * 0.08, s = i % 2 ? 1 : -1; twig(x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, a + s * (0.5 + R() * 0.35), len * (0.55 - t * 0.25) * (0.7 + R() * 0.5), dep - 1); }
  };
  twig(cx, 508, -Math.PI / 2, 455, 0);
  for (let i = 0; i < 11; i++) { const y = 478 - i * 38, L = 165 * Math.pow(1 - i / 12.5, 0.7); for (const s of [-1, 1]) twig(cx, y + (R() - 0.5) * 26, -Math.PI / 2 + s * (0.62 + R() * 0.42), L * (0.65 + R() * 0.45), 1); }
  for (const t of tw) { const n = Math.ceil(t[3] / 8); for (let i = 0; i < n; i++) { if (R() < 0.42) continue; const q = 0.1 + i / n * 0.85, r = 4 + R() * 9; g.fillStyle = `rgba(${200 + R() * 40 | 0},${214 + R() * 30 | 0},238,${0.5 + R() * 0.45})`; g.beginPath(); g.ellipse(t[0] + Math.cos(t[2]) * t[3] * q, t[1] + Math.sin(t[2]) * t[3] * q, r * 1.4, r * 0.7, t[2], 0, 7); g.fill(); } }
  const im = g.createLinearGradient(392, 0, 512, 0); im.addColorStop(0, '#1c1613'); im.addColorStop(0.5, '#43362c'); im.addColorStop(1, '#1c1613'); g.fillStyle = im; g.fillRect(392, 0, 120, 512);
  for (let i = 0; i < 520; i++) { g.strokeStyle = R() < 0.5 ? 'rgba(12,9,8,.6)' : 'rgba(104,88,74,.45)'; g.lineWidth = 1 + R() * 3; const x = 392 + R() * 120, y = R() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R() * 8 - 4, y + 12 + R() * 34); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function bannerTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d'), R = rng(5);
  g.fillStyle = '#7c1420'; g.beginPath(); g.moveTo(6, 0); g.lineTo(250, 0); g.lineTo(246, 440); for (let i = 0; i <= 12; i++) g.lineTo(246 - i * 19.7, 440 + (i % 2 ? 60 : 10) * (0.5 + R() * 0.6) + (6 - Math.abs(i - 6)) * 5); g.closePath(); g.fill(); g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 900; i++) { g.fillStyle = R() < 0.5 ? 'rgba(20,0,6,.10)' : 'rgba(255,120,100,.05)'; g.fillRect(R() * 256, R() * 512, 2 + R() * 3, 20 + R() * 60); }
  g.strokeStyle = '#d9a648'; g.lineWidth = 7; g.strokeRect(20, 14, 216, 560); g.save(); g.translate(128, 210); g.lineWidth = 9;
  for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -88); g.moveTo(0, -44); g.lineTo(24, -66); g.moveTo(0, -44); g.lineTo(-24, -66); g.stroke(); } g.beginPath(); g.arc(0, 0, 24, 0, 7); g.stroke(); g.restore();
  const s = g.createLinearGradient(0, 300, 0, 512); s.addColorStop(0, 'rgba(210,225,245,0)'); s.addColorStop(1, 'rgba(210,225,245,.45)'); g.fillStyle = s; g.fillRect(0, 0, 256, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------------------------------------------------------------- materials
function iceMaterial(tex, uT, { lake = false, glow = 0.12, cave = false } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0, clearcoat: lake ? 0.6 : 0.8, clearcoatRoughness: 0.12, vertexColors: true, ior: 1.31, specularIntensity: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uIce = { value: tex }; s.uniforms.uTime = uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIP; varying vec3 vIN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vIP=(modelMatrix*vec4(position,1.)).xyz; vIN=normalize(mat3(modelMatrix)*normal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vIP; varying vec3 vIN; uniform sampler2D uIce; uniform float uTime; float iceSnow; float iceF; vec3 iceT; vec3 iceGlow;
vec3 iceTap(vec3 p, vec3 w){ return texture2D(uIce,p.zy).rgb*w.x+texture2D(uIce,p.xz).rgb*w.y+texture2D(uIce,p.xy).rgb*w.z; }`)
      .replace('#include <color_fragment>', lake ? `
 { vec3 vd=normalize(cameraPosition-vIP); vec2 p=vIP.xz; vec2 par=vd.xz/max(vd.y,.22);
 vec3 a=texture2D(uIce,p*.055).rgb, b=texture2D(uIce,p*.13+.37-par*.05).rgb, c=texture2D(uIce,p*.031+.71-par*.045).rgb, d=texture2D(uIce,p*.5).rgb;
 iceT=a; float cloud=smoothstep(.35,.8,b.g*.6+c.g*.5);
 vec3 deep=mix(vec3(.006,.035,.06),vec3(.03,.13,.18),cloud);
 deep+=vec3(.10,.26,.32)*c.r*.55+vec3(.18,.38,.44)*b.r*.5; 
 float cr=clamp(a.r*1.1+d.b*.16,0.,1.); deep=mix(deep,vec3(.62,.8,.88),cr*.75);
 float n=texture2D(uIce,p*.021+.13).g*.65+texture2D(uIce,p*.09).g*.35; iceSnow=smoothstep(.56,.66,n+(vColor.r-.5)*1.2)*.94;
 deep=mix(deep,vec3(.70,.78,.90),iceSnow); diffuseColor.rgb=deep; iceGlow=vec3(.01,.045,.06)*(cloud+c.r)*(1.-iceSnow); iceF=0.; }` : `
 { vec3 vd=normalize(cameraPosition-vIP); vec3 w=pow(abs(vIN),vec3(4.)); w/=w.x+w.y+w.z; vec3 pp=vIP*.16; 
 vec3 a=iceTap(pp,w), b=iceTap(pp*.6-vd*.09+.31,w), d=iceTap(vIP*.7,w); iceT=d;
 float f=1.-clamp(dot(vd,normalize(vIN)),0.,1.); iceF=f;
 vec3 deep=mix(vec3(.035,.15,.24),vec3(.16,.40,.52),b.g); deep=mix(deep,vec3(.42,.68,.80),smoothstep(.3,.9,a.g)*.55);
 deep+=vec3(.3,.5,.56)*(b.r*.35+a.r*.45)+vec3(.12,.2,.22)*d.b*.5; deep*=vColor.rgb*vColor.rgb;
 iceSnow=smoothstep(.45,.8,vIN.y+(d.g-.5)*.5); deep=mix(deep,vec3(.74,.82,.93),iceSnow); diffuseColor.rgb=deep;
 iceGlow=(vec3(.05,.30,.42)*(.35+b.g)+vec3(.12,.42,.5)*b.r)*vColor.b*(1.-iceSnow)*${glow.toFixed(3)}*(.5+1.4*f); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor+(iceT.g-.4)*.3+iceT.r*.35,.92,iceSnow); roughnessFactor=clamp(roughnessFactor,.05,1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 { vec3 g=${lake ? 'vec3((texture2D(uIce,vIP.xz*.17).g-texture2D(uIce,vIP.xz*.17+vec2(.012,0.)).g),0.,(texture2D(uIce,vIP.xz*.17).g-texture2D(uIce,vIP.xz*.17+vec2(0.,.012)).g))*1.1' : '(iceTap(vIP*.33+.2,vec3(.34,.33,.33))-iceTap(vIP*.33+.215,vec3(.33)))*2.2'};
 normal=normalize(normal+(viewMatrix*vec4(g,0.)).xyz); }`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normalize(mix(nonPerturbedNormal,normal,.5));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat*=1.-iceSnow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=iceGlow;');
    if (cave) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse*=.3; reflectedLight.indirectSpecular*=.35;').replace('deep*=vColor.rgb*vColor.rgb;', 'deep*=vColor.rgb*vColor.rgb*.8;');
  };
  m.customProgramCacheKey = () => 'l2ice' + lake + glow + cave; return m;
}
function crystalMaterial(uT, tex) {
  const m = new THREE.MeshStandardMaterial({ color: 0x1c6a88, roughness: 0.1, metalness: 0, vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uT; s.uniforms.uIce = { value: tex }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vIP=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vIP; uniform float uTime; uniform sampler2D uIce;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 { vec3 vd=normalize(vViewPosition); float f=pow(clamp(1.-abs(dot(vd,normal)),0.,1.),1.5); vec3 q=(vIP-normalize(cameraPosition-vIP)*.22)*.55; vec3 a=texture2D(uIce,q.xy+q.z*.6).rgb, b=texture2D(uIce,q.zy*1.7+q.x*.5).rgb; float vein=a.r*.22+b.b*.3, cl=smoothstep(.25,.85,a.g*.6+b.g*.5);
 float p=.85+.15*sin(uTime*1.1+vIP.x*.7+vIP.z*.5); totalEmissiveRadiance+=vColor.rgb*vColor.rgb*(vec3(.01,.16,.28)*(.25+1.3*cl)+vec3(.10,.42,.5)*vein+vec3(.12,.5,.7)*f)*p; }`);
  }; m.customProgramCacheKey = () => 'l2crystal'; return m;
}
function bannerMaterial(map, uT) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x7a1c14, emissiveMap: map, emissiveIntensity: 0.35 });
  m.onBeforeCompile = (s) => { s.uniforms.uTime = uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
 { float k=1.-uv.y, ph=position.x*.6+position.z*.6; transformed+=normal*(sin(uTime*2.1+ph-k*4.)*.16+sin(uTime*3.7+ph*2.-k*7.+uv.x*3.)*.06+.12)*k; }`); };
  m.customProgramCacheKey = () => 'l2banner'; return m;
}
function pineMaterial(map, uT) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.88, vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
 { float ph=instanceMatrix[3].x*.4+instanceMatrix[3].z*.3; float k=position.y*.012*length(position.xz)+position.y*position.y*.0006; transformed.x+=sin(uTime*1.1+ph)*k; transformed.z+=cos(uTime*.9+ph)*k*.6; }
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `
 if(vMapUv.x<.75){ float sn=smoothstep(.02,.16,dot(diffuseColor.rgb,vec3(.33))+.05); float up=gl_FrontFacing?1.:.0; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.75,.88),up*(.30+.6*sn)*vColor.b)*mix(.55,1.,up); }
 diffuseColor.rgb*=vColor.rgb;`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize(vNormal); nonPerturbedNormal=normal;');
  }; m.customProgramCacheKey = () => 'l2pine'; return m;
}
function flameMaterial(uT) {
  return new THREE.ShaderMaterial({ uniforms: { uTime: uT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vU; varying float vS; void main(){ vU=uv; vec4 c=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); vS=c.x*3.1+c.z*1.7; float s=length(instanceMatrix[0].xyz); vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); c.xyz+=(r*position.x+vec3(0.,1.,0.)*position.y)*s; vec4 mv=viewMatrix*c; mv.z+=.25*s; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vU; varying float vS; uniform float uTime; float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){ vec2 p=(vU-.5)*2.; float y=(p.y+.42)/1.1; float t=uTime*1.7+vS; vec2 q=vec2(p.x*3.4,p.y*2.6-t*1.5); float w=n(q)*.6+n(q*2.3+3.)*.4; float x=p.x+(w-.5)*.55*clamp(y,0.,1.);
 float d=abs(x)/(.33*pow(clamp(1.-y,0.,1.),.62)*(smoothstep(-.12,.16,y))+.001); float f=smoothstep(1.,.25,d)*step(-.12,y)*step(y,1.); f*=smoothstep(.0,.55,w+.55-y*.75);
 vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.55,.12),f); c=mix(c,vec3(1.,.88,.5),smoothstep(.55,1.,f)); float r=length(p*vec2(1.,.9)+vec2(0.,.12)); float g=pow(max(0.,1.-r),2.6);
 gl_FragColor=vec4(c*f*2.6+vec3(1.,.38,.09)*g*.42*(.9+.1*sin(t*7.)),1.); }` });
}
function mistMaterial(map, uT) {
  return new THREE.ShaderMaterial({ uniforms: { uTime: uT, uIce: { value: map } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; varying vec3 vP; attribute vec3 color; varying vec3 vC; varying float vD; void main(){ vU=uv; vC=color; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vec4 m=viewMatrix*w; vD=-m.z; gl_Position=projectionMatrix*m; }',
    fragmentShader: 'varying vec2 vU; varying vec3 vP; varying vec3 vC; varying float vD; uniform float uTime; uniform sampler2D uIce; void main(){ vec2 p=vP.xz*.018+vP.y*.05; float a=texture2D(uIce,p+vec2(uTime*.006,uTime*.003)).g*.6+texture2D(uIce,p*2.3-vec2(uTime*.011,0.)).g*.4; float e=1.-smoothstep(.15,.5,length(vU-.5)); gl_FragColor=vec4(vC,smoothstep(.36,.75,a)*e*.55*smoothstep(1.5,9.,vD)); }' });
}

// ---------------------------------------------------------------- pines
function pineGeo(seed, H, rad, droop, cards, seg) {
  const R = rng(seed), pos = [], nor = [], uv = [], col = [], idx = [];
  const push = (p, n, u, v, c, b) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v); col.push(c, c, b); return pos.length / 3 - 1; };
  const rs = seg > 1 ? 7 : 4, hs = seg > 1 ? 4 : 1; // trunk
  for (let j = 0; j <= hs; j++) for (let i = 0; i <= rs; i++) { const a = i / rs * Math.PI * 2, t = j / hs, r = lerp(H * 0.021 + 0.05, 0.02, t) * (j ? 1 : 1.45), n = V(Math.cos(a), 0, Math.sin(a)); push(V(n.x * r, t * H * 0.97 - (j ? 0 : 0.5), n.z * r), n, 0.78 + 0.2 * (i / rs), t * 3, 0.85, 0.85); }
  for (let j = 0; j < hs; j++) for (let i = 0; i < rs; i++) { const a = j * (rs + 1) + i, b = a + rs + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const lean = (R() - 0.5) * 0.02;
  for (let k = 0; k < cards; k++) {
    const t = Math.pow((k + 0.3) / cards, 0.86), y = lerp(H * 0.1, H * 0.985, t), a = k * 2.399 + R() * 0.5;
    const L = rad * Math.pow(1 - t, 0.8) * (0.72 + R() * 0.45) + 0.34, w = L * (seg > 1 ? 0.4 : 0.66) + 0.13, dr = droop * (1 - t * 0.75) * (0.8 + R() * 0.5);
    const o = V(Math.cos(a), 0, Math.sin(a)), sd = V(-o.z, 0, o.x), base = pos.length / 3;
    for (let j = 0; j <= seg; j++) { const s = j / seg, py = y + L * (0.16 * s * (t > 0.8 ? 3 : 1) - dr * s * s); for (let i = -1; i <= 1; i++) { const p = V(o.x * L * s, py - Math.abs(i) * w * 0.38, o.z * L * s).addScaledVector(sd, i * w), n = V(o.x * 0.75 * (0.4 + s) + sd.x * i * 0.5, 0.8, o.z * 0.75 * (0.4 + s) + sd.z * i * 0.5).normalize(); p.x += lean * y; push(p, n, 0.375 + i * 0.37, 0.01 + s * 0.97, lerp(0.42, 1.05, s), lerp(0.42, 1.05, s)); } }
    for (let j = 0; j < seg; j++) for (let i = 0; i < 2; i++) { const p = base + j * 3 + i; idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}

// ================================================================ level
export function createLevel(G) {
  const tex = G.tex, group = new THREE.Group(); group.name = 'Frostspire';
  const R = rng(20260), colliders = [], climbs = [], lightsrc = [], flames = [], uT = { value: 0 }, own = [];
  const keep = (x) => { own.push(x); return x; };
  const cbox = (x, y, z, hx, hy, hz, yaw = 0, e = { surface: 'stone' }) => { const c = makeBox(x, y, z, hx, hy, hz, yaw, e); colliders.push(c); return c; };
  const ccyl = (x, y, z, r, hh, e = { surface: 'stone' }) => { const c = makeCyl(x, y, z, r, hh, e); colliders.push(c); return c; };

  // ---- bake terrain
  const H = new Float32Array(NV * NV), D = new Float32Array(NV * NV);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) { const x = i * CELL - HALF, z = j * CELL - HALF; H[j * NV + i] = sculpt(x, z); D[j * NV + i] = near.d; }
  for (let pass = 0; pass < 2; pass++) { const c = H.slice(); for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) { const x = i * CELL - HALF, z = j * CELL - HALF; let k = 1; for (const w of WALLS) if (Math.abs(x - w.x) < 7 && Math.abs(z - w.z) < 7) k = Math.min(k, smoothstep(4.5, 7, Math.hypot(x - w.x, z - w.z))); if (k <= 0) continue; const o = j * NV + i; H[o] = lerp(c[o], (c[o] * 4 + (c[o - 1] + c[o + 1] + c[o - NV] + c[o + NV]) * 2 + c[o - NV - 1] + c[o - NV + 1] + c[o + NV - 1] + c[o + NV + 1]) / 16, k); } }
  const bil = (A, x, z) => { // identical triangulation to the mesh
    let u = (x + HALF) / CELL, v = (z + HALF) / CELL; u = clamp(u, 0, N - 1e-4); v = clamp(v, 0, N - 1e-4); const i = u | 0, j = v | 0; u -= i; v -= j;
    const k = j * NV + i, a = A[k], b = A[k + 1], c = A[k + NV], d = A[k + NV + 1]; return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  const heightAt = (x, z) => bil(H, x, z), routeD = (x, z) => bil(D, x, z);
  const slopeNy = (x, z) => { const e = 0.6; return 2 * e / Math.hypot(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)); };

  // ---- materials
  const iceTex = keep(iceTexture());
  const terrainMat = keep(tex.terrain({ base: 'snow', slope: 'snowrock', extra: 'snowrock', scale: 0.22, slopeScale: 0.13 }));
  const mats = {
    rock: keep(tex.triplanar('snowrock', { scale: 0.2, top: 'snow', topAmount: 0.62, vertexColors: true, color: new THREE.Color(0.8, 0.9, 1.1) })),
    stone: keep(tex.triplanar('rock', { scale: 0.45, top: 'snow', topAmount: 0.2, vertexColors: true, color: new THREE.Color(1.25, 1.5, 1.95) })),
    wood: keep(tex.triplanar('wood', { scale: 0.6, top: 'snow', topAmount: 0.3, vertexColors: true, color: 0xb0a090 })),
    metal: keep(tex.triplanar('darkmetal', { scale: 0.9, vertexColors: true })),
    rope: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })),
    snow: keep(tex.triplanar('snow', { scale: 0.3, vertexColors: true })),
    ice: keep(iceMaterial(iceTex, uT, { glow: 0.24 })), cave: keep(iceMaterial(iceTex, uT, { cave: true, glow: 0.05 })), crystal: keep(crystalMaterial(uT, iceTex)), banner: keep(bannerMaterial(keep(bannerTexture()), uT)), mist: keep(mistMaterial(iceTex, uT)),
  };
  // ---- static batches: merged per material and 80 m region
  const bins = new Map();
  const add = (mat, g, color) => { norm(g, color); g.computeBoundingBox(); const b = g.boundingBox, k = `${mat}|${Math.floor(((b.min.x + b.max.x) / 2 + 120) / 80)}|${Math.floor(((b.min.z + b.max.z) / 2 + 120) / 80)}`; if (!bins.has(k)) bins.set(k, []); bins.get(k).push(g); };

  // ---- terrain meshes
  const NX = new Float32Array(NV * NV * 3), vis = new Float32Array(NV * NV);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) { const k = j * NV + i, a = H[j * NV + Math.max(0, i - 1)], b = H[j * NV + Math.min(N, i + 1)], c = H[Math.max(0, j - 1) * NV + i], d = H[Math.min(N, j + 1) * NV + i], l = Math.hypot(a - b, 2 * CELL, c - d); NX[k * 3] = (a - b) / l; NX[k * 3 + 1] = 2 * CELL / l; NX[k * 3 + 2] = (c - d) / l; const e = lakeE(i * CELL - HALF, j * CELL - HALF); vis[k] = H[k] - (e < 1.02 ? 0.5 * smoothstep(1.02, 0.9, e) : 0); }
  const CH = 60;
  for (let cj = 0; cj < N / CH; cj++) for (let ci = 0; ci < N / CH; ci++) {
    const n = CH + 1, p = new Float32Array(n * n * 3), no = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), ma = new Float32Array(n * n), idx = new Uint16Array(CH * CH * 6); let q = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gi = ci * CH + i, gj = cj * CH + j, k = gj * NV + gi, o = j * n + i, x = gi * CELL - HALF, z = gj * CELL - HALF;
      p[o * 3] = x; p[o * 3 + 1] = vis[k]; p[o * 3 + 2] = z; no[o * 3] = NX[k * 3]; no[o * 3 + 1] = NX[k * 3 + 1]; no[o * 3 + 2] = NX[k * 3 + 2]; uv[o * 2] = x * 0.2; uv[o * 2 + 1] = z * 0.2;
      ma[o] = 0.85 * (1 - smoothstep(0.7, 2.7, D[k] + noise2(x * 0.45, z * 0.45) * 0.9)) * (0.55 + 0.45 * noise2(x * 0.9 + 5, z * 0.9));
      if (i < CH && j < CH) { idx[q++] = o; idx[q++] = o + n; idx[q++] = o + 1; idx[q++] = o + 1; idx[q++] = o + n; idx[q++] = o + n + 1; }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aMask', new THREE.BufferAttribute(ma, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(keep(g), terrainMat); m.receiveShadow = m.castShadow = true; group.add(m);
  }
  { // outer valley and the ring of distant peaks
    const na = 280, rs = []; for (let r = 84; r < 500; r *= r > 215 ? 1.03 : 1.05) rs.push(r); const p = [], uv = [], ma = [], idx = [];
    for (const r of rs) for (let i = 0; i <= na; i++) { const a = i / na * Math.PI * 2; let x = Math.cos(a) * r, z = Math.sin(a) * r; const inn = Math.max(Math.abs(x), Math.abs(z)); let y = wild(x, z, 60, 99); if (inn < HALF + 1) y -= 1.2 + smoothstep(0, 9, HALF + 1 - inn) * 30; p.push(x, y, z); uv.push(x * 0.2, z * 0.2); ma.push(0); }
    for (let j = 0; j + 1 < rs.length; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i, b = a + na + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aMask', new THREE.Float32BufferAttribute(ma, 1)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(keep(g), terrainMat); m.receiveShadow = false; group.add(m);
  }
  { // frozen lake
    const p = [], idx = [], col = [], na = 72, nr = 14;
    for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) { const a = i / na * Math.PI * 2, t = j / nr * 1.17, x = LAKE.x + Math.cos(a) * LAKE.rx * t, z = LAKE.z + Math.sin(a) * LAKE.rz * t, e = lakeE(x, z), c = 0.42 + 0.3 * smoothstep(0.75, 1.02, e); p.push(x, LAKE.y + 0.005, z); col.push(c, c, c); }
    for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i, b = a + na + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); norm(g);
    const m = new THREE.Mesh(keep(g), keep(iceMaterial(iceTex, uT, { lake: true }))); m.receiveShadow = true; group.add(m);
  }

  // ---- props
  const protos = [1, 2, 3, 4, 5].map((s) => rockProto(s * 13, 5)), small = [6, 7].map((s) => rockProto(s * 13, 2));
  const rock = (x, z, s, { y = null, sy = 1, solid = true, mat = 'rock', sink = 0.3, tint = 1 } = {}) => {
    const g = (s < 0.6 ? small[(R() * 2) | 0] : protos[(R() * 5) | 0]).clone(), yy = y ?? heightAt(x, z), c = tmpC.setRGB(tint * (0.85 + R() * 0.25), tint * (0.86 + R() * 0.24), tint * (0.9 + R() * 0.22)).getHex();
    g.scale(s * (0.85 + R() * 0.35), s * sy, s * (0.85 + R() * 0.35)); place(g, x, yy + s * sy * (0.75 - sink), z, (R() - 0.5) * 0.35, R() * 6.28, (R() - 0.5) * 0.35); add(mat, g, c);
    if (solid && s > 0.55) { const top = s * sy * (1.6 - sink); ccyl(x, yy + top / 2 - 0.5, z, s * 0.86, top / 2 + 0.5); }
  };
  const keepout = [[-53, 105], [-56, 109], [-50, 109], [-57, 103]];
  const brazier = (x, z, { y = null, s = 1, light = 1, solid = true } = {}) => {
    keepout.push([x, z]); const yy = y ?? heightAt(x, z), prof = [[0.02, 0], [0.34, 0], [0.36, 0.07], [0.2, 0.13], [0.11, 0.3], [0.09, 0.62], [0.13, 0.8], [0.2, 0.86], [0.42, 1.0], [0.52, 1.2], [0.55, 1.27], [0.5, 1.27], [0.4, 1.12], [0.02, 1.08]].map((p) => new THREE.Vector2(p[0], p[1]));
    add('metal', place(norm(new THREE.LatheGeometry(prof, 12)), x, yy - 0.03, z, 0, 0, 0, s), 0x8c8680);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; add('metal', place(tube([V(0.5, 1.2, 0), V(0.62, 1.42, 0), V(0.54, 1.62, 0)], 0.028, 6, 5), x, yy - 0.03, z, 0, a, 0, s), 0x807870); }
    for (let i = 0; i < 6; i++) { const a = R() * 6.28; add('rope', place(block(0.34 * s, 0.12 * s, 0.13 * s, 0.03), x + Math.cos(a) * 0.17 * s, yy + 1.17 * s, z + Math.sin(a) * 0.17 * s, 0.2, a, 0.5), i % 2 ? 0x1a0d08 : 0x5a1c08); }
    if (solid) ccyl(x, yy + 0.65 * s, z, 0.42 * s, 0.68 * s, { surface: 'metal' });
    flames.push([x, yy + 1.72 * s, z, 1.05 * s]); if (light) lightsrc.push({ p: V(x, yy + 2.1 * s, z), c: new THREE.Color(1, 0.46, 0.16), i: 55 * light, d: 19 });
  };
  const bannerPole = (x, z, yaw, h = 4.6) => {
    const y = heightAt(x, z); keepout.push([x, z]); add('wood', place(norm(new THREE.CylinderGeometry(0.055, 0.085, h + 0.6, 7)), x, y + h / 2 - 0.3, z, 0, 0, (R() - 0.5) * 0.06), 0x8a7868);
    add('wood', place(norm(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6)), x + Math.sin(yaw) * 0.09, y + h - 0.25, z + Math.cos(yaw) * 0.09, 0, yaw, Math.PI / 2), 0x8a7868);
    const g = new THREE.PlaneGeometry(1.25, 2.7, 6, 14); g.translate(0, -1.35, 0); add('banner', place(g, x + Math.sin(yaw) * 0.14, y + h - 0.28, z + Math.cos(yaw) * 0.14, 0, yaw)); add('metal', place(norm(new THREE.ConeGeometry(0.08, 0.35, 6)), x, y + h + 0.1, z), 0xc9a050);
    ccyl(x, y + h / 2, z, 0.12, h / 2, { surface: 'wood', noCamera: true });
  };
  const hang = (x, y, z, yaw, w = 1.25, h = 2.7) => { const g = new THREE.PlaneGeometry(w, h, 6, 14); g.translate(0, -h / 2, 0); add('banner', place(g, x, y, z, 0, yaw)); };
  const icicles = (a, b, n, len = 1, wob = 0.15) => { for (let i = 0; i < n; i++) { const t = (i + R() * 0.8) / n; const L = len * (0.25 + R() * R() * 1.1); add('ice', place(icicle(R, L, 0.035 + L * 0.055), lerp(a.x, b.x, t) + (R() - 0.5) * wob, lerp(a.y, b.y, t) + 0.05, lerp(a.z, b.z, t) + (R() - 0.5) * wob)); } };
  /** Coursed masonry with a crumbling skyline. hf(x) = height along local x; holes [x0, x1, y0, y1] are clean openings (y0 0 = doorway). */
  const wall = (cx, y0, cz, yaw, len, th, hf, { holes = [], tint = 0xffffff, bl = 1.15, ch = 0.56 } = {}) => {
    const cs = Math.cos(yaw), sn = Math.sin(yaw), W = (lx, lz) => [cx + lx * cs + lz * sn, cz - lx * sn + lz * cs]; let maxh = 0; for (let x = -len / 2; x <= len / 2; x += 0.5) maxh = Math.max(maxh, hf(x));
    const put = (a, b, y, h, t) => { const g = block(b - a - 0.02, h - 0.02, t, 0.055, 0.035, R), [wx, wz] = W((a + b) / 2, (R() - 0.5) * 0.06); add('stone', place(g, wx, y0 + y, wz, 0, yaw + (R() - 0.5) * 0.02), tmpC.set(tint).multiplyScalar(0.66 + R() * 0.42).getHex()); };
    for (let k = 0; k * ch < maxh; k++) for (let x = -len / 2 - (k % 2 ? bl / 2 : 0); x < len / 2 - 0.15;) {
      const w0 = bl * (0.75 + R() * 0.5); let a = Math.max(x, -len / 2), b = Math.min(x + w0, len / 2); if (len / 2 - b < 0.3) b = len / 2; x = b === len / 2 ? 1e9 : x + w0; const m = (a + b) / 2, y = (k + 0.5) * ch; if (b - a < 0.2 || y > hf(m) - ch * 0.35) continue;
      let parts = [[a, b]]; for (const h of holes) if (y > h[2] && y < h[3]) parts = parts.flatMap(([p, q]) => [[p, Math.min(q, h[0])], [Math.max(p, h[1]), q]]); for (const [p, q] of parts) if (q - p > 0.12) put(p, q, y, ch, th * (0.94 + R() * 0.12));
    }
    for (const h of holes) if (hf((h[0] + h[1]) / 2) > h[3] - 0.3) { put(h[0] - 0.45, h[1] + 0.45, h[3] + 0.12, 0.62, th * 1.18); if (h[2] > 0) put(h[0] - 0.3, h[1] + 0.3, h[2] - 0.05, 0.3, th * 1.25); }
    const br = [-len / 2, len / 2]; for (const h of holes) if (!h[2]) br.push(h[0], h[1]); br.sort((a, b) => a - b);
    for (let i = 0; i + 1 < br.length; i++) { const L = br[i + 1] - br[i], ns = Math.max(1, Math.round(L / 2)), sl = L / ns, door = holes.find((h) => !h[2] && br[i] >= h[0] - 0.01 && br[i + 1] <= h[1] + 0.01); for (let j = 0; j < ns; j++) { const x = br[i] + (j + 0.5) * sl, h = Math.min(hf(x - sl * 0.25), hf(x + sl * 0.25)) - 0.1, lo = door ? door[3] - 0.15 : -0.5; if (h - lo > 0.6) { const [wx, wz] = W(x, 0); cbox(wx, y0 + (h + lo) / 2, wz, sl / 2, (h - lo) / 2, th / 2, yaw); } } }
  };
  const spire = (x, z, y, r, h, tiltx, tiltz, o = {}) => { add('ice', place(crystal(R, r, h, o), x, y, z, tiltx, R() * 0.6, tiltz)); if (o.solid !== false) ccyl(x, y + Math.min(h * 0.35, 4) - 0.5, z, r * 0.95, Math.min(h * 0.35, 4) + 0.5); };

  /** Weathered rock buttress: displaced block with a snow cap. y = bottom. */
  const pillar = (x, y, z, w, h, d, yaw = 0, amp = 1) => {
    let b = new THREE.BoxGeometry(w, h, d, 7, Math.max(6, Math.round(h * 1.5)), 7); b.deleteAttribute('uv'); b.deleteAttribute('normal'); b = mergeVertices(b, 1e-3); const p = b.attributes.position, o = x * 0.7 + z * 1.3;
    for (let k = 0; k < p.count; k++) { let X = p.getX(k), Y = p.getY(k), Z = p.getZ(k); const t = Y / h + 0.5, q = Math.min(1, Math.hypot(X / w, Z / d) * 1.41 / 0.78), rd = Math.max(Math.abs(X) / w, Math.abs(Z) / d) * 2, sh = q > 0.99 ? 0.86 : 1, n = noise3(X * 0.8 + o, Y * 0.35, Z * 0.8) * 0.42 + noise3(X * 1.9 + o, Y * 0.9, Z * 1.9) * 0.2 + Math.abs(noise3(o, Y * 1.1, X * 0.3)) * 0.18, f = (1.14 - t * 0.26) * sh + n * amp * rd / Math.min(w, d); X *= f; Z *= f; if (t > 0.98) Y += 0.35 * (1 - rd * rd) + noise2(X + o, Z) * 0.3; p.setXYZ(k, X, Y, Z); }
    b.computeVertexNormals(); add('rock', place(norm(b), x, y + h / 2, z, 0, yaw), tmpC.setRGB(0.85 + R() * 0.2, 0.87 + R() * 0.2, 0.92 + R() * 0.2).getHex());
  };

  // ---- climb walls: frozen waterfalls
  const fall = (x, y, z, nx, nz, w, h, { bulge = 0.26, skirt = 0.8, flat = false } = {}) => { // front surface stays within `bulge` of the plane
    const nu = Math.ceil(w * 6), nv = Math.ceil(h * 3), p = [], col = [], idx = [], sx = nz, sz = -nx, o = x * 1.7 + z;
    const top = 3, row = nu + 1; // `top` rows roll back over the lip
    for (let j = 0; j <= nv + top; j++) for (let i = 0; i <= nu; i++) {
      const t = Math.min(1, j / nv), u = (i / nu - 0.5) * w, back = j > nv ? (j - nv) / top : 0; const e = Math.abs(i / nu - 0.5) * 2, yy0 = t * h;
      const wa = u + noise2(u * 0.7 + o, t * h * 0.22) * 0.5, c1 = Math.abs(Math.sin(wa * 2.3 + o)), c2 = Math.abs(Math.sin(wa * 5.9 + noise2(u, t * h * 0.5 + o) * 1.6)), fl = Math.pow(1 - t, 3) * 0.35;
      let q = (c1 * 0.6 + c2 * 0.32 + 0.14 * noise2(u * 5 + o, t * h * 1.6)) * bulge * (1 + fl); q -= 0.1; const eg = e + noise2(yy0 * 0.8 + o, i > nu / 2 ? 3 : 9) * 0.14 + noise2(yy0 * 2.7, o + (i > nu / 2 ? 1 : 5)) * 0.05; q -= smoothstep(0.8, 0.98, eg) * 1.5; q += Math.pow(1 - t, 6) * 0.25; const yy = y - (j ? 0 : 0.3) + t * h + (back ? 0.03 - back * 0.02 + 0.02 * c1 : 0); if (back) q = lerp(q, -skirt, back); else if (t > 0.94) q *= 1 - (t - 0.94) * 4;
      p.push(x + sx * u + nx * q, yy, z + sz * u + nz * q); const s = clamp(0.25 + c1 * 0.55 + c2 * 0.3); col.push(lerp(0.62, 1.15, s), lerp(0.8, 1.15, s), lerp(0.95, 1.15, s));
    }
    for (let j = 0; j < nv + top; j++) for (let i = 0; i < nu; i++) { const a = j * row + i, b = a + row; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); add('ice', norm(g));
  };
  for (const w of WALLS) {
    const yaw = Math.atan2(w.nx, w.nz), sx = w.nz, sz = -w.nx, at = (u, q) => [w.x + sx * u + w.nx * q, w.z + sz * u + w.nz * q];
    climbs.push({ center: V(w.x, w.y, w.z), width: w.w - 0.6, height: w.h, normal: V(w.nx, 0, w.nz) });
    { const [x, z] = at(0, -1.75); cbox(x, w.y + w.h / 2 - 0.5, z, w.w / 2 + 0.9, w.h / 2 + 0.5, 1.75, yaw); }
    fall(w.x, w.y, w.z, w.nx, w.nz, w.w + 1.4, w.h);
    for (const s of [-1, 1]) { // rock jambs hide the wall ends
      { const [x, z] = at(s * (w.w / 2 + 2.25), -1.35); pillar(x, w.y - 0.8, z, 2.7, w.h + 1.9 + R() * 1.3, 3.2, yaw); const [x2, z2] = at(s * (w.w / 2 + 4.4), -1.2); pillar(x2, w.y - 0.8, z2, 2.6, w.h * (0.45 + R() * 0.25), 3, yaw + 0.3 * s); cbox(x2, w.y + w.h * 0.2, z2, 1.2, w.h * 0.2, 1.3, yaw + 0.3 * s); }
      { const [x, z] = at(s * (w.w / 2 + 2.25), -1.35); cbox(x, w.y + w.h / 2 + 0.2, z, 1.3, w.h / 2 + 0.7, 1.5, yaw); }
      { const u = s * (w.w * 0.27), pts = []; for (let k = 0; k <= 8; k++) { const [x, z] = at(u + Math.sin(k * 1.3 + s) * 0.05, k === 8 ? -0.5 : 0.24); pts.push(V(x, w.y + 0.25 + (w.h - 0.15) * k / 8, z)); } const [ax, az] = at(u, -1.35); pts.push(V(ax, w.y + w.h + 0.35, az)); add('rope', tube(pts, 0.042, 30, 5), 0xc89a5c);
        for (let k = 1; k < w.h * 1.6; k++) { const [x, z] = at(u + Math.sin(k * 0.8 + s) * 0.05, 0.24); add('rope', place(norm(new THREE.SphereGeometry(0.075, 6, 4)), x, w.y + 0.3 + k * 0.62, z), 0xb98a50); }
        add('wood', place(norm(new THREE.CylinderGeometry(0.09, 0.12, 1.1, 8)), ax, w.y + w.h + 0.25, az, 0, 0, 0.1 * s), 0x7a6654); }
    }
    for (let k = 0; k * 0.62 < w.h - 0.7; k++) for (const s of [-1, 1]) { // chopped axe-holds with driven pegs
      const u = s * (0.42 + R() * 0.3), y = w.y + 0.55 + k * 0.62 + (s > 0 ? 0.3 : 0), [x, z] = at(u, 0.14); add('wood', place(norm(new THREE.CylinderGeometry(0.035, 0.055, 0.42, 6)), x, y, z, Math.PI / 2 - 0.22, yaw, 0), 0xb08a60);
      const [hx, hz] = at(u, 0.17); add('snow', place(block(0.34, 0.09, 0.2, 0.04), hx, y - 0.09, hz, 0, yaw), 0xdfeaff);
    }
    for (const s of [-1, 1]) { const a = at(s * (w.w / 2 + 0.7), 2.4), b = at(s * (w.w / 2 - 0.2), -3.4); brazier(a[0], a[1], { y: w.y, s: 1.05, light: s < 0 ? 1.2 : 0 }); brazier(b[0], b[1], { y: w.y + w.h, s: 0.9, light: s > 0 ? 1 : 0 }); const c = at(s * (w.w / 2 + 0.3), 0.75); hang(c[0], w.y + w.h - 0.2, c[1], yaw, 1.2, 2.8); }
    for (const s of [-1, 1]) { const a = at(s * (w.w / 2 - 0.3), 0.85), b = at(s * (w.w / 2 + 1), 0.85); add('wood', place(norm(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6)), (a[0] + b[0]) / 2, w.y + w.h - 0.1, (a[1] + b[1]) / 2, 0, yaw, Math.PI / 2), 0x7a6654); }
  }
  // decorative falls: over the lake, at the ravine head, beside the last climb
  for (const [x, z, y, h, w, yaw] of [[-14, 47.6, 3, 9.5, 6, 0.1], [-60.6, -42.6, 9, 26, 7, -Math.PI / 2 - 0.3], [22, -33.4, 45, 11, 5, 0.3], [-8, -33.6, 45, 11, 4, -0.25]]) { const nx = Math.sin(yaw), nz = Math.cos(yaw); let k = 9; while (k > -9 && Math.min(heightAt(x + nx * k - nz * w * 0.4, z + nz * k + nx * w * 0.4), heightAt(x + nx * k + nz * w * 0.4, z + nz * k - nx * w * 0.4)) < y + h * 0.45) k -= 0.4; k -= 0.3; const X = x + nx * k, Z = z + nz * k, y1 = Math.min(heightAt(X + nx * 2.5, Z + nz * 2.5), y + 2) - 0.4, y2 = heightAt(X - nx * 3, Z - nz * 3) + 0.15; if (y2 - y1 > 3) fall(X, y1, Z, nx, nz, w, y2 - y1, { bulge: 1.1, skirt: 4 }); }

  // ---- ice cavern
  {
    const ns = 40, np = 26, pts = TC.getSpacedPoints(ns), pi = [], ci = [], po = [], mo = [], idi = [], ido = [], up = V(0, 1, 0), caps = [[], []];
    for (let k = 0; k <= ns; k++) {
      const c = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(ns, k + 1)], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz), sx = -tz / l, sz = tx / l, belly = Math.sin(k / ns * Math.PI);
      for (let i = 0; i <= np; i++) {
        const t = i / np * Math.PI, w = 4.1, h = 5.0 + belly * 1.5; let lat = Math.cos(t), y = Math.pow(Math.sin(t), 0.75); const n3 = noise3(c.x * 0.5 + lat * 2.4, y * 2.6, c.z * 0.5) * 0.45 + noise3(c.x * 1.3, y * 5, c.z * 1.3 + lat * 5) * 0.22, rib = Math.pow(Math.abs(Math.sin(k * 0.55 + lat)), 3) * 0.25 * y;
        const q = 1 + (n3 * (0.3 + 0.7 * y) - rib) / 4.4; pi.push(c.x + sx * lat * w * q, c.y - 0.25 + y * h * q, c.z + sz * lat * w * q); const s = clamp(0.5 + n3 * 0.9); ci.push(lerp(0.55, 0.95, s), lerp(0.75, 1, s), lerp(0.95, 1.1, s));
        const L = lerp(8.2, -8.2, i / np), ox = c.x + sx * L, oz = c.z + sz * L; routeInfo(ox, oz); const wy = wild(ox, oz, 0, near.tun), e = Math.abs(L) / 8.2, dome = c.y + 7.4 + belly * 1.5 - e * e * 2.2 + 0.7 * noise2(ox * 0.4, oz * 0.4);
        const oy = Math.abs(L) > 6.6 ? wy - 0.25 - (Math.abs(L) - 6.6) * 0.4 : Math.max(wy, dome); po.push(ox, oy, oz); mo.push(0);
        if (k === 0 || k === ns) caps[k ? 1 : 0].push([pi.slice(-3), po.slice(-3)]);
      }
    }
    for (let k = 0; k < ns; k++) for (let i = 0; i < np; i++) { const a = k * (np + 1) + i, b = a + np + 1; idi.push(a, a + 1, b, a + 1, b + 1, b); ido.push(a, b, a + 1, a + 1, b, b + 1); }
    const flip = (I, P) => { // ensure cover faces up / tunnel faces in
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
    let gi = flip(idi, pi); { const mid = (ns >> 1) * (np + 1) + (np >> 1); if (gi.attributes.normal.getY(mid) > 0) { gi = flip(idi.map((v, i) => idi[i - i % 3 + [0, 2, 1][i % 3]]), pi); } } gi.setAttribute('color', new THREE.Float32BufferAttribute(ci, 3)); add('cave', norm(gi));
    let go = flip(ido, po); if (go.attributes.normal.getY((ns >> 1) * (np + 1) + (np >> 1)) < 0) go = flip(ido.map((v, i) => ido[i - i % 3 + [0, 2, 1][i % 3]]), po); go.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(po.length / 3 * 2), 2)); go.setAttribute('aMask', new THREE.Float32BufferAttribute(mo, 1));
    const cover = new THREE.Mesh(keep(go), terrainMat); cover.castShadow = cover.receiveShadow = true; group.add(cover);
    caps.forEach((cap, e) => { const p = [], id = [], nr = 5, k = e ? ns : 0, a = pts[e ? ns - 1 : 1], c = pts[k], out = V(c.x - a.x, 0, c.z - a.z).normalize(); for (let j = 0; j <= nr; j++) cap.forEach(([A, B], i) => { const t = j / nr, m = [0, 1, 2].map((q) => lerp(A[q], B[q], t)), q = Math.sin(t * Math.PI) * (0.5 + 0.7 * noise2(m[0] * 0.8 + m[1], m[2] * 0.8 + m[1] * 0.7)); p.push(m[0] + out.x * q, m[1], m[2] + out.z * q); });
      for (let j = 0; j < nr; j++) for (let i = 0; i < np; i++) { const u = j * (np + 1) + i, v = u + np + 1; if (e) id.push(u, u + 1, v, u + 1, v + 1, v); else id.push(u, v, u + 1, u + 1, v, v + 1); }
      let g = flip(id, p); const nn = g.attributes.normal, m = 2 * (np + 1) + (np >> 1); if (nn.getX(m) * out.x + nn.getZ(m) * out.z < 0) g = flip(id.map((v, i) => id[i - i % 3 + [0, 2, 1][i % 3]]), p); add('rock', norm(g), 0xc2cad8);
      const s = V(-out.z, 0, out.x); // portal dressing
      for (const q of [-1, 1]) for (let j = 0; j < 3; j++) rock(c.x + s.x * q * (5.6 + j * 0.9) + out.x * (0.5 + j * 0.5), c.z + s.z * q * (5.6 + j * 0.9) + out.z * (0.5 + j * 0.5), 1.7 - j * 0.25, { y: c.y - 0.2 + (j === 1 ? 2.6 : 0), solid: j !== 1 });
      for (let j = 0; j < 26; j++) { const t = 0.35 + (j + R() * 0.7) / 26 * (Math.PI - 0.7), L = 0.4 + R() * R() * 2.0 * Math.sin(t); add('ice', place(icicle(R, L, 0.05 + L * 0.055), c.x + s.x * Math.cos(t) * 4.0 + out.x * 0.15, c.y - 0.1 + Math.pow(Math.sin(t), 0.75) * 4.95, c.z + s.z * Math.cos(t) * 4.0 + out.z * 0.15)); }
      brazier(c.x + s.x * 4.6 + out.x * 2.6, c.z + s.z * 4.6 + out.z * 2.6, { light: 1 }); bannerPole(c.x - s.x * 4.7 + out.x * 2.6, c.z - s.z * 4.7 + out.z * 2.6, Math.atan2(out.x, out.z)); });
    for (let k = 1; k < ns; k += 2) { // walls, roof
      const a = pts[k - 1], b = pts[k + 1], c = pts[k], yaw = Math.atan2(b.x - a.x, b.z - a.z), sx = Math.cos(yaw), sz = -Math.sin(yaw), hl = Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.15, belly = Math.sin(k / ns * Math.PI);
      for (const s of [-1, 1]) cbox(c.x + sx * s * 5.0, c.y + 3, c.z + sz * s * 5.0, 1, 3.6, hl, yaw);
      const oy = po[(k * (np + 1) + (np >> 1)) * 3 + 1], lo = c.y + 5.0 + belly * 1.4; cbox(c.x, (oy + lo) / 2, c.z, 5.2, (oy - lo) / 2, hl, yaw);
      if (k > 3 && k < ns - 2) { // crystals along both walls, icicles from the vault
        for (const s of [-1, 1]) { if (R() < 0.3) continue; const n = 2 + (R() * 4 | 0), big = R() < 0.35 ? 1.7 : 1; for (let q = 0; q < n; q++) { const h = (0.5 + R() * 1.25) * big, g = crystal(R, 0.1 * big + h * 0.09, h, { taper: 0.7 }); add('crystal', place(g, c.x + sx * s * (3.55 + R() * 0.45) + (R() - 0.5) * 0.9, c.y - 0.12, c.z + sz * s * (3.55 + R() * 0.45) + (R() - 0.5) * 0.9, (R() - 0.5) * 0.7, R() * 6, s * sx * (0.15 + R() * 0.5)), R() < 0.2 ? 0xc4b8ff : 0xffffff); } }
        for (let q = 0; q < 6; q++) { const l = (R() - 0.5) * 5, L = 0.3 + R() * R() * 1.9; add('ice', place(icicle(R, L, 0.05 + L * 0.06), c.x + sx * l, c.y - 0.1 + Math.pow(Math.sqrt(1 - (l / 4.4) ** 2), 0.8) * (5 + belly * 1.4), c.z + sz * l + (R() - 0.5))); }
      }
    }
    for (const k of [10, 20, 30]) lightsrc.push({ p: V(pts[k].x, pts[k].y + 2.4, pts[k].z), c: new THREE.Color(0.22, 0.75, 1), i: 11, d: 14, still: true });
  }

  // ---- rope-and-plank bridge
  {
    const n = 58, yaw = Math.atan2(BD.x, BD.z), sag = (t) => 28.08 - 1.5 * 4 * t * (1 - t), at = (t, s, y = 0) => V(BA.x + BD.x * BL * t + BS.x * s, sag(t) + y, BA.z + BD.z * BL * t + BS.z * s);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, p = at(t, (R() - 0.5) * 0.12), wd = 2.7 + R() * 0.3, v = 0.55 + R() * 0.45; tmpC.setRGB(v, v * 0.94, v * 0.88); add('wood', place(block(wd, 0.09, BL / n * (0.84 + R() * 0.1), 0.02, 0.02, R), p.x, p.y - 0.05, p.z, (R() - 0.5) * 0.05 + (t - 0.5) * 0.2, yaw + (R() - 0.5) * 0.04, (R() - 0.5) * 0.04), tmpC.getHex()); if (R() < 0.45) add('snow', place(block(0.5 + R() * 1.3, 0.06, BL / n * 0.75, 0.03), p.x + BS.x * (R() - 0.5), p.y + 0.015, p.z + BS.z * (R() - 0.5), 0, yaw)); }
    const nc = 24; for (let i = 0; i < nc; i++) { const t = (i + 0.5) / nc, p = at(t, 0); cbox(p.x, p.y - 0.12, p.z, 1.42, 0.12, BL / nc / 2 + 0.06, yaw, { surface: 'wood', noCamera: true }); for (const s of [-1, 1]) { const q = at(t, s * 1.55); cbox(q.x, q.y + 0.45, q.z, 0.07, 0.6, BL / nc / 2 + 0.05, yaw, { surface: 'wood', noCamera: true }); } }
    for (const s of [-1, 1]) {
      for (const h of [1.08, 0.58, -0.06]) { const pts = []; for (let i = 0; i <= 20; i++) pts.push(at(i / 20, s * (1.52 + (h > 0 ? 0.03 : -0.15)), h + (h > 0 ? Math.sin(i * 1.7) * 0.02 : 0))); add('rope', tube(pts, h > 1 ? 0.05 : 0.036, 44, 5), 0xa07c50); }
      for (let i = 1; i < 26; i++) { const t = i / 26; add('rope', tube([at(t, s * 1.4, -0.06), at(t + 0.004, s * 1.6, 0.5), at(t, s * 1.55, 1.1)], 0.02, 5, 4), 0x8c6c46); }
      for (const t of [-0.012, 1.012]) { const p = at(clamp(t), s * 1.75); p.x += BD.x * BL * (t < 0 ? -0.3 / BL : 0.3 / BL); p.z += BD.z * BL * (t < 0 ? -0.3 / BL : 0.3 / BL); add('wood', place(norm(new THREE.CylinderGeometry(0.15, 0.2, 3.4, 9)), p.x, 29.0, p.z, 0, 0, s * 0.04), 0x8a7664); ccyl(p.x, 29, p.z, 0.2, 1.7, { surface: 'wood', noCamera: true }); add('snow', place(norm(new THREE.SphereGeometry(0.19, 9, 5, 0, 6.3, 0, 1.5)), p.x, 30.68, p.z)); add('rope', place(norm(new THREE.TorusGeometry(0.19, 0.045, 5, 12)), p.x, 29.2, p.z, Math.PI / 2), 0x9a7850); }
      const a = at(0, s * 1.35, -0.12), b = at(1, s * 1.35, -0.12); if (s > 0) icicles(a, at(0.25, 1.35, -0.12), 9, 0.7); else icicles(at(0.75, -1.35, -0.12), b, 9, 0.7);
    }
    const p = at(0, 3.4), q = at(1, 3.2); brazier(p.x - BD.x * 1.6, p.z - BD.z * 1.6, { light: 0.9 }); brazier(q.x + BD.x * 1.6, q.z + BD.z * 1.6, { light: 0.9 }); bannerPole(at(0, -3.2).x - BD.x * 1.5, at(0, -3.2).z - BD.z * 1.5, Math.atan2(-BD.x, -BD.z)); bannerPole(at(1, -3.2).x + BD.x * 1.6, at(1, -3.2).z + BD.z * 1.6, Math.atan2(-BD.x, -BD.z));
    for (let i = 0; i < 46; i++) { const s = -8 + R() * 44, u = (R() - 0.5) * 13, x = BM.x + BD.x * u + BS.x * s, z = BM.z + BD.z * u + BS.z * s; add('ice', place(crystal(R, 0.35 + R() * 0.6, 2 + R() * 5.5, { taper: 0.3 }), x, heightAt(x, z) - 0.4, z, (R() - 0.5) * 0.5, R() * 6, (R() - 0.5) * 0.5)); }
  }
  // ---- side route: slow drifting floe to a pinnacle with a chest
  const at2 = (u, s) => [BM.x + BD.x * u + BS.x * s, BM.z + BD.z * u + BS.z * s];
  const pin = at2(0, 18), PINY = 27.4;
  { // pinnacle
    const p = [], idx = [], na = 26, nh = 26, hgt = 22; for (let j = 0; j <= nh + 3; j++) for (let i = 0; i <= na; i++) { const a = i / na * Math.PI * 2, t = Math.min(1, j / nh), cap = j > nh ? 1 - (j - nh) / 3 : 1, y = PINY - hgt * (1 - t) + (j > nh ? 0 : 0); let r = 2.75 + Math.pow(1 - t, 1.6) * 2.4 + (noise3(Math.cos(a) * 1.4, y * 0.35, Math.sin(a) * 1.4) * 0.7 + noise3(Math.cos(a) * 4, y, Math.sin(a) * 4) * 0.25) * (1 - smoothstep(0.93, 1, t)); r *= cap; p.push(pin[0] + Math.cos(a) * r, y + (j > nh ? 0.02 : 0), pin[1] + Math.sin(a) * r); }
    for (let j = 0; j < nh + 3; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i, b = a + na + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); add('rock', norm(g)); ccyl(pin[0], PINY - 10, pin[1], 2.7, 10);
  }
  const floeC = makeBox(0, PINY - 0.55, 0, 1.6, 0.55, 1.6, Math.atan2(BD.x, BD.z), { dynamic: true, velocity: V(0, 0, 0), surface: 'snow' }); colliders.push(floeC);
  const floe = new THREE.Group(); { const parts = [place(block(3.24, 1.1, 3.24, 0.12, 0.08, R), 0, 0, 0)]; for (let i = 0; i < 9; i++) parts.push(place(norm(crystal(R, 0.3 + R() * 0.35, 1 + R() * 2)), (R() - 0.5) * 2.3, -0.4, (R() - 0.5) * 2.3, Math.PI + (R() - 0.5) * 0.3, R() * 6, (R() - 0.5) * 0.3)); const m = new THREE.Mesh(keep(mergeGeometries(parts.map((g) => norm(g)))), mats.ice); m.castShadow = m.receiveShadow = true; floe.add(m); floe.rotation.y = floeC.yaw; group.add(floe); }
  const setFloe = (t, dt) => { const u = -6.9 + 2.2 * Math.sin(t * 0.55), [x, z] = at2(u, 18), v = floeC.velocity; if (dt > 0) v.set((x - floeC.center.x) / dt, 0, (z - floeC.center.z) / dt); floeC.center.x = x; floeC.center.z = z; floe.position.set(x, PINY - 0.55, z); };
  { const p = at2(-13.5, 21.3); brazier(p[0], p[1], { light: 0, s: 0.85 }); }

  // ---- broken slabs over the crevasse
  const slabs = [];
  { const yaw = Math.atan2(KD.x, KD.z), g = (KLEN - 6.4) / 3; for (let i = 0; i < 2; i++) { const c = g + 1.6 + i * (3.2 + g), x = KA.x + KD.x * c, z = KA.z + KD.z * c, y = 42.4 + i * 0.7; slabs.push(V(x, y, z)); cbox(x, y - 7, z, 2.1, 7, 1.6, yaw);
      let b = new THREE.BoxGeometry(4.2, 14, 3.2, 10, 26, 8); b.deleteAttribute('uv'); b.deleteAttribute('normal'); b = mergeVertices(b, 1e-3); const p = b.attributes.position; for (let k = 0; k < p.count; k++) { const X = p.getX(k), Y = p.getY(k), Z = p.getZ(k), t = smoothstep(7, 5.6, Y), n = noise3(X * 0.9 + i * 9, Y * 0.5, Z * 0.9) * 0.4 + noise3(X * 2.3, Y * 1.3, Z * 2.3 + i) * 0.17, ex = Math.abs(X) > 2 ? Math.sign(X) : 0, ez = Math.abs(Z) > 1.5 ? Math.sign(Z) : 0; p.setXYZ(k, X + ex * n * t - (ex && ez ? ex * 0.12 : 0), Y - (Y > 6.9 && (ex || ez) ? 0.07 : 0), Z + ez * n * t - (ex && ez ? ez * 0.12 : 0)); } b.computeVertexNormals(); add('rock', place(norm(b), x, y - 7, z, 0, yaw)); } }
  for (let i = 0; i < 26; i++) { const s = -8 + R() * 30, u = (R() - 0.5) * 5, x = KA.x + KD.x * (KLEN / 2 + u) + KS.x * s, z = KA.z + KD.z * (KLEN / 2 + u) + KS.z * s; add('ice', place(crystal(R, 0.3 + R() * 0.4, 2 + R() * 4, { taper: 0.3 }), x, heightAt(x, z) - 0.4, z, (R() - 0.5) * 0.5, R() * 6, (R() - 0.5) * 0.5)); }

  // ---- ruined watchtower
  {
    const { x, z, y } = TOWER, s = 4.1, t = 1.0, win = [-0.5, 0.5, 4.6, 6.6], door = [-1.25, 1.25, 0, 3.1];
    wall(x, y, z + s - 0.5, 0, s * 2, t, (u) => 7.8 + u * 0.7 + 0.8 * noise2(u, 3), { holes: [door, win] }); wall(x, y, z - s + 0.5, 0, s * 2, t, (u) => 10.5 + u * 0.35 + noise2(u, 9), { holes: [win] });
    wall(x + s - 0.5, y, z, Math.PI / 2, s * 2 - 2, t, (u) => 11.6 + noise2(u * 0.8, 1) - u * 0.2, { holes: [win] }); wall(x - s + 0.5, y, z, Math.PI / 2, s * 2 - 2, t, (u) => 4.6 + u * 1.1 + 1.4 * noise2(u * 0.9, 5), {});
    for (const [a, b, h] of [[1, 1, 12.5], [1, -1, 13.5], [-1, -1, 9], [-1, 1, 5.5]]) { for (let k = 0; k * 0.7 < h; k++) add('stone', place(block(1.5, 0.68, 1.5, 0.08, 0.05, R), x + a * (s - 0.2), y + 0.35 + k * 0.7, z + b * (s - 0.2), 0, (R() - 0.5) * 0.06), tmpC.setScalar(0.62 + R() * 0.3).getHex()); cbox(x + a * (s - 0.2), y + h / 2, z + b * (s - 0.2), 0.75, h / 2, 0.75); }
    for (const [a, b, c] of [[-1.4, 0.1, 0.12], [0.6, -0.15, -0.2], [2, 0.05, 0.05]]) add('wood', place(block(0.24, 0.28, 7.2, 0.03, 0.03, R), x + a, y + 6.9, z, b * 0.5, c, 0), 0x9a8878);
    add('wood', place(block(0.3, 0.3, 7.5, 0.03), x - 1.5, y + 3.2, z - 0.6, -0.85, 0.25, 0), 0x8a7868); for (let i = 0; i < 12; i++) add('wood', place(block(0.42, 0.07, 2.6, 0.015), x + 0.4 + i * 0.27 - 0.4, y + 7.1, z - 1.6 + R() * 0.3, 0, (R() - 0.5) * 0.1), 0x9a8878);
    for (let i = 0; i < 26; i++) { const a = 1.7 + R() * 2.9, d = 5.4 + R() * 3.2, px = x + Math.cos(a) * -d, pz = z + Math.sin(a) * d * 0.9 - 2, w = 0.4 + R() * 0.7; if (routeD(px, pz) < 0.5 || Math.abs(px - x) < 2.2 && pz > z) continue; add('stone', place(block(w * 1.4, w * 0.8, w, 0.07, 0.08, R), px, heightAt(px, pz) + 0.16, pz, R() * 0.6, R() * 6, R() * 0.5), 0xa0a8b4); }
    icicles(V(x - 1.2, y + 3.05, z + s + 0.05), V(x + 1.2, y + 3.05, z + s + 0.05), 8, 0.55, 0.05); icicles(V(x + s + 0.05, y + 8.2, z - 3), V(x + s + 0.05, y + 8.2, z + 3), 12, 0.9, 0.05);
    brazier(x - 2.2, z + s + 1.4, { light: 1.1 }); brazier(x + 2.6, z - 2.4, { light: 0.8, s: 0.8 }); hang(x + 2.55, y + 6.6, z + s + 0.08, 0, 1.3, 3.2); hang(x - 2.55, y + 6.2, z + s + 0.08, 0, 1.3, 3.2);
  }

  // ---- grand stair, gate and shattered citadel
  {
    const cx = PEAK.x, cz = PEAK.z; for (let i = 0; i < 14; i++) { const y = 56 + (i + 1) * (4 / 14), z = -38 - (i + 0.5) * 0.5; cbox(cx, y - 1, z, 3.6, 1, 0.26); for (let k = 0; k < 4; k++) add('stone', place(block(1.78, 0.4, 0.62, 0.05, 0.03, R), cx - 2.7 + k * 1.8, y - 0.2, z + 0.03), tmpC.setScalar(0.72 + R() * 0.3).getHex()); }
    for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { const z = -38.3 - i * 1.6, y = 56 + i * 0.9; add('stone', place(block(0.85, 1.7, 1.55, 0.08, 0.04, R), cx + s * 4.1, y + 0.55, z), tmpC.setScalar(0.7 + R() * 0.25).getHex()); cbox(cx + s * 4.1, y + 0.4, z, 0.42, 1, 0.8); } brazier(cx + s * 4.1, -37, { light: s > 0 ? 1.2 : 0, s: 1.25 }); }
    { // paving: concentric worn slabs with a glowing rune ring
      for (let k = 0; k < 10; k++) { const r0 = 0.4 + k * 1.95, n = Math.max(5, Math.round((r0 + 1) * 3.1)); for (let i = 0; i < n; i++) { if (R() < 0.13 && k > 2) continue; const a = (i + (k % 2) * 0.5) / n * Math.PI * 2, rm = r0 + 0.97, w = rm * 2 * Math.PI / n - 0.07; add('stone', place(block(1.88, 0.3, w, 0.05, 0.03, R), cx + Math.cos(a) * rm, TOP - 0.1 + R() * 0.03, cz + Math.sin(a) * rm, (R() - 0.5) * 0.012, -a, (R() - 0.5) * 0.012), tmpC.setScalar(0.52 + R() * 0.3).getHex()); } }
      for (const [r, w] of [[8.1, 0.09], [9.1, 0.05]]) { const g = new THREE.RingGeometry(r, r + w, 96, 1); g.rotateX(-Math.PI / 2); add('crystal', place(g, cx, TOP + 0.09, cz)); } for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, q = R(); for (const [l, o, t] of [[0.6, 0, 0], [0.3, 0.12, 0.8], [0.3, -0.12, q > 0.5 ? -0.8 : 1.5]]) { const g = new THREE.PlaneGeometry(0.07, l); g.rotateX(-Math.PI / 2); add('crystal', place(g, cx + Math.cos(a) * 8.65 - Math.sin(a) * o, TOP + 0.09, cz + Math.sin(a) * 8.65 + Math.cos(a) * o, 0, -a + Math.PI / 2 + t)); } } }
    const ang = (i) => i / 18 * Math.PI * 2 + Math.PI / 2, RW = 22.6; // i=0 faces south (gate)
    const tall = (i) => { const c = -Math.cos(i / 18 * Math.PI * 2); return 3.4 + (c + 1) * 4.4 + noise2(i * 1.7, 4) * 2.6; };
    for (let i = 0; i < 18; i++) {
      const a = ang(i + 0.5), x = cx + Math.cos(a) * RW, z = cz + Math.sin(a) * RW, gatePost = i === 0 || i === 17, h = gatePost ? 11 : Math.max(3, tall(i + 0.5) + 3.2 + noise2(i * 3.3, 8) * 3), yaw = -a + Math.PI / 2; // pier
      for (let k = 0; k * 0.8 < h; k++) { const t = k * 0.8 / h, w = (gatePost ? 2.2 : 1.9) - (t > 0.55 ? 0.35 : 0); if (k * 0.8 > h - 1.6 && R() < 0.35) break; add('stone', place(block(w, 0.78, w, 0.09, 0.06, R), x, TOP + 0.4 + k * 0.8, z, 0, yaw + (R() - 0.5) * 0.04), tmpC.setScalar(0.62 + R() * 0.3).getHex()); }
      cbox(x, TOP + h / 2 - 0.5, z, gatePost ? 1.1 : 0.95, h / 2 + 0.3, gatePost ? 1.1 : 0.95, yaw);
      if (i && (i < 8 || i > 10) && i !== 13) { const b = ang(i), wx = cx + Math.cos(b) * RW, wz = cz + Math.sin(b) * RW, hh = tall(i), L = 2 * RW * Math.sin(Math.PI / 18) - 1.7, wn = hh > 5.4; wall(wx, TOP, wz, -b + Math.PI / 2, L, 1.05, (u) => hh + 1.3 * noise2(u * 0.7 + i * 5, 2) + u * 0.25 * (i % 2 ? 1 : -1), { holes: wn ? [[-0.85, 0.85, 1.9, 4.9]] : [], ch: 0.66, bl: 1.5 }); if (wn) icicles(V(wx - Math.sin(b) * 1, TOP + 5, wz + Math.cos(b) * 1), V(wx + Math.sin(b) * 1, TOP + 5, wz - Math.cos(b) * 1), 6, 0.9, 0.3); }
    }
    { // gate arch from the two south piers
      const z = cz + Math.cos(Math.PI / 18) * RW, hw = Math.sin(Math.PI / 18) * RW - 1; for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { const t = (k + 0.5) / 7, a = t * 1.12, r = hw * 1.9, x = s * (hw - r + r * Math.cos(a)), y = 6.2 + r * Math.sin(a) * 0.72; if (s > 0 && k > 5) continue; add('stone', place(block(0.95, 0.95, 1.5, 0.08, 0.05, R), cx + x, TOP + y, z, 0, 0, s * a * 0.8), tmpC.setScalar(0.66 + R() * 0.25).getHex()); } icicles(V(cx - 2, TOP + 8.0, z), V(cx + 1.4, TOP + 8.2, z), 12, 1.3, 0.7); for (const s of [-1, 1]) { hang(cx + s * (hw + 1), TOP + 8, z + 1.25, 0, 1.6, 4.4); brazier(cx + s * (hw - 0.2), z + 2.0, { light: s > 0 ? 0 : 1.1, s: 1.15 }); } }
    // the ice that broke it
    for (const [a, r, rad, h, tx, tz, br] of [[-90, 25.2, 4.4, 30, 0.1, 0.05, 0], [-99, 23.8, 2.4, 19, 0.02, -0.16, 0], [-80, 23.6, 2.5, 22, 0.02, 0.14, 0], [-86, 22.6, 1.5, 11, -0.16, 0.05, 0], [-95, 22.4, 1.3, 9, -0.2, -0.1, 1], [-104, 22.8, 1.5, 12, -0.1, -0.2, 0], [-76, 22.7, 1.4, 10, -0.12, 0.22, 0], [-72, 24, 2.6, 19, 0.05, 0.22, 1], [-108, 24.5, 2.8, 22, 0.08, -0.2, 0], [-54, 27, 2.4, 15, 0, 0.32, 0], [-128, 27, 2.6, 17, 0.1, -0.3, 1], [-20, 25.6, 2.1, 13, 0, 0.3, 1], [-162, 25.6, 2.3, 14, 0, -0.3, 0], [8, 26.6, 1.7, 9, -0.1, 0.35, 0], [175, 27, 1.6, 8, -0.1, -0.4, 0], [38, 27, 1.5, 7, -0.25, 0.3, 1], [140, 27, 1.5, 8, -0.2, -0.3, 0]]) {
      const q = a * Math.PI / 180, x = cx + Math.cos(q) * r, z = cz + Math.sin(q) * r, y = Math.min(TOP, heightAt(x, z)) - 0.8; spire(x, z, y, rad, h, tx, -tz, { sides: 7, broken: br, taper: 0.42 });
      for (let k = 0; k < 5; k++) { const e = q + (R() - 0.5) * 0.24, rr = r - rad - 0.2 + R() * rad * 2, X = cx + Math.cos(e) * rr, Z = cz + Math.sin(e) * rr; if (rr < 21.4) continue; add('ice', place(crystal(R, 0.4 + R() * 0.7, 2 + R() * h * 0.3), X, Math.min(TOP, heightAt(X, Z)) - 0.4, Z, (R() - 0.5) * 0.6 + tx, R() * 6, (R() - 0.5) * 0.6 - tz)); }
    }
    for (const [a, r, s] of [[-60, 18.6, 1.2], [-118, 18.8, 1.4], [25, 19, 0.9], [155, 19, 1], [-15, 19, 1]]) { const q = a * Math.PI / 180, x = cx + Math.cos(q) * r, z = cz + Math.sin(q) * r; for (let k = 0; k < 6; k++) add(k < 4 ? 'ice' : 'crystal', place(crystal(R, 0.22 * s + R() * 0.25, (1 + R() * 2.4) * s), x + (R() - 0.5) * 1.5, TOP - 0.2, z + (R() - 0.5) * 1.5, (R() - 0.5) * 0.8, R() * 6, (R() - 0.5) * 0.8)); ccyl(x, TOP + 0.7, z, 0.9 * s, 1); }
    for (const [a, h] of [[-38, 4.2], [-142, 6], [62, 2.4], [118, 3.4]]) { const q = a * Math.PI / 180, x = cx + Math.cos(q) * 15.4, z = cz + Math.sin(q) * 15.4; const pr = [[0, 0], [1.05, 0], [1.05, 0.35], [0.85, 0.5], [0.8, 0.7], [0.68, 0.85], [0.64, h * 0.5], [0.6, h - 0.2], [0.35, h + 0.1], [0, h - 0.1]].map((p) => new THREE.Vector2(p[0], p[1])), g = new THREE.LatheGeometry(pr, 20), p = g.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) > 0.9) { const an = Math.atan2(p.getZ(k), p.getX(k)), f = 1 - 0.06 * Math.abs(Math.sin(an * 10)); p.setX(k, p.getX(k) * f); p.setZ(k, p.getZ(k) * f); if (p.getY(k) > h - 0.4) p.setY(k, p.getY(k) + 0.4 * noise2(p.getX(k) * 3 + a, p.getZ(k) * 3)); } g.computeVertexNormals(); add('stone', place(norm(g), x, TOP, z), 0xb8c0cc); ccyl(x, TOP + h / 2, z, 0.75, h / 2);
      if (h > 4) { const g2 = norm(new THREE.CylinderGeometry(0.58, 0.62, 3.4, 18, 6)); add('stone', place(g2, x + 2.6, TOP + 0.55, z + 1, Math.PI / 2, 0.8, 0), 0xaab4c2); cbox(x + 2.6, TOP + 0.45, z + 1, 0.6, 0.7, 1.7, 0.8); } }
    for (const a of [-45, -135, 45, 135]) { const q = (a + 8) * Math.PI / 180; brazier(cx + Math.cos(q) * 19.2, cz + Math.sin(q) * 19.2, { light: a === -45 || a === 135 ? 1.3 : 0.9, s: 1.35 }); }
    lightsrc.push({ p: V(cx, TOP + 6, cz - 19), c: new THREE.Color(0.25, 0.75, 1), i: 90, d: 30, still: true });
  }

  // ---- trail furniture
  for (const [x, z, y] of [[-46.4, 95, 2.9], [-54, 90, -0.2], [-28, 80, 0.4], [21.5, 57, -0.5], [37, 58.4, -0.9], [26, 39.4, 0.2], [2, 30, 0.4], [-19, 29.6, 0.5], [-38, 18.2, 0.7], [-55, -50.6, 0.5], [-39.6, -44.5, -0.9], [-13.5, -14.8, 0.3]]) { if (R() < 0.62) brazier(x, z, { light: 1 }); else { brazier(x, z, { light: 1, s: 0.9 }); } bannerPole(x + 2.2, z + 0.6, y); }
  const fence = (pts, off) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => V(p[0], 0, p[1]))), n = Math.floor(c.getLength() / 3.2); let prev = null; for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n), x = p.x + t.z * off, z = p.z - t.x * off; if (R() < 0.13) { prev = null; continue; } const y = heightAt(x, z), h = 1.15 + R() * 0.2, top = V(x, y + h - 0.1, z); add('wood', place(norm(new THREE.CylinderGeometry(0.06, 0.08, h + 0.7, 7)), x, y + h / 2 - 0.35, z, (R() - 0.5) * 0.16, 0, (R() - 0.5) * 0.16), 0x8a7866); ccyl(x, y + h / 2, z, 0.09, h / 2, { surface: 'wood', noCamera: true }); add('snow', place(norm(new THREE.SphereGeometry(0.09, 7, 4, 0, 6.3, 0, 1.6)), x, y + h, z)); if (prev) add('rope', tube([prev, prev.clone().lerp(top, 0.5).add(V(0, -0.28, 0)), top], 0.022, 6, 4), 0x94744c); prev = top; } };
  fence([[36, 35.2], [22, 34.8], [8, 34], [-8, 30.6], [-24, 23], [-38, 14.8]], 3.6); fence([[-62, -59.5], [-52, -54], [-45, -43.5], [-38.5, -34.5]], 3.6); fence([[-14, -19.4], [-5, -20]], 3.7);

  // ---- scattered boulders
  const clearOf = (x, z, m) => { if (routeD(x, z) < m || lakeE(x, z) < 1.05 || Math.hypot(x - PEAK.x, z - PEAK.z) < 30) return false; for (const w of WALLS) if (Math.hypot(x - w.x, z - w.z) < 7) return false; const v = ravineAt(x, z); if (v.s > -16 && Math.abs(v.u) < 13.5) return false; const cu = (x - KA.x) * KD.x + (z - KA.z) * KD.z, cs = (x - KA.x) * KS.x + (z - KA.z) * KS.z; return !(cu > -2 && cu < KLEN + 2 && Math.abs(cs) < 30); };
  for (let i = 0, n = 0; i < 3000 && n < 92; i++) { const x = (R() * 2 - 1) * 112, z = (R() * 2 - 1) * 112, s = 0.5 + Math.pow(R(), 2.4) * 2.6; if (!clearOf(x, z, 4 + s) || slopeNy(x, z) < 0.55 || Math.min(heightAt(x + s, z), heightAt(x - s, z), heightAt(x, z + s), heightAt(x, z - s)) < heightAt(x, z) - s * 0.75) continue; n++; rock(x, z, s, { sy: 0.7 + R() * 0.5 }); for (let k = 0; k < 2; k++) { const a = R() * 6.28, d = s * (1.1 + R()); if (routeD(x + Math.cos(a) * d, z + Math.sin(a) * d) > 3.4) rock(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.2 + R() * 0.4 * s * 0.6, { solid: false }); } }
  for (let i = 0; i < 60; i++) { const s = SEGS[(R() * SEGS.length) | 0], t = R(), q = (R() < 0.5 ? -1 : 1) * (2.9 + R() * 1.2), l = Math.sqrt(s.l2), x = s.x + s.dx * t - s.dz / l * q, z = s.z + s.dz * t + s.dx / l * q; if (s.tun || routeD(x, z) < 2.5 || Math.hypot(x - PEAK.x, z - PEAK.z) < 34) continue; rock(x, z, 0.16 + R() * 0.26, { solid: false }); }
  for (let i = 0; i < 34; i++) { const a = R() * 6.28, t = 0.82 + R() * 0.22, x = LAKE.x + Math.cos(a) * LAKE.rx * t, z = LAKE.z + Math.sin(a) * LAKE.rz * t; if (routeD(x, z) < 6) continue; for (let k = 0; k < 3; k++) add('ice', place(block(0.8 + R() * 1.6, 0.16 + R() * 0.16, 0.7 + R() * 1.2, 0.04, 0.12, R), x + R() * 1.4, LAKE.y + 0.05 + R() * 0.25, z + R() * 1.4, (R() - 0.5) * 0.9, R() * 6, (R() - 0.5) * 0.9)); }

  // ---- pines
  const foliage = [];
  {
    const map = keep(pineTexture()), mat = keep(pineMaterial(map, uT)), vars = [[11, 11.5, 2.55, 0.55, 88], [22, 8.5, 2.2, 0.62, 74], [33, 15, 2.8, 0.62, 104], [44, 4.6, 1.45, 0.45, 44]], full = vars.map((v) => keep(pineGeo(v[0], v[1], v[2], v[3], v[4], 2))), low = keep(pineGeo(5, 11.5, 2.9, 0.5, 19, 1));
    const cells = new Map(), O = new THREE.Object3D(), col = new THREE.Color(); let n = 0; const taken = [];
    for (let i = 0; i < 16000 && n < 330; i++) {
      const x = (R() * 2 - 1) * 117, z = (R() * 2 - 1) * 117, h = heightAt(x, z); if (R() > (h < 14 ? 0.95 : h < 28 ? 0.4 : h < 42 ? 0.2 : 0.05) * smoothstep(-0.35, 0.3, noise2(x * 0.035 + 8, z * 0.035)) + 0.03) continue; if (!clearOf(x, z, 6) || slopeNy(x, z) < 0.78) continue;
      let ok = true; for (const t of keepout) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < 16) ok = false; for (const t of taken) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < 6.5) { ok = false; break; } if (!ok) continue; taken.push([x, z]); n++;
      const v = h > 34 ? (R() < 0.6 ? 3 : 1) : (R() * 4) | 0, s = 0.78 + R() * 0.5, k = `${Math.floor((x + 120) / 60)}|${Math.floor((z + 120) / 60)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, h, z, v, s, R() * 6.28]); ccyl(x, h + 2, z, 0.18 + s * vars[v][1] * 0.02, 2.4, { surface: 'wood', noCamera: true });
    }
    const inst = (geo, list, scaleOf) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((t, i) => { O.position.set(t[0], t[1], t[2]); O.rotation.set((t[5] % 0.07) - 0.035, t[5], 0); O.scale.setScalar(scaleOf(t)); O.updateMatrix(); m.setMatrixAt(i, O.matrix); m.setColorAt(i, col.setScalar(0.8 + (t[5] % 0.3))); }); m.computeBoundingSphere(); m.receiveShadow = true; group.add(m); return m; };
    for (const [k, list] of cells) { const [i, j] = k.split('|').map(Number), hi = []; for (let v = 0; v < 4; v++) { const l = list.filter((t) => t[3] === v); if (l.length) { const m = inst(full[v], l, (t) => t[4]); m.castShadow = true; hi.push(m); } } const lo = inst(low, list, (t) => t[4] * vars[t[3]][1] / 11.5); lo.visible = false; foliage.push({ x: i * 60 - 90, z: j * 60 - 90, hi, lo }); }
    const far = []; for (let i = 0; i < 9000 && far.length < 1050; i++) { const a = R() * 6.28, r = 118 + Math.pow(R(), 0.8) * 190, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.max(Math.abs(x), Math.abs(z)) < 121 || noise2(x * 0.022, z * 0.022) < -0.25) continue; const h = wild(x, z, 60, 99), s = wild(x + 2, z, 60, 99) - h, q = wild(x, z + 2, 60, 99) - h; if (h > 46 || Math.hypot(s, q) > 2) continue; far.push([x, h - 0.4, z, 0, 0.9 + R() * 0.7, R() * 6.28]); }
    inst(low, far, (t) => t[4]).receiveShadow = false;
  }

  // ---- mist sheets
  for (const [x, y, z, s, c] of [[-74, 15, -38, 34, 0x6f93b4], [-84, 13, -35, 38, 0x6f93b4], [-64, 20, -41, 20, 0x6f93b4], [-26, 34, -19, 22, 0x6f93b4], [-8, 2.7, 66, 60, 0x5d7f9f], [-20, 3.2, 74, 44, 0x5d7f9f], [6, 5, 80, 60, 0x5d7f9f], [8, 53, -98, 60, 0x7fa3c4]]) { const g = new THREE.PlaneGeometry(s, s); g.rotateX(-Math.PI / 2); add('mist', place(g, x, y, z), c); }

  // ---- finalize batches
  for (const [k, list] of bins) { const name = k.split('|')[0], g = keep(mergeGeometries(list)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mats[name]); m.name = k; m.castShadow = !['mist', 'crystal', 'rope'].includes(name); m.receiveShadow = name !== 'mist'; if (name === 'mist') m.renderOrder = 3; group.add(m); for (const q of list) q.dispose(); }
  { const g = keep(new THREE.PlaneGeometry(2.6, 2.6)), m = new THREE.InstancedMesh(g, keep(flameMaterial(uT)), flames.length); const o = new THREE.Matrix4(); flames.forEach((f, i) => m.setMatrixAt(i, o.makeScale(f[3], f[3], f[3]).setPosition(f[0], f[1], f[2]))); m.frustumCulled = false; m.renderOrder = 4; group.add(m); }
  const pool = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 18, 1.8); l.castShadow = false; group.add(l); pool.push({ l, src: null, k: 0 }); }

  // ---- gameplay data
  const gp = (x, z, y = null) => V(x, y ?? heightAt(x, z), z), path = [];
  const walk = (...a) => { for (const [x, z, y] of a) path.push({ pos: gp(x, z, y ?? null), move: 'walk' }); };
  const climb = (w, dx = 0) => { path.push({ pos: gp(w.x + w.nx * 1.0, w.z + w.nz * 1.0), move: 'walk' }); path.push({ pos: V(w.x - w.nx * 1.3, w.y + w.h, w.z - w.nz * 1.3), move: 'climb' }); };
  walk([-50, 98], [-43, 86], [-32, 75], [-8, 67], [16, 63], [28, 59], [38, 54], [45, 50.5], [47.6, 48]); climb(WALLS[0]);
  walk([44.6, 39], [42, 35.5], [30, 35], [8, 34], [-10, 30], [-26, 22], [-42, 12], [-49.5, 6.4]); for (const t of [0.33, 0.66, 1]) { const p = TC.getPointAt(t); walk([p.x, p.z]); }
  walk([-66.7, -23], [BA.x, BA.z, 28.05], [BM.x, BM.z, 26.6], [BB.x, BB.z, 28.05], [-76.6, -53.6], [-79.5, -57], [-79.5, -62]); climb(WALLS[1]);
  walk([-73, -62], [-64, -60], [-52, -54], [-44, -42], [-36, -31.5], [KA.x - KD.x * 0.6, KA.z - KD.z * 0.6]);
  for (const s of slabs) path.push({ pos: s.clone(), move: 'jump' }); path.push({ pos: gp(KA.x + KD.x * (KLEN + 1.6), KA.z + KD.z * (KLEN + 1.6)), move: 'jump' });
  walk([-17, -19.4], [-4, -20], [5, -23.5], [8, -27]); climb(WALLS[2]); walk([8, -37], [8, -45.4, 60], [8, -50, 60.05], [8, -58, 60.05]);
  const S_ = (type, x, z, level, patrol = 3) => ({ type, pos: gp(x, z), level, patrol });
  const spawns = [S_('wolf', -40, 82, 4, 4), S_('wolf', -20, 70, 4, 6), S_('wolf', -12, 73, 4, 6), S_('wraith', 2, 62, 4, 4), S_('frostguard', 33, 56, 4), S_('wolf', 24, 35.5, 4, 4), S_('wolf', 16, 35, 4, 4), S_('frostguard', -4, 32, 5), S_('wraith', -22, 25, 5), S_('frostguard', -59, -3, 5, 2), S_('wraith', -63, -13, 5, 2), S_('frostguard', -79, -57, 5, 2), S_('wolf', -62, -60, 5, 3), S_('wraith', -57, -57.5, 5, 3), S_('frostguard', -46, -45, 6, 2), S_('wolf', -15, -19.5, 6, 3), S_('wraith', -5, -20.5, 6, 3), S_('frostguard', 4, -23, 6, 2), S_('wraith', 13, -36.5, 6, 2)];
  const checkpoints = [[41, 52.4], [-43, 12.6], [-69, -61.4], [8, -35.8]].map(([x, z]) => ({ pos: gp(x, z), radius: 3 }));
  const chests = [{ pos: gp(-20, 50.4), yaw: 0.2, tier: 'common' }, { pos: V(pin[0], PINY, pin[1]), yaw: Math.atan2(-BD.x, -BD.z), tier: 'elite' }, { pos: gp(TOWER.x, TOWER.z - 1.6, 37), yaw: 0, tier: 'elite' }, { pos: gp(1.4, -37.5), yaw: 0.6, tier: 'chest' }];
  const potions = [[33, 60.4], [-28, 25], [-61.6, -9], [-50, -50.5], [13.4, -39]].map(([x, z]) => ({ pos: gp(x, z) }));
  for (const c of checkpoints) { const g = norm(new THREE.CylinderGeometry(1.5, 1.62, 0.16, 28)); add; const m = new THREE.Mesh(keep(place(g, c.pos.x, c.pos.y + 0.0, c.pos.z)), mats.stone); m.receiveShadow = true; group.add(m); const r = new THREE.RingGeometry(1.12, 1.2, 40); r.rotateX(-Math.PI / 2); const q = new THREE.Mesh(keep(norm(place(r, c.pos.x, c.pos.y + 0.095, c.pos.z))), mats.crystal); group.add(q); }

  const inRavine = (p) => { const v = ravineAt(p.x, p.z); return v.s > -14 && v.s < 36 && Math.abs(v.u) < 12 && p.y < 19 - Math.max(0, v.s - 14) * 0.25; };
  const inCrev = (p) => { const cu = (p.x - KA.x) * KD.x + (p.z - KA.z) * KD.z, cs = (p.x - KA.x) * KS.x + (p.z - KA.z) * KS.z; return cu > -0.5 && cu < KLEN + 0.5 && cs > -15 && cs < 24 && p.y < 35; };

  const lod = (px, pz) => { for (const f of foliage) { const dx = Math.max(0, Math.abs(px - f.x) - 30), dz = Math.max(0, Math.abs(pz - f.z) - 30), nearC = dx * dx + dz * dz < 45 * 45; if (nearC !== f.lo.visible) continue; f.lo.visible = !nearC; for (const m of f.hi) m.visible = nearC; } };
  let lt = 0; const taken4 = new Set(), order = lightsrc.map((s) => ({ s, d: 0 }));
  const level = {
    name: 'Frostspire', subtitle: 'The Shattered Citadel', group, heightAt, colliders, climbs, spawn: { pos: gp(-50, 101), yaw: Math.atan2(20, -30) }, bounds: { minX: -114, maxX: 114, minZ: -101, maxZ: 112 }, killY: -20,
    hazards: [{ type: 'spikes', test: inRavine, dps: 0, instakill: true }, { type: 'spikes', test: inCrev, dps: 0, instakill: true }],
    spawns, boss: { type: 'jotunn', pos: V(PEAK.x, TOP + 0.05, PEAK.z - 6), level: 8, trigger: { center: V(PEAK.x, TOP, PEAK.z + 12), radius: 7 }, arena: { center: V(PEAK.x, TOP, PEAK.z), radius: 20 } },
    merchant: { pos: gp(40, 48), yaw: 0.22 }, loot: [[-41, 61], [27, -11], [47, 66], [1, 92], [-35, -56], [-32, 98], [-2, -62], [23, 46], [-17, 81], [60, 46]].map(([x, z]) => gp(x, z)),
    checkpoints, chests, potions, path,
    env: {
      sky: { top: 0x040a1c, horizon: 0x2b4a78, bottom: 0x0a1424, sunColor: 0xdfeaff, sunSize: 0.022, clouds: 0.28, cloudColor: 0x33486c, stars: 1, aurora: 1 }, sunDir: V(-0.62, 0.56, 0.12).normalize(), sunColor: 0xa9c6ff, sunIntensity: 2.3,
      hemiSky: 0x4a70ac, hemiGround: 0x1c2a44, hemiIntensity: 1.0, envIntensity: 0.9, fogColor: 0x1d3558, fogDensity: 0.0036, heightFog: { y: 4, density: 0.02 }, exposure: 1.05, bloom: { strength: 0.45, radius: 0.6, threshold: 0.85 }, grade: { tint: 0xeaf2ff, saturation: 1.08, contrast: 1.06, vignette: 0.28 }, ambient: 'snow',
    },
    music: 'frost',
    update(dt, time, pp) {
      uT.value = time; setFloe(time, dt); const c = G.camera && G.camera.position.lengthSq() > 1 ? G.camera.position : pp; if (c) lod(c.x, c.z);
      lt -= dt; if (lt <= 0 && pp) { lt = 0.25; for (const o of order) o.d = o.s.p.distanceToSquared(pp); order.sort((a, b) => a.d - b.d); }
      taken4.clear(); for (const q of pool) if (q.src) taken4.add(q.src);
      for (const q of pool) {
        let want = false; for (let i = 0; i < 4 && i < order.length; i++) if (order[i].s === q.src) want = true;
        q.k = clamp(q.k + (want ? dt : -dt) * 2.2); if (!want && q.k === 0) { q.src = null; for (let i = 0; i < 4 && i < order.length; i++) if (!taken4.has(order[i].s)) { q.src = order[i].s; taken4.add(q.src); q.l.position.copy(q.src.p); q.l.color.copy(q.src.c); q.l.distance = q.src.d; break; } }
        const s = q.src; q.l.intensity = s ? q.k * s.i * (s.still ? 1 : 0.88 + 0.1 * Math.sin(time * 11 + s.p.x) + 0.06 * Math.sin(time * 23.7 + s.p.z)) : 0;
      }
    },
    dispose() { group.removeFromParent(); for (const o of own) o.dispose?.(); group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); },
  };
  setFloe(0, 0); lod(-50, 101); return level;
}
