import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise2, noise3, fbm2, ridged2, clamp, lerp, smoothstep } from '../util.js';
import { makeBox, makeCyl } from '../physics.js';

// ───────────────────────── layout ─────────────────────────
const SIZE = 260, N = 232, HALF = SIZE / 2, CS = SIZE / N;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const SUN = V3(0.76, 0.47, -0.45).normalize();
// terrace guide lines: [x, z, y]
const T1 = [[0, -135, 3.4], [0, -100, 4], [-4, -86, 4.2], [-2, -72, 4.6], [6, -58, 5.2], [-1, -43, 6], [5, -30, 6.6], [10, -20, 7.2], [12, -8, 7.8], [12, 2, 8]];
const T2 = [[45, 25, 17.5], [12, 12, 15.2], [12, 3, 15], [12, 12, 15.2], [8, 20, 16.2], [0, 23, 16.8], [-5, 23, 17], [-19, 23, 18], [-27, 27, 18.4], [-36, 36, 19.5], [-38, 43, 20]];
const T3 = [[-38, 44, 29], [-36, 52, 29.2], [-24, 56, 29.8], [-2, 57, 30.4], [8, 58, 31], [13, 59, 31.1], [27, 61, 36.4], [36, 62, 36.9], [44, 66, 37.5]];
const T4 = [[44, 69, 47], [44, 78, 47.2], [42, 90, 48], [35, 98, 48.4], [33, 98, 48.4], [15, 98, 57.3], [9, 98, 57.5], [-10, 98, 57.5]];
// flat pads per terrace: x, z, radius, y, blend
const PADS = [
  [[12, 0, 4.5, 8, 5], [0, -100, 4, 4, 6], [12, -17, 7, 7.4, 6]],
  [[12, 7, 4, 15, 4], [-38, 41, 4.5, 20, 5], [-3.4, 23, 2.6, 16.75, 3], [-21, 23, 2.6, 17.95, 3]],
  [[-38, 48, 4, 29, 4], [-16.5, 56.6, 2.5, 29.9, 3], [-7.4, 56.8, 2.5, 30.1, 3], [44, 64, 4.5, 37.5, 5]],
  [[44, 72, 4, 47, 4], [-10, 98, 17, 57.5, 5], [-10, 112, 15, 57.5, 6]],
];
// stream reaches per terrace: x, z, waterY, halfWidth, bank
const R1 = [[-12, 4, 6.3, 4.4, 3], [-13, -5, 6.3, 4.6, 3], [-14, -14, 6.2, 2.4, 3.2], [-9, -26, 5.3, 2.1, 3.4], [2, -36, 4.7, 2.1, 3.2], [16, -42, 4.2, 2.3, 4], [26, -56, 3.4, 2.4, 5], [32, -78, 2.4, 2.6, 6], [34, -104, 1.5, 3, 7], [34, -140, 0.8, 4, 10]];
const R2 = [[-12, 48, 17.4, 3.6, 3], [-12, 40, 17.3, 3.6, 3], [-12, 32, 15.6, 2, 3.6], [-12, 23, 14.4, 2.1, 4.4], [-11.6, 12, 14, 2.1, 3.6], [-12, 1, 13.7, 2.3, 3]];
const R3 = [[-12, 84, 28.7, 4.2, 3], [-12, 71, 28.6, 4.4, 3], [-12.4, 63, 28.4, 2.2, 3], [-12, 56, 28.2, 2.1, 2.7], [-12, 43, 28, 2.3, 3]];
const CLIMBS = [
  { x: 12, z: 3, y: 8, w: 5, h: 7, style: 'masonry' },
  { x: -38, z: 44, y: 20, w: 5.5, h: 9, style: 'rock' },
  { x: 44, z: 68, y: 37.5, w: 5, h: 9.5, style: 'masonry' },
];

function nearSeg(poly, i, x, z) {
  const a = poly[i], b = poly[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1;
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l);
  return { t, d: Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) };
}
function guide(poly, x, z) { // smooth distance weighted height
  let sw = 0, sh = 0, md = 1e9;
  for (let i = 0; i < poly.length - 1; i++) {
    const { t, d } = nearSeg(poly, i, x, z), w = 1 / ((d * d + 0.6) * (d * d + 0.6));
    sw += w; sh += w * lerp(poly[i][2], poly[i + 1][2], t); if (d < md) md = d;
  }
  return [sh / sw, md];
}
function nearStream(poly, x, z) {
  let best = 1e9, r = null;
  for (let i = 0; i < poly.length - 1; i++) { const { t, d } = nearSeg(poly, i, x, z); if (d < best) { best = d; const a = poly[i], b = poly[i + 1]; r = [d, lerp(a[2], b[2], t), lerp(a[3], b[3], t), lerp(a[4], b[4], t)]; } }
  return r;
}
function carve(h, poly, x, z) {
  const [d, y, hw, bank] = nearStream(poly, x, z);
  if (d > hw + bank) return h;
  if (d < hw) return y + 0.06 - 0.55 * Math.sqrt(1 - (d / hw) ** 2) + noise2(x * 0.9, z * 0.9) * 0.05;
  return lerp(y + 0.06, h, smoothstep(hw - 0.3, hw + bank, d));
}
const mountains = (x, z) => {
  const a = Math.abs(x);
  return smoothstep(46, 112, a) * (18 + 40 * ridged2(x * 0.018 + 7, z * 0.018, 4)) * (0.55 + 0.45 * smoothstep(-120, 0, z)) + smoothstep(20, 60, a) * (2.5 + 3 * noise2(x * 0.05, z * 0.05));
};
function terrace(idx, poly, reach, x, z) {
  const [g, d] = guide(poly, x, z), off = smoothstep(2.4, 16, d);
  let h = g + off * (fbm2(x * 0.055 + idx * 31, z * 0.055, 4) * 3.2 + 0.4) + noise2(x * 0.45, z * 0.45) * 0.07 + mountains(x, z) * smoothstep(4, 22, d);
  for (const [px, pz, r, y, b] of PADS[idx]) { const q = Math.hypot(x - px, z - pz); if (q < r + b) h = lerp(y, h, smoothstep(r, r + b, q)); }
  if (reach) h = carve(h, reach, x, z);
  return h;
}
function line(x, base, seed, amp, pins) {
  let z = base + amp * (0.62 * noise2(x * 0.055, seed) + 0.3 * noise2(x * 0.17, seed + 9) + 0.16 * noise2(x * 0.55, seed + 21));
  for (const [px, pz, r] of pins) z = lerp(pz, z, smoothstep(r, r + 6, Math.abs(x - px)));
  return z;
}
const zc1 = (x) => line(x, 5, 3.3, 7, [[12, 5, 4], [-12, 2.4, 3]]);
const zc2 = (x) => line(x, 47, 17.7, 5, [[-38, 46, 4], [-12, 45.4, 3]]);
const zc3 = (x) => line(x, lerp(79.5, 70, smoothstep(16, 34, x)), 40.1, 4, [[44, 70, 4], [-12, 79, 4]]);
const w3 = (x) => lerp(1.3, 3.2, smoothstep(5, 14, Math.abs(x - 44)));
function rawHeight(x, z) {
  const n = noise2(x * 0.33, z * 0.33) * 0.9 + noise2(x * 0.9, z * 0.9) * 0.35;
  const near = Math.min(1, Math.min(...CLIMBS.map((c) => smoothstep(4, 8, Math.hypot(x - c.x, z - c.z - 2)))));
  const step = (zc, w) => { const s = (z - zc + n * near * 0.8) / w; return s <= -1 ? 0 : s >= 1 ? 1 : clamp(0.5 + s * 0.5 + near * 0.06 * Math.sin(s * 7)); };
  const a = step(zc1(x), 1.35), b = step(zc2(x), 1.5), c = step(zc3(x), w3(x));
  let h = a < 1 ? terrace(0, T1, R1, x, z) : 0;
  if (a > 0 && b < 1) h = lerp(h, terrace(1, T2, R2, x, z), a);
  if (b > 0 && c < 1) h = lerp(h, terrace(2, T3, R3, x, z), b);
  if (c > 0) h = lerp(h, terrace(3, T4, null, x, z), c);
  return h + smoothstep(120, 131, z) * 16 * (0.6 + 0.6 * ridged2(x * 0.03, z * 0.03, 3)) - smoothstep(-112, -132, z) * 0;
}

// ───────────────────────── procedural alpha textures ─────────────────────────
function alphaTex(size, draw, avg) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, size, size); draw(g, size);
  const src = g.getImageData(0, 0, size, size).data, out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, o = ((size - 1 - y) * size + x) * 4, a = src[i + 3], k = a / 255;
    for (let j = 0; j < 3; j++) out[o + j] = src[i + j] * k + avg[j] * (1 - k);
    out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, size, size); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function leaf(g, x, y, len, wid, ang, col, vein) {
  g.save(); g.translate(x, y); g.rotate(ang);
  const gr = g.createLinearGradient(0, -wid, 0, wid); gr.addColorStop(0, col); gr.addColorStop(0.5, vein); gr.addColorStop(0.52, col); gr.addColorStop(1, col);
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.3, -wid, len * 0.75, -wid * 0.8, len, 0); g.bezierCurveTo(len * 0.75, wid * 0.8, len * 0.3, wid, 0, 0); g.fill();
  g.strokeStyle = 'rgba(30,40,10,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.95, 0); g.stroke(); g.restore();
}
const hsl = (h, s, l) => `hsl(${h | 0},${s | 0}%,${l | 0}%)`;
function clusterTex(seed, { hue, sat, lum, len, wid, twigs, per, size = 256 }) {
  const r = rng(seed);
  return alphaTex(size, (g, S) => {
    const tw = [];
    for (let i = 0; i < twigs; i++) { const a = (i / twigs) * Math.PI * 2 + r() * 0.8, L = S * (0.26 + r() * 0.17); tw.push([a, L]); g.strokeStyle = '#4a3a22'; g.lineWidth = S * 0.007; g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 + Math.cos(a) * L, S / 2 + Math.sin(a) * L); g.stroke(); }
    for (let pass = 0; pass < 3; pass++) for (const [a, L] of tw) for (let k = 0; k < per; k++) {
      const u = 0.1 + 0.9 * r(), x = S / 2 + Math.cos(a) * L * u + (r() - 0.5) * S * 0.05, y = S / 2 + Math.sin(a) * L * u + (r() - 0.5) * S * 0.05;
      const l = lum * (0.62 + pass * 0.2 + r() * 0.25), h = hue + (r() - 0.5) * 22;
      leaf(g, x, y, S * len * (0.7 + r() * 0.5), S * wid * (0.8 + r() * 0.4), a + (r() - 0.5) * 2.4, hsl(h, sat, l), hsl(h, sat, l * 1.25));
    }
  }, [70, 88, 32]);
}
function sprayTex(seed) { // conifer branch, grows from left edge to right
  const r = rng(seed);
  return alphaTex(256, (g, S) => {
    const twig = (x0, y0, a, L, lw) => {
      const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L; g.strokeStyle = '#4b3a26'; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      for (let k = 0; k < L * 0.95; k++) { const u = r(), sd = r() < 0.5 ? -1 : 1, x = lerp(x0, x1, u), y = lerp(y0, y1, u), q = a + sd * (0.5 + r() * 0.5), n = S * (0.03 + r() * 0.025); g.strokeStyle = hsl(95 + r() * 40, 30 + r() * 18, 17 + r() * 22); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(q) * n, y + Math.sin(q) * n); g.stroke(); }
    };
    for (let i = 0; i < 13; i++) { const u = 0.08 + i * 0.066, sd = i % 2 ? 1 : -1; twig(S * u, S / 2, sd * (0.75 - u * 0.3), S * 0.46 * (1.05 - u) + S * 0.05, 2); }
    twig(0, S / 2, 0, S * 0.94, 4); twig(0, S / 2, 0.02, S * 0.94, 2);
  }, [40, 58, 30]);
}
function fernTex() {
  const r = rng(5);
  return alphaTex(256, (g, S) => {
    g.strokeStyle = '#5b6a2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, S / 2); g.lineTo(S * 0.97, S / 2); g.stroke();
    for (let i = 0; i < 34; i++) { const u = 0.08 + i * 0.026, L = S * 0.46 * Math.sin(Math.min(1, u * 2.2 + 0.25) * 1.57) * (1.06 - u); for (const sd of [-1, 1]) { const h = 82 + r() * 16, l = 26 + r() * 14; leaf(g, S * u, S / 2, L, S * 0.016, sd * (1.2 - u * 0.35), hsl(h, 46, l), hsl(h, 50, l + 10)); for (let k = 1; k < 8; k++) { const a = sd * (1.2 - u * 0.35), q = k / 8; for (const s2 of [-1, 1]) leaf(g, S * u + Math.cos(a) * L * q, S / 2 + Math.sin(a) * L * q, S * 0.035 * (1.1 - q), S * 0.008, a + s2 * 0.9, hsl(h, 46, l + 3), hsl(h, 46, l + 6)); } } }
  }, [62, 84, 32]);
}
function grassTex() {
  const r = rng(77);
  return alphaTex(256, (g, S) => {
    for (let i = 0; i < 95; i++) {
      const x = S * (0.06 + r() * 0.88), h = S * (0.35 + r() * 0.6), b = (r() - 0.5) * S * 0.26, w = S * (0.008 + r() * 0.009), hue = 68 + r() * 30, l = 22 + r() * 22;
      const gr = g.createLinearGradient(0, S, 0, S - h); gr.addColorStop(0, hsl(hue + 10, 40, l * 0.55)); gr.addColorStop(1, hsl(hue - 8, 44, l * 1.35)); g.fillStyle = gr;
      g.beginPath(); g.moveTo(x - w, S); g.quadraticCurveTo(x - w * 0.6 + b * 0.2, S - h * 0.6, x + b, S - h); g.quadraticCurveTo(x + w + b * 0.2, S - h * 0.55, x + w, S); g.fill();
    }
  }, [84, 96, 40]);
}
function flowerTex() { // 2x2 atlas of small flower heads
  const r = rng(9);
  return alphaTex(256, (g, S) => {
    const cols = [['#f4efe2', '#e2b23a'], ['#a88be0', '#f3df8a'], ['#f2c94a', '#a8641e'], ['#e58fa6', '#f7e6a8']];
    cols.forEach(([p, c], i) => { const cx = S * (0.25 + (i % 2) * 0.5), cy = S * (0.25 + (i >> 1) * 0.5), n = 7 + i; for (let k = 0; k < n; k++) leaf(g, cx, cy, S * 0.2, S * 0.05, (k / n) * 6.283 + r() * 0.1, p, '#ffffff'); g.fillStyle = c; g.beginPath(); g.arc(cx, cy, S * 0.045, 0, 7); g.fill(); });
  }, [200, 180, 140]);
}

