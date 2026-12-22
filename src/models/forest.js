// Forest foes: goblin, archer, brute, mossking.
// Bodies are sculpted as signed-distance fields, meshed with surface nets and skinned to a small IK rig,
// so there are no joint seams; gear is merged per material into skinned meshes sharing the same skeleton.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rng, noise3 } from '../util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const A = (v) => (Array.isArray(v) ? v : [v.x, v.y, v.z]);
const C = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const vadd = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
const vnorm = (a) => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vmix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const fbm3 = (x, y, z) => noise3(x, y, z) * 0.6 + noise3(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.28 + noise3(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.12;

/* ------------------------------------------------------------------ bones */
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'clavR', 'upR', 'foR', 'haR', 'clavL', 'upL', 'foL', 'haL', 'thR', 'shR', 'ftR', 'thL', 'shL', 'ftL', 'skF', 'skB', 'str', 'arw'];
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const SIDE = { R: -1, L: 1 };

/* ------------------------------------------------------------------ SDF sculpting */
class Sdf {
  constructor(o = {}) { this.p = []; this.disp = o.disp || null; this.kw = o.kw || 30; this.kc = o.kc || 60; }
  _add(o, q) { o.k = q.k ?? 0.03; o.sub = !!q.sub; o.col = q.col || null; o.bone = q.bone ?? 0; o.w = q.w ?? 1; this.p.push(o); return this; }
  cap(a, b, ra, rb, q = {}) {
    a = A(a); b = A(b); const d = vsub(b, a), L2 = Math.max(1e-9, vdot(d, d));
    return this._add({ t: 0, a, d, L2, ra, rb, c: vmix(a, b, 0.5), R: Math.sqrt(L2) / 2 + Math.max(ra, rb) }, q);
  }
  ell(c, r, q = {}) {
    let m = null; if (q.rot) { const e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...q.rot)).elements; m = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]; }
    return this._add({ t: 1, c: A(c), r, m, R: Math.max(...r) }, q);
  }
  rock(c, r, seed, q = {}) { // irregular boulder: smooth intersection of random planes
    const R = rng(seed), pl = [], n = q.n || 13;
    for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + R() * 0.7, h = Math.sqrt(1 - y * y); const v = vnorm([Math.cos(a) * h + R() * 0.3 - 0.15, y + R() * 0.3 - 0.15, Math.sin(a) * h]); pl.push([v[0], v[1], v[2], 0.8 + R() * 0.2]); }
    let m = null; if (q.rot) { const e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...q.rot)).elements; m = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]; }
    return this._add({ t: 2, c: A(c), r, m, pl, mr: Math.min(...r), rnd: q.round ?? 0.16, R: Math.max(...r) * 1.25 }, q);
  }
  one(o, x, y, z) {
    if (o.t === 0) {
      const px = x - o.a[0], py = y - o.a[1], pz = z - o.a[2];
      let h = (px * o.d[0] + py * o.d[1] + pz * o.d[2]) / o.L2; h = h < 0 ? 0 : h > 1 ? 1 : h;
      return Math.hypot(px - o.d[0] * h, py - o.d[1] * h, pz - o.d[2] * h) - (o.ra + (o.rb - o.ra) * h);
    }
    let px = x - o.c[0], py = y - o.c[1], pz = z - o.c[2]; const m = o.m;
    if (m) { const a = m[0] * px + m[1] * py + m[2] * pz, b = m[3] * px + m[4] * py + m[5] * pz; pz = m[6] * px + m[7] * py + m[8] * pz; px = a; py = b; }
    const r = o.r; px /= r[0]; py /= r[1]; pz /= r[2];
    if (o.t === 1) { const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / r[0], py / r[1], pz / r[2]); return k1 < 1e-6 ? -o.R * 0.5 : k0 * (k0 - 1) / k1; }
    let d = -9; const k = o.rnd;
    for (const q of o.pl) { const e = px * q[0] + py * q[1] + pz * q[2] - q[3]; const h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.max(d, e) + h * h * k * 0.25; }
    return d * o.mr;
  }
  d(x, y, z) {
    let d = 1e3;
    for (const o of this.p) {
      const bd = Math.hypot(x - o.c[0], y - o.c[1], z - o.c[2]) - o.R;
      if (o.sub) { if (-bd < d - o.k) continue; const e = -this.one(o, x, y, z), h = Math.max(o.k - Math.abs(d - e), 0) / o.k; d = Math.max(d, e) + h * h * o.k * 0.25; } else {
        if (bd > d + o.k) continue; const e = this.one(o, x, y, z), h = Math.max(o.k - Math.abs(d - e), 0) / o.k; d = Math.min(d, e) - h * h * o.k * 0.25;
      }
    }
    if (this.disp && Math.abs(d) < 0.25) d += this.disp(x, y, z);
    return d;
  }
  grad(x, y, z, e) { return vnorm([this.d(x + e, y, z) - this.d(x - e, y, z), this.d(x, y + e, z) - this.d(x, y - e, z), this.d(x, y, z + e) - this.d(x, y, z - e)]); }
  weights(x, y, z) {
    const w = new Map(); let mn = 1e9; const ds = [];
    for (const o of this.p) { if (o.sub) { ds.push(0); continue; } const e = Math.max(0, this.one(o, x, y, z)); ds.push(e); mn = Math.min(mn, e); }
    this.p.forEach((o, i) => { if (!o.sub && o.w > 0) { const v = Math.exp(-(ds[i] - mn) * this.kw) * o.w; if (v > 0.01) w.set(o.bone, (w.get(o.bone) || 0) + v); } });
    const a = [...w].sort((p, q) => q[1] - p[1]).slice(0, 4), s = a.reduce((t, q) => t + q[1], 0);
    return a.map(([b, v]) => [b, v / s]);
  }
  color(x, y, z, def) {
    let r = 0, g = 0, b = 0, s = 0;
    for (const o of this.p) { let e = this.one(o, x, y, z); e = o.sub ? Math.abs(e) : Math.max(0, e); const w = Math.exp(-e * this.kc) * (o.sub ? (o.col ? 5 : 0) : 1), c = o.col || def; r += c[0] * w; g += c[1] * w; b += c[2] * w; s += w; }
    return s > 1e-9 ? [r / s, g / s, b / s] : def;
  }
  /** distance along a ray from inside to the surface */
  ray(o, dir, max = 3) { let t = 0; for (let i = 0; i < 60; i++) { const d = this.d(o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t); if (t > 0.01 && d > -0.0015) break; t += Math.max(0.004, -d * 0.7); if (t > max) break; } return vadd(o, dir, t); }
  bounds(m = 0.03) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const o of this.p) if (!o.sub) for (let i = 0; i < 3; i++) { let a = o.c[i] - o.R, b = o.c[i] + o.R; if (o.t === 0) { a = Math.min(o.a[i] - o.ra, o.a[i] + o.d[i] - o.rb); b = Math.max(o.a[i] + o.ra, o.a[i] + o.d[i] + o.rb); } else if (o.t === 1 && !o.m) { a = o.c[i] - o.r[i]; b = o.c[i] + o.r[i]; } lo[i] = Math.min(lo[i], a - m); hi[i] = Math.max(hi[i], b + m); } return [lo, hi]; }
  /** surface nets -> {pos,nor,idx} */
  mesh(cell, clip = null) {
    const [lo, hi] = this.bounds(cell * 2), n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 2), [nx, ny, nz] = n, BL = 4;
    const f = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
    const hd = cell * BL * 0.87 * 1.35 + cell;
    for (let k = 0; k < nz; k += BL) for (let j = 0; j < ny; j += BL) for (let i = 0; i < nx; i += BL) {
      const c = this.d(lo[0] + (i + 1.5) * cell, lo[1] + (j + 1.5) * cell, lo[2] + (k + 1.5) * cell), far = Math.abs(c) > hd;
      for (let kk = k; kk < Math.min(nz, k + BL); kk++) for (let jj = j; jj < Math.min(ny, j + BL); jj++) for (let ii = i; ii < Math.min(nx, i + BL); ii++) f[id(ii, jj, kk)] = far ? c : this.d(lo[0] + ii * cell, lo[1] + jj * cell, lo[2] + kk * cell);
    }
    const vi = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], corner = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let m = 0; for (let c = 0; c < 8; c++) { const v = f[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; corner[c] = v; if (v < 0) m |= 1 << c; }
      if (m === 0 || m === 255) continue;
      let x = 0, y = 0, z = 0, s = 0;
      for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) { if (a & bit) continue; const b = a | bit; if ((corner[a] < 0) === (corner[b] < 0)) continue; const t = corner[a] / (corner[a] - corner[b]); x += (a & 1) + (bit === 1 ? t : 0); y += ((a >> 1) & 1) + (bit === 2 ? t : 0); z += (a >> 2) + (bit === 4 ? t : 0); s++; }
      let p = [lo[0] + (i + x / s) * cell, lo[1] + (j + y / s) * cell, lo[2] + (k + z / s) * cell];
      for (let q = 0; q < 2; q++) { const d = this.d(...p), g = this.grad(...p, cell * 0.3); p = vadd(p, g, -clamp(d, -cell * 0.35, cell * 0.35)); }
      if (clip && !clip(p)) continue;
      vi[id(i, j, k)] = pos.length / 3; pos.push(...p);
    }
    const quad = (a, b, c, d, fl) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) { const t = b; b = d; d = t; }
      const D = (p, q) => (pos[p * 3] - pos[q * 3]) ** 2 + (pos[p * 3 + 1] - pos[q * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[q * 3 + 2]) ** 2;
      if (D(a, c) < D(b, d)) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d);
    };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = f[id(i, j, k)] < 0;
      if (s !== f[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !s);
      if (s !== f[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !s);
      if (s !== f[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !s);
    }
    const nor = []; for (let i = 0; i < pos.length; i += 3) nor.push(...this.grad(pos[i], pos[i + 1], pos[i + 2], cell * 0.45));
    return { pos, nor, idx };
  }
  ao(p, n, r) { let o = 0, s = 0; for (let i = 1; i <= 4; i++) { const h = r * i / 4, w = 1 / i; o += Math.max(0, h - this.d(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) / h * w; s += w; } return clamp(1 - o / s * 1.15, 0.12, 1); }
}

/* ------------------------------------------------------------------ geometry accumulator */
class Geo {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.mat = []; this.si = []; this.sw = []; this.idx = []; }
  get n() { return this.pos.length / 3; }
  /** m:{pos,nor?,idx}; o:{col:[..]|fn(p,n,i), rme:[rough,metal,glow]|fn, bone:int|fn(p,i)->[[b,w]..]} */
  add(m, o) {
    const b0 = this.n, n = m.pos.length / 3; let nor = m.nor;
    if (!nor) { nor = new Array(n * 3).fill(0); for (let i = 0; i < m.idx.length; i += 3) { const [a, b, c] = [m.idx[i] * 3, m.idx[i + 1] * 3, m.idx[i + 2] * 3], P = m.pos; const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], q = vcross(u, v); for (const k of [a, b, c]) { nor[k] += q[0]; nor[k + 1] += q[1]; nor[k + 2] += q[2]; } } for (let i = 0; i < n; i++) { const q = vnorm([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]]); nor[i * 3] = q[0]; nor[i * 3 + 1] = q[1]; nor[i * 3 + 2] = q[2]; } }
    for (let i = 0; i < n; i++) {
      const p = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], q = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]];
      const c = typeof o.col === 'function' ? o.col(p, q, i) : o.col, r = typeof o.rme === 'function' ? o.rme(p, q, i) : o.rme || [0.8, 0, 0], w = typeof o.bone === 'function' ? o.bone(p, i) : [[o.bone || 0, 1]];
      this.pos.push(...p); this.nor.push(...q); this.col.push(c[0], c[1], c[2]); this.mat.push(r[0], r[1], r[2]);
      for (let k = 0; k < 4; k++) { this.si.push(w[k] ? w[k][0] : 0); this.sw.push(w[k] ? w[k][1] : 0); }
    }
    for (const i of m.idx) this.idx.push(i + b0);
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('color', f(this.col, 3)); g.setAttribute('aMat', f(this.mat, 3));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4)); g.setIndex(this.idx); return g;
  }
}

/* shape helpers -> {pos, idx} */
const frame = (t) => { const u = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const a = vnorm(vcross(u, t)); return [a, vcross(t, a)]; };
/** smooth tube along points with radii; caps closed. flat = [sx, sy] section scaling, rough = bumpiness */
function tube(pts, radii, seg = 7, o = {}) {
  const pos = [], idx = [], n = pts.length; let [a, b] = frame(vnorm(vsub(pts[1], pts[0])));
  if (o.up) { const t = vnorm(vsub(pts[1], pts[0])); a = vnorm(vcross(o.up, t)); b = vcross(t, a); }
  for (let i = 0; i < n; i++) {
    const t = vnorm(vsub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])); a = vnorm(vadd(a, t, -vdot(a, t))); b = vcross(t, a);
    const r = typeof radii === 'function' ? radii(i / (n - 1)) : Array.isArray(radii) ? radii[i] : radii;
    for (let j = 0; j < seg; j++) { const g = j / seg * Math.PI * 2 + (o.twist || 0) * i; let q = r; if (o.rough) q *= 1 + o.rough * noise3(pts[i][0] * 9 + Math.cos(g) * 1.5, pts[i][1] * 9 + Math.sin(g) * 1.5, pts[i][2] * 9); pos.push(...vadd(vadd(pts[i], a, Math.cos(g) * q * (o.flat ? o.flat[0] : 1)), b, Math.sin(g) * q * (o.flat ? o.flat[1] : 1))); }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const p = i * seg + j, q = i * seg + (j + 1) % seg; idx.push(p, q, p + seg, q, q + seg, p + seg); }
  if (o.open) return { pos, idx };
  const c0 = pos.length / 3; pos.push(...pts[0], ...pts[n - 1]); for (let j = 0; j < seg; j++) { idx.push(c0, (j + 1) % seg, j); idx.push(c0 + 1, (n - 1) * seg + j, (n - 1) * seg + (j + 1) % seg); }
  return { pos, idx };
}
const curve = (pts, n, closed = false) => new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), closed).getPoints(n).map(A);
/** curved spike (tooth, claw, thorn, hair tuft) */
const spike = (a, b, r, bend = [0, 0, 0], seg = 5, n = 3) => tube(Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return vadd(vmix(a, b, t), bend, 4 * t * (1 - t)); }), (t) => r * (1 - t) ** 0.75 + 0.0004, Math.min(seg, 6), { open: true });
/** two-sided tapering blade (grass, moss, leaves): width follows prof(t) */
function blade(a, b, side, w, bend = [0, 0, 0], n = 2, prof = (t) => 1 - t) {
  const pos = [], idx = []; for (const f of [0, 1]) for (let i = 0; i <= n; i++) { const t = i / n, c = vadd(vmix(a, b, t), bend, 4 * t * (1 - t)), q = w * prof(t) / 2 + 0.001; pos.push(...vadd(c, side, q), ...vadd(c, side, -q)); }
  for (const f of [0, 1]) for (let i = 0; i < n; i++) { const k = (f * (n + 1) + i) * 2; if (f) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); else idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } return { pos, idx };
}
/** solid sheet from a parametric surface, with thickness and closed rim */
function sheet(fn, nu, nv, th) {
  const g = [], pos = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) g.push(fn(i / nu, j / nv));
  const at = (i, j) => g[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)], W = nu + 1, N = W * (nv + 1);
  const ns = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) ns.push(vnorm(vcross(vsub(at(i + 1, j), at(i - 1, j)), vsub(at(i, j + 1), at(i, j - 1)))));
  for (const s of [1, 0]) g.forEach((p, i) => pos.push(...vadd(p, ns[i], s ? th / 2 : -th / 2)));
  const q = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i; q(a, a + 1, a + W + 1, a + W); q(N + a, N + a + W, N + a + W + 1, N + a + 1); }
  const rim = (list) => { for (let i = 0; i < list.length - 1; i++) { const a = list[i], b = list[i + 1], k = pos.length / 3; for (const v of [a, b, b + N, a + N]) pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); q(k, k + 3, k + 2, k + 1); } };
  const r = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i)); rim(r(nu, (i) => i)); rim(r(nv, (j) => j * W + nu)); rim(r(nu, (i) => nv * W + nu - i)); rim(r(nv, (j) => (nv - j) * W));
  return { pos, idx };
}
function fromThree(g, m) { g = g.index ? g : g.clone(); if (m) g.applyMatrix4(m); const p = Array.from(g.attributes.position.array), n = Array.from(g.attributes.normal.array), idx = g.index ? Array.from(g.index.array) : Array.from({ length: p.length / 3 }, (_, i) => i); return { pos: p, nor: n, idx }; }
const ball = (c, r, w = 10, h = 8) => { const g = new THREE.SphereGeometry(1, w, h); g.scale(...(Array.isArray(r) ? r : [r, r, r])); g.translate(...c); return fromThree(g); };
/** basis matrix: columns x,y,z + origin */
const basis = (x, y, z, o) => new THREE.Matrix4().makeBasis(V(...x), V(...y), V(...z)).setPosition(...o);
/** strap hugging an SDF: ring in the plane through c spanned by u,v */
function strap(sdf, c, u, v, width, th, n = 20, off = 0.004) {
  n = Math.round(n * 0.75) & ~1;
  u = vnorm(u); v = vnorm(v); const ax = vnorm(vcross(u, v)), ring = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = vnorm(vadd(u.map((q) => q * Math.cos(a)), v, Math.sin(a))); ring.push(sdf.ray(c, d)); }
  const pos = [], idx = [], S = 4, sec = [[-1, -0.3], [-0.72, 1.1], [0.72, 1.1], [1, -0.3]];
  ring.forEach((p) => { const d = vnorm(vsub(p, c)); for (const [w, h] of sec) pos.push(...vadd(vadd(p, ax, w * width / 2), d, off + h * th)); });
  for (let i = 0; i < n; i++) for (let j = 0; j < S; j++) { const a = i * S + j, b = i * S + (j + 1) % S, k = (i + 1) % n; const e = k * S + j, f = k * S + (j + 1) % S; idx.push(a, b, e, b, f, e); }
  // orientation check
  const g = { pos, idx }, m = [pos[1 * 3], pos[4], pos[5]], a = [pos[3], pos[4], pos[5]], b = [pos[6], pos[7], pos[8]], e = [pos[(S + 1) * 3], pos[(S + 1) * 3 + 1], pos[(S + 1) * 3 + 2]];
  if (vdot(vcross(vsub(b, a), vsub(e, a)), vsub(m, c)) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
  g.ring = ring; return g;
}

/* ------------------------------------------------------------------ material */
let fbTex = null;
function fallback() {
  if (fbTex) return fbTex; const N = 128, a = new Uint8Array(N * N * 4), b = new Uint8Array(N * N * 4), h = new Float32Array(N * N);
  const per = (x, y, f) => { const u = x / N * Math.PI * 2, v = y / N * Math.PI * 2; return noise3(Math.cos(u) * f + 3, Math.sin(u) * f + Math.cos(v) * f, Math.sin(v) * f); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = per(x, y, 2) * 0.5 + per(x, y, 6) * 0.35 + per(x, y, 14) * 0.25;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, H = h[y * N + x], dx = H - h[y * N + (x + 1) % N], dy = H - h[((y + 1) % N) * N + x], v = clamp(150 + H * 70, 0, 255); a.set([v, v, v, 255], i); b.set([clamp(128 + dx * 200, 0, 255), clamp(128 + dy * 200, 0, 255), 235, 255], i); }
  const mk = (d) => { const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
  fbTex = { map: mk(a), normalMap: mk(b) }; fbTex.map.colorSpace = THREE.SRGBColorSpace; return fbTex;
}
function getTex(G, name) { try { const t = G && G.tex && G.tex.get && G.tex.get(name); if (t && t.map && t.normalMap) return t; } catch (e) { /* textures not ready */ } return fallback(); }
// group -> [texture, tiles per metre (for a 1.5 m creature), albedo detail, normal strength]
const GROUPS = { skin: ['skin', 3, 0.75, 0.55], leather: ['leather', 3.5, 0.9, 0.9], cloth: ['cloth', 5, 0.8, 0.8], metal: ['darkmetal', 2.5, 0.8, 0.7], wood: ['bark', 2.2, 1, 1], bone: ['bone', 5, 0.5, 0.4], fur: ['fur', 2, 0.9, 0.9], rock: ['mossrock', 0.42, 0.85, 1.1], leaf: ['cloth', 3, 0.5, 0.4] };
const NOISE = `
float fH(vec3 p){ p=fract(p*.3183099+vec3(.1,.17,.13)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float fN(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(fH(i),fH(i+vec3(1,0,0)),f.x),mix(fH(i+vec3(0,1,0)),fH(i+vec3(1,1,0)),f.x),f.y),mix(mix(fH(i+vec3(0,0,1)),fH(i+vec3(1,0,1)),f.x),mix(fH(i+vec3(0,1,1)),fH(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
function makeMaterial(G, group, S, U) {
  const [tn, tiles, alb, ns] = GROUPS[group], t = getTex(G, tn), rock = group === 'rock';
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  const u = { uMap: { value: t.map }, uNor: { value: t.normalMap }, uTile: { value: new THREE.Vector4(tiles * (rock ? 1 : S.tile || 1), alb, ns, S.noise || 8) }, uFlash: U.flash, uDis: U.dis, uGlow: U.glow, uEdge: { value: S.edge }, uRim: { value: group === 'skin' ? 0.1 : rock ? 0.03 : 0.04 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 aMat; varying vec3 vMt; varying vec3 vBP; varying vec3 vBN; varying mat3 vBM;`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
vMt=aMat; vBP=position; vBN=normal;
#ifdef USE_SKINNING
vBM=normalMatrix*mat3(skinMatrix);
#else
vBM=normalMatrix;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vMt; varying vec3 vBP; varying vec3 vBN; varying mat3 vBM;
uniform sampler2D uMap; uniform sampler2D uNor; uniform vec4 uTile; uniform float uFlash; uniform float uDis; uniform float uGlow; uniform vec3 uEdge; uniform float uRim;${NOISE}`)
      .replace('#include <map_fragment>', `
float disE=0.;
if(uDis>0.){ float dn=fN(vBP*uTile.w)*.65+fN(vBP*uTile.w*2.7)*.35; float th=uDis*1.02; if(dn*.86+.07<th) discard; disE=(1.-smoothstep(0.,.09,dn*.86+.07-th))*smoothstep(0.,.08,uDis); }
vec3 tw=pow(abs(normalize(vBN)),vec3(4.)); tw/=tw.x+tw.y+tw.z; vec3 tp=vBP*uTile.x;
vec3 ta=texture2D(uMap,tp.zy).rgb*tw.x+texture2D(uMap,tp.xz).rgb*tw.y+texture2D(uMap,tp.xy).rgb*tw.z;
float tl=dot(ta,vec3(.3,.6,.1))/max(.02,dot(texture2D(uMap,tp.xy,14.).rgb,vec3(.3,.6,.1)));
diffuseColor.rgb*=mix(1.,clamp(tl,.25,2.2),uTile.y*(1.-min(1.,vMt.z)));
float crk=0.;${rock ? `
{ vec3 q=vBP*1.15+vec3(3.1,0.,7.7); q+=(vec3(fN(q*2.6),fN(q*2.6+9.),fN(q*2.6+21.))-.5)*.7; float a=abs(fN(q)-.5)*2.; float b=abs(fN(q*2.3+4.)-.5)*2.;
float msk=smoothstep(.42,.6,fN(vBP*.55+11.)); float px=max(1e-5,(length(dFdx(vBP))+length(dFdy(vBP)))*.75); float da=a/max(.8,fwidth(a)/px), db=b/max(1.6,fwidth(b)/px); crk=smoothstep(.02,.004,da)*msk; float drk=max(smoothstep(.06,.012,da),smoothstep(.03,.0,db)*.8); diffuseColor.rgb*=1.-.72*drk*(1.-min(1.,vMt.z)); }` : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vMt.x*mix(1.,1.25-.25*tl,.7),.06,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=max(0.,vMt.y);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
float cav=1.+min(0.,vMt.y); material.specularColor*=cav; material.specularF90*=cav;`)
      .replace('#include <normal_fragment_maps>', `{
vec2 nx=texture2D(uNor,tp.zy).xy*2.-1., ny=texture2D(uNor,tp.xz).xy*2.-1., nz=texture2D(uNor,tp.xy).xy*2.-1.;
vec3 pb=vec3(0.,nx.y,nx.x)*tw.x+vec3(ny.x,0.,ny.y)*tw.y+vec3(nz.xy,0.)*tw.z;
normal=normalize(vBM*(normalize(vBN)+pb*uTile.z)); }`)
      .replace('#include <emissivemap_fragment>', `
totalEmissiveRadiance+=vColor.rgb*vMt.z*uGlow;
totalEmissiveRadiance+=uEdge*crk*.55*uGlow*(.55+.6*fN(vBP*3.));
{ float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.); totalEmissiveRadiance+=(diffuseColor.rgb*.6+.02)*fr*uRim; totalEmissiveRadiance+=vec3(1.,.82,.62)*uFlash*(.2+fr*.7); }
totalEmissiveRadiance+=uEdge*disE*2.2;`);
  };
  m.customProgramCacheKey = () => 'forestfoe' + (rock ? 'R' : ''); return m;
}

/* ------------------------------------------------------------------ pose channels */
// hp hips offset(leg units) hr hips rot, sr spine, cr chest, nr neck, hd head rot, jaw, arms {h hand(arm units, x outward) p pole w weaponDir}, feet [x out,y,z(leg units),pitch,yaw out]
const CH = { hp: [0, 3], hr: [3, 3], sr: [6, 3], cr: [9, 3], nr: [12, 3], hd: [15, 3], jaw: [18, 1], Rh: [19, 3], Rp: [22, 3], Rw: [25, 3], Lh: [28, 3], Lp: [31, 3], Lw: [34, 3], fR: [37, 5], fL: [42, 5], two: [47, 1], draw: [48, 1], arrow: [49, 1], nock: [50, 1], glow: [51, 1], lie: [52, 1] };
const NC = 53, LEG = new Uint8Array(NC); for (let i = 37; i < 47; i++) LEG[i] = 1;
const DEF = { hp: [0, 0, 0], hr: [0, 0, 0], sr: [0, 0, 0], cr: [0, 0, 0], nr: [0, 0, 0], hd: [0, 0, 0], jaw: 0, Rh: [0.3, -0.85, 0.2], Rp: [0.6, -0.2, -0.8], Rw: [0, 0.2, 1], Lh: [0.3, -0.85, 0.2], Lp: [0.6, -0.2, -0.8], Lw: [0, 0.2, 1], fR: [0, 0, 0, 0, 0], fL: [0, 0, 0, 0, 0], two: 0, draw: 0, arrow: 0, nock: 0, glow: 1, lie: 0 };
function pack(o, base) { const a = base ? base.slice() : new Float32Array(NC); if (!base) o = { ...DEF, ...o }; for (const k in o) { const c = CH[k]; if (!c) continue; const v = o[k]; if (c[1] === 1) a[c[0]] = v; else for (let i = 0; i < c[1]; i++) a[c[0] + i] = v[i] ?? 0; } return a; }
/** keys -> monotone cubic track */
function clip(base, keys, o = {}) {
  const K = keys.map((k) => ({ t: k.t, v: pack(k, base) })), n = K.length, m = K.map(() => new Float32Array(NC));
  for (let c = 0; c < NC; c++) for (let i = 1; i < n - 1; i++) { const h0 = K[i].t - K[i - 1].t, h1 = K[i + 1].t - K[i].t, d0 = (K[i].v[c] - K[i - 1].v[c]) / h0, d1 = (K[i + 1].v[c] - K[i].v[c]) / h1; m[i][c] = d0 * d1 <= 0 ? 0 : (h0 + h1) * 3 / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1); }
  return { K, m, hold: !!o.hold, full: !!o.full };
}
function sample(cl, t, out) {
  const K = cl.K; let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++;
  const h = K[i + 1].t - K[i].t, u = clamp((t - K[i].t) / h), u2 = u * u, u3 = u2 * u, a = K[i].v, b = K[i + 1].v, ma = cl.m[i], mb = cl.m[i + 1];
  for (let c = 0; c < NC; c++) out[c] = a[c] * (2 * u3 - 3 * u2 + 1) + ma[c] * h * (u3 - 2 * u2 + u) + b[c] * (3 * u2 - 2 * u3) + mb[c] * h * (u3 - u2);
}

/* ------------------------------------------------------------------ rig */
const X = V(1, 0, 0), Q = () => new THREE.Quaternion();
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _a = V(), _b = V(), _c = V();
function frameQ(d1, p1, d2, p2, out) { // rotation taking frame (d1,p1) to (d2,p2)
  _a.copy(p1).addScaledVector(d1, -p1.dot(d1)).normalize(); _b.crossVectors(d1, _a); _m1.makeBasis(d1, _a, _b);
  _a.copy(p2).addScaledVector(d2, -p2.dot(d2)); if (_a.lengthSq() < 1e-8) _a.set(d2.y, d2.z, d2.x).addScaledVector(d2, -(d2.y * d2.x + d2.z * d2.y + d2.x * d2.z)); _a.normalize(); _b.crossVectors(d2, _a); _m2.makeBasis(d2, _a, _b);
  return out.setFromRotationMatrix(_m2.multiply(_m1.transpose()));
}
const _e = new THREE.Euler(), eq = (P, o, q) => q.setFromEuler(_e.set(P[o], P[o + 1], P[o + 2], 'YXZ'));

function skeletonOf(S) { // derive joint positions
  const J = S.J = { hips: S.hips, spine: S.spine, chest: S.chest, neck: S.neck, head: S.head, jaw: S.jaw || S.head };
  for (const k of ['R', 'L']) {
    const s = SIDE[k], sh = [s * S.sh[0], S.sh[1], S.sh[2]], a = S.armA;
    const ud = vnorm([s * Math.sin(a), -Math.cos(a), -0.16]), fd = vnorm([s * Math.sin(a * 0.75), -Math.cos(a * 0.75), 0.22]);
    J['up' + k] = sh; J['clav' + k] = sh; J['fo' + k] = vadd(sh, ud, S.ua); J['ha' + k] = vadd(J['fo' + k], fd, S.fa);
    J['th' + k] = [s * S.th[0], S.th[1], S.th[2]]; J['sh' + k] = [s * S.kn[0], S.kn[1], S.kn[2]]; J['ft' + k] = [s * S.an[0], S.an[1], S.an[2]];
    const G0 = vnorm(vadd([0, 0, 1], fd, -fd[2])); S['hf' + k] = { o: J['ha' + k], F: fd, G: G0, N: vnorm(vadd(vadd([-s, 0, 0], fd, s * fd[0]), G0, s * G0[0])) };
  }
  J.skF = J.skB = S.hips; J.str = J.arw = [0, 0, 0]; S.arm = S.ua + S.fa; S.tl = vlen(vsub(J.shR, J.thR)); S.sl = vlen(vsub(J.ftR, J.shR)); S.leg = S.tl + S.sl;
  return S;
}

class Foe {
  constructor(G, D) {
    this.D = D; const S = this.S = D.S; this.height = S.height; this.radius = S.radius;
    this.object = new THREE.Object3D(); this.object.name = S.name;
    this.U = { flash: { value: 0 }, dis: { value: 0 }, glow: { value: 1 } };
    this.bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.set(...S.J[n]); this.object.add(b); return b; });
    this.skeleton = new THREE.Skeleton(this.bones, D.inv.map((m) => m.clone())); this.meshes = []; this.mats = [];
    for (const g in D.geo) { const m = makeMaterial(G, g, S, this.U), me = new THREE.SkinnedMesh(D.geo[g], m); me.bind(this.skeleton, new THREE.Matrix4()); me.castShadow = me.receiveShadow = true; me.boundingSphere = new THREE.Sphere(V(0, S.height * 0.5, 0), S.height * 1.15); me.boundingBox = new THREE.Box3(V(-S.height, -1, -S.height), V(S.height, S.height * 1.7, S.height)); me.frustumCulled = true; this.object.add(me); this.meshes.push(me); this.mats.push(m); }
    this.muzzle = new THREE.Object3D(); this.bones[S.muzzle[0]].add(this.muzzle); this.muzzle.position.set(...vsub(S.muzzle[1], S.J[BONES[S.muzzle[0]]]));
    this.speed = 0; this.tSpeed = 0; this.phase = D.count++ * 0.37 % 1; this.time = this.phase * 7; this.act = null; this.fade = 0; this.w = 0;
    this.P = D.base.slice(); this.T = new Float32Array(NC); this.from = D.base.slice(); this.last = D.base.slice(); this.fT = 1; this.sk = [0, 0, 0, 0]; this.px = 0; this.pz = 0;
    this.q = {}; this.p = {}; for (const n of BONES) { this.q[n] = this.bones[B[n]].quaternion; this.p[n] = this.bones[B[n]].position; }
    this.t = { v: V(), d: V(), pole: V(), e: V(), h: V(), q: Q(), q2: Q(), q3: Q(), ud: V(), fd: V(), w: V(), wr: V(), gR: V(), wdR: V(), gL: V(), sd: V(), z: V(0, 0, 1) };
    this.pose(this.P, 0);
  }
  play(action, duration = 1) {
    const cl = this.D.clips[action] || this.D.clips.attack1; this.act = { cl, t: 0, dur: Math.max(0.05, duration), name: action };
    this.from.set(this.last); this.fT = action === 'spawn' ? 1 : 0; this.fD = Math.min(0.14, duration * 0.2);
  }
  setLocomotion(s) { this.tSpeed = Math.max(0, s || 0); }
  hitFlash() { this.U.flash.value = 1; }
  setDissolve(k) { this.U.dis.value = clamp(k); const c = k <= 0; if (c !== this.cs) { this.cs = c; for (const m of this.meshes) m.castShadow = c; } this.object.visible = k < 1; }
  dispose() { this.object.removeFromParent(); this.skeleton.dispose(); for (const m of this.mats) m.dispose(); }
  update(dt) {
    dt = Math.min(dt, 0.1); this.time += dt; this.speed = lerp(this.speed, this.tSpeed, 1 - Math.exp(-9 * dt)); if (this.speed < 0.01) this.speed = 0;
    this.U.flash.value = Math.max(0, this.U.flash.value - dt * 7); if (this.U.flash.value > 0 && this.U.flash.value < 0.02) this.U.flash.value = 0;
    const P = this.P; this.loco(P, dt); const a = this.act;
    if (a) {
      a.t += dt / a.dur; const t = Math.min(1, a.t); sample(a.cl, t, this.T);
      const w = a.cl.hold ? 1 : 1 - smoothstep(0.86, 1, t), move = a.cl.full ? 0 : smoothstep(0.3, 1.2, this.speed);
      for (let c = 0; c < NC; c++) P[c] = lerp(P[c], this.T[c], LEG[c] ? w * (1 - move) : w);
      if (t >= 1 && !a.cl.hold) this.act = null;
    }
    if (this.fT < 1) { this.fT = Math.min(1, this.fT + dt / this.fD); const k = smoothstep(0, 1, this.fT); for (let c = 0; c < NC; c++) P[c] = lerp(this.from[c], P[c], k); }
    this.last.set(P); this.U.glow.value = P[CH.glow[0]] * (this.S.pulse ? 0.9 + 0.14 * Math.sin(this.time * 2.1) : 1); this.pose(P, dt);
  }
  loco(P, dt) {
    const S = this.S, b = this.D.base, L = S.leg, v = this.speed / L, w = smoothstep(0.05, 0.9, v), r = smoothstep(3.2, 6.5, v), T = this.time, br = Math.sin(T * S.breath), hv = S.heavy;
    P.set(b); const cyc = 1.5 + 0.3 * v; this.phase = (this.phase + this.speed / (cyc * L) * dt) % 1; const ph = this.phase, st = Math.min(lerp(0.62, 0.38, r), 1.2 / cyc), len = cyc * st * Math.min(1, v / 0.8 + 0.2);
    const i0 = 1 - w, sl = Math.sin(T * 0.61 + this.D.S.seed), sn = Math.sin(ph * Math.PI * 2), cs = Math.cos(ph * Math.PI * 2), s2 = Math.cos(ph * Math.PI * 4);
    // breathing & weight shift
    P[CH.hp[0] + 1] += br * 0.008 * i0; P[CH.hp[0]] += sl * 0.03 * i0; P[CH.cr[0]] += br * 0.028; P[CH.sr[0]] -= br * 0.012; P[CH.cr[0] + 1] += sl * 0.05 * i0; P[CH.nr[0]] -= br * 0.02; P[CH.hd[0] + 1] += (Math.sin(T * 0.43) * 0.22 + Math.sin(T * 1.13) * 0.08) * i0; P[CH.hd[0] + 2] += Math.sin(T * 0.37 + 1) * 0.07 * i0; P[CH.jaw[0]] += 0.05 + br * 0.04 + r * 0.12;
    for (const k of ['Rh', 'Lh']) { P[CH[k][0] + 1] += br * 0.012; P[CH[k][0] + 2] += Math.sin(T * S.breath - 0.8) * 0.012; }
    if (w <= 0) return;
    for (const [k, off] of [['fR', 0], ['fL', 0.5]]) {
      const f = (ph + off) % 1, o = CH[k][0]; let z, y = 0, pt = 0;
      if (f < st) { const u = f / st; z = len * (0.5 - u); pt = lerp(-0.28, 0, smoothstep(0, 0.18, u)) + smoothstep(0.65, 1, u) * 0.55; y = smoothstep(0.65, 1, u) * 0.07; } else {
        const u = (f - st) / (1 - st), e = u * u * (3 - 2 * u); z = len * (e - 0.5); y = Math.sin(Math.PI * Math.pow(u, lerp(0.85, 0.7, r))) * lerp(0.15, 0.42, r) * S.lift + (1 - u) * 0.07; pt = lerp(0.6 + r * 0.6, -0.28, smoothstep(0, 0.85, u));
      }
      P[o] = lerp(P[o], b[o] * 0.45, w); P[o + 1] = lerp(P[o + 1], y, w); P[o + 2] = lerp(P[o + 2], z - r * 0.08, w); P[o + 3] = lerp(P[o + 3], pt, w); P[o + 4] = lerp(P[o + 4], 0.05, w);
    }
    // R foot planted around phase st/2 -> weight on right (-x)
    const pl = Math.cos((ph - st / 2) * Math.PI * 2);
    P[CH.hp[0]] -= pl * 0.05 * w * hv; P[CH.hp[0] + 1] += w * (-0.05 - r * 0.05 - Math.cos((ph - st / 2) * Math.PI * 4) * lerp(-0.018, 0.045, r)); P[CH.hp[0] + 2] += r * 0.03;
    P[CH.hr[0] + 1] += w * cs * 0.16; P[CH.hr[0] + 2] += w * pl * 0.06 * hv; P[CH.hr[0]] += r * 0.14 + w * 0.03; P[CH.sr[0]] += r * 0.12; P[CH.cr[0] + 1] -= w * cs * lerp(0.2, 0.34, r); P[CH.cr[0] + 2] -= w * pl * 0.07 * hv; P[CH.sr[0] + 2] -= w * pl * 0.03;
    P[CH.nr[0]] -= r * 0.13; P[CH.hd[0]] -= r * 0.12 + s2 * 0.02 * w; P[CH.hd[0] + 1] += w * cs * 0.08;
    const sw = lerp(0.2, 0.5, r) * w; // cs=+1 : right foot forward -> right arm back
    const Rk = S.carryR ?? 1, Lk = S.carryL ?? 1;
    P[CH.Rh[0] + 2] -= cs * sw * Rk; P[CH.Lh[0] + 2] += cs * sw * Lk; P[CH.Rh[0] + 1] += (Math.abs(cs) * 0.1 + r * 0.16) * w * Rk; P[CH.Lh[0] + 1] += (Math.abs(cs) * 0.1 + r * 0.16) * w * Lk;
  }
  pose(P, dt) {
    const S = this.S, J = S.J, q = this.q, p = this.p, t = this.t, c = CH, L = S.leg;
    p.hips.set(J.hips[0] + P[0] * L, J.hips[1] + P[1] * L, J.hips[2] + P[2] * L); eq(P, 3, q.hips);
    const chain = (n, par, o) => { eq(P, o, q[n]); q[n].premultiply(q[par]); t.v.set(J[n][0] - J[par][0], J[n][1] - J[par][1], J[n][2] - J[par][2]).applyQuaternion(q[par]); p[n].copy(p[par]).add(t.v); };
    chain('spine', 'hips', c.sr[0]); chain('chest', 'spine', c.cr[0]); chain('neck', 'chest', c.nr[0]); chain('head', 'neck', c.hd[0]);
    q.jaw.setFromAxisAngle(X, Math.max(0, P[c.jaw[0]])).premultiply(q.head); p.jaw.copy(p.head).add(t.v.set(J.jaw[0] - J.head[0], J.jaw[1] - J.head[1], J.jaw[2] - J.head[2]).applyQuaternion(q.head));
    this.arm('R', P, 0); this.arm('L', P, P[c.two[0]]);
    for (const k of ['R', 'L']) {
      const s = SIDE[k], o = c['f' + k][0], th = p['th' + k], g = S.lg[k]; t.v.set(J['th' + k][0] - J.hips[0], J['th' + k][1] - J.hips[1], J['th' + k][2] - J.hips[2]).applyQuaternion(q.hips); th.copy(p.hips).add(t.v);
      const an = J['ft' + k], yaw = s * P[o + 4]; t.h.set(an[0] + s * P[o] * L, an[1] + P[o + 1] * L, an[2] + P[o + 2] * L);
      t.q2.setFromEuler(_e.set(P[o + 3], yaw, 0, 'YXZ')); t.h.y += Math.abs(Math.sin(P[o + 3])) * (P[o + 3] > 0 ? S.toe : S.heel) * (1 - P[c.lie[0]]);
      t.pole.set(s * 0.22 + Math.sin(yaw), 0.0, 1).normalize(); // knees track toes; when lying, bend along hips-forward
      t.w.set(s * 0.25, 0.1, 1).applyQuaternion(q.hips); t.pole.lerp(t.w, 0.5 + 0.5 * P[c.lie[0]]);
      this.ik(th, t.h, S.tl, S.sl, t.pole); frameQ(g.ud, g.p, t.ud, t.pole, q['th' + k]); frameQ(g.fd, g.p, t.fd, t.pole, q['sh' + k]);
      p['sh' + k].copy(t.e); p['ft' + k].copy(t.wr); q['ft' + k].copy(t.q2);
      if (P[c.lie[0]] > 0) q['ft' + k].slerp(q['sh' + k], P[c.lie[0]]);
      g.pitch = Math.atan2(t.e.z - th.z, Math.max(0.05, th.y - t.e.y));
    }
    // cloth flaps follow thighs + lag
    if (S.skirt) {
      const vx = dt > 0 ? (this.speed * 0.09) : 0, pf = Math.max(S.lg.R.pitch, S.lg.L.pitch, -0.1), pb = Math.min(S.lg.R.pitch, S.lg.L.pitch, 0.1), k = 1 - Math.exp(-14 * dt); const lie = P[c.lie[0]];
      this.sk[0] += (clamp(pf * 0.75, -0.1, 1.2) - this.sk[0]) * (dt > 0 ? k : 1); this.sk[1] += (clamp(pb * 0.6, -1, 0.1) - vx - this.sk[1]) * (dt > 0 ? k * 0.7 : 1);
      const wob = Math.sin(this.time * 2.3) * 0.03; p.skF.copy(p.hips); p.skB.copy(p.hips); t.q.setFromEuler(_e.set(0, P[4], 0));
      q.skF.setFromAxisAngle(X, -this.sk[0] + wob).premultiply(t.q); q.skB.setFromAxisAngle(X, -this.sk[1] + wob).premultiply(t.q); if (lie > 0) { q.skF.slerp(q.hips, lie); q.skB.slerp(q.hips, lie); }
    }
    if (S.bow) {
      const F = S.hfL, dr = P[c.draw[0]], ar = P[c.arrow[0]], nk = P[c.nock[0]]; // rest string point & grip in L hand space
      t.gL.copy(S.bowGrip).applyQuaternion(q.haL).add(p.haL); t.e.copy(S.strRest).applyQuaternion(q.haL).add(p.haL); p.str.copy(t.e).lerp(t.gR, dr); q.str.copy(q.haL);
      t.d.copy(t.gL).addScaledVector(t.sd.set(...F.G).applyQuaternion(q.haL), 0.035 * S.bowS).sub(p.str).normalize(); t.w.copy(t.wdR).lerp(t.d, nk).normalize(); q.arw.setFromUnitVectors(t.z, t.w); p.arw.copy(t.gR).lerp(p.str, nk); this.bones[B.arw].scale.setScalar(Math.max(0.001, ar)); 
    }
  }
  ik(root, target, l1, l2, pole) { // -> t.ud, t.fd, t.e (mid), t.wr (end); pole is orthogonalised
    const t = this.t; t.d.subVectors(target, root); const D = clamp(t.d.length(), Math.abs(l1 - l2) + 0.02 * l1, (l1 + l2) * 0.998); t.d.normalize(); pole.addScaledVector(t.d, -pole.dot(t.d)); if (pole.lengthSq() < 1e-6) pole.set(0.01, -1, 0.02).addScaledVector(t.d, t.d.y); pole.normalize();
    const ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca);
    t.ud.copy(t.d).multiplyScalar(ca).addScaledVector(pole, sa); t.e.copy(root).addScaledVector(t.ud, l1); t.wr.copy(root).addScaledVector(t.d, D); t.fd.subVectors(t.wr, t.e).normalize(); return t;
  }
  arm(k, P, two) {
    const S = this.S, J = S.J, s = SIDE[k], q = this.q, p = this.p, t = this.t, o = CH[k + 'h'][0], A0 = S.arm, F = S['hf' + k], g = S.ag[k], up = p['up' + k];
    const hx = P[o], hy = P[o + 1], hz = P[o + 2]; // shoulder girdle follows the hand a little
    t.v.set(J['up' + k][0] - J.chest[0] + s * A0 * (0.03 * hx), J['up' + k][1] - J.chest[1] + A0 * 0.1 * Math.max(0, hy + 0.35), J['up' + k][2] - J.chest[2] + A0 * 0.09 * hz).applyQuaternion(q.chest); up.copy(p.chest).add(t.v); p['clav' + k].copy(up);
    t.h.set(s * hx, hy, hz).multiplyScalar(A0).applyQuaternion(q.chest).add(up);
    t.w.set(s * P[o + 6], P[o + 7], P[o + 8]).applyQuaternion(q.chest).normalize();
    if (two > 0.001) { t.sd.copy(t.wdR); t.v.copy(t.gR).addScaledVector(t.wdR, S.grip2 || -0.3).sub(up); const l = t.v.length(); t.v.addScaledVector(t.v, -(S.hs * 0.8) / l).add(up); t.h.lerp(t.v, two); t.w.lerp(t.sd, two).normalize(); }
    t.pole.set(s * P[o + 3], P[o + 4], P[o + 5]).applyQuaternion(q.chest);
    this.ik(up, t.h, S.ua, S.fa, t.pole); frameQ(g.ud, g.p, t.ud, t.pole, q['up' + k]); frameQ(g.fd, g.p, t.fd, t.pole, q['fo' + k]); p['fo' + k].copy(t.e); p['ha' + k].copy(t.wr);
    // hand: grip axis along w, knuckles along the forearm
    const dt = t.w.dot(t.fd); if (Math.abs(dt) > 0.72) { t.w.addScaledVector(t.fd, -(dt - Math.sign(dt) * 0.72)).normalize(); }
    t.sd.copy(t.fd).addScaledVector(t.w, -t.fd.dot(t.w)).normalize(); frameQ(F.Gv, F.Fv, t.w, t.sd, q['ha' + k]);
    // share the roll with the forearm
    t.q.copy(q['fo' + k]).invert().premultiply(q['ha' + k]); t.v.set(t.q.x, t.q.y, t.q.z); const pr = t.v.dot(t.fd); t.q2.set(t.fd.x * pr, t.fd.y * pr, t.fd.z * pr, t.q.w).normalize(); if (t.q2.w < 0) t.q2.set(-t.q2.x, -t.q2.y, -t.q2.z, -t.q2.w); t.q3.identity().slerp(t.q2, 0.55); q['fo' + k].premultiply(t.q3);
    q['clav' + k].copy(q.chest).slerp(q['up' + k], 0.45);
    if (k === 'R') { t.gR.copy(S.gripR).applyQuaternion(q.haR).add(p.haR); t.wdR.set(...F.G).applyQuaternion(q.haR); }
  }
}

/* ------------------------------------------------------------------ body parts shared by the flesh creatures */
const hpt = (F, f, g, n, s) => vadd(vadd(vadd(F.o, F.F, f * s), F.G, g * s), F.N, n * s);
function hand(sd, F, s, bone, col, o = {}) {
  const q = { bone, k: s * 0.16, col }, open = o.open || 0, tips = [];
  for (let i = 0; i < 4; i++) {
    const g = (i - 1.5) * 0.27, l = [0.86, 0.98, 1, 0.92][i], kn = hpt(F, 0.92 * l, g * 1.05, 0.02, s);
    sd.cap(hpt(F, 0.08, g * 0.55, 0.02, s), kn, 0.2 * s, 0.165 * s, { ...q, k: s * 0.22 });
    const sp = 1 + open * 0.55, a = hpt(F, (1.16 + open * 0.28) * l, g * sp, lerp(0.46, 0.2, open), s), b = hpt(F, lerp(0.86, 1.6, open) * l, g * sp * 1.05, lerp(0.86, 0.5, open), s), c = hpt(F, lerp(0.52, 1.62, open) * l, g * sp * 1.05, lerp(0.7, 0.86, open), s);
    sd.cap(kn, a, 0.15 * s, 0.135 * s, { ...q, k: s * 0.08 }).cap(a, b, 0.14 * s, 0.12 * s, { ...q, k: s * 0.05 }).cap(b, c, 0.12 * s, 0.09 * s, { ...q, k: s * 0.05 }); tips.push([b, c]);
  }
  const t0 = hpt(F, 0.2, 0.3, 0.12, s), t1 = hpt(F, 0.6, 0.66, 0.38, s), t2 = hpt(F, 0.98 + open * 0.2, 0.52 + open * 0.25, 0.82, s);
  sd.cap(t0, t1, 0.2 * s, 0.15 * s, q).cap(t1, t2, 0.15 * s, 0.1 * s, { ...q, k: s * 0.06 }); tips.push([t1, t2]);
  return tips;
}
const claws = (geo, tips, len, r, col, bone) => { for (const [a, b] of tips) { const d = vnorm(vsub(b, a)); geo.add(spike(vadd(b, d, -r * 0.8), vadd(vadd(b, d, len), [0, 0, 0]), r, [0, 0, 0], 5, 2), { col: (p) => mixc(col, mulc(col, 0.3), clamp(vlen(vsub(p, b)) / len)), rme: [0.45, 0, 0], bone }); } };
function limbs(sd, S, M, col) { // M: radii table, metres
  const J = S.J;
  for (const k of ['R', 'L']) {
    const s = SIDE[k], up = J['up' + k], el = J['fo' + k], wr = J['ha' + k], ud = vnorm(vsub(el, up)), fd = vnorm(vsub(wr, el)), at = (a, b, t, off = [0, 0, 0]) => vadd(vmix(a, b, t), off);
    const bU = B['up' + k], bF = B['fo' + k], bC = B['clav' + k], bT = B['th' + k], bS = B['sh' + k], bA = B['ft' + k], K = M.k;
    sd.cap(vadd(up, [-s * M.delt * 0.35, 0, 0]), at(up, el, 0.3, [s * M.up * 0.25, 0, 0]), M.delt, M.up * 0.9, { bone: bC, k: K * 1.3 });
    sd.cap(up, el, M.up * 0.85, M.el, { bone: bU, k: K });
    sd.cap(at(up, el, 0.3, [0, 0, M.up * 0.55]), at(up, el, 0.72, [0, 0, M.up * 0.5]), M.up * 0.72, M.up * 0.5, { bone: bU, k: K * 0.7 }); // biceps
    sd.cap(at(up, el, 0.2, [s * M.up * 0.2, 0, -M.up * 0.5]), at(up, el, 0.75, [0, 0, -M.up * 0.45]), M.up * 0.62, M.up * 0.42, { bone: bU, k: K * 0.7 }); // triceps
    sd.ell(vadd(el, [0, 0, -M.el * 0.45]), [M.el * 0.75, M.el * 0.85, M.el * 0.75], { bone: bF, k: K * 0.5 });
    sd.cap(at(el, wr, 0.02), at(el, wr, 1.02), M.el * 0.95, M.wr, { bone: bF, k: K });
    sd.cap(at(el, wr, 0.05, [s * M.fo * 0.35, 0, M.fo * 0.3]), at(el, wr, 0.55, [s * M.fo * 0.1, 0, M.fo * 0.2]), M.fo * 0.75, M.fo * 0.45, { bone: bF, k: K * 0.8 });
    sd.cap(at(el, wr, 0.08, [-s * M.fo * 0.3, 0, -M.fo * 0.15]), at(el, wr, 0.6), M.fo * 0.7, M.fo * 0.4, { bone: bF, k: K * 0.8 });
    // legs
    const th = J['th' + k], kn = J['sh' + k], an = J['ft' + k];
    sd.cap(vadd(th, [0, M.th * 0.2, 0]), kn, M.th, M.kn, { bone: bT, k: K * 1.4 });
    sd.cap(at(th, kn, 0.25, [s * M.th * 0.2, 0, M.th * 0.35]), at(th, kn, 0.8, [s * M.kn * 0.2, 0, M.kn * 0.35]), M.th * 0.72, M.kn * 0.75, { bone: bT, k: K });
    sd.cap(at(th, kn, 0.15, [0, 0, -M.th * 0.4]), at(th, kn, 0.7, [0, 0, -M.kn * 0.35]), M.th * 0.7, M.kn * 0.7, { bone: bT, k: K });
    sd.ell(vadd(kn, [0, 0, M.kn * 0.55]), [M.kn * 0.72, M.kn * 0.85, M.kn * 0.55], { bone: bS, k: K * 0.5 });
    sd.cap(kn, an, M.kn * 0.88, M.an, { bone: bS, k: K });
    sd.cap(at(kn, an, 0.12, [s * M.kn * 0.1, 0, -M.kn * 0.5]), at(kn, an, 0.55, [0, 0, -M.an * 0.6]), M.ca, M.an * 0.8, { bone: bS, k: K });
    // foot
    const f = M.ft, fy = 0.24 * f; sd.cap([an[0], fy, an[2] - 0.22 * f], [an[0], fy * 0.95, an[2] + 0.1 * f], 0.22 * f, 0.22 * f, { bone: bA, k: K });
    sd.cap(an, [an[0] + s * 0.05 * f, fy * 0.85, an[2] + 0.5 * f], M.an * 1.05, 0.19 * f, { bone: bA, k: K });
    for (let i = 0; i < 4; i++) { const x = an[0] + s * (i - 1.3) * 0.16 * f, z = an[2] + (0.86 - Math.abs(i - 0.7) * 0.07) * f; sd.cap([an[0] + s * (i - 1.4) * 0.1 * f, fy * 0.8, an[2] + 0.35 * f], [x, 0.11 * f, z], 0.13 * f, 0.1 * f, { bone: bA, k: K * 0.35 }); (S.toes ||= []).push([bA, [x, 0.12 * f, z + 0.05 * f], f]); }
  }
}
const toeClaws = (geo, S, col) => { for (const [b, p, f] of S.toes) geo.add(spike(p, vadd(p, [0, -0.09 * f, 0.17 * f]), 0.06 * f, [0, 0.03 * f, 0], 4, 2), { col, rme: [0.5, 0, 0], bone: b }); };
/** add an SDF chunk as skin with AO, mottling, custom painter */
function flesh(geo, sd, cell, base, o = {}) {
  const m = sd.mesh(cell, o.clip), full = o.aoSdf || sd;
  geo.add(m, { bone: (p) => sd.weights(...p), rme: (p, n) => { const a = o.rough || 0.62; return [a + 0.12 * noise3(p[0] * 20, p[1] * 20, p[2] * 20), -clamp((1 - full.ao(p, n, o.aoR || 0.09)) * 1.7), 0]; }, col: (p, n) => {
    let c = sd.color(...p, base); const ao = full.ao(p, n, o.aoR || 0.09), mot = fbm3(p[0] * o.mf + 7, p[1] * o.mf, p[2] * o.mf);
    c = o.paint ? o.paint(p, n, c, ao, mot) : c; return mulc(c, (0.22 + 0.78 * ao) * (1 + mot * 0.35));
  } }); return m;
}
const eye = (geo, c, r, col, bone, look = [0, 0, 1], slit = true, glow = 1.7) => geo.add(ball(c, r, 12, 8), { bone, rme: (p) => { const d = vnorm(vsub(p, c)), l = vdot(d, vnorm(look)), s = slit ? Math.abs(d[0] - vnorm(look)[0]) < 0.14 && l > 0.55 : l > 0.955; return [0.12, 0, s ? 0 : lerp(0.5, glow, smoothstep(0.4, 0.9, l))]; }, col: (p) => { const d = vnorm(vsub(p, c)), l = vdot(d, vnorm(look)), s = slit ? Math.abs(d[0] - vnorm(look)[0]) < 0.14 && l > 0.55 : l > 0.955; return s ? [0.01, 0.005, 0] : mixc(mulc(col, 0.35), col, smoothstep(0.3, 0.85, l)); } });
const hang = (geo, S, ringPts, len, w, bone, col, seed, o = {}) => { // ragged hanging strips from a list of points
  const R = rng(seed); ringPts.forEach((p, i) => { const L = len * (0.7 + R() * 0.45), out = vnorm([p[0] - S.hips[0], 0, p[2] - S.hips[2]]), tan = [out[2], 0, -out[0]], ww = w * (0.8 + R() * 0.45), cl = R() * 9, nb = o.nb || 2;
    geo.add(sheet((u, v) => { const e = v > 0.7 ? (v - 0.7) / 0.3 : 0, rag = noise3(u * 4 + cl, 0, cl) * 0.12 * v, x = (u - 0.5) * ww * (1 + v * 0.25 - e * e * 0.55), y = -L * (v + rag); return vadd(vadd(vadd(p, tan, -x), [0, y, 0]), out, 0.012 * S.sc + (o.flare ?? 0.12) * L * v + Math.sin(u * 7 + cl) * 0.012 * S.sc * (0.3 + v) + (o.off || 0) * (i % 2)); }, 2, 4, o.th || 0.007 * S.sc), { bone: (q) => { const t = smoothstep(0, 0.25, (p[1] - q[1]) / L); return [[B.hips, 1 - t], [bone, t]]; }, rme: [0.95, 0, 0], col: (q, n) => { const t = (p[1] - q[1]) / L, m = fbm3(q[0] * 14, q[1] * 9 + cl, q[2] * 14); return mulc(mixc(col, [0.02, 0.016, 0.01], smoothstep(0.4, 1.1, t + m * 0.4) * 0.75), 0.85 + m * 0.5); } }); });
};
const leatherCol = (col, f = 12) => (p, n) => mulc(col, 0.8 + 0.7 * fbm3(p[0] * f + 3, p[1] * f, p[2] * f));
const rust = (p, base = [0.32, 0.31, 0.3], f = 14, amt = 0.5) => { const m = fbm3(p[0] * f + 31, p[1] * f, p[2] * f); return mixc(base, [0.2, 0.075, 0.025], smoothstep(-0.15, 0.4, m + amt - 0.5)); };
const rustR = (p, f = 14, amt = 0.5) => { const m = smoothstep(-0.15, 0.4, fbm3(p[0] * f + 31, p[1] * f, p[2] * f) + amt - 0.5); return [lerp(0.38, 0.85, m), lerp(0.95, 0.25, m), 0]; };
const metal = (bone, f, amt, base) => ({ bone, col: (p) => rust(p, base, f, amt), rme: (p) => rustR(p, f, amt) });
const rivet = (geo, p, r, bone) => geo.add(ball(p, r, 6, 5), metal(bone, 20, 0.3, [0.45, 0.4, 0.32]));
/** domed pauldron plate at shoulder: outward axis d, tangent reference z */
function pauldron(geo, c, d, r, bone, seed, o = {}) {
  d = vnorm(d); const [a, b] = frame(d), R = rng(seed), layers = o.layers || 2;
  for (let l = 0; l < layers; l++) { const cc = vadd(vadd(c, d, -l * r * 0.16), [0, -l * r * 0.3, 0]), rr = r * (1 + l * 0.1), a1 = 1.12, off = R() * 9;
    geo.add(sheet((u, v) => { const g = u * Math.PI * 2, e = v * a1 * (1 + 0.09 * noise3(Math.cos(g) * 2 + off, Math.sin(g) * 2, l)), q = rr * (1 + 0.035 * noise3(Math.cos(g) * e * 3 + off, Math.sin(g) * e * 3, 5)); return vadd(vadd(vadd(cc, a, Math.cos(g) * Math.sin(e) * q), b, Math.sin(g) * Math.sin(e) * q), d, Math.cos(e) * q * 0.85); }, 12, 4, r * 0.07), metal(bone, o.f || 14, o.amt ?? 0.5, o.base)); }
  if (o.spikes) for (let i = 0; i < o.spikes; i++) { const g = i / o.spikes * 6.28 + 0.5, e = i === 0 ? 0 : 0.55, n = vnorm(vadd(vadd(mulc(d, Math.cos(e)), a, Math.cos(g) * Math.sin(e)), b, Math.sin(g) * Math.sin(e))), p = vadd(c, n, r * 0.86); geo.add(spike(p, vadd(p, n, r * 0.62), r * 0.13, [0, 0, 0], 7, 3), metal(bone, 18, 0.35)); }
}
/** leather/cloth wrap rings around a limb segment */
function wraps(geo, sd, a, b, n, w, th, col, seed) { const R = rng(seed), d = vnorm(vsub(b, a)), [u, v] = frame(d); for (let i = 0; i < n; i++) { const c = vmix(a, b, n === 1 ? 0.5 : i / (n - 1)), ti = (R() - 0.5) * 0.35, uu = vnorm(vadd(u, d, ti)), vv = vnorm(vadd(v, d, -ti)); geo.add(strap(sd, c, uu, vv, w * (0.9 + R() * 0.35), th, 11), { bone: (p) => sd.weights(...p), rme: [0.88, 0, 0], col: leatherCol(mulc(col, 0.8 + R() * 0.4), 18) }); } }
const cylinderGrip = (geo, F, s, len0, len1, r, col, bone, group) => { const c = (g) => hpt(F, 0.8, g, 0.42, s); geo.add(tube(Array.from({ length: 9 }, (_, i) => c(lerp(len0, len1, i / 8))), (t) => r * (1 + 0.08 * Math.sin(t * 40)), 8), { bone, col, rme: [0.85, 0, 0] }); };

/* ------------------------------------------------------------------ goblin head */
function goblinHead(sd, H, h, base, dark) {
  const p = (x, y, z) => [H[0] + x * h, H[1] + y * h, H[2] + z * h], hd = { bone: B.head, k: 0.025 * h }, jw = { bone: B.jaw, k: 0.022 * h }, r3 = (a, b, c) => [a * h, b * h, c * h], pale = mixc(base, C(0xb9a878), 0.35), red = mixc(base, C(0x7a2f22), 0.5);
  sd.ell(p(0, 0.032, -0.022), r3(0.09, 0.082, 0.106), hd).ell(p(0, -0.025, 0.04), r3(0.07, 0.068, 0.066), hd);
  for (const s of [-1, 1]) {
    sd.cap(p(s * 0.01, 0.025, 0.101), p(s * 0.076, 0.052, 0.055), 0.0215 * h, 0.0165 * h, { ...hd, k: 0.018 * h });
    sd.cap(p(s * 0.05, -0.02, 0.076), p(s * 0.08, -0.002, 0.015), 0.019 * h, 0.016 * h, { ...hd, k: 0.02 * h });
    sd.ell(p(s * 0.039, 0.007, 0.098), r3(0.0225, 0.0115, 0.026), { sub: true, k: 0.008 * h, col: dark, rot: [0, 0, s * 0.3] });
    sd.cap(p(s * 0.016, -0.036, 0.122), p(s * 0.02, -0.044, 0.112), 0.0135 * h, 0.012 * h, { ...hd, k: 0.01 * h, col: red });
    // ears: long, ragged, swept back
    const ec = mixc(base, C(0x8a4a33), 0.3);
    sd.cap(p(s * 0.08, 0.015, -0.015), p(s * 0.13, 0.03, -0.03), 0.026 * h, 0.024 * h, { ...hd, col: ec }).ell(p(s * 0.165, 0.048, -0.045), r3(0.075, 0.037, 0.0125), { ...hd, rot: [0.15, s * 0.42, s * 0.33], col: ec, k: 0.02 * h });
    sd.cap(p(s * 0.19, 0.06, -0.058), p(s * 0.292, 0.092, -0.115), 0.018 * h, 0.004 * h, { ...hd, col: ec, k: 0.02 * h }).ell(p(s * 0.162, 0.045, -0.028), r3(0.058, 0.02, 0.009), { sub: true, rot: [0.15, s * 0.42, s * 0.33], k: 0.012 * h, col: red });
    sd.cap(p(s * 0.066, -0.045, -0.002), p(s * 0.022, -0.103, 0.082), 0.023 * h, 0.019 * h, jw);
    sd.cap(p(s * 0.02, -0.018, 0.112), p(s * 0.056, -0.066, 0.072), 0.008 * h, 0.01 * h, { ...hd, k: 0.014 * h }); // nasolabial fold
  }
  sd.cap(p(0, 0.02, 0.098), p(0, -0.012, 0.15), 0.0145 * h, 0.018 * h, { ...hd, k: 0.02 * h, col: pale }).cap(p(0, -0.012, 0.15), p(0, -0.05, 0.168), 0.02 * h, 0.0085 * h, { ...hd, k: 0.012 * h, col: red });
  sd.ell(p(0, -0.05, 0.082), r3(0.05, 0.017, 0.034), { ...hd, k: 0.016 * h });
  sd.ell(p(0, -0.092, 0.062), r3(0.044, 0.02, 0.046), jw).cap(p(0, -0.106, 0.09), p(0, -0.122, 0.112), 0.02 * h, 0.012 * h, { ...jw, col: pale });
  sd.ell(p(0, -0.0745, 0.095), r3(0.06, 0.0105, 0.05), { sub: true, k: 0.006 * h, col: C(0x2a0505), rot: [0.08, 0, 0] });
  for (let i = 0; i < 3; i++) sd.cap(p(-0.045, 0.072 + i * 0.013, 0.07 - i * 0.02), p(0.045, 0.072 + i * 0.013, 0.07 - i * 0.02), 0.0085 * h, 0.0085 * h, { ...hd, k: 0.012 * h });
  return p;
}
function goblinTeeth(geo, p, h, seed) {
  const R = rng(seed), col = (q) => mixc(C(0xb09a5a), C(0x5a4520), clamp(0.4 + fbm3(q[0] * 60, q[1] * 60, q[2] * 60)));
  for (let i = 0; i < 8; i++) { const a = (i - 3.5) / 3.5, x = a * 0.044, z = 0.128 - a * a * 0.035, big = i === 1 || i === 6; const b = p(x, -0.062, z - 0.008), l = (big ? 0.03 : 0.012 + R() * 0.012) * h; geo.add(spike(b, vadd(b, [0, -l, 0.003 * h]), (big ? 0.0075 : 0.006) * h, [0, 0, 0.002], 4, 2), { col, rme: [0.35, 0, 0], bone: B.head }); }
  for (let i = 0; i < 7; i++) { const a = (i - 3) / 3, x = a * 0.04, z = 0.124 - a * a * 0.034, big = i === 1 || i === 5; const b = p(x, -0.09, z), l = (big ? 0.043 : 0.013 + R() * 0.012) * h; geo.add(spike(b, vadd(b, [x * 0.2 * h, l, 0.006 * h]), (big ? 0.009 : 0.006) * h, [0, 0, 0.004 * h], 4, 2), { col, rme: [0.35, 0, 0], bone: B.jaw }); }
}

/* ------------------------------------------------------------------ creature definitions */
function finish(S, geos, bn, base, clips) {
  const geo = {}; for (const k in geos) if (geos[k].n) geo[k] = geos[k].build();
  S.lg = {}; S.ag = {}; const J = S.J;
  for (const k of ['R', 'L']) {
    const mk = (a, b, c) => { const ud = V(...vnorm(vsub(b, a))), fd = V(...vnorm(vsub(c, b))), d = V(...vnorm(vsub(c, a))), e = V(...vsub(b, a)); return { ud, fd, p: e.addScaledVector(d, -e.dot(d)).normalize(), pitch: 0 }; };
    S.ag[k] = mk(J['up' + k], J['fo' + k], J['ha' + k]); S.lg[k] = mk(J['th' + k], J['sh' + k], J['ft' + k]); const F = S['hf' + k]; F.Gv = V(...F.G); F.Fv = V(...F.F);
  }
  S.gripR = V(...vsub(hpt(S.hfR, 0.8, 0, 0.42, S.hs), J.haR)); S.bowGrip = V(...vsub(hpt(S.hfL, 0.8, 0, 0.42, S.hs), J.haL)); S.muzzle ||= [B.haR, hpt(S.hfR, 0.8, 0, 0.42, S.hs)];
  const bp = pack(base), cl = {}; for (const k in clips) { const [keys, o] = clips[k]; cl[k] = clip(bp, keys, o); }
  const inv = BONES.map((n) => new THREE.Matrix4().makeTranslation(-J[n][0], -J[n][1], -J[n][2]));
  return { S, geo, base: bp, clips: cl, inv, count: 0 };
}
const tris = (D) => Object.values(D.geo).reduce((s, g) => s + g.index.count / 3, 0);
const newGeos = () => Object.fromEntries(Object.keys(GROUPS).map((k) => [k, new Geo()]));

const goblinSkel = (o) => skeletonOf({ hips: [0, 0.6, -0.05], spine: [0, 0.72, -0.075], chest: [0, 0.89, -0.05], neck: [0, 1.04, 0.05], head: [0, 1.1, 0.11], jaw: [0, 1.15, 0.16], sh: [0.185, 1.03, 0.0], ua: 0.255, fa: 0.25, armA: 0.62, th: [0.095, 0.585, -0.045], kn: [0.15, 0.345, 0.045], an: [0.165, 0.085, -0.055], hs: 0.088, sc: 1, tile: 1, noise: 13, toe: 0.13, heel: 0.05, breath: 2.6, heavy: 0.8, lift: 1, skirt: true, ...o });
function goblinBody(S, skin, belly) {
  const sd = new Sdf({ kw: 34, kc: 45 }), J = S.J, b = B;
  sd.ell([0, 0.605, -0.055], [0.118, 0.088, 0.098], { bone: b.hips, k: 0.05 }).ell([0, 0.725, -0.045], [0.1, 0.12, 0.088], { bone: b.spine, k: 0.05, col: belly }).ell([0, 0.9, -0.03], [0.142, 0.145, 0.115], { bone: b.chest, k: 0.05 });
  sd.ell([0, 1.0, -0.085], [0.13, 0.085, 0.075], { bone: b.chest, k: 0.05 }).cap([0, 0.98, -0.02], [0, 1.1, 0.1], 0.068, 0.054, { bone: b.neck, k: 0.04 });
  for (const s of [-1, 1]) {
    sd.ell([s * 0.062, 0.955, 0.065], [0.068, 0.048, 0.03], { bone: b.chest, k: 0.02 }).cap([s * 0.03, 1.03, 0.035], [s * 0.17, 1.045, 0.01], 0.016, 0.02, { bone: b.chest, k: 0.02 }).cap([s * 0.04, 1.06, -0.02], [s * 0.16, 1.045, -0.02], 0.045, 0.035, { bone: b.chest, k: 0.04 });
    sd.cap([s * 0.12, 0.96, -0.05], [s * 0.085, 0.78, -0.06], 0.045, 0.03, { bone: b.chest, k: 0.04 });
    for (let i = 0; i < 4; i++) sd.cap([s * 0.035, 0.885 - i * 0.032, 0.076 - i * 0.004], [s * 0.125, 0.86 - i * 0.036, 0.015], 0.0095, 0.0095, { bone: i > 1 ? b.spine : b.chest, k: 0.012 });
    sd.ell([s * 0.05, 0.6, -0.135], [0.06, 0.065, 0.05], { bone: b.hips, k: 0.03 });
  }
  for (let i = 0; i < 6; i++) sd.ell([0, 0.75 + i * 0.05, -0.128 - Math.sin(i * 0.6) * 0.03], [0.012, 0.014, 0.014], { bone: i > 2 ? b.chest : b.spine, k: 0.02 });
  limbs(sd, S, { delt: 0.054, up: 0.042, el: 0.034, fo: 0.039, wr: 0.027, th: 0.07, kn: 0.043, ca: 0.042, an: 0.032, ft: 0.21, k: 0.03 });
  return sd;
}
const goblinPaint = (skin, spot) => (p, n, c, ao, m) => { c = mixc(c, spot, smoothstep(0.05, 0.4, m) * 0.55); if (n[1] < -0.2) c = mixc(c, mulc(skin, 1.15), 0.2); const dirt = smoothstep(0.35, 0, p[1]); return mixc(c, [0.035, 0.026, 0.016], dirt * 0.65); };

function makeGoblin() {
  const S = goblinSkel({ name: 'goblin', height: 1.4, radius: 0.42, seed: 1, edge: new THREE.Color(1, 0.55, 0.12) }), J = S.J, g = newGeos();
  const skin = C(0x596034), belly = C(0x74704a), spot = C(0x2f351c), dark = C(0x1c1a0e), sd = goblinBody(S, skin, belly), paint = goblinPaint(skin, spot);
  flesh(g.skin, sd, 0.0375, skin, { mf: 9, paint, aoR: 0.1 });
  const hs = new Sdf({ kw: 40, kc: 110 }), H = [0, 1.205, 0.165], P = goblinHead(hs, H, 1.12, skin, dark); hs.cap([0, 1.02, 0.0], [0, 1.14, 0.12], 0.06, 0.054, { bone: B.neck, k: 0.03 });
  flesh(g.skin, hs, 0.0195, skin, { mf: 14, aoR: 0.045, rough: 0.55, paint: (p, n, c, ao, m) => { c = mixc(c, spot, smoothstep(0.1, 0.45, m) * 0.5); const y = (p[1] - H[1]) / 1.12, x = Math.abs(p[0]), z = (p[2] - H[2]) / 1.12; if (z > 0.03 && x < 0.085 && Math.abs(y - 0.005 - noise3(p[0] * 40, 1, 1) * 0.012) < 0.021) c = mixc(c, C(0x5a120c), 0.72); return c; } });
  for (const s of [-1, 1]) eye(g.bone, P(s * 0.039, 0.005, 0.0745), 0.021, C(0xff9010), B.head, [s * 0.12, -0.05, 1]);
  goblinTeeth(g.bone, P, 1.12, 5);
  for (const k of ['R', 'L']) { const h = new Sdf({ kw: 60, kc: 60 }), F = S['hf' + k]; const tips = hand(h, F, S.hs, B['ha' + k], mixc(skin, dark, 0.15), { open: k === 'L' ? 0.85 : 0 }); h.cap(vadd(F.o, F.F, -0.035), vadd(F.o, F.F, 0.015), 0.029, 0.03, { bone: B['fo' + k], k: 0.02 }); flesh(g.skin, h, 0.0195, skin, { mf: 16, aoR: 0.025, paint }); claws(g.bone, tips, 0.034, 0.0095, C(0x4a3a22), B['ha' + k]); }
  toeClaws(g.bone, S, C(0x4a3a22));
  // hair: matted crest
  const R = rng(7); for (let i = 0; i < 26; i++) { const t = i / 25, a = lerp(1.2, -0.9, t), o = P((R() - 0.5) * 0.03, 0.03 + 0.076 * Math.sin(a + 0.35), -0.022 + 0.1 * Math.cos(a + 0.35)); const d = vnorm([(R() - 0.5) * 0.5, Math.sin(a + 0.35) + 0.25, Math.cos(a + 0.35) - 0.55]); g.leather.add(spike(o, vadd(o, d, 0.06 + R() * 0.05), 0.012, [0, 0.012, 0], 4, 3), { bone: B.head, rme: [0.7, 0, 0], col: C(0x14100c) }); }
  // belt, loincloth, chest straps, bracers, ankle wraps
  const lc = C(0x4a2f1b), hip = [0, 0.65, -0.05]; const belt = strap(sd, hip, [1, 0, 0], [0, 0.12, 1], 0.05, 0.009, 26); g.leather.add(belt, { bone: (p) => sd.weights(...p), rme: [0.7, 0, 0], col: leatherCol(lc) });
  const b2 = strap(sd, [0, 0.89, -0.03], [1, 1.0, 0], [0, 0, 1], 0.045, 0.007, 26, 0.006); g.leather.add(b2, { bone: (p) => sd.weights(...p), rme: [0.7, 0, 0], col: leatherCol(mulc(lc, 0.8)) });
  const fr = [], bk = []; for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.042; fr.push(vadd(sd.ray(hip, vnorm([x * 1.6, -0.05, 0.12])), [0, 0.0, 0.006])); bk.push(vadd(sd.ray(hip, vnorm([-x * 1.7, -0.05, -0.12])), [0, 0.0, -0.006])); }
  hang(g.cloth, S, fr, 0.25, 0.07, B.skF, C(0x5b2418), 3, { off: 0.008 }); hang(g.cloth, S, bk, 0.27, 0.075, B.skB, C(0x4d2a1a), 4, { off: 0.008 });
  g.metal.add(ball(vadd(belt.ring[Math.round(belt.ring.length / 4)], [0, 0, 0.01]), [0.034, 0.03, 0.012], 12, 6), metal(B.hips, 20, 0.4, [0.5, 0.36, 0.16]));
  g.leather.add(ball(vadd(belt.ring[2], [0.022, -0.035, 0.01]), [0.035, 0.045, 0.028], 10, 8), { bone: B.hips, rme: [0.8, 0, 0], col: leatherCol(C(0x3a2716)) });
  // scrap armour: pauldron R, chest plate shard, bracer plates, knee cop
  pauldron(g.metal, vadd(J.upR, [-0.008, 0.004, 0]), [-0.75, 0.62, 0.05], 0.092, B.clavR, 2, { spikes: 4, amt: 0.52 });
  const cp = (u, v) => { const a = lerp(-0.85, 0.75, u), y = lerp(1.0, 0.79, v) + 0.015 * noise3(u * 5, v * 4, 2), d = vnorm([Math.sin(a), 0, Math.cos(a)]); return vadd(sd.ray([0, y, -0.03], d), d, 0.014); }; g.metal.add(sheet((u, v) => cp(u, v), 12, 7, 0.007), { ...metal((p) => sd.weights(...p), 12, 0.5), bone: (p) => sd.weights(...p) });
  for (const [u, v] of [[0.06, 0.08], [0.94, 0.08], [0.06, 0.92], [0.94, 0.92], [0.5, 0.06]]) rivet(g.metal, vadd(cp(u, v), [0, 0, 0.005]), 0.009, B.chest);
  for (const k of ['R', 'L']) { const e = J['fo' + k], w = J['ha' + k]; wraps(g.leather, sd, vmix(e, w, 0.45), vmix(e, w, 0.97), 4, 0.04, 0.005, C(0x4b3825), k === 'R' ? 11 : 12); wraps(g.cloth, sd, vmix(J['sh' + k], J['ft' + k], 0.55), vmix(J['sh' + k], J['ft' + k], 0.92), 3, 0.045, 0.005, C(0x6d5b40), k === 'R' ? 13 : 14); }
  { const kn = J.shL; g.metal.add(sheet((u, v) => { const a = lerp(-1.1, 1.1, u), e = lerp(-0.9, 0.9, v); return vadd(kn, [Math.sin(a) * 0.062 * Math.cos(e), Math.sin(e) * 0.075, Math.cos(a) * 0.07 * Math.cos(e) + 0.004]); }, 8, 6, 0.007), metal(B.shL, 14, 0.55)); }
  // neck trophy cord with teeth
  { const c = strap(hs, [0, 1.06, 0.045], [1, 0, 0], [0, 0.75, -0.6], 0.012, 0.005, 20, 0.006); g.leather.add(c, { bone: B.neck, rme: [0.8, 0, 0], col: [0.03, 0.02, 0.015] }); for (let i = 0; i < c.ring.length; i++) { const p = c.ring[i]; if (p[2] > 0.06) g.bone.add(spike(p, vadd(p, [0, -0.035, 0.012]), 0.007, [0, 0, 0.006], 5, 3), { bone: B.neck, rme: [0.5, 0, 0], col: C(0xa8946a) }); } }
  weaponCleaver(g, S); 
  const RR = { Rp: [0.75, -0.35, -0.7] };
  const base = { hp: [0, -0.09, 0], sr: [0.06, 0, 0], cr: [0.08, 0, 0], nr: [-0.1, 0, 0], hd: [0.02, 0, 0], Rh: [0.42, -0.6, 0.36], Rw: [0.15, 0.55, 0.85], Rp: [0.75, -0.2, -0.7], Lh: [0.42, -0.52, 0.42], Lw: [-0.35, 0.75, 0.6], Lp: [0.8, -0.2, -0.6], fR: [0.1, 0, -0.16, 0, 0.35], fL: [0.1, 0, 0.14, 0, 0.2] };
  return finish(S, g, 0, base, { ...commonClips(base), ...goblinClips() });
}
function weaponCleaver(g, S) {
  const F = S.hfR, s = S.hs, bone = B.haR, at = (gg, f, n = 0) => vadd(vadd(vadd(hpt(F, 0.8, 0, 0.42, s), F.G, gg), F.F, f), F.N, n);
  cylinderGrip(g.wood, F, s, -1.1, 1.35, 0.0145, (p) => mulc(C(0x5a4028), 1 + 0.5 * fbm3(p[0] * 40, p[1] * 40, p[2] * 40)), bone); g.metal.add(ball(at(-0.105, 0), 0.021, 8, 6), metal(bone, 20, 0.5));
  const R = rng(3), pts = [[0.1, -0.016], [0.135, -0.03], [0.4, -0.034], [0.455, -0.012], [0.44, 0.03]]; for (let i = 0; i < 8; i++) { const t = i / 7; pts.push([lerp(0.43, 0.16, t) + 0, 0.085 + 0.014 * Math.sin(t * 3.1) - (i === 2 || i === 5 ? 0.02 : 0) + R() * 0.004]); } pts.push([0.125, 0.03], [0.1, 0.016]);
  // blade solid with ground edge: centre polygon thick, rim thin
  const c0 = [0.28, 0.02], pos = [], idx = [], n = pts.length; for (const sg of [1, -1]) { for (const p of pts) pos.push(...at(p[0], p[1], sg * 0.0012)); for (const p of pts) { const q = [lerp(p[0], c0[0], 0.2), lerp(p[1], c0[1], 0.36)]; pos.push(...at(q[0], q[1], sg * 0.0065)); } pos.push(...at(c0[0], c0[1], sg * 0.007)); }
  const N = 2 * n + 1; for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, o = k * N, t = (a, b, c) => (k ? idx.push(a, c, b) : idx.push(a, b, c)); t(o + i, o + j, o + n + i); t(o + j, o + n + j, o + n + i); t(o + n + i, o + n + j, o + 2 * n); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, N + i, j, j, N + i, N + j); }
  // unshared triangles -> crisp grind lines
  const p2 = []; for (const i of idx) p2.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); const m = { pos: p2, idx: p2.length ? Array.from({ length: p2.length / 3 }, (_, i) => i) : [] };
  const v0 = vsub(m.pos.slice(3, 6), m.pos.slice(0, 3)), v1 = vsub(m.pos.slice(6, 9), m.pos.slice(0, 3)); if (vdot(vcross(v0, v1), F.N) < 0) for (let i = 0; i < m.idx.length; i += 3) { const t = m.idx[i]; m.idx[i] = m.idx[i + 1]; m.idx[i + 1] = t; }
  const o0 = at(0, 0), edge = (p) => vdot(vsub(p, o0), F.F); g.metal.add(m, { bone, col: (p) => { const e = smoothstep(0.045, 0.08, edge(p)), bl = smoothstep(0.1, 0.4, fbm3(p[0] * 11, p[1] * 11 + 3, p[2] * 11)); return mixc(mixc(rust(p, [0.34, 0.33, 0.31], 16, 0.45), [0.62, 0.6, 0.56], e * 0.8), [0.09, 0.006, 0.004], bl * 0.7); }, rme: (p) => { const e = smoothstep(0.045, 0.08, edge(p)), r = rustR(p, 16, 0.45); return [lerp(r[0], 0.25, e), lerp(r[1], 1, e), 0]; } });
}

/* ------------------------------------------------------------------ archer */
function makeArcher() {
  const S = goblinSkel({ name: 'archer', height: 1.5, radius: 0.4, seed: 2, edge: new THREE.Color(0.65, 1, 0.2), spine: [0, 0.735, -0.06], chest: [0, 0.92, -0.045], neck: [0, 1.095, 0.02], head: [0, 1.16, 0.06], jaw: [0, 1.21, 0.105], sh: [0.17, 1.08, -0.01], ua: 0.27, fa: 0.265, th: [0.09, 0.595, -0.045], kn: [0.13, 0.35, 0.03], an: [0.14, 0.085, -0.05], bow: true, bowS: 1 }), J = S.J, g = newGeos();
  const skin = C(0x4c5633), spot = C(0x282f1c), dark = C(0x15160c), green = C(0x2f3b22), lc = C(0x3f2a18);
  const sd = new Sdf({ kw: 34, kc: 45 }), b = B;
  // clothed torso: padded jerkin flaring at the hips
  sd.ell([0, 0.62, -0.05], [0.112, 0.088, 0.093], { bone: b.hips, k: 0.05 }).ell([0, 0.755, -0.045], [0.098, 0.12, 0.084], { bone: b.spine, k: 0.05 }).ell([0, 0.945, -0.035], [0.134, 0.145, 0.106], { bone: b.chest, k: 0.05 }).cap([0, 1.02, -0.03], [0, 1.15, 0.05], 0.062, 0.05, { bone: b.neck, k: 0.04 });
  for (const s of [-1, 1]) sd.cap([s * 0.04, 1.09, -0.03], [s * 0.15, 1.085, -0.02], 0.042, 0.035, { bone: b.chest, k: 0.04 });
  limbs(sd, S, { delt: 0.049, up: 0.037, el: 0.031, fo: 0.036, wr: 0.026, th: 0.062, kn: 0.041, ca: 0.04, an: 0.031, ft: 0.205, k: 0.03 });
  const paint = goblinPaint(skin, spot);
  const skinIt = () => flesh(g.skin, sd, 0.036, skin, { mf: 9, aoR: 0.1, paint, clip: (p) => jk.d(...p) > -0.02 });
  // jerkin shell = inflated torso
  const jk = new Sdf({ kw: 34, kc: 40, disp: (x, y, z) => 0.005 * Math.sin(y * 70 + 4 * noise3(x * 9, y * 5, z * 9)) * smoothstep(0.98, 0.7, y) }); jk.ell([0, 0.63, -0.05], [0.13, 0.12, 0.11], { bone: b.hips, k: 0.05 }).ell([0, 0.76, -0.045], [0.108, 0.13, 0.095], { bone: b.spine, k: 0.05 }).ell([0, 0.95, -0.035], [0.146, 0.155, 0.118], { bone: b.chest, k: 0.05 });
  for (const s of [-1, 1]) jk.cap([s * 0.08, 1.06, -0.02], [s * 0.18, 1.06, -0.015], 0.06, 0.056, { bone: b['clav' + (s < 0 ? 'R' : 'L')], k: 0.04 });
  skinIt(); flesh(g.leather, jk, 0.036, lc, { mf: 8, aoR: 0.08, rough: 0.78, clip: (p) => p[1] > 0.55 });
  // head
  const H = [0, 1.262, 0.112], hh = 1.02, hs = new Sdf({ kw: 40, kc: 110 }), P = goblinHead(hs, H, hh, skin, dark); hs.p = hs.p.filter((o) => Math.abs(o.c[0]) < 0.1 * hh); hs.cap([0, 1.08, 0.0], [0, 1.2, 0.075], 0.052, 0.048, { bone: B.neck, k: 0.03 });
  flesh(g.skin, hs, 0.0195, skin, { mf: 14, aoR: 0.05, paint: (p, n, c, ao, m) => mulc(mixc(c, spot, smoothstep(0.1, 0.45, m) * 0.5), p[2] < H[2] + 0.05 ? 0.5 : 0.85), clip: (p) => p[2] > H[2] - 0.06 });
  for (const s of [-1, 1]) eye(g.bone, P(s * 0.039, 0.005, 0.0745), 0.019, C(0xb8f020), B.head, [s * 0.12, -0.05, 1], true, 2);
  goblinTeeth(g.bone, P, hh, 9);
  // hood (deep cowl) + mantle
  const hd = new Sdf({ kw: 26, kc: 40, disp: (x, y, z) => 0.0045 * Math.sin((x * 0.7 + y) * 58 + 5 * noise3(x * 8, y * 8, z * 8)) }), q = { bone: B.head, k: 0.04 };
  hd.ell([0, H[1] + 0.028, H[2] - 0.02], [0.125, 0.122, 0.138], q).cap([0, H[1] + 0.06, H[2] - 0.08], [0, H[1] + 0.005, H[2] - 0.24], 0.085, 0.018, q).cap([0, H[1] + 0.1, H[2] + 0.02], [0, H[1] + 0.085, H[2] + 0.115], 0.05, 0.026, q);
  for (const s of [-1, 1]) hd.cap([s * 0.05, H[1] + 0.09, H[2] + 0.1], [s * 0.103, H[1] - 0.04, H[2] + 0.075], 0.026, 0.028, q).cap([s * 0.103, H[1] - 0.04, H[2] + 0.075], [s * 0.05, H[1] - 0.15, H[2] + 0.03], 0.028, 0.035, { bone: B.neck, k: 0.035 }).cap([s * 0.02, 1.14, -0.05], [s * 0.2, 1.075, -0.02], 0.075, 0.062, { bone: B['clav' + (s < 0 ? 'R' : 'L')], k: 0.06 });
  hd.ell([0, 1.09, -0.01], [0.15, 0.085, 0.125], { bone: B.chest, k: 0.05 }).ell([0, H[1] - 0.02, H[2] + 0.075], [0.083, 0.108, 0.1], { sub: true, k: 0.02, col: C(0x0c0e08) });
  flesh(g.cloth, hd, 0.0315, green, { mf: 7, aoR: 0.07, rough: 0.95, paint: (p, n, c, ao, m) => mixc(c, C(0x4a3a22), smoothstep(0.0, 0.5, m) * 0.5) });
  // ragged cape strips down the back
  const R = rng(21); for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.05, z0 = -0.13 + Math.abs(x) * 0.3, L = 0.42 + R() * 0.14, sd0 = R() * 9; g.cloth.add(sheet((u, v) => [x + (0.5 - u) * 0.074 * (1 + v * 0.2 - (v > 0.8 ? (v - 0.8) * 3 : 0)), 1.09 - L * v - 0.05 * v * noise3(u * 3, sd0, 1), z0 - 0.02 - 0.1 * Math.sqrt(v) - 0.012 * Math.sin(u * 5 + sd0 + v * 3) - (i % 2) * 0.007], 3, 5, 0.007), { bone: (p) => { const t = (1.09 - p[1]) / 0.5, s = smoothstep(0.3, 1.1, t); return [[B.chest, 1 - s], [B.skB, s]]; }, rme: [0.95, 0, 0], col: (p) => { const m = fbm3(p[0] * 12, p[1] * 7, p[2] * 12); return mulc(mixc(green, [0.03, 0.022, 0.012], smoothstep(0.8, 0.55, p[1] + m * 0.12) * 0.8), 0.9 + m * 0.5); } }); }
  for (const k of ['R', 'L']) { const h = new Sdf({ kw: 60, kc: 60 }), F = S['hf' + k]; const tips = hand(h, F, S.hs * 0.95, B['ha' + k], mixc(skin, dark, 0.15), {}); h.cap(vadd(F.o, F.F, -0.035), vadd(F.o, F.F, 0.015), 0.027, 0.028, { bone: B['fo' + k], k: 0.02 }); flesh(g.skin, h, 0.0195, skin, { mf: 16, aoR: 0.025, paint }); claws(g.bone, tips.slice(0, 4), 0.022, 0.008, C(0x4a3a22), B['ha' + k]); }
  toeClaws(g.bone, S, C(0x4a3a22));
  const bw = { bone: (p) => jk.weights(...p), rme: [0.65, 0, 0] }, belt = strap(jk, [0, 0.69, -0.05], [1, 0, 0], [0, 0.05, 1], 0.045, 0.008); g.leather.add(belt, { ...bw, col: leatherCol(mulc(lc, 0.55)) }); g.leather.add(strap(jk, [0, 0.9, -0.03], [-1, 1.1, 0], [0, 0, 1], 0.034, 0.007), { ...bw, col: leatherCol(mulc(lc, 0.5)) });
  g.metal.add(ball(vadd(belt.ring[Math.round(belt.ring.length / 4)], [0, 0, 0.01]), [0.028, 0.025, 0.01], 10, 6), metal(B.hips, 20, 0.4, [0.5, 0.36, 0.16]));
  const hip = [0, 0.64, -0.05], fr = [], bk = []; for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.05; fr.push(jk.ray(hip, vnorm([x * 1.5, -0.03, 0.12]))); bk.push(jk.ray(hip, vnorm([-x * 1.5, -0.03, -0.12]))); } hang(g.cloth, S, fr, 0.2, 0.08, B.skF, mulc(green, 0.85), 3, { off: 0.008 }); hang(g.cloth, S, bk, 0.2, 0.08, B.skB, mulc(green, 0.8), 4, { off: 0.008 });
  for (const k of ['R', 'L']) { const e = J['fo' + k], w = J['ha' + k]; wraps(g.leather, sd, vmix(e, w, 0.42), vmix(e, w, 0.97), 4, 0.042, 0.005, C(0x4b3825), k === 'R' ? 11 : 12); wraps(g.leather, sd, vmix(J['sh' + k], J['ft' + k], 0.4), vmix(J['sh' + k], J['ft' + k], 0.95), 4, 0.045, 0.006, C(0x3b2a1a), k === 'R' ? 13 : 14); }
  // quiver on the back with fletched arrows
  const q0 = [0.07, 0.8, -0.2], q1 = [-0.1, 1.12, -0.225], qd = vnorm(vsub(q1, q0)); g.leather.add(tube([q0, vmix(q0, q1, 0.03), vmix(q0, q1, 0.5), vmix(q0, q1, 0.96), q1], [0.03, 0.04, 0.045, 0.05, 0.051], 10), { bone: B.chest, rme: [0.7, 0, 0], col: leatherCol(C(0x4a2d17)) }); const [qa, qb] = frame(qd);
  const arrow = (o, d, bone, len, head) => { const [a, c] = frame(d); g.wood.add(tube([o, vadd(o, d, len * 0.5), vadd(o, d, len)], 0.0042, 5), { bone, rme: [0.8, 0, 0], col: C(0x6d5436) }); for (let i = 0; i < 3; i++) { const n = vadd(mulc(a, Math.cos(i * 2.09)), c, Math.sin(i * 2.09)); g.cloth.add(sheet((u, v) => vadd(vadd(o, d, (head ? 0.02 + u * 0.075 : 0.02 + u * 0.075) + v * 0.01 * (u < 0.5 ? -1 : 0.4)), n, 0.003 + v * 0.019 * (1 - Math.max(0, u - 0.6))), 2, 1, 0.002), { bone, rme: [0.9, 0, 0], col: i ? C(0x8a7f66) : C(0x7a1f14) }); } if (head) { const p = vadd(o, d, len); g.metal.add(tube([vadd(p, d, -0.012), vadd(p, d, 0.0), vadd(p, d, 0.022), vadd(p, d, 0.06)], [0.006, 0.007, 0.015, 0.0005], 4, { flat: [1, 0.35] }), metal(bone, 30, 0.35, [0.42, 0.42, 0.42])); } };
  for (let i = 0; i < 6; i++) { const a = i * 2.4, r = 0.012 + (i % 3) * 0.011, o = vadd(vadd(vadd(q1, qa, Math.cos(a) * r), qb, Math.sin(a) * r), qd, 0.08 + (i % 4) * 0.012); arrow(o, vnorm(vadd(vsub(q0, q1), qa, Math.cos(a) * 0.01)), B.chest, 0.12, false); }
  arrow([0, 0, 0], [0, 0, 1], B.arw, 0.56, true);
  // bow: recurve in left hand; limbs along G, belly toward -F
  const F = S.hfL, gr = hpt(F, 0.8, 0, 0.42, S.hs), bp = (t) => { const a = Math.abs(t), sg = Math.sign(t) || 1, y = 0.54 * a, x = -0.2 * a * a + 0.1 * Math.max(0, a - 0.72) * 3.2 + 0.015; return vadd(vadd(gr, F.G, sg * y), F.F, x); }; const bpts = Array.from({ length: 19 }, (_, i) => bp((i - 9) / 9));
  g.wood.add(tube(bpts, (t) => { const a = Math.abs(t * 2 - 1); return a < 0.1 ? 0.017 : lerp(0.0165, 0.006, a); }, 7, { flat: [1.25, 0.8], rough: 0.25 }), { bone: B.haL, rme: [0.6, 0, 0], col: (p) => mulc(C(0x4d3018), 1 + 0.6 * fbm3(p[0] * 30, p[1] * 30, p[2] * 30)) });
  for (const s of [-1, 1]) { for (const t of [0.35, 0.62]) { const c = bp(s * t), d = vnorm(vsub(bp(s * t + 0.03), c)); g.leather.add(tube([vadd(c, d, -0.014), vadd(c, d, -0.012), vadd(c, d, 0.012), vadd(c, d, 0.014)], [0.008, 0.0165, 0.0165, 0.008], 7), { bone: B.haL, rme: [0.7, 0, 0], col: C(0x2a1a10) }); } const e = bp(s * 0.9); g.bone.add(spike(e, vadd(vadd(e, F.F, 0.05), F.G, s * 0.05), 0.009, [0, 0, 0], 5, 3), { bone: B.haL, rme: [0.5, 0, 0], col: C(0xa8946a) }); g.leather.add(tube([hpt(F, 0.8, s * 0.02, 0.42, S.hs), hpt(F, 0.8, s * 0.62, 0.42, S.hs)], 0.0195, 8), { bone: B.haL, rme: [0.85, 0, 0], col: C(0x35200f) }); }
  const e0 = bp(-0.97), e1 = bp(0.97), sm = vmix(e0, e1, 0.5); S.strRest = V(...vsub(sm, J.haL)); J.str = sm; for (const e of [e0, e1]) g.bone.add(tube([e, vmix(e, sm, 0.5), sm], 0.0022, 4), { rme: [0.6, 0, 0.0], col: C(0xb8ab8a), bone: (p) => { const t = clamp(vlen(vsub(p, e)) / vlen(vsub(sm, e))); return [[B.haL, 1 - t], [B.str, t]]; } });
  S.muzzle = [B.haL, vadd(gr, F.F, 0.12)];
  const base = { hp: [0, -0.06, 0], hr: [0, -0.2, 0], sr: [0.05, 0, 0], cr: [0.06, -0.12, 0], nr: [-0.05, 0.12, 0], hd: [0.02, 0.18, 0], Rh: [0.38, -0.72, 0.28], Rw: [-0.2, 0.3, 0.9], Lh: [0.42, -0.62, 0.42], Lw: [0.1, 0.72, 0.62], Lp: [0.8, -0.2, -0.6], fR: [0.12, 0, -0.18, 0, 0.5], fL: [0.05, 0, 0.16, 0, 0.1] };
  return finish(S, g, 0, base, { ...commonClips(base), ...archerClips() });
}

/* ------------------------------------------------------------------ brute */
function makeBrute() {
  const S = skeletonOf({ name: 'brute', height: 2.6, radius: 0.85, seed: 3, edge: new THREE.Color(1, 0.45, 0.1), hips: [0, 1.08, -0.08], spine: [0, 1.3, -0.1], chest: [0, 1.68, -0.08], neck: [0, 2.05, 0.1], head: [0, 2.14, 0.2], jaw: [0, 2.19, 0.27], sh: [0.47, 1.98, -0.02], ua: 0.56, fa: 0.54, armA: 0.66, th: [0.21, 1.04, -0.07], kn: [0.31, 0.61, 0.07], an: [0.33, 0.15, -0.09], hs: 0.21, sc: 2, tile: 0.6, noise: 6.5, toe: 0.26, heel: 0.12, breath: 1.7, heavy: 1.5, lift: 0.85, skirt: true, carryR: 0.25, carryL: 0.9, grip2: -0.36 }), J = S.J, g = newGeos(), b = B;
  const skin = C(0x716a56), belly = C(0x8f8468), spot = C(0x48402f), dark = C(0x241a14), bruise = C(0x5d5058);
  const sd = new Sdf({ kw: 15, kc: 18, disp: (x, y, z) => 0.006 * fbm3(x * 6, y * 6, z * 6) });
  sd.ell([0, 1.1, -0.08], [0.31, 0.21, 0.26], { bone: b.hips, k: 0.1 }).ell([0, 1.33, 0.07], [0.36, 0.3, 0.34], { bone: b.spine, k: 0.12, col: belly }).ell([0, 1.18, 0.13], [0.29, 0.18, 0.25], { bone: b.spine, k: 0.06, col: belly }).ell([0, 1.74, -0.05], [0.41, 0.32, 0.29], { bone: b.chest, k: 0.12 }).ell([0, 1.93, -0.17], [0.38, 0.23, 0.22], { bone: b.chest, k: 0.1 });
  sd.cap([0, 1.93, -0.03], [0, 2.16, 0.17], 0.21, 0.165, { bone: b.neck, k: 0.08 }).ell([0, 1.3, 0.415], [0.03, 0.035, 0.03], { sub: true, k: 0.03, col: spot });
  for (const s of [-1, 1]) { sd.ell([s * 0.18, 1.79, 0.17], [0.2, 0.135, 0.105], { bone: b.chest, k: 0.05 }).cap([s * 0.1, 2.05, -0.08], [s * 0.42, 1.99, -0.05], 0.15, 0.12, { bone: b.chest, k: 0.09 }).cap([s * 0.34, 1.8, -0.14], [s * 0.27, 1.4, -0.13], 0.13, 0.1, { bone: b.chest, k: 0.09 }).ell([s * 0.15, 1.05, -0.27], [0.17, 0.18, 0.13], { bone: b.hips, k: 0.06 }).ell([s * 0.3, 1.24, -0.02], [0.12, 0.1, 0.19], { bone: b.spine, k: 0.08, col: belly }); }
  limbs(sd, S, { delt: 0.175, up: 0.145, el: 0.108, fo: 0.135, wr: 0.09, th: 0.2, kn: 0.13, ca: 0.125, an: 0.095, ft: 0.44, k: 0.075 });
  const paint = (p, n, c, ao, m) => { c = mixc(c, spot, smoothstep(0.05, 0.45, m) * 0.6); c = mixc(c, bruise, smoothstep(0.15, 0.5, fbm3(p[0] * 2.2 + 40, p[1] * 2.2, p[2] * 2.2)) * 0.5); const w = Math.abs(noise3(p[0] * 3 + 2, p[1] * 3, p[2] * 3)); if (Math.abs(p[0]) > 0.02 && p[1] > 1.55) c = mixc(c, C(0x3a4d2c), smoothstep(0.09, 0.03, w) * 0.35 * smoothstep(1.55, 1.8, p[1])); { const e = noise3(p[0] * 14, p[1] * 14, p[2] * 14) * 0.03, u = Math.abs(p[0]) * 0.6 + p[1]; if (n[2] > 0 && p[1] > 1.2 && p[1] < 1.95 && Math.abs(p[0]) < 0.4) for (const y of [1.98, 1.84, 1.5]) if (Math.abs(u - y + e) < 0.028) c = mixc(c, C(0x4a120c), 0.8); } return mixc(c, [0.035, 0.026, 0.016], smoothstep(0.6, 0, p[1]) * 0.6); };
  flesh(g.skin, sd, 0.083, skin, { mf: 4, aoR: 0.24, rough: 0.6, paint });
  // head: small, sunk between shoulders, underbite with tusks
  const H = [0, 2.3, 0.3], hh = 1.5, p = (x, y, z) => [H[0] + x * hh, H[1] + y * hh, H[2] + z * hh], r3 = (a, c, d) => [a * hh, c * hh, d * hh], hs = new Sdf({ kw: 22, kc: 60 }), hd = { bone: B.head, k: 0.035 * hh }, jw = { bone: B.jaw, k: 0.03 * hh }, red = mixc(skin, C(0x7a3a2c), 0.45);
  hs.ell(p(0, 0.03, -0.03), r3(0.1, 0.09, 0.112), hd).ell(p(0, -0.03, 0.035), r3(0.09, 0.075, 0.075), hd).cap([0, 2.03, 0.03], [0, 2.24, 0.24], 0.18, 0.15, { bone: B.neck, k: 0.05 });
  for (const s of [-1, 1]) {
    hs.cap(p(s * 0.008, 0.028, 0.1), p(s * 0.082, 0.042, 0.052), 0.027 * hh, 0.02 * hh, { ...hd, k: 0.02 * hh }).cap(p(s * 0.058, -0.026, 0.078), p(s * 0.092, -0.01, 0.01), 0.025 * hh, 0.02 * hh, hd).ell(p(s * 0.041, 0.0, 0.106), r3(0.02, 0.0095, 0.026), { sub: true, k: 0.01 * hh, col: dark, rot: [0, 0, s * 0.25] });
    hs.ell(p(s * 0.027, -0.034, 0.112), r3(0.021, 0.017, 0.02), { ...hd, k: 0.012 * hh, col: red }).ell(p(s * 0.016, -0.045, 0.129), r3(0.0075, 0.007, 0.01), { sub: true, k: 0.004 * hh, col: dark });
    hs.cap(p(s * 0.09, -0.06, 0.0), p(s * 0.04, -0.112, 0.085), 0.038 * hh, 0.034 * hh, jw).ell(p(s * 0.107, 0.012, -0.025), r3(0.028, 0.034, 0.012), { ...hd, rot: [0, s * 0.7, s * 0.3], k: 0.015 * hh, col: red }).ell(p(s * 0.113, 0.012, -0.014), r3(0.014, 0.018, 0.007), { sub: true, k: 0.008 * hh, rot: [0, s * 0.7, s * 0.3], col: dark });
    hs.ell(p(s * 0.055, -0.1, 0.02), r3(0.05, 0.045, 0.06), { bone: B.jaw, k: 0.04 * hh });
  }
  hs.cap(p(0, 0.01, 0.108), p(0, -0.028, 0.128), 0.021 * hh, 0.027 * hh, { ...hd, k: 0.018 * hh, col: red }).ell(p(0, -0.064, 0.085), r3(0.062, 0.016, 0.038), { ...hd, k: 0.015 * hh }).ell(p(0, -0.115, 0.08), r3(0.062, 0.034, 0.05), jw).ell(p(0, -0.093, 0.105), r3(0.062, 0.014, 0.03), { ...jw, k: 0.012 * hh, col: red });
  hs.ell(p(0, -0.0785, 0.105), r3(0.07, 0.008, 0.05), { sub: true, k: 0.007 * hh, col: C(0x240404) }); for (let i = 0; i < 2; i++) hs.cap(p(-0.05, 0.066 + i * 0.018, 0.076 - i * 0.02), p(0.05, 0.07 + i * 0.018, 0.076 - i * 0.02), 0.011 * hh, 0.011 * hh, { ...hd, k: 0.014 * hh });
  flesh(g.skin, hs, 0.041, skin, { mf: 8, aoR: 0.075, rough: 0.55, paint: (q, n, c, ao, m) => { c = mixc(c, spot, smoothstep(0.05, 0.4, m) * 0.5); const x = (q[0] - 0.05 * hh) / hh + (q[1] - H[1]) * 0.25; return Math.abs(x) < 0.0055 && q[2] > H[2] && q[1] > H[1] - 0.05 ? mixc(c, C(0xd0a08a), 0.7) : c; } });
  for (const s of [-1, 1]) eye(g.bone, p(s * 0.041, -0.002, 0.082), 0.0175 * hh, C(0xff6a18), B.head, [s * 0.1, -0.05, 1], false, 2);
  const tc = (q) => mixc(C(0xbfa871), C(0x5a4520), clamp(0.45 + fbm3(q[0] * 30, q[1] * 30, q[2] * 30)));
  for (const s of [-1, 1]) { g.bone.add(spike(p(s * 0.05, -0.095, 0.112), p(s * 0.066, -0.012, 0.142), 0.0165 * hh, [s * 0.012, 0, 0.022], 7, 5), { bone: B.jaw, rme: [0.35, 0, 0], col: tc }); g.metal.add(tube(Array.from({ length: 13 }, (_, i) => p(s * 0.118 + Math.sin(i * 0.52) * 0.004, -0.026 + Math.cos(i * 0.524) * 0.016, -0.022 + Math.sin(i * 0.524) * 0.016)), 0.0028 * hh, 5), metal(B.head, 20, 0.3, [0.6, 0.42, 0.15])); }
  for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.016; g.bone.add(spike(p(x, -0.094, 0.127 - x * x * 8), p(x, -0.07 - (i % 2) * 0.007, 0.13 - x * x * 8), 0.0085 * hh, [0, 0, 0], 5, 2), { bone: B.jaw, rme: [0.35, 0, 0], col: tc }); }
  for (const k of ['R', 'L']) { const h = new Sdf({ kw: 25, kc: 25 }), F = S['hf' + k]; const tips = hand(h, F, S.hs, B['ha' + k], mixc(skin, spot, 0.3), { open: k === 'L' ? 0.12 : 0 }); h.cap(vadd(F.o, F.F, -0.09), vadd(F.o, F.F, 0.04), 0.094, 0.094, { bone: B['fo' + k], k: 0.05 }); flesh(g.skin, h, 0.05, skin, { mf: 6, aoR: 0.06, paint }); claws(g.bone, tips, 0.03, 0.021, C(0x4a3a28), B['ha' + k]); }
  toeClaws(g.bone, S, C(0x4a3a28));
  // fur mantle: SDF base + tufts
  const fc = C(0x3a2b1f), R = rng(31), m0 = new Sdf({ kw: 14, disp: (x, y, z) => 0.02 * noise3(x * 13, y * 7, z * 13) }); for (const s of [-1, 1]) m0.cap([s * 0.12, 2.1, -0.16], [s * 0.5, 2.05, -0.05], 0.15, 0.17, { bone: B['clav' + (s < 0 ? 'R' : 'L')], k: 0.1 }); m0.ell([0, 2.03, -0.21], [0.36, 0.2, 0.17], { bone: B.chest, k: 0.1 });
  const mm = flesh(g.fur, m0, 0.09, fc, { mf: 5, aoR: 0.12, rough: 0.95 }); const vn = mm.pos.length / 3; for (let i = 0; i < 86; i++) { const v = Math.floor(R() * vn) * 3, q = mm.pos.slice(v, v + 3), n = mm.nor.slice(v, v + 3); if (sd.d(...q) < -0.03) continue; const d = vnorm(vadd(vadd(n, [0, -0.75, -0.1]), [R() - 0.5, R() - 0.5, R() - 0.5], 0.5)), L = 0.13 + R() * 0.13, c = mixc(fc, C(0x7a624a), R() * 0.8); g.fur.add(spike(vadd(q, n, -0.02), vadd(q, d, L), 0.031, vadd([0, 0, 0], n, 0.03), 4, 2), { bone: (w) => m0.weights(...w), rme: [0.9, 0, 0], col: (w) => mulc(c, 0.55 + 0.9 * vlen(vsub(w, q)) / L) }); }
  // belts, loincloth, skull, chain, bracers
  const lc = C(0x3f2918), hip = [0, 1.13, -0.03], bw = { bone: (q) => sd.weights(...q), rme: [0.65, 0, 0] }, belt = strap(sd, hip, [1, 0, 0], [0, -0.12, 1], 0.15, 0.022, 28, 0.008); g.leather.add(belt, { ...bw, col: leatherCol(lc, 7) }); g.leather.add(strap(sd, [0, 1.62, -0.02], [1, 0.85, 0], [0, 0, 1], 0.1, 0.018, 28, 0.008), { ...bw, col: leatherCol(mulc(lc, 0.75), 7) });
  const fr = [], bk = []; for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.105; fr.push(vadd(sd.ray(hip, vnorm([x * 1.3, -0.14, 0.3])), [0, 0, 0.012])); bk.push(vadd(sd.ray(hip, vnorm([-x * 1.3, -0.12, -0.3])), [0, 0, -0.012])); } hang(g.fur, S, fr, 0.5, 0.17, B.skF, C(0x4a3524), 5, { off: 0.018, th: 0.02 }); hang(g.fur, S, bk, 0.52, 0.18, B.skB, C(0x40301f), 6, { off: 0.018, th: 0.02 });
  { const c = vadd(belt.ring[5], [0, -0.02, 0.05]), sk = new Sdf({ kc: 80 }), w = { k: 0.02, col: C(0xb5a888) }; sk.ell(c, [0.075, 0.07, 0.07], w).cap(vadd(c, [0, -0.05, 0.03]), vadd(c, [0, -0.085, 0.035]), 0.045, 0.036, w); for (const s of [-1, 1]) sk.ell(vadd(c, [s * 0.03, -0.012, 0.068]), [0.021, 0.02, 0.03], { sub: true, k: 0.008, col: C(0x0a0705) }); sk.ell(vadd(c, [0, -0.045, 0.082]), [0.01, 0.015, 0.02], { sub: true, k: 0.005, col: C(0x0a0705) }); const m = sk.mesh(0.017); g.bone.add(m, { bone: B.hips, rme: [0.7, 0, 0], col: (q, n) => mulc(sk.color(...q, w.col), 0.3 + 0.7 * sk.ao(q, n, 0.04)) }); }
  for (const k of ['R', 'L']) { const e = J['fo' + k], w = J['ha' + k]; wraps(g.leather, sd, vmix(e, w, 0.5), vmix(e, w, 0.95), 3, 0.1, 0.014, C(0x4b3422), k === 'R' ? 1 : 2); wraps(g.leather, sd, vmix(J['sh' + k], J['ft' + k], 0.55), vmix(J['sh' + k], J['ft' + k], 0.9), 3, 0.085, 0.013, C(0x57452f), k === 'R' ? 3 : 4); }
  { const e = J.foL, w = J.haL, d = vnorm(vsub(w, e)), [u, v] = frame(d); g.metal.add(sheet((a, t) => { const an = lerp(-1.9, 1.9, a) + 1.57, dir = vnorm(vadd(mulc(u, Math.cos(an)), v, Math.sin(an))); return vadd(sd.ray(vmix(e, w, lerp(0.5, 0.92, t)), dir), dir, 0.035); }, 12, 4, 0.014), metal(B.foL, 7, 0.55)); }
  // log club: knotted trunk, root butt, iron bands, spikes
  const F = S.hfR, gr = hpt(F, 0.8, 0, 0.42, S.hs), at = (t, f = 0, n = 0) => vadd(vadd(vadd(gr, F.G, t), F.F, f), F.N, n), wob = (t) => at(t, 0.025 * Math.sin(t * 5), 0.02 * Math.sin(t * 3.7 + 1)), rad = (t) => t < 0.2 ? 0.052 + 0.02 * smoothstep(-0.3, -0.5, t) : lerp(0.056, 0.17, smoothstep(0.15, 1.05, t)) * (t > 1.3 ? 1 - (t - 1.3) * 1.2 : 1);
  const cp = [], cr = []; for (let i = 0; i <= 19; i++) { const t = lerp(-0.52, 1.44, i / 19); cp.push(wob(t)); cr.push(rad(t)); } g.wood.add(tube(cp, cr, 10, { rough: 0.3 }), { bone: B.haR, rme: [0.95, 0, 0], col: (q) => { const t = vdot(vsub(q, gr), F.G), m = fbm3(q[0] * 5, q[1] * 5, q[2] * 5); let c = mixc(C(0x5b4330), C(0x2b1e14), clamp(0.5 + m)); c = mixc(c, C(0x4d5a26), smoothstep(0.1, 0.4, m) * smoothstep(0.3, 0.8, t) * 0.7); if (t > 1.435) c = C(0xa07a4c); return mixc(c, [0.09, 0.008, 0.005], smoothstep(0.15, 0.4, fbm3(q[0] * 4 + 9, q[1] * 4, q[2] * 4)) * smoothstep(0.9, 1.25, t) * 0.8); } });
  for (const [t, a, l] of [[0.62, 0.7, 0.13], [0.95, 3.6, 0.16], [0.4, 4.6, 0.09]]) { const o = wob(t), d = vnorm(vadd(vadd(mulc(F.F, Math.cos(a)), F.N, Math.sin(a)), F.G, 0.5)), r = rad(t); g.wood.add(tube([vadd(o, d, r * 0.5), vadd(o, d, r + l * 0.5), vadd(o, d, r + l)], [0.06, 0.042, 0.036], 7, { rough: 0.3 }), { bone: B.haR, rme: [0.95, 0, 0], col: (q) => (vlen(vsub(q, o)) > r + l * 0.96 ? C(0x9a7850) : C(0x47331f)) }); }
  for (const t of [0.78, 1.22]) { const o = wob(t), r = rad(t) * 1.13; g.metal.add(tube([wob(t - 0.05), wob(t - 0.048), wob(t + 0.048), wob(t + 0.05)], [r * 0.8, r, r * 1.02, r * 0.8], 15), metal(B.haR, 7, 0.55)); }
  for (let i = 0; i < 11; i++) { const t = [0.9, 1.02, 1.12, 1.34][i % 4] + R() * 0.03, a = i * 2.4, d = vadd(mulc(F.F, Math.cos(a)), F.N, Math.sin(a)), o = vadd(wob(t), d, rad(t) * 0.85); g.metal.add(spike(o, vadd(o, d, 0.13), 0.02, [0, 0, 0], 6, 2), metal(B.haR, 9, 0.45)); }
  const base = { hp: [0, -0.05, 0], sr: [0.02, 0, 0], cr: [0.05, 0, 0], nr: [0, 0, 0], hd: [0.02, 0, 0], Rh: [0.46, -0.36, 0.44], Rw: [0.3, 0.75, -0.62], Rp: [0.8, -0.6, -0.4], Lh: [0.45, -0.68, 0.3], Lw: [-0.4, 0.15, 0.9], Lp: [0.9, 0, -0.5], fR: [0.06, 0, -0.1, 0, 0.35], fL: [0.06, 0, 0.1, 0, 0.3] };
  return finish(S, g, 0, base, { ...commonClips(base), ...bruteClips() });
}

/* ------------------------------------------------------------------ mossking */
function makeMossking() {
  const S = skeletonOf({ name: 'mossking', height: 5, radius: 1.7, seed: 4, edge: new THREE.Color(0.05, 0.9, 0.2), pulse: true, hips: [0, 1.75, -0.15], spine: [0, 2.15, -0.15], chest: [0, 2.85, -0.1], neck: [0, 3.65, 0.3], head: [0, 3.8, 0.45], jaw: [0, 3.82, 0.6], sh: [1.12, 3.42, 0.0], ua: 1.22, fa: 1.25, armA: 0.6, th: [0.46, 1.62, -0.1], kn: [0.6, 0.98, 0.14], an: [0.64, 0.28, -0.05], hs: 0.5, sc: 4, tile: 0.5, noise: 3.4, toe: 0.45, heel: 0.3, breath: 1.15, heavy: 1.9, lift: 0.6, skirt: true }), J = S.J, g = newGeos(), stone = C(0x6e6c60), lite = C(0x8f8b7a), dk = C(0x3d3d36), moss = C(0x4a6420), moss2 = C(0x7a8a2c), glow = [0.03, 0.85, 0.16], all = [], R = rng(77);
  // every boulder is its own chunk so seams between stones stay crisp
  const boulder = (c, r, seed, bone, o = {}) => {
    const mr = Math.min(...r), sd = new Sdf({ disp: (x, y, z) => mr * (0.13 * fbm3(x * 1.7 / mr * 0.5 + seed, y * 1.7 / mr * 0.5, z * 1.7 / mr * 0.5) + 0.035 * noise3(x * 6.5, y * 6.5, z * 6.5)) }); sd.rock(c, r, seed, { rot: o.rot || [R() * 0.5, R() * 3, R() * 0.5], n: o.n || 14, round: o.round ?? 0.13, bone, k: 0.05 }); if (o.mod) o.mod(sd); sd.bone = bone; sd.cell = o.cell || clamp(mr * 0.23, 0.066, 0.135); sd.glow = o.glow; sd.noMoss = o.noMoss; all.push(sd); return sd;
  };
  const E = [0, 0, 0], ch = [0, 2.98, 0.02], core = [0, 2.86, 0.66];
  boulder([0, 1.8, -0.12], [0.72, 0.42, 0.55], 1, B.hips); boulder([0, 2.28, -0.12], [0.62, 0.36, 0.52], 2, B.spine);
  const chest = boulder(ch, [1.08, 0.78, 0.82], 3, B.chest, { rot: E, n: 18, cell: 0.115, mod: (s) => s.ell(vadd(core, [0, 0, 0.12]), [0.36, 0.4, 0.46], { sub: true, k: 0.12 }) });
  boulder([0, 3.42, -0.4], [0.86, 0.5, 0.56], 4, B.chest); for (const s of [-1, 1]) { boulder([s * 0.6, 3.36, 0.12], [0.5, 0.36, 0.5], 5 + s, B.chest); boulder([s * 0.42, 2.42, 0.28], [0.32, 0.24, 0.26], 9 + s, B.spine); boulder([s * 0.55, 2.55, -0.42], [0.36, 0.34, 0.3], 12 + s, B.chest); }
  for (const k of ['R', 'L']) {
    const s = SIDE[k], u = J['up' + k], e = J['fo' + k], w = J['ha' + k], sd = 20 + (k === 'L' ? 10 : 0), F = S['hf' + k], h = S.hs, big = k === 'R' ? 1.12 : 1, al = [0, 0, Math.atan2(e[0] - u[0], u[1] - e[1])], al2 = [0.15, 0, Math.atan2(w[0] - e[0], e[1] - w[1])];
    boulder(vadd(u, [s * 0.1, 0.1, -0.02]), [0.55 * big, 0.5 * big, 0.55], sd, B['clav' + k], { n: 16 }); boulder(vmix(u, e, 0.55), [0.34, 0.5, 0.35], sd + 1, B['up' + k], { rot: al });
    boulder(e, [0.3, 0.3, 0.3], sd + 2, B['fo' + k]); boulder(vmix(e, w, 0.5), [0.42 * big, 0.6, 0.43 * big], sd + 3, B['fo' + k], { rot: al2, n: 15 }); boulder(vadd(vmix(e, w, 0.42), [s * 0.28, 0.05, 0.02]), [0.24, 0.36, 0.28], sd + 4, B['fo' + k], { rot: al2 });
    boulder(hpt(F, 0.42, 0, 0.05, h), [0.33, 0.34, 0.36], sd + 5, B['ha' + k], { rot: al2 });
    for (let i = 0; i < 3; i++) { const gg = (i - 1) * 0.5; boulder(hpt(F, 1.0, gg, 0.12, h), [0.15, 0.2, 0.135], sd + 40 + i, B['ha' + k], { rot: al2, cell: 0.075 }); boulder(hpt(F, 1.22, gg * 1.05, 0.5, h), [0.17, 0.135, 0.125], sd + 44 + i, B['ha' + k], { rot: al2, cell: 0.075 }); boulder(hpt(F, 0.98, gg * 1.05, 0.86, h), [0.12, 0.17, 0.11], sd + 48 + i, B['ha' + k], { rot: al2, cell: 0.075 }); }
    boulder(hpt(F, 0.5, 0.72, 0.35, h), [0.16, 0.2, 0.15], sd + 52, B['ha' + k], { cell: 0.075 }); boulder(hpt(F, 0.85, 0.72, 0.72, h), [0.13, 0.16, 0.12], sd + 53, B['ha' + k], { cell: 0.075 });
    const t = J['th' + k], n = J['sh' + k], a = J['ft' + k]; boulder(vadd(vmix(t, n, 0.42), [s * 0.04, 0, 0]), [0.38, 0.5, 0.41], sd + 6, B['th' + k], { rot: E }); boulder(vadd(n, [0, 0, 0.08]), [0.29, 0.25, 0.28], sd + 7, B['sh' + k]); boulder(vmix(n, a, 0.55), [0.35, 0.42, 0.37], sd + 8, B['sh' + k], { rot: E });
    boulder([a[0], 0.2, a[2] + 0.12], [0.42, 0.25, 0.55], sd + 9, B['ft' + k], { rot: E, mod: (q) => q.p[0].c[1] = 0.22 }); for (let i = 0; i < 3; i++) boulder([a[0] + (i - 1) * 0.25, 0.15, a[2] + 0.62 - Math.abs(i - 1) * 0.06], [0.14, 0.15, 0.18], sd + 56 + i, B['ft' + k], { cell: 0.08 });
  }
  // head: carved stone mask, browed and jawed
  const H = [0, 4.12, 0.62], hm = (s) => { const q = { bone: B.head, k: 0.09 }; s.rock(vadd(H, [0, -0.1, 0.2]), [0.3, 0.34, 0.28], 91, { ...q, rot: E }); for (const d of [-1, 1]) { s.cap(vadd(H, [d * 0.05, 0.05, 0.44]), vadd(H, [d * 0.36, 0.2, 0.24]), 0.1, 0.075, { ...q, k: 0.05 }).cap(vadd(H, [d * 0.24, -0.12, 0.36]), vadd(H, [d * 0.36, -0.02, 0.12]), 0.09, 0.08, { ...q, k: 0.06 }).ell(vadd(H, [d * 0.17, -0.005, 0.46]), [0.115, 0.07, 0.16], { sub: true, k: 0.035 }); } s.cap(vadd(H, [0, 0.03, 0.44]), vadd(H, [0, -0.2, 0.53]), 0.05, 0.085, { ...q, k: 0.05 }); s.ell(vadd(H, [0, -0.36, 0.5]), [0.24, 0.05, 0.25], { sub: true, k: 0.03 }); };
  boulder(H, [0.44, 0.42, 0.44], 90, B.head, { rot: E, n: 16, cell: 0.05, mod: hm }); const jw = boulder(vadd(H, [0, -0.47, 0.22]), [0.34, 0.16, 0.3], 93, B.jaw, { rot: [0.15, 0, 0], cell: 0.06 }); boulder([0, 3.72, 0.3], [0.38, 0.3, 0.36], 94, B.neck);
  const joint = (d) => { let m = 9; for (const s of all) m = Math.min(m, s.d(...d)); return m; };
  for (const sd of all) {
    const mates = all.filter((q) => q !== sd && q.bone === sd.bone), m = sd.mesh(sd.cell, (p) => !mates.some((q) => q.d(...p) < -0.09)); g.rock.add(m, { bone: sd.bone, rme: (p, n) => { const up = smoothstep(0.15, 0.7, n[1] + 0.35 * fbm3(p[0] * 2.5, p[1] * 2.5, p[2] * 2.5)); const dc = vlen(vsub(p, core)); return [lerp(0.82, 1, up), 0, sd === chest ? smoothstep(0.62, 0.36, dc) * 0.3 : 0]; }, col: (p, n) => {
      const f = fbm3(p[0] * 2.5, p[1] * 2.5, p[2] * 2.5), f2 = fbm3(p[0] * 7 + 5, p[1] * 7, p[2] * 7); let c = mixc(mixc(stone, dk, clamp(0.45 - f)), lite, smoothstep(0.1, 0.5, f2) * 0.6); const ao = sd.ao(p, n, 0.3); let j = 1; { const q = vadd(p, n, 0.16); let d = 9; for (const s of all) if (s !== sd && Math.hypot(q[0] - s.p[0].c[0], q[1] - s.p[0].c[1], q[2] - s.p[0].c[2]) < s.p[0].R + 0.2) d = Math.min(d, s.d(...q)); j = clamp(0.25 + Math.max(0, d) / 0.16 * 0.75); }
      const up = smoothstep(0.12, 0.62, n[1] + 0.55 * f + (sd.bone === B.head ? -0.25 : 0)); c = mixc(c, mixc(moss, moss2, clamp(0.5 + f2 * 1.4)), up * 0.92); c = mixc(c, C(0x9aa07a), smoothstep(0.32, 0.45, noise3(p[0] * 5 + 30, p[1] * 5, p[2] * 5)) * 0.5 * (1 - up)); c = mulc(c, (0.3 + 0.7 * ao) * j); if (sd === chest) c = mixc(c, glow, smoothstep(0.6, 0.36, vlen(vsub(p, core)))); return c; } });
  }
  // glowing core: faceted heartstone + eyes
  { const c = new Sdf({ disp: (x, y, z) => 0.025 * noise3(x * 9, y * 9, z * 9) }); c.rock(vadd(core, [0, 0, -0.1]), [0.27, 0.32, 0.25], 99, { n: 16, round: 0.05 }); g.bone.add(c.mesh(0.06), { bone: B.chest, rme: (p) => [0.2, 0, 0.9 + 1.1 * fbm3(p[0] * 6, p[1] * 6, p[2] * 6)], col: (p) => mixc(glow, [0.25, 1, 0.35], clamp(0.35 + fbm3(p[0] * 8, p[1] * 8, p[2] * 8))) }); }
  for (const s of [-1, 1]) g.bone.add(ball(vadd(H, [s * 0.17, -0.01, 0.335]), [0.085, 0.052, 0.06], 12, 8), { bone: B.head, rme: [0.2, 0, 1.5], col: (p) => mixc([0.1, 1, 0.24], glow, clamp(vlen(vsub(p, vadd(H, [s * 0.17, -0.01, 0.39]))) / 0.07)) });
  for (let i = 0; i < 7; i++) { const a = (i - 3) / 3, b = vadd(H, [a * 0.21, -0.385, 0.44 - a * a * 0.12]); g.rock.add(spike(b, vadd(b, [0, 0.1 + (i % 2) * 0.05, 0.02]), 0.036, [0, 0, 0], 5, 2), { bone: B.jaw, rme: [0.8, 0, 0], col: lite }); }
  // roots
  const bark = (q, n) => { const m = fbm3(q[0] * 5, q[1] * 5, q[2] * 5); return mixc(mixc(C(0x5a4630), C(0x2c2016), clamp(0.5 + m * 1.2)), moss, smoothstep(0.1, 0.8, (n ? n[1] : 0) + m * 0.6) * 0.65); };
  const hug = (p, off) => { for (let i = 0; i < 8; i++) { const d = joint(p); let g0 = [joint([p[0] + 0.03, p[1], p[2]]) - d, joint([p[0], p[1] + 0.03, p[2]]) - d, joint([p[0], p[1], p[2] + 0.03]) - d]; g0 = vnorm(g0); p = vadd(p, g0, clamp(off - d, -0.12, 0.12)); } return p; };
  const near = (p) => { const l = all.filter((s) => s.bone !== B.jaw).map((s) => [s.bone, Math.max(0, s.d(...p))]).sort((a, b) => a[1] - b[1]).slice(0, 5), w = new Map(); for (const [b, d] of l) w.set(b, (w.get(b) || 0) + Math.exp(-d * 9)); const s = [...w.values()].reduce((a, b) => a + b, 0); return [...w].map(([b, v]) => [b, v / s]).sort((a, b) => b[1] - a[1]).slice(0, 4); };
  const root = (pts, r, n = 16, o = {}) => { let c = curve(pts, n); if (!o.free) c = c.map((p) => hug(p, r * 0.45)); for (let k = 0; k < 2; k++) c = c.map((p, i) => (i && i < c.length - 1 ? vmix(p, vmix(c[i - 1], c[i + 1], 0.5), 0.5) : p)); g.wood.add(tube(c, (t) => r * (0.35 + 0.65 * Math.sin(Math.PI * clamp(t * 0.9 + 0.08))) + 0.008, o.seg || 7, { rough: 0.35 }), { bone: o.bone ?? near, rme: [0.92, 0, 0], col: bark }); return c; };
  for (const k of ['R', 'L']) {
    const s = SIDE[k], u = J['up' + k], e = J['fo' + k], w = J['ha' + k], t = J['th' + k], n = J['sh' + k], a = J['ft' + k];
    const spiral = (A0, A1, r0, r1, turns, ph, r, m) => { const d = vnorm(vsub(A1, A0)), [x, y] = frame(d), pts = []; for (let i = 0; i <= m; i++) { const q = i / m, an = ph + q * turns * 6.283, rr = lerp(r0, r1, q); pts.push(vadd(vadd(vmix(A0, A1, q), x, Math.cos(an) * rr), y, Math.sin(an) * rr)); } return root(pts, r, m * 3); };
    spiral(vadd(u, [-s * 0.3, 0.2, 0]), vmix(u, e, 1.1), 0.75, 0.4, 0.9, 1 + s, 0.085, 7); spiral(vmix(u, e, 0.1), vmix(e, w, 0.5), 0.55, 0.5, 1.4, 3 + s, 0.07, 9); spiral(vmix(u, e, 0.75), vmix(e, w, 1.05), 0.4, 0.42, 1.6, 0.4, 0.06, 9); spiral(vmix(u, e, 0.6), vmix(e, w, 0.95), 0.4, 0.45, -1.3, 2.4, 0.05, 9);
    spiral(vadd(t, [0, 0.15, 0]), vmix(n, a, 0.6), 0.45, 0.4, 1.1, 0.5 + s, 0.07, 8); spiral(vmix(t, n, 0.4), vmix(n, a, 1), 0.45, 0.42, -1.2, 2, 0.055, 8);
    root([[s * 0.95, 3.5, 0.45], [s * 0.62, 3.2, 0.72], [s * 0.42, 2.9, 0.85], [s * 0.3, 2.5, 0.72], [s * 0.35, 2.1, 0.5], [s * 0.4, 1.7, 0.4]], 0.085, 20); root([[s * 0.9, 3.7, -0.2], [s * 0.6, 3.2, -0.75], [s * 0.35, 2.6, -0.75], [s * 0.4, 2.0, -0.6]], 0.08, 16);
    for (let i = 0; i < 3; i++) root([vadd(core, [s * 0.42, 0.3 - i * 0.27, 0.08]), vadd(core, [s * 0.26, 0.24 - i * 0.25, 0.27]), vadd(core, [s * 0.03, 0.16 - i * 0.25, 0.3 + 0.02 * i])], 0.04, 8, { free: true, bone: B.chest, seg: 6 });
    // antlers
    const o = vadd(H, [s * 0.2, 0.3, -0.05]), main = curve([o, vadd(o, [s * 0.35, 0.32, -0.12]), vadd(o, [s * 0.75, 0.55, -0.1]), vadd(o, [s * 1.02, 0.98, 0.02]), vadd(o, [s * 1.0, 1.42, 0.16])], 18); const an = (pts, r, m) => g.wood.add(tube(pts, (q) => r * (1 - q * 0.86), m, { rough: 0.3 }), { bone: B.head, rme: [0.88, 0, 0], col: (q, nn) => mixc(bark(q, nn), C(0x9a8460), smoothstep(4.7, 5.7, q[1]) * 0.6) }); an(main, 0.105, 8);
    for (const [i, d, l] of [[4, [s * 0.1, 0.75, 0.6], 0.5], [7, [s * 0.35, 1, -0.4], 0.62], [10, [s * 1, 0.3, 0.25], 0.5], [12, [-s * 0.3, 1, 0.2], 0.55], [14, [s * 0.9, 0.7, -0.2], 0.4]]) { const q = main[i], dd = vnorm(d), m = curve([q, vadd(vadd(q, dd, l * 0.5), [s * 0.04, -0.05, 0.03]), vadd(q, dd, l)], 7); an(m, 0.052, 6); const r = m[4]; an([r, vadd(r, [s * 0.09, 0.12, 0.07]), vadd(r, [s * 0.12, 0.27, 0.08])], 0.024, 5); }
  }
  const sash = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * 6.283; sash.push([Math.cos(a) * 0.95, 1.98 + 0.1 * Math.sin(a * 2), -0.1 + Math.sin(a) * 0.8]); } root(sash, 0.09, 34);
  // moss beards, grass, ivy leaves, mushrooms
  const surf = []; for (let i = 0; i < g.rock.n; i++) surf.push(i); const RP = g.rock.pos, RN = g.rock.nor, pick = (f) => { for (let q = 0; q < 200; q++) { const i = Math.floor(R() * surf.length) * 3, p = RP.slice(i, i + 3), n = RN.slice(i, i + 3); if (f(p, n)) return [p, n, g.rock.si[i / 3 * 4]]; } return null; };
  for (let i = 0; i < 300; i++) { const s = pick((p, n) => n[1] > 0.45 && p[1] > 1.2 && joint(vadd(p, n, 0.1)) > 0.06 && (p[1] < 3.9)); if (!s) continue; const [p, n, b] = s; for (let k = 0; k < 2; k++) { const d = vnorm(vadd(vadd(n, [0, 0.5, 0]), [R() - 0.5, 0, R() - 0.5], 1.5)), L = 0.1 + R() * 0.2; g.leaf.add(blade(vadd(p, n, -0.02), vadd(p, d, L), vnorm([R() - 0.5, 0, R() - 0.5]), 0.032, [0, 0.04, 0], 2), { bone: b, rme: [0.85, 0, 0], col: (q) => mulc(mixc(moss, moss2, R() * 0.2 + vlen(vsub(q, p)) / L * 0.8), 0.5 + vlen(vsub(q, p)) / L) }); } }
  const strand = (p, L, b, w = 0.05) => { const c = R() * 6; g.leaf.add(blade(p, vadd(p, [0.04 * Math.sin(c * 3), -L, 0.04 * Math.cos(c * 5)]), [Math.cos(c), 0, Math.sin(c)], w, [0.02 * Math.cos(c * 7), 0, 0.02 * Math.sin(c * 7)], 3, (t) => (0.55 + 0.45 * Math.sin(t * 9 + c)) * (1 - t * t)), { bone: b, rme: [0.95, 0, 0], col: (q) => mulc(mixc(moss, C(0x8d9a45), R() * 0.6), 0.45 + 0.6 * (p[1] - q[1]) / L) }); };
  for (let i = 0; i < 230; i++) { const s = pick((p, n) => n[1] < 0.15 && n[1] > -0.75 && p[1] > 2.0 && joint(vadd(p, n, 0.12)) > 0.07 && vlen(vsub(p, core)) > 0.6 && !(p[1] > 3.75 && p[2] > 0.5)); if (s) strand(vadd(s[0], s[1], 0.012), 0.16 + R() * 0.42, s[2]); }
  for (let i = 0; i < 60; i++) { const a = (i / 59 - 0.5) * 2.9; strand(vadd(H, [Math.sin(a) * 0.32, -0.5 + R() * 0.06, 0.2 + Math.cos(a) * 0.3 + R() * 0.03]), 0.14 + 0.34 * Math.cos(a * 0.9) * (0.35 + R() * 0.8), B.jaw, 0.06); }
  for (let i = 0; i < 16; i++) { const s = pick((p, n) => n[1] > 0.1 && n[1] < 0.8 && p[1] > 2.6 && p[1] < 3.9 && joint(vadd(p, n, 0.15)) > 0.1); if (!s) continue; const [p, n, b] = s, d = vnorm(vadd(n, [0, 0.9, 0])), h = 0.1 + R() * 0.1, r = 0.05 + R() * 0.055, tp = vadd(p, d, h); g.leaf.add(tube([p, tp], [r * 0.25, r * 0.2], 5), { bone: b, rme: [0.7, 0, 0], col: C(0xb5a98a) }); g.leaf.add(tube([vadd(tp, d, -r * 0.12), vadd(tp, d, -r * 0.05), vadd(tp, d, r * 0.3), vadd(tp, d, r * 0.55), vadd(tp, d, r * 0.62)], [r * 0.3, r, r * 0.8, r * 0.4, 0.004], 8), { bone: b, rme: [0.5, 0, 0.3], col: (q) => mixc([0.08, 0.6, 0.3], [0.05, 0.3, 0.22], clamp(vlen(vsub(q, tp)) / r)) }); }
  for (let i = 0; i < 90; i++) { const s = pick((p, n) => p[1] > 2.4 && n[1] > -0.2 && joint(vadd(p, n, 0.1)) > 0.07 && vlen(vsub(p, core)) > 0.6 && !(p[1] > 3.75 && p[2] > 0.7)); if (!s) continue; const [p, n, b] = s, [a, c] = frame(n), r = 0.055 + R() * 0.05, th = R() * 6.28, x = vadd(mulc(a, Math.cos(th)), c, Math.sin(th)), y = vcross(n, x), o = vadd(p, n, 0.035); g.leaf.add(blade(vadd(o, x, -r * 0.7), vadd(vadd(o, x, r * 1.5), n, -0.03), y, r * 1.8, mulc(n, 0.03), 4, (t) => Math.sin(Math.PI * (t * 0.95 + 0.04)) ** 0.8), { bone: b, rme: [0.55, 0, 0], col: mixc(C(0x2f5a1c), C(0x86912c), R() * R()) }); }
  S.muzzle = [B.chest, vadd(core, [0, 0, 0.5])];
  const base = { hp: [0, -0.05, 0], cr: [0.08, 0, 0], hd: [0.05, 0, 0], Rh: [0.42, -0.78, 0.3], Rw: [-0.5, 0.05, 0.86], Rp: [0.8, 0.1, -0.6], Lh: [0.42, -0.78, 0.3], Lw: [-0.5, 0.05, 0.86], Lp: [0.8, 0.1, -0.6], fR: [0.05, 0, -0.08, 0, 0.3], fL: [0.05, 0, 0.1, 0, 0.25], glow: 1 };
  return finish(S, g, 0, base, { ...commonClips(base), ...kingClips() });
}

/* ------------------------------------------------------------------ clips (strike at t=.5) */
function commonClips(b) {
  const two = { two: 1 };
  return {
    hit: [[{ t: 0 }, { t: 0.18, hp: [0, -0.08, -0.1], sr: [-0.2, 0.15, 0], cr: [-0.28, 0.3, 0.12], nr: [0.1, 0, 0], hd: [-0.35, -0.25, 0.15], jaw: 0.45, Rh: [0.7, -0.25, 0.25], Lh: [0.65, -0.1, 0.4], glow: 1.8 }, { t: 0.5, hp: [0, -0.1, -0.05], sr: [0.1, 0, 0], cr: [0.15, 0.1, 0], jaw: 0.2 }, { t: 1 }]],
    stagger: [[{ t: 0 }, { t: 0.14, hp: [0, -0.1, -0.2], sr: [-0.3, 0.2, 0.1], cr: [-0.4, 0.35, 0.1], hd: [-0.45, 0.2, 0.2], jaw: 0.6, Rh: [0.85, 0.05, -0.1], Lh: [0.85, 0.15, 0.1], fR: [0.2, 0, -0.55, 0.1, 0.4], fL: [0.1, 0, 0.05, -0.2, 0.2], glow: 0.4 }, { t: 0.4, hp: [0, -0.26, -0.22], hr: [0.2, -0.1, 0], sr: [0.35, 0, 0], cr: [0.4, -0.15, 0], nr: [0.15, 0, 0], hd: [0.35, -0.2, -0.15], jaw: 0.3, Rh: [0.4, -0.8, 0.4], Lh: [0.1, -0.35, 0.55], fR: [0.2, 0, -0.45, 0.2, 0.4], fL: [0.1, 0, 0.0, 0, 0.2], glow: 0.35 }, { t: 0.7, hp: [0, -0.22, -0.16], hr: [0.15, 0, 0], sr: [0.3, 0, 0.08], cr: [0.32, 0.1, 0], hd: [0.3, 0.25, 0.12], jaw: 0.25, Rh: [0.45, -0.75, 0.4], Lh: [0.2, -0.5, 0.5], fR: [0.2, 0, -0.4, 0.1, 0.4], fL: [0.1, 0, 0.05, 0, 0.2], glow: 0.6 }, { t: 1 }], { full: true }],
    roar: [[{ t: 0 }, { t: 0.22, hp: [0, -0.2, -0.05], hr: [0.2, 0, 0], sr: [0.3, 0, 0], cr: [0.35, 0, 0], hd: [0.4, 0, 0], Rh: [0.1, -0.55, 0.6], Lh: [0.1, -0.55, 0.6], glow: 0.5 }, { t: 0.45, hp: [0, 0.0, 0.04], sr: [-0.22, 0, 0], cr: [-0.35, 0.05, 0], nr: [-0.2, 0, 0], hd: [-0.35, 0, 0.05], jaw: 0.75, Rh: [0.85, 0.12, 0.1], Rw: [0.3, 0.9, 0.3], Lh: [0.85, 0.1, 0.15], Lw: [0, 0.9, 0.4], glow: 2.6 }, { t: 0.6, hp: [0, 0.0, 0.04], sr: [-0.2, 0.05, 0], cr: [-0.32, -0.12, 0], nr: [-0.2, 0, 0], hd: [-0.35, 0.12, -0.08], jaw: 0.82, Rh: [0.88, 0.16, 0.05], Rw: [0.3, 0.9, 0.3], Lh: [0.88, 0.14, 0.1], Lw: [0, 0.9, 0.4], glow: 2.8 }, { t: 0.78, hp: [0, 0.0, 0.04], sr: [-0.2, 0, 0], cr: [-0.32, 0.1, 0], nr: [-0.2, 0, 0], hd: [-0.35, -0.1, 0.08], jaw: 0.75, Rh: [0.85, 0.12, 0.1], Rw: [0.3, 0.9, 0.3], Lh: [0.85, 0.1, 0.15], Lw: [0, 0.9, 0.4], glow: 2.4 }, { t: 1 }], { full: true }],
    cast: [[{ t: 0 }, { t: 0.35, hp: [0, -0.12, -0.08], sr: [-0.1, 0, 0], cr: [-0.25, -0.2, 0], hd: [0.05, 0.15, 0], jaw: 0.3, Rh: [0.3, 0.7, -0.05], Rw: [0, 0.9, -0.2], Lh: [0.3, -0.1, 0.75], glow: 2 }, { t: 0.42, hp: [0, -0.13, -0.1], sr: [-0.12, 0, 0], cr: [-0.3, -0.25, 0], hd: [0.05, 0.2, 0], jaw: 0.4, Rh: [0.3, 0.75, -0.15], Rw: [0, 0.8, -0.4], Lh: [0.3, 0, 0.8], glow: 3 }, { t: 0.5, hp: [0, -0.12, 0.08], sr: [0.15, 0, 0], cr: [0.2, 0.3, 0], jaw: 0.6, Rh: [0.05, 0.1, 0.97], Rw: [0, 0.5, 0.8], Lh: [0.6, -0.4, 0.1], glow: 2 }, { t: 0.65, hp: [0, -0.12, 0.08], sr: [0.18, 0, 0], cr: [0.22, 0.35, 0], jaw: 0.4, Rh: [0, 0, 0.95], Rw: [0, 0.3, 0.9], Lh: [0.6, -0.45, 0] }, { t: 1 }]],
    charge: [[{ t: 0 }, { t: 0.15, hp: [0, -0.18, -0.12], hr: [0.25, 0, 0], sr: [0.25, 0, 0], cr: [0.2, -0.3, 0], hd: [-0.3, 0.2, 0], nr: [-0.2, 0, 0], jaw: 0.4, Rh: [0.6, -0.45, -0.4], Lh: [0.4, -0.3, 0.6] }, { t: 0.4, hp: [0, -0.16, 0.1], hr: [0.22, 0, 0], sr: [0.25, 0, 0], cr: [0.15, 0.25, 0], nr: [-0.25, -0.2, 0], hd: [-0.3, 0, 0], jaw: 0.6, Rh: [0.3, 0.3, 0.55], Rw: [0.1, 0.95, 0.1], Lh: [0.6, -0.4, -0.2] }, { t: 0.5, hp: [0, -0.18, 0.14], hr: [0.25, 0, 0], sr: [0.25, 0, 0], cr: [0.15, 0.5, 0], nr: [-0.25, -0.3, 0], hd: [-0.3, 0, 0], jaw: 0.75, Rh: [0.1, 0.4, 0.85], Rw: [0.1, 0.75, 0.65], Lh: [0.6, -0.4, -0.3] }, { t: 0.72, hp: [0, -0.16, 0.1], hr: [0.2, 0, 0], sr: [0.2, 0, 0], cr: [0.12, 0.3, 0], nr: [-0.25, 0, 0], hd: [-0.25, 0, 0], jaw: 0.5, Rh: [0.3, -0.2, 0.7], Lh: [0.6, -0.4, 0] }, { t: 1 }]],
    spawn: [[{ t: 0, hp: [0, -0.52, -0.05], hr: [0.5, 0, 0], sr: [0.6, 0, 0], cr: [0.6, 0, 0], nr: [0.4, 0, 0], hd: [0.5, 0, 0], Rh: [0.25, -0.5, 0.55], Lh: [0.25, -0.5, 0.55], glow: 0 }, { t: 0.3, hp: [0, -0.5, -0.05], hr: [0.45, 0, 0], sr: [0.55, 0.05, 0], cr: [0.55, 0, 0], nr: [0.3, 0, 0], hd: [0.4, 0.1, 0], Rh: [0.3, -0.55, 0.5], Lh: [0.3, -0.55, 0.5], glow: 0.5 }, { t: 0.62, hp: [0, -0.05, 0], sr: [-0.1, 0, 0], cr: [-0.25, 0, 0], nr: [-0.15, 0, 0], hd: [-0.3, 0, 0], jaw: 0.6, Rh: [0.75, -0.2, 0.1], Lh: [0.75, -0.2, 0.15], glow: 2.4 }, { t: 0.8, hp: [0, -0.06, 0], sr: [-0.05, 0, 0], cr: [-0.15, 0.1, 0], hd: [-0.2, 0, 0], jaw: 0.5, Rh: [0.7, -0.25, 0.15], Lh: [0.7, -0.25, 0.2], glow: 1.8 }, { t: 1 }], { full: true }],
    slam: [[{ t: 0 }, { t: 0.3, hp: [0, 0.02, -0.06], sr: [-0.2, 0, 0], cr: [-0.35, 0, 0], nr: [0.1, 0, 0], hd: [0.15, 0, 0], jaw: 0.35, Rh: [0.05, 0.85, -0.05], Rw: [0, 0.55, -0.8], Rp: [1, 0.2, 0.3], Lh: [0.05, 0.85, -0.05], Lw: [0, 0.5, -0.8], Lp: [1, 0.2, 0.3], ...two, glow: 2 }, { t: 0.43, hp: [0, 0.05, -0.08], sr: [-0.28, 0, 0], cr: [-0.45, 0, 0], nr: [0.15, 0, 0], hd: [0.2, 0, 0], jaw: 0.6, Rh: [0.05, 0.86, -0.25], Rw: [0, 0.2, -1], Rp: [1, 0.3, 0.3], Lh: [0.05, 0.86, -0.25], Lw: [0, 0.2, -1], Lp: [1, 0.3, 0.3], ...two, fL: [0.1, 0.04, 0.12, -0.2, 0.2], glow: 3 }, { t: 0.5, hp: [0, -0.24, 0.1], hr: [0.15, 0, 0], sr: [0.25, 0, 0], cr: [0.25, 0, 0], nr: [-0.3, 0, 0], hd: [-0.25, 0, 0], jaw: 0.8, Rh: [-0.05, 0.1, 0.9], Rw: [0, 0.07, 1], Rp: [1, 0, -0.2], Lh: [-0.05, 0.1, 0.9], Lw: [0, 0.07, 1], Lp: [1, 0, -0.2], ...two, fL: [0.1, 0, 0.35, 0, 0.2], glow: 3.4 }, { t: 0.7, hp: [0, -0.27, 0.1], hr: [0.15, 0, 0], sr: [0.27, 0, 0], cr: [0.27, 0, 0], nr: [-0.3, 0, 0], hd: [-0.2, 0, 0], jaw: 0.4, Rh: [-0.05, 0.02, 0.88], Rw: [0, 0.08, 1], Rp: [1, 0, -0.2], Lh: [-0.05, 0.02, 0.88], Lw: [0, 0.08, 1], Lp: [1, 0, -0.2], ...two, fL: [0.1, 0, 0.35, 0, 0.2], glow: 1.2 }, { t: 1 }], { full: true }],
    // topple backwards: knees buckle, back hits, bounce, settle
    die: [[{ t: 0 }, { t: 0.16, hp: [0, -0.12, -0.12], sr: [-0.25, 0.2, 0], cr: [-0.35, 0.3, 0.1], hd: [-0.4, 0.2, 0.1], jaw: 0.7, Rh: [0.8, 0.1, 0.1], Lh: [0.8, 0.3, 0.2], fR: [0.15, 0, -0.3, 0, 0.4], glow: 2 }, { t: 0.38, hp: [0, -0.5, -0.5], hr: [-0.55, 0.1, 0.05], sr: [-0.1, 0.1, 0], cr: [0.05, 0.1, 0], nr: [0.2, 0, 0], hd: [0.2, 0, 0], jaw: 0.6, Rh: [0.8, 0.3, 0.3], Lh: [0.7, 0.35, 0.5], fR: [0.25, 0, -0.1, 0, 0.5], fL: [0.15, 0, 0.2, 0, 0.3], glow: 0.9, lie: 0.2 }, { t: 0.56, hp: [0, 'LIE', -0.8], hr: [-1.42, 0.12, 0.05], sr: [0.1, 0, 0], cr: [0.12, 0.05, 0], nr: [0.1, 0, 0], hd: [0.05, 0.2, 0], jaw: 0.55, Rh: [0.88, 0.1, 0.02], Rw: [0.4, 0.8, 0.2], Lh: [0.85, 0.3, 0.05], fR: [0.35, 0.1, 0.25, -0.2, 0.7], fL: [0.2, 0.0, 0.1, 0, 0.5], glow: 0.5, lie: 0.7 }, { t: 0.66, hp: [0, 'LIE2', -0.82], hr: [-1.36, 0.12, 0.05], sr: [0.14, 0, 0], cr: [0.18, 0.05, 0], nr: [0.15, 0, 0], hd: [0.1, 0.3, 0], jaw: 0.5, Rh: [0.88, 0.0, 0.06], Rw: [0.4, 0.8, 0.2], Lh: [0.85, 0.2, 0.12], fR: [0.35, 0.05, 0.25, -0.2, 0.7], fL: [0.2, 0.0, 0.05, 0, 0.5], glow: 0.3, lie: 0.8 }, { t: 0.82, hp: [0, 'LIE', -0.82], hr: [-1.55, 0.12, 0.05], sr: [-0.16, 0, 0], cr: [-0.16, 0.05, 0], nr: [0, 0, 0], hd: [0.0, 0.5, 0.1], jaw: 0.4, Rh: [0.92, -0.05, -0.06], Rw: [0.4, 0.8, 0.2], Lh: [0.9, 0.3, 0.12], fR: [0.38, 0.0, 0.3, -0.2, 0.9], fL: [0.22, 0.0, 0.0, 0, 0.6], glow: 0.08, lie: 0.85 }, { t: 1, hp: [0, 'LIE', -0.82], hr: [-1.55, 0.12, 0.05], sr: [-0.16, 0, 0], cr: [-0.16, 0.05, 0], hd: [0.0, 0.55, 0.12], jaw: 0.4, Rh: [0.92, -0.05, -0.06], Rw: [0.4, 0.8, 0.2], Lh: [0.9, 0.3, 0.12], fR: [0.4, 0.0, 0.32, -0.2, 0.95], fL: [0.22, 0.0, 0.0, 0, 0.6], glow: 0, lie: 0.85 }], { hold: true, full: true }],
  };
}
const goblinClips = () => ({
  attack1: [[{ t: 0 }, { t: 0.28, hp: [0, -0.16, -0.12], hr: [0, -0.35, 0], sr: [-0.08, -0.2, 0], cr: [-0.12, -0.45, 0.1], nr: [0, 0.35, 0], hd: [0.05, 0.45, 0], jaw: 0.35, Rh: [0.4, 0.68, -0.3], Rw: [0, 0.65, -0.75], Rp: [1, -0.1, -0.1], Lh: [0.35, -0.2, 0.75] }, { t: 0.41, hp: [0, -0.2, -0.16], hr: [0, -0.45, 0], sr: [-0.1, -0.25, 0], cr: [-0.15, -0.55, 0.12], nr: [0, 0.45, 0], hd: [0.05, 0.5, 0], jaw: 0.55, Rh: [0.38, 0.72, -0.42], Rw: [0, 0.35, -0.95], Rp: [1, 0, -0.1], Lh: [0.35, -0.1, 0.8], fL: [0.1, 0.08, 0.2, -0.3, 0.2] }, { t: 0.5, hp: [0, -0.18, 0.2], hr: [0.12, 0.2, 0], sr: [0.2, 0.15, 0], cr: [0.2, 0.3, -0.05], nr: [-0.15, -0.2, 0], hd: [-0.1, -0.25, 0], jaw: 0.85, Rh: [0, 0.22, 0.94], Rw: [-0.15, 0.5, 0.85], Rp: [0.9, 0, -0.4], Lh: [0.6, -0.35, -0.2], fL: [0.1, 0, 0.5, 0, 0.15], fR: [0.1, 0.02, -0.3, 0.4, 0.3] }, { t: 0.6, hp: [0, -0.24, 0.24], hr: [0.18, 0.4, 0], sr: [0.28, 0.25, 0], cr: [0.25, 0.5, -0.1], nr: [-0.15, -0.4, 0], hd: [-0.1, -0.45, 0], jaw: 0.6, Rh: [-0.55, -0.6, 0.5], Rw: [-0.65, -0.6, 0.35], Rp: [0.9, 0, 0], Lh: [0.7, -0.3, -0.4], fL: [0.1, 0, 0.5, 0, 0.15], fR: [0.1, 0.02, -0.3, 0.5, 0.3] }, { t: 0.76, hp: [0, -0.2, 0.18], hr: [0.12, 0.3, 0], sr: [0.2, 0.2, 0], cr: [0.18, 0.35, 0], nr: [-0.1, -0.3, 0], hd: [-0.05, -0.3, 0], jaw: 0.3, Rh: [-0.35, -0.65, 0.5], Rw: [-0.5, -0.3, 0.7], Lh: [0.6, -0.45, 0], fL: [0.1, 0, 0.4, 0, 0.15], fR: [0.1, 0, -0.25, 0.2, 0.3] }, { t: 1 }]],
  attack2: [[{ t: 0 }, { t: 0.3, hp: [0, -0.2, -0.08], hr: [0, 0.4, 0], sr: [0.05, 0.25, 0], cr: [0.05, 0.55, 0], nr: [0, -0.4, 0], hd: [0, -0.45, 0], jaw: 0.3, Rh: [-0.6, 0.12, 0.42], Rw: [-0.75, 0.35, -0.4], Rp: [0.7, 0.3, 0.4], Lh: [0.7, -0.3, -0.2] }, { t: 0.42, hp: [0, -0.24, -0.1], hr: [0, 0.5, 0], sr: [0.05, 0.3, 0], cr: [0.05, 0.65, 0], nr: [0, -0.5, 0], hd: [0, -0.5, 0], jaw: 0.5, Rh: [-0.65, 0.16, 0.36], Rw: [-0.7, 0.3, -0.6], Rp: [0.7, 0.3, 0.4], Lh: [0.75, -0.25, -0.35] }, { t: 0.5, hp: [0, -0.2, 0.16], hr: [0.05, 0.0, 0], sr: [0.12, 0, 0], cr: [0.1, -0.05, 0], hd: [-0.1, 0, 0], jaw: 0.85, Rh: [0.12, -0.08, 0.95], Rw: [-0.1, 0.05, 1], Rp: [0.9, -0.2, -0.3], Lh: [0.7, -0.3, 0], fL: [0.1, 0, 0.42, 0, 0.15] }, { t: 0.6, hp: [0, -0.2, 0.18], hr: [0.05, -0.4, 0], sr: [0.12, -0.2, 0], cr: [0.05, -0.5, 0], nr: [-0.05, 0.4, 0], hd: [-0.1, 0.4, 0], jaw: 0.5, Rh: [0.9, 0.0, 0.2], Rw: [0.8, 0.1, -0.5], Lh: [0.4, -0.35, 0.6], fL: [0.1, 0, 0.42, 0, 0.15] }, { t: 0.78, hp: [0, -0.16, 0.1], hr: [0, -0.3, 0], sr: [0.1, -0.1, 0], cr: [0.05, -0.3, 0], hd: [0, 0.35, 0], Rh: [0.75, -0.3, 0.15], Rw: [0.6, 0.4, 0.2], fL: [0.1, 0, 0.3, 0, 0.15] }, { t: 1 }]],
});
const archerClips = () => {
  const aim = { hp: [0, -0.08, 0], hr: [0, -0.75, 0], sr: [0, -0.2, 0], cr: [-0.02, -0.42, 0], nr: [0, 0.55, 0], hd: [0.02, 0.7, 0.08], Lh: [0.99, 0.12, 0.08], Lw: [0.0, 1, 0.12], Lp: [0, -0.8, -0.5], fR: [0.12, 0, -0.32, 0, 0.9], fL: [0.05, 0, 0.3, 0, 0.0] };
  const full = { Rh: [-0.2, 0.2, 0.32], Rw: [0.1, 1, 0.2], Rp: [0.9, 0.12, -0.6] };
  const shot = [[{ t: 0 }, { t: 0.1, ...aim, Lh: [0.7, -0.3, 0.45], Rh: [0.12, 0.72, -0.3], Rw: [0.2, 0.9, 0.2], Rp: [1, 0.3, 0] }, { t: 0.12, ...aim, Lh: [0.75, -0.25, 0.42], Rh: [0.12, 0.75, -0.3], Rw: [0.2, 0.9, 0.2], Rp: [1, 0.3, 0], arrow: 1 }, { t: 0.24, ...aim, Lh: [0.92, 0.0, 0.25], Rh: [-0.75, 0.05, 0.42], Rw: [0.1, 1, 0.1], Rp: [0.6, 0.1, 0.3], arrow: 1, nock: 1, draw: 1 }, { t: 0.4, ...aim, ...full, cr: [-0.05, -0.5, 0], arrow: 1, nock: 1, draw: 1 }, { t: 0.495, ...aim, ...full, Rh: [-0.17, 0.21, 0.29], cr: [-0.06, -0.52, 0], arrow: 1, nock: 1, draw: 1, jaw: 0.15 }, { t: 0.505, ...aim, ...full, Rh: [-0.1, 0.22, 0.2], cr: [-0.06, -0.54, 0], arrow: 0, nock: 1, draw: 0 }, { t: 0.6, ...aim, Rh: [0.45, 0.2, -0.25], Rw: [0.2, 1, 0], Rp: [0.9, 0, -0.6], cr: [-0.08, -0.6, 0], Lh: [0.98, 0.2, 0.1], Lw: [0.35, 0.85, 0.3] }, { t: 0.78, ...aim, Rh: [0.5, -0.1, 0], cr: [0, -0.4, 0] }, { t: 1 }]];
  const melee = [[{ t: 0 }, { t: 0.4, hp: [0, -0.15, -0.1], cr: [0, 0.6, 0], hr: [0, 0.3, 0], nr: [0, -0.4, 0], hd: [0, -0.4, 0], jaw: 0.4, Lh: [0.5, 0.45, -0.3], Lw: [0, 0.9, -0.4] }, { t: 0.5, hp: [0, -0.15, 0.15], cr: [0.15, -0.3, 0], hr: [0, -0.2, 0], hd: [0, 0.4, 0], jaw: 0.7, Lh: [0, 0, 0.95], Lw: [-0.5, 0.6, 0.5], fL: [0.05, 0, 0.45, 0, 0.1] }, { t: 0.65, hp: [0, -0.15, 0.12], cr: [0.15, -0.6, 0], hd: [0, 0.6, 0], Lh: [-0.4, -0.3, 0.7], Lw: [-0.8, 0.3, 0.3], fL: [0.05, 0, 0.4, 0, 0.1] }, { t: 1 }]];
  return { attack1: shot, cast: shot, attack2: melee };
};
const bruteClips = () => ({
  attack1: [[{ t: 0 }, { t: 0.3, hp: [0, -0.08, -0.1], hr: [0, -0.4, 0], sr: [-0.05, -0.25, 0], cr: [-0.08, -0.5, 0.05], nr: [0, 0.35, 0], hd: [0.05, 0.5, 0], jaw: 0.3, two: 1, Rh: [0.6, 0.2, -0.35], Rw: [0.55, 0.6, -0.6], Rp: [0.7, -0.6, -0.4], Lp: [0.8, -0.3, 0.6] }, { t: 0.42, hp: [0, -0.12, -0.13], hr: [0, -0.5, 0], sr: [-0.06, -0.3, 0], cr: [-0.1, -0.62, 0.06], nr: [0, 0.4, 0], hd: [0.05, 0.55, 0], jaw: 0.5, two: 1, Rh: [0.58, 0.18, -0.42], Rw: [0.6, 0.35, -0.75], Rp: [0.7, -0.6, -0.4], Lp: [0.8, -0.3, 0.6], fL: [0.06, 0.05, 0.2, -0.2, 0.2] }, { t: 0.5, hp: [0, -0.16, 0.12], hr: [0.08, 0.1, 0], sr: [0.15, 0.1, 0], cr: [0.12, 0.15, 0], nr: [0, -0.1, 0], hd: [-0.1, -0.1, 0], jaw: 0.75, two: 1, Rh: [-0.05, -0.22, 0.85], Rw: [0.15, 0.1, 1], Rp: [0.9, -0.2, -0.3], Lp: [0.9, -0.2, 0], fL: [0.06, 0, 0.36, 0, 0.2], fR: [0.06, 0.02, -0.2, 0.3, 0.35] }, { t: 0.61, hp: [0, -0.16, 0.12], hr: [0.08, 0.45, 0], sr: [0.15, 0.3, 0], cr: [0.12, 0.6, 0], nr: [0, -0.4, 0], hd: [-0.05, -0.45, 0], jaw: 0.5, two: 0.8, Rh: [-0.62, -0.05, 0.5], Rw: [-0.85, 0.3, 0.1], Rp: [0.8, 0, 0.3], Lp: [0.9, -0.3, -0.3], fL: [0.06, 0, 0.36, 0, 0.2], fR: [0.06, 0.02, -0.2, 0.4, 0.35] }, { t: 0.78, hp: [0, -0.12, 0.08], hr: [0.05, 0.3, 0], sr: [0.1, 0.2, 0], cr: [0.1, 0.35, 0], hd: [0, -0.3, 0], two: 0.2, Rh: [-0.3, -0.2, 0.65], Rw: [-0.5, 0.7, 0.2], fL: [0.06, 0, 0.3, 0, 0.2] }, { t: 1 }]],
  // backhand sweep, left to right, one-handed
  attack2: [[{ t: 0 }, { t: 0.32, hp: [0, -0.12, -0.05], hr: [0, 0.4, 0], sr: [0.05, 0.25, 0], cr: [0.05, 0.55, 0], nr: [0, -0.35, 0], hd: [0, -0.5, 0], jaw: 0.3, Rh: [-0.62, 0.0, 0.5], Rw: [-0.85, 0.5, 0], Rp: [0.8, 0.2, 0.4], Lh: [0.7, -0.3, -0.2] }, { t: 0.42, hp: [0, -0.14, -0.08], hr: [0, 0.5, 0], sr: [0.05, 0.3, 0], cr: [0.05, 0.65, 0], nr: [0, -0.4, 0], hd: [0, -0.55, 0], jaw: 0.5, Rh: [-0.65, 0.02, 0.45], Rw: [-0.85, 0.4, -0.3], Rp: [0.8, 0.2, 0.4], Lh: [0.75, -0.25, -0.3] }, { t: 0.5, hp: [0, -0.14, 0.1], hr: [0, 0, 0], sr: [0.1, 0, 0], cr: [0.08, -0.05, 0], jaw: 0.75, Rh: [0.05, -0.2, 0.93], Rw: [0, 0.05, 1], Rp: [0.9, -0.3, -0.2], Lh: [0.75, -0.3, 0.1], fL: [0.06, 0, 0.3, 0, 0.2] }, { t: 0.62, hp: [0, -0.12, 0.1], hr: [0, -0.4, 0], sr: [0.08, -0.25, 0], cr: [0.05, -0.5, 0], nr: [0, 0.35, 0], hd: [0, 0.4, 0], jaw: 0.4, Rh: [0.9, -0.05, 0.25], Rw: [0.85, 0.35, -0.3], Lh: [0.4, -0.4, 0.6], fL: [0.06, 0, 0.3, 0, 0.2] }, { t: 0.8, hp: [0, -0.1, 0.05], hr: [0, -0.25, 0], cr: [0.05, -0.3, 0], hd: [0, 0.3, 0], Rh: [0.7, -0.2, 0.3], Rw: [0.5, 0.8, -0.3], fL: [0.06, 0, 0.2, 0, 0.2] }, { t: 1 }]],
});
const kingClips = () => ({
  slam: [[{ t: 0 }, { t: 0.3, hp: [0, 0.02, -0.08], sr: [-0.15, 0, 0], cr: [-0.25, 0, 0], hd: [0.2, 0, 0], jaw: 0.35, Rh: [0.12, 0.92, 0.1], Rw: [-1, 0.1, 0], Rp: [1, 0.1, 0.2], Lh: [0.12, 0.92, 0.1], Lw: [-1, 0.1, 0], Lp: [1, 0.1, 0.2], glow: 2 }, { t: 0.43, hp: [0, 0.05, -0.12], sr: [-0.2, 0, 0], cr: [-0.35, 0, 0], hd: [0.25, 0, 0], jaw: 0.6, Rh: [0.14, 0.95, -0.12], Rw: [-1, 0.1, 0], Rp: [1, 0.1, 0.2], Lh: [0.14, 0.95, -0.12], Lw: [-1, 0.1, 0], Lp: [1, 0.1, 0.2], fL: [0.1, 0.05, 0.12, -0.15, 0.2], glow: 3 }, { t: 0.5, hp: [0, -0.34, 0.12], hr: [0.3, 0, 0], sr: [0.35, 0, 0], cr: [0.3, 0, 0], nr: [-0.3, 0, 0], hd: [-0.3, 0, 0], jaw: 0.8, Rh: [0.02, -0.02, 0.95], Rw: [-1, 0, 0], Rp: [1, 0.2, 0], Lh: [0.02, -0.02, 0.95], Lw: [-1, 0, 0], Lp: [1, 0.2, 0], fL: [0.12, 0, 0.35, 0, 0.3], fR: [0.12, 0, -0.2, 0, 0.35], glow: 3.4 }, { t: 0.72, hp: [0, -0.37, 0.12], hr: [0.3, 0, 0], sr: [0.38, 0, 0], cr: [0.33, 0, 0], nr: [-0.3, 0, 0], hd: [-0.3, 0, 0], jaw: 0.4, Rh: [0.02, -0.05, 0.93], Rw: [-1, 0, 0], Rp: [1, 0.2, 0], Lh: [0.02, -0.05, 0.93], Lw: [-1, 0, 0], Lp: [1, 0.2, 0], fL: [0.12, 0, 0.35, 0, 0.3], fR: [0.12, 0, -0.2, 0, 0.35], glow: 1.2 }, { t: 1 }], { full: true }],
  attack1: [[{ t: 0 }, { t: 0.3, hp: [0, -0.1, -0.12], hr: [0, -0.35, 0], sr: [-0.05, -0.2, 0], cr: [-0.15, -0.45, 0.08], nr: [0, 0.3, 0], hd: [0.1, 0.35, 0], jaw: 0.3, Rh: [0.65, 0.5, -0.35], Rw: [0, 0.8, 0.4], Rp: [1, 0, -0.3], Lh: [0.4, -0.3, 0.7], glow: 1.6 }, { t: 0.42, hp: [0, -0.12, -0.15], hr: [0, -0.42, 0], sr: [-0.06, -0.25, 0], cr: [-0.18, -0.55, 0.1], nr: [0, 0.35, 0], hd: [0.1, 0.45, 0], jaw: 0.45, Rh: [0.68, 0.55, -0.45], Rw: [0, 0.7, 0.4], Rp: [1, 0, -0.3], Lh: [0.4, -0.25, 0.75], fL: [0.05, 0.08, 0.2, -0.15, 0.2], glow: 2.2 }, { t: 0.5, hp: [0, -0.2, 0.18], hr: [0.15, 0.25, 0], sr: [0.25, 0.15, 0], cr: [0.25, 0.4, -0.05], nr: [-0.15, -0.2, 0], hd: [-0.15, -0.2, 0], jaw: 0.7, Rh: [-0.05, -0.35, 0.92], Rw: [-0.6, 0.6, 0.3], Lh: [0.75, -0.4, -0.25], fL: [0.05, 0, 0.42, 0, 0.2], glow: 2 }, { t: 0.64, hp: [0, -0.24, 0.2], hr: [0.2, 0.45, 0], sr: [0.3, 0.25, 0], cr: [0.3, 0.6, -0.08], nr: [-0.15, -0.35, 0], hd: [-0.15, -0.35, 0], jaw: 0.4, Rh: [-0.5, -0.65, 0.55], Rw: [-0.8, 0.2, 0.3], Lh: [0.8, -0.35, -0.35], fL: [0.05, 0, 0.42, 0, 0.2] }, { t: 1 }]],
  attack2: [[{ t: 0 }, { t: 0.32, hp: [0, -0.18, -0.05], hr: [0, -0.5, 0], sr: [0.15, -0.3, 0], cr: [0.15, -0.55, 0], nr: [0, 0.4, 0], hd: [-0.05, 0.5, 0], jaw: 0.3, Lh: [-0.55, -0.1, 0.65], Lw: [-0.6, 0.7, 0], Rh: [0.8, -0.3, -0.3], glow: 1.6 }, { t: 0.42, hp: [0, -0.2, -0.07], hr: [0, -0.58, 0], sr: [0.15, -0.35, 0], cr: [0.15, -0.65, 0], nr: [0, 0.45, 0], hd: [-0.05, 0.55, 0], jaw: 0.4, Lh: [-0.6, -0.05, 0.62], Lw: [-0.6, 0.7, 0], Rh: [0.85, -0.25, -0.35], glow: 2 }, { t: 0.5, hp: [0, -0.22, 0.1], hr: [0.1, 0, 0], sr: [0.25, 0, 0], cr: [0.25, 0.1, 0], nr: [-0.2, 0, 0], hd: [-0.2, 0, 0], jaw: 0.7, Lh: [0.1, -0.35, 0.93], Lw: [-0.2, 0.9, 0.3], Rh: [0.75, -0.4, 0], fR: [0.05, 0, 0.1, 0, 0.3], glow: 2 }, { t: 0.63, hp: [0, -0.2, 0.1], hr: [0.08, 0.5, 0], sr: [0.2, 0.3, 0], cr: [0.15, 0.55, 0], nr: [-0.1, -0.4, 0], hd: [-0.1, -0.45, 0], jaw: 0.4, Lh: [0.95, -0.2, 0.1], Lw: [0, 0.8, 0.5], Rh: [0.45, -0.5, 0.55], fR: [0.05, 0, 0.1, 0, 0.3] }, { t: 1 }]],
  cast: [[{ t: 0 }, { t: 0.25, hp: [0, -0.2, -0.05], hr: [0.1, 0, 0], sr: [0.25, 0, 0], cr: [0.3, 0, 0], hd: [0.2, 0, 0], Rh: [-0.1, -0.35, 0.65], Lh: [-0.1, -0.35, 0.65], Rw: [0, 1, 0.2], Lw: [0, 1, 0.2], glow: 3 }, { t: 0.42, hp: [0, -0.22, -0.08], hr: [0.1, 0, 0], sr: [0.28, 0, 0], cr: [0.35, 0, 0], hd: [0.2, 0, 0], jaw: 0.1, Rh: [-0.15, -0.35, 0.6], Lh: [-0.15, -0.35, 0.6], Rw: [0, 1, 0.2], Lw: [0, 1, 0.2], glow: 4.5 }, { t: 0.5, hp: [0, 0.02, 0.05], sr: [-0.2, 0, 0], cr: [-0.35, 0, 0], hd: [-0.1, 0, 0], jaw: 0.8, Rh: [0.8, 0.45, 0.3], Lh: [0.8, 0.45, 0.3], Rw: [0, 0.8, 0.6], Lw: [0, 0.8, 0.6], glow: 5 }, { t: 0.72, hp: [0, 0.0, 0.03], sr: [-0.18, 0, 0], cr: [-0.3, 0, 0], hd: [-0.1, 0, 0], jaw: 0.6, Rh: [0.85, 0.4, 0.25], Lh: [0.85, 0.4, 0.25], Rw: [0, 0.8, 0.6], Lw: [0, 0.8, 0.6], glow: 2.5 }, { t: 1 }], { full: true }],
});

/* ------------------------------------------------------------------ public */
const cache = {}, makers = { goblin: makeGoblin, archer: makeArcher, brute: makeBrute, mossking: makeMossking };
function def(type) {
  if (cache[type]) return cache[type]; const D = cache[type] = makers[type](), S = D.S;
  const lieY = (S.lieY ?? S.radius * 0.3 - S.hips[1]) / S.leg; // resting height of the pelvis on its back
  const die = commonClips()['die'], fix = (v) => (v === 'LIE' ? lieY : v === 'LIE2' ? lieY + 0.05 : v);
  D.clips.die = clip(D.base, die[0].map((k) => (k.hp ? { ...k, hp: k.hp.map(fix) } : k)), die[1]); return D;
}
/** triangle count, for debugging/perf budgets */
export const stats = (type) => { const D = def(type); return { tris: tris(D), draws: Object.keys(D.geo).length }; };
export const models = Object.fromEntries(Object.keys(makers).map((t) => [t, (G) => new Foe(G, def(t))]));