// ───────────────────────── geometry helpers ─────────────────────────
class Geo { // light mesh builder
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, v, r = 1, g = r, b = r) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(r, g, b); return this.p.length / 3 - 1; }
  tube(pts, rad, radial, vs = 0.4, col = [1, 1, 1], flare = 0) {
    const t = V3(), a = V3(), b = V3(), up = V3(0.13, 0, 1), base = this.p.length / 3; let len = 0;
    for (let k = 0; k < pts.length; k++) {
      t.subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize();
      if (k === 0 && Math.abs(t.dot(up)) > 0.9) up.set(1, 0, 0);
      a.crossVectors(up, t).normalize(); b.crossVectors(t, a); if (k) len += pts[k].distanceTo(pts[k - 1]);
      for (let j = 0; j <= radial; j++) {
        const q = (j / radial) * Math.PI * 2, f = flare * Math.exp(-pts[k].y * 1.6);
        const R = rad[k] * (1 + f * (0.9 + 0.75 * Math.sin(q * 5 + 1) + 0.35 * Math.sin(q * 3))) * (1 + 0.09 * Math.sin(q * 4 + k * 1.3));
        const nx = a.x * Math.cos(q) + b.x * Math.sin(q), ny = a.y * Math.cos(q) + b.y * Math.sin(q), nz = a.z * Math.cos(q) + b.z * Math.sin(q);
        this.v(pts[k].x + nx * R, pts[k].y + ny * R, pts[k].z + nz * R, nx, ny, nz, (j / radial) * Math.max(1, Math.round(rad[0] * 5)), len * vs, ...col);
      }
    }
    const W = radial + 1;
    for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < radial; j++) { const o = base + k * W + j; this.i.push(o, o + 1, o + W, o + 1, o + W + 1, o + W); }
  }
  card(c, x, y, sx, sy, n, shade, uv = [0, 0, 1, 1], nf = null) { // centre c, axes x,y ; normal n or nf(px,py,pz,out)
    const o = this.p.length / 3, m = V3();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = c.x + (x.x * a * sx + y.x * b * sy) / 2, py = c.y + (x.y * a * sx + y.y * b * sy) / 2, pz = c.z + (x.z * a * sx + y.z * b * sy) / 2;
      if (nf) nf(px, py, pz, m); else m.copy(n);
      this.v(px, py, pz, m.x, m.y, m.z, a < 0 ? uv[0] : uv[2], b < 0 ? uv[1] : uv[3], ...(shade.length ? shade : [shade, shade, shade]));
    }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g;
  }
}
function grouped(a, b) { // two geometries -> one with two material groups
  const A = a.build(), B = b.build(), g = mergeGeometries([A, B], true); g.computeBoundingSphere(); return g;
}
function smoothDisplaced(geo, fn) { // weld, displace, smooth normals, planar uv
  geo.deleteAttribute('uv'); geo.deleteAttribute('normal'); const g = mergeVertices(geo, 1e-4), p = g.attributes.position, v = V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) + p.getZ(i); uv[i * 2 + 1] = p.getY(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); return g;
}
function rockGeo(seed, detail, flat) {
  const planes = [], r = rng(seed); for (let i = 0; i < 11; i++) planes.push([V3(r() - 0.5, r() - 0.4, r() - 0.5).normalize(), 0.62 + r() * 0.3]);
  return smoothDisplaced(new THREE.IcosahedronGeometry(1, detail), (v) => {
    const s = seed * 7.3; let k = 1 + 0.26 * noise3(v.x * 1.3 + s, v.y * 1.3, v.z * 1.3); v.multiplyScalar(k);
    for (const [n, d] of planes) { const q = v.dot(n); if (q > d) v.addScaledVector(n, (d - q) * 0.88); }
    k = 0.075 * noise3(v.x * 4 + s, v.y * 4, v.z * 4) + 0.035 * noise3(v.x * 9, v.y * 9 + s, v.z * 9); v.multiplyScalar(1 + k); v.y *= flat;
  });
}
function blockGeo(seed) { // chamfered ashlar, 44 tris, face normals give a rounded bevel look
  const g = new Geo(), b = 0.045, r = rng(seed), id = {}, k = (a, s, t, u) => a * 8 + (s > 0 ? 4 : 0) + (t > 0 ? 2 : 0) + (u > 0 ? 1 : 0), jit = {};
  const P = (a, c) => { const ck = c.join(), j = (jit[ck] ||= [(r() - 0.5) * 0.07, (r() - 0.5) * 0.07, (r() - 0.5) * 0.07]); return c.map((s, i) => s * (i === a ? 0.5 : 0.5 - b) + j[i]); };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const t of [-1, 1]) for (const u of [-1, 1]) {
    const c = [0, 0, 0]; c[a] = s; c[(a + 1) % 3] = t; c[(a + 2) % 3] = u; const p = P(a, c), n = [0, 0, 0]; n[a] = s; id[k(a, s, t, u)] = g.v(...p, ...n, p[(a + 1) % 3] + 0.5, p[(a + 2) % 3] + 0.5);
  }
  const at = (a, c) => id[k(a, c[a], c[(a + 1) % 3], c[(a + 2) % 3])];
  const tri = (i, j, l) => { const q = (x) => V3(g.p[x * 3], g.p[x * 3 + 1], g.p[x * 3 + 2]), A = q(i), B = q(j), C = q(l), n = V3().crossVectors(B.clone().sub(A), C.clone().sub(A)); if (n.dot(A.add(B).add(C)) < 0) g.i.push(i, l, j); else g.i.push(i, j, l); };
  const quad = (p, q, r2, s) => { tri(p, q, r2); tri(q, s, r2); };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const c = (t, u) => { const o = [0, 0, 0]; o[a] = s; o[(a + 1) % 3] = t; o[(a + 2) % 3] = u; return o; }; quad(at(a, c(-1, -1)), at(a, c(1, -1)), at(a, c(-1, 1)), at(a, c(1, 1)));
    for (const t of [-1, 1]) quad(at(a, c(t, -1)), at(a, c(t, 1)), at((a + 1) % 3, c(t, -1)), at((a + 1) % 3, c(t, 1)));
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const c = [x, y, z]; tri(at(0, c), at(1, c), at(2, c)); }
  return g.build();
}
function columnGeo(H, broken, seed) { // fluted shaft with base and capital
  const prof = [[0.78, 0], [0.78, 0.22], [0.7, 0.26], [0.72, 0.4], [0.6, 0.5], [0.52, 0.62]]; const top = broken ? H : H - 0.75;
  const nS = broken ? 7 : 9; for (let i = 0; i <= nS; i++) { const t = i / nS; prof.push([0.5 - 0.07 * t * t, 0.7 + (top - 0.7) * t]); }
  if (!broken) prof.push([0.52, top + 0.08], [0.5, top + 0.18], [0.74, top + 0.42], [0.76, top + 0.46], [0.76, top + 0.75]);
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y)); pts.push(new THREE.Vector2(0.0001, prof.at(-1)[1]));
  return smoothDisplaced(new THREE.LatheGeometry(pts, 36), (v) => {
    const a = Math.atan2(v.z, v.x), r = Math.hypot(v.x, v.z), shaft = v.y > 0.6 && v.y < top + 0.01 && r > 0.2;
    let k = 1 + 0.03 * noise3(v.x * 3 + seed, v.y * 2, v.z * 3); if (shaft) k -= 0.055 * (0.5 + 0.5 * Math.cos(a * 12)); if (noise3(v.x * 1.4 + seed, v.y * 0.8, v.z * 1.4) > 0.45) k -= 0.07;
    v.x *= k; v.z *= k; if (broken && v.y > top - 0.05) v.y += r > 0.2 ? noise2(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3) * 0.5 + noise2(a * 3, seed) * 0.08 - 0.1 : -0.15;
  });
}
function statueGeo() { // hooded guardian leaning on a sword
  const parts = [], add = (g, fn) => { parts.push(smoothDisplaced(g, fn || ((v) => v))); };
  const L = (a, seg = 36) => new THREE.LatheGeometry(a.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const robe = L([[0.001, 0], [0.86, 0], [0.84, 0.14], [0.76, 0.5], [0.66, 1], [0.58, 1.5], [0.52, 1.95], [0.56, 2.3], [0.66, 2.62], [0.6, 2.86], [0.36, 3.02], [0.2, 3.08], [0.001, 3.1]], 48);
  add(robe, (v) => { const a = Math.atan2(v.z, v.x), f = smoothstep(2.5, 0.1, v.y); const k = 1 + f * 0.13 * Math.sin(a * 11 + 1.6 * Math.sin(v.y * 1.4)) + 0.05 * f * Math.sin(a * 5) + 0.03 * noise3(v.x * 4, v.y * 4, v.z * 4); v.x *= k * 1.08; v.z *= k * (v.y > 1.7 ? 0.68 : lerp(0.92, 0.72, v.y / 1.7)); });
  add(new THREE.SphereGeometry(0.33, 20, 14), (v) => { v.y *= 1.32; if (v.z > 0.02) { const q = Math.hypot(v.x, v.y - 0.02); if (q < 0.24) v.z -= 0.13 * smoothstep(0.25, 0.17, q); } else v.z *= 1.15; v.y += 3.36; v.z += 0.08; });
  add(new THREE.SphereGeometry(0.17, 20, 16), (v) => { v.y *= 1.3; if (v.z > 0) { v.z *= 0.9 + 0.35 * Math.exp(-(v.x * v.x * 900 + (v.y + 0.01) ** 2 * 120)); if (Math.abs(Math.abs(v.x) - 0.065) < 0.04 && Math.abs(v.y - 0.035) < 0.035) v.z -= 0.03; } v.y += 3.33; v.z += 0.2; });
  for (const s of [-1, 1]) {
    const g = new Geo(); g.tube([V3(s * 0.62, 2.66, 0), V3(s * 0.78, 2.3, 0.1), V3(s * 0.7, 1.98, 0.32), V3(s * 0.36, 1.92, 0.56), V3(s * 0.07, 1.94, 0.62)], [0.2, 0.21, 0.2, 0.2, 0.1], 10); const b = g.build(); b.deleteAttribute('color'); add(b);
    add(new THREE.SphereGeometry(0.3, 12, 8), (v) => { v.y *= 0.8; v.x += s * 0.6; v.y += 2.68; });
  }
  add(new THREE.BoxGeometry(0.17, 1.85, 0.06, 1, 8, 1), (v) => { v.x *= 1 + 0.1 * noise2(v.y * 5, 2); v.y += 0.95; v.z += 0.68; });
  add(new THREE.BoxGeometry(0.7, 0.1, 0.13, 6, 2, 2), (v) => { v.y += 1.88 + v.x * v.x * 0.35; v.z += 0.68; });
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 10), (v) => { v.y += 2.1; v.z += 0.68; }); add(new THREE.SphereGeometry(0.09, 12, 8), (v) => { v.y += 2.33; v.z += 0.68; });
  return mergeGeometries(parts.map((p) => (p.index ? p : p)));
}

// ───────────────────────── trees ─────────────────────────
const X = V3(), Y = V3();
function frame(n, r) { X.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(n).normalize(); Y.crossVectors(n, X).normalize(); }
function broadleaf(seed, lod, o) {
  const r = rng(seed), wood = new Geo(), lf = new Geo(), H = o.h, cen = V3(0, H * 0.66, 0), ends = [];
  const limb = (p0, dir, L, R, seg, lift, rad) => { const tidy = lod ? 2 : 1; const pts = [p0.clone()], rr = [R], d = dir.clone(), p = p0.clone(); for (let i = 1; i <= seg; i++) { d.y += lift / seg; d.x += (r() - 0.5) * o.wob; d.z += (r() - 0.5) * o.wob; d.normalize(); p.addScaledVector(d, L / seg); pts.push(p.clone()); rr.push(R * (1 - (i / seg) * 0.72)); } if (rad) wood.tube(tidy > 1 ? pts.filter((_, i) => i % (lod * 2) === 0 || i === seg) : pts, tidy > 1 ? rr.filter((_, i) => i % (lod * 2) === 0 || i === seg) : rr, rad, 0.45, [1, 1, 1], R > 0.2 ? o.flare : 0); return pts; };
  const trunk = limb(V3(0, -0.5, 0), V3(0, 1, 0), H * 0.72 + 0.5, o.r, 7, 0, [12, 6, 3][lod]);
  for (let i = 0; i < o.limbs; i++) {
    const t = o.from + (1 - o.from) * (i / (o.limbs - 1)), k = t * (trunk.length - 1), a = trunk[Math.floor(k)], b = trunk[Math.min(Math.ceil(k), trunk.length - 1)], p = a.clone().lerp(b, k % 1), q = i * 2.4 + r() * 0.6;
    const L = H * o.spread * (1.12 - t * 0.55) * (0.8 + r() * 0.35), up = lerp(o.up, 1.4, t * t), pts = limb(p, V3(Math.cos(q), up, Math.sin(q)).normalize(), L, o.r * lerp(0.46, 0.24, t), 4, 0.35, [6, 3, 0][lod]);
    ends.push([pts[4], 1], [pts[3], 0.9]); if (i % 2) ends.push([pts[2], 0.75]);
    for (let s = 0; s < 3; s++) { const c = pts[2 + (s % 2)], qq = q + (s - 1) * 1.1 + (r() - 0.5) * 0.4, sp = limb(c, V3(Math.cos(qq), 0.35 + r() * 0.6, Math.sin(qq)).normalize(), L * 0.45, o.r * 0.12, 2, 0.2, [4, 0, 0][lod]); ends.push([sp[2], 0.95]); if (s === 1) ends.push([sp[1], 0.75]); }
  }
  ends.push([trunk.at(-1).clone().add(V3(0, 0.5, 0)), 1]);
  const R0 = H * o.spread, n = V3(), c = V3(), per = o.per, skip = [1, 3, 9][lod], grow = [1, 1.55, 2.5][lod]; let id = 0;
  const nf = (px, py, pz, m) => m.set(px - cen.x, (py - cen.y) * 1.15 + 0.7, pz - cen.z).normalize();
  for (const [e, sz] of ends) for (let k = 0; k < per; k++) {
    c.set(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).multiplyScalar(o.card * 1.25).add(e); n.set(c.x + (r() - 0.5) * 3, (c.y - cen.y) + (r() - 0.1) * 3, c.z + (r() - 0.5) * 3).normalize(); frame(n, r); const s = o.card * sz * (0.8 + r() * 0.5) * grow;
    if (id++ % skip) continue;
    const depth = clamp(Math.hypot(c.x, (c.y - cen.y) * 1.2, c.z) / R0), sh = lerp(0.42, 1.05, smoothstep(0.15, 1, depth)) * lerp(0.72, 1.05, smoothstep(cen.y - R0 * 0.7, cen.y + R0 * 0.5, c.y)) * (0.9 + r() * 0.0 + ((id * 37) % 17) / 85);
    lf.card(c, X, Y, s, s, n, sh, undefined, nf);
  }
  return grouped(wood, lf);
}
function conifer(seed, lod, o) {
  const r = rng(seed), wood = new Geo(), lf = new Geo(), H = o.h, pts = [], rr = []; const ns = [7, 4, 2][lod]; for (let i = 0; i <= ns; i++) { const t = i / ns; pts.push(V3((r() - 0.5) * 0.12, -0.5 + (H + 0.3) * t, (r() - 0.5) * 0.12)); rr.push(o.r * (1 - t * 0.94)); }
  wood.tube(pts, rr, [10, 5, 3][lod], 0.45, [1, 1, 1], 0.45);
  const W = [24, 14, 9][lod], B = [7, 5, 3][lod], d = V3(), sd = V3(), nn = V3(), c = V3();
  for (let i = 0; i < W; i++) {
    const t = i / (W - 1), y = lerp(H * 0.17, H * 0.97, t), L = H * o.spread * Math.pow(1 - t, 0.75) * (0.85 + r() * 0.3) + 0.5;
    for (let k = 0; k < B; k++) {
      const a = (k / B) * 6.283 + i * 1.9 + (r() - 0.5) * 0.7, l = L * (0.78 + r() * 0.4), droop = lerp(-0.32, 0.25, t) + (r() - 0.5) * 0.12;
      d.set(Math.cos(a), droop, Math.sin(a)).normalize(); sd.set(-Math.sin(a), 0, Math.cos(a)); c.set(d.x * l * 0.52, y + d.y * l * 0.5, d.z * l * 0.52);
      const roll = (r() - 0.5) * 0.9 + (lod ? (k % 2 ? 0.55 : -0.55) : 0); sd.applyAxisAngle(d, roll); nn.crossVectors(sd, d).normalize(); if (nn.y < 0) nn.negate(); nn.set(nn.x * 0.4 + d.x * 0.7, nn.y * 0.6 + 0.4, nn.z * 0.4 + d.z * 0.7).normalize();
      const sh = (0.62 + 0.38 * t) * (0.8 + r() * 0.3), wid = l * (lod ? 1.05 + lod * 0.12 : 0.8); lf.card(c, d, sd, l, wid, nn, sh);
      if (!lod) { sd.applyAxisAngle(d, 1.15); lf.card(c, d, sd, l * 0.95, wid * 0.62, nn, sh * 0.85); }
    }
  }
  return grouped(wood, lf);
}
const SPECIES = [
  { f: broadleaf, tex: 'oak', o: { h: 11, r: 0.46, limbs: 9, from: 0.42, spread: 0.36, up: 0.45, wob: 0.34, flare: 0.65, card: 1.75, per: 3 }, seed: 11, tint: [0.9, 0.95, 0.72], rad: 0.5 },
  { f: broadleaf, tex: 'oak', o: { h: 14, r: 0.52, limbs: 11, from: 0.38, spread: 0.3, up: 0.7, wob: 0.24, flare: 0.8, card: 1.8, per: 3 }, seed: 29, tint: [0.82, 0.93, 0.66], rad: 0.56 },
  { f: broadleaf, tex: 'birch', o: { h: 10.5, r: 0.19, limbs: 10, from: 0.35, spread: 0.22, up: 0.9, wob: 0.2, flare: 0.3, card: 1.35, per: 3 }, seed: 43, tint: [1.12, 1.0, 0.55], rad: 0.26 },
  { f: conifer, tex: 'pine', o: { h: 17, r: 0.36, spread: 0.23 }, seed: 61, tint: [0.95, 1.05, 0.9], rad: 0.42 },
];

// ───────────────────────── shader patches ─────────────────────────
const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return vn(p)*.5+vn(p*2.1+3.)*.28+vn(p*4.3+7.)*.22;}\n`;
let patchId = 0;
function patch(m, U, { wind, leafy = 0, fade = 0, near = 1.2 }) {
  const prev = m.onBeforeCompile; const key = 'l1p' + patchId++;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); s.uniforms.uTime = U.uTime; s.uniforms.uSunD = U.uSunD;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec3 ip = instanceMatrix[3].xyz; float ph = ip.x*.35 + ip.z*.27; float gust = .55+.45*sin(uTime*.45 + ip.x*.05 + ip.z*.04);
      ${wind}
      ${fade ? `float dcam = distance(cameraPosition.xz, ip.xz); transformed *= 1. - smoothstep(${(fade * 0.62).toFixed(1)}, ${fade.toFixed(1)}, dcam);` : ''} }
      #endif`);
    if (leafy) {
      s.fragmentShader = 'uniform vec3 uSunD;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        { float dc = length(vViewPosition); if (dc < ${near.toFixed(1)} && fract(52.98*fract(dot(floor(gl_FragCoord.xy), vec2(.0671,.00584)))) > smoothstep(${(near * 0.35).toFixed(2)}, ${near.toFixed(1)}, dc)) discard; }`).replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 sv = normalize((viewMatrix * vec4(uSunD,0.)).xyz); float bk = pow(max(dot(-normalize(vViewPosition), sv),0.),4.)*.8 + .12; totalEmissiveRadiance += diffuseColor.rgb*diffuseColor.rgb*vec3(1.5,1.25,.5)*bk*${leafy.toFixed(2)}; }`);
    }
  };
  m.customProgramCacheKey = () => key; return m;
}
const TREE_WIND = 'float hh=max(transformed.y,0.); float b=hh*hh*.00055*gust; transformed.x += b*sin(uTime*1.1+ph); transformed.z += b*.7*sin(uTime*.9+ph*1.3);';
const LEAF_WIND = TREE_WIND + 'transformed += .045*gust*vec3(sin(uTime*2.7+position.x*2.+ph), sin(uTime*3.1+position.z*2.3+ph), cos(uTime*2.3+position.y*1.7));';
const GRASS_WIND = 'float k=position.y*position.y; float w=sin(uTime*1.7+ph*1.6)*.5+sin(uTime*3.3+ph*4.)*.22+.35; transformed.x += k*w*gust*.75; transformed.z += k*w*gust*.4;';

/** weathered carved limestone: per-block 3D noise grain, pits, rain stains, lichen and moss on ledges */
function limestone() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vWp; varying vec3 vBp; varying vec3 vWn;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat4 im = modelMatrix;
      #ifdef USE_INSTANCING
        im = modelMatrix * instanceMatrix;
      #endif
      vWp = (im * vec4(position,1.)).xyz; vBp = vWp + fract(im[3].xyz*vec3(.731,.917,.533))*37.; mat3 nm = mat3(im); nm[0]/=dot(nm[0],nm[0]); nm[1]/=dot(nm[1],nm[1]); nm[2]/=dot(nm[2],nm[2]); vWn = normalize(nm*normal); }`);
    s.fragmentShader = `varying vec3 vWp; varying vec3 vBp; varying vec3 vWn; float gMoss; float gH;
      float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
      float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
    ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float a1=n3(vBp*2.1), a2=n3(vBp*6.7+5.), a3=n3(vBp*23.), a4=n3(vBp*61.); float lod=exp(-length(vViewPosition)*.05);
      float pit=smoothstep(.76,.9,n3(vec3(dot(vBp,vec3(7.1,5.3,2.2)),dot(vBp,vec3(-5.9,6.4,3.1)),dot(vBp,vec3(1.3,-3.7,8.6)))+9.))*lod; float crack=(1.-smoothstep(.0,.03,abs(n3(vec3(dot(vBp,vec3(1.1,.6,-.7)),dot(vBp,vec3(-.5,1.2,.6)),dot(vBp,vec3(.8,-.3,1.1)))*1.3)*.62+a2*.24+a3*.14-.5)))*smoothstep(.52,.68,n3(vBp.zxy*.83+3.))*lod;
      gH=a2*.016+a3*.006*lod+a4*.0022*lod-pit*.012;
      vec3 st=mix(vec3(.185,.178,.16),vec3(.36,.34,.295),a1*.65+a2*.35); st=mix(st,vec3(.12,.125,.115),smoothstep(.42,.75,n3(vec3(vWp.x*1.7,vWp.y*.35,vWp.z*1.7)))*.7); st*=.82+.36*a3; st*=1.-.45*pit-.5*crack;
      float li=smoothstep(.68,.76,n3(vBp*5.3+21.)*.8+a3*.2); st=mix(st,vec3(.36,.36,.24),li*.5);
      gMoss=smoothstep(.62,.8,clamp(vWn.y,0.,1.)*.38+n3(vWp*.8+2.)*.34+a1*.16+a3*.14)*.9; vec3 ms=mix(vec3(.05,.07,.016),vec3(.135,.165,.045),a3*.6+a4*.5); st=mix(st,ms,gMoss*.92); gH+=gMoss*(.008+a3*.012+a4*.006)*lod*lod;
      diffuseColor.rgb*=st;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=mix(.82+.14*a3,1.,gMoss);')
      .replace('#include <normal_fragment_maps>', `{ vec3 sp=-vViewPosition; vec3 dx=dFdx(sp), dy=dFdy(sp); vec3 r1=cross(dy,normal), r2=cross(normal,dx); float dt=dot(dx,r1)*faceDirection; vec3 gr=sign(dt)*(dFdx(gH)*r1+dFdy(gH)*r2); normal=normalize(abs(dt)*normal-gr*1.15); }`);
  }; m.customProgramCacheKey = () => 'l1stone'; return m;
}

function fallbackTex() {
  const col = { grass: 0x5a6b30, cliff: 0x77705f, rock: 0x7d776a, mossrock: 0x6c7052, dirt: 0x7a6044, bark: 0x5b4632, stonebrick: 0x8a8272, wood: 0x6b4c30 };
  const m = (n, o = {}) => { const { repeat, scale, top, topAmount, base, slope, extra, normalScale, ...r } = o; return new THREE.MeshStandardMaterial({ color: col[n || base] ?? 0x888888, roughness: 0.9, ...r }); };
  return { get: () => ({}), material: m, triplanar: m, terrain: (o) => m(o.base, o), sprite: () => null };
}

// ───────────────────────── level ─────────────────────────
export function createLevel(G) {
  const tex = G.tex || fallbackTex(), low = G.settings?.quality === 'low', group = new THREE.Group(); group.name = 'VerdantHollow';
  const colliders = [], climbs = [], disposables = [], R = rng(20241);
  const U = { uTime: { value: 0 }, uSunD: { value: SUN } };
  const own = (x) => { disposables.push(x); return x; };
  const mesh = (g, m, cast = true, recv = true) => { const o = new THREE.Mesh(own(g), own(m)); o.castShadow = cast; o.receiveShadow = recv; group.add(o); return o; };

  // terrain heights
  const W = N + 1, H = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) H[j * W + i] = rawHeight(i * CS - HALF, j * CS - HALF);
  const heightAt = (x, z) => {
    let u = (x + HALF) / CS, v = (z + HALF) / CS; u = u < 0 ? 0 : u > N - 0.001 ? N - 0.001 : u; v = v < 0 ? 0 : v > N - 0.001 ? N - 0.001 : v;
    const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * W + i, h00 = H[o], h11 = H[o + W + 1];
    return a > b ? h00 + a * (H[o + 1] - h00) + b * (h11 - H[o + 1]) : h00 + b * (H[o + W] - h00) + a * (h11 - H[o + W]);
  };
  const slope = (x, z) => Math.hypot(heightAt(x + 0.7, z) - heightAt(x - 0.7, z), heightAt(x, z + 0.7) - heightAt(x, z - 0.7)) / 1.4;
  const P = (x, z, y) => V3(x, y ?? heightAt(x, z), z);

  // route
  const path = [], way = (x, z, move = 'walk', y) => path.push({ pos: P(x, z, y), move });
  way(-4, -86); way(-2, -72); way(6, -58); way(-1, -43); way(5, -30); way(10, -20); way(12, -8); way(12, 1.9);
  way(12, 4.4, 'climb', 15); way(12, 12); way(8, 20); way(0, 23); way(-4.4, 23, 'walk', 17); way(-9.5, 23, 'jump', 17.4); way(-15, 23, 'jump', 17.9); way(-20, 23, 'jump', 18.2); way(-27, 27); way(-36, 36); way(-38, 42.9);
  way(-38, 45.4, 'climb', 29); way(-36, 52); way(-24, 56); way(-14.9, 56.6, 'walk', 30.2); way(-9, 56.8, 'jump', 30.4); way(-2, 57); way(8, 58); way(12.2, 58.9); way(27.6, 61.1); way(36, 62); way(44, 66.9);
  way(44, 69.4, 'climb', 47); way(44, 78); way(42, 90); way(35, 98); way(14, 98); way(6, 98); way(-4, 98);
  const route = [[0, -100], ...path.map((p) => [p.pos.x, p.pos.z])];
  const routeD = (x, z) => { let m = 1e9; for (let i = 0; i < route.length - 1; i++) { const d = nearSeg(route, i, x, z).d; if (d < m) m = d; } return m; };
  const streamD = (x, z) => { let m = 1e9; for (const [r, a, b] of [[R1, -200, zc1(x)], [R2, zc1(x), zc2(x)], [R3, zc2(x), 86]]) if (z > a - 3 && z < b + 3) { const s = nearStream(r, x, z); m = Math.min(m, s[0] - s[2]); } return m; };

  // gameplay placement
  const S = (type, x, z, level, patrol = 4) => ({ type, pos: P(x, z), level, patrol });
  const spawns = [
    S('goblin', -3, -66, 1, 3), S('goblin', 8, -52, 1), S('goblin', 2, -50, 1), S('goblin', 7, -17, 1), S('goblin', 15, -14, 1), S('archer', 18.5, -9, 1, 2),
    S('goblin', 17, 14, 2), S('goblin', 3, 19, 2), S('archer', 9, 26, 2, 2), S('brute', -28, 31, 2, 3), S('archer', -40, 33, 2, 2), S('goblin', -24, 22, 2),
    S('goblin', -29, 57, 2), S('archer', -22, 61, 3, 2), S('goblin', 3, 60, 3), S('brute', 7, 55.5, 3, 3), S('archer', 34, 65, 3, 2), S('goblin', 31, 60, 3), S('brute', 43, 83, 3, 3), S('archer', 37, 91, 3, 2),
  ];
  const chests = [{ pos: P(-19, -56), yaw: 1.2, tier: 1 }, { pos: P(24, -17), yaw: -1.4, tier: 1 }, { pos: P(38, 24), yaw: -1.8, tier: 2 }, { pos: P(-24, 68), yaw: 2.6, tier: 2 }];
  const potions = [[13, -62], [20, -24], [-32, 24], [2, 64], [49, 76]].map(([x, z]) => ({ pos: P(x, z) }));
  const checkpoints = [[6, -27], [11, 9.5], [-35, 50], [41, 92]].map(([x, z]) => ({ pos: P(x, z), radius: 3 }));
  const keep = [...spawns, ...chests, ...potions, ...checkpoints].map((s) => [s.pos.x, s.pos.z, 2.6]); keep.push([0, -100, 7], [-10, 98, 21], [-10, 116, 22], [24, 98, 13], [12, -16, 13]); for (const c of CLIMBS) keep.push([c.x, c.z + 2, 7.5]);
  const free = (x, z, r) => { for (const k of keep) if (Math.hypot(x - k[0], z - k[1]) < k[2] + r) return false; return true; };

  // ── terrain mesh ──
  {
    const pos = new Float32Array(W * W * 3), col = new Float32Array(W * W * 3), mask = new Float32Array(W * W), uv = new Float32Array(W * W * 2), idx = new Uint32Array(N * N * 6); let q = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i, x = i * CS - HALF, z = j * CS - HALF, h = H[o]; pos[o * 3] = x; pos[o * 3 + 1] = h; pos[o * 3 + 2] = z; uv[o * 2] = x * 0.25; uv[o * 2 + 1] = z * 0.25;
      const d = routeD(x, z), n = fbm2(x * 0.35, z * 0.35, 3), sd = streamD(x, z);
      mask[o] = Math.max(1 - smoothstep(0.9, 2.5, d + n * 1.3), (1 - smoothstep(0, 1.6, sd + n * 0.8)) * 0.85, smoothstep(0.25, 0.5, fbm2(x * 0.09 + 40, z * 0.09, 3)) * 0.4);
      // concave occlusion + tint
      const e = 3, avg = (H[Math.max(0, j - e) * W + i] + H[Math.min(N, j + e) * W + i] + H[j * W + Math.max(0, i - e)] + H[j * W + Math.min(N, i + e)]) / 4;
      const ao = clamp(1 - (avg - h) * 0.13, 0.5, 1.08), t = fbm2(x * 0.045, z * 0.045 + 90, 4), wet = 1 - 0.4 * (1 - smoothstep(-0.5, 0.7, sd));
      col[o * 3] = ao * wet * (1.2 + t * 0.26); col[o * 3 + 1] = ao * wet * (1.24 + t * 0.08); col[o * 3 + 2] = ao * wet * (1.08 - t * 0.14);
      if (i < N && j < N) { idx[q++] = o; idx[q++] = o + W; idx[q++] = o + W + 1; idx[q++] = o; idx[q++] = o + W + 1; idx[q++] = o + 1; }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMask', new THREE.BufferAttribute(mask, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    const m = mesh(g, tex.terrain({ base: 'grass', slope: 'cliff', extra: 'dirt', scale: 0.3, vertexColors: true }), true); m.name = 'terrain';
  }
  // ── outer land, mountains, lake ──
  const outerH = (x, z, s, hE) => {
    const r = Math.hypot(x, z), south = smoothstep(0.55, 0.9, -z / r);
    const mt = smoothstep(150, 620, r) * (70 + 250 * Math.pow(ridged2(x * 0.0042 + 3, z * 0.0042 + 8, 4), 2.2)) + fbm2(x * 0.012, z * 0.012, 4) * 14 + 26;
    const val = -5 + 7 * fbm2(x * 0.02, z * 0.02, 3) + smoothstep(560, 900, r) * (40 + 200 * Math.pow(ridged2(x * 0.004, z * 0.004, 5), 2));
    return lerp(hE, lerp(mt, val, south), smoothstep(1, 1.75, s));
  };
  {
    const per = 176, K = 40, g = new Geo(), dark = [0.34, 0.5, 0.17], rockC = [1.15, 1.1, 1.05], snow = [2.9, 3.05, 3.3];
    const edge = (t) => { const s = Math.floor(t * 4) % 4, u = ((t * 4) % 1) * 2 - 1; return s === 0 ? [u, -1] : s === 1 ? [1, u] : s === 2 ? [-u, 1] : [-1, -u]; };
    for (let k = 0; k <= K; k++) for (let i = 0; i <= per; i++) {
      const s = k === 0 ? 0.993 : 1 + Math.pow(k / K, 2.1) * 6.5, [ex, ez] = edge(i / per), rr = lerp(1, 1.1 / Math.hypot(ex, ez), smoothstep(1, 2.5, s)), x = ex * HALF * s * rr, z = ez * HALF * s * rr, h = outerH(x, z, s, heightAt(ex * HALF, ez * HALF)) - (k === 0 ? 0.4 : 0);
      const e = 9, sl = Math.abs(outerH(x + e, z, s, h) - outerH(x - e, z, s, h)) + Math.abs(outerH(x, z + e, s, h) - outerH(x, z - e, s, h)), n = fbm2(x * 0.02, z * 0.02, 3);
      const rk = smoothstep(15, 30, sl + n * 9 + h * 0.03) * smoothstep(1, 1.5, s), sn = smoothstep(120, 175, h + n * 45) * smoothstep(44, 18, sl), v = 1 + n * 0.35;
      g.v(x, h, z, 0, 1, 0, x * 0.1, z * 0.1, ...[0, 1, 2].map((c) => lerp(lerp(dark[c], rockC[c], rk), snow[c], sn) * v));
      if (k < K && i < per) { const o = k * (per + 1) + i; g.i.push(o, o + 1, o + per + 1, o + 1, o + per + 2, o + per + 1); }
    }
    const b = g.build(); b.computeVertexNormals(); const m = mesh(b, tex.triplanar('rock', { scale: 0.035, vertexColors: true }), false, false); m.name = 'mountains'; m.material.side = THREE.DoubleSide;
  }

  // ── water ──
  const waterMat = (lake) => {
    const m = new THREE.MeshStandardMaterial({ color: lake ? 0x18323a : 0x1f3b36, roughness: 0.06, metalness: 0.02, transparent: !lake, envMapIntensity: 1.3 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = U.uTime;
      s.vertexShader = 'attribute float aFoam; varying vec2 vF; varying float vFoam; varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vF=uv; vFoam=aFoam; vWp=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = 'uniform float uTime; varying vec2 vF; varying float vFoam; varying vec3 vWp;\n' + NOISE + `float wv(vec2 p){return fb(p+vec2(0.,-uTime*${lake ? '.15' : '1.1'}))*.6+fb(p*1.9+vec2(uTime*.23,-uTime*${lake ? '.1' : '1.7'}))*.4;}\n` + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 fp = ${lake ? 'vWp.xz*.12' : 'vec2(vF.x*3.4, vF.y*.85)'}; float ed = abs(vF.x*2.-1.); float fn = wv(fp*2.1);
          float foam = ${lake ? '0.' : 'smoothstep(.62,.8, fn*.75 + pow(ed,5.)*.27 + vFoam*.62)'};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.9,.9), foam*.85); diffuseColor.a = ${lake ? '1.' : 'mix(mix(.86,.42,ed*ed*ed), 1., foam) * (1.-smoothstep(.93,1.,ed))'};`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor,.7,foam);')
        .replace('#include <normal_fragment_maps>', `{ float e=.07; float a0=wv(fp), ax=wv(fp+vec2(e,0.)), ay=wv(fp+vec2(0.,e)); float ws=${lake ? '.5' : '2.4*exp(-length(vViewPosition)*.045)+.15'}; vec3 wn=normalize(vec3((a0-ax)*ws,1.,(a0-ay)*ws)); normal = normalize((viewMatrix*vec4(wn,0.)).xyz); }`);
    }; m.customProgramCacheKey = () => 'l1water' + lake; return m;
  };
  const foamAttr = (g, a) => { g.setAttribute('aFoam', new THREE.Float32BufferAttribute(a, 1)); return g; };
  {
    const gs = [], ribbon = (reach, z0, z1, falls) => {
      const c = new THREE.CatmullRomCurve3(reach.map((r) => V3(r[0], r[2], r[1]))), n = 70, g = new Geo(), foam = [], p = V3(), t = V3(); let len = 0, prev = null, rows = 0;
      for (let k = 0; k <= n; k++) {
        c.getPoint(k / n, p); if (p.z > z0 || p.z < z1) continue; c.getTangent(k / n, t); if (prev) len += p.distanceTo(prev); prev = p.clone(); const [, y, hw] = nearStream(reach, p.x, p.z), l = Math.hypot(t.x, t.z), w = hw + 0.25;
        const f = falls.reduce((m, fz) => Math.max(m, 1 - smoothstep(0, 5.5, Math.abs(p.z - fz))), 0) + 0.22 * smoothstep(0.03, 0.18, Math.abs(t.y) / l);
        for (let i = 0; i <= 4; i++) { const u = i / 4; g.v(p.x + (t.z / l) * w * (u * 2 - 1), y - 0.02, p.z - (t.x / l) * w * (u * 2 - 1), 0, 1, 0, u, len); foam.push(f); } rows++;
      }
      for (let k = 0; k < rows - 1; k++) for (let i = 0; i < 4; i++) { const o = k * 5 + i; g.i.push(o, o + 5, o + 1, o + 1, o + 5, o + 6); }
      const b = g.build(), ny = (() => { const a = b.index.array, q = (i) => V3().fromBufferAttribute(b.attributes.position, a[i]); return V3().crossVectors(q(1).sub(q(0)), q(2).sub(q(0))).y; })(); if (ny < 0) { const a = b.index.array; for (let i = 0; i < a.length; i += 3) { const t2 = a[i]; a[i] = a[i + 1]; a[i + 1] = t2; } }
      gs.push(foamAttr(b, foam));
    };
    ribbon(R1, 3.2, -139, [0.5]); ribbon(R2, 46, 0.9, [43]); ribbon(R3, 79, 43.9, [76]);
    const w = mesh(mergeGeometries(gs), waterMat(false), false); w.name = 'stream'; w.renderOrder = 1;
    const lg = new THREE.CircleGeometry(430, 48); lg.rotateX(-Math.PI / 2); lg.translate(40, -1.2, -540); foamAttr(lg, new Array(lg.attributes.position.count).fill(0)); mesh(lg, waterMat(true), false, false).name = 'lake';
  }
  // waterfalls: [topY, z of lip, baseY, halfWidth, throw]
  const FALLS = [[13.7, 1.1, 6.3, 2.1, 1.5], [28, 44, 17.4, 2.1, 1.9], [49, 78, 28.7, 2.2, 3.6]];
  {
    const g = new Geo();
    for (const [ty, lz, by, hw, thr] of FALLS) for (let layer = 0; layer < 3; layer++) {
      const o = g.p.length / 3, nv = 22, nu = 10;
      for (let k = 0; k <= nv; k++) for (let i = 0; i <= nu; i++) {
        const t = k / nv, u = i / nu, a = u * 2 - 1, drop = (ty - by + 0.3) * t, out = thr * Math.sqrt(t) + layer * 0.22 * t + 0.35 * noise2(a * 3 + layer * 9, t * 3) * t, ww = hw * (0.86 + t * 0.22 + layer * 0.05);
        g.v(-12 + a * ww, ty - drop + 0.04, lz + 1.2 * (1 - Math.min(1, t * 9)) - out - (1 - a * a) * 0.3 * t, 0, 0.25, -1, u + layer * 3.7, drop * 0.16 + layer * 1.3, t, layer / 2, 1);
        if (k < nv && i < nu) { const q = o + k * (nu + 1) + i; g.i.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2); }
      }
    }
    const m = new THREE.MeshStandardMaterial({ color: 0xdfeaec, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.35, vertexColors: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = U.uTime; s.vertexShader = 'varying vec2 vF;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vF=uv;');
      s.fragmentShader = 'uniform float uTime; varying vec2 vF;\n' + NOISE + s.fragmentShader.replace('#include <color_fragment>', `
        float t=vColor.r, ly=vColor.g; float U0=fract(vF.x/1.0-ly*7.4+ly*0.); float uu = vF.x - ly*7.4; float e=abs(uu*2.-1.);
        float v=vF.y*(1.-.25*t)-uTime*(.62+ly*.2); float st=fb(vec2(vF.x*13.,v*2.2)); float st2=fb(vec2(vF.x*30.+4.,v*3.7));
        float a=smoothstep(.3,.72,st*.62+st2*.42+t*.1-ly*.1); a=mix(a,1.,.25*(1.-ly)); a*=1.-smoothstep(.72+.2*st,1.,e); a*=smoothstep(1.02,.9,t+st*.06);
        diffuseColor.rgb=mix(vec3(.26,.42,.42),vec3(.93,.97,.98),clamp(a*.8+st2*.35,0.,1.)); diffuseColor.a=a*.88;`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize((viewMatrix*vec4(vec3((st-.5)*1.6,.45,-1.),0.)).xyz);');
    }; m.customProgramCacheKey = () => 'l1fall';
    const f = mesh(g.build(), m, false); f.renderOrder = 2; f.name = 'falls';
    // mist
    const n = 90, p = [], sd = []; for (let i = 0; i < n; i++) { const F = FALLS[i % 3]; p.push(-12 + (R() - 0.5) * F[3] * 2.4, F[2], F[1] - F[4] - 0.4 + (R() - 0.6) * 2.4); sd.push(R(), 1.2 + R() * (i % 3 === 2 ? 3.4 : 1.8)); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); pg.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 2));
    const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: `attribute vec2 sd; uniform float uTime; varying float a; void main(){ float t=fract(sd.x+uTime*(.13+sd.x*.08)); vec3 q=position+vec3(sin(sd.x*40.+uTime*.5)*t,t*sd.y*1.5,-t*1.6); a=sin(t*3.14)*.16; vec4 mv=modelViewMatrix*vec4(q,1.); gl_Position=projectionMatrix*mv; gl_PointSize=min(420.,projectionMatrix[1][1]*(300.+500.*t)*sd.y/-mv.z); }`, fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.95,.93,.88), a*pow(max(0.,1.-d),1.6));}' });
    const pt = new THREE.Points(own(pg), own(pm)); pt.renderOrder = 3; pt.frustumCulled = false; group.add(pt);
  }

  // ── instancing buckets ──
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), C = new THREE.Color(), pv = V3(), sv = V3();
  const bucket = () => ({ m: [], c: [] });
  const put = (b, x, y, z, sx, sy, sz, yaw = 0, pitch = 0, roll = 0, r = 1, g = r, bl = r) => { E.set(pitch, yaw, roll); M.compose(pv.set(x, y, z), Q.setFromEuler(E), sv.set(sx, sy, sz)); b.m.push(M.clone()); b.c.push(r, g, bl); };
  const instanced = (b, geo, mat, cast = true, recv = true, cap = b.m.length) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, cap)); b.m.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 3), 3); im.instanceColor.array.set(b.c); im.count = b.m.length; im.castShadow = cast; im.receiveShadow = recv; im.computeBoundingSphere(); group.add(im); own(im); return im; };

  const stone = [bucket(), bucket(), bucket()], columns = bucket(), stumps = bucket(), statues = bucket(), rocks = [bucket(), bucket(), bucket()], small = [bucket(), bucket()], pebbles = bucket(), ivy = bucket(), hang = bucket();
  const block = (x, y, z, sx, sy, sz, yaw = 0, pitch = 0, roll = 0, tone = 1) => { const t = tone * (0.8 + R() * 0.32), w = R() * 0.08; put(stone[(R() * 3) | 0], x, y, z, sx, sy, sz, yaw, pitch, roll, t * (1 + w), t, t * (1 - w)); };
  const rot = (x, z, yaw, lx, lz) => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  const box = (...a) => { const c = makeBox(...a); c.surface = 'stone'; colliders.push(c); return c; };
  const cyl = (...a) => { const c = makeCyl(...a); c.surface ??= 'stone'; colliders.push(c); return c; };
  const ivyOn = (x, y, z, yaw, w, h, n, dens = 1) => { for (let i = 0; i < n; i++) { const u = (R() - 0.5) * w, v = R(), [px, pz] = rot(x, z, yaw, u, 0.06 + R() * 0.16), yy = y + h * v; if (noise2(px * 0.9 + pz + 5, yy * 0.55) + (dens - 0.5) < R() * 0.7 - 0.1) continue; const s = 0.65 + R() * 0.6, t = 0.7 + R() * 0.45; put(ivy, px, yy, pz, s, s, s, yaw + (R() - 0.5) * 0.9, (R() - 0.5) * 0.7 - 0.2, R() * 6.28, t, t, t * 0.9); } };

  /** ruined ashlar wall centred at x,z; local X is its length */
  function wall(x, z, yaw, len, h, th = 0.7, { seed = R() * 99, ruin = 0.6, green = 0 } = {}) {
    const [ax, az] = rot(x, z, yaw, -len / 2, 0), [bx, bz] = rot(x, z, yaw, len / 2, 0), base = Math.min(heightAt(ax, az), heightAt(bx, bz), heightAt(x, z)) - 0.3, ch = 0.52;
    const topAt = (u) => h * clamp(1 - ruin * (0.5 + 0.75 * noise2(u * 0.55 + seed, seed)) - ruin * 0.35 * Math.pow(Math.abs((u / len) * 2), 4), 0.12, 1);
    for (let k = 0; k * ch < h + 0.3; k++) { let u = -len / 2 + (k % 2 ? 0.25 : 0); while (u < len / 2 - 0.2) { const bl = Math.min(0.7 + R() * 0.65, len / 2 - u), c = u + bl / 2, y = base + (k + 0.5) * ch; if ((k + 0.5) * ch - 0.3 < topAt(c)) { const [px, pz] = rot(x, z, yaw, c, (R() - 0.5) * 0.07); block(px, y, pz, bl - 0.015, ch - 0.01, th * (0.92 + R() * 0.14), yaw + (R() - 0.5) * 0.03, 0, (R() - 0.5) * 0.02); } u += bl; } }
    const n = Math.max(1, Math.round(len / 1.6)); for (let i = 0; i < n; i++) { const u = -len / 2 + ((i + 0.5) * len) / n, t = Math.floor((topAt(u) + 0.3) / ch + 0.5) * ch, [px, pz] = rot(x, z, yaw, u, 0); if (t > 0.35) box(px, base + t / 2, pz, len / n / 2, t / 2, th / 2, yaw); }
    if (green) for (const s of [0, Math.PI]) { const [px, pz] = rot(x, z, yaw + s, 0, th / 2); ivyOn(px, base + 0.3, pz, yaw + s, len * 0.9, h * 0.6, len * h * green * 3, 0.55); }
    for (let i = 0; i < len * 0.5; i++) { const [px, pz] = rot(x, z, yaw, (R() - 0.5) * len, (R() < 0.5 ? -1 : 1) * (th / 2 + 0.3 + R() * 1.1)); if (routeD(px, pz) > 1.9) block(px, heightAt(px, pz) + 0.1, pz, 0.4 + R() * 0.4, 0.3 + R() * 0.2, 0.35 + R() * 0.3, R() * 6, (R() - 0.5) * 0.6, (R() - 0.5) * 0.6); }
  }
  function pier(x, z, yaw, w, d, y0, h, tone = 1, collide = true) {
    const ch = 0.6, n = Math.round(h / ch), nx = Math.max(1, Math.round(w / 1.1)); for (let k = 0; k < n; k++) for (let i = 0; i < nx; i++) { const u = ((i + 0.5) / nx - 0.5) * w, [px, pz] = rot(x, z, yaw, u, (R() - 0.5) * 0.05); block(px, y0 + (k + 0.5) * (h / n), pz, w / nx - 0.012, h / n - 0.01, d * (k === 0 || k === n - 1 ? 1.13 : 0.97 + R() * 0.05), yaw, 0, 0, tone); }
    if (collide) box(x, y0 + h / 2, z, w / 2, h / 2, d / 2, yaw);
  }
  /** arch: local X spans the opening */
  function arch(x, z, yaw, span, ph, th, { missing = [2, 0], pw = 1.2, crown = 1 } = {}) {
    const y = Math.min(...[-1, 1].map((s) => heightAt(...rot(x, z, yaw, s * (span / 2 + pw / 2), 0)))) - 0.3;
    for (const s of [-1, 1]) { const [px, pz] = rot(x, z, yaw, s * (span / 2 + pw / 2), 0); pier(px, pz, yaw, pw, th, y, ph + 0.3); block(px, y + ph + 0.38, pz, pw * 1.22, 0.22, th * 1.2, yaw); }
    const n = Math.round(span * 2.1) | 1, r = span / 2 + 0.36; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI; if (missing[1] && i >= missing[0] && i < missing[0] + missing[1]) continue; const [px, pz] = rot(x, z, yaw, -Math.cos(a) * r, 0); block(px, y + ph + 0.48 + Math.sin(a) * r, pz, 0.78, ((Math.PI * r) / n) * 1.03, th * 0.96, yaw, 0, -(a - Math.PI) + 0); }
    for (let c = 0; c < crown; c++) { const yy = y + ph + 0.48 + span / 2 + 0.72 + 0.27 + c * 0.55, wd = span * (0.9 - c * 0.3), k = Math.round(wd / 1.1); if (!missing[1]) for (let i = 0; i < k; i++) { const [px, pz] = rot(x, z, yaw, ((i + 0.5) / k - 0.5) * wd, 0); if (R() < 0.85) block(px, yy, pz, wd / k - 0.02, 0.53, th * 0.9, yaw); } }
    if (!missing[1]) { const c = box(x, y + ph + 0.9 + span / 2, z, span / 2, 0.45, th / 2, yaw); c.noCamera = true; }
    for (let i = 0; i < 9; i++) { const u = (R() - 0.5) * span * 1.05, [px, pz] = rot(x, z, yaw, u, (R() < 0.5 ? -1 : 1) * (th / 2 + 0.05)), l = 0.9 + R() * 1.5; put(hang, px, y + ph + 0.55 + Math.sqrt(Math.max(0, r * r - u * u)) + 0.3 - l / 2, pz, 0.7, l, 0.7, yaw + (R() - 0.5) * 0.5, 0, 0, 0.9); }
  }
  function column(x, z, s = 1, kind = 'whole', y = heightAt(x, z) - 0.08) {
    const t = 0.88 + R() * 0.2; if (kind === 'whole') { put(columns, x, y, z, s, s, s, R() * 6, 0, 0, t); cyl(x, y + 3 * s, z, 0.6 * s, 3 * s); } else { put(stumps, x, y, z, s, s * (0.75 + R() * 0.4), s, R() * 6, 0, 0, t); cyl(x, y + 1.05 * s, z, 0.6 * s, 1.05 * s); }
  }
  function fallenColumn(x, z, yaw, s = 0.9) { const y = heightAt(x, z) + 0.42 * s, [ax, az] = rot(x, z, yaw, 0, -3 * s); put(columns, ax, y, az, s, s, s, yaw, Math.PI / 2, 0, 0.9); box(x, y - 0.05, z, 0.5 * s, 0.5 * s, 2.9 * s, yaw); }
  function statue(x, z, yaw, s = 1, y = heightAt(x, z)) { pier(x, z, yaw, 2.1 * s, 2.1 * s, y - 0.3, 1.3 * s + 0.3); put(statues, x, y + 1.3 * s, z, s, s, s, yaw, 0, 0, 0.95); box(x, y + 2.8 * s, z, 0.65 * s, 1.6 * s, 0.55 * s, yaw); ivyOn(...((p) => [p[0], y, p[1]])(rot(x, z, yaw, 0, 1.05 * s)), yaw, 2 * s, 1.3 * s, 26); }
  function stairs(ax, az, ay, bx, bz, by, wd, n) {
    const L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), run = L / n, rise = (by - ay) / n, k = Math.round(wd / 1.5);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), y = ay + rise * (i + 1); box(x, y - 0.6, z, wd / 2, 0.6, run / 2 + 0.02, yaw); for (let j = 0; j < k; j++) { const [px, pz] = rot(x, z, yaw, ((j + 0.5) / k - 0.5) * wd, (R() - 0.5) * 0.05 - 0.04); block(px, y - 0.24 - R() * 0.025, pz, wd / k - 0.015, 0.5, run + 0.16, yaw, (R() - 0.5) * 0.015, (R() - 0.5) * 0.02, 1.06); } }
    return yaw;
  }
  const slab = (x0, x1, z, hw, y, depth) => { const n = Math.max(2, Math.round((x1 - x0) / 0.95)); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) block(x0 + ((i + 0.5) / n) * (x1 - x0), y - 0.23 - R() * 0.02, z + ((j + 0.5) / 3 - 0.5) * hw * 2, (x1 - x0) / n - 0.012, 0.46, (hw * 2) / 3 - 0.012 + (R() * 0.12 - 0.04) * (j !== 1), 0, 0, 0, 1.05); box((x0 + x1) / 2, y - depth / 2, z, (x1 - x0) / 2, depth / 2, hw); };

  // ── ruins: lower valley ──
  arch(3.2, -64, 0.52, 5.2, 3.1, 1.3, { missing: [6, 3] }); wall(-3.6, -61, 0.52, 6, 3, 0.8, { green: 1 }); wall(12.5, -70.4, 0.52, 5, 2.2, 0.8, { green: 1 });
  column(-9.5, -78, 0.9, 'stump'); column(3.4, -78, 0.9, 'stump'); fallenColumn(8.5, -80, 0.9); column(5, -90, 0.8, 'stump');
  statue(-9, -90, 0.7, 1); wall(-20, -59.5, 0.2, 8, 3.4, 0.8, { green: 1 }); wall(-23.5, -55, 1.65, 7, 2.6, 0.8);
  { // humpback stone bridge over the stream
    const ax = -0.6, az = -42.1, bx = 4.6, bz = -30.9, L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), n = 14;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), y = lerp(6.05, 6.65, t) + 0.95 * Math.sin(t * Math.PI); box(x, y - 0.45, z, 1.9, 0.45, L / n / 2 + 0.02, yaw); for (let j = 0; j < 3; j++) { const [px, pz] = rot(x, z, yaw, (j - 1) * 1.27, 0); block(px, y - 0.28, pz, 1.25, 0.6, L / n - 0.01, yaw, -Math.cos(t * Math.PI) * 0.26, 0, 1.04); }
      for (const s of [-1, 1]) { const [px, pz] = rot(x, z, yaw, s * 2.05, 0); block(px, y - 0.55, pz, 0.42, 1.0, L / n + 0.02, yaw, -Math.cos(t * Math.PI) * 0.26); if (!(s === 1 && i > 7 && i < 11)) { block(px, y + 0.27, pz, 0.36, 0.62, L / n - 0.02, yaw, -Math.cos(t * Math.PI) * 0.26); box(px, y + 0.27, pz, 0.2, 0.34, L / n / 2, yaw); } } }
    for (const s of [-1, 1]) for (const e of [[ax, az, 6.0], [bx, bz, 6.6]]) { const [px, pz] = rot(e[0], e[1], yaw, s * 2.3, 0); pier(px, pz, yaw, 0.85, 0.85, e[2] - 0.6, 2.1); }
  }
  // courtyard
  wall(1.5, -13, 1.45, 11, 4.2, 0.9, { green: 1.2, ruin: 0.5 }); wall(21.5, -5.5, 0.15, 9, 4.6, 0.9, { green: 1, ruin: 0.55 }); wall(26.5, -14, 1.5, 12, 4, 0.9, { ruin: 0.65, green: 1 }); wall(20.5, -26, -0.1, 8, 3, 0.9, { ruin: 0.7 });
  arch(8.6, -22.8, 0.45, 5, 3.4, 1.25, { missing: [0, 0], crown: 2 });
  for (const [x, z, k] of [[6, -11, 'whole'], [18, -18, 'whole'], [18.6, -13, 'stump'], [6.2, -6, 'stump'], [18, -3.5, 'whole']]) column(x, z, 1, k); fallenColumn(21.5, -20, 2.2);
  statue(6.8, 0.2, Math.PI, 1.15); statue(17.2, 0.2, Math.PI, 1.15);
  // terrace 2
  wall(20.5, 20, 1.2, 8, 3, 0.8, { green: 1 }); column(3.6, 14, 1, 'stump'); column(16.5, 19, 1, 'whole'); arch(34, 21, 1.75, 4.4, 2.9, 1.2, { missing: [4, 2] }); wall(42, 27, 1.5, 7, 3.2, 0.8, { green: 1 });
  slab(-5.4, -1.6, 23, 1.9, 17, 1.6); slab(-10.9, -8.1, 23, 1.7, 17.4, 5); slab(-16.4, -13.6, 23, 1.7, 17.9, 5); slab(-23, -19, 23, 1.9, 18.2, 1.6);
  for (const x of [-9.5, -15]) pier(x, 23, 0, 2.5, 3.1, 13, x < -12 ? 4.45 : 3.95, 0.85, false);
  for (const x of [-4.6, -19.8]) for (const s of [-1, 1]) pier(x, 23 + s * 2.4, 0, 0.9, 0.9, 15.6, x < -9 ? 4.1 : 3.1);
  column(-24.5, 30.5, 1.05, 'whole'); column(-31, 25, 1.05, 'stump'); wall(-43, 27, 1.1, 9, 3.6, 0.85, { green: 1 }); statue(-31.5, 41, 2.6, 1);
  // terrace 3
  slab(-17.8, -13.4, 56.6, 1.9, 30.2, 1.4); slab(-10.6, -6.2, 56.8, 1.9, 30.4, 1.4); for (const x of [-17.2, -6.8]) for (const s of [-1, 1]) pier(x, 56.7 + s * 2.4, 0, 0.9, 0.9, 28.6, 3);
  arch(-30, 53.6, 1.25, 4.6, 3.2, 1.2, { missing: [0, 0], crown: 1 }); wall(-33, 60, 0.2, 7, 3, 0.8, { green: 1 }); column(-20, 52, 1, 'stump'); column(1, 53, 1, 'whole'); column(9, 62.5, 1, 'stump');
  stairs(13, 59, 31.1, 27, 61, 36.45, 4.6, 18); for (const [x, z] of [[12.4, 55.8], [11.6, 62]]) pier(x, z, 0, 1.1, 1.1, heightAt(x, z) - 0.3, 2.4); statue(29.5, 57.4, 0.1, 1);
  wall(38, 58.4, 0.1, 9, 2.6, 0.8, { green: 1 });
  // terrace 4 + grand stair
  column(39, 74, 1, 'whole'); column(49, 71, 1, 'stump'); wall(50.5, 84, 1.5, 9, 3.6, 0.85, { green: 1 });
  stairs(33, 98, 48.4, 15, 98, 57.5, 8, 30);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const x = 32 - i * 4.4, y = lerp(48.4, 57.3, (33 - x) / 18), z = 98 + s * 5; pier(x, z, 0, 1.1, 1.1, y - 1.2, 2.3); if (i % 2 === 0) column(x, z, 0.72, i === 2 ? 'stump' : 'whole', y + 1.05); }

  // ── summit: gate, arena, temple ──
  const AY = 57.55, gx = 9.4;
  for (const s of [-1, 1]) { const z = 98 + s * 5.2; pier(gx, z, 0, 3.2, 3, AY - 1, 9.2); block(gx, AY + 8.4, z, 3.9, 0.5, 3.7); block(gx, AY + 8.9, z, 3.4, 0.6, 3.2); block(gx, AY + 9.5, z, 2.4, 0.7, 2.2); statue(gx + 5.4, 98 + s * 5.6, Math.PI / 2, 1.25, 57.2); }
  { const n = 17, r = 4.05; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI; for (const d of [-0.8, 0.8]) block(gx + d, AY + 4.3 + Math.sin(a) * r, 98 - Math.cos(a) * r, 1.0, ((Math.PI * r) / n) * 1.03, 1.55, Math.PI / 2, 0, -(a - Math.PI)); } for (let i = 0; i < 6; i++) block(gx, AY + 9.0, 98 + (i - 2.5) * 1.25, 2.3, 0.75, 1.22); for (let i = 0; i < 5; i++) if (i !== 1) block(gx, AY + 9.7, 98 + (i - 2) * 1.2, 2.1, 0.62, 1.16); box(gx, AY + 8.9, 98, 1.2, 0.8, 3.6).noCamera = true; for (let i = 0; i < 22; i++) { const u = (R() - 0.5) * 7.2, l = 1.2 + R() * 2.4; put(hang, gx + (R() < 0.6 ? 1.75 : -1.75), AY + 4.4 + Math.sqrt(Math.max(0, 14 - u * u)) + 0.3 - l / 2, 98 + u, 0.8, l, 0.8, Math.PI / 2 + (R() - 0.5) * 0.4); } ivyOn(gx + 1.62, AY, 103.2, Math.PI / 2, 3, 7, 90, 0.7); ivyOn(gx + 1.62, AY, 92.8, Math.PI / 2, 3, 7, 90, 0.7); }
  cyl(-10, AY - 1, 98, 15.6, 1); box(4, AY - 1, 98, 11, 1, 3.6);
  for (let ring = 0; ring < 10; ring++) { const r = 0.8 + ring * 1.55, n = ring ? Math.round((6.283 * r) / 1.75) : 4; for (let i = 0; i < n; i++) { const a = ((i + (ring % 2) * 0.5) / n) * 6.283; block(-10 + Math.cos(a) * r, AY - 0.19 - R() * 0.03, 98 + Math.sin(a) * r, 1.52, 0.42, (6.283 * r) / n - 0.02, -a, (R() - 0.5) * 0.012, (R() - 0.5) * 0.012, ring === 4 || ring === 8 ? 0.68 : 1.02); } }
  for (let x = 5.8; x < 15; x += 1.5) for (let j = -2; j <= 2; j++) block(x, AY - 0.2 - R() * 0.03, 98 + j * 1.42, 1.48, 0.42, 1.4, 0, 0, 0, 1.02);
  for (let i = 0; i < 34; i++) { // balustrade along the cliff side
    const a = -0.42 - (i / 33) * 2.42, r = 15.2, x = -10 + Math.cos(a) * r, z = 98 + Math.sin(a) * r, yaw = -a + Math.PI / 2; box(x, AY + 0.5, z, 0.62, 0.55, 0.28, yaw); if (i % 4 === 0) pier(x, z, yaw, 0.75, 0.75, AY - 0.4, 1.95, 1, false); else { block(x, AY + 0.12, z, 1.1, 0.3, 0.55, yaw); for (const s of [-0.28, 0.28]) { const [px, pz] = rot(x, z, yaw, s, 0); block(px, AY + 0.52, pz, 0.22, 0.6, 0.24, yaw); } if (noise2(i * 0.6, 4) > -0.55) block(x, AY + 0.94, z, 1.12, 0.26, 0.5, yaw, 0, (R() - 0.5) * 0.03); }
  }
  for (const a of [2.55, 2.95, 3.35, 0.5]) { const x = -10 + Math.cos(a) * 14.6, z = 98 + Math.sin(a) * 14.6; column(x, z, 1.15, a === 2.95 ? 'stump' : 'whole', AY - 0.1); }
  { // temple facing the valley
    const tx = -10, tz = 117; for (let s = 0; s < 4; s++) { const y = AY + 0.32 * (s + 1), zf = 112 + s * 0.65, wd = 25 - s * 0.8, k = 14; for (let i = 0; i < k; i++) block(tx + ((i + 0.5) / k - 0.5) * wd, y - 0.22, zf + 0.6, wd / k - 0.015, 0.46, 1.3, 0, 0, 0, 1.05); box(tx, y - 1, zf + 6, wd / 2, 1, 6); }
    const fy = AY + 1.28; for (let i = 0; i < 6; i++) column(tx + (i - 2.5) * 4, 115.3, 1.6, i === 4 ? 'whole' : 'whole', fy); for (const x of [-10, 10]) column(tx + x, 119.6, 1.6, 'whole', fy);
    const ey = fy + 9.6; for (let i = 0; i < 16; i++) { const x = tx + (i - 7.5) * 1.48; block(x, ey + 0.4, 115.3, 1.46, 0.8, 2.0, 0, 0, 0, 1.05); if (i !== 11) block(x, ey + 1.1, 115.3, 1.46, 0.6, 1.8, 0, 0, 0, 0.92); block(x, ey + 1.55, 115.2, 1.46, 0.3, 2.5, 0, 0, 0, 1.1); }
    for (let k = 0; k < 9; k++) { const w = 22 * (1 - (k + 0.5) / 9), n = Math.max(1, Math.round(w / 1.5)); for (let i = 0; i < n; i++) if (!(k > 6 && i === 0) && !(k > 3 && i === n - 1 && R() < 0.8)) block(tx + ((i + 0.5) / n - 0.5) * w, ey + 1.95 + k * 0.5, 115.4, w / n - 0.012, 0.49, 1.4 + (i === 0 || i === n - 1 ? 0.7 : 0)); }
    for (let k = 0; k < 14; k++) for (let i = 0; i < 15; i++) { const x = tx + (i - 7) * 1.4 + (k % 2) * 0.3, y = fy + 0.35 + k * 0.7; if (Math.abs(x - tx) < 2.3 && k < 9) continue; block(x, y, 120.6, 1.38, 0.69, 1, 0, 0, 0, 0.85); }
    box(tx, fy + 5, 120.9, 11.2, 5, 0.8); box(tx, ey + 1, 115.3, 12, 1, 1.2).noCamera = true;
  }
  // spring outlet beneath the temple
  arch(-12, 78.4, 0, 0.01, 0.01, 0.01, { missing: [0, 99], crown: 0, pw: 0.01 }); colliders.splice(-2);
  { const y = 48.2; for (let i = 0; i < 13; i++) { const a = (i / 12) * Math.PI; block(-12 - Math.cos(a) * 2.9, y + 1.2 + Math.sin(a) * 2.9, 77.8, 0.95, 0.8, 2.6, 0, 0, -(a - Math.PI)); } for (const s of [-1, 1]) for (let k = 0; k < 3; k++) block(-12 + s * 2.9, y + 0.9 - k * 0.65, 77.8, 1, 0.64, 2.6); for (let i = 0; i < 5; i++) block(-12 + (i - 2) * 1.2, y + 0.35, 78.2, 1.2, 0.5, 2.4, 0, 0, 0, 0.7); }
  const dark = mesh(new THREE.CircleGeometry(2.9, 24), new THREE.MeshStandardMaterial({ color: 0x060807, roughness: 1 }), false); dark.rotation.y = Math.PI; dark.position.set(-12, 49.4, 78.6);

  // ── climb walls ──
  const stems = new Geo();
  for (const c of CLIMBS) {
    const top = c.y + c.h, bw = c.w + 1.6, surface = 'stone'; colliders.push(makeBox(c.x, (top + c.y - 1.5) / 2, c.z + 2.1, bw / 2, (top - c.y + 1.5) / 2, 2.1, 0, { surface }));
    climbs.push({ center: V3(c.x, c.y, c.z), width: c.w, height: c.h, normal: V3(0, 0, -1) });
    if (c.style === 'masonry') {
      const ch = 0.6, n = Math.ceil((c.h + 0.9) / ch); for (let k = 0; k < n; k++) { const y = top - 0.28 - k * ch; let u = -bw / 2 + (k % 2 ? -0.0 : 0); let first = true; while (u < bw / 2 - 0.05) { let l = Math.min(0.75 + R() * 0.7, bw / 2 - u); if (first && k % 2) l = 0.55; first = false; if (bw / 2 - u - l < 0.3) l = bw / 2 - u; const proud = R() < 0.14 ? 0.1 : 0; block(c.x + u + l / 2, y, c.z + 0.38 - proud + (R() - 0.5) * 0.05, l - 0.014, ch - 0.012, 0.8, 0, 0, 0, k === 0 ? 1.12 : 0.95); u += l; } for (const s of [-1, 1]) for (let q = 0; q < 3; q++) block(c.x + s * (bw / 2 - 0.35), y, c.z + 1.3 + q * 1.05, 0.72 + R() * 0.05, ch - 0.012, 1.03, 0); }
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) block(c.x + ((i + 0.5) / 6 - 0.5) * bw, top - 0.24 + R() * 0.02, c.z + 1.4 + j * 1.2, bw / 6 - 0.015, 0.5, 1.18, 0, 0, 0, 1.08);
      for (const s of [-1, 1]) pier(c.x + s * (bw / 2 - 0.25), c.z + 2.2, 0, 0.9, 0.9, top, 1.3);
    } else {
      const g = smoothDisplaced(new THREE.BoxGeometry(bw + 1.2, c.h + 2, 4.4, 26, 34, 10), (v) => { const y = v.y, e = smoothstep(0, 1.2, c.h / 2 + 1 - y), n = fbm2(v.x * 0.5 + 3, y * 0.55, 4) * 0.8 + Math.abs(noise2(v.x * 1.3, y * 0.7)) * 0.4; if (v.z < -2.1) v.z = -2.1 - clamp(n * 0.35 + 0.02, -0.05, 0.3) * (0.3 + 0.7 * e) + (1 - e) * 0.12; if (Math.abs(v.x) > (bw + 1.1) / 2) v.x += Math.sign(v.x) * n * 0.5 * e - Math.sign(v.x) * smoothstep(0.2, 1, y / c.h) * 0.4; });
      g.translate(c.x, top - (c.h + 2) / 2 - 0.02, c.z + 2.18); mesh(g, tex.triplanar('cliff', { scale: 0.35, top: 'grass', topAmount: 0.6 }));
    }
    ivyOn(c.x, c.y, c.z, Math.PI, c.w * 1.05, c.h * 1.02, low ? 320 : 640, 1.05);
    for (let i = 0; i < 9; i++) { const x0 = c.x + ((i + 0.5) / 9 - 0.5) * c.w, pts = [], rr = [], ph = R() * 9; for (let k = 0; k <= 16; k++) { const t = k / 16; pts.push(V3(x0 + noise2(t * 3 + ph, i) * 0.55, top + 0.12 - t * (c.h + 0.3), c.z - 0.1 - 0.07 * Math.abs(noise2(t * 6, ph)) + (k === 0 ? 0.9 : k === 1 ? 0.06 : 0))); rr.push(0.045 + 0.035 * t + 0.012 * noise2(k, i)); } stems.tube(pts, rr, 7, 1.2, [0.72, 0.62, 0.42]); }
    for (let i = 0; i < 14; i++) { const l = 0.8 + R() * 1.6; put(hang, c.x + (R() - 0.5) * c.w * 1.1, top + 0.1 - l / 2, c.z - 0.16 - R() * 0.08, 0.75, l, 0.75, Math.PI + (R() - 0.5) * 0.4); }
  }

  // ── rocks & cliff dressing ──
  const boulder = (x, z, sx, sy, sz, collide = true, sink = 0.3, y0 = heightAt(x, z), tone = 0.85 + R() * 0.25) => { const y = y0 - sy * sink + sy * 0.35; put(sx < 1.15 ? small[(R() * 2) | 0] : rocks[(R() * 3) | 0], x, y, z, sx, sy, sz, R() * 6.28, (R() - 0.5) * 0.35, (R() - 0.5) * 0.35, tone); if (collide) { const t = y + sy * 0.62, b = y0 - 1.5; cyl(x, (t + b) / 2, z, Math.min(sx, sz) * 0.78, (t - b) / 2); } };
  for (const [zc, w] of [[zc1, () => 1.35], [zc2, () => 1.5], [zc3, w3]]) for (let x = -88; x < 88; x += 3.1 + R() * 2.6) {
    const z = zc(x), hF = heightAt(x, z - w(x) - 1.2), hT = heightAt(x, z + w(x) + 1.2), dh = hT - hF; if (dh < 3 || CLIMBS.some((c) => Math.abs(c.x - x) < 7.5 && Math.abs(c.z - z) < 8) || (Math.abs(x + 12) < 6.5)) continue;
    const s = 1.7 + R() * 1.7; if (routeD(x, z - w(x) - 0.6) > s + 2 && free(x, z - w(x) - 0.6, s)) boulder(x, z - w(x) - 0.4, s, s * (0.9 + R() * 0.8), s, true, 0.25);
    if (R() < 0.45) { const t = 0.3 + R() * 0.5, q = 1.4 + R() * 1.7, zz = z + (t * 2 - 1) * w(x) + q * 0.85; boulder(x + 1.5, zz, q * 1.2, q * 1.3, q * 0.9, false, 0.5, heightAt(x + 1.5, zz)); }
  }
  for (const [, lz, by, hw] of FALLS) { const ty = heightAt(-12, lz + 1.5); for (const s of [-1, 1]) { boulder(-12 + s * (hw + 1.5), lz + 0.3, 1.5, 1.5, 1.4, false, 0.35); boulder(-12 + s * (hw + 1.9), lz - 1.6, 1.6, 2.2, 1.5, true, 0.2, by - 0.2); boulder(-12 + s * (hw + 2.9), lz - 3.6, 1.1, 0.9, 1.1, true, 0.3, by); } boulder(-12.8, lz - 3.2, 0.8, 0.6, 0.7, false, 0.3, by - 0.3); boulder(-11, lz - 3.8, 0.6, 0.5, 0.7, false, 0.3, by - 0.3); void ty; }
  for (let i = 0; i < 900 && small[0].m.length + small[1].m.length < 190; i++) { const x = (R() - 0.5) * 190, z = (R() - 0.5) * 220, d = routeD(x, z), s = 0.35 + Math.pow(R(), 3) * 1.9; if (d < s + 2.4 || slope(x, z) > 0.75 || !free(x, z, s) || streamD(x, z) < 0.5) continue; boulder(x, z, s * (1 + R() * 0.4), s * (0.65 + R() * 0.4), s, s > 0.55); }
  for (let i = 0; i < 1500 && pebbles.m.length < 260; i++) { const r = i % 2, x = r ? -14 + (R() - 0.5) * 40 : (R() - 0.5) * 90, z = (R() - 0.5) * 200, d = routeD(x, z), sd = streamD(x, z), s = 0.07 + R() * R() * 0.3; if (!(sd > -1.6 && sd < 1) && !(d > 1.1 && d < 3.2)) continue; put(pebbles, x, heightAt(x, z) + s * 0.2, z, s * 1.3, s * 0.8, s, R() * 6, R(), R(), 0.75 + R() * 0.4); }

  // ── fallen logs ──
  const logs = new Geo(), rings = new Geo();
  for (const [x, z, yaw, L, r] of [[-8, -73.5, 0.5, 6, 0.42], [11, -47, 1.9, 7, 0.5], [-20, -36, 0.9, 7, 0.45], [24, 9, 0.6, 6, 0.42], [-17, 33, 0.3, 5.5, 0.35], [-3, 64.5, 1.3, 6, 0.4], [52, 90, 0.2, 5, 0.4], [-31, 66, 1.1, 6, 0.45], [16, -90, 2.5, 7.5, 0.48]]) {
    const pts = [], rr = [], dx = Math.sin(yaw), dz = Math.cos(yaw), y0 = heightAt(x - dx * L * 0.45, z - dz * L * 0.45), y1 = heightAt(x + dx * L * 0.45, z + dz * L * 0.45); for (let k = 0; k <= 8; k++) { const t = k / 8 - 0.5; pts.push(V3(x + dx * L * t, lerp(y0, y1, k / 8) + r * 0.72 + noise2(k * 0.7, x) * 0.06, z + dz * L * t)); rr.push(r * (1.08 - k * 0.03) * (k === 0 ? 1.12 : 1)); }
    logs.tube(pts, rr, 14, 0.5, [0.8, 0.85, 0.62]); for (let b = 0; b < 3; b++) { const p = pts[2 + b * 2], q = R() * 3 - 0.4; logs.tube([p.clone(), p.clone().add(V3(Math.cos(q) * dz * 0.7, 0.55, -Math.cos(q) * dx * 0.7)), p.clone().add(V3(Math.cos(q) * dz * 1.1, 1.0, -Math.cos(q) * dx * 1.1))], [0.12, 0.08, 0.02], 6, 0.5, [0.8, 0.75, 0.6]); }
    for (const [k, s] of [[0, -1], [8, 1]]) { const o = rings.v(pts[k].x + dx * s * 0.02, pts[k].y, pts[k].z + dz * s * 0.02, dx * s, 0, dz * s, 0.5, 0.5, 0.36, 0.25, 0.14); for (let j = 0; j <= 14; j++) { const a = (j / 14) * 6.283, q = rr[k] * (0.99 + 0.09 * Math.sin(a * 4)); rings.v(pts[k].x + dz * Math.cos(a) * q, pts[k].y + Math.sin(a) * q, pts[k].z - dx * Math.cos(a) * q, dx * s, 0, dz * s, 0, 0, 0.62, 0.45, 0.27); if (j) s > 0 ? rings.i.push(o, o + j, o + j + 1) : rings.i.push(o, o + j + 1, o + j); } }
    const c = makeBox(x, (y0 + y1) / 2 + r * 0.5, z, r * 0.9, r * 1.1, L * 0.48, yaw); c.surface = 'wood'; colliders.push(c);
  }

  // ── forest ──
  const leafTex = { oak: own(clusterTex(3, { hue: 84, sat: 44, lum: 34, len: 0.105, wid: 0.034, twigs: 9, per: 9 })), birch: own(clusterTex(8, { hue: 68, sat: 52, lum: 40, len: 0.075, wid: 0.026, twigs: 11, per: 11 })), pine: own(sprayTex(4)), ivy: own(clusterTex(15, { hue: 96, sat: 42, lum: 31, len: 0.12, wid: 0.055, twigs: 7, per: 7 })), fern: own(fernTex()), grass: own(grassTex()), flower: own(flowerTex()) };
  const foliage = (map, wind, o = {}) => { const { leafy = 0.9, fade = 0, near = 1.2, ...r } = o; return own(patch(new THREE.MeshStandardMaterial({ map, alphaTest: 0.34, side: THREE.DoubleSide, vertexColors: true, roughness: 1, envMapIntensity: 0.6, ...r }), U, { wind, leafy, fade, near })); };
  const bark = own(patch(tex.material('bark', { vertexColors: true, color: 0xb9a58c, roughness: 1 }), U, { wind: TREE_WIND })), birchBark = own(patch(tex.material('bark', { vertexColors: true, color: 0xf2e8d8, roughness: 0.9 }), U, { wind: TREE_WIND }));
  const mats = {}; for (const k of ['oak', 'birch', 'pine']) mats[k] = foliage(leafTex[k], LEAF_WIND, { near: 3.4 });
  const trees = SPECIES.map(() => []), grid = new Map(), gk = (x, z) => Math.floor(x / 4) * 1000 + Math.floor(z / 4);
  const clash = (x, z, r) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const t of grid.get(gk(x + a * 4, z + b * 4)) || []) if (Math.hypot(t[0] - x, t[1] - z) < r) return true; return false; };
  let nT = 0; for (let i = 0; i < 9000 && nT < 480; i++) {
    const x = (R() - 0.5) * 246, z = (R() - 0.5) * 246, d = routeD(x, z); if (d < 4.6 || slope(x, z) > 0.8 || streamD(x, z) < 1.4) continue;
    if (Math.abs(x + 3) < 13 && z < -48 && d < 7) continue; // sight line to the temple from the start
    if (z > 79 && z < 124 && x > -34 && x < 12) continue; if (z > zc3(x) - 26 && z < zc3(x) && Math.abs(x + 12) < 9) continue; if (z > zc1(x) && z < zc1(x) + 6 && Math.abs(x) < 50 && R() < 0.8) continue;
    if (!free(x, z, 1.6) || (d > 9 && noise2(x * 0.06, z * 0.06 + 5) < -0.35 && R() < 0.8) || clash(x, z, d < 12 ? 4.6 : 5.4)) continue;
    const hi = heightAt(x, z), pn = noise2(x * 0.03 + 9, z * 0.03) + (hi - 20) * 0.018 + (Math.abs(x) > 55 ? 0.4 : 0), sp = pn > 0.22 ? 3 : R() < 0.2 ? 2 : R() < 0.5 ? 0 : 1, s = (0.72 + R() * 0.55) * (sp === 3 ? 0.95 : 1), t = 0.82 + R() * 0.32, tint = SPECIES[sp].tint, au = R() * 0.14;
    E.set((R() - 0.5) * 0.09, R() * 6.28, (R() - 0.5) * 0.09); M.compose(pv.set(x, hi - 0.1, z), Q.setFromEuler(E), sv.set(s, s * (0.9 + R() * 0.25), s));
    trees[sp].push({ x, z, m: M.clone(), c: [t * tint[0] * (1 + au), t * tint[1], t * tint[2] * (1 - au)] }); const k = gk(x, z); grid.has(k) ? grid.get(k).push([x, z]) : grid.set(k, [[x, z]]); nT++;
    if (Math.abs(x) < 115) { const c = makeCyl(x, hi + 3, z, SPECIES[sp].rad * s, 4); c.surface = 'wood'; c.noCamera = true; colliders.push(c); }
  }
  const forest = SPECIES.map((sp, i) => { // near / mid instance lists refilled as the player moves
    const m = [sp.tex === 'birch' ? birchBark : bark, mats[sp.tex]], e = bucket(); const near = instanced(e, own(sp.f(sp.seed, 0, sp.o)), m, true, true, trees[i].length), mid = instanced(e, own(sp.f(sp.seed, 1, sp.o)), m, true, true, trees[i].length); near.frustumCulled = mid.frustumCulled = false; return { near, mid, list: trees[i] };
  });
  const sel = V3(1e9, 0, 0);
  function refill(px, pz) {
    sel.set(px, 0, pz); const D0 = low ? 23 : 31; for (const f of forest) { let a = 0, b = 0; for (const t of f.list) { const d = Math.hypot(t.x - px, t.z - pz), im = d < D0 ? f.near : f.mid, k = d < D0 ? a++ : b++; t.m.toArray(im.instanceMatrix.array, k * 16); im.instanceColor.array[k * 3] = t.c[0]; im.instanceColor.array[k * 3 + 1] = t.c[1]; im.instanceColor.array[k * 3 + 2] = t.c[2]; } f.near.count = a; f.mid.count = b; for (const im of [f.near, f.mid]) { im.visible = im.count > 0; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true; } }
  }
  { // far forest on the outer hills
    const far = [bucket(), bucket()]; for (let i = 0; i < 9000 && far[0].m.length + far[1].m.length < (low ? 700 : 1100); i++) { const a = R() * 6.283, q = 1.0 + Math.pow(R(), 1.6) * 1.5, ex = Math.cos(a), ez = Math.sin(a), mx = Math.max(Math.abs(ex), Math.abs(ez)), x = (ex / mx) * HALF * q, z = (ez / mx) * HALF * q, rr = lerp(1, 1.1 * mx, smoothstep(1, 2.5, q)); const X2 = x * rr, Z2 = z * rr, h = outerH(X2, Z2, q, heightAt((ex / mx) * HALF, (ez / mx) * HALF)); if (h > 95 || h < 0.5 || (q < 1.25 && Math.abs(X2 - 34) < 12 && Z2 < 0)) continue; const s = 0.9 + R() * 0.8, k = R() < 0.62 ? 1 : 0, t = 0.6 + R() * 0.35; put(far[k], X2, h - 0.6, Z2, s * 1.15, s, s * 1.15, R() * 6, 0, 0, t, t * 1.02, t * 0.72); }
    instanced(far[0], own(SPECIES[0].f(11, 2, SPECIES[0].o)), [bark, mats.oak], false, false).frustumCulled = false; instanced(far[1], own(conifer(61, 2, SPECIES[3].o)), [bark, mats.pine], false, false).frustumCulled = false;
  }

  // ── undergrowth ──
  { // tuft of curved blades
    const tuft = (seed, n) => { const r = rng(seed), g = new Geo(); for (let i = 0; i < n; i++) { const a = r() * 6.283, d = r() * 0.2, h = 0.3 + r() * 0.42, w = 0.008 + r() * 0.008, b = 0.08 + r() * 0.24, q = r() * 6.283, x = Math.cos(a) * d, z = Math.sin(a) * d, cx = Math.cos(q), cz = Math.sin(q), o = g.p.length / 3; const V = (y, bb, s, sh) => g.v(x + cx * bb - cz * s, y, z + cz * bb + cx * s, cx * 0.25, 0.95, cz * 0.25, 0, 0, sh * 0.3, sh * 0.4, sh * 0.12); V(-0.05, 0, -w, 0.32); V(-0.05, 0, w, 0.32); V(h * 0.55, b * 0.35, -w * 0.8, 0.68); V(h * 0.55, b * 0.35, w * 0.8, 0.68); V(h, b, 0, 0.95); g.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); } return g.build(); };
    const gGeo = own(tuft(5, 6)), gMat = own(patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.75 }), U, { wind: GRASS_WIND, leafy: 0.7, fade: 46 }));
    const cg = new Geo(); for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI + 0.3; cg.card(V3(0, 0.36, 0), V3(Math.cos(a), 0, Math.sin(a)), V3(0, 1, 0), 1.1, 0.78, V3(0, 1, 0), 1); } const cGeo = own(cg.build()), cMat = foliage(leafTex.grass, GRASS_WIND, { fade: 78, leafy: 0.6, alphaTest: 0.3 });
    var chunks = []; const map = new Map(), CH = 34, chunk = (x, z) => { const i = Math.floor(x / CH), j = Math.floor(z / CH), k = i * 100 + j; if (!map.has(k)) map.set(k, { x: (i + 0.5) * CH, z: (j + 0.5) * CH, a: bucket(), b: bucket() }); return map.get(k); };
    const tone = (x, z) => { const t = fbm2(x * 0.045, z * 0.045 + 90, 4), v = 0.84 + R() * 0.3; return [v * (1 + t * 0.35), v, v * (0.9 - t * 0.2)]; };
    const nA = low ? 3500 : 7200, nB = low ? 2500 : 5800; let a = 0, b = 0;
    for (let i = 0; i < 60000 && a < nA; i++) { const k = (R() * (route.length - 1)) | 0, p = route[k], q = route[k + 1], t = R(), sd = R() < 0.5 ? -1 : 1, o = 1.2 + Math.pow(R(), 1.5) * 11, g = R() * 6.28, x = lerp(p[0], q[0], t) + Math.cos(g) * o * sd, z = lerp(p[1], q[1], t) + Math.sin(g) * o; const d = routeD(x, z); if (d < 1.15 + R() * 0.9 || slope(x, z) > 0.8 || streamD(x, z) < 0.15 || (z > 81 && z < 122 && x < 34 && Math.hypot(x + 10, z - 98) < 16) || (z > 92 && z < 104 && x > 3 && x < 34) || (Math.hypot(x - 12, z + 16) < 9 && R() < 0.5)) continue; const s = 0.75 + R() * 0.65, c = tone(x, z); put(chunk(x, z).a, x, heightAt(x, z), z, s * 1.15, s * (0.7 + 0.5 * smoothstep(1.5, 5, d)), s * 1.15, R() * 6.28, 0, 0, ...c); a++; }
    for (let i = 0; i < 60000 && b < nB; i++) { const x = (R() - 0.5) * 170, z = (R() - 0.5) * 232, d = routeD(x, z); if (d < 2.6 || d > 48 || R() < d / 70 || slope(x, z) > 0.85 || streamD(x, z) < 0.3 || (z > 81 && x < 34 && x > -34) || noise2(x * 0.13, z * 0.13) < -0.3) continue; const s = 0.7 + R() * 0.75, c = tone(x, z); put(chunk(x, z).b, x, heightAt(x, z) - 0.03, z, s, s * (0.7 + R() * 0.5), s, R() * 6.28, 0, 0, ...c); b++; }
    for (const c of map.values()) { const ms = []; if (c.a.m.length) ms.push([instanced(c.a, gGeo, gMat, false), 46 + CH * 0.71]); if (c.b.m.length) ms.push([instanced(c.b, cGeo, cMat, false), 78 + CH * 0.71]); chunks.push({ x: c.x, z: c.z, ms }); }
  }
  const ferns = bucket(), flowers = bucket(), bushes = bucket();
  {
    const fg = new Geo(), r = rng(2), p = [V3(), V3(), V3(), V3()]; for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + r() * 0.4, L = 0.75 + r() * 0.35, h = 0.42 + r() * 0.2, dx = Math.cos(a), dz = Math.sin(a), o = fg.p.length / 3, wd = 0.19; [[0, 0], [0.35, h * 0.85], [0.7, h], [1, h * 0.62]].forEach(([t, y], k) => { for (const s of [-1, 1]) fg.v(dx * L * t - dz * wd * s, y - Math.abs(s) * 0.02, dz * L * t + dx * wd * s, dx * 0.4, 0.9, dz * 0.4, t, s < 0 ? 0 : 1, 0.55 + 0.5 * t); if (k) { const q = o + k * 2 - 2; fg.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }); } void p;
    for (let i = 0; i < 9000 && ferns.m.length < 540; i++) { const x = (R() - 0.5) * 130, z = (R() - 0.5) * 210, d = routeD(x, z); if (d < 2.3 || d > 26 || slope(x, z) > 0.9 || streamD(x, z) < 0.3 || (z > 81 && x < 34) || !free(x, z, -0.8)) continue; if (noise2(x * 0.12 + 50, z * 0.12) < 0.05 && !(streamD(x, z) < 4)) continue; const s = 0.75 + R() * 0.75, t = 0.75 + R() * 0.4; put(ferns, x, heightAt(x, z) - 0.03, z, s, s, s, R() * 6.28, 0, 0, t, t, t * 0.8); }
    instanced(ferns, own(fg.build()), foliage(leafTex.fern, GRASS_WIND.replaceAll('.75;', '.3;'), { fade: 80 }), false);
    const kinds = []; for (let k = 0; k < 4; k++) { const g = new Geo(), rr = rng(k + 30); for (let i = 0; i < 6; i++) { const a = rr() * 6.28, d = rr() * 0.3, h = 0.25 + rr() * 0.3, x = Math.cos(a) * d, z = Math.sin(a) * d; const u = (k % 2) * 0.5, v = k > 1 ? 0 : 0.5, n = V3((rr() - 0.5) * 0.9, 1, (rr() - 0.5) * 0.9).normalize(); frame(n, rr); g.card(V3(x, h, z), X, Y, 0.17, 0.17, V3(0, 1, 0), 1, [u + 0.02, v + 0.02, u + 0.48, v + 0.48]); } kinds.push(g); }
    const fm = foliage(leafTex.flower, GRASS_WIND, { fade: 60, leafy: 0.3 }), fb = kinds.map(bucket);
    for (let i = 0; i < 9000 && flowers.m.length < 700; i++) { const x = (R() - 0.5) * 120, z = (R() - 0.5) * 210, d = routeD(x, z); if (d < 1.7 || d > 16 || slope(x, z) > 0.7 || streamD(x, z) < 0.5 || (z > 80 && x < 35)) continue; const n = noise2(x * 0.16 + 13, z * 0.16); if (n < 0.12) continue; const k = clamp(Math.floor((noise2(x * 0.05, z * 0.05 + 70) + 1) * 2.4 - 0.4 + R() * 0.7), 0, 3) | 0, s = 0.8 + R() * 0.6; put(fb[k], x, heightAt(x, z), z, s, s, s, R() * 6.28); flowers.m.push(0); }
    kinds.forEach((g, k) => fb[k].m.length && instanced(fb[k], own(g.build()), fm, false));
    // leafy bushes
    const bg = new Geo(), br = rng(71), c = V3(), n = V3(), ce = V3(0, 0.45, 0); for (let i = 0; i < 46; i++) { const a = br() * 6.28, e = br() * 1.4, q = 0.62 * (0.75 + br() * 0.4); c.set(Math.cos(a) * Math.cos(e) * q, 0.3 + Math.sin(e) * q * 0.9, Math.sin(a) * Math.cos(e) * q); n.copy(c).sub(ce).normalize(); n.x += br() - 0.5; n.z += br() - 0.5; n.normalize(); frame(n, br); bg.card(c, X, Y, 0.72, 0.72, n, 0.55 + 0.5 * clamp(c.y), undefined, (px, py, pz, m) => m.set(px, py - 0.1, pz).normalize()); }
    for (let i = 0; i < 5000 && bushes.m.length < 190; i++) { const x = (R() - 0.5) * 150, z = (R() - 0.5) * 220, d = routeD(x, z); if (d < 3.6 || d > 34 || slope(x, z) > 0.8 || streamD(x, z) < 0.8 || (z > 80 && x < 35 && x > -36) || !free(x, z, 0.6)) continue; const s = 0.8 + R() * 1.0, t = 0.75 + R() * 0.35; put(bushes, x, heightAt(x, z) - 0.1, z, s * 1.2, s, s * 1.2, R() * 6.28, 0, 0, t, t, t * 0.7); }
    instanced(bushes, own(bg.build()), foliage(leafTex.oak, GRASS_WIND.replaceAll('.75;', '.08;').replaceAll('.4;', '.05;')));
  }
  // ivy + hanging vines
  { const g = new Geo(); g.card(V3(0, 0, 0.02), V3(1, 0, 0), V3(0, 1, 0), 1, 1, V3(0, 0.3, 1).normalize(), 1); const m = foliage(leafTex.ivy, 'transformed.z += .03*sin(uTime*1.9+ip.y*3.+ip.x);', { leafy: 0.5 }); instanced(ivy, own(g.build()), m);
    const h = new Geo(); for (let k = 0; k < 4; k++) { const v = 0.5 - k * 0.27; h.card(V3((k % 2) * 0.12 - 0.06, v - 0.1, 0), V3(1, 0, 0), V3(0, 1, 0), 0.62 - k * 0.09, 0.4, V3(0, 0.4, 1).normalize(), 0.95 - k * 0.08); } instanced(hang, own(h.build()), foliage(leafTex.ivy, 'float s=.5-position.y; transformed.x += s*s*.12*gust*sin(uTime*1.3+ph*3.+ip.y); transformed.z += s*s*.08*sin(uTime*1.1+ph*5.);', { leafy: 0.6 })); }

  // ── stone meshes ──
  const stoneMat = own(limestone()), rockMat = own(tex.triplanar('rock', { scale: 0.32, top: 'grass', topAmount: 0.55 }));
  stone.forEach((b, i) => { b.m.length && (instanced(b, own(blockGeo(100 + i)), stoneMat).name = 'ashlar'); });
  instanced(columns, own(columnGeo(6, false, 3)), stoneMat); instanced(stumps, own(columnGeo(2.1, true, 8)), stoneMat); instanced(statues, own(statueGeo()), stoneMat);
  rocks.forEach((b, i) => instanced(b, own(rockGeo(i + 1, 4, [0.85, 0.95, 0.8][i])), rockMat)); instanced(pebbles, own(rockGeo(9, 1, 0.8)), rockMat, false); small.forEach((b, i) => instanced(b, own(rockGeo(i + 5, 2, 0.88)), rockMat));
  mesh(stems.build(), tex.material('bark', { vertexColors: true, color: 0xb0a070 })); mesh(logs.build(), tex.material('bark', { vertexColors: true, color: 0xb0a48c })); mesh(rings.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));

  // ── light shafts ──
  const shafts = bucket(); for (const [x, z, w] of [[-7, -82, 2.2], [3, -74, 1.6], [-6, -60, 2.5], [10, -50, 2], [4, -24, 1.8], [16, -16, 2.6], [7, 12, 2.2], [-26, 28, 2.4], [-34, 34, 1.8], [-27, 55, 2.2], [4, 60, 2]]) put(shafts, x, heightAt(x, z) - 1, z, w * 2.2, 24, 1);
  { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: U, vertexShader: 'uniform vec3 uSunD; varying vec2 q; varying float f; varying float s; void main(){ q=uv; vec3 b=instanceMatrix[3].xyz; float w=length(instanceMatrix[0].xyz), l=length(instanceMatrix[1].xyz); vec3 c=b+uSunD*l*position.y; vec3 v=normalize(cameraPosition-c); vec3 sd=normalize(cross(uSunD,v)); vec3 p=c+sd*position.x*w*(1.+uv.y*.4); s=b.x; f=smoothstep(3.,12.,distance(cameraPosition,c))*(1.-smoothstep(45.,80.,distance(cameraPosition,c))); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);} ', fragmentShader: NOISE + 'uniform float uTime; varying vec2 q; varying float f; varying float s; void main(){ float e=1.-abs(q.x*2.-1.); float a=e*e*(3.-2.*e)*smoothstep(0.,.25,q.y)*smoothstep(1.,.3,q.y); a*=.45+.75*vn(vec2(q.x*5.+s,uTime*.12+s)); gl_FragColor=vec4(vec3(1.,.78,.45)*a*f*.045,1.);}' }); const im = instanced(shafts, own(g), own(m), false, false); im.frustumCulled = false; im.renderOrder = 4; }

  // ── braziers at the gate ──
  const flames = [], lights = []; for (const s of [-1, 1]) {
    const x = 6.4, z = 98 + s * 4.6, prof = [[0.001, 0], [0.4, 0], [0.34, 0.12], [0.13, 0.25], [0.11, 0.75], [0.2, 0.88], [0.5, 1.1], [0.56, 1.3], [0.5, 1.3], [0.4, 1.16], [0.001, 1.12]]; const b = mesh(new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(...p)), 24), new THREE.MeshStandardMaterial({ color: 0x3a3128, metalness: 0.75, roughness: 0.5 })); b.position.set(x, AY, z); cyl(x, AY + 0.65, z, 0.5, 0.65);
    const fg = new THREE.PlaneGeometry(0.95, 1.7); fg.translate(0, 0.72, 0); const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: 'varying vec2 q; void main(){ q=uv; vec4 c=modelMatrix*vec4(0.,0.,0.,1.); vec3 v=cameraPosition-c.xyz; vec3 r=normalize(vec3(v.z,0.,-v.x)); gl_Position=projectionMatrix*viewMatrix*vec4(c.xyz+r*position.x+vec3(0.,position.y,0.),1.);} ', fragmentShader: NOISE + 'uniform float uTime; varying vec2 q; void main(){ float n=fb(vec2(q.x*4.,q.y*3.-uTime*2.4)); float w=.75*pow(max(1.-q.y,0.),.6)*smoothstep(-.12,.25,q.y); float a=smoothstep(w,w*.15,abs(q.x-.5+(n-.45)*.5*q.y)*2.+n*q.y*.9)*smoothstep(0.,.12,q.y); gl_FragColor=vec4(mix(vec3(1.1,.2,.02),vec3(1.5,.85,.25),a*a)*a,1.);}' }); const f = mesh(fg, fm, false, false); f.position.set(x, AY + 1.15, z); flames.push(f); const l = new THREE.PointLight(0xff9a3c, 14, 14, 1.8); l.position.set(x, AY + 2, z); group.add(l); lights.push(l);
  }

  refill(0, -100);
  return {
    name: 'Verdant Hollow', subtitle: 'Where the old kings sleep beneath the roots', group, heightAt, colliders, climbs, spawn: { pos: P(0, -100), yaw: 0 },
    bounds: { minX: -110, maxX: 110, minZ: -112, maxZ: 120 }, killY: -20, hazards: [], spawns,
    boss: { type: 'mossking', pos: V3(-15, AY, 98), level: 4, trigger: { center: V3(-3, AY, 98), radius: 7 }, arena: { center: V3(-10, AY, 98), radius: 14.5 } }, checkpoints, chests, potions, path, music: 'forest',
    merchant: { pos: P(-40, 51), yaw: 1.77 }, loot: [[-50, 24], [18, -48], [-15, -42], [14, 72], [-41, 61], [-28, 41], [5, 35], [32, 83], [31, -5]].map(([x, z]) => P(x, z)),
    env: { sky: { top: 0x3f6da8, horizon: 0xf3c58e, bottom: 0x8a7a62, sunColor: 0xffd9a0, sunSize: 1, clouds: 0.5, cloudColor: 0xffe2c4, stars: 0, aurora: 0 }, sunDir: SUN.clone(), sunColor: 0xffd3a0, sunIntensity: 4.2, hemiSky: 0xb4cdee, hemiGround: 0x6a6a44, hemiIntensity: 1.25, envIntensity: 1.0, fogColor: 0xc9c0b0, fogDensity: 0.0014, heightFog: { y: 4, density: 0.0035, falloff: 0.09, max: 0.42 }, exposure: 1.0, bloom: { strength: 0.35, radius: 0.6, threshold: 0.92 }, grade: { tint: 0xfff1dc, saturation: 1.08, contrast: 1.06, vignette: 0.25 }, ambient: 'fireflies' },
    update(dt, time, p) {
      U.uTime.value = time; if (!p) return;
      if (Math.abs(p.x - sel.x) + Math.abs(p.z - sel.z) > 7) refill(p.x, p.z);
      for (let i = 0; i < chunks.length; i++) { const c = chunks[i], d = Math.hypot(c.x - p.x, c.z - p.z); for (let k = 0; k < c.ms.length; k++) c.ms[k][0].visible = d < c.ms[k][1]; }
      for (let i = 0; i < 2; i++) lights[i].intensity = 14 * (0.85 + 0.15 * Math.sin(time * 11 + i * 2) * Math.sin(time * 7.3 + i));
    },
    dispose() { group.removeFromParent(); for (const d of disposables) d.dispose?.(); },
  };
}
